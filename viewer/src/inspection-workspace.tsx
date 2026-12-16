import { ProjectRows, RowScore, SetupLine, useHealthRows } from "./project-health.tsx";
import { PageError, ToolMissing, count, plural, reportDay, reportTime } from "./page-kit.tsx";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactElement } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, ArrowUpRight, Ban, BookOpen, Check, ChevronRight, CircleDashed, History, Menu, Minus, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Settings2, X } from "lucide-react";
import type { Companion, CreateReply, HandbookRemoveReply, Job, RequestReply, Workspace, WorkspaceInstance, RecordItem } from "../server/contract.ts";
import { pendingRow } from "../server/contract.ts";
import type { RecordMap } from "../../src/gateway/preanalyse/contract.ts";
import type { Settings } from "../../src/gateway/state/settings.ts";
import { go, parseRoute, redrawRoute, routeHash, type InstanceMode, type Route } from "./common.tsx";
import { workspace } from "./workspace.tsx";
import { useLive } from "./lib/live.ts";
import { useInspectionData } from "./inspection-data.ts";
import { SessionInspection, CaptureInspectionView, NARROW, handOverJob, keyInput, partOf, shellKey, type NextSession } from "./session-inspection.tsx";
import { HandbookMode } from "./handbook-mode.tsx";
import { RulesPage } from "./rules-page.tsx";
import { browserReader } from "./browser-reader.ts";
import { loadInstance, resultWords } from "./loader.ts";
import { useRunning } from "./captured.tsx";
import { ConnectionPage, StartHandbookPage, removedLine } from "./connection-page.tsx";
import { ProjectShell, type NavItem } from "./app-shell.tsx";
import { SessionsName } from "./client-actions.tsx";
import type { InstanceState } from "./capture-progress.ts";
import type { ReviewProblems } from "../server/session-problems.ts";
import { ReviewProblemsContext, problemsNote, type ReviewProblemsState } from "./review-problems.tsx";

import sessionWords from "./session-states.md?raw";
const localWords = new Map(Array.from(sessionWords.matchAll(/^\| (\w+) \| (.+?) \|$/gm), match => [match[1], match[2]!]));
function localStatus(session: NonNullable<RecordItem["localSession"]>) {
  return localWords.get(session.state === "added" && session.more ? "more" : session.state)!
    .replace("{{file}}", () => session.file ?? "").replace("{{n}}", String(session.more ?? 0));
}
type HandbookRoute = Exclude<Route, { screen: "instances" } | { screen: "new" } | { screen: "home" } | { screen: "project" }>;
export const sessionTitle = (row: RecordItem) => row.title || row.first || row.name;
function captureInProgress(row: RecordItem, running?: InstanceState | null) {
  return (running?.state === "running" && running.session === row.name) || ["running", "waiting"].includes(row.addition?.status ?? "");
}
// The state word of a session row. running: the capture lock of the handbook, when a capture runs on this session.
export const sessionStatus = (row: RecordItem, running?: InstanceState | null) => row.status === "discarded" ? "Discarded" : row.error ? "Could not load"
  : row.localSession ? localStatus(row.localSession)
  : captureInProgress(row, running) ? "Capturing"
  : row.state === "open" ? "Open" : row.status === "new" ? "Ready"
  : row.addition?.nothing ? "Nothing to change"
  : ({ proposed: "To review", accepted: "Accepted", rejected: "Rejected", "no-change": "No change", failed: "Failed", superseded: "Previous proposal" }[row.addition?.status ?? ""] ?? (row.status === "failed" ? "Failed" : "Captured"));
// A session to do: new, failed, open, or with a proposal that waits for a decision.
export const pendingSession = (row: RecordItem) => pendingRow(row);
export type SessionFilter = "todo" | "all";
// The row of the page: the session of a session page, or the session whose capture the capture page shows.
export const isCurrentSession = (route: HandbookRoute, row: RecordItem) => route.screen === "capture" ? !!partOf(row, route.dir) || row.previous?.dir === route.dir : route.session ? row.name === route.session : !!route.path && row.input === route.input && row.path === route.path;
// The rows of the list. The current session always shows, so the list never hides it.
function matchesSession(row: RecordItem, filter: SessionFilter, words: string) {
  return (filter === "all" || pendingSession(row)) && `${sessionTitle(row)} ${row.name} ${row.origin ?? ""}`.toLocaleLowerCase().includes(words);
}
export function noMatch(rows: RecordItem[], filter: SessionFilter, query: string) {
  const words = query.trim().toLocaleLowerCase();
  return !!words && !rows.some(row => matchesSession(row, filter, words));
}
export function shownSessions(rows: RecordItem[], filter: SessionFilter, query: string, current: (row: RecordItem) => boolean) {
  const words = query.trim().toLocaleLowerCase();
  return rows.filter(row => current(row) || matchesSession(row, filter, words));
}
// The next session to do after a decision: the first session to do that is not the current one and that can be captured or reviewed.
export const nextSessionRow = (rows: RecordItem[], current: (row: RecordItem) => boolean, running?: InstanceState | null) =>
  rows.find(row => pendingSession(row) && row.state !== "open" && !captureInProgress(row, running) && !current(row)) ?? null;
const dateLabel = (date: string) => date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "Date not saved";
// The day of a group and the time of a row of a local handbook, in the form of every page of a project (reportDay of
// page-kit.tsx): "Today", "30 Nov", and 21:03. gcontext serve keeps its own form.
const localDay = (date: string) => { const day = date ? reportDay(date) : ""; return day ? day.charAt(0).toUpperCase() + day.slice(1) : "Date not saved"; };
const localClock = (date: string) => { const at = new Date(date), two = (value: number) => String(value).padStart(2, "0"); return `${two(at.getHours())}:${two(at.getMinutes())}`; };
// The sessions of a local handbook that start with the same message as three or more others. An agent that starts other
// agents (workers, checks in the background) sends the same first message each time, so these are seldom the sessions
// of the person. A session of the person can show up to three times (sent by two agents, or resumed), so it does not fold. The list folds them at its end. A session to do and the current session never fold.
export const REPEATED = 4;
export function repeatedRows(rows: RecordItem[]): Set<RecordItem> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(sessionTitle(row), (counts.get(sessionTitle(row)) ?? 0) + 1);
  return new Set(rows.filter(row => (counts.get(sessionTitle(row)) ?? 0) >= REPEATED));
}
const SIDEBAR_KEY = "gcontext.viewer.sidebar";
// The width under which the list of sessions of a local Review starts as its strip: the half screen plus the sidebar of the shell.
const SHELL_NARROW = "(max-width: 1279px)";
const SIDEBAR_MIN = 192, SIDEBAR_MAX = 520, SIDEBAR_DEFAULT = 252;
// The saved sidebar: its width and whether it is collapsed to the strip of glyphs. An older saved "hidden" opens as the strip.
function savedSidebar() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SIDEBAR_KEY) ?? "null");
    return { width: typeof saved?.width === "number" && Number.isFinite(saved.width) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, saved.width)) : SIDEBAR_DEFAULT, collapsed: saved?.collapsed === true || saved?.hidden === true };
  } catch { return { width: SIDEBAR_DEFAULT, collapsed: false }; }
}

