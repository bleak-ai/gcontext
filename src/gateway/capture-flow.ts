import { messages, shared } from "../local/messages.js";
// The capture of one session, and the accept and the reject of its proposal. The Capture, Accept, and Reject buttons of
// the viewer (viewer/server/actions.ts) and gcontext capture, accept, and reject call these functions, so both run the
// same code: the guard of the session, the extraction, and the proposal, in one capture folder.
// The guard: a session is taken once. A capture whose extraction is done takes it, also when its proposal is rejected.
// A failed capture does not take it.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { checkSessionCapture, finalSessionReader, inspectSource, preview, previous, savedInput, selected } from "../readers/capture-selection.js";
import { captureRecord } from "../readers/runtime.js";
import { closeMarks } from "../readers/claude-code/cuts.js";
import type { SavedInput } from "../readers/inputs.js";
import { selectProvider } from "../models/provider.js";
import { startEmbed } from "./facts/embeddings.js";
import { withModelRecords } from "../models/records.js";
import { writeJson } from "./state/files.js";
import { refusal } from "./extraction/evidence.js";
import { USER_STOP } from "./extraction/trace.js";
import type { Source } from "./contracts/source.js";
import { preanalysisOf } from "./preanalyse/preanalyse.js";
import { accept, assertProposalInputs, handbookChanges, propose, refreshIndex, reject, writeStatus, type Accepted } from "./proposal/addition.js";
import { proposalLooksSecret } from "./proposal/secret.js";
import { recordCapture } from "./edit/changes.js";
import { localCapture, reviews } from "./state/local.js";
import { decisionLock, marksFile, readMarks } from "./proposal/marks.js";
import { firstIndexBlock } from "./facts/preparation.js";
import { handbookIndex, included, readSetup, stamp } from "./state/handbook.js";
import { lockHeld, withLock } from "./state/lock.js";
import { existingInstance, hasRules, NO_RULES } from "./state/paths.js";
import { step, stepAttributes, timedCapture, timedLater } from "./timings.js";
import { annotateDecision } from "./phoenix.js";
import { agentLabel } from "./agents/senders.js";
import { readSettings } from "./state/settings.js";
import { savedMode } from "./steps/mode.js";

// The state of the proposal of a capture folder: the status of addition/status.json (waiting, running, proposed,
// accepted, rejected, failed) and the count of the files it changes. undefined with no addition/.
// nothing: a request whose fact index gave no related line: it ended with no model call, "Nothing to change".
export type AdditionLink = { status: string; changed: number; error?: string; nothing?: true; stopReason?: string };
export function additionLink(dir: string | undefined): AdditionLink | undefined {
  if (!dir) return undefined;
  const file = resolve(dir, "addition", "status.json");
  if (!existsSync(file)) return undefined;
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as { status?: unknown; changed?: unknown; error?: unknown; nothing?: unknown; stopReason?: unknown };
    // A capture saved before 2026-11-08 kept its proposal at waiting after a failed extraction. Its trace.json says failed.
    if (value.status === "waiting") { const failed = failedTrace(dir); if (failed !== undefined) return { status: "failed", changed: 0, ...(failed && { error: failed }) }; }
    return { status: typeof value.status === "string" ? value.status : "unknown", changed: Array.isArray(value.changed) ? value.changed.length : 0, ...(typeof value.error === "string" && value.error && { error: value.error }), ...(value.nothing === true && { nothing: true as const }), ...(typeof value.stopReason === "string" && value.stopReason && { stopReason: value.stopReason }) };
  } catch { return { status: "unknown", changed: 0 }; }
}
// The error of a capture whose trace.json says failed: a text, or "" with no error text. undefined for any other capture.
function failedTrace(dir: string): string | undefined {
  try {
    const trace = JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { status?: unknown; error?: unknown };
    return trace.status === "failed" ? (typeof trace.error === "string" ? trace.error : "") : undefined;
  } catch { return undefined; }
}
// The raw status of addition/status.json, or undefined.
function readStatus(dir: string): unknown {
  try { return (JSON.parse(readFileSync(resolve(dir, "addition", "status.json"), "utf8")) as { status?: unknown }).status; } catch { return undefined; }
}
// A proposal, accepted or not, is a capture of the session.
export const PROPOSAL = new Set(["proposed", "accepted", "rejected", "no-change"]);

