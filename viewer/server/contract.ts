import type { CaptureLink, Preview as BasePreview } from "../../src/readers/capture-selection.js";
import type { ModelExecution, ModelRecord } from "../../src/models/records.js";
import type { ToolCall } from "../../src/models/types.js";
export type InspectorCall = {
  id: string; label: string; provider: string | null; model: string | null; started: string | null;
  state: string; durationMs: number | null; input: string | null; system: string | null;
  inputKind: "exact" | "parts" | "missing"; answer: string | null; answerKind?: "raw" | "processed"; error: string | null; details: unknown;
  execution?: ModelExecution;
  toolsUsed?: ToolCall[];
};
export function recordedModelCall(record: ModelRecord, label = record.label): InspectorCall {
  const init = record.provider === "claude" && record.reply?.events?.find((event): event is { type: "system"; subtype: "init"; cwd: string; tools?: unknown } => {
    const info = event as { type?: unknown; subtype?: unknown; cwd?: unknown } | null;
    return info?.type === "system" && info.subtype === "init" && typeof info.cwd === "string";
  });
  const execution: ModelExecution | undefined = record.execution ?? (init ? {
    command: "claude -p", cwd: init.cwd,
    tools: Array.isArray(init.tools) && init.tools.every(tool => typeof tool === "string") ? init.tools : null,
  } : undefined);
  return {
    id: record.id, label, provider: record.provider, model: record.reply?.model ?? record.request.model,
    started: record.started, state: record.state, durationMs: record.durationMs ?? null,
    input: record.request.prompt, system: record.request.system ?? null, inputKind: "exact",
    execution, toolsUsed: record.reply?.tools, answer: record.reply?.answer ?? null, error: record.error ?? null, details: record,
  };
}
// trace: the address of the trace of the capture in Phoenix, only when the server has GCONTEXT_PHOENIX_URL
// (src/gateway/phoenix.ts).
export type CaptureInspection = {
  calls: InspectorCall[]; preanalyse: import("../../src/gateway/preanalyse/contract.js").RecordMap | null; preanalyseSaved: boolean; trace?: string;
};
export type { CaptureLink } from "../../src/readers/capture-selection.js";

