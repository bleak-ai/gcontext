import { useLive } from "./lib/live.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HomeChange, HomeFile, HomeText, HomeView, WorkspaceInstance } from "../server/contract.js";
import type { FilesAbout } from "../server/files-about.ts";
import { go, plural, routeHash } from "./common.tsx";
import { branches } from "./displays/branches.tsx";
import { tree } from "./displays/tree.tsx";
import { SETUP, useHealthRows } from "./project-health.tsx";
import { emptyHandbook } from "./handbook-mode.tsx";
import { FilesPage, FirstSession, type FilesMode, type Opened } from "./files-page.tsx";
import { FileView } from "./handbook-mode.tsx";
import { SidePanel } from "./shell.tsx";
import { CopyLine, Empty, PageError, PageLoading, agentLine, distinctResultLabels, message, reportTime, shortName, useHandbookTodo } from "./page-kit.tsx";
import { RulesPage } from "./rules-page.tsx";
import { BrandBar, ProjectShell, rememberFacts } from "./app-shell.tsx";
import { workspace } from "./workspace.tsx";

// The pages of a handbook of the local version by its name: Files (files-page.tsx, the board E-Handbook of the plain
// redesign), the Map (the Branches display as its own page), all the Changes, and Rules. They share one read of the
// handbook (the home action) and its Undo. It is live: the server sends an event when something changed (server/events.ts), and the screen reads again. Every
// page of a project sits in the shell of app-shell.tsx: the sidebar and the path bar.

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

// ---------- the pages: Files, the Map, all the changes ----------

// The short name of a handbook and its count of To do are pieces of every page of a project (page-kit.tsx).
export { shortName, useHandbookTodo };

// The shell of every page of a project (the sidebar and the path bar) is in app-shell.tsx. BrandBar is the bar of a page
// outside a project.
export { BrandBar };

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

// The Map: the Branches display of the handbook as its own page, with the marks of the newest change and a way back to
// the files. A click on a file opens it on the Files page. On a phone the map is the outline (Tree): the Branches map is
// wider than the screen.
export function MapPage({ view, opened }: { view: HomeView; opened?: Opened }) {
  const narrow = useNarrow(NARROW_MAP);
  const Tree = narrow ? tree.Component : branches.Component;
  return <main className="page-main" data-home-map="">
    <div className="fp-page-head"><h1 tabIndex={-1}>Map</h1><a href={routeHash({ screen: "home", name: view.name, ...(opened && { opened: { path: opened.path } }) })} data-files-back="">Back to the files</a></div>
    {view.problem ? <p role="alert" className="page-problem">{view.problem}</p>
      : view.files.length ? <Tree files={view.files} all={view.files} filter="" clearFilter={() => undefined} shown={opened?.path ?? null} openFile={(path) => go({ screen: "home", name: view.name, opened: { path } })} name={view.name} marks={view.marks} calm />
      : <Empty>{emptyHandbook}</Empty>}
  </main>;
}

