# NYC Restaurant Check

A free dashboard of New York City restaurant health inspections: grades, violations, closures and
rodent inspections, by ZIP code, neighborhood and restaurant.

**Work in progress.** Stages 1 and 2 of 6: the data, its daily refresh and the Malloy model. The full README comes with the
site. Every decision so far is in [DECISIONS.md](DECISIONS.md).

## Data so far

| Dataset | Source | Link |
|---|---|---|
| DOHMH New York City Restaurant Inspection Results | NYC Open Data (Department of Health and Mental Hygiene) | [43nn-pn8j](https://data.cityofnewyork.us/d/43nn-pn8j) |
| Rodent Inspection | NYC Open Data (Department of Health and Mental Hygiene) | [p937-wjvj](https://data.cityofnewyork.us/d/p937-wjvj) |
| Modified ZIP Code Tabulation Areas (MODZCTA) | NYC Open Data (Department of Health and Mental Hygiene) | [pri4-ifjk](https://data.cityofnewyork.us/d/pri4-ifjk) |
| 2020 Neighborhood Tabulation Areas (NTAs) | NYC Open Data (Department of City Planning) | [9nt8-h7nd](https://data.cityofnewyork.us/d/9nt8-h7nd) |

## Build the data yourself

You need Python 3.14.

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # on macOS/Linux: .venv/bin/pip

.venv/Scripts/python scripts/fetch_raw.py          # download into data/raw/ (about 7 minutes)
.venv/Scripts/python scripts/check_data.py raw     # safety checks on the downloads
.venv/Scripts/python scripts/build_data.py         # build data/*.parquet
.venv/Scripts/python scripts/check_data.py built   # compare with the last commit
```

The data refreshes itself every day: see [.github/workflows/refresh.yml](.github/workflows/refresh.yml).

## The model

The Malloy model is in [datasets/nyc_restaurants/](datasets/nyc_restaurants/): base sources, derived
sources and sources that follow the filters (DECISIONS.md #9). Check its numbers against DuckDB with
malloyyo 0.2.81 installed (`npm install -g @malloydata/malloyyo@0.2.81`):

```bash
.venv/Scripts/python scripts/check_model.py
```
