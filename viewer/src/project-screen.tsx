import { go, replaceRoute, routeHash, type NeedsHandbook, type ProjectPart, type Route, type ScreenTab } from "./common.tsx";
import { ContextMapPage, HistoryPage } from "./context-pages.tsx";
import { SETUP, useHealth } from "./project-health.tsx";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { AgentLine } from "./home.tsx";
import { ProjectShell, type NavItem } from "./app-shell.tsx";
import { ProjectScreenView } from "./screen/index.tsx";
import { SessionPage } from "./session-page.tsx";
import { workspace } from "./workspace.tsx";
import { ArrowLink, PageError, PageLoading, lasting, message as errorText } from "./page-kit.tsx";

export type ProjectView = ProjectPart;
type ProjectRoute = Extract<Route, { screen: "project" }>;

export function HandbookDashboard({ name }: { name: string }) {
  const { view, error, load } = useHealth({ instance: name });
  useEffect(() => {
    if (!view) return;
    replaceRoute({ screen: "project", key: view.key });
    window.dispatchEvent(new Event("hashchange"));
  }, [view]);
  // The shell of the handbook, with all its items, while the page looks for the project and when it finds none.
  return <div className="inspection-app home-app">
    <ProjectShell name={name} current="problems" page="Problems" dashboard running={false}>
      {error ? <main className="page-main"><h1>Problems</h1><OpenError error={error} retry={load} handbook={name} /></main> : <PageLoading />}
    </ProjectShell>
  </div>;
}

