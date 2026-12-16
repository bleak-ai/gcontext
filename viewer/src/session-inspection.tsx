import { useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Archive, ArrowLeftRight, ArrowRight, Ban, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clock, FileText, History, ListChecks, Lock, Maximize2, MessageCircleQuestion, MessageSquare, Minus, Pencil, PencilOff, RefreshCw, RotateCcw, ScanText, Square, SquareTerminal, TextCursor, TriangleAlert, X } from "lucide-react";
import type { AdditionReview, CaptureInspection, CapturePart, InspectorCall, Job, Preview, RecordItem, ReviewContext, RuleChange, SessionAgent, WorkspaceInstance } from "../server/contract.ts";
import { commandFold } from "./command-tags.ts";
import { opensWhen } from "../server/contract.ts";
import type { RecordMap } from "../../src/gateway/preanalyse/contract.ts";
import type { Settings } from "../../src/gateway/state/settings.ts";
import type { Source } from "../../src/gateway/contracts/source.ts";
import type { InstanceState } from "./capture-progress.ts";
import { browserReader } from "./browser-reader.ts";
import { go, routeHash } from "./common.tsx";
import { USER_STOP, loadCapture, loadSession, resultWords, withReview, type AdditionView, type CaptureView, type Quote, type SessionSummary } from "./loader.ts";
import { answerJson, workspace } from "./workspace.tsx";
import { useInspectionData } from "./inspection-data.ts";
import { CallInspector, CopyText, preanalyseCalls } from "./call-inspector.tsx";
import { ChangeFocusContext, HandbookReview, RerunRow, ReviewDockContext, handbookReviewFiles, reviewChanges, useChangeFocus, type WhyKind } from "./handbook-review.tsx";
import { useAsked } from "./review-loop.tsx";
import { MarksProvider } from "./review-marks.tsx";
import { ProposalDecision } from "./capture-page.tsx";
import { ReadState, sessionTitle } from "./inspection-workspace.tsx";
import { FirstIndexGate } from "./fact-index.tsx";
import { NOT_ENDED, clockTime, fullTime, reportTime } from "./page-kit.tsx";
import { ReviewProblemsTab, problemsCount, useReviewProblems } from "./review-problems.tsx";

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const openCapture = (instance: WorkspaceInstance, dir: string) => go({ screen: "capture", instance: instance.traces, dir, piece: null, step: null });

// ---------- the shell: steps, pane modes, widths, and keys ----------

// The step of a session in the viewer. new: no proposal yet. capturing: a capture runs. review: a proposal waits for
// Accept or Reject. locked: the decision is saved. failed: the capture stopped with an error. discarded: the user
// discarded the session.
export type Phase = "new" | "capturing" | "review" | "locked" | "failed" | "discarded";
export type PaneName = "source" | "why" | "proposal" | "calls";
// focus: the main pane, wide. side: a column that you can resize. rail: a 52 px strip that opens on click. hidden: not shown.
export type PaneMode = "focus" | "side" | "rail" | "hidden";
export type Outcome = { word: string; kind: "accepted" | "rejected" | "nochange" };
// The next session to do, for the Next button of a locked review.
export type NextSession = { title: string; open: () => void } | null;
type PaneModes = Record<PaneName, PaneMode>;

export const PANE_ORDER: PaneName[] = ["source", "why", "proposal", "calls"];
const PROPOSAL_LEADS: PaneModes = { source: "side", why: "hidden", proposal: "focus", calls: "rail" };
const SOURCE_LEADS: PaneModes = { source: "focus", why: "hidden", proposal: "rail", calls: "rail" };
// Which pane leads in each step. New and Discarded: the source leads. Capturing, Review, Locked, and Failed: the
// proposal leads.
export const PANE_MODES: Record<Phase, PaneModes> = {
  new: SOURCE_LEADS, discarded: SOURCE_LEADS,
  capturing: PROPOSAL_LEADS, review: PROPOSAL_LEADS, locked: PROPOSAL_LEADS, failed: PROPOSAL_LEADS,
};
// The Why column opens next to the main pane. The source becomes a strip.
const WHY_MODES: Partial<PaneModes> = { source: "rail", why: "side" };
export const paneModes = (phase: Phase, why: boolean, override: Partial<PaneModes> = {}): PaneModes => ({ ...PANE_MODES[phase], ...(why ? WHY_MODES : {}), ...override });
// The review at half a screen (the viewer review, 2026-11-15, item 9): under about 1000 px the page shows one pane, the
// main pane, and the other panes as strips. Only the Why column stays a column next to it. A click on a strip makes
// that pane the main pane.
export const NARROW = "(max-width: 1000px)";
export const onePane = (modes: PaneModes, narrow: boolean): PaneModes => narrow
  ? Object.fromEntries(PANE_ORDER.map(name => [name, modes[name] === "side" && name !== "why" ? "rail" : modes[name]])) as PaneModes : modes;
export function useNarrow(): boolean {
  const query = () => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(NARROW) : null;
  const [narrow, setNarrow] = useState(() => !!query()?.matches);
  useEffect(() => {
    const list = query(); if (!list) return;
    const update = () => setNarrow(list.matches);
    update(); list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);
  return narrow;
}

export const PANE_MIN = 300, PANE_MAX = 640;
// The proposal is a side pane only where the source leads (New, Discarded), at its right. 540 px gives it the
// width of the right column of a captured session at 1440 px, as in the prototype.
export const PANE_DEFAULT: Record<PaneName, number> = { source: 380, why: 440, proposal: 540, calls: 380 };
const PANES_KEY = "gcontext.viewer.panes";
export const clampPaneWidth = (value: number) => Math.round(Math.min(PANE_MAX, Math.max(PANE_MIN, value)));
// The saved widths of the side columns. A value that is not a number gives the default. A number is kept between 300 and 640 px.
export function paneWidthsFrom(raw: string | null): Record<PaneName, number> {
  const widths = { ...PANE_DEFAULT };
  try {
    const saved = JSON.parse(raw ?? "null") as Record<string, unknown> | null;
    for (const name of PANE_ORDER) { const value = saved?.[name]; if (typeof value === "number" && Number.isFinite(value)) widths[name] = clampPaneWidth(value); }
  } catch { /* A broken value gives the default widths. */ }
  return widths;
}
const readStorage = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const writeStorage = (key: string, value: string) => { try { window.localStorage.setItem(key, value); } catch { /* Keep the value for this page only when storage is not available. */ } };

// One key press, without the DOM. field: the focus is in a text field. dialog: a dialog is open. why: the focus is in
// the Why column. handled: another control used the key.
export type KeyInput = { key: string; repeat?: boolean; meta?: boolean; ctrl?: boolean; alt?: boolean; shift?: boolean; field?: boolean; dialog?: boolean; why?: boolean; handled?: boolean };
export type KeyAction = "accept" | "reject" | "next-change" | "previous-change" | "next-session" | "previous-session" | "toggle-sessions" | "close-why" | "send-prompt";
// The keys of the viewer. No key starts a capture or a Preanalyse: a model call needs a click. No key acts while the
// focus is in a field. The one exception: Cmd+Enter or Ctrl+Enter in a field of the Why column sends the form of that field.
export function shellKey(input: KeyInput, state: { phase: Phase | null; rejecting?: boolean; whyOpen?: boolean }): KeyAction | null {
  if (input.handled || input.dialog) return null;
  if (input.field) return input.why && input.key === "Enter" && (input.meta || input.ctrl) && !input.alt && !input.repeat ? "send-prompt" : null;
  if (input.meta || input.ctrl || input.alt || input.repeat) return null;
  // In the Why column, a letter does not decide the proposal or switch the session. Only Esc acts there.
  if (input.why) return input.key === "Escape" && state.whyOpen ? "close-why" : null;
  if (input.key === "Escape") return state.whyOpen ? "close-why" : null;
  if (input.key === "[") return "toggle-sessions";
  if (input.shift) return null;
  const key = input.key.toLowerCase();
  if (state.phase === "review" && !state.rejecting && key === "a") return "accept";
  if (state.phase === "review" && !state.rejecting && key === "r") return "reject";
  // N and P walk the changes of an open review. A locked review has no stepper.
  if (state.phase === "review" && key === "n") return "next-change";
  if (state.phase === "review" && key === "p") return "previous-change";
  if (key === "j") return "next-session";
  if (key === "k") return "previous-session";
  return null;
}
export function keyInput(event: KeyboardEvent): KeyInput {
  const target = event.target instanceof Element ? event.target : null;
  return {
    key: event.key, repeat: event.repeat, meta: event.metaKey, ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, handled: event.defaultPrevented,
    field: !!target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])"),
    dialog: !!document.querySelector("[role='dialog']"), why: !!target?.closest("[data-why-pane]"),
  };
}

// The step of a session page: capturing while its capture runs. Else discarded for a discarded session, failed for a
// session whose last capture failed, and new for the rest.
export const sessionPhase = (job: Job | null, lockHere: boolean, row?: Pick<RecordItem, "status" | "previous" | "addition"> | null): Phase =>
  (job?.state === "running" && !job.maps) || lockHere ? "capturing"
    : row?.status === "discarded" ? "discarded"
    : row?.status === "failed" && (!!row.previous || !!row.addition) ? "failed" : "new";
