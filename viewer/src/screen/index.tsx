// The project screen: the first page of a project (#/project/<key>), under the one top bar of project-screen.tsx.
// The approved form is the prototype project-screen-v5 (handbook/viewer/design/choices/approved/project-screen.md).
// This file is the shell: it loads the data of `context-health screen` (the action `screen`, viewer/server/screen.ts),
// draws the head (the project, the version chip, the score chip), the six cards, the title and the line of the tab,
// and gives each view its data and its place through useScreen(). Each tab is one file of this folder.
//
// In development, ?fixture=1 before the hash shows the made-up project of tests/e2e/fixtures/project-screen/screen.json
// instead of a real answer: http://127.0.0.1:4332/?fixture=1#/project/tides-abc123
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { go as goRoute, redrawRoute, routeHash, type Route, type ScreenPlace, type ScreenTab } from "../common.tsx";
import { PageError, PageLoading, message as errorText } from "../page-kit.tsx";
import { workspace } from "../workspace.tsx";
import { Icon, day, placeName, plural, type IconName } from "./kit.tsx";
import { IntentsView } from "./intents.tsx";
import { ProblemsView } from "./problems.tsx";
import { TestsView } from "./tests.tsx";
import { TestPage } from "./test-page.tsx";
import { VersionsView } from "./versions.tsx";
import { LaneMapView } from "./lane-map.tsx";
import { SessionsView } from "./sessions.tsx";
import { done, resultOn, totals } from "./test-run.tsx";
import type { Expected, ProblemsPart, ScreenData, Test, TestResult, TestsPart, Version } from "./types.ts";
import "./screen.css";

export type Place = ScreenPlace;

// What every view of the screen gets from useScreen().
export type ScreenApi = {
  data: ScreenData;
  // The key of the project (its report folder), for the actions and the addresses.
  project: string;
  // Where the person is: the tab (none = Problems, the home), the opened row, and the version. See ScreenPlace in common.tsx.
  place: Place;
  // The id of the version the person looks at: place.v, else the version in the handbook. null: the files in the
  // handbook are not a saved version (versions.changed).
  viewed: string | null;
  // True when the person looks at the files in the handbook, not at another version.
  atHandbook: boolean;
  // The address of a place. It keeps the version the person looks at, unless the place names its own v.
  href: (place: Place) => string;
  // Goes to a place (a new entry in the history), or replaces the address with no new entry and no new render.
  go: (place: Place) => void;
  replace: (place: Place) => void;
  // Runs an action of viewer/server/screen.ts with the project, then reads the screen again. A failure throws its text.
  act: <T = unknown>(action: string, body?: Record<string, unknown>) => Promise<T>;
  // Runs an action that writes nothing (the quote check, a prompt, a draft to review), with no new read of the screen.
  read: <T = unknown>(action: string, body?: Record<string, unknown>) => Promise<T>;
  // Reads the screen again.
  reload: () => Promise<void>;
  // The page of one session, at one message of the person.
  sessionHref: (id: string, message?: number) => string;
  openSession: (id: string, message?: number) => void;
};

const ScreenContext = createContext<ScreenApi | null>(null);

// The data and the place of the project screen, for a view inside it.
export function useScreen(): ScreenApi {
  const api = useContext(ScreenContext);
  if (!api) throw new Error("useScreen() is only for a view inside the project screen.");
  return api;
}

type ProjectRoute = Extract<Route, { screen: "project" }>;

// The six cards, in the order of the prototype.
const CARDS: Array<{ tab: ScreenTab; icon: IconName; name: string }> = [
  { tab: "problems", icon: "problems", name: "Problems" },
  { tab: "intents", icon: "intents", name: "Intents" },
  { tab: "tests", icon: "tests", name: "Tests" },
  { tab: "versions", icon: "versions", name: "Versions" },
  { tab: "lanes", icon: "map", name: "Map" },
  { tab: "sessions", icon: "sessions", name: "Sessions" },
];
const VIEW_NAMES: Record<ScreenTab, string> = { intents: "Intents", problems: "Problems", tests: "Tests", versions: "Versions", lanes: "Map", sessions: "Sessions", score: "Problems" };