// Without a project folder the handbook can still open its files.
const NO_FOLDER = /no project folder/i;
// A page of a project that did not open: the error, and what can help. A new try can not fix a lasting error.
// handbook: the instance name used by the file reader for both editions.
export function OpenError({ error, retry, handbook }: { error: string; retry: () => void; handbook?: string }) {
  const folder = NO_FOLDER.test(error);
  return <PageError data-open-error="" actions={folder && handbook ? <ArrowLink href={routeHash({ screen: "instance", instance: handbook, mode: "handbook" })} data-handbook-way="">Read handbook files</ArrowLink>
    : folder || lasting(error) ? null : <button className="page-act" onClick={retry}>Try again</button>}>{error}</PageError>;
}
function CompanionFrame({ title, action, request, connect }: {
  title: string; action: "dashboard-open" | "session-read"; request: string;
  connect?: (frame: HTMLIFrameElement, origin: string, fail: () => void) => () => void;
}) {
  const [attempt, retry] = useState(0);
  const [address, setAddress] = useState<URL>();
  const [error, setError] = useState<string>();
  const frame = useRef<HTMLIFrameElement>(null);
  const bridge = useRef(connect);
  bridge.current = connect;
  useEffect(() => {
    let active = true;
    setAddress(undefined);
    setError(undefined);
    void workspace<{ url: string }>(action, JSON.parse(request)).then(({ url }) => {
      if (!active) return;
      const target = new URL(url);
      if (target.protocol !== "http:" || target.hostname !== "127.0.0.1" || !target.port ||
        target.username || target.password || (action === "dashboard-open" ? target.pathname !== "/workspace" :
          !/^\/[a-f0-9]{64}\/$/.test(target.pathname))) throw new Error("The local tool sent an invalid address.");
      setAddress(target);
    }).catch((failure: unknown) => { if (active) setError(errorText(failure)); });
    return () => { active = false; };
  }, [action, request, attempt]);
  useLayoutEffect(() => {
    if (!address || !frame.current) return;
    return bridge.current?.(frame.current, address.origin, () => {
      setError("The local dashboard is disconnected.");
      setAddress(undefined);
    });
  }, [address]);
  return <div className="project-companion">
    {error ? <OpenError error={error} retry={() => retry((value) => value + 1)} /> : !address ? <PageLoading />
      : <iframe ref={frame} title={title} src={address.href} referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" allow="clipboard-write; fullscreen" />}
  </div>;
}

// The older map explorer of context-health, in a frame: the Context map view of the project screen, by address only.
function MapFrame({ project, route }: { project: string; route: ProjectRoute }) {
  const { version, file, files, mapSession, fullReport } = route;
  const selected = useRef(route);
  selected.current = route;
  const send = useRef<() => void>(() => {});
  useEffect(() => send.current(), [version, file, files, mapSession, fullReport]);
  return <CompanionFrame title="Context map" action="dashboard-open" request={JSON.stringify({ project, content: true })}
    connect={(frame, origin, fail) => {
      const tell = () => {
        const { version, file, files, mapSession, fullReport } = selected.current;
        frame.contentWindow?.postMessage({ type: "gcontext-workspace-view", view: "map", version: version ?? "current-project-files", file, files, session: mapSession, fullReport }, origin);
      };
      send.current = tell;
      const timeout = window.setTimeout(fail, 15000);
      const listener = (event: MessageEvent) => {
        if (event.origin !== origin || event.source !== frame.contentWindow || !event.data) return;
        const { type, version, file, files, fullReport } = event.data;
        if (type === "context-health-ready") { window.clearTimeout(timeout); tell(); return; }
        if (type === "context-health-disconnected") { fail(); return; }
        if (type === "context-health-dashboard") go({ screen: "project", key: project });
        if (type === "context-health-map" && (version === undefined || typeof version === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(version))
          && (file == null || typeof file === "string" && file.length <= 2048)) {
          go({ screen: "project", key: project, view: "map", version, file, files: files === true, fullReport: fullReport === true });
        }
      };
      frame.addEventListener("load", tell);
      window.addEventListener("message", listener);
      return () => {
        window.clearTimeout(timeout);
        frame.removeEventListener("load", tell);
        window.removeEventListener("message", listener);
        send.current = () => {};
      };
    }} />;
}

// The item of the sidebar that a page of a project marks, and its name in the path bar. The pages by address only (the
// Context map, the History, a session, the Map, the Sessions list) mark no item.
const ITEMS: Record<ProjectPart, NavItem | null> = { map: null, history: null, session: null, handbook: "files", rules: "rules", review: "review", agents: "agents" };
const PART_NAMES: Record<ProjectPart, string> = { map: "Context map", history: "History", session: "Session", handbook: "Files", rules: "Rules", review: "Review", agents: "Agents" };
const TAB_ITEMS: Record<ScreenTab, NavItem | null> = { problems: "problems", score: "problems", intents: "relearning", tests: "tests", versions: "versions", lanes: null, sessions: null };
const TAB_NAMES: Record<ScreenTab, string> = { problems: "Problems", score: "Problems", intents: "Relearning", tests: "Tests", versions: "Versions", lanes: "Map", sessions: "Sessions" };
export const projectPlace = (view?: ProjectPart, tab?: ScreenTab): { current: NavItem | null; page: string } =>
  view ? { current: ITEMS[view], page: PART_NAMES[view] } : { current: TAB_ITEMS[tab ?? "problems"], page: TAB_NAMES[tab ?? "problems"] };
const NEEDS: Record<NeedsHandbook, string> = { handbook: "Files", rules: "Rules", review: "Review", agents: "Agents" };
const needsHandbook = (view?: ProjectPart): view is NeedsHandbook => !!view && view in NEEDS;
// The real page of a tab of the handbook.
const handbookRoute = (view: NeedsHandbook, handbook: string): Route => view === "handbook" ? { screen: "home", name: handbook }
  : view === "rules" ? { screen: "home", name: handbook, tab: "rules" }
  : { screen: "instance", instance: handbook, ...(view === "agents" && { mode: "connection" as const }) };
// The one page of Handbook, Rules, Review and Agents for a project with no handbook: the tabs stay in the bar, and the
// page says how to set up a handbook, in the sentence of the README for the agent.
export const NoHandbook = ({ title }: { title: string }) => <main className="page-main" data-no-handbook="">
  <h1>{title}</h1>
  <p>This project has no handbook yet. To set one up, give this sentence to your agent in the folder of the project.</p>
  <AgentLine text={SETUP} main />
</main>;

// The shell of every page of a project. It has all its items from the first view on. Until the answer of the server
// (health) comes, it has what it showed last for this project, and the name of the folder from the key (the folder and
// 6 hex). With a handbook its items lead to the handbook pages; with none, to the pages of the project that say so.
export const ProjectBar = ({ project, health, view, tab, children }: { project: string; health: { name: string; handbook: string | null } | null; view?: ProjectPart; tab?: ScreenTab; children?: ReactNode }) =>
  <ProjectShell name={health?.handbook ?? undefined} title={health?.name ?? project.replace(/-[0-9a-f]{6}$/, "")} traces={health?.handbook ?? undefined} project={project} dashboard running={false} {...projectPlace(view, tab)}>{children}</ProjectShell>;
// The page of a tab of the handbook by the project, before it opens the real tab: the spinner until the server answers,
// and NoHandbook when the project has none.
export const HandbookPart = ({ view, health }: { view: NeedsHandbook; health: { handbook: string | null } | null }) =>
  health && !health.handbook ? <NoHandbook title={NEEDS[view]} /> : <main className="page-main"><h1>{NEEDS[view]}</h1><PageLoading /></main>;

// Every page of a project: the shell (the same as on the handbook pages), then the project screen
// (screen/index.tsx) or one of its older views, by address only: the map explorer, the history, a session.
export function ProjectScreen({ project, route }: { route: ProjectRoute; project: string }) {
  const { view, id, transcript, invalidLocator, readId, message, version, mapSession } = route;
  const { view: health, error, load } = useHealth({ project });
  // A tab of the handbook by the project opens the real tab once the project names its handbook.
  const handbook = health?.handbook;
  useEffect(() => {
    if (!handbook || !needsHandbook(view)) return;
    replaceRoute(handbookRoute(view, handbook));
    window.dispatchEvent(new Event("hashchange"));
  }, [handbook, view]);
  return <div className="inspection-app home-app"><ProjectBar project={project} health={health} view={view} tab={route.tab}>
    {/* The project screen shows its own error: it reads its data on its own. An address that names no project is
        the one error that it shares with the bar, and that a new try can not fix. */}
    {!view ? error && !health && lasting(error) ? <main className="page-main"><h1>Project</h1><OpenError error={error} retry={load} /></main>
      : <ProjectScreenView project={project} route={route} />
      : error && !health ? <main className="page-main"><h1>{needsHandbook(view) ? NEEDS[view] : view === "session" ? "Session" : view === "history" ? "History" : "Context map"}</h1><OpenError error={error} retry={load} /></main>
      : needsHandbook(view) ? <HandbookPart view={view} health={health} />
      : <>
        {view === "map" && (!version || version === "current-project-files") && !mapSession && <details className="project-map-summary">
          <summary>Context map summary</summary>
          <ContextMapPage project={project} />
        </details>}
        {view === "map" && health && <MapFrame project={project} route={route} />}
        {view === "session" && id && (invalidLocator ? <PageError>This link does not identify a saved read or message.</PageError> : transcript
          ? <><nav className="transcript-summary" aria-label="Session navigation">
                {/* The way back up, as a crumb: Sessions, then the summary of this session. */}
                <ArrowLeft className="transcript-arrow" size={14} aria-hidden="true" /><a className="page-back" href={routeHash({ screen: "project", key: project, tab: "sessions" })}>Sessions</a>
                <span className="transcript-sep" aria-hidden="true">/</span>
                <a className="page-back" href={routeHash({ screen: "project", key: project, view: "session", id })}>Session summary</a>
              </nav>
              <CompanionFrame key={`${id}:${readId ?? message ?? ""}`} title="Session transcript" action="session-read"
              request={JSON.stringify({ project, session: id, readId, message, content: true })} /></>
          : <SessionPage project={project} session={id} />)}
        {view === "history" && <HistoryPage project={project} />}
      </>}
  </ProjectBar></div>;
}
