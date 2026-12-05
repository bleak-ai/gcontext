import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the shell around the pages of a project, for what the proof of the Context map can not hold: the top bar
// (the way back to the list of projects, the fade of the tabs on a phone), the list of projects, Review of a local
// handbook (the filter it opens on, the line under its title, the list with its days, its line on All, and the fold of the
// repeated sessions), the line of the dock where the person decides, the card of the sessions on the Agents page, the
// one form of dates, and the words file. It makes no model call and starts no server: static renders with vite
// ssrLoadModule and renderToStaticMarkup, and reads of the source where a page needs a server.
//
//   npm run e2e:shell-pages   writes tests/e2e/artifacts/shell-pages.md. Exit 0 only when every check passes.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-shell-pages-");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
const read = (path: string) => readFileSync(join(repo, path), "utf8");

let failed = 0;
const lines: string[] = ["# Proof of the shell of the pages of a project", "", "No model call, no server. Static renders of the top bar, the list of projects, Review of a local handbook, and reads of the source.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };

const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const kit = await vite.ssrLoadModule("/src/page-kit.tsx");
  const home = await vite.ssrLoadModule("/src/home.tsx");
  const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
  const screen = await vite.ssrLoadModule("/src/project-screen.tsx");
  const { parseRoute, routeHash } = await vite.ssrLoadModule("/src/common.tsx");
  const inspect = await vite.ssrLoadModule("/src/session-inspection.tsx");

  // ---------- one form of dates ----------
  const now = new Date("2026-12-01T23:00:00");
  const at = (text: string) => new Date(text).toISOString();
  check("One form of a time: today, 21:03 and 30 Nov, 09:05, with the year only when it is not this one", kit.reportTime(at("2026-12-01T21:03:00"), now) === "today, 21:03" && kit.reportTime(at("2026-11-30T09:05:00"), now) === "30 Nov, 09:05" && kit.reportTime(at("2025-01-02T03:04:00"), now) === "2 Jan 2025, 03:04");
  check("The day alone has the same form", kit.reportDay(at("2026-12-01T10:00:00"), now) === "today" && kit.reportDay(at("2026-11-30T10:00:00"), now) === "30 Nov" && kit.reportDay(at("2025-01-02T10:00:00"), now) === "2 Jan 2025" && kit.reportDay("x", now) === "");
  check("The changes of the first screen of a handbook use it", home.whenLabel(at("2026-12-01T22:18:00"), now) === "today, 22:18" && home.whenLabel(at("2025-01-02T03:04:00"), now) === "2 Jan 2025, 03:04" && home.whenLabel("x", now) === "");
  const last = { todo: 2, last: { time: at("2026-12-01T21:03:00"), who: "automatic" } }, older = { todo: 0, last: { time: at("2026-11-14T09:05:00"), who: "you" } };
  check("The line of a handbook on the list of a local viewer has the comma of every page, and gcontext serve keeps its own words", shell.homeLine(last, now, true) === "2 to do. Last change today, 21:03, automatic." && shell.homeLine(older, now, true) === "Nothing to do. Last change 14 Nov, 09:05."
    && shell.homeLine(last, now) === "2 to do. Last change today 21:03, automatic." && shell.homeLine(older, now) === "Nothing to do. Last change 14 Nov.", `${shell.homeLine(last, now, true)} | ${shell.homeLine(last, now)}`);
  const list = renderToStaticMarkup(h(shell.HomePage, { instances: [{ name: "local-tides-0123456789ab", traces: "/d/t", handbook: "/h/t", inputs: [], local: true, todo: 3, last: last.last }], dashboard: true, health: false, now }));
  check("A row of the list of projects says the sessions to review and the time in that form", list.includes(">3 sessions to review. Last change today, 21:03, automatic.<"), list.match(/data-home-line="">[^<]*/)?.[0]);

  // ---------- the top bar: the way back, and the fade of the tabs ----------
  const bar = renderToStaticMarkup(h(home.HomeTop, { name: "local-tides-0123456789ab", title: "tides", traces: "/d", running: false, dashboard: true, project: "tides-abc123", tab: "review", todo: 3 }));
  const plainBar = renderToStaticMarkup(h(home.HomeTop, { name: "tides", traces: "/d", running: false }));
  check("Every bar of a project with a handbook has Projects before the name, as a link to the list of projects", /<span class="home-where"><a class="home-crumb" href="#\/instances" data-projects="">Projects<\/a><span class="home-slash" aria-hidden="true">\/<\/span><a class="home-name" href="#\/project\/tides-abc123" title="local-tides-0123456789ab" data-project-name="">tides<\/a><\/span>/.test(bar) && plainBar.includes('data-projects="">Projects<'));
  const tabsOf = (markup: string) => [...markup.matchAll(/<a href="[^"]*"(?: aria-current="page")? data-(\w+)-link=""/g)].map((found) => found[1]).join(",");
  check("Projects is not one of the tabs: the tabs stay Project, Handbook, Rules, Review, Agents", tabsOf(bar) === "dashboard,handbook,rules,review,agents", tabsOf(bar));
  const calm = renderToStaticMarkup(h(home.HomeTop, { name: "tides", traces: "/d", running: false, todo: 0 }));
  check("With nothing to review the bar keeps Review and Agents in their place, with no count", tabsOf(calm) === "dashboard,handbook,rules,review,agents" && calm.includes('data-review-link="">Review</a>') && calm.includes('href="#/instance?instance=%2Fd&amp;mode=connection"') && !calm.includes("data-todo-count"), tabsOf(calm));
  const loading = renderToStaticMarkup(h(screen.ProjectScreen, { project: "tides-abc123", route: parseRoute("#/project/tides-abc123") }));
  check("While a project loads the bar has Projects, the name of the folder (never the raw key), and its five tabs", loading.includes('data-projects="">Projects<') && loading.includes('data-project-name="">tides</a>') && !loading.includes(">tides-abc123<") && tabsOf(loading) === "dashboard,handbook,rules,review,agents", tabsOf(loading));

  // ---------- the bar of a project with no handbook: five tabs, always ----------
  // The ways it can fail, written before the code: a tab shows only when the bar knows the handbook (the old rule), so
  // a project with no handbook, a page that loads, or the page of a handbook that looks for its project has fewer tabs;
  // a tab of the handbook leads nowhere when there is no handbook; the page of that tab is empty or invents a command;
  // the address of that page does not come back from routeHash; the real tab does not open when there is a handbook.
  const five = "dashboard,handbook,rules,review,agents";
  const bare = { name: "faithmap", handbook: null };
  const noneBar = renderToStaticMarkup(h(screen.ProjectBar, { project: "faithmap-0a1b2c", health: bare }));
  check("A project with no handbook has the five tabs, in the same order", tabsOf(noneBar) === five, tabsOf(noneBar));
  const hrefOf = (markup: string, tab: string) => new RegExp(`<a href="([^"]*)"(?: aria-current="page")? data-${tab}-link=""`).exec(markup)?.[1];
  check("Its tabs of the handbook lead to the pages of the project that say there is no handbook", ["handbook", "rules", "review", "agents"].every((tab) => hrefOf(noneBar, tab) === `#/project/faithmap-0a1b2c/${tab}`), ["handbook", "rules", "review", "agents"].map((tab) => hrefOf(noneBar, tab)).join(" "));
  check("The addresses of those pages come back from routeHash, and mark their tab", ["handbook", "rules", "review", "agents"].every((tab) => routeHash(parseRoute(`#/project/faithmap-0a1b2c/${tab}`)) === `#/project/faithmap-0a1b2c/${tab}` && parseRoute(`#/project/faithmap-0a1b2c/${tab}`).view === tab));
  const ruled = renderToStaticMarkup(h(screen.ProjectBar, { project: "faithmap-0a1b2c", health: bare, view: "rules" }));
  check("On the Rules page of a project with no handbook the bar has the five tabs and marks Rules", tabsOf(ruled) === five && /aria-current="page" data-rules-link=""/.test(ruled), tabsOf(ruled));
  const withBook = renderToStaticMarkup(h(screen.ProjectBar, { project: "tides-abc123", health: { name: "tides", handbook: "local-tides-0123456789ab" } }));
  check("A project with a handbook has the same five tabs, and they lead to the handbook pages", tabsOf(withBook) === five && hrefOf(withBook, "rules") === "#/home/local-tides-0123456789ab/rules" && hrefOf(withBook, "agents") === "#/instance?instance=local-tides-0123456789ab&amp;mode=connection", `${hrefOf(withBook, "rules")} ${hrefOf(withBook, "agents")}`);
  const loadingRules = renderToStaticMarkup(h(screen.ProjectScreen, { project: "faithmap-0a1b2c", route: parseRoute("#/project/faithmap-0a1b2c/rules") }));
  check("While the Rules page of a project loads, the bar already has the five tabs and the page waits", tabsOf(loadingRules) === five && loadingRules.includes("<h1>Rules</h1>") && loadingRules.includes('aria-label="Loading"') && !loadingRules.includes("data-no-handbook"), tabsOf(loadingRules));
  const lookup = renderToStaticMarkup(h(screen.HandbookDashboard, { name: "local-tides-0123456789ab" }));
  check("The page of a handbook that looks for its project has the five tabs too, not the brand only", tabsOf(lookup) === five, tabsOf(lookup));
  const setup = /^## setup\n(.+)$/m.exec(read("viewer/src/agent-lines.md"))?.[1] ?? "";
  const plain = ["handbook", "rules", "review", "agents"].map((view) => renderToStaticMarkup(h(screen.HandbookPart, { view, health: bare })));
  check("Each tab of a project with no handbook opens one plain page: it says so, and gives the sentence of the README to set one up", setup.length > 0 && read("README.md").includes(setup) && plain.every((page, at) => page.includes("data-no-handbook") && page.includes(`<h1>${["Handbook", "Rules", "Review", "Agents"][at]}</h1>`) && page.includes("This project has no handbook yet.") && page.includes(setup.replace(/&/g, "&amp;"))), setup);
  check("No text of the bar or of that page has an en dash or an em dash", ![noneBar, ruled, loadingRules, lookup, ...plain].some((markup) => /[\u2013\u2014]/.test(markup)));
  const id = "98000001-0000-0000-0000-000000000000";
  const hash = "#/project/tides-abc123/session/" + id + "?transcript=1&read=" + "a".repeat(64);
  const map = "#/project/tides-abc123/map?session=" + id + "&files=1&version=v1&file=docs%2Fstart.md";
  check("The focused transcript and saved map routes reopen from the gcontext address", [hash, map].every((link) => routeHash(parseRoute(link)) === link));
  check("The older registered dashboard address remains a valid bookmark", routeHash(parseRoute("#/home/local-tides/dashboard")) === "#/home/local-tides/dashboard");
  const projectSource = read("viewer/src/project-screen.tsx"), barSource = read("viewer/src/home.tsx");
  check("The bar of a project with no handbook is the same bar: Projects before its name, and the fade of its tabs", /<HomeTop /.test(projectSource) && /<span className="home-where"><ProjectsLink \/><a className="home-name"/.test(barSource) && /data-more-right=\{edges\.right/.test(barSource));
  const css = read("viewer/src/inspection.css");
  check("On a phone the tabs fade at each side that has more tabs, from the first view on: the page marks the sides, so no browser needs a scroll timeline", /\.home-top nav\[data-more-right\] \{ --fade-right: \d+px; \}/.test(css) && /\.home-top nav\[data-more-left\] \{ --fade-left: \d+px; \}/.test(css) && !/animation-timeline/.test(css) && /export function useTabEdges/.test(read("viewer/src/home.tsx")) && /data-more-right=\{edges\.right/.test(read("viewer/src/home.tsx")));
  check("At 400 wide the name of the project can shorten, and Projects keeps its place", /\.home-where \{ flex: 0 1 auto; padding-left: 12px; \}/.test(css) && /\.home-crumb \{ flex: none;/.test(css));

  // ---------- the list of projects, and a page of a project that did not open ----------
  const simple = await vite.ssrLoadModule("/src/simple.tsx");
  const catalog = (instances: object[]) => ({ adapters: [], provider: "", home: "/h", dashboard: true, instances });
  const project = { key: "tides-abc123", name: "tides", path: "~/code/tides", handbook: "local-tides-0123456789ab", score: 68, label: "mixed", toFix: 7, sample: "", at: null };
  const handbook = (name: string, todo: number) => ({ name, traces: `/d/${name}`, handbook: `/h/code/${name}/handbook`, inputs: [], local: true, todo });
  const listed = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [project, { ...project, key: "calm-abc123", name: "calm", handbook: null, toFix: 0, score: 90 }], catalog: catalog([handbook("local-tides-0123456789ab", 0), handbook("local-fresh-0123456789ab", 2)]) } }));
  check("The list of projects has the look of the project screen: the title, the lede, and one card list", /<main class="ps s-list"><h1 class="ps-title">Your projects<\/h1><p class="ps-lede">/.test(listed) && (listed.match(/class="ps-card-list s-rows"/g) ?? []).length === 1);
  check("A project row says its score and its problems, or No problem", (listed.match(/data-project-row="/g) ?? []).length === 2 && listed.includes("Score <b>68</b>") && listed.includes(">7 problems<") && listed.includes(">No problem<") && !/to fix|Mixed/.test(listed));
  check("A handbook that no project row names has its own row: its folder name, No score yet, the sessions to review, and it opens the first screen of the handbook", (listed.match(/data-handbook-row="/g) ?? []).length === 1 && /data-handbook-row="local-fresh-0123456789ab"><span class="s-row-name"><span class="ps-row-title">fresh<\/span><small>~\/code\/local-fresh-0123456789ab\/handbook<\/small>/.test(listed) && listed.includes(">No score yet<") && listed.includes(">2 sessions to review<")
    && JSON.stringify(simple.listRows([], [handbook("local-fresh-0123456789ab", 0)])[0].open) === '{"screen":"home","name":"local-fresh-0123456789ab"}');
  const none = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [], catalog: catalog([]) } }));
  check("An empty list gives the real setup sentence with Copy for your agent", none.includes("No project yet. To add one, give this sentence to your agent in the folder of the project.") && none.includes(`<code>${kit.agentLine("setup")}</code>`) && none.includes(">Copy for your agent<") && !none.includes("Set up gcontext for this project"));
  const serveList = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [], catalog: { ...catalog([handbook("tides", 1)]), dashboard: undefined } } }));
  check("gcontext serve has no projects: its first page is the list of handbooks", !serveList.includes("Your projects") && !serveList.includes("s-list"), serveList.slice(0, 200));
  const noFolder = renderToStaticMarkup(h(screen.OpenError, { error: "This handbook has no project folder on this machine.", retry: () => {}, handbook: "local-tides-0123456789ab" }));
  const noProject = renderToStaticMarkup(h(screen.OpenError, { error: "No report of this project.", retry: () => {} }));
  check("A page of a project that did not open offers what can help: the Handbook for a handbook with no project folder, and no Try again where a new try can not help", noFolder.includes('href="#/home/local-tides-0123456789ab"') && noFolder.includes(">All projects<") && !noFolder.includes("Try again") && !noProject.includes("Try again") && renderToStaticMarkup(h(screen.OpenError, { error: "The local tool did not answer.", retry: () => {} })).includes("Try again"));
  check("The page error of a project has a frame and a title", /<main className="page-main"><h1>Project<\/h1><OpenError error=\{error\} retry=\{load\} handbook=\{name\} \/><\/main>/.test(projectSource));
  check("The copy button of the path of a handbook says what it copies", /\{copied \? "Copied" : "Copy path"\}/.test(barSource));

  // ---------- Review of a local handbook ----------
  const row = (name: string, title: string, time: string, state: string, more: object = {}) => ({ input: "i", path: `/inbox/${name}.json`, name, time: at(time), title, status: state === "failed" ? "failed" : "new", state: state === "open" ? "open" : "done", localSession: { state }, parts: 4, ...more });
  const rows = [
    row("a", "Fix the login", "2026-12-01T10:05:00", "open"),
    row("b", "Work as the implementer", "2026-11-30T11:36:00", "open"),
    row("c", "Work as the implementer", "2026-11-30T11:35:00", "open"),
    row("d", "Work as the implementer", "2026-11-30T11:34:00", "open"),
    row("e", "Work as the implementer", "2026-11-30T11:33:00", "failed"),
    row("f", "Session of 29 Nov, 20:12", "2026-11-29T19:12:00", "failed"),
  ];
  check("Review opens on To do while a session is to do, on All when none is, and keeps the choice of the person", shell.reviewFilter(null, undefined) === "todo" && shell.reviewFilter(null, rows) === "todo" && shell.reviewFilter(null, rows.slice(0, 4)) === "all" && shell.reviewFilter("all", rows) === "all" && shell.reviewFilter("todo", rows.slice(0, 4)) === "todo");
  check("With no session in the address, Review selects the first session to do, else the newest on a local handbook", shell.firstSession(rows, true)?.name === "e" && shell.firstSession(rows.slice(0, 4), true)?.name === "a" && shell.firstSession(rows.slice(0, 4), false) === undefined);
  check("The line under the title says what to do with the words of the dock", shell.reviewLine(3) === "3 sessions were not added to the handbook. Open one, then choose Capture or Discard." && shell.reviewLine(1) === "1 session was not added to the handbook. Open it, then choose Capture or Discard." && shell.reviewLine(0) === "Nothing to do: gcontext captured each session that ended.");
  check("Review uses these: the filter, the first session, and the line", /const filter = reviewFilter\(chosen, rows\.data\)/.test(read("viewer/src/inspection-workspace.tsx")) && /firstSession\(rows\.data \?\? \[\], !!instance\.local\)/.test(read("viewer/src/inspection-workspace.tsx")) && /data-review-todo="">\{reviewLine\(todo\)\}/.test(read("viewer/src/inspection-workspace.tsx")));
  const props = (more: object) => ({ rows, total: rows.length, todo: 2, filter: "all", onFilter: () => {}, query: "", onQuery: () => {}, maps: [], route: { screen: "instance", instance: "/d/traces" }, open: () => {}, loading: false, error: null, retry: () => {}, ...more });
  const all = renderToStaticMarkup(h(shell.SessionList, props({ local: true })));
  const heads = [...all.matchAll(/<section><h2>([^<]+)<\/h2>/g)].map((found) => found[1]);
  const dayOf = (time: string) => { const day = kit.reportDay(at(time)); return day.charAt(0).toUpperCase() + day.slice(1); };
  check("The days of a local list have the form of every page: no year this year", heads.join("|") === [dayOf("2026-12-01T10:05:00"), dayOf("2026-11-30T11:36:00"), dayOf("2026-11-29T19:12:00")].join("|") && !heads.some((head) => /\d{4}/.test(head ?? "")), heads.join("|"));
  check("A local row has the time in 24 hours", all.includes("<time>10:05<"));
  check("All says in one calm line what the list holds", all.includes('data-list-says="">6 sessions that your agents sent from this project, also the 4 that have not ended yet.<'), all.match(/data-list-says="">[^<]*/)?.[0]);
  const fold = /data-session-fold="(\d+)"/.exec(all)?.[1];
  check("The sessions that start with the same message as three or more others fold at the end, closed, with one line that says why", fold === "3" && all.includes(">Show 3 sessions that start with the same message<") && all.includes("An agent that starts other agents sends them the same first message each time.") && !all.includes('aria-label="Work as the implementer, Not ended yet"'), fold);
  check("A session to do never folds, nor the session that is open on the page", all.includes('data-todo="" data-status="Not captured"') && (all.match(/aria-label="Work as the implementer, Not captured"/g) ?? []).length === 1
    && /data-session-fold="2"/.test(renderToStaticMarkup(h(shell.SessionList, props({ local: true, route: { screen: "instance", instance: "/d/traces", session: "b" } })))));
  const todoList = renderToStaticMarkup(h(shell.SessionList, props({ local: true, filter: "todo", rows: shell.shownSessions(rows, "todo", "", () => false) })));
  check("To do has no fold and no line: only the sessions to do", !todoList.includes("data-session-fold") && !todoList.includes("data-list-says") && (todoList.match(/class="session-item"/g) ?? []).length === 2);
  const served = renderToStaticMarkup(h(shell.SessionList, props({})));
  const servedDay = new Date(at("2026-11-30T11:36:00")).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
  check("gcontext serve keeps its list: its own days, no line, and no fold", served.includes(`<section><h2>${servedDay}</h2>`) && !served.includes("data-list-says") && !served.includes("data-session-fold") && (served.match(/class="session-item"/g) ?? []).length === rows.length, servedDay);

  // ---------- where the person decides on a session ----------
  const source = read("viewer/src/session-inspection.tsx");
  check("The dock of a local handbook says in one line what Capture and Discard do, in the words of the product", inspect.DECIDE === "Capture reads this session and uses your handbook rules to propose changes for review. Discard leaves the session out." && /const explain = instance\.local && !note && !decided && !autoFailed && !gate \?/.test(source) && /\{noteSpan\}\{explain\}/.test(source));
  check("The line explains the actions without naming model calls or prices", !/model|call|\$|price|cost/i.test(inspect.DECIDE));

  // ---------- the card of the sessions on the Agents page ----------
  const agents = read("viewer/src/connection-page.tsx");
  check("Sessions on this Mac says where the sessions are, with the folder in mono, and its time has a label", agents.includes("gcontext saves each session of your agents in this project in its own folder on this Mac, not in your project. Each one shows in Review.") && /<p className="conn-inbox" data-inbox=""><code>\{short\(inbox\)\}<\/code><\/p>/.test(agents) && /<span data-newest="">Newest session <Seen/.test(agents) && /inbox=\{instance\.local \? instance\.inputs\.find\(input => input\.adapter\.startsWith\("package"\)\)\?\.location : undefined\}/.test(read("viewer/src/inspection-workspace.tsx")));

  // ---------- no tool name where it explains nothing ----------
  const mine = ["context-pages.tsx", "inspection-workspace.tsx", "home.tsx", "project-screen.tsx", "connection-page.tsx", "session-inspection.tsx"].map((file) => read(`viewer/src/${file}`).split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n"));
  check("The pages of this proof name no other tool in a sentence", mine.every((text) => !/>[^<{]*\b(show-context|context-health)\b/.test(text) && !/"[^"]*\bOpen in show-context\b/.test(text)));

  // ---------- the words file ----------
  const words = read("docs/product/words/now/dashboard.md");
  const needed = ["N sessions to review", "for your files now", "left out", "no longer fit", "Newer than the report", "Waits for an analysis", "Heavy", "main agent", "Loaded at the start", "Tested versions", "test questions", "Not ended yet", "follow-up calls", "steps", "lost file", "times", "Poor", "Projects", "Your files changed after this report", "No longer in your files", "The file is there now", "Names that wait for Bernat"];
  const missing = needed.filter((word) => !words.includes(word));
  check("The words file holds the words of the pages, and the names that wait for Bernat", !missing.length && !words.includes("Review: N to do") && !/[\u2013\u2014]/.test(words), missing.join(", "));
} finally { await vite.close(); }

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/shell-pages.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/shell-pages.md`);
await exitTempRun(failed ? 1 : 0);