// The error texts of the last capture of a failed session, as the session row and the preview hold them.
export function sessionFailure(row: RecordItem, preview: Preview | null): string[] {
  const stopped = [preview?.previous, row.previous].some(link => link?.stoppedAfter === USER_STOP) ? "The user stopped the capture." : null;
  return [...new Set([preview?.addition?.error, preview?.previous?.error, row.addition?.error, row.previous?.error, stopped].filter((text): text is string => !!text?.trim()))];
}
// The error texts of a failed capture: the capture, its proposal, the failed step, the failed stage, the changes that
// did not apply, and a rule change that waits for a rerun.
export function captureFailure(capture: CaptureView, context?: ReviewContext | null): string[] {
  const step = capture.stages.flatMap(stage => stage.steps).find(item => item.status === "failed");
  const stage = capture.stages.find(item => item.status === "failed");
  const stopped = capture.stoppedAfter === USER_STOP ? "The user stopped the capture." : null;
  return [...new Set([capture.error, capture.addition?.error, step?.error, stage?.line?.text, ...(capture.addition?.errors ?? []), context?.pending?.error, stopped].filter((text): text is string => !!text?.trim()))];
}
// The head of a failed capture: the stage that stopped.
export const failureTitle = (capture: CaptureView | null) => {
  const stage = capture?.stages.find(item => item.status === "failed")?.id ?? (capture?.addition?.status === "failed" ? "addition" : null);
  return stage === "extraction" ? "The extraction stopped." : stage === "addition" ? "The proposal stopped." : "The capture stopped.";
};
// One reason as one short line with no JSON. A capture before 2026-11-11 wrote the JSON of the operation, cut to 200
// characters, then ": " and the reason; the line keeps the reason after it, else the text before the JSON.
export function plainReason(text: string): string {
  let line = text;
  const at = line.indexOf("{");
  if (at >= 0) {
    const json = line.slice(at), end = json.indexOf("}: ");
    line = end >= 0 && end < 200 ? json.slice(end + 3) : json.slice(200, 202) === ": " ? json.slice(202) : line.slice(0, at);
  }
  line = line.split("\n")[0]!;
  line = (line.includes("{") ? line.slice(0, line.indexOf("{")) : line).trim().replace(/:$/, "");
  return line || "A proposed change could not be applied.";
}
// The changes of a proposal that could not be written: the operations that did not apply, and the errors of the
// proposal that name no such operation. An operation of two pieces is in the review of both: it counts once.
// count: the changes. reasons: one short line each, each text once. lost: the pieces with operations of which none applied.
export function unwritten(addition: AdditionView | null | undefined, review: AdditionReview | null): { count: number; reasons: string[]; lost: number } {
  if (!addition) return { count: 0, reasons: [], lost: 0 };
  const refused = new Map<string, string>();
  for (const piece of review?.pieces ?? []) for (const operation of piece.operations) {
    if (!operation.applied) refused.set(JSON.stringify([operation.op, operation.file, operation.id, operation.text]), operation.error ?? "");
  }
  // An error of the proposal starts with the labels of its pieces: "<label>, <label>: <reason>".
  const ids = new Set(addition.pieces.map(piece => piece.id));
  const withoutLabels = (error: string) => {
    const head = /^([^:{]+): /.exec(error);
    return head && head[1]!.split(", ").every(label => ids.has(label)) ? error.slice(head[0].length) : error;
  };
  const errors = addition.errors.filter(error => ![...refused.values()].some(reason => !!reason && error.endsWith(reason))).map(withoutLabels);
  const reasons = [...new Set([...refused.values(), ...errors].map(plainReason))];
  const lost = review?.pieces.filter(piece => piece.operations.length > 0 && piece.operations.every(operation => !operation.applied)).length ?? 0;
  return { count: refused.size + errors.length, reasons, lost };
}
// The step of a capture page.
export function capturePhase(capture: CaptureView, running: boolean): Phase {
  if (running) return "capturing";
  const status = capture.addition?.status;
  // A capture saved before 2026-11-08 kept its proposal at waiting after a failed extraction. Its trace.json says failed.
  const traceFailed = capture.status === "failed" || (!capture.addition && !!capture.error);
  if (status === "failed" || (traceFailed && (!status || status === "waiting" || status === "running"))) return "failed";
  if (status === "running" || status === "waiting") return "capturing";
  if (status === "proposed") return "review";
  return "locked";
}
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// The time of a dock line: the clock today, else the day and the clock. null for no time.
export const clockOf = clockTime;

// ---------- the parts of a conversation ----------

// The parts of a conversation: each capture that took messages
// is one part, oldest first, from the row of the session (viewer/server/automatic-rows.ts). The capture page says
// "part 2 of 3" and its History menu lists the parts with who captured each one and why.
const sameDir = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
export const partOf = (row: RecordItem | null | undefined, dir: string) => row?.captures?.find(part => sameDir(part.dir, dir)) ?? null;
// The place of the capture dir among the parts of its conversation. null for a conversation of one part.
export function partPlace(row: RecordItem | null | undefined, dir: string): { at: number; of: number } | null {
  const parts = row?.captures ?? [];
  const at = parts.findIndex(part => sameDir(part.dir, dir)) + 1;
  return parts.length > 1 && at > 0 ? { at, of: parts.length } : null;
}
// The decision line of a locked part in the dock (the viewer review, 2026-11-15, item 1): who accepted, when, and for an
// automatic part why and for which agent. A part that gcontext accepted says "Accepted by gcontext"; an Accept of the
// page says "Accepted by you". Other outcomes keep their word.
export function decidedLine(outcome: Outcome, part: CapturePart | null, at: string | null | undefined): { title: string; detail: string | null; time: boolean } {
  const time = clockOf(at);
  if (outcome.kind !== "accepted" || outcome.word !== "Accepted") return { title: outcome.word, detail: null, time: true };
  const by = part?.automatic ? "Accepted by gcontext" : "Accepted by you";
  return { title: time ? `${by}, ${time}` : by, detail: part?.automatic ? `Automatic: ${part.reason ?? part.automatic.replace(/^automatic, /, "")}.${part.agent ? ` Agent: ${part.agent}.` : ""}` : null, time: false };
}
// The line of one part in the History menu: automatic and why, or by hand, then the result.
export const partWords = (part: CapturePart) => `${part.automatic ? `Automatic: ${part.reason ?? part.automatic.replace(/^automatic, /, "")}` : "By hand"}. ${capitalize(part.result)}.`;

// The outcome of a locked capture: the word on the last step and in the dock.
export function captureOutcome(capture: CaptureView): Outcome {
  const status = capture.addition?.status;
  if (status === "accepted") return { word: "Accepted", kind: "accepted" };
  if (status === "rejected") return { word: "Rejected", kind: "rejected" };
  if (status === "no-change") return { word: capture.addition?.nothing ? "Nothing to change" : "No change", kind: "nochange" };
  if (status === "superseded") return { word: "Previous proposal", kind: "nochange" };
  return { word: capitalize(resultWords({ ...capture, pieces: capture.discards ? capture.pieces.length : null }).word), kind: "nochange" };
}

// ---------- the session page ----------

type SourceEdit = { revision: string; texts: string[]; parts: Source["paragraphs"] };
export type SessionActions = { reload: () => void; capture: () => void; preanalyse: () => void; discard: () => void; stop: () => void; saveEdit: (edit: SourceEdit) => void; openCapture: (dir: string) => void };

// The capture job of a request of Ask (the Handbook tab), by row, until the session page of the row takes it. The page
// then shows the progress and opens the proposal at the end, as after its own Capture.
const handedJobs = new Map<string, { job: Job; started: number }>();
export function handOverJob(row: { input: string; path: string }, job: Job) { handedJobs.set(jobKey(row), { job, started: Date.now() }); }
const jobKey = (row: { input: string; path: string }) => `${row.input}:${row.path}`;

export function SessionInspection({ row, instance, settings, version, refresh, running = null, next = null }: { row: RecordItem; instance: WorkspaceInstance; settings: Settings | null; version: number; refresh: () => void; running?: InstanceState | null; next?: NextSession }) {
  const request = { instance: instance.name, input: row.input, path: row.path };
  // The page reads the handed job at its start, and removes it after its first render, so a later visit does not take it.
  const [handed] = useState(() => handedJobs.get(jobKey(row)) ?? null);
  useEffect(() => { handedJobs.delete(jobKey(row)); }, []);
  const [local, setLocal] = useState(0), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [job, setJob] = useState<Job | null>(handed?.job ?? null), [jobStarted, setJobStarted] = useState<number | null>(handed?.started ?? null);
  const reload = () => { setLocal(value => value + 1); refresh(); };
  const state = useInspectionData(`session:${row.input}:${row.path}`, `${version}:${local}`, async () => {
    const [preview, mapResult] = await Promise.all([workspace<Preview>("preview", request), workspace<RecordMap | null>("preanalyse-record", request).then(map => ({ map, error: null as string | null })).catch(error => ({ map: null, error: errorText(error) }))]);
    return { preview, map: mapResult.map, mapError: mapResult.error };
  });
  const [edit, setEdit] = useState<SourceEdit | null>(null);
  const run = async (label: string, action: () => Promise<void>) => { if (busy) return; setBusy(label); setError(null); try { await action(); } catch (problem) { setError(errorText(problem)); } finally { setBusy(null); } };
  useEffect(() => {
    if (!job || job.state !== "running") return;
    let active = true;
    const timer = window.setInterval(() => {
      fetch(`/workspace/jobs/${encodeURIComponent(job.id)}`).then(response => answerJson<Job>(response, "Cannot read progress.")).then(value => {
        if (!active) return;
        setJob(value);
        if (value.state !== "running") {
          reload();
          if (value.result?.dir) openCapture(instance, value.result.dir);
          const failed = value.maps?.find(item => item.error)?.error;
          if (value.result?.error || failed) setError(value.result?.error ?? failed ?? null);
        } else setLocal(value => value + 1);
      }).catch(problem => { if (active) setError(errorText(problem)); });
    }, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [job?.id, job?.state]);
  const preview = state.data?.preview ?? null;
  const actions: SessionActions = {
    reload,
    capture: () => void run("Starting capture...", async () => { if (!preview) return; setJob(await workspace<Job>("capture", { ...request, revision: preview.revision, confirmed: true })); setJobStarted(Date.now()); }),
    preanalyse: () => void run("Starting Preanalyse...", async () => { setJob(await workspace<Job>("map", { instance: instance.name, items: [{ input: row.input, path: row.path }], confirmed: true })); }),
    // After a Discard the next session to do opens, so the discarded row leaves the To do list at once. Restore stays.
    discard: () => void run("Saving...", async () => {
      const discarding = row.status !== "discarded";
      await workspace("discard", { ...request, discarded: discarding });
      reload();
      if (discarding && next) next.open();
    }),
    stop: () => void run("Stopping...", async () => { const value = await workspace<Job>("stop", { instance: instance.name }); if (job && value?.id === job.id) setJob(value); }),
    saveEdit: value => void run("Saving source...", async () => { await workspace("edit", { ...request, revision: value.revision, texts: value.texts }); setEdit(null); reload(); }),
    openCapture: dir => openCapture(instance, dir),
  };
  return <SessionScreen row={row} instance={instance} settings={settings} preview={preview} map={state.data?.map ?? null} mapError={state.data?.mapError ?? null} loading={!state.data && state.loading} readError={state.error}
    job={job} jobStarted={jobStarted} running={running} busy={busy} error={error} edit={edit} onEdit={setEdit} actions={actions} next={next} />;
}

// The session page without its data reads, so that the proof can render it from saved data.
// The line of the dock of a local handbook where the person decides on a session.
export const DECIDE = "Capture reads this session and uses your handbook rules to propose changes for review. Discard leaves the session out.";
export function SessionScreen({ row, instance, settings, preview, map, mapError, loading, readError, job, jobStarted, running, busy, error, edit, onEdit, actions }: {
  row: RecordItem; instance: WorkspaceInstance; settings: Settings | null; preview: Preview | null; map: RecordMap | null; mapError: string | null; loading: boolean; readError: string | null;
  job: Job | null; jobStarted: number | null; running: InstanceState | null; busy: string | null; error: string | null; edit: SourceEdit | null; onEdit: (edit: SourceEdit | null) => void; actions: SessionActions; next?: NextSession;
}) {
  const lockHere = running?.state === "running" && running.session === row.name ? running : null;
  const phase = sessionPhase(job, !!lockHere, row);
  const working = !!busy || job?.state === "running";
  // A session of a final-session reader cannot be captured before it ends. claude-code/3 captures the messages so far.
  const waiting = preview?.packageState === "open" && preview.adapter !== "claude-code/3";
  const decided = ["accepted", "proposed"].includes(preview?.addition?.status ?? "");
  // The handbook has no finished first fact index (preview.firstIndex): the screen shows only the build, no Capture.
  const gate = !!preview?.firstIndex && phase !== "capturing";
  const note = waiting ? "The session is still open. Capture waits for its end." : edit ? "Save or cancel the source edit first." : null;
  // The last automatic capture of the session failed or was refused: the dock says it, with the reason and the message
  // of the server, and Capture stays for a capture by hand.
  const autoFailed = row.automatic && phase === "new" ? <span className="dock-state" data-automatic-failed=""><span className="done-mark" data-outcome="rejected" aria-hidden="true"><X size={17} /></span>
    <span className="dock-stack"><strong>{`Automatic capture failed${clockOf(row.automatic.at) ? `, ${clockOf(row.automatic.at)}` : ""}`}</strong>
      <small title={row.automatic.error}>{`Automatic: ${row.automatic.words}. ${row.automatic.error} You can capture it by hand.`}</small></span></span> : null;
  const status = busy ?? (job?.state === "running" && job.maps ? "Preanalyse is running." : null);
  // The reason next to a Capture that is off. The tooltip says when the capture opens.
  const noteSpan = note && <span className="dock-note" data-dock-note="" title={waiting ? opensWhen(preview?.adapter) : undefined}>{waiting && <Clock size={16} aria-hidden="true" />}{note}</span>;
  // On a local handbook, explain what Capture and Discard do where the person chooses between them.
  const explain = instance.local && preview && !note && !decided && !autoFailed && !gate ? <span className="dock-note dock-explain" data-dock-explain="">{DECIDE}</span> : null;
  const discard = <button type="button" className="dock-button dock-ghost" disabled={working || !!edit || !preview} onClick={actions.discard}><Archive size={17} aria-hidden="true" />Discard</button>;
  const dock = gate ? <div className="dock-row" data-dock="first-index">{discard}<DockStatus status={status} error={error} /><span className="inspect-spacer" /></div>
    : phase === "capturing"
    ? <CapturingDock since={jobStarted ?? (lockHere?.startedAt ? Date.parse(lockHere.startedAt) : null)} onStop={job?.storing ? undefined : actions.stop} stopOff={!!job?.stopping || !!busy} stopNote={job?.storing ? "Making the proposal. The capture cannot stop now." : job?.stopping ? "Stopping after the current model call." : null} error={error} />
    : phase === "discarded" ? <div className="dock-row" data-dock="discarded">
      <span className="dock-state"><span className="done-mark" data-outcome="nochange" aria-hidden="true"><Ban size={17} /></span><strong className="dock-quiet">Discarded</strong></span>
      <DockStatus status={status} error={error} />
      <span className="inspect-spacer" />
      <button type="button" className="dock-button dock-outline" data-restore="" disabled={working || !!edit || !preview} onClick={actions.discard}><RotateCcw size={16} aria-hidden="true" />Restore</button>
    </div>
    : phase === "failed" ? <div className="dock-row" data-dock="failed">
      <span className="dock-state"><span className="done-mark" data-outcome="rejected" aria-hidden="true"><X size={17} /></span><strong>Failed</strong></span>
      <DockStatus status={status} error={error} />
      <span className="inspect-spacer" />
      {discard}
      {noteSpan}
      <button type="button" className="dock-button dock-primary dock-large" data-retry disabled={working || !preview || waiting || !!edit} onClick={actions.capture}><RefreshCw size={16} aria-hidden="true" />Retry capture</button>
    </div>
    : <div className="dock-row" data-dock={autoFailed ? "automatic-failed" : undefined}>
      {autoFailed}
      {discard}
      <DockStatus status={status} error={error} />
      <span className="inspect-spacer" />
      {noteSpan}{explain}
      {decided && preview?.previous
        ? <button type="button" className="dock-button dock-primary dock-large" onClick={() => actions.openCapture(preview.previous!.dir)}>Open capture<ArrowRight size={17} aria-hidden="true" /></button>
        : <button type="button" className="dock-button dock-primary dock-large" data-capture disabled={working || !preview || waiting || !!edit || decided} onClick={actions.capture}>Capture<ArrowRight size={17} aria-hidden="true" /></button>}
    </div>;
  return <InspectionLayout title={sessionTitle(row)} session={row.name} instance={instance} phase={phase} calls={preanalyseCalls(map)}
    meta={<SessionMeta time={row.started ?? row.time} messages={preview?.source.paragraphs.length ?? row.parts} reader={preview?.adapter} agent={row.agent} traces={instance.traces} last={openSince(row)} local={instance.local} />}
    actions={<>{preview?.previous && !decided && <button type="button" onClick={() => actions.openCapture(preview.previous!.dir)}>Open previous capture</button>}<a href={routeHash({ screen: "instance", instance: instance.traces, mode: "history" })}><History size={15} aria-hidden="true" />Capture history</a></>}
    sourceCount={preview?.source.paragraphs.length}
    sourceTools={preview && <button type="button" className="inspect-icon" disabled={working} title={edit ? "Cancel edit" : "Edit source"} aria-label={edit ? "Cancel edit" : "Edit source"} onClick={() => onEdit(edit ? null : { revision: preview.revision, texts: preview.source.paragraphs.map(part => part.text), parts: preview.source.paragraphs })}>{edit ? <PencilOff size={16} /> : <Pencil size={16} />}</button>}
    source={inspect => <><ReadState loading={loading} error={readError} retry={actions.reload} />{preview && <>
      <SourceDetails source={preview.source} reader={preview.adapter} settings={settings} path={row.path} edited={preview.edited} agent={row.agent} />
      {mapError && <ReadState error={`Preanalyse could not load: ${mapError}`} retry={actions.reload} />}
      <PreanalyseSection local={!!instance.local} map={map} run={actions.preanalyse} disabled={working || !!edit} inspect={inspect} running={job?.state === "running" && !!job.maps} />
      {preview.source.context?.length ? <details className="earlier-context"><summary>Earlier context</summary><Messages parts={preview.source.context} /></details> : null}
      {edit ? <div className="source-editor">{edit.parts.map((part, index) => <label key={part.index}><span>{part.kind ?? `Message ${part.index + 1}`}</span><textarea rows={7} value={edit.texts[index] ?? ""} onChange={event => onEdit({ ...edit, texts: edit.texts.map((text, at) => at === index ? event.target.value : text) })} /></label>)}<div className="source-editor-actions"><button type="button" className="inspect-primary" disabled={working || edit.texts.some(text => !text.trim())} onClick={() => actions.saveEdit(edit)}>Save source</button><button type="button" className="inspect-secondary-button" disabled={working} onClick={() => onEdit(null)} data-cancel-edit="">Cancel</button></div></div> : <Messages parts={preview.source.paragraphs} />}
    </>}</>}
    proposal={gate ? <FirstIndexGate instance={instance.name} onReady={actions.reload} />
      : phase === "capturing" ? <CaptureProgress storing={!!job?.storing || !!lockHere?.addition} />
      : phase === "failed" ? <FailedView title="The capture stopped." errors={sessionFailure(row, preview)} />
      : <p className="pane-empty">No proposal yet</p>}
    dock={dock} />;
}

// The proposal pane of a failed capture: the mark, the stage that stopped, and every error text. The error is never
// in a closed part.
export function FailedView({ title, errors, note }: { title: string; errors: string[]; note?: string | null }) {
  return <div className="failed-view" data-failed-view="">
    <span className="failed-mark" aria-hidden="true"><X size={22} /></span>
    <h3>{title}</h3>
    {note && <p className="failed-note">{note}</p>}
    {errors.length ? <div className="failed-errors" role="alert">{errors.map(text => <pre key={text} data-failed-error="">{text}</pre>)}</div> : <p className="failed-note">No error text was saved with this capture.</p>}
  </div>;
}

// ---------- the capture page ----------

// context: the review context of the capture, for the rerun row and a rule change that waits for a rerun. null when it
// does not read.
type CaptureData = { capture: CaptureView; inspection: CaptureInspection & { error: string | null }; session: SessionSummary; review: AdditionReview | null; reviewError: string | null; context?: ReviewContext | null };
// retry: start the capture again after a failure. A rule change that waits for a rerun reruns it. Else the session
// gets a new capture. Both are model calls: only a click on Retry capture starts them.
type CaptureActions = { reload: () => void; stop: () => void; openSource: () => void; retry?: (pending: RuleChange | null) => Promise<Job> };

// row: the session row of the capture, when the list holds it, for its parts.
export function CaptureInspectionView({ initialCall, dir, instance, settings, refresh, running, next = null, row = null }: { initialCall?: string; dir: string; instance: WorkspaceInstance; settings: Settings | null; refresh: () => void; running: InstanceState | null; next?: NextSession; row?: RecordItem | null }) {
  const [round, setRound] = useState(0), [problem, setProblem] = useState<string | null>(null), [stopping, setStopping] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const sourceLookup = useRef(0);
  useEffect(() => () => { sourceLookup.current++; }, [dir]);
  const isRunning = running?.state === "running" && running.dir === dir;
  const reload = () => { setRound(value => value + 1); refresh(); };
  useEffect(() => { if (!isRunning) return; const timer = window.setInterval(() => setRound(value => value + 1), 2000); return () => clearInterval(timer); }, [isRunning]);
  useEffect(() => { const update = () => setRound(value => value + 1); window.addEventListener("review-model-finished", update); return () => window.removeEventListener("review-model-finished", update); }, []);
  const state = useInspectionData(`capture:${dir}`, `${round}:${isRunning}`, async (): Promise<CaptureData> => {
    const [capture, inspection, session] = await Promise.all([loadCapture(browserReader, dir, { running: isRunning }), workspace<CaptureInspection>("capture-inspection", { instance: instance.name, dir }).then(value => ({ ...value, error: null as string | null })).catch(error => ({ calls: [], preanalyse: null, preanalyseSaved: false, error: errorText(error) })), loadSession(browserReader, instance.traces, dir.split("/").at(-2)!)]);
    let review: AdditionReview | null = null, reviewError: string | null = null;
    if (capture.addition && !isRunning) {
      try { review = await workspace<AdditionReview>("addition-review", { instance: instance.name, dir }); capture.addition = withReview(capture.addition, review); }
      catch (error) { reviewError = errorText(error); }
    }
    // A read: no model call. A capture that the review cannot read has no rerun row.
    const context = isRunning ? null : await workspace<ReviewContext>("review-context", { instance: instance.name, dir }).catch(() => null);
    return { capture, inspection, session, review, reviewError, context };
  });
  const stop = async () => { setProblem(null); setStopping(true); try { await workspace("stop", { instance: instance.name }); reload(); } catch (error) { setProblem(errorText(error)); setStopping(false); } };
  const openSource = async () => {
    const request = ++sourceLookup.current;
    setSourceError(null);
    try {
      const item = await workspace<{ input: string; path: string }>("resolve-editor", { instance: instance.name, capture: dir });
      if (request === sourceLookup.current) go({ screen: "instance", instance: instance.traces, input: item.input, path: item.path });
    } catch (error) {
      if (request === sourceLookup.current) setSourceError(errorText(error));
    }
  };
  const retry = async (pending: RuleChange | null): Promise<Job> => {
    if (pending) return workspace<Job>("review-retry", { instance: instance.name, dir, changeId: pending.id, confirmed: true });
    const item = await workspace<{ input: string; path: string }>("resolve-editor", { instance: instance.name, capture: dir });
    const preview = await workspace<Preview>("preview", { instance: instance.name, input: item.input, path: item.path });
    return workspace<Job>("capture", { instance: instance.name, input: item.input, path: item.path, revision: preview.revision, confirmed: true });
  };
  if (!state.data && state.error) return <div className="inspect-empty-state"><h1>Capture details</h1><ReadState error={state.error} retry={reload} /></div>;
  return <CaptureScreen initialCall={initialCall} dir={dir} instance={instance} settings={settings} data={state.data} loading={!state.data && state.loading} readError={state.error} running={isRunning ? running : null} stopping={stopping}
    problem={problem} sourceError={sourceError} next={next} row={row} actions={{ reload, stop: () => void stop(), openSource: () => void openSource(), retry }} />;
}

// The capture page without its data reads, so that the proof can render it from saved data.
export function CaptureScreen({ initialCall, dir, instance, data, loading, readError, running, stopping = false, problem, sourceError, next = null, row = null, actions }: {
  initialCall?: string; dir: string; instance: WorkspaceInstance; settings?: Settings | null; data: CaptureData | null; loading: boolean; readError: string | null; running: InstanceState | null; stopping?: boolean;
  problem: string | null; sourceError?: string | null; next?: NextSession; row?: RecordItem | null; actions: CaptureActions;
}) {
  const part = partOf(row, dir), place = partPlace(row, dir);
  const isRunning = running?.state === "running";
  const calls = useMemo(() => data ? [...preanalyseCalls(data.inspection.preanalyse), ...data.inspection.calls] : [], [data]);
  const source = data?.capture.rawFiles.source as Source | null;
  const phase = data ? capturePhase(data.capture, isRunning) : isRunning ? "capturing" : "review";
  const outcome = data && phase === "locked" ? captureOutcome(data.capture) : null;
  const started = running?.state === "running" && running.startedAt ? running.startedAt : data?.capture.startedAt ?? null;
  // The changes of the proposal, for the stepper, the ring of the current change, and the quotes in the source.
  const changes = useMemo(() => data?.capture.addition && phase !== "capturing" ? reviewChanges(handbookReviewFiles(data.capture, data.review)) : [], [data, phase]);
  const focus = useChangeFocus(changes);
  const context = data?.context ?? null;
  const failed = phase === "failed" && !!data;
  const blocked = data ? unwritten(data.capture.addition, data.review) : { count: 0, reasons: [], lost: 0 };
  // Retry capture of a failed capture. A rule change that waits reruns it. Else only the last capture of the session
  // offers a new capture: an older failed capture in the history has a newer capture after it.
  const last = data?.session.captures.at(-1)?.dir;
  const retry = failed && actions.retry && (context?.pending || (last && sameDir(last, dir))) ? () => actions.retry!(context?.pending ?? null) : null;
  const note = phase === "review" && blocked.count > 0 ? <span className="dock-warn" title={blocked.reasons.join(" ")} data-dock-warn=""><TriangleAlert size={16} aria-hidden="true" />{`${blocked.count} not written`}</span> : null;
  const dock = !data ? <div className="dock-row" /> : phase === "capturing"
    ? <CapturingDock since={started ? Date.parse(started) : null} onStop={isRunning && !(running?.state === "running" && running.addition) ? actions.stop : undefined} stopOff={stopping}
      stopNote={stopping ? "Stopping after the current model call." : running?.state === "running" && running.addition ? "Making the proposal. The capture cannot stop now." : null} error={problem} />
    : <ProposalDecision key={dir} instance={instance.name} capture={data.capture} onChange={actions.reload} next={next} lead={<ChangeStepper />} note={note} retryCapture={retry} part={part} />;
  // The head of a locked proposal says where its text went, in place of the hint to select text.
  const lockWords = outcome?.kind === "accepted" ? "Written to the handbook" : outcome?.kind === "rejected" ? "Not written to the handbook" : null;
  const rerun = data && context?.previous && (phase === "review" || phase === "locked")
    ? <RerunRow instance={instance.name} dir={dir} context={context} files={data.capture.addition?.files.map(file => file.path) ?? []} /> : null;
  // The marks of the review (review-marks.tsx): open on a proposal to review, read only after the decision.
  const markable = !!data?.capture.addition && (phase === "review" || phase === "locked");
  return <ChangeFocusContext.Provider value={focus}><MarksProvider instance={instance.name} dir={dir} changes={changes} editable={phase === "review" && !context?.superseded} enabled={markable}><InspectionLayout initialCall={initialCall} title={(row && sessionTitle(row)) || data?.capture.title || data?.capture.firstMessage || "Capture"} session={row?.name ?? null} instance={instance} phase={phase} outcome={outcome} showSteps={!!data} calls={calls} callsError={data?.inspection.error}
    meta={data && <><SessionMeta time={row?.started ?? data.capture.startedAt} messages={source?.paragraphs?.length} reader={data.capture.adapter ?? undefined} part={place} agent={row?.agent} traces={instance.traces} last={row ? openSince(row) : null} local={instance.local} />
      {/* The trace of the capture in Phoenix, when the server knows its address (GCONTEXT_PHOENIX_URL). */}
      {data.inspection.trace && <a className="session-agent" href={data.inspection.trace} target="_blank" rel="noreferrer" title="The trace of this capture in Phoenix" data-open-trace="">Open trace</a>}</>}
    actions={data && <CaptureHistoryMenu session={data.session} dir={dir} instance={instance} row={row} />}
    sourceCount={source?.paragraphs?.length}
    sourceTools={data && <button type="button" className="inspect-icon" disabled={isRunning} title="Open the current source to edit it" aria-label="Edit the current source" onClick={actions.openSource}><Pencil size={16} /></button>}
    proposalTools={<>{phase === "locked" && <span className="pane-lock" title="The decision is saved. The proposal is read only." data-pane-lock=""><Lock size={14} aria-hidden="true" />{lockWords ? <span className="pane-lock-text">{lockWords}</span> : <span className="visually-hidden">Read only</span>}</span>}
      {phase === "review" && changes.length > 0 && <SelectHint />}</>}
    proposalSub={rerun}
    source={inspect => <><ReadState loading={loading} error={readError} retry={actions.reload} /><ReadState error={sourceError} retry={actions.openSource} />{data && <>
      {source && <SourceDetails source={source} reader={data.capture.adapter ?? "Not saved"} settings={null} path={source.paragraphs?.[0]?.origin ?? dir} capture={dir} agent={row?.agent} />}
      <PreanalyseSection local={!!instance.local} map={data.inspection.preanalyse} inspect={inspect} missingSnapshot={!data.inspection.preanalyseSaved} />
      {source?.context?.length ? <details className="earlier-context"><summary>Earlier context</summary><Messages parts={source.context} /></details> : null}
      <Messages parts={source?.paragraphs ?? []} marks />
    </>}</>}
    proposal={<>{problem && phase !== "capturing" && <ReadState error={problem} />}<ReadState error={data?.reviewError} />
      {failed && <FailedView title={failureTitle(data!.capture)} errors={captureFailure(data!.capture, context)} note={context?.pending ? "The rule is saved. This capture needs a rerun." : null} />}
      {!failed && data?.capture.error && <p role="alert" className="inspect-error capture-error">{data.capture.error}</p>}
      {phase === "capturing" && <CaptureProgress storing={!!(running?.state === "running" && running.addition) || !!data?.capture.addition} />}
      {data && (failed ? !!data.capture.addition?.files.length : phase !== "capturing" || data.capture.addition) && <ProposalPane capture={data.capture} review={data.review} instance={instance.name} refresh={actions.reload} failed={failed} />}</>}
    dock={dock} /></MarksProvider></ChangeFocusContext.Provider>;
}

// The hint in the head of the proposal pane. After the first Ask why, only its icon shows, with the text as its tooltip.
export function SelectHint() {
  const asked = useAsked();
  const hint = "Select text to mark it or ask why";
  return <span className="select-hint" title={hint} data-select-hint={asked ? "icon" : "text"}><TextCursor size={15} aria-hidden="true" /><span className={asked ? "visually-hidden" : undefined}>{hint}</span></span>;
}

// The change stepper in the dock of an open review: "1 / N", the chevrons, and the keys N and P. A step opens the file
// of the change and scrolls the proposal and the source to it. No stepper when the proposal has no change.
export function ChangeStepper() {
  const focus = useContext(ChangeFocusContext);
  const live = useRef(focus); live.current = focus;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = shellKey(keyInput(event), { phase: "review" });
      const value = live.current;
      if ((action !== "next-change" && action !== "previous-change") || !value?.changes.length) return;
      event.preventDefault();
      value.go(value.at + (action === "next-change" ? 1 : -1), "step");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!focus?.changes.length) return null;
  const { at, changes } = focus;
  return <div className="change-stepper" role="group" aria-label="Changes" data-change-stepper>
    <button type="button" className="inspect-icon" title="Previous change (P)" aria-label="Previous change" aria-keyshortcuts="P" disabled={at <= 0} onClick={() => focus.go(at - 1, "step")}><ChevronUp size={18} /></button>
    <span className="change-position" aria-live="polite" data-change-position><span className="visually-hidden">Change </span>{`${at + 1} / ${changes.length}`}</span>
    <button type="button" className="inspect-icon" title="Next change (N)" aria-label="Next change" aria-keyshortcuts="N" disabled={at >= changes.length - 1} onClick={() => focus.go(at + 1, "step")}><ChevronDown size={18} /></button>
  </div>;
}

// Scroll the pane that holds an element, so that the element is in the middle of it.
export function scrollIntoPane(element: Element) {
  let box = element.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (!box) return;
  const height = (element as HTMLElement).offsetHeight, room = box.clientHeight;
  const offset = element.getBoundingClientRect().top - box.getBoundingClientRect().top;
  const top = box.scrollTop + offset - (height < room ? (room - height) / 2 : 16);
  box.scrollTo({ top: Math.max(0, top), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// The captures of this session. A conversation of two or more parts lists its parts: "Part 1", its time, and who
// captured it and why, with the result. Else each capture with its time and result.
function CaptureHistoryMenu({ session, dir, instance, row = null }: { session: SessionSummary; dir: string; instance: WorkspaceInstance; row?: RecordItem | null }) {
  const parts = row?.captures && row.captures.length > 1 ? row.captures : null;
  const href = (target: string) => routeHash({ screen: "capture", instance: instance.traces, dir: target, step: null, piece: null });
  const when = clockTime;
  return <details className="capture-history-menu"><summary title="Capture history of this session"><History size={15} aria-hidden="true" />Capture history</summary><div>{parts
    ? parts.map((part, index) => <a key={part.dir} aria-current={sameDir(part.dir, dir) ? "true" : undefined} href={href(part.dir)} data-history-part={index + 1}>{`Part ${index + 1}`}{when(part.time) && <span className="history-part-time">{`, ${when(part.time)}`}</span>}<small>{partWords(part)}</small></a>)
    : session.captures.map(capture => <a key={capture.dir} aria-current={capture.dir === dir ? "true" : undefined} href={href(capture.dir)}>{capture.startedAt ? fullTime(capture.startedAt) : capture.name}<small>{capture.automatic ? `Automatic. ${capitalize(resultWords(capture).word)}.` : capitalize(resultWords(capture).word)}</small></a>)}</div></details>;
}

// ---------- the layout ----------

// session: the row name of the session, for the Problems tab of a local Review (review-problems.tsx). The tab shows only
// inside Review of a local handbook, where ReviewProblemsContext holds the saved checks.
export function InspectionLayout({ initialCall, title, session, meta, instance, phase, outcome = null, showSteps = true, source, sourceTools, sourceCount, calls, callsError, proposal, proposalTools, proposalSub, actions, dock }: {
  initialCall?: string; title: string; session?: string | null; meta?: ReactNode; instance: WorkspaceInstance; phase: Phase; outcome?: Outcome | null; showSteps?: boolean;
  source: (inspect: () => void) => ReactNode; sourceTools?: ReactNode; sourceCount?: number;
  calls: InspectorCall[]; callsError?: string | null; proposal: ReactNode; proposalTools?: ReactNode; proposalSub?: ReactNode; actions?: ReactNode; dock: ReactNode;
}) {
  // why: the Why column is closed (false), shows Ask why (why), or shows the rule change of a rerun (rule).
  const [selected, setSelected] = useState<string | null>(initialCall ?? null), [why, setWhy] = useState<false | WhyKind>(false), [target, setTarget] = useState<HTMLDivElement | null>(null), [head, setHead] = useState<HTMLSpanElement | null>(null);
  // A pane that you open, collapse, or expand keeps its mode until the step changes.
  const [override, setOverride] = useState<{ phase: Phase; values: Partial<PaneModes> }>({ phase, values: {} });
  const [widths, setWidths] = useState(() => paneWidthsFrom(readStorage(PANES_KEY))), [dragging, setDragging] = useState(false);
  const panes = useRef<HTMLDivElement>(null);
  // The right pane of a local Review has two tabs: Proposal and Problems. A new session starts on Proposal.
  const review = useReviewProblems();
  const [rightTab, setRightTab] = useState<"proposal" | "problems">("proposal");
  const tabs = review && instance.local && session !== undefined ? { at: rightTab, set: setRightTab, count: problemsCount(review, session) } : undefined;
  const values = override.phase === phase ? override.values : {};
  const narrow = useNarrow();
  const initialModes: Partial<PaneModes> = initialCall ? { calls: "focus", source: "rail", proposal: "rail" } : {};
  // With the tabs, a session with no proposal yet still shows the right pane as a column, not a strip: its Problems tab
  // can hold what the check found.
  const tabModes: Partial<PaneModes> = tabs && PANE_MODES[phase].proposal === "rail" ? { proposal: "side" } : {};
  const modes = onePane(paneModes(phase, !!why, { ...tabModes, ...initialModes, ...values }), narrow);
  const change = (next: Partial<PaneModes>) => setOverride({ phase, values: { ...values, ...next } });
  const expand = (name: PaneName) => { const focus = PANE_ORDER.find(item => modes[item] === "focus"); change({ ...(focus && { [focus]: "side" }), [name]: "focus" }); };
  const setWidth = (name: PaneName, value: number | null) => setWidths(current => ({ ...current, [name]: value === null ? PANE_DEFAULT[name] : clampPaneWidth(value) }));
  useEffect(() => { if (!dragging) writeStorage(PANES_KEY, JSON.stringify(widths)); }, [widths, dragging]);
  const dockContext = useMemo(() => ({ target, head, active: (value: boolean, kind: WhyKind = "why") => setWhy(value ? kind : false) }), [target, head]);
  // Close the Why column. The review panel closes itself, so that it can refuse while a model call runs. Its close
  // button is in the head of the Why pane. The rule change of a rerun has its own close button.
  const closeWhy = () => {
    const pick = "button[aria-label='Close review'], button[data-why-close]";
    const close = head?.querySelector<HTMLButtonElement>(pick) ?? target?.querySelector<HTMLButtonElement>(pick);
    if (close) { if (!close.disabled) close.click(); return; }
    setWhy(false);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const action = shellKey(keyInput(event), { phase, whyOpen: !!why });
      if (action === "close-why") { event.preventDefault(); closeWhy(); }
      if (action === "send-prompt") { const form = (event.target as Element).closest("form"); if (form) { event.preventDefault(); form.requestSubmit(); } }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, why, target, head]);
  useQuoteHover(panes);
  // A click on a change shows its source: a source strip opens as a side column.
  const focus = useContext(ChangeFocusContext);
  useEffect(() => { if (focus?.request?.from === "click" && modes.source === "rail") change({ source: "side" }); }, [focus?.request?.n]);
  const inspect = () => {
    const call = calls.find(item => item.label === "preanalyse"); if (call) setSelected(call.id);
    setWhy(false); if (modes.calls !== "focus" && modes.calls !== "side") change({ calls: "side" });
    window.dispatchEvent(new CustomEvent("review-passage-selected", { detail: "call-inspector" }));
  };
  const focusAt = PANE_ORDER.findIndex(name => modes[name] === "focus");
  // One pane: the main pane has the switch to the other main pane, the source or the proposal.
  const focusName = PANE_ORDER[focusAt];
  const swapTo: PaneName | null = !narrow || !focusName || focusName === "why" ? null : focusName === "proposal" ? "source" : "proposal";
  const swap = swapTo && modes[swapTo] !== "hidden" ? swapTo : null;
  const pane = (name: PaneName, label: string, icon: ReactNode, content: ReactNode, extra: { count?: number; tools?: ReactNode; end?: ReactNode; sub?: ReactNode; collapse?: boolean; tabs?: PaneTabs } = {}) => <Pane name={name} label={label} icon={icon} mode={modes[name]}
    edge={PANE_ORDER.indexOf(name) < focusAt ? "right" : "left"} width={widths[name]} count={extra.count} tools={extra.tools} end={extra.end} sub={extra.sub} tabs={extra.tabs}
    onOpen={() => narrow ? expand(name) : change({ [name]: "side" })} onCollapse={extra.collapse === false ? undefined : () => change({ [name]: "rail" })} onExpand={() => expand(name)}
    swap={name === focusName && swap ? { label: swap === "source" ? "source" : "proposal", go: () => expand(swap) } : undefined}
    onWidth={value => setWidth(name, value)} onDrag={setDragging}>{content}</Pane>;
  return <ReviewDockContext.Provider value={dockContext}><div className="inspection-content" data-phase={phase}>
    <header className="session-heading">
      <div className="session-heading-text">{instance.local ? <h2 title={title}>{title}</h2> : <h1 title={title}>{title}</h1>}{meta && <div className="session-meta">{meta}</div>}</div>
      {showSteps && <StepTrack phase={phase} outcome={outcome} />}
      <div className="session-heading-actions">{actions ?? <a href={routeHash({ screen: "instance", instance: instance.traces, mode: "history" })}><History size={15} aria-hidden="true" />Capture history</a>}</div>
    </header>
    <div className="inspection-panes" ref={panes}>
      {pane("source", "Source", <MessageSquare size={17} aria-hidden="true" />, source(inspect), { count: sourceCount, tools: sourceTools })}
      {pane("why", why === "rule" ? "Rule change" : "Why", why === "rule" ? <ListChecks size={17} aria-hidden="true" /> : <MessageCircleQuestion size={17} aria-hidden="true" />, <div className="review-dock" ref={setTarget} />, { collapse: false, end: <span className="why-head-tools" ref={setHead} /> })}
      {pane("proposal", "Proposal", <FileText size={17} aria-hidden="true" />, tabs?.at === "problems" ? <ReviewProblemsTab session={session} /> : proposal,
        tabs?.at === "problems" ? { tabs } : { tools: proposalTools, sub: proposalSub, tabs })}
      {pane("calls", "Model calls", <SquareTerminal size={17} aria-hidden="true" />, callsError ? <ReadState error={callsError} /> : <CallInspector calls={calls} selected={selected} onSelect={setSelected} />, { count: calls.length })}
    </div>
    <footer className="action-dock" aria-label="Actions" data-dim={why ? "" : undefined}>{dock}</footer>
  </div></ReviewDockContext.Provider>;
}

// The hover link between the proposal and the source: hover a change, and its quotes in the source light up. Hover a
// quote, and its change lights up. The marks and the changes hold the place of each change in the list
// (data-change-at), so the hover only sets data-hot on the elements and does not render the panes again.
function useQuoteHover(root: { current: HTMLElement | null }) {
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    let hot: Element[] = [];
    const clear = () => { for (const item of hot) item.removeAttribute("data-hot"); hot = []; };
    const heat = (items: Element[]) => { for (const item of items) item.setAttribute("data-hot", ""); hot = items; };
    const places = (item: Element) => (item.getAttribute("data-change-at") ?? "").split(" ").filter(Boolean);
    const over = (event: MouseEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      const mark = at?.closest("mark[data-change-at]"), block = mark ? null : at?.closest(".handbook-change[data-change-at]");
      const was = hot;
      if (mark) {
        const own = places(mark);
        const items = [...box.querySelectorAll(".handbook-change[data-change-at]")].filter(item => own.includes(item.getAttribute("data-change-at")!));
        if (was[0] === mark) return;
        clear(); heat([mark, ...items]);
      } else if (block) {
        if (was[0] === block) return;
        const own = block.getAttribute("data-change-at")!;
        clear(); heat([block, ...[...box.querySelectorAll("mark[data-change-at]")].filter(item => places(item).includes(own))]);
      } else if (was.length) clear();
    };
    box.addEventListener("mouseover", over); box.addEventListener("mouseleave", clear);
    return () => { box.removeEventListener("mouseover", over); box.removeEventListener("mouseleave", clear); clear(); };
  }, [root]);
}

// end: controls after the expand icon, such as the close button of the Why column. sub: a row under the head, such as
// the rerun row of the proposal.
// swap: in one pane mode, the switch of the main pane to the other main pane.
// tabs: the two tabs of the right pane of a local Review, Proposal and Problems, in place of the title of the pane. count:
// the open problems of the session, null when the check has not read it.
type PaneTabs = { at: "proposal" | "problems"; set: (tab: "proposal" | "problems") => void; count: number | null };
function Pane({ name, label, icon, mode, edge, width, count, tools, end, sub, tabs, swap, onOpen, onCollapse, onExpand, onWidth, onDrag, children }: {
  name: PaneName; label: string; icon: ReactNode; mode: PaneMode; edge: "left" | "right"; width: number; count?: number; tools?: ReactNode; end?: ReactNode; sub?: ReactNode; tabs?: PaneTabs;
  swap?: { label: string; go: () => void }; onOpen: () => void; onCollapse?: () => void; onExpand: () => void; onWidth: (value: number | null) => void; onDrag: (value: boolean) => void; children: ReactNode;
}) {
  const lower = label.toLowerCase();
  return <section className={`inspection-pane pane-${name}`} data-pane={name} data-mode={mode} data-edge={edge} aria-label={label} hidden={mode === "hidden"} style={{ "--pane-width": `${width}px` } as CSSProperties} {...(name === "why" ? { "data-why-pane": "" } : {})}>
    {mode === "side" && <ResizeHandle label={lower} width={width} edge={edge} onWidth={onWidth} onDrag={onDrag} />}
    {mode === "rail" && <button type="button" className="pane-strip" title={`Show ${lower}`} aria-label={`Show ${lower}`} onClick={onOpen}>{icon}{count !== undefined && <span className="inspect-count">{count}</span>}<span className="pane-strip-label">{label}</span></button>}
    <div className="pane-full">
      <header className="pane-heading" data-tabs={tabs ? "" : undefined}>{icon}{tabs ? <div className="pane-tabs" role="tablist" aria-label="What this session adds">
        {(["proposal", "problems"] as const).map(tab => <button key={tab} type="button" role="tab" aria-selected={tabs.at === tab} data-pane-tab={tab} onClick={() => tabs.set(tab)}>
          {tab === "proposal" ? label : "Problems"}{tab === "problems" && tabs.count !== null && <span className="pane-count" data-problem-count="">{tabs.count}</span>}</button>)}
      </div> : <h2>{label}</h2>}{count !== undefined && <span className="pane-count">{count}</span>}<span className="inspect-spacer" />{tools}
        {mode === "side" && <button type="button" className="inspect-icon" title="Make this the main pane" aria-label={`Make the ${lower} the main pane`} onClick={onExpand}><Maximize2 size={16} /></button>}
        {mode === "side" && onCollapse && <button type="button" className="inspect-icon" title="Collapse" aria-label={`Collapse the ${lower}`} onClick={onCollapse}>{edge === "right" ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}</button>}
        {swap && <button type="button" className="inspect-icon" title={`Make the ${swap.label} the main pane`} aria-label={`Make the ${swap.label} the main pane`} onClick={swap.go} data-pane-swap=""><ArrowLeftRight size={16} /></button>}
        {end}
      </header>
      {sub}
      <div className="pane-body">{children}</div>
    </div>
  </section>;
}

// The border between a side column and the main pane. Drag it, use the arrow keys, or double click to reset.
function ResizeHandle({ label, width, edge, onWidth, onDrag }: { label: string; width: number; edge: "left" | "right"; onWidth: (value: number | null) => void; onDrag: (value: boolean) => void }) {
  const drag = useRef<{ id: number; x: number; width: number } | null>(null);
  const sign = edge === "left" ? -1 : 1;
  const end = () => { if (!drag.current) return; drag.current = null; onDrag(false); document.body.classList.remove("pane-resizing"); };
  return <div className="pane-resize" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Resize the ${label}`} aria-valuemin={PANE_MIN} aria-valuemax={PANE_MAX} aria-valuenow={width} title="Drag to resize. Double click to reset."
    onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { id: event.pointerId, x: event.clientX, width: event.currentTarget.parentElement!.getBoundingClientRect().width }; onDrag(true); document.body.classList.add("pane-resizing"); }}
    onPointerMove={event => { if (drag.current?.id === event.pointerId) onWidth(drag.current.width + sign * (event.clientX - drag.current.x)); }}
    onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onDoubleClick={() => onWidth(null)}
    onKeyDown={event => {
      const step = event.key === "ArrowLeft" ? -16 : event.key === "ArrowRight" ? 16 : 0;
      if (step) { event.preventDefault(); onWidth(width + step * sign); }
      else if (event.key === "Home" || event.key === "End") { event.preventDefault(); onWidth(event.key === "Home" ? PANE_MIN : PANE_MAX); }
    }} />;
}

const STEPS = ["Session", "Capture", "Review"] as const;
const STEP_AT: Record<Phase, number> = { new: 0, capturing: 1, review: 2, locked: 2, failed: 1, discarded: 0 };
const STEP_WORDS = { done: ", done", now: ", current step", next: ", not started", failed: ", failed" } as const;
const OUTCOME_ICONS = { accepted: Check, rejected: X, nochange: Minus } as const;
// The three steps of a session. After a decision, the last step shows the outcome. A discarded session has faint
// steps, none started.
export function StepTrack({ phase, outcome }: { phase: Phase; outcome?: Outcome | null }) {
  const at = STEP_AT[phase];
  return <ol className="step-track" aria-label={phase === "discarded" ? "Steps, discarded" : "Steps"} data-faint={phase === "discarded" ? "" : undefined}>{STEPS.map((label, index) => {
    const state = phase === "discarded" ? "next" : phase === "failed" && index === 1 ? "failed" : phase === "locked" || index < at ? "done" : index === at ? "now" : "next";
    const last = phase === "locked" && index === STEPS.length - 1;
    const Icon = last ? OUTCOME_ICONS[outcome?.kind ?? "accepted"] : state === "failed" ? X : Check;
    return <li key={label} className="step" data-step={label.toLowerCase()} data-state={state} data-outcome={last ? outcome?.kind ?? "accepted" : undefined} data-running={phase === "capturing" && index === 1 ? "" : undefined} aria-current={state === "now" ? "step" : undefined}>
      <span className="step-dot" aria-hidden="true">{(state === "done" || state === "failed") && <Icon size={13} strokeWidth={2.4} />}</span>
      <span className="step-label">{last ? outcome?.word ?? "Accepted" : label}</span><span className="visually-hidden">{STEP_WORDS[state]}</span>
    </li>;
  })}</ol>;
}

// A session that still gets sends: its package is open, or its last message is less than OPEN_MS ago. Display only: a
// conversation of Claude Code can be captured while it goes on. Answers the time of the last message, else null.
const OPEN_MS = 30 * 60_000;
export function openSince(row: Pick<RecordItem, "state" | "ended" | "time">, now = Date.now()): string | null {
  const last = row.ended ?? row.time;
  if (!last || Number.isNaN(Date.parse(last))) return null;
  return row.state === "open" || now - Date.parse(last) < OPEN_MS ? last : null;
}
const hhmm = (time: string) => clockTime(time) ?? "";
// The meta line of a session header (item 6 of the viewer review): the start, "open, last message HH:MM" while the
// session still gets sends, the messages, the agent with a link to its card in the Agents tab (else the reader word),
// and the part of a conversation. local: Review of a local handbook, where the list says "Not ended yet" for this
// state, so the meta line says the same word. gcontext serve keeps "open".
export function SessionMeta({ time, messages, reader, part = null, agent, traces, last = null, local = false }: { time?: string | null; messages?: number; reader?: string; part?: { at: number; of: number } | null; agent?: SessionAgent; traces?: string; last?: string | null; local?: boolean }) {
  const date = time && !Number.isNaN(Date.parse(time)) ? local ? reportTime(time) : new Date(time).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;
  const who = agent ? (agent.id && traces ? <a className="session-agent" href={routeHash({ screen: "instance", instance: traces, mode: "connection", agent: agent.id })} title={`The card of ${agent.label} in Agents`} data-session-agent="">{agent.label}</a>
    : <span data-session-agent="">{agent.label}</span>) : reader ? <span>{reader.replace(/\/\d+$/, "")}</span> : null;
  return <>{date && <span><Clock size={13} aria-hidden="true" />{date}</span>}{last && <span className="session-open" data-session-open="">{`${local ? NOT_ENDED : "open"}, last message ${hhmm(last)}`}</span>}{messages !== undefined && <span><MessageSquare size={13} aria-hidden="true" />{messages}<span className="visually-hidden"> messages</span></span>}{who}{part && <span data-part-place="">{`part ${part.at} of ${part.of}`}</span>}</>;
}

// ---------- the action dock ----------

export function DockStatus({ status, error }: { status?: string | null; error?: string | null }) {
  return <>{status && <span className="dock-note" role="status">{status}</span>}{error && <span className="dock-error" role="alert" title={error}>{error}</span>}</>;
}

function Elapsed({ since }: { since: number | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, []);
  if (since === null || Number.isNaN(since)) return null;
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="dock-time">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`}</span>;
}

export function CapturingDock({ since, onStop, stopOff, stopNote, error }: { since: number | null; onStop?: () => void; stopOff: boolean; stopNote?: string | null; error?: string | null }) {
  return <div className="dock-row">
    <span className="dock-state"><span className="dock-spinner" aria-hidden="true" /><strong>Capturing</strong></span><Elapsed since={since} />
    <DockStatus status={stopNote} error={error} />
    <span className="inspect-spacer" />
    {onStop && <button type="button" className="dock-button dock-outline" data-stop disabled={stopOff} onClick={onStop}><Square size={15} aria-hidden="true" />Stop</button>}
  </div>;
}

// The two stages of a capture: the extraction, then the proposal.
function CaptureProgress({ storing }: { storing: boolean }) {
  return <ol className="capture-progress" aria-label="Capture progress">
    <li data-state={storing ? "done" : "now"}><span className="progress-mark" aria-hidden="true">{storing && <Check size={13} strokeWidth={2.4} />}</span>Extract<span className="visually-hidden">{storing ? ", done" : ", running"}</span></li>
    <li data-state={storing ? "now" : "next"}><span className="progress-mark" aria-hidden="true" />Propose<span className="visually-hidden">{storing ? ", running" : ", not started"}</span></li>
  </ol>;
}

// ---------- the source ----------

// Source details (item 6 of the viewer review): Agent (its label and its client, else the reader word), File on the
// server, and Messages in this part.
export function SourceDetails({ source, reader, settings, path, edited, capture, agent }: { source: Source; reader: string; settings: Settings | null; path: string; edited?: boolean; capture?: string; agent?: SessionAgent }) {
  return <details className="inspect-details source-details"><summary>Source details</summary><dl className="inspect-meta"><dt>Agent</dt><dd data-details-agent="">{agent ? `${agent.label}${agent.client ? ` (${agent.client})` : ""}` : reader.replace(/\/\d+$/, "")}</dd><dt>File on the server</dt><dd>{path}</dd>{settings?.reader.name === "claude-code" && <><dt>Project</dt><dd>{settings.reader.project}</dd></>}{settings?.since && <><dt>Sessions after</dt><dd>{fullTime(settings.since)}</dd></>}{source.startedAt && <><dt>Started</dt><dd>{fullTime(source.startedAt)}</dd></>}{source.endedAt && <><dt>Last message</dt><dd>{fullTime(source.endedAt)}</dd></>}<dt>Messages in this part</dt><dd>{source.paragraphs.length}{source.context?.length ? `, ${source.context.length} earlier context messages` : ""}</dd>{edited && <><dt>Source edits</dt><dd>Saved</dd></>}{capture && <><dt>Capture</dt><dd>{capture}</dd></>}</dl>{source.excluded?.length > 0 && <details><summary>Excluded source</summary>{source.excluded.map((item, index) => <div key={index}><p>{item.rule}</p><pre>{item.origins.join("\n")}</pre></div>)}</details>}</details>;
}

type PreItem = { text: string };
// One line of Research or Changes: the label, the first item on one line, and "and N more". A click opens a popover
// with only the item texts. A second click, Esc, or a click outside closes it.
function PreLine({ kind, label, items, open, onToggle }: { kind: "research" | "changes"; label: string; items: PreItem[]; open: number | null; onToggle: (top: number | null) => void }) {
  const id = useId();
  return <>
    <button type="button" className="pre-line" aria-expanded={open !== null} aria-controls={id} data-pre-line={kind}
      onClick={event => { const line = event.currentTarget; onToggle(open !== null ? null : line.offsetTop + line.offsetHeight + 6); }}>
      <span className="pre-l">{label}</span>
      <span className="pre-v"><span className="pre-first">{items[0]!.text}</span>{items.length > 1 && <span className="pre-more">{`and ${items.length - 1} more`}</span>}<ChevronDown className="pre-chev" size={15} aria-hidden="true" /></span>
    </button>
    <div className="pre-pop" id={id} hidden={open === null} style={open === null ? undefined : { top: open }} data-pre-pop={kind}><ul>{items.map((item, index) => <li key={index}>{item.text}</li>)}</ul></div>
  </>;
}

// The Preanalyse block (the maintainer's layout of 2026-10-31): the description in full, then Research, Changes, and Topic,
// with the labels in one column. A list with no item has no line. The block has no Status line and no end state.
// The block does not say when the session changed after the Preanalyse (the maintainer, 2026-11-08: "it shouldn't display
// that it's older, it's just confusing"). The full answer stays in the AI call.
// local: a local handbook, which names Preanalyse the summary of the session. gcontext serve keeps its words.
export function PreanalyseSection({ map, run, disabled, inspect, missingSnapshot, running, local = false }: { map: RecordMap | null; run?: () => void; disabled?: boolean; inspect: () => void; missingSnapshot?: boolean; running?: boolean; local?: boolean }) {
  const words = local ? { run: "Summarize the session", head: "Summary", again: "Summarize the session again", running: "Reading the session to summarize its topic, changes, and findings." }
    : { run: "Run Preanalyse", head: "Preanalyse", again: "Run Preanalyse again", running: "Reading the session to summarize its topic, changes, and findings." };
  const [open, setOpen] = useState<{ kind: string; top: number } | null>(null);
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (event: PointerEvent) => { if (!(event.target instanceof Element && event.target.closest(".pre-line, .pre-pop") && root.current?.contains(event.target))) setOpen(null); };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);
  // While a Preanalyse runs, the block says so in its own place, not only the dock (the maintainer, 2026-11-13).
  const runningLine = running && <p className="inspect-note pre-running" role="status" data-pre-running=""><span className="dock-spinner pre-spinner" aria-hidden="true" />{words.running}</p>;
  if (!map && runningLine) return <div className="pre-empty" data-pre-empty="">{runningLine}</div>;
  if (!map) return run ? <div className="pre-empty" data-pre-empty=""><button type="button" className="inspect-text-button" disabled={disabled} onClick={run}>{words.run}</button></div>
    : <p className="inspect-note pre-none">{missingSnapshot ? "No Preanalyse snapshot was saved with this capture." : "No Preanalyse result yet."}</p>;
  const answer = map.answer;
  const listed = (items: PreItem[] | undefined) => (items ?? []).filter(item => item.text?.trim());
  const research = listed(answer?.research), changes = listed(answer?.changes);
  const line = (kind: "research" | "changes", label: string, items: PreItem[]) => items.length > 0 && <PreLine kind={kind} label={label} items={items} open={open?.kind === kind ? open.top : null} onToggle={top => setOpen(top === null ? null : { kind, top })} />;
  return <section className="preanalyse-section" ref={root} aria-label={words.head} data-preanalyse=""
    onKeyDown={event => { if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(null); } }}>
    <div className="pre-head"><ScanText size={15} aria-hidden="true" /><h3>{words.head}</h3><span className="inspect-spacer" />
      {map.calls > 0 && <button type="button" className="inspect-icon" title="Inspect AI call" aria-label="Inspect the AI call of Preanalyse" onClick={inspect}><SquareTerminal size={15} /></button>}
      {run && <button type="button" className="inspect-icon" title={words.again} aria-label={words.again} disabled={disabled} onClick={run}><RefreshCw size={14} strokeWidth={2.25} /></button>}</div>
    {runningLine || (map.state === "pending" && <p className="inspect-note" role="status">Preanalyse has no saved answer yet.</p>)}
    {map.error && <p className="inspect-error" role="alert">{map.error}</p>}
    {answer && <>
      <p className="preanalyse-summary">{answer.whatHappened || "No summary in the answer."}</p>
      <div className="pre-lines" data-pre-lines="">
        {line("research", "Research", research)}
        {line("changes", "Changes", changes)}
        {answer.topic?.trim() && <div className="pre-row"><span className="pre-l">Topic</span><span className="pre-v pre-topic" data-pre-topic="">{answer.topic}</span></div>}
      </div>
    </>}
  </section>;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The places of the quotes in the text of a message. Whitespace and case are folded, as in the quote search of a capture.
