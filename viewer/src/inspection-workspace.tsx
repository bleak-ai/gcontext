import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactElement } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, Ban, BookOpen, Check, CircleDashed, History, Menu, Minus, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Settings2, X } from "lucide-react";
import type { CreateReply, HandbookRemoveReply, Job, RequestReply, Workspace, WorkspaceInstance, RecordItem } from "../server/contract.ts";
import { pendingRow } from "../server/contract.ts";
import type { RecordMap } from "../../src/gateway/preanalyse/contract.ts";
import type { Settings } from "../../src/gateway/state/settings.ts";
import { go, routeHash, type Route } from "./common.tsx";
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
import type { InstanceState } from "./capture-progress.ts";

import sessionWords from "./session-states.md?raw";
const localWords = new Map(Array.from(sessionWords.matchAll(/^\| (\w+) \| (.+?) \|$/gm), match => [match[1], match[2]!]));
function localStatus(session: NonNullable<RecordItem["localSession"]>) {
  return localWords.get(session.state === "added" && session.more ? "more" : session.state)!
    .replace("{{file}}", () => session.file ?? "").replace("{{n}}", String(session.more ?? 0));
}
type HandbookRoute = Exclude<Route, { screen: "instances" } | { screen: "new" } | { screen: "home" }>;
export const sessionTitle = (row: RecordItem) => row.title || row.first || row.name;
// The state word of a session row. running: the capture lock of the handbook, when a capture runs on this session.
export const sessionStatus = (row: RecordItem, running?: InstanceState | null) => row.status === "discarded" ? "Discarded" : row.error ? "Could not load"
  : row.localSession ? localStatus(row.localSession)
  : (running?.state === "running" && running.session === row.name) || ["running", "waiting"].includes(row.addition?.status ?? "") ? "Capturing"
  : row.state === "open" ? "Open" : row.status === "new" ? "Ready"
  : row.addition?.nothing ? "Nothing to change"
  : ({ proposed: "To review", accepted: "Accepted", rejected: "Rejected", "no-change": "No change", failed: "Failed", superseded: "Previous proposal" }[row.addition?.status ?? ""] ?? (row.status === "failed" ? "Failed" : "Captured"));
// A session to do: new, failed, open, or with a proposal that waits for a decision.
export const pendingSession = (row: RecordItem) => pendingRow(row);
export type SessionFilter = "todo" | "all";
// The row of the page: the session of a session page, or the session whose last capture the capture page shows.
export const isCurrentSession = (route: HandbookRoute, row: RecordItem) => route.screen === "capture" ? row.previous?.dir === route.dir : route.session ? row.name === route.session : !!route.path && row.input === route.input && row.path === route.path;
// The rows of the list. The current session always shows, so the list never hides it.
export function shownSessions(rows: RecordItem[], filter: SessionFilter, query: string, current: (row: RecordItem) => boolean) {
  const words = query.toLocaleLowerCase();
  return rows.filter(row => current(row) || ((filter === "all" || pendingSession(row)) && `${sessionTitle(row)} ${row.name} ${row.origin ?? ""}`.toLocaleLowerCase().includes(words)));
}
// The next session to do after a decision: the first session to do that is not the current one and that can be captured or reviewed.
export const nextSessionRow = (rows: RecordItem[], current: (row: RecordItem) => boolean) => rows.find(row => pendingSession(row) && row.state !== "open" && !current(row)) ?? null;
const dateLabel = (date: string) => date && !Number.isNaN(Date.parse(date)) ? new Date(date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "Date not saved";
const SIDEBAR_KEY = "gcontext.viewer.sidebar";
const SIDEBAR_MIN = 192, SIDEBAR_MAX = 520, SIDEBAR_DEFAULT = 252;
// The saved sidebar: its width and whether it is collapsed to the strip of glyphs. An older saved "hidden" opens as the strip.
function savedSidebar() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SIDEBAR_KEY) ?? "null");
    return { width: typeof saved?.width === "number" && Number.isFinite(saved.width) ? Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, saved.width)) : SIDEBAR_DEFAULT, collapsed: saved?.collapsed === true || saved?.hidden === true };
  } catch { return { width: SIDEBAR_DEFAULT, collapsed: false }; }
}