export function InspectionWorkspace({ route }: { route: Exclude<Route, { screen: "home" } | { screen: "project" }> }) {
  const [round, setRound] = useState(0);
  const catalog = useInspectionData("catalog", round, () => workspace<Workspace>("catalog"));
  const traces = route.screen === "instances" || route.screen === "new" ? null : route.instance || (route.screen === "capture" ? route.dir.split("/").slice(0, -2).join("/") : "");
  const selected = catalog.data?.instances.find(item => item.traces === traces || item.name === traces);
  // After Create of Start a handbook: the catalog reads again, then the Connection tab of the new handbook opens.
  const [made, setMade] = useState<string | null>(null);
  useEffect(() => {
    if (made && catalog.data?.instances.some(item => item.traces === made)) { setMade(null); go({ screen: "instance", instance: made, mode: "connection" }); }
  }, [made, catalog.data]);
  // The home page reads the catalog again as the sidebar reads the sessions: every 30 s and when the window gets focus,
  // so the line of each handbook follows (item 11).
  const home = route.screen === "instances";
  useEffect(() => {
    if (!home) return;
    const update = () => { if (document.visibilityState !== "hidden") setRound(value => value + 1); };
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, [home]);
  const created = (reply: CreateReply) => { setMade(reply.traces); setRound(value => value + 1); };
  // After Remove handbook: the list, with one line that says what went (removedNote).
  const [removedText, setRemovedText] = useState<string | null>(removedNote);
  const removed = (reply: HandbookRemoveReply) => { removedNote = removedLine(reply); setRemovedText(removedNote); setRound(value => value + 1); go({ screen: "instances" }); };
  useEffect(() => { if (route.screen !== "instances") setRemovedText(null); }, [route.screen]);
  return <div className="inspection-app">
    {!catalog.data ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a></header><main className="inspect-startup"><ReadState loading={catalog.loading} error={catalog.error} retry={() => setRound(value => value + 1)} /></main></>
      : route.screen === "instances" ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a><span className="inspect-spacer" /><button className="inspect-icon" type="button" aria-label={catalog.data.dashboard ? "Refresh projects" : "Refresh handbooks"} onClick={() => setRound(value => value + 1)}><RefreshCw size={17} /></button></header>
        <HomePage instances={catalog.data.instances} dashboard={!!catalog.data.dashboard} health={!!catalog.data.health} missing={catalog.data.missing} removedText={removedText} /></>
      : route.screen === "new" ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a></header>
        <StartHandbookPage created={created} /></>
        : selected ? <HandbookWorkspace key={selected.name} route={route} catalog={catalog.data} instance={selected} removed={removed} />
          : <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a></header>
            <main className="page-main" data-handbook-missing=""><h1>Handbook</h1><PageError actions={<button type="button" className="page-act" onClick={() => setRound(value => value + 1)}>Try again</button>}>This handbook is not on this machine.</PageError></main></>}
  </div>;
}

// The line that says which handbook went, after Remove handbook. It lives out of the components: the address changes to
// the list, and the list is a new component (ProjectsScreen, or a new InspectionWorkspace on serve). The line goes when
// the person opens another page.
let removedNote: string | null = null;
export const removedNow = () => removedNote;
if (typeof window !== "undefined") window.addEventListener("hashchange", () => { if (parseRoute(window.location.hash).screen !== "instances") removedNote = null; });

// The home page (item 11): each handbook with one line, what waits
// and the last change, in place of its path. A handbook with something to do opens on Sessions, one with nothing to do
// on the Handbook tab. An empty server says what a handbook is, with Start a handbook.
export const HANDBOOK_IS = "A handbook is a folder of Markdown files with what your agents know and how they do things. Agents read it at the start of a session. Their sessions add to it, by the rules that you set.";
// dashboard: a local viewer. Then the list is the list of projects, a handbook of the local version opens on its
// Dashboard, and the projects that have a report and no handbook are listed too (dashboard.tsx). health: context-health
// is on this machine, so each row has its score. Without it the list says one time, over the rows, why no row has a
// score, with the sentence for the agent. missing: the companion tools that are not on this machine.
// given: the rows of the projects, for a proof that draws the page with no server.
export function HomePage({ instances, dashboard = false, health = false, missing, removedText, now = new Date(), given }: { instances: WorkspaceInstance[]; dashboard?: boolean; health?: boolean; missing?: Companion[]; removedText?: string | null; now?: Date; given?: ReturnType<typeof useHealthRows> }) {
  const live = useHealthRows(dashboard && !given), rows = given ?? live;
  const scores = dashboard && health;
  // With the Dashboard, one list holds each project: the handbooks of this machine by the folder of their project, then
  // the projects with no handbook. The score of a row is at its right, under the words Context health.
  const listed = instances.length + (dashboard ? rows.projects.length : 0);
  // The browser tab has the title of the list: gcontext serve has no Dashboard, so its list is Your handbooks.
  useEffect(() => { document.title = `${dashboard ? "Your projects" : "Your handbooks"} · gcontext`; }, [dashboard]);
  // On a local viewer the line of a handbook says of what its To do count is: the sessions that wait on Review.
  const lineOf = (item: WorkspaceInstance) => { const line = homeLine(item, now, dashboard); return dashboard && item.todo ? line.replace(/^\d+ to do\./, `${item.todo} ${item.todo === 1 ? "session" : "sessions"} to review.`) : line; };
  return <main className="inspect-welcome" data-home-list={dashboard ? "projects" : "handbooks"}>
    <h1>{dashboard ? "Your projects" : "Your handbooks"}</h1>
    {/* One line for a first user: what the score of a row is, or why no row has one yet. */}
    {scores && <p className="dash-list-intro" data-home-intro="">Each score says how well your agent finds what it needs in the files of a project, from 0 to 100.</p>}
    {dashboard && !health && <ToolMissing missing={missing} list data-home-tool="" />}
    {removedText && <p className="inspect-removed" role="status" data-removed-line="">{removedText}</p>}
    {scores && rows.ready && listed > 0 && <p className="dash-list-head" aria-hidden="true">Context health</p>}
    {listed > 0 ? <div className="inspect-handbooks">{instances.map(item => {
      const work = !!item.todo, calm = item.todo === 0 && !item.problem, mine = dashboard && item.local ? rows.handbooks[item.name] : undefined;
      const resume = !dashboard && calm && item.needsAgent;
      const mode = resume ? "connection" : calm ? "handbook" : "sessions";
      return <button type="button" key={item.name} data-home-row={item.name} data-opens={item.local ? "home" : mode} title={mine?.path}
        onClick={() => go(item.local ? { screen: "home", name: item.name, ...(dashboard && { tab: "dashboard" as const }) } : { screen: "instance", instance: item.traces, mode })}>
        <span className="home-dot" data-work={work ? "" : undefined} aria-hidden="true" />
        <span><strong>{mine?.project ?? item.name}</strong><small data-home-line="" data-do={dashboard && work ? "" : undefined}>{resume ? "Connect an agent" : item.problem || lineOf(item)}</small></span>{scores && item.local && rows.ready && <RowScore score={mine} />}<ArrowUpRight size={17} aria-hidden="true" /></button>;
    })}
      {dashboard && <ProjectRows rows={rows.projects} />}
      {/* A local viewer has no bare Start a handbook: it makes a handbook with no project folder. The agent sets one up
          in the folder of a project, with the sentence of the empty list. */}
      {!dashboard && <a className="inspect-new-link" href={routeHash({ screen: "new" })} data-new-link>+ Start a handbook</a>}</div>
      : dashboard && !rows.ready ? <ReadState loading />
      : dashboard ? <div className="home-empty dash-first" data-home-empty=""><p>No project yet. To add one, give this sentence to your agent in the folder of the project.</p><SetupLine main />
        <p className="dash-first-then" data-home-then="">The agent sets up a handbook for that project and connects it to Claude Code. The project then shows up here by itself.</p></div>
      : <div className="home-empty" data-home-empty=""><p>{HANDBOOK_IS}</p><a className="conn-create" href={routeHash({ screen: "new" })} data-new-link>Start a handbook</a></div>}
  </main>;
}
// The line of one handbook: "2 to do. Last change today 21:03, automatic." or "Nothing to do. Last change 14 Nov."
// local: the list of a local viewer, where the time has the form of every page of a project (reportTime):
// "Last change today, 21:03, automatic." and "Last change 14 Nov, 09:05.". gcontext serve keeps its own form.
export function homeLine(item: Pick<WorkspaceInstance, "todo" | "last">, now = new Date(), local = false): string {
  const todo = item.todo === undefined ? "" : item.todo ? `${item.todo} to do.` : "Nothing to do.";
  const two = (value: number) => String(value).padStart(2, "0");
  let last = "No change yet.";
  if (item.last) {
    const date = new Date(item.last.time);
    const today = date.toDateString() === now.toDateString();
    const when = local ? reportTime(item.last.time, now) : today ? `today ${two(date.getHours())}:${two(date.getMinutes())}` : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
    last = `Last change ${when}${item.last.who === "automatic" ? ", automatic" : item.last.who === "direct" ? ", direct" : ""}.`;
  }
  return [todo, last].filter(Boolean).join(" ");
}

// The screen of the selected session. The key is the session or the capture folder, so a switch starts each pane,
// the Why column, and the dock from zero: no state of the previous session stays on screen.
// rows: the session rows, so the capture page finds the row of its capture, for the parts of the conversation.
export function sessionScreen({ route, row, instance, settings, version, refresh, running, next, rows = [] }: { route: HandbookRoute; row: RecordItem | null | undefined; instance: WorkspaceInstance; settings: Settings | null; version: number; refresh: () => void; running: InstanceState | null; next: NextSession; rows?: RecordItem[] }): ReactElement | null {
  if (route.screen === "capture") {
    const owner = rows.find(item => !!partOf(item, route.dir)) ?? rows.find(item => isCurrentSession(route, item)) ?? null;
    return <CaptureInspectionView key={JSON.stringify([route.dir, route.call])} initialCall={route.call} dir={route.dir} instance={instance} settings={settings} refresh={refresh} running={running} next={next} row={owner} />;
  }
  if (row) return <SessionInspection key={`${row.input}:${row.path}`} row={row} instance={instance} settings={settings} version={version} refresh={refresh} running={running} next={next} />;
  return null;
}

// The filter of Review: the one that the person chose, else To do while a session is to do (or the list loads), else All.
export const reviewFilter = (chosen: SessionFilter | null, rows: RecordItem[] | null | undefined): SessionFilter => chosen ?? (rows && !rows.some(pendingSession) ? "all" : "todo");
// The session that Review opens with no session in the address: the first session to do, else on a local handbook the
// newest session.
export const firstSession = (rows: RecordItem[], local: boolean) => rows.find(pendingSession) ?? (local ? rows[0] : undefined);
// The line under the title Review of a local handbook. The sessions to do are the ones that gcontext could not capture
// (Not captured), and their dock offers Capture and Discard.
// The line under the title of Review, in the words of the dock: Capture or Discard for a session that is not captured,
// Accept or Reject for a proposal that waits (proposed: how many of the sessions to do have one).
export const reviewLine = (todo: number, proposed = 0) => {
  if (!todo) return "Nothing to do.";
  const left = (n: number) => `${n === 1 ? "1 session was" : `${count(n)} sessions were`} not added to the handbook`;
  const waits = (n: number) => `${n === 1 ? "1 proposal waits" : `${count(n)} proposals wait`} for your decision`;
  if (!proposed) return `${left(todo)}. Open ${todo === 1 ? "it" : "one"}, then choose Capture or Discard.`;
  if (proposed >= todo) return `${waits(todo)}. Open ${todo === 1 ? "it" : "one"}, then choose Accept or Reject.`;
  return `${left(todo - proposed)}: Capture or Discard. ${waits(proposed)}: Accept or Reject.`;
};

function HandbookWorkspace({ route, catalog, instance, removed }: { route: HandbookRoute; catalog: Workspace; instance: WorkspaceInstance; removed: (reply: HandbookRemoveReply) => void }) {
  const [round, setRound] = useState(0), [mobile, setMobile] = useState(false), [settingsOpen, setSettingsOpen] = useState(false);
  // In a half screen (under about 1000 px) the sidebar starts collapsed to its strip. A local handbook has the 216 px
  // sidebar of the shell too, so there the list starts as its strip under 1280 px. That start is not saved, so a wide
  // window opens the sidebar as the person left it.
  const narrowStart = useRef(false);
  const [sidebar, setSidebar] = useState(() => {
    const saved = savedSidebar();
    narrowStart.current = !saved.collapsed && typeof window.matchMedia === "function" && window.matchMedia(instance.local ? SHELL_NARROW : NARROW).matches;
    return narrowStart.current ? { ...saved, collapsed: true } : saved;
  }), [resizing, setResizing] = useState(false);
  // The filter that the person chose. Until then Review opens on To do when a session is to do, so the person who came
  // for the sessions to review sees them first. A local handbook with nothing to do opens on All.
  const [chosen, setFilter] = useState<SessionFilter | null>(instance.local ? null : "todo"), [query, setQuery] = useState("");
  const drag = useRef<{ id: number; x: number; width: number } | null>(null);
  useEffect(() => {
    if (resizing) return;
    try { window.localStorage.setItem(SIDEBAR_KEY, JSON.stringify(narrowStart.current ? { ...sidebar, collapsed: false } : sidebar)); } catch { /* Keep the controls usable when storage is unavailable. */ }
  }, [sidebar, resizing]);
  const resizeSidebar = (width: number) => setSidebar(value => ({ ...value, width: Math.round(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, window.innerWidth * .45, width))) }));
  const toggleSidebar = useCallback(() => { narrowStart.current = false; setSidebar(value => ({ ...value, collapsed: !value.collapsed })); }, []);
  const endResize = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const refresh = useCallback(() => setRound(value => value + 1), []);
  useLive(instance.local ? instance.name : undefined, { message: refresh, visible: refresh });
  const running = useRunning(instance.traces, refresh);
  const session = route.screen === "instance" ? route.session : undefined;
  const rows = useInspectionData(`records:${instance.name}:${session ?? ""}`, round, () => workspace<RecordItem[]>("records", { instance: instance.name, session }));
  const maps = useInspectionData(`maps:${instance.name}`, round, () => workspace<RecordMap[]>("maps", { instance: instance.name }));
  const settings = useInspectionData(`settings:${instance.name}`, round, () => workspace<Settings>("viewer-settings", { instance: instance.name }));
  // The saved problems of the sessions, for the Problems tab and the line of each row (review-problems.tsx). A read of
  // the saved checks: no model call. Only a local handbook of a viewer with the Dashboard has them.
  const withProblems = !!instance.local && !!catalog.dashboard;
  const problems = useInspectionData(`review-problems:${instance.name}`, round, () => withProblems ? workspace<ReviewProblems>("review-problems", { instance: instance.name }) : Promise.resolve(null));
  const problemState: ReviewProblemsState | null = withProblems ? { data: problems.data, error: problems.error, reload: refresh } : null;
  const mode = route.screen === "capture" ? "sessions" : route.mode ?? "sessions";
  const row = route.screen === "instance" ? rows.data?.find(item => isCurrentSession(route, item)) : null;
  const list = rows.data ?? [];
  const filter = reviewFilter(chosen, rows.data);
  const current = (item: RecordItem) => isCurrentSession(route, item);
  const shown = shownSessions(list, filter, query, current);
  const todo = list.filter(pendingSession).length;
  const proposed = list.filter(row => pendingSession(row) && !row.localSession && row.addition?.status === "proposed").length;
  const showAllSessions = () => {
    if (sidebar.collapsed) toggleSidebar();
    setFilter("all");
    setQuery("");
    setMobile(true);
  };
  const open = (item: RecordItem, navigate = go) => {
    setMobile(false);
    if (item.previous && item.status === "captured") navigate({ screen: "capture", instance: instance.traces, dir: item.previous.dir, step: null, piece: null });
    else if (session !== item.name) navigate({ screen: "instance", instance: instance.traces, input: item.input, path: item.path });
  };
  // Ask on the Handbook tab: the request row and its capture job. Sessions opens the row once the list holds it, and the
  // session page takes the job, so it shows the progress and then opens the proposal.
  const [asked, setAsked] = useState<RequestReply | null>(null);
  const onAsked = useCallback((request: RequestReply, job: Job) => { handOverJob(request, job); setAsked(request); refresh(); }, [refresh]);
  useEffect(() => {
    if (asked && rows.data?.some(item => item.input === asked.input && item.path === asked.path)) { setAsked(null); go({ screen: "instance", instance: instance.traces, input: asked.input, path: asked.path }); }
  }, [asked, rows.data, instance.traces]);
  const nextRow = nextSessionRow(list, current, running);
  const next: NextSession = nextRow ? { title: sessionTitle(nextRow), open: () => open(nextRow) } : null;
  useEffect(() => {
    const first = firstSession(rows.data ?? [], !!instance.local);
    if (route.screen === "instance" && mode === "sessions" && !session && !route.path && !route.editCapture && first) open(first, redrawRoute);
  }, [route, rows.data, mode]);
  useEffect(() => {
    const update = () => { if (document.visibilityState !== "hidden") refresh(); };
    const timer = window.setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
  }, [refresh]);
  useEffect(() => {
    if (route.screen !== "instance" || !route.editCapture) return;
    let active = true;
    workspace<{ input: string; path: string }>("resolve-editor", { instance: instance.name, capture: route.editCapture }).then(item => { if (active) go({ screen: "instance", instance: instance.traces, input: item.input, path: item.path }); }).catch(() => { if (active) go({ screen: "capture", instance: instance.traces, dir: route.editCapture!, step: null, piece: null }); });
    return () => { active = false; };
  }, [route, instance]);
  // [ collapses the sessions. J and K open the next and the previous session of the list. In a locked review, J
  // follows the Next button. No key here starts a model call.
  const keys = useRef({ shown, current, open }); keys.current = { shown, current, open };
  useEffect(() => {
    if (mode !== "sessions") return;
    const onKey = (event: KeyboardEvent) => {
      const action = shellKey(keyInput(event), { phase: null });
      if (action === "toggle-sessions") { event.preventDefault(); toggleSidebar(); return; }
      if (action !== "next-session" && action !== "previous-session") return;
      event.preventDefault();
      const nextButton = action === "next-session" ? document.querySelector<HTMLButtonElement>("[data-next-session]:not(:disabled)") : null;
      if (nextButton) { nextButton.click(); return; }
      if (action === "next-session" && document.querySelector('[data-dock="locked"]')) return;
      const { shown: items, current: isCurrent, open: openRow } = keys.current;
      if (!items.length) return;
      const at = items.findIndex(isCurrent);
      const target = items[at < 0 ? 0 : Math.max(0, Math.min(items.length - 1, at + (action === "next-session" ? 1 : -1)))];
      if (target && !isCurrent(target)) openRow(target);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, toggleSidebar]);
  // A handbook of the local version is one project: the review pages sit in the shell of its other pages (app-shell.tsx),
  // with the sidebar and the path bar. A handbook of gcontext serve keeps its own bar. The button that folds the list of
  // sessions is in that list on a local handbook, so the sidebar and the path bar keep their place from page to page.
  const registry = useHealthRows(!!catalog.dashboard && !!instance.local);
  const project = registry.handbooks[instance.name];
  const workspaceView = mode === "sessions" && <div className={`inspect-workspace${mobile ? " sessions-visible" : ""}${sidebar.collapsed ? " sidebar-collapsed" : ""}${resizing ? " sidebar-resizing" : ""}`} style={{ "--session-rail-width": `${sidebar.width}px` } as CSSProperties}>
      <aside className="session-rail" id="session-sidebar" aria-label="Sessions">{running?.state === "running" && <a className="active-capture" title="Capture is running" aria-label="Capture is running" href={routeHash({ screen: "capture", instance: instance.traces, dir: running.dir, step: null, piece: null })}><span className="session-glyph" data-glyph="run" aria-hidden="true"><span className="glyph-dot" /></span><span className="rail-text">Capture is running</span><ArrowUpRight size={13} className="rail-text" aria-hidden="true" /></a>}
        <SessionList local={!!instance.local} note={problemState ? row => problemsNote(problemState, row.name) : undefined} noMatch={noMatch(list, filter, query)} fold={instance.local ? <SidebarToggle collapsed={sidebar.collapsed} toggle={toggleSidebar} /> : undefined} rows={shown} total={list.length} todo={todo} filter={filter} onFilter={setFilter} query={query} onQuery={setQuery} maps={maps.data ?? []} route={route} open={open} loading={rows.loading && !rows.data} error={rows.error} retry={refresh} running={running} />
        {!sidebar.collapsed && <div className="sidebar-resize" role="separator" tabIndex={0} aria-label="Resize sidebar" aria-orientation="vertical" aria-controls="session-sidebar" aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} aria-valuenow={sidebar.width}
          onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { id: event.pointerId, x: event.clientX, width: event.currentTarget.parentElement!.getBoundingClientRect().width }; setResizing(true); }}
          onPointerMove={event => { if (drag.current?.id === event.pointerId) resizeSidebar(drag.current.width + event.clientX - drag.current.x); }}
          onPointerUp={endResize} onPointerCancel={endResize} onLostPointerCapture={() => { drag.current = null; setResizing(false); }}
          onDoubleClick={() => resizeSidebar(SIDEBAR_DEFAULT)}
          onKeyDown={event => { const width = event.key === "ArrowLeft" ? sidebar.width - 16 : event.key === "ArrowRight" ? sidebar.width + 16 : event.key === "Home" ? SIDEBAR_MIN : event.key === "End" ? SIDEBAR_MAX : null; if (width !== null) { event.preventDefault(); resizeSidebar(width); } }} />}
      </aside>
      <main className="inspection-main"><div className="mobile-session-control"><button type="button" onClick={() => setMobile(!mobile)} aria-expanded={mobile} aria-controls="session-sidebar"><Menu size={16} />{instance.local ? "Sessions to review" : "Sessions"}</button></div>
        {sessionScreen({ route, row, instance, settings: settings.data, version: round, refresh, running, next, rows: list })
          ?? (rows.data ? <SessionsEmpty rows={rows.data} missing={route.screen === "instance" && !!(route.input || route.session)} history={routeHash({ screen: "instance", instance: instance.traces, mode: "history" })} showAll={showAllSessions} /> : <ReadState loading error={rows.error} retry={refresh} />)}
      </main>
    </div>;
  // A local handbook: Review is a page of the project, with its title and the count of sessions to do over the list. Only
  // the sessions that gcontext could not capture are to do there.
  const reviewView = instance.local ? <div className="review-page" data-local-review="">
    <div className="page-main review-band"><h1>Review</h1>{list.length > 0 && <p data-review-todo="">{reviewLine(todo, proposed)}</p>}</div>
    {workspaceView}
  </div> : workspaceView;
  // The name of the page in the path bar, and in the title of the browser tab (there an opened capture is Capture details).
  const pageName = mode === "sessions" ? "Review" : mode === "handbook" ? "Files" : INSTANCE_PAGE_TITLE[mode];
  const tabTitle = route.screen === "capture" ? "Capture details" : pageName;
  const body = <>
    {mode === "sessions" ? reviewView : <main className="inspect-secondary">
      {mode === "handbook" && <HandbookMode changeFilter={route.screen === "instance" ? route.changeFilter : undefined} changes={route.screen === "instance" && route.changes} instance={instance} traces={instance.traces} file={route.screen === "instance" ? route.file : undefined} display={route.screen === "instance" ? route.display : undefined} round={round} home={catalog.home} asked={onAsked} />}
      {mode === "history" && <CaptureHistory instance={instance} version={round} rows={list} retry={refresh} />}
      {mode === "connection" && <SessionsName.Provider value={instance.local ? "Review" : "Sessions"}><ConnectionPage instance={instance.name} version={round} removed={removed} sessions={routeHash({ screen: "instance", instance: instance.traces, mode: "sessions" })} agent={route.screen === "instance" ? route.agent : undefined} folder={instance.local ? instance.handbook : undefined} inbox={instance.local ? instance.inputs.find(input => input.adapter.startsWith("package"))?.location : undefined} /></SessionsName.Provider>}
      {(mode === "rules" || mode === "gcontext") && <RulesPage key={mode} instance={instance} version={round} capturing={running?.state === "running" || running?.state === "starting"} shared={mode === "gcontext"}
        start={route.screen === "instance" && !!route.start} agents={routeHash({ screen: "instance", instance: instance.traces, mode: "connection" })}
        reader={settings.data?.reader.name ?? null} readerError={settings.error} retryReader={refresh} home={catalog.home} />}
    </main>}
  </>;
  const provided = problemState ? <ReviewProblemsContext.Provider value={problemState}>{body}</ReviewProblemsContext.Provider> : body;
  return instance.local ? <ProjectShell noProjectFolder={registry.received ? !project : instance.noProjectFolder} pageTitle={tabTitle} name={instance.name} title={project?.project} project={project?.key} traces={instance.traces} dashboard={!!catalog.dashboard}
      current={projectTab(mode)} page={pageName} todo={rows.data ? todo : null} running={running?.state === "running"}>{provided}</ProjectShell>
    : <>
      <HandbookTopBar mode={mode} collapsed={sidebar.collapsed} toggle={toggleSidebar} catalog={catalog} instance={instance} todo={rows.data ? todo : null} refresh={refresh}
        settings={settings} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen} />
      {body}
    </>;
}