export function quoteRanges(text: string, quotes: string[]): { start: number; end: number }[] {
  const found = quotes.flatMap(quote => {
    const words = quote.trim().split(/\s+/).filter(Boolean).map(escapeRegex);
    const match = words.length ? new RegExp(words.join("\\s+"), "i").exec(text) : null;
    return match ? [{ start: match.index, end: match.index + match[0].length }] : [];
  }).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const range of found) { const last = merged.at(-1); if (last && range.start <= last.end) last.end = Math.max(last.end, range.end); else merged.push({ ...range }); }
  return merged;
}
// The places of the quotes of the changes in the text of a message. at: the places of the changes in the list of the
// review that hold the quote. Two quotes that overlap become one place with the changes of both.
export function ownedRanges(text: string, quotes: { text: string; at: number }[]): { start: number; end: number; at: number[] }[] {
  const found = quotes.flatMap(quote => quoteRanges(text, [quote.text]).map(range => ({ ...range, at: [quote.at] }))).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number; at: number[] }[] = [];
  for (const range of found) {
    const last = merged.at(-1);
    if (last && range.start <= last.end) { last.end = Math.max(last.end, range.end); last.at = [...new Set([...last.at, ...range.at])]; }
    else merged.push({ ...range });
  }
  return merged;
}
const markQuotes = (text: string, ranges: { start: number; end: number; at: number[] }[], current: number) => {
  const nodes: ReactNode[] = [];
  let at = 0;
  ranges.forEach((range, index) => {
    if (range.start > at) nodes.push(text.slice(at, range.start));
    nodes.push(<mark key={index} className="source-quote" data-change-at={range.at.join(" ")} data-lit={range.at.includes(current) ? "" : undefined}>{text.slice(range.start, range.end)}</mark>);
    at = range.end;
  });
  if (at < text.length) nodes.push(text.slice(at));
  return nodes;
};

