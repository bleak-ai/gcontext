// One addition to a real handbook, as a proposal: the fact index selects the related facts (facts/embeddings.ts) on a staged copy of the included files,
// and nothing in the handbook changes. The folder of the addition keeps before/, after/, changes.diff, the view, the
// operations, the calls, the staged ledger, and status.json. accept writes the changed files to the handbook, but only when
// each of them, and the ledger, are as they were at the proposal, without the parts that the review marked Bad (marks.ts).
// reject only marks the addition.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { call as modelCall } from "../../models/runner.js";
import { changedFiles, diff } from "./folders.js";
import { measure } from "../../models/measures.js";
import type { Call, CallFunction } from "../../models/types.js";
import { hash, load, save } from "../facts/ledger.js";
import { addition } from "../facts/embeddings.js";
import { prepareIndex, IndexPreparationError } from "../facts/build.js";
import { manifest, assertSnapshot, indexMetadata, prepareVectorsOpen, factIndexMode } from "../facts/preparation.js";
import { withLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { groupAddition, groupPieces, PIECES_CAP, selectPieces, VIEW_CAP } from "./group.js";
import { assertWritePath, closedPaths, included, paths, proposalFacts, protector, readSetup, stage } from "../state/handbook.js";
import { marksState, trimmedFacts } from "./marks.js";
import type { LeftOut } from "./changes.js";
import { retryNext, step, stepAttributes } from "../timings.js";
import { jevLog, jevTotals } from "../steps/decisions.js";
import { savedSelection, stepsProposal, type StepsResult } from "../steps/proposal.js";
import { GLOBAL_RULES } from "../steps/select.js";

type Status = {
  status: "waiting" | "running" | "proposed" | "accepted" | "rejected" | "failed" | "no-change";
  changed: string[];
  before: Record<string, string | null>; // the hash of each changed file at the proposal; null for a new file
  ledger: string; // the hash of the ledger at the proposal
  at: string;
  error?: string;
  phase?: "index" | "proposal";
  written?: string[]; // after Accept: the files that it wrote
  removed?: string[]; // after Accept: the files that it removed (remove_file)
  left_out?: LeftOut[]; // after a trimmed Accept: the Bad blocks that it did not write
  nothing?: true; // a request with no related fact: no model call, "Nothing to change"
  stopReason?: string; // a shortlist stop, shown as the no-change result
  accept_note?: string; // what an Accept did when the handbook changed during the review (acceptCapture)
};

// One contribution of a proposal: a piece of a capture (label: its ID).
export type Contribution = { label: string; text: string };

// grouped: one call for each group of pieces (group.ts) in place of one call for each piece (overnight-task iteration 2:
// the 10 XL pieces in 2 calls passed every check). The default of propose is "grouped" of settings.json, true when it is
// absent (the first daily-use trial ran grouped). A large group can drop a sentence of a piece ("old and new", overnight-task
// iterations 6 to 9). cap: the largest view of one group, in characters.
// effort: the effort level of the addition calls of this proposal; false for the default of claude.
// request: the contributions are a request of the owner: one call
// for each, with the prompt of a request, and no call when no fact relates to it. A request with no changed file ends
// as no-change.
// reads: the handbook files that the session read (reads.json of the capture). The view shows the index.md of their
// folders in full (selectionView).
// steps: the proposal of a steps capture: Compare and Place
// by Jev and one Write call for each group (steps/proposal.ts). captureDir: the capture folder, with select.json and
// before/rules.md.
export type ProposeOptions = { grouped?: boolean; cap?: number; effort?: string | false; request?: boolean; reads?: string[]; steps?: { captureDir: string } };

// The effort level of the addition calls when neither the options nor settings.json name one (overnight-task iteration 4).
export const ADDITION_EFFORT: string | undefined = undefined;

// The times of one claude -p call from its result event: the whole call as claude reports it, and the model (API) part.
// The rest of the seconds of the call is the start of the process and its end.
const timing = (events: unknown[]) => {
  const result = (events as Record<string, any>[]).findLast((event) => event?.type === "result");
  return result ? { claude_ms: result.duration_ms ?? null, api_ms: result.duration_api_ms ?? null } : {};
};

const hashOf = (file: string) => (existsSync(file) ? hash(readFileSync(file, "utf8")) : null);
function assertInputs(instance: string, expected: { rules: string | null; settings: string | null }) {
  const state = existingInstance(instance);
  if (hashOf(state.rules) !== expected.rules || hashOf(join(state.root, "settings.json")) !== expected.settings) throw new Error("The rules or settings changed during review. Make a new proposal before accepting.");
}
// A write to a file next to the target, then a rename: a reader never sees half a status.json.
const writeJson = (file: string, value: unknown) => { const next = `${file}.${process.pid}.next`; writeFileSync(next, JSON.stringify(value, null, 2) + "\n"); renameSync(next, file); };
export const writeStatus = (dir: string, value: Partial<Status> & Pick<Status, "status">) => {
  mkdirSync(dir, { recursive: true });
  writeJson(join(dir, "status.json"), { changed: [], before: {}, ledger: "", at: new Date().toISOString(), ...value });
};

// The proposal of a list of contributions, in dir: one call for each group of contributions (group.ts), in order, on one
// staged copy, so a later group sees what an earlier one changed; groups.json and groups/ keep the groups. A group whose
// answer is not JSON falls back to one call for each of its pieces. With grouped: false, one call for each contribution.
// One diff and one accept for all of them.
// A file that changed since the last build (a person, git, or an accepted addition outside the gateway) gets its
// build first: that is a paid call for each part of the file.
export async function propose(instance: string, contributions: Contribution[], dir: string, options: ProposeOptions = {}): Promise<string> {
  return withLock(existingInstance(instance).lock, () => proposeLocked(instance, contributions, dir, options), 0);
}
async function proposeLocked(instance: string, contributions: Contribution[], dir: string, options: ProposeOptions): Promise<string> {
  const state = existingInstance(instance);
  const inputs = { rules: hashOf(state.rules), settings: hashOf(join(state.root, "settings.json")) };
  const setup = readSetup(instance);
  const grouped = !options.request && !options.steps && (options.grouped ?? setup.grouped ?? false);
  let nothing = !!options.request;
  const where = paths(instance);
  writeStatus(dir, { status: "running" });
  try {
    const before = join(dir, "before");
    const after = join(dir, "after");
    // The steps of the timings of the capture (gateway/timings.ts).
    const sourceManifest = step("stage copy", () => {
      stage(setup, before);
      cpSync(before, after, { recursive: true });
      const sourceManifest = manifest(before);
      writeJson(join(dir, "manifest.json"), sourceManifest);
      writeJson(join(dir, "inputs.json"), inputs);
      writeFileSync(join(dir, "contribution.md"), contributions.map((item) => `## ${item.label}\n\n${item.text.trim()}\n`).join("\n"));
      return sourceManifest;
    });

    writeStatus(dir, { status: "running", phase: "index" });
    const preparation = await step("fact index check", () => prepareIndex(instance, before, { reportDir: join(dir, "index") }));
    writeJson(join(dir, "index-preparation.json"), preparation);
    writeStatus(dir, { status: "running", phase: "proposal" });
    const ledger = load(where.ledger)!;
    const ledgerHash = hashOf(where.ledger)!;

    const calls: Call[] = [];
    // Every call of this function is an addition call: the build of a changed file makes its own calls in build.ts.
    const effort = options.effort ?? setup.effort ?? ADDITION_EFFORT;
    const call: CallFunction = (prompt, callOptions) => {
      const made = modelCall(prompt, after, setup.model, { ...(effort ? { effort } : {}), ...callOptions });
      calls.push(made);
      return made;
    };
    const started = Date.now();
    const reads = options.reads ?? [];
    const done: { label: string; summary?: string; errors: string[]; operations: unknown; notes?: string[] }[] & { notes?: string[] } = [];
    const folderOf = (position: number, label: string) => join(dir, "pieces", `${String(position + 1).padStart(2, "0")}-${label.replace(/[^A-Za-z0-9._-]/g, "-")}`);
    const groupsMade: { pieces: string[]; view_characters: number; calls: number; note?: string; retry?: boolean; fallback?: boolean }[] = [];
    let stepsResult: StepsResult | undefined;
    let jev = { calls: 0, tokens: 0, milliseconds: 0 };
    if (options.steps) {
      const captureDir = options.steps.captureDir;
      const selection = savedSelection(captureDir);
      const log = jevLog(dir);
      const rules = { handbookRules: readFileSync(join(captureDir, "before", "rules.md"), "utf8"), globalRules: GLOBAL_RULES };
      const result = await step("steps", () => stepsProposal({ dir, handbook: after, ledger, contributions, selection, vectors: where.vectors, reads, rules, call, log, protect: protector(setup), exclude: closedPaths(setup) }));
      stepsResult = result;
      for (const [position, record] of result.pieces.entries()) {
        mkdirSync(folderOf(position, record.label), { recursive: true });
        writeJson(join(folderOf(position, record.label), "operations.json"), record);
        done.push(record);
      }
      writeJson(join(dir, "groups.json"), { path: "steps", groups: result.groups, notes: result.notes });
      done.notes = result.notes;
      // The Jev calls of Select (select.json of the capture folder) and of this proposal.
      const selected = existsSync(join(captureDir, "select.json")) ? (JSON.parse(readFileSync(join(captureDir, "select.json"), "utf8")) as { jev?: typeof jev }).jev : undefined;
      const own = jevTotals(log);
      jev = { calls: own.calls + (selected?.calls ?? 0), tokens: own.tokens + (selected?.tokens ?? 0), milliseconds: own.milliseconds + (selected?.milliseconds ?? 0) };
    } else if (!grouped) {
      for (const [position, item] of contributions.entries()) {
        const result = await step(`addition ${position + 1}`, () => addition({ handbook: after, contribution: item.text, ledger, call, cache: where.vectors, save: true, protect: protector(setup), exclude: closedPaths(setup), writing: setup.writing, reads, ...(options.request && { request: true }) }), { piece: item.label });
        if (!("nothing" in result)) nothing = false;
        const folder = folderOf(position, item.label);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "view.md"), result.view);
        writeJson(join(folder, "selection.json"), result.selection);
        writeJson(join(folder, "operations.json"), result.operations);
        done.push({ label: item.label, summary: result.operations.summary, errors: result.operations.errors, operations: result.operations.operations ?? [] });
      }
    } else {
      // One call for each group, in order, on the one staged copy. The groups come from the selection of each piece on
      // the handbook before the first call; a later group selects again, so it sees what an earlier group added.
      const records = new Map<string, { summary?: string; errors: string[]; operations: unknown[]; notes: string[] }>();
      // The notes of each call: a label of the answer that names no piece, a twin operation, a retry. The notes of a
      // piece (iteration 7: a wrong verdict, a sentence "dropped: ...") stay in its record.
      const groupNotes: string[] = [];
      const first = await step("select facts", () => selectPieces(ledger, after, contributions, where.vectors, true), { pieces: contributions.length });
      const groups = contributions.length ? step("grouping", () => {
        const made = groupPieces(after, ledger, first, options.cap ?? VIEW_CAP, PIECES_CAP, reads);
        stepAttributes({ whole_characters: made.whole_characters, groups: made.length, cap: options.cap ?? VIEW_CAP });
        return made;
      }) : [];
      const run = async (pieces: Contribution[], position: number, retry: boolean, reuse?: (typeof groups)[number]) => {
        const group = reuse ?? groupPieces(after, ledger, await step("select facts", () => selectPieces(ledger, after, pieces, where.vectors, true), { pieces: pieces.length }), Infinity, PIECES_CAP, reads)[0]!;
        const callsBefore = calls.length;
        const result = groupAddition({ handbook: after, ledger, group, call, protect: protector(setup), exclude: closedPaths(setup), writing: setup.writing, reads });
        const folder = join(dir, "groups", `${String(position + 1).padStart(2, "0")}${retry ? "-retry" : ""}`);
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, "view.md"), result.view);
        writeJson(join(folder, "selection.json"), result.selection);
        writeJson(join(folder, "operations.json"), result.answer);
        const place = `group ${position + 1}${retry ? " retry" : ""}`;
        groupNotes.push(...result.answer.notes.map((note) => `${place}: ${note}`));
        if (result.broken) {
          // The fallback (overnight-task iteration 2): the group answer is not JSON, so no operation of it applied. Each
          // piece of the group gets one call of its own, as in the path of one call for each piece, in order, on the same
          // staged copy. Its record replaces the record of the group, and the parse error becomes a note, not an error.
          const why = `fallback: the group answer was not JSON, so the piece got one call of its own (${String(result.answer.errors[result.answer.errors.length - 1] ?? "").slice(0, 160)})`;
          groupNotes.push(`${place}: ${why}`);
          for (const [index, piece] of group.pieces.entries()) {
            const single = await step("fallback piece", () => addition({ handbook: after, contribution: piece.text, ledger, call, cache: where.vectors, save: true, protect: protector(setup), exclude: closedPaths(setup), writing: setup.writing, reads }), { piece: piece.label, reason: why });
            const own = join(folder, "fallback", `${String(index + 1).padStart(2, "0")}-${piece.label.replace(/[^A-Za-z0-9._-]/g, "-")}`);
            mkdirSync(own, { recursive: true });
            writeFileSync(join(own, "view.md"), single.view);
            writeJson(join(own, "selection.json"), single.selection);
            writeJson(join(own, "operations.json"), single.operations);
            const known = records.get(piece.label);
            records.set(piece.label, {
              summary: single.operations.summary ?? known?.summary, errors: [...(known?.errors ?? []), ...single.operations.errors],
              operations: [...(known?.operations ?? []), ...(single.operations.operations ?? [])], notes: [...(known?.notes ?? []), why],
            });
          }
          groupsMade.push({ pieces: group.pieces.map((piece) => piece.label), view_characters: result.view.length, calls: calls.length - callsBefore, fallback: true, ...(group.note ? { note: group.note } : {}), ...(retry ? { retry } : {}) });
          return [];
        }
        groupsMade.push({ pieces: group.pieces.map((piece) => piece.label), view_characters: result.view.length, calls: calls.length - callsBefore, ...(group.note ? { note: group.note } : {}), ...(retry ? { retry } : {}) });
        for (const record of result.records) {
          const known = records.get(record.label);
          // A retry keeps the errors and the notes of the first call, and adds its own record.
          records.set(record.label, known
            ? { summary: record.summary ?? known.summary, errors: [...known.errors, ...record.errors], operations: [...known.operations, ...record.operations], notes: [...known.notes, "retried: the first call named it in no operation and gave it no summary", ...record.notes] }
            : { summary: record.summary, errors: record.errors, operations: record.operations, notes: record.notes });
        }
        return result.missing;
      };
      let position = 0;
      for (const [index, group] of groups.entries()) {
        const pieces = group.pieces.map(({ label, text }) => ({ label, text }));
        // The first group uses the first selection. A later group selects again on the changed copy.
        const missing = await step(`group ${position + 1}`, () => run(pieces, position++, false, index === 0 ? group : undefined), { pieces: pieces.length });
        // A lost piece gets one more call, alone or with the other lost pieces of its group.
        if (missing.length) {
          const reason = `the answer named these pieces in no operation and gave them no summary: ${missing.join(", ")}`;
          retryNext(reason);
          await step(`group ${position} retry`, () => run(pieces.filter((piece) => missing.includes(piece.label)), position - 1, true), { reason });
        }
      }
      // The record of each piece, in the order of the pieces: operations.json of the proposal, and one folder each in
      // pieces/ (the viewer counts these folders for its progress).
      for (const [position, item] of contributions.entries()) {
        const record = records.get(item.label) ?? { errors: [], operations: [], notes: ["no group had this piece"] };
        const lost = !record.operations.length && !record.summary;
        const notes = lost ? [...record.notes, "lost: the answer gave no operation and no summary for this piece"] : record.notes;
        mkdirSync(folderOf(position, item.label), { recursive: true });
        writeJson(join(folderOf(position, item.label), "operations.json"), { ...record, notes });
        done.push({ label: item.label, summary: record.summary, errors: record.errors, operations: record.operations, notes });
      }
      writeJson(join(dir, "groups.json"), { cap: options.cap ?? VIEW_CAP, groups: groupsMade, notes: groupNotes });
      done.notes = groupNotes;
    }
    const measures = measure(calls, (Date.now() - started) / 1000);

    const files = step("changed files", () => changedFiles(before, after));
    // The characters that the proposal adds to the handbook, net: the reading cost of the handbook grows by this much.
    const size = (path: string) => (existsSync(path) ? readFileSync(path, "utf8").length : 0);
    Object.assign(measures, { added_characters: files.reduce((sum, path) => sum + size(join(after, path)) - size(join(before, path)), 0), path: options.request ? "request" : options.steps ? "steps" : grouped ? "grouped" : "each piece", effort: effort || "default", ...(grouped ? { groups: groupsMade.length } : {}),
      // Claude and Jev apart (the steps capture): tokens stays the Claude tokens, as before.
      claude_calls: measures.calls, claude_tokens: measures.tokens, jev_calls: jev.calls, jev_tokens: jev.tokens, jev_seconds: jev.milliseconds / 1000 });
    ledger.preparation = { ...ledger.preparation, ...indexMetadata(after, undefined, factIndexMode(setup)) };
    await step("vectors", () => prepareVectorsOpen(ledger, where.vectors));
    step("checks", () => {
      assertSnapshot(readSetup(instance), sourceManifest);
      assertInputs(instance, inputs);
    });
    step("write proposal", () => save(join(dir, "facts.json"), ledger));
    writeJson(join(dir, "operations.json"), {
      summary: done.map((item) => item.summary && `${item.label}: ${item.summary}`).filter(Boolean).join("\n"),
      // An operation that serves two pieces is in the record of both, so its error is in both: it shows once here,
      // with the labels of all its pieces.
      errors: [...new Set(done.flatMap((item) => item.errors))].map((error) => `${done.filter((item) => item.errors.includes(error)).map((item) => item.label).join(", ")}: ${error}`),
      ...(grouped ? { path: "grouped", notes: [...(done.notes ?? []), ...done.flatMap((item) => (item.notes ?? []).map((note) => `${item.label}: ${note}`))] } : {}),
      // pending: the passages of a steps capture that no step could decide, with their text and why.
      ...(stepsResult ? { path: "steps", notes: [...stepsResult.notes, ...done.flatMap((item) => (item.notes ?? []).map((note) => `${item.label}: ${note}`))], pending: stepsResult.pending } : {}),
      pieces: done,
    });
    writeJson(join(dir, "calls.json"), calls.map(({ events, ...made }) => ({ ...made, ...timing(events), prompt_characters: made.prompt.length })));
    writeJson(join(dir, "measures.json"), measures);
    writeFileSync(join(dir, "changes.diff"), step("diff", () => diff(dir, false)));
    writeStatus(dir, {
      status: files.length === 0 && (options.request || existsSync(join(dir, "../review/lineage.json"))) ? "no-change" : "proposed",
      ...(nothing && { nothing: true as const }),
      changed: files,
      before: Object.fromEntries(files.map((path) => [path, hashOf(join(setup.handbook, path))])),
      ledger: ledgerHash,
    });
    return dir;
  } catch (error) {
    writeStatus(dir, { status: "failed", error: (error as Error).message, ...(error instanceof IndexPreparationError && { phase: "index" as const }) });
    throw error;
  }
}