// The settings.json of a handbook on the server: next to its traces folder, in its state folder.
const settingsFile = (traces: string) => `${traces.replace(/\/+$/, "").replace(/\/traces$/, "")}/settings.json`;
// Page names in the handbook shell. The local session list is called Review.
export const INSTANCE_PAGE_TITLE = { sessions: "Sessions", history: "Capture history", rules: "Rules", gcontext: "Rules", connection: "Agents", handbook: "Handbook" };
// The value of the last option of the handbook switch: it opens Start a handbook. A traces folder is an absolute path, so
// it is never this value.
const NEW_OPTION = "new";
// The top bar of a handbook: the sessions button, the handbook switch with Start a handbook, the pages with the to do count
// on Sessions, Refresh, and Settings.
// The item of the sidebar of a local handbook for a page of this shell: the sessions and their captures are Review.
export const projectTab = (mode: string): NavItem => mode === "handbook" ? "files" : mode === "rules" || mode === "gcontext" ? "rules" : mode === "connection" ? "agents" : "review";
// The button that folds the list of sessions to its strip of glyphs.
function SidebarToggle({ collapsed, toggle }: { collapsed: boolean; toggle: () => void }) {
  const label = collapsed ? "Show sessions" : "Collapse sessions";
  return <button className="inspect-icon sidebar-toggle" type="button" title={`${label} ([)`} aria-label={label} aria-keyshortcuts="[" aria-expanded={!collapsed} aria-controls="session-sidebar" onClick={toggle}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>;
}
export function HandbookTopBar({ mode, collapsed, toggle, catalog, instance, todo, refresh, settings, settingsOpen, setSettingsOpen }: {
  mode: InstanceMode; collapsed: boolean; toggle: () => void; catalog: Workspace; instance: WorkspaceInstance; todo: number | null; refresh: () => void;
  settings: { data: Settings | null; loading: boolean; error: string | null }; settingsOpen: boolean; setSettingsOpen: (value: boolean) => void;
}) {
  const switchHandbook = (value: string) => {
    if (value === NEW_OPTION) return go({ screen: "new" });
    const next = catalog.instances.find(item => item.traces === value);
    if (!next) return;
    if (next.local) return go({ screen: "home", name: next.name, ...(catalog.dashboard && !next.noProjectFolder && { tab: "dashboard" as const }) });
    go({ screen: "instance", instance: next.traces, mode });
  };
  return <header className="inspect-top">
    {mode === "sessions" && <SidebarToggle collapsed={collapsed} toggle={toggle} />}
    <a className="inspect-brand" href="#/instances">{catalog.dashboard ? "All projects" : "All handbooks"}</a>
    <select className="handbook-switch" aria-label="Handbook" value={instance.traces} onChange={event => switchHandbook(event.target.value)}>{catalog.instances.map(item => <option key={item.name} value={item.traces}>{item.name}</option>)}{!catalog.dashboard && <option value={NEW_OPTION}>+ Start a handbook</option>}</select>
    <nav aria-label="Main navigation">{(["sessions", "handbook", "rules", "connection"] as const).map(item => <a key={item} aria-current={(mode === item || (item === "sessions" && mode === "history") || (item === "rules" && mode === "gcontext")) ? "page" : undefined} href={routeHash({ screen: "instance", instance: instance.traces, mode: item })}>{item === "sessions" ? <>Sessions{todo !== null && todo > 0 && <span className="inspect-count" data-todo-count><span className="visually-hidden">, </span>{todo}<span className="visually-hidden"> to do</span></span>}</> : item === "handbook" ? "Handbook" : item === "rules" ? "Rules" : "Agents"}</a>)}</nav>
    <span className="inspect-spacer" />
    <button className="inspect-icon" type="button" title="Refresh" aria-label="Refresh" onClick={refresh}><RefreshCw size={16} /></button>
    <Dialog.Root open={settingsOpen} onOpenChange={setSettingsOpen}><Dialog.Trigger asChild><button className="inspect-icon" type="button" title="Settings" aria-label="Settings"><Settings2 size={17} /></button></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="inspect-overlay" /><Dialog.Content className="inspect-dialog" aria-describedby={undefined}><header><Dialog.Title>Settings</Dialog.Title><Dialog.Close className="inspect-icon" aria-label="Close settings"><X size={18} /></Dialog.Close></header><ReadState loading={settings.loading && !settings.data} error={settings.error} />{settings.data && <><dl className="inspect-meta"><dt>Handbook</dt><dd>{settings.data.handbook}</dd><dt>Reader</dt><dd>{settings.data.reader.name}</dd><dt>Model</dt><dd>{settings.data.model}</dd><dt>Sessions after</dt><dd>{settings.data.since ? new Date(settings.data.since).toLocaleString() : "All available sessions"}</dd></dl><details><summary>Full settings</summary><pre>{JSON.stringify(settings.data, null, 2)}</pre></details><p className="inspect-note" data-settings-file="">{`The values are in ${settingsFile(instance.traces)} on the server. Edit that file to change them, then Refresh.`}</p></>}</Dialog.Content></Dialog.Portal></Dialog.Root>
  </header>;
}

