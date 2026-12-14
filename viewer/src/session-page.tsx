// One session of a project, inside the viewer: what loaded at the start, and what the main agent read for each message,
// with the tokens. The question of the person is "what did my agent read in this session, and was it a lot?". The data
// comes from the show-context tool (viewer/server/session-data.ts), drawn in the look of the viewer.
// View transcript opens the full conversation inside the project navigation.
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { RelatedProblems } from "./session-change.tsx";
import type { SessionCode, SessionHeavy, SessionHow, SessionInReport, SessionLoad, SessionSource, SessionTurn, SessionView } from "../server/session-data.js";
import { routeHash } from "./common.tsx";
import { markWord } from "./project-health.tsx";
import { usePlaceState } from "./keep-place.ts";
import { CopyLine, Empty, Fold, NOT_ENDED, PageError, PageLoading, Word, count, distinctResultLabels, installLine, message, plural, reportTime, usePhone } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";
import "./session-page.css";

// The word after a number of tokens: 1 token, 2 tokens (a missing number reads as many).
const tokenWord = (value: number | null | undefined) => value === 1 ? "token" : "tokens";
// A read from this size on is heavy: its tokens are marked.
export const HEAVY = 5000;
// A message whose reads add up to this many tokens is heavy: its count of reads is marked.
const HEAVY_TURN = 20000;
// An open session is read again every POLL_MS while the tab is visible.
const POLL_MS = 5000;
// The reads of a message that show before "more", and the messages that show before "more".
const READS = 6, TURNS = 30;
const HOW: Record<SessionHow, string> = { read: "Read", search: "Search", skill: "Skill", web: "Web", tool: "Tool" };
// Numbers and dates as every page writes them (count, plural and reportTime of page-kit.tsx).
// The time of a message: the clock of reportTime, with the day when the day is not the one of the message before.
export function turnTime(time: string | null, before: string | null, now = new Date()): string {
  if (!time) return "";
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  const full = reportTime(time, now);
  const prior = before ? new Date(before) : null;
  return prior && !Number.isNaN(prior.getTime()) && prior.toDateString() === at.toDateString() ? full.slice(full.lastIndexOf(", ") + 2) : full;
}
// How long the session went, from its first to its last record.
export function lasted(start: string | null, end: string | null): string {
  if (!start || !end) return "";
  const minutes = Math.round((Date.parse(end) - Date.parse(start)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 0) return "";
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return hours >= 48 ? `${Math.round(hours / 24)} days` : `${hours} h${rest ? ` ${rest} min` : ""}`;
}
// A heavy number is in warn, as the word Heavy of the Dashboard is (page-heavy, the warn mark of page-kit.tsx).
const Tokens = ({ value }: { value: number | null }) => value == null ? <span className="sess-tok" data-unmeasured="">not measured</span>
  : <span className={value >= HEAVY ? "sess-tok page-heavy" : "sess-tok"} data-heavy={value >= HEAVY ? "" : undefined}>{count(value)}</span>;

// ---------- the data, with the calm poll of an open session ----------

// The action answers { error, code } when it refuses. The page decides by the code.
export class SessionError extends Error { constructor(text: string, readonly code: SessionCode | null) { super(text); } }
async function fetchView(project: string, session: string): Promise<SessionView> {
  const response = await fetch("/workspace/session-view", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, session }) });
  let value: Record<string, unknown> | null = null;
  try { value = await response.json() as Record<string, unknown> | null; } catch { /* not JSON */ }
  const error = value?.error, code = value?.code;
  if (response.ok && value && error === undefined) return value as unknown as SessionView;
  throw new SessionError(typeof error === "string" ? error : `The server did not answer (HTTP ${response.status}). It may be restarting.`, typeof code === "string" ? code as SessionCode : null);
}
function useSession(project: string, session: string) {
  const [state, setState] = useState<{ view: SessionView | null; error: SessionError | null }>({ view: null, error: null });
  const turn = useRef(0), loading = useRef(false);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    loading.current = true;
    setState(before => before.error ? { ...before, error: null } : before);
    try { const view = await fetchView(project, session); if (mine === turn.current) setState({ view, error: null }); }
    // A failed poll keeps the page that was there. Only a first load shows the error.
    catch (failure) { if (mine === turn.current) setState((before) => before.view ? before : { view: null, error: failure instanceof SessionError ? failure : new SessionError(message(failure), null) }); }
    finally { if (mine === turn.current) loading.current = false; }
  }, [project, session]);
  useEffect(() => { setState({ view: null, error: null }); void load(); }, [load]);
  const open = state.view?.open === true;
  // A poll waits while a load still runs: a large saved chat can take longer than POLL_MS, and a second read of it would
  // only wait in the queue of the server.
  useEffect(() => {
    if (!open) return;
    const poll = () => { if (document.visibilityState === "visible" && !loading.current) void load(); };
    const timer = window.setInterval(poll, POLL_MS);
    const back = poll;
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [open, load]);
  return { ...state, load };
}

