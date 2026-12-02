import { go, replaceRoute, routeHash, type Route } from "./common.tsx";
import { ContextMapPage, HistoryPage } from "./context-pages.tsx";
import { useHealth } from "./project-health.tsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BrandBar, HomeTop, ProjectsLink, useTabEdges } from "./home.tsx";
import { SessionPage } from "./session-page.tsx";
import { workspace } from "./workspace.tsx";
import { PageError, PageLoading, message as errorText } from "./page-kit.tsx";

export type ProjectView = "map" | "history" | "session";
type ProjectRoute = Extract<Route, { screen: "project" }>;

export function HandbookDashboard({ name }: { name: string }) {
  const { view, error, load } = useHealth({ instance: name });
  useEffect(() => {
    if (!view) return;
    replaceRoute({ screen: "project", key: view.key });
    window.dispatchEvent(new Event("hashchange"));
  }, [view]);
  return <div className="inspection-app home-app">
    <BrandBar loading={!error} />
    {error ? <OpenError error={error} retry={load} /> : <PageLoading />}
  </div>;
}

function OpenError({ error, retry }: { error: string; retry: () => void }) {
  return <PageError actions={<button className="page-act" onClick={retry}>Try again</button>}>{error}</PageError>;
}
function CompanionFrame({ title, action, request, hidden, connect }: {
  title: string; action: "dashboard-open" | "session-read"; request: string; hidden?: boolean;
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
  return <div hidden={hidden} className="project-companion">
    {error ? <OpenError error={error} retry={() => retry((value) => value + 1)} /> : !address ? <PageLoading />
      : <iframe ref={frame} title={title} src={address.href} referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-downloads" allow="clipboard-write; fullscreen" />}
  </div>;
}

function HealthContent({ project, route }: { project: string; route: ProjectRoute }) {
  const { view, version, file, files, mapSession, fullReport } = route;
  const selected = useRef(route);
  selected.current = route;
  const send = useRef<() => void>(() => {});
  useEffect(() => send.current(), [view, version, file, files, mapSession, fullReport]);
  return <CompanionFrame title="Context Health" action="dashboard-open" request={JSON.stringify({ project, content: true })}
    hidden={!!view && view !== "map"} connect={(frame, origin, fail) => {
      const tell = () => {
        const { view, version, file, files, mapSession, fullReport } = selected.current;
        frame.contentWindow?.postMessage({
          type: "gcontext-workspace-view", view: view === "map" ? "map" : view ? "hidden" : "dashboard",
          version: view === "map" ? version ?? "current-project-files" : undefined, file, files, session: mapSession, fullReport
        }, origin);
      };
      send.current = tell;
      const timeout = window.setTimeout(fail, 15000);
      const listener = (event: MessageEvent) => {
        if (event.origin !== origin || event.source !== frame.contentWindow || !event.data) return;
        const { type, session, readId, message, version, file, files, fullReport } = event.data;
        if (type === "context-health-ready") { window.clearTimeout(timeout); tell(); return; }
        if (type === "context-health-disconnected") { fail(); return; }
        if (selected.current.view && selected.current.view !== "map") return;
        if (type === "context-health-dashboard" && selected.current.view === "map") go({ screen: "project", key: project });
        if (type === "context-health-map" && (version === undefined || typeof version === "string" && /^[A-Za-z0-9._-]{1,128}$/.test(version))
          && (file == null || typeof file === "string" && file.length <= 2048)) {
          go({ screen: "project", key: project, view: "map", version, file, files: files === true, fullReport: fullReport === true });
        }
        if (!selected.current.view && type === "context-health-session" && typeof session === "string" && /^[a-f0-9][a-f0-9-]{7,63}$/.test(session)
          && (readId === undefined || typeof readId === "string" && /^[a-f0-9]{64}$/.test(readId))
          && (message === undefined || Number.isSafeInteger(message) && message > 0) && !(readId && message)) {
          go({ screen: "project", key: project, view: "session", id: session, transcript: true, readId, message });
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

export function ProjectScreen({ project, route }: { route: ProjectRoute; project: string }) {
  const { view, id, transcript, invalidLocator, readId, message, version, mapSession } = route;
  const { view: health, error, load } = useHealth({ project });
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (!view || view === "map") setOpened(true); }, [view]);
  const tab = (name: string, href: string, on: boolean) => <a href={href} aria-current={on ? "page" : undefined}>{name}</a>;
  const tabs = useRef<HTMLElement>(null), edges = useTabEdges(tabs, health ? `${health.handbook} ${view}` : null);
  // Until the answer comes, the bar has only the brand: the key is not a name, and a project with a handbook gets the
  // bar of its handbook. So the bar never shows one form and then another. A project that did not open keeps that bar:
  // it has no name, and its tabs would lead to the same error.
  return <div className="inspection-app home-app">
    {!health ? <BrandBar loading={!error} />
      : health?.handbook ? <HomeTop name={health.handbook} title={health.name} traces={health.handbook} project={project} dashboard running={false} tab={view === "map" || view === "history" ? view : "dashboard"} />
      : <header className="home-top">
        <a className="inspect-brand" href={routeHash({ screen: "instances" })}>gcontext</a>
        <span className="home-where"><ProjectsLink /><a className="home-name" href={routeHash({ screen: "project", key: project })} data-project-name="">{health.name}</a></span>
        <nav aria-label="Main navigation" ref={tabs} data-more-left={edges.left ? "" : undefined} data-more-right={edges.right ? "" : undefined}>
          {tab("Dashboard", routeHash({ screen: "project", key: project }), !view || view === "session")}
          {tab("Context map", routeHash({ screen: "project", key: project, view: "map" }), view === "map")}
          {tab("History", routeHash({ screen: "project", key: project, view: "history" }), view === "history")}
        </nav>
        <span className="inspect-spacer" />
      </header>}
    {error && !health ? <OpenError error={error} retry={load} /> : <>
      {view === "map" && (!version || version === "current-project-files") && !mapSession && <details className="project-map-summary">
        <summary>Context map summary</summary>
        <ContextMapPage project={project} />
      </details>}
      {health && (opened || !view || view === "map") && <HealthContent project={project} route={route} />}
      {view === "session" && id && (invalidLocator ? <PageError>This link does not identify a saved read or message.</PageError> : transcript
        ? <CompanionFrame key={`${id}:${readId ?? message ?? ""}`} title="Session transcript" action="session-read"
            request={JSON.stringify({ project, session: id, readId, message, content: true })} />
        : <SessionPage project={project} session={id} />)}
      {view === "history" && <HistoryPage project={project} />}
    </>}
  </div>;
}
