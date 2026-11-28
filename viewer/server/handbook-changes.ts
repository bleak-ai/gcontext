// The Changes list of the Handbook tab (item 2): what changed in the
// handbook, newest first, from two sources that exist. No new stored data, no write, no model call.
//   - The accepted captures: addition/status.json of each capture folder with the status accepted. Who: you asked (the
//     folder has request.json), gcontext (the folder has the mark of an automatic capture), else you. The files are the
//     written and removed files, with the lines that the proposal added and removed (addition/before and after).
//   - The direct changes (src/gateway/edit/changes.ts), with their Undo. An Accept never gets an Undo (the maintainer, 2026-11-15:
//     "Never").
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { automaticOf } from "../../src/gateway/ready/marks.js";
import { directChanges, type ChangeRow } from "../../src/gateway/edit/changes.js";
import { lineCounts } from "../../src/gateway/edit/line-counts.js";
import { readAgent } from "../../src/gateway/agents/presets.js";
import { existingInstance, instancePaths } from "../../src/gateway/state/paths.js";
import type { ChangeWho, ChangedFile, HandbookChange } from "./contract.js";

type Status = { status?: string; changed?: string[]; written?: string[]; removed?: string[]; accepted_at?: string; at?: string };
const readJson = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };
const text = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };

// The capture folders of a handbook: <traces>/<session>/<capture-* or rerun-*>.
export function captureFolders(instance: string): string[] {
  const traces = existingInstance(instance).traces;
  if (!existsSync(traces)) return [];
  const folders: string[] = [];
  for (const session of readdirSync(traces, { withFileTypes: true })) {
    if (!session.isDirectory()) continue;
    for (const name of readdirSync(join(traces, session.name))) if (/^(capture|rerun)-/.test(name)) folders.push(resolve(traces, session.name, name));
  }
  return folders;
}

// The label of an agent ID, or the ID.
function labelOf(instance: string, agent: string): string {
  try { return readAgent(instance, agent)?.label ?? agent; } catch { return agent; }
}

// One accepted capture: its time and who, and with files true its files with their counts.
function acceptedCapture(instance: string, dir: string, files: boolean): Omit<HandbookChange, "session"> | null {
  const status = readJson<Status>(join(dir, "addition", "status.json"));
  if (status?.status !== "accepted") return null;
  const automatic = automaticOf(dir);
  const who: ChangeWho = existsSync(join(dir, "request.json")) ? "asked" : automatic ? "automatic" : "you";
  const paths = [...new Set([...(status.written ?? status.changed ?? []), ...(status.removed ?? [])])].sort();
  return {
    key: `capture:${dir}`, time: status.accepted_at ?? status.at ?? "", who, ...(automatic && { agent: labelOf(instance, automatic.agent) }),
    files: files ? paths.map((path): ChangedFile => ({ path, ...lineCounts(text(join(dir, "addition", "before", path)), text(join(dir, "addition", "after", path))) })) : [],
  };
}

// One direct change, with its files: a move names its from and to with no counts.
function directRow(instance: string, change: ChangeRow): HandbookChange {
  const dir = join(instancePaths(instance).changes, change.id);
  // A removed folder lists each of its files.
  const each = change.kind === "removed" && change.files ? change.files : change.path ? [change.path] : [];
  const files: ChangedFile[] = change.kind === "moved" ? [{ path: change.from!, to: change.to!, added: 0, removed: 0 }]
    : each.map((path) => ({ path, ...lineCounts(text(join(dir, "before", path)), text(join(dir, "after", path))) }));
  return { key: `direct:${change.id}`, time: change.done ?? change.time, who: "direct", agent: change.label, files, change };
}

// The whole list, newest first. titles: the title of the session row of each capture folder, so the link says the same
// title as Sessions. A capture with no row says the title of its trace, else its session ID.
export function handbookChanges(instance: string, titles: Map<string, string>): HandbookChange[] {
  const rows: HandbookChange[] = [];
  for (const dir of captureFolders(instance)) {
    const row = acceptedCapture(instance, dir, true);
    if (!row) continue;
    const trace = readJson<{ title?: string; session?: string }>(join(dir, "trace.json"));
    rows.push({ ...row, session: { dir, title: titles.get(dir) ?? trace?.title ?? trace?.session ?? dir.split("/").at(-2)! } });
  }
  for (const change of directChanges(instance)) rows.push(directRow(instance, change));
  return rows.sort((a, b) => b.time.localeCompare(a.time) || a.key.localeCompare(b.key));
}

// The newest change of a handbook, for the home page: its time and who. An undone direct change does not count. No file
// is compared, so it stays fast.
export function lastChange(instance: string): { time: string; who: ChangeWho } | undefined {
  let last: { time: string; who: ChangeWho } | undefined;
  const take = (time: string, who: ChangeWho) => { if (time && (!last || time > last.time)) last = { time, who }; };
  for (const dir of captureFolders(instance)) { const row = acceptedCapture(instance, dir, false); if (row) take(row.time, row.who); }
  for (const change of directChanges(instance)) if (!change.undone) take(change.done ?? change.time, "direct");
  return last;
}
