// The shell of every page of a local project (handbook/viewer/design/choices/approved/plain-shell.md): the sidebar on the
// left (SideNav), the path bar at the top (PathBar), and the page under it. gcontext serve keeps its own top bar
// (HandbookTopBar of inspection-workspace.tsx) and has no sidebar.
//
// The sidebar has the same items in the same place on each page. A count shows only when the shell already knows it: the
// Review count (the catalog), the Problems count (the cheap list of projects, or the project screen), and the counts
// that a page published after it loaded its own data (rememberFacts). The shell never asks for the screen data itself:
// that action starts the health tool and is slow.
//
// Under 1024 px the sidebar is a drawer behind the menu button of the path bar. At 1024 px and wider it is fixed at 216 px.
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Menu, X } from "lucide-react";
import type { NeedsHandbook } from "./common.tsx";
import { go, routeHash } from "./common.tsx";
import { shortName, useHandbookTodo } from "./page-kit.tsx";
import type { ProjectRow } from "./simple.tsx";
import { workspace } from "./workspace.tsx";

// The items of the sidebar, in their groups: Overview (Home), Work, Handbook.
export type NavItem = "home" | "review" | "problems" | "relearning" | "tests" | "files" | "versions" | "rules" | "agents";

// ---------- what the shell knows of a project ----------

// What a page published after it loaded its own data. auto: the automatic check of each session (check.on of the screen).
export type ProjectFacts = { problems?: number; relearning?: number; tests?: number; versions?: number; files?: number; auto?: boolean };
// What the shell showed last for a project, by project (its report folder) and by handbook, so the sidebar and the path bar
// do not flicker from page to page.
type TopFacts = { name?: string; title?: string; project?: string; traces?: string; dashboard: boolean; todo: number | null };
const tops = new Map<string, TopFacts>();
const facts = new Map<string, ProjectFacts>();
let projectRows: ProjectRow[] | null = null;
let projectsRead = 0;
let version = 0;
const listeners = new Set<() => void>();
const changed = () => { version += 1; for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => version;

const topOf = ({ name, project }: { name?: string; project?: string }) => (project && tops.get(`p:${project}`)) || (name && tops.get(`h:${name}`)) || null;
function rememberTop(next: TopFacts) {
  if (!next.title || !(next.project || next.name)) return;
  const before = topOf(next);
  const merged = { ...before, ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined && value !== null)) } as TopFacts;
  if (merged.project) tops.set(`p:${merged.project}`, merged);
  if (merged.name) tops.set(`h:${merged.name}`, merged);
}
function forgetTop(name: string) {
  const previous = tops.get("h:" + name);
  if (previous?.project && tops.get("p:" + previous.project) === previous) tops.delete("p:" + previous.project);
  tops.delete("h:" + name);
}

// A page tells the shell what it knows: the project screen its counts and the switch, the Files page its count of files.
export function rememberFacts(where: { project?: string | null; name?: string | null }, next: ProjectFacts) {
  let any = false;
  for (const key of [where.project && `p:${where.project}`, where.name && `h:${where.name}`]) {
    if (!key) continue;
    const before = facts.get(key) ?? {};
    const merged = { ...before, ...Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)) };
    if (JSON.stringify(merged) !== JSON.stringify(before)) { facts.set(key, merged); any = true; }
  }
  if (any) changed();
}
// After an action on a problem of the project (Apply change, Undo, Not a problem, Put back), the Problems count of the
// sidebar follows at once, on every page, with no read of the slow screen data. A page that reads its data again then
// tells the shell the true count.
const SHIFT: Record<string, number> = { "screen-problem-apply": -1, "screen-problem-undo": 1 };
export function problemActed(project: string, action: string, body: Record<string, unknown> = {}) {
  const delta = action === "screen-dismiss" ? (body.undo ? 1 : -1) : SHIFT[action];
  if (!delta) return;
  const row = projectRows?.find((item) => item.key === project);
  const known = facts.get(`p:${project}`)?.problems ?? row?.open ?? row?.toFix;
  if (known === undefined) return;
  rememberFacts({ project }, { problems: Math.max(0, known + delta) });
}
const factsOf = (project?: string, name?: string): ProjectFacts => ({ ...(name && facts.get(`h:${name}`)), ...(project && facts.get(`p:${project}`)) });

