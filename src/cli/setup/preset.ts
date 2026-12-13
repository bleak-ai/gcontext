// A preset is the start of a new handbook: templates/presets/<id>/index.md, the root guide with one line for each folder
// that the handbook can grow. A folder line is "- <name>/ (no pages yet): <purpose>". The folder itself is made only with
// its first page. The id is the folder name of the preset; its shown name is the id with spaces.
import { readFileSync } from "node:fs";
import type { Files } from "./files.js";

export const fallback = "code-repo";
// The folder lines of a guide that still have the mark "(no pages yet)".
export const unmade = (text: string) =>
  [...text.matchAll(/^- ([^\s/]+)\/ \(no pages yet\): (.+)$/gm)].map((m) => ({ name: m[1]!, purpose: m[2]! }));

// The preset for a new handbook. Only one exists now; root and files are here for the next one.
export function pick(_root: string, _files: Files) {
  return fallback;
}

export function preset(id = fallback) {
  const index = readFileSync(new URL("../../../templates/presets/" + id + "/index.md", import.meta.url), "utf8");
  return { id, name: id.replaceAll("-", " "), index, folders: unmade(index) };
}
