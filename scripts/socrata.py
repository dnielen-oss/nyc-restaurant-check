"""Small download helper for NYC Open Data (Socrata).

- Works without an app token (DECISIONS.md #3). If SOCRATA_APP_TOKEN is set in the environment, it is
  sent as the X-App-Token header. Never put a token in code or commit it.
- Pages through a SoQL query as CSV with $limit/$offset and a stable $order, writing one CSV file.
- A throttled (429) or failed (5xx, timeout, dropped connection) request waits and tries again, up to
  5 times (about 6 minutes in all). If it still fails, the download stops with an error, so the
  refresh keeps the previous data.
"""
from __future__ import annotations

import os
import time
from pathlib import Path

import requests

DOMAIN = "https://data.cityofnewyork.us"
DATASETS = {
    "restaurants": "43nn-pn8j",  # DOHMH New York City Restaurant Inspection Results
    "rodents": "p937-wjvj",      # Rodent Inspection
    "zip_areas": "pri4-ifjk",    # Modified Zip Code Tabulation Areas (MODZCTA)
    "ntas": "9nt8-h7nd",         # 2020 Neighborhood Tabulation Areas (NTAs)
}

RETRY_WAITS = [15, 30, 60, 120, 180]  # seconds before each new try: 5 retries, about 6 minutes

_session = requests.Session()
_session.headers["User-Agent"] = "nyc-restaurant-check data refresh"
_token = os.environ.get("SOCRATA_APP_TOKEN")
if _token:
    _session.headers["X-App-Token"] = _token


def _wait_for(r: requests.Response | None, default: int) -> int:
    """Seconds to wait: the server's Retry-After (in seconds) when given, else our default."""
    try:
        return max(default, min(int(r.headers.get("Retry-After", "")), 600)) if r is not None else default
    except ValueError:
        return default


def get(url: str, params: dict | None = None, timeout: int = 180) -> bytes:
    """GET a URL and return the body, waiting and retrying when throttled or failing."""
    why = ""
    for attempt in range(len(RETRY_WAITS) + 1):
        r = None
        try:
            r = _session.get(url, params=params, timeout=timeout)
            if r.status_code == 200:
                return r.content
            if r.status_code not in (429, 500, 502, 503, 504):
                raise RuntimeError(f"{url}: HTTP {r.status_code} {r.text[:300]}")
            why = "throttled (HTTP 429)" if r.status_code == 429 else f"server error (HTTP {r.status_code})"
        except (requests.ConnectionError, requests.Timeout) as e:
            why = f"connection problem ({type(e).__name__})"
        if attempt == len(RETRY_WAITS):
            break
        wait = _wait_for(r, RETRY_WAITS[attempt])
        print(f"  {why}; waiting {wait}s, then try {attempt + 2} of {len(RETRY_WAITS) + 1}", flush=True)
        time.sleep(wait)
    raise RuntimeError(f"{url}: still failing after {len(RETRY_WAITS)} retries ({why}); stopping")


def fetch_csv(dataset_id: str, out: Path, select: str, where: str | None = None,
              order: str = ":id", page_size: int = 50_000) -> int:
    """Page through a SoQL query and write all rows to one CSV file. Returns the row count."""
    url = f"{DOMAIN}/resource/{dataset_id}.csv"
    tmp = out.with_suffix(".part")
    rows, offset = 0, 0
    with open(tmp, "wb") as f:
        while True:
            params = {"$select": select, "$order": order, "$limit": page_size, "$offset": offset}
            if where:
                params["$where"] = where
            t0 = time.time()
            body = get(url, params)
            header, _, data = body.partition(b"\n")
            if offset == 0:
                f.write(header + b"\n")
            # Count records, not lines: a quoted field can hold a line break.
            n = _count_records(data)
            f.write(data if data.endswith(b"\n") or not data else data + b"\n")
            rows += n
            print(f"  {dataset_id}: offset {offset:>9,} got {n:>6,} rows in {time.time() - t0:4.1f}s", flush=True)
            if n < page_size:
                break
            offset += page_size
    tmp.replace(out)
    return rows


def _count_records(data: bytes) -> int:
    """Number of CSV records in a block (line breaks inside quotes don't count)."""
    n, quoted = 0, False
    for line in data.split(b"\n"):
        if line.count(b'"') % 2:
            quoted = not quoted
        if not quoted and line:
            n += 1
    return n


def fetch_geojson(dataset_id: str, out: Path) -> None:
    """Download a map layer as GeoJSON."""
    out.write_bytes(get(f"{DOMAIN}/resource/{dataset_id}.geojson", {"$limit": 50_000}))