// A session source of a handbook, from the reader of settings.json (src/readers/inputs.ts). discarded holds record paths
// relative to the location. The mark hides a record. It never changes the record. deleted holds the paths, in the same
// form, of the deleted records: they show in no filter. project: the working folder of a Claude Code project, whose
// location is its Claude record folder.
export type { SavedInput } from "../../src/readers/inputs.js";
import type { SavedInput } from "../../src/readers/inputs.js";
// The state of the addition of the last capture of a session: the status of <capture>/addition/status.json (waiting,
// running, proposed, accepted, rejected, failed) and the count of the files it changes.
// nothing: a request with no related line in the fact index ended with no model call: "Nothing to change".
export type AdditionLink = { status: string; changed: number; error?: string; nothing?: true; stopReason?: string };
// The preview of a session, with the addition of its last capture when the capture has one.
// firstIndex: the refusal of a capture while the handbook has no finished first fact index.
// A capture with it stops before any model call.
export type Preview = BasePreview & { addition?: AdditionLink; indexUpdate?: boolean; firstIndex?: string };
// The fact index of a handbook for the viewer (index-state, read only): ready is true when the first build finished, or
// when the handbook has no content file with information (its first capture makes the empty index with no call).
// build: the newest build folder with a progress file, its progress (status.json) and, once it ended, its report
// (build.json). The report has a result for each file read: its facts, no facts, or failed with the reason.
// byFile: each file of the fact index with its count of current facts, by path. updated: the last update of the fact
// index (updated.json of its folder, else the newest build that ended): when, by a build or by a capture, and its calls.
// updatedBy: for an update by a capture, the capture folder and its title.
export type IndexState = {
  ready: boolean; firstBuild: "done" | "open" | "none"; facts: number; files: number; contentFiles: number; information: boolean;
  byFile: { file: string; facts: number }[]; updated?: import("../../src/gateway/facts/build.js").IndexUpdate; updatedBy?: { dir: string; title: string };
  build?: { dir: string; status: import("../../src/gateway/facts/build.js").BuildStatus; report?: IndexReport };
};
export type IndexReport = {
  status: "done" | "failed"; error?: string; calls: number; seconds: number; input_tokens: number; output_tokens: number;
  results: Record<string, import("../../src/gateway/facts/build.js").FileResult>; failed: { file: string; reason: string }[];
};
// The cost of the next build, from the dry run: no model call (index-cost).
export type IndexCost = import("../../src/gateway/facts/build.js").Cost;
// A handbook: handbook is the folder of the handbook (settings.json, src/gateway/state/settings.ts). inputs: its session
// sources, from the reader of settings.json.
// todo: the count of the sessions to do (pendingRow), and last: the newest change of the handbook (an accepted capture or a
// direct change, handbook-changes.ts), for the line of the home page. Absent on a handbook with a problem.
// local: a handbook of the local version on this machine. It has the first screen (home.ts). Never on gcontext serve.
export type WorkspaceInstance = { name: string; traces: string; handbook: string; inputs: SavedInput[]; problem?: string; todo?: number; last?: { time: string; who: ChangeWho }; local?: true; noProjectFolder?: true; needsAgent?: true };
// The first screen of a handbook of the local version (home.ts). path: the handbook folder with ~. git: it is in a git
// work tree and not ignored. running: a capture runs. changes: the newest ones, older: the count of the others. quiet: the
// sessions that kept nothing, after the change with the ID after ("": before every change). waits: the proposals that
// wait, in a handbook that reviews. marks: what the newest change made and changed, by path (a folder ends with "/").
// stamp: the state that the events name (events.ts). problem: the files do not read.
export type HomeFile = { path: string; added: number; removed: number; state: "new" | "changed" | "removed"; to?: string };
// undo: gcontext undo takes this one back. reason, again: of a failed session. dir: its capture folder.
export type HomeChange = { id: string; kind: "session" | "remembered" | "direct" | "failed"; title: string; time: string; files: HomeFile[]; undone?: string; undo?: true; reason?: string; again?: string; dir?: string; receipt?: string };
export type HomeQuietResult = { receipt: string; title: string; time: string };
export type HomeView = {
  sessionQueued?: boolean;
  retryReason?: string;
  projectPhase?: "organizing" | "connecting" | "active" | "off";
  name: string; traces: string; handbook: string; path: string; home: string; git: boolean; running: boolean; reader: string;
  files: HandbookFile[]; marks: Record<string, "new" | "changed">; changes: HomeChange[]; older: number;
  quiet: Array<{ after: string; time: string; sessions: number; results?: HomeQuietResult[] }>; waits: number; waitingCapture?: string; secretWait?: true; stamp: string; problem?: string;
  // dashboard: a local viewer, so the top bar has the tabs Dashboard, Context map, and History, and the Dashboard is the
  // first destination (the local Context Health app). health: context-health is on this machine too, so these pages have numbers.
  dashboard?: true; health?: true;
};
// One file of a change: its text, the lines that the change added (1 is the first line), and a word when the text is the
// saved one: Undone, Removed, or Removed later.
export type HomeText = { path: string; text: string; added: number[]; word?: string };
// The Files page (home-marks): the text of a file now, and for each change the lines of it that the change added.
export type HomeMarks = { path: string; text: string; marks: Array<{ id: string; added: number[] }> };
// adapters: the readers of the reader list.
// home: the home folder of the server, so the page can write a path with ~.
// dashboard: a local viewer, so the list is the list of projects and a project opens on its Dashboard. health:
// context-health is on this machine too, so the rows have a score. missing: the companion tools of a local viewer that
// are not on this machine (viewer/server/health.ts, companionsMissing).
export type Workspace = { adapters: string[]; instances: WorkspaceInstance[]; provider: string; home?: string; dashboard?: true; health?: true; missing?: Companion[] };
// The two companion tools of a local viewer. context-health gives the numbers of the Dashboard, the Context map, and
// History. show-context gives the page of one session. Each installs with npm install -g and needs Node.js 22 or later.
export type Companion = "context-health" | "show-context";
// The two texts pages (viewer/server/texts.ts): This handbook (handbook-texts) and gcontext (gcontext-texts). A group is
// one step of the process. step is its short name. One entry is one text with its file. path is absolute, or empty for a
// part of rules.md whose parent shows the path. parent puts a supporting text under its main entry.
export type TextGroup = { id: string; title: string; order: number; decides: string; step: string };
export type TextEntry = {
  id: string; title: string; path: string; readBy: string; reaches: string; text: string; kind: "markdown" | "code" | "json";
  group: TextGroup; parent?: string; missing?: boolean; note?: string;
};
export type TextsView = { entries: TextEntry[] };
// The Rules page, This handbook (viewer/server/rules.ts). rules-view: the text of rules.md
// and its path, the parts that the page shows, the message of the parser when it refuses the text (then parts is null),
// the lines of gcontext, the number of folders of the root guide (null when it does not read), and the versions, the
// current one first. last: the folder of the newest capture that read rules, for Last call of How it works (Phase 3),
// or null. The field is not called error: the route takes an answer with an error field as a failure.
export type { RulesParts } from "../../src/gateway/state/rules-text.js";
import type { RulesParts } from "../../src/gateway/state/rules-text.js";
import type { Line } from "../../src/gateway/contracts/unit.js";
// One version of rules.md: a text of before/rules.md of the captures, or the current text when no capture used it.
// date: the time of its first capture, or the time of the file for a version with no capture. changes: what changed
// since the version before, in words.
export type RulesVersion = { date: string; captures: number; current: boolean; changes: string[] };
// agents: the agents of the handbook with their switches, so the flow says who is captured how (agentSwitches of
// connection.ts).
// none: the handbook has no rules.md yet (Start a handbook): text is empty, and parts and parseError are null.
export type RulesView = { path: string; text: string; parts: RulesParts | null; parseError: string | null; none?: true; recovery?: { copy: string | null }; gcontext: Line[]; folders: number | null; versions: RulesVersion[]; last: string | null; lastExtraction?: { dir: string; call: string } | null; lastProposal?: { dir: string; call: string } | null; lastPreanalyse?: { dir: string; call: string } | null; lastIndex?: { dir: string; call: string } | null; agents: AgentSwitches[] };
// The switches of one agent: label, the name that a person sees; client, the name of its client; sends, the agent sends
// sessions. automatic: the switch Automatic capture, only for an agent of a client with ready marks that sends.
// changeFiles: the switch Change files, only for an agent that reaches the door.
export type AgentSwitches = { id: string; label: string; client: string; sends: boolean; automatic?: boolean; changeFiles?: boolean };
// rules-examples: for each line ID that the rules of a capture had, the count of its items and its last 3 texts, newest
// first. captures: the number of captures with units.json. A line with no entry had no capture yet: the page says new.
export type LineExamples = { count: number; last: string[] };
export type RulesExamples = { captures: number; lines: Record<string, LineExamples> };
// captured: the last capture made a proposal (proposed, accepted, or rejected). failed: it failed, in the extraction or in
// the addition. error: the error of trace.json or of the addition.
export type RecordStatus = "new" | "captured" | "failed" | "discarded";
// input: the ID of the saved input of the record. The discard marks, the preanalysis files, the preview, and the capture
// are keyed by it (plans/sessions-any-rows.md, D5).
// started, ended: the times of the source. parts: the count of entries. excluded: the count of excluded origins.
// first: the first line of the first entry, cut to 140 characters. A record with a read error has none of them.
// title: the title of the adapter (plans/session-title.md), else absent. The row shows the title, else first.
// origin: for a Claude Code row, the folders other than the project folder, then the branches.
// addition: the addition of the last capture, when the capture has one.
// request: the session is a request of the owner (Ask on the Handbook tab). The row shows the mark Request.
// signals: the free work signals of the session (src/readers/claude-code/signals.ts), counted at each listing with no
// model call. A reader with no detector gives available false: the row says unavailable, never zero.
// state: the state of a session of a final-session reader (package/1, claude-code/2). An open session lists at once.
// Preanalyse and Discard take it, but it cannot be captured until it is done (opensWhen).
// captures: the parts of the conversation, one for each capture that took messages, oldest first: when it ran, its
// result word, and for an automatic capture its words, for
// example "automatic, the conversation ended". automatic: the last automatic capture of the session failed or was
// refused, with its message; it shows on the row until the next mark tries again. waiting: a ready mark of the session
// waits or runs now. reason and agent of an automatic part: the words of its reason alone, for example "after 100 new
// messages", and the agent whose mark started it. The dock and the History menu of a part show them.
export type CapturePart = { dir: string; time: string; result: string; automatic?: string; reason?: string; agent?: string };
// agent: who sent the session: the agent whose records folder holds it, or the agent named in its package. id and
// client: when an agent file of the handbook has this label. A request has the label "you". No agent: a local handbook
// with no agent file.
export type SessionAgent = { id?: string; label: string; client?: string };
export type RecordItem = {
  localSession?: { state: "open" | "capturing" | "added" | "nothing" | "undone" | "failed"; file?: string; more?: number };
  agent?: SessionAgent;
  input: string; path: string; name: string; time: string; started?: string; ended?: string; parts?: number; excluded?: number; first?: string;
  title?: string; origin?: string; rawRevision?: string; status: RecordStatus; error?: string; previous?: CaptureLink; addition?: AdditionLink;
  state?: "open" | "done"; signals?: SessionSignals; request?: true;
  captures?: CapturePart[]; automatic?: { error: string; words: string; at: string }; waiting?: true;
};
// The answer of request-create (Ask on the Handbook tab, viewer/server/request.ts): the new request row and the
// revision of its preview, for the capture action.
export type RequestReply = { session: string; input: string; path: string; revision: string };
// Direct changes (src/gateway/edit/changes.ts): the answer of direct-changes (the edit prompt, the agents that reach
// the door with their switch Change files, the history newest first, and the count of the files that the fact index does not know yet, 0
// when the Handbook tab shows no line), the texts of direct-change-texts, and the record after direct-change-undo.
export type { Change, ChangeRow } from "../../src/gateway/edit/changes.js";
// One row of the Changes list of the Handbook tab (viewer/server/handbook-changes.ts,
// viewer review item 2): an accepted capture or a direct change, newest first. who:
// you accepted, gcontext accepted an automatic capture, you asked (an accepted request), or an agent wrote directly.
// files: each file with its added and removed lines; a move has from and to and no counts. session: the capture folder
// and the title of its session row. change: the direct change, with its Undo. An accepted capture has no Undo.
export type ChangeWho = "you" | "automatic" | "asked" | "direct";
export type ChangedFile = { path: string; added: number; removed: number; to?: string };
export type HandbookChange = { key: string; time: string; who: ChangeWho; agent?: string; files: ChangedFile[]; session?: { dir: string; title: string }; change?: import("../../src/gateway/edit/changes.js").ChangeRow };
export type HandbookChanges = { rows: HandbookChange[] };
export type DirectChanges = { prompt: string; agents: AgentSwitches[]; changes: import("../../src/gateway/edit/changes.js").ChangeRow[]; behind: number };
export type ChangeTexts = { before: string | null; after: string | null };
// One row of a request: the record path and its saved input. A selection can mix the rows of several inputs (D6).
export type RowItem = { input: string; path: string };
// A session to do: not discarded, and new, failed, or with a proposal that waits or runs. The home page counts it on the
// server, and the Sessions tab in the page.
export const pendingRow = (row: Pick<RecordItem, "status" | "addition" | "localSession">) =>
  row.localSession ? row.localSession.state === "failed" : row.status !== "discarded" && (row.status === "new" || row.status === "failed" || ["proposed", "running", "waiting"].includes(row.addition?.status ?? ""));
