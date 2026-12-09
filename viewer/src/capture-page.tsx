import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { browserReader } from "./browser-reader.ts";
import {
  Loading, NavContext, PieceContext, TargetContext, go, instanceLabel, onActivate, plural, routeHash, tokens, useAsync, type RowTarget, type Route, type StepNav,
} from "./common.tsx";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./components/ui/dropdown-menu.tsx";
import { Button } from "./components/ui/button.tsx";
import { cn } from "./lib/utils.ts";
import {
  USER_STOP, baseName, captureMeasures, clock, loadSession, loadCapture, piecesOfFile, piecesWithNoChange, resultWords, shortDuration, sideBySide, withReview, wordDiff,
  type AdditionPiece, type CaptureSummary, type CaptureView, type SessionSummary,
  type Stage, type StepView,
} from "./loader.ts";
import { PiecePanel } from "./piece-panel.tsx";
import { extractionList } from "./extraction.tsx";
import { PanelContext, SidePanel, TopBar, type PanelContent, type PanelState } from "./shell.tsx";
import { railLabel, stageLabel, stepLabel, stepSummary, withArticle } from "./step-lines.ts";
import { instanceOf, pollInstance, runningTime, type InstanceState } from "./capture-progress.ts";
import { CANCELLED, workspace } from "./workspace.tsx";
import { GuidedQueuePanel, useGuidedQueue } from "./guided-queue.tsx";
import { StopButton } from "./records.tsx";
import { ReviewJob, useReviewContext } from "./review-loop.tsx";
import { HandbookReview, handbookReviewFiles, reviewChanges } from "./handbook-review.tsx";
import { AcceptPanel, MarkTally, MarksProvider, acceptCount, anchorOf, markCounts, useMarks } from "./review-marks.tsx";
import { ArrowRight, Check, Minus, RefreshCw, X } from "lucide-react";
import { DockStatus, captureOutcome, capturePhase, decidedLine, keyInput, shellKey, type NextSession } from "./session-inspection.tsx";
import type { AdditionReview, CapturePart, Job } from "../server/contract.js";
import { NotReachedPage, StepFrame } from "./step-page.tsx";


type CaptureRoute = Extract<Route, { screen: "capture" }>;


// ---------- the page ----------

// The step value of the rules page in the route.
const RULES = "rules";

// The capture page: the rail on the left, fixed under the top bar, and the overview, the rules, or one step on
// the right. A row opens its full record in a modal centered over the page.
export function CapturePage({ route }: { route: CaptureRoute }) {
  const traces = route.instance || route.dir.replace(/\/+$/, "").split("/").slice(0, -2).join("/");
  const instanceName = baseName(instanceOf(traces));
  // A capture that runs (plans/sessions-any-rows.md, D36): the page reads it again after each poll of the lock, and
  // once more when the lock ends. Until the first poll, it reads nothing. The last read stays on screen while the next one runs.
  const [live, setJob] = useLiveCapture(route.dir, traces);
  const [decisionVersion, setDecisionVersion] = useState(0);
  const refreshCapture = useCallback(() => setDecisionVersion((version) => version + 1), []);
  const { data: read, error } = useAsync(live.checked ? `${route.dir}#${live.version}#${decisionVersion}` : `${route.dir}#poll`, async () => {
    if (!live.checked) return null;
    const capture = await loadCapture(browserReader, route.dir, { running: live.running });
    // The review of the proposal: the file of each operation, from the ledger of the proposal, and its old and new lines
    // for the overview (the server reads them).
    let review: AdditionReview | null = null;
    if (capture.addition && capture.addition.pieces.length && !live.running) {
      try {
        review = await workspace<AdditionReview>("addition-review", { instance: instanceName, dir: route.dir });
        const reviewed = withReview(capture.addition, review);
        capture.addition = reviewed;
        for (const step of capture.stages.flatMap((stage) => stage.steps)) if (step.result.kind === "addition") step.result = { kind: "addition", addition: reviewed };
      } catch { /* The page shows the operations with no file for an update or a supersede, and the overview has no lines. */ }
    }
    const sessionDir = route.dir.replace(/\/+$/, "").split("/").slice(0, -1).join("/");
    const session = await loadSession(browserReader, traces, sessionDir.split("/").pop() ?? "");
    return { capture, session, review };
  });
  const [kept, setKept] = useState<{ dir: string; data: NonNullable<typeof read> } | null>(null);
  useEffect(() => { if (read) setKept({ dir: route.dir, data: read }); }, [read, route.dir]);
  const data = read ?? (kept?.dir === route.dir ? kept.data : null);
  const [stopProblem, setStopProblem] = useState<string | null>(null);
  // Stop makes no model call. The server ends the capture at the next model call (D37).
  const stop = async () => {
    setStopProblem(null);
    try { setJob(await workspace<Job>("stop", { instance: instanceName })); } catch (problem) { setStopProblem(problem instanceof Error ? problem.message : String(problem)); }
  };
  // An old link with open=, step=config, or step=dropped gets the new form, with no new history entry.
  useEffect(() => {
    const hash = routeHash(route);
    if (window.location.hash !== hash) window.history.replaceState(null, "", hash);
  }, [route]);
  // The panel holds the step it was opened on: a new step closes it.
  const [panel, setPanel] = useState<(PanelContent & { step: string | null }) | null>(null);
  const [target, setTarget] = useState<RowTarget>(null);
  const routeRef = useLatest(route);
  const nav = useMemo<StepNav>(() => ({
    openStep: (id, key) => {
      const current = routeRef.current;
      if (current.step !== id) go({ ...current, step: id });
      // The row of the key opens its panel when the step renders. A key that no row takes goes after a second.
      if (key) {
        const n = Date.now();
        setTarget({ key, n });
        window.setTimeout(() => setTarget((now) => (now?.n === n ? null : now)), 1000);
      }
    },
  }), [routeRef]);
  const targetState = useMemo(() => ({ target, done: () => setTarget(null) }), [target]);
  const openPiece = useCallback((id: string) => { setPanel(null); go({ ...routeRef.current, piece: id }); }, [routeRef]);
  const closePiece = useCallback(() => go({ ...routeRef.current, piece: null }), [routeRef]);
  const panelOpen = panel && panel.step === route.step ? panel : null;
  const panelState = useMemo<PanelState>(() => ({
    show: (content) => { setPanel({ ...content, step: routeRef.current.step }); if (routeRef.current.piece) go({ ...routeRef.current, piece: null }); },
    close: () => setPanel(null),
    current: route.piece ? `piece:${route.piece}` : panelOpen?.key ?? null,
  }), [panelOpen, route.piece, routeRef]);
  // A new step closes a panel of the step before, and starts at the top.
  useEffect(() => { setPanel((now) => (now && now.step === route.step ? now : null)); window.scrollTo({ top: 0 }); }, [route.step]);
  // J and K move to the next and the previous step. The overview comes first, then the rules.
  const order = useMemo(() => [null, RULES, ...(data?.capture.stages.flatMap((stage) => stage.steps.map((step) => step.id)) ?? [])], [data]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName))) return;
      const key = event.key.toLowerCase();
      if (key !== "j" && key !== "k") return;
      const at = Math.max(0, order.indexOf(routeRef.current.step));
      const next = order[Math.min(order.length - 1, Math.max(0, at + (key === "j" ? 1 : -1)))];
      if (next !== undefined) { event.preventDefault(); nav.openStep(next); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, nav, routeRef]);

  const crumbs = [
    { label: data?.capture.instance ?? instanceLabel(route.instance || route.dir.split("/").slice(0, -2).join("/")), href: route.instance ? routeHash({ screen: "instance", instance: route.instance }) : undefined },
    { label: data ? data.capture.title ?? data.capture.firstMessage ?? `Session ${data.capture.session}` : "Reading the files" },
  ];
  if (!data) return <><TopBar crumbs={crumbs} /><Loading error={error} /></>;
  const { capture, session, review } = data;
  const running = capture.status === "running";
  const steps = capture.stages.flatMap((stage) => stage.steps);
  const step = route.step ? steps.find((item) => item.id === route.step) ?? null : null;
  return (
    <NavContext.Provider value={nav}>
      <PieceContext.Provider value={openPiece}>
        <PanelContext.Provider value={panelState}>
          <TargetContext.Provider value={targetState}>
            <TopBar crumbs={crumbs} actions={<>
              <Button variant="ghost" asChild><a href={routeHash({ screen: "instance", instance: traces })} data-sessions-link>Sessions</a></Button>
              {/* A capture that runs has Stop when this server runs it (D37), and no Edit source. */}
              {running ? live.job && <StopButton size="default" storing={!!live.job.storing} stopping={!!live.job.stopping} stop={() => void stop()} />
                : capture.source && capture.adapter && <Button variant="outline" asChild>
                  <a href={routeHash({ screen: "instance", instance: traces, editCapture: route.dir })}>Edit source</a>
                </Button>}
            </>} />
            <Rail capture={capture} session={session} route={route} />
            <div className="ml-[248px]">
              <main className={cn("px-6 pt-8 pb-24 lg:px-10", route.step === RULES || step ? "max-w-[920px]" : "max-w-[1240px]")} data-main>
                {stopProblem && <p role="alert" className="mb-6 text-[13px] break-words text-bad">{stopProblem}</p>}
                {route.step === RULES ? <RulesPage capture={capture} />
                  : !step ? <Overview capture={capture} review={review} instance={instanceName} onChange={refreshCapture} elapsed={running && live.state ? runningTime(live.state, live.at) : ""} />
                  : step.id === "addition" && step.status === "done" ? <AdditionPage key={step.id} step={step} capture={capture} instance={instanceName} review={review} onChange={refreshCapture} />
                  : step.status === "not reached" || step.status === "waiting" || step.status === "running" ? <NotReachedPage key={step.id} step={step} capture={capture} />
                  : <StepFrame key={step.id} step={step} capture={capture} startFilter={route.filter} {...(extractionList(step, capture) ?? {})} />}
                {route.step && route.step !== RULES && !step && <p className="mt-6 text-[13px] text-muted-foreground">This capture has no step {route.step}. The overview shows instead.</p>}
              </main>
            </div>
            {route.piece ? <PiecePanel id={route.piece} capture={capture} close={closePiece} />
              : <SidePanel open={!!panelOpen} title={panelOpen?.title ?? ""} onClose={panelState.close}>{panelOpen?.body}</SidePanel>}
          </TargetContext.Provider>
        </PanelContext.Provider>
      </PieceContext.Provider>
    </NavContext.Provider>
  );
}