// The main area with no session open. All done (sessions, and none to do): a check, "Nothing to do", and "Show all
// sessions". Else "Select a session" with the link to Capture history, or, with no session at all, one sentence and no
// link (the rail has Capture history). missing: the session of the address is not in the list.
export function SessionsEmpty({ rows, missing, history, showAll }: { rows: RecordItem[]; missing: boolean; history: string; showAll: () => void }) {
  const alert = missing && <p role="alert">The selected session is no longer in the list.</p>;
  if (rows.length && !rows.some(pendingSession)) return <div className="inspect-empty-state all-done" data-all-done="">
    <span className="done-mark done-mark-big" aria-hidden="true"><Check size={24} strokeWidth={2.25} /></span>
    <h1>Nothing to do</h1>{alert}
    <button type="button" className="inspect-text-button all-done-link" onClick={showAll}>Show all sessions</button>
  </div>;
  if (!rows.length) return <div className="inspect-empty-state" data-no-session=""><BookOpen size={28} aria-hidden="true" /><h1>No session yet</h1><p>A session shows here when one of your agents ends it.</p>{alert}</div>;
  return <div className="inspect-empty-state"><BookOpen size={28} aria-hidden="true" /><h1>Select a session</h1>{alert}<a href={history}>Open capture history</a></div>;
}

