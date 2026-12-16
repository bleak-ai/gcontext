import type { ChangeWho } from "../server/contract.js";
import { ITEM_ID_LIMIT } from "./screen/types.ts";
import { createContext, useContext, useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ScrollArea } from "./components/ui/scroll-area.tsx";
import { cn } from "./lib/utils.ts";

// ---------- routes ----------

// The routes live in the hash: #/instances, #/new (Start a handbook), #/instance?instance=&mode=&display=&file=&capture=,
// #/capture?instance=&dir=&step=&piece=. #/home/<name> is the Files page of a handbook of the local version (home.tsx),
// #/home/<name>/rules its Rules, #/home/<name>/map the Map of its files, #/home/<name>/changes all its changes, and
// #/home/<name>/dashboard opens Context Health. #/project/<report folder> also opens Context Health.
// instance is the traces folder of the handbook (the URL key keeps its old name). step is the step the capture page
// shows; no step is the overview, and step=rules is the rules. An old link to the discards step (step=dropped) opens 1.2
// with its Discarded filter: filter is that filter, for the first render only. The address never holds it.
// The handbook page shows one mode. sessions is the default: the URL and a route with no mode mean it. capture is the
// edit of a captured session, in sessions only. In handbook only: display is the display of the files (no display is
// the default, Map), and file is the file open in the modal. An old link to
// the change view of History, mode=history&dir=<capture folder>, opens the capture page of that folder. In connection
// only: agent is the card to show. In rules only: start=1 is the Rules page of a handbook that Create just made.
export type InstanceMode = "sessions" | "handbook" | "history" | "rules" | "gcontext" | "connection";
const MODES: InstanceMode[] = ["sessions", "handbook", "history", "rules", "gcontext", "connection"];
// The pages of a handbook by its name besides Files: Rules, Home (dashboard), the Map, and all the changes.
export type HomeTab = "rules" | "dashboard" | "map" | "changes";
export type Route =
  | { screen: "instances"; classic?: boolean }
  | { screen: "new" }
  | { screen: "home"; name: string; opened?: { path: string; change?: string }; change?: string; receipt?: string; tab?: HomeTab }
  | ({ screen: "project"; key: string; view?: ProjectPart; id?: string; transcript?: boolean; invalidLocator?: boolean; readId?: string; message?: number; version?: string; file?: string; files?: boolean; mapSession?: string; fullReport?: boolean } & ScreenPlace)
  | { screen: "instance"; instance: string; mode?: InstanceMode; session?: string; display?: string; file?: string; changes?: boolean; changeFilter?: ChangeWho; editCapture?: string; input?: string; path?: string; agent?: string; start?: boolean }
  | { screen: "capture"; instance: string; dir: string; piece: string | null; step: string | null; call?: string; filter?: string };

// The parts of a project that are not its project screen. handbook, rules, review, agents: the tabs of the handbook, by
// the project. The page shows the real tab when the project has a handbook, and says how to set one up when it has none.
export type ProjectPart = "map" | "history" | "session" | NeedsHandbook;
export type NeedsHandbook = "handbook" | "rules" | "review" | "agents";

// The place on the project screen (viewer/src/screen/). No view and no tab is Home. Addresses:
// #/project/<key> (Home), /i (Relearning), /i/<intent id>, /problems, /problems/<problem id>, /tests/<test id>, /test/<test id> (the page of one
// test: tab tests, open the test, full), /versions/<version id>,
// /versions/new?fix=<problem id>, /versions/compare/<a>/<b>, /lanes?intent=<id> or /lanes?file=<path>, /sessions.
// /problems?fix=<problem id> opens the fix of that problem in Edit. /problems?show=<status> filters the table (show).
// /score opens Home with the part "How it is computed" open.
// ?v=<version id> on any of them: the version the person looks at. No v: the version in the handbook.
// open: the row to open (an intent on /i/, else the item of the tab), encoded as one part of the address.
// full: the item has its own page instead of a row opened in place (only a test, at /test/<id>).
export type ScreenTab = "intents" | "problems" | "tests" | "versions" | "lanes" | "sessions" | "score";
// show: the filter of the Problems table. No show: Open, or the status of the row that the address opens.
export type ProblemFilter = "open" | "waiting" | "held" | "dismissed" | "all";
export const PROBLEM_FILTERS: ProblemFilter[] = ["open", "waiting", "held", "dismissed", "all"];
export type ScreenPlace = { tab?: ScreenTab; show?: ProblemFilter; part?: string; session?: string; goal?: string; open?: string; sub?: "new" | "compare"; a?: string; b?: string; fix?: string; intent?: string; mark?: string; v?: string; full?: boolean };