export function sessionTool(project: string, session: string, readId?: string) {
  return { href: routeHash({ screen: "project", key: project, view: "session", id: session, transcript: true, readId }) };
}
export type SessionTool = ReturnType<typeof sessionTool>;
// The way to the page of the tool. Quiet beside the data. On a page that could not open, it is the one action.
export function ToolButton({ tool, main = false }: { tool: SessionTool; main?: boolean }) {
  return <a className={main ? "page-act sess-tool" : "page-quiet sess-tool"} href={tool.href} data-sess-tool="">
    View transcript</a>;
}

// ---------- the parts of the page ----------

// The mark of a context file of the project. It stays a mark and is no link: a link on each read would put the same way
// to the Context map on a page many times, and the map has no place of one file to open.
const Context = ({ on }: { on: boolean }) => on ? <Word data-sess-context="" title="A context file of this project. The Context map lists them.">context file</Word> : null;
function What({ row }: { row: SessionSource | SessionHeavy }) {
  return <>{row.path ? <code>{row.label}</code> : <span>{row.label}</span>}{row.detail && <small><code>{row.detail}</code></small>}</>;
}
function Source({ row }: { row: SessionSource }) {
  return <li className="sess-read" data-how={row.how}>
    <span className="sess-how">{HOW[row.how]}</span>
    <span className="sess-what"><What row={row} /><Context on={row.context} /></span>
    <Tokens value={row.tokens} />
  </li>;
}

// What came in, in plain words: a message of the person, a command that the person ran, its output, a finished task.
function Ask({ turn, whole }: { turn: SessionTurn; whole: boolean }) {
  const clamp = !whole ? "" : undefined;
  if (turn.kind === "task") return <p className="sess-text page-dim">{turn.text}</p>;
  if (turn.kind === "command") return <p className="sess-text"><span className="page-dim">You ran a command: </span><code>{turn.text}</code></p>;
  if (turn.kind === "output") return <div className="sess-text"><span className="page-dim">The output of your command{turn.text ? ":" : " was empty."}</span>
    {turn.text && <pre className="sess-out" data-clamp={clamp}>{turn.text}</pre>}</div>;
  if (!turn.text) return <p className="sess-text page-dim">Before the first message</p>;
  return <p className="sess-text" data-clamp={clamp}>{turn.text}</p>;
}
// at: the place of the turn in the session. Its open parts come back with the page (keep-place.ts).
function Turn({ turn, at, before, now }: { turn: SessionTurn; at: number; before: string | null; now: Date }) {
  const [all, setAll] = usePlaceState(`reads ${at}`, false), [whole, setWhole] = usePlaceState(`whole ${at}`, false);
  const long = turn.kind !== "task" && turn.kind !== "command" && (turn.cut || turn.text.length > 280 || turn.text.split("\n").length > 4);
  const shown = all ? turn.reads : turn.reads.slice(0, READS), hidden = turn.reads.slice(READS);
  const heavy = turn.tokens >= HEAVY_TURN;
  // Only a message of the person says that the agent read nothing for it. A command, its output and a task say nothing.
  const sum = turn.reads.length ? `${plural(turn.reads.length, "read", "reads")}, ${count(turn.tokens)} tokens${turn.unmeasured ? `, ${count(turn.unmeasured)} not measured` : ""}` : turn.kind === "message" ? "No reads" : "";
  return <li className="sess-turn" data-sess-turn={turn.n ?? ""} data-sess-kind={turn.kind}>
    {turn.compacted && <p className="sess-compact">The conversation was compacted here</p>}
    <div>
      <div className="sess-ask-top"><span className="sess-n">{turn.n ?? ""}</span><time dateTime={turn.at ?? undefined}>{turnTime(turn.at, before, now)}</time>
        {sum && <span className={heavy ? "sess-sum page-heavy" : "sess-sum"} data-heavy={heavy ? "" : undefined}>{sum}</span>}</div>
      <Ask turn={turn} whole={!long || whole} />
      {long && whole && turn.cut && <p className="page-dim sess-cut" data-sess-cut="">This message goes on. View transcript to read the full message.</p>}
      {long && <button type="button" className="page-quiet sess-toggle" onClick={() => setWhole(!whole)} aria-expanded={whole}>{whole ? "Show less" : turn.kind === "output" ? "Show the whole output" : "Show the whole message"}</button>}
    </div>
    {turn.reads.length > 0 && <ul className="sess-reads">{shown.map((row, index) => <Source key={index} row={row} />)}</ul>}
    {hidden.length > 0 && <button type="button" className="page-quiet sess-more" onClick={() => setAll(!all)} aria-expanded={all} data-sess-more="">
      {all ? "Show less" : `${plural(hidden.length, "more read", "more reads")}, ${count(hidden.reduce((sum, row) => sum + (row.tokens ?? 0), 0))} tokens`}</button>}
  </li>;
}