// The list of projects of the switcher, from the cheap action screen-projects. Read at most every 30 s.
function useProjectRows(on: boolean): ProjectRow[] | null {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (!on || Date.now() - projectsRead < 30000) return;
    projectsRead = Date.now();
    workspace<{ projects: ProjectRow[] }>("screen-projects").then((answer) => { projectRows = answer.projects; changed(); }, () => { projectsRead = 0; });
  }, [on]);
  return projectRows;
}

// The proofs render the shell with no server: they set the rows and the facts first.
export function seedShell(rows: ProjectRow[] | null, more: Array<[{ project?: string; name?: string }, ProjectFacts]> = []) {
  projectRows = rows;
  projectsRead = rows ? Date.now() : 0;
  facts.clear();
  for (const [where, next] of more) rememberFacts(where, next);
  changed();
}

// ---------- a slot in the path bar ----------

// The version chip of the project screen sits in the path bar. The page puts it there with PathTools. With no shell around
// (a proof that renders one page) it stays at the top of the page.
const PathSlot = createContext<HTMLElement | null>(null);
export function PathTools({ children }: { children: ReactNode }) {
  const slot = useContext(PathSlot);
  return slot ? createPortal(children, slot) : <div className="ps-tools">{children}</div>;
}

// ---------- the shell ----------

type ShellProps = {
  // The handbook has no project folder: the shell forgets what it remembered for it.
  noProjectFolder?: boolean;
  // The name of the page in the title of the browser tab, after the project.
  pageTitle?: string;
  // The handbook, its traces folder, the name of the folder of the project, and its key (the report folder).
  name?: string; traces?: string; title?: string; project?: string;
  // The item of the sidebar that this page is. None: a page by address only (Context map, a session).
  current?: NavItem | null;
  // The name of the page in the path bar.
  page: string;
  // gcontext reads a session now.
  running?: boolean;
  // The Dashboard pages exist (a local viewer).
  dashboard?: boolean;
  // The count on Review. Undefined: the shell reads it. null: not known yet.
  todo?: number | null;
  stamp?: string;
  children?: ReactNode;
};

export function ProjectShell(props: ShellProps) {
  const known = props.noProjectFolder ? null : topOf(props);
  const name = props.name ?? known?.name, title = props.title ?? known?.title, project = props.project ?? known?.project;
  const traces = props.traces ?? known?.traces, dashboard = props.dashboard || !!known?.dashboard;
  const projectName = title ?? shortName(name ?? "");
  useEffect(() => {
    if (props.pageTitle && projectName) document.title = `${projectName} · ${props.pageTitle}`;
  }, [projectName, props.pageTitle]);
  const read = useHandbookTodo(props.todo === undefined && traces && name ? name : null, props.stamp);
  const todo = (props.todo === undefined ? read : props.todo) ?? known?.todo ?? null;
  useEffect(() => {
    if (props.noProjectFolder && name) forgetTop(name);
    else rememberTop({ name, title, project, traces, dashboard, todo });
  }, [props.noProjectFolder, name, title, project, traces, dashboard, todo]);
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // A new page closes the drawer.
  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("hashchange", close);
    return () => window.removeEventListener("hashchange", close);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return <div className="app-shell" data-app-shell="">
    <SideNav name={name} project={project} traces={traces} dashboard={dashboard} projectName={projectName} current={props.current ?? null} todo={todo} open={open} onClose={() => setOpen(false)} />
    {open && <div className="side-scrim" aria-hidden="true" onClick={() => setOpen(false)} />}
    <div className="app-body">
      <PathBar projectName={projectName} projectHref={routeHash(project && (dashboard || !name) ? { screen: "project", key: project } : { screen: "home", name: name ?? "" })} projectTitle={name ?? title}
        page={props.page} running={!!props.running} open={open} onMenu={() => setOpen((value) => !value)} slot={setSlot} />
      <PathSlot.Provider value={slot}>{props.children}</PathSlot.Provider>
    </div>
  </div>;
}