// The line under the title of each tab.
function lede(tab: ScreenTab | null, data: ScreenData): string | null {
  if (tab === "intents") return data.intents.status === "ok" && data.intents.list.length ? `${plural(data.intents.list.length, "thing")} the agent had to learn again and again.` : null;
  if (tab === "problems" || tab === "score") {
    const { score, list } = data.problems;
    const open = list.filter((row) => row.status === "open").length;
    if (!score?.sessions) return "What went wrong in your sessions. No session is checked yet.";
    return `What went wrong in your sessions: ${plural(score.sessions, "checked session")}${score.checkedAt ? `, checked on ${day(score.checkedAt)}` : ""}, ${plural(open, "problem")} to fix.`;
  }
  if (tab === "tests") return `A fresh agent answers each question from the ${placeName(data)}. We check that it finds the answer you expect, in which file, and how many steps and tokens it takes.`;
  if (tab === "versions") return `Saved copies of the ${placeName(data)}. Try changes in a draft, test it, and compare.`;
  if (tab === "lanes") return "How many links the agent follows from the start to reach each file.";
  if (tab === "sessions") {
    const { you, agents } = data.sessions;
    const at = data.score.checkedAt ? ` at the check of ${day(data.score.checkedAt)}` : "";
    const waiting = data.score.recheck.sessions;
    return `${plural(you + agents, "session")} read${at}${agents ? `: ${you} yours, ${agents} started by agents` : ""}.`
      + (waiting ? ` ${plural(waiting, "newer session")} ${waiting === 1 ? "waits" : "wait"}.` : "");
  }
  return `How well the agent finds what it needs in the ${placeName(data)}.`;
}

export function currentFilesUnavailable(data: ScreenData, viewed: string | null) {
  return !viewed && (data.check.folderAvailable === false || data.versions.comparisonUnavailable === true);
}

// The version whose test results the page shows. The files in the handbook that no version holds have no results, so
// the page shows the version in the handbook (the closest saved one) when it ran tests, else the newest saved version
// that ran tests. other: true when the results are of another version than the one you look at.
export function testedOf(data: ScreenData, viewed: string | null): { id: string | null; other: boolean } {
  if (viewed || !data.versions.changed) return { id: viewed, other: false };
  const ran = (id: string) => data.tests.list.some((test) => done(resultOn(test, id)));
  const near = data.versions.inHandbook;
  if (near && ran(near)) return { id: near, other: true };
  const newest = data.versions.list.filter((version) => !version.draft && ran(version.id)).sort((a, b) => b.at.localeCompare(a.at))[0];
  return newest ? { id: newest.id, other: true } : { id: null, other: false };
}

// The pass line of the tests on one version for the Tests card: always out of all the tests, so two versions can be
// compared. The short form of passLine (test-run.tsx), with no "not run" part.
export function passFact(data: ScreenData, versionId: string | null): string {
  const { run, found } = totals(data.tests.list, versionId);
  return run ? `${found} of ${data.tests.list.length} pass` : "Not tested";
}

// The data of an older server, or of a server that does not have a part yet: each missing part gets its empty form,
// so the screen draws what it has.
type Loose = Partial<ScreenData> & Record<string, unknown>;
function normalized(raw: Loose): ScreenData {
  const oldMap = (raw.map as { now?: ScreenData["map"] } | null | undefined)?.now;
  const map = raw.map && Array.isArray((raw.map as { files?: unknown }).files) ? raw.map : oldMap && Array.isArray(oldMap.files) ? oldMap : null;
  const header = raw.header as { score?: number | null; checkedAt?: string | null } | undefined;
  const part = { value: null, facts: {} };
  const score = raw.score && typeof raw.score === "object" && "parts" in raw.score ? raw.score
    : { value: null, checkedAt: header?.checkedAt ?? null, goals: 0, parts: { found: part, cheap: part, missing: part }, sessions: [], recheck: { sessions: null } };
  return {
    latestQuiet: raw.latestQuiet, latestChange: raw.latestChange, name: raw.name ?? "", root: raw.root ?? "", key: raw.key ?? "", path: raw.path ?? raw.root ?? "", handbook: raw.handbook ?? null,
    auto: raw.auto ?? false, job: raw.job ?? null, project: raw.project ?? null,
    check: raw.check ?? { on: raw.auto ?? false, last: null, running: null, waiting: 0, failed: null, older: { count: 0, calls: 0, model: "sonnet" } },
    intents: raw.intents?.list ? raw.intents : { status: "not-analysed", list: [] },
    problems: problemsPart(raw.problems),
    // An older server gives the old list as problems.
    oldProblems: { open: [], fixed: [], works: [], dismissed: [], ...(raw.oldProblems && Array.isArray(raw.oldProblems.open) ? raw.oldProblems
      : raw.problems && Array.isArray((raw.problems as { open?: unknown }).open) ? raw.problems as unknown as ScreenData["oldProblems"] : {}) },
    tests: testsPart(raw.tests),
    // test: null on the versions of an older server.
    versions: raw.versions?.list ? { ...raw.versions, list: raw.versions.list.map((version) => ({ ...version, test: version.test ?? null })) } : { list: [], inHandbook: null, changed: false },
    map: map ? { files: map.files, entries: map.entries ?? [], links: map.links ?? [] } : null,
    score,
    sessions: raw.sessions && Array.isArray(raw.sessions.list) ? raw.sessions : { list: [], you: 0, agents: 0 },
  };
}

