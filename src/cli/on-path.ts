// The gcontext command that the hooks find on the PATH: "gcontext hook <event> <name>" holds no path, so an install of
// the hooks needs it, and gcontext doctor looks at it.
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, realpathSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD } from "../built.js";

// The first file named command on the PATH that may run, or null.
export function firstOnPath(command: string): string | null {
  for (const folder of (process.env.PATH ?? "").split(delimiter)) {
    if (!folder) continue;
    try { accessSync(join(folder, command), constants.X_OK); return join(folder, command); } catch { /* not in this folder */ }
  }
  return null;
}

// What puts this gcontext on the PATH.
export const INSTALL = BUILD ? "Install it with npm install -g" : "Install it (npm install -g, or npm link in a checkout)";

// own: this gcontext. other: another checkout or install of gcontext (kind). program: another program with the same name.
export type OnPath = { state: "own" | "other" | "program" | "missing"; path?: string; folder?: string; kind?: "checkout" | "install" };
export function ownCliPath(): string {
  // The package puts compiled sources under dist/ and keeps bin/ at the package root.
  return realpathSync(fileURLToPath(new URL(BUILD ? "../../../bin/gcontext.js" : "../../bin/gcontext.js", import.meta.url)));
}

export function gcontextOnPath(): OnPath {
  const own = ownCliPath();
  const path = firstOnPath("gcontext");
  if (!path) return { state: "missing" };
  const real = realpathSync(path);
  if (real === own) return { state: "own", path };
  return basename(real) === "gcontext.js" && basename(dirname(real)) === "bin" ? { state: "other", path, folder: dirname(dirname(real)), kind: existsSync(join(dirname(dirname(real)), "src")) ? "checkout" : "install" } : { state: "program", path };
}

// Why the hooks would not find gcontext, with the fix, or undefined. An older gcontext on the PATH has no hook command:
// "gcontext hook" with no event ends with 0 and no output in this one, and with an error in an older one.
export function hookProblem(): string | undefined {
  const found = gcontextOnPath();
  if (found.state === "own") return undefined;
  if (found.state === "missing") return `gcontext is not on the PATH, and the hooks of Claude Code call it. ${INSTALL}, then try again.`;
  if (found.state === "program") return `gcontext on the PATH is ${found.path}, another program, and the hooks of Claude Code call it. Remove that program, or put the folder of gcontext first on the PATH.`;
  const run = spawnSync(found.path!, ["hook"], { encoding: "utf8", timeout: 20_000, input: "" });
  return run.status === 0 && !run.stdout && !run.stderr ? undefined
    : `gcontext on the PATH is ${found.path}, an older gcontext with no hook command, and the hooks of Claude Code call it. Update it, or put the folder of this one first on the PATH.`;
}
