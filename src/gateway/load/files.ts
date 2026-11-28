import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import type { LoadSnippet } from "./contract.js";

export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const safeLabel = (text: string) => text.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, "?");

export function within(root: string, path: string): boolean {
  const part = relative(root, path);
  return part === "" || (!part.startsWith(`..${sep}`) && part !== ".." && !isAbsolute(part));
}

// A handbook is new while its root index.md holds a {{...}} blank of the starter handbook. init, the start text, and the
// guard use this one test. The seed fills the blank of the root index.md as its last write.
export function handbookIsNew(root: string): boolean {
  const index = resolve(root, "index.md");
  return existsSync(index) && readFileSync(index, "utf8").includes("{{");
}

// The real path of a path that may not exist yet. Each part that exists is resolved with its links, in order, so "..",
// a link to a folder, and a link to a missing file give the path that a write reaches. The rest of a missing part
// follows as text. The case of an existing part comes from the disk.
export function realTarget(path: string, depth = 0): string {
  if (depth > 40) throw new Error("The path has too many links.");
  if (!isAbsolute(path)) throw new Error("The path must be absolute.");
  const parts = path.split(sep);
  let current: string = sep;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (!part || part === ".") continue;
    if (part === "..") { current = dirname(current); continue; }
    const next = current === sep ? `${sep}${part}` : `${current}${sep}${part}`;
    let link = false;
    try { link = lstatSync(next).isSymbolicLink(); } catch { return resolve(next, ...parts.slice(i + 1).filter(Boolean)); }
    if (!link) { current = realpathSync.native(next); continue; }
    try { current = realpathSync.native(next); } catch {
      // A link to a missing file: a write creates the target of the link.
      const target = readlinkSync(next);
      current = realTarget(isAbsolute(target) ? target : `${current}${sep}${target}`, depth + 1);
    }
  }
  return current;
}

export function handbookPath(root: string, path: string): string | undefined {
  try {
    const base = realpathSync(root);
    const target = realpathSync(resolve(base, path));
    if (!within(base, target) || !target.endsWith(".md") || !lstatSync(target).isFile()) return undefined;
    return target;
  } catch { return undefined; }
}

// skip: the path of the rules file, when it is in the handbook folder (rulesInside of state/paths.ts).
export function inventory(root: string, skip?: string): string[] {
  const base = realpathSync(root);
  const files: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (depth > 30) throw new Error("The handbook exceeds 30 folder levels.");
    for (const item of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en"))) {
      if (item.name.startsWith(".") || item.isSymbolicLink()) continue;
      const path = resolve(dir, item.name);
      if (item.isDirectory()) visit(path, depth + 1);
      else if (item.isFile() && item.name.endsWith(".md")) {
        const file = relative(base, path).split(sep).join("/");
        if (file !== skip) files.push(file);
      }
      if (files.length > 10000) throw new Error("The handbook exceeds the trial limit of 10000 Markdown files.");
    }
  };
  visit(base, 0);
  return files;
}

export function readSnippet(root: string, path: string, startLine = 1, maxLines = 120): LoadSnippet | undefined {
  const target = handbookPath(root, path);
  if (!target || lstatSync(target).size > 2_000_000 || !Number.isInteger(startLine) || startLine < 1 || !Number.isInteger(maxLines) || maxLines < 1) return undefined;
  const text = readFileSync(target, "utf8");
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  const selected: string[] = [];
  let length = 0;
  for (const line of lines.slice(startLine - 1, startLine - 1 + Math.min(maxLines, 2000))) {
    if (length + line.length + (selected.length ? 1 : 0) > 12000) break;
    selected.push(line);
    length += line.length + (selected.length > 1 ? 1 : 0);
  }
  if (!selected.length) return undefined;
  return { path: relative(realpathSync(root), target).split(sep).join("/"), text: selected.join("\n"), startLine,
    endLine: startLine + selected.length - 1, totalLines: lines.length, hash: digest(text) };
}
