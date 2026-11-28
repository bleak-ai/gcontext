// What each operation of a proposal does to the lines of the handbook, from the folder of the proposal (addition/ of a
// capture): its file, the old line and the new lines, the line before an add, and whether it applied. A piece with no
// operation names the facts that the handbook already has in its summary (e123, or a range e1956-e1963): their lines come
// from the ledger of the proposal, else from the ledger of the instance. Read only. The review of the viewer
// The addition review uses it to show the operations of each piece.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { load, type Entry, type Ledger } from "../facts/ledger.js";
import { paths, proposalFacts } from "../state/handbook.js";

// One operation of a piece with its lines. file: the file it changes; an update or a supersede names a fact id, and the
// ledger gives its file. old: the line before an update or a supersede, or the whole text of a removed file (remove_file). lines: the new line of an update, the new lines
// of an add or a new_file, or the text of an operation that did not apply. context: the line before an add.
// error: why the operation did not apply; null when it applied.
export type OperationLines = {
  op: string; file: string | null; id: string | null; text: string | null;
  old: string | null; lines: string[]; context: string | null; applied: boolean; error: string | null;
};
// A line of the handbook by its fact id: its file, its section, and its exact text.
export type FactLine = { id: string; file: string; section: string; span: string };
// existing: for a piece with no operation, the lines that its summary names.
export type PieceLines = { id: string; summary: string | null; errors: string[]; operations: OperationLines[]; existing: FactLine[] };

type Raw = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : null);
const readText = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);
const nonEmpty = (value: string) => value.split("\n").map((line) => line.trimEnd()).filter((line) => line.trim());

// The list marker that operations.ts puts in front of a new line. Two lines are the same line without it.
const marker = /^\s*(?:[-*]|\d+\.)\s+/;
const bare = (line: string) => line.replace(marker, "").trim();
const holds = (line: string, wanted: string) => !!wanted.trim() && (line.includes(wanted.trim()) || bare(line) === bare(wanted));

// A run of changed lines in the diff of one file: the removed lines, and the indexes in after/ of the added lines that
// come with them. An update is one run: its old line is the removed line at the place of its new line.
type Run = { removed: string[]; added: number[] };

// The runs of each file of changes.diff, by the path of the file. The header of a file is the header of the loader
// (viewer/src/loader.ts, splitDiff): a new file has a/after/<path>.
function fileRuns(diff: string): Map<string, Run[]> {
  const files = new Map<string, Run[]>();
  let runs: Run[] | null = null;
  let run: Run | null = null;
  let at = -1;
  for (const line of diff.split("\n")) {
    const head = /^diff --git a\/(?:before\/|after\/)?(.+?) b\/(?:after\/|before\/)?(.+)$/.exec(line);
    if (head) { runs = []; files.set(head[2] ?? head[1] ?? "?", runs); run = null; at = -1; continue; }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (runs && hunk) { at = Math.max(0, Number(hunk[1]) - 1); run = null; continue; }
    // The lines before the first hunk of a file are its header.
    if (!runs || at < 0) continue;
    if (line.startsWith(" ")) { run = null; at += 1; }
    else if (line.startsWith("-")) {
      if (!run || run.added.length) { run = { removed: [], added: [] }; runs.push(run); }
      run.removed.push(line.slice(1));
    } else if (line.startsWith("+")) {
      if (!run) { run = { removed: [], added: [] }; runs.push(run); }
      run.added.push(at);
      at += 1;
    }
  }
  return files;
}

// The fact ids that a summary names: e123, and each id of a range such as e1956-e1963 (50 at most for one range).
export function factIds(summary: string): string[] {
  const ids: string[] = [];
  for (const found of summary.matchAll(/\be(\d+)(?:\s*-\s*e?(\d+))?\b/g)) {
    const from = Number(found[1]);
    const to = found[2] && Number(found[2]) >= from ? Math.min(Number(found[2]), from + 50) : from;
    for (let id = from; id <= to; id++) ids.push(`e${id}`);
  }
  return [...new Set(ids)];
}

// The error of an operation that did not apply: since 2026-11-11, applyOperations (operations.ts) keeps the reason in
// plain words on the operation, in "refused". A capture before wrote the JSON of the operation, cut to 200 characters,
// then ": " and the reason, in the errors of the piece. null when the operation applied.
function refusal(operation: Raw, errors: string[]): string | null {
  if (typeof operation.refused === "string") return operation.refused;
  const prefix = `${JSON.stringify(operation).slice(0, 200)}: `;
  const found = errors.find((error) => error.startsWith(prefix));
  return found === undefined ? null : found.slice(prefix.length);
}

