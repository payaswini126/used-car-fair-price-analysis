"""Step 3: Pandas + scikit-learn analysis, charts and the JSON feed for the dashboard.

* Hedonic regression  : log(price) ~ model + age + log(km) + owner + fuel + transmission + seller
                         -> % value lost per year, per extra owner, etc. (also powers the in-browser checker)
* Fair-price model     : HistGradientBoosting on log(price), 5-fold out-of-fold predictions
                         -> every listing gets a fair price and a verdict (Overpriced / Fair / Too cheap - inspect)
* Outputs              : charts/*.png, data/processed/fair_price.csv, site/data/*.json, reports/findings.json
"""
from pathlib import Path
import json
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import Ridge
from sklearn.model_selection import KFold, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, OrdinalEncoder

ROOT = Path(__file__).resolve().parents[1]
PROC = ROOT / "data" / "processed"
CHARTS = ROOT / "charts"
SITE = ROOT / "site" / "data"
REPORTS = ROOT / "reports"
for d in (CHARTS, SITE, REPORTS):
    d.mkdir(parents=True, exist_ok=True)

BAND = 0.20  # asking price more than 20% above/below fair value gets flagged
PALETTE = {"ink": "#14121F", "lilac": "#A99BF0", "lime": "#C9F25B", "coral": "#F26B5B",
           "yellow": "#F9D65C", "mint": "#BDEFD5", "sky": "#6FA8F5", "pink": "#F7A8D8", "teal": "#2F8F83"}
plt.rcParams.update({"font.family": "DejaVu Sans", "axes.spines.top": False, "axes.spines.right": False,
                     "axes.facecolor": "#FBFAF6", "figure.facecolor": "#FBFAF6", "axes.titleweight": "bold",
                     "axes.titlesize": 14})


def mape(y, p):
    return float(np.mean(np.abs(p - y) / y) * 100)


def load() -> pd.DataFrame:
    df = pd.read_csv(PROC / "listings_clean.csv")
    counts = df["model"].value_counts()
    df["model_grp"] = np.where(df["model"].map(counts) >= 15, df["model"], df["brand"] + " (other)")
    df["log_price"] = np.log(df["selling_price"])
    df["log_km"] = np.log(df["km_driven"])
    return df


# ---------------------------------------------------------------- hedonic regression
HED_CAT = ["model_grp", "fuel", "transmission", "seller_type", "owner"]
HED_NUM = ["age_years", "log_km"]


def hedonic(df):
    pre = ColumnTransformer([("cat", OneHotEncoder(handle_unknown="ignore", drop=None), HED_CAT),
                             ("num", "passthrough", HED_NUM)])
    pipe = Pipeline([("pre", pre), ("reg", Ridge(alpha=0.5))])
    oof = cross_val_predict(pipe, df[HED_CAT + HED_NUM], df["log_price"], cv=KFold(5, shuffle=True, random_state=7))
    pipe.fit(df[HED_CAT + HED_NUM], df["log_price"])
    names = pipe.named_steps["pre"].get_feature_names_out()
    coefs = dict(zip(names, pipe.named_steps["reg"].coef_))
    intercept = float(pipe.named_steps["reg"].intercept_)

    def eff(a, b):  # % price difference of level a vs level b
        return (np.exp(coefs[a] - coefs[b]) - 1) * 100

    effects = {
        "per_year_pct": (np.exp(coefs["num__age_years"]) - 1) * 100,
        "km_double_pct": (2 ** coefs["num__log_km"] - 1) * 100,
        "second_owner_pct": eff("cat__owner_Second Owner", "cat__owner_First Owner"),
        "third_owner_pct": eff("cat__owner_Third Owner", "cat__owner_First Owner"),
        "fourth_owner_pct": eff("cat__owner_Fourth & Above Owner", "cat__owner_First Owner"),
        "automatic_pct": eff("cat__transmission_Automatic", "cat__transmission_Manual"),
        "diesel_pct": eff("cat__fuel_Diesel", "cat__fuel_Petrol"),
        "dealer_pct": eff("cat__seller_type_Dealer", "cat__seller_type_Individual"),
    }
    # compact model for the browser checker
    checker = {"intercept": intercept, "age": float(coefs["num__age_years"]), "log_km": float(coefs["num__log_km"]),
               "cat": {c: {k.split(f"cat__{c}_", 1)[1]: float(v) for k, v in coefs.items() if k.startswith(f"cat__{c}_")}
                       for c in HED_CAT}}
    perf = {"mape_pct": mape(df["selling_price"].values, np.exp(oof)),
            "r2_log": float(1 - np.sum((df["log_price"] - oof) ** 2) / np.sum((df["log_price"] - df["log_price"].mean()) ** 2))}
    return effects, checker, perf


