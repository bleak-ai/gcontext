#!/usr/bin/env node
// The hook command of an installation of before 2026-11-23: gcontext-load.js --config <file>. gcontext load --on writes
// "gcontext hook <event> <name>" now. It makes no model call. A guard that cannot start prints nothing, so the tool call
// goes on.
try {
  const { register } = await import("tsx/esm/api");
  register();
  const { loadCommandLine } = await import(new URL("../src/readers/claude-code/load/run.ts", import.meta.url).href);
  await loadCommandLine(process.argv.slice(2));
} catch (error) {
  if (!process.argv.includes("--guard")) throw error;
}