export function InspectionWorkspace({ route }: { route: Exclude<Route, { screen: "home" }> }) {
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
  // After Remove handbook: the list of handbooks, with one line that says what went. The line goes when the person
  // opens another page.
  const [removedText, setRemovedText] = useState<string | null>(null);
  const removed = (reply: HandbookRemoveReply) => { setRemovedText(removedLine(reply)); setRound(value => value + 1); go({ screen: "instances" }); };
  useEffect(() => { if (route.screen !== "instances") setRemovedText(null); }, [route.screen]);
  return <div className="inspection-app">
    {!catalog.data ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a></header><main className="inspect-startup"><ReadState loading={catalog.loading} error={catalog.error} retry={() => setRound(value => value + 1)} /></main></>
      : route.screen === "instances" ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a><span className="inspect-spacer" /><button className="inspect-icon" type="button" aria-label="Refresh handbooks" onClick={() => setRound(value => value + 1)}><RefreshCw size={17} /></button></header>
        <HomePage instances={catalog.data.instances} removedText={removedText} /></>
      : route.screen === "new" ? <><header className="inspect-top"><a className="inspect-brand" href="#/instances">gcontext</a></header>
        <StartHandbookPage created={created} /></>
        : selected ? <HandbookWorkspace key={selected.name} route={route} catalog={catalog.data} instance={selected} removed={removed} />
          : <main className="inspect-welcome"><a href="#/instances">Handbooks</a><p role="alert">This handbook is not available in the data folder.</p><button type="button" onClick={() => setRound(value => value + 1)}>Refresh</button></main>}
  </div>;
}

// The home page (item 11): each handbook with one line, what waits
// and the last change, in place of its path. A handbook with something to do opens on Sessions, one with nothing to do
// on the Handbook tab. An empty server says what a handbook is, with Start a handbook.
export const HANDBOOK_IS = "A handbook is a folder of Markdown files with what your agents know and how they do things. Agents read it at the start of a session. Their sessions add to it, by the rules that you set.";
export function HomePage({ instances, removedText, now = new Date() }: { instances: WorkspaceInstance[]; removedText?: string | null; now?: Date }) {
  return <main className="inspect-welcome">
    <h1>Your handbooks</h1>
    {removedText && <p className="inspect-removed" role="status" data-removed-line="">{removedText}</p>}
    {instances.length ? <div className="inspect-handbooks">{instances.map(item => {
      const work = !!item.todo, calm = item.todo === 0 && !item.problem;
      return <button type="button" key={item.name} data-home-row={item.name} data-opens={item.local ? "home" : calm ? "handbook" : "sessions"}
        onClick={() => go(item.local ? { screen: "home", name: item.name } : { screen: "instance", instance: item.traces, ...(calm ? { mode: "handbook" as const } : {}) })}>
        <span className="home-dot" data-work={work ? "" : undefined} aria-hidden="true" />
        <span><strong>{item.name}</strong><small data-home-line="">{item.problem || homeLine(item, now)}</small></span><ArrowUpRight size={17} /></button>;
    })}
      <a className="inspect-new-link" href={routeHash({ screen: "new" })} data-new-link>+ Start a handbook</a></div>
      : <div className="home-empty" data-home-empty=""><p>{HANDBOOK_IS}</p><a className="conn-create" href={routeHash({ screen: "new" })} data-new-link>Start a handbook</a></div>}
  </main>;
}
// The line of one handbook: "2 to do. Last change today 21:03, automatic." or "Nothing to do. Last change 14 Nov."
export function homeLine(item: Pick<WorkspaceInstance, "todo" | "last">, now = new Date()): string {
  const todo = item.todo === undefined ? "" : item.todo ? `${item.todo} to do.` : "Nothing to do.";
  const two = (value: number) => String(value).padStart(2, "0");
  let last = "No change yet.";
  if (item.last) {
    const date = new Date(item.last.time);
    const today = date.toDateString() === now.toDateString();
    const when = today ? `today ${two(date.getHours())}:${two(date.getMinutes())}` : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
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
    return <CaptureInspectionView key={route.dir} dir={route.dir} instance={instance} settings={settings} refresh={refresh} running={running} next={next} row={owner} />;
  }
  if (row) return <SessionInspection key={`${row.input}:${row.path}`} row={row} instance={instance} settings={settings} version={version} refresh={refresh} running={running} next={next} />;
  return null;
}

