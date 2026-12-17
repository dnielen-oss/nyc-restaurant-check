"""Check the Malloy model's numbers against plain DuckDB SQL written separately (DECISIONS.md #13).

    python scripts/check_model.py

Each check runs one query through the model's export surface (datasets/nyc_restaurants/index.malloy,
via scripts/run_malloy.mjs) and the same number in SQL straight from data/*.parquet, and compares
them. Row-level checks (every restaurant's current grade, every ZIP code area's rating) compare whole
tables. Exits 1 if anything differs.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
MODEL = "datasets/nyc_restaurants/index.malloy"
con = duckdb.connect()
con.sql("SET VARIABLE d = 'data'")
D = (ROOT / "data").as_posix()

failures = []


def malloy(text):
    r = subprocess.run(["node", "scripts/run_malloy.mjs", MODEL, text], cwd=ROOT, capture_output=True, text=True,
                       encoding="utf-8")
    if r.returncode:
        raise RuntimeError(f"Malloy failed: {r.stderr.strip()}\n{text}")
    return json.loads(r.stdout)


def sql(text):
    rel = con.sql(text.replace("{D}", D))
    cols = rel.columns
    return [dict(zip(cols, row)) for row in rel.fetchall()]


def same(a, b):
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return math.isclose(float(a), float(b), rel_tol=1e-9, abs_tol=1e-9)
    return str(a)[:10] == str(b)[:10] if hasattr(b, "isoformat") or hasattr(a, "isoformat") else a == b


def check(name, m_text, s_text, key=None):
    m, s = malloy(m_text), sql(s_text)
    if key:
        m = {tuple(str(r[k]) for k in key): r for r in m}
        s = {tuple(str(r[k]) for k in key): r for r in s}
        bad = [k for k in set(m) | set(s) if k not in m or k not in s
               or any(not same(m[k][c], s[k][c]) for c in s[k] if c in m[k])]
        print(f"{'OK ' if not bad else 'BAD'} {name}: {len(s):,} rows compared" + (f", {len(bad):,} differ" if bad else ""))
        if bad:
            for k in sorted(bad)[:5]:
                print(f"      {k}: model {m.get(k)} / sql {s.get(k)}")
            failures.append(name)
        return
    m, s = m[0], s[0]
    diffs = [c for c in s if not same(m.get(c), s[c])]
    shown = ", ".join(f"{c}={s[c]:,.4f}" if isinstance(s[c], float) else f"{c}={s[c]:,}" if isinstance(s[c], int)
                      else f"{c}={s[c]}" for c in s)
    print(f"{'OK ' if not diffs else 'BAD'} {name}: {shown}")
    for c in diffs:
        print(f"      {c}: model {m.get(c)} / sql {s[c]}")
    if diffs:
        failures.append(name)


# ── Plain SQL building blocks, written from the city's rules, not from the model ─────────────
con.sql(f"""
CREATE TABLE insp AS
SELECT camis, inspection_date, inspection_type,
       any_value(score) AS score, any_value(grade) AS grade, any_value(grade_date) AS grade_date,
       any_value(action) AS action,
       count(violation_description) AS n_viol,
       count(*) FILTER (WHERE critical_flag = 'Critical') AS n_crit,
       count(*) FILTER (WHERE regexp_matches(lower(violation_description),
         'evidence of (mice|rats|roaches|flying insects)|live (mice|rats|roaches)|filth flies')) AS n_pest,
       count(*) AS n_rows
FROM '{D}/inspection_rows.parquet'
GROUP BY ALL;

-- closure rule, as in the earlier dashboard's build script
CREATE TABLE starts AS
WITH ev AS (
  SELECT *, CASE WHEN action LIKE 'Establishment Closed%' OR action LIKE 'Establishment re-closed%' THEN 'closed'
                 WHEN action LIKE 'Establishment re-opened%' THEN 'reopened' END AS event
  FROM insp
), e AS (
  SELECT *, lag(event) OVER (PARTITION BY camis ORDER BY inspection_date, event = 'reopened', n_rows DESC,
                                                     inspection_type) AS prev
  FROM ev WHERE event IS NOT NULL
)
SELECT camis, inspection_date, inspection_type FROM e WHERE event = 'closed' AND (prev IS NULL OR prev = 'reopened');

