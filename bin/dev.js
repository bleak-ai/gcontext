// The sources of a checkout, with tsx. Not in the package: bin/gcontext.js loads it only when the sources are there.
import { register } from "tsx/esm/api";

const SOURCES = { cli: "../src/cli/gcontext.ts", hook: "../src/readers/claude-code/load/run.ts", "health-tools": "../src/local/health-tool.ts" };
export function load(name) {
  register();
  return import(new URL(SOURCES[name], import.meta.url).href);
}