function HandbookWorkspace({ route, catalog, instance, removed }: { route: HandbookRoute; catalog: Workspace; instance: WorkspaceInstance; removed: (reply: HandbookRemoveReply) => void }) {
  const [round, setRound] = useState(0), [mobile, setMobile] = useState(false), [settingsOpen, setSettingsOpen] = useState(false);
  // In a half screen (under about 1000 px) the sidebar starts collapsed to its strip. That start is not saved, so a
  // wide window opens the sidebar as the person left it.
  const narrowStart = useRef(false);
  const [sidebar, setSidebar] = useState(() => {
    const saved = savedSidebar();
    narrowStart.current = !saved.collapsed && typeof window.matchMedia === "function" && window.matchMedia(NARROW).matches;
    return narrowStart.current ? { ...saved, collapsed: true } : saved;
  }), [resizing, setResizing] = useState(false);
  const [filter, setFilter] = useState<SessionFilter>(instance.local ? "all" : "todo"), [query, setQuery] = useState("");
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
  const mode = route.screen === "capture" ? "sessions" : route.mode ?? "sessions";
  const row = route.screen === "instance" ? rows.data?.find(item => isCurrentSession(route, item)) : null;
  const list = rows.data ?? [];
  const current = (item: RecordItem) => isCurrentSession(route, item);
  const shown = shownSessions(list, filter, query, current);
  const todo = list.filter(pendingSession).length;
  const open = (item: RecordItem) => {
    setMobile(false);
    if (item.previous && item.status === "captured") go({ screen: "capture", instance: instance.traces, dir: item.previous.dir, step: null, piece: null });
    else if (session !== item.name) go({ screen: "instance", instance: instance.traces, input: item.input, path: item.path });
  };
  // Ask on the Handbook tab: the request row and its capture job. Sessions opens the row once the list holds it, and the
  // session page takes the job, so it shows the progress and then opens the proposal.
  const [asked, setAsked] = useState<RequestReply | null>(null);
  const onAsked = useCallback((request: RequestReply, job: Job) => { handOverJob(request, job); setAsked(request); refresh(); }, [refresh]);
  useEffect(() => {
    if (asked && rows.data?.some(item => item.input === asked.input && item.path === asked.path)) { setAsked(null); go({ screen: "instance", instance: instance.traces, input: asked.input, path: asked.path }); }
  }, [asked, rows.data, instance.traces]);
  const nextRow = nextSessionRow(list, current);
  const next: NextSession = nextRow ? { title: sessionTitle(nextRow), open: () => open(nextRow) } : null;
  useEffect(() => {
    const first = instance.local ? rows.data?.[0] : rows.data?.find(pendingSession);
    if (route.screen === "instance" && mode === "sessions" && !session && !route.path && !route.editCapture && first) open(first);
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
      const { shown: items, current: isCurrent, open: openRow } = keys.current;
      if (!items.length) return;
      const at = items.findIndex(isCurrent);
      const target = items[at < 0 ? 0 : Math.max(0, Math.min(items.length - 1, at + (action === "next-session" ? 1 : -1)))];
      if (target && !isCurrent(target)) openRow(target);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, toggleSidebar]);
  return <>
    <HandbookTopBar mode={mode} collapsed={sidebar.collapsed} toggle={toggleSidebar} catalog={catalog} instance={instance} todo={rows.data ? todo : null} refresh={refresh}
      settings={settings} settingsOpen={settingsOpen} setSettingsOpen={setSettingsOpen} />
    {mode === "sessions" ? <div className={`inspect-workspace${mobile ? " sessions-visible" : ""}${sidebar.collapsed ? " sidebar-collapsed" : ""}${resizing ? " sidebar-resizing" : ""}`} style={{ "--session-rail-width": `${sidebar.width}px` } as CSSProperties}>
      <aside className="session-rail" id="session-sidebar" aria-label="Sessions">{running?.state === "running" && <a className="active-capture" title="Capture is running" aria-label="Capture is running" href={routeHash({ screen: "capture", instance: instance.traces, dir: running.dir, step: null, piece: null })}><span className="session-glyph" data-glyph="run" aria-hidden="true"><span className="glyph-dot" /></span><span className="rail-text">Capture is running</span><ArrowUpRight size={13} className="rail-text" aria-hidden="true" /></a>}
        <SessionList rows={shown} total={list.length} todo={todo} filter={filter} onFilter={setFilter} query={query} onQuery={setQuery} maps={maps.data ?? []} route={route} open={open} loading={rows.loading && !rows.data} error={rows.error} retry={refresh} running={running} />
        {!sidebar.collapsed && <div className="sidebar-resize" role="separator" tabIndex={0} aria-label="Resize sidebar" aria-orientation="vertical" aria-controls="session-sidebar" aria-valuemin={SIDEBAR_MIN} aria-valuemax={SIDEBAR_MAX} aria-valuenow={sidebar.width}
          onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); drag.current = { id: event.pointerId, x: event.clientX, width: event.currentTarget.parentElement!.getBoundingClientRect().width }; setResizing(true); }}
          onPointerMove={event => { if (drag.current?.id === event.pointerId) resizeSidebar(drag.current.width + event.clientX - drag.current.x); }}
          onPointerUp={endResize} onPointerCancel={endResize} onLostPointerCapture={() => { drag.current = null; setResizing(false); }}
          onDoubleClick={() => resizeSidebar(SIDEBAR_DEFAULT)}
          onKeyDown={event => { const width = event.key === "ArrowLeft" ? sidebar.width - 16 : event.key === "ArrowRight" ? sidebar.width + 16 : event.key === "Home" ? SIDEBAR_MIN : event.key === "End" ? SIDEBAR_MAX : null; if (width !== null) { event.preventDefault(); resizeSidebar(width); } }} />}
      </aside>
      <main className="inspection-main"><div className="mobile-session-control"><button type="button" onClick={() => setMobile(!mobile)} aria-expanded={mobile} aria-controls="session-sidebar"><Menu size={16} />Sessions</button></div>
        {sessionScreen({ route, row, instance, settings: settings.data, version: round, refresh, running, next, rows: list })
          ?? (rows.data ? <SessionsEmpty rows={rows.data} missing={route.screen === "instance" && !!route.input} history={routeHash({ screen: "instance", instance: instance.traces, mode: "history" })} showAll={() => setFilter("all")} /> : <ReadState loading error={rows.error} retry={refresh} />)}
      </main>
    </div> : <main className="inspect-secondary">
      {mode === "handbook" && <HandbookMode instance={instance} traces={instance.traces} file={route.screen === "instance" ? route.file : undefined} display={route.screen === "instance" ? route.display : undefined} round={round} home={catalog.home} asked={onAsked} />}
      {mode === "history" && <CaptureHistory instance={instance} version={round} rows={list} />}
      {mode === "connection" && <ConnectionPage instance={instance.name} version={round} removed={removed} sessions={routeHash({ screen: "instance", instance: instance.traces, mode: "sessions" })} agent={route.screen === "instance" ? route.agent : undefined} />}
      {(mode === "rules" || mode === "gcontext") && <RulesPage key={mode} instance={instance} version={round} capturing={running?.state === "running" || running?.state === "starting"} shared={mode === "gcontext"}
        start={route.screen === "instance" && !!route.start} agents={routeHash({ screen: "instance", instance: instance.traces, mode: "connection" })}
        reader={settings.data?.reader.name ?? null} readerError={settings.error} home={catalog.home} />}
    </main>}
  </>;
}

