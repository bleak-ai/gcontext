// A one-off send of timings.json files that exist to Phoenix (otlp.ts, exportTimingsFile). Not a gcontext command.
//
//   GCONTEXT_OTLP_URL=http://127.0.0.1:6006/v1/traces npx tsx src/gateway/otlp-backfill.ts <capture folder or traces root>...
//
// Each argument is a timings.json, a capture folder, or a folder with capture folders under it, at any depth.
import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { exportTimingsFile } from "./otlp.js";

const files = (path: string): string[] => {
  if (!statSync(path).isDirectory()) return basename(path) === "timings.json" ? [path] : [];
  if (existsSync(resolve(path, "timings.json"))) return [resolve(path, "timings.json")];
  return readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry) => files(resolve(path, entry.name)));
};

const args = process.argv.slice(2);
if (!process.env.GCONTEXT_OTLP_URL || !args.length) {
  process.stderr.write("Usage: GCONTEXT_OTLP_URL=<url of /v1/traces> npx tsx src/gateway/otlp-backfill.ts <capture folder or traces root>...\n");
  process.exit(2);
}
let failed = 0;
for (const file of args.flatMap((arg) => files(resolve(arg)))) {
  try { console.log(`sent ${await exportTimingsFile(file)} spans: ${file}`); }
  catch (error) { failed++; console.error(`failed: ${file} (${error instanceof Error ? error.message : String(error)})`); }
}
process.exit(failed ? 1 : 0);
