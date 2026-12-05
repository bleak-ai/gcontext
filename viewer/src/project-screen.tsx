import { go, replaceRoute, routeHash, type Route } from "./common.tsx";
import { ContextMapPage, HistoryPage } from "./context-pages.tsx";
import { useHealth } from "./project-health.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrandBar, HomeTop, knownTop } from "./home.tsx";
import { ProjectScreenView } from "./screen/index.tsx";
import { SessionPage } from "./session-page.tsx";
import { workspace } from "./workspace.tsx";
import { ArrowLink, PageError, PageLoading, lasting, message as errorText } from "./page-kit.tsx";

export type ProjectView = "map" | "history" | "session";
type ProjectRoute = Extract<Route, { screen: "project" }>;

export function HandbookDashboard({ name }: { name: string }) {
  const { view, error, load } = useHealth({ instance: name });
  useEffect(() => {
    if (!view) return;
    replaceRoute({ screen: "project", key: view.key });
    window.dispatchEvent(new Event("hashchange"));
  }, [view]);
  // A handbook with no project folder keeps the top bar of its other tabs, so the bar does not change its shape.
  const folder = !!error && NO_FOLDER.test(error);
  return <div className="inspection-app home-app">
    {folder ? <HomeTop name={name} tab="dashboard" dashboard running={false} /> : <BrandBar loading={!error} />}
    {error ? <main className="page-main"><h1>Project</h1><OpenError error={error} retry={load} handbook={name} /></main> : <PageLoading />}
  </div>;
}

// A handbook with no project folder on this machine has no project screen, but its first screen opens.
const NO_FOLDER = /no project folder/i;
// A page of a project that did not open: the error, and what can help. A new try can not fix a lasting error.
// handbook: the way to the first screen of the handbook, for a handbook with no project folder.
export function OpenError({ error, retry, handbook }: { error: string; retry: () => void; handbook?: string }) {
  const folder = NO_FOLDER.test(error);
  return <PageError data-open-error="" actions={folder && handbook ? <ArrowLink href={routeHash({ screen: "home", name: handbook })} data-handbook-way="">Handbook</ArrowLink>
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

// Every page of a project: one top bar (HomeTop, the same as on the handbook pages), then the project screen
// (screen/index.tsx) or one of its older views, by address only: the map explorer, the history, a session.
export function ProjectScreen({ project, route }: { route: ProjectRoute; project: string }) {
  const { view, id, transcript, invalidLocator, readId, message, version, mapSession } = route;
  const { view: health, error, load } = useHealth({ project });
  // Until the answer comes, the bar is the one this project showed last, or the brand only the first time (the key is
  // not a name).
  return <div className="inspection-app home-app">
    {!health ? (knownTop(project) && !error ? <HomeTop project={project} running={false} tab="dashboard" /> : <BrandBar loading={!error} />)
      : <HomeTop name={health.handbook ?? undefined} title={health.name} traces={health.handbook ?? undefined} project={project} dashboard running={false} tab="dashboard" />}
    {/* The project screen shows its own error: it reads its data on its own. An address that names no project is
        the one error that it shares with the bar, and that a new try can not fix. */}
    {!view ? error && !health && lasting(error) ? <main className="page-main"><h1>Project</h1><OpenError error={error} retry={load} /></main>
      : <ProjectScreenView project={project} route={route} />
      : error && !health ? <main className="page-main"><h1>{view === "session" ? "Session" : view === "history" ? "History" : "Context map"}</h1><OpenError error={error} retry={load} /></main>
      : <>
        {view === "map" && (!version || version === "current-project-files") && !mapSession && <details className="project-map-summary">
          <summary>Context map summary</summary>
          <ContextMapPage project={project} />
        </details>}
        {view === "map" && health && <MapFrame project={project} route={route} />}
        {view === "session" && id && (invalidLocator ? <PageError>This link does not identify a saved read or message.</PageError> : transcript
          ? <CompanionFrame key={`${id}:${readId ?? message ?? ""}`} title="Session transcript" action="session-read"
              request={JSON.stringify({ project, session: id, readId, message, content: true })} />
          : <SessionPage project={project} session={id} />)}
        {view === "history" && <HistoryPage project={project} />}
      </>}
  </div>;
}