def brand_depreciation(df):
    """Per brand: annual % value loss from log(price) ~ model dummies + age + log_km (within-brand)."""
    rows = []
    for brand, g in df.groupby("brand"):
        if len(g) < 60:
            continue
        X = pd.get_dummies(g["model_grp"], dtype=float)
        X["age"] = g["age_years"]
        X["log_km"] = g["log_km"]
        beta = np.linalg.lstsq(np.c_[np.ones(len(X)), X.values], g["log_price"].values, rcond=None)[0]
        per_year = (np.exp(beta[-2]) - 1) * 100
        rows.append({"brand": brand, "listings": int(len(g)), "per_year_pct": round(float(per_year), 1),
                     "retained_5y_pct": round(float(np.exp(beta[-2] * 5) * 100), 1)})
    return pd.DataFrame(rows).sort_values("per_year_pct", ascending=False)


# ---------------------------------------------------------------- fair-price model
GB_CAT = ["brand", "model_grp", "fuel", "transmission", "seller_type"]
GB_NUM = ["age_years", "km_driven", "owner_rank", "mileage_kmpl", "engine_cc", "max_power_bhp", "seats"]


def fair_price(df):
    pre = ColumnTransformer([("cat", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1), GB_CAT),
                             ("num", "passthrough", GB_NUM)])
    model = Pipeline([("pre", pre), ("gb", HistGradientBoostingRegressor(
        max_iter=600, learning_rate=0.05, max_leaf_nodes=31, min_samples_leaf=15,
        categorical_features=list(range(len(GB_CAT))), random_state=7))])
    X, y = df[GB_CAT + GB_NUM], df["log_price"]
    oof = cross_val_predict(model, X, y, cv=KFold(5, shuffle=True, random_state=7))
    fair = np.exp(oof)
    out = df[["listing_id"]].copy()
    out["fair_price"] = fair.round(-3).astype(int)
    out["gap_pct"] = ((df["selling_price"] - fair) / fair * 100).round(2)
    out["verdict"] = np.select([out["gap_pct"] > BAND * 100, out["gap_pct"] < -BAND * 100],
                               ["Overpriced", "Too cheap - inspect"], "Fair")
    perf = {"mape_pct": mape(df["selling_price"].values, fair),
            "median_ape_pct": float(np.median(np.abs(fair - df["selling_price"]) / df["selling_price"]) * 100),
            "r2_log": float(1 - np.sum((y - oof) ** 2) / np.sum((y - y.mean()) ** 2)),
            "within_10_pct": float(np.mean(np.abs(fair - df["selling_price"]) / df["selling_price"] <= 0.10) * 100)}
    return out, perf


