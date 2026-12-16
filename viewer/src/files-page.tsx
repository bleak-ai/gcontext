// The Files page of a handbook (#/home/<name>): the approved board E-Handbook.dc.html of the plain redesign, phase 4
// (handbook/viewer/pages/handbook.md). Three columns:
//
//   FileTree   the folders with their purpose (the lead of their index.md) and their files, with the small tags guide,
//              changed today, and the count of open problems. Find in the handbook filters by name and title.
//   FilePane   the file in the page (FileView of handbook-mode.tsx) with Read, Raw and Edit. In Read the paragraphs that
//              a change of today added are marked with a link to their session, and the paragraph that an open problem
//              points to is marked with a link to its fix. The marks have a colored left edge: a named exception of
//              handbook/viewer/design/always/color.md.
//   FileAbout  the Problems that point here, the History of the file (the changes of the list that touched it, with Undo
//              where the server takes it back), and Read by the agent (the links from the start file of the last report).
//
// The path bar has the folder of the handbook, in your git, Copy path, Map (the Branches display as its own page) and
// Ask for a change (AskBox). Under 1280 px the right column goes under the file. Under 700 px the tree is the first view
// and a file opens as its own view with a way back. Opening the page makes no model call; Ask for a change makes one
// after its click, as on the Handbook page.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type { HandbookFile, HomeChange, HomeMarks, HomeView, Job, RequestReply } from "../server/contract.js";
import type { FilesAbout, FilesProblem } from "../server/files-about.ts";
import { go, routeHash, type Route } from "./common.tsx";
import { AskBox, FileView } from "./handbook-mode.tsx";
import { matchFiles } from "./displays/index.ts";
import { EditPromptForm, useDirectChanges } from "./direct-changes.tsx";
import type { MarkNote } from "./markdown.tsx";
import { Badge, plural, reportDay, reportTime } from "./page-kit.tsx";
import { PathTools } from "./app-shell.tsx";
import { costText, kindName, StatusBadge } from "./problems/parts.tsx";
import { useSetupCopy } from "./client-steps.tsx";
import { workspace } from "./workspace.tsx";
import "./files-page.css";

export type Opened = { path: string; change?: string };
// At most this many changes of today mark their lines in one file: the newest ones.
const MARKED = 5;

// ---------- small helpers ----------

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
export const isToday = (time: string, now = new Date()) => { const date = new Date(time); return !Number.isNaN(date.getTime()) && dayKey(date) === dayKey(now); };
const touches = (change: HomeChange, path: string) => change.files.some((file) => file.path === path || file.to === path);
const folderOf = (path: string) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
const baseOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const shownName = (path: string) => baseOf(path).replace(/\.md$/, "");
const isGuide = (path: string) => baseOf(path) === "index.md";
// The file that the page shows with no file in the address: the guide at the top, else the first file.
export const startFile = (files: HandbookFile[]) => files.find((file) => file.path === "index.md")?.path ?? files[0]?.path ?? null;
// The purpose of a folder: the lead of its guide. The top of the handbook has the lead of index.md.
const purposeOf = (files: HandbookFile[], folder: string) => files.find((file) => file.path === (folder ? `${folder}/index.md` : "index.md"))?.lead.trim() || "";

// The page of a change of the list: its capture details, its saved change, or its saved result.
export function changeHref(view: Pick<HomeView, "name" | "traces">, change: HomeChange): string | undefined {
  if (change.kind !== "session") return undefined;
  if (change.dir) return routeHash({ screen: "capture", instance: view.traces, dir: change.dir, piece: null, step: null });
  return routeHash({ screen: "home", name: view.name, ...(change.receipt ? { receipt: change.receipt } : { change: change.id }) });
}
const fileRoute = (name: string, path: string): Route => ({ screen: "home", name, opened: { path } });

// The folder of the handbook in the path bar: ~ for the home folder, and cut in the middle when it does not fit (the start
// shrinks with an ellipsis, the last two folders stay). The full path is the tooltip.
export function ShortPath({ path, home }: { path: string; home?: string }) {
  const short = home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;
  const parts = short.split("/");
  const cut = parts.length > 3 ? parts.length - 2 : parts.length;
  const start = parts.slice(0, cut).join("/") + (cut < parts.length ? "/" : ""), end = parts.slice(cut).join("/");
  return <code className="fp-path" title={path}><span className="fp-path-start">{start}</span>{end && <span className="fp-path-end">{end}</span>}</code>;
}
const problemHref = (project: string, id: string) => routeHash({ screen: "project", key: project, tab: "problems", open: id });

