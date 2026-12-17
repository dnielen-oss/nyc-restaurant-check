// Run Malloy queries against the local data/*.parquet, using the Malloy that comes with malloyyo.
// Used to check the model's numbers against plain DuckDB (scripts/check_model.py).
//
//   node scripts/run_malloy.mjs <model.malloy> <query name | "run: ..." Malloy text> [--json]
//
// Prints the result rows as JSON (one array). Runs from the repository root, so the model's
// 'data/...' paths resolve.
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const globalRoot = execSync("npm root -g").toString().trim();
const req = createRequire(path.join(globalRoot, "@malloydata", "malloyyo", "package.json"));
const { SingleConnectionRuntime } = req("@malloydata/malloy");
const { DuckDBConnection } = req("@malloydata/db-duckdb");

const [modelPath, what] = process.argv.slice(2);
if (!modelPath || !what) {
  console.error('usage: node scripts/run_malloy.mjs <model.malloy> <query name | "run: ...">');
  process.exit(2);
}

const urlReader = { readURL: async (url) => readFile(new URL(url), "utf8") };
const connection = new DuckDBConnection("duckdb", ":memory:", process.cwd());
const runtime = new SingleConnectionRuntime({ urlReader, connection });
const model = runtime.loadModel(pathToFileURL(path.resolve(modelPath)));
const query = what.trimStart().startsWith("run:") ? model.loadQuery(what) : model.loadQueryByName(what);
try {
  const result = await query.run({ rowLimit: 100000 });
  process.stdout.write(JSON.stringify(result.data.toObject(), (k, v) =>
    typeof v === "bigint" ? Number(v) : v instanceof Date ? v.toISOString().slice(0, 10) : v));
  process.stdout.write("\n");
} catch (e) {
  console.error(e.message || e);
  process.exit(1);
} finally {
  await connection.close();
}