// The capture folder of a request, inside the traces of the handbook.
export function captureDir(instance: string, raw: string): string {
  const dir = realpathSync(resolve(raw));
  const path = relative(realpathSync(existingInstance(instance).traces), dir);
  if (!path || path.startsWith("..") || isAbsolute(path)) throw new Error("The capture is not in the traces of this handbook.");
  return dir;
}
// The ID of a capture folder: its path under traces/, <session>/capture-<time>. The command prints it. Both paths are
// real ones: a data folder behind a link (/tmp on a Mac) has two paths, and the callers have one or the other.
const realPath = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
export const captureId = (instance: string, dir: string) => relative(realPath(existingInstance(instance).traces), realPath(dir));

// One session of a saved source, bound to the revision of its preview: a change of the record, of a saved source edit,
// or of the rules after the preview refuses the capture.
export type CaptureRequest = { instance: string; input: string; path: string; revision: string };
// The stop of the user (an abort with the reason USER_STOP), and the report of the point after which the capture does
// not stop: the extraction ended, and the proposal is being made.
// onDir: the capture folder, as soon as it is open.
export type CaptureControl = { signal: AbortSignal; onStorage: () => void | Promise<void>; onDir?: (dir: string) => void };
// The refusal of a capture while another capture or a build holds the lock of the handbook. It opens no capture folder.
export const HANDBOOK_LOCKED = "The handbook is locked. Wait for its current capture to finish. Open the capture to see its progress.";
// dir: the capture folder. error: why the capture failed after its folder opened. stopped: the user stopped it.
export type CaptureReply = { dir?: string; error?: string; stopped?: boolean; reason?: string };

// The title saved in trace.json: the newest done Preanalyse of this record, else its reader title, else the first
// non-empty line of the source. A failed or unreadable Preanalyse does not block the capture.
export async function captureTitle(instance: string, input: SavedInput, path: string, readerTitle: string | undefined, source: Source): Promise<string | undefined> {
  try {
    const map = await preanalysisOf(instance, input, path);
    if (map?.state === "done" && map.answer?.whatHappened.trim()) return map.answer.whatHappened.trim();
  } catch { /* Use the reader or source fallback. */ }
  return readerTitle ?? source.paragraphs[0]?.text.split(/\r?\n/).find((line) => line.trim())?.trim();
}