// The open problems of each file.
function problemCounts(about: FilesAbout | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of about?.problems ?? []) if (row.status === "open") for (const path of row.paths) counts.set(path, (counts.get(path) ?? 0) + 1);
  return counts;
}
// The files that a change of today touched, and that change is not undone.
function changedToday(view: HomeView, now: Date): Set<string> {
  const paths = new Set<string>();
  for (const change of view.changes) if (change.kind !== "failed" && !change.undone && isToday(change.time, now)) for (const file of change.files) paths.add(file.to ?? file.path);
  return paths;
}

// ---------- the page ----------

export function FilesPage({ view, about, opened, now = new Date(), busy = null, problem = null, marks: given, onUndo, onOlder, overview = null }: {
  view: HomeView; about: FilesAbout | null; opened?: Opened; now?: Date; busy?: string | null; problem?: { id: string; text: string } | null;
  // marks: the text and marks of the shown file, for a proof that renders the page with no server.
  marks?: HomeMarks | null; onUndo: (change: HomeChange) => void; onOlder: () => void;
  // overview: the start of Files with no file picked (the map of the handbook and its changes, from home.tsx).
  overview?: ReactNode;
}) {
  const shown = opened?.path ?? startFile(view.files);
  const [asking, setAsking] = useState(false);
  // A request of Ask for a change goes to Review, to the row of the request, where its proposal shows.
  const asked = (request: RequestReply, _job: Job) => { setAsking(false); go({ screen: "instance", instance: view.traces, input: request.input, path: request.path }); };
  return <main className="fp" data-home="" data-files-page="" data-picked={opened ? "" : undefined}>
    <h1 className="visually-hidden" tabIndex={-1}>Files</h1>
    <PathTools>
      <span className="fp-where"><ShortPath path={view.path} home={view.home} /><span className="fp-git" data-home-git="">{view.git ? "in your git" : "not in git"}</span><CopyPath path={view.handbook} /></span>
      {!(overview && !opened) && <a className="fp-tool" href={routeHash({ screen: "home", name: view.name, tab: "map", ...(opened && { opened: { path: opened.path } }) })} data-files-map="">Map</a>}
      <button type="button" className="fp-tool" onClick={() => setAsking(true)} data-ask-open="">Ask for a change</button>
    </PathTools>
    {asking && <AskBox instance={view.name} asked={asked} onClose={() => setAsking(false)} />}
    <Notice view={view} />
    {view.problem ? <p role="alert" className="page-problem fp-alone">{view.problem}</p>
      : !view.files.length || !shown ? <p className="fp-alone fp-muted" data-empty="">No handbook pages to show. Add a file such as <code>guide.md</code> to this folder. Files excluded from the handbook stay hidden.</p>
      : overview && !opened ? overview
      : <div className="fp-body">
        <FileTree view={view} about={about} shown={shown} now={now} />
        <div className="fp-main">
          <FilePane key={shown} view={view} about={about} path={shown} from={opened?.change} now={now} given={given} />
          <FileAbout view={view} about={about} path={shown} now={now} busy={busy} problem={problem} onUndo={onUndo} onOlder={onOlder} />
        </div>
      </div>}
  </main>;
}

// What waits, and the first step while the handbook has no change: above the columns.
function Notice({ view }: { view: HomeView }) {
  if (view.waits > 0) return <p className="fp-notice" data-home-waits-line=""><a href={routeHash(view.waitingCapture ? { screen: "capture", instance: view.traces, dir: view.waitingCapture, piece: null, step: null } : { screen: "instance", instance: view.traces })} data-home-waits="">
    {view.secretWait ? `${view.waits} ${view.waits === 1 ? "change waits" : "changes wait"}, one looks like it holds a secret` : view.waits === 1 ? "1 change waits for your review" : `${view.waits} changes wait for your review`}</a></p>;
  if (!view.changes.length && !view.quiet.length) return <p className="fp-notice" data-home-empty=""><FirstSession view={view} /></p>;
  return null;
}

