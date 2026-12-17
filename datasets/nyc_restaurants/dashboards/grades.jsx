import React from "react";
import { filters, useGiven, useQuery, useUrlState } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, Switch, usePageData, ready, firstRow,
  fmt, fmt1, pct, fmtDay, fmtMonth, plural, picked, pickedZip,
} from "./shared/ui.jsx";
import { ChartCss, Bars, Trend, RestaurantList } from "./shared/charts.jsx";
import { SelectionPanel } from "./shared/selection.jsx";
import { ZipMapSection } from "./shared/zipmap.jsx";
import { trendChange, TREND_NOTE } from "./shared/trend.js";

// GRADES & SCORES page (queries in grades.malloy). A lower score is better; "Grade pending" is
// not a C. Words: "graded" = an A, B or C; "score" = points for problems found.

const GRADE_ORDER = ["A", "B", "C", "Grade pending", "Not yet graded", "Not inspected yet"];
const GRADE_COLOR = { A: C.steps[0], B: C.steps[2], C: C.steps[4] };
const GRADE_TEXT = {
  A: ["A", "Score 0–13 at its graded inspection."],
  B: ["B", "Score 14–27."],
  C: ["C", "Score 28 or more."],
  "Grade pending": ["Grade pending", "Can still challenge its grade. Not a C."],
  "Not yet graded": ["Not yet graded", "Inspected, but no letter grade yet."],
  "Not inspected yet": ["Not inspected yet", "New, or no inspection in the city's file."],
};

