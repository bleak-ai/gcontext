import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, RefreshCw } from "lucide-react";
import { browserReader } from "./browser-reader.ts";
import { Dot, Loading, go, instanceLabel, onActivate, plural, routeHash, useAsync, useRoute, type InstanceMode, type Route } from "./common.tsx";
import { Button } from "./components/ui/button.tsx";
import { TooltipProvider } from "./components/ui/tooltip.tsx";
import { cn } from "./lib/utils.ts";
import { day, loadInstance, type InstanceSummary } from "./loader.ts";
import { CapturePage } from "./capture-page.tsx";
import { TopBar } from "./shell.tsx";
import { WaitNotice, workspace } from "./workspace.tsx";
import { RecordsSection, homePath } from "./records.tsx";
import { History, useRunning } from "./captured.tsx";
import { HandbookMode } from "./handbook-mode.tsx";
import { RulesTab } from "./rules-tab.tsx";
import { GcontextTab } from "./texts-page.tsx";
import { Filter } from "./list.tsx";
import type { Workspace, WorkspaceInstance } from "../server/contract.js";
import { HandbookDashboard, ProjectScreen } from "./project-screen.tsx";
import { HomeScreen } from "./home.tsx";
import { InspectionWorkspace } from "./inspection-workspace.tsx";
import { usePlaceKeeper } from "./keep-place.ts";
import { shortName } from "./page-kit.tsx";
import { ProjectsScreen } from "./simple.tsx";

// The title of the browser tab: the project and the page. A page that knows a better name sets it after its data
// loads (the Dashboard sets the name of the folder of its project). The key of a project is the name of its folder and
// a dash with 6 signs of a hash.
const PROJECT_PAGES = { map: "Context map", history: "History", session: "Session" } as const;
const SCREEN_PAGES = { problems: "Problems", tests: "Tests", versions: "Versions", lanes: "Map", sessions: "Sessions", score: "Score" } as const;
export function pageTitle(route: Route): string {
  if (route.screen === "project") return `${route.key.replace(/-[0-9a-f]{6}$/, "")} · ${route.view ? PROJECT_PAGES[route.view] : route.tab ? SCREEN_PAGES[route.tab] : "Project"}`;
  if (route.screen === "home") return `${shortName(route.name)} · ${route.tab === "rules" ? "Rules" : route.tab === "dashboard" ? "Dashboard" : "Handbook"}`;
  if (route.screen === "instance") return `${instanceLabel(route.instance)} · gcontext`;
  if (route.screen === "new") return "Start a handbook · gcontext";
  return "Your projects · gcontext";
}

export function App() {
  const route = useRoute();
  usePlaceKeeper();
  // Before the effects of the pages, so a page can set a better title.
  const title = pageTitle(route);
  useLayoutEffect(() => { document.title = title; }, [title]);
  return (
    <TooltipProvider delayDuration={150}>
      {route.screen === "home" ? route.tab === "dashboard"
        ? <HandbookDashboard key={route.name} name={route.name} />
        : <HomeScreen key={route.name} name={route.name} tab={route.tab} />
        : route.screen === "project" ? <ProjectScreen key={route.key} route={route} project={route.key} />
        : route.screen === "instances" && !route.classic ? <ProjectsScreen />
        : <InspectionWorkspace route={route} />}
      <WaitNotice />
    </TooltipProvider>
  );
}

// ---------- the parts of the list screens ----------

export const RefreshButton = ({ onClick }: { onClick: () => void }) => (
  <Button variant="ghost" onClick={onClick} data-refresh><RefreshCw aria-hidden />Refresh</Button>
);