// The capture of one session: the guard, the extraction with the index.md files of the handbook and the evidence check
// of settings.json, then the proposal. A request (Ask on the Handbook tab, preview.request) skips the Preanalyse and the
// extraction: its text is the one contribution of the proposal, with the prompt of a request. A refusal before the capture folder opens throws. A failure
// after it returns its error and the folder. The calls go to the model of settings.json.
// The capture writes timings.json in its capture folder (timings.ts): one step span for each part of the flow and one
// call span for each model call.
export function captureSession(request: CaptureRequest, control?: CaptureControl): Promise<CaptureReply> {
  return timedCapture("capture", { handbook: request.instance }, () => captureSteps(request, control));
}
async function captureSteps(request: CaptureRequest, control?: CaptureControl): Promise<CaptureReply> {
  // A handbook of Start a handbook has no rules until its agent saves them: no capture runs before, and no model call.
  if (!hasRules(request.instance)) throw new Error(NO_RULES);
  const input = await savedInput(request.instance, request.input);
  // A claude-code/2 session closed by hand ends at its close mark.
  if (finalSessionReader(input.adapter)) await step("close mark check", async () => checkSessionCapture(request.instance, input.adapter, (await selected(input, request.path, await closeMarks(request.instance))).record));
  const setup = readSetup(request.instance);
  const gateway = { index: handbookIndex(setup), refuse: refusal(setup), split: 150_000 };
  const snapshot = await step("preview", () => inspectSource(request));
  const inspected = snapshot.view;
  if (inspected.revision !== request.revision) throw new Error("The record, the reader output, or the rules changed. Preview the source again.");
  // The agent that sent the session, for the trace in Phoenix (otlp.ts): an attribute of the top span capture.
  const agent = await agentLabel(request.instance, input, inspected);
  if (agent) stepAttributes({ agent });
  step("guard", () => {
    // A session with a proposal is captured: a second capture would propose the same contributions again.
    const chainRoot = resolve(existingInstance(request.instance).root, "rule-changes");
    if (existsSync(chainRoot)) for (const file of readdirSync(chainRoot).filter((name) => name.endsWith(".json"))) {
      const change = JSON.parse(readFileSync(resolve(chainRoot, file), "utf8"));
      const trace = JSON.parse(readFileSync(resolve(change.sourceCapture, "trace.json"), "utf8"));
      if (input.adapter !== "claude-code/3" && trace.session === inspected.source.id && trace.adapter === inspected.adapter) throw new Error("This session has a rule-change capture. Open its new proposal or use Retry capture.");
    }
    const last = additionLink(inspected.previous?.dir);
    if (last?.status === "proposed") throw new Error("This session has a proposal to review. Accept or reject it first.");
    if (last?.status === "accepted") throw new Error("This session is in the handbook already. Open its capture in History.");
    const paths = existingInstance(request.instance);
    if (lockHeld(paths.lock)) throw new Error(HANDBOOK_LOCKED);
    // A capture never makes the first fact index: it stops here, before any model call.
    const first = firstIndexBlock(request.instance);
    if (first) throw new Error(first);
  });
  // The embedding model loads while the extract calls run: the selection of the proposal needs it after them.
  startEmbed();
  // Only an explicit capture enables the provider here.
  process.env.GCONTEXT_MODEL_PROVIDER ||= "claude";
  const provider = selectProvider(undefined, setup.model);
  try {
    const asked = inspected.request === true;
    // The saved Preanalyse of the session: a read, no call. The Preanalyse call itself is its own action ("map").
    const preanalyse = asked ? undefined : await step("preanalyse read", async () => {
      const saved = await preanalysisOf(request.instance, input, request.path).catch(() => undefined);
      stepAttributes({ found: saved?.state ?? "none" });
      return saved;
    });
    const title = asked ? inspected.title : await step("title", () => captureTitle(request.instance, input, request.path, inspected.title, inspected.source));
    const verify = async () => {
      const current = await preview(request);
      if (current.revision !== request.revision) throw new Error("The source changed. Preview it again before capture.");
      if (current.previous?.dir !== inspected.previous?.dir || current.previous?.status !== inspected.previous?.status) throw new Error("The captured session changed. Preview it again before capture.");
    };
    const result = await step("extraction", () => captureRecord(request.instance, inspected.adapter, snapshot.recordPath, { llm: provider,
      ...(inspected.edited ? { source: inspected.source } : {}), verify, ...gateway, ...(title && { title }), ...(asked && { request: true }),
      // The addition folder exists from the start, so the capture page shows the addition stage as waiting.
      onTrace: async (dir: string) => {
        writeStatus(resolve(dir, "addition"), { status: "waiting" });
        await writeJson(resolve(dir, "preanalyse.json"), preanalyse ?? null);
        control?.onDir?.(dir);
      },
      ...(control && { signal: control.signal }) }));
    if (result.stopped?.stoppedAfter === USER_STOP) writeStatus(resolve(result.dir, "addition"), { status: "failed", error: "The user stopped the capture before the proposal." });
    else if (result.stopped && result.stopped.stoppedAfter !== "extract") {
      writeStatus(resolve(result.dir, "addition"), { status: "no-change", nothing: true, stopReason: result.stopped.stoppedAfter });
      const trace = JSON.parse(readFileSync(resolve(result.dir, "trace.json"), "utf8")) as { startedAt?: string };
      writeMeasures(request.instance, result.dir, trace.startedAt, savedMode(result.dir));
    }
    else {
      // From here the capture does not stop: the proposal is made under the lock (D38).
      await control?.onStorage();
      await step("proposal", () => addToHandbook(request.instance, result.dir));
    }
    // A stopped capture has its folder too. A stop of the user keeps the session in To capture (D39).
    return { dir: result.dir, ...(result.stopped?.stoppedAfter === USER_STOP && { stopped: true }), ...(result.stopped && ![USER_STOP, "extract"].includes(result.stopped.stoppedAfter) && { reason: result.stopped.stoppedAfter }) };
  } catch (error) {
    // A stop of the user before the capture folder opened: no trace, and the session stays as it was.
    if (control?.signal.aborted && control.signal.reason === USER_STOP) return { stopped: true };
    const trace = await previous(request.instance, inspected.source.id, inspected.adapter, false);
    const message = error instanceof Error ? error.message : String(error);
    const created = trace && trace.dir !== inspected.previous?.dir ? trace.dir : undefined;
    // The capture wrote its proposal as waiting at its start. A failure before the proposal must not leave it waiting.
    if (created && readStatus(created) === "waiting") writeStatus(resolve(created, "addition"), { status: "failed", error: message });
    return { error: message, ...(created && { dir: created }) };
  }
}

