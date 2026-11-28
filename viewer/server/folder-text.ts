import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { excluded, type Setup } from "../../src/gateway/state/handbook.js";

// The short text of one folder that Jev reads for its visual (visuals.ts). A port of compact() of the first Jev test:
// the folder and its subfolders, breadth first, so the first files do
// not take the whole budget. For each Markdown file: its path and title, then its headings, then its first paragraph.
// A .py file gives its docstring, a manifest.json its description. index.md and README.md come first in their folder.
// The files that settings.json excludes and the names that start with "." are left out. No model call.

export const FOLDER_TEXT_BUDGET = 8000; // characters, about 2,000 tokens
const PARAGRAPH = 220;
// A file larger than this is not read: a handbook file is small, a large file is data.
const MAX_FILE = 512 * 1024;

type Parts = { title: string; headings: string[]; para: string };

// The files under a folder, as paths relative to the handbook, sorted by name at each level.
function walk(setup: Setup, folder: string): string[] {
  const out: string[] = [];
  const entries = readdirSync(join(setup.handbook, folder), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = `${folder}/${entry.name}`;
    if (excluded(setup, path, entry.isDirectory())) continue;
    if (entry.isDirectory()) out.push(...walk(setup, path));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

function read(setup: Setup, path: string): string | null {
  const file = join(setup.handbook, path);
  try { return statSync(file).size > MAX_FILE ? null : readFileSync(file, "utf8"); } catch { return null; }
}

function mdParts(text: string): Parts {
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
  const lines = body.split("\n");
  const title = (lines.find((line) => /^# /.test(line)) ?? "").replace(/^# /, "").trim();
  const headings = lines.filter((line) => /^##+ /.test(line)).map((line) => line.replace(/^#+ /, "").trim()).slice(0, 6);
  const para = (body.split(/\n\s*\n/).map((part) => part.trim()).find((part) => part && !part.startsWith("#") && !part.startsWith("|") && !part.startsWith("```")) ?? "")
    .replace(/\s+/g, " ").slice(0, PARAGRAPH);
  return { title, headings, para };
}

// A file that is not Markdown: the first docstring line of a .py file, the description of a manifest.json. Tests,
// locks, and other files give nothing.
function otherParts(name: string, text: string): Parts | null {
  if (/^test_|\.lock$/.test(name)) return null;
  if (name.endsWith(".py")) {
    const match = text.match(/^\s*(?:#[^\n]*\n|\s)*(?:"""|''')([\s\S]*?)(?:"""|''')/);
    const doc = match ? match[1]!.trim().split("\n")[0]! : "";
    return doc ? { title: doc, headings: [], para: "" } : null;
  }
  if (name === "manifest.json") {
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      const value = json.description || json.summary || json.title || "";
      return value ? { title: String(value).slice(0, PARAGRAPH), headings: [], para: "" } : null;
    } catch { return null; }
  }
  return null;
}

// The text of the folder, at most FOLDER_TEXT_BUDGET characters. files: the count of files under the folder. read:
// the count of files that gave text. A folder with read 0 has nothing for Jev.
export function folderText(setup: Setup, folder: string): { text: string; files: number; read: number } {
  const files = walk(setup, folder);
  const rel = (path: string) => path.slice(folder.length + 1);
  // One group for the files of the folder itself, and one for each subfolder, so each child branch gets its turn. The
  // files of the folder itself come first, so its guide leads.
  const groups = new Map<string, string[]>([[".", []]]);
  for (const path of files) {
    const key = rel(path).includes("/") ? rel(path).split("/")[0]! : ".";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(path);
  }
  const subfolders = [...groups.keys()].filter((key) => key !== ".");
  if (!groups.get(".")!.length) groups.delete(".");
  const md = files.filter((path) => path.endsWith(".md"));
  const other = files.filter((path) => !path.endsWith(".md"));
  const exts: Record<string, number> = {};
  for (const path of other) { const key = extname(path) || basename(path); exts[key] = (exts[key] ?? 0) + 1; }
  let out = `Folder: ${basename(folder)}\n`;
  if (subfolders.length) out += `Subfolders: ${subfolders.join(", ")}\n`;
  out += `Files: ${md.length} Markdown` + (other.length ? `, other: ${Object.entries(exts).map(([key, count]) => `${count} ${key}`).join(", ")}` : "") + "\n";
  const parts = new Map<string, Parts>();
  for (const path of md) { const text = read(setup, path); if (text !== null) parts.set(path, mdParts(text)); }
  for (const path of other) {
    const name = basename(path);
    if (!name.endsWith(".py") && name !== "manifest.json") continue;
    const text = read(setup, path);
    const found = text === null ? null : otherParts(name, text);
    if (found) parts.set(path, found);
  }
  const order = (path: string) => (/(^|\/)(index|README)\.md$/.test(rel(path)) ? 0 : 1);
  const queues = [...groups.values()].map((group) => group.filter((path) => parts.has(path)).sort((a, b) => order(a) - order(b) || a.localeCompare(b)));
  const seen = new Set<string>();
  // Pass 1: the path and the title of each file. Pass 2: the headings. Pass 3: the first paragraph.
  passes: for (const pass of [1, 2, 3]) {
    const most = Math.max(0, ...queues.map((queue) => queue.length));
    for (let index = 0; index < most; index++) {
      for (const queue of queues) {
        const path = queue[index];
        if (!path) continue;
        const part = parts.get(path)!;
        let line = "";
        if (pass === 1) line = `- ${rel(path)}${part.title ? `: ${part.title}` : ""}`;
        if (pass === 2 && part.headings.length) line = `  ${rel(path)} sections: ${part.headings.join("; ")}`;
        if (pass === 3 && part.para) line = `  ${rel(path)}: ${part.para}`;
        if (!line || seen.has(line)) continue;
        if (out.length + line.length + 1 > FOLDER_TEXT_BUDGET) break passes;
        seen.add(line);
        out += line + "\n";
      }
    }
  }
  // The head lines alone can pass the budget in a folder with very many subfolders.
  return { text: out.slice(0, FOLDER_TEXT_BUDGET), files: files.length, read: parts.size };
}