// The glyph of a session state. The state word is in the tooltip and in the accessible name of the row.
const GLYPHS: Record<string, string> = { [localWords.get("nothing")!]: "nochange", [localWords.get("undone")!]: "rejected", [localWords.get("failed")!]: "failed", [localWords.get("open")!]: "open", Ready: "ready", Open: "open", "To review": "review", Failed: "failed", "Could not load": "failed", Capturing: "run", Accepted: "accepted", Rejected: "rejected", "No change": "nochange", "Nothing to change": "nochange", Discarded: "discarded" };
export function SessionGlyph({ status }: { status: string }) {
  const kind = status.startsWith(localWords.get("added")!.split("{{")[0]!) ? "accepted" : GLYPHS[status] ?? "previous";
  const icon = kind === "accepted" ? <Check size={14} strokeWidth={2.4} /> : kind === "rejected" ? <X size={14} strokeWidth={2.4} /> : kind === "nochange" ? <Minus size={14} strokeWidth={2.4} />
    : kind === "discarded" ? <Ban size={14} strokeWidth={2.2} /> : kind === "previous" ? <CircleDashed size={14} strokeWidth={2.2} /> : <span className="glyph-dot" />;
  return <span className="session-glyph" data-glyph={kind} aria-hidden="true">{icon}</span>;
}

