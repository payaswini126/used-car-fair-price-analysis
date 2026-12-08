# FairWheels: Is that used car fairly priced? 🚗₹

**A Data Analyst project on 6,693 real Indian used-car listings: what drives a used car's price, how fast cars lose value, and which listings ask far more (or suspiciously less) than they should.**

SQL (MySQL 8 schema + 10 analysis queries) · Python / Pandas · scikit-learn · Matplotlib · an interactive Power BI-style dashboard (static HTML/CSS/JS, Vercel-ready)

![FairWheels dashboard](docs/screenshots/dashboard-desktop.png)

## Live demo
**https://used-car-fair-price-analysis.vercel.app** (to be imported on Vercel)

- `/` : story, KPIs, dashboard (depreciation curves, brand value loss, seller verdicts, model accuracy) and an explorer for every listing
- `/checker/` : fair-price checker. Enter a listing's details and get a fair price, a verdict and the closest real comparables

| Dashboard section | Mobile (390 px) |
|---|---|
| <img src="docs/screenshots/dashboard-section.png" alt="Dashboard section with depreciation curve, brand bars and seller verdicts" width="560"> | <img src="docs/screenshots/mobile.png" alt="Mobile hero" width="240"> |

## 1. The problem
India sold about **5.9 million used cars in FY2024-25** (Indian Blue Book, 7th edition, Mahindra First Choice and Volkswagen Pre-owned Certified), more than new cars. Buyers still have no trustworthy price tag.

Razorpay's **Fix My Itch** list (10,000+ problems crowdsourced from 50,000+ people) ranks this as its **#1 problem**:

> *"Why can't first time used car buyers verify car histories, conditions and future maintenance costs?"* (Automotive) — https://razorpay.com/m/fix-my-itch/

History and condition need physical inspection, but **the pricing half can be solved with data**. This project asks:

1. How much value does a car lose per year, per extra owner, per kilometre?
2. Which brands hold their value best?
3. How much do asking prices vary for the same model and year?
4. Can a simple model estimate a fair price well enough to flag overpriced and suspiciously cheap listings?

## 2. Why it matters
- **Buyers** overpay or walk into a too-good-to-be-true car (possible accident, flood or loan history).
- **Marketplaces** lose trust and conversions when prices look random. Fair-price badges (CarGurus-style "Great / Fair / High price") are a proven fix.
- **Sellers and dealers** keep cars unsold for weeks when they overprice.

## 3. Data
| | |
|---|---|
| Dataset | **Vehicle dataset from CarDekho** (`Car details v3.csv`) by Nehal Birla |
| Source | https://www.kaggle.com/datasets/nehalbirla/vehicle-dataset-from-cardekho |
| Licence | Database: **Open Database License (ODbL 1.0)**; contents: **Database Contents License (DbCL 1.0)**. The derived tables in `data/processed/` are shared under the same ODbL terms with attribution. |
| Download | `python scripts/00_download.py` fetches an identical public mirror (Kaggle needs a login) and checks SHA-256 `1b2a30b2…dadb` |
| Rows | 8,128 raw listings → 6,926 after removing exact duplicates → **6,693 clean** (missing specs, 0 kmpl, 5 test-drive cars and km outside 100-500,000 removed) |
| Fields | name, year, selling price (₹), km driven, fuel, seller type, transmission, owner, mileage, engine, max power, seats |
| Snapshot | Model years up to 2020, so age = 2020 − model year and prices are 2020 rupees |

All data is **real**. Nothing is synthetic.