function Turns({ view, now }: { view: SessionView; now: Date }) {
  // The messages that the person opened with Show more come back with the page.
  const [limit, setLimit] = usePlaceState("turns", TURNS);
  const turns = view.turns;
  return <section className="sess-turns" aria-labelledby="sess-turns">
    <h2 id="sess-turns">Your messages and what the main agent read</h2>
    {turns.length ? <ol className="page-list">{turns.slice(0, limit).map((turn, index) => <Turn key={index} at={index} turn={turn} before={index ? turns[index - 1]!.at : view.start} now={now} />)}</ol> : <Empty>This session has no message yet.</Empty>}
    {turns.length > limit && <button type="button" className="page-quiet sess-later" onClick={() => setLimit((value) => value + TURNS)} data-sess-later="">
      {plural(Math.min(TURNS, turns.length - limit), "more message", "more messages")}</button>}
  </section>;
}

// A phone shows the first HEAVY_PHONE of them, and a button for the others.
const HEAVY_PHONE = 4;
function Heaviest({ view }: { view: SessionView }) {
  const top = view.heaviest[0]?.tokens ?? 0;
  const [limit, setLimit] = usePlaceState("heaviest", usePhone() ? HEAVY_PHONE : Infinity);
  return <section aria-labelledby="sess-heavy">
    <div className="page-head"><h2 id="sess-heavy">Heaviest reads of the main agent</h2><span>tokens</span></div>
    {view.heaviest.length ? <ol className="page-list sess-heavy">{view.heaviest.slice(0, limit).map((item, index) => <li key={index}>
      <span className="sess-what"><What row={item} />
        <small>{HOW[item.how]}{item.times > 1 ? `, ${count(item.times)} times` : ""}{item.context ? ", context file" : ""}</small></span>
      <Tokens value={item.tokens} />
      <i className="sess-bar" aria-hidden="true"><b style={{ width: `${top ? Math.max(2, (item.tokens / top) * 100) : 0}%` }} /></i>
    </li>)}</ol> : <Empty>The agent read nothing that could be measured.</Empty>}
    {view.heaviest.length > limit && <button type="button" className="page-quiet sess-more-heavy" onClick={() => setLimit(Infinity)} data-sess-heavy-more="">{count(view.heaviest.length - limit)} more</button>}
  </section>;
}

function Load({ view }: { view: SessionView }) {
  const parts: SessionLoad[] = view.load, { startTokens } = view.totals;
  return <section aria-labelledby="sess-load">
    <Fold id="sess-load" title="Loaded at the start" place="loaded at the start" right={<span data-sess-start="">{startTokens != null ? plural(startTokens, "token", "tokens") : "tokens"}</span>}>
    {parts.length ? <ul className="page-list sess-load">{parts.map((part) => <li key={part.key}>
      <div className="sess-part"><span className="sess-what"><span>{part.name}</span>{part.detail && <small>{part.detail}</small>}</span><Tokens value={part.tokens} /></div>
      {part.files.length > 0 && <ul className="sess-files">{part.files.map((file) => <li key={file.path} data-sess-own={file.project ? "" : undefined}>
        <span className="sess-what"><code>{file.path}</code>{file.project && <Word>project file</Word>}</span>
        {file.report != null ? <span className="sess-tok" data-sess-report="" title={file.tokens != null ? `The measure of this session: ${count(file.tokens)}` : undefined}>{count(file.report)}</span> : <Tokens value={file.tokens} />}</li>)}</ul>}
    </li>)}</ul> : <Empty>The saved chat does not say what loaded at the start.</Empty>}
    </Fold>
  </section>;
}