// The settings.json of a handbook on the server: next to its traces folder, in its state folder.
const settingsFile = (traces: string) => `${traces.replace(/\/+$/, "").replace(/\/traces$/, "")}/settings.json`;
// The value of the last option of the handbook switch: it opens Start a handbook. A traces folder is an absolute path, so
// it is never this value.
const NEW_OPTION = "new";
// The top bar of a handbook: the sessions button, the handbook switch with Start a handbook, the pages with the to do count
// on Sessions, Refresh, and Settings.
export function HandbookTopBar({ mode, collapsed, toggle, catalog, instance, todo, refresh, settings, settingsOpen, setSettingsOpen }: {
  mode: string; collapsed: boolean; toggle: () => void; catalog: Workspace; instance: WorkspaceInstance; todo: number | null; refresh: () => void;
  settings: { data: Settings | null; loading: boolean; error: string | null }; settingsOpen: boolean; setSettingsOpen: (value: boolean) => void;
}) {
  const sidebarLabel = collapsed ? "Show sessions" : "Collapse sessions";
  return <header className="inspect-top">
    {mode === "sessions" && <button className="inspect-icon sidebar-toggle" type="button" title={`${sidebarLabel} ([)`} aria-label={sidebarLabel} aria-keyshortcuts="[" aria-expanded={!collapsed} aria-controls="session-sidebar" onClick={toggle}>{collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}</button>}
    <a className="inspect-brand" href="#/instances">gcontext</a>
    <select className="handbook-switch" aria-label="Handbook" value={instance.traces} onChange={event => { const next = catalog.instances.find(item => item.traces === event.target.value); go(event.target.value === NEW_OPTION ? { screen: "new" } : next?.local ? { screen: "home", name: next.name } : { screen: "instance", instance: event.target.value }); }}>{catalog.instances.map(item => <option key={item.name} value={item.traces}>{item.name}</option>)}<option value={NEW_OPTION}>+ Start a handbook</option></select>
    {instance.local && <a className="home-back" href={routeHash({ screen: "home", name: instance.name })} data-home-back="">Home</a>}
    <nav aria-label="Main navigation">{(["sessions", "handbook", "rules", "connection"] as const).map(item => <a key={item} aria-current={(mode === item || (item === "sessions" && mode === "history") || (item === "rules" && mode === "gcontext")) ? "page" : undefined} href={routeHash({ screen: "instance", instance: instance.traces, mode: item })}>{item === "sessions" ? <>Sessions{todo !== null && todo > 0 && <span className="inspect-count" data-todo-count><span className="visually-hidden">, </span>{todo}<span className="visually-hidden"> to do</span></span>}</> : item === "handbook" ? "Handbook" : item === "rules" ? "Rules" : "Agents"}</a>)}</nav>
    <span className="inspect-spacer" />
    <button className="inspect-icon" type="button" title="Refresh" aria-label="Refresh" onClick={refresh}><RefreshCw size={16} /></button>
    <Dialog.Root open={settingsOpen} onOpenChange={setSettingsOpen}><Dialog.Trigger asChild><button className="inspect-icon" type="button" title="Settings" aria-label="Settings"><Settings2 size={17} /></button></Dialog.Trigger><Dialog.Portal><Dialog.Overlay className="inspect-overlay" /><Dialog.Content className="inspect-dialog" aria-describedby={undefined}><header><Dialog.Title>Settings</Dialog.Title><Dialog.Close className="inspect-icon" aria-label="Close settings"><X size={18} /></Dialog.Close></header><ReadState loading={settings.loading && !settings.data} error={settings.error} />{settings.data && <><dl className="inspect-meta"><dt>Handbook</dt><dd>{settings.data.handbook}</dd><dt>Reader</dt><dd>{settings.data.reader.name}</dd><dt>Model</dt><dd>{settings.data.model}</dd><dt>Sessions after</dt><dd>{settings.data.since ? new Date(settings.data.since).toLocaleString() : "All available sessions"}</dd></dl><details><summary>Full settings</summary><pre>{JSON.stringify(settings.data, null, 2)}</pre></details><p className="inspect-note" data-settings-file="">{`The values are in ${settingsFile(instance.traces)} on the server. Edit that file to change them, then Refresh.`}</p></>}</Dialog.Content></Dialog.Portal></Dialog.Root>
  </header>;
}