// The live state of the capture of the page. checked: the first poll ended. running: the lock names this capture folder.
// version: one more after each poll while the capture runs, and after the poll that sees it end. job: the capture job of
// this server that runs it, for Stop; null for a capture of the command.
type Live = { checked: boolean; running: boolean; version: number; state: InstanceState | null; at: number; job: Job | null };

// One poll of the lock when the page opens. While the lock names this folder, one poll every 2 s. A poll that cannot
// read the lock tries again.
function useLiveCapture(dir: string, traces: string): [Live, (job: Job) => void] {
  const [live, setLive] = useState<Live>({ checked: false, running: false, version: 0, state: null, at: 0, job: null });
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let was = false;
    const instanceDir = instanceOf(traces);
    const poll = async () => {
      const state = await pollInstance(browserReader, instanceDir);
      if (!active) return;
      if (state.state === "unknown" && was) { timer = setTimeout(() => void poll(), 2000); return; }
      const running = state.state === "running" && same(state.dir, dir);
      const job = running ? await workspace<Job | null>("capture-job", { instance: baseName(instanceDir) }).catch(() => null) : null;
      if (!active) return;
      setLive((now) => (!now.checked || running || was ? { checked: true, running, version: now.version + 1, state, at: Date.now(), job } : now));
      was = running;
      if (running) timer = setTimeout(() => void poll(), 2000);
    };
    setLive({ checked: false, running: false, version: 0, state: null, at: 0, job: null });
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [dir, traces]);
  return [live, (job) => setLive((now) => ({ ...now, job }))];
}

// A ref that always holds the latest value, for handlers that must not change.
function useLatest<T>(value: T) {
  const [ref] = useState(() => ({ current: value }));
  ref.current = value;
  return ref;
}

// ---------- words of a capture ----------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The day and the clock of a time: "20 Oct 20:57". It reads the text of the time as clock does, with no time zone change.
function dayClock(iso: string | null): string {
  const match = iso ? /^\d{4}-(\d{2})-(\d{2})T/.exec(iso) : null;
  if (!match) return clock(iso);
  return `${Number(match[2])} ${MONTHS[Number(match[1]) - 1] ?? match[1]} ${clock(iso)}`;
}
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const same = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");

// The dot of a capture by the tone of its result.
const DOT: Record<string, string> = { ok: "bg-ok", bad: "bg-bad", warn: "bg-warn", new: "bg-new", faint: "bg-faint" };
const CaptureDot = ({ tone, className }: { tone: string; className?: string }) => (
  <span aria-hidden className={cn("inline-block size-[7px] shrink-0 rounded-full", DOT[tone] ?? "bg-faint", className)} />
);

// The result of a capture of the page in the words of the summaries: the page knows the stages, so a done addition is done.
const pageResult = (capture: CaptureView) => resultWords({
  status: capture.status, stoppedAfter: capture.stoppedAfter, pieces: capture.pieces.length,
  addition: capture.addition ? { status: capture.addition.status, changed: capture.addition.changed, error: capture.addition.error, at: capture.addition.at } : null,
});

// ---------- the rail ----------