export default function Dashboard({ givens: rawGivens }) {
  const { datesQ, dates, period, givens, ratingGivens, wait, req } = usePageData(rawGivens);
  const gradeQ = useQuery(req("grade_cards"));
  const scoreQ = useQuery(req("score_cards"));
  const cityQ = useQuery(req("city_scores"));
  const mixQ = useQuery(req("grade_mix"));
  const bandQ = useQuery(req("score_bands"));
  const trendQ = useQuery(req("grade_trend"));
  const cuisineQ = useQuery(req("cuisine_grades"));
  const cQ = useQuery(req("c_restaurants"));
  const cuisineG = useGiven("CUISINE");
  const [order, setOrder] = useUrlState("order", "most");

  const zipsQ = useQuery(req("map_zips", ratingGivens));
  const boro = picked(rawGivens.BOROUGH), zip = pickedZip(rawGivens), cuisine = picked(rawGivens.CUISINE);
  const where = zip ? `ZIP code ${zip}` : boro || "New York City";
  const scoped = !!(zip || boro || cuisine);
  const g = wait ? null : firstRow(gradeQ), s = wait ? null : firstRow(scoreQ), city = wait ? null : firstRow(cityQ);
  const bands = wait ? null : ready(bandQ);
  const bandTotal = bands ? bands.reduce((t, r) => t + Number(r.inspection_count), 0) : 0;
  const cBand = bands ? bands.find((r) => r.score_band.startsWith("C")) : null;
  const cShare = bands && bandTotal ? Number(cBand ? cBand.inspection_count : 0) / bandTotal : null;

  // Current grade mix, in a fixed order.
  const mix = wait ? null : ready(mixQ);
  const mixTotal = mix ? mix.reduce((t, r) => t + Number(r.restaurant_count), 0) : 0;
  const mixRows = mix ? GRADE_ORDER.map((k) => mix.find((r) => r.current_grade === k)).filter(Boolean).map((r) => ({
    key: r.current_grade, label: GRADE_TEXT[r.current_grade][0], sub: GRADE_TEXT[r.current_grade][1],
    value: Number(r.restaurant_count), text: fmt(r.restaurant_count), color: GRADE_COLOR[r.current_grade] || C.faint,
    title: `${fmt(r.restaurant_count)} restaurants (${pct(r.restaurant_count / mixTotal)})`,
  })) : null;

  const trend = wait ? null : ready(trendQ);
  const points = trend ? trend.filter((r) => Number(r.graded_count) >= 30).map((r) => ({ x: String(r.trend_month).slice(0, 10), y: Number(r.grade_a_share), note: `of ${fmt(r.graded_count)} graded inspections` })) : null;
  const change = trend ? trendChange(trend, "grade_a_share", "graded_count") : null;

  const cuis = wait ? null : ready(cuisineQ);
  const cuisRows = cuis ? (order === "most" ? cuis : [...cuis].reverse()).slice(0, 12).map((r) => ({
    key: r.cuisine, label: r.cuisine, value: Number(r.current_a_share), text: pct(r.current_a_share),
    sub: `${fmt(r.graded_restaurants)} graded restaurants`, color: C.navy,
    title: `Show only ${r.cuisine} restaurants`, onClick: () => cuisineG.set(filters.oneOf(r.cuisine)),
  })) : null;

  const cRows = wait ? null : ready(cQ);
  const errors = [zipsQ, datesQ, gradeQ, scoreQ, cityQ, mixQ, bandQ, trendQ, cuisineQ, cQ].map((x) => x.error);
  const nyc = (txt) => (scoped && city ? txt : "");

  return (
    <PageShell current="grades" filtersBar={<FilterBar givens={rawGivens} period={period} />}
               panel={<SelectionPanel givens={ratingGivens} ratingLabel={period.ratingLabel} />}>
      <ChartCss />
      <header>
        <h1>What grades do restaurants get?</h1>
        <p className="nr-lead">Every restaurant gets a letter grade from its inspection score.</p>
      </header>
      <HowTo steps={[
        { text: "Pick a borough, ZIP code or cuisine.", target: "filters" },
        { text: "Compare grades and scores.", target: "glance" },
        { text: "Open a restaurant with a C.", target: "c-list" },
      ]} words={[
        ["Score", " points for problems found; lower is better."],
        ["A", " 0–13 points."],
        ["B", " 14–27."],
        ["C", " 28 or more."],
        ["Grade pending", " not a C."],
      ]} />
      <FriendlyError errors={errors} />

      <h2 className="nr-h2" id="glance">How do restaurants score in {where}?</h2>
      <p className="nr-answer" style={{ margin: 0 }}>{s && cShare != null ? `About 1 in ${fmt(1 / Math.max(cShare, 0.001))} scored inspections reached the C range. Time: ${period.label}.` : "…"}</p>
      <div className="nr-tiles">
        <Tile q="Restaurants with a B or C right now" loading={!g} value={g ? pct(g.bc_share) : "…"}
              line={g ? `${fmt(g.current_b_count)} with a B and ${fmt(g.current_c_count)} with a C.` : ""}
              compare={g ? `Of ${plural(g.graded_restaurants, "graded restaurant")}. Lower is better.` : ""} />
        <Tile q="Grade pending right now" loading={!g} value={g ? fmt(g.current_pending_count) : "…"} unit="restaurants"
              line={g ? "They can still challenge their grade." : ""} compare={g ? "Grade pending is not a C." : ""} />
        <Tile q="Average inspection score" loading={!s} value={s ? fmt1(s.avg_score) : "…"} unit="points"
              line={s ? `At ${plural(s.inspection_count, "scored inspection")}, ${period.label}.` : ""}
              compare={s ? `${nyc(`NYC: ${fmt1(city && city.avg_score)}. `)}Lower is better.` : ""} />
        <Tile q="Inspections in the C range" loading={!bands} value={bands ? pct(cShare) : "…"}
              line={bands ? `${fmt(cBand ? cBand.inspection_count : 0)} scored 28 points or more, ${period.label}.` : ""}
              compare={bands ? "A first-visit score this high means a re-check." : ""} />
      </div>

      <section className="nr-card" id="mix">
        <h3>What grade does each restaurant have right now?</h3>
        <p className="nr-answer">{g ? `${fmt(g.current_a_count)} have an A and ${fmt(g.current_c_count)} have a C.` : "…"}</p>
        <Bars rows={mixRows} loading={!mixRows} />
        <p className="nr-note">Each restaurant's newest grade. All time: grades don't follow the Time filter.</p>
      </section>

      <div className="nr-two">
        <section className="nr-card" id="scores">
          <h3>How do inspection scores spread out?</h3>
          <p className="nr-answer">{bands && bandTotal ? `${pct(Number((bands.find((r) => r.score_band.startsWith("A")) || {}).inspection_count || 0) / bandTotal)} of scored inspections were in the A range.` : "…"}</p>
          <Bars loading={!bands} rows={bands ? bands.map((r) => ({
            key: r.score_band, label: r.score_band.replace(" range", " range,").replace("(", "").replace(")", " points").replace("-", "–"),
            value: Number(r.inspection_count), text: pct(Number(r.inspection_count) / bandTotal),
            color: r.score_band.startsWith("A") ? C.steps[0] : r.score_band.startsWith("B") ? C.steps[2] : C.steps[4],
            title: `${fmt(r.inspection_count)} inspections`,
          })) : null} />
          <p className="nr-note">Every inspection with a score, {period.label}. Lower is better.</p>
        </section>
        <section className="nr-card" id="trend">
          <h3>Are A grades getting more common?</h3>
          <p className="nr-answer">{change ? change.text("A grades", pct) : "…"}</p>
          <Trend loading={!points} points={points} show={pct} color={C.steps[0]} zeroBased={false}
                 label="Share of graded inspections that gave an A, by month" note={`Share of graded inspections that gave an A, by month. ${TREND_NOTE}`} />
        </section>
      </div>

      <section className="nr-card" id="cuisines">
        <h3>Which cuisines get the most A grades?</h3>
        <p className="nr-answer">{cuisine ? `Showing ${cuisine} only. Clear the Cuisine filter to compare cuisines.`
          : cuis && cuis.length > 1 ? `${cuis[0].cuisine} leads with ${pct(cuis[0].current_a_share)}. ${cuis[cuis.length - 1].cuisine} has the fewest: ${pct(cuis[cuis.length - 1].current_a_share)}.` : "…"}</p>
        <div className="nr-mapctl">
          <span className="nr-flabel">Show</span>
          <Switch small label="Order" value={order} onChange={setOrder} options={[["most", "Most A grades"], ["fewest", "Fewest A grades"]]} />
        </div>
        <Bars rows={cuisRows} loading={!cuisRows} max={1} empty="No cuisine has 30 graded restaurants with these filters." />
        <p className="nr-note">Share of graded restaurants with an A right now. Cuisines with 30 or more graded restaurants. Click one to filter the page.</p>
      </section>

      <ZipMapSection title="Which ZIP codes have the most A grades?" measures={["grade"]} zips={wait ? null : ready(zipsQ)}
                     boro={boro} zipFilter={zip} cuisine={cuisine} period={period.ratingLabel} />

      <section className="nr-card" id="c-list">
        <h3>Which restaurants have a C right now?</h3>
        <p className="nr-answer">{g ? (Number(g.current_c_count) ? `${plural(g.current_c_count, "restaurant")} here. The newest are below.` : "None with these filters.") : "…"}</p>
        <RestaurantList loading={!cRows} rows={cRows ? cRows.map((r) => ({ ...r, what: "Graded C", date: r.grade_date, extra: r.latest_score != null ? `newest score ${r.latest_score}` : null })) : null}
                        empty="No restaurant has a C with these filters." />
        <p className="nr-note">A C stays until the next graded visit. Click a restaurant for all its inspections.</p>
      </section>

      <AboutBox summary={<>Grades come from the city's restaurant inspections. Newest inspection {dates ? fmtDay(dates.newest_inspection) : "…"}.</>}
        groups={[
          { title: "How grades work", items: [
            "Inspectors add points for each problem. A lower score is better.",
            "0–13 points is an A, 14–27 a B, 28 or more a C.",
            "A score of 14 or more at a first visit means a re-check. The grade comes from the re-check.",
            "“Grade pending” means it can challenge a B or C. It is not a C.",
            "Only some inspections give a grade, so grade shares count graded inspections only.",
          ] },
          { title: "Time", items: [
            <>The cards follow the Time filter: {period.label}.</>,
            "“Right now” is each restaurant's newest grade, whenever it was given.",
            "The trend starts in Jan 2024. Older months are thin.",
            "Restaurants that close for good drop out of the city's file.",
          ] },
        ]} />
    </PageShell>
  );
}
