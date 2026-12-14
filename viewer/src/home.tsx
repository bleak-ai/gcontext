import { useSetupCopy } from "./client-steps.tsx";
import { useLive } from "./lib/live.ts";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { HomeChange, HomeFile, HomeText, HomeView, WorkspaceInstance } from "../server/contract.js";
import { go, plural, routeHash, type NeedsHandbook } from "./common.tsx";
import { branches } from "./displays/branches.tsx";
import { tree } from "./displays/tree.tsx";
import { SETUP, useHealthRows } from "./project-health.tsx";
import { emptyHandbook, FileView } from "./handbook-mode.tsx";
import { ArrowLink, CopyLine, Empty, PageError, PageLoading, agentLine, distinctResultLabels, message, reportTime, shortName, useHandbookTodo } from "./page-kit.tsx";
import { RulesPage } from "./rules-page.tsx";
import { SidePanel } from "./shell.tsx";
import { workspace } from "./workspace.tsx";

// The first screen of a handbook of the local version (option B): where
// the handbook is, the map on the left (the Branches display), and the changes on the right, each with its files and Undo.
// It is live: the server sends an event when something changed (server/events.ts), and the screen reads again. Every
// page of a project has the one top bar HomeTop: Project, and with a handbook Handbook, Rules, Review and Agents.

const PAGE = 10;

// ---------- the data ----------

// The same value as before keeps its identity, so a refresh that changes nothing does not draw the map again.
export const kept = <T,>(before: T | undefined, next: T): T => before !== undefined && JSON.stringify(before) === JSON.stringify(next) ? before : next;
export const keptView = (before: HomeView | null, next: HomeView): HomeView => before ? { ...next, files: kept(before.files, next.files), marks: kept(before.marks, next.marks), changes: kept(before.changes, next.changes) } : next;

// lost: the server does not answer.
function useHome(name: string) {
  const [limit, setLimit] = useState(PAGE);
  const [state, setState] = useState<{ view: HomeView | null; error: string | null; lost: boolean }>({ view: null, error: null, lost: false });
  const turn = useRef(0), stamp = useRef("");
  const load = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const view = await workspace<HomeView>("home", { instance: name, limit });
      if (mine !== turn.current) return;
      stamp.current = view.stamp;
      setState((before) => ({ view: keptView(before.view, view), error: null, lost: false }));
    } catch (failure) {
      if (mine === turn.current) setState((before) => ({ ...before, ...(failure instanceof TypeError ? { lost: true } : { error: message(failure) }) }));
    }
  }, [name, limit]);
  useEffect(() => { void load(); }, [load]);
  useLive(name, {
    message: value => { if (value !== stamp.current) void load(); },
    visible: load,
    connection: open => setState(before => before.lost === !open ? before : { ...before, lost: !open }),
  });
  return { ...state, load, older: () => setLimit((value) => value + PAGE) };
}

// ---------- the list of changes ----------

// The time of a change, in the form of every page of a project (reportTime of page-kit.tsx): "today, 21:03",
// "24 Nov, 09:05", and the year when it is not this one.
export const whenLabel = (time: string, now = new Date()): string => reportTime(time, now);
const quietText = (sessions: number) => `${plural(sessions, "session", "sessions")}, nothing new to keep`;

function FileRow({ file, onOpen }: { file: HomeFile; onOpen: () => void }) {
  return <li><button type="button" onClick={onOpen} data-change-file={file.path}>{file.to ? <>{file.path} <span aria-hidden="true">&rarr;</span><span className="visually-hidden">to</span> {file.to}</> : file.path}</button>
    {!file.to && <>{(file.added > 0 || !file.removed) && <span className="plus">+{file.added}</span>}{file.removed > 0 && <span className="minus">-{file.removed}</span>}</>}</li>;
}

