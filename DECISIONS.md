# Decisions

Every design and data decision, numbered, with the reason for it. Newest last. When a decision is
replaced, it stays here, marked *(replaced by #N)*.

---

## 1. A new repository, built like Seattle Rent Check

**Decision.** NYC Restaurant Check is a new repository (`nyc-restaurant-check`), not an upgrade of
my earlier `nyc-restaurant-inspections` dashboard. It follows Seattle Rent Check's structure: Python and
DuckDB scripts build Parquet files, a Malloy model defines every number, and malloyyo builds the pages.

**Why.**
- A clean history, with a privacy scan before it goes public (it stays private until then).
- A name that matches `seattle-rent-check`.
- Almost every page and much of the model is rewritten anyway. The earlier repo's download and its
  rule for when a closure starts carry over.

The earlier repository will be archived once this site is live, with its README pointing here.

## 2. What is downloaded, and what is left out (privacy)

| Source | Kept | Left out |
|---|---|---|
| Restaurant inspections (DOHMH) | restaurant ID, name, address, cuisine, every inspection, violation, score and grade, map point, building lot (BBL) | **phone numbers**, the portal's map and region columns |
| Rodent inspections | date, type, result, building lot (BBL) | **addresses, inspector observations**, job details |

- Restaurant names are business names the city publishes on its own grade cards and site, so they are
  shown.
- Violation descriptions are written by the city, not by the public, so they can be shown.
- Phone numbers aren't needed for anything on the site, so they are never downloaded.
- Rodent inspections are matched to restaurants by building lot only. Their free-text observations and
  addresses aren't needed, so they aren't downloaded.

## 3. No app token for NYC Open Data

The refresh downloads public data without a Socrata app token. One run a day is a few dozen requests,
well within the public limits. A throttled or failed request waits and tries again up to 5 times
(about 6 minutes). If a `SOCRATA_APP_TOKEN` repository secret is ever added, the scripts send it.
A token is never written in a file.

**Why the API and not the CSV export link.** The earlier dashboard's refresh broke on 2026-12-16 when
the portal retired its `rows.csv?accessType=DOWNLOAD` link (it now returns "410 Gone"). The SoQL API
(`/resource/<id>.csv`) is the portal's documented interface, lets us download only the columns we
keep, and pages in steps of 50,000 rows, so one failed request is retried on its own.

## 4. The build cleans and places; the model counts

`scripts/build_data.py` only does what needs outside files or maps:
- cleaning (spaces, "1900-01-01" means not inspected yet, a latitude of 0 means no location, BBL
  placeholders such as "1" or "5000000000" are dropped),
- placing each restaurant in a ZIP code area and a neighborhood,
- naming each ZIP code area's neighborhoods,
- keeping only rodent inspections at the building lots of these restaurants.

Grades, scores, closures (and the rule for when a closure starts), rates, rodent results and every
other count are defined once, in the Malloy model (stage 2).

**Tables** (in `data/`):

| File | One row per | Rows (2026-12-16) |
|---|---|---|
| restaurants.parquet | restaurant (its newest name, address and cuisine) | 31,507 |
| inspection_rows.parquet | row of the city's file: an inspection and one violation it cited | 290,969 |
| rodent_inspections.parquet | rodent inspection at a restaurant's building lot, since 2022 | 95,140 |
| zip_areas.parquet | ZIP code area | 177 |
| build_info.parquet | build (dates) | 1 |

The city's file also lists 4,167 restaurants not inspected yet. They are in `restaurants` with no
inspection rows.

## 5. ZIP code areas: the city's MODZCTA

**Decision.** Maps and the ZIP code filter use the city's *Modified ZIP Code Tabulation Areas*
(MODZCTA, 177 areas). Each area is named by its main ZIP code. A few combine small ZIP codes: area
10001 also holds 10118 (the Empire State Building).

**Placing restaurants.** A restaurant's ZIP code area comes from its own ZIP code (30,556 restaurants).
When its ZIP code isn't one of the areas (a building's own ZIP code, a PO box ZIP code, a typo), it
comes from its map point instead (406). 545 restaurants (1.7%) have neither a ZIP code area nor a map
point; 505 of them have no ZIP code in the city's file at all. They count toward New York City and
their borough, but not toward any ZIP code.

**Why MODZCTA.** It is the city's own ZIP code map, it covers the whole city without gaps, and it
comes with a population estimate for each area. Postal ZIP codes are mail routes, not areas.

## 6. Rodent inspections by building lot

**Decision.** Rodent inspections (Department of Health) are matched to restaurants by building lot
(BBL), the city's ID for a piece of land. 30,535 restaurants have a BBL, on 21,053 lots. 18,229
restaurants (on 11,891 lots) had at least one rodent inspection on their lot since 2022.

**The caveat, always shown with these numbers.** A lot can hold several businesses and apartments.
A rodent inspection on the lot says rats were looked for (or found) somewhere on that lot: in a
yard, a basement, or another business. It doesn't say the restaurant had rats. 4,791 lots hold more
than one restaurant; the largest holds 127 (a big complex of buildings on one lot).

**Why since 2022.** Restaurants that close for good drop out of the city's restaurant file, so it
holds almost no inspections before 2022 (1,457 in 2022, 21,679 in 2024). Rodent inspections are kept
for the same years.

**Results** (since 2022, at restaurant lots): Passed 47,250; Failed for rat activity 17,011; Failed for
rat activity and another reason 6,297; Failed for another reason 4,759; Bait applied 16,750; Stoppage
done 1,967; Monitoring visit 1,101; Cleanup done 5. How these are grouped is defined in the model.

## 7. Neighborhood names: the city's 2020 neighborhood areas

**Decision.**
- **A restaurant's neighborhood** is the 2020 Neighborhood Tabulation Area (NTA) its map point falls
  in (30,692 restaurants).
- **A ZIP code area's neighborhoods** are the NTAs that cover at least 15% of it, largest first, at most
  three. Parks, cemeteries, airports and other non-residential NTAs are left out of these names. If none
  qualifies, the largest NTA of any kind is used. For example 11211 is "Williamsburg, East
  Williamsburg, South Williamsburg"; 10036 is "Hell's Kitchen, Midtown-Times Square".
- **A ZIP code area's borough** is the borough covering most of it.

**Why.** NTAs are the city's own neighborhood names and cover the whole city. The restaurant file's
own NTA column uses the older 2010 codes (such as "MN17") without names. Area overlap names every ZIP
code area, even ones with few restaurants (as in Seattle Rent Check, #36 there).

## 8. A daily refresh with safety checks

**Decision.** A GitHub Action (`.github/workflows/refresh.yml`) runs every day at 10:23 UTC (5:23 AM
in New York) and from the **Run workflow** button.
- **Daily:** restaurant inspections and rodent inspections.
- **Monthly** (first run of the month, or "refresh_all" on a manual run): the ZIP code areas and
  neighborhood maps, kept in the Actions cache in between.
- **Safety checks** (`scripts/check_data.py`): the run stops before committing, and the site keeps the
  previous data, if a download is missing or empty, an expected column is missing, a table has fewer
  than 80% of the rows it had in the last commit, or the newest inspection is older than last time's.
  The build also has a floor for each table and stops if fewer than 97% of restaurants get a ZIP code
  area.
- **Updated date:** `build_info.parquet` records the build date and the city file's own date, so the
  site can say how fresh the data is.

**Why daily.** The city updates the restaurant file every day. The earlier dashboard refreshed twice a
month and broke silently when the download link changed (#3).