// reads.json of a capture folder: a list of paths. A missing or broken file is no reads.
function readReads(file: string): string[] {
  if (!existsSync(file)) return [];
  try {
    const value = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(value) ? value.filter((path): path is string => typeof path === "string") : [];
  } catch { return []; }
}

// The second stage of a capture: the pieces of units.json go to the handbook as one proposal (proposal/addition.ts), in
// the addition folder of the capture. A capture folder with request.json is a request: the proposal uses its prompt. The lock names the capture while it runs, so the capture page shows it as running.
// capture-mode.json of the folder names the capture (steps/mode.ts): a steps capture makes its proposal with Compare,
// Place, and Write. At the end, measures.md of the capture folder has the Claude tokens, the Jev tokens, and the time on
// separate lines.
export async function addToHandbook(instance: string, dir: string) {
  const trace = JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { id: string; startedAt?: string };
  const mode = savedMode(dir);
  try { await proposeFor(instance, dir, trace, mode.mode === "steps" || mode.mode === "shortlist"); }
  finally { writeMeasures(instance, dir, trace.startedAt, mode); }
}
// measures.md: one line each, so a person reads the cost of the capture without the viewer. A failed proposal writes it
// too, with the calls that ran.
const measureText = messages(new URL("./measures.md", import.meta.url));
function writeMeasures(instance: string, dir: string, startedAt: string | undefined, mode: { mode: string; note?: string }) {
  try {
    const read = (path: string) => (existsSync(resolve(dir, path)) ? JSON.parse(readFileSync(resolve(dir, path), "utf8")) : undefined);
    const measures = read("addition/measures.json") as { claude_calls?: number; claude_tokens?: number; jev_calls?: number; jev_tokens?: number; calls?: number; tokens?: number } | undefined;
    const select = read("select.json") as { jev?: { calls: number; tokens: number } } | undefined;
    // The extraction calls of a two-call capture: calls/ of the capture folder, with their usage.
    const extraction = existsSync(resolve(dir, "calls")) ? readdirSync(resolve(dir, "calls")).filter((name) => name.endsWith(".json")).map((name) => read(`calls/${name}`) as { usage?: Record<string, unknown> }) : [];
    const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
    const usageTokens = (usage: Record<string, unknown> | undefined) => !usage ? 0 : number(usage.input_tokens) + number(usage.output_tokens) + number(usage.cache_creation_input_tokens) + number(usage.cache_read_input_tokens);
    const claudeCalls = (measures?.claude_calls ?? measures?.calls ?? 0) + extraction.length;
    const claudeTokens = (measures?.claude_tokens ?? measures?.tokens ?? 0) + extraction.reduce((sum, call) => sum + usageTokens(call.usage), 0);
    // The Jev calls of the filter capture: filter/summary.json (steps/filter.ts).
    const filter = read("filter/summary.json") as { jev?: { calls: number; tokens: number } } | undefined;
    const shortlist = read("shortlist/answers.json") as { jev?: { calls?: number; tokens?: number } } | undefined;
    const jevCalls = (measures?.jev_calls ?? select?.jev?.calls ?? shortlist?.jev?.calls ?? 0) + (filter?.jev?.calls ?? 0);
    const jevTokens = (measures?.jev_tokens ?? select?.jev?.tokens ?? shortlist?.jev?.tokens ?? 0) + (filter?.jev?.tokens ?? 0);
    const seconds = startedAt ? (Date.now() - Date.parse(startedAt)) / 1000 : NaN;
    // The fact index check of the proposal (addition/index-preparation.json): what made its entries, and its Claude
    // calls and tokens. They are not in the Claude tokens line, which counts the capture calls only.
    const index = read("addition/index-preparation.json") as { factIndex?: string; calls?: number; inputTokens?: number; outputTokens?: number } | undefined;
    const indexTokens = number(index?.inputTokens) + number(index?.outputTokens), indexCalls = number(index?.calls);
    const tokenLabel = localCapture(readSettings(instance)) ? measureText("tokens") : "Claude tokens";
    writeFileSync(resolve(dir, "measures.md"), [
      `Capture: ${mode.mode}${mode.note ? ` (${mode.note})` : ""}`,
      `${tokenLabel}: ${claudeTokens} (${claudeCalls} ${claudeCalls === 1 ? "call" : "calls"})`,
      ...(jevCalls ? [measureText("small", { n: jevTokens, calls: jevCalls })] : []),
      ...(index ? [`Fact index: ${index.factIndex ?? "claude"}, ${indexTokens} ${tokenLabel === "Tokens" ? "tokens" : tokenLabel} (${indexCalls} ${indexCalls === 1 ? "call" : "calls"})`] : []),
      `Time: ${Number.isFinite(seconds) ? seconds.toFixed(2) : "unknown"} s`,
    ].join("\n") + "\n");
  } catch { /* The measures never fail a capture. */ }
}
// remake: the proposal again on the current handbook, at Accept (acceptCapture). The folder guides may have changed
// since the capture then, so only rules.md is checked.
async function proposeFor(instance: string, dir: string, trace: { id: string }, steps: boolean, remake = false) {
  return withLock(existingInstance(instance).lock, async () => {
    const snapshot = resolve(dir, "before/guides.json");
    if (remake) step("rules check", () => {
      if (existsSync(resolve(dir, "before/rules.md")) && readFileSync(existingInstance(instance).rules, "utf8") !== readFileSync(resolve(dir, "before/rules.md"), "utf8")) throw new Error("The rules changed during the capture. Retry with the current rules.");
    });
    else if (existsSync(snapshot)) step("rules check", () => {
      const setup = readSetup(instance);
      const guides = JSON.parse(readFileSync(snapshot, "utf8")) as Array<{path: string; text: string}>;
      const current = included(setup).filter((path) => path === "index.md" || path.endsWith("/index.md"));
      if (JSON.stringify(current) !== JSON.stringify(guides.map((item) => item.path)) || guides.some((item) => readFileSync(resolve(setup.handbook, item.path), "utf8") !== item.text)
        || readFileSync(existingInstance(instance).rules, "utf8") !== readFileSync(resolve(dir, "before/rules.md"), "utf8")) throw new Error("The rules changed during the capture. Retry with the current rules.");
    });
    const units = JSON.parse(readFileSync(resolve(dir, "units.json"), "utf8")) as { pieces: { id: string; text: string }[] };
    const asked = existsSync(resolve(dir, "request.json"));
    // The handbook files that the session read (extraction/capture.ts). An older capture has no reads.json: no reads.
    const reads = readReads(resolve(dir, "reads.json"));
    await withModelRecords({ folder: resolve(dir, "ai-calls") }, () => propose(instance, units.pieces.map((piece) => ({ label: piece.id, text: piece.text })), resolve(dir, "addition"), { ...(asked && { request: true }), reads, ...(steps && !asked && { steps: { captureDir: dir } }) }));
  }, 5000, trace.id);
}