CREATE TABLE insp2 AS
SELECT i.*, s.camis IS NOT NULL AS is_closure,
       CASE grade WHEN 'A' THEN 'A' WHEN 'B' THEN 'B' WHEN 'C' THEN 'C' WHEN 'Z' THEN 'Grade pending'
                  WHEN 'P' THEN 'Grade pending' WHEN 'N' THEN 'Not yet graded' ELSE 'No grade' END AS grade_name
FROM insp i LEFT JOIN starts s USING (camis, inspection_date, inspection_type);

CREATE TABLE cur AS
SELECT camis, grade_name AS current_grade FROM (
  SELECT camis, grade_name, row_number() OVER (PARTITION BY camis ORDER BY grade_date DESC NULLS LAST,
                                               inspection_date DESC, grade_name) AS rn
  FROM insp2 WHERE grade_name <> 'No grade') WHERE rn = 1;

CREATE TABLE info AS SELECT *, newest_inspection - INTERVAL 12 MONTH + INTERVAL 1 DAY AS from12 FROM '{D}/build_info.parquet';
CREATE TABLE rod AS SELECT * FROM '{D}/rodent_inspections.parquet';
CREATE TABLE rest AS SELECT * FROM '{D}/restaurants.parquet';
""")

# ── Inspections ────────────────────────────────────────────────────────────────────────────
check("inspections: counts and rates",
      "run: inspections -> { aggregate: inspection_count, restaurant_count, closure_count, grade_a_share, avg_score, "
      "critical_rate, pest_rate, violations_per_inspection, closures_per_1000, restaurants_closed }",
      """SELECT count(*) AS inspection_count, count(DISTINCT camis) AS restaurant_count,
                count(*) FILTER (WHERE is_closure) AS closure_count,
                count(*) FILTER (WHERE grade_name = 'A') / count(*) FILTER (WHERE grade_name IN ('A','B','C')) AS grade_a_share,
                avg(score) AS avg_score,
                count(*) FILTER (WHERE n_crit > 0) / count(*) AS critical_rate,
                count(*) FILTER (WHERE n_pest > 0) / count(*) AS pest_rate,
                sum(n_viol) / count(*) AS violations_per_inspection,
                1000 * count(*) FILTER (WHERE is_closure) / count(*) AS closures_per_1000,
                count(DISTINCT camis) FILTER (WHERE is_closure) AS restaurants_closed
         FROM insp2""")

check("inspections by borough",
      "run: inspections -> { group_by: borough is restaurant.borough_name; aggregate: inspection_count, closure_count, grade_a_share, pest_rate }",
      """SELECT coalesce(r.borough, 'Unknown') AS borough, count(*) AS inspection_count,
                count(*) FILTER (WHERE is_closure) AS closure_count,
                count(*) FILTER (WHERE grade_name = 'A') / count(*) FILTER (WHERE grade_name IN ('A','B','C')) AS grade_a_share,
                count(*) FILTER (WHERE n_pest > 0) / count(*) AS pest_rate
         FROM insp2 i JOIN rest r USING (camis) GROUP BY 1""", key=["borough"])

check("closures by year",
      "run: inspections -> { group_by: inspection_year; aggregate: closure_count, inspection_count }",
      "SELECT year(inspection_date) AS inspection_year, count(*) FILTER (WHERE is_closure) AS closure_count, count(*) AS inspection_count FROM insp2 GROUP BY 1",
      key=["inspection_year"])

check("last 12 months",
      "run: inspections -> { where: is_last_12_months; aggregate: inspection_count, closure_count, grade_a_share }",
      """SELECT count(*) AS inspection_count, count(*) FILTER (WHERE is_closure) AS closure_count,
                count(*) FILTER (WHERE grade_name = 'A') / count(*) FILTER (WHERE grade_name IN ('A','B','C')) AS grade_a_share
         FROM insp2 WHERE inspection_date >= (SELECT from12 FROM info)""")

check("closures by restaurant",
      "run: inspections -> { where: is_closure; group_by: camis; aggregate: closure_count }",
      "SELECT camis, count(*) AS closure_count FROM insp2 WHERE is_closure GROUP BY 1", key=["camis"])

# ── Violations ─────────────────────────────────────────────────────────────────────────────
check("violations: counts",
      "run: violations -> { aggregate: violation_count, critical_violation_count, pest_finding_count, critical_share }",
      f"""SELECT count(violation_description) AS violation_count,
                 count(*) FILTER (WHERE critical_flag = 'Critical') AS critical_violation_count,
                 count(*) FILTER (WHERE regexp_matches(lower(violation_description),
                   'evidence of (mice|rats|roaches|flying insects)|live (mice|rats|roaches)|filth flies')) AS pest_finding_count,
                 count(*) FILTER (WHERE critical_flag = 'Critical') / count(violation_description) AS critical_share
          FROM '{D}/inspection_rows.parquet'""")

# ── Restaurants ────────────────────────────────────────────────────────────────────────────
check("current grade of every restaurant",
      "run: restaurants -> { where: is_inspected; group_by: camis, current_grade }",
      "SELECT i.camis, coalesce(c.current_grade, 'No grade yet') AS current_grade FROM (SELECT DISTINCT camis FROM insp2) i LEFT JOIN cur c USING (camis)",
      key=["camis"])

check("restaurants: grades, closures, rodents",
      "run: restaurants -> { aggregate: restaurant_count, inspected_count, current_a_share, current_a_count, current_b_count, "
      "current_c_count, current_pending_count, ever_closed_count, building_active_signs_count }",
      """SELECT (SELECT count(*) FROM rest) AS restaurant_count,
                (SELECT count(DISTINCT camis) FROM insp2) AS inspected_count,
                count(*) FILTER (WHERE current_grade = 'A') / count(*) FILTER (WHERE current_grade IN ('A','B','C')) AS current_a_share,
                count(*) FILTER (WHERE current_grade = 'A') AS current_a_count,
                count(*) FILTER (WHERE current_grade = 'B') AS current_b_count,
                count(*) FILTER (WHERE current_grade = 'C') AS current_c_count,
                count(*) FILTER (WHERE current_grade = 'Grade pending') AS current_pending_count,
                (SELECT count(DISTINCT camis) FROM insp2 WHERE is_closure) AS ever_closed_count,
                (SELECT count(*) FROM rest WHERE bbl IN (SELECT bbl FROM rod
                   WHERE result LIKE '%Rat Activity%' AND inspection_date >= (SELECT from12 FROM info))) AS building_active_signs_count
         FROM cur""")

check("latest score of every restaurant",
      "run: restaurant_status -> { where: latest_score is not null; group_by: camis, latest_score }",
      """SELECT camis, score AS latest_score FROM (SELECT camis, score, row_number() OVER (PARTITION BY camis
           ORDER BY inspection_date DESC, score DESC) AS rn FROM insp2 WHERE score IS NOT NULL) WHERE rn = 1""",
      key=["camis"])

check("restaurants closed at their newest closed/re-opened event",
      "run: restaurants -> { where: is_closed_now; group_by: camis }",
      """SELECT camis FROM (
           SELECT camis, event, row_number() OVER (PARTITION BY camis ORDER BY inspection_date DESC,
             event = 'reopened' DESC, n_rows, inspection_type DESC) AS rn
           FROM (SELECT *, CASE WHEN action LIKE 'Establishment Closed%' OR action LIKE 'Establishment re-closed%' THEN 'closed'
                                WHEN action LIKE 'Establishment re-opened%' THEN 'reopened' END AS event FROM insp)
           WHERE event IS NOT NULL) WHERE rn = 1 AND event = 'closed'""", key=["camis"])

# ── Rodents ────────────────────────────────────────────────────────────────────────────────
check("rodent inspections",
      "run: rodent_inspections -> { aggregate: rodent_inspection_count, active_signs_count, passed_count, "
      "failed_other_count, buildings_inspected, buildings_with_active_signs }",
      """SELECT count(*) FILTER (WHERE inspection_type IN ('Initial','Compliance')) AS rodent_inspection_count,
                count(*) FILTER (WHERE result LIKE '%Rat Activity%') AS active_signs_count,
                count(*) FILTER (WHERE result = 'Passed') AS passed_count,
                count(*) FILTER (WHERE result = 'Failed for Other Reason') AS failed_other_count,
                count(DISTINCT bbl) FILTER (WHERE inspection_type IN ('Initial','Compliance')) AS buildings_inspected,
                count(DISTINCT bbl) FILTER (WHERE result LIKE '%Rat Activity%') AS buildings_with_active_signs
         FROM rod""")

check("buildings with active rat signs, last 12 months",
      "run: buildings -> { aggregate: building_count, buildings_with_active_signs_12m }",
      """SELECT count(DISTINCT bbl) AS building_count,
                count(DISTINCT bbl) FILTER (WHERE bbl IN (SELECT bbl FROM rod WHERE result LIKE '%Rat Activity%'
                  AND inspection_date >= (SELECT from12 FROM info))) AS buildings_with_active_signs_12m
         FROM rest WHERE bbl IS NOT NULL""")

# ── ZIP code areas and ratings (no filters) ───────────────────────────────────────────────
con.sql("""
CREATE TABLE zs AS
WITH i AS (
  SELECT r.zip_area, count(DISTINCT camis) AS restaurants, count(*) AS inspection_count,
         count(*) FILTER (WHERE grade_name IN ('A','B','C')) AS graded_count,
         count(*) FILTER (WHERE grade_name = 'A') / nullif(count(*) FILTER (WHERE grade_name IN ('A','B','C')), 0) AS grade_a_share,
         count(*) FILTER (WHERE is_closure) AS closure_count,
         1000 * count(*) FILTER (WHERE is_closure) / count(*) AS closures_per_1000,
         count(*) FILTER (WHERE n_pest > 0) / count(*) AS pest_rate,
         count(*) FILTER (WHERE n_crit > 0) / count(*) AS critical_rate
  FROM insp2 JOIN rest r USING (camis) WHERE r.zip_area IS NOT NULL GROUP BY 1
), rb AS (
  SELECT DISTINCT bbl, max(zip_area) OVER (PARTITION BY bbl) AS zip_area FROM rest WHERE bbl IS NOT NULL
), ro AS (
  SELECT rb.zip_area, count(DISTINCT bbl) FILTER (WHERE inspection_type IN ('Initial','Compliance')) AS bi,
         count(DISTINCT bbl) FILTER (WHERE result LIKE '%Rat Activity%') AS ba
  FROM rod JOIN rb USING (bbl) WHERE rb.zip_area IS NOT NULL GROUP BY 1
), z AS (
  SELECT za.zip_area, i.*, ro.bi, ro.ba, ro.ba / nullif(ro.bi, 0) AS building_active_share,
         coalesce(i.inspection_count, 0) >= 100 AND coalesce(i.graded_count, 0) >= 20 AS is_rated,
         coalesce(ro.bi, 0) >= 20 AS is_rodent_rated
  FROM 'data/zip_areas.parquet' za LEFT JOIN i USING (zip_area) LEFT JOIN ro USING (zip_area)
)
SELECT zip_area, coalesce(closure_count, 0) AS closure_count, grade_a_share, closures_per_1000, building_active_share,
  CASE WHEN is_rated THEN least(4, floor(5 * (rank() OVER (PARTITION BY is_rated ORDER BY grade_a_share) - 1)
       / count(*) OVER (PARTITION BY is_rated))) END AS grade_rating,
  CASE WHEN is_rated THEN least(4, floor(5 * (rank() OVER (PARTITION BY is_rated ORDER BY closures_per_1000) - 1)
       / count(*) OVER (PARTITION BY is_rated))) END AS closure_rating,
  CASE WHEN is_rated THEN least(4, floor(5 * (rank() OVER (PARTITION BY is_rated ORDER BY critical_rate) - 1)
       / count(*) OVER (PARTITION BY is_rated))) END AS critical_rating,
  CASE WHEN is_rated THEN least(4, floor(5 * (rank() OVER (PARTITION BY is_rated ORDER BY pest_rate) - 1)
       / count(*) OVER (PARTITION BY is_rated))) END AS pest_rating,
  CASE WHEN is_rodent_rated THEN least(4, floor(5 * (rank() OVER (PARTITION BY is_rodent_rated ORDER BY building_active_share) - 1)
       / count(*) OVER (PARTITION BY is_rodent_rated))) END AS rodent_rating
FROM z
""".replace("'data/", f"'{D}/"))
check("ZIP code areas: numbers and ratings",
      "run: zip_stats -> { select: zip_area, closure_count, grade_a_share, closures_per_1000, building_active_share, "
      "grade_rating, closure_rating, critical_rating, pest_rating, rodent_rating }",
      "SELECT * FROM zs", key=["zip_area"])

print()
if failures:
    print(f"{len(failures)} check(s) differ: {', '.join(failures)}")
    sys.exit(1)
print("All model numbers match DuckDB.")