const calls = (n: number) => `${n} ${n === 1 ? "call" : "calls"}`;
export function review(dir: string, color = true): string {
  const status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as Status;
  const operations = existsSync(join(dir, "operations.json")) ? JSON.parse(readFileSync(join(dir, "operations.json"), "utf8")) : {};
  const measures = existsSync(join(dir, "measures.json")) ? JSON.parse(readFileSync(join(dir, "measures.json"), "utf8")) : undefined;
  const lines = [
    `Proposal: ${status.status}${status.error ? ` (${status.error})` : status.stopReason ? ` (${status.stopReason})` : ""}`,
    measures?.path === "steps"
      ? `Time: ${measures.seconds.toFixed(1)} s\nClaude: ${calls(measures.claude_calls)}, ${measures.claude_tokens} tokens\nJev: ${calls(measures.jev_calls)}, ${measures.jev_tokens} tokens${measures.added_characters === undefined ? "" : `\n${measures.added_characters} characters added`}`
      : measures ? `${measures.calls} calls, ${measures.seconds.toFixed(1)} s, ${measures.tokens} tokens${measures.added_characters === undefined ? "" : `, ${measures.added_characters} characters added`}` : "",
    operations.summary ? `Summary: ${operations.summary}` : "",
    ...(operations.errors ?? []).map((error: string) => `Error: ${error}`),
    // A passage of a steps capture that no step could decide: its text and why. Nothing disappears silently.
    ...(operations.pending ?? []).map((item: { label: string; text: string; reason: string }) => `Pending ${item.label}: ${item.reason}\n  ${item.text.replace(/\n/g, "\n  ")}`),
    status.changed.length ? `Files: ${status.changed.join(", ")}\n\n${diff(dir, color)}` : "No change.",
  ];
  return lines.filter(Boolean).join("\n");
}