export function parseRoute(hash: string): Route {
  const [path = "", query = ""] = hash.replace(/^#/, "").split("?");
  const params = new URLSearchParams(query);
  const instance = params.get("instance") ?? "";
  const dir = params.get("dir") ?? "";
  if (path === "/instance" && instance) {
    const raw = params.get("mode");
    const mode = MODES.find((item) => item === raw) ?? "sessions";
    if (mode === "history" && dir) return { screen: "capture", instance, dir, piece: null, step: null };
    // agent: the card of the Agents tab to show. start: the Rules page of a new handbook, with its first line.
    if (mode === "connection") return { screen: "instance", instance, mode, ...(params.get("agent") ? { agent: params.get("agent")! } : {}) };
    if (mode === "rules") return { screen: "instance", instance, mode, ...(params.get("start") === "1" ? { start: true } : {}) };
    if (mode === "history" || mode === "gcontext") return { screen: "instance", instance, mode };
    if (mode === "handbook") {
      const file = params.get("file");
      const display = params.get("display");
      const kind = params.get("kind");
      const changeFilter = kind === "you" || kind === "automatic" || kind === "direct" || kind === "asked" ? kind : undefined;
      return { screen: "instance", instance, mode, ...(display ? { display } : {}), ...(file ? { file } : {}), ...(params.get("changes") === "1" && { changes: true, ...(changeFilter && { changeFilter }) }) };
    }
    return { screen: "instance", instance, mode, ...(params.get("session") && { session: params.get("session")! }), ...(params.get("capture") ? { editCapture: params.get("capture")! } : {}), ...(params.get("input") && params.get("path") ? { input: params.get("input")!, path: params.get("path")! } : {}) };
  }
  if (path === "/capture" && dir) {
    const open = (params.get("open") ?? "").split(",").map((item) => item.trim()).filter((item) => item.startsWith("step-"));
    const step = params.get("step") || (open.length ? open[open.length - 1]!.slice("step-".length) : null);
    if (step === "dropped") return { screen: "capture", instance, dir, piece: params.get("piece"), step: "kept", filter: "discarded" };
    return { screen: "capture", instance, dir, piece: params.get("piece"), step, ...(params.get("call") && { call: params.get("call")! }) };
  }
  if (path === "/new") return { screen: "new" };
  // The older list of handbooks, under Details of a handbook project.
  if (path === "/handbooks") return { screen: "instances", classic: true };
  // The short link of the status line hint: #/p/<key>, the project screen.
  const short = /^\/p\/([^/]+)$/.exec(path);
  const shortKey = short ? decoded(short[1]!) : null;
  if (shortKey) return { screen: "project", key: shortKey };
  const recent = /^\/captures\/([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(path);
  if (recent) return { screen: "instance", instance: recent[1]! };
  const home = /^\/home\/([A-Za-z0-9][A-Za-z0-9._-]*)(?:\/(rules|dashboard|map|changes))?$/.exec(path);
  if (home) {
    // The Map keeps the file that was open, for its way back.
    const kept = home[2] === "map" ? params.get("file") : null;
    if (home[2]) return { screen: "home", name: home[1]!, tab: home[2] as HomeTab, ...(kept && { opened: { path: kept } }) };
    const change = params.get("change"), receipt = params.get("receipt");
    const path = params.get("file"), from = params.get("from");
    if (path && !change && !receipt) return { screen: "home", name: home[1]!, opened: { path, ...(from && { change: from }) } };
    return { screen: "home", name: home[1]!, ...(change ? { change } : receipt ? { receipt } : {}) };
  }
  // The page of one test.
  const page = /^\/project\/([^/]+)\/test\/([^/]+)$/.exec(path);
  const pageKey = page ? decoded(page[1]!) : null, pageId = page ? decodedId(page[2]!) : null;
  if (pageKey && pageId) return { screen: "project", key: pageKey, ...screenParams(params), tab: "tests", open: pageId, full: true };
  // The tabs of the project screen, and an opened intent.
  const tabbed = /^\/project\/([^/]+)\/(i|problems|tests|versions|lanes|sessions|score)(?:\/([^/]+))?(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(path);
  const tabKey = tabbed ? decoded(tabbed[1]!) : null;
  if (tabbed && tabKey) {
    const [, , part, first, second, third] = tabbed;
    // An item id can hold a slash (a problem id names its file), so it is decoded with no rule on its signs.
    const one = first ? decodedId(first) : null, two = second ? decoded(second) : null, three = third ? decoded(third) : null;
    const place: ScreenPlace = screenParams(params);
    if (part === "i") { place.tab = "intents"; if (one) place.open = one; }
    else {
      // /score is the score part of Home. Its old parameters (part, session, goal) are dropped.
      place.tab = part as ScreenTab;
      if (part === "problems") {
        const fix = params.get("fix"), show = params.get("show");
        if (fix && fix.length <= ITEM_ID_LIMIT) place.fix = fix;
        if (show && (PROBLEM_FILTERS as string[]).includes(show)) place.show = show as ProblemFilter;
      }
      if (part === "versions" && one === "new") { place.sub = "new"; const fix = params.get("fix"); if (fix && fix.length <= ITEM_ID_LIMIT) place.fix = fix; }
      else if (part === "versions" && one === "compare") {
        place.sub = "compare";
        if (two && safeId(two)) place.a = two;
        if (three && safeId(three)) place.b = three;
        const from = params.get("from");
        if (from && safeId(from)) place.open = from;
      }
      else if (one && (part === "problems" || part === "tests" || part === "versions")) place.open = one;
      if (part === "lanes") {
        const intent = params.get("intent"), file = params.get("file");
        if (intent && safeId(intent)) place.intent = intent;
        if (file && file.length <= 2048) place.mark = file;
      }
    }
    return { screen: "project", key: tabKey, ...place };
  }
  // The pages of a project: its Dashboard, its context map, its history, one session, and the tabs of its handbook.
  // The key is the name of the folder and a hash, so it can hold a space or another sign: it is encoded in the address,
  // as one part with no slash. The id of a session keeps its strict form.
  const project = /^\/project\/([^/]+)(?:\/(map|history|handbook|rules|review|agents)|\/session\/([A-Za-z0-9][A-Za-z0-9._-]*))?$/.exec(path);
  const key = project ? decoded(project[1]!) : null;
  if (project && key) {
    const readId = params.get("read") ?? "";
    const message = Number(params.get("message"));
    const validRead = /^[a-f0-9]{64}$/.test(readId);
    const validMessage = Number.isSafeInteger(message) && message > 0;
    const invalidLocator = params.has("read") && (!validRead || params.has("message")) || params.has("message") && !validMessage;
    const version = params.get("version") ?? "";
    const file = params.get("file");
    const mapSession = params.get("session") ?? "";
    return { screen: "project", key, ...(!project[2] && !project[3] && screenParams(params)), ...(project[2] && { view: project[2] as Exclude<ProjectPart, "session"> }),
      ...(project[2] === "map" && params.get("report") === "full" && { fullReport: true }),
      ...(project[2] === "map" && /^[a-f0-9][a-f0-9-]{7,63}$/.test(mapSession) && { mapSession }),
      ...(project[2] === "map" && params.get("files") === "1" && { files: true }),
      ...(project[2] === "map" && /^[A-Za-z0-9._-]{1,128}$/.test(version) && { version, ...(file && file.length <= 2048 && { file }) }),
      ...(project[3] && { view: "session" as const, id: project[3], ...(params.get("transcript") === "1" && { transcript: true,
        ...(invalidLocator ? { invalidLocator: true } : validRead ? { readId } : validMessage ? { message } : {}) }) }) };
  }
  return { screen: "instances" };
}

// A version id or an intent id in the address: the strict form of the version store.
const safeId = (value: string) => /^[A-Za-z0-9._-]{1,128}$/.test(value);
// The version that the person looks at, on any place of the project screen.
const screenParams = (params: URLSearchParams): ScreenPlace => { const v = params.get("v"); return v && safeId(v) ? { v } : {}; };

// The path of a place of the project screen. It adds its parameters to scope.
function screenPath(route: ScreenPlace, scope: URLSearchParams): string {
  const part = (value: string) => `/${encodeURIComponent(value)}`;
  let path = "";
  // Home is the first page of a project: no tab. Intents is /i, and an intent without a tab (an older link) opens there too.
  if (!route.tab || route.tab === "intents") path = route.open ? `/i${part(route.open)}` : route.tab === "intents" ? "/i" : "";
  else if (route.tab === "versions" && route.sub === "new") { path = "/versions/new"; if (route.fix) scope.set("fix", route.fix); }
  else if (route.tab === "tests" && route.full && route.open) path = `/test${part(route.open)}`;
  else if (route.tab === "versions" && route.sub === "compare") {
    path = `/versions/compare${route.a ? part(route.a) : ""}${route.a && route.b ? part(route.b) : ""}`;
    if (route.open) scope.set("from", route.open);
  }
  else {
    const opens = route.tab === "problems" || route.tab === "tests" || route.tab === "versions";
    path = `/${route.tab}${opens && route.open ? part(route.open) : ""}`;
    if (route.tab === "problems" && route.fix) scope.set("fix", route.fix);
    if (route.tab === "problems" && route.show) scope.set("show", route.show);
    if (route.tab === "lanes" && route.intent) scope.set("intent", route.intent);
    if (route.tab === "lanes" && route.mark) scope.set("file", route.mark);
  }
  if (route.v) scope.set("v", route.v);
  return path;
}

// An id of an item of the project screen, decoded: any sign but a control sign, up to ITEM_ID_LIMIT.
function decodedId(part: string): string | null {
  try { const value = decodeURIComponent(part); return value && value.length <= ITEM_ID_LIMIT && !/[\0-\x1f]/.test(value) ? value : null; } catch { return null; }
}

// A part of the address, decoded. null: a broken escape, or a part that would be a slash or "." or "..".
function decoded(part: string): string | null {
  let value: string;
  try { value = decodeURIComponent(part); } catch { return null; }
  return value && !/[/\\\0]/.test(value) && value !== "." && value !== ".." ? value : null;
}

export function routeHash(route: Route): string {
  if (route.screen === "instances") return route.classic ? "#/handbooks" : "#/instances";
  if (route.screen === "new") return "#/new";
  if (route.screen === "home") {
    const base = `#/home/${route.name}`;
    if (route.tab) return base + "/" + route.tab + (route.tab === "map" && route.opened ? "?" + new URLSearchParams({ file: route.opened.path }) : "");
    if (route.change) return base + "?change=" + encodeURIComponent(route.change);
    if (route.receipt) return base + "?receipt=" + encodeURIComponent(route.receipt);
    if (route.opened) {
      const params = new URLSearchParams({ file: route.opened.path });
      if (route.opened.change) params.set("from", route.opened.change);
      return base + "?" + params;
    }
    return base;
  }
  if (route.screen === "project") {
    const scope = new URLSearchParams();
    if (route.view === "session" && route.transcript) {
      scope.set("transcript", "1");
      if (route.readId) scope.set("read", route.readId);
      else if (route.message) scope.set("message", String(route.message));
    }
    if (route.view === "map" && route.fullReport) scope.set("report", "full");
    if (route.view === "map" && route.mapSession) scope.set("session", route.mapSession);
    if (route.view === "map" && route.files) scope.set("files", "1");
    if (route.view === "map" && route.version) {
      scope.set("version", route.version);
      if (route.file) scope.set("file", route.file);
    }
    const place = route.view ? "" : screenPath(route, scope);
    return `#/project/${encodeURIComponent(route.key)}${route.view === "session" && route.id ? `/session/${route.id}` : route.view && route.view !== "session" ? `/${route.view}` : place}${scope.size ? `?${scope}` : ""}`;
  }
  const params = new URLSearchParams({ instance: route.instance });
  if (route.screen === "instance") {
    const mode = route.mode ?? "sessions";
    if (mode === "sessions" && route.session) params.set("session", route.session);
    if (mode !== "sessions") params.set("mode", mode);
    if (mode === "handbook" && route.changes) {
      params.set("changes", "1");
      if (route.changeFilter) params.set("kind", route.changeFilter);
    }
    if (mode === "handbook" && route.display) params.set("display", route.display);
    if (mode === "connection" && route.agent) params.set("agent", route.agent);
    if (mode === "rules" && route.start) params.set("start", "1");
    if (mode === "handbook" && route.file) params.set("file", route.file);
    if (mode === "sessions" && route.editCapture) params.set("capture", route.editCapture);
    if (mode === "sessions" && route.input && route.path) { params.set("input", route.input); params.set("path", route.path); }
    return `#/instance?${params}`;
  }
  params.set("dir", route.dir);
  if (route.call) params.set("call", route.call);
  if (route.step) params.set("step", route.step);
  if (route.piece) params.set("piece", route.piece);
  return `#/${route.screen}?${params.toString().replace(/%2C/g, ",")}`;
}

// A hash whose route gives another hash, such as the old link of the change view, is replaced in place.
export function readRoute(): Route {
  const route = parseRoute(window.location.hash);
  if (window.location.hash.startsWith("#/captures/") || route.screen === "capture" && window.location.hash.startsWith("#/instance")) window.history.replaceState(null, "", routeHash(route));
  return route;
}

// A page with an edit that is not saved sets its question, for example the Rules page. A change of the address or of a
// tab asks it first. No keeps the page: useRoute puts the old address back. null: nothing to ask.
let leaveQuestion: string | null = null;
export const setLeaveQuestion = (question: string | null) => { leaveQuestion = question; };
export const mayLeave = (ask: (question: string) => boolean = (question) => window.confirm(question)) => !leaveQuestion || ask(leaveQuestion);

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    let shown = window.location.hash;
    const onChange = () => {
      if (window.location.hash !== shown && !mayLeave()) { window.history.replaceState(null, "", shown); return; }
      setRoute(readRoute());
      shown = window.location.hash;
    };
    // A redraw in place (redrawRoute) has no leave question and no scroll: the person stays on the same page.
    const onRedraw = () => { setRoute(readRoute()); shown = window.location.hash; };
    window.addEventListener("hashchange", onChange);
    window.addEventListener(REDRAW, onRedraw);
    return () => { window.removeEventListener("hashchange", onChange); window.removeEventListener(REDRAW, onRedraw); };
  }, []);
  return route;
}

export const go = (route: Route) => { window.location.hash = routeHash(route); };
// Writes a preference such as the handbook display into the current address without adding a history entry.
export const replaceRoute = (route: Route) => { window.history.replaceState(null, "", routeHash(route)); };
// The same, and the page draws the new route: a pick on the project screen (an intent on the map, the two sides of
// Compare) changes what shows with no new history entry, and the page keeps its scroll (no hashchange).
const REDRAW = "gcontext-route-redraw";
export const redrawRoute = (route: Route) => { replaceRoute(route); window.dispatchEvent(new Event(REDRAW)); };

// The name of an instance from its traces folder: <data>/<instance>/traces gives <instance>.
export function instanceLabel(traces: string): string {
  const parts = traces.replace(/\/+$/, "").split("/").filter(Boolean);
  return (parts[parts.length - 1] === "traces" ? parts[parts.length - 2] : parts[parts.length - 1]) ?? traces;
}

// ---------- the step on screen ----------

// The capture page shows one step at a time. openStep shows a step. With a target, it then opens the row of
// that key in the side panel, for example a part of the source. null shows the overview.
export type StepNav = { openStep: (id: string | null, target?: string) => void };
export const NavContext = createContext<StepNav | null>(null);

// The row that a link asked to open. The row with this key opens its panel and calls done.
// n changes on each link, so the same link works twice.
export type RowTarget = { key: string; n: number } | null;
export const TargetContext = createContext<{ target: RowTarget; done: () => void }>({ target: null, done: () => {} });

// A keyboard handler for a row that opens something.
export const onActivate = (run: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); run(); }
};