// The pieces of a proposal with the lines of each operation. dir: the addition folder. [] when it has no operations.json.
export function proposalLines(instance: string, dir: string): PieceLines[] {
  const file = join(dir, "operations.json");
  if (!existsSync(file)) return [];
  const operations = JSON.parse(readFileSync(file, "utf8")) as { pieces?: { label: string; summary?: string; errors?: string[]; operations?: Raw[] }[] };
  const ledgers = [load(proposalFacts(dir)), load(paths(instance).ledger)].filter((ledger): ledger is Ledger => !!ledger);
  const entry = (id: string): Entry | null => {
    for (const ledger of ledgers) { const found = ledger.entries.find((item) => item.id === id); if (found) return found; }
    return null;
  };
  const runs = fileRuns(readText(join(dir, "changes.diff")) ?? "");
  const texts = new Map<string, { before: string[] | null; after: string[] }>();
  const linesOf = (path: string) => {
    if (!texts.has(path)) {
      const before = readText(join(dir, "before", path));
      texts.set(path, { before: before === null ? null : before.split("\n"), after: (readText(join(dir, "after", path)) ?? "").split("\n") });
    }
    return texts.get(path)!;
  };

  const lines = (operation: Raw, errors: string[]): OperationLines => {
    const op = text(operation.op) ?? "?";
    const id = text(operation.id);
    const known = id ? entry(id) : null;
    const path = text(operation.file) ?? known?.file ?? null;
    const own = text(operation.text) ?? text(operation.new_text);
    const error = refusal(operation, errors);
    const base: OperationLines = { op, file: path, id, text: own, old: null, lines: [], context: null, applied: error === null, error };
    // An operation that did not apply keeps its own text, for the page to show what is lost.
    if (error !== null || !path) return { ...base, lines: nonEmpty(own ?? "") };
    if (op === "new_file") return { ...base, lines: nonEmpty(own ?? "") };
    const { before, after } = linesOf(path);
    // A removed file: its old text, and no new line.
    if (op === "remove_file") return { ...base, old: before ? before.join("\n").trimEnd() : null, lines: [] };
    const changed = runs.get(path) ?? [];
    const added = changed.flatMap((item) => item.added);
    // The first added line of after/ at or after start that holds the wanted text, else any line of after/ that holds it.
    const find = (wanted: string, start = 0) => added.find((index) => index >= start && holds(after[index] ?? "", wanted))
      ?? after.findIndex((line, index) => index >= start && holds(line, wanted));
    const runOf = (index: number) => changed.find((item) => item.added.includes(index)) ?? null;
    const beforeLine = (span: string | null) => (span ? before?.find((line) => line.includes(span)) ?? span : null);

    if (op === "update") {
      const wanted = nonEmpty(text(operation.new_text) ?? "");
      const at = wanted.length ? find(wanted[0]!) : -1;
      const run = at >= 0 ? runOf(at) : null;
      const position = run ? run.added.indexOf(at) : -1;
      const old = run ? run.removed[position] ?? run.removed[run.removed.length - 1] ?? null : beforeLine(text(operation.span));
      return { ...base, old, lines: at >= 0 ? after.slice(at, at + wanted.length) : wanted };
    }
    if (op === "supersede") {
      const old = beforeLine(known?.span ?? null);
      // A span that was a part of a line leaves the rest of the line: the added line at the same place.
      const run = changed.find((item) => old !== null && item.removed.includes(old)) ?? null;
      const rest = run && old !== null ? run.added[run.removed.indexOf(old)] : undefined;
      return { ...base, old, lines: rest === undefined ? [] : [after[rest] ?? ""] };
    }
    if (op === "add") {
      const found: number[] = [];
      for (const line of nonEmpty(own ?? "")) {
        const at = find(line, (found[found.length - 1] ?? -1) + 1);
        if (at >= 0) found.push(at);
      }
      // The context: the last line with text above the first new line.
      const above = found.length ? after.slice(0, found[0]).filter((line) => line.trim()) : [];
      return { ...base, lines: found.length ? found.map((index) => after[index] ?? "") : nonEmpty(own ?? ""), context: above[above.length - 1] ?? null };
    }
    return { ...base, lines: nonEmpty(own ?? "") };
  };

  return (operations.pieces ?? []).map((piece) => {
    const errors = piece.errors ?? [];
    const operated = (piece.operations ?? []).map((operation) => lines(operation, errors));
    const existing = operated.length ? [] : factIds(piece.summary ?? "").flatMap((id) => {
      const found = entry(id);
      return found ? [{ id, file: found.file, section: found.section, span: found.span }] : [];
    });
    return { id: piece.label, summary: piece.summary ?? null, errors, operations: operated, existing };
  });
}
