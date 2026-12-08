"""Step 2/4: load the clean CSV into DuckDB using the MySQL schema and run every query in sql/02_queries.sql.

Results go to data/processed/sql_results/<query>.csv. Queries that need the fair_price table are
skipped until scripts/03_analysis.py has produced data/processed/fair_price.csv.
"""
from pathlib import Path
import re
import duckdb

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "processed" / "sql_results"


def mysql_to_duckdb(ddl: str) -> str:
    ddl = re.sub(r"^\s*(INDEX|FOREIGN KEY)[^\n]*\n", "", ddl, flags=re.M)  # DuckDB: no inline INDEX
    ddl = re.sub(r",(\s*(--[^\n]*)?\s*)\);", r"\1);", ddl)                   # drop dangling comma
    ddl = re.sub(r"\bTINYINT\b", "SMALLINT", ddl)
    return ddl


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    con.execute(mysql_to_duckdb((ROOT / "sql" / "01_schema.sql").read_text()))
    cols = [r[0] for r in con.execute("SELECT column_name FROM information_schema.columns WHERE table_name='listings' ORDER BY ordinal_position").fetchall()]
    con.execute(f"INSERT INTO listings SELECT {', '.join(cols)} FROM read_csv_auto('{ROOT / 'data/processed/listings_clean.csv'}')")
    fp = ROOT / "data" / "processed" / "fair_price.csv"
    has_fp = fp.exists()
    if has_fp:
        con.execute(f"INSERT INTO fair_price SELECT listing_id, fair_price, gap_pct, verdict FROM read_csv_auto('{fp}')")
    blocks = re.split(r"^-- name: ", (ROOT / "sql" / "02_queries.sql").read_text(), flags=re.M)[1:]
    for block in blocks:
        name, sql = block.split("\n", 1)
        name = name.strip()
        if "fair_price" in sql and not has_fp:
            print(f"skip {name} (fair_price not built yet)")
            continue
        df = con.execute(sql).df()
        df.to_csv(OUT / f"{name}.csv", index=False)
        print(f"\n== {name} ({len(df)} rows)\n{df.head(8).to_string(index=False)}")


if __name__ == "__main__":
    main()