// The problems of the Problems view, or their empty form (an older server, or no check yet).
function problemsPart(raw: unknown): ProblemsPart {
  const part = raw as Partial<ProblemsPart> | null | undefined;
  const counts = { ignored: 0, "out-of-date": 0, "you-explained": 0, "not-found": 0, ...part?.counts };
  return part && Array.isArray(part.list)
    ? { list: part.list, dismissed: Array.isArray(part.dismissed) ? part.dismissed : [], counts, score: part.score ?? null, unchecked: part.unchecked ?? null }
    : { list: [], dismissed: [], counts, score: null, unchecked: null };
}

// The tests of an older server: each test and each result that lacks a field of the new shape gets its empty value.
type LooseTests = Partial<Omit<TestsPart, "list">> & { list?: Array<Partial<Test>> };
function testsPart(raw: LooseTests | undefined): TestsPart {
  const list = Array.isArray(raw?.list) ? raw.list : [];
  return {
    list: list.map((test, index) => normalTest(test, index)), problem: raw?.problem ?? null,
    suggest: { ready: false, reason: null, draft: null, ...raw?.suggest },
  };
}
function normalTest(raw: Partial<Test>, index: number): Test {
  const reference: Expected = { rev: 1, answer: null, points: [], quote: null, source: null, line: null, mine: false, accepted: [], ...raw.reference };
  const results = Object.fromEntries(Object.entries(raw.results ?? {}).map(([id, result]) => [id, normalResult(result)]));
  return {
    ...raw, id: raw.id ?? "", question: raw.question ?? "", expectedFile: raw.expectedFile ?? null, expected: raw.expected ?? null,
    intentId: raw.intentId ?? null, from: raw.from ?? null, results, n: raw.n ?? index + 1,
    kind: raw.kind ?? null, part: raw.part ?? null, work: raw.work ?? null, workTimes: raw.workTimes ?? null, need: raw.need ?? null,
    reference, corrections: raw.corrections ?? [], conflict: raw.conflict ?? null, decision: raw.decision ?? null,
    changes: raw.changes ?? [], older: (raw.older ?? []).map((result) => ({ ...normalResult(result), versionId: result.versionId })),
    rewrite: raw.rewrite ?? null, fix: raw.fix ?? null,
  };
}
function normalResult(raw: Partial<TestResult>): TestResult {
  return {
    ...raw, verdict: raw.verdict ?? "waiting", seconds: raw.seconds ?? null, files: raw.files ?? [], tokens: raw.tokens ?? null,
    citedFile: raw.citedFile ?? null, answer: raw.answer ?? null, at: raw.at ?? "", trace: raw.trace ?? null,
    status: raw.status ?? null, reason: raw.reason ?? "", fine: raw.fine ?? false,
    steps: raw.steps ?? null, reads: raw.reads ?? null, searches: raw.searches ?? null, readTokens: raw.readTokens ?? null,
    heavy: raw.heavy ?? null, model: raw.model ?? null, citedLine: raw.citedLine ?? null, points: raw.points ?? null, rev: raw.rev ?? 1,
  };
}

// The made-up project of the proofs, only in development and only with ?fixture=1.
const FIXTURE = import.meta.glob("../../../tests/e2e/fixtures/project-screen/screen.json", { import: "default" });
const wantsFixture = () => import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("fixture") === "1";