# ---------------------------------------------------------------- charts
def charts(df, fp, brand_dep, effects):
    m = df.merge(fp, on="listing_id")
    # 1 depreciation curve (median price by age, top-6 models)
    fig, ax = plt.subplots(figsize=(9, 5))
    colors = [PALETTE[c] for c in ("coral", "lilac", "teal", "sky", "yellow", "pink")]
    for c, mdl in zip(colors, df["model"].value_counts().index[:6]):
        g = df[df["model"] == mdl].groupby("age_years")["price_lakh"].agg(["median", "size"])
        g = g[g["size"] >= 5]
        ax.plot(g.index, g["median"], marker="o", lw=3, color=c, label=mdl)
    ax.set(title="Depreciation curves: median asking price by car age", xlabel="Age (years, vs 2020)", ylabel="Median price (₹ lakh)")
    ax.legend(frameon=False, ncol=2)
    fig.tight_layout(); fig.savefig(CHARTS / "01_depreciation_curves.png", dpi=150); plt.close(fig)

    # 2 brand annual depreciation
    fig, ax = plt.subplots(figsize=(9, 5))
    b = brand_dep.sort_values("per_year_pct")
    ax.barh(b["brand"], -b["per_year_pct"], color=PALETTE["lilac"], height=0.6)
    for i, v in enumerate(-b["per_year_pct"]):
        ax.text(v + 0.2, i, f"{v:.1f}%", va="center", fontsize=10)
    ax.set(title="Value lost per year of age, by brand (same model, same km)", xlabel="% of price lost per year")
    fig.tight_layout(); fig.savefig(CHARTS / "02_brand_depreciation.png", dpi=150); plt.close(fig)

    # 3 owner + other penalties
    fig, ax = plt.subplots(figsize=(9, 5))
    keys = [("second_owner_pct", "2nd owner"), ("third_owner_pct", "3rd owner"), ("fourth_owner_pct", "4th+ owner"),
            ("km_double_pct", "Double the km"), ("per_year_pct", "+1 year older"), ("diesel_pct", "Diesel vs petrol"),
            ("automatic_pct", "Automatic vs manual"), ("dealer_pct", "Dealer vs individual")]
    vals = [effects[k] for k, _ in keys]
    ax.bar([l for _, l in keys], vals, color=[PALETTE["coral"] if v < 0 else PALETTE["teal"] for v in vals], width=0.6)
    ax.axhline(0, color=PALETTE["ink"], lw=1)
    ax.set_ylim(min(vals) - 6, max(vals) + 5)
    for i, v in enumerate(vals):
        ax.text(i, v + (1 if v >= 0 else -3), f"{v:+.1f}%", ha="center", fontsize=10)
    ax.set(title="What moves a used car's price (hedonic regression, like-for-like)", ylabel="% price effect")
    plt.xticks(rotation=25, ha="right")
    fig.tight_layout(); fig.savefig(CHARTS / "03_price_drivers.png", dpi=150); plt.close(fig)

    # 4 gap distribution
    fig, ax = plt.subplots(figsize=(9, 5))
    gaps = m["gap_pct"].clip(-80, 120)
    ax.hist(gaps, bins=60, color=PALETTE["sky"])
    ax.axvspan(-BAND * 100, BAND * 100, color=PALETTE["lime"], alpha=0.35, label="Fair band (±20%)")
    ax.set(title="Asking price vs model fair price (out-of-fold)", xlabel="Gap vs fair price (%)", ylabel="Listings")
    ax.legend(frameon=False)
    fig.tight_layout(); fig.savefig(CHARTS / "04_fair_price_gap.png", dpi=150); plt.close(fig)

    # 5 verdict by seller
    fig, ax = plt.subplots(figsize=(9, 4.5))
    t = pd.crosstab(m["seller_type"], m["verdict"], normalize="index") * 100
    t = t.reindex(columns=["Too cheap - inspect", "Fair", "Overpriced"], fill_value=0)
    left = np.zeros(len(t))
    for col, c in zip(t.columns, (PALETTE["yellow"], PALETTE["mint"], PALETTE["coral"])):
        ax.barh(t.index, t[col], left=left, color=c, label=col, height=0.55)
        left += t[col].values
    ax.set(title="Pricing verdict by seller type", xlabel="% of listings")
    ax.legend(frameon=False, ncol=3, loc="upper center", bbox_to_anchor=(0.5, -0.18))
    fig.tight_layout(); fig.savefig(CHARTS / "05_verdict_by_seller.png", dpi=150); plt.close(fig)

    # 6 predicted vs actual
    fig, ax = plt.subplots(figsize=(6, 6))
    ax.scatter(m["fair_price"] / 1e5, m["selling_price"] / 1e5, s=6, alpha=0.35, color=PALETTE["teal"])
    lim = [0.3, 60]
    ax.plot(lim, lim, color=PALETTE["coral"], lw=2)
    ax.set(xscale="log", yscale="log", xlim=lim, ylim=lim, title="Fair price model: predicted vs asking",
           xlabel="Model fair price (₹ lakh, log)", ylabel="Asking price (₹ lakh, log)")
    fig.tight_layout(); fig.savefig(CHARTS / "06_model_fit.png", dpi=150); plt.close(fig)


