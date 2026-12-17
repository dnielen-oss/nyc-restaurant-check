import React, { useMemo } from "react";
import { useQuery } from "@malloyyo/dashboard";
import {
  C, PageShell, FilterBar, HowTo, AboutBox, FriendlyError, Tile, RestaurantSearch, usePageData, ready, firstRow,
  fmt, fmtDay, plural, picked, titleCase, rgba,
} from "./shared/ui.jsx";
import { ChartCss, Trend, GradeBadge, RestaurantList, Placeholder, cityRecordUrl } from "./shared/charts.jsx";
import { SelectionPanel } from "./shared/selection.jsx";

// RESTAURANT page (queries in restaurant.malloy): one restaurant, picked by search or from a list
// (RESTAURANT = its CAMIS id). Rodent results are for its building lot: always "at this building".

const STAGE = { "Initial": "First visit", "Re-inspection": "Re-check", "Reopening": "Reopening visit", "Compliance": "Follow-up" };
const visitName = (r) => (r.program === "Cycle inspection" ? STAGE[r.inspection_stage] || "Inspection" : r.program);
const RESULT = { "Violations cited": "Violations found", "No violations": "No violations", "Closed": "Closed", "Re-closed": "Kept closed", "Re-opened": "Reopened", "Other": "–" };

function Tag({ children, color, bg }) {
  return <span className="nr-tag" style={{ color, background: bg }}>{children}</span>;
}

// No restaurant picked: a big search box and a few recently inspected restaurants to try.
function Finder({ givens, req, wait }) {
  const exQ = useQuery(req("rest_examples"));
  const ex = wait ? null : ready(exQ);
  return (
    <>
      <header>
        <h1>Look up a restaurant</h1>
        <p className="nr-lead">See its grade, inspections and closures. Type at least 3 letters.</p>
      </header>
      <section className="nr-card" id="search">
        <h3>Which restaurant?</h3>
        <RestaurantSearch givens={givens} big />
        <p className="nr-note">Search by name or street address. Pick one from the list.</p>
      </section>
      <section className="nr-card" id="examples">
        <h3>Inspected most recently</h3>
        <RestaurantList loading={!ex} rows={ex ? ex.map((r) => ({ ...r, what: "Inspected", date: r.newest, newest_inspection: r.newest })) : null} />
      </section>
    </>
  );
}

