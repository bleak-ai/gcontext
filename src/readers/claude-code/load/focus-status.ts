import { readFileSync } from "node:fs";
import type { LoadEvent, LoadRecord, LoadView } from "../../../gateway/load/contract.js";
import { readHistory, type ReadFile, type ReadGroup, type ReadPeriod } from "../../../gateway/load/read-history.js";
import { clipStatusLine } from "./status.js";

const template = readFileSync(new URL("focus.md", import.meta.url), "utf8").trimEnd();
const MAX_ROWS = 10;
const heading = (view: LoadView) => template.replace("{{name}}", () => clipStatusLine(view.name, Infinity));
const empty = (view: LoadView) => `${heading(view)}: no handbook reads this turn`;
const recordsOf = (file: ReadFile) => file.records[file.period];
function label(period: ReadPeriod, view: LoadView): string {
  if (period === "current") return "This turn";
  if (period === "earlier") return "Earlier";
  return view.boundary === "compaction" ? "Before compaction" : view.boundary === "resume" ? "Before resume" : "Before restart";
}

// Keep versions and context periods separate when inspecting ranges.
function ranges(records: LoadRecord[]): string {
  const groups = new Map<string, LoadRecord[]>();
  for (const record of records) {
    const key = `${record.epoch}:${record.hash}:${record.totalLines}`;
    const group = groups.get(key) ?? [];
    group.push(record);
    groups.set(key, group);
  }
  return [...groups.values()].map(group => {
    const spans: { start: number; end: number }[] = [];
    for (const record of [...group].sort((a, b) => a.startLine - b.startLine)) {
      const last = spans.at(-1);
      if (last && record.startLine <= last.end + 1) last.end = Math.max(last.end, record.endLine);
      else spans.push({ start: record.startLine, end: record.endLine });
    }
    return `read ${spans.map(span => `${span.start}-${span.end}`).join(", ")}`;
  }).join("; ");
}

function complete(records: LoadRecord[]): boolean {
  const latest = records.at(-1);
  if (!latest || latest.totalLines < 1) return false;
  const version = records.filter(record => record.epoch === latest.epoch && record.hash === latest.hash && record.totalLines === latest.totalLines)
    .sort((a, b) => a.startLine - b.startLine);
  let covered = 0;
  for (const record of version) {
    if (record.startLine > covered + 1) break;
    covered = Math.max(covered, record.endLine);
  }
  return covered >= latest.totalLines;
}

const minimumRows = (group: ReadGroup) => group.files.length ? Math.min(3, group.files.length + 1) : group.period === "current" ? 1 : 0;

export function focusStatus(view: LoadView, event: LoadEvent): string {
  const columns = event.columns !== undefined && Number.isFinite(event.columns)
    ? Math.max(1, Math.min(100, Math.floor(event.columns))) : 80;
  const paint = (code: string, text: string) => event.color ? `\u001b[${code}m${text}\u001b[0m` : text;
  const groups = readHistory(view);
  if (!groups.some(group => group.files.length)) return paint("2", clipStatusLine(empty(view), columns));
  const rows = [paint("36", clipStatusLine(heading(view), columns))];
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    if (!group.files.length) {
      if (group.period === "current") rows.push(paint("2", clipStatusLine("  This turn: no reads", columns)));
      continue;
    }
    // Reserve a heading, one file, and an omitted count for every later group.
    const reserved = groups.slice(i + 1).reduce((sum, next) => sum + minimumRows(next), 0);
    const available = MAX_ROWS - rows.length - reserved;
    const count = group.files.length <= available - 1 ? group.files.length : available - 2;
    rows.push(paint("2", clipStatusLine(`  ${label(group.period, view)}`, columns)));
    for (const file of group.files.slice(0, count)) {
      const suffix = complete(recordsOf(file)) ? "" : " (partial)";
      const code = group.period === "current" ? "1" : "2";
      if (suffix && columns >= suffix.length + 8) {
        rows.push(paint(code, clipStatusLine(`    ${file.path}`, columns - suffix.length)) + paint("2", suffix));
      } else rows.push(paint(code, clipStatusLine(`    ${file.path}${suffix}`, columns)));
    }
    const omitted = group.files.length - count;
    if (omitted) rows.push(paint("2", clipStatusLine(`    +${omitted} more ${omitted === 1 ? "file" : "files"}`, columns)));
  }
  return rows.join("\n");
}

type Branch = { name: string; file?: ReadFile; children: Map<string, Branch> };
function tree(files: ReadFile[]): string[] {
  const root: Branch = { name: "", children: new Map() };
  for (const file of files) {
    const parts = file.path.split("/");
    let parent = root;
    for (const name of parts.slice(0, -1)) {
      let folder = parent.children.get(`${name}/`);
      if (!folder) { folder = { name: `${name}/`, children: new Map() }; parent.children.set(`${name}/`, folder); }
      parent = folder;
    }
    parent.children.set(file.path, { name: parts.at(-1)!, file, children: new Map() });
  }
  const rows: string[] = [];
  const visit = (parent: Branch, depth: number) => {
    for (const child of parent.children.values()) {
      const suffix = child.file && !complete(recordsOf(child.file)) ? " (partial)" : "";
      rows.push(clipStatusLine(`${"  ".repeat(depth)}${child.name}${suffix}`, Infinity));
      visit(child, depth + 1);
    }
  };
  visit(root, 2);
  return rows;
}

function report(view: LoadView, details: boolean): string {
  const groups = readHistory(view);
  if (!groups.some(group => group.files.length)) return empty(view);
  const rows = [heading(view)];
  for (const group of groups) {
    if (!group.files.length) {
      if (group.period === "current") rows.push("  This turn: no reads");
      continue;
    }
    rows.push(`  ${label(group.period, view)}`);
    if (!details) { rows.push(...tree(group.files)); continue; }
    for (const file of group.files) {
      const records = recordsOf(file);
      rows.push(`    ${clipStatusLine(file.path, Infinity)}: ${ranges(records)}${complete(records) ? "" : " (partial)"}`);
      for (const period of ["earlier", "before"] as const) {
        if (period !== file.period && file.records[period].length) rows.push(`      ${label(period, view)}: ${ranges(file.records[period])}`);
      }
    }
  }
  return rows.join("\n");
}

export const focusDetails = (view: LoadView) => report(view, true);
export const focusHistory = (view: LoadView) => report(view, false);