export function ProjectScreenView({ project, route, initial }: { project: string; route: ProjectRoute; initial?: ScreenData }) {
  // initial (the proofs draw with it) gets the same empty forms as an answer of the server.
  const [data, setData] = useState<ScreenData | null>(() => initial ? normalized(initial as Loose) : null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const loader = wantsFixture() ? Object.values(FIXTURE)[0] : undefined;
      const raw = loader ? await loader() as Loose : await workspace<Loose>("screen", { project });
      setData(normalized(raw));
      setError(null);
    } catch (failure) { setError(errorText(failure)); }
  }, [project]);
  useEffect(() => { if (!initial) void load(); }, [load, initial]);
  // While a job runs, the screen reads again every 4 seconds.
  const running = data?.job?.state === "running" || !!data?.check.running;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(timer);
  }, [running, load]);

  const place: Place = useMemo(() => {
    const { tab, open, sub, a, b, fix, intent, mark, v, full, part, session, goal } = route;
    return Object.fromEntries(Object.entries({ tab, open, sub, a, b, fix, intent, mark, v, full, part, session, goal }).filter(([, value]) => value !== undefined)) as Place;
  }, [route]);

  const api = useMemo<ScreenApi | null>(() => {
    if (!data) return null;
    const inHandbook = data.versions.changed ? null : data.versions.inHandbook;
    const viewed = place.v && data.versions.list.some((version) => version.id === place.v) ? place.v : inHandbook;
    const to = (next: Place): Route => ({ screen: "project", key: project, ...next, ...("v" in next ? {} : place.v ? { v: place.v } : {}) });
    const sessionHref = (id: string, message?: number) => routeHash({ screen: "project", key: project, view: "session", id, transcript: true, ...(message ? { message } : {}) });
    return {
      data, project, place, viewed, atHandbook: viewed === inHandbook,
      href: (next) => routeHash(to(next)),
      go: (next) => goRoute(to(next)),
      replace: (next) => redrawRoute(to(next)),
      act: async <T,>(action: string, body: Record<string, unknown> = {}) => {
        const answer = await workspace<T>(action, { project, ...body });
        if (action === "screen-auto" && typeof body.on === "boolean") {
          const on = body.on;
          setData(current => current?.key === data.key ? { ...current, auto: on, check: { ...current.check, on } } : current);
        } else await load();
        return answer;
      },
      read: <T,>(action: string, body: Record<string, unknown> = {}) => workspace<T>(action, { project, ...body }),
      reload: load,
      sessionHref,
      openSession: (id, message) => { window.location.hash = sessionHref(id, message); },
    };
  }, [data, place, project, load]);

  // A new tab starts at the top. An address that names a row brings that row into view.
  const where = `${place.tab ?? ""}/${place.sub ?? ""}/${place.open ?? ""}/${place.full ? "full" : ""}`;
  const shownWhere = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!api || shownWhere.current === where) return;
    const first = shownWhere.current === null;
    shownWhere.current = where;
    const frame = requestAnimationFrame(() => {
      const row = place.open && !place.full ? document.querySelector<HTMLElement>(`[data-open-id="${CSS.escape(place.open)}"]`) : null;
      if (row) row.scrollIntoView({ block: "center" });
      else if (!first) window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [api, where, place.open]);

  if (!api) return error
    ? <main className="page-main"><PageError actions={<button type="button" className="page-act" onClick={() => void load()}>Try again</button>}>{error}</PageError></main>
    : <PageLoading />;
  return <ScreenContext.Provider value={api}><Shell /></ScreenContext.Provider>;
}

function Shell() {
  const { data, place, href } = useScreen();
  // Problems, with the score, is the home of a project: an address with no tab shows it.
  const tab: ScreenTab = place.tab ?? "problems";
  const title = VIEW_NAMES[tab];
  const line = place.full ? null : lede(tab, data);
  return <main className="ps" data-project-screen={tab}>
    <div className="ps-top">
      <a className="ps-project" href={href({})}>{data.name}</a>
      <div className="ps-top-right"><VersionChip /><ScoreChip /></div>
    </div>
    <Cards />
    <h1 className="ps-title sr">{title}</h1>
    {line && <p className="ps-lede">{line}</p>}
    {tab === "problems" && data.latestQuiet && data.handbook && <p className="ps-latest-change">Latest session <a href={routeHash({ screen: "home", name: data.handbook, receipt: data.latestQuiet.id })}>{data.latestQuiet.title}</a> · Nothing added to the handbook.</p>}
    {tab === "problems" && data.latestChange && data.handbook && <p className="ps-latest-change">Latest handbook change <a href={routeHash({ screen: "home", name: data.handbook, change: data.latestChange.id })}>{data.latestChange.title}</a></p>}
    <View tab={tab} place={place} />
  </main>;
}

function View({ tab, place }: { tab: ScreenTab; place: Place }): ReactNode {
  if (tab === "intents") return <IntentsView />;
  if (tab === "problems") return <ProblemsView />;
  // A key for each test: the page of another test starts fresh (no "test removed" of the test before).
  if (tab === "tests") return place.full && place.open ? <TestPage key={place.open} id={place.open} /> : <TestsView />;
  if (tab === "versions") return <VersionsView />;
  if (tab === "lanes") return <LaneMapView />;
  if (tab === "sessions") return <SessionsView />;
  // The old Score tab is drawn no more: its address shows Problems, with the score on top.
  return <ProblemsView />;
}

