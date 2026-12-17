// "Your selection": pinned under the filter bar on every page. What it shows, first match wins:
//   1. a ZIP code clicked on a map or in a list (the page address's "pick");
//   2. the ZIP code filter;
//   3. nothing picked: one slim line.
// With a ZIP code: the ZIP and its neighborhoods, its five ratings as better / worse than most of
// NYC (never added together), and a "Nearby" block (restaurants, top cuisines, closed now).
// Queries panel_zips and panel_nearby must be in each page's .malloy (DECISIONS.md #17).
import React, { useState } from "react";
import { useQuery } from "@malloyyo/dashboard";
import { C, RATINGS, STEP_TEXT, STEP_SHORT, betterWorse, stepTextColor, ratingHover, fmt, pickedZip, picked, plural, rowsOf } from "./ui.jsx";
import { usePick } from "./ranked.jsx";

function Rating({ r, row, loading }) {
  const rating = row ? row[r.key] : null;
  const s = betterWorse(rating, r.higherIsBetter);
  return (
    <div className="nr-sel-rating" title={loading ? "" : `${r.label}: ${s == null ? "" : `${STEP_TEXT[s]} than most of NYC. `}${ratingHover(r, rating)}`}>
      <div className="nr-sel-k">{r.short}</div>
      <div className="v" style={{ color: loading ? C.sub : stepTextColor(s) }}>{loading ? "…" : s == null ? "Not enough data" : STEP_SHORT[s]}</div>
      {loading || s == null ? null : (
        <div className="nr-scale" aria-hidden="true">
          {C.steps.map((c, i) => <span key={i} style={{ background: i === s ? c : C.line }} />)}
        </div>
      )}
    </div>
  );
}

export function SelectionPanel({ givens, ratingLabel, fallbackZip = null }) {
  const [open, setOpen] = useState(true);
  const [pick] = usePick();
  const zipsQ = useQuery({ query: "panel_zips", givens });
  const nearQ = useQuery({ query: "panel_nearby", givens });
  const zip = fallbackZip || pick || pickedZip(givens); // fallbackZip: the restaurant page's own ZIP code
  const boro = picked(givens && givens.BOROUGH);
  const cuisine = picked(givens && givens.CUISINE);

  if (!zip) {
    const where = boro || "all of New York City";
    return (
      <section className="nr-sel slim" aria-label="Your selection" aria-live="polite">
        <div className="nr-sel-inner"><span className="nr-sel-k">Your selection</span>
          <span>Showing {where}{cuisine ? `, ${cuisine} restaurants` : ""}. Pick a ZIP code to see how it compares.</span></div>
      </section>
    );
  }
  const zipRows = rowsOf(zipsQ);
  const row = zipRows ? zipRows.find((r) => r.zip_area === zip) : null;
  const near = (rowsOf(nearQ) || []).find((r) => r.zip_area === zip);
  const loading = !zipRows;
  const top = near && near.top_cuisines ? near.top_cuisines.map((c) => c.cuisine).filter(Boolean).slice(0, 3) : [];
  return (
    <section className={`nr-sel${open ? "" : " closed"}`} aria-label="Your selection" aria-live="polite">
      <div className="nr-sel-inner">
        <div className="nr-sel-head">
          <div className="nr-sel-k">Your selection</div>
          <div className="nr-sel-title">ZIP code {zip}</div>
          <div className="nr-sel-sub">{row ? `${row.neighborhoods}${row.borough ? ` · ${row.borough}` : ""}` : "…"}</div>
          {open ? <a className="nr-sel-how" href="#about">How are ZIP codes compared?</a> : null}
        </div>
        {open ? (
          <>
            <div className="nr-sel-ratings" aria-label="Compared with other NYC ZIP codes">
              {RATINGS.map((r) => <Rating key={r.key} r={r} row={row} loading={loading} />)}
              <div className="nr-sel-period">Compared with other NYC ZIP codes, {ratingLabel}{cuisine ? `, ${cuisine} only` : ""}.</div>
            </div>
            <div className="nr-sel-near" aria-label="Nearby">
              <div className="nr-sel-k">Nearby</div>
              {near ? (
                <>
                  <div><b>{plural(near.restaurant_count, "restaurant")}</b>{Number(near.closed_now_count) ? `, ${fmt(near.closed_now_count)} closed now` : ", none closed now"}</div>
                  {top.length ? <div>Most common: {top.join(", ")}</div> : null}
                </>
              ) : <div>…</div>}
            </div>
          </>
        ) : null}
        <button type="button" className="nr-sel-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Hide" : "Show"}</button>
      </div>
    </section>
  );
}