// The messages of a source. marks: mark the quotes of every change of the review, light up the quotes of the current
// change, and scroll to its first quote after a step or a click on the change.
export function Messages({ parts, marks = false }: { parts: Source["paragraphs"]; marks?: boolean }) {
  const [limit, setLimit] = useState(20);
  const focus = useContext(ChangeFocusContext), root = useRef<HTMLDivElement>(null);
  const changes = marks ? focus?.changes ?? [] : [];
  const current = marks && focus ? focus.at : -1;
  const byPart = new Map<number, { text: string; at: number }[]>();
  changes.forEach((change, at) => { for (const quote of change.quotes) if (quote.part !== null) byPart.set(quote.part, [...(byPart.get(quote.part) ?? []), { text: quote.text, at }]); });
  const quotes: Quote[] = changes[current]?.quotes ?? [];
  const first = quotes.find(quote => quote.part !== null)?.part ?? null;
  // The message of the first quote always shows, also after the first 20 messages.
  const shown = Math.max(limit, first === null ? 0 : parts.findIndex(part => part.index === first) + 1);
  useEffect(() => {
    if (!marks || !focus?.request || first === null) return;
    // The source pane can open in the same render as the request, so the scroll waits for its layout.
    const timer = window.setTimeout(() => { const item = root.current?.querySelector(`[data-part="${first}"] mark[data-lit]`) ?? root.current?.querySelector(`[data-part="${first}"]`); if (item) scrollIntoPane(item); }, 80);
    return () => clearTimeout(timer);
  }, [focus?.request?.n]);
  return <div className="source-messages" ref={root}>{parts.slice(0, shown).map(part => <Message key={`${part.index}:${part.origin}`} part={part} quotes={byPart.get(part.index)} current={current} />)}{parts.length > shown && <button type="button" className="inspect-secondary-button" onClick={() => setLimit(shown + 20)}>Show more messages</button>}{!parts.length && <p className="inspect-note">No source messages are available.</p>}</div>;
}
function Message({ part, quotes, current }: { part: Source["paragraphs"][number]; quotes?: { text: string; at: number }[]; current: number }) {
  const [expanded, setExpanded] = useState(false);
  const ranges = quotes?.length ? ownedRanges(part.text, quotes) : [];
  const lit = !!quotes?.some(quote => quote.at === current);
  // A long message with a quote of the current change shows in full.
  const long = part.text.length > 1100 && !lit;
  // Claude Code command tags fold into one grey line. A message with a quote shows as it is, so its marks stay right.
  const fold = ranges.length ? null : commandFold(part.text);
  const [unfolded, setUnfolded] = useState(false);
  const head = <header><strong>{part.kind ?? "Message"}</strong><span>{part.at && !Number.isNaN(Date.parse(part.at)) ? clockTime(part.at) : part.index + 1}</span></header>;
  if (fold) return <article className="source-message" data-part={part.index}>{head}
    <button type="button" className="command-fold" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)} data-command-fold=""><ChevronRight size={13} aria-hidden="true" className={unfolded ? "rotate-90" : undefined} /><span>{fold.line}{fold.detail && <> <code className="command-detail">{fold.detail}</code></>}</span></button>
    {unfolded && <pre className="command-raw" data-command-raw="">{fold.raw}</pre>}
    {fold.rest && <p className="source-text">{fold.rest}</p>}</article>;
  return <article className="source-message" data-part={part.index} data-lit={lit ? "" : undefined}>{head}<p className={!expanded && long ? "source-text source-text-short" : "source-text"}>{ranges.length ? markQuotes(part.text, ranges, current) : part.text}</p>{long && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Show less" : "Show full message"}</button>}</article>;
}