// ---------- the sidebar ----------

function SideNav({ name, project, traces, dashboard, projectName, current, todo, open, onClose }: {
  name?: string; project?: string; traces?: string; dashboard: boolean; projectName: string; current: NavItem | null; todo: number | null; open: boolean; onClose: () => void;
}) {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  const rows = useProjectRows(dashboard);
  const known = factsOf(project, name);
  const row = project ? rows?.find((item) => item.key === project) : undefined;
  const problems = known.problems ?? row?.open ?? row?.toFix;
  const inspection = traces || name;
  // A page of the handbook that the shell can not name yet: its page by the project, else the first screen of the handbook.
  const by = (view: NeedsHandbook) => routeHash(project ? { screen: "project", key: project, view } : name ? { screen: "home", name } : { screen: "instances" });
  // hook: the data- name of the link. Problems and Files keep the names of the tabs they replace (dashboard, handbook).
  const item = (key: NavItem, label: string, href: string, count?: ReactNode, hook: string = key) =>
    <a href={href} aria-current={current === key ? "page" : undefined} {...{ [`data-${hook}-link`]: "" }} className="side-item">
      <span>{label}</span>{count}
    </a>;
  const number = (value: number | undefined, words: string) => value === undefined ? null
    : <span className="side-count"><span className="visually-hidden">, </span>{value}<span className="visually-hidden"> {words}</span></span>;
  const nav = useRef<HTMLElement>(null);
  // The drawer takes the focus when it opens.
  useEffect(() => { if (open) nav.current?.querySelector<HTMLElement>("a, button, select")?.focus(); }, [open]);
  return <aside className="side-nav" id="side-nav" aria-label="Project" data-open={open ? "" : undefined} ref={nav}>
    <div className="side-top">
      <a className="side-brand" href={routeHash({ screen: "instances" })} data-projects="">gcontext</a>
      <button type="button" className="side-close" aria-label="Close menu" onClick={onClose}><X size={16} aria-hidden="true" /></button>
    </div>
    <ProjectSwitch rows={rows} project={project} name={name} projectName={projectName} />
    <nav aria-label="Main navigation" className="side-groups">
      <h2 className="side-label">Overview</h2>
      {item("home", "Home", routeHash(project ? { screen: "project", key: project } : { screen: "home", name: name ?? "", tab: "dashboard" }))}
      <h2 className="side-label">Work</h2>
      {item("review", "Review", inspection ? routeHash({ screen: "instance", instance: inspection }) : by("review"),
        todo ? <span className="side-count" data-todo-count=""><span className="visually-hidden">, </span>{todo}<span className="visually-hidden"> to do</span></span> : null)}
      {item("problems", "Problems", routeHash(project ? { screen: "project", key: project, tab: "problems" } : { screen: "home", name: name ?? "", tab: "dashboard" }), number(problems, problems === 1 ? "problem" : "problems"), "dashboard")}
      {project && item("relearning", "Relearning", routeHash({ screen: "project", key: project, tab: "intents" }), number(known.relearning, known.relearning === 1 ? "thing" : "things"))}
      {project && item("tests", "Tests", routeHash({ screen: "project", key: project, tab: "tests" }), number(known.tests, known.tests === 1 ? "test" : "tests"))}
      <h2 className="side-label">Handbook</h2>
      {item("files", "Files", name ? routeHash({ screen: "home", name }) : by("handbook"), number(known.files, known.files === 1 ? "file" : "files"), "handbook")}
      {project && item("versions", "Versions", routeHash({ screen: "project", key: project, tab: "versions" }), number(known.versions, known.versions === 1 ? "version" : "versions"))}
      {item("rules", "Rules", name ? routeHash({ screen: "home", name, tab: "rules" }) : by("rules"))}
      {item("agents", "Agents", inspection ? routeHash({ screen: "instance", instance: inspection, mode: "connection" }) : by("agents"))}
    </nav>
    {project && known.auto !== undefined && <AutoSwitch project={project} name={name} on={known.auto} />}
  </aside>;
}