// ---------- links ----------

// Opens the piece panel on the current screen.
export const PieceContext = createContext<(id: string) => void>(() => {});

// A piece reference. With a line: the first line of the piece, then its ID. Without: the ID only,
// with the first line on hover when the caller gives it as hint. The ID is never underlined or colored.
export function PieceRef({ id, line, hint, className }: { id: string; line?: string | null; hint?: string | null; className?: string }) {
  const open = useContext(PieceContext);
  const onClick = (event: MouseEvent) => { event.stopPropagation(); open(id); };
  if (line !== undefined) {
    return (
      <button type="button" onClick={onClick} className={cn("group inline-flex max-w-full min-w-0 cursor-pointer items-baseline gap-2 rounded-sm text-left", className)}>
        <span className="min-w-0 truncate group-hover:underline group-hover:underline-offset-2">{line || "no text"}</span>
        <span className="shrink-0 font-mono text-[12px] text-muted-foreground">{id}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} title={hint ?? undefined}
      className={cn("cursor-pointer rounded-sm text-left font-mono text-[12px] break-all hover:bg-muted", className)}>
      {id}
    </button>
  );
}

// ---------- status ----------

// The tone of a status word: done, failed, warn (a line that needs a look), new (a proposal to review), or gray.
type StatusTone = "done" | "failed" | "warn" | "new" | "gray";
export function statusTone(status: string): StatusTone {
  if (status === "done" || status === "accepted" || status === "ready" || status.startsWith("accepted")) return "done";
  if (status === "failed" || status === "no trace.json") return "failed";
  if (status === "amber" || status === "running") return "warn";
  if (status === "new" || status === "proposed" || status === "proposal to review") return "new";
  return "gray";
}

