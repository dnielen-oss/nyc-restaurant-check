"""Build the site's Parquet files from data/raw/ (see fetch_raw.py) with DuckDB.

    python scripts/build_data.py

Writes data/:
  restaurants.parquet          one row per restaurant: name, address, cuisine, ZIP code area, neighborhood
  inspection_rows.parquet      one row per row of the city's file: an inspection and one violation it cited
  rodent_inspections.parquet   rodent inspections since 2022 at the building lots (BBL) of these restaurants
  zip_areas.parquet            one row per ZIP code area: borough, neighborhoods, residents, shape
  build_info.parquet           build date and data date ranges

What is NOT built here: grades, scores, closures (and the rule for when a closure starts), rates,
rodent results and every other count. They are defined in the Malloy model. This script only does what
needs outside files or maps: cleaning, point-in-area placement and names (DECISIONS.md #4).

Privacy: no phone numbers (not downloaded), no rodent inspector notes or addresses (DECISIONS.md #2).
"""
import sys
from datetime import date
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
RAW, DATA = (ROOT / "data" / "raw").as_posix(), ROOT / "data"
TODAY = date.today()

# Sanity floor for each table. The safety checks (check_data.py) also compare with the last commit.
MIN_ROWS = {"restaurants": 20_000, "inspection_rows": 200_000, "rodent_inspections": 50_000,
            "zip_areas": 170, "build_info": 1}

con = duckdb.connect()
con.sql("INSTALL spatial; LOAD spatial; SET geometry_always_xy = true;")

# --------------------------------------------------------------------------- restaurant file, cleaned
con.sql(f"""
CREATE TABLE src AS
SELECT
  trim(camis)                                                   AS camis,
  -- Names and streets sometimes have doubled spaces ("EAST  149 STREET").
  nullif(regexp_replace(trim(dba), '\\s+', ' ', 'g'), '')        AS dba,
  -- Borough names; '0' means missing.
  nullif(nullif(trim(boro), ''), '0')                           AS borough,
  nullif(trim(building), '')                                    AS building,
  nullif(regexp_replace(trim(street), '\\s+', ' ', 'g'), '')     AS street,
  nullif(trim(zipcode), '')                                     AS zipcode,
  nullif(trim(cuisine_description), '')                         AS cuisine,
  -- 1900-01-01 means "not inspected yet" (the city's data dictionary): store as NULL.
  nullif(TRY_CAST(left(inspection_date, 10) AS DATE), DATE '1900-01-01') AS inspection_date,
  nullif(trim(action), '')                                      AS action,
  nullif(trim(violation_code), '')                              AS violation_code,
  nullif(trim(violation_description), '')                       AS violation_description,
  nullif(trim(critical_flag), '')                               AS critical_flag,
  TRY_CAST(nullif(score, '') AS INTEGER)                        AS score,
  nullif(trim(grade), '')                                       AS grade,
  TRY_CAST(left(grade_date, 10) AS DATE)                        AS grade_date,
  TRY_CAST(left(record_date, 10) AS DATE)                       AS record_date,
  nullif(trim(inspection_type), '')                             AS inspection_type,
  -- 0 means "no location recorded", not a point in the Atlantic.
  nullif(TRY_CAST(nullif(latitude, '') AS DOUBLE), 0)           AS latitude,
  nullif(TRY_CAST(nullif(longitude, '') AS DOUBLE), 0)          AS longitude,
  nullif(trim(community_board), '')                             AS community_board,
  nullif(trim(council_district), '')                            AS council_district,
  nullif(trim(bin), '')                                         AS bin,
  -- A BBL is 10 digits; the file has a few placeholders such as '1' or '5000000000'.
  CASE WHEN regexp_full_match(trim(bbl), '[1-5][0-9]{{9}}') AND trim(bbl) NOT LIKE '_000000000'
       THEN trim(bbl) END                                       AS bbl
FROM read_csv('{RAW}/restaurant_inspections.csv', header = true, all_varchar = true)
""")

