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

## 9. One model in three layers; the pages only display

**Decision.** Every number is defined once, in the Malloy model (`datasets/nyc_restaurants/`). The
pages will only display it.

| Layer | Sources | What they are |
|---|---|---|
| Base: one per data file | `build_info`, `zip_areas`, `restaurants`, `violations`, `rodent_inspections` | the data as it comes, with readable names; raw columns `internal` |
| Derived: defined in Malloy | `closure_events`, `inspections`, `restaurant_status`, `buildings` | one row per inspection, per restaurant and per building lot, with the city's rules |
| Follow the filters | `zip_stats` (in `givens.malloy`) | ZIP code area numbers and ratings, with the Cuisine and Inspection date filters |

- **Filters** (`givens.malloy`): Borough, ZIP code, Cuisine, Current grade, Inspection date, a
  restaurant (set by clicking one) and the restaurant search box.
- **Access:** `index.malloy` exports only the sources above and the filters. Helper stages
  (`rows_base`, `current_grade`, `latest_score`, `closure_summary`, `zip_inspection_stats`,
  `zip_rodent_stats`) and the `*_table` sources are not exported.
- **Descriptions:** every public field has a `#"` description.
- **`#(agent)` rules** tell AI tools how to use the data:
  - a lower score is better (0–13 is an A, 14–27 a B, 28 or more a C);
  - "Grade pending" is not a C, and grade shares leave it out;
  - violations are what the inspector found, not complaints from the public;
  - rodent results are per building lot: say "at this building", never that a restaurant had rats;
  - count rodent inspections that found active rat signs, not all inspections;
  - restaurants without a ZIP code area still count for New York City and their borough;
  - count closures with the closure rule, never by counting closed rows;
  - the city's file holds almost no inspections before 2022;
  - ratings compare ZIP code areas, not restaurants; a high A-grade rating is good, the others bad;
  - group violations by their short name, not their code (the city reused codes).

## 10. The closure rule lives in the model

**Decision.** The rule for when a closure starts moved from the earlier dashboard's SQL build into
the model (`closure_events`).

**The rule.** A closure lasts from "Establishment Closed" until "re-opened". While it lasts, each
failed reopening inspection is recorded again as "re-closed" (or "Closed" again), and one visit can
appear twice (a cycle inspection plus an administrative one). So an inspection *starts* a closure only
if it closes the restaurant and its previous closed, re-closed or re-opened event was a re-opening (or
there was none). On the same day, closures come before re-openings, and the visit with the most rows
first.

**Written in Malloy** with a window function: `lag()` over each restaurant's events in that order.
The same events give "closed now": a restaurant whose newest event is a closure (150 restaurants).

**Checked.**
- Gyro Express (CAMIS 50098804): 7 closed or re-closed rows, 2 closures (Jan 2024 and Apr 2026), as
  checked by hand for the earlier dashboard.
- The earlier SQL rule, run on the same data, gives the same 1,368 closures at 1,289 restaurants,
  closure by closure.

## 11. Rodent results: active rat signs at the building

**Decision.**
- **An inspection** is an Initial or Compliance rodent inspection (75,317 since 2022). Bait, monitoring,
  stoppage and cleanup visits are treatments, not inspections.
- **A problem** is an inspection that found **active rat signs** ("Failed for Rat Activity", alone or
  with another reason): 23,308. An inspection by itself is not a problem: most are routine and pass
  (47,250).
- **"Failed for another reason"** (4,759: conditions such as garbage, with no active signs) is its own
  group, not counted as rat signs.
- **Per building, never per restaurant.** Every rodent number is about the building lot: "active rat
  signs at this building". A lot can hold several businesses and homes (#6), so the site never says a
  restaurant had rats. A restaurant whose lot holds other restaurants is marked (`shares_building`).
- **Main numbers:** buildings with active rat signs in the last 12 months (1,737 of 21,053 restaurant
  buildings; 2,978 restaurants are in one), and passed vs. active signs where a page compares them.

## 12. Current grade, the last 12 months, and ZIP code ratings

**Current grade.** A restaurant's current grade is the grade with the newest grade date, as on the
card in its window: A, B, C, Grade pending, Not yet graded, or "No grade yet". **Grade pending is not
a C**: the restaurant can contest its score, or waits for a re-inspection. Grade shares are A among A,
B and C only. Now: 21,552 A, 1,747 B, 519 C and 1,375 pending; 90.5% of graded restaurants have an A.