// The main area with no session open. All done (sessions, and none to do): a check, "Nothing to do", and "Show all
// sessions". Else "Select a session", or "No sessions yet". missing: the session of the address is not in the list.
export function SessionsEmpty({ rows, missing, history, showAll }: { rows: RecordItem[]; missing: boolean; history: string; showAll: () => void }) {
  const alert = missing && <p role="alert">The selected session is no longer in the reader list.</p>;
  if (rows.length && !rows.some(pendingSession)) return <div className="inspect-empty-state all-done" data-all-done="">
    <span className="done-mark done-mark-big" aria-hidden="true"><Check size={24} strokeWidth={2.25} /></span>
    <h1>Nothing to do</h1>{alert}
    <button type="button" className="inspect-text-button all-done-link" onClick={showAll}>Show all sessions</button>
  </div>;
  return <div className="inspect-empty-state"><BookOpen size={28} aria-hidden="true" /><h1>{rows.length ? "Select a session" : "No sessions yet"}</h1>{!rows.length && <p>Sessions will appear when the reader finds them in the project.</p>}{alert}<a href={history}>Open capture history</a></div>;
}

// The glyph of a session state. The state word is in the tooltip and in the accessible name of the row.
const GLYPHS: Record<string, string> = { [localWords.get("nothing")!]: "nochange", [localWords.get("undone")!]: "rejected", [localWords.get("failed")!]: "failed", Ready: "ready", Open: "open", "To review": "review", Failed: "failed", "Could not load": "failed", Capturing: "run", Accepted: "accepted", Rejected: "rejected", "No change": "nochange", "Nothing to change": "nochange", Discarded: "discarded" };
export function SessionGlyph({ status }: { status: string }) {
  const kind = status.startsWith(localWords.get("added")!.split("{{")[0]!) ? "accepted" : GLYPHS[status] ?? "previous";
  const icon = kind === "accepted" ? <Check size={14} strokeWidth={2.4} /> : kind === "rejected" ? <X size={14} strokeWidth={2.4} /> : kind === "nochange" ? <Minus size={14} strokeWidth={2.4} />
    : kind === "discarded" ? <Ban size={14} strokeWidth={2.2} /> : kind === "previous" ? <CircleDashed size={14} strokeWidth={2.2} /> : <span className="glyph-dot" />;
  return <span className="session-glyph" data-glyph={kind} aria-hidden="true">{icon}</span>;
}

