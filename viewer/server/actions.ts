import { retryIndex } from "../../src/gateway/index-retry.js";
import { firstIndexBlock, needsIndexUpdate } from "../../src/gateway/facts/preparation.js";
import { indexBuild, indexCostOf, indexState } from "./fact-index.js";
import { Selection, hash, expand, savedInput, previous, selected, listed, preview, inspectSource, located, editPath, titleFor, sessionProgress, finalSessionReader, recordKey, type Preview as BasePreview } from "../../src/readers/capture-selection.js";
import { claudeReader, closeMarks, splitCutPath, writeCloseMark, type ClaudeCut } from "../../src/readers/claude-code/cuts.js";
import { conversationProgress, listContext, type ListContext } from "../../src/readers/claude-code/conversation.js";
import { sessionEntries, type SessionEntry } from "../../src/readers/row-cache.js";
import { existsSync, readFileSync } from "node:fs";
import { readFile, readdir, stat, writeFile, mkdir, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { z } from "zod";
import { adapters, adapterByName } from "../../src/readers/index.js";
import { projects, registration, json, type Project } from "../../src/local/registry.js";
import { starts, syncOpenSessions, type Start } from "../../src/local/open-sessions.js";
import { localTitle, queued, results, userTexts } from "../../src/local/recent.js";
import { agentName } from "../../src/local/install.js";
import type { End } from "../../src/local/events.js";
import type { Receipt } from "../../src/local/capture.js";
import { readInputs, writeInputs } from "../../src/readers/inputs.js";
import { Source } from "../../src/gateway/contracts/source.js";
import { dataDirectory, existingInstance, hasRules, NO_RULES } from "../../src/gateway/state/paths.js";
import { readSettings, sessionsBefore } from "../../src/gateway/state/settings.js";
import type { LlmProvider } from "../../src/models/provider.js";
import { editedSource } from "../../src/gateway/extraction/capture.js";
import { USER_STOP } from "../../src/gateway/extraction/trace.js";
import { lockHolder, takeLock } from "../../src/gateway/state/lock.js";
import { runPreanalyse, savedMaps, preanalysisOf } from "../../src/gateway/preanalyse/preanalyse.js";
import { inspectCapture } from "./inspection.js";
import { included, paths as handbookPaths, readSetup, type Setup } from "../../src/gateway/state/handbook.js";
import { proposalLines } from "../../src/gateway/proposal/proposal.js";
import { PROPOSAL, acceptCapture, additionLink, captureDir, captureSession, rejectCapture } from "../../src/gateway/capture-flow.js";
import { opensWhen, type AdditionLink, type AdditionReview, type CaptureControl, type CaptureLink, type CloseReply, type DeleteReply, type HandbookFile, type HandbookListing, type HandbookText, type Preview, type RecordItem, type RecordStatus, type RowItem, type SavedInput, type TextsView, type Workspace, type WorkspaceInstance } from "./contract.js";
import { context as reviewContext, Base as ReviewBase, directory as reviewDirectory } from "../../src/gateway/review/evidence.js";
import { MarkList, NO_MARKS, decisionLock, marksState, readMarks, saveMarks } from "../../src/gateway/proposal/marks.js";
import type { AcceptPreview, ClientsView, ConnectionCheck, ConnectionView, CreateReply, DisplayList, ReviewMarks } from "./contract.js";
import { explain, proposeRule, reviewPrompt } from "../../src/gateway/review/requests.js";
import { saveRule, retryRule, compare as reviewCompare } from "../../src/gateway/review/lifecycle.js";
import { gcontextTexts, handbookTexts } from "./texts.js";
import { screenApply, screenAuto, screenCheck, screenDismiss, screenDraft, screenProblemApply, screenProblemPropose, screenProblemRewrite, screenProblemUndo, screenFile, screenJob, screenPrepare, screenProjects, screenQuestionAdd, screenQuestionRemove, screenQuestionsRun, screenReadOlder, screenVersionDiff, screenVersionMap, screenVersionNew, screenVersionUse, screenView } from "./screen.js";
import { screenTestSource, screenTestAcceptFile, screenTestDecide, screenTestExpectedSet, screenTestExpectedUndo, screenTestFix, screenTestPrompt, screenTestQuoteCheck, screenTestRestore, screenTestRetire, screenTestRewrite, screenTestWorkClose, screenTestsDraft, screenTestsKeep, screenTestsSuggest } from "./screen-tests.js";
import { rulesExamples, rulesView, saveRules } from "./rules.js";
import { agentSwitches, clientsView, connectionCheck, connectionView } from "./connection.js";
import { createHandbook } from "./create.js";
import { handbookStart } from "./start.js";
import type { StartView } from "./contract.js";
import { addAgent } from "./agent-add.js";
import { handbookFiles } from "./handbook-files.js";
import { hasHome, homeChange, homeFile, homeMarks, homeStamp, homeUndo, homeView } from "./home.js";
import { filesAbout } from "./files-about.js";
import { reviewProblems } from "./session-problems.js";
import { companionsMissing, healthAuto, healthCheck, healthEstimate, healthProjects, healthRoot, healthView, sessionRead } from "./health.js";
import { healthHistory, healthMap } from "./health-context.js";
import { sessionView } from "./session-data.js";
import { hasDashboard, hasHealthTool } from "../../src/local/health-tool.js";
import { DisplayRemove, DisplaySave, listDisplays, removeDisplay, requestOf, saveDisplay } from "./displays.js";
import { createRequest } from "./request.js";
import { VisualGenerate, VisualsRead, generateVisual, listVisuals } from "./visuals.js";
import type { FolderVisuals } from "./contract.js";
import { automaticFields, pendingOf, wordsOf } from "./automatic-rows.js";
import { agentIds, setAutomatic, setChangeFiles, setCopy, setFlow } from "../../src/gateway/agents/presets.js";
import { behindFiles, changeTexts, directChanges, editPrompt, undoChange } from "../../src/gateway/edit/changes.js";
import type { Change, ChangeTexts, DirectChanges, HandbookChanges } from "./contract.js";
import { pendingRow } from "./contract.js";
import { handbookChanges, lastChange } from "./handbook-changes.js";
import { rowAgent, sendersOf, type Senders } from "./senders.js";

// The viewer works on handbooks only: a state folder of the data directory with a settings.json and a rules.md. Any
// other folder of the data directory is not listed, and its data stays as it is.
const NO_HANDBOOK = "This handbook has no settings.json. Run gcontext setup in the project folder.";
const handbookOf = (instance: string): Setup | null => (existsSync(handbookPaths(instance).setup) ? readSetup(instance) : null);
const handbookOrThrow = (instance: string): Setup => { const setup = handbookOf(instance); if (!setup) throw new Error(NO_HANDBOOK); return setup; };
function readerPaths(setup: Setup) {
  try { return included(setup); }
  catch (error) {
    const cause = error as NodeJS.ErrnoException;
    if (cause.path === resolve(setup.handbook)) throw new Error(`Cannot read the handbook folder at ${setup.handbook}. Check that the folder is available and try again.`);
    throw error;
  }
}


// A listing of one saved input, or with no input of every saved input of the instance (plans/sessions-any-rows.md, D5).
const Listing = z.object({ instance: z.string().min(1), input: z.string().min(1).optional() });
// The rows of a request: items, each with its input, or the short form of one input with path or paths (D6).
const Rows = z.object({
  instance: z.string().min(1), input: z.string().min(1).optional(),
  path: z.string().min(1).optional(), paths: z.array(z.string().min(1)).min(1).max(500).optional(),
  items: z.array(z.object({ input: z.string().min(1), path: z.string().min(1) })).min(1).max(500).optional(),
});
function rowsOf(request: z.infer<typeof Rows>): RowItem[] {
  const short = request.paths ?? (request.path ? [request.path] : undefined);
  if (request.items ? !!(short || request.input) : !short || !request.input || (request.path && request.paths)) throw new Error("Select one or more session records.");
  return request.items ?? short!.map((path) => ({ input: request.input!, path }));
}
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

// The session sources come from the reader of settings.json; their discard and delete marks live in
// capture-inputs.json of the handbook (src/readers/inputs.ts).
const inputs = readInputs;
const saveInputs = writeInputs;

// A discard mark uses the record path relative to the location (recordKey of src/readers/capture-selection.ts). A
// one-record location uses ".". The file of a row path. A claude-code/2 session row has the path <transcript>#<key>;
// its file is the transcript.
const rowFile = (input: SavedInput, path: string) => claudeReader(input.adapter) ? splitCutPath(expand(path)).file : expand(path);

// captured: a done capture of the second iteration, or a capture whose addition made a proposal (proposed, accepted, or
// rejected). failed: a capture that ended with no proposal.
function recordStatus(input: SavedInput, path: string, previous?: CaptureLink, addition?: AdditionLink): RecordStatus {
  if (previous?.status === "done") return "captured";
  if (addition && PROPOSAL.has(addition.status)) return "captured";
  if (input.discarded?.includes(recordKey(input, path))) return "discarded";
  return previous ? "failed" : "new";
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
// The records of one saved input.
// True when path is a file that was last written at a time that hidden refuses.
async function writtenBefore(path: string, hidden: (time?: string) => boolean): Promise<boolean> {
  try { const info = await stat(path); return info.isFile() && hidden(info.mtime.toISOString()); } catch { return false; }
}

// The rows of one saved input. context: the marks, close marks, and since of the listing, read once (row-cache.ts).
async function listInput(instance: string, input: SavedInput, context: ListContext, senders?: Senders): Promise<RecordItem[]> {
  // A listing reads files only: no model call, no snapshot, no write of state (plans/instance-page-2.md, D10). The row
  // cache writes only its own files under <state folder>/cache/ (src/readers/row-cache.ts).
  // Claude Code makes the record folder of a project with its first session. Until then the list is empty (F5).
  // The text folder comes with the first text (POST /text). A package inbox that someone did not make (a handbook made by
  // hand, not by New handbook) is empty too, not an error.
  if (!existsSync(input.location)) return [];
  // A session that starts before since of settings.json does not show. Its marks and its captures stay.
  const hidden = sessionsBefore(readSettings(instance));
  // claude-code/2 lists transcript files only: a session folder holds subagent transcripts and tool output.
  const found = input.layout === "record" ? [input.location] : (await readdir(input.location, { withFileTypes: true }))
    .filter((entry) => input.adapter === "package/1" ? entry.isFile() && entry.name.endsWith(".json")
      : claudeReader(input.adapter) ? entry.isFile() && entry.name.endsWith(".jsonl") : entry.isDirectory() || (entry.isFile() && /\.jsonl?$/.test(entry.name)))
    .map((entry) => resolve(input.location, entry.name));
  // A deleted record lists in no filter (plans/sessions-any-rows.md, D27).
  const files = found.filter((path) => !input.deleted?.includes(recordKey(input, path)));
  const records: RecordItem[] = [];
  // The parts of each row and its automatic capture (automatic-rows.ts): the words of the reasons and the marks that
  // wait, read once for the listing.
  const words = wordsOf(instance), pending = pendingOf(instance);
  const failed = (path: string, error: unknown): RecordItem => ({ input: input.id, path, name: basename(path), time: "",
    status: finalSessionReader(input.adapter) && !input.discarded?.includes(recordKey(input, path)) ? "failed" : recordStatus(input, path), error: message(error) });
  // Read one at a time. Large transcripts must not all occupy memory together. A claude-code/2 transcript gives one row
  // for each session in it, from one read. A claude-code/3 record that did not change since the last listing is not
  // read again: its row comes from the row cache. A claude-code/2 session closed by hand ends at its close mark.
  for (const file of files) {
    // A file last written before since holds no session that shows. Skip it without a read: a large old record can
    // take seconds to read on a small server.
    if (await writtenBefore(file, hidden)) continue;
    let entries: SessionEntry[];
    try { entries = await sessionEntries(instance, input, file, context); }
    catch (error) { records.push(failed(file, error)); continue; }
    for (const { path, error, read } of entries) {
      if (path !== file && input.deleted?.includes(recordKey(input, path))) continue;
      try {
        if (!read) throw error;
        // A deleted conversation does not list. since of settings.json applies to every session, also to an open one.
        const facts = await read(hidden);
        if (typeof facts === "string") continue;
        // A session of a final-session reader lists at once, also while it is open: its row has the state open.
        // Preanalyse and Discard take it. A capture refuses it until it is done (readable with capture, and
        // checkSessionCapture).
        const { source, progress: packageInfo, title, origin } = facts;
        const agent = senders && rowAgent(senders, input, facts);
        const last = packageInfo ? packageInfo.previous : await previous(instance, source.id, input.adapter, true);
        const addition = additionLink(last?.dir);
        records.push({
          ...(agent && { agent }), input: input.id, path, ...(origin && { origin }), ...(facts.rawRevision && { rawRevision: facts.rawRevision }), name: source.id, time: source.endedAt ?? source.startedAt ?? (await stat(rowFile(input, path))).mtime.toISOString(),
          ...(source.startedAt && { started: source.startedAt }), ...(source.endedAt && { ended: source.endedAt }),
          parts: source.parts, excluded: source.excluded,
          first: source.first,
          ...(title && { title }),
          status: packageInfo ? (facts.conversation && packageInfo.discarded || input.discarded?.includes(recordKey(input, path)) ? "discarded"
            : packageInfo.label === "problem" || last?.status === "failed" || addition?.status === "failed" ? "failed"
            : packageInfo.label === "captured" ? "captured" : facts.conversation && !last ? "new" : recordStatus(input, path, last, addition)) : recordStatus(input, path, last, addition),
          // Only the link of the last capture. The previous capture of a conversation also holds its whole record and
          // source, megabytes that the list does not use.
          ...(last && { previous: { dir: last.dir, status: last.status, ...(last.error && { error: last.error }), ...(last.stoppedAfter && { stoppedAfter: last.stoppedAfter }) } }),
          ...(addition && { addition }),
          ...(packageInfo && { state: packageInfo.state, ...(packageInfo.reason && { error: packageInfo.reason }) }),
          signals: facts.signals(),
          ...(facts.request && { request: true as const }),
          ...automaticFields(instance, rowFile(input, path), source.id, words, pending),
        });
      } catch (error) { records.push(failed(path, error)); }
    }
  }
  return records;
}

// The rows of every saved input of a handbook, newest first. An input that does not list gives one row with its error.
async function allRecords(instance: string, context?: ListContext): Promise<RecordItem[]> {
  const values = await inputs(instance);
  const listing = context ?? await listContext(instance);
  const senders = await sendersOf(instance);
  const records: RecordItem[] = [];
  for (const input of values) {
    try { adapterByName(input.adapter); records.push(...await listInput(instance, input, listing, senders)); }
    catch (error) { records.push({ input: input.id, path: input.location, name: basename(input.location), time: "", status: "new", error: message(error) }); }
  }
  return records.sort((a, b) => b.time.localeCompare(a.time) || a.name.localeCompare(b.name));
}
// A start or end without an inbox package still opens in the existing session view.
function missingRow(id: string, input: SavedInput, hidden: (time?: string) => boolean,
  start?: Start, end?: End, result?: Receipt): RecordItem | undefined {
  const file = id + ".json";
  if (!NAME.test(id) || (!end && !result && !start) || result?.probe || input.deleted?.includes(file)) return;
  const path = resolve(input.location, file);
  const time = result?.time ?? end?.time ?? start!.start;
  if (hidden(end?.start ?? start?.start ?? time)) return;
  return {
    input: input.id, path, name: id, title: localTitle(result?.title ? [result.title] : userTexts(end?.parts), end?.time ?? start?.first ?? time),
    time, started: start?.first ?? end?.start ?? start?.start, ...(start?.ended === false ? {} : { ended: time }),
    ...(result || end ? { agent: { label: agentName(result?.host ?? end!.host) } } : {}),
    status: input.discarded?.includes(file) ? "discarded" : result ? "captured" : end ? "failed" : "new",
  };
}
async function linkedEnd(instance: string, id: string): Promise<RecordItem | undefined> {
  if (!NAME.test(id) || !hasHome(instance)) return;
  const project = projects().find(p => p.name === instance);
  if (!project) return;
  const input = (await inputs(instance)).find(i => i.adapter === "package/1" && !i.text);
  if (!input) return;
  const root = registration(project.project);
  const queue = resolve(root, "queue", id + ".json"), receipt = resolve(root, "results", id + ".json");
  const end = existsSync(queue) ? json<End>(queue) : undefined;
  if (end?.background) return;
  const result = existsSync(receipt) ? json<Receipt>(receipt) : undefined;
  const start = !end && !result ? starts(project).find(s => s.id === id && !s.background) : undefined;
  return missingRow(id, input, sessionsBefore(readSettings(instance)), start, end, result);
}
// Merge the local lifecycle with the inbox row, including a start or end that has no readable package yet.
async function localRows(p: Project, rows: RecordItem[], input?: string) {
  const begun = starts(p).filter(s => !s.background), waiting = queued(p), receipts = results(p, waiting).filter(r => !r.error);
  const byStart = new Map(begun.map(s => [s.id, s]));
  const byEnd = new Map(waiting.map(e => [e.id, e]));
  const byResult = new Map(receipts.map(r => [r.id, r]));
  const ids = new Set([...byStart.keys(), ...byEnd.keys(), ...byResult.keys()]);
  const inbox = (await inputs(p.name)).find(i => i.adapter === "package/1" && !i.text);
  if (!inbox || input && input !== inbox.id) return rows;
  const existing = new Map(rows.filter(r => r.input === inbox.id).map(r => [basename(r.path, ".json"), r]));
  const hidden = sessionsBefore(readSettings(p.name));
  for (const id of ids) {
    const start = byStart.get(id), end = byEnd.get(id), receipt = byResult.get(id);
    let row = existing.get(id);
    if (!row) {
      row = missingRow(id, inbox, hidden, start, end, receipt);
      if (!row) continue;
      rows.push(row);
    }
    row.name = id;
    row.localSession = receipt?.undone ? { state: "undone" } : receipt?.change && receipt.file
      ? { state: "added", file: receipt.file, more: new Set([receipt.file, ...receipt.items.map(i => i.file)]).size - 1 }
      : receipt ? { state: "nothing" } : end?.error && (end.attempts ?? 0) >= 8 ? { state: "failed" }
      : end || start?.ended ? { state: "capturing" } : { state: "open" };
    row.state = row.localSession.state === "open" ? "open" : "done";
    if (receipt && row.status !== "discarded") row.status = "captured";
    row.started = start?.first ?? row.started ?? start?.start ?? end?.start;
    row.time = end?.parts?.findLast(part => part.at)?.at ?? start?.last ?? (row.time || receipt?.time || row.started || "");
    const title = row.title ?? row.first;
    row.title = localTitle(title === id || title === start?.session || title === end?.session || title === receipt?.session || title === "Session" ? undefined : title, row.started ?? row.time);
  }
  return rows.sort((a, b) => b.time.localeCompare(a.time) || a.name.localeCompare(b.name));
}
// The title of the session row of each capture folder: the last capture of the row and each of its parts.
const rowTitles = (rows: RecordItem[]) => new Map(rows.flatMap((row) => {
  const title = row.title || row.first || row.name;
  return [...(row.previous ? [row.previous.dir] : []), ...(row.captures ?? []).map((part) => part.dir)].map((dir): [string, string] => [dir, title]);
}));

// The capture folders of an instance: <traces>/<session>/<capture-* or rerun-*>.
async function captureFolders(instance: string): Promise<string[]> {
  const traces = existingInstance(instance).traces;
  if (!existsSync(traces)) return [];
  const folders: string[] = [];
  for (const session of await readdir(traces, { withFileTypes: true })) {
    if (!session.isDirectory()) continue;
    for (const name of await readdir(resolve(traces, session.name))) if (/^(capture|rerun)-/.test(name)) folders.push(resolve(traces, session.name, name));
  }
  return folders.sort();
}

// The app supplies only an action and its input. The registry, shared reader, and capture entry own adapter behavior.
// control: the stop of a capture and the report of the point after which the capture does not stop
// (plans/sessions-any-rows.md, D37, D38). onOutput: the text of a long action as it comes; no action uses it now.
// deps: only a proof passes it, through the run option of the route, to give the preanalysis a stub provider. The
// worker of the server never passes it.
export async function workspaceAction(action: string, body: unknown, onOutput?: (text: string) => void, control?: CaptureControl, deps?: { llm?: LlmProvider }): Promise<unknown> {
  if (action === "capture-inspection") {
    const request = ReviewBase.parse(body);
    return inspectCapture(request.instance, request.dir);
  }
  if (action === "preview" || action === "preanalyse-record") {
    const request = Selection.parse(body);
    if (!existsSync(request.path) && request.path.endsWith(".json")) {
      const row = await linkedEnd(request.instance, basename(request.path, ".json"));
      if (row && row.input === request.input && row.path === request.path) return null;
    }
  }
  if (action === "preanalyse-record") {
    const request = Selection.parse(body);
    const input = await savedInput(request.instance, request.input);
    await selected(input, request.path, await closeMarks(request.instance));
    return await preanalysisOf(request.instance, input, request.path) ?? null;
  }
  if (action === "viewer-settings") {
    const request = Listing.parse(body);
    return readSettings(request.instance);
  }
  if (action === "review-context" || action === "review-compare") {
    const request = ReviewBase.parse(body);
    return action === "review-context" ? reviewContext(request.instance, request.dir) : reviewCompare(request.instance, request.dir);
  }
  // The prompt of the next Ask why or rule proposal: the default instructions and the fixed part. Read only, no model call.
  if (action === "review-prompt") return reviewPrompt(body);
  if (action === "review-explain") return explain(body, deps?.llm);
  if (action === "review-propose") return proposeRule(body, deps?.llm);
  if (action === "review-save") return saveRule(body, control);
  if (action === "review-retry") return retryRule(body, control);
  if (action === "resolve-editor") {
    const request = z.object({ instance: z.string(), capture: z.string() }).parse(body);
    const dir = captureDir(request.instance, request.capture);
    const trace = JSON.parse(await readFile(resolve(dir, "trace.json"), "utf8"));
    const original = existsSync(resolve(dir, "source-original.json")) ? "source-original.json" : "source.json";
    const source = Source.parse(JSON.parse(await readFile(resolve(dir, original), "utf8")));
    const closes = await closeMarks(request.instance);
    for (const input of await inputs(request.instance)) {
      if (input.adapter !== trace.adapter || !existsSync(input.location)) continue;
      const candidates = input.layout === "record" ? [input.location] : (await readdir(input.location)).map((name) => resolve(input.location, name));
      for (const file of candidates) {
        try { for (const { path, selection } of await listed(input, file, closes)) if (selection && (hash(selection.source) === hash(source) || (input.adapter === "claude-code/3" && selection.source.id === source.id))) return { input: input.id, path }; }
        catch { /* Other records need not use this adapter. */ }
      }
    }
    throw new Error("The session of this capture is not in the session folder of the reader any more, so its source cannot be edited.");
  }
  if (action === "catalog") {
    // The handbooks of the data directory: the folders with a settings.json. A handbook of Start a handbook has no
    // rules.md until its agent saves the rules.
    const instances: WorkspaceInstance[] = [];
    const root = dataDirectory();
    for (const name of existsSync(root) ? (await readdir(root)).sort() : []) {
      if (!NAME.test(name) || !existsSync(resolve(root, name, "settings.json"))) continue;
      // The line of the home page: the sessions to do and the newest change. A listing that fails leaves them out.
      try {
        const item: WorkspaceInstance = { name, traces: existingInstance(name).traces, handbook: readSetup(name).handbook, inputs: await inputs(name) };
        if (hasHome(name)) item.local = true;
        try {
          const localProject = item.local ? projects().find(p => p.name === name) : undefined;
          if (item.local && !localProject) item.noProjectFolder = true;
          const project = localProject?.phase === "active" ? localProject : undefined;
          const rows = await allRecords(name);
          item.todo = (project ? await localRows(project, rows) : rows).filter(pendingRow).length;
        } catch { /* the line says nothing of the sessions */ }
        try { const last = lastChange(name); if (last) item.last = last; } catch { /* no last change */ }
        if (!hasDashboard() && item.todo === 0 && readSettings(name).start === "empty" && !agentIds(name).length) item.needsAgent = true;
        instances.push(item);
      }
      catch (error) { instances.push({ name, traces: resolve(root, name, "traces"), handbook: "", inputs: [], problem: message(error) }); }
    }
    return { adapters: Object.keys(adapters), instances, provider: process.env.GCONTEXT_MODEL_PROVIDER === "replay" ? "Recorded answers" : "Calls", home: homedir(), ...(hasDashboard() && { dashboard: true as const, missing: companionsMissing() }), ...(hasHealthTool() && { health: true as const }) } satisfies Workspace;
  }
  // The first screen of a handbook of the local version (home.ts). Reads, but home-undo: gcontext undo of the newest change.
  if (action === "home") return homeView(body);
  if (action === "home-change") return homeChange(body);
  if (action === "review-problems") return reviewProblems(body);
  if (action === "home-file") return homeFile(body);
  // The Files page: the marks of the changes in one file, and the problems and links of the files. Reads only.
  if (action === "home-marks") return homeMarks(body);
  if (action === "home-about") return filesAbout(body);
  if (action === "home-stamp") {
    const request = Listing.extend({ sync: z.boolean().optional() }).parse(body);
    if (request.sync && hasHome(request.instance)) {
      const p = projects().find(p => p.name === request.instance && p.phase === "active");
      if (p) await syncOpenSessions(p);
    }
    return homeStamp(body);
  }
  if (action === "home-undo") return homeUndo(body);
  // The Dashboard of a project (health.ts). Reads of the report that context-health saved.
  if (action === "screen") return screenView(body);
  if (action === "screen-projects") return screenProjects();
  if (action === "screen-check") return screenCheck(body);
  if (action === "screen-job") return screenJob(body);
  if (action === "screen-prepare") return screenPrepare(body);
  if (action === "screen-draft") return screenDraft(body);
  if (action === "screen-apply") return screenApply(body);
  if (action === "screen-dismiss") return screenDismiss(body);
  if (action === "screen-problem-apply") return screenProblemApply(body);
  if (action === "screen-problem-undo") return screenProblemUndo(body);
  if (action === "screen-problem-propose") return screenProblemPropose(body);
  if (action === "screen-problem-rewrite") return screenProblemRewrite(body);
  if (action === "screen-auto") return screenAuto(body);
  if (action === "screen-read-older") return screenReadOlder(body);
  if (action === "screen-file") return screenFile(body);
  if (action === "screen-questions-run") return screenQuestionsRun(body);
  if (action === "screen-question-add") return screenQuestionAdd(body);
  if (action === "screen-question-remove") return screenQuestionRemove(body);
  if (action === "screen-version-new") return screenVersionNew(body);
  if (action === "screen-version-diff") return screenVersionDiff(body);
  if (action === "screen-version-map") return screenVersionMap(body);
  if (action === "screen-version-use") return screenVersionUse(body);
  // The Tests view (screen-tests.ts). screen-tests-suggest, screen-test-rewrite and screen-test-fix are jobs with model calls.
  if (action === "screen-tests-suggest") return screenTestsSuggest(body);
  if (action === "screen-tests-draft") return screenTestsDraft(body);
  if (action === "screen-tests-keep") return screenTestsKeep(body);
  if (action === "screen-test-retire") return screenTestRetire(body);
  if (action === "screen-test-restore") return screenTestRestore(body);
  if (action === "screen-test-quote-check") return screenTestQuoteCheck(body);
  if (action === "screen-test-expected-set") return screenTestExpectedSet(body);
  if (action === "screen-test-expected-undo") return screenTestExpectedUndo(body);
  if (action === "screen-test-accept-file") return screenTestAcceptFile(body);
  if (action === "screen-test-source") return screenTestSource(body);
  if (action === "screen-test-decide") return screenTestDecide(body);
  if (action === "screen-test-rewrite") return screenTestRewrite(body);
  if (action === "screen-test-prompt") return screenTestPrompt(body);
  if (action === "screen-test-fix") return screenTestFix(body);
  if (action === "screen-test-work-close") return screenTestWorkClose(body);
  if (action === "health") return healthView(body);
  if (action === "health-projects") return healthProjects();
  if (action === "health-auto") return healthAuto(body);
  if (action === "health-map") return healthMap(body);
  if (action === "health-history") return healthHistory(body);
  if (action === "session-view") return sessionView(body);
  if (action === "health-estimate") return healthEstimate(body);
  if (action === "health-check") return healthCheck(body);
  if (action === "health-root") return healthRoot(body);
  if (action === "session-read") return sessionRead(body);
  if (action === "handbook-texts") {
    // The page This handbook: the texts of one handbook with their files (texts.ts). Read only.
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    return { entries: await handbookTexts(request.instance) } satisfies TextsView;
  }
  // The page gcontext: the texts of gcontext, the same for every handbook (texts.ts). Read only.
  if (action === "gcontext-texts") return { entries: await gcontextTexts() } satisfies TextsView;
  // Add an agent with a name on the Connection tab, for a client with actions (agent-add.ts): a write of one agent file.
  if (action === "agent-add") return addAgent(body);
  // The switch Automatic capture on the card of an agent: a
  // write of one agent file. Only an agent of a client that declares ready marks has the switch.
  if (action === "agent-automatic") {
    const request = z.object({ instance: z.string().min(1), agent: z.string().min(1), on: z.boolean() }).parse(body);
    handbookOrThrow(request.instance);
    const block = (await connectionView(request.instance)).blocks.find((item) => item.key === `agent:${request.agent}`);
    if (!block?.automatic) throw new Error("This agent has no switch Automatic capture: its client sends no ready mark.");
    if (block.flows && !block.flows.write.on) throw new Error("Write is off for this agent. Turn on Write to use this.");
    setAutomatic(request.instance, request.agent, request.on);
    return { agent: request.agent, on: request.on };
  }
  // The switch Handbook copy on the card of an agent: a write of one
  // agent file. Each agent of a client that declares copy has the switch.
  if (action === "agent-copy") {
    const request = z.object({ instance: z.string().min(1), agent: z.string().min(1), on: z.boolean() }).parse(body);
    handbookOrThrow(request.instance);
    const block = (await connectionView(request.instance)).blocks.find((item) => item.key === `agent:${request.agent}`);
    if (!block?.copy) throw new Error("This agent has no switch Handbook copy: its client keeps no copy.");
    if (block.flows && !block.flows.read.on) throw new Error("Read is off for this agent. Turn on Read to use this.");
    setCopy(request.instance, request.agent, request.on);
    return { agent: request.agent, on: request.on };
  }
  // The switch Change files on the card of an agent: a write of one agent
  // file. Each agent that reads has the switch.
  if (action === "agent-change-files") {
    const request = z.object({ instance: z.string().min(1), agent: z.string().min(1), on: z.boolean() }).parse(body);
    handbookOrThrow(request.instance);
    const block = (await connectionView(request.instance)).blocks.find((item) => item.key === `agent:${request.agent}`);
    if (!block?.changeFiles) throw new Error("This agent has no switch Change files: it does not reach the door.");
    if (block.flows && !block.flows.read.on) throw new Error("Read is off for this agent. Turn on Read to use this.");
    setChangeFiles(request.instance, request.agent, request.on);
    return { agent: request.agent, on: request.on };
  }
  // The switches Read and Write on the card of an agent: a write
  // of does in one agent file. flow read is Read, send is Write. The other switches of the agent keep their values.
  if (action === "agent-flow") {
    const request = z.object({ instance: z.string().min(1), agent: z.string().min(1), flow: z.enum(["read", "send"]), on: z.boolean() }).parse(body);
    handbookOrThrow(request.instance);
    const written = setFlow(request.instance, request.agent, request.flow, request.on);
    return { agent: request.agent, does: written.does ?? "both" };
  }
  // Ask on the Handbook tab: the words of the owner become a request row in Sessions (request.ts). No model call.
  if (action === "request-create") { handbookOrThrow(requestOf(z.object({ instance: z.string().min(1) }).passthrough(), body).instance); return createRequest(body); }
  // The Rules page, This handbook (rules.ts): rules-view and rules-examples read only. rules-save writes rules.md, with
  // the lock of the handbook and the text that the page read.
  if (action === "rules-view" || action === "rules-examples") {
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    return action === "rules-view" ? rulesView(request.instance) : rulesExamples(request.instance);
  }
  if (action === "rules-save") return saveRules(body);
  // The Connection tab (connection.ts): the blocks of the agents of one handbook, and the clients of Add an agent. clients:
  // the cards of New handbook. Read only. handbook-create: Create of New handbook (create.ts), a write.
  // connection-check: the server side of the Test of an agent, with the time of the server. It only makes the folder of
  // the sends when it is missing.
  if (action === "connection") {
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    return connectionView(request.instance) satisfies Promise<ConnectionView>;
  }
  if (action === "connection-check") {
    const request = z.object({ instance: z.string().min(1), agent: z.string().min(1) }).parse(body);
    return connectionCheck(request.instance, request.agent) satisfies Promise<ConnectionCheck>;
  }
  if (action === "clients") return clientsView() satisfies ClientsView;
  if (action === "handbook-create") return createHandbook(body) satisfies CreateReply;
  // The Start box of the Agents tab (start.ts): the prompt for the agent and the checks of the start. Read only.
  if (action === "handbook-start") return handbookStart(body) satisfies Promise<StartView>;
  if (action === "discard") {
    // Discard and restore change only the marks in the input settings. The records stay as they are. paths: every selected
    // session in one request, so the marks are one write and none is lost (plans/instance-page-2.md, D19, G4). A bad path
    // stops the whole request before the write. path: one session, as the row menu sends it. items: the rows of several
    // inputs; the marks stay keyed by the input of each row, and capture-inputs.json is still one write
    // (plans/sessions-any-rows.md, D6 and D7).
    const request = Rows.extend({ discarded: z.boolean() }).parse(body);
    const rows = rowsOf(request);
    const values = await inputs(request.instance);
    const keys = new Map<string, string[]>();
    for (const row of rows) {
      const input = values.find((item) => item.id === row.input);
      if (!input) throw new Error("This session source is not the reader of settings.json any more. Refresh the sessions.");
      keys.set(input.id, [...(keys.get(input.id) ?? []), recordKey(input, row.path)]);
    }
    if (request.discarded && rows.some((row) => !existsSync(rowFile(values.find((item) => item.id === row.input)!, row.path)))) throw new Error("This session is not in the session folder any more. Refresh the sessions.");
    const next = values.map((input): SavedInput => {
      const marked = keys.get(input.id);
      if (!marked) return input;
      const rest = (input.discarded ?? []).filter((item) => !marked.includes(item)
        && !(input.adapter === "claude-code/3" && !request.discarded && marked.some(path => item.startsWith(path + "#"))));
      return { ...input, discarded: request.discarded ? [...new Set([...rest, ...marked])].sort() : rest };
    });
    await saveInputs(request.instance, next);
    // The short form answers its one input, as before. items answers every changed input.
    const changed = next.filter((input) => keys.has(input.id));
    return request.items ? changed : changed[0]!;
  }
  if (action === "close") {
    // Close: the user closes an open claude-code/2 session by hand, so it can be captured at once. Free: no model call,
    // and no undo. The session ends where it ends now. It keeps its key, its ID, and its bytes, and it is done. Later
    // lines start a new session. The mark goes to <state folder>/closed-sessions/ (CloseMark of claude-code/cuts.ts),
    // not into capture-inputs.json, so no other row and no source edit changes. Every row is checked before the first
    // write. The rows come as items or in the short form of one input, as for discard.
    const request = Rows.parse(body);
    const rows = rowsOf(request);
    const closes = await closeMarks(request.instance);
    // A conversation of the current reader (claude-code/3) is never open: no time decides it,
    // so it needs no close.
    const open = new Map<string, { row: RowItem; cut: ClaudeCut }>();
    for (const row of rows) {
      const input = await savedInput(request.instance, row.input);
      if (!claudeReader(input.adapter)) throw new Error("Only a Claude Code session can be closed by hand.");
      const found = await selected(input, row.path, closes);
      if (!found.cut || (await sessionProgress(request.instance, input.adapter, found.record)).state !== "open") throw new Error("This session is already closed.");
      open.set(found.target, { row, cut: found.cut });
    }
    const closed: CloseReply["closed"] = [];
    for (const { row, cut } of open.values()) closed.push({ ...row, mark: await writeCloseMark(request.instance, cut) });
    return { closed } satisfies CloseReply;
  }
  if (action === "delete") {
    // Delete: free, no model call (plans/sessions-any-rows.md, D27). The record stays where it is: gcontext never
    // removes a file of another application. Its path goes into the deleted list of its saved input, so it lists in no
    // filter and cannot be restored here. A record with a capture that made a proposal is refused; the route refuses a
    // record in a capture or preanalysis job. Every row is checked first, and capture-inputs.json is one write.
    const request = Rows.parse(body);
    const rows = rowsOf(request);
    const values = await inputs(request.instance);
    // keys: the paths that go into the deleted list. dropped: every deleted path, so no discard mark of it stays.
    const keys = new Map<string, string[]>();
    const dropped = new Map<string, string[]>();
    const marked: RowItem[] = [];
    for (const row of rows) {
      const input = values.find((item) => item.id === row.input);
      if (!input) throw new Error("This session source is not the reader of settings.json any more. Refresh the sessions.");
      const key = recordKey(input, row.path);
      if (!existsSync(rowFile(input, row.path))) throw new Error("This session is not in the session folder any more. Refresh the sessions.");
      // A record that does not read has no capture to find. It can be deleted, as it can be discarded.
      const found = await selected(input, row.path, await closeMarks(request.instance)).catch(() => null);
      const last = found ? await previous(request.instance, found.source.id, input.adapter, true) : undefined;
      if (last && recordStatus(input, row.path, last, additionLink(last.dir)) === "captured") {
        throw new Error(`${basename(row.path)} has a capture with a proposal. History lists it; it cannot be deleted.`);
      }
      dropped.set(input.id, [...(dropped.get(input.id) ?? []), key]);
      keys.set(input.id, [...(keys.get(input.id) ?? []), key]);
      marked.push(row);
    }
    const next = values.map((input): SavedInput => {
      const gone = dropped.get(input.id);
      if (!gone) return input;
      const discarded = (input.discarded ?? []).filter((item) => !gone.includes(item));
      const deleted = keys.get(input.id);
      return { ...input, ...(input.discarded && { discarded }), ...(deleted && { deleted: [...new Set([...(input.deleted ?? []), ...deleted])].sort() }) };
    });
    if (JSON.stringify(next) !== JSON.stringify(values)) await saveInputs(request.instance, next);
    return { marked } satisfies DeleteReply;
  }
  if (action === "records") {
    // With an input, the records of that input. With none, the records of every saved input of the instance, in one
    // list (plans/sessions-any-rows.md, D5). An input that does not list gives one row with its error.
    const request = Listing.extend({ session: z.string().optional() }).parse(body);
    const project = hasHome(request.instance) && projects().find(p => p.name === request.instance);
    if (project && project.phase === "active") await syncOpenSessions(project);
    const context = await listContext(request.instance);
    if (request.input) {
      const input = await savedInput(request.instance, request.input);
      const rows = await listInput(request.instance, input, context, await sendersOf(request.instance));
      if (project) return localRows(project, rows, input.id);
      return rows.sort((a, b) => b.time.localeCompare(a.time) || a.name.localeCompare(b.name));
    }
    const rows = await allRecords(request.instance, context);
    if (project) return localRows(project, rows);
    if (request.session && !rows.some(row => row.name === request.session)) {
      const end = await linkedEnd(request.instance, request.session);
      if (end) return [...rows, end].sort((a, b) => b.time.localeCompare(a.time) || a.name.localeCompare(b.name));
    }
    return rows;
  }
  if (action === "readable") {
    // The route asks this before a queue or a preanalysis job starts. A record that does not read can only be
    // discarded, so a request that names one is refused whole, before any job or model call (backlog item 43, C3).
    // Reads files only. capture: the guided queue asks before a capture queue starts. An unfinished package or
    // older cut cannot be captured yet. Claude Code /3 can capture the current messages while work continues.
    // The capture action repeats the guard for each capture (checkSessionCapture).
    // The rows come as items or in the short form of one input (plans/sessions-any-rows.md, D6).
    const request = Rows.extend({ capture: z.boolean().optional() }).parse(body);
    const rows = rowsOf(request);
    // A capture queue of a handbook with no rules yet is refused whole, before its job starts (capture-flow.ts).
    if (request.capture && !hasRules(request.instance)) throw new Error(NO_RULES);
    // A capture queue waits for the first fact index too: it is refused whole, before its job starts.
    const first = request.capture ? firstIndexBlock(request.instance) : undefined;
    if (first) throw new Error(first);
    const closes = await closeMarks(request.instance);
    for (const row of rows) {
      const input = await savedInput(request.instance, row.input);
      if (input.deleted?.includes(recordKey(input, row.path))) throw new Error(`A selected session is deleted. ${basename(row.path)}`);
      let found: Awaited<ReturnType<typeof selected>>;
      try { found = await selected(input, row.path, closes); }
      catch (error) { throw new Error(`A selected session does not read. ${basename(row.path)}: ${message(error)}`); }
      if (request.capture && input.adapter !== "claude-code/3" && finalSessionReader(input.adapter) && (await sessionProgress(request.instance, input.adapter, found.record)).state === "open") {
        throw new Error(`The selected session "${titleFor(input.adapter, found.record) ?? basename(row.path)}" is still active. ${opensWhen(input.adapter)}`);
      }
    }
    return { readable: rows.length };
  }
  if (action === "row-title") {
    // The title of one session as its row shows it (the title, else its first line), for the message of an action that
    // waits for its capture (route.ts). It reads the row cache, as the listing does. No write, no model call.
    const request = Selection.parse(body);
    const input = await savedInput(request.instance, request.input);
    const entries = await sessionEntries(request.instance, input, rowFile(input, request.path), await listContext(request.instance));
    const entry = entries.find((item) => item.path === request.path) ?? entries[0];
    const facts = entry?.read ? await entry.read(() => false) : undefined;
    return { title: facts && typeof facts !== "string" ? facts.title ?? facts.source.first ?? basename(request.path) : basename(request.path) };
  }
  if (action === "preview") {
    // The preview of a session, with the addition of its last capture, so the page can say its result and refuse a
    // second capture of a session with a proposal.
    const view = await preview(body) as BasePreview;
    const addition = additionLink(view.previous?.dir);
    let indexUpdate = false, firstIndex: string | undefined;
    try { const instance = Selection.parse(body).instance; indexUpdate = needsIndexUpdate(instance); firstIndex = firstIndexBlock(instance); } catch { /* A corrupt index is reported by preparation. */ }
    return { ...view, indexUpdate, ...(firstIndex && { firstIndex }), ...(addition && { addition }) } satisfies Preview;
  }
  if (action === "map") {
    // The preanalysis of one record (Preanalyse): exactly one model call, with no correction
    // call and no retry, with the model of settings.json. The same code as gcontext preanalyse
    // (src/gateway/preanalyse/preanalyse.ts). Nothing of the handbook and no line of rules.md goes into the call. It
    // writes only its own new file under maps/, and it takes an open session.
    const request = Selection.extend({ confirmed: z.literal(true) }).parse(body);
    return runPreanalyse(request, deps);
  }
  if (action === "maps") {
    // The saved preanalyses of an input, or with no input of every saved input: the newest preanalysis of each record,
    // ready, older, failed, or pending (savedMaps of src/gateway/preanalyse/preanalyse.ts). Reads files only: no model
    // call, and no write.
    const request = Listing.parse(body);
    handbookOrThrow(request.instance);
    const targets = request.input ? [await savedInput(request.instance, request.input)] : await inputs(request.instance);
    return (await savedMaps(request.instance, targets)).map(({ attempts: _attempts, ...map }) => map);
  }
  if (action === "edit") {
    // The edit of one session writes only its own edit file, so it takes no lock of the handbook: a capture of another
    // session does not stop it. The route refuses a session in a capture that runs, and runs the small writes of one
    // handbook one after the other.
    const request = Selection.extend({ revision: z.string().min(1), texts: z.array(z.string()).min(1) }).parse(body);
    const snapshot = await inspectSource(request);
    const inspected = snapshot.view;
    if (inspected.revision !== request.revision) throw new Error("The source changed. Preview it again before saving.");
    if (request.texts.length !== inspected.original.paragraphs.length) throw new Error("Keep the same source entries.");
    const source = editedSource(inspected.original, { ...inspected.original, paragraphs: inspected.original.paragraphs.map((part, i) => ({ ...part, text: request.texts[i] })) });
    const input = await savedInput(request.instance, request.input);
    const { target, record, source: original } = await selected(input, request.path, await closeMarks(request.instance));
    const currentSource = input.adapter === "claude-code/3" ? (await conversationProgress(request.instance, record)).source : original;
    const fingerprint = hash({ input: located(input), target, record, source: currentSource });
    if (fingerprint !== snapshot.fingerprint) throw new Error("The record or the reader output changed while saving. Preview the source again before you save the edits.");
    const file = editPath(request.instance, input.id, target);
    await mkdir(dirname(file), { recursive: true });
    const temporary = file + ".next";
    await writeFile(temporary, JSON.stringify({ fingerprint, source, revision: hash([source, Date.now()]) }, null, 2));
    await rename(temporary, file);
    return preview(request);
  }
  if (action === "index-retry" || action === "queue-index-retry") {
    const request = z.object({ instance: z.string().min(1), dir: z.string().min(1), confirmed: z.literal(true) }).parse(body);
    return retryIndex(request.instance, request.dir, control, action === "queue-index-retry");
  }
  if (action === "capture") {
    // The capture of one session (src/gateway/capture-flow.ts, the same code as gcontext capture): the guard, the
    // extraction and the proposal. to: the viewer may ask the stop after the extraction; every
    // capture stops there and then makes the proposal, so it changes nothing.
    const request = Selection.extend({ revision: z.string().min(1), confirmed: z.literal(true), to: z.literal("extract").optional() }).parse(body);
    return captureSession({ instance: request.instance, input: request.input, path: request.path, revision: request.revision }, control);
  }
  if (action === "capture-outcome") {
    const request = z.object({ instance: z.string().min(1), dir: z.string().min(1) }).parse(body);
    const dir = captureDir(request.instance, request.dir);
    const retry = resolve(dir, "index-retry.json");
    if (existsSync(retry)) {
      const record = JSON.parse(await readFile(retry, "utf8"));
      if (record.next) {
        const outcome = await workspaceAction("capture-outcome", { instance: request.instance, dir: record.next }) as { dir?: string };
        return { ...outcome, dir: outcome.dir ?? record.next };
      }
    }
    const changeFile = resolve(dir, "review/change.json");
    if (existsSync(changeFile)) {
      const change = JSON.parse(await readFile(changeFile, "utf8"));
      if (change.rerun) {
        const outcome = await workspaceAction("capture-outcome", { instance: request.instance, dir: change.rerun }) as { dir?: string };
        return { ...outcome, dir: outcome.dir ?? change.rerun };
      }
      return { status: "failed", error: change.error ?? "The rule is saved. Retry this capture." };
    }
    // The same read as the session list: an old capture that failed in its extraction reads as failed, not waiting.
    const link = additionLink(dir);
    if (link) return { status: link.status, error: link.error, reason: link.stopReason };
    const trace = JSON.parse(await readFile(resolve(dir, "trace.json"), "utf8"));
    if (trace.status === "failed") return { status: "failed", error: trace.error };
    const units = JSON.parse(await readFile(resolve(dir, "units.json"), "utf8"));
    if (["done", "stopped"].includes(trace.status) && trace.stoppedAfter !== USER_STOP && Array.isArray(units.pieces) && units.pieces.length === 0) return { status: "no-change" };
    return { status: "unknown", error: "The completed capture has no readable proposal outcome." };
  }
  if (action === "addition-accept" || action === "addition-reject") {
    // The proposal of a capture: accept writes its files to the handbook, reject only marks it. The same code as
    // gcontext accept and gcontext reject (src/gateway/capture-flow.ts).
    // marks: the hash of the marks that the Accept panel showed. A capture with marks needs it: Accept refuses marks that
    // changed after the panel showed them.
    const request = z.object({ instance: z.string().min(1), dir: z.string().min(1), reason: z.string().trim().max(500).optional(), marks: z.string().min(1).optional() }).parse(body);
    if (action === "addition-reject") { await rejectCapture(request.instance, request.dir, request.reason); return { status: "rejected" }; }
    const accepted = await acceptCapture(request.instance, request.dir, request.marks ?? NO_MARKS);
    return { status: "accepted", written: accepted.written, leftOut: accepted.leftOut, ...(accepted.note && { note: accepted.note }) };
  }
  if (action === "review-marks") {
    // The marks of the review of a capture. With no marks in the request, a read. With marks, a save of the whole list
    // (review/marks.json): only an open proposal, and only when the marks did not change since base. No model call.
    const request = ReviewBase.extend({ marks: MarkList.optional(), base: z.string().min(1).optional() }).parse(body);
    const dir = reviewDirectory(request.instance, request.dir);
    if (request.marks === undefined) {
      const status = JSON.parse(readFileSync(resolve(dir, "addition", "status.json"), "utf8")) as { status: string; left_out?: unknown };
      const open = status.status === "proposed" && !existsSync(resolve(dir, "review", "change.json"));
      return { ...readMarks(dir), open } satisfies ReviewMarks;
    }
    // The save takes only the lock of the decision on this proposal (decisionLock): a capture or an Accept of another
    // session does not stop it. An Accept or a Reject of this proposal holds that lock while it decides: the save waits
    // up to 3 s, then refuses and says what runs. After the decision the proposal is not open, and saveMarks says so.
    const file = decisionLock(dir);
    await mkdir(dirname(file), { recursive: true });
    let lock: Awaited<ReturnType<typeof takeLock>>;
    try { lock = await takeLock(file, 3000); }
    catch {
      const decision = lockHolder(file)?.trace;
      throw new Error(decision === "Reject" ? "This proposal is being rejected now. The mark is not saved."
        : decision === "Rule save" ? "A rule change of this proposal is being saved. The mark is not saved."
        : "An Accept of this proposal runs. The mark is not saved, and Accept uses the marks that it read.");
    }
    try { return { ...await saveMarks(dir, request.marks, request.base), open: true } satisfies ReviewMarks; }
    finally { await lock.release(); }
  }
  if (action === "accept-preview") {
    // What Accept writes with the saved marks: each change written, trimmed, or not written, the parts left out, and the
    // warnings. The hash of the marks goes back with Accept. Read only.
    const request = ReviewBase.parse(body);
    const dir = reviewDirectory(request.instance, request.dir);
    const state = marksState(resolve(dir, "addition"));
    return { hash: state.hash, result: state.result } satisfies AcceptPreview;
  }
  if (action === "handbook-files") {
    // The files of the handbook that the gateway reads (settings.json: the included files), with their size, and for each
    // one the capture folders whose proposal to review changes it. Read only.
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    const setup = handbookOrThrow(request.instance);
    const pending = new Map<string, string[]>();
    for (const dir of await captureFolders(request.instance)) {
      const link = additionLink(dir);
      if (link?.status !== "proposed") continue;
      const changed = JSON.parse(readFileSync(resolve(dir, "addition", "status.json"), "utf8")).changed as string[];
      for (const path of changed) pending.set(path, [...(pending.get(path) ?? []), dir]);
    }
    // Each file with its size, the day of its last change, its title, its first line, and its count of sections
    // (handbook-files.ts). The files are read at the same time.
    const files: HandbookFile[] = await handbookFiles(setup.handbook, readerPaths(setup), pending);
    return { handbook: setup.handbook, files } satisfies HandbookListing;
  }
  if (action === "displays") {
    // The displays that a person added to the Handbook page, from <state folder>/displays/ (displays.ts). Read only.
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    handbookOrThrow(request.instance);
    return await listDisplays(request.instance) satisfies DisplayList;
  }
  if (action === "display-save" || action === "display-remove") {
    // A new display of the Handbook page, or the removal of one. The only write is one file under <state folder>/displays/.
    // The handbook does not change. No model call.
    if (action === "display-save") { const request = requestOf(DisplaySave, body); handbookOrThrow(request.instance); return await saveDisplay(request) satisfies DisplayList; }
    const request = requestOf(DisplayRemove, body); handbookOrThrow(request.instance); return await removeDisplay(request) satisfies DisplayList;
  }
  if (action === "folder-visuals") {
    // The saved folder visuals of the Branches display (visuals.ts). Read only: opening the handbook never calls Jev.
    const request = requestOf(VisualsRead, body); handbookOrThrow(request.instance);
    return await listVisuals(request.instance) satisfies FolderVisuals;
  }
  if (action === "folder-visual-generate") {
    // Generate visual representation on one folder: one Jev call, and one write of <state folder>/folder-visuals.json.
    // The handbook does not change. The click of the person is the yes for that one call.
    const request = requestOf(VisualGenerate, body); handbookOrThrow(request.instance);
    return await generateVisual(request) satisfies FolderVisuals;
  }
  if (action === "handbook-file") {
    // The text of one included file of the handbook. A path that the gateway does not read is refused. Read only.
    const request = z.object({ instance: z.string().min(1), path: z.string().min(1) }).parse(body);
    const setup = handbookOrThrow(request.instance);
    if (!readerPaths(setup).includes(request.path)) throw new Error("gcontext does not read this file of the handbook.");
    return { path: request.path, text: await readFile(resolve(setup.handbook, request.path), "utf8") } satisfies HandbookText;
  }
  if (action === "addition-review") {
    // The review of the proposal of a capture (src/gateway/proposal/proposal.ts): each piece with its operations, and
    // for each operation its file, the old and the new lines, and whether it applied. An add or a new_file names its
    // file; an update or a supersede names a fact id, whose file is in the fact index of the proposal (addition/facts.json),
    // else in the ledger of the instance. A piece with no operation gets the lines that its summary names. Read only.
    const request = z.object({ instance: z.string().min(1), dir: z.string().min(1) }).parse(body);
    const dir = captureDir(request.instance, request.dir);
    return { pieces: proposalLines(request.instance, resolve(dir, "addition")) } satisfies AdditionReview;
  }
  // The fact index (fact-index.ts): index-state reads files only,
  // index-cost is the dry run with no model call, index-build is the build with model calls.
  if (action === "index-state") return indexState(body);
  if (action === "index-cost") return indexCostOf(body);
  if (action === "index-build") return indexBuild(body);
  // Direct changes (src/gateway/edit/changes.ts). direct-changes and
  // direct-change-texts read files. direct-change-undo puts back the files of one change. No model call. behind: the
  // count of the files of direct changes that the fact index does not know, only while the fact index is behind. agents:
  // the agents that reach the door, each with its switch Change files, for Edit with an agent.
  if (action === "direct-changes") {
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    handbookOrThrow(request.instance);
    const files = behindFiles(request.instance);
    let late = false;
    try { late = files > 0 && needsIndexUpdate(request.instance); } catch { late = false; }
    return { prompt: editPrompt(request.instance), agents: agentSwitches(request.instance).filter((agent) => agent.changeFiles !== undefined), changes: directChanges(request.instance), behind: late ? files : 0 } satisfies DirectChanges;
  }
  // The Changes list of the Handbook tab (handbook-changes.ts): the accepted captures and the direct changes, newest
  // first, with the title of the session row of each capture. Read only.
  if (action === "handbook-changes") {
    const request = z.object({ instance: z.string().min(1) }).parse(body);
    handbookOrThrow(request.instance);
    let titles = new Map<string, string>();
    try { titles = rowTitles(await allRecords(request.instance)); } catch { /* the trace titles */ }
    return { rows: handbookChanges(request.instance, titles) } satisfies HandbookChanges;
  }
  if (action === "direct-change-texts" || action === "direct-change-undo") {
    const request = z.object({ instance: z.string().min(1), id: z.string().min(1) }).parse(body);
    handbookOrThrow(request.instance);
    if (action === "direct-change-texts") return changeTexts(request.instance, request.id) satisfies ChangeTexts;
    return await undoChange(request.instance, request.id) satisfies Change;
  }
  throw new Error("Unknown workspace action.");
}