// Accept writes the files of the proposal of a capture folder to the handbook, without the parts that the review marked
// Bad, and answers the written files and the parts left out. marks: the hash of the marks that the Accept panel showed.
// It holds the lock of the handbook and the lock of the decision on this proposal (proposal/marks.ts, decisionLock).
// waitMs: the wait for the lock of the handbook. A handbook of the local version keeps the files before the Accept
// (edit/changes.ts, recordCapture), so gcontext undo can take it back.
type MemoryUpdate={before:string|null;after:string};
export async function applyMemoryReview(instance:string,dir:string,update:MemoryUpdate,apply:()=>Promise<Accepted>,changed:string[]){
 const {safe,save}=await import("../local/registry.js");const path="references/memory-review.md",file=safe(readSettings(instance).handbook,path);
 const current=existsSync(file)?readFileSync(file,"utf8"):null;if(current!==update.before)throw Error("Memory review changed. Read it again.");
 return recordCapture(instance,captureId(instance,dir),titleOfCapture(dir),[...changed,path],async()=>{
 const result=await apply();save(file,update.after);return {...result,written:[...result.written,path]};});
}
// The one Accept of every entry point: the viewer (and its guided queue and automatic capture), gcontext capture, the
// worker, and the local capture. When the handbook changed since the proposal (another Accept, a person, git), and the
// rules and the settings did not:
// - no file of the proposal changed: Accept writes the proposal onto the current handbook with no model call, and the
//   fact index update reads the other changed files (refreshIndex);
// - a file of the proposal changed too: gcontext makes the proposal again on the current handbook, with the same pieces
//   and mode as the capture, and accepts it, because the person pressed Accept. A remade proposal that fails or changes
//   nothing is not written. A proposal with Bad marks is remade and waits for a new review: the marks were on the old one.
// The owner, 2026-12-09: "This should be done automatically by the AI, ignoring or resolving the conflicts with the
// things that have been changed." The note of status.json (accept_note) says what happened.
export async function acceptCapture(instance: string, raw: string, marks?: string, waitMs = 0, memory?:MemoryUpdate): Promise<Accepted> {
  return withLock(existingInstance(instance).lock, async () => {
    const dir = captureDir(instance, raw);
    const accepted = await decided(dir, "Accept", async () => {
      const addition = resolve(dir, "addition");
      let options: { marks?: string; rebase?: boolean; note?: string } = marks === undefined ? {} : { marks };
      // Only an open proposal: accept refuses the others with their own reason.
      const open = !existsSync(resolve(dir, "review/change.json")) && readStatus(dir) === "proposed";
      const moved = open ? handbookChanges(instance, addition) : { changed: [], overlap: [] };
      const files = moved.changed.join(", ");
      if (moved.changed.length) {
        assertProposalInputs(instance, addition);
        if (!moved.overlap.length) options = { ...options, rebase: true, note: shared("accept-changed-written", { files }) };
        else options = { note: await remake(instance, dir, files, moved.overlap.join(", ")) };
      }
      // The Accept runs in its own action: it adds its span to timings.json of the capture (timings.ts).
      const run = async () => {
        const result = timedLater(dir, "accept", () => accept(instance, addition, options));
        if (!options.rebase) return result;
        try { await refreshIndex(instance, addition); }
        catch (error) { return withNote(addition, result, `${options.note} ${shared("accept-index-later", { error: error instanceof Error ? error.message : String(error) })}`); }
        return result;
      };
      if (!localCapture(readSettings(instance))) return run();
      if(memory)return applyMemoryReview(instance,dir,memory,run,changedFilesOf(dir));
      return recordCapture(instance, captureId(instance, dir), titleOfCapture(dir), changedFilesOf(dir), run);
    });
    // The decision and the marks go to the trace in Phoenix, in the background (phoenix.ts).
    annotateDecision(instance, dir, { kind: "accepted" });
    return accepted;
  }, waitMs);
}
function withNote(addition: string, result: Accepted, note: string): Accepted {
  writeStatus(addition, { ...JSON.parse(readFileSync(resolve(addition, "status.json"), "utf8")), accept_note: note });
  return { ...result, note };
}
// The proposal again on the current handbook, under the lock of the handbook: the old proposal folder and its marks
// move aside to addition-before-remake-<time>/, and the capture makes its proposal again as addToHandbook does. It
// answers the note of the Accept that follows, or throws with the note when nothing is to be written.
async function remake(instance: string, dir: string, files: string, same: string): Promise<string> {
  const addition = resolve(dir, "addition");
  const bad = readMarks(dir).marks.some((mark) => mark.mark === "bad");
  const aside = resolve(dir, `addition-before-remake-${stamp()}`);
  renameSync(addition, aside);
  if (existsSync(marksFile(dir))) renameSync(marksFile(dir), resolve(aside, "marks.json"));
  const trace = JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { id: string; startedAt?: string };
  const mode = savedMode(dir);
  let error: string | undefined;
  try { await proposeFor(instance, dir, trace, mode.mode === "steps" || mode.mode === "shortlist", true); }
  catch (thrown) { error = thrown instanceof Error ? thrown.message : String(thrown); }
  finally { writeMeasures(instance, dir, trace.startedAt, mode); }
  const status = existsSync(resolve(addition, "status.json")) ? JSON.parse(readFileSync(resolve(addition, "status.json"), "utf8")) as Parameters<typeof writeStatus>[1] : undefined;
  if (!error && (status?.status === "no-change" || (status?.status === "proposed" && !status.changed?.length))) {
    const note = shared("accept-changed-remade-nothing", { files });
    writeStatus(addition, { ...status, status: "no-change", accept_note: note });
    throw new Error(note);
  }
  if (error || !status || status.status !== "proposed") {
    const note = shared("accept-changed-remade-failed", { files, error: error ?? status?.error ?? `The proposal is ${status?.status ?? "missing"}.` });
    writeStatus(addition, { ...status, status: "failed", error: note });
    throw new Error(note);
  }
  if (bad) throw new Error(shared("accept-changed-remade-marks", { files, same }));
  return shared("accept-changed-remade", { files, same });
}
// The title of a capture folder: the title of the proposal, else the title of its session.
export function titleOfCapture(dir: string): string | undefined {
  const read = (path: string) => { try { return (JSON.parse(readFileSync(resolve(dir, path), "utf8")) as { title?: unknown }).title; } catch { return undefined; } };
  const title = [read("addition/description.json"), read("trace.json")].find((value) => typeof value === "string" && value.trim());
  return title === undefined ? undefined : String(title).replace(/\s+/g, " ").trim();
}
// The files that the proposal of a capture folder changes.
function changedFilesOf(dir: string): string[] {
  const changed = (JSON.parse(readFileSync(resolve(dir, "addition", "status.json"), "utf8")) as { changed?: unknown }).changed;
  return Array.isArray(changed) ? changed.filter((path): path is string => typeof path === "string") : [];
}
// true: the handbook of the local version accepts a capture by itself (the hooks and gcontext capture). The Capture
// button of the viewer does not.
export const acceptsByItself = (instance: string): boolean => { const settings = readSettings(instance); return localCapture(settings) && !reviews(settings); };
// The errors of the proposal of a capture folder: an operation that did not apply, or a call with no answer.
export function proposalErrors(dir: string): string[] {
  try {
    const { errors } = JSON.parse(readFileSync(resolve(dir, "addition", "operations.json"), "utf8")) as { errors?: unknown };
    return Array.isArray(errors) ? errors.filter((error): error is string => typeof error === "string") : [];
  } catch { return []; }
}
// The Accept with no person. A proposal that changes nothing because its calls gave no answer (a limit, no login) fails:
// a person would see the error in the review, and an Accept would take the session with nothing written. A refused Accept (a file of the handbook changed during the capture) changes no file, and
// the proposal fails with the reason, so the capture does not take the session and it can run again. A held lock does
// not fail the proposal: it waits, and the next try accepts it.
export async function acceptByItself(instance: string, dir: string, memory?:MemoryUpdate): Promise<Accepted> {
  if (proposalLooksSecret(resolve(dir, "addition"))) throw new Error(SECRET_WAIT);
  try {
    const [error] = proposalErrors(dir);
    if (error && !changedFilesOf(dir).length) throw new Error(`The proposal changed nothing: ${error}`);
    return await acceptCapture(instance, dir, undefined, 5000,memory);
  } catch (error) {
    const file = resolve(dir, "addition", "status.json");
    const message = error instanceof Error ? error.message : String(error);
    const status = JSON.parse(readFileSync(file, "utf8")) as { status?: string };
    if (status.status === "proposed" && !message.startsWith("The lock ")) writeStatus(resolve(dir, "addition"), { ...status, status: "failed", error: message, at: new Date().toISOString() });
    throw error;
  }
}
export const SECRET_WAIT = "A change waits because it looks like it holds a secret.";
// A capture whose process ended before its proposal (a closed laptop, a killed terminal) has a proposal that waits or
// runs for ever, and its session counts as captured. It fails here, with the reason, so the session can run again. Only
// while no process holds the lock of the handbook. true: it was such a capture.
export function failStopped(instance: string, dir: string): boolean {
  if (!["waiting", "running"].includes(String(readStatus(dir))) || lockHeld(existingInstance(instance).lock)) return false;
  writeStatus(resolve(dir, "addition"), { status: "failed", error: "The capture stopped before its end." });
  return true;
}
// Reject only marks the proposal. The handbook does not change, so Reject takes only the lock of the decision on this
// proposal: it does not wait for a capture or an Accept of another session.
export async function rejectCapture(instance: string, raw: string, reason?: string): Promise<void> {
  const dir = captureDir(instance, raw);
  await decided(dir, "Reject", async () => reject(resolve(dir, "addition"), reason));
  annotateDecision(instance, dir, { kind: "rejected", ...(reason?.trim() && { reason: reason.trim() }) });
}
// A decision waits up to 5 s for a save of the marks of the same proposal, which ends in milliseconds.
async function decided<T>(dir: string, name: string, run: () => Promise<T>): Promise<T> {
  const file = decisionLock(dir);
  mkdirSync(dirname(file), { recursive: true });
  return withLock(file, run, 5000, name);
}