// The start of Files with no file picked: the whole handbook as a map (the Branches display) and its changes, with
// Undo of the newest, as the Handbook page was before the plain redesign. A click on a file opens it in the Files view.
function HandbookOverview({ view, now, busy, problem, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  const narrow = useNarrow(NARROW_MAP);
  const Tree = narrow ? tree.Component : branches.Component;
  return <div className="fp-overview" data-files-overview="">
    <div className="fp-overview-head"><h2>Handbook</h2><p>Click a file to read it. Switch to Files to see each file with its problems and its history.</p></div>
    <div className="home-two">
      <div className="home-map"><Tree files={view.files} all={view.files} filter="" clearFilter={() => undefined} shown={null} openFile={(path) => go({ screen: "home", name: view.name, opened: { path } })} name={view.name} marks={view.marks} calm /></div>
      <ChangeList view={view} now={now} busy={busy} problem={problem} onOpen={onOpen} onUndo={onUndo} onOlder={onOlder} />
    </div>
  </div>;
}

// All the changes of the handbook, newest first, with the sessions that kept nothing, the failures, and Undo of the newest.
export function ChangesPage({ view, now, busy, problem, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  return <main className="page-main" data-home-changes-page="">
    <div className="fp-page-head"><h1 tabIndex={-1}>Changes</h1><a href={routeHash({ screen: "home", name: view.name })} data-files-back="">Back to the files</a></div>
    <ChangeList view={view} now={now} busy={busy} problem={problem} onOpen={onOpen} onUndo={onUndo} onOlder={onOlder} />
  </main>;
}

// The problems and links of the files (home-about of files-about.ts). It reads again when the handbook changes. null while
// it reads; a failure leaves the page without that part.
function useAbout(name: string, stamp: string | undefined) {
  const [about, setAbout] = useState<FilesAbout | null>(null);
  useEffect(() => {
    if (!stamp) return;
    let live = true;
    workspace<FilesAbout>("home-about", { instance: name }).then((value) => { if (live) setAbout((before) => kept(before ?? undefined, value)); },
      (failure: unknown) => { if (live) setAbout({ project: null, problems: [], steps: {}, problemError: message(failure) }); });
    return () => { live = false; };
  }, [name, stamp]);
  return about;
}

// A file of the map, or one file of a change with the lines that it added, in the side window of before. It reads again
// when the screen does, and the text stays until the next one is there.
function FileWindow({ name, traces, opened, stamp, onOpen, onClose }: { name: string; traces: string; opened: Opened; stamp: string; onOpen: (path: string) => void; onClose: () => void }) {
  const [data, setData] = useState<HomeText | null>(null), [error, setError] = useState<string | null>(null), [raw, setRaw] = useState(false);
  useEffect(() => {
    let live = true;
    workspace<HomeText>("home-file", { instance: name, id: opened.change, path: opened.path }).then((next) => { if (live) { setData((before) => kept(before ?? undefined, next)); setError(null); } }, (failure: unknown) => { if (live) { setData(null); setError(message(failure)); } });
    return () => { live = false; };
  }, [name, opened.path, opened.change, stamp]);
  return <FileView path={opened.path} text={data?.text ?? null} error={error} raw={raw} onRaw={setRaw} traces={traces} pending={[]} fileHref={(path) => routeHash({ screen: "home", name, opened: { path } })} onOpen={onOpen} added={data?.added} word={data?.word} onClose={onClose} />;
}

// Map or Files: the choice of the switch, kept in this browser. Map is the first view.
const MODE_KEY = "gcontext.files.mode";
function useFilesMode(): [FilesMode, (mode: FilesMode) => void] {
  const [mode, setMode] = useState<FilesMode>(() => { try { return localStorage.getItem(MODE_KEY) === "files" ? "files" : "map"; } catch { return "map"; } });
  return [mode, (next) => { setMode(next); try { localStorage.setItem(MODE_KEY, next); } catch { /* a browser with no storage keeps the choice for this page only */ } }];
}

const PAGE_NAME = { rules: "Rules", map: "Map", changes: "Changes" } as const;
export function HomeScreen({ name, tab, opened }: { name: string; tab?: "rules" | "map" | "changes"; opened?: Opened }) {
  const { view, error, lost, load, older } = useHome(name);
  const about = useAbout(name, view?.stamp);
  const [mode, setMode] = useFilesMode();
  const close = useCallback(() => go({ screen: "home", name }), [name]);
  const [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  const undo = async (change: HomeChange) => {
    setBusy(change.id); setProblem(null);
    try { await workspace("home-undo", { instance: name, id: change.id }); }
    catch (failure) { setProblem({ id: change.id, text: failure instanceof TypeError ? "The page lost its connection to gcontext." : message(failure) }); }
    finally { setBusy(null); void load(); }
  };
  // A refusal goes when the list changes.
  useEffect(() => { setProblem(null); }, [view?.changes]);
  const instance: WorkspaceInstance | null = view && { name, traces: view.traces, handbook: view.handbook, inputs: [], local: true };
  // The folder of the project and its report folder, for the name in the top bar and the ways to the context pages.
  const registry = useHealthRows(!!view?.dashboard);
  const mine = registry.handbooks[name];
  // The Files count of the sidebar.
  useEffect(() => { if (view) rememberFacts({ name, project: mine?.key }, { files: view.files.length }); }, [view, name, mine?.key]);
  const title = tab ? PAGE_NAME[tab] : "Files";
  const body = <>
    {view && (lost ? <div className="home-lost" role="alert"><p>{STOPPED}</p><AgentLine text={REOPEN} /></div> : error && <p className="home-lost" role="alert">{error}</p>)}
    {!view || !instance ? <main className="page-main"><h1>{tab ? PAGE_NAME[tab] : "Files"}</h1>{error ? <Missing error={error} /> : lost ? <div className="home-lost-first" role="alert"><p>{STOPPED}</p><AgentLine text={REOPEN} /></div> : <PageLoading />}</main>
      : tab === "rules" ? <main className="inspect-secondary"><RulesPage instance={instance} version={0} capturing={view.running} shared={false} reader={view.reader} home={view.home} handbook={routeHash({ screen: "home", name })} /></main>
      : tab === "map" ? <MapPage view={view} opened={opened} />
      : tab === "changes" ? <ChangesPage view={view} busy={busy} problem={problem} onOpen={(change, path) => go({ screen: "home", name, opened: { path, change: change.id } })} onUndo={(change) => void undo(change)} onOlder={older} />
      : <FilesPage view={view} about={about} opened={opened} busy={busy} problem={problem} onUndo={(change) => void undo(change)} onOlder={older} mode={mode} onMode={setMode}
        overview={<HandbookOverview view={view} busy={busy} problem={problem} onOpen={(change, path) => go({ screen: "home", name, opened: { path, change: change.id } })} onUndo={(change) => void undo(change)} onOlder={older} />} />}
  </>;
  return <div className="inspection-app home-app">
    {/* A handbook that did not open has no name and no items to show: the bar has the brand only, as while a project loads. */}
    {!view && error ? <><BrandBar />{body}</> : <ProjectShell noProjectFolder={registry.received && !mine} pageTitle={tab ? PAGE_NAME[tab] : "Files"} name={name} title={mine?.project} project={mine?.key} traces={view?.traces}
      current={tab === "rules" ? "rules" : "files"} page={title} running={!!view?.running && !lost} dashboard={!!view?.dashboard} stamp={view?.stamp}>{body}</ProjectShell>}
    {/* In Map a file opens in the side window over the map, as before the redesign (the owner on 2026-12-17). */}
    <SidePanel open={!tab && mode === "map" && !!opened && !!view} title={opened?.path ?? ""} onClose={close} width={760} bare>
      {!tab && mode === "map" && opened && view && <FileWindow key={`${opened.change ?? ""} ${opened.path}`} name={name} traces={view.traces} opened={opened} stamp={view.stamp} onOpen={(path) => go({ screen: "home", name, opened: { path } })} onClose={close} />}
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