// fold: the button that folds the list, at the right of the filter (a local handbook). local: a handbook of the local
// version: the days and times have the form of the other pages of a project, All says in one line what the list holds,
// and the sessions that start with the same message as three or more others fold at the end (repeatedRows).
// note: more words for the state line of a row, such as "2 problems" (review-problems.tsx). A local list shows the state
// line under every row; gcontext serve keeps it for a proposal to review.
export function SessionList({ rows, total, todo, filter, onFilter, query, onQuery, maps, route, open, loading, error, retry, running = null, fold, noMatch: none = false, local = false, note }: {
  rows: RecordItem[]; total: number; todo: number; filter: SessionFilter; onFilter: (value: SessionFilter) => void; query: string; onQuery: (value: string) => void;
  maps: RecordMap[]; route: HandbookRoute; open: (row: RecordItem) => void; loading: boolean; error: string | null; retry: () => void; running?: InstanceState | null; fold?: ReactElement; noMatch?: boolean; local?: boolean;
  note?: (row: RecordItem) => string | null;
}) {
  const repeated = local && filter === "all" && !query.trim() ? repeatedRows(rows) : new Set<RecordItem>();
  const folded = rows.filter(row => repeated.has(row) && !pendingSession(row) && !isCurrentSession(route, row));
  const [unfolded, setUnfolded] = useState(false);
  const byDay = (items: RecordItem[]) => {
    const groups = new Map<string, RecordItem[]>();
    for (const row of items) { const when = row.localSession ? row.time : row.started ?? row.time; const date = local ? localDay(when) : dateLabel(when); groups.set(date, [...groups.get(date) ?? [], row]); }
    return [...groups];
  };
  const item = (row: RecordItem) => {
    const selected = isCurrentSession(route, row);
    const status = sessionStatus(row, running), title = sessionTitle(row);
    // Local rows show the time of the last message. Other rows show the session start.
    const start = row.localSession ? row.time : row.started ?? row.time;
    const time = start && !Number.isNaN(Date.parse(start)) ? local ? localClock(start) : new Date(start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    // auto: gcontext captured the last part of the session by itself. A failed automatic capture shows its message.
    const auto = !!row.captures?.at(-1)?.automatic || !!row.automatic;
    const extra = note?.(row) ?? null;
    return <button type="button" className="session-item" key={`${row.input}:${row.path}`} data-todo={pendingSession(row) ? "" : undefined} data-status={status} aria-current={selected ? "true" : undefined}
      aria-label={`${row.request ? "Request: " : ""}${title}, ${status}${auto ? ", automatic" : ""}${row.automatic ? `, automatic capture failed: ${row.automatic.error}` : ""}`} title={`${title}: ${status}${auto ? ", automatic" : ""}`} onClick={() => open(row)}>
      <SessionGlyph status={row.automatic && status === "Ready" ? "Failed" : status} /><span className="session-item-title">{row.request && <span className="request-mark" data-request-mark="">Request</span>}{title}</span><time>{time}{auto && <span className="auto-mark" data-auto-mark="">auto</span>}</time>
      {(row.localSession || status === "To review" || local) && <span className="session-item-note local-session-state">{status}{extra && <span className="session-item-more" data-row-problems="">{` · ${extra}`}</span>}</span>}
      {row.automatic && <span className="session-item-note" data-automatic-failed="" title={row.automatic.error}>{`Automatic capture failed. ${row.automatic.error}`}</span>}
      {row.request && (status === "Capturing" || status === "Ready") && <span className="session-item-note request-note" data-request-note="">Your request. The proposal comes here.</span>}
    </button>;
  };
  // What All holds, in one calm line: every session that the agents sent, also the ones that have not ended.
  const notEnded = rows.filter(row => row.localSession?.state === "open").length;
  const says = local && filter === "all" && !query.trim() && rows.length > 0
    ? `${plural(rows.length, "session", "sessions")} that your agents sent from this project${notEnded ? `, also the ${count(notEnded)} that ${notEnded === 1 ? "has" : "have"} not ended yet` : ""}.` : null;
  return <>
    <div className="session-filter" role="group" aria-label="Filter sessions">
      <button type="button" aria-pressed={filter === "todo"} title="To do" aria-label={`To do: ${todo}`} onClick={() => onFilter("todo")}><span className="rail-text">To do</span><span className="inspect-count" data-todo-count data-zero={todo === 0 ? "" : undefined}>{todo}</span></button>
      <button type="button" className="rail-text" aria-pressed={filter === "all"} onClick={() => onFilter("all")}>All{local && <span className="session-all-count" data-all-count="">{total}</span>}</button>
      {fold}
    </div>
    <label className="session-search"><Search size={15} aria-hidden="true" /><input aria-label="Search sessions" placeholder="Find a session" value={query} onChange={event => onQuery(event.target.value)} /></label>
    <div className="session-list"><ReadState loading={loading} error={error} retry={retry} />{says && <p className="inspect-note rail-text session-says" data-list-says="">{says}</p>}
      {byDay(rows.filter(row => !folded.includes(row))).map(([date, items]) => <section key={date}><h2>{date}</h2>{items.map(item)}</section>)}
      {folded.length > 0 && <div className="session-fold" data-session-fold={folded.length}>
        <button type="button" className="inspect-text-button rail-text" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)} data-fold-toggle="">{unfolded ? "Hide" : "Show"} {plural(folded.length, "session", "sessions")} that start with the same message</button>
        <p className="inspect-note rail-text">An agent that starts other agents sends them the same first message each time.</p>
        {unfolded && byDay(folded).map(([date, items]) => <section key={date}><h2>{date}</h2>{items.map(item)}</section>)}
      </div>}
      {!loading && !error && none && <p className="inspect-note rail-text" data-no-match="">{/* The open session always stays in the list, so with it in view the line says "other". */}{filter === "todo" ? `No ${rows.length ? "other " : ""}session in To do matches "${query.trim()}". Choose All to search every session.` : `No ${rows.length ? "other " : ""}session matches "${query.trim()}".`}</p>}{!loading && !error && !none && !rows.length && <p className="inspect-note rail-text">{filter === "todo" && !query ? "No sessions to do." : total ? "No matching sessions." : "No sessions found."}</p>}</div>
    <a className="rail-history" title="Capture history" aria-label="Capture history" href={routeHash({ screen: "instance", instance: route.instance, mode: "history" })}><History size={15} aria-hidden="true" /><span className="rail-text">Capture history</span></a>
  </>;
}

