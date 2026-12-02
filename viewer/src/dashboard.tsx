import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { analysisMark } from "../server/contract.js";
import type { HealthEstimate, HealthRun, HealthSession, HealthView } from "../server/contract.js";
import type { DashboardErrorGroup, DashboardHealthView } from "../server/dashboard-data.js";
import type { SessionView } from "../server/session-data.js";
import { routeHash } from "./common.tsx";
import { usePlaceState } from "./keep-place.ts";
import { ArrowLink, Empty, NOT_ENDED, PageError, PageLoading, Word, count, lasting, message, plural, reportTime, useAgain, useCopy, usePhone } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";
import { ToolButton, sessionTool } from "./session-page.tsx";
import { Benchmarks, benchmarkFailures, type BenchFailure, type BenchControls, useBenchmarks } from "./dashboard-benchmarks.tsx";
import { RequestInspector } from "./dashboard-requests.tsx";
import fixTemplate from "./dashboard-fix.md?raw";
import "./dashboard.css";

import { markWord, SetupLine, useHealth, WAITS, type HealthTarget } from "./project-health.tsx";

export { markWord, projectLine, ProjectRows, REASONS, RowScore, SETUP, SetupLine, useHealth, useHealthRows, WAITS, type HealthRows, type HealthTarget } from "./project-health.tsx";
export { reportTime, useCopy };
const sessionsOf = (value: number) => plural(value, "session", "sessions");

// ---------- the analysis ----------