# --------------------------------------------------------------------------- shapes
con.sql(f"""
CREATE TABLE zip_shapes AS
SELECT modzcta AS zip_area, zcta AS zip_codes, TRY_CAST(pop_est AS INTEGER) AS residents, ST_MakeValid(geom) AS geom
FROM ST_Read('{RAW}/zip_areas.geojson')
WHERE modzcta <> '99999'
""")
con.sql(f"""
CREATE TABLE ntas AS
SELECT nta2020, ntaname AS neighborhood, boroname AS borough, ntatype, ST_MakeValid(geom) AS geom
FROM ST_Read('{RAW}/ntas_2020.geojson')
""")

# The ZIP codes each ZIP code area holds ("10001, 10118" are both in area 10001).
con.sql("""
CREATE TABLE zip_lookup AS
SELECT DISTINCT trim(z) AS zipcode, zip_area
FROM zip_shapes, unnest(string_split(zip_codes, ',')) AS t(z)
""")

# --------------------------------------------------------------------------- restaurants
# One row per restaurant, from its newest row (names, cuisines and addresses can change).
con.sql("""
CREATE TABLE latest AS
SELECT * EXCLUDE (rn) FROM (
  SELECT *, row_number() OVER (PARTITION BY camis
                               ORDER BY inspection_date DESC NULLS LAST, record_date DESC, dba, street) AS rn
  FROM src)
WHERE rn = 1
""")
con.sql("""
CREATE TABLE restaurants AS
WITH pt AS (
  SELECT l.*, CASE WHEN latitude IS NOT NULL THEN ST_Point(longitude, latitude) END AS pt FROM latest l
),
by_point AS (
  SELECT pt.camis, any_value(z.zip_area) AS zip_area_by_point
  FROM pt JOIN zip_shapes z ON ST_Contains(z.geom, pt.pt)
  GROUP BY pt.camis
),
hood AS (
  SELECT pt.camis, any_value(n.neighborhood) AS neighborhood, any_value(n.nta2020) AS nta2020
  FROM pt JOIN ntas n ON ST_Contains(n.geom, pt.pt)
  GROUP BY pt.camis
)
SELECT
  l.camis,
  l.dba AS name,
  l.borough,
  l.building,
  l.street,
  concat_ws(' ', l.building, l.street) AS address,
  l.zipcode,
  -- The ZIP code area: from the restaurant's own ZIP code, or from its map point when the ZIP code
  -- isn't one of the city's ZIP code areas (DECISIONS.md #5).
  coalesce(k.zip_area, b.zip_area_by_point) AS zip_area,
  CASE WHEN k.zip_area IS NOT NULL THEN 'ZIP code'
       WHEN b.zip_area_by_point IS NOT NULL THEN 'map point' END AS zip_area_from,
  h.neighborhood,
  h.nta2020,
  l.cuisine,
  l.latitude,
  l.longitude,
  l.bbl,
  l.bin,
  l.community_board,
  l.council_district
FROM latest l
LEFT JOIN zip_lookup k ON k.zipcode = l.zipcode
LEFT JOIN by_point b ON b.camis = l.camis
LEFT JOIN hood h ON h.camis = l.camis
ORDER BY l.camis
""")

# --------------------------------------------------------------------------- inspection rows
# The city's grain, kept as is: one row per violation cited at an inspection (or one row for an
# inspection with no violation). Restaurant details live in restaurants.parquet.
# Rows with no inspection date are restaurants not inspected yet; they stay in restaurants only.
con.sql("""
CREATE TABLE inspection_rows AS
SELECT camis, inspection_date, inspection_type, action, violation_code, violation_description,
       critical_flag, score, grade, grade_date
FROM src
WHERE inspection_date IS NOT NULL
ORDER BY ALL
""")

# --------------------------------------------------------------------------- rodent inspections
# Only building lots that hold one of these restaurants. A lot can hold several businesses
# (DECISIONS.md #6).
con.sql(f"""
CREATE TABLE rodent_inspections AS
SELECT nullif(trim(job_id), '') AS job_id,
       TRY_CAST(left(inspection_date, 10) AS DATE) AS inspection_date,
       nullif(trim(inspection_type), '') AS inspection_type,
       nullif(trim(result), '') AS result,
       trim(bbl) AS bbl
FROM read_csv('{RAW}/rodent_inspections.csv', header = true, all_varchar = true)
WHERE trim(bbl) IN (SELECT bbl FROM restaurants WHERE bbl IS NOT NULL)
  AND TRY_CAST(left(inspection_date, 10) AS DATE) <= DATE '{TODAY}'
ORDER BY ALL
""")

