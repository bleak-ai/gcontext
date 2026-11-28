import { readFileSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { readRecord } from "../../readers/record.js";
import type { SourceAdapter, AdapterInput } from "../contracts/connection.js";
import { Source } from "../contracts/source.js";
import type { Trace } from "../contracts/trace.js";
import { ExtractionOutput, type Lines, type Piece } from "../contracts/unit.js";
import { parseRules } from "../state/rules.js";
import { NO_KEEP_LINE } from "../state/rules-text.js";
import { readJson, writeJson } from "../state/files.js";
import { takeLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { readSettings, readerName } from "../state/settings.js";
import { extract, sourceSize } from "./extraction.js";
import { extractionLines } from "./gcontext-rules.js";
import { SOURCE_LIMIT } from "./contract.js";
import type { LlmProvider } from "../../models/provider.js";
import { CaptureStopped, openCapture, type CaptureTrace } from "./trace.js";
import { captureFolder, step, stepAttributes } from "../timings.js";
import { captureMode, MODE_FILE } from "../steps/mode.js";
import { selectUnits } from "../steps/select.js";
import { filterSource } from "../steps/filter.js";
import { shortlistUnits, type ShortlistStop } from "../shortlist/run.js";
import { load as loadLedger } from "../facts/ledger.js";
import { paths as handbookPaths, readSetup } from "../state/handbook.js";

// captureRecord(instance, adapter, path): one record through the named reader, with the extraction, in one capture folder.
// capture(adapter, input, instance): the same for a record that is read already. The capture ends after the extraction:
// units.json holds the pieces, and the caller then makes the proposal (src/gateway/proposal/addition.ts).

// The prompt of the extraction, read once. extract gets it.
const EXTRACTION_PROMPT = readFileSync(fileURLToPath(new URL("./prompt.md", import.meta.url)), "utf8");

// What a capture returns when it stops: after the extraction ("extract"), or when the user stopped it ("user"). trace is
// the capture folder under traces/. A source-only capture of an earlier version stopped after "source".
export type StoppedResult = {
  status: "stopped"; stoppedAfter: string; trace: string; calls: number; startedAt: string; durationMs: number; provider: string; model: string | null;
};

// stopped is null only for a capture that failed before it could stop: the error then throws.
export type CaptureOutcome = { id: string; dir: string; trace: Trace; stopped: StoppedResult | null };

// Text edits keep source identity, roles, and origins. Validate them before a capture uses them.
export function editedSource(original: Source, value: unknown): Source {
  const source = Source.parse(value);
  const withoutText = (item: Source) => ({ ...item, paragraphs: item.paragraphs.map(({ text: _text, ...part }) => part) });
  if (JSON.stringify(withoutText(source)) !== JSON.stringify(withoutText(original))) throw new Error("Source edits can change part text only.");
  if (source.paragraphs.some((part) => !part.text.trim())) throw new Error("Each source part needs text.");
  if (source.paragraphs.reduce((sum, part) => sum + part.text.length, 0) > SOURCE_LIMIT) throw new Error(`The source exceeds ${SOURCE_LIMIT} characters.`);
  return source;
}

function stoppedResult(trace: CaptureTrace, stoppedAfter: string): StoppedResult {
  return {
    status: "stopped", stoppedAfter, trace: trace.id, calls: trace.llm.records.length, startedAt: trace.startedAt.toISOString(),
    durationMs: Date.now() - trace.startedAt.getTime(), provider: trace.provider, model: trace.llm.records.at(-1)?.model ?? null,
  };
}

// A capture of a session needs rules with one keep line at least. The capture refuses before the extraction call.
// The words live in state/rules-text.ts, so the Rules page of the viewer says the same.
export { NO_KEEP_LINE };

const count = (items: string[], order: readonly string[]) => order.map((name) => [name, items.filter((item) => item === name).length] as const);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// One record through a supplied source converter. Invalid records fail before the state folder opens.
// The caller selects the reader. The gateway has no reader list.
// signal: an abort fails the capture. An abort with the reason USER_STOP after the trace opens is the stop of the user:
// the capture ends at the next model call, as a stopped capture.
// index: the text that the extraction gets as what the handbook holds: the index.md files of the handbook.
// refuse: a check of the caller on each piece after the extraction; a reason moves the piece to the discards, with
// "Refused by the gateway rules:" and the reason (evidence.ts).
// split: a source over the size limit of the extraction is read in windows of at most this many characters, cut before a
// user part when it can, one extract call each; the pieces and the discards are joined. With no split, such a source
// fails the extraction.
// request: the session is a request of the owner. The capture
// makes no extraction call and reads no keep or drop line: units.json gets one piece, the text of the request, and
// request.json marks the capture folder, so the proposal uses the prompt of a request.
export type CaptureControl = { signal?: AbortSignal; onTrace?: (dir: string) => Promise<void>; index: string; refuse?: (piece: Piece, source: Source) => string | null; split?: number; title?: string; request?: boolean };

export async function captureRecord(instance: string, adapter: SourceAdapter, path: string, options: CaptureControl & { llm: LlmProvider; source?: Source; verify?: () => Promise<void> }): Promise<CaptureOutcome> {
  const input = await checkedRecord(adapter, path);
  return capture(adapter, input, instance, options);
}

async function checkedRecord(adapter: SourceAdapter, path: string): Promise<AdapterInput> {
  const input = await readRecord(path);
  try { adapter.toSource(input); }
  catch (error) { throw new Error(`The record ${resolve(path)} is not a ${readerName(adapter.name)} record: ${refusalText(error)}.`); }
  return input;
}

// The text of a refusal: the issues of a zod error, one "path: message" each, else the message.
function refusalText(error: unknown): string {
  if (error instanceof ZodError) return error.issues.map((issue) => `${issue.path.join(".") || "the root"}: ${issue.message}`).join("; ");
  return error instanceof Error ? error.message : String(error);
}

export async function capture(adapter: SourceAdapter, input: AdapterInput, instance: string, options: CaptureControl & { llm: LlmProvider; source?: Source; verify?: () => Promise<void> }): Promise<CaptureOutcome> {
  const paths = existingInstance(instance);
  const original = options.source ? Source.parse(adapter.toSource(input)) : null;
  const edit = original ? editedSource(original, options.source) : null;
  const lock = await step("lock", () => takeLock(paths.lock));
  try {
    options.signal?.throwIfAborted();
    // The check that the session did not change since the preview: the reader reads it again (timings.ts names it).
    await step("verify", async () => options.verify?.());
    options.signal?.throwIfAborted();
    let source: Source | null = null;
    let sourceError: unknown = null;
    try { source = step("source", () => edit ?? Source.parse(adapter.toSource(input))); } catch (error) { sourceError = error; }
    const sessionId = source?.id ?? input.id;
    const { trace, captureIndex } = await step("open capture", async () => {
      const trace = await openCapture(paths, sessionId, adapter.name, instance, options.llm, options.signal, options.title);
      captureFolder(trace.dir);
      // The lock names the capture folder, so the viewer finds a running capture with one read.
      await lock.name(trace.id);
      await options.onTrace?.(trace.dir);
      // The extract gets the top index.md and the index.md of each folder on the path of a handbook file that the
      // session read (C6, option 3 of the maintainer): it sees what the handbook says where the session works, not the whole
      // handbook (about 80k tokens on a personal handbook).
      const savedGuides = await readJson<Array<{ path: string; text: string }>>(resolve(trace.dir, "before/guides.json"), []);
      const reads = readPaths(adapter.handbookReads?.(input) ?? [], readSettings(instance).handbook);
      const guides = savedGuides.filter(({ path }) => path === "index.md" || reads.some((read) => read === path || read.startsWith(`${dirname(path)}/`)));
      stepAttributes({ reads: reads.length, index_files: guides.map(({ path }) => path) });
      // The proposal reads them too: the view shows the index.md of their folders in full (C8, capture-flow.ts).
      await trace.file("reads.json", reads);
      const captureIndex = guides.map(({ path, text }) => `<file path="${path}">\n${text.trim()}\n</file>`).join("\n\n");
      await copySession(input, trace.dir);
      if (edit) {
        await trace.file("source-original.json", original);
        await trace.file("source-edit.json", { source: edit, note: "The developer edited part text. Origins refer to the original record." });
      }
      return { trace, captureIndex };
    });

    // The extraction stage. It opens before the source check and closes after units.json.
    // A source that does not parse fails it with its error and 0 calls, and so does a source over the size limit
    // (extraction/contract.ts). The model call happens here, through the provider the caller passes.
    const extractionStage = trace.stage("extraction");
    if (!source) { await extractionStage.fail(sourceError); throw sourceError; }
    await trace.file("source.json", source);
    if (options.request) {
      const text = source.paragraphs.map((part) => part.text.trim()).filter(Boolean).join("\n\n");
      await trace.file("request.json", { text });
      const request: ExtractionOutput = { sourceId: source.id, pieces: [{ id: "request", sourceId: source.id, text, line: null, from: [text] }], discards: [], lines: { keep: [], ban: [] } };
      await trace.file("units.json", request);
      await extractionStage.done("Skipped: a request goes to the proposal in the words of the owner, with no extraction call");
      await trace.stopAfterStage("extract");
      return ended(trace, stoppedResult(trace, "extract"));
    }

    // The capture of this session: steps (Select by Jev here), two-calls (the extract call here), or filter (the Jev
    // filter, then the extract call on what it kept). capture-mode.json records it, so the proposal reads the same mode
    // (steps/mode.ts); the proposal of a filter capture is the one of two-calls. A note says why a steps or filter
    // handbook used two-calls, or why the filter fell back to the full session.
    let mode: ReturnType<typeof captureMode>;
    try { mode = captureMode(readSettings(instance), false); } catch (error) { await extractionStage.fail(error); throw error; }
    await trace.file(MODE_FILE, mode);
    stepAttributes({ capture: mode.mode });
    let note = mode.note ? `${mode.note} ` : "";

    // The lines of the rules. Rules that the parser refuses (the old form, a line of gcontext, an ID that is there
    // twice) fail the extraction stage below with the message, before any model call. Rules with no keep line are valid
    // (the maintainer, 2026-11-16: "Purpose is enough"): the extraction gets keep [] and the brief with the purpose.
    // rules.md: the keep lines, the drop lines (ban), and the text of the rules without the Writing section (brief).
    // ban starts with the lines of gcontext (gcontext-rules.ts), so the answer checks and units.json know them too.
    let lines: Lines | null = null;
    let parsedRules: ReturnType<typeof parseRules> | null = null;
    let brief = "";
    let linesError: unknown = null;
    try {
      const rules = parseRules(await readFile(resolve(trace.dir, "before/rules.md"), "utf8"));
      parsedRules = rules;
      lines = extractionLines(rules);
      brief = rules.brief.trim();
    } catch (error) { linesError = error; }

    let extraction: ExtractionOutput;
    let selectSummary: string | null = null;
    let shortlistStop: ShortlistStop | null = null;
    try {
      if (!lines) throw linesError;
      // An automated session (claude -p, every line sdk-cli), and a session with no prompt of the person, stop before any
      // model call, in every capture mode. The shortlist capture has the same stops of its own.
      if ((source.automated || source.noPrompt) && mode.mode !== "shortlist") {
        extraction = { sourceId: source.id, pieces: [], discards: [], lines };
        selectSummary = shortlistStop = source.automated ? "automated run" : "no prompt of the person";
      } else if (mode.mode === "shortlist") {
        const where = handbookPaths(instance), ledger = loadLedger(where.ledger);
        if (!ledger) throw new Error("The fact index is missing. Build the fact index first.");
        const made = await step("shortlist", () => shortlistUnits({ dir: trace.dir, source, handbook: readSetup(instance).handbook,
          ledger, vectors: where.vectors, rules: parsedRules!, lines, reads: readPaths(adapter.handbookReads?.(input) ?? [], readSettings(instance).handbook), ...(options.signal && { signal: options.signal }) }));
        extraction = made.units;
        selectSummary = made.summary;
        shortlistStop = made.stopped ?? null;
      } else if (mode.mode === "steps") {
        const rulesText = await readFile(resolve(trace.dir, "before/rules.md"), "utf8");
        const selected = await step("select", () => selectUnits({ dir: trace.dir, source: source!, rulesText, lines: lines!, ...(options.split && { split: options.split }), ...(options.signal && { signal: options.signal }) }));
        extraction = selected.units;
        selectSummary = selected.summary;
      } else {
        // The filter capture: the extract call gets the source that the Jev filter left, with its own about. Any failure
        // of the filter (no answer, an HTTP error, a timeout, a bad answer) sends the full session, with a note; only
        // the stop of the user stops the capture. The quotes of the pieces are then checked against the full source
        // below, as in the two-call capture: a quote of a bracket line or of joined lines is not in the session, so the
        // evidence check refuses its piece, and with no evidence check the summary counts it as not found.
        let extractSource = source;
        let about = adapter.about;
        if (mode.mode === "filter") {
          try {
            const rulesText = await readFile(resolve(trace.dir, "before/rules.md"), "utf8");
            const filtered = await filterSource({ dir: trace.dir, source, rulesText, about: adapter.about, ...(options.signal && { signal: options.signal }) });
            extractSource = filtered.source;
            about = filtered.about;
            note += `${filtered.summary} `;
          } catch (error) {
            if (error instanceof CaptureStopped) throw error;
            const reason = (error instanceof Error ? error.message : String(error)).slice(0, 300);
            const fallback = `The Jev filter failed (${reason}), so the extract call got the full session.`;
            note += `${fallback} `;
            await trace.file(MODE_FILE, { ...mode, note: mode.note ? `${mode.note} ${fallback}` : fallback });
          }
        }
        const parts = options.split && sourceSize(extractSource) > SOURCE_LIMIT ? windows(extractSource, options.split) : [extractSource];
        const outputs: ExtractionOutput[] = [];
        for (const [index, part] of parts.entries()) {
          const window = lines;
          await step(`extract window ${index + 1} of ${parts.length}`, async () => {
            // sessionReads stays in the request with no piece: the prompt names it.
            const raw = await extract({ about, brief, keep: window.keep, ban: window.ban, index: captureIndex, sessionReads: [], source: part }, { llm: trace.llm.step("extract"), prompt: EXTRACTION_PROMPT });
            outputs.push(step("line check", () => checkExtraction(raw, part, window)));
          }, { parts: part.paragraphs.length, characters: sourceSize(part) });
        }
        extraction = joinExtractions(outputs);
      }
      if (options.refuse) {
        const refused = step("evidence check", () => extraction.pieces.map((piece) => ({ piece, reason: options.refuse!(piece, source!) })));
        extraction = {
          ...extraction,
          pieces: refused.filter((item) => !item.reason).map((item) => item.piece),
          // A refused piece keeps its quotes, so the discard shows next to the words of the source.
          discards: [...extraction.discards, ...refused.filter((item) => item.reason).map((item) => ({ what: item.piece.text, line: null, reason: `Refused by the gateway rules: ${item.reason}`, from: item.piece.from }))],
        };
      }
    } catch (error) {
      if (error instanceof CaptureStopped) { await extractionStage.stop(error); return ended(trace, stoppedResult(trace, error.stoppedAfter)); }
      await extractionStage.fail(error);
      throw error;
    }
    await trace.file("units.json", extraction);
    if (selectSummary !== null) {
      const refused = extraction.discards.filter((item) => item.reason?.startsWith("Refused by the gateway rules")).length;
      await extractionStage.done(`${selectSummary}${refused ? `, ${plural(refused, "piece refused", "pieces refused")} by the gateway rules` : ""}`);
      if (shortlistStop) {
        await trace.stopAfterStage(shortlistStop);
        return ended(trace, stoppedResult(trace, shortlistStop));
      }
      await trace.stopAfterStage("extract");
      return ended(trace, stoppedResult(trace, "extract"));
    }
    // The stage summary: the pieces first, then the parts of the source, then the discards and the line checks.
    const types = count(extraction.pieces.map((piece) => piece.type ?? ""), ["fact", "decision", "rule", "open", "outcome"]).filter(([, n]) => n > 0);
    const used = new Set(extraction.pieces.map((piece) => piece.line));
    const unused = extraction.lines.keep.filter((line) => !used.has(line.id)).length;
    const noBan = extraction.discards.filter((item) => item.line === null).length;
    const notFound = extraction.pieces.flatMap((piece) => piece.from ?? []).filter((quote) => quotePart(source, quote) === null).length;
    await extractionStage.done(`${note}${plural(extraction.pieces.length, "piece", "pieces")} (${types.map(([name, n]) => `${n} ${name}`).join(", ") || "none"}) from ${plural(source.paragraphs.length, "part", "parts")}, `
      + `${plural(extraction.discards.length, "discard", "discards")}, ${plural(unused, "keep line unused", "keep lines unused")}, `
      + `${plural(noBan, "discard with no ban", "discards with no ban")}, ${plural(notFound, "quote not found", "quotes not found")}`);
    // The capture ends here: units.json is written, and the classification stage stays not reached.
    await trace.stopAfterStage("extract");
    return ended(trace, stoppedResult(trace, "extract"));
  } finally { await lock.release(); }
}

const ended = async (trace: CaptureTrace, stopped: StoppedResult | null): Promise<CaptureOutcome> => ({
  id: trace.id, dir: trace.dir, trace: await readJson<Trace>(resolve(trace.dir, "trace.json"), null as never), stopped,
});

// The record file goes into session/ under its own name, and session/assets.json lists the asset names ([] included).
async function copySession(input: AdapterInput, dir: string): Promise<void> {
  await mkdir(resolve(dir, "session"), { recursive: true });
  await copyFile(input.file, resolve(dir, "session", basename(input.file)));
  await writeJson(resolve(dir, "session", "assets.json"), input.assets);
}

// The line checks of an extraction against the lines of the rules, in order: the pieces, then the discards.
// Every piece cites a keep line or has line null. Every discard cites a ban, or has line null and a reason. A piece or
// a discard with no line field fails too: that is an answer from before the keep lines. Pure: no file.
type LineCheckPiece = { id: string; line?: string | null };
type LineCheckDiscard = { what: string; line?: string | null; reason?: string | null };
function lineErrors(pieces: LineCheckPiece[], discards: LineCheckDiscard[], lines: Lines): string[] {
  const errors: string[] = [];
  const keep = new Set(lines.keep.map((line) => line.id));
  const ban = new Set(lines.ban.map((line) => line.id));
  const keepIds = `keep lines: ${[...keep].join(", ") || "none"}`;
  const banIds = `drop lines: ${[...ban].join(", ") || "none"}`;
  for (const piece of pieces) {
    if (piece.line === undefined) errors.push(`piece ${piece.id} has no line field (${keepIds}, or null)`);
    else if (piece.line !== null && !keep.has(piece.line)) errors.push(`piece ${piece.id} has line ${piece.line}, which is not a keep line of rules.md (${keepIds})`);
  }
  for (const item of discards) {
    if (item.line === undefined) errors.push(`the discard "${item.what}" has no line field (${banIds}, or null with a reason)`);
    else if (item.line !== null && !ban.has(item.line)) errors.push(`the discard "${item.what}" has line ${item.line}, which is not a drop line of rules.md or of gcontext (${banIds})`);
    else if (item.line === null && !item.reason?.trim()) errors.push(`the discard "${item.what}" has no line and no reason`);
  }
  return errors;
}

// The search of one quote in the source: whitespace and case folded. The index of the first part that
// holds the quote, or null when no part holds it. A quote not found does not fail the capture: the
// extraction summary counts it. The viewer makes the same search to link a quote to its part.
const fold = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
export function quotePart(source: Source, quote: string): number | null {
  const wanted = fold(quote);
  if (!wanted) return null;
  return source.paragraphs.find((paragraph) => fold(paragraph.text).includes(wanted))?.index ?? null;
}

// The checks of the extraction output: no two pieces with one ID, one quote at least for each piece, and the
// lines: every piece cites a keep line of the rules or has line null. Every discard cites a ban, or no line with a reason.
// lines is the parsed rules of this capture. It goes into units.json, whatever the extraction gave.
// No rule of completeness: a part may give no piece and no discard.
function checkExtraction(raw: unknown, source: Source, lines: Lines): ExtractionOutput {
  const extraction = ExtractionOutput.parse({ ...(raw as object), sourceId: source.id, lines });
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const piece of extraction.pieces) {
    if (ids.has(piece.id)) errors.push(`piece ${piece.id} is there twice`);
    ids.add(piece.id);
    if (!piece.from?.length) errors.push(`piece ${piece.id} has no quote`);
  }
  errors.push(...lineErrors(extraction.pieces, extraction.discards, lines));
  if (errors.length) throw new Error(`extract: ${errors.join("; ")}`);
  return extraction;
}

// The windows of a source over the size limit: the parts in order, each window under size characters when it can be.
// A window ends before a user part when the next part does not fit; it ends anywhere only to stay under the limit.
function windows(source: Source, size: number): Source[] {
  const contextSize = (source.context ?? []).reduce((sum, part) => sum + part.text.length, 0);
  size = Math.min(size, SOURCE_LIMIT - contextSize);
  const groups: Source["paragraphs"][] = [[]];
  let length = 0;
  for (const part of source.paragraphs) {
    const current = groups[groups.length - 1]!;
    if (current.length && length + part.text.length > size && (part.kind === "user" || length + part.text.length + contextSize > SOURCE_LIMIT)) {
      groups.push([part]);
      length = part.text.length;
    } else {
      current.push(part);
      length += part.text.length;
    }
  }
  return groups.map((paragraphs) => ({ ...source, paragraphs }));
}

// The extraction outputs of the windows as one: a piece ID that an earlier window has gets a number.
function joinExtractions(outputs: ExtractionOutput[]): ExtractionOutput {
  const ids = new Set<string>();
  const pieces = outputs.flatMap((output) => output.pieces).map((piece) => {
    let id = piece.id;
    for (let n = 2; ids.has(id); n++) id = `${piece.id}-${n}`;
    ids.add(id);
    return id === piece.id ? piece : { ...piece, id };
  });
  return { ...outputs[0]!, pieces, discards: outputs.flatMap((output) => output.discards) };
}

// The read paths as paths of the handbook: an absolute path inside the handbook folder becomes relative, a path outside
// it goes, and a relative path stays (a door names the paths of the handbook).
function readPaths(paths: string[], handbook: string): string[] {
  return [...new Set(paths.flatMap((path) => {
    if (!isAbsolute(path)) return [path.replace(/^\.\//, "")];
    const inside = relative(resolve(handbook), path);
    return inside && !inside.startsWith("..") && !isAbsolute(inside) ? [inside] : [];
  }))];
}