// When the capture of an open session opens. The row of an open session says it on hover of its word open, and the
// server says it when it refuses the capture. Only the old cut reader claude-code/2 ends a session 30 minutes after its
// last message (QUIET_MS of src/readers/claude-code/cuts.ts), or when the user closes it (the action close). A
// conversation of claude-code/3 is never open. The other readers
// get the general words.
export const opensWhen = (adapter?: string) => adapter === "claude-code/2" ? "Capture opens 30 minutes after the last message, or when you close the session." : "Capture opens when the session ends.";
// Old queue paths can name a /2 cut. They reserve the same row as the full conversation.
// The text of a failed action for the page. A failed check of the body (a zod error) gives the message of its first
// issue, a plain sentence, and never the list of issues as JSON.
export function failureText(error: unknown): string {
  const issues = (error as { issues?: Array<{ message?: unknown }> } | null)?.issues;
  if (error instanceof Error && Array.isArray(issues)) return typeof issues[0]?.message === "string" && issues[0].message ? issues[0].message : "The request is not valid.";
  return error instanceof Error ? error.message : String(error);
}
export const sessionRowKey = (input: unknown, path: unknown) => JSON.stringify([input,
  typeof path === "string" ? path.replace(/(\.jsonl)#\d{8}T\d{6}Z$/, "$1") : path]);
// The one stop of a capture from the viewer: after the extraction (D22). On the handbook path every capture stops
// after the extraction, and the server then makes the proposal.
export type CaptureStop = "extract";
// stopped: the user stopped the capture (plans/sessions-any-rows.md, D37). dir is absent when the stop came before the
// capture folder opened.
export type CaptureReply = { dir?: string; error?: string; stopped?: boolean };
// One record of a capture queue. The queue captures the records in this order. input: the saved input of the record,
// so the queue after a reload still knows it. to: the stop of the capture, absent for the full capture.
// stopped: the user stopped its capture. not started: a record that waited when the user stopped the queue (D37).
export type QueueItem = { input: string; path: string; name: string; state: "waiting" | "running" | "done" | "failed" | "stopped" | "not started"; to?: CaptureStop; dir?: string; error?: string; previousDir?: string; prepared?: boolean; outcome?: "proposed" | "accepted" | "rejected" | "no-change" | "failed" | "stopped" | "skipped" };
export type GuidedState = { schema: 1; instance: string; revision: number; cursor: number; phase: "running" | "review" | "ready" | "paused" | "blocked" | "done"; paused: boolean; error?: string; interrupted?: boolean };
// The preanalysis of a session (src/gateway/preanalyse/). It replaced the
// session map of map/1 on 2026-10-31, which had replaced the yes-or-no Check the same day. The map/1 files stay in
// <state folder>/maps/v1/ and the old check answers in <state folder>/checks/, as they are; nothing reads them now.
export type { MapAnswer, MapRevisions, RecordMap, SavedMap } from "../../src/gateway/preanalyse/contract.js";
export type { SessionSignals, WorkSignals, NoSignals, SignalCount, FileCount } from "../../src/readers/claude-code/signals.js";
import type { SessionSignals } from "../../src/readers/claude-code/signals.js";
// One record of a preanalysis job. The job preanalyses the records in this order, one call each. started: the time
// its preanalysis started.
export type MapJobItem = { input: string; path: string; state: "waiting" | "running" | "done" | "failed"; started?: string; error?: string };
// A capture job: stopping is true after a stop request (D37). storing is true while the server makes the proposal: the
// extraction ended, and the addition calls run. Stop is off then (D38). state stopped: the user stopped it.
export type Job = {
  id: string; state: "running" | "done" | "failed" | "stopped"; result?: CaptureReply; queue?: QueueItem[]; maps?: MapJobItem[];
  stopping?: boolean; storing?: boolean; guided?: GuidedState;
};
// The control of one capture action: the stop of the user (an abort with the reason "user") and the report of the
// point after which the capture does not stop (src/gateway/capture-flow.ts).
export type CaptureControl = { signal: AbortSignal; onStorage: () => void | Promise<void> };
// The reply of a delete (plans/sessions-any-rows.md, D27). marked: the rows, each now in the deleted list of its saved
// input. No file is removed.
export type DeleteReply = { marked: RowItem[] };
// The reply of a close: each closed row with the file of its close mark in <state folder>/closed-sessions/.
export type CloseReply = { closed: Array<RowItem & { mark: string }> };
// One file of the handbook, as the Handbook mode lists it: its path under the handbook folder, its size in bytes, the
// day of its last change (YYYY-MM-DD, local time of the server), its first "# " heading or "", the first text line under
// that heading or "" (at most 200 characters), the count of its "## " headings, and the capture folders whose proposal
// to review changes it. Every display of the Handbook page gets this list.
export type HandbookFile = { path: string; size: number; date: string; title: string; lead: string; sections: number; pending: string[] };
export type HandbookListing = { handbook: string; files: HandbookFile[] };
export type HandbookText = { path: string; text: string };
// A display of the Handbook page that a person added: its id (made by the server, safe as a file name), its name, its
// code (one React component named Display, in JSX), and when it was saved. It lives in <state folder>/displays/<id>.json.
export type SavedDisplay = { id: string; name: string; code: string; created: string };
// The reply of displays, display-save, and display-remove: the displays of the handbook, oldest first. saved: the new one.
export type DisplayList = { displays: SavedDisplay[]; saved?: SavedDisplay };
// The visual of one folder of the Branches display (viewer/server/visuals.ts):
// only the own part of the folder. slot: base for a top folder, a1 for a subfolder, a2 for a sub-subfolder. part: an id
// of the catalogue (viewer/server/visual-catalogue.ts), box or none when a selection rule applied. options: the top 3 of
// Jev with their probabilities. note: the selection rule that changed the pick, or "". textHash: the hash of the folder
// text that Jev read. catalogue: the catalogue version. usage: the Jev usage as the API gave it.
export type FolderVisual = { path: string; depth: number; slot: "base" | "a1" | "a2"; part: string; options: Array<{ id: string; p: number }>; note: string;
  time: string; milliseconds: number; usage: unknown; textHash: string; textChars: number; catalogue: number };
// The reply of folder-visuals and folder-visual-generate: every saved visual of the handbook, by folder path. saved: the
// path that this generate saved.
export type FolderVisuals = { visuals: Record<string, FolderVisual>; saved?: string };
// The review of the proposal of a capture (src/gateway/proposal/proposal.ts): for each piece, its operations with the
// file each one changes, the old and the new lines, the line before an add, and whether it applied. An update or a
// supersede names a fact id; the server finds its file in the ledger of the proposal. A piece with no operation has the
// lines of the handbook that its summary names by fact id (existing).
export type { FactLine } from "../../src/gateway/proposal/proposal.js";
import type { OperationLines, PieceLines } from "../../src/gateway/proposal/proposal.js";
export type ReviewOperation = OperationLines;
export type ReviewPiece = PieceLines;
export type AdditionReview = { pieces: ReviewPiece[] };

// The marks of the review of a capture (review-marks, src/gateway/proposal/marks.ts): the list, the hash of their file
// ("none" with no marks), and open: false after the decision, when the marks are read only.
import type { Mark, MarksResult } from "../../src/gateway/proposal/changes.js";
export type { Mark, MarksResult, LeftOut, Warning, ChangeResult } from "../../src/gateway/proposal/changes.js";
export type ReviewMarks = { marks: Mark[]; hash: string; open: boolean };
// The Accept panel (accept-preview): what Accept writes with the saved marks, and the hash of those marks.
export type AcceptPreview = { hash: string; result: MarksResult };
export type { BlockRef, ReviewSelection, ReviewPassage, ReviewRule, RuleTarget, ReviewExplanation, ReviewProposal, RuleChange, ReviewContext, ReviewComparison, ReviewPrompt } from "../../src/gateway/review-contract.js";

// The Connection tab and New handbook (viewer/server/connection.ts, viewer/server/create.ts). A client of the catalogue
// (clients/<id>/client.json of the repo, src/gateway/agents/clients.ts). A client file that does not fit is left out with its reason.
export type { Client } from "../../src/gateway/agents/clients.js";
import type { Client, ClientAction } from "../../src/gateway/agents/clients.js";
export type ClientLeftOut = { file: string; reason: string };
// When the server saw a call: from the log of the server (with the count of the calls), or from the time of a file
// before the first logged call: the agent file for the register, the newest record, text, or package for the send.
export type SeenTime = { last: string; count?: number; from: "log" | "file" };
// One call of a block: the method, the address with <name> and the agent filled (a waiting block keeps <agent>), what it
// does, and when the server last saw it. No seen: waiting. test, testCommand, help: the texts of the Test of an agent,
// from the client file, only in an agent block. <server> stays when the server has no GCONTEXT_CONNECT_ADDRESS.
export type ConnectionCall = { method: string; address: string; does: string; kind: string; seen?: SeenTime; test?: string; testCommand?: string; help?: string };
// The server side of the Test of an agent (connection-check): the time of the server at the start of the test, and the
// three checks. A failed check has a plain reason, and detail holds the message of the system.
export type ConnectionCheck = { now: string; checks: Array<{ check: "handbook" | "agent" | "sends"; ok: boolean; reason?: string; detail?: string }> };
// One block of the Connection tab, in the template of a client. agent: a registered agent. waiting: a client that the
// person picked at New handbook, with no agent yet; it has the command to copy. unregistered: the package inbox of a
// handbook with no agent. local: a local Claude Code handbook with no agent file; newest is the time of its newest
// record. where: the project folder of a Claude Code agent or of a local handbook.
// actions: the actions of the client of an agent, with <name> and <agent> filled in copy, paste, and info, drawn as
// numbered steps. The page asks the info address of an action, and shows its answer as one line under the step.
// evidence: the handbook has evidence in its settings, so a paste action cannot send.
// steps: for an agent of a client that declares public, the steps of the client with <name>, <agent>, and <public>
// filled (<public> only when the server has GCONTEXT_PUBLIC_ADDRESS): the page registers such an agent, so its steps
// come after the register.
// whereLine: the where sentence of the client file with its blanks filled, for the card of an agent; none when a blank
// stays. rows: the Read and the Write row of the card of an agent.
// No read: the agent does not read the handbook. No write: it does not send to it.
export type BlockAction = ClientAction;
// One row of the card of an agent: text and via of the client file with the blanks filled, kind: the call that proves
// the row, seen: when the server last saw that call, and the test texts of that call.
export type ConnectionRow = { text: string; via: string; kind: string; seen?: SeenTime; test?: string; testCommand?: string; help?: string };
// One flow of the card of an agent, Read or Write, with its switch:
// on, the row of the flow when it is on (also while it is off, so a flip shows it at once), and off, the texts of the
// client file for the off row (off of read or write in client.json). No off: the card shows the core line.
export type ConnectionFlow = { on: boolean; row?: ConnectionRow; off?: { text: string; more?: string } };
// flows: the switches Read and Write of an agent block. rows stays the rows of the flows that are on, for the Test.
// automatic: the switch Automatic capture of an agent of a client that declares ready: on, and the words of each reason
// of the client (ready of its client file). It needs Write. No automatic: the card shows no switch.
// copy: the switch Handbook copy of an agent of a client that declares copy.
// It needs Read. No copy: the card shows no switch.
// changeFiles: the switch Change files of an agent that reaches the door /mcp/<name>/<agent> when it reads.
// It needs Read. No changeFiles: the card shows no switch.
// id: the agent ID, when the label differs: the card shows it as a quiet second name. byCommand: the command of the
// client set the agent up (gcontext connect), not its steps, so How it was set up shows the command.
export type ConnectionBlock = {
  key: string; state: "agent" | "waiting" | "unregistered" | "local"; title: string; id?: string; byCommand?: boolean; client: Pick<Client, "id" | "name" | "sentences" | "by" | "mark" | "off">;
  where?: string; calls: ConnectionCall[]; registered?: SeenTime; newest?: string; command?: string; actions?: BlockAction[]; evidence?: boolean;
  steps?: NonNullable<Client["steps"]>; whereLine?: string; rows?: { read?: ConnectionRow; write?: ConnectionRow };
  flows?: { read: ConnectionFlow; write: ConnectionFlow };
  automatic?: { on: boolean; reasons: string[] };
  copy?: { on: boolean };
  changeFiles?: { on: boolean };
};
// address: GCONTEXT_CONNECT_ADDRESS of the server, else null: the page puts its own address in the commands. serve: the
// page runs on gcontext serve, which has the addresses of the agents. lines: a plain line for each agent file that does
// not read, and for each picked client that is not in the catalogue. clients: the clients of Add an agent, with <name>
// filled in their calls and their command. public: GCONTEXT_PUBLIC_ADDRESS of the server, the address of the public
// listener on the internet, for the blank <public>; null with no such value.
export type ConnectionView = {
  name: string; address: string | null; public: string | null; serve: boolean; blocks: ConnectionBlock[]; lines: Array<{ text: string; detail?: string }>;
  clients: Client[]; left: ClientLeftOut[];
};
// The cards of New handbook: the clients to pick, and the client files that are left out.
export type ClientsView = { clients: Client[]; left: ClientLeftOut[] };
// The answer of Add an agent with a name (agent-add.ts).
export type { AgentAddReply } from "./agent-add.js";
// The answer of Create: the new handbook, its traces folder (the key of the page), and the files of its handbook folder.
export type CreateReply = { name: string; traces: string; handbook: string; files: string[] };
// The Start box of the Agents tab (start.ts): the prompt for the agent with every blank filled, and the checks of the
// start in their order. prompt null and no check: the handbook was not made by Start a handbook.
export type StartCheck = { label: string; done: boolean };
export type StartView = { prompt: string | null; checks: StartCheck[]; kickoffHint?: string; firstContentStep?: { traces: string; proposals: number; capture?: string } };
// The answer of Remove handbook, DELETE /handbooks/<name> (src/gateway/server/handbook-remove.ts).
export type { HandbookRemoveReply } from "../../src/gateway/server/handbook-remove.js";

// The Dashboard of a project (viewer/server/health.ts, viewer/src/dashboard.tsx): how well the agent finds what it
// needs, from the report that context-health saved for the folder of the project. No model call reads it.
// state: tool-missing (context-health is not on this machine), none (no report yet), no-data (a report with no analyzed
// session), thin (too few needs for a score), not-proven (context-health holds the score back), score.
// at: when the report was written. analysed: the sessions in the score. parts: the recorded needs by the way the agent
// got them. A need is one file or one fact that a piece of work needed. files: what the report counts with no
// analysis. recent: the sessions that are open now and the sessions of the report, newest first.
export type HealthGrade = "served" | "slow" | "searched" | "missed";
export type HealthItem = { kind: "file" | "fact"; label: string; count: string; text: string };
// more: the items past the first five. rest: up to 45 of them, for More.
export type HealthQuestion = { key: string; title: string; answer: string; items: HealthItem[]; more: number; rest?: HealthItem[] };
// needs: the recorded needs that the change covers. text: the edit as the report words it, for the page: a long list of
// files ends with "and N more". copy: the same edit with every file named, for the agent. stale: a change of the saved
// report that may no longer fit: a file that it names is gone, or one of them changed after the report.
export type HealthFix = { id: string; title: string; why: string; text: string; copy: string; path?: string; needs?: number; stale?: "gone" | "changed" };
export type HealthNumber = { value: string; text: string };
// One session of the project: the ID of the agent, the title, the start, and what the agent read. open: it is open now.
// scored: the session is in the score (context-health analyzed it, and it is one of the newest that the score reads).
// fresh: a session of the folder of the project that the report does not have yet (newer than the report).
export type HealthSession = { id: string; title: string; start: string; reads: number; readTokens: number; open?: true; scored?: true; fresh?: true };
// What the files alone decide, with no analysis: the counts of the context map of context-health. A free check of the
// files compares a new count with the one of the saved report.
export type HealthFiles = { count: number; tokens: number; start: number; startTokens: number; unreachable: number; broken: number };
// The price of past runs of the project, as Claude Code reported it to context-health, in dollars: the lowest and the
// highest for the analysis of one session (from runs: the analyzed sessions with a price), and the checks of the last
// run in all. null: fewer than 3 sessions with a price, so the page gives no size.
export type HealthPrice = { low: number; high: number; checks: number; runs: number };
export type HealthView = {
  key: string; name: string; path: string; handbook: string | null;
  // The update by itself: on, off, or not chosen yet (null). last: when the last run by itself began.
  auto: { on: boolean | null; last: string | null };
  state: "tool-missing" | "none" | "no-data" | "thin" | "not-proven" | "score";
  // With tool-missing: the companion tools that are not on this machine, for the sentence that installs them.
  missing?: Companion[];
  score: number | null; label: "good" | "mixed" | "poor" | null;
  // sessions: the sessions of the project in the report. reports: the reports that the history of the project holds.
  at: string | null; analysed: number; sessions: number; reports: number;
  needs: number; parts: Array<{ grade: HealthGrade; count: number }>;
  // smaller: the changes past the first ten, which the report keeps apart.
  // stale: the changes of fixes that may no longer fit the files (see HealthFix).
  questions: HealthQuestion[]; fixes: HealthFix[]; fixTotal: number; smaller: HealthFix[]; stale: number;
  // limit: the newest sessions that the score reads (a setting of context-health, 20 by default). Only sessions with
  // two or more messages from the person count. analysed is the number of them in the score now.
  limit: number; price: HealthPrice | null;
  // needed: the context files that an analyzed session needed (null with no analyzed session). start: the files that
  // load at the start of a session.
  files: HealthFiles & { needed: number | null };
  numbers: HealthNumber[];
  recent: HealthSession[];
};
// The address of the page of show-context for one session (a local page that show-context serves).
export type SessionRead = { url: string };
// The run of an analysis that the route keeps for a project: none, running with its words, or how the last one ended.
export type HealthRun = { state: "none" | "running" | "done" | "failed" | "stopped"; calls?: boolean; sessions?: number; error?: string };
// What an analysis of the project would run now: the sessions that wait, and the model calls at least, with the model.
// others: with no price of past runs of this project, the lowest and the highest price of one session on the other
// projects of this Mac (from their reports), and how many projects tell it.
// ids: the sessions that an analysis reads now. skipped: up to 30 other sessions that it leaves out, newest first, each
// with its reason (one-message, over-limit, too-long, not-a-person, no-message, fix-session), and skippedTotal all of
// them. An older context-health gives none of the three.
export type HealthSkip = { id: string; reason: string };
// cost: the price in dollars of the run that Start makes now, from the lowest to the highest that it can cost, with the
// follow-up calls in both ends (health.ts, costOf). basis: own (past runs of this project), others (other projects of
// this Mac), none (no price known: low and high are null). projects: how many other projects tell it (basis others).
// runCost: the same for one run by itself, after one ended session. firstRunSessions: the sessions that wait now. When
// the update by itself is turned on while they wait, its first run analyzes all of them, at the price of cost.
export type HealthCost = { low: number | null; high: number | null; basis: "own" | "others" | "none"; projects?: number };
export type HealthEstimate = { sessions: number; total: number; model: string; others?: { low: number; high: number; projects: number } | null; ids?: string[]; skipped?: HealthSkip[]; skippedTotal?: number;
  cost?: HealthCost; runCost?: HealthCost & { firstRunSessions: number } };
// The mark of one session by the estimate: waits (an analysis reads it now), the reason why an analysis leaves it out
// (a reason of HealthSkip), or null when the estimate does not name it (or there is none). The row of the Dashboard and
// the head of the page of a session (session-data.ts) both take it from here, so they say the same.
export type AnalysisMark = { waits: true } | { reason: string } | null;
export function analysisMark(id: string, estimate: Pick<HealthEstimate, "ids" | "skipped"> | null | undefined): AnalysisMark {
  if (estimate?.ids?.includes(id)) return { waits: true };
  const reason = estimate?.skipped?.find((item) => item.id === id)?.reason;
  return reason ? { reason } : null;
}
// A free check of the files (health-check): the counts of the files now, by context-health with no model call and no
// save, and the counts of the saved report (null: no report). The score and the report stay as they are.
// fresh: with a context-health that knows --read-only, the changes that fit the files now (no file that they name is
// gone), the saved changes that went away, and how many fresh changes were left out because they name a file that is gone.
// kept: the ids in the saved report of the changes that still fit. added: the changes that fit and that the saved
// report did not have. A saved change that does not fit is in gone, so the report had kept + gone changes. Both are
// missing when the tool does not say which saved change each one is.
// unchecked: the saved changes that rest on a session that the check could not read again (readOnly.droppedSessions of
// context-health): they are neither done nor still open for sure. counts: the finished numbers of the count line, with
// had === done + fit + unchecked, and had the number of changes of the saved report (list and smaller). Only when the
// tool says which saved change each one is.
export type HealthCounts = { had: number; done: number; fit: number; added: number; unchecked: number };
export type HealthCheck = { at: string; now: HealthFiles; was: HealthFiles | null; fresh?: { fixes: HealthFix[]; smaller: HealthFix[]; gone: HealthFix[]; unfit: number; kept?: string[]; added?: number;
  unchecked?: HealthFix[]; counts?: HealthCounts } };
// The score of a project for a row of the home page. No score: the report shows none, or there is no report.
// fixes: the suggested changes of the report. waits: the sessions that are not analyzed yet, as the report counted them.
export type HealthScore = { score: number | null; scoreEstimate?: number; label: string | null; at: string | null; fixes: number; waits: number };
// One row of the home page for a project that has a report and no handbook on this machine.
export type HealthProject = { key: string; name: string; path: string } & HealthScore;
// The project of a handbook of the local version, for its row of the home page and its top bar: the report folder, and
// the name and the path of the folder of the project.
export type HealthHandbook = { key: string; project: string; path: string } & HealthScore;
