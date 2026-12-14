// Where the show-context tool is on this machine, for the page of a session (viewer/server/health.ts) and for
// gcontext show. GCONTEXT_SHOW_CONTEXT_TOOL names its folder. Else the show-context/ folder that ships with gcontext
// (in the repo, or dist/show-context in the package), else the folder behind the show-context command of PATH.
// A folder counts only when it holds bin/show-context.mjs, so another file of the same name is never taken for it
// (the same guard as healthToolRoot of health-tool.ts). null: it is not on this machine.
import { existsSync, realpathSync } from "node:fs";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function showContext(): string | null {
  const selected = process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
  if (selected) {
    const file = resolve(selected, "bin", "show-context.mjs");
    return existsSync(file) ? file : null;
  }
  const own = fileURLToPath(new URL("../../show-context/bin/show-context.mjs", import.meta.url));
  if (existsSync(own)) return own;
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    // A relative folder of PATH would resolve against the folder where the viewer started: it does not count.
    if (!dir || !isAbsolute(dir)) continue;
    try {
      const file = join(dirname(dirname(realpathSync(join(dir, "show-context")))), "bin", "show-context.mjs");
      if (existsSync(file)) return file;
    } catch { /* not in this folder */ }
  }
  return null;
}