// The box at the top of the sidebar with the name of the project. It opens another project of the list.
function ProjectSwitch({ rows, project, name, projectName }: { rows: ProjectRow[] | null; project?: string; name?: string; projectName: string }) {
  const options = (rows ?? []).map((row) => ({ value: row.key, label: row.name }));
  const here = project ?? (name ? `h:${name}` : "");
  if (!options.some((option) => option.value === here)) options.unshift({ value: here, label: projectName || "Project" });
  return <label className="side-switch">
    <span className="visually-hidden">Project</span>
    <select value={here} onChange={(event) => {
      const next = event.target.value;
      if (next === "*") go({ screen: "instances" });
      else if (next && !next.startsWith("h:")) go({ screen: "project", key: next });
    }} data-project-switch="">
      {options.map((option) => <option key={option.value || "here"} value={option.value}>{option.label}</option>)}
      <option value="*">All projects</option>
    </select>
  </label>;
}

// The automatic check at the bottom of the sidebar: on or off, with its switch. It shows only when a page already read it.
function AutoSwitch({ project, name, on }: { project: string; name?: string; on: boolean }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null);
  const flip = async () => {
    setBusy(true); setProblem(null);
    try {
      await workspace("screen-auto", { project, on: !on });
      rememberFacts({ project, name }, { auto: !on });
      window.dispatchEvent(new CustomEvent("gcontext-auto", { detail: { project, on: !on } }));
    } catch (failure) { setProblem(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  return <div className="side-foot" data-side-auto={on ? "on" : "off"}>
    <span>Automatic checks: <b>{on ? "On" : "Off"}</b></span>
    <button type="button" role="switch" aria-checked={on} aria-label="Automatic checks" className="side-toggle" disabled={busy} onClick={() => void flip()}><i aria-hidden="true" /></button>
    {problem && <p role="alert">{problem}</p>}
  </div>;
}

// ---------- the path bar ----------

function PathBar({ projectName, projectHref, projectTitle, page, running, open, onMenu, slot }: {
  projectName: string; projectHref: string; projectTitle?: string; page: string; running: boolean; open: boolean; onMenu: () => void; slot: (node: HTMLElement | null) => void;
}) {
  return <header className="path-bar">
    <button type="button" className="path-menu" aria-label="Menu" aria-expanded={open} aria-controls="side-nav" onClick={onMenu}><Menu size={18} aria-hidden="true" /></button>
    <nav className="path-crumbs" aria-label="Where you are">
      <a className="path-project" href={projectHref} title={projectTitle} data-project-name="">{projectName}</a>
      <span className="path-slash" aria-hidden="true">/</span>
      <span className="path-page" aria-current="page">{page}</span>
    </nav>
    <span className="path-tools ps-tokens" ref={slot} />
    <span className="home-now" role="status">{running && <><i aria-hidden="true" />Reading your last session</>}</span>
  </header>;
}

// The bar with the brand only, outside a project: the list of projects, Start a handbook, and a handbook that is not on
// this machine. page: the name of the page after the brand.
export const BrandBar = ({ page = "Projects" }: { page?: string }) => <header className="path-bar brand-bar"><a className="side-brand" href={routeHash({ screen: "instances" })} data-projects="">gcontext</a><span className="path-slash" aria-hidden="true">/</span><span className="path-page">{page}</span></header>;