export function ChangeEntry({ change, now, busy = false, problem, advanced, href, onOpen, onUndo }: { change: HomeChange; now?: Date; busy?: boolean; problem?: string; advanced?: string; href?: string; onOpen: (path: string) => void; onUndo: () => void }) {
  return <li className={`home-entry${change.undone ? " gone" : ""}`} data-home-change={change.kind} data-change-id={change.id}>
    <div className="home-entry-top"><b>{href ? <a href={href}>{change.title}</a> : change.title}</b><time dateTime={change.time}>{whenLabel(change.time, now)}</time></div>
    {change.kind === "failed" && <p className="home-failed">gcontext could not read it.{change.reason ? ` ${change.reason}` : ""}{change.again ? ` ${change.again}` : ""}{advanced && <> <a href={advanced}>Details</a></>}</p>}
    {change.undone && <div className="page-dim" data-undone="">Undone</div>}
    {change.files.length > 0 && <ul>{change.files.map((file) => <FileRow key={file.path} file={file} onOpen={() => onOpen(file.path)} />)}</ul>}
    {change.undo && <button type="button" className="page-act" disabled={busy} onClick={onUndo} data-undo="">Undo</button>}
    {problem && <p className="page-problem" role="alert">{problem}</p>}
  </li>;
}

function FirstSession({ view }: { view: HomeView }) {
  if (view.running) return <>Your session is being read. Its result will appear here when it finishes.</>;
  if (view.retryReason) return <>{view.retryReason} gcontext will try again automatically.</>;
  if (view.sessionQueued) return <>Your session has finished and is waiting to be read. Check here for its result.</>;
  if (view.projectPhase === "off") return <>Capture is off. Run <code>gcontext on</code> in the project folder, then finish a new Claude Code or Codex session there.</>;
  if (view.projectPhase === "active") return <>Finish a Claude Code or Codex session in this project. Check here to see what gcontext kept.</>;
  if (view.projectPhase) return <>Finish setting up gcontext in the project folder to start capturing sessions.</>;
  if (view.reader === "package") return <>Send a finished session package to this handbook. Open <a href={routeHash({ screen: "instance", instance: view.traces, mode: "sessions" })}>Sessions</a> to capture it.</>;
  return <>Finish a session with your connected agent. Check here to see what gcontext kept.</>;
}