export default function Dashboard({ givens: rawGivens }) {
  const { datesQ, dates, period, givens, ratingGivens, wait, req } = usePageData(rawGivens);
  const camis = picked(rawGivens.RESTAURANT);
  const r = (name) => (wait || !camis ? { skip: true } : { query: name, givens });
  const infoQ = useQuery(r("rest_info"));
  const inspQ = useQuery(r("rest_inspections"));
  const violQ = useQuery(r("rest_violations"));
  const ratQ = useQuery(r("rest_rodents"));
  const info = camis && !wait ? firstRow(infoQ) : null;
  const notFound = camis && !wait && !infoQ.loading && infoQ.rows && !infoQ.rows.length && !infoQ.error;
  const insp = camis && !wait ? ready(inspQ) : null;
  const viol = camis && !wait ? ready(violQ) : null;
  const rats = camis && !wait ? ready(ratQ) : null;

  // The newest inspection that found violations, and what it found (critical first).
  const latest = useMemo(() => {
    if (!viol || !viol.length) return null;
    const day = String(viol[0].inspection_date).slice(0, 10);
    return { day, rows: viol.filter((v) => String(v.inspection_date).slice(0, 10) === day) };
  }, [viol]);
  const points = insp ? insp.filter((x) => x.inspection_score != null && x.program === "Cycle inspection" && (x.inspection_stage === "Initial" || x.inspection_stage === "Re-inspection")).slice().reverse()
    .map((x) => ({ x: String(x.inspection_date).slice(0, 10), y: Number(x.inspection_score), note: "points" })) : null;
  // Newest score at a first visit or re-check (reopening visits score 0 and would mislead).
  const scored = insp ? insp.find((x) => x.inspection_score != null && x.program === "Cycle inspection" && (x.inspection_stage === "Initial" || x.inspection_stage === "Re-inspection")) : null;
  const errors = [datesQ, infoQ, inspQ, violQ, ratQ].map((x) => x.error);
  const shares = info && Number(info.building_restaurants) > 1;
  const ratNow = info && Number(info.with_active_signs_12m) > 0;

  return (
    <PageShell current="restaurant" filtersBar={<FilterBar givens={rawGivens} restaurantOnly />}
               panel={<SelectionPanel givens={ratingGivens} ratingLabel={period.ratingLabel} fallbackZip={info ? info.zip_area : null} />}>
      <ChartCss />
      {!camis || notFound ? (
        <>
          {notFound ? <div className="nr-alert">We couldn't find that restaurant. It may have closed for good.</div> : null}
          <Finder givens={givens} req={req} wait={wait} />
        </>
      ) : (
        <>
          <header>
            <h1>{info ? titleCase(info.name) : "…"}</h1>
            <p className="nr-lead">{info ? <>{titleCase(info.address)}, {info.borough_name}{info.zip_area ? ` ${info.zip_area}` : ""}{info.neighborhood ? ` · ${info.neighborhood}` : ""} · {info.cuisine || "Cuisine not listed"}</> : "…"}</p>
            {info ? <p className="nr-note" style={{ margin: "4px 0 0" }}><a href={cityRecordUrl(info.camis)} target="_blank" rel="noopener noreferrer" style={{ color: C.accent }}>See the city's own record ↗</a> (NYC Open Data, raw data)</p> : null}
          </header>
          <HowTo steps={[
            { text: "Check its grade and score.", target: "glance" },
            { text: "See its newest violations.", target: "latest" },
            { text: "Read every inspection.", target: "history" },
          ]} words={[
            ["Score", " lower is better; 0–13 is an A."],
            ["Critical", " could make people sick."],
            ["Rat signs", " found at the building."],
          ]} />
          <FriendlyError errors={errors} />
          {info && info.is_closed_now ? (
            <div className="nr-alert"><b>Closed by inspectors on {fmtDay(info.last_closed)}.</b> It was still closed at its newest inspection.</div>
          ) : null}

          <h2 className="nr-h2" id="glance">How did it do at its inspections?</h2>
          <p className="nr-answer" style={{ margin: 0 }}>{info ? (info.is_inspected
            ? `Inspected ${plural(info.inspections, "time")}, newest on ${fmtDay(info.newest_inspection)}.` : "Not inspected yet.") : "…"}</p>
          <div className="nr-tiles">
            <Tile q="Grade right now" loading={!info}
                  value={info ? <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><GradeBadge grade={info.current_grade} size={44} />
                    {/^[ABC]$/.test(info.current_grade) ? null : <span style={{ fontSize: 20 }}>{info.current_grade}</span>}</span> : "…"}
                  line={info ? (info.grade_date ? `Given on ${fmtDay(info.grade_date)}.` : "No letter grade yet.") : ""}
                  compare={info && info.current_grade === "Grade pending" ? "Grade pending is not a C." : info ? "A is the best grade." : ""} />
            <Tile q="Newest score" loading={!insp} value={insp ? (scored ? fmt(scored.inspection_score) : "–") : "…"} unit={scored ? "points" : ""}
                  line={insp ? (scored ? `At a ${scored.inspection_stage === "Initial" ? "first visit" : "re-check"} on ${fmtDay(scored.inspection_date)}.` : "No score yet.") : ""}
                  compare={info ? "Lower is better: 0–13 is an A." : ""} />
            <Tile q="Closed by inspectors" loading={!info} value={info ? fmt(info.closures || 0) : "…"} unit={info ? (Number(info.closures) === 1 ? "time" : "times") : ""}
                  line={info ? (Number(info.closures) ? `Last closed on ${fmtDay(info.last_closed)}.` : "Never closed in the city's file.") : ""}
                  compare={info ? (info.is_closed_now ? "Still closed now." : Number(info.closures) ? "Open again now." : "") : ""} />
            <Tile q="Rat signs at this building" loading={!info}
                  value={info ? (!Number(info.rodent_inspections) ? "No checks" : !Number(info.rodent_inspections_12m) ? "No recent check" : ratNow ? "Found" : "None found") : "…"}
                  line={info ? (!Number(info.rodent_inspections) ? "No rodent inspection of this building since 2022."
                    : !Number(info.rodent_inspections_12m) ? `None in the last 12 months. Newest on ${fmtDay(info.last_rodent_inspection)}.`
                    : ratNow ? `In the last 12 months. Newest on ${fmtDay(info.last_active_signs)}.` : "At rodent inspections in the last 12 months.") : ""}
                  compare={info ? (shares ? `The building has ${fmt(info.building_restaurants)} restaurants, and maybe homes.` : "For the whole building, not just this restaurant.") : ""} />
          </div>

          <div className="nr-two">
            <section className="nr-card" id="latest">
              <h3>What were its newest violations?</h3>
              {!viol ? <Placeholder height={140} /> : !latest ? <p className="nr-answer">No violations in the city's file.</p> : (
                <>
                  <p className="nr-answer">{plural(latest.rows.length, "violation")} on {fmtDay(latest.day)}, {latest.rows.filter((v) => v.severity === "Critical").length} critical.</p>
                  <ul style={{ margin: 0, paddingLeft: 0, listStyle: "none", display: "grid", gap: 8, fontSize: 14 }}>
                    {latest.rows.map((v, i) => (
                      <li key={i} style={{ borderLeft: `4px solid ${v.severity === "Critical" ? C.steps[4] : C.steps[2]}`, paddingLeft: 10 }}>
                        {v.severity === "Critical" ? <Tag color="#fff" bg={C.steps[4]}>Critical</Tag> : <Tag color={C.text} bg={C.steps[2]}>Not critical</Tag>}
                        {v.is_pest_finding ? <Tag color={C.worseText} bg={rgba(C.steps[4], 0.15)}>Pests</Tag> : null}
                        <div className="nr-city" style={{ marginTop: 2 }}>{v.violation}.</div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
            <section className="nr-card" id="scores">
              <h3>How has its score changed?</h3>
              <p className="nr-answer">{points ? (points.length >= 2 ? `From ${fmt(points[0].y)} points to ${fmt(points[points.length - 1].y)} points. Lower is better.` : (points.length ? "Only one scored visit so far." : "No scored visits yet.")) : "…"}</p>
              {points && points.length < 2 ? null : <Trend loading={!points} points={points} show={(x) => fmt(x)} color={C.navy} label="Score at each graded-program visit" />}
              <p className="nr-note">Scores at first visits and re-checks; reopening visits are left out. 13 or less is an A.</p>
            </section>
          </div>

          <section className="nr-card" id="history">
            <h3>Every inspection</h3>
            {!insp ? <Placeholder height={160} /> : !insp.length ? <p className="nr-answer">No inspections yet.</p> : (
              <div style={{ overflowX: "auto" }}>
                <table className="nr-table">
                  <thead><tr><th>Date</th><th>Visit</th><th>Result</th><th className="num">Score</th><th>Grade</th><th className="num">Violations</th><th className="num">Critical</th></tr></thead>
                  <tbody>
                    {insp.map((x, i) => (
                      <tr key={i}>
                        <td style={{ whiteSpace: "nowrap" }}>{fmtDay(x.inspection_date)}</td>
                        <td>{visitName(x)}</td>
                        <td>{x.is_closure ? <b style={{ color: C.worseText }}>Closed</b> : RESULT[x.result] || x.result}</td>
                        <td className="num">{x.inspection_score != null ? fmt(x.inspection_score) : "–"}</td>
                        <td>{/^[ABC]$/.test(x.grade_name) ? <GradeBadge grade={x.grade_name} size={22} /> : x.grade_name === "Grade pending" ? "Pending" : "–"}</td>
                        <td className="num">{fmt(x.violations_cited)}</td>
                        <td className="num" style={{ color: Number(x.critical_violations) ? C.worseText : C.sub, fontWeight: Number(x.critical_violations) ? 700 : 400 }}>{fmt(x.critical_violations)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="nr-note">Only some visits give a grade. A first visit with 14 points or more is followed by a re-check.</p>
          </section>

          <section className="nr-card" id="rodents">
            <h3>Rodent inspections at this building</h3>
            <p className="nr-answer">{!info ? "…" : !info.bbl ? "We couldn't match this restaurant to a building." : rats ? (rats.length ? `${plural(info.rodent_inspections, "rodent inspection")} since 2022; ${fmt(info.with_active_signs)} found active rat signs.` : "No rodent inspections of this building since 2022.") : "…"}</p>
            {rats && rats.length ? (
              <table className="nr-table" style={{ maxWidth: 620 }}>
                <thead><tr><th>Date</th><th>Visit</th><th>Result</th></tr></thead>
                <tbody>
                  {rats.map((x, i) => (
                    <tr key={i}><td>{fmtDay(x.inspection_date)}</td><td>{x.inspection_type === "Initial" ? "First visit" : "Follow-up"}</td>
                      <td style={{ color: x.result_group === "Active rat signs" ? C.worseText : x.result_group === "Passed" ? C.betterText : C.text, fontWeight: 700 }}>{x.result_group}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <p className="nr-note">The city inspects whole buildings for rats, not single restaurants.{shares ? ` This building has ${fmt(info.building_restaurants)} restaurants.` : ""} Newest 12 shown.</p>
          </section>
        </>
      )}

      <AboutBox summary={<>From the city's restaurant and rodent inspections. Newest inspection {dates ? fmtDay(dates.newest_inspection) : "…"}.</>}
        groups={[
          { title: "This restaurant's record", items: [
            "Every inspection in the city's file, newest first.",
            "Violations are problems the inspector found, not complaints.",
            "A closure runs from the closing visit until the restaurant reopened.",
            "Restaurants that close for good drop out of the city's file.",
          ] },
          { title: "Rat signs", items: [
            "Rodent inspections are for the whole building lot.",
            "A building can hold several restaurants and homes. Rat signs are never blamed on one restaurant.",
            "“Your selection” above shows how the restaurant's ZIP code compares with the rest of NYC.",
          ] },
        ]} />
    </PageShell>
  );
}