const toneDot: Record<StatusTone, string> = {
  done: "bg-ok",
  failed: "bg-bad",
  warn: "bg-warn",
  new: "bg-new",
  gray: "bg-faint",
};

// The dot of a status: the same 7 px dot as the tone dot of the step pages.
export const Dot = ({ status, className }: { status: string; className?: string }) => (
  <span aria-hidden className={cn("inline-block size-[7px] shrink-0 rounded-full", toneDot[statusTone(status)], className)} />
);

// The kind of a part of the source, as data: a plain word. Nothing for a part with no kind.
export const Kind = ({ kind }: { kind: string | null }) => (kind ? <span className="text-[12px] text-muted-foreground">{kind}</span> : null);

export const Muted = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn("text-muted-foreground", className)}>{children}</span>;
export const Mono = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn("font-mono text-[12px]", className)}>{children}</span>;

// ---------- numbers ----------

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export function tokens(n: number | null): string {
  if (n === null) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

// Text in a scroll box: the only box allowed inside a step, because it scrolls.
// The height is a max height on the viewport, so a short text keeps a short box.
export function Scroll({ children, height = "max-h-[420px]" }: { children: ReactNode; height?: string }) {
  return <ScrollArea className="rounded-md border bg-background" viewportClassName={height}><div className="p-3">{children}</div></ScrollArea>;
}

// ---------- loading ----------

// inline: inside a page that has its own frame. Otherwise in the frame of the list screens.
export function Loading({ error, inline }: { error?: string | null; inline?: boolean }) {
  return <div className={inline ? undefined : "inspect-startup"} data-loading>{error ? <p className="text-bad" role="alert">{error}</p> : <div className="inspect-loading" role="status" aria-label="Loading"><span className="inspect-spinner" aria-hidden="true" /></div>}</div>;
}

// Reads once per key. The key changes when the route changes.
export function useAsync<T>(key: string, run: () => Promise<T>): { data: T | null; error: string | null } {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: "", data: null, error: null });
  useEffect(() => {
    let live = true;
    run().then(
      (data) => live && setState({ key, data, error: null }),
      (error: unknown) => live && setState({ key, data: null, error: error instanceof Error ? error.message : String(error) }),
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : { data: null, error: null };
}