# --------------------------------------------------------------------------- ZIP code areas
# Neighborhoods: the city's 2020 neighborhood areas (NTAs) that cover at least 15% of the ZIP code
# area, largest first, at most 3. Parks, cemeteries and airports are left out of the names
# (DECISIONS.md #7). Borough: the one covering most of the area.
con.sql("""
CREATE TABLE zip_areas AS
WITH proj AS (
  SELECT zip_area, zip_codes, residents, geom,
         ST_Area(ST_Transform(geom, 'EPSG:4326', 'EPSG:2263')) AS area_sqft
  FROM zip_shapes
),
overlap AS (
  SELECT p.zip_area, n.neighborhood, n.borough, n.ntatype,
         ST_Area(ST_Transform(ST_Intersection(p.geom, n.geom), 'EPSG:4326', 'EPSG:2263')) / p.area_sqft AS share
  FROM proj p JOIN ntas n ON ST_Intersects(p.geom, n.geom)
),
names AS (
  SELECT zip_area,
         string_agg(neighborhood, ', ' ORDER BY share DESC, neighborhood) AS neighborhoods
  FROM (SELECT *, row_number() OVER (PARTITION BY zip_area ORDER BY share DESC, neighborhood) AS rk
        FROM overlap WHERE ntatype = '0' AND share >= 0.15)
  WHERE rk <= 3
  GROUP BY zip_area
),
biggest AS (  -- when no residential neighborhood covers 15%, use the largest one of any kind
  SELECT zip_area, arg_max(neighborhood, share) AS neighborhood FROM overlap GROUP BY zip_area
),
boro AS (
  SELECT zip_area, arg_max(borough, s) AS borough
  FROM (SELECT zip_area, borough, sum(share) AS s FROM overlap GROUP BY ALL) GROUP BY zip_area
)
SELECT p.zip_area,
       p.zip_codes,
       b.borough,
       coalesce(nm.neighborhoods, bg.neighborhood) AS neighborhoods,
       p.residents,
       round(p.area_sqft * 0.09290304 / 1e6, 2) AS area_km2,
       ST_AsGeoJSON(ST_ReducePrecision(ST_SimplifyPreserveTopology(p.geom, 0.0001), 0.00001)) AS shape_geojson
FROM proj p
LEFT JOIN names nm USING (zip_area)
LEFT JOIN biggest bg USING (zip_area)
LEFT JOIN boro b USING (zip_area)
ORDER BY p.zip_area
""")

# --------------------------------------------------------------------------- build info
con.sql(f"""
CREATE TABLE build_info AS
SELECT DATE '{TODAY}' AS built_on,
       (SELECT max(record_date) FROM src) AS city_file_date,
       (SELECT max(inspection_date) FROM inspection_rows) AS newest_inspection,
       (SELECT min(inspection_date) FROM rodent_inspections) AS rodents_from,
       (SELECT max(inspection_date) FROM rodent_inspections) AS newest_rodent_inspection
""")

# --------------------------------------------------------------------------- write + sanity checks
problems = []
for table, floor in MIN_ROWS.items():
    n = con.sql(f"SELECT count(*) FROM {table}").fetchall()[0][0]
    if n < floor:
        problems.append(f"{table}: {n:,} rows, fewer than the minimum {floor:,}")
    con.sql(f"COPY {table} TO '{(DATA / table).as_posix()}.parquet' "
            "(FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)")
    print(f"  {table}: {n:,} rows")

r, placed, hood = con.sql("""
SELECT count(*), count(zip_area), count(neighborhood) FROM restaurants
""").fetchall()[0]
print(f"  restaurants with a ZIP code area: {placed:,} of {r:,}; with a neighborhood: {hood:,}")
if placed < 0.97 * r:
    problems.append(f"only {placed:,} of {r:,} restaurants got a ZIP code area")

for p in problems:
    print(f"::error::{p}")
sys.exit(1 if problems else 0)
