"""Build the static dashboard site with the data read from a web address.

The built site runs Malloy + DuckDB-WASM in the browser, which can only read the Parquet files
from a URL. This script temporarily points datasets/nyc_restaurants/storage.malloy at
--data-url, runs `malloyyo dashboard bundle`, and always restores storage.malloy afterwards.

Local test (then serve the repo root:  python -m http.server 8020  and open
http://localhost:8020/site_local/):
    python scripts/bundle_site.py --data-url http://localhost:8020/data --out site_local

Published site (stage 6):
    python scripts/bundle_site.py --data-url https://raw.githubusercontent.com/<user>/<repo>/main/data --out docs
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
sys.exit(rc)
