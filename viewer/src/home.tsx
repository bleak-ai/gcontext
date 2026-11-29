import { useLive } from "./lib/live.ts";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HomeChange, HomeFile, HomeText, HomeView, WorkspaceInstance } from "../server/contract.js";
import { plural, routeHash } from "./common.tsx";
import { branches } from "./displays/branches.tsx";
import { FileView } from "./handbook-mode.tsx";
import { ReadState } from "./inspection-workspace.tsx";
import { RulesPage } from "./rules-page.tsx";
import { SidePanel } from "./shell.tsx";
import { workspace } from "./workspace.tsx";

// The first screen of a handbook of the local version (option B): where
// the handbook is, the map on the left (the Branches display), and the changes on the right, each with its files and Undo.
// It is live: the server sends an event when something changed (server/events.ts), and the screen reads again. The other
// screens of the viewer are behind Advanced.

const PAGE = 10;
const message = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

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

const two = (value: number) => String(value).padStart(2, "0");
// The local time, with the day when it is not today.
export function whenLabel(time: string, now = new Date()): string {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return at.toDateString() === now.toDateString() ? clock
    : `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }) })}, ${clock}`;
}
const quietText = (sessions: number) => `${plural(sessions, "session", "sessions")}, nothing new to keep`;

function FileRow({ file, onOpen }: { file: HomeFile; onOpen: () => void }) {
  return <li><button type="button" onClick={onOpen} data-change-file={file.path}>{file.to ? <>{file.path} <span aria-hidden="true">&rarr;</span><span className="visually-hidden">to</span> {file.to}</> : file.path}</button>
    {!file.to && <>{(file.added > 0 || !file.removed) && <span className="plus">+{file.added}</span>}{file.removed > 0 && <span className="minus">-{file.removed}</span>}</>}</li>;
}

export function ChangeEntry({ change, now, busy = false, problem, advanced, onOpen, onUndo }: { change: HomeChange; now?: Date; busy?: boolean; problem?: string; advanced?: string; onOpen: (path: string) => void; onUndo: () => void }) {
  return <li className={`home-entry${change.undone ? " gone" : ""}`} data-home-change={change.kind} data-change-id={change.id}>
    <div className="home-entry-top"><b>{change.title}</b><time dateTime={change.time}>{whenLabel(change.time, now)}</time></div>
    {change.kind === "failed" && <p className="home-failed">gcontext could not read it.{change.reason ? ` ${change.reason}` : ""}{change.again ? ` ${change.again}` : ""}{advanced && <> <a href={advanced}>Details</a></>}</p>}
    {change.undone && <div className="home-dim" data-undone="">Undone</div>}
    {change.files.length > 0 && <ul>{change.files.map((file) => <FileRow key={file.path} file={file} onOpen={() => onOpen(file.path)} />)}</ul>}
    {change.undo && <button type="button" className="home-act" disabled={busy} onClick={onUndo} data-undo="">Undo</button>}
    {problem && <p className="home-problem" role="alert">{problem}</p>}
  </li>;
}

export function ChangeList({ view, now, busy = null, problem, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  const quiet = (after: string) => view.quiet.filter((line) => line.after === after).map((line) => <li key={`quiet ${after}`} className="home-quiet" data-home-quiet="">{quietText(line.sessions)}</li>);
  return <section className="home-changes" aria-labelledby="home-changes">
    <h2 id="home-changes" tabIndex={-1}>Changes</h2>
    {view.waits > 0 && <p className="home-waits"><a href={routeHash({ screen: "instance", instance: view.traces })} data-home-waits="">{view.secretWait ? `${view.waits} ${view.waits === 1 ? "change waits" : "changes wait"}, one looks like it holds a secret` : view.waits === 1 ? "1 change waits for your review" : `${view.waits} changes wait for your review`}</a></p>}
    {!view.changes.length && <p className="home-dim" data-home-empty="">The first change comes when a Claude Code session ends.</p>}
    <ol>{quiet("")}{view.changes.flatMap((change) => [<ChangeEntry key={change.id} change={change} now={now} busy={busy !== null} problem={problem?.id === change.id ? problem.text : undefined}
        advanced={change.dir && routeHash({ screen: "capture", instance: view.traces, dir: change.dir, piece: null, step: null })} onOpen={(path) => onOpen(change, path)} onUndo={() => onUndo(change)} />, ...quiet(change.id)])}</ol>
    {view.older > 0 && <button type="button" className="home-older" onClick={onOlder} data-older="">Older</button>}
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
    workspace<HomeText>("home-file", { instance: name, id: opened.change, path: opened.path }).then((next) => { if (live) { setData((before) => kept(before ?? undefined, next)); setError(null); } }, (failure: unknown) => { if (live) setError(message(failure)); });
    return () => { live = false; };
  }, [name, opened.path, opened.change, stamp]);
  return <FileView path={opened.path} text={data?.text ?? null} error={data ? null : error} raw={raw} onRaw={setRaw} traces={traces} pending={[]} onOpen={onOpen} added={data?.added} word={data?.word} onClose={onClose} />;
}