function Rail({ capture, session, route }: { capture: CaptureView; session: SessionSummary; route: CaptureRoute }) {
  const nav = useContext(NavContext);
  return (
    <aside aria-label="the steps of the capture" data-rail
      className="fixed top-14 bottom-0 left-0 z-20 flex w-[248px] flex-col overflow-y-auto border-r border-line-strong bg-rail px-3 pt-4 pb-5">
      <CaptureSwitcher capture={capture} session={session} route={route} />
      <RailItem className="mt-[18px]" selected={!route.step} onClick={() => nav?.openStep(null)} data={{ "data-rail-overview": "" }}>
        <span className="col-span-3">Overview</span>
      </RailItem>
      <RailItem className="mt-0.5" selected={route.step === RULES} onClick={() => nav?.openStep(RULES)} data={{ "data-rail-rules": "" }}>
        <span className="col-span-3">Rules</span>
      </RailItem>
      {capture.stages.map((stage, index) => <RailStage key={stage.id} stage={stage} number={index + 1} capture={capture} route={route} />)}
      <p className="mt-auto px-2.5 pt-5 text-[12px] text-faint">
        <kbd className="font-mono">J</kbd> and <kbd className="font-mono">K</kbd> move between the steps
      </p>
    </aside>
  );
}

function RailItem({ selected, muted, onClick, children, title, data, className }: {
  selected?: boolean; muted?: boolean; onClick?: () => void; children: ReactNode; title?: string; data?: Record<string, string>; className?: string;
}) {
  return (
    <div role="button" tabIndex={0} aria-current={selected ? "page" : undefined} title={title} onClick={onClick} onKeyDown={onClick ? onActivate(onClick) : undefined} {...data}
      className={cn("grid h-[30px] shrink-0 cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-1.5 rounded-[7px] px-2.5 text-[13px]",
        selected ? "bg-muted text-foreground" : cn("hover:bg-card", muted ? "text-faint" : "text-muted-foreground"), className)}>
      {children}
    </div>
  );
}

// A stage in the rail: its number and name and its time; then its steps, each with its number, its name, and its time
// for a model step.
function RailStage({ stage, number, capture, route }: { stage: Stage; number: number; capture: CaptureView; route: CaptureRoute }) {
  const nav = useContext(NavContext);
  const notReached = stage.status === "not reached";
  return (
    <div className="flex shrink-0 flex-col" data-rail-stage={stage.id}>
      <div className="mt-4 grid h-[26px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 px-2.5 text-[13px] font-medium text-faint">
        <span className="truncate" title={stageLabel(stage)}>{number} {railLabel(stage)}</span>
        <span className="font-normal tabular-nums">{notReached ? "not reached" : stage.status === "running" || stage.status === "waiting" ? stage.status : shortDuration(stage.durationMs)}</span>
        <span />
      </div>
      {stage.steps.map((step) => {
        const notReached = step.status === "not reached";
        const live = step.status === "running" || step.status === "waiting";
        const muted = notReached || step.status === "waiting";
        return (
          <RailItem key={step.id} selected={route.step === step.id} muted={muted} onClick={() => nav?.openStep(step.id)}
            title={notReached ? "not reached" : stepSummary(step, capture)} data={{ "data-rail-step": step.id }}>
            <span className="font-mono text-[12px] text-faint tabular-nums">{step.number}</span>
            <span className="truncate">{stepLabel(step)}</span>
            {/* The time of the one step of a stage is the time of the stage: the stage row shows it. */}
            <span className="text-[12px] text-faint tabular-nums">{live ? step.status : step.mode === "model" && !notReached && stage.steps.length > 1 ? shortDuration(step.durationMs) : ""}</span>
          </RailItem>
        );
      })}
      {notReached && stage.line && stage.line.text !== "not reached" && (
        <p className="px-2.5 py-1.5 text-[12px] text-muted-foreground" data-rail-stage-line title={stage.line.text}>
          <span className="line-clamp-2">{stage.line.text.replace(/^not reached: /, "")}</span>
        </p>
      )}
    </div>
  );
}