export function ReadState({ loading, error, retry }: { loading?: boolean; error?: string | null; retry?: () => void }) {
  return error ? <div role="alert" className="inspect-error-block"><p>{error}</p>{retry && <button type="button" onClick={retry}>Try again</button>}</div> : loading ? <div className="inspect-loading" role="status" aria-label="Loading"><span className="inspect-spinner" aria-hidden="true" /></div> : null;
}

// rows: the session rows, so each capture says the title of its session row, the same title as Sessions (item 6).
export function rowTitleOf(rows: RecordItem[]): (dir: string) => string | undefined {
  const titles = new Map<string, string>();
  for (const row of rows) for (const dir of [row.previous?.dir, ...(row.captures ?? []).map(part => part.dir)]) if (dir) titles.set(dir, sessionTitle(row));
  return dir => titles.get(dir);
}
function CaptureHistory({ instance, version, rows, retry }: { instance: WorkspaceInstance; version: number; rows: RecordItem[]; retry: () => void }) {
  const state = useInspectionData(`history:${instance.name}`, version, () => loadInstance(browserReader, instance.traces));
  const titleOf = rowTitleOf(rows);
  const captures = state.data?.sessions.flatMap(session => session.captures).sort((a, b) => (b.startedAt ?? b.time ?? "").localeCompare(a.startedAt ?? a.time ?? "")) ?? [];
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const saved = window.history.state;
    if (!state.data || !saved?.captureHistoryLink) return;
    const { captureHistoryLink, ...rest } = saved;
    window.history.replaceState(rest, "");
    if (document.activeElement !== document.body) return;
    const link = Array.from(section.current?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])
      .find(anchor => anchor.getAttribute("href") === captureHistoryLink);
    link?.focus({ preventScroll: true });
  }, [state.data]);

  return <section ref={section} className="inspect-history">
    <a className="page-back" href={routeHash({ screen: "instance", instance: instance.traces })} data-history-back=""><ArrowLeft size={14} aria-hidden="true" />{instance.local ? "Review" : "Sessions"}</a>
    <h1>Capture history</h1>
    {captures.length > 0 && <p className="inspect-note">Open a capture to see its details.</p>}
    <ReadState loading={state.loading && !state.data} error={state.error} retry={retry} />
    {captures.map(capture => <a key={capture.dir} href={routeHash({ screen: "capture", instance: instance.traces, dir: capture.dir, piece: null, step: null })}
      onClick={event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        window.history.replaceState({ ...window.history.state, captureHistoryLink: event.currentTarget.getAttribute("href") }, "");
      }}>
      <span><strong>{titleOf(capture.dir) || capture.title || capture.name}</strong><small>{capture.startedAt ? reportTime(capture.startedAt) : capture.time}</small></span>
      <span>{resultWords(capture).word}{capture.automatic && <span className="auto-mark" data-auto-mark="" title={`Automatic capture of ${capture.automatic.agent}`}>auto</span>}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </a>)}
    {state.data && !state.error && !captures.length && <p className="inspect-note">No captures yet.</p>}
  </section>;
}
