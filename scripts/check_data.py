"""Safety checks for the automatic refresh (.github/workflows/refresh.yml, DECISIONS.md #8).

    python scripts/check_data.py raw     # after downloading: the raw files exist and have their columns
    python scripts/check_data.py built   # after build_data.py: compare data/*.parquet with the last commit

Fails (exit 1) when a download is missing or empty, an expected column is missing, a table is much
smaller than the committed one, or the newest inspection is older than the last commit's. The workflow
then stops before committing, so the live site keeps the previous data. Each reason is printed as a
GitHub Actions error, so it shows in the run log.
"""
import subprocess
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
RAW, DATA = ROOT / "data" / "raw", ROOT / "data"

# A table may shrink a little (restaurants that close for good leave the city's file), but not by more.
MIN_SHARE_OF_LAST = 0.8

RAW_COLUMNS = {
    "restaurant_inspections.csv": ["camis", "dba", "boro", "building", "street", "zipcode", "cuisine_description",
                                   "inspection_date", "action", "violation_code", "violation_description",
                                   "critical_flag", "score", "grade", "grade_date", "record_date", "inspection_type",
                                   "latitude", "longitude", "bbl"],
    "rodent_inspections.csv": ["job_id", "inspection_date", "inspection_type", "result", "bbl"],
}
RAW_SHAPES = {
    "zip_areas.geojson": ["modzcta", "zcta", "pop_est"],
    "ntas_2020.geojson": ["nta2020", "ntaname", "boroname", "ntatype"],
}

problems = []


def fail(msg):
    problems.append(msg)
    print(f"::error::{msg}")


def check_raw():
    con = duckdb.connect()
    con.sql("INSTALL spatial; LOAD spatial")
    files = {**RAW_COLUMNS, **RAW_SHAPES}
    for name, cols in files.items():
        p = RAW / name
        if not p.exists() or p.stat().st_size == 0:
            fail(f"download missing or empty: data/raw/{name}")
            continue
        src = (f"read_csv('{p.as_posix()}', header = true, all_varchar = true)" if name.endswith(".csv")
               else f"ST_Read('{p.as_posix()}')")
        have = set(con.sql(f"SELECT * FROM {src} LIMIT 0").columns)
        missing = [c for c in cols if c not in have]
        if missing:
            fail(f"data/raw/{name}: expected columns missing: {', '.join(missing)}")
        n = con.sql(f"SELECT count(*) FROM {src}").fetchall()[0][0]
        print(f"  raw {name}: {n:,} rows")
        if n == 0:
            fail(f"data/raw/{name}: no rows")


def committed(path):
    """The file's bytes in the last commit, or None if it isn't there."""
    r = subprocess.run(["git", "show", f"HEAD:{path}"], cwd=ROOT, capture_output=True)
    return r.stdout if r.returncode == 0 else None


def check_built():
    con = duckdb.connect()
    tmp = DATA / ".last"
    tmp.mkdir(exist_ok=True)
    try:
        listed = subprocess.run(["git", "ls-files", "data/*.parquet"], cwd=ROOT, capture_output=True,
                                text=True).stdout.split()
        if not listed:
            print("  no committed data yet: nothing to compare with")
        for rel in listed:
            new = ROOT / rel
            if not new.exists():
                fail(f"{rel}: not produced by the build")
                continue
            old = tmp / Path(rel).name
            old.write_bytes(committed(rel))
            count = lambda p: con.sql(f"SELECT count(*) FROM '{p.as_posix()}'").fetchall()[0][0]
            cols = lambda p: set(con.sql(f"SELECT * FROM '{p.as_posix()}' LIMIT 0").columns)
            n_old, n_new = count(old), count(new)
            missing = sorted(cols(old) - cols(new))
            print(f"  {rel}: {n_old:,} -> {n_new:,} rows")
            if missing:
                fail(f"{rel}: expected columns missing: {', '.join(missing)}")
            if n_new < MIN_SHARE_OF_LAST * n_old:
                fail(f"{rel}: {n_new:,} rows, much smaller than last time ({n_old:,}; the limit is "
                     f"{MIN_SHARE_OF_LAST:.0%})")
            if rel.endswith("inspection_rows.parquet"):
                newest = lambda p: con.sql(f"SELECT max(inspection_date) FROM '{p.as_posix()}'").fetchall()[0][0]
                if newest(new) < newest(old):
                    fail(f"{rel}: newest inspection {newest(new)} is older than last time's {newest(old)}")
    finally:
        for f in tmp.glob("*"):
            f.unlink()
        tmp.rmdir()


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "built"
    print(f"Checking {what} data ...")
    check_raw() if what == "raw" else check_built()
    if problems:
        print(f"\nSTOPPED: {len(problems)} problem(s). Nothing is committed; the live site keeps the previous data.")
        sys.exit(1)
    print("All checks passed.")