export function ChangeList({ view, now, busy = null, problem, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  const quiet = (after: string) => view.quiet.filter(line => line.after === after).map(line => {
    const results = line.results ?? [];
    const labels = distinctResultLabels(results.map(result => `${result.title} · ${whenLabel(result.time, now)}`));
    const links = results.map((result, index) => <a key={result.receipt} href={routeHash({ screen: "home", name: view.name, receipt: result.receipt })}>{labels[index]}</a>);
    return <li key={`quiet ${after}`} className="home-quiet" data-home-quiet="">
      {links.length > 1 ? <details><summary>{quietText(line.sessions)}</summary><ul>{links.map(link => <li key={link.key}>{link}</li>)}</ul></details>
        : <>{quietText(line.sessions)}{links.length === 1 && <> · {links[0]}</>}</>}
    </li>;
  });
  return <section className="home-changes" aria-labelledby="home-changes">
    <h2 id="home-changes" tabIndex={-1}>Changes</h2>
    {view.waits > 0 && <p className="home-waits"><a href={routeHash(view.waitingCapture ? { screen: "capture", instance: view.traces, dir: view.waitingCapture, piece: null, step: null } : { screen: "instance", instance: view.traces })} data-home-waits="">{view.secretWait ? `${view.waits} ${view.waits === 1 ? "change waits" : "changes wait"}, one looks like it holds a secret` : view.waits === 1 ? "1 change waits for your review" : `${view.waits} changes wait for your review`}</a></p>}
    {!view.changes.length && !view.quiet.length && !view.waits && <Empty data-home-empty=""><FirstSession view={view} /></Empty>}
    <ol>{quiet("")}{view.changes.flatMap((change) => [<ChangeEntry key={change.id} change={change} now={now} busy={busy !== null} problem={problem?.id === change.id ? problem.text : undefined}
        href={change.kind !== "session" ? undefined : change.dir ? routeHash({ screen: "capture", instance: view.traces, dir: change.dir, piece: null, step: null }) : routeHash({ screen: "home", name: view.name, ...(change.receipt ? { receipt: change.receipt } : { change: change.id }) })}
        advanced={change.dir && routeHash({ screen: "capture", instance: view.traces, dir: change.dir, piece: null, step: null })} onOpen={(path) => onOpen(change, path)} onUndo={() => onUndo(change)} />, ...quiet(change.id)])}</ol>
    {view.older > 0 && <button type="button" className="page-quiet" onClick={onOlder} data-older="">Older</button>}
  </section>;
}

// ---------- the file window ----------

// A file of the map, or one file of a change with the lines that it added. It reads again when the screen does, and the
// text stays until the next one is there.
type Opened = { path: string; change?: string };
function FileWindow({ name, traces, opened, stamp, onOpen, onClose }: { name: string; traces: string; opened: Opened; stamp: string; onOpen: (path: string) => void; onClose: () => void }) {
  const [data, setData] = useState<HomeText | null>(null), [error, setError] = useState<string | null>(null), [raw, setRaw] = useState(false);
  useEffect(() => {
    let live = true;
    workspace<HomeText>("home-file", { instance: name, id: opened.change, path: opened.path }).then((next) => { if (live) { setData((before) => kept(before ?? undefined, next)); setError(null); } }, (failure: unknown) => { if (live) { setData(null); setError(message(failure)); } });
    return () => { live = false; };
  }, [name, opened.path, opened.change, stamp]);
  return <FileView path={opened.path} text={data?.text ?? null} error={error} raw={raw} onRaw={setRaw} traces={traces} pending={[]} fileHref={(path) => routeHash({ screen: "home", name, opened: { path } })} onOpen={onOpen} added={data?.added} word={data?.word} onClose={onClose} />;
}

// ---------- the screen ----------

function CopyPath({ path }: { path: string }) {
  const { status, copy } = useSetupCopy(path);
  return <><button type="button" onClick={() => void copy()} data-copy-path={path}>{status === "copied" ? "Copied" : "Copy path"}</button>
    {status === "failed" && <span role="alert">Copy failed. Select the text to copy it. <code>{path}</code></span>}</>;
}

// The short name of a handbook and its count of To do are pieces of every page of a project (page-kit.tsx).
export { shortName, useHandbookTodo };

// The tabs of a project, in one order on each of its pages (home.tsx, project-screen.tsx, and the review
// pages of inspection-workspace.tsx). No tab: Handbook.
export type ProjectTab = "dashboard" | "map" | "history" | "review" | "rules" | "agents";

// The one top bar of a project, on every page of it: the project screen, its older views, and the handbook pages. It
// always has the same five tabs, also while the page loads and for a project with no handbook: a tab never depends on
// what the bar knows. name: the handbook, when the bar knows it. With no name a tab of the handbook leads to its page by
// the project (#/project/<key>/rules), and that page opens the real one or says how to set up a handbook. title: the
// name of the folder of the project, when the Dashboard knows it. project: the report folder of the project, for the ways to its context map and its history. dashboard: the
// Dashboard pages exist (a local viewer), with or without context-health on this machine. todo: the count
// on Review; with no todo the bar reads it. The bar has the same parts in the same place on each page, so nothing moves
// when the person goes from one tab to the next.
export function HomeTop(props: { noProjectFolder?: boolean; pageTitle?: string; name?: string; title?: string; traces?: string; tab?: ProjectTab; running: boolean; dashboard?: boolean; project?: string; todo?: number | null; stamp?: string }) {
  // Each tab is another page, and each page gets the parts of the bar from its own requests, so a new page would draw
  // the bar in two or three forms. The bar draws what it showed last for the project until the page knows better.
  const known = props.noProjectFolder ? null : topOf(props);
  const { tab, running, stamp } = props;
  const name = props.name ?? known?.name, title = props.title ?? known?.title, project = props.project ?? known?.project;
  const traces = props.traces ?? known?.traces, dashboard = props.dashboard || !!known?.dashboard, todo = props.todo;
  const projectName = title ?? shortName(name ?? "");
  useEffect(() => {
    if (props.pageTitle && projectName) document.title = `${projectName} · ${props.pageTitle}`;
  }, [projectName, props.pageTitle]);
  const inspectionInstance = traces || name;
  const read = useHandbookTodo(todo === undefined && traces && name ? name : null, stamp);
  const count = (todo === undefined ? read : todo) ?? known?.todo ?? null;
  useEffect(() => {
    if (props.noProjectFolder && name) {
      const previous = tops.get("h:" + name);
      if (previous?.project && tops.get("p:" + previous.project) === previous) tops.delete("p:" + previous.project);
      tops.delete("h:" + name);
    } else {
      rememberTop({ name, title, project, traces, dashboard, todo: count });
    }
  }, [props.noProjectFolder, name, title, project, traces, dashboard, count]);
  // A tab of the handbook that the bar can not name yet: its page by the project, else the first screen of the handbook.
  const by = (view: NeedsHandbook) => routeHash(project ? { screen: "project", key: project, view } : name ? { screen: "home", name } : { screen: "instances" });
  const link = (label: ReactNode, href: string, on: boolean, data: Record<`data-${string}`, string> = {}) => <a href={href} aria-current={on ? "page" : undefined} {...data}>{label}</a>;
  // In a narrow window the tabs scroll sideways: the current tab is in view, and a fade shows at each side that has
  // more tabs, from the first view on (a scroll timeline of CSS shows nothing in a browser that does not know it).
  const tabs = useRef<HTMLElement>(null);
  const edges = useTabEdges(tabs, `${tab} ${dashboard} ${project} ${traces} ${count}`);
  useEffect(() => {
    const nav = tabs.current, on = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [tab, dashboard, project]);
  return <header className="home-top">
    <a className="inspect-brand" href={routeHash({ screen: "instances" })}>gcontext</a>
    <span className="home-where"><ProjectsLink /><a className="home-name" href={routeHash(project && (dashboard || !name) ? { screen: "project", key: project } : { screen: "home", name: name ?? "" })} title={name ?? title} data-project-name="">{projectName}</a></span>
    <nav aria-label="Main navigation" ref={tabs} data-more-left={edges.left ? "" : undefined} data-more-right={edges.right ? "" : undefined}>
      {/* Five tabs, always the same ones in the same place: the project screen, the handbook, its rules, Review with
          the count to review when there is one, and Agents. */}
      {link("Project", routeHash(project ? { screen: "project", key: project } : { screen: "home", name: name ?? "", tab: "dashboard" }), tab === "dashboard" || tab === "map" || tab === "history", { "data-dashboard-link": "" })}
      {link("Handbook", name ? routeHash({ screen: "home", name }) : by("handbook"), !tab, { "data-handbook-link": "" })}
      {link("Rules", name ? routeHash({ screen: "home", name, tab: "rules" }) : by("rules"), tab === "rules", { "data-rules-link": "" })}
      {link(<>Review{count ? <span className="inspect-count" data-todo-count=""><span className="visually-hidden">, </span>{count}<span className="visually-hidden"> to do</span></span> : null}</>, inspectionInstance ? routeHash({ screen: "instance", instance: inspectionInstance }) : by("review"), tab === "review", { "data-review-link": "" })}
      {link("Agents", inspectionInstance ? routeHash({ screen: "instance", instance: inspectionInstance, mode: "connection" }) : by("agents"), tab === "agents", { "data-agents-link": "" })}
    </nav>
    <span className="inspect-spacer" />
    <span className="home-now" role="status">{running && <><i aria-hidden="true" />Reading your last session</>}</span>
  </header>;
}

// What the top bar of a project showed last, by project (its report folder) and by handbook.
type TopFacts = { name?: string; title?: string; project?: string; traces?: string; dashboard: boolean; todo: number | null };
const tops = new Map<string, TopFacts>();
const topOf = ({ name, project }: { name?: string; project?: string }) => (project && tops.get(`p:${project}`)) || (name && tops.get(`h:${name}`)) || null;
function rememberTop(facts: TopFacts) {
  if (!facts.title || !(facts.project || facts.name)) return;
  const before = topOf(facts);
  const next = { ...before, ...Object.fromEntries(Object.entries(facts).filter(([, value]) => value !== undefined && value !== null)) } as TopFacts;
  if (next.project) tops.set(`p:${next.project}`, next);
  if (next.name) tops.set(`h:${next.name}`, next);
}

// The way back to the list of projects, on every page of a project: the word Projects before the name of the project,
// with a slash after it. The brand leads there too, but a first person does not know that.
export const ProjectsLink = () => <><a className="home-crumb" href={routeHash({ screen: "instances" })} data-projects="">Projects</a><span className="home-slash" aria-hidden="true">/</span></>;
// Which sides of the tabs have more tabs out of view: the nav then fades at that side (inspection.css). shown: a value
// that changes when the nav comes into the page or gets other tabs, so the sides are measured again then (the box of
// the nav keeps its size, so the watch of its size does not see new tabs).
export function useTabEdges(tabs: { current: HTMLElement | null }, shown: unknown = true) {
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const nav = tabs.current;
    if (!nav) return;
    const update = () => {
      const left = nav.scrollLeft > 2, right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2;
      setEdges((before) => before.left === left && before.right === right ? before : { left, right });
    };
    update();
    // The web font changes the width of the tabs when it arrives.
    void document.fonts?.ready.then(update);
    nav.addEventListener("scroll", update, { passive: true });
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    watch?.observe(nav);
    return () => { nav.removeEventListener("scroll", update); watch?.disconnect(); };
  }, [tabs, shown]);
  return edges;
}