// The first step of a handbook with no change yet, by how it gets its sessions.
export function FirstSession({ view }: { view: HomeView }) {
  if (view.running) return <>Your session is being read. Its result will appear here when it finishes.</>;
  if (view.retryReason) return <>{view.retryReason} gcontext will try again automatically.</>;
  if (view.sessionQueued) return <>Your session has finished and is waiting to be read. Check here for its result.</>;
  if (view.projectPhase === "off") return <>Capture is off. Run <code>gcontext on</code> in the project folder, then finish a new Claude Code or Codex session there.</>;
  if (view.projectPhase === "active") return <>Finish a Claude Code or Codex session in this project. Check here to see what gcontext kept.</>;
  if (view.projectPhase) return <>Finish setting up gcontext in the project folder to start capturing sessions.</>;
  if (view.reader === "package") return <>Send a finished session package to this handbook. Open <a href={routeHash({ screen: "instance", instance: view.traces, mode: "sessions" })}>Sessions</a> to capture it.</>;
  return <>Finish a session with your connected agent. Check here to see what gcontext kept.</>;
}

export function CopyPath({ path }: { path: string }) {
  const { status, copy } = useSetupCopy(path);
  return <><button type="button" className="fp-copy" onClick={() => void copy()} data-copy-path={path}>{status === "copied" ? "Copied" : "Copy path"}</button>
    {status === "failed" && <span role="alert" className="fp-copy-failed">Copy failed. Select the text to copy it. <code>{path}</code></span>}</>;
}

// ---------- the tree ----------