export function SessionList({ rows, total, todo, filter, onFilter, query, onQuery, maps, route, open, loading, error, retry, running = null }: {
  rows: RecordItem[]; total: number; todo: number; filter: SessionFilter; onFilter: (value: SessionFilter) => void; query: string; onQuery: (value: string) => void;
  maps: RecordMap[]; route: HandbookRoute; open: (row: RecordItem) => void; loading: boolean; error: string | null; retry: () => void; running?: InstanceState | null;
}) {
  const groups = new Map<string, RecordItem[]>();
  for (const row of rows) { const date = dateLabel(row.localSession ? row.time : row.started ?? row.time); groups.set(date, [...groups.get(date) ?? [], row]); }
  return <>
    <div className="session-filter" role="group" aria-label="Filter sessions">
      <button type="button" aria-pressed={filter === "todo"} title="To do" aria-label={`To do: ${todo}`} onClick={() => onFilter("todo")}><span className="rail-text">To do</span><span className="inspect-count" data-todo-count>{todo}</span></button>
      <button type="button" className="rail-text" aria-pressed={filter === "all"} onClick={() => onFilter("all")}>All</button>
    </div>
    <label className="session-search"><Search size={15} aria-hidden="true" /><input aria-label="Search sessions" placeholder="Find a session" value={query} onChange={event => onQuery(event.target.value)} /></label>
    <div className="session-list"><ReadState loading={loading} error={error} retry={retry} />{[...groups].map(([date, items]) => <section key={date}><h2>{date}</h2>{items.map(row => {
      const selected = isCurrentSession(route, row);
      const status = sessionStatus(row, running), title = sessionTitle(row);
      // Local rows show the time of the last message. Other rows show the session start.
      const start = row.localSession ? row.time : row.started ?? row.time;
      const time = start && !Number.isNaN(Date.parse(start)) ? new Date(start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      // auto: gcontext captured the last part of the session by itself. A failed automatic capture shows its message.
      const auto = !!row.captures?.at(-1)?.automatic || !!row.automatic;
      return <button type="button" className="session-item" key={`${row.input}:${row.path}`} data-todo={pendingSession(row) ? "" : undefined} data-status={status} aria-current={selected ? "true" : undefined}
        aria-label={`${row.request ? "Request: " : ""}${title}, ${status}${auto ? ", automatic" : ""}${row.automatic ? `, automatic capture failed: ${row.automatic.error}` : ""}`} title={`${title}: ${status}${auto ? ", automatic" : ""}`} onClick={() => open(row)}>
        <SessionGlyph status={row.automatic && status === "Ready" ? "Failed" : status} /><span className="session-item-title">{row.request && <span className="request-mark" data-request-mark="">Request</span>}{title}</span><time>{time}{auto && <span className="auto-mark" data-auto-mark="">auto</span>}</time>
        {row.localSession && <span className="session-item-note local-session-state">{status}</span>}
        {row.automatic && <span className="session-item-note" data-automatic-failed="" title={row.automatic.error}>{`Automatic capture failed. ${row.automatic.error}`}</span>}
        {row.request && (status === "Capturing" || status === "Ready") && <span className="session-item-note request-note" data-request-note="">Your request. The proposal comes here.</span>}
      </button>;
    })}</section>)}{!loading && !error && !rows.length && <p className="inspect-note rail-text">{filter === "todo" && !query ? "No sessions to do." : total ? "No matching sessions." : "No sessions found."}</p>}</div>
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
function CaptureHistory({ instance, version, rows }: { instance: WorkspaceInstance; version: number; rows: RecordItem[] }) {
  const state = useInspectionData(`history:${instance.name}`, version, () => loadInstance(browserReader, instance.traces));
  const titleOf = rowTitleOf(rows);
  const captures = state.data?.sessions.flatMap(session => session.captures).sort((a, b) => (b.startedAt ?? b.time ?? "").localeCompare(a.startedAt ?? a.time ?? "")) ?? [];
  return <section className="inspect-history"><h1>Capture history</h1><ReadState loading={state.loading && !state.data} error={state.error} />{captures.map(capture => <a key={capture.dir} href={routeHash({ screen: "capture", instance: instance.traces, dir: capture.dir, piece: null, step: null })}><span><strong>{titleOf(capture.dir) || capture.title || capture.name}</strong><small>{capture.startedAt ? new Date(capture.startedAt).toLocaleString() : capture.time}</small></span><span>{resultWords(capture).word}{capture.automatic && <span className="auto-mark" data-auto-mark="" title={`Automatic capture of ${capture.automatic.agent}`}>auto</span>}</span><ArrowUpRight size={16} /></a>)}{state.data && !captures.length && <p className="inspect-note">No captures yet.</p>}</section>;
}