// ---------- the screen ----------

function CopyPath({ path }: { path: string }) {
  const [copied, setCopied] = useState(false), timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(path); } catch { return; }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };
  return <button type="button" onClick={() => void copy()} aria-label={copied ? "Copied" : "Copy the path"} data-copy-path={path}>{copied ? "Copied" : "Copy"}</button>;
}

export function HomeTop({ name, traces, tab, running }: { name: string; traces?: string; tab?: "rules"; running: boolean }) {
  return <header className="home-top">
    <a className="inspect-brand" href={routeHash({ screen: "instances" })}>gcontext</a>
    <span className="home-name">{name}</span>
    <nav aria-label="Main navigation">
      <a href={routeHash({ screen: "home", name })} aria-current={tab ? undefined : "page"}>Handbook</a>
      {traces && <a href={routeHash({ screen: "instance", instance: traces, mode: "sessions" })} data-sessions-link="">Sessions</a>}
      <a href={routeHash({ screen: "home", name, tab: "rules" })} aria-current={tab ? "page" : undefined}>Rules</a>
    </nav>
    {traces && <a className="home-advanced" href={routeHash({ screen: "instance", instance: traces })}>Advanced</a>}
    <span className="inspect-spacer" />
    <span className="home-now" role="status">{running && <><i aria-hidden="true" />Reading your last session</>}</span>
  </header>;
}

export function HomePage({ view, now, busy, problem, shown, onFile, onOpen, onUndo, onOlder }: { view: HomeView; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null; shown?: string | null; onFile: (path: string) => void; onOpen: (change: HomeChange, path: string) => void; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  const Tree = branches.Component;
  return <main className="home-main" data-home="">
    <h1>Handbook</h1>
    <div className="home-where"><code>{view.path}</code><span className="home-dim" data-home-git="">{view.git ? "in your git" : "not in git"}</span><CopyPath path={view.handbook} /></div>
    <div className="home-two">
      <div className="home-map">{view.problem ? <p role="alert" className="home-problem">{view.problem}</p>
        : view.files.length ? <Tree files={view.files} all={view.files} filter="" clearFilter={() => undefined} shown={shown ?? null} openFile={onFile} name={view.name} marks={view.marks} calm />
        : <p className="home-dim">No page yet.</p>}</div>
      <ChangeList view={view} now={now} busy={busy} problem={problem} onOpen={onOpen} onUndo={onUndo} onOlder={onOlder} />
    </div>
  </main>;
}

export function HomeScreen({ name, tab }: { name: string; tab?: "rules" }) {
  const { view, error, lost, load, older } = useHome(name);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState<string | null>(null), [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  // The button that opened the window gets the focus back.
  const from = useRef<HTMLElement | null>(null);
  const show = (next: Opened) => { if (!opened) from.current = document.activeElement as HTMLElement | null; setOpened(next); };
  const close = useCallback(() => { setOpened(null); from.current?.focus({ preventScroll: true }); }, []);
  const undo = async (change: HomeChange) => {
    setBusy(change.id); setProblem(null);
    try { await workspace("home-undo", { instance: name, id: change.id }); document.getElementById("home-changes")?.focus({ preventScroll: true }); }
    catch (failure) { setProblem({ id: change.id, text: failure instanceof TypeError ? STOPPED : message(failure) }); }
    finally { setBusy(null); void load(); }
  };
  useEffect(() => { setOpened(null); }, [tab]);
  // A refusal goes when the list changes.
  useEffect(() => { setProblem(null); }, [view?.changes]);
  const instance: WorkspaceInstance | null = view && { name, traces: view.traces, handbook: view.handbook, inputs: [], local: true };
  return <div className="inspection-app home-app">
    <HomeTop name={name} traces={view?.traces} tab={tab} running={!!view?.running && !lost} />
    {(lost || error && view) && <p className="home-lost" role="alert">{lost ? STOPPED : error}</p>}
    {!view || !instance ? <main className="home-main">{error ? <div role="alert" className="inspect-error-block"><p>{error}</p><a href={routeHash({ screen: "instances" })}>All handbooks</a></div> : !lost && <ReadState loading />}</main>
      : tab === "rules" ? <main className="inspect-secondary"><RulesPage instance={instance} version={0} capturing={view.running} shared={false} reader={view.reader} home={view.home} handbook={routeHash({ screen: "home", name })} /></main>
      : <HomePage view={view} busy={busy} problem={problem} shown={opened?.path} onFile={(path) => show({ path })} onOpen={(change, path) => show({ path, change: change.id })} onUndo={(change) => void undo(change)} onOlder={older} />}
    <SidePanel open={!!opened && !!view} title={opened?.path ?? ""} onClose={close} width={760} bare>
      {opened && view && <FileWindow key={`${opened.change ?? ""} ${opened.path}`} name={name} traces={view.traces} opened={opened} stamp={view.stamp} onOpen={(path) => setOpened({ path })} onClose={close} />}
    </SidePanel>
  </div>;
}
const STOPPED = "The page is not connected. Run gcontext in the project to open it again.";
