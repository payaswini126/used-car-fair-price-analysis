"""Step 1: clean the raw CarDekho listings into an analysis-ready table.

Input : data/raw/car_details_v3.csv  (download with scripts/00_download.py)
Output: data/processed/listings_clean.csv
"""
from pathlib import Path
import re
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw" / "car_details_v3.csv"
OUT = ROOT / "data" / "processed" / "listings_clean.csv"
SNAPSHOT_YEAR = 2020  # newest model year in the scrape; age is measured from here

OWNER_MAP = {"First Owner": 1, "Second Owner": 2, "Third Owner": 3,
             "Fourth & Above Owner": 4, "Test Drive Car": 0}


def num(series: pd.Series) -> pd.Series:
    """Pull the first number out of strings like '23.4 kmpl', '1248 CC', '74 bhp'."""
    return pd.to_numeric(series.astype(str).str.extract(r"([\d.]+)")[0], errors="coerce")


def main() -> pd.DataFrame:
    df = pd.read_csv(RAW)
    n_raw = len(df)
    df = df.drop_duplicates().copy()
    n_dedup = len(df)

    brand_fix = {"Bmw": "BMW", "Mg": "MG"}
    df["brand"] = df["name"].str.split().str[0].str.title().replace(brand_fix)
    first_two = df["name"].str.split().str[:2].str.join(" ").str.title()
    df["model"] = first_two.str.replace(r"^Bmw ", "BMW ", regex=True).str.replace(r"^Mg ", "MG ", regex=True)
    df["model"] = df["model"].replace({"Maruti Wagon": "Maruti Wagon R", "Hyundai Grand": "Hyundai Grand i10",
                                       "Hyundai I20": "Hyundai i20", "Hyundai I10": "Hyundai i10",
                                       "Mahindra Xuv500": "Mahindra XUV500"})
    df["age_years"] = SNAPSHOT_YEAR - df["year"]
    df["owner_rank"] = df["owner"].map(OWNER_MAP)
    df["mileage_kmpl"] = num(df["mileage"])
    df["engine_cc"] = num(df["engine"])
    df["max_power_bhp"] = num(df["max_power"])
    df["price_lakh"] = df["selling_price"] / 1e5
    df["km_per_year"] = df["km_driven"] / df["age_years"].clip(lower=1)

    # Drop rows that cannot be priced fairly: missing specs, test-drive cars (only 5), LPG/CNG kept.
    df = df.dropna(subset=["mileage_kmpl", "engine_cc", "max_power_bhp", "seats"])
    df = df[df["mileage_kmpl"] > 0]
    df = df[df["owner_rank"] > 0]
    df = df[df["km_driven"].between(100, 500_000)]
    df = df.drop(columns=["torque", "mileage", "engine", "max_power"])
    df.insert(0, "listing_id", range(1, len(df) + 1))
    df["seats"] = df["seats"].astype(int)
    df.to_csv(OUT, index=False)
    print(f"raw rows {n_raw:,} -> after exact-duplicate removal {n_dedup:,} -> clean {len(df):,}")
    return df


if __name__ == "__main__":
    main()
