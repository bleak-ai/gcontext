// The build of the fact index (the ledger) of a real handbook, and of its vectors. Since 2026-11-18 the default is the
// build by code ("factIndex": "code", prepareByCode at the end of this file, lines.ts): one entry for each line, no call.
// The rest of this comment is the Claude build ("factIndex": "claude"), the off switch.
// The first build reads every included file; a later build
// reads only the files that changed since the ledger saw them (by hash), and drops the facts of the files that are gone.
// A call reads one part: whole files up to LIMIT characters, or one part of a larger file, cut at its headings.
// A changed file that the ledger knows does not go whole (overnight-task iteration 3): keep() in ledger.ts keeps each
// entry whose span is still in the file, and the call reads only the lines that no kept entry covers. --dry prints the
// planned calls, writes their prompts to the build folder, and makes no call.
// The first build is a step that the person starts (gcontext build, or the viewer): a capture never makes it.
// A file whose answer has no entry has no fact (a template with
// placeholders only): it gets its record, and the next build reads it only when its text changes. Each group that passes
// is saved at once; a group that fails does not stop the other calls, and the build ends with one error that names the
// files that failed. The build folder gets status.json (the progress) and build.json (the report). updated.json of the
// fact index folder notes the last update.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { callAsync } from "../../models/runner.js";
import { measure } from "../../models/measures.js";
import type { Call } from "../../models/types.js";
import { applyBuild, buildPrompt, linesPrompt, sourceSpan, type Built } from "./entries.js";
import { empty, fileRecord, firstBuildDone, groups, hash, isIndex, keep, load, save, stale, type FileRecord, type Kept, type Ledger, type ReadLine } from "./ledger.js";
import { warm, warmed } from "./embeddings.js";
import { indexMetadata, prepareVectors, vectorSignature, manifest, assertSnapshot, hasInformation, firstIndexMessage, factIndexMode, type IndexMetadata } from "./preparation.js";
import { codeDelta, codeUpdate } from "./lines.js";
import { lockHeld, processGone, withLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { paths, readSetup, stage, stamp } from "../state/handbook.js";
// factIndex: what made the entries, "code" (no model call) or "claude" (factIndex of settings.json).
export type Preparation = { status: "ready" | "updated"; factIndex: "code" | "claude"; changed: string[]; gone: string[]; calls: number; embedded: number; scanMs: number; preparationMs: number; revision: string; sourceBytes: number; inputTokens: number; outputTokens: number; cacheWrites: number };
export class IndexPreparationError extends Error {}

// About 6k tokens of text for each call. The answer of a call is about the size of its text, and must stay well under
// the output limit of one call. It is a choice, not a measured value.
const LIMIT = 25_000;
const AT_ONCE = 5;

// lines: a part of the update by a diff; texts then holds the lines of each file, for the size only.
type Part = { index: string; folder: string; texts: Record<string, string>; lines?: Record<string, ReadLine[]> };

// The parts of a file larger than LIMIT: cut before a heading, else at a blank line, so a part ends where a section ends.
function cut(text: string): string[] {
  const blocks = text.split(/\n(?=#{1,6} )/).flatMap((block) => (block.length <= LIMIT ? [block] : block.split(/\n\n+/)));
  const parts: string[] = [];
  for (const block of blocks) {
    const last = parts.length - 1;
    if (last >= 0 && parts[last]!.length + block.length < LIMIT) parts[last] += `\n${block}`;
    else parts.push(block);
  }
  return parts;
}

// The parts of the changed files of one group: small files share a part, a large file has its own parts.
function partsOf(handbook: string, group: { folder: string; index: string; files: string[] }): Part[] {
  const parts: Part[] = [];
  let open: Part | undefined;
  for (const path of group.files) {
    const text = readFileSync(join(handbook, path), "utf8");
    if (text.length > LIMIT) {
      for (const piece of cut(text)) parts.push({ index: group.index, folder: group.folder, texts: { [path]: piece } });
      continue;
    }
    const size = open ? Object.values(open.texts).join("").length : 0;
    if (!open || size + text.length > LIMIT) parts.push((open = { index: group.index, folder: group.folder, texts: {} }));
    open.texts[path] = text;
  }
  return parts;
}

// The lines that the ledger saw in a file, for a ledger from before iteration 3 (no FileRecord.lines): the text of a
// build folder or of an addition of the instance whose hash is the hash of the ledger, newest first.
function seenLines(where: ReturnType<typeof paths>, path: string, record?: FileRecord): string[] | undefined {
  if (record?.lines) return record.lines;
  if (!record) return undefined;
  const folders = [
    ...(existsSync(where.builds) ? readdirSync(where.builds).map((name) => join(where.builds, name, "handbook")) : []),
    ...(existsSync(where.additions) ? readdirSync(where.additions).flatMap((name) => [join(where.additions, name, "after"), join(where.additions, name, "before")]) : []),
  ].sort().reverse();
  for (const folder of folders) {
    const file = join(folder, path);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    if (hash(text) === record.hash) return fileRecord(text).lines;
  }
  return undefined;
}

// The parts of the line files of one group: the lines of small edits share a part, up to LIMIT characters.
function lineParts(group: { folder: string; index: string; files: string[] }, read: Record<string, ReadLine[]>): Part[] {
  const parts: Part[] = [];
  let open: Part | undefined;
  for (const path of group.files) {
    const text = read[path]!.map((line) => line.text).join("\n");
    const size = open ? Object.values(open.texts).join("").length : 0;
    if (!open || size + text.length > LIMIT) parts.push((open = { index: group.index, folder: group.folder, texts: {}, lines: {} }));
    open.texts[path] = text;
    open.lines![path] = read[path]!;
  }
  return parts;
}


// The cost of a build with no model call, from the dry run: the content files of the handbook, the files that the build
// reads, its calls, the characters of their prompts, and a time estimate in seconds (estimateSeconds).
export type Cost = { dir: string; contentFiles: number; files: number; calls: number; promptCharacters: number; estimateSeconds: number; atOnce: number };

// A rough time of a build, with no call. Each call takes CALL_SECONDS, plus one second for each CHARS_PER_SECOND
// characters of its prompt (the answer of a call is about the size of its text). AT_ONCE calls run at the same time, and
// each lane takes the next call in order, as the build does. One measure only: the first build of a handbook of 104 files
// (2026-11-14) made 24 calls, 5 at a time, in about 8 minutes, so a call near LIMIT took about 90 s. It is an estimate,
// not a promise.
const CALL_SECONDS = 20;
const CHARS_PER_SECOND = 350;
export function estimateSeconds(prompts: number[]): number {
  const lanes: number[] = new Array(Math.min(AT_ONCE, prompts.length)).fill(0);
  for (const size of prompts) {
    const lane = lanes.indexOf(Math.min(...lanes));
    lanes[lane] = lanes[lane]! + CALL_SECONDS + size / CHARS_PER_SECOND;
  }
  return Math.round(Math.max(0, ...lanes));
}

// The progress of a build, in status.json of its build folder: the calls (one for each group of files), how many ended,
// and for each group its files and its state. The viewer reads it while the build runs. pid: the process of the build.
// A build whose process is gone while its status says running (the process was killed, or the server stopped) reads
// as stopped (stoppedBuild): the viewer writes that state, and the panel shows it.
export type GroupState = { files: string[]; lines?: true; state: "waiting" | "running" | "done" | "failed"; reason?: string; seconds?: number };
export type BuildStatus = { state: "running" | "done" | "failed" | "stopped"; started: string; ended?: string; total: number; done: number; failed: number; groups: GroupState[]; error?: string; pid?: number };
// The result of one file of a build, in build.json: its count of facts, no facts (for example a template with only
// placeholders), or failed with the reason.
export type FileResult = { result: "facts"; facts: number } | { result: "no facts" } | { result: "failed"; reason: string };
// The last update of the fact index, in updated.json of its folder: when, by a build (gcontext build, or the viewer) or by
// a capture, its calls, and its build folder. A build that changed nothing writes none. The viewer reads it.
export type IndexUpdate = { time: string; by: "build" | "capture"; calls: number; dir: string };

// The status of a build that says running while its process is gone. A status from before 2026-11-16 has no pid: then
// the lock of the handbook says it, as every build holds that lock. null: the build runs, or it ended.
export const STOPPED_BUILD = "Its process ended before the build did (it was stopped, or the server restarted).";
export function stoppedBuild(status: BuildStatus, lock: string): BuildStatus | null {
  if (status.state !== "running") return null;
  const gone = status.pid !== undefined ? processGone(status.pid) : !lockHeld(lock);
  if (!gone) return null;
  return { ...status, state: "stopped", ended: new Date().toISOString(), error: STOPPED_BUILD,
    groups: status.groups.map((group) => group.state === "running" ? { ...group, state: "waiting" } : group) };
}
export const writeAtomic = (file: string, value: unknown) => {
  const temporary = `${file}.${process.pid}.next`;
  writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n");
  renameSync(temporary, file);
};

// gcontext build, and the first build that the viewer starts: the build may make the first fact index (first: true).
// A dry run makes no call and does not change the fact index; it needs no lock, so the cost shows also while a capture runs.
export async function build(instance: string, options: { dry?: boolean } = {}): Promise<Preparation | Cost> {
  const start = () => {
    const setup = readSetup(instance), dir = join(paths(instance).builds, stamp());
    const handbook = join(dir, "handbook"); stage(setup, handbook);
    return guarded(instance, handbook, dir, { ...options, first: true });
  };
  return options.dry ? start() : withLock(existingInstance(instance).lock, start, 0);
}
// The cost of the next build, with no model call.
export const indexCost = async (instance: string): Promise<Cost> => await build(instance, { dry: true }) as Cost;

// The update of the fact index in a capture, on the staged copy of the handbook. It never makes the first build.
export async function prepareIndex(instance: string, handbook: string, options: { reportDir?: string } = {}): Promise<Preparation> {
  return withLock(existingInstance(instance).lock, async () =>
    await guarded(instance, handbook, options.reportDir ?? join(paths(instance).builds, stamp()), {}) as Preparation, 0);
}
async function guarded(instance: string, handbook: string, dir: string, options: { dry?: boolean; first?: boolean }): Promise<Preparation | Cost> {
  try { return await prepare(instance, handbook, dir, options); }
  catch (error) {
    mkdirSync(dir, { recursive: true });
    const message = error instanceof Error ? error.message : String(error);
    writeFileSync(join(dir, "failure.json"), JSON.stringify({ status: "failed", error: message }) + "\n");
    // A build that stopped after its calls (the vectors, the snapshot check) must not show as running.
    const progress = join(dir, "status.json");
    try {
      const status = JSON.parse(readFileSync(progress, "utf8")) as BuildStatus;
      if (status.state === "running") writeAtomic(progress, { ...status, state: "failed", ended: new Date().toISOString(), error: message });
    } catch { /* No progress file: the build stopped before its calls. */ }
    throw new IndexPreparationError(message);
  }
}

async function prepare(instance: string, handbook: string, dir: string, options: { dry?: boolean; first?: boolean }): Promise<Preparation | Cost> {
  const beginning = performance.now();
  const setup = readSetup(instance), where = paths(instance);
  const expected = manifest(handbook);
  const contentFiles = Object.keys(expected).filter((file) => !isIndex(file)).length;
  const sourceBytes = Object.keys(expected).reduce((total, file) => total + statSync(join(handbook, file)).size, 0);
  const priorVectors = vectorSignature(where.vectors);
  const previous = load(where.ledger);
  const firstDone = firstBuildDone(previous);
  // A capture never makes the first build: it stops here, before
  // any call. A handbook with no content file with information gets its empty index at once, with no call.
  if (!firstDone && !options.first && !options.dry && hasInformation(handbook, Object.keys(expected))) throw new Error(firstIndexMessage(instance, previous));
  const ledger = previous ?? empty();
  if (!firstDone) ledger.firstBuild = "open";
  const mode = factIndexMode(setup);
  if (mode === "code") return prepareByCode({ instance, handbook, dir, options, ledger, expected, contentFiles, sourceBytes, priorVectors, beginning, firstDone });
  // The ledger as it was: a file that waits for its call or failed keeps these entries and this record in each save.
  const original: Ledger = structuredClone(ledger);
  const metadata = indexMetadata(handbook, undefined, mode);
  const delta = stale(handbook, ledger), gone = delta.gone;
  const invalid = Object.keys(metadata.guides).filter(file => ledger.preparation?.version !== metadata.version || ledger.preparation?.guides[file] !== metadata.guides[file]);
  const changed = [...new Set([...delta.changed, ...invalid])];
  const scanMs = performance.now() - beginning;
  if (firstDone && !changed.length && !gone.length && ledger.preparation?.version === metadata.version
      && (!ledger.entries.some(entry => entry.status === "current") || (!!vectorSignature(where.vectors) && ledger.preparation.vectors === vectorSignature(where.vectors)))) {
    console.log("Fact index is current (0 calls).");
    if (options.dry) return { dir, contentFiles, files: 0, calls: 0, promptCharacters: 0, estimateSeconds: 0, atOnce: AT_ONCE };
    assertSnapshot(readSetup(instance), expected);
    return { status: "ready", factIndex: "claude", changed, gone, calls: 0, embedded: 0, scanMs, preparationMs: performance.now() - beginning, revision: hash(readFileSync(where.ledger, "utf8")), sourceBytes, inputTokens: 0, outputTokens: 0, cacheWrites: 0 };
  }
  console.log("Updating index...");
  const textOf = (path: string) => readFileSync(join(handbook, path), "utf8");
  // A file that did not change and has no lines yet gets them now, with no call, so the next build needs no old text.
  let backfilled = 0;
  for (const [path, record] of Object.entries(ledger.files)) {
    if (!changed.includes(path) && !gone.includes(path) && !record.lines) { ledger.files[path] = fileRecord(textOf(path)); backfilled += 1; }
  }
  // The guide fingerprints of the saves before the end: a file has the fingerprint of its guide once its call passed. A
  // file that waits or failed keeps its old one, so the next build reads it again. A new prompt version reads every file.
  const working: IndexMetadata = { ...ledger.preparation, version: metadata.version, guides: ledger.preparation?.version === metadata.version ? { ...ledger.preparation.guides } : {} };
  const settle = (path: string) => { if (metadata.guides[path] !== undefined) working.guides[path] = metadata.guides[path]!; else delete working.guides[path]; };

  // The update by a diff of each changed file that the ledger knows. The old record stays until the call of the file has
  // an answer, so a failed call leaves the file changed for the next build.
  const kept: Record<string, Kept> = {};
  const seenFrom: Record<string, string> = {};
  for (const path of changed) {
    const seen = seenLines(where, path, ledger.files[path]);
    seenFrom[path] = !seen ? "none" : ledger.files[path]?.lines ? "fact index" : "old text";
    kept[path] = keep(textOf(path), invalid.includes(path) ? [] : ledger.entries.filter((entry) => entry.file === path), invalid.includes(path) ? undefined : seen);
  }
  // A whole file with no line of information (blank lines and headings only) gets its record with no call.
  const allWhole = changed.filter((path) => kept[path]!.whole);
  const whole = allWhole.filter((path) => kept[path]!.information > 0);
  const read = Object.fromEntries(changed.filter((path) => !kept[path]!.whole && kept[path]!.lines.length).map((path) => [path, kept[path]!.lines]));
  const quiet = changed.filter((path) => (!kept[path]!.whole && !kept[path]!.lines.length) || (kept[path]!.whole && !kept[path]!.information));
  // A whole file loses all its entries, as before. A file of the diff keeps its kept entries (with their section now)
  // and its superseded entries; the dropped ones go.
  const keptIds = new Map(changed.flatMap((path) => kept[path]!.kept.map((entry) => [entry.id, entry] as const)));
  const droppedIds = new Set(changed.flatMap((path) => kept[path]!.dropped.map((item) => item.entry.id)));
  const resectioned = ledger.entries.filter((entry) => keptIds.has(entry.id) && keptIds.get(entry.id)!.section !== entry.section).map((entry) => keptIds.get(entry.id)!);
  ledger.entries = ledger.entries.filter((entry) => !gone.includes(entry.file) && !droppedIds.has(entry.id) && !(allWhole.includes(entry.file)))
    .map((entry) => keptIds.get(entry.id) ?? entry);
  for (const path of gone) delete ledger.files[path];
  // A file with no line to read gets its new record with no call.
  for (const path of quiet) { ledger.files[path] = fileRecord(textOf(path)); settle(path); }

  const parts = groups(handbook).flatMap((group) => {
    const wholeFiles = group.files.filter((path) => whole.includes(path));
    const lineFiles = group.files.filter((path) => read[path]);
    return [
      ...(wholeFiles.length ? partsOf(handbook, { ...group, files: wholeFiles }) : []),
      ...(lineFiles.length ? lineParts({ ...group, files: lineFiles }, read) : []),
    ];
  });
  const promptOf = (part: Part) => {
    const group = { folder: part.folder, index: part.index, files: Object.keys(part.texts) };
    return part.lines ? linesPrompt(handbook, group, part.lines) : buildPrompt(handbook, group, part.texts);
  };
  const files = Object.fromEntries(changed.map((path) => {
    const item = kept[path]!;
    const why = (name: string) => item.dropped.filter((found) => found.why === name).length;
    return [path, {
      whole: item.whole, ...(item.why ? { why: item.why } : {}), kept: item.kept.length, resectioned: resectioned.filter((entry) => entry.file === path).length,
      dropped: { gone: why("gone"), twice: why("twice"), in_a_line_to_read: why("in a line to read"), whole: why("whole") },
      information: item.information, lines: item.lines.map((line) => ({ section: line.section, text: line.text, ...(line.code ? { code: true } : {}) })),
      seen: seenFrom[path],
    }];
  }));
  console.log(`${changed.length} files to read (${parts.length} calls), ${gone.length} files gone, ${backfilled} files got their lines with no call.`);
  for (const [path, item] of Object.entries(files)) {
    console.log(`  ${path}: ${item.whole ? `whole (${item.why})` : `${item.kept} kept (${item.resectioned} with a new section), ${item.lines.length} of ${item.information} lines to read`}; dropped ${JSON.stringify(item.dropped)}`);
    for (const line of item.lines) console.log(`    [${line.section}] ${line.text.slice(0, 140)}`);
  }

  if (options.dry) {
    // No call, and the ledger does not change: the report and the prompts go to the build folder.
    mkdirSync(dir, { recursive: true });
    const prompts = parts.map(promptOf);
    const cost: Cost = {
      dir, contentFiles, files: new Set(parts.flatMap((part) => Object.keys(part.texts))).size, calls: parts.length,
      promptCharacters: prompts.reduce((all, prompt) => all + prompt.length, 0), estimateSeconds: estimateSeconds(prompts.map((prompt) => prompt.length)), atOnce: AT_ONCE,
    };
    writeFileSync(join(dir, "dry.json"), JSON.stringify({ instance, handbook: setup.handbook, dry: true, changed, gone, calls: parts.length, prompt_characters: prompts.map((prompt) => prompt.length), cost, files }, null, 2) + "\n");
    writeFileSync(join(dir, "prompts.md"), prompts.map((prompt, position) => `# Prompt ${position + 1}\n\n${prompt}\n`).join("\n"));
    console.log(`\nThe planned calls (${parts.length}), each with the model ${setup.model}:`);
    for (const [position, part] of parts.entries()) console.log(`  ${position + 1}. ${part.lines ? "lines of " : ""}${Object.keys(part.texts).join(", ")} (${prompts[position]!.length} characters)`);
    console.log(`\n${cost.files} of ${contentFiles} content files to read, ${cost.calls} calls, ${cost.promptCharacters} prompt characters, about ${Math.ceil(cost.estimateSeconds / 60)} minutes (${AT_ONCE} calls at a time, an estimate).`);
    console.log(`Dry run: no call, the fact index did not change.\nThe prompts: ${join(dir, "prompts.md")}`);
    return cost;
  }

  // The calls go AT_ONCE at a time. Each answer is checked and applied when its call ends, so the ids go in the order in
  // which the calls end; nothing depends on that order, and an id never changes once given. Each group that passes is
  // saved at once: a retry sends only the calls of the files that failed or changed.
  const started = Date.now();
  const nextBefore = ledger.next;
  const calls: Call[] = [];
  const built: Built[] = [];
  const spanRepairs: { file: string; before: string; after: string }[] = [];
  const status: BuildStatus = {
    state: "running", started: new Date().toISOString(), pid: process.pid, total: parts.length, done: 0, failed: 0,
    groups: parts.map((part) => ({ files: Object.keys(part.texts), ...(part.lines && { lines: true as const }), state: "waiting" as const })),
  };
  mkdirSync(dir, { recursive: true });
  const progress = () => writeAtomic(join(dir, "status.json"), status);
  progress();
  // The parts of each file that wait for an answer: a file is done when all its parts passed.
  const left = new Map<string, number>();
  for (const part of parts) for (const path of Object.keys(part.texts)) left.set(path, (left.get(path) ?? 0) + 1);
  const pending = new Set(left.keys());
  const failures = new Map<string, string>();
  // An edit of the handbook during the build stops the saves: the end of the build then fails on the snapshot check.
  const unchanged = () => { try { assertSnapshot(readSetup(instance), expected); return true; } catch { return false; } };
  // The saved ledger holds the files that are done. A file that waits or failed keeps its old entries and its old
  // record, so the next build reads it again.
  const saveProgress = () => {
    // The vectors are made only at the end of a build that passed: a save before it marks them as not made, so the next
    // build makes them, also when the vectors file did not change.
    const { vectors: _vectors, vectorFacts: _facts, ...rest } = working;
    const out: Ledger = { ...ledger, files: { ...ledger.files }, entries: ledger.entries.filter((entry) => !pending.has(entry.file)), preparation: { ...rest, guides: { ...working.guides } } };
    for (const path of pending) {
      out.entries.push(...original.entries.filter((entry) => entry.file === path));
      if (original.files[path]) out.files[path] = original.files[path]!; else delete out.files[path];
    }
    save(where.ledger, out);
  };
  // The checks of one answer. A failed check names the reason; the group fails, and the other calls go on.
  const checked = (part: Part, made: Call): { call: Call; repairs: typeof spanRepairs } => {
    const raw = made.answer;
    if (raw.startsWith("no answer (")) throw new Error(`the call gave ${raw}`);
    let answer: any;
    try { answer = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { throw new Error("the answer is not valid JSON"); }
    if (!Array.isArray(answer?.entries) || answer.entries.some((entry: any) => !entry || typeof entry.file !== "string" || typeof entry.span !== "string" || typeof entry.fact !== "string" || !entry.fact.trim() || (!part.lines && typeof entry.section !== "string") || !Array.isArray(entry.words) || entry.words.some((word: unknown) => typeof word !== "string"))) throw new Error("the answer has invalid entries");
    const repairs: typeof spanRepairs = [];
    // A file with no entry in the answer is not an error: it has no fact, for example a template with only placeholders.
    for (const [file, text] of Object.entries(part.texts)) {
      for (const entry of answer.entries.filter((entry: any) => entry.file === file)) {
        const span = sourceSpan(text, entry.span);
        if (!span) throw new Error(`a fact of ${file} does not match the source text`);
        if (span !== entry.span) repairs.push({ file, before: entry.span, after: span });
        entry.span = span;
      }
    }
    const call = { ...made, answer: JSON.stringify(answer) };
    // A trial on an empty ledger: an entry of a file of the part that applyBuild drops is an invalid fact.
    const trial = applyBuild(call, handbook, { folder: part.folder, index: part.index, files: Object.keys(part.texts) }, empty(), false, part.lines);
    if (trial.dropped.some((entry) => entry.file in part.texts)) throw new Error("the answer has invalid facts");
    return { call, repairs };
  };
  let next = 0;
  const worker = async () => {
    while (next < parts.length) {
      const position = next++;
      const part = parts[position]!, group = status.groups[position]!;
      const label = `build ${part.lines ? "lines of " : ""}${Object.keys(part.texts).join(", ")}`;
      group.state = "running"; progress();
      let reason: string | undefined;
      try {
        const made = await callAsync(promptOf(part), handbook, setup.model, { label, tools: [] });
        calls.push(made);
        group.seconds = made.seconds;
        const result = checked(part, made);
        built[position] = applyBuild(result.call, handbook, { folder: part.folder, index: part.index, files: Object.keys(part.texts) }, ledger, false, part.lines);
        spanRepairs.push(...result.repairs);
        const files = new Set(Object.keys(part.texts));
        warm(ledger.entries.filter((entry) => entry.status === "current" && files.has(entry.file)), where.vectors);
      } catch (error) { reason = error instanceof Error ? error.message : String(error); }
      if (reason !== undefined) {
        group.state = "failed"; group.reason = reason; status.failed += 1;
        for (const path of group.files) if (!failures.has(path)) failures.set(path, reason);
      } else {
        group.state = "done"; status.done += 1;
        for (const path of group.files) {
          left.set(path, left.get(path)! - 1);
          if (!left.get(path) && !failures.has(path)) { pending.delete(path); settle(path); }
        }
        if (unchanged()) saveProgress();
      }
      console.log(`  ${label}: ${reason !== undefined ? `failed, ${reason}` : `${group.seconds!.toFixed(1)} s`}`);
      progress();
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  writeFileSync(join(dir, "calls.json"), JSON.stringify(calls.map(({ events, ...call }) => call), null, 2) + "\n");

  const results: Record<string, FileResult> = Object.fromEntries(changed.map((path): [string, FileResult] => {
    const reason = failures.get(path);
    if (reason !== undefined) return [path, { result: "failed", reason }];
    const facts = ledger.entries.filter((entry) => entry.file === path && entry.status === "current").length;
    return [path, facts ? { result: "facts", facts } : { result: "no facts" }];
  }));
  const finish = (state: "done" | "failed", extra: { error?: string; embedded?: number; embedSeconds?: number }) => {
    const measures = measure(calls, (Date.now() - started) / 1000);
    const fresh = ledger.entries.filter(entry => entry.status === "current" && Number(entry.id.slice(1)) >= nextBefore && !pending.has(entry.file));
    const report = {
      status: state, ...(extra.error && { error: extra.error }),
      instance, handbook: setup.handbook, changed, gone, backfilled, calls: measures.calls, seconds: measures.seconds, tokens: measures.tokens,
      // input_tokens: every input token, also the ones read from or written to the prompt cache: tokens.input alone is
      // only the part with no cache, a few tokens for each call.
      input_tokens: calls.reduce((all, call) => all + call.tokens.input + call.tokens.cache_write + call.tokens.cache_read, 0), output_tokens: calls.reduce((all, call) => all + call.tokens.output, 0),
      entries: ledger.entries.filter((entry) => !pending.has(entry.file)).length, files: Object.keys(ledger.files).filter((path) => !pending.has(path)).length,
      dropped: built.reduce((all, part) => all + (part ? part.dropped.length : 0), 0), parts: built.filter(Boolean), by_file: files,
      results, failed: [...failures].map(([file, reason]) => ({ file, reason })),
      new_entries: fresh.map((entry) => entry.id), resectioned: resectioned.map((entry) => entry.id),
      embedded: extra.embedded ?? 0, embed_seconds: extra.embedSeconds ?? 0,
      span_repairs: spanRepairs,
    };
    writeFileSync(join(dir, "build.json"), JSON.stringify(report, null, 2) + "\n");
    status.state = state; status.ended = new Date().toISOString();
    if (extra.error) status.error = extra.error;
    progress();
    const count = (result: FileResult["result"]) => Object.values(results).filter((item) => item.result === result).length;
    console.log(`\nResult of each file read: ${count("facts")} with facts, ${count("no facts")} with no facts, ${count("failed")} failed.`);
    for (const [path, item] of Object.entries(results)) console.log(`  ${path}: ${item.result === "facts" ? `${item.facts} ${item.facts === 1 ? "fact" : "facts"}` : item.result === "no facts" ? "no facts" : `failed, ${item.reason}`}`);
    console.log(`${report.calls} calls, ${report.seconds.toFixed(1)} s, ${report.input_tokens} input tokens, ${report.output_tokens} output tokens.`);
    return { report, fresh };
  };

  // The note of the last update, after the ledger is saved: a failed build saved the groups that passed.
  const noteUpdate = () => (mkdirSync(where.vectors, { recursive: true }), writeAtomic(join(where.vectors, "updated.json"),
    { time: status.ended ?? new Date().toISOString(), by: options.first ? "build" : "capture", calls: calls.length, dir } satisfies IndexUpdate));
  if (failures.size) {
    const error = `The fact index build failed for ${failures.size} of ${changed.length} files: ${[...failures].map(([file, reason]) => `${file} (${reason})`).join("; ")}. `
      + "The facts of the other files are saved. A retry sends only the calls of the files that failed.";
    finish("failed", { error });
    if (status.done) noteUpdate();
    throw new Error(error);
  }
  if (stale(handbook, ledger).changed.length) throw new Error("Some content files have no valid index. Check their folder guides before retrying.");
  // The vectors: one embed at the end of a build that passed, over every current fact of the ledger; the vectors of the
  // facts that did not change come from the cache (prepareVectors). A build that failed makes no vector: its next build does.
  const vectorStart = Date.now();
  await warmed();
  ledger.preparation = metadata;
  ledger.firstBuild = "done";
  const embedded = prepareVectors(ledger, where.vectors);
  assertSnapshot(readSetup(instance), expected);
  const { report, fresh } = finish("done", { embedded, embedSeconds: (Date.now() - vectorStart) / 1000 });
  save(where.ledger, ledger);
  noteUpdate();
  console.log(`Fact index: ${report.entries} facts in ${report.files} files, ${report.dropped} dropped. ${report.calls} calls, ${report.seconds.toFixed(1)} s, ${report.tokens} tokens (${report.output_tokens} output). ${fresh.length} new facts, ${resectioned.length} with a new section, ${embedded} embedded.\nBuild folder: ${dir}`);
  return { status: "updated", factIndex: "claude", changed, gone, calls: calls.length, embedded, scanMs, preparationMs: performance.now() - beginning, revision: hash(readFileSync(where.ledger, "utf8")), sourceBytes, inputTokens: report.input_tokens, outputTokens: report.output_tokens, cacheWrites: 1 + Number(priorVectors !== vectorSignature(where.vectors)) };
}

// The fact index by code (factIndex "code", the default; lines.ts): one entry for each line of information of each
// changed file, with no model call. A file is changed when its text, its guide, or its entries differ from what the code
// makes, and every file is changed when the index was made by another mode or another code rule (its version). Then the
// vectors of the new entries, the snapshot check, and the same files as the Claude build: status.json and build.json of
// the build folder, and updated.json of the fact index folder. The first build stays a step that the person starts: a
// capture refuses before it, as for the Claude build (prepare checks it before this function).
type CodeInput = {
  instance: string; handbook: string; dir: string; options: { dry?: boolean; first?: boolean }; ledger: Ledger;
  expected: Record<string, string>; contentFiles: number; sourceBytes: number; priorVectors: string; beginning: number; firstDone: boolean;
};
async function prepareByCode(input: CodeInput): Promise<Preparation | Cost> {
  const { instance, handbook, dir, options, ledger, expected, contentFiles, sourceBytes, priorVectors, beginning, firstDone } = input;
  const where = paths(instance);
  const metadata = indexMetadata(handbook, undefined, "code");
  const files = Object.keys(expected).filter((file) => !isIndex(file));
  const delta = codeDelta(handbook, files, ledger);
  const versionOk = ledger.preparation?.version === metadata.version;
  const invalid = files.filter((file) => !versionOk || ledger.preparation?.guides[file] !== metadata.guides[file]);
  const changed = [...new Set([...delta.changed, ...invalid])].sort(), gone = delta.gone;
  const scanMs = performance.now() - beginning;
  const vectorsOk = !ledger.entries.some((entry) => entry.status === "current") || (!!vectorSignature(where.vectors) && ledger.preparation?.vectors === vectorSignature(where.vectors));
  // A rough time, with no call: the local vectors take most of it (14.6 s for the 104 files of a personal handbook on the
  // Mac, 2026-11-18). An estimate, not a promise.
  const timeOf = () => Math.ceil(2 + changed.length * 0.15);
  if (firstDone && !changed.length && !gone.length && versionOk && vectorsOk) {
    console.log("Fact index is current (0 calls).");
    if (options.dry) return { dir, contentFiles, files: 0, calls: 0, promptCharacters: 0, estimateSeconds: 0, atOnce: AT_ONCE };
    assertSnapshot(readSetup(instance), expected);
    return { status: "ready", factIndex: "code", changed, gone, calls: 0, embedded: 0, scanMs, preparationMs: performance.now() - beginning, revision: hash(readFileSync(where.ledger, "utf8")), sourceBytes, inputTokens: 0, outputTokens: 0, cacheWrites: 0 };
  }
  console.log(`Updating index by code (0 calls): ${changed.length} files to read, ${gone.length} files gone${versionOk ? "" : ", every file again (the index was made another way)"}.`);
  if (options.dry) {
    mkdirSync(dir, { recursive: true });
    const cost: Cost = { dir, contentFiles, files: changed.length, calls: 0, promptCharacters: 0, estimateSeconds: changed.length ? timeOf() : 0, atOnce: AT_ONCE };
    writeFileSync(join(dir, "dry.json"), JSON.stringify({ instance, handbook: readSetup(instance).handbook, dry: true, factIndex: "code", changed, gone, calls: 0, cost }, null, 2) + "\n");
    console.log(`\n${changed.length} of ${contentFiles} content files to read by code (0 calls), about ${cost.estimateSeconds} s for the local vectors.\nDry run: no call, the fact index did not change.`);
    return cost;
  }
  const started = Date.now();
  const status: BuildStatus = { state: "running", started: new Date().toISOString(), pid: process.pid, total: 0, done: 0, failed: 0, groups: [] };
  mkdirSync(dir, { recursive: true });
  const progress = () => writeAtomic(join(dir, "status.json"), status);
  progress();
  const before = ledger.entries.filter((entry) => entry.status === "current").length;
  const { facts, fresh } = codeUpdate(handbook, ledger, changed, gone);
  const vectorStart = Date.now();
  ledger.preparation = { ...metadata };
  ledger.firstBuild = "done";
  const embedded = prepareVectors(ledger, where.vectors);
  assertSnapshot(readSetup(instance), expected);
  const results: Record<string, FileResult> = Object.fromEntries(Object.entries(facts).map(([path, count]): [string, FileResult] => [path, count ? { result: "facts", facts: count } : { result: "no facts" }]));
  const entries = ledger.entries.filter((entry) => entry.status === "current").length;
  const seconds = (Date.now() - started) / 1000;
  const report = {
    status: "done", factIndex: "code", instance, handbook: readSetup(instance).handbook, changed, gone, calls: 0, seconds, tokens: 0, input_tokens: 0, output_tokens: 0,
    entries, entries_before: before, files: Object.keys(ledger.files).length, results, failed: [], new_entries: fresh, embedded, embed_seconds: (Date.now() - vectorStart) / 1000,
  };
  writeFileSync(join(dir, "build.json"), JSON.stringify(report, null, 2) + "\n");
  save(where.ledger, ledger);
  status.state = "done"; status.ended = new Date().toISOString();
  progress();
  mkdirSync(where.vectors, { recursive: true });
  writeAtomic(join(where.vectors, "updated.json"), { time: status.ended, by: options.first ? "build" : "capture", calls: 0, dir } satisfies IndexUpdate);
  console.log(`Fact index by code: ${entries} facts in ${report.files} files, ${changed.length} files read, ${gone.length} gone, ${fresh.length} new facts, ${embedded} embedded. 0 calls, ${seconds.toFixed(1)} s, 0 tokens.\nBuild folder: ${dir}`);
  return { status: "updated", factIndex: "code", changed, gone, calls: 0, embedded, scanMs, preparationMs: performance.now() - beginning, revision: hash(readFileSync(where.ledger, "utf8")), sourceBytes, inputTokens: 0, outputTokens: 0, cacheWrites: 1 + Number(priorVectors !== vectorSignature(where.vectors)) };
}