def main():
    df = load()
    effects, checker, hed_perf = hedonic(df)
    brand_dep = brand_depreciation(df)
    fp, gb_perf = fair_price(df)
    fp.to_csv(PROC / "fair_price.csv", index=False)
    charts(df, fp, brand_dep, effects)

    m = df.merge(fp, on="listing_id")
    verdict_share = (m["verdict"].value_counts(normalize=True) * 100).round(1).to_dict()
    by_seller = (m.groupby("seller_type").agg(listings=("listing_id", "size"),
                 overpriced_pct=("verdict", lambda s: round((s == "Overpriced").mean() * 100, 1)),
                 too_cheap_pct=("verdict", lambda s: round((s == "Too cheap - inspect").mean() * 100, 1)),
                 median_gap_pct=("gap_pct", lambda s: round(float(s.median()), 1))).reset_index())
    over = m[m["verdict"] == "Overpriced"]
    overpay_total = float((over["selling_price"] - over["fair_price"]).sum())
    overpay_median = float((over["selling_price"] - over["fair_price"]).median())

    # same model+year spread (groups with >= 10 listings)
    grp = df.groupby(["model", "year"])["selling_price"]
    spread = pd.DataFrame({"n": grp.size(), "p10": grp.quantile(0.1), "p90": grp.quantile(0.9)})
    spread = spread[spread["n"] >= 10]
    spread_ratio_median = float((spread["p90"] / spread["p10"]).median())

    # depreciation curve feed (median price by age for top models)
    curves = {}
    for mdl in df["model"].value_counts().index[:8]:
        g = df[df["model"] == mdl].groupby("age_years")["price_lakh"].agg(["median", "size"])
        g = g[g["size"] >= 5]
        curves[mdl] = [{"age": int(a), "median_lakh": round(float(r["median"]), 2), "n": int(r["size"])} for a, r in g.iterrows()]

    findings = {
        "listings": int(len(df)), "raw_rows": 8128, "brands": int(df["brand"].nunique()), "models": int(df["model"].nunique()),
        "median_price_lakh": round(float(df["price_lakh"].median()), 2),
        "effects_pct": {k: round(float(v), 1) for k, v in effects.items()},
        "hedonic_perf": {k: round(v, 3) for k, v in hed_perf.items()},
        "gb_perf": {k: round(v, 3) for k, v in gb_perf.items()},
        "verdict_share_pct": verdict_share,
        "overpriced_listings": int(len(over)),
        "overpay_total_crore": round(overpay_total / 1e7, 2),
        "overpay_median_inr": int(round(overpay_median, -3)),
        "spread_p90_p10_median": round(spread_ratio_median, 2),
        "spread_groups": int(len(spread)),
        "by_seller": by_seller.to_dict(orient="records"),
        "brand_depreciation": brand_dep.to_dict(orient="records"),
        "band_pct": BAND * 100,
    }
    (REPORTS / "findings.json").write_text(json.dumps(findings, indent=2))

    # ---- site feeds
    (SITE / "summary.json").write_text(json.dumps({**findings, "curves": curves}, separators=(",", ":")))
    m["gap_pct"] = m["gap_pct"].round(1)
    cols = ["listing_id", "name", "brand", "model", "year", "km_driven", "fuel", "seller_type", "transmission",
            "owner", "selling_price", "fair_price", "gap_pct", "verdict"]
    rows = m[cols].values.tolist()
    (SITE / "listings.json").write_text(json.dumps({"columns": cols, "rows": rows}, separators=(",", ":"), default=lambda o: o.item()))
    models_for_checker = sorted(df["model_grp"].unique().tolist())
    (SITE / "checker.json").write_text(json.dumps({**checker, "models": models_for_checker,
                                                     "mape_pct": round(hed_perf["mape_pct"], 1)}, separators=(",", ":")))
    print(json.dumps({k: findings[k] for k in ("effects_pct", "hedonic_perf", "gb_perf", "verdict_share_pct",
                                               "overpriced_listings", "overpay_total_crore", "overpay_median_inr",
                                               "spread_p90_p10_median", "spread_groups", "by_seller")}, indent=1))
    print(brand_dep.to_string(index=False))


if __name__ == "__main__":
    main()