// ---------- the proposal ----------

function ProposalSummary({ addition }: { addition: NonNullable<CaptureView["addition"]> }) {
  // Each saved record describes one change. Keep these boundaries instead of the combined summary paragraph.
  const pieces = addition.pieces.filter(piece => piece.summary?.trim());
  const covered = pieces.filter(piece => !piece.operations.length && !piece.errors.length && /^No change\b/i.test(piece.summary!.trim()));
  const changed = pieces.filter(piece => !covered.includes(piece));
  const text = (value: string) => value.split(/(`[^`]+`|\b(?:[\w.-]+\/)*[\w.-]+\.md\b|\be\d+\b)/g).map((part, index) => index % 2 ? <code key={index}>{part.replace(/^`|`$/g, "")}</code> : part);
  const item = (piece: typeof pieces[number]) => {
    const words = piece.id.replace(/[-_]+/g, " ").replace(/\b(ai|api|dns|mx|sdk|ui|url)\b/gi, value => value.toUpperCase());
    const title = words.charAt(0).toUpperCase() + words.slice(1);
    return <section className="proposal-change" key={piece.id}>{piece.id !== "?" && <h3>{title}</h3>}<p>{text(piece.summary!)}</p></section>;
  };
  if (!pieces.length && !addition.summary) return null;
  return <div className="proposal-summary">
    {pieces.length ? changed.map(item) : addition.summary.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{text(paragraph)}</p>)}
    {covered.length > 0 && <details className="proposal-covered"><summary>Already covered</summary>{covered.map(item)}</details>}
  </div>;
}

// The line of the changes that could not be written.
export const unwrittenTitle = (count: number, lost: number) =>
  `${count === 1 ? "1 change could not be written." : `${count} changes could not be written.`}${lost ? ` ${lost === 1 ? "1 piece is" : `${lost} pieces are`} not in this proposal.` : ""}`;
// The changes that could not be written, above the document: one compact line with the count, closed by default, so the
// proposal stays in view. Show why opens one short line for each reason. The dock shows the count next to Accept.
export function UnwrittenWarning({ count, reasons, lost }: { count: number; reasons: string[]; lost: number }) {
  if (!count) return null;
  return <details className="warn-line" role="alert" data-not-written="">
    <summary><TriangleAlert size={15} aria-hidden="true" /><span className="warn-line-text">{unwrittenTitle(count, lost)}</span><span className="warn-line-toggle" data-show-why=""><span className="warn-line-show">Show why</span><span className="warn-line-hide">Hide why</span></span></summary>
    <ul>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
  </details>;
}

// The proposed files. The decision is in the action dock, not in this pane. failed: the failed view above shows the
// error of the proposal, so this pane does not show that error again.
export function ProposalPane({ capture, review, instance, failed = false }: { capture: CaptureView; review: AdditionReview | null; instance: string; refresh?: () => void; failed?: boolean }) {
  const dock = useContext(ReviewDockContext), focus = useContext(ChangeFocusContext);
  // The capture page keeps the file and the format with the current change, so that a step can open them.
  const [ownFile, setOwnFile] = useState<string | null>(null), [ownTab, setOwnTab] = useState<"read" | "diff">("read");
  // The capture page starts at the file of the first change.
  const file = focus ? focus.file ?? focus.changes[0]?.file ?? null : ownFile, setFile = focus ? focus.setFile : setOwnFile, tab = focus ? focus.tab : ownTab, setTab = focus ? focus.setTab : setOwnTab;
  const [filesOpen, setFilesOpen] = useState(true);
  const filesId = useId();
  const documentPane = useRef<HTMLDivElement>(null);
  const addition = capture.addition;
  const chosen = addition?.files.find(item => item.path === file) ?? addition?.files[0];
  const hasSummary = !!addition && (!!addition.summary || addition.pieces.some(piece => piece.summary?.trim()));
  const clearSelection = () => { dock?.active(false); window.dispatchEvent(new CustomEvent("review-passage-selected", { detail: "proposal-view" })); };
  const blocked = unwritten(addition, review);
  // A step scrolls the proposal to the change, after the render of its file.
  useEffect(() => {
    const id = focus?.changes[focus.at]?.id;
    if (focus?.request?.from !== "step" || !id) return;
    const timer = window.setTimeout(() => { const item = documentPane.current?.querySelector(`[data-change-id="${CSS.escape(id)}"]`); if (item) scrollIntoPane(item); }, 30);
    return () => clearTimeout(timer);
  }, [focus?.request?.n]);
  return <div className="proposal-pane">
    {addition?.error && !failed && <p className="inspect-error" role="alert">{addition.error}</p>}
    <UnwrittenWarning count={blocked.count} reasons={blocked.reasons} lost={blocked.lost} />
    {(chosen || hasSummary) && <div className="proposal-controls">
      {chosen && <>
        <button type="button" className="proposal-files-toggle" aria-expanded={filesOpen} aria-controls={filesId} aria-label={filesOpen ? "Hide changed files" : `Show changed files. Selected: ${chosen.path}`} title={filesOpen ? "Hide changed files" : "Show changed files"} onClick={() => setFilesOpen(value => !value)}><span>{filesOpen ? "Changed files" : chosen.path}</span>{!filesOpen && <span className="proposal-file-counts"><b>+{chosen.added}</b>{chosen.removed > 0 && <i>-{chosen.removed}</i>}</span>}<ChevronDown size={15} aria-hidden="true" /></button>
        <nav id={filesId} className="proposal-files" aria-label="Changed files" hidden={!filesOpen}>{addition!.files.map(item => <button type="button" key={item.path} aria-current={chosen.path === item.path ? "true" : undefined} onClick={() => { setFile(item.path); clearSelection(); documentPane.current?.scrollTo({ top: 0 }); }}><span>{item.path}</span><span className="proposal-file-counts" aria-label={`${item.added} lines added, ${item.removed} lines removed`}><b>+{item.added}</b>{item.removed > 0 && <i>-{item.removed}</i>}</span></button>)}</nav>
      </>}
      <div className="proposal-view-controls">
        {chosen && <div className="inspect-tabs" role="group" aria-label="Proposal format"><button type="button" aria-pressed={tab === "read"} onClick={() => { setTab("read"); clearSelection(); }}>Read</button><button type="button" aria-pressed={tab === "diff"} onClick={() => { setTab("diff"); clearSelection(); }}>Diff</button></div>}
        <span className="inspect-spacer" />
        {hasSummary && <Dialog.Root><Dialog.Trigger asChild><button type="button" className="inspect-text-button">Change summary</button></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="inspect-overlay" /><Dialog.Content className="inspect-dialog proposal-summary-dialog"><header><Dialog.Title>AI change summary</Dialog.Title><Dialog.Close className="inspect-icon" aria-label="Close change summary"><X size={18} /></Dialog.Close></header><Dialog.Description className="inspect-note">The AI's notes about what it proposed and what the handbook already covers.</Dialog.Description><ProposalSummary addition={addition!} /></Dialog.Content></Dialog.Portal></Dialog.Root>}
        {chosen && <CopyText text={tab === "read" ? chosen.after ?? chosen.diff : chosen.diff} label="Copy proposed file" />}
      </div>
    </div>}
    <div className="proposal-document" ref={documentPane} tabIndex={0} role="region" aria-label="Proposed file content">
      {tab === "diff" && chosen ? <pre className="proposal-diff">{chosen.diff.split("\n").map((line, index) => <span key={index} className={line.startsWith("+") ? "diff-added" : line.startsWith("-") ? "diff-removed" : ""}>{line}{"\n"}</span>)}</pre> : <HandbookReview capture={capture} review={review} instance={instance} file={chosen?.path} />}
      {!addition && capture.status !== "running" && <p className="inspect-note">This capture has no proposal.</p>}
    </div>
  </div>;
}