// ---------- the page ----------

// Where the session stands in the report, one calm word in the line under the title. A session in the score has the
// green dot of its row on the Dashboard before the word: the same mark on both pages.
// It is the word of its row on the Dashboard: a session that an analysis reads now says "Waits for an analysis", and a
// session that the report does not have says why an analysis leaves it out (the mark of the estimate, markWord of
// dashboard.tsx). With no such mark it says where the session stands in the report.
export const IN_REPORT: Record<SessionInReport, string> = {
  score: "In the score", analyzed: "Analyzed, no score yet", "not-analyzed": "In the report, not analyzed",
  newer: "Newer than the report", "not-in-report": "Not in the report", "no-report": "Not analyzed yet",
};
const OUTSIDE = new Set<SessionInReport>(["newer", "not-in-report", "no-report"]);
export function stateOf(view: Pick<SessionView, "report" | "analysis" | "limit">): { key: string; word: string } {
  const mark = view.analysis;
  if (mark && "waits" in mark) return { key: "waits", word: markWord(mark, view.limit)! };
  if (mark && OUTSIDE.has(view.report)) return { key: "left-out", word: markWord(mark, view.limit)! };
  return { key: view.report, word: IN_REPORT[view.report] };
}
function handbookResultLinks(view: SessionView, now: Date) {
  if (!view.handbook) return null;
  const results = view.handbookResults ?? [];
  const labels = results.map(result => {
    const title = result.change ? "Handbook changes" : "Handbook result";
    if (results.length === 1) return title;
    const paths = result.paths ?? [];
    const file = paths.find(path => !/(^|\/)index\.md$/.test(path)) ?? paths[0];
    const target = file ? `, ${file}${paths.length > 1 ? ` + ${paths.length - 1} more` : ""}` : "";
    return `${title}${target}, ${reportTime(result.time, now)}`;
  });
  const distinct = distinctResultLabels(labels);
  return results.map((result, index) => {
    return <a key={result.receipt} href={routeHash({ screen: "home", name: view.handbook!,
      ...(result.change ? { change: result.change } : { receipt: result.receipt }) })}>
      {distinct[index]}</a>;
  });
}

