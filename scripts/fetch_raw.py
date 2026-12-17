"""Download the raw sources into data/raw/ (not committed).

    python scripts/fetch_raw.py restaurants rodents      # daily
    python scripts/fetch_raw.py shapes                   # monthly: ZIP code areas and neighborhoods

Only the columns the site needs are downloaded (DECISIONS.md #2):
- restaurants: every column except the phone number, the portal's map columns and its computed
  region columns.
- rodents: date, type and result of each inspection and the building lot (BBL), since 2022, only rows
  with a BBL. No addresses and no inspector observations.
"""
import sys
from datetime import date
from pathlib import Path

from socrata import DATASETS, fetch_csv, fetch_geojson

RAW = Path(__file__).resolve().parent.parent / "data" / "raw"

RESTAURANT_COLUMNS = ("camis,dba,boro,building,street,zipcode,cuisine_description,inspection_date,action,"
                      "violation_code,violation_description,critical_flag,score,grade,grade_date,record_date,"
                      "inspection_type,latitude,longitude,community_board,council_district,census_tract,bin,bbl,nta")
RODENT_COLUMNS = "job_id,inspection_date,inspection_type,result,bbl"
RODENTS_SINCE = "2022-01-01"


def restaurants():
    n = fetch_csv(DATASETS["restaurants"], RAW / "restaurant_inspections.csv", RESTAURANT_COLUMNS)
    print(f"restaurants: {n:,} rows")


def rodents():
    # The source has a few inspections dated years ahead (typing mistakes): leave them out.
    where = (f"inspection_date >= '{RODENTS_SINCE}' AND inspection_date <= '{date.today()}T23:59:59' "
             "AND bbl IS NOT NULL")
    n = fetch_csv(DATASETS["rodents"], RAW / "rodent_inspections.csv", RODENT_COLUMNS, where)
    print(f"rodents: {n:,} rows")


def shapes():
    fetch_geojson(DATASETS["zip_areas"], RAW / "zip_areas.geojson")
    fetch_geojson(DATASETS["ntas"], RAW / "ntas_2020.geojson")
    print("shapes: ZIP code areas and neighborhoods downloaded")


if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    steps = {"restaurants": restaurants, "rodents": rodents, "shapes": shapes}
    wanted = sys.argv[1:] or list(steps)
    for name in wanted:
        if name not in steps:
            sys.exit(f"unknown source {name!r}; choose from {', '.join(steps)}")
    for name in wanted:
        print(f"Downloading {name} ...", flush=True)
        steps[name]()
