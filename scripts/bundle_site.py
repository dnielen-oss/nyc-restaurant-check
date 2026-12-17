"""Build the static dashboard site with the data read from a web address.

The built site runs Malloy + DuckDB-WASM in the browser, which can only read the Parquet files
from a URL. This script temporarily points datasets/nyc_restaurants/storage.malloy at
--data-url, runs `malloyyo dashboard bundle`, and always restores storage.malloy afterwards.

Local test (then serve the repo root:  python -m http.server 8020  and open
http://localhost:8020/site_local/):
    python scripts/bundle_site.py --data-url http://localhost:8020/data --out site_local

Published site (.github/workflows/site.yml, DECISIONS.md #28): build against the local server, check
the pages, then point the site at the copy of data/ that is published with it:
    python scripts/bundle_site.py --data-url http://localhost:8020/data --out _site \
        --site-data-url https://dnielen-oss.github.io/nyc-restaurant-check/data
"""
import argparse
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATASET = ROOT / "datasets" / "nyc_restaurants"
STORAGE = DATASET / "storage.malloy"
TITLE = "NYC Restaurant Check"

ap = argparse.ArgumentParser()
ap.add_argument("--data-url", required=True, help="base URL of the data/ folder, no trailing slash")
ap.add_argument("--out", default="site_local", help="output folder, relative to the repo root")
ap.add_argument("--site-data-url", help="after bundling, read the data from this URL instead (the published copy)")
args = ap.parse_args()

original = STORAGE.read_text(encoding="utf-8", newline="\n")
if "duckdb.table('data/" not in original:
    sys.exit("storage.malloy doesn't use local 'data/...' paths; restore it before bundling")
STORAGE.write_text(original.replace("duckdb.table('data/", f"duckdb.table('{args.data_url.rstrip('/')}/"),
                   encoding="utf-8", newline="\n")
try:
    out = (ROOT / args.out).resolve()
    cmd = ["malloyyo", "dashboard", "bundle", "-C", str(DATASET), "--out", str(out),
           "--title", TITLE, "--no-serve"]
    print(" ".join(cmd))
    rc = subprocess.run(cmd, shell=(sys.platform == "win32")).returncode
finally:
    STORAGE.write_text(original, encoding="utf-8", newline="\n")
    print("storage.malloy restored")
if rc == 0:
    # hide malloyyo's own top bar (the pages have a navy header with tabs) and open the main page
    rc = subprocess.run(["node", str(ROOT / "scripts" / "finish_site.mjs"), str(out)]).returncode
if rc == 0 and args.site_data_url:
    # The data address is only in the bundled model text (assets/model-files.js).
    files = [f for f in out.rglob("*.js") if args.data_url.rstrip("/") + "/" in f.read_text(encoding="utf-8", errors="ignore")]
    if not files:
        sys.exit(f"--site-data-url: {args.data_url} not found in the built site")
    for f in files:
        f.write_text(f.read_text(encoding="utf-8").replace(args.data_url.rstrip("/") + "/", args.site_data_url.rstrip("/") + "/"), encoding="utf-8")
        print(f"  data address set to {args.site_data_url} in {f.relative_to(out)}")
sys.exit(rc)