export function SessionBody({ view, tool, now = new Date() }: { view: SessionView; tool: SessionTool; now?: Date }) {
  const back = routeHash({ screen: "project", key: view.project, tab: "sessions" });
  const t = view.totals, state = stateOf(view);
  // How the numbers are counted is a closed part of the panel, as How this is scored is on the Dashboard.
  const [how, setHow] = usePlaceState("how counted", false);
  const of = [plural(t.messages, "message", "messages"), t.commands ? plural(t.commands, "command", "commands") : "", t.tasks ? plural(t.tasks, "background task", "background tasks") : ""].filter(Boolean);
  const answers = of.length > 1 ? `${of.slice(0, -1).join(", ")} and ${of.at(-1)}` : of[0];
  return <main className="page-main sess-main" data-session-page={view.id} data-sess-open={view.open ? "" : undefined}>
    <a className="page-back" href={back} data-sess-back=""><ArrowLeft size={14} aria-hidden="true" />Sessions</a>
    <h1>{view.title}</h1>
    <div className="page-where sess-where">
      {view.open && <span className="home-now" data-sess-now=""><i aria-hidden="true" />{NOT_ENDED}</span>}
      {view.start && <time dateTime={view.start}>{reportTime(view.start, now)}</time>}
      {lasted(view.start, view.end) && <span>{view.open ? "for " : "lasted "}{lasted(view.start, view.end)}</span>}
      <code title={view.id}>{view.id.slice(0, 8)}</code>
      {view.report && <span className="sess-state">{view.report === "score" && <i className="page-mark" aria-hidden="true" />}<Word data-sess-report-state={state.key}>{state.word}</Word></span>}
      {handbookResultLinks(view, now)}
      <span className="inspect-spacer" />
      <ToolButton tool={tool} />
    </div>
    {view.related && <RelatedProblems project={view.project} related={view.related} />}
    <section className="page-panel sess-hero" aria-label="Totals">
      <ul className="page-facts">
        <li data-sess-total="main"><b>{count(t.readTokens)}</b><span>{tokenWord(t.readTokens)}: all that the main agent read (files, searches, tool output), in {plural(t.reads, "read", "reads")} for {answers}</span></li>
        {t.files && <li data-sess-total="files"><b>{count(t.files.tokens)}</b><span>{tokenWord(t.files.tokens)}: files only, workers included, in {plural(t.files.reads, "read", "reads")}</span></li>}
        <li data-sess-total="start"><b>{t.startTokens == null ? "?" : count(t.startTokens)}</b><span>{t.reportStart ? `${t.startTokens === 1 ? "token loads" : "tokens load"} at the start. Your project files: ${plural(t.reportStart.tokens, "token", "tokens")}, as on the project screen` : `${t.startTokens === 1 ? "token loads" : "tokens load"} at the start${t.projectStart != null ? `, ${count(t.projectStart)} of them your project files, by the measure of this session` : ""}`}</span></li>
        <li data-sess-total="context"><b>{t.lastInput == null ? "?" : count(t.lastInput)}</b><span>{`${tokenWord(t.lastInput)} in the context ${view.open ? "now" : "at the end"}`}{t.compactions ? `, after ${plural(t.compactions, "compaction", "compactions")}` : ""}</span></li>
      </ul>
      <details className="page-more sess-how-counted" open={how} onToggle={(event) => setHow(event.currentTarget.open)} data-sess-how="">
        <summary>How these are counted</summary>
        <div>
          <p>The tokens of a read of the main agent are an estimate from the growth of its input.</p>
          {t.files && <p data-sess-why="">The project screen counts the files read, subagents included, from their length. The number of the main agent holds all it read: files, searches, skills, web pages and tools. So the same read can show two numbers that differ a little.</p>}
          {t.reportStart && <p data-sess-start-why="">Your project files are counted as on the project screen, from their length. The measure of this session splits the whole start by length, so its number for a file can differ.</p>}
        </div>
      </details>
    </section>
    <div className="sess-two">
      <div className="sess-aside"><Heaviest view={view} /><Load view={view} /></div>
      <Turns view={view} now={now} />
    </div>
  </main>;
}

// The sentence that installs show-context, for the agent of the person (agent-lines.md, by the README of show-context).
export const INSTALL = installLine(["show-context"]);
// An error, in the form of every page (PageError): the sentence, then Try again when trying again can help, the page of
// the tool when it can show the session, and All projects. With no show-context the copy of the install sentence is the
// one filled button, as it is on the Dashboard with no context-health.
const RETRY = new Set<SessionCode | null>([null, "no-tool", "tool-failed"]);
const TOOL = new Set<SessionCode | null>(["tool-form", "too-large", "tool-failed"]);
export function SessionFailed({ error, retry, tool }: { error: SessionError; retry: () => void; tool: SessionTool }) {
  return <div className="sess-failed" data-sess-error={error.code ?? ""}>
    <h1>This session could not open here</h1>
    <PageError more={error.code === "no-tool" && <CopyLine text={INSTALL} main data-sess-install="" />} actions={<>
      {TOOL.has(error.code) && <ToolButton tool={tool} main />}
      {RETRY.has(error.code) && <button type="button" className={TOOL.has(error.code) ? "page-quiet" : "page-act"} onClick={retry} data-sess-retry="">Try again</button>}
    </>}>{error.message}{error.code === "no-tool" ? " To add it, give this sentence to your agent." : ""}</PageError>
  </div>;
}

export function SessionPage({ project, session }: { project: string; session: string }) {
  const { view, error, load } = useSession(project, session);
  const tool = sessionTool(project, session);
  if (view) return <SessionBody view={view} tool={tool} />;
  return <main className="page-main sess-main" data-session-page={session}>
    <a className="page-back" href={routeHash({ screen: "project", key: project, tab: "sessions" })}><ArrowLeft size={14} aria-hidden="true" />Sessions</a>
    {error ? <SessionFailed error={error} retry={() => void load()} tool={tool} /> : <PageLoading />}
  </main>;
}