// What waits for an analysis, and the run of one. The estimate is a question to context-health with no model call. A
// run with calls starts only from the Start button of the question. The server keeps the run of a project, so a page
// that comes back follows it. A run can be stopped.
// lost: the page asked how a run stands and the viewer did not answer LOST times in a row. The run may still go on.
type Phase = "idle" | "asking" | "running" | "failed" | "lost";
// auto: the choice of the question to analyze each new session when it ends, for a project that has no choice yet.
// again: after lost, ask the viewer again how the run stands.
export type Analysis = { estimate: HealthEstimate | null; looking: boolean; problem: string | null; phase: Phase; run: HealthRun; open: () => void; close: () => void; start: (calls: boolean, auto?: boolean) => Promise<void>; stop: () => Promise<void>; again?: () => void };
const POLL_MS = 1500, LOST = 4;
function useAnalysis(target: HealthTarget, key: string, ready: boolean, reload: () => Promise<void>): Analysis {
  const [estimate, setEstimate] = useState<HealthEstimate | null>(null), [problem, setProblem] = useState<string | null>(null), [looking, setLooking] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [run, setRun] = useState<HealthRun>({ state: "none" });
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  // fresh: ask the command again, and do not take the answer of the last minute.
  const ask = useCallback(async (fresh = false) => {
    setLooking(true);
    try { const answer = await workspace<HealthEstimate>("health-estimate", { ...target, ...(fresh && { fresh: true }) }); if (live.current) { setEstimate(answer); setProblem(null); } }
    catch (failure) { if (live.current) { setEstimate(null); setProblem(message(failure)); } }
    finally { if (live.current) setLooking(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const follow = useCallback(async (first: HealthRun) => {
    let now = first, misses = 0;
    setRun(now); setPhase("running");
    while (now.state === "running") {
      await new Promise((done) => window.setTimeout(done, POLL_MS));
      if (!live.current) return;
      // A failed ask is asked again at the next turn. After LOST failures in a row the page says that it lost the viewer.
      try { now = await workspace<HealthRun>("health-job", target); misses = 0; }
      catch { misses += 1; if (misses >= LOST) { if (live.current) setPhase("lost"); return; } }
      if (live.current) setRun(now);
    }
    if (!live.current) return;
    if (now.state === "failed") { setPhase("failed"); return; }
    await reload();
    if (live.current) { setPhase("idle"); void ask(true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload, ask]);
  // A run that started before this page opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { workspace<HealthRun>("health-job", target).then((now) => { if (live.current && now.state === "running") void follow(now); }, () => undefined); }, [key]);
  useEffect(() => { if (ready) void ask(); }, [ready, ask]);
  const start = async (calls: boolean, auto?: boolean) => {
    // The phase changes at the click, so a second click starts nothing.
    setRun({ state: "running", calls, sessions: estimate?.sessions ?? 0 }); setPhase("running");
    try { await follow(await workspace<HealthRun>("health-run", { ...target, calls, sessions: estimate?.sessions ?? 0, ...(calls && { confirmed: true }), ...(auto !== undefined && { auto }) })); }
    catch (failure) {
      // A run of this project that goes on elsewhere: the page follows it. Else the page says what failed.
      let now: HealthRun = { state: "none" };
      try { now = await workspace<HealthRun>("health-job", target); } catch { /* the failure below stands */ }
      if (!live.current) return;
      if (now.state === "running") { void follow(now); return; }
      setRun({ state: "failed", error: message(failure) }); setPhase("failed");
    }
  };
  const stop = async () => { try { await workspace<HealthRun>("health-stop", target); } catch { /* the run says how it ended */ } };
  // After lost: the viewer answers again. A run that goes on is followed, else the page reads the report again.
  const again = () => {
    setPhase("running");
    workspace<HealthRun>("health-job", target).then((now) => {
      if (!live.current) return;
      if (now.state === "running") void follow(now);
      else void reload().then(() => { if (live.current) { setRun(now); setPhase(now.state === "failed" ? "failed" : "idle"); void ask(true); } });
    }, () => { if (live.current) setPhase("lost"); });
  };
  // The question asks again what would run: sessions can end between the open of the page and the click.
  return { estimate, looking, problem, phase, run, open: () => { setPhase("asking"); void ask(true); }, close: () => setPhase("idle"), start, stop, again };
}

const ANALYSIS_PURPOSE = "It reads the session records to see what files and facts the agent needed and what it found, then updates the context health score and the list of errors.";

export function askLine(estimate: HealthEstimate): string {
  return `Analyze ${sessionsOf(estimate.sessions)}? ${ANALYSIS_PURPOSE}`;
}

function AnalysisAction({ view, analysis, setAuto, target }: { view: HealthView; analysis: Analysis; setAuto?: (on: boolean) => Promise<unknown>; target?: HealthTarget }) {
  const { phase, run, estimate, looking, problem } = analysis;
  const [also, setAlso] = useState(false), [busy, setBusy] = useState(false), [failure, setFailure] = useState<string | null>(null);
  const sessions = estimate?.sessions ?? 0;
  const auto = view.auto.on === true;
  const turnOff = async () => {
    if (!setAuto) return;
    setBusy(true); setFailure(null);
    try { await setAuto(false); } catch (error) { setFailure(message(error)); } finally { setBusy(false); }
  };
  return <div className="dash-action">
    {(phase === "idle" || phase === "asking") && <>
      {phase === "idle" && sessions > 0 && !problem && <button type="button" className="page-main-act" onClick={() => { setAlso(false); analysis.open(); }} data-dash-analyze="">Analyze {sessionsOf(sessions)}</button>}
      {phase === "asking" && <div className="dash-confirm" data-dash-ask="" aria-busy={looking || undefined}>
        {!!sessions && !problem && estimate && <>
          <p>{askLine(estimate)}</p>
          {!auto && <label className="dash-also"><input type="checkbox" checked={also} onChange={(event) => setAlso(event.target.checked)} data-dash-also="" />Analyze when a Claude Code session ends</label>}
          <button type="button" className="page-main-act" disabled={looking} onClick={() => void analysis.start(true, !auto && (also || view.auto.on === null) ? also : undefined)} data-dash-start="">Start</button>
        </>}
        <button type="button" className="page-quiet" onClick={analysis.close}>Cancel</button>
      </div>}
      {problem ? <p className="page-problem" role="alert">{problem}</p> : looking && (phase === "asking" || !estimate) ? <p className="dash-run" role="status" data-dash-looking=""><i aria-hidden="true" />Looking for sessions to analyze</p>
        : estimate && !sessions && <p>No sessions wait for an analysis.</p>}
    </>}
    {phase === "running" && <div className="dash-active" data-dash-run="">
      <p className="dash-run" role="status"><i aria-hidden="true" />{run.sessions ? `Analyzing ${sessionsOf(run.sessions)}` : "Analyzing sessions"}</p>
      <button type="button" className="page-act" onClick={() => void analysis.stop()} data-dash-stop="">Stop</button>
    </div>}
    {phase === "failed" && <>
      <p className="page-problem" role="alert">{run.error ?? "The analysis did not finish."}</p>
      <button type="button" className="page-quiet" onClick={analysis.close}>Close</button>
    </>}
    {phase === "lost" && <>
      <p className="page-problem" role="alert" data-dash-lost="">The viewer could not read the analysis status. The analysis may still be going.</p>
      <button type="button" className="page-quiet" onClick={analysis.again} data-dash-again="">Try again</button>
    </>}
    {auto && <div className="dash-auto-on" data-dash-auto="on"><span>Analysis starts when a Claude Code session ends.</span><button type="button" className="page-quiet" disabled={busy || !setAuto} onClick={() => void turnOff()}>Turn off</button></div>}
    {failure && <p className="page-problem" role="alert">{failure}</p>}
    {target && <RequestInspector target={target} operation="analysis" />}
  </div>;
}

function Score({ view }: { view: DashboardHealthView }) {
  const [open, setOpen] = usePlaceState("how", false);
  const math = view.scoreMath, score = view.score ?? view.scoreEstimate;
  const estimated = view.score == null && view.scoreEstimate != null;
  return <div className="dash-summary-score">
    <h2>Context health</h2>
    {score == null ? <>
      <p className="dash-summary-value" data-dash-noscore=""><strong>No score yet</strong></p>
      <p className="dash-score-reason" data-dash-score-reason="">{view.state === "tool-missing" ? "This project needs context-health to show a score." : view.scoreReason}</p>
    </> : <p className="page-number" data-dash-score=""><b>{count(score)}</b><span>of 100</span>{estimated ? <span>Estimate</span> : <i className="dash-score-dot" data-level={view.label} aria-hidden="true" />}</p>}
    <details className="page-more dash-score-how" data-dash-how="" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>How this is scored</summary>
      <div className="dash-explanation">
        {estimated && view.scoreReason && <p data-dash-score-reason="">{view.scoreReason}</p>}
        {math && math.needs > 0 ? <>
          <p>{count(math.needs)} times a session needed a file or fact. {count(math.full)} were found at the start or one link away (one point each), {count(math.half)} after more links or a search (half a point each), and {count(math.missed)} were missed (no points).</p>
          <p data-dash-score-math="">{count(math.full)} + {count(math.halfPoints)} = {count(math.points)} of {count(math.needs)} = {count(math.percent)}%, minus {count(math.penalty)} for start files never used.</p>
        </> : <p>The score gives one point for a need met at the start or one link away, half a point for a need met after more links or a search, and no points for a missed need. Unused start files can lower it.</p>}
        <ul>
          <li>At least 20 recorded needs are needed to calculate a score.</li>
          <li>To confirm the score, sessions with a commit must include at least 10 needs found directly and 10 that were slow to find or missed.</li>
          <li>In those sessions, needs close to the start must lead to fewer searches and no more typed rules.</li>
        </ul>
      </div>
    </details>
  </div>;
}

const ERROR_LABELS: Record<DashboardErrorGroup["kind"], string> = {
  missed: "Needed but not found",
  far: "Needed but far",
  links: "Broken or missing links",
  rules: "Rules missing from files",
  unused: "Start files never used",
};

export function fixPrompt(groups: DashboardErrorGroup[], failed: BenchFailure[]): string {
  const sections: string[] = [];
  if (failed.length) sections.push("## Failed benchmark questions\n\n" + failed.map(({ question, expected, answer, citedFile }) =>
    `- Question: ${question}\n  Expected answer: ${expected}\n  Agent's answer: ${answer ?? "No answer recorded"}${citedFile ? `\n  Cited file: ${citedFile}` : ""}`).join("\n"));
  for (const { kind, items } of groups) {
    if (!items.length) continue;
    sections.push(`## ${ERROR_LABELS[kind]}\n\n` + items.map(({ text, paths }) =>
      `- ${text}${paths.length ? ` (Files: ${paths.join(", ")})` : ""}`).join("\n"));
  }
  return fixTemplate.trim().replace("{{errors}}", () => sections.join("\n\n"));
}

function ErrorText({ text, paths }: DashboardErrorGroup["items"][number]) {
  const files = [...new Set(paths.filter(Boolean))].sort((a, b) => b.length - a.length);
  const escaped = files.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = escaped.length ? text.split(new RegExp(`(${escaped.join("|")})`, "g")) : [text];
  const rest = files.filter((name) => !parts.includes(name));
  return <>{parts.map((part, index) => files.includes(part) ? <code key={index}>{part}</code> : part)}{rest.length > 0 && <> ({rest.map((name, index) => <Fragment key={name}>{index > 0 && ", "}<code>{name}</code></Fragment>)})</>}</>;
}

type ErrorItem = DashboardErrorGroup["items"][number];
type Occasion = NonNullable<ErrorItem["evidence"]>[number];

function OccasionTool({ project, session, readId }: { project: string; session: string; readId: string }) {
  return <ToolButton tool={sessionTool(project, session, readId)} />;
}

function Finding({ item, kind, project, showContext }: { item: ErrorItem; kind: DashboardErrorGroup["kind"]; project: string; showContext: boolean }) {
  const [open, setOpen] = usePlaceState(`finding ${kind} ${item.text}`, false);
  if (!item.evidence?.length) return <ErrorText {...item} />;
  const sessions = new Map<string, Occasion[]>();
  for (const occasion of item.evidence) {
    const group = sessions.get(occasion.sessionId) ?? [];
    group.push(occasion);
    sessions.set(occasion.sessionId, group);
  }
  return <details className="page-more dash-finding" data-dash-finding="" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><span><ErrorText {...item} /></span></summary>
    {open && <div className="dash-evidence">
      {[...sessions].map(([session, occasions]) => {
        const { title, date } = occasions[0]!;
        return <div key={session} className="dash-evidence-session" data-dash-evidence-session={session}>
          <div className="dash-evidence-title"><strong>{title}</strong>{date && <time dateTime={date}>{reportTime(date)}</time>}</div>
          <ul>{occasions.map(({ goal, message, thread, read, readId }, index) => {
            const where = [message === null ? null : `Message ${count(message)}`, thread === "main" ? "Main agent" : thread?.startsWith("agent:") ? "Subagent" : null, read ? "File read" : null].filter(Boolean).join(" · ");
            return <li key={index} data-dash-occasion="">
              {goal && <p>{goal}</p>}
              {where && <p className="page-dim">{where}</p>}
              {showContext && readId && <OccasionTool project={project} session={session} readId={readId} />}
            </li>;
          })}</ul>
        </div>;
      })}
      {item.evidence.length < item.count && <p className="page-dim">Session details for {count(item.evidence.length)} of {count(item.count)} occasions.</p>}
    </div>}
  </details>;
}

function ErrorGroup({ title, kind, entries }: { title: string; kind: string; entries: React.ReactNode[] }) {
  const phone = usePhone();
  const [all, setAll] = usePlaceState(`errors ${kind}`, false);
  const limit = phone ? 2 : 3;
  return <div className="dash-error-group" data-dash-error-group={kind}>
    <h3>{title}</h3>
    <ul className="page-list">{entries.slice(0, all ? entries.length : limit).map((value, index) => <li key={index}>{value}</li>)}</ul>
    {!all && entries.length > limit && <button type="button" className="page-quiet" onClick={() => setAll(true)}>{count(entries.length - limit)} more</button>}
  </div>;
}

function Errors({ groups, failed, report, project, showContext }: { groups: DashboardErrorGroup[]; failed: BenchFailure[]; report: boolean; project: string; showContext: boolean }) {
  return <section className="dash-block" aria-labelledby="dash-errors" data-dash-errors="">
    <div className="page-head"><h2 id="dash-errors">What is wrong</h2></div>
    {failed.length > 0 && <ErrorGroup title="Failed benchmark questions" kind="benchmarks" entries={failed.map(({ question, expected, answer }) =>
      <div className="dash-failed"><strong>{question}</strong><p><span>Expected: </span>{expected}</p><p><span>Answered: </span>{answer ?? "No answer recorded"}</p></div>)} />}
    {groups.filter(({ items }) => items.length).map(({ kind, items }) => <ErrorGroup key={kind} kind={kind} title={ERROR_LABELS[kind]} entries={items.map((item) => <Finding key={item.text} item={item} kind={kind} project={project} showContext={showContext} />)} />)}
    {!failed.length && !groups.some(({ items }) => items.length) && <Empty>{report ? "No errors found." : "Analyze sessions to find errors in the project context."}</Empty>}
  </section>;
}

export const moreOf = (left: number, step: number) => left > step ? `Show ${count(step)} more of ${count(left)}` : `Show ${count(left)} more`;

export function topFileReads(turns: SessionView["turns"]) {
  const files = new Map<string, { label: string; tokens: number | null; unmeasured: boolean }>();
  for (const turn of turns) for (const read of turn.reads) {
    if (read.how !== "read" || !read.path) continue;
    const file = files.get(read.label) ?? { label: read.label, tokens: null, unmeasured: false };
    if (read.tokens === null) file.unmeasured = true;
    else file.tokens = (file.tokens ?? 0) + read.tokens;
    files.set(read.label, file);
  }
  return [...files.values()].sort((a, b) => (b.tokens ?? -1) - (a.tokens ?? -1) || a.label.localeCompare(b.label)).slice(0, 5);
}

function SessionReads({ project, session }: { project: string; session: string }) {
  const [view, setView] = useState<SessionView | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    workspace<SessionView | { error: string }>("session-view", { project, session }).then((result) => {
      if (!live) return;
      if ("error" in result) setProblem(result.error);
      else setView(result);
    }, (failure) => {
      if (live) setProblem(message(failure));
    });
    return () => { live = false; };
  }, [project, session]);
  const reads = view && topFileReads(view.turns);
  return <div className="dash-session-detail">
    {problem ? <p className="page-problem" role="alert">{problem}</p> : !reads ? <p role="status">Loading session reads</p>
      : reads.length ? <ul aria-label="Top files read">{reads.map((row) => <li key={row.label}><code>{row.label}</code><span>{row.tokens === null ? "Not measured" : `${count(row.tokens)} tokens${row.unmeasured ? " measured" : ""}`}</span></li>)}</ul>
      : <Empty>No file reads.</Empty>}
    <ArrowLink href={routeHash({ screen: "project", key: project, view: "session", id: session })}>Open full session</ArrowLink>
  </div>;
}

function SessionRow({ view, session, estimate, heavy }: { view: HealthView; session: HealthSession; estimate: HealthEstimate | null; heavy: boolean }) {
  const [open, setOpen] = usePlaceState(`session ${session.id}`, false);
  const mark = analysisMark(session.id, estimate);
  const unended = !!session.open && !session.reads;
  const right = unended ? <Word data-dash-open="">{NOT_ENDED}</Word>
    : mark && "waits" in mark ? <Word data-dash-waits-row="">{WAITS}</Word>
    : session.fresh ? <Word>{markWord(mark, view.limit) ?? (!view.at ? "Not analyzed yet" : session.start > view.at ? "Newer than the report" : "Not in the report")}</Word>
    : session.reads ? <>{heavy && <Word tone="warn">Heavy</Word>}{count(session.readTokens)} tokens of files read</> : "No file read";
  return <li data-dash-session={session.id} data-scored={session.scored ? "" : undefined}>
    <button className="dash-session-row" type="button" onClick={() => setOpen(!open)} aria-expanded={open} data-dash-session-toggle="">
      <b><i className="page-mark" data-off={session.scored ? undefined : ""} aria-label={session.scored ? (view.state === "score" ? "In the score" : "Analyzed") : undefined} role={session.scored ? "img" : undefined} /><span>{session.title}</span>{session.open && !unended && <Word data-dash-open="">{NOT_ENDED}</Word>}</b>
      <time dateTime={session.start}>{reportTime(session.start)}</time>
      <span>{right}</span><ChevronDown size={15} aria-hidden="true" />
    </button>
    {open && <SessionReads project={view.key} session={session.id} />}
  </li>;
}

function Sessions({ view, estimate }: { view: HealthView; estimate: HealthEstimate | null }) {
  const [limit, setLimit] = usePlaceState("sessions", usePhone() ? 4 : SESSIONS);
  const [order, setOrder] = usePlaceState<"date" | "tokens">("order", "date");
  const sessions = order === "tokens" ? [...view.recent].sort((a, b) => b.readTokens - a.readTokens) : view.recent;
  const heavy = heavyOf(view.recent);
  const left = sessions.length - limit;
  const sort = (value: "date" | "tokens", label: string) => <button type="button" aria-pressed={order === value} onClick={() => setOrder(value)} data-dash-sort={value}>{label}</button>;
  return <section className="dash-block dash-sessions" aria-labelledby="dash-sessions">
    <div className="page-head"><h2 id="dash-sessions">Sessions</h2>{sessions.length > 1 && <div className="dash-sort" role="group" aria-label="Order of the sessions">{sort("date", "Newest")}{sort("tokens", "Most tokens read")}</div>}</div>
    {sessions.length > 0 ? <ul className="page-list">{sessions.slice(0, limit).map((session) =>
      <SessionRow key={session.id} view={view} session={session} estimate={estimate} heavy={heavy(session)} />)}</ul> : <Empty>No sessions yet.</Empty>}
    {left > 0 && <button type="button" className="page-quiet" onClick={() => setLimit((value) => value + SESSIONS * 2)} data-dash-older="">{moreOf(left, SESSIONS * 2)}</button>}
  </section>;
}

const NO_BENCHMARKS: BenchControls = { state: null, run: { state: "none" } };

export function DashboardPage({ view, analysis, setAuto, problem, target, bench = NO_BENCHMARKS }: {
  view: DashboardHealthView; analysis: Analysis; setAuto?: (on: boolean) => Promise<unknown>; problem?: string | null; target?: HealthTarget; bench?: BenchControls;
}) {
  const groups = view.errors ?? [];
  const failed = benchmarkFailures(bench.state);
  const copy = useCopy(fixPrompt(groups, failed));
  const hasErrors = failed.length > 0 || groups.some(({ items }) => items.length > 0);
  const waitingForBenchmarks = bench.available && (!bench.state || !!bench.problem);
  const tool = view.state !== "tool-missing";
  const [setupOpen, setSetupOpen] = usePlaceState("start a handbook", false);
  useEffect(() => { document.title = `${view.name} · Dashboard`; }, [view.name]);
  return <main className="page-main dash-page" data-dash={view.state}>
    <h1>Dashboard</h1>
    {problem && <p className="page-problem" role="alert">gcontext could not read the report again. {problem}</p>}
    <section className="page-panel dash-summary" aria-label="Context health">
      <Score view={view} />
    </section>
    {tool && <div className="dash-actions">
      <AnalysisAction view={view} analysis={analysis} setAuto={setAuto} target={target} />
      <div className="dash-action">
        <button type="button" className="page-act" disabled={!hasErrors || waitingForBenchmarks} onClick={() => void copy.copy()} data-dash-copy-fix="">{copy.copied ? "Copied" : "Copy the fix prompt"}</button>
        <p>Gives your agent every error below to fix in the files of the project.</p>
        {bench.problem && <p className="page-problem" role="alert">Copy needs the benchmark results.</p>}
        {copy.failed && <p className="page-problem" role="alert">The browser did not allow the copy.</p>}
      </div>
    </div>}
    <Errors groups={groups} failed={failed} project={view.key} showContext={view.showContextAvailable === true} report={view.state !== "none" && view.state !== "tool-missing"} />
    <Benchmarks bench={tool ? bench : NO_BENCHMARKS} target={tool ? target : undefined} />
    <Sessions view={view} estimate={analysis.estimate} />
    {view.handbook === null && <details className="page-more dash-handbook-quiet" open={setupOpen} onToggle={(event) => setSetupOpen(event.currentTarget.open)}><summary>Start a handbook</summary><SetupLine /></details>}
  </main>;
}

function Loaded({ view, target, name, reload, problem }: { view: DashboardHealthView; target: HealthTarget; name: string; reload: () => Promise<void>; problem: string | null }) {
  const enabled = view.state !== "tool-missing";
  const analysis = useAnalysis(target, name, enabled, reload);
  const bench = useBenchmarks(target, enabled);
  const setAuto = (on: boolean) => workspace("health-auto", { ...target, on }).then(reload);
  return <DashboardPage view={view} analysis={analysis} setAuto={setAuto} problem={problem} target={target} bench={bench} />;
}

export function heavyOf(sessions: HealthSession[]): (session: HealthSession) => boolean {
  const tokens = sessions.map((session) => session.readTokens).filter((value) => value > 0).sort((a, b) => a - b);
  if (tokens.length < 4) return () => false;
  const middle = tokens[Math.floor(tokens.length / 2)]!, top = tokens[tokens.length - Math.max(1, Math.floor(tokens.length / 10))]!;
  const line = Math.max(top, middle * 3);
  return (session) => session.readTokens >= line;
}
const SESSIONS = 8;
export function Dashboard({ target }: { target: HealthTarget }) {
  const { view, error, load, key } = useHealth(target);
  // Refresh open dashboards as project files change, and detect when missing tools become available.
  useAgain(!!view, load);
  // The page has its title while it loads and when it fails, as the other pages of a project have. An error that a new
  // try can not fix (a project with no report folder) has no Try again.
  if (!view) return <main className="page-main"><h1>Dashboard</h1>{error ? <PageError data-dash-error="" actions={!lasting(error) && <button type="button" className="page-act" onClick={() => void load()}>Try again</button>}>gcontext could not open this Dashboard. {error}</PageError> : <PageLoading />}</main>;
  return <Loaded key={key} view={view} target={target} name={key} reload={load} problem={error} />;
}