**Last 12 months** count back from the newest inspection in the data (not from today), so the window
doesn't empty out if the city's file is late.

**ZIP code ratings** (`zip_stats`). As in Seattle Rent Check, ZIP code areas with enough data are
ranked and split into **five equal groups**: much lower, lower, about average, higher, much higher than
the other rated areas.
- **Five ratings, never added together:** A grades (higher is better), closures per 1,000 inspections,
  inspections with a critical violation, inspections finding pests, and restaurant buildings with
  active rat signs (higher is worse).
- **Enough data:** 100 or more inspections and 20 or more graded ones (157 of 177 areas with no
  filters); for rodents, 20 or more inspected restaurant buildings.
- **Filters:** the ratings follow the Cuisine and Inspection date filters, so "pizza places in the
  last 12 months" compares ZIP code areas on pizza places only. They ignore the Borough and ZIP code
  filters, which would leave nothing to compare. Rodent numbers ignore the Cuisine filter: they belong
  to the building, not one restaurant.
- **Ties** share a rank, so the groups can be a little uneven (33, 30, 32, 31, 31 for A grades).

## 13. Checking the model against DuckDB

`scripts/check_model.py` runs queries through the model's export surface (`index.malloy`, with the
Malloy that ships with malloyyo, via `scripts/run_malloy.mjs`) and the same numbers in plain SQL
written separately from the city's rules, then compares them. On 2026-12-17 all 13 checks matched:

- inspections, closures, grade shares, scores, critical and pest rates (all, by borough, by year, the
  last 12 months);
- closures for each of 1,289 restaurants, and the 150 closed now;
- violations, critical violations and pest findings;
- the current grade of all 27,340 inspected restaurants and the latest score of 27,334;
- rodent inspections, active rat signs, passed, and buildings with active signs (all and last 12 months);
- every ZIP code area's numbers and its five ratings (177 areas).

Not checked here: how the ratings change when the Cuisine or date filter is set. That is checked
on the pages (stage 3 and 4).

## 14. Pages: Seattle Rent Check's frame, rebuilt for NYC

The pages reuse what worked in Seattle Rent Check (`dashboards/shared/`): a navy header with Title
Case page tabs, centered; one filter bar with **Clear filters** at the right; a pinned "Your
selection" panel; a short "How to use this page" box whose three steps jump to their sections; and
"About this data" collapsed under a one-line summary. CSS classes start with `nr-`.

- **One-row filter bar:** Borough, ZIP code, Cuisine, Find a restaurant, Time and Clear filters stay
  on one row at 1280 and 1440 px wide (checked); they wrap only below about 1100 px.
- **Time** is a switch, not a date picker: *Last 12 months* (default) or *Since 2022*. Both end at
  the newest inspection in the data, and the page says so ("last 12 months, to Dec 2026").
- **Tabs for later pages** (Grades & Scores, Violations & Pests, Closures) are shown but not
  clickable until stage 4. Restaurant search works; the restaurant pages come in stage 4.
- **No "0" while loading:** every query waits for the data dates, and every number shows "…" until
  its query is back (checked with a screenshot taken mid-load).
- **Preview:** the browser pane blocks `malloyyo dashboard dev`'s inner frame, so pages are checked on
  the built site (`scripts/bundle_site.py`, served locally), as the published site will run.

## 15. Two palettes; meanings never change

`shared/ui.jsx` has a `PALETTE` switch with two NYC-inspired options, colors only:
**A "Harbor"** (harbor navy and steel blue on white) and **B "Brownstone"** (brownstone and
limestone on warm off-white). The user picks one after stage 3. Only the frame changes between them.
These colors mean the same thing in both, on every page:

- **Better** is blue, **worse** is rust, **about average** is warm gray. Blue and orange stay apart
  for the common kinds of color blindness, and every step also has a word ("Much better" ...).
- **What you picked** is taxi yellow, drawn over a dark edge so it shows on any color. Nothing else
  uses it.
- **Not enough data** is near white with a dashed edge in legends, so it can't be mistaken for
  "about average".

## 16. Ratings read as better or worse, never higher or lower

