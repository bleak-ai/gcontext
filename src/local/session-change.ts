import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { relative } from "node:path";
import { promisify } from "node:util";
import { savedCapture } from "../gateway/edit/changes.js";
import { SECRET } from "../gateway/proposal/secret.js";
import { safe } from "./registry.js";

const runDiff = promisify(execFile);
export type SavedFile = { path: string; kind: "Created" | "Edited" | "Removed"; patch: string; issue?: string };

async function compare(dir: string, path: string, before: boolean, after: boolean): Promise<SavedFile> {
  const file: SavedFile = { path, kind: !before ? "Created" : after ? "Edited" : "Removed", patch: "" };
  try {
    const sides: string[] = [];
    for (const [side, present] of [["before", before], ["after", after]] as const) {
      if (!present) { sides.push("/dev/null"); continue; }
      const copy = safe(dir, side + "/" + path);
      if (SECRET.test(await readFile(copy, "utf8"))) return { ...file, issue: "The saved file may contain a secret. Its text is hidden." };
      sides.push(relative(dir, copy));
    }
    try {
      await runDiff("/usr/bin/diff", ["-U", "0", "--", ...sides],
        { cwd: dir, timeout: 5000, maxBuffer: 8 * 1024 * 1024, encoding: "utf8", env: { LC_ALL: "C" } });
    } catch (error) {
      // diff exits with 1 when the two copies differ. Keep only the changed passages.
      const diff = error as { code?: number; stdout?: string };
      if (diff.code !== 1 || typeof diff.stdout !== "string") throw error;
      const start = diff.stdout.search(/^@@ /m);
      if (start >= 0) file.patch = diff.stdout.slice(start).replace(/\n$/, "");
      else file.issue = "This file has no text comparison.";
    }
    return file;
  } catch { return { ...file, issue: "The saved copies could not be compared." }; }
}

export async function sessionChange(name: string, id: string, record = savedCapture(name, id)) {
  const { dir, change } = record;
  const files: SavedFile[] = [];
  for (const path of change.paths) {
    files.push(await compare(dir, path, !!change.before?.includes(path), !!change.after?.includes(path)));
  }
  return { change, files };
}