function Cards() {
  const { data, place, href, viewed } = useScreen();
  const active = place.tab === "score" ? "problems" : place.tab ?? "problems";
  const facts: Record<string, string> = {
    intents: data.intents.status === "ok" ? String(data.intents.list.length) : "None yet",
    problems: String(data.problems.list.filter((row) => row.status === "open").length),
    tests: data.tests.list.length ? passFact(data, testedOf(data, viewed).id) : "None yet",
    versions: String(data.versions.list.length),
    map: data.map ? plural(data.map.files.length, "file") : data.check.folderAvailable === false ? "Current files unavailable" : "No map yet",
    sessions: String(data.sessions.you + data.sessions.agents),
  };
  return <nav className="ps-nav" aria-label="Parts of the project">
    {CARDS.map((card) => {
      const on = active === card.tab;
      return <a key={card.name} className="ps-nav-card" href={href(card.tab === "problems" ? {} : { tab: card.tab })} aria-current={on ? "page" : undefined} data-card={card.tab}>
        <span className="ps-nav-name"><Icon name={card.icon} />{card.name}</span>
        <span className="ps-nav-fact">{facts[card.icon]}</span>
      </a>;
    })}
  </nav>;
}

// True under 640 px, and it follows the window.
function useNarrow(): boolean {
  const query = "(max-width: 639px)";
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setNarrow(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return narrow;
}

// The newest first, by the time of the version.
const newestFirst = (list: Version[]) => list.slice().sort((a, b) => b.at.localeCompare(a.at));

// The version the person looks at, and a list to pick another one. Picking one sets v in the address.
function VersionChip() {
  const { data, place, viewed, atHandbook, go } = useScreen();
  const select = useRef<HTMLSelectElement>(null);
  const { list, inHandbook, changed } = data.versions;
  const saved = newestFirst(list).filter((version) => !version.draft);
  // On a phone the start "In the handbook: " (or "In the project: ") is left out: the green icon says it.
  const narrow = useNarrow();
  const inPlace = `In the ${placeName(data)}`;
  const here = (text: string) => narrow ? text.charAt(0).toUpperCase() + text.slice(1) : `${inPlace}: ${text}`;
  const options: Array<{ value: string; label: string }> = [];
  // The files in the handbook that differ from every saved version are the first choice, with no version id. The
  // Versions tab says since which version.
  if (data.versions.comparisonUnavailable || data.check.folderAvailable === false) options.push({ value: "", label: "Current files unavailable" });
  else if (changed) options.push({ value: "", label: saved[0] ? here("not saved yet") : inPlace });
  for (const version of newestFirst(list)) {
    options.push({ value: version.id, label: version.id === inHandbook && !changed ? here(version.name) : version.draft ? `Draft: ${version.name}` : version.name });
  }
  if (!options.length) options.push({ value: "", label: inPlace });
  const value = changed && atHandbook ? "" : viewed ?? "";
  const label = options.find((option) => option.value === value)?.label ?? options[0]!.label;
  // The select is as wide as its text, up to 300 px: the browser gives it the width of its longest option.
  useLayoutEffect(() => {
    const node = select.current;
    if (!node) return;
    const style = getComputedStyle(node);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) return;
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    node.style.width = `${Math.min(300, Math.ceil(context.measureText(label).width) + 22)}px`;
  }, [label]);
  return <label className={`ps-ver-chip${atHandbook ? "" : " away"}`}>
    <Icon name="versions" />
    <select ref={select} aria-label="The version you look at" value={value} disabled={options.length < 2}
      onChange={(event) => {
        const next = event.target.value;
        const handbook = next === "" || (!changed && next === inHandbook);
        // The page of one test stays on that test; in a list the opened row closes.
        go({ ...place, open: place.full ? place.open : undefined, v: handbook ? undefined : next });
      }}>
      {options.map((option) => <option key={option.value || "handbook"} value={option.value}>{option.label}</option>)}
    </select>
    <Icon name="chev" className="ps-chip-chev" />
  </label>;
}

// The score of the Problems view (problems.mjs), for the files in the handbook. Another version has no score: the
// score comes from sessions. It opens Problems, where the score is on top. Good from 75, Mixed from 50, else Poor.
export const scoreLevel = (value: number | null | undefined) => value == null ? "none" : value >= 75 ? "good" : value >= 50 ? "mixed" : "poor";
function ScoreChip() {
  const { data, atHandbook, href } = useScreen();
  const value = atHandbook ? data.problems.score?.value ?? null : null;
  return <a className="ps-score-chip" data-level={scoreLevel(value)} data-score={value ?? "none"} href={href({ tab: "problems" })} title="Your score: what the problems of your sessions cost. It opens Problems.">
    {value == null ? "No score yet" : <>Score <b>{value}</b></>}
  </a>;
}
