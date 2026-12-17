# NYC Restaurant Check

**See the site: https://dnielen-oss.github.io/nyc-restaurant-check/**

A free dashboard of New York City restaurant health inspections: letter grades, violations, pests,
closures, and rat signs at restaurant buildings. It covers all of NYC by borough, ZIP code,
neighborhood and restaurant. The data comes from NYC Open Data and is updated every day.

This is an independent project. It is not made by or for the City of New York. For official
results, see the city's own records (each restaurant page links to them).

## The pages

| Page | What it answers |
|---|---|
| **Overview** | How clean are NYC's restaurants? Four cards and a ZIP code map rated five ways. |
| **Grades & Scores** | Which grades do restaurants get, which cuisines get the most A's, who has a C now? |
| **Violations & Pests** | What do inspectors find, which pests, and where are rat signs found? |
| **Closures** | Which restaurants were closed, why and where, with a dot for each one closed now. |
| **Find a Restaurant** | Search any restaurant: its grade, every inspection, closures and rat signs at its building. |

Every page has the same filters (borough, ZIP code, cuisine, restaurant search, and the last 12
months or since 2022) and the same "Your selection" panel. Click a ZIP code on any map or list to
pick it; it stays picked as you move between pages.

## How to read it

- **Grades:** inspectors add points for each problem. Lower is better: 0–13 is an A, 14–27 a B,
  28 or more a C. "Grade pending" means the restaurant can challenge its grade; it is not a C.
- **ZIP code ratings** compare each ZIP code with the others: *much better, better, about average,
  worse, much worse than most of NYC*. Blue is better, rust is worse, taxi yellow is what you picked.
  Ratings use inspections since 2022, so that most ZIP codes have enough inspections to compare.
- **Rat signs** come from the city's rodent inspections of whole building lots. A building can hold
  several restaurants and homes, so a result is for the building, not one restaurant.
- **Lists that name restaurants** show the inspection date, whether it was inspected again since,
  its grade now, and a link to the city's record. A restaurant may have fixed a problem since.

## Limits of the data

- Restaurants that close for good drop out of the city's file, so older months look thin. Monthly
  trends start in January 2024.
- Some inspections (for example administrative or trans-fat checks) don't give a score or grade.
- About 2 in 100 restaurants have no ZIP code, and about 3 in 100 no map location or building lot.
  They still count for NYC and their borough, but have no dot on the map or rat-sign results.

All choices and their reasons are in [DECISIONS.md](DECISIONS.md).

## Data sources

| Dataset | Source | Link |
|---|---|---|
| DOHMH New York City Restaurant Inspection Results | NYC Open Data (Department of Health and Mental Hygiene) | [43nn-pn8j](https://data.cityofnewyork.us/d/43nn-pn8j) |
| Rodent Inspection | NYC Open Data (Department of Health and Mental Hygiene) | [p937-wjvj](https://data.cityofnewyork.us/d/p937-wjvj) |
| Modified ZIP Code Tabulation Areas (MODZCTA) | NYC Open Data (Department of Health and Mental Hygiene) | [pri4-ifjk](https://data.cityofnewyork.us/d/pri4-ifjk) |
| 2020 Neighborhood Tabulation Areas (NTAs) | NYC Open Data (Department of City Planning) | [9nt8-h7nd](https://data.cityofnewyork.us/d/9nt8-h7nd) |

Use of the data follows the [NYC Open Data terms of use](https://opendata.cityofnewyork.us/overview/#termsofuse).
Map tiles © OpenStreetMap contributors, © CARTO.

## Privacy

- Only business data is kept: restaurant names, addresses, cuisines and inspection results. The
  restaurants' phone numbers are not downloaded, and rodent inspections keep only the building lot,
  never a home address (DECISIONS.md #2).
- The site has no accounts, cookies, ads or tracking. It runs in your browser and reads the data
  files published with it. A ZIP code you pick is kept in your browser's session storage, so it
  follows you between pages; it is gone when you close the tab.
- No API keys or tokens are used or stored (DECISIONS.md #3). The privacy scan before publishing is
  described in DECISIONS.md #27.

## How it updates

Every day at 5:23 AM New York time, [refresh.yml](.github/workflows/refresh.yml) downloads the
inspections, checks them, rebuilds `data/*.parquet` and commits. Then
[site.yml](.github/workflows/site.yml) rebuilds the pages, checks them, and publishes them with the
new data on GitHub Pages. If a download fails or looks wrong (a missing column, a much smaller
table), nothing is committed and the site keeps the previous data.

## Run it yourself

You need Python 3.14, Node 22 and malloyyo 0.2.81 (`npm install -g @malloydata/malloyyo@0.2.81`).

**Build the data:**

```bash
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt      # on macOS/Linux: .venv/bin/pip

.venv/Scripts/python scripts/fetch_raw.py          # download into data/raw/ (about 7 minutes)
.venv/Scripts/python scripts/check_data.py raw     # safety checks on the downloads
.venv/Scripts/python scripts/build_data.py         # build data/*.parquet
.venv/Scripts/python scripts/check_data.py built   # compare with the last commit
```

**Check the model** against plain DuckDB SQL:

```bash
.venv/Scripts/python scripts/check_model.py
```

**Build and view the site locally:**

```bash
npm install                                        # Plotly, for the maps
.venv/Scripts/python -m http.server 8020           # in a second terminal, from the repo root
.venv/Scripts/python scripts/bundle_site.py --data-url http://localhost:8020/data --out site_local
```

Then open http://localhost:8020/site_local/.

**Check every page** at 1280 and 1440 px (filter bar on one row, nothing cut off, no sentence over
15 words), with the server still running:

```bash
node scripts/check_pages.mjs http://localhost:8020/site_local
```

## What is where

| Path | What it holds |
|---|---|
| `scripts/` | Download, build and check the data; bundle the site; check the pages |
| `data/` | The built Parquet files the site reads |
| `datasets/nyc_restaurants/restaurant_check.malloy` | The Malloy model: base, derived and filtered sources (DECISIONS.md #9) |
| `datasets/nyc_restaurants/givens.malloy` | The filters (borough, ZIP code, cuisine, time, restaurant) |
| `datasets/nyc_restaurants/dashboards/` | One `.malloy` (queries) and one `.jsx` (layout) per page |
| `datasets/nyc_restaurants/dashboards/shared/` | The frame, palette, map, charts and "Your selection" panel |
| `.github/workflows/` | The daily refresh and the site publish |
| `DECISIONS.md` | Every decision, numbered, with its reason |
