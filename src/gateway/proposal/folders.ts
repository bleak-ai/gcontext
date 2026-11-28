// The files of a folder, the files that changed between two folders, and the diff of a proposal.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Every file under root, as sorted paths relative to root.
export const files = (root: string, prefix = ""): string[] => readdirSync(join(root, prefix), { withFileTypes: true })
  .flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? files(root, path) : [path];
  }).sort();

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

// The files that are new in after, gone from after, or different.
export function changedFiles(before: string, after: string): string[] {
  const old = files(before);
  const now = files(after);
  return [...new Set([...old, ...now])].sort()
    .filter((path) => !old.includes(path) || !now.includes(path) || read(before, path) !== read(after, path));
}

// The diff from before/ to after/ in the folder of one proposal.
export const diff = (caseRun: string, color: boolean) =>
  spawnSync("git", ["diff", "--no-index", color ? "--color=always" : "--no-color", "before", "after"], { cwd: caseRun, encoding: "utf8" }).stdout ?? "";