// The current capture at the top of the rail: its dot, its time over its result, and its place among the captures of
// the session. The menu lists every capture of the session, newest first, each with its result, its pieces and calls.
function CaptureSwitcher({ capture, session, route }: { capture: CaptureView; session: SessionSummary; route: CaptureRoute }) {
  const rows = [...session.captures].reverse();
  const at = rows.findIndex((row) => same(row.dir, capture.dir));
  const result = pageResult(capture);
  const rowResult = (row: CaptureSummary) => (same(row.dir, capture.dir) ? result : resultWords(row));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" data-capture-switcher
          className="grid w-full shrink-0 cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-[9px] border border-line-strong bg-popover px-2.5 py-2 text-left text-[13px] hover:bg-card data-[state=open]:bg-card">
          <CaptureDot tone={result.tone} />
          <span className="flex min-w-0 flex-col gap-px">
            <span className="tabular-nums">{dayClock(capture.startedAt) || "no time"}</span>
            <span className="truncate text-[12px] text-muted-foreground">{result.word}</span>
          </span>
          <span className="text-[12px] text-faint tabular-nums">{at >= 0 ? `${at + 1} of ${rows.length}` : plural(rows.length, "capture", "captures")}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-[260px] rounded-[10px] p-1.5" data-captures-menu>
        {rows.map((row) => {
          const open = same(row.dir, capture.dir);
          const words = rowResult(row);
          return (
            <DropdownMenuItem key={row.dir} title={row.name} data-capture-row data-open={open || undefined}
              onSelect={() => { if (!open) go({ screen: "capture", instance: route.instance, dir: row.dir, piece: null, step: null }); }}
              className={cn("grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 rounded-[7px] px-2.5 py-2", open && "bg-muted")}>
              <CaptureDot tone={words.tone} className="mt-[7px]" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="tabular-nums">{dayClock(row.startedAt ?? row.time) || "no time"}</span>
                <span className="text-[12px] text-muted-foreground">{words.word}</span>
                <span className="text-[12px] text-faint tabular-nums">
                  {row.pieces === null ? "no pieces" : plural(row.pieces, "piece", "pieces")}, {row.calls ? plural(row.calls, "call", "calls") : "no calls"}
                </span>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------- the overview ----------

// The approved reading view: capture summary, whole-proposal decision, then exact saved changes by file.
// Each file keeps its own source and full unchanged text closed until opened.
export function Overview({ capture, review, instance, elapsed, onChange }: { capture: CaptureView; review: AdditionReview | null; instance: string; elapsed: string; onChange?: () => void }) {
  const nav = useContext(NavContext);
  const steps = capture.stages.flatMap((stage) => stage.steps);
  const failedStep = steps.find((step) => step.status === "failed") ?? null;
  const failedStage = capture.stages.find((stage) => stage.status === "failed") ?? null;
  const when = dayClock(capture.startedAt);
  const result = pageResult(capture);
  const byUser = capture.stoppedAfter === USER_STOP;
  const running = capture.status === "running";
  const short = running ? `Running${elapsed ? ` · ${elapsed}` : ""}` : capitalize(result.word);
  const error = capture.error ?? failedStep?.error ?? failedStage?.line?.text ?? null;
  const addition = capture.addition;
  const decided = !!addition && (addition.status === "proposed" || addition.status === "accepted" || addition.status === "rejected" || addition.status === "no-change");
  const measures = captureMeasures(capture);
  const refused = review?.pieces.flatMap((piece) => piece.operations).filter((operation) => !operation.applied).length ?? 0;
  // The marks of the review: the same buttons, bar, and panels as the capture page of the workspace.
  const changes = useMemo(() => (addition ? reviewChanges(handbookReviewFiles(capture, review)) : []), [capture, review, addition]);
  return (
    <MarksProvider instance={instance} dir={capture.dir} changes={changes} editable={addition?.status === "proposed"} enabled={!!addition && !running}>
    <div data-overview>
      <h1 className="mb-2.5 max-w-[860px] text-[22px] leading-[1.3] font-semibold tracking-[-0.015em] text-pretty" data-first-message>
        {capture.title ?? capture.firstMessage ?? `Capture of session ${capture.session}`}
      </h1>
      {capture.description?.description && (
        <p className="max-w-[760px] text-[15px] leading-[1.6] text-pretty text-muted-foreground" data-description>{capture.description.description}</p>
      )}
      {!decided && <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-faint tabular-nums" data-status-line>
        <span className="inline-flex items-center gap-[7px] text-muted-foreground"><CaptureDot tone={result.tone} />{short}</span>
        {when && <span>{when}</span>}
        {refused > 0 && <><span>·</span><span className="text-bad">{plural(refused, "change did", "changes did")} not apply</span></>}
      </p>}
      {decided && <ReviewWarnings capture={capture} review={review} />}
      <ProposalDecision key={capture.dir} instance={instance} capture={capture} onChange={onChange} />

      {capture.status === "failed" && (
        <p className="mt-9 text-[13px] text-pretty break-words whitespace-pre-line text-muted-foreground" data-failed-line>
          {error ?? "The capture did not complete."}{" "}
          {failedStep && (
            <button type="button" onClick={() => nav?.openStep(failedStep.id)}
              className="cursor-pointer rounded-sm text-foreground underline decoration-line-strong underline-offset-[3px] hover:text-muted-foreground">
              Open {failedStep.number}, the step that failed.
            </button>
          )}
        </p>
      )}
      {capture.status === "stopped" && byUser && (
        <p className="mt-9 text-[13px] text-pretty text-muted-foreground" data-stopped-line>
          The user stopped the capture. {capture.pieces.length ? `${plural(capture.pieces.length, "piece was", "pieces were")} kept but not added to the handbook.` : "No pieces were kept."} The handbook did not change.
        </p>
      )}

      {capture.addition && <HandbookReview capture={capture} review={review} instance={instance} />}
      {measures && (
        <p className="mt-10 text-[12.5px] text-faint tabular-nums" data-measures>
          {measures.jev
            ? <>{shortDuration(measures.seconds * 1000)}<br />Claude: {plural(measures.calls, "call", "calls")} · {roundTokens(measures.tokens)} tokens<br />Jev: {plural(measures.jev.calls, "call", "calls")} · {roundTokens(measures.jev.tokens)} tokens</>
            : <>{shortDuration(measures.seconds * 1000)} · {plural(measures.calls, "call", "calls")} · {roundTokens(measures.tokens)} tokens</>}
        </p>
      )}
    </div>
    </MarksProvider>
  );
}

// "82k": the tokens of the foot line, to the nearest thousand.
const roundTokens = (n: number) => (n >= 1_000_000 ? tokens(n) : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

// The old and the new line of a change, with the changed words marked: an update or a supersede has the old line, an
// add has the line before it, faint, and a new file has its new lines only.
function LineDiff({ old, lines, context }: { old: string | null; lines: string[]; context: string | null }) {
  const row = "rounded-[3px] px-1 whitespace-pre-wrap [overflow-wrap:anywhere]";
  const runs = old !== null && lines.length === 1 ? wordDiff(old, lines[0]!) : null;
  return (
    <div className="mt-1.5 rounded-[10px] border border-line bg-popover px-3 py-2.5 font-mono text-[12px] leading-[1.6]" data-line-diff>
      {runs ? <>
        <div className={cn(row, REMOVED)}>{runs.filter((run) => run.op !== "+").map((run, index) => (run.op === "-" ? <del key={index} className={REMOVED_WORDS}>{run.text}</del> : run.text))}</div>
        <div className={cn(row, ADDED)}>{runs.filter((run) => run.op !== "-").map((run, index) => (run.op === "+" ? <ins key={index} className={ADDED_WORDS}>{run.text}</ins> : run.text))}</div>
      </> : <>
        {old !== null && <div className={cn(row, REMOVED)}>{old}</div>}
        {context !== null && <div className={cn(row, "text-faint")}>{context}</div>}
        {lines.map((line, index) => <div key={index} className={cn(row, ADDED)}>{line}</div>)}
      </>}
    </div>
  );
}

// The colors of an added and a removed line, and of the changed words inside them.
const ADDED = "bg-[color-mix(in_oklch,var(--ok)_12%,transparent)] text-[color-mix(in_oklch,var(--ok)_80%,var(--foreground))]";
const REMOVED = "bg-[color-mix(in_oklch,var(--bad)_10%,transparent)] text-[color-mix(in_oklch,var(--bad)_80%,var(--foreground))]";
const ADDED_WORDS = "bg-[color-mix(in_oklch,var(--ok)_26%,transparent)] px-px no-underline";
const REMOVED_WORDS = "bg-[color-mix(in_oklch,var(--bad)_22%,transparent)] px-px no-underline";

// Run one decision at a time. A second call while the first one runs does nothing, so a double click or a key repeat
// cannot decide twice. After a success the lock stays, because the page then reads the decided capture. A failure opens it.
export function runOnce(lock: { current: boolean }, action: () => Promise<void>, failed: (error: unknown) => void): boolean {
  if (lock.current) return false;
  lock.current = true;
  action().catch((error) => { lock.current = false; failed(error); });
  return true;
}

const dockTime = (iso: string | null | undefined) => {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const date = new Date(iso), today = new Date().toDateString() === date.toDateString();
  return today ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : date.toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const OUTCOME_ICON = { accepted: Check, rejected: X, nochange: Minus } as const;

// The dock of an open review in which every part is Bad (the viewer review, 2026-11-15, item 10): Accept would write
// nothing, so the dock says so, and Reject is the main button.
export const AllOutState = () => <span className="dock-state" data-all-out=""><span className="dock-stack"><strong>Every part is out</strong><small>Reject keeps your marks and the reasons.</small></span></span>;

// The decision of a locked capture in the dock: the outcome mark, who decided and when (decidedLine), the reason of a
// rejection, and for an automatic part why and for which agent.
export function DecidedState({ outcome, part, at, rejection }: { outcome: { word: string; kind: "accepted" | "rejected" | "nochange" }; part: CapturePart | null; at: string | null | undefined; rejection: string }) {
  const OutcomeIcon = OUTCOME_ICON[outcome.kind];
  const decided = decidedLine(outcome, part, at), time = dockTime(at);
  return <span className="dock-state" data-addition-state data-decided-by={part?.automatic && outcome.kind === "accepted" ? "gcontext" : undefined}><span className="done-mark" data-outcome={outcome.kind} aria-hidden="true"><OutcomeIcon size={17} /></span>
    <span className="dock-stack"><strong>{decided.title}</strong>{outcome.kind === "rejected" && <small data-rejection-reason title={rejection || undefined}>{rejection || "No reason"}</small>}
      {decided.detail && <small data-automatic-part="" title={decided.detail}>{decided.detail}</small>}</span>
    {decided.time && time && <span className="dock-time">{time}</span>}</span>;
}

// The Next button of a locked review: the title of the next session to do, and Next (key J).
function NextButton({ next }: { next: NextSession }) {
  if (!next) return <span className="dock-note">No session to do</span>;
  return <><span className="dock-next-title" title={next.title}>{next.title}</span>
    <button type="button" className="dock-button dock-primary dock-large" data-next-session aria-label={`Next: ${next.title}`} aria-keyshortcuts="J" onClick={next.open}>Next<ArrowRight size={17} aria-hidden="true" /><kbd aria-hidden="true">J</kbd></button></>;
}

// The action dock of a capture. A proposal to review: Reject and Accept. One decision applies to the whole proposal.
// After the decision: the outcome, its time, the reason of a rejection, and Next. No key starts a model call here.
// lead: the start of the dock of an open review, the change stepper on the capture page. note: a warning next to
// Reject and Accept, such as the changes that could not be written. retryCapture: start the capture of a failed
// capture again, a model call that only the click on Retry capture starts. A failed fact index uses its own retry.
// part: the part of the conversation that this capture is, from the session row: an automatic part says who accepted
// it, why, and for which agent.
export function ProposalDecision({ instance, capture, onChange, next = null, lead = null, note = null, retryCapture = null, part = null }: {
  instance: string; capture: CaptureView; onChange?: () => void; next?: NextSession; lead?: ReactNode; note?: ReactNode; retryCapture?: (() => Promise<Job>) | null; part?: CapturePart | null;
}) {
  const ruleReview = useReviewContext(instance, capture.dir);
  const [retryJob, setRetryJob] = useState<Job | null>(null);
  const addition = capture.addition;
  const traces = capture.dir.split("/traces/")[0] + "/traces";
  const queue = useGuidedQueue({ instance, traces, onChange: onChange ?? (() => {}) });
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useRef(false);
  const current = queue.job?.queue?.[queue.job.guided?.cursor ?? 0];
  const savedRow = queue.job?.queue?.find((item) => item.dir === capture.dir);
  const finalOutcome = savedRow && ["accepted", "rejected"].includes(savedRow.outcome ?? "") ? savedRow.outcome as "accepted" | "rejected" : null;
  const queued = queue.active && current?.dir === capture.dir && current.outcome === "proposed";
  const queueNext = queued && !queue.job!.guided!.paused && queue.job!.guided!.cursor + 1 < queue.job!.queue!.length;
  const phase = finalOutcome ? "locked" : capturePhase(capture, false);
  const superseded = !!ruleReview.context?.superseded;
  const reviewable = phase === "review" && !superseded;
  const ready = !busy && !queue.busy && queue.loaded && !!ruleReview.context;
  const act = (choice: "accept" | "reject") => runOnce(lock, async () => {
    setBusy(true); setProblem(null);
    if (queued) await queue.decide(choice, choice === "reject" ? reason.trim() || undefined : undefined);
    else {
      await workspace(choice === "accept" ? "addition-accept" : "addition-reject", { instance, dir: capture.dir, ...(choice === "reject" && reason.trim() && { reason: reason.trim() }) });
      window.location.reload();
    }
  }, (error) => { setBusy(false); setProblem(error instanceof Error ? error.message : String(error)); });
  // Accept goes through the Accept panel: it shows what Accept writes with the marks, and Accept and write sends the
  // hash of the marks that it showed. The button, the A key, and the guided queue use it. A refusal shows in the panel.
  const marks = useMarks();
  const counts = markCounts(marks);
  // Every part is Bad: Accept would write nothing, so the main button is Reject (the viewer review, item 10).
  const allOut = counts.total > 0 && counts.out === counts.total;
  const writes = acceptCount(counts);
  const acceptButton = useRef<HTMLButtonElement>(null);
  const [acceptAt, setAcceptAt] = useState<{ x: number; y: number; below: number } | null>(null);
  const openAccept = (event?: { clientX: number; clientY: number }) => {
    const button = acceptButton.current; if (!button) return;
    marks?.show(null);
    setAcceptAt(event ? anchorOf(event, button) : anchorOf({ clientX: 0, clientY: 0 }, button));
  };
  // An Accept that waits for a job of the handbook (the viewer review, item 5): the Accept panel closes, the dock says
  // what runs, and the Accept runs by itself when it ends. Cancel stops the wait; nothing is written.
  const [waiting, setWaiting] = useState<string | null>(null);
  const waitStop = useRef<AbortController | null>(null);
  const acceptWith = async (hash: string) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setProblem(null);
    const stop = new AbortController(); waitStop.current = stop;
    let waited = false;
    const onWait = (message: string | null) => { setWaiting(message); if (message) { waited = true; setAcceptAt(null); } };
    try {
      if (queued) await queue.decide("accept", undefined, hash);
      else { await workspace("addition-accept", { instance, dir: capture.dir, marks: hash }, { onWait, signal: stop.signal }); window.location.reload(); }
    } catch (error) {
      lock.current = false; setBusy(false); setWaiting(null);
      // The panel closed during the wait: the dock shows the error. A Cancel shows nothing.
      if (waited) { const text = error instanceof Error ? error.message : String(error); if (text !== CANCELLED) setProblem(text); return; }
      throw error;
    } finally { waitStop.current = null; }
  };
  // A and R decide only on a proposal to review, never in a field, never on a key repeat. A opens the Accept panel.
  const live = useRef({ ready, rejecting, openAccept, allOut }); live.current = { ready, rejecting, openAccept, allOut };
  useEffect(() => {
    if (!reviewable) return;
    const onKey = (event: KeyboardEvent) => {
      const action = shellKey(keyInput(event), { phase: "review", rejecting: live.current.rejecting });
      if (action !== "accept" && action !== "reject") return;
      event.preventDefault();
      if (!live.current.ready) return;
      if (action === "accept") { if (!live.current.allOut) live.current.openAccept(); } else setRejecting(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reviewable]);
  const canRetry = !retryJob && addition?.status === "failed" && addition.phase === "index" && !queue.active && !superseded && !ruleReview.context?.previous;
  const retry = async () => {
    setBusy(true); setProblem(null);
    try { setRetryJob(canRetry ? await workspace<Job>("index-retry", { instance, dir: capture.dir, confirmed: true }) : await retryCapture!()); }
    catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  };
  const outcome = finalOutcome ? { word: finalOutcome === "accepted" ? "Accepted" : "Rejected", kind: finalOutcome } as const
    : superseded ? { word: "Previous proposal", kind: "nochange" } as const : captureOutcome(capture);
  const rejection = addition?.rejectionReason || (finalOutcome === "rejected" ? reason.trim() : "");
  const time = dockTime(addition?.at ?? capture.startedAt);
  const queuePanel = <GuidedQueuePanel queue={queue} here={capture.dir} />;
  return <div className="dock-content" data-decide aria-busy={busy || queue.busy}>
    {queue.job?.guided && <div className="dock-extra">{queuePanel}</div>}
    {!queue.loaded && <span className="visually-hidden" role="status">Reading queue state.</span>}
    <div className="dock-row" data-dock={reviewable ? "review" : phase === "failed" ? "failed" : "locked"}>
      {reviewable && waiting ? <>
        {lead}
        <span className="dock-wait" data-accept-wait><span className="dock-spinner" aria-hidden="true" /><span className="dock-stack"><strong>{waiting}</strong>
          <small>{`Accept runs by itself when ${waiting.startsWith("A capture") ? "the capture" : "it"} ends. Marks and Reject still work.`}</small></span></span>
        <span className="inspect-spacer" />
        <button type="button" className="dock-button dock-ghost" data-accept-wait-cancel onClick={() => waitStop.current?.abort()}>Cancel</button>
        <button type="button" className="dock-button dock-outline dock-reject-outline" data-reject onClick={() => { waitStop.current?.abort(); setRejecting(true); }}><X size={17} aria-hidden="true" />Reject</button>
      </> : reviewable ? rejecting ? <>
        {lead}
        <DockStatus error={problem} />
        <span className="inspect-spacer" />
        <input className="dock-reason" autoFocus aria-label="Reason (optional)" placeholder="Reason (optional)" maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
        <button type="button" className="dock-button dock-ghost" disabled={busy} onClick={() => setRejecting(false)}>Cancel</button>
        <button type="button" className="dock-button dock-reject dock-large" data-reject disabled={!ready} onClick={() => act("reject")}><X size={17} aria-hidden="true" />{queueNext ? "Reject and next" : "Reject"}</button>
      </> : allOut ? <>
        {lead}
        {marks && <MarkTally />}
        <AllOutState />
        <DockStatus error={problem} />
        <span className="inspect-spacer" />
        {note}
        <button type="button" className="dock-button dock-reject dock-large" data-reject disabled={!ready} aria-keyshortcuts="R" onClick={() => setRejecting(true)}><X size={17} aria-hidden="true" />{queueNext ? "Reject and next" : "Reject"}<kbd aria-hidden="true">R</kbd></button>
      </> : <>
        {lead}
        {marks && <MarkTally />}
        <DockStatus error={problem} />
        <span className="inspect-spacer" />
        {note}
        <button type="button" className="dock-button dock-outline dock-reject-outline" data-reject disabled={!ready} aria-keyshortcuts="R" onClick={() => setRejecting(true)}><X size={17} aria-hidden="true" />Reject<kbd aria-hidden="true">R</kbd></button>
        <button type="button" ref={acceptButton} className="dock-button dock-primary dock-large" data-accept disabled={!ready} aria-keyshortcuts="A" aria-expanded={!!acceptAt} aria-haspopup="dialog"
          onClick={(event) => acceptAt ? setAcceptAt(null) : openAccept(event)}><Check size={17} aria-hidden="true" />
          {queueNext ? "Accept and next" : "Accept"}{writes && <span data-accept-count="">{` writes ${writes}`}</span>}<kbd aria-hidden="true">A</kbd></button>
        {acceptAt && <AcceptPanel instance={instance} dir={capture.dir} anchor={acceptAt} onClose={() => setAcceptAt(null)} accept={acceptWith} />}
      </> : phase === "failed" ? <>
        <span className="dock-state"><span className="done-mark" data-outcome="rejected" aria-hidden="true"><X size={17} /></span><strong>Failed</strong>{time && <span className="dock-time">{time}</span>}</span>
        <DockStatus error={problem} />
        <span className="inspect-spacer" />
        {retryJob ? <ReviewJob instance={instance} dir={capture.dir} initial={retryJob} onDone={onChange ?? (() => {})} onFailed={(failed) => { setRetryJob(null); setProblem(failed.result?.error ?? "The capture did not finish."); }} />
          : canRetry || (retryCapture && !queue.active) ? <button type="button" className="dock-button dock-primary dock-large" data-retry disabled={busy} onClick={() => void retry()}><RefreshCw size={16} aria-hidden="true" />Retry capture</button> : <NextButton next={next} />}
      </> : <>
        <DecidedState outcome={outcome} part={part} at={addition?.at ?? capture.startedAt} rejection={rejection} />
        {outcome.kind === "accepted" && writes && <span className="dock-note" data-accepted-count="">{`Wrote ${writes}`}</span>}
        {addition?.acceptNote && <span className="dock-note" data-accept-note="">{addition.acceptNote}</span>}
        <DockStatus error={problem} />
        <span className="inspect-spacer" />
        <NextButton next={next} />
      </>}
    </div>
    {!queue.job?.guided && queuePanel}
  </div>;
}

// The title of the box of known errors: how many changes of the proposal could not be written.
function failedTitle(warnings: Map<string, Set<string>>): string {
  const count = [...warnings.values()].reduce((all, reasons) => all + reasons.size, 0);
  return count === 1 ? "1 change could not be written" : `${count} changes could not be written`;
}

// Keep known errors visible above the decision and the reading view.
function ReviewWarnings({ capture, review }: { capture: CaptureView; review: AdditionReview | null }) {
  const addition = capture.addition!;
  const model = sideBySide(capture, review);
  const warnings = new Map<string, Set<string>>();
  const warn = (id: string, text: string) => { const set = warnings.get(id) ?? new Set<string>(); set.add(text); warnings.set(id, set); };
  for (const piece of review?.pieces ?? []) {
    const failed = piece.operations.filter((operation) => !operation.applied);
    for (const operation of failed) warn(piece.id, operation.error ?? "The change did not apply.");
    if (!failed.length) for (const error of piece.errors) warn(piece.id, error);
  }
  for (const piece of addition.pieces) if (!warnings.has(piece.id)) for (const error of piece.errors) warn(piece.id, error);
  for (const piece of model.unplaced) warn(piece.piece, "No matching source quote was found. Open the piece for its saved evidence.");
  return <>
    {(warnings.size > 0 || addition.error) && <section className="mt-6 rounded-lg border border-line p-4 text-bad" data-review-warnings role="alert"><h2 className="font-medium">{failedTitle(warnings)}</h2><p className="mt-1 text-sm">The proposal does not hold these changes. Each line names the piece and the reason. The list can miss an omission.</p>{addition.error && <p>{addition.error}</p>}{[...warnings].map(([id, reasons]) => <div className="mt-3" key={id} data-warning-piece={id}><PieceId id={id} />{[...reasons].map((reason) => <p className="mt-1 break-words text-sm" key={reason}>{reason}</p>)}</div>)}</section>}
    {!review && <p role="alert" className="mt-6 text-bad">The review data did not load. Open step 2 for the saved diff and detailed views.</p>}
  </>;
}

// Step 2 keeps its vertical changes and exact saved evidence.
export function ReviewChanges({ capture, review }: { capture: CaptureView; review: AdditionReview | null }) {
  const addition = capture.addition!;
  return <div data-review-changes>
    <ReviewWarnings capture={capture} review={review} />
    {review?.pieces.filter((piece) => piece.operations.length > 0).map((piece) => <section className="mt-6" key={piece.id} data-review-piece={piece.id}><PieceId id={piece.id} />{piece.operations.map((operation, index) => <div key={index} className="mt-3 min-w-0"><p className="break-words font-mono text-sm">{operation.file ?? "No file"}{!operation.applied ? ": change did not apply" : ""}</p><LineDiff old={operation.old} lines={operation.lines} context={operation.context} /></div>)}<SourceQuotes capture={capture} id={piece.id} /></section>)}
    {review && review.pieces.some((piece) => !piece.operations.length) && <section className="mt-6" data-review-no-change><h2 className="text-sm font-medium">No change</h2>{review.pieces.filter((piece) => !piece.operations.length).map((piece) => <div className="mt-3" key={piece.id}><PieceId id={piece.id} />{piece.existing.map((line) => <p className="mt-2 break-words text-sm" key={line.id}>{line.file}: {line.span}</p>)}{!piece.existing.length && <p className="text-sm">{piece.summary ?? "No operation was saved."}</p>}<SourceQuotes capture={capture} id={piece.id} /></div>)}</section>}
    {!review && addition.files.map((file) => <FileChange key={file.path} file={file} pieces={piecesOfFile(addition, file.path)} />)}
  </div>;
}
function SourceQuotes({ capture, id }: { capture: CaptureView; id: string }) {
  const quotes = capture.pieces.find((piece) => piece.id === id)?.quotes ?? [];
  return <div data-source-quotes={id}>{quotes.length ? quotes.map((quote, index) => <blockquote className="mt-3 border-l-2 border-line pl-3 text-sm break-words whitespace-pre-wrap" key={index}><span className="text-faint">{id}, part {quote.part === null ? "unknown" : quote.part + 1}</span><p>{quote.text}</p></blockquote>) : <p className="mt-2 text-sm text-bad">No source quote is available for {id}.</p>}</div>;
}

// ---------- the change to the handbook ----------

// The class of one line of a diff: the file lines faint, a hunk line muted, an added line green, a removed line red.
const lineClass = (line: string) => line.startsWith("+++") || line.startsWith("---") || line.startsWith("diff ") || line.startsWith("index ") ? "text-faint"
  : line.startsWith("@@") ? "text-muted-foreground" : line.startsWith("+") ? ADDED : line.startsWith("-") ? REMOVED : "";

// The diff of one file, without its file lines: the hunks.
function Diff({ diff }: { diff: string }) {
  const lines = diff.split("\n").filter((line) => !line.startsWith("+++") && !line.startsWith("---") && !line.startsWith("index "));
  if (!lines.some((line) => line.trim())) return null;
  return (
    <pre className="mt-3 overflow-x-auto rounded-[10px] border border-line bg-popover p-3 font-mono text-[12px] leading-[1.6]" data-diff>
      {lines.map((line, index) => <div key={index} className={cn("whitespace-pre-wrap [overflow-wrap:anywhere]", lineClass(line))}>{line || " "}</div>)}
    </pre>
  );
}

// The change to the handbook (step 2) of a capture of a handbook instance (src/gateway/): one Accept and one
// Reject for the whole proposal (the maintainer, 2026-10-25: no approval of single pieces), then the change grouped by file, each
// file with the pieces that changed it and its diff, then the pieces that changed nothing in one closed list, and the
// operations that did not apply. Accept writes the files only when they did not change since the proposal.
function AdditionPage({ step, capture, instance, review, onChange }: { step: StepView; capture: CaptureView; instance: string; review: AdditionReview | null; onChange?: () => void }) {
  const addition = step.result.kind === "addition" ? step.result.addition : capture.addition!;
  const [showNoChange, setShowNoChange] = useState(false);
  const measures = addition.calls === null ? "" : `${plural(addition.calls, "call", "calls")}, ${shortDuration((addition.seconds ?? 0) * 1000)}, ${tokens(addition.tokens ?? 0)} tokens${addition.jevTokens !== null ? `; Jev: ${plural(addition.jevCalls ?? 0, "call", "calls")}, ${tokens(addition.jevTokens)} tokens` : ""}`;
  // The files of the proposal: each with its diff, its pieces, and its counts.
  const files = addition.changed.map((path) => addition.files.find((file) => file.path === path) ?? { path, diff: "", added: 0, removed: 0 });
  const unchanged = piecesWithNoChange(addition);
  const changedBy = addition.pieces.length - unchanged.length;
  return (
    <div data-addition={addition.status}>
      <p className="text-[13px] text-pretty text-faint tabular-nums">
        <span className="font-mono text-[12px]">{step.number}</span> · {stageLabel(capture.stages[1]!)} · <span className="text-muted-foreground">{stepLabel(step)}</span>{measures && <> · {measures}</>}
      </p>
      <h2 className="mt-4 text-[22px] leading-[1.3] font-semibold tracking-[-0.015em]">
        {addition.changed.length ? `${plural(addition.changed.length, "file", "files")} changed by ${plural(changedBy, "piece", "pieces")}` : "No change to the handbook"}
      </h2>
      <p className="mt-1.5 text-[13px] text-muted-foreground" data-addition-counts>
        {plural(addition.pieces.length, "piece", "pieces")} of the extraction. {unchanged.length ? `${unchanged.length} changed nothing. ` : ""}{addition.errors.length ? `${plural(addition.errors.length, "operation", "operations")} did not apply.` : ""}
      </p>
      <ReviewChanges capture={capture} review={review} />
      <ProposalDecision key={capture.dir} instance={instance} capture={capture} onChange={onChange} />

      {files.map((file) => <FileChange key={file.path} file={file} pieces={piecesOfFile(addition, file.path)} />)}

      {unchanged.length > 0 && (
        <section className="mt-12" data-addition-no-change>
          <button type="button" aria-expanded={showNoChange} onClick={() => setShowNoChange(!showNoChange)} data-toggle-no-change
            className="flex h-7 cursor-pointer items-center gap-2 rounded-[7px] text-[13px] font-medium text-faint hover:text-foreground">
            {showNoChange ? "Hide the" : "Show the"} {plural(unchanged.length, "piece", "pieces")} that changed nothing
          </button>
          {showNoChange && unchanged.map((piece) => <PieceLine key={piece.id} piece={piece} />)}
        </section>
      )}
      {addition.errors.length > 0 && (
        <section className="mt-12" data-addition-errors>
          <h3 className="mb-1 text-[13px] font-medium text-faint">Operations that did not apply <span className="tabular-nums">{addition.errors.length}</span></h3>
          {addition.pieces.filter((piece) => piece.errors.length).map((piece) => (
            <div key={piece.id} className="-mx-3 rounded-[10px] border-t border-line px-3 py-3" data-addition-error={piece.id}>
              <PieceId id={piece.id} />
              {piece.errors.map((error, index) => <p key={index} className="mt-1 text-[12.5px] text-pretty break-words text-muted-foreground">{errorWords(error)}</p>)}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

// The words of an error of an operation: the reason after the JSON of the operation, when the error has the two.
function errorWords(error: string): string {
  const at = error.lastIndexOf(": the ");
  return at > 0 && error.startsWith("{") ? error.slice(at + 2) : error;
}

// One file of the proposal: its path, the count of pieces and lines, the pieces that changed it with their summary, and
// its diff.
function FileChange({ file, pieces }: { file: { path: string; diff: string; added: number; removed: number }; pieces: AdditionPiece[] }) {
  const lines = [file.added ? `+${file.added}` : "", file.removed ? `-${file.removed}` : ""].filter(Boolean).join(" ");
  return (
    <section className="mt-12" data-addition-file={file.path}>
      <h3 className="flex flex-wrap items-baseline gap-x-3 text-[14px] font-medium">
        <span className="font-mono text-[13px]">{file.path}</span>
        <span className="text-[13px] font-normal text-faint tabular-nums">{plural(pieces.length, "piece", "pieces")}{lines ? ` · ${lines} lines` : ""}</span>
      </h3>
      <div className="mt-2">
        {pieces.map((piece) => <PieceLine key={piece.id} piece={piece} />)}
      </div>
      <Diff diff={file.diff} />
    </section>
  );
}

// One piece of the proposal in a file: its ID (a click opens the piece modal) and the words of the call.
function PieceLine({ piece }: { piece: AdditionPiece }) {
  return (
    <div className="-mx-3 grid grid-cols-[minmax(0,1fr)] gap-y-0.5 rounded-[10px] border-t border-line px-3 py-2.5" data-addition-piece={piece.id}>
      <PieceId id={piece.id} />
      {piece.summary && <p className="text-[12.5px] text-pretty text-muted-foreground">{piece.summary}</p>}
    </div>
  );
}

// The ID of a piece as a quiet mono button that opens the piece modal.
function PieceId({ id }: { id: string }) {
  const openPiece = useContext(PieceContext);
  return (
    <button type="button" onClick={() => openPiece(id)} data-piece-link={id}
      className="w-fit cursor-pointer rounded-sm font-mono text-[12px] text-foreground underline-offset-[3px] hover:underline">{id}</button>
  );
}

// ---------- the rules ----------

// "a fact or an outcome", "a fact, an outcome, or a decision".
const orList = (items: string[]) => items.length < 3 ? items.join(" or ") : `${items.slice(0, -1).join(", ")}, or ${items[items.length - 1]}`;

// The rules of the handbook, their own page: the rules every capture follows, not a step. Each keep line as its
// sentence, with what this capture kept under it on the right (nothing when no piece of this capture used the line),
// then each drop line as its sentence.
function RulesPage({ capture }: { capture: CaptureView }) {
  const kept = capture.stages.flatMap((stage) => stage.steps).find((step) => step.id === "kept") ?? null;
  const lines = capture.lines;
  const keptAs = (id: string) => {
    const types = [...new Set(capture.pieces.filter((piece) => piece.line === id).map((piece) => withArticle(piece.type)))];
    return types.length ? `kept as ${orList(types)}` : "";
  };
  const noKeepLine = capture.pieces.filter((piece) => piece.line === null);
  const noKeepLineTypes = [...new Set(noKeepLine.map((piece) => withArticle(piece.type)))];
  const row = "-mx-3 rounded-[10px] border-t border-line px-3 py-3 text-pretty";
  return (
    <div data-rules-page>
      <h1 className="mb-2.5 text-[22px] leading-[1.3] font-semibold tracking-[-0.015em]">Rules</h1>
      <p className="text-[13px] text-pretty text-muted-foreground">
        The rules of {capture.instance ?? "this handbook"}, as this capture read them. Keep lines guide what matters most. A piece can have no keep line. Drop lines name what to drop.
        {kept && ` The call of ${kept.number} reads them with the source.`}
      </p>
      {!lines ? <p className="mt-10 text-muted-foreground">No rules to show: units.json of this capture is missing or holds no lines.</p>
        : !lines.keep.length && !lines.ban.length ? <p className="mt-10 text-muted-foreground">No keep lines and no drop lines.</p>
        : (
          <>
            <section className="mt-10" data-rules-keep>
              <h2 className="mb-1 text-[13px] font-medium text-faint">Keep</h2>
              {lines.keep.length ? lines.keep.map((line) => (
                <div key={line.id} className={cn(row, "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4")} data-rules-line={line.id}>
                  <span>{line.text || <span className="text-muted-foreground">no text</span>}</span>
                  <span className="text-[13px] whitespace-nowrap text-faint">{keptAs(line.id)}</span>
                </div>
              )) : <p className="py-2.5 text-muted-foreground">The rules have no keep lines.</p>}
              {noKeepLine.length > 0 && (
                <div className={cn(row, "grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4")} data-rules-line="no-keep-line">
                  <span>No keep line</span>
                  <span className="text-[13px] whitespace-nowrap text-faint">kept as {orList(noKeepLineTypes)}</span>
                </div>
              )}
            </section>
            <section className="mt-10" data-rules-ban>
              <h2 className="mb-1 text-[13px] font-medium text-faint">Drop</h2>
              {lines.ban.length ? lines.ban.map((line) => (
                <div key={line.id} className={row} data-rules-line={line.id}>{line.text || <span className="text-muted-foreground">no text</span>}</div>
              )) : <p className="py-2.5 text-muted-foreground">The rules have no drop lines.</p>}
            </section>
          </>
        )}
    </div>
  );
}