// What an Accept did: the files that it wrote into the handbook, and the parts of the proposal that it left out (the
// Bad blocks of the review, marks.ts).
// removed: the files that it removed (remove_file). note: one line for the person when the handbook changed during the
// review (acceptCapture in capture-flow.ts).
export type Accepted = { written: string[]; leftOut: LeftOut[]; removed: string[]; note?: string };

// The files of the handbook that changed since the proposal (manifest.json against the included files now), and the
// ones of them that the proposal changes too. No manifest: nothing changed that Accept can see.
export function handbookChanges(instance: string, dir: string): { changed: string[]; overlap: string[] } {
  const sourceManifest = join(dir, "manifest.json");
  if (!existsSync(sourceManifest)) return { changed: [], overlap: [] };
  const expected = JSON.parse(readFileSync(sourceManifest, "utf8")) as Record<string, string>;
  const current = manifest(readSetup(instance).handbook, included(readSetup(instance)));
  const changed = [...new Set([...Object.keys(current), ...Object.keys(expected)])].filter((path) => current[path] !== expected[path]).sort();
  const own = new Set((JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as Status).changed);
  return { changed, overlap: changed.filter((path) => own.has(path)) };
}
// The refusal when the rules or the settings changed since the proposal. A changed handbook does not lift it.
export function assertProposalInputs(instance: string, dir: string) {
  if (existsSync(join(dir, "inputs.json"))) assertInputs(instance, JSON.parse(readFileSync(join(dir, "inputs.json"), "utf8")));
}
// The index.md that guides a file: the nearest one above it.
const guideOf = (indexes: string[], path: string) => indexes.filter((index) => index === "index.md" || path.startsWith(`${dirname(index)}/`)).sort((a, b) => b.length - a.length)[0];