function FileTree({ view, about, shown, now }: { view: HomeView; about: FilesAbout | null; shown: string; now: Date }) {
  const [filter, setFilter] = useState("");
  const files = useMemo(() => matchFiles(view.files, filter), [view.files, filter]);
  const counts = problemCounts(about), today = changedToday(view, now);
  // The folders in the order of their path, then the files at the top of the handbook (the board).
  const folders = [...new Set(files.map((file) => folderOf(file.path)))].sort((a, b) => a === "" ? 1 : b === "" ? -1 : a.localeCompare(b));
  return <section className="fp-tree" aria-label="Files">
    <div className="fp-find">
      <label htmlFor="fp-find" className="visually-hidden">Find in the handbook</label>
      <input id="fp-find" type="search" placeholder="Find in the handbook" value={filter} onChange={(event) => setFilter(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape" && filter) { event.preventDefault(); setFilter(""); } }} data-find-file="" />
    </div>
    <div className="fp-tree-list">
      {!files.length && <p className="fp-muted fp-tree-none">No file name or title has these words.</p>}
      {folders.map((folder) => {
        const depth = folder ? folder.split("/").length - 1 : 0, purpose = folder ? purposeOf(view.files, folder) : "";
        return <div key={folder || "/"} className="fp-folder" data-tree-folder={folder} style={{ ["--depth" as string]: depth }}>
          {folder && <div className="fp-folder-head"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h7l2 2h9v11H3z" /></svg><span>{folder.split("/").join(" / ")}</span></div>}
          {purpose && <div className="fp-purpose" title={purpose}>{purpose}</div>}
          <ul>{files.filter((file) => folderOf(file.path) === folder).sort((a, b) => Number(isGuide(b.path)) - Number(isGuide(a.path)) || a.path.localeCompare(b.path)).map((file) => {
            const count = counts.get(file.path) ?? 0;
            return <li key={file.path}><a className="fp-file-link" href={routeHash(fileRoute(view.name, file.path))} aria-current={file.path === shown ? "page" : undefined} data-tree-file={file.path} title={file.title || file.path}>
              <span className="fp-file-name">{shownName(file.path)}</span>
              {isGuide(file.path) && <span className="fp-guide" data-tag="guide">guide</span>}
              {count > 0 && <Badge tone="warn" data-tag="problems">{plural(count, "problem", "problems")}</Badge>}
              {today.has(file.path) && <Badge tone="ok" title="Changed today" data-tag="changed">changed today</Badge>}
            </a></li>;
          })}</ul>
        </div>;
      })}
    </div>
    {/* The older Handbook page keeps the other displays, the Changes with their filters, and the fact index. */}
    <a className="fp-tree-foot" href={routeHash({ screen: "instance", instance: view.traces, mode: "handbook" })} data-home-tools="">Find and change</a>
  </section>;
}

// ---------- the file ----------

// The text of the file now, with the lines that each change of the list added. It reads again when the page does.
function useMarks(name: string, path: string, ids: string[], stamp: string, given: HomeMarks | null | undefined) {
  const [state, setState] = useState<{ data: HomeMarks | null; error: string | null }>({ data: given ?? null, error: null });
  const key = ids.join(" ");
  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    workspace<HomeMarks>("home-marks", { instance: name, path, ids }).then((data) => { if (live) setState({ data, error: null }); },
      (failure: unknown) => { if (live) setState({ data: null, error: failure instanceof Error ? failure.message : String(failure) }); });
    return () => { live = false; };
  }, [name, path, key, stamp, given]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function FilePane({ view, about, path, from, now, given }: { view: HomeView; about: FilesAbout | null; path: string; from?: string; now: Date; given?: HomeMarks | null }) {
  const [raw, setRaw] = useState(false), [editing, setEditing] = useState(false);
  // The changes of today that touched the file, the newest first, and the change that the address names.
  const today = view.changes.filter((change) => change.kind !== "failed" && !change.undone && touches(change, path) && isToday(change.time, now));
  const named = from ? view.changes.find((change) => change.id === from) : undefined;
  const marked = [...new Map([...(named ? [named] : []), ...today].map((change) => [change.id, change])).values()].slice(0, MARKED);
  const { data, error } = useMarks(view.name, path, marked.map((change) => change.id), view.stamp, given);
  const notes: MarkNote[] = [];
  for (const row of about?.problems ?? []) {
    if (row.status !== "open" || row.mark?.path !== path || !about?.project) continue;
    notes.push({ key: `problem ${row.id}`, kind: "problem", lines: [row.mark.line], label: <>Problem: {row.title} · <a href={problemHref(about.project, row.id)} data-note-problem={row.id}>{row.fix ? "See the fix" : "Open the problem"}</a></> });
  }
  for (const mark of data?.marks ?? []) {
    const change = marked.find((item) => item.id === mark.id);
    if (!change) continue;
    const day = reportDay(change.time, now), when = day === "today" ? "today" : `on ${day}`, href = changeHref(view, change);
    const title = href ? <a href={href} data-note-change={change.id}>{change.title}</a> : <span data-note-change={change.id}>{change.title}</span>;
    notes.push({ key: `change ${change.id}`, kind: "added", lines: mark.added, label: change.kind === "session" ? <>Added {when} by {title}</> : <>Added {when}: {title}</> });
  }
  // The purpose of the folder of the file, from the lead of its guide. The top of the handbook has no such line.
  const folder = folderOf(path), purpose = folder ? purposeOf(view.files, folder) : "";
  const pending = view.files.find((file) => file.path === path)?.pending ?? [];
  return <section className="fp-file" aria-label="File">
    <a className="fp-back" href={routeHash({ screen: "home", name: view.name })} data-files-back="">All files</a>
    <FileView path={path} text={data?.text ?? null} error={error} raw={raw} onRaw={setRaw} traces={view.traces} pending={pending}
      fileHref={(file) => routeHash(fileRoute(view.name, file))} added={[...new Set((data?.marks ?? []).flatMap((mark) => mark.added))]} notes={notes} showLineCount={false} hint={false}
      tools={<button type="button" className="fp-edit" onClick={() => setEditing(true)} data-file-edit="">Edit</button>}
      lead={purpose ? <p className="fp-lead" data-file-purpose="">{folder} · {purpose}</p> : null} />
    {editing && <EditDialog name={view.name} onClose={() => setEditing(false)} />}
  </section>;
}

// Edit: the agents that can change the files directly, with their switch and the prompt to paste (direct-changes.tsx).
function EditDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const direct = useDirectChanges(name, 0);
  return <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="inspect-overlay" />
      <Dialog.Content className="inspect-dialog ask-dialog" aria-describedby={undefined} data-file-edit-dialog="">
        <Dialog.Title className="mb-3 text-[15px] font-semibold">Edit with an agent</Dialog.Title>
        {direct.state ? <EditPromptForm instance={name} prompt={direct.state.prompt} agents={direct.state.agents} changed={direct.refresh} />
          : <p className="text-muted-foreground" aria-busy="true">Reading the agents</p>}
        <div className="mt-3 flex justify-end"><button type="button" className="fp-edit" onClick={onClose}>Close</button></div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

// ---------- about this file ----------

const HOW: Record<HomeChange["kind"], string> = { session: "From a session", remembered: "Remembered", direct: "Direct change", failed: "" };

function FileAbout({ view, about, path, now, busy, problem, onUndo, onOlder }: { view: HomeView; about: FilesAbout | null; path: string; now: Date; busy: string | null; problem: { id: string; text: string } | null; onUndo: (change: HomeChange) => void; onOlder: () => void }) {
  const rows = (about?.problems ?? []).filter((row) => row.paths.includes(path)).sort((a, b) => Number(b.status === "open") - Number(a.status === "open") || b.points - a.points);
  const history = view.changes.filter((change) => change.kind !== "failed" && touches(change, path));
  const steps = about?.steps[path];
  return <aside className="fp-about" aria-label="About this file">
    {about?.project !== null && <>
      <h2>Problems that point here</h2>
      {!about ? <p className="fp-muted">Reading the saved checks.</p>
        : about.problemError ? <p role="alert" className="fp-bad">{about.problemError}</p>
        : !rows.length ? <p className="fp-muted" data-file-problems="none">None. No checked session had trouble with this file.</p>
        : rows.map((row) => <ProblemCard key={row.id} row={row} project={about.project!} />)}
    </>}
    <h2>History</h2>
    <p className="fp-sub">The changes that touched this file.</p>
    {!history.length ? <p className="fp-muted" data-file-history="none">{view.older > 0 ? "No change of this file in the newest changes." : "No change of this file yet."}</p>
      : <ul className="fp-history" data-file-history="">{history.map((change) => {
        const file = change.files.find((item) => item.path === path || item.to === path), href = changeHref(view, change);
        return <li key={change.id} data-change-id={change.id} className={change.undone ? "gone" : undefined}>
          <div className="fp-history-top">{href ? <a href={href}>{change.title}</a> : <b>{change.title}</b>}<time dateTime={change.time}>{reportTime(change.time, now)}</time></div>
          <div className="fp-history-line">
            {file && !file.to && <span className="fp-counts">{(file.added > 0 || !file.removed) && <span className="plus">+{file.added}</span>}{file.removed > 0 && <span className="minus">-{file.removed}</span>}</span>}
            {file?.to && <span className="fp-counts">{file.path === path ? `moved to ${file.to}` : `moved from ${file.path}`}</span>}
            <span>{change.undone ? <span data-undone="">Undone</span> : HOW[change.kind]}</span>
            {change.undo && !change.undone && <button type="button" className="fp-undo" disabled={busy !== null} onClick={() => onUndo(change)} data-undo="">Undo</button>}
          </div>
          {problem?.id === change.id && <p className="page-problem" role="alert">{problem.text}</p>}
        </li>;
      })}</ul>}
    <p className="fp-more">{view.older > 0 && <><button type="button" className="fp-link" onClick={onOlder} data-older="">Older changes</button> · </>}<a href={routeHash({ screen: "home", name: view.name, tab: "changes" })} data-all-changes="">All changes of the handbook</a></p>
    <h2>Read by the agent</h2>
    <p className="fp-muted" data-file-reach={steps === undefined ? "none" : String(steps)}>{readText(about, steps)}</p>
  </aside>;
}

// Read by the agent: only the links from the start file of the last report. No count of sessions: no data has it.
function readText(about: FilesAbout | null, steps: number | null | undefined): string {
  if (!about) return "Reading the last report.";
  if (!about.project) return "This handbook has no project on this machine, so no report.";
  if (steps === undefined) return "The last report of the project does not have this file.";
  if (steps === null) return "No link reaches it from the start file.";
  if (steps === 0) return "It loads at the start, with the start file.";
  return `Reached from the start file in ${plural(steps, "link", "links")}.`;
}

function ProblemCard({ row, project }: { row: FilesProblem; project: string }): ReactNode {
  return <div className="fp-problem" data-file-problem={row.id}>
    <div className="fp-problem-top"><span>{kindName(row.kind)}</span>{row.status !== "open" && <StatusBadge row={row} />}<span className="fp-cost">{costText(row.points)}</span></div>
    <div className="fp-problem-title">{row.title}</div>
    <a href={problemHref(project, row.id)} data-file-problem-open={row.id}>{row.status === "open" && row.fix ? "Review the fix" : "Open the problem"}</a>
  </div>;
}