For A grades a higher number is better; for closures, critical violations, pests and rat signs a
higher number is worse. So the pages never show "much higher" as the headline. The model's 0-4
ratings (#12) are turned into one direction: **Much better / Better / About average / Worse / Much
worse than most of NYC**, colored blue to rust. The underlying "much lower / much higher" wording is
only in the hover text and in "About this data". The cards say "Higher is better" or "Lower is
better" under each number.

## 17. The Overview page

- **Question headings with a one-sentence answer**, written from the data: "How are restaurants
  doing in New York City?" and "Which ZIP codes do better or worse?".
- **Four cards, each a different question:** restaurants with an A right now; inspections with a
  critical violation; closures by inspectors (and how many are still closed); restaurant buildings
  with rat signs. With a borough or ZIP code picked, each card adds the NYC number to compare.
- **The map** colors every ZIP code area by one of five ratings (A grades by default), in five steps.
  Next to it, a clickable list: the worst or best 10 (within the borough filter, if set). Hovering a
  list item outlines it on the map; clicking picks it (taxi yellow, map zooms in, "Your selection"
  shows it) and offers "Filter page to this ZIP code".
- **"Your selection"** is one slim line until a ZIP code is picked. Then it shows the ZIP code, its
  neighborhoods and borough, its five ratings, and a "Nearby" block (restaurants, closed now, most
  common cuisines).
- **Fewer rated areas in the last 12 months:** 100 of 177 ZIP code areas have enough inspections to
  compare in the last 12 months (157 with no date filter). The rest are shown as "not enough data".

## 18. One palette: Brownstone

Of the two palettes shown at stage 3, Brownstone was chosen (warm brown frame, teal accent). The
switch and the second palette are removed. The meaning colors (#15) don't change: blue is better,
rust is worse, taxi yellow is what you picked.

## 19. ZIP ratings use inspections since 2022

In the last 12 months only 100 of 177 ZIP code areas have enough inspections to compare; since 2022,
157 do. So the ZIP ratings, the map colors and the five ratings in "Your selection" always use
inspections since 2022 (Jan 2022 to the newest month). The cards and charts still follow the Time
switch. The map says so in a tag above it ("Rated on inspections since 2022 ...") and in the note
under the legend.

## 20. The map fits the five boroughs

Every map fits the box around NYC's ZIP code areas, so little of New Jersey or Long Island shows and
ZIP codes are bigger to click. The map measures its own width and is 760 px tall: taller than wide
at laptop widths, which suits the city's shape.

## 21. Trends start in January 2024

The city's file keeps only restaurants that are still open, so old months are thin: 20-365
inspections a month in 2022, 516-1,433 in 2023, 1,400+ from 2024. Monthly trends start in Jan 2024
and leave out the newest month, which is not complete. "Went up / down" compares the first three
months with the last three. Each chart says "Starts in Jan 2024: older months are thin."

## 22. The topic pages

- **Grades & Scores:** B or C right now, grade pending, average score, inspections in the C range;
  the grade mix, score bands, the A-grade trend, cuisines with the most and fewest A grades (30+
  graded restaurants; click one to filter), and restaurants graded C recently.
- **Violations & Pests:** violations per inspection, inspections that found pests, the pest found
  most often, rat signs at restaurant buildings; kinds of problems, the 10 most common violations
  (rust = critical, full wording on hover), pests found inside, the pest trend, rodent results and
  recent pest findings. The "Pests" violation group is called "Pests or what attracts them", since
  it includes gaps and garbage and so is higher than pests found.
- **Closures:** closed right now, closed twice or more, most common problem at closures, borough with
  the most closures (per 1,000 inspections; follows the Cuisine filter only); reasons, the trend, the
  boroughs and the 15 newest closures with "Still closed" or "Reopened".
- All pages share the frame, filters and "Your selection". Lists open the restaurant page.

## 23. The restaurant page

- **Find a Restaurant** with nothing picked shows a big search box and the 8 most recently inspected
  restaurants. The filter bar there is just the search, since the other filters don't apply.
- **A restaurant** shows its name, address, neighborhood and cuisine; an alert if it is closed now;
  four tiles (grade right now, newest score, times closed, rat signs at its building); its newest
  violations; a score chart; every inspection; and the rodent inspections of its building.
- **Scores leave out reopening visits.** They often score 0 and would suggest a big improvement. The
  "Newest score" tile and the chart use first visits and re-checks only; the table shows every visit.
- **Rat signs are for the building** (matched by building lot), which can hold several businesses and
  homes. The page says so each time.
- "Your selection" shows the restaurant's ZIP code.

## 24. A ZIP code map on every topic page

- **One shared map section** (`shared/zipmap.jsx`) on Overview, Grades, Violations and Closures:
  five stepped colors with a labeled legend, the "Rated on inspections since 2022" tag (#19), and a
  clickable Worst/Best 10 list beside it. Each page offers only its own measures: Grades = A grades;
  Violations = critical violations, pests, rat signs; Closures = closures; Overview = all five.
- **The borough bar chart on Closures is replaced by the ZIP map.** The "Borough with the most
  closures" card stays.
- **Restaurant dots on Closures:** the 149 restaurants closed right now that have a map location
  (150 are closed; one has no location). Dots are dark with a white ring, so they show on every step
  color, and can be turned off. Hover shows the name and "Closed since"; a click opens its page. No
  dots elsewhere: hundreds of C grades or pest findings would hide the ZIP colors.
- **A picked ZIP code follows you.** Clicking one on a map or list outlines it in taxi yellow, shows
  it in "Your selection", and is kept in the browser's session storage, so the other pages open with
  it picked. Clear filters (or clicking it again) clears it. The restaurant page always shows the
  restaurant's own ZIP code.
- Every map fits the five boroughs (#20).

## 25. Lists that name restaurants are fair to them

The lists of recent C grades, newest pest findings and newest closures (and the finder's "inspected
most recently") show for each restaurant:
- what was found and the inspection date ("Graded C Nov 23, 2026", "Pests found Dec 14, 2026",
  "Closed Dec 10, 2026 · Reopened");
- what happened since: "No inspection since", or "Inspected again Dec 12, 2026. Grade now: A."
  (or "Grade pending");
- its grade now, as the badge;
- a link to its page here, and "City record ↗": its rows in the city's own NYC Open Data file
  (43nn-pn8j, filtered to its ID). The city's ABCEats site has no link per restaurant (its pages use
  the grade-card number, not the restaurant ID), so the Open Data rows are the official record we can
  link. They are raw data, and the restaurant page says so.

## 26. An automatic page check

`scripts/check_pages.mjs` opens every page of a built site in headless Chrome at 1280 and 1440 px and
fails if:
- the filter bar takes more than one row or is wider than the page;
- the page scrolls sideways, a box sticks out of its card, or text is cut off;
- a visible sentence has more than 15 words. "About this data" is skipped, and so is the city's own
  wording (violation texts, restaurant names), marked `class="nr-city"`.
It passed on all six page views (Overview, Grades, Violations, Closures, the finder and a restaurant)
at both widths. As a test of the check itself, at 900 px it correctly reports the wrapped filter bar.

## 27. Privacy scan before going public

Before the repository was made public, its whole history was checked:
- **Commits:** every author and committer is the GitHub no-reply address (the owner's, or the
  refresh bot's). No personal email.
- **Files, every version:** no email address, personal name, or local folder path (searched for the
  owner's email and name, `C:/Users`, `OneDrive`, `AppData`).
- **Secrets, every version:** no GitHub, AWS, Slack or other tokens, private keys, or hard-coded
  passwords. The only token is an optional `SOCRATA_APP_TOKEN` read from a repository secret, and
  none is set (#3).
- **Data, every version:** no phone column; restaurants keep business data only; rodent inspections
  keep job ID, date, type, result and building lot, never an address (#2).
- Screenshots, local builds, `.claude/` and the raw downloads are not tracked (`.gitignore`).

## 28. Publishing on GitHub Pages

- **The site and its data are published together.** `site.yml` copies `data/*.parquet` into the
  site, and the pages read them from https://dnielen-oss.github.io/nyc-restaurant-check/data. The
  pages always match the data they were built with, and no second host is needed.
- **When:** on every push to main, by hand, and after each daily refresh (refresh.yml calls
  site.yml, because a push made by a workflow doesn't start other workflows).
- **Checked before publishing:** the pages are built against a local copy of the data, and
  `scripts/check_pages.mjs` (#26) runs on them. A failed check shows as a warning but doesn't stop
  the publish, so a wording problem never leaves the data out of date.
- malloyyo stays pinned at 0.2.81 in the workflow.
- The README says the site is independent and not made by or for the City of New York.