// marks: the hash of review/marks.json that the Accept panel showed. Accept refuses when the marks changed after it.
// With no value, Accept uses the saved marks (gcontext accept prints the parts it leaves out).
// rebase: the handbook may have changed since the proposal in files that the proposal does not change (the owner,
// 2026-12-09: "This should be done automatically by the AI, ignoring or resolving the conflicts with the things that have
// been changed."). Accept then writes the proposal onto the current handbook, and the fact index of the proposal is
// stale only for those other files: the caller updates it (refreshIndex). note: saved in status.json as accept_note.
export function accept(instance: string, dir: string, options: { marks?: string; rebase?: boolean; note?: string } = {}): Accepted {
  if (existsSync(join(dir, "../review/change.json"))) throw new Error("This is a previous proposal. Accept only the new capture.");
  const setup = readSetup(instance);
  const where = paths(instance);
  const file = join(dir, "status.json");
  const status = JSON.parse(readFileSync(file, "utf8")) as Status;
  if (status.status !== "proposed") throw new Error(`The proposal is ${status.status}, not proposed.`);
  const sourceManifest = join(dir, "manifest.json");
  const moved = handbookChanges(instance, dir);
  const rebased = !!options.rebase && moved.changed.length > 0 && moved.overlap.length === 0;
  if (existsSync(sourceManifest) && !rebased) assertSnapshot(setup, JSON.parse(readFileSync(sourceManifest, "utf8")));
  assertProposalInputs(instance, dir);
  // Validate every target before the first handbook change. A new file is checked against the real handbook again here.
  for (const path of status.changed) assertWritePath(setup, path, !existsSync(join(dir, "before", path)));
  // Each changed file and the ledger must be as at the proposal: a person, git, or another addition may have changed them.
  const changedFiles = status.changed.filter((path) => hashOf(join(setup.handbook, path)) !== status.before[path]);
  if (changedFiles.length) throw new Error(`These files changed after the proposal: ${changedFiles.join(", ")}. Review the current files before a new capture.`);
  // A rebased Accept takes the fact index of the proposal, and the index update after it reads the other changed files.
  if (!rebased && hashOf(where.ledger) !== status.ledger) throw new Error("The fact index changed after the proposal (another proposal was accepted). Reject it and capture the session again.");
  // The marks of the review: the Accept panel reads the same result before this write.
  const marked = marksState(dir);
  if (options.marks !== undefined && options.marks !== marked.hash) throw new Error("The marks changed after the Accept panel showed them. Open Accept again.");
  const { result } = marked;
  if (result.nothing) throw new Error("Every part of the proposal is marked Bad. Nothing to write. Reject the proposal, or undo a mark.");
  const trimmed = result.leftOut.length > 0;
  const written: string[] = [];
  const removed: string[] = [];
  for (const path of status.changed) {
    const outcome = result.files.find((item) => item.path === path);
    const target = join(setup.handbook, path);
    // A file that is in before/ and gone from after/: a remove_file. With no Bad mark on it, Accept removes it, and a
    // folder that holds no file after it goes too. A Bad mark keeps its text (the trimmed path below).
    const gone = existsSync(join(dir, "before", path)) && !existsSync(join(dir, "after", path));
    if (gone && (!trimmed || !outcome || outcome.outcome === "written")) {
      if (existsSync(target)) unlinkSync(target);
      for (let folder = dirname(target); folder.startsWith(`${setup.handbook}/`) && existsSync(folder) && !readdirSync(folder).length; folder = dirname(folder)) rmdirSync(folder);
      removed.push(path);
      continue;
    }
    if (trimmed && outcome && outcome.outcome !== "written") {
      // A trimmed file gets the text of the result. A file with nothing left to write stays as it is, or is not created.
      if (outcome.text === null) continue;
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(`${target}.next`, outcome.text);
    } else {
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(dir, "after", path), `${target}.next`);
    }
    renameSync(`${target}.next`, target);
    written.push(path);
  }
  if (!trimmed) {
    cpSync(proposalFacts(dir), `${where.ledger}.next`);
    renameSync(`${where.ledger}.next`, where.ledger);
  } else {
    // The fact index of the written handbook, with no model call: the facts of the left-out parts go, the facts of a
    // restored text come back, and the guide fingerprints come from the written index.md files, so a Bad line in an
    // index.md does not start a build at the next capture.
    const proposalLedger = load(proposalFacts(dir))!;
    const ledger = trimmedFacts(proposalLedger, load(where.ledger), marked.files, result);
    ledger.preparation = { ...ledger.preparation, ...indexMetadata(setup.handbook, included(setup), factIndexMode(setup)) };
    if (rebased) {
      // A file that the proposal does not guide keeps the guide fingerprint of the proposal: when another change edited
      // its guide, the index update after this Accept reads the file again.
      const files = included(setup), indexes = files.filter((path) => path === "index.md" || path.endsWith("/index.md"));
      const own = new Set(status.changed), old = proposalLedger.preparation?.guides ?? {}, guides = ledger.preparation!.guides;
      for (const path of Object.keys(guides)) {
        const guide = guideOf(indexes, path);
        if (own.has(path) || (guide && own.has(guide))) continue;
        if (old[path] === undefined) delete guides[path]; else guides[path] = old[path]!;
      }
    }
    save(`${where.ledger}.next`, ledger);
    renameSync(`${where.ledger}.next`, where.ledger);
  }
  writeJson(file, { ...status, status: "accepted", accepted_at: new Date().toISOString(), written, ...(removed.length && { removed }), ...(trimmed && { left_out: result.leftOut, marks: marked.hash }), ...(options.note && { accept_note: options.note }) });
  return { written, leftOut: result.leftOut, removed, ...(options.note && { note: options.note }) };
}

// The fact index after a rebased Accept: the update of a capture (prepareIndex, build.ts) on a copy of the handbook as
// it is now. It reads the files that changed outside the proposal: by code with no model call, or with the calls of a
// Claude fact index for those files only. The caller holds the lock of the handbook.
export async function refreshIndex(instance: string, dir: string) {
  const report = join(dir, "accept-index"), copy = join(report, "handbook");
  stage(readSetup(instance), copy);
  return prepareIndex(instance, copy, { reportDir: report });
}

export function reject(dir: string, reason?: string): void {
  if (existsSync(join(dir, "../review/change.json"))) throw new Error("This is a previous proposal. Review only the new capture.");
  if (reason !== undefined && (typeof reason !== "string" || reason.trim().length > 500)) throw new Error("The rejection reason must have at most 500 characters.");
  reason = reason?.trim() || undefined;
  const file = join(dir, "status.json");
  const status = JSON.parse(readFileSync(file, "utf8")) as Status;
  if (status.status !== "proposed") throw new Error(`The proposal is ${status.status}, not proposed.`);
  writeJson(file, { ...status, status: "rejected", rejected_at: new Date().toISOString(), ...(reason && { rejection_reason: reason }) });
}
