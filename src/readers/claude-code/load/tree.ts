import type { LoadEvent, LoadMode, LoadRecord, LoadView, ModeContext } from "../../../gateway/load/contract.js";

const MAX_FILES = 80;
const MAX_ROWS = 160;
const MAX_DEPTH = 4;
const MAX_NAME = 120;

type Evidence = "full" | "partial" | "earlier" | "unread";
type Branch = { name: string; path?: string; children: Map<string, Branch> };

const compare = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

// Keep filenames on one line. Escape format controls, including terminal and bidi controls.
function display(value: string, max = MAX_NAME): string {
  const safe = value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (character) =>
    `\\u${character.codePointAt(0)!.toString(16).padStart(4, "0")}`);
  return safe.length <= max ? safe : `${safe.slice(0, max - 3)}...`;
}

function relativePath(path: string): boolean {
  return !!path && !path.startsWith("/") && !/^[A-Za-z]:/.test(path)
    && !path.includes("\\") && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

function evidence(view: LoadView, path: string): Evidence {
  const all = view.records.filter((record) => record.path === path);
  const current = all.filter((record) => record.epoch === view.epoch);
  const latest = current.at(-1);
  if (!latest) return all.length ? "earlier" : "unread";
  if (latest.totalLines === 0) return "full";
  // Only join ranges from the same observed file version.
  const ranges = current.filter((record) => record.hash === latest.hash && record.totalLines === latest.totalLines)
    .filter(validRange).sort((a, b) => a.startLine - b.startLine);
  let covered = 0;
  for (const range of ranges) {
    if (range.startLine > covered + 1) break;
    covered = Math.max(covered, range.endLine);
  }
  return covered >= latest.totalLines ? "full" : "partial";
}

function validRange(record: LoadRecord): boolean {
  return Number.isInteger(record.startLine) && Number.isInteger(record.endLine)
    && record.startLine >= 1 && record.endLine >= record.startLine && record.endLine <= record.totalLines;
}

function select(context: ModeContext) {
  if (context.event.kind !== "start") return [];
  const snippet = context.read("index.md", 1, 120);
  if (!snippet) return [];
  if (snippet.text.length <= 12_000) return [snippet];
  // The shared reader already applies this limit. Keep it here for other readers of the contract.
  const end = snippet.text.lastIndexOf("\n", 12_000);
  if (end < 0) return [];
  const text = snippet.text.slice(0, end);
  return [{ ...snippet, text, endLine: snippet.startLine + text.split("\n").length - 1 }];
}

function report(view: LoadView): string {
  const files = [...new Set(view.files.filter(relativePath))].sort(compare);
  const root: Branch = { name: "", children: new Map() };
  for (const path of files.slice(0, MAX_FILES)) {
    const parts = path.split("/");
    const folders = parts.slice(0, Math.min(parts.length - 1, MAX_DEPTH));
    let node = root;
    for (const folder of folders) {
      let child = node.children.get(`${folder}/`);
      if (!child) {
        child = { name: `${folder}/`, children: new Map() };
        node.children.set(`${folder}/`, child);
      }
      node = child;
    }
    const name = parts.length > MAX_DEPTH + 1 ? path : parts.at(-1)!;
    node.children.set(path, { name, path, children: new Map() });
  }

  const rows: string[] = [];
  let shown = 0;
  function visit(node: Branch, prefix: string) {
    const children = [...node.children.values()].sort((a, b) => compare(a.name, b.name));
    for (let i = 0; i < children.length && rows.length < MAX_ROWS; i++) {
      const child = children[i]!;
      const last = i === children.length - 1;
      const mark = last ? "`- " : "+- ";
      if (child.path) {
        rows.push(`${prefix}${mark}${display(child.name)} [${evidence(view, child.path)}]`);
        shown++;
      } else {
        rows.push(`${prefix}${mark}${display(child.name)}`);
        visit(child, `${prefix}${last ? "   " : "|  "}`);
      }
    }
  }
  visit(root, "");
  const omitted = files.length - shown;
  return [
    `gcontext: ${display(view.name, 80)}`,
    ...(rows.length ? rows : ["No handbook files."]),
    ...(omitted ? [`${omitted} ${omitted === 1 ? "file" : "files"} omitted.`] : []),
    "Evidence only. full: all lines supplied or read. partial: some lines. earlier: a prior period. unread: no record.",
    ...(view.uncertain ? ["Earlier content may no longer be in context."] : []),
  ].join("\n");
}

function message(view: LoadView, event: LoadEvent): string | undefined {
  if (event.kind === "prompt" || (event.kind === "read" && !event.changed)) return undefined;
  return report(view);
}

export const treeMode: LoadMode = { id: "tree", select, message, status: (view) => report(view) };
