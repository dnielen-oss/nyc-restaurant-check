# NYC Restaurant Check

A free dashboard of New York City restaurant health inspections: grades, violations, closures and
rodent inspections, by ZIP code, neighborhood and restaurant.

**Work in progress.** Stages 1 to 5 of 6: the data, its daily refresh, the Malloy model, the Overview, Grades, Violations and Closures pages with ZIP code maps, and a page for each restaurant. The full README comes with the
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

## The pages

The pages are in [datasets/nyc_restaurants/dashboards/](datasets/nyc_restaurants/dashboards/), with the
shared frame, palette, map, charts and "Your selection" panel in `shared/` (DECISIONS.md #14-26). To build and
view the site locally:

```bash
npm install                                        # Plotly, for the maps
.venv/Scripts/python -m http.server 8020           # in a second terminal, from the repo root
.venv/Scripts/python scripts/bundle_site.py --data-url http://localhost:8020/data --out site_local
```

Then open http://localhost:8020/site_local/.

To check every page at 1280 and 1440 px (filter bar on one row, nothing cut off, no sentence over
15 words), with the server still running:

```bash
node scripts/check_pages.mjs http://localhost:8020/site_local
```