## 4. Approach
```
data/raw/car_details_v3.csv
  └─ scripts/01_clean.py      parse "23.4 kmpl"/"1248 CC"/"74 bhp", brand + model, age, owner rank, km per year
      └─ sql/01_schema.sql    MySQL 8 tables: listings, fair_price
      └─ sql/02_queries.sql   10 queries: overview, brand value, age bands, owner penalty, same-car spread,
                              seller mix, usage bands, model ranking (window fn), verdict by seller, overpriced models
      └─ scripts/03_analysis.py
           ├─ hedonic ridge regression  log(price) ~ model + age + log(km) + owner + fuel + gearbox + seller
           ├─ within-brand depreciation regressions (model and km controlled)
           ├─ HistGradientBoosting fair-price model, 5-fold out-of-fold → fair price + verdict per listing
           ├─ charts/*.png
           └─ site/data/*.json  (dashboard feed + model coefficients for the in-browser checker)
```
- **Verdict rule:** asking price more than 20% above fair → *Overpriced*; more than 20% below → *Too cheap, inspect*; otherwise *Fair*.
- Fair prices are **out-of-fold** (each car is priced by a model that never saw it), so the flags are honest.
- `scripts/02_run_sql.py` loads the MySQL schema into **DuckDB** (it strips MySQL-only inline `INDEX` lines) and runs every query, saving results to `data/processed/sql_results/`.

## 5. Results and key findings
All numbers below are computed by the scripts in this repo.

| # | Finding | Number |
|---|---|---|
| 1 | Each extra year of age, like for like | **−10.0%** of price (a car keeps ~59% after 5 years) |
| 2 | Second / third / fourth+ owner vs first owner | **−7.1% / −11.6% / −14.3%** |
| 3 | Doubling the kilometres (age already known) | only **−2.9%** |
| 4 | Automatic vs manual · Diesel vs petrol · Dealer vs individual | **+19.1% · +16.6% · +5.4%** |
| 5 | Slowest-depreciating brands (per year) | Renault −9.2%, **Maruti −9.3%** (2,087 listings), Nissan −9.4%; fastest: Honda −13.3%, Skoda −17.6% |
| 6 | Same model + same year price spread | a top-10% listing asks **1.43×** a bottom-10% one (median of 217 model-year groups) |
| 7 | Fair-price model (HistGradientBoosting, 5-fold) | R² (log) **0.925**, median error **10.9%**, MAPE 15.2%, **46.5%** of cars within ±10% |
| 8 | Listings flagged | **13.8% overpriced** (923 cars), 75.5% fair, **10.7% too cheap** |
| 9 | Money asked above fair value | **₹15.17 crore** across the 923 overpriced cars; median **₹1.06 lakh** per car |
| 10 | Who overprices | Individuals **14.0%** vs dealers **11.7%** of listings |
| 11 | Most often overpriced models (40+ listings) | Maruti 800 (31.5%), Mahindra Xylo (30.6%), Maruti Zen (28.8%), Chevrolet Spark (26.2%) — old budget cars where condition varies most |

SQL check of the owner penalty without any model (raw same model + year comparison, `q04`): second owner −4.7%, third −10.2%, fourth+ −11.4% vs first-owner average.

### Charts
| | |
|---|---|
| ![Depreciation curves](charts/01_depreciation_curves.png) | ![Brand depreciation](charts/02_brand_depreciation.png) |
| ![Price drivers](charts/03_price_drivers.png) | ![Fair price gap](charts/04_fair_price_gap.png) |
| ![Verdict by seller](charts/05_verdict_by_seller.png) | ![Model fit](charts/06_model_fit.png) |

## 6. Recommendations
1. **Buyers:** start from the fair price, then knock off ~7% for a second owner and ~12% for a third. Push back on anything more than 20% above fair, and get an inspection for anything more than 20% below.
2. **Marketplaces (CarDekho, Cars24, Spinny, OLX):** show a fair-price badge on every listing. Even this simple model is within ±10% for almost half the cars; adding variant, city and service history would tighten it.
3. **Sellers and dealers:** price near the model value and state owner count up front. Age and owners move price far more than kilometres do.
4. **Next data to add** (the other half of the Fix My Itch problem): accident/insurance claim history, service records and city, so condition and future maintenance costs can be scored too.