// The top bar with the brand only, outside a project: the list of projects, and a handbook that is not on this machine.
// It has the way back to the list of projects too. A page of a project always has HomeTop, with its five tabs.
export const BrandBar = () => <header className="home-top"><a className="inspect-brand" href={routeHash({ screen: "instances" })}>gcontext</a><span className="home-where"><a className="home-crumb" href={routeHash({ screen: "instances" })} data-projects="">Projects</a></span><span className="inspect-spacer" /></header>;

// A sentence for the agent with its copy button, in place of a command for the person.
// main: the copy is the one action of the page (no handbook yet, a handbook not on this machine), so it is the filled button.
export const AgentLine = ({ text, main = false }: { text: string; main?: boolean }) => <CopyLine text={text} main={main} data-agent-line="" button={{ "data-agent-copy": "" }} />;

const NARROW_MAP = "(max-width: 600px)";
function useNarrow(query: string) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query), update = () => setNarrow(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return narrow;
}

export function HomePage({ view, now, busy, problem, shown, onFile, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; shown?: string | null; onFile: (path: string) => void; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  // On a phone the map is the outline (Tree): the Branches map is wider than the screen.
  const narrow = useNarrow(NARROW_MAP);
  const Tree = narrow ? tree.Component : branches.Component;
  return <main className="page-main" data-home="">
    <h1 tabIndex={-1}>Handbook</h1>
    <div className="page-where"><code className="page-path" title={view.path}><bdi dir="ltr">{view.path}</bdi></code><span className="page-dim" data-home-git="">{view.git ? "in your git" : "not in git"}</span><CopyPath path={view.handbook} />
      {/* The older Handbook page has no tab of its own: its search, its other displays of the files, Change, and the fact index are one click from here. */}
      <ArrowLink href={routeHash({ screen: "instance", instance: view.traces, mode: "handbook" })} data-home-tools="">Find and change</ArrowLink></div>
    <div className="home-two">
      <div className="home-map">{view.problem ? <p role="alert" className="page-problem">{view.problem}</p>
        : view.files.length ? <Tree files={view.files} all={view.files} filter="" clearFilter={() => undefined} shown={shown ?? null} openFile={onFile} name={view.name} marks={view.marks} calm />
        : <Empty>{emptyHandbook}</Empty>}</div>
      <ChangeList view={view} now={now} busy={busy} problem={problem} onOpen={onOpen} onUndo={onUndo} onOlder={onOlder} />
    </div>
  </main>;
}

export function HomeScreen({ name, tab, opened }: { name: string; tab?: "rules"; opened?: Opened }) {
  const { view, error, lost, load, older } = useHome(name);
  const [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  // The button that opened the window gets the focus back.
  const from = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  const panelOpen = !!opened && !!view;
  useEffect(() => {
    if (wasOpen.current && !panelOpen && !tab) {
      const target = from.current?.isConnected && from.current !== document.body
        ? from.current : document.querySelector<HTMLElement>("[data-home] h1");
      target?.focus({ preventScroll: true });
    }
    wasOpen.current = panelOpen;
  }, [panelOpen, tab]);
  const show = (next: Opened) => { if (!opened) from.current = document.activeElement as HTMLElement | null; go({ screen: "home", name, opened: next }); };
  const close = useCallback(() => go({ screen: "home", name }), [name]);
  const undo = async (change: HomeChange) => {
    setBusy(change.id); setProblem(null);
    try { await workspace("home-undo", { instance: name, id: change.id }); document.getElementById("home-changes")?.focus({ preventScroll: true }); }
    catch (failure) { setProblem({ id: change.id, text: failure instanceof TypeError ? "The page lost its connection to gcontext." : message(failure) }); }
    finally { setBusy(null); void load(); }
  };
  // A refusal goes when the list changes.
  useEffect(() => { setProblem(null); }, [view?.changes]);
  const instance: WorkspaceInstance | null = view && { name, traces: view.traces, handbook: view.handbook, inputs: [], local: true };
  // The folder of the project and its report folder, for the name in the top bar and the ways to the context pages.
  const registry = useHealthRows(!!view?.dashboard);
  const mine = registry.handbooks[name];
  return <div className="inspection-app home-app">
    {/* A handbook that did not open has no name and no tabs to show: the bar has the brand only, as while a project loads. */}
    {!view && error ? <BrandBar /> : <HomeTop noProjectFolder={registry.received && !mine} name={name} title={mine?.project} project={mine?.key} traces={view?.traces} tab={tab} running={!!view?.running && !lost} dashboard={!!view?.dashboard} stamp={view?.stamp} />}
    {view && (lost ? <div className="home-lost" role="alert"><p>{STOPPED}</p><AgentLine text={REOPEN} /></div> : error && <p className="home-lost" role="alert">{error}</p>)}
    {!view || !instance ? <main className="page-main"><h1>{tab === "rules" ? "Rules" : "Handbook"}</h1>{error ? <Missing error={error} /> : lost ? <div className="home-lost-first" role="alert"><p>{STOPPED}</p><AgentLine text={REOPEN} /></div> : <PageLoading />}</main>
      : tab === "rules" ? <main className="inspect-secondary"><RulesPage instance={instance} version={0} capturing={view.running} shared={false} reader={view.reader} home={view.home} handbook={routeHash({ screen: "home", name })} /></main>
      : <HomePage view={view} busy={busy} problem={problem} shown={opened?.path} onFile={(path) => show({ path })} onOpen={(change, path) => show({ path, change: change.id })} onUndo={(change) => void undo(change)} onOlder={older} />}
    <SidePanel open={panelOpen} title={opened?.path ?? ""} onClose={close} width={760} bare>
      {opened && view && <FileWindow key={`${opened.change ?? ""} ${opened.path}`} name={name} traces={view.traces} opened={opened} stamp={view.stamp} onOpen={(path) => show({ path })} onClose={close} />}
    </SidePanel>
  </div>;
}
// The words when the server of the page does not answer, and the sentence that the agent gets to open it again.
const STOPPED = "The page lost its connection to gcontext. To open it again, give this sentence to your agent in the folder of the project.";
const REOPEN = agentLine("reopen");
// A handbook that does not open: the name is not on this machine, or its settings are gone. The words of the server name a
// command, so the page says what to give the agent. Another failure shows its own words.
const MISSING = /^No handbook|has no settings\.json/;
export function Missing({ error }: { error: string }) {
  return MISSING.test(error) ? <PageError data-home-missing="" more={<AgentLine text={SETUP} main />}>This handbook is not on this machine. To set one up, give this sentence to your agent in the folder of the project.</PageError>
    : <PageError data-home-missing="">{error}</PageError>;
}