// The title of a list screen, a muted count after it, a line under it, and the actions on the right.
export function PageHead({ title, count, sub, actions }: { title: string; count?: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3.5">
          <h1 className="text-[24px] leading-[1.3] font-semibold tracking-[-0.015em]">{title}</h1>
          {count && <span className="text-muted-foreground">{count}</span>}
        </div>
        {sub && <div className="mt-1">{sub}</div>}
      </div>
      {actions && <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export const Page = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto w-full max-w-[1120px] px-10 pt-8 pb-24">{children}</main>
);

// The rows of a list screen, in one raised surface.
export const Rows = ({ children, data }: { children: ReactNode; data?: Record<`data-${string}`, string> }) => (
  <div className="rounded-[10px] border bg-card" {...data}>{children}</div>
);

// One row: a status dot, the title and its meta line, the middle column, the date, the row menu, the chevron.
// A row with no open is plain: a missing folder.
export function Row({ open, dot, title, titleHint, meta, middle, when, menu, data }: {
  open?: () => void; dot: string; title: ReactNode; titleHint?: string; meta: ReactNode; middle: ReactNode; when: string; menu?: ReactNode;
  data?: Record<`data-${string}`, string>;
}) {
  return (
    <div {...data} role={open ? "button" : undefined} tabIndex={open ? 0 : undefined} onClick={open}
      onKeyDown={open ? (event) => { if (event.target === event.currentTarget) onActivate(open)(event); } : undefined}
      className={cn("grid grid-cols-[18px_minmax(0,1fr)_300px_130px_30px_14px] items-center gap-4 border-t border-line px-5 py-4 first:border-t-0 first:rounded-t-[10px] last:rounded-b-[10px]",
        open && "cursor-pointer hover:bg-muted")}>
      <Dot status={dot} className="justify-self-center" />
      <div className="min-w-0">
        <div className="truncate text-[15px] font-medium" title={titleHint}>{title}</div>
        <div className="mt-0.5 truncate text-muted-foreground">{meta}</div>
      </div>
      <div className="min-w-0 truncate text-muted-foreground tabular-nums">{middle}</div>
      <div className="text-right text-muted-foreground tabular-nums">{when}</div>
      <div className="flex justify-center" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>{menu}</div>
      {open ? <ChevronRight aria-hidden className="size-3.5 text-faint" /> : <span />}
    </div>
  );
}

// A list with nothing in it.
export const Empty = ({ children }: { children: ReactNode }) => <p className="px-5 py-6 text-muted-foreground" data-empty>{children}</p>;

// ---------- the handbooks ----------

// The handbooks of the data directory (catalog), each with its sessions from its traces folder.
type Listed = { instance: WorkspaceInstance; summary: InstanceSummary };

function Instances() {
  const [round, setRound] = useState(0);
  const { data, error } = useAsync(String(round), async () => {
    const catalog = await workspace<Workspace>("catalog");
    const listed = await Promise.all(catalog.instances.map(async (instance): Promise<Listed> => ({ instance, summary: await loadInstance(browserReader, instance.traces) })));
    return { home: catalog.home, listed };
  });
  const captures = data?.listed.reduce((sum, item) => sum + item.summary.sessions.reduce((n, session) => n + session.captures.length, 0), 0) ?? 0;
  const toReview = data?.listed.reduce((sum, item) => sum + item.summary.toReview, 0) ?? 0;
  return (
    <>
      <TopBar crumbs={[{ label: "Handbooks" }]} actions={<RefreshButton onClick={() => setRound(round + 1)} />} />
      <Page>
        <PageHead title="Handbooks" count={data ? `${plural(data.listed.length, "handbook", "handbooks")}, ${plural(captures, "capture", "captures")}${toReview ? `, ${plural(toReview, "proposal", "proposals")} to review` : ""}` : undefined}
          sub={<p className="text-muted-foreground">Select a handbook to capture a session or to review a proposal.</p>} />
        {!data ? <Loading error={error} inline /> : (
          <Rows data={{ "data-instances": "" }}>
            {!data.listed.length && <Empty>No handbook yet. Run gcontext setup in the project folder.</Empty>}
            {data.listed.map((item) => <InstanceRow key={item.instance.name} item={item} home={data.home} />)}
          </Rows>
        )}
      </Page>
    </>
  );
}

function InstanceRow({ item, home }: { item: Listed; home?: string }) {
  const { instance, summary } = item;
  const captures = summary.sessions.flatMap((session) => session.captures);
  const counts = instance.problem ? <span className="text-bad">{instance.problem}</span>
    : !summary.sessions.length ? <span className="text-faint">no capture yet</span>
    : <>{plural(summary.sessions.length, "session", "sessions")}, {plural(captures.length, "capture", "captures")}{summary.toReview ? <span className="text-new">, {summary.toReview} to review</span> : null}</>;
  return (
    <Row data={{ "data-instance": summary.dir }} open={() => go({ screen: "instance", instance: summary.dir })}
      dot={summary.toReview ? "new" : summary.lastStatus ?? "none"} title={instance.name}
      meta={<span className="font-mono text-[12px] text-faint" title={instance.handbook}>{homePath(instance.handbook, home)}</span>}
      middle={counts} when={day(summary.lastTime)} />
  );
}

// ---------- the handbook page ----------

// Reads once per key, and keeps the last data on screen while a new key reads again.
function useKept<T>(key: string, run: () => Promise<T>): { data: T | null; error: string | null } {
  const state = useAsync(key, run);
  const kept = useRef<T | null>(null);
  if (state.data) kept.current = state.data;
  return { data: state.data ?? (state.error ? null : kept.current), error: state.error };
}

// The names of the modes, in the mode switch and as the last breadcrumb.
const MODE_LABEL: Record<InstanceMode, string> = { sessions: "Sessions", handbook: "Handbook", history: "History", rules: "This handbook", gcontext: "gcontext", connection: "Agents" };

// The handbook page: one mode at a time, in the URL. Sessions to preanalyse and capture, the Handbook with its files,
// History of the captures, This handbook (the mode rules) with the texts of this handbook, and gcontext with the texts of
// every handbook (texts-page.tsx). One catalog read and one poll of the lock for the page. Sessions stays mounted but hidden
// while another mode shows, so its queue, preview, and count keep their state.
// The breadcrumbs name the instance and the mode; the traces folder is the title of the instance crumb.
function InstancePage({ traces, mode, file, editCapture }: { traces: string; mode: InstanceMode; file?: string; editCapture?: string }) {
  const [round, setRound] = useState(0);
  const [catalogRound, setCatalogRound] = useState(0);
  const loaded = useKept(`${round}\n${traces}`, () => loadInstance(browserReader, traces));
  const catalog = useKept(String(catalogRound), () => workspace<Workspace>("catalog"));
  const reload = useCallback(() => setRound((value) => value + 1), []);
  // A capture that ends loads the instance again.
  const running = useRunning(traces, reload);
  const data = loaded.data;
  const name = data?.exists ? data.name : instanceLabel(traces);
  const top = <TopBar crumbs={[{ label: name, href: routeHash({ screen: "instance", instance: traces }), title: traces }, { label: MODE_LABEL[mode] }]}
    actions={<RefreshButton onClick={() => { reload(); setCatalogRound((value) => value + 1); }} />} />;
  if (!data) return <>{top}<Loading error={loaded.error} /></>;
  const instance = catalog.data?.instances.find((item) => item.traces === traces);
  const noSettings = <p className="text-muted-foreground">This folder is not a handbook of the data folder.</p>;
  return (
    <div data-instance-page={mode}>
      {top}
      <Page>
        {/* Sessions: 860px with sides of 28px and 40px above the switch, inside the padding of the page. */}
        <div className={cn(mode === "sessions" && "mx-auto max-w-[804px] pt-2")}>
          <div className="mb-10 flex overflow-x-auto" data-modes={mode}>
            <Filter value={mode} onChange={(value) => go({ screen: "instance", instance: traces, mode: value as InstanceMode })}
              options={(["sessions", "handbook", "history", "rules", "gcontext"] as const).map((value) => ({ value, label: MODE_LABEL[value], ...(value === "history" && data.toReview ? { count: data.toReview, tone: "warn" as const } : {}) }))} />
          </div>
          <div hidden={mode !== "sessions"} data-mode="sessions">
            {!catalog.data ? <p className="text-muted-foreground" aria-busy={!catalog.error}>{catalog.error ? <span className="text-bad">{catalog.error}</span> : "Reading the settings"}</p>
              : instance ? <RecordsSection key={instance.name} instance={instance} traces={traces} catalog={catalog.data} editCapture={editCapture}
                visible={mode === "sessions"} refresh={catalogRound}
                inputsChanged={() => setCatalogRound((value) => value + 1)} refreshed={reload} />
              : noSettings}
          </div>
          {mode === "handbook" && (instance ? <HandbookMode key={`handbook:${traces}`} instance={instance} traces={traces} file={file} round={round} home={catalog.data?.home} /> : catalog.data ? noSettings : null)}
          {mode === "history" && <History traces={traces} data={data} running={running} />}
          {mode === "rules" && instance && <RulesTab key={instance.name} instance={instance.name} round={catalogRound} />}
          {mode === "gcontext" && <GcontextTab round={catalogRound} />}
        </div>
      </Page>
    </div>
  );
}
