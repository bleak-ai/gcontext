import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readFileSync, readlinkSync, readSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { messages } from "../../local/messages.js";
import { memory, memoryVerified } from "../../local/passages.js";
import { info, plain, projectInstruction, save, sha, walk } from "../../local/registry.js";
import { fallback, preset } from "./preset.js";

export type Document = { path: string; hash: string; words: number; note?: boolean; hint?: string };
export type Files = { docs: Document[]; hashes: Record<string, string>; large: string[] };
export const label = (d: Document) => d.note ? "memory: " + d.path : d.path;
export function source(root: string, d: Document) {
  if (!d.note && (d.path === "AGENTS.md" || d.path === "CLAUDE.md")) return projectInstruction(root, d.path);
  return plain(join(d.note ? memory(root) : root, d.path));
}
export const words = (s: string) => s.match(/\S+/g)?.length ?? 0;
export const number = (n: number) => n.toLocaleString("en-US");
const doc = (p: string) => /\.(md|mdx|mdc|markdown|txt|rst|html?)$/i.test(p) || /^readme/i.test(basename(p));
const codeFile = /\.(js|mjs|cjs|jsx|ts|mts|cts|tsx|py|go|rs|rb|java|kt|swift|php|cs|c|h|cpp|sh)$/i;
const say = messages(new URL("./texts.md", import.meta.url));
const limit = 1024 * 1024;
function digest(path: string) {
  const hash = createHash("sha256");
  const buffer = Buffer.alloc(65536);
  const fd = openSync(path, "r");
  try {
    let n;
    while ((n = readSync(fd, buffer))) hash.update(buffer.subarray(0, n));
    return hash.digest("hex");
  } finally {
    closeSync(fd);
  }
}
export function scan(root: string, snapshot = true): Files {
  const docs: Document[] = [], large: string[] = [], code: [string, string[]][] = [];
  const hashes: Record<string, string> = Object.create(null);
  const listed = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
  });
  const paths = [...new Set(listed.toString().split("\0"))].sort();
  for (const path of paths) {
    if (!path || path === "handbook" || path.startsWith("handbook/")) continue;
    const file = join(root, path), stat = info(file);
    if (snapshot && stat?.isSymbolicLink()) hashes[path] = sha(readlinkSync(file));
    if (!stat?.isFile()) continue;
    plain(dirname(file));
    if (snapshot) hashes[path] = digest(file);
    if (/^(LICENSE|COPYING|NOTICE)/i.test(basename(path)) || !stat.size) continue;
    if (stat.size > limit) {
      if (doc(path)) large.push(path);
      continue;
    }
    const bytes = readFileSync(file);
    if (bytes.subarray(0, 8000).includes(0)) continue;
    if (doc(path)) docs.push({ path, hash: hashes[path] ?? "", words: words(bytes.toString()) });
    else if (codeFile.test(path)) code.push([path, bytes.toString().split(/\r?\n/)]);
  }
  const documents = new Set(docs.map((d) => d.path)), mixed = new Set<string>();
  for (const path of paths.filter((path) => !documents.has(path))) {
    for (let dir = dirname(path); dir !== "."; dir = dirname(dir)) mixed.add(dir);
  }
  for (const d of docs) {
    const name = basename(d.path), parent = basename(dirname(d.path));
    const hints = [d.path, ...(!/^(index|readme)\.md$/i.test(name) ? [name] : [])];
    if (parent !== "." && !mixed.has(dirname(d.path))) hints.push("'" + parent + "'", '"' + parent + '"', parent + "/");
    for (const [path, lines] of code) {
      const index = lines.findIndex((line) => hints.some((h) => line.includes(h)));
      if (index >= 0) {
        d.hint = path + ":" + (index + 1);
        break;
      }
    }
  }
  if (memoryVerified(root)) {
    for (const path of walk(memory(root))) {
      if (!path.endsWith(".md") || basename(path) === "MEMORY.md") continue;
      const file = join(memory(root), path);
      if (!info(file)?.isFile()) continue;
      const text = readFileSync(plain(file));
      docs.push({ path, note: true, words: words(text.toString()), hash: sha(text) });
    }
  }
  return { docs, hashes, large };
}
export function counts({ docs }: Files) {
  const notes = docs.filter((d) => d.note);
  return {
    docCount: number(docs.length - notes.length),
    noteCount: number(notes.length),
    words: number(docs.reduce((n, d) => n + d.words, 0)),
  };
}
export function fileList(root: string, { docs }: Files) {
  docs = docs.filter((d) => !d.note || info(source(root, d))?.isFile());
  const folder = docs.some((d) => d.note) ? say("memory-folder", { folder: memory(root) }) + "\n" : "";
  const lines = docs.map((d) => number(d.words).padStart(5) + "  " + label(d) + (d.hint ? "   mentioned in " + d.hint : "")).join("\n");
  return folder + (lines.length > 20000 ? say("long-list", { count: number(docs.length) }) : lines);
}
export const starter = new URL("../../../templates/", import.meta.url);
export const rules = (project: string) =>
  Buffer.from(readFileSync(new URL("rules-project.md", starter), "utf8").replaceAll("{{name}}", () => basename(project)));
export const escapeCell = (s: string) => s.replaceAll("|", "\\|");
// The start of a new handbook: the root guide of the preset, rules.md, and the setup report. No folder: a folder of the
// preset is made with its first page. Each file is created only when it is missing, so a setup in flight keeps its files.
export function startBook(root: string, files: Files, id = fallback) {
  const book = join(root, "handbook");
  const create = (key: string, data: Buffer | string) => {
    const path = plain(join(book, key));
    if (!existsSync(path)) save(path, data);
  };
  create("index.md", preset(id).index.replaceAll("{{name}}", () => basename(root)));
  create("rules.md", rules(root));
  const rows = files.docs.map((d) => "| " + escapeCell(label(d)) + " | | | |").join("\n");
  create("references/setup-report.md", say("report", { rows }) + "\n");
}