## 7. Dashboard (site/)
Plain HTML/CSS/JS, no build step, data pre-exported to JSON.
- Interactive hero: every dot is a real listing coloured by verdict. Hover to inspect a car, press and drag to pull the cloud, scroll to sort it into an age × price scatter.
- Bento KPI cards with count-ups, a sticky "what moves the price" section, marquee, frosted nav that shrinks on scroll.
- Depreciation curve with a sliding pill toggle (View Transitions), brand pill bars (% per year / kept after 5 years), seller verdict stacks, model accuracy bars.
- Explorer: search, brand, fuel, gearbox, verdict chips, max age and owner filters drive KPIs, a fair-vs-asking scatter and a table together.
- `/checker/` runs the exported ridge regression in the browser and lists real comparables.
- Accessible (skip link, labelled controls, AA contrast), responsive (tested at 1280 px and 390 px) and respects `prefers-reduced-motion`.

## 8. Tech stack
Python 3 · Pandas · NumPy · scikit-learn (Ridge, HistGradientBoosting, KFold) · Matplotlib · SQL (MySQL 8 dialect) · DuckDB (testing) · HTML · CSS · JavaScript (Canvas, SVG, IntersectionObserver, View Transitions) · Vercel

## 9. How to run
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
./run_all.sh            # download → clean → SQL → analysis/model/charts/JSON → SQL (fair-price queries)

# view the dashboard locally
python3 -m http.server 8000 -d site   # open http://localhost:8000
```
**MySQL:** run `sql/01_schema.sql`, load the CSVs, then `sql/02_queries.sql`:
```sql
LOAD DATA LOCAL INFILE 'data/processed/listings_clean.csv' INTO TABLE listings
  FIELDS TERMINATED BY ',' OPTIONALLY ENCLOSED BY '"' IGNORE 1 LINES
  (listing_id,name,year,selling_price,km_driven,fuel,seller_type,transmission,owner,seats,brand,model,age_years,owner_rank,mileage_kmpl,engine_cc,max_power_bhp,price_lakh,km_per_year);
LOAD DATA LOCAL INFILE 'data/processed/fair_price.csv' INTO TABLE fair_price
  FIELDS TERMINATED BY ',' IGNORE 1 LINES (listing_id,fair_price,gap_pct,verdict);
```

### Deploy on Vercel
Import the repo with **Framework preset: Other**, root directory empty, no environment variables. `vercel.json` serves `site/` with no build or install step; `.vercelignore` keeps the Python files out so Vercel never detects a Python project.

## 10. Limitations
- 2020 snapshot from one marketplace; prices are asking prices, not final sale prices.
- "Model" is the first two words of the name (e.g. *Maruti Swift* includes Swift Dzire), so some spread is variant mix, not mispricing.
- No city, variant trim, accident or service data, which is why the model cannot judge condition.

## 11. Sources
- Razorpay, *Fix My Itch*, Top 10 Problems (Automotive #1): https://razorpay.com/m/fix-my-itch/
- Nehal Birla, *Vehicle dataset* (CarDekho), Kaggle, ODbL/DbCL: https://www.kaggle.com/datasets/nehalbirla/vehicle-dataset-from-cardekho
- Moneycontrol, *Nearly 6 million used cars were sold in FY25: Indian Blue Book*: https://www.moneycontrol.com/news/business/companies/nearly-6-million-used-cars-were-sold-in-fy25-indian-blue-book-13673548.html
- Indian Blue Book report FY2024-25 (PDF): https://www.volkswagen.co.in/idhub/content/dam/onehub_pkw/importers/in/pdf/ibb-report-fy-2024-25.pdf
- Indian Express, *Delhi's fuel ban for old vehicles: what does the law say?*: https://indianexpress.com/article/explained/delhis-fuel-ban-for-old-vehicles-what-does-the-law-say-10107031/

---
Built by **Payaswini N** · [Portfolio](https://payaswini-portfolio-seven.vercel.app/) · [GitHub](https://github.com/payaswini126)
