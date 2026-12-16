import { useLayoutEffect, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Dot, instanceLabel, onActivate, useRoute, type Route } from "./common.tsx";
import { TooltipProvider } from "./components/ui/tooltip.tsx";
import { cn } from "./lib/utils.ts";
import { WaitNotice } from "./workspace.tsx";
import { HandbookDashboard, ProjectScreen } from "./project-screen.tsx";
import { SessionChangeScreen } from "./session-change.tsx";
import { HomeScreen } from "./home.tsx";
import { InspectionWorkspace, INSTANCE_PAGE_TITLE } from "./inspection-workspace.tsx";
import { usePlaceKeeper } from "./keep-place.ts";
import { shortName } from "./page-kit.tsx";
import { ProjectsScreen } from "./simple.tsx";

// The title of the browser tab: the project and the page. A page that knows a better name sets it after its data
// loads (the project screen sets the name of the folder of its project). The key of a project is the name of its folder and
// a dash with 6 signs of a hash.
const PROJECT_PAGES = { map: "Context map", history: "History", session: "Session", handbook: "Files", rules: "Rules", review: "Review", agents: "Agents" } as const;
const SCREEN_PAGES = { intents: "Relearning", problems: "Problems", tests: "Tests", versions: "Versions", lanes: "Map", sessions: "Sessions", score: "Home" } as const;
export function pageTitle(route: Route): string {
  if (route.screen === "project") return `${route.key.replace(/-[0-9a-f]{6}$/, "")} · ${route.view ? PROJECT_PAGES[route.view] : route.tab ? SCREEN_PAGES[route.tab] : "Home"}`;
  if (route.screen === "capture") return `${shortName(instanceLabel(route.instance))} · Capture details`;
  if (route.screen === "home" && (route.change || route.receipt)) return `${shortName(route.name)} · Handbook changes`;
  if (route.screen === "home") return `${shortName(route.name)} · ${route.tab === "rules" ? "Rules" : route.tab === "dashboard" ? "Home" : route.tab === "map" ? "Map" : route.tab === "changes" ? "Changes" : "Files"}`;
  if (route.screen === "instance") return `${instanceLabel(route.instance)} · ${INSTANCE_PAGE_TITLE[route.mode ?? "sessions"]}`;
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
        : (route.change || route.receipt) ? <SessionChangeScreen key={route.name + "/" + (route.change ?? route.receipt)} name={route.name} id={route.change} receipt={route.receipt} />
        : <HomeScreen key={route.name} name={route.name} tab={route.tab} opened={route.opened} />
        : route.screen === "project" ? <ProjectScreen key={route.key} route={route} project={route.key} />
        : route.screen === "instances" ? <ProjectsScreen route={route} />
        : <InspectionWorkspace route={route} />}
      <WaitNotice />
    </TooltipProvider>
  );
}

// ---------- the parts of a list (captured.tsx draws the captures with them) ----------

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
