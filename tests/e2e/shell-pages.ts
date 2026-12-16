import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the shell around the pages of a project, for what the proof of the Context map can not hold: the shell
// of app-shell.tsx (the sidebar with its items, counts and switch, the path bar, the drawer under 1024 px), the list of projects, Review of a local
// handbook (the filter it opens on, the line under its title, the list with its days, its line on All, and the fold of the
// repeated sessions), the line of the dock where the person decides, the card of the sessions on the Agents page, the
// one form of dates, and the words file. It makes no model call and starts no server: static renders with vite
// ssrLoadModule and renderToStaticMarkup, and reads of the source where a page needs a server.
//
//   npm run e2e:shell-pages   writes tests/e2e/artifacts/shell-pages.md. Exit 0 only when every check passes.
// A report for a dot-prefixed project can disappear from the list even when its project address works.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-shell-pages-");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
const read = (path: string) => readFileSync(join(repo, path), "utf8");

let failed = 0;
const lines: string[] = ["# Proof of the shell of the pages of a project", "", "No model call, no server. Static renders of the shell (the sidebar and the path bar), the list of projects, Review of a local handbook, and reads of the source.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };

const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const kit = await vite.ssrLoadModule("/src/page-kit.tsx");
  const appShell = await vite.ssrLoadModule("/src/app-shell.tsx");
  const home = await vite.ssrLoadModule("/src/home.tsx");
  const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
  const screen = await vite.ssrLoadModule("/src/project-screen.tsx");
  const { parseRoute, routeHash } = await vite.ssrLoadModule("/src/common.tsx");
  const inspect = await vite.ssrLoadModule("/src/session-inspection.tsx");

  const historyList = (activity: Record<string, unknown>) => renderToStaticMarkup(h(home.ChangeList, {
    view: { changes: [], quiet: [], waits: 0, traces: "/d/t", ...activity },
  }));
  const packageList = historyList({ reader: "package" });
  check("The empty package handbook leads from a finished package to Sessions", packageList.includes("Send a finished session package") && packageList.includes('href="#/instance?instance=%2Fd%2Ft">Sessions</a>'));
  check("The first project session instruction follows capture setup and activity",
    historyList({ projectPhase: "off" }).includes("<code>gcontext on</code>") && historyList({ projectPhase: "active" }).includes("Claude Code or Codex")
    && ["organizing", "connecting"].every(projectPhase => historyList({ projectPhase }).includes("Finish setting up gcontext")));
  check("A queued first session shows where to find its result", historyList({ projectPhase: "active", sessionQueued: true }).includes("waiting to be read"));
  const retrying = historyList({ projectPhase: "active", retryReason: "gcontext could not find the session record." });
  check("A first session awaiting retry shows its cause and next step", retrying.includes("gcontext could not find the session record. gcontext will try again automatically.") && !retrying.includes("Finish a Claude Code"));
  const reading = historyList({ projectPhase: "active", running: true });
  check("During the first capture Changes explains where the result will appear", reading.includes("Its result will appear here") && !reading.includes("Finish a Claude Code"));
  const quietHistory = historyList({ quiet: [{ after: "", sessions: 1 }] });
  const quietResult = { receipt: "abc00003", title: "Read drafts", time: "2026-12-01T10:00:00Z" };
  const quietWithResult = historyList({ name: "drafts", quiet: [{ after: "", sessions: 1, results: [quietResult] }] });
  check("A session that added nothing opens its saved result from Changes", quietWithResult.includes('href="#/home/drafts?receipt=abc00003">Read drafts')
    && quietWithResult.includes("1 session, nothing new to keep") && !quietHistory.includes("href="));
  const pendingHistory = historyList({ waits: 1 });
  check("Only a handbook without session outcomes or pending reviews shows the first-session instruction",
    historyList({}).includes("data-home-empty") && quietHistory.includes("1 session, nothing new to keep")
    && !quietHistory.includes("data-home-empty") && pendingHistory.includes("data-home-waits") && !pendingHistory.includes("data-home-empty"));

  const handbookMode = await vite.ssrLoadModule("/src/handbook-mode.tsx");
  const historyAddress = routeHash({ screen: "instance", instance: "/fixtures/tides", mode: "handbook",
    display: "tree", file: "review notes.md", changes: true });
  const returned = parseRoute(historyAddress);
  const reopened = renderToStaticMarkup(h(handbookMode.HandbookMode, { ...returned,
    traces: returned.instance, instance: { name: "tides", handbook: "/fixtures/book" }, round: 0 }));
  check("Returning to standalone Changes restores the dialog, file and display from its address",
    returned.changes === true && returned.display === "tree" && returned.file === "review notes.md"
    && /aria-expanded="true" data-changes-open/.test(reopened));

  check("Returning to Changes keeps each selected kind and ignores unknown or closed-dialog filters",
    ["you", "automatic", "direct", "asked"].every(changeFilter => {
      const restored = parseRoute(routeHash({ ...returned, changeFilter }));
      return restored.changes && restored.changeFilter === changeFilter && restored.file === returned.file
        && restored.display === returned.display;
    }) && !returned.changeFilter && !parseRoute(historyAddress + "&kind=older").changeFilter
    && !parseRoute("#/instance?instance=tides&mode=handbook&kind=asked").changes);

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

  // ---------- the shell: the sidebar and the path bar ----------
  const bar = renderToStaticMarkup(h(appShell.ProjectShell, { name: "local-tides-0123456789ab", title: "tides", traces: "/d", running: false, dashboard: true, project: "tides-abc123", current: "review", page: "Review", todo: 3 }));
  const plainBar = renderToStaticMarkup(h(appShell.ProjectShell, { name: "tides", traces: "/d", running: false, current: "files", page: "Files" }));
  const missingChangeBar = renderToStaticMarkup(h(appShell.ProjectShell, { name: "tides", running: false, dashboard: true, current: "files", page: "Handbook changes" }));
  check("A handbook name without a project key opens its home while Home and Problems keep its lookup",
    missingChangeBar.includes('class="path-project" href="#/home/tides"') && missingChangeBar.includes('href="#/home/tides/dashboard" data-home-link') && missingChangeBar.includes('href="#/home/tides/dashboard" data-dashboard-link'));
  check("Review opens the handbook by name while its change details are unavailable", missingChangeBar.includes('href="#/instance?instance=tides" data-review-link=""'));
  check("Every page of a project has the brand gcontext at the top of the sidebar as the way to the list of projects, and the path bar project / page",
    /<a class="side-brand" href="#\/instances" data-projects="">gcontext<\/a>/.test(bar) && /<nav class="path-crumbs" aria-label="Where you are"><a class="path-project" href="#\/project\/tides-abc123" title="local-tides-0123456789ab" data-project-name="">tides<\/a><span class="path-slash" aria-hidden="true">\/<\/span><span class="path-page" aria-current="page">Review<\/span><\/nav>/.test(bar) && plainBar.includes('data-projects="">gcontext<'));
  const tabsOf = (markup: string) => [...markup.matchAll(/<a href="[^"]*"(?: aria-current="page")? data-(\w+)-link=""/g)].map((found) => found[1]).join(",");
  // All the items of a project: Home under Overview, then Review, Problems (data-dashboard-link), Relearning, Tests, then
  // Files (data-handbook-link), Versions, Rules, Agents. With no project key yet the shell has the items of the handbook only.
  const allItems = "home,review,dashboard,relearning,tests,handbook,versions,rules,agents", book = "home,review,dashboard,handbook,rules,agents";
  check("The sidebar has Home under Overview, Review, Problems, Relearning, Tests under Work, then Files, Versions, Rules, Agents under Handbook, in this order", tabsOf(bar) === allItems
    && /<h2 class="side-label">Overview<\/h2><a href="#\/project\/tides-abc123" data-home-link=""/.test(bar) && bar.includes('href="#/project/tides-abc123/problems" data-dashboard-link=""')
    && /<h2 class="side-label">Work<\/h2><a href="[^"]*" aria-current="page" data-review-link=""/.test(bar) && /data-tests-link=""[^]*?<h2 class="side-label">Handbook<\/h2><a href="[^"]*" data-handbook-link=""/.test(bar)
    && !/>(Settings|Sessions|Advanced|Intents)</.test(bar), tabsOf(bar));
  check("Review has the To do count of the home row", /aria-current="page" data-review-link="" class="side-item"><span>Review<\/span><span class="side-count" data-todo-count=""><span class="visually-hidden">, <\/span>3<span class="visually-hidden"> to do<\/span><\/span><\/a>/.test(bar));
  const calm = renderToStaticMarkup(h(appShell.ProjectShell, { name: "tides", traces: "/d", running: false, todo: 0, current: "files", page: "Files" }));
  check("With nothing to review the sidebar keeps Review and Agents in their place, with no count; with no project key it has no Relearning, Tests or Versions", tabsOf(calm) === book && calm.includes('data-review-link="" class="side-item"><span>Review</span></a>') && calm.includes('href="#/instance?instance=%2Fd&amp;mode=connection"') && !calm.includes("data-todo-count"), tabsOf(calm));
  const loading = renderToStaticMarkup(h(screen.ProjectScreen, { project: "tides-abc123", route: parseRoute("#/project/tides-abc123") }));
  check("While a project loads the shell has the brand, the name of the folder (never the raw key), all its items, and Home marked", loading.includes('data-projects="">gcontext<') && loading.includes('data-project-name="">tides</a>') && !loading.includes(">tides-abc123<") && tabsOf(loading) === allItems && /aria-current="page" data-home-link=""/.test(loading) && loading.includes('<span class="path-page" aria-current="page">Home</span>'), tabsOf(loading));
  const loadingProblems = renderToStaticMarkup(h(screen.ProjectScreen, { project: "tides-abc123", route: parseRoute("#/project/tides-abc123/problems") }));
  check("While the Problems page loads, Problems is marked and the path bar says Problems", tabsOf(loadingProblems) === allItems && /aria-current="page" data-dashboard-link=""/.test(loadingProblems) && loadingProblems.includes('<span class="path-page" aria-current="page">Problems</span>'), tabsOf(loadingProblems));
  // The counts of the sidebar: only what the shell already knows. The ways it can fail: a count from no source (a number
  // on Tests with no loaded screen), the cheap list winning over the loaded screen, the switch with no known state, a call
  // of the slow screen action to fill the sidebar.
  const countsOf = (markup: string) => [...markup.matchAll(/data-(\w+)-link="" class="side-item"><span>[^<]+<\/span>(?:<span class="side-count"(?: data-todo-count="")?><span class="visually-hidden">, <\/span>(\d+))?/g)].map((found) => `${found[1]}=${found[2] ?? "-"}`).join(" ");
  const shellProps = { name: "local-tides-0123456789ab", title: "tides", traces: "/d", dashboard: true, project: "tides-abc123", current: "tests", page: "Tests", todo: 0 };
  const listRow = { key: "tides-abc123", name: "tides", path: "~/code/tides", handbook: "local-tides-0123456789ab", score: 68, label: "mixed", toFix: 4, sample: "", at: null };
  appShell.seedShell(null);
  const bare0 = renderToStaticMarkup(h(appShell.ProjectShell, shellProps));
  appShell.seedShell([listRow, { ...listRow, key: "calm-abc123", name: "calm", handbook: null }]);
  const cheap = renderToStaticMarkup(h(appShell.ProjectShell, shellProps));
  appShell.seedShell([listRow], [[{ project: "tides-abc123" }, { problems: 7, relearning: 2, tests: 3, versions: 2, auto: true }], [{ name: "local-tides-0123456789ab" }, { files: 20 }]]);
  const loaded = renderToStaticMarkup(h(appShell.ProjectShell, shellProps));
  appShell.seedShell([listRow], [[{ project: "tides-abc123" }, { auto: false }]]);
  const off = renderToStaticMarkup(h(appShell.ProjectShell, shellProps));
  // The Problems count follows an action on a problem at once (Review, Problems), with no read of the screen: the open
  // count of the last screen wins over toFix, Apply and Not a problem take one off, Undo and Put back give it back, an
  // action that is no problem action changes nothing, a count never goes under 0, and a project with no count stays so.
  const counted = () => /data-dashboard-link="" class="side-item"><span>Problems<\/span>(?:<span class="side-count"><span class="visually-hidden">, <\/span>(\d+))?/.exec(renderToStaticMarkup(h(appShell.ProjectShell, shellProps)))?.[1] ?? "-";
  appShell.seedShell([{ ...listRow, open: 2 }]);
  const steps = [counted()];
  for (const [action, body] of [["screen-problem-apply", {}], ["screen-check", {}], ["screen-dismiss", {}], ["screen-dismiss", {}], ["screen-problem-undo", {}], ["screen-dismiss", { undo: true }]] as Array<[string, Record<string, unknown>]>) { appShell.problemActed("tides-abc123", action, body); steps.push(counted()); }
  appShell.seedShell(null); appShell.problemActed("tides-abc123", "screen-problem-apply");
  const unknown = counted();
  appShell.seedShell(null);
  check("The Problems count follows Apply, Undo, Not a problem and Put back at once, with no read of the screen, and never goes under 0", steps.join(" ") === "2 1 1 0 0 1 2" && unknown === "-", steps.join(" ") + " " + unknown);
  check("With nothing known the sidebar has no count and no switch", countsOf(bare0) === "home=- review=- dashboard=- relearning=- tests=- handbook=- versions=- rules=- agents=-" && !bare0.includes("data-side-auto"), countsOf(bare0));
  check("The cheap list of projects gives the Problems count and fills the project switcher, with All projects last", countsOf(cheap) === "home=- review=- dashboard=4 relearning=- tests=- handbook=- versions=- rules=- agents=-"
    && /<select data-project-switch=""><option value="tides-abc123" selected="">tides<\/option><option value="calm-abc123">calm<\/option><option value="\*">All projects<\/option><\/select>/.test(cheap), countsOf(cheap));
  check("The counts a page loaded win, and the switch shows Automatic checks: On or Off", countsOf(loaded) === "home=- review=- dashboard=7 relearning=2 tests=3 handbook=20 versions=2 rules=- agents=-"
    && /data-side-auto="on"><span>Automatic checks: <b>On<\/b><\/span><button type="button" role="switch" aria-checked="true" aria-label="Automatic checks"/.test(loaded)
    && /data-side-auto="off"><span>Automatic checks: <b>Off<\/b><\/span><button type="button" role="switch" aria-checked="false"/.test(off), countsOf(loaded));
  const shellSource = read("viewer/src/app-shell.tsx"), screenSource = read("viewer/src/screen/index.tsx");
  check("The shell never calls the slow screen action: it reads screen-projects, and the switch calls screen-auto; the project screen tells it its counts",
    !/workspace(?:<[^>]*>)?\("screen"/.test(shellSource) && /workspace<\{ projects: ProjectRow\[\] \}>\("screen-projects"\)/.test(shellSource) && /workspace\("screen-auto", \{ project, on: !on \}\)/.test(shellSource)
    && /rememberFacts\(\{ project, name: data\.handbook \}/.test(screenSource));

  // ---------- the shell of a project with no handbook: all its items, always ----------
  // The ways it can fail, written before the code: an item shows only when the shell knows the handbook (the old rule), so
  // a project with no handbook, a page that loads, or the page of a handbook that looks for its project has fewer items;
  // an item of the handbook leads nowhere when there is no handbook; the page of that item is empty or invents a command;
  // the address of that page does not come back from routeHash; the real page does not open when there is a handbook.
  const five = allItems;
  const bare = { name: "faithmap", handbook: null };
  const noneBar = renderToStaticMarkup(h(screen.ProjectBar, { project: "faithmap-0a1b2c", health: bare }));
  check("A project with no handbook has all the items, in the same order", tabsOf(noneBar) === five, tabsOf(noneBar));
  const hrefOf = (markup: string, tab: string) => new RegExp(`<a href="([^"]*)"(?: aria-current="page")? data-${tab}-link=""`).exec(markup)?.[1];
  check("Its items of the handbook lead to the pages of the project that say there is no handbook", ["handbook", "rules", "review", "agents"].every((tab) => hrefOf(noneBar, tab) === `#/project/faithmap-0a1b2c/${tab}`), ["handbook", "rules", "review", "agents"].map((tab) => hrefOf(noneBar, tab)).join(" "));
  check("The addresses of those pages come back from routeHash, and mark their tab", ["handbook", "rules", "review", "agents"].every((tab) => routeHash(parseRoute(`#/project/faithmap-0a1b2c/${tab}`)) === `#/project/faithmap-0a1b2c/${tab}` && parseRoute(`#/project/faithmap-0a1b2c/${tab}`).view === tab));
  for (const name of ["local-tides-0123456789ab", "local-harbor-fedcba987654"]) {
    const handbook = renderToStaticMarkup(h(home.HomeScreen, { name }));
    const rules = parseRoute(hrefOf(handbook, "rules")!);
    const firstVisit = renderToStaticMarkup(h(home.HomeScreen, { name: rules.name, tab: rules.tab }));
    const agents = parseRoute(hrefOf(firstVisit, "agents")!.replaceAll("&amp;", "&"));
    check("Opening Agents while Rules loads reaches the connection page of " + name, rules.tab === "rules" && agents.mode === "connection" && agents.instance === name);
  }
  process.env.GCONTEXT_HANDBOOKS_DIR = join(run, "handbooks");
  const { createHandbook } = await import("../../viewer/server/create.js");
  const { rulesView, saveRules, CHANGED_ELSEWHERE } = await import("../../viewer/server/rules.js");
  const { handbookStart } = await import("../../viewer/server/start.js");
  const { pageTitle } = await vite.ssrLoadModule("/src/app.tsx");
  const rulePage = await vite.ssrLoadModule("/src/rules-page.tsx");
  const { TooltipProvider } = await vite.ssrLoadModule("/src/components/ui/tooltip.tsx");
  for (const start of ["empty", "coding"]) {
    const name = "rules-" + start;
    const instance = createHandbook({ name, start, clients: ["claude-code"] });
    const barFor = (mode: string, dashboard = false) => renderToStaticMarkup(h(shell.HandbookTopBar, {
      mode, instance, catalog: { dashboard, instances: [instance] }, settings: {}, todo: null,
    }));
    const follow = (markup: string, label: string) => parseRoute(new RegExp('href="([^"]+)">' + label + '</a>').exec(markup)![1]!.replaceAll("&amp;", "&"));
    const bar = barFor("handbook");
    check("Server tab titles identify the handbook and the selected page for " + name,
      ["Sessions", "Handbook", "Rules", "Agents"].every(label => pageTitle(follow(bar, label)) === name + " · " + label));
    check("The handbook names its return destination for " + name,
      follow(bar, "All handbooks").screen === "instances" && follow(barFor("handbook", true), "All projects").screen === "instances");
    const localBar = barFor("handbook", true);
    check("Only the server selector offers standalone handbook creation for " + name,
      bar.includes(">+ Start a handbook</option>") && !localBar.includes(">+ Start a handbook</option>")
      && localBar.includes(">" + name + "</option>"));
    const rules = follow(bar, "Rules");
    const agents = follow(barFor(rules.mode), "Agents");
    const href = routeHash(agents);
    const view = await rulesView(name);
    const renderRules = (current: typeof view, problem: string | null = null) => renderToStaticMarkup(h(TooltipProvider, null, h(rulePage.RulesHandbook, { name, view: current, ui: { ...rulePage.RULES_UI, problem }, act: {}, start: href })));
    const page = renderRules(view);
    check("Server Handbook, Rules and Agents keep the selected handbook " + name,
      rules.mode === "rules" && agents.mode === "connection" && [rules, agents].every(route => route.instance === instance.traces));
    if (view.none) {
      const connection = await handbookStart({ instance: name, server: "https://example.test" });
      check("Missing rules show the Agents instruction and that handbook's start prompt", page.includes("see the Agents tab") && connection.prompt?.includes("/agents/" + name) === true);
      check("An old start link with missing rules offers no starting rules to edit", !page.includes("data-rules-start"));
    } else {
      check("Before the first capture the starting rules link reaches the same Agents tab", page.includes('href="' + href.replaceAll("&", "&amp;") + '">Go to Agents</a>') && view.versions.every(version => !version.captures));
      const before = join(instance.traces, "session", "capture-2026-12-01T10-00-00", "before");
      mkdirSync(before, { recursive: true });
      writeFileSync(join(before, "rules.md"), view.text);
      const captured = await rulesView(name);
      check("Reopening the start link after the first capture shows the current rules", !!captured.last && !renderRules(captured).includes("data-rules-start"));
      const { removeLine, setPurpose } = await import("../../src/gateway/state/rules-text.js");
      const removed = await saveRules({ instance: name, base: view.text, text: removeLine(view.text, view.parts!.keep[0]!.id) });
      const later = await saveRules({ instance: name, base: removed.text, text: setPurpose(removed.text, "Keep release decisions.") });
      let refusal = "";
      try { await saveRules({ instance: name, base: removed.text, text: view.text }); } catch (error) { refusal = (error as Error).message; }
      const refused = renderRules(removed, refusal);
      check("A refused Rules Undo shows the conflict and Reload after the editor closes", refusal === CHANGED_ELSEWHERE
        && refused.includes('role="alert">' + refusal) && refused.includes(">Reload</button>") && (await rulesView(name)).text === later.text);
    }
  }
  const ruled = renderToStaticMarkup(h(screen.ProjectBar, { project: "faithmap-0a1b2c", health: bare, view: "rules" }));
  check("On the Rules page of a project with no handbook the shell has all the items and marks Rules", tabsOf(ruled) === five && /aria-current="page" data-rules-link=""/.test(ruled), tabsOf(ruled));
  const withBook = renderToStaticMarkup(h(screen.ProjectBar, { project: "tides-abc123", health: { name: "tides", handbook: "local-tides-0123456789ab" } }));
  check("A project with a handbook has the same items, and they lead to the handbook pages", tabsOf(withBook) === five && hrefOf(withBook, "rules") === "#/home/local-tides-0123456789ab/rules" && hrefOf(withBook, "agents") === "#/instance?instance=local-tides-0123456789ab&amp;mode=connection", `${hrefOf(withBook, "rules")} ${hrefOf(withBook, "agents")}`);
  const loadingRules = renderToStaticMarkup(h(screen.ProjectScreen, { project: "faithmap-0a1b2c", route: parseRoute("#/project/faithmap-0a1b2c/rules") }));
  check("While the Rules page of a project loads, the shell already has all the items and the page waits", tabsOf(loadingRules) === five && loadingRules.includes("<h1>Rules</h1>") && loadingRules.includes('aria-label="Loading"') && !loadingRules.includes("data-no-handbook"), tabsOf(loadingRules));
  const lookup = renderToStaticMarkup(h(screen.HandbookDashboard, { name: "local-tides-0123456789ab" }));
  check("The page of a handbook that looks for its project has the items of the handbook and Home marked, not the brand only", tabsOf(lookup) === book && /aria-current="page" data-home-link=""/.test(lookup), tabsOf(lookup));
  const setup = /^## setup\n(.+)$/m.exec(read("viewer/src/agent-lines.md"))?.[1] ?? "";
  const plain = ["handbook", "rules", "review", "agents"].map((view) => renderToStaticMarkup(h(screen.HandbookPart, { view, health: bare })));
  check("Each tab of a project with no handbook opens one plain page: it says so, and gives the sentence of the README to set one up", setup.length > 0 && read("README.md").includes(setup) && plain.every((page, at) => page.includes("data-no-handbook") && page.includes(`<h1>${["Files", "Rules", "Review", "Agents"][at]}</h1>`) && page.includes("This project has no handbook yet.") && page.includes(setup.replace(/&/g, "&amp;"))), setup);
  check("No text of the shell or of that page has an en dash or an em dash", ![bar, loaded, noneBar, ruled, loadingRules, lookup, ...plain].some((markup) => /[\u2013\u2014]/.test(markup)));
  const id = "98000001-0000-0000-0000-000000000000";
  const hash = "#/project/tides-abc123/session/" + id + "?transcript=1&read=" + "a".repeat(64);
  const map = "#/project/tides-abc123/map?session=" + id + "&files=1&version=v1&file=docs%2Fstart.md";
  check("The focused transcript and saved map routes reopen from the gcontext address", [hash, map].every((link) => routeHash(parseRoute(link)) === link));
  check("The older registered dashboard address remains a valid bookmark", routeHash(parseRoute("#/home/local-tides/dashboard")) === "#/home/local-tides/dashboard");
  const projectSource = read("viewer/src/project-screen.tsx"), homeSource = read("viewer/src/home.tsx"), sessionChange = read("viewer/src/session-change.tsx"), review = read("viewer/src/inspection-workspace.tsx");
  check("Every page of a local project sits in the one shell: the project screen, the handbook pages, the changes of a session and Review", [projectSource, homeSource, sessionChange, review].every((source) => /<ProjectShell /.test(source)) && ![projectSource, homeSource, sessionChange, review].some((source) => /HomeTop/.test(source)));
  const css = read("viewer/src/app-shell.css");
  const narrow = css.match(/@media \(max-width: 1023px\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  check("At 1024 px and wider the sidebar is fixed at 216 px; under 1024 px it is a drawer behind the menu button of the path bar", /\.app-shell \{ display: grid; grid-template-columns: 216px minmax\(0, 1fr\);/.test(css) && /\.side-nav \{ position: sticky; top: 0;/.test(css)
    && /\.app-shell \{ grid-template-columns: minmax\(0, 1fr\); \}/.test(narrow) && /\.side-nav \{ position: fixed;[^}]*transform: translateX\(-100%\); visibility: hidden;/.test(narrow) && /\.side-nav\[data-open\] \{ transform: none; visibility: visible;/.test(narrow) && /\.path-menu \{ display: inline-flex; \}/.test(narrow)
    && bar.includes('<button type="button" class="path-menu" aria-label="Menu" aria-expanded="false" aria-controls="side-nav">') && bar.includes('<aside class="side-nav" id="side-nav" aria-label="Project">'));
  check("The group labels are the one named exception of upper case, and the shell takes its colors from the tokens", /\.side-label \{[^}]*text-transform: uppercase;/.test(css) && (css.match(/uppercase/g) ?? []).length === 1 && !/#[0-9a-f]{3,8}\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")));

  // ---------- the list of projects, and a page of a project that did not open ----------
  const simple = await vite.ssrLoadModule("/src/simple.tsx");
  const { healthProjects, projectKey, rootOf } = await import("../../viewer/server/health.js");
  const { screenProjects } = await import("../../viewer/server/screen.js");
  const hidden = join(run, ".config");
  const key = projectKey(hidden);
  process.env.CONTEXT_HEALTH_HOME = join(run, "reports");
  const report = join(process.env.CONTEXT_HEALTH_HOME, key);
  mkdirSync(hidden);
  mkdirSync(report, { recursive: true });
  writeFileSync(join(report, "settings.json"), JSON.stringify({ root: hidden }));
  const projectRow = simple.listRows(screenProjects().projects).find((item: { project?: string }) => item.project === key);
  const destination = projectRow && parseRoute(routeHash(projectRow.open));
  check("A dot-prefixed project opens from its list row", destination?.screen === "project" && rootOf({ project: destination.key }).root === hidden);
  check("The health-projects action also lists the dot-prefixed project", healthProjects().projects.some((item) => item.key === key));
  const catalog = (instances: object[]) => ({ adapters: [], provider: "", home: "/h", dashboard: true, instances });
  const project = { key: "tides-abc123", name: "tides", path: "~/code/tides", handbook: "local-tides-0123456789ab", score: 68, label: "mixed", toFix: 7, sample: "", at: null };
  const handbook = (name: string, todo: number) => ({ name, traces: `/d/${name}`, handbook: `/h/code/${name}/handbook`, inputs: [], local: true, todo });
  for (const [todo, mode] of [[0, "handbook"], [1, "sessions"]] as const) {
    const item = { ...handbook("standalone", todo), local: undefined };
    const page = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [], catalog: catalog([item]) } }));
    const href = page.match(/href="([^"]+)" data-handbook-row="standalone"/)?.[1];
    const target = href && parseRoute(href.replaceAll("&amp;", "&"));
    check("Standalone handbook with " + todo + " pending sessions opens " + mode, page.includes("Choose a handbook to open it.") && target?.screen === "instance"
      && page.includes(mode === "sessions" ? ">Open sessions<" : ">Open handbook<") && target.instance === item.traces && (target.mode ?? "sessions") === mode);
  }
  const unscored = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [{ ...project, score: null, toFix: 0 }], catalog: catalog([]) } }));
  check("An unscored project names the project destination and its score status", unscored.includes(">Open project<") && unscored.includes(">No score yet<"));
  const firstHandbook = handbook(project.handbook, 0);
  const beforeReport = simple.listRows([], [firstHandbook]);
  const afterReport = simple.listRows([project], [firstHandbook]);
  check("The first report updates the same project list row from Handbook to Project", beforeReport.length === 1 && afterReport.length === 1
    && beforeReport[0].id === afterReport[0].id && routeHash(beforeReport[0].open) === "#/home/" + firstHandbook.name
    && routeHash(afterReport[0].open) === "#/project/" + project.key);
  const listed = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [project, { ...project, key: "calm-abc123", name: "calm", handbook: null, toFix: 0, score: 90 }], catalog: catalog([handbook("local-tides-0123456789ab", 0), handbook("local-fresh-0123456789ab", 2)]) } }));
  check("The list of projects is a plain table: the title, the lede, and one kit table with the columns Project, Score and To do", /<main class="ps s-list"><h1 class="ps-title">Your projects<\/h1><p class="ps-lede">/.test(listed) && (listed.match(/class="kit-table-frame s-rows"><table class="kit-table s-table">/g) ?? []).length === 1
    && /<thead><tr><th scope="col">Project<\/th><th scope="col" class="num">Score<\/th><th scope="col">To do<\/th>/.test(listed) && (listed.match(/<tr>/g) ?? []).length === 4);
  check("A project row says its score and its problems, or No problem", (listed.match(/data-project-row="/g) ?? []).length === 2 && /<td class="num"><span class="s-score" data-level="[a-z]+"><b>68<\/b><\/span><\/td>/.test(listed) && listed.includes(">7 problems<") && listed.includes(">No problem<") && !/to fix|Mixed/.test(listed));
  check("A handbook that no project row names has its own row: its folder name, its destination, the sessions to review, and it opens the first screen of the handbook", (listed.match(/data-handbook-row="/g) ?? []).length === 1 && /data-handbook-row="local-fresh-0123456789ab"><span class="s-row-name"><span class="ps-row-title">fresh<\/span><small title="~\/code\/local-fresh-0123456789ab\/handbook"><bdi dir="ltr">~\/code\/local-fresh-0123456789ab\/handbook<\/bdi><\/small>/.test(listed) && listed.includes(">Open handbook<") && !listed.includes(">No score yet<") && listed.includes(">2 sessions to review<")
    && listed.includes('href="#/home/local-fresh-0123456789ab" data-handbook-row="local-fresh-0123456789ab"'));
  check("A populated local list offers the setup sentence under Add a project",
    listed.includes('<details class="s-add-project"><summary>Add a project</summary>')
    && listed.includes(`<code>${kit.agentLine("setup")}</code>`) && listed.includes(">Copy for your agent<"));
  const none = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [], catalog: catalog([]) } }));
  check("An empty list gives the real setup sentence with Copy for your agent", none.includes("No project yet. To add one, give this sentence to your agent in the folder of the project.") && none.includes(`<code>${kit.agentLine("setup")}</code>`) && none.includes(">Copy for your agent<") && !none.includes("Open one to see") && !none.includes("Set up gcontext for this project"));
  const resumeHandbook = { ...handbook("orchard", 0), local: undefined, needsAgent: true };
  const serverRows = renderToStaticMarkup(h(shell.HomePage, { instances: [resumeHandbook, { ...resumeHandbook, name: "waiting", todo: 1 }] }));
  check("The server list offers the first connection and keeps pending sessions first",
    serverRows.includes('data-home-row="orchard" data-opens="connection"') && serverRows.includes(">Connect an agent<")
    && serverRows.includes('data-home-row="waiting" data-opens="sessions"'));
  const serveList = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: [], catalog: { ...catalog([handbook("tides", 1)]), dashboard: undefined } } }));
  check("gcontext serve has no projects: its first page is the list of handbooks", !serveList.includes("Your projects") && !serveList.includes("s-list"), serveList.slice(0, 200));
  const noFolder = renderToStaticMarkup(h(screen.OpenError, { error: "This handbook has no project folder on this machine.", retry: () => {}, handbook: "local-tides-0123456789ab" }));
  const { workspaceAction } = await import("../../viewer/server/actions.js");
  const { readSettings, writeSettings } = await import("../../src/gateway/state/settings.js");
  const localBook = createHandbook({ name: "local-alone", start: "coding", clients: ["claude-code"] });
  writeSettings(localBook.name, { ...readSettings(localBook.name), review: true });
  for (const count of [1, 2]) {
    const dir = join(localBook.traces, "waiting-" + count, "capture-1");
    mkdirSync(join(dir, "addition"), { recursive: true });
    writeFileSync(join(dir, "addition/status.json"), JSON.stringify({ status: "proposed", changed: ["index.md"] }));
    const activity = await workspaceAction("home", { instance: localBook.name }) as { waits: number };
    const html = historyList(activity);
    const href = html.match(/href="([^"]+)" data-home-waits/)?.[1] ?? "";
    const route = parseRoute(href.replaceAll("&amp;", "&"));
    check("Handbook review link opens " + (count === 1 ? "the sole waiting capture" : "the list for multiple proposals"),
      activity.waits === count && route.instance === localBook.traces
      && (count === 1 ? route.screen === "capture" && route.dir === dir : route.screen === "instance"));
  }
  const readRules = () => workspaceAction("rules-view", { instance: localBook.name }) as Promise<import("../../viewer/server/contract.js").RulesView>;
  const originalRules = await readRules();
  const recordedDir = join(localBook.traces, "review", "capture-2026-12-01T10-00-00");
  const sourceOnlyDir = join(localBook.traces, "review", "capture-2026-12-02T10-00-00");
  for (const dir of [recordedDir, sourceOnlyDir]) {
    mkdirSync(join(dir, "before"), { recursive: true });
    writeFileSync(join(dir, "before/rules.md"), originalRules.text);
  }
  const lastCalls = () => workspaceAction("rules-view", { instance: localBook.name }) as Promise<{ last: string | null; lastExtraction: { dir: string; call: string } | null; lastProposal: { dir: string; call: string } | null; lastPreanalyse: { dir: string; call: string } | null; lastIndex: { dir: string; call: string } | null }>;
  check("Extraction has no Last call until a prompt is saved", (await lastCalls()).lastExtraction === null);
  mkdirSync(join(recordedDir, "calls"));
  writeFileSync(join(recordedDir, "calls/01-extract.json"), JSON.stringify({ step: "extract", prompt: "Saved extraction input" }));
  const withPrompt = await lastCalls();
  check("A newer source-only capture leaves the earlier Extraction prompt reachable",
    withPrompt.last === sourceOnlyDir && withPrompt.lastExtraction?.dir === recordedDir && withPrompt.lastExtraction.call === "legacy-01-extract.json");

  mkdirSync(join(recordedDir, "addition/index"), { recursive: true });
  writeFileSync(join(recordedDir, "addition/index/calls.json"), JSON.stringify([
    { label: "build guide.md", prompt: "Index the guide" }, { label: "build notes.md", answer: "Only an answer" },
  ]));
  const withIndex = await lastCalls();
  check("Fact index opens its saved build input and skips an answer without a prompt",
    withPrompt.lastIndex === null && withIndex.lastIndex?.dir === recordedDir
    && withIndex.lastIndex.call === "addition/index/calls.json-0");
  const proposalDir = join(localBook.traces, "review", "capture-2026-11-30T10-00-00");
  mkdirSync(join(proposalDir, "before"), { recursive: true });
  writeFileSync(join(proposalDir, "before/rules.md"), originalRules.text);
  mkdirSync(join(proposalDir, "addition"));
  writeFileSync(join(proposalDir, "addition/calls.json"), JSON.stringify([
    { label: "group operations", prompt: "Write handbook changes" },
    { label: "group operations after need", prompt: "Write with the full file" },
    { label: "build product", prompt: "Index the result" },
  ]));
  const withProposal = await lastCalls();
  check("Proposal opens its saved full-file retry even when a newer capture only extracted pieces",
    withPrompt.lastProposal === null && withProposal.lastProposal?.dir === proposalDir
    && withProposal.lastProposal.call === "addition/calls.json-1");
  writeFileSync(join(sourceOnlyDir, "preanalyse.json"), JSON.stringify({ calls: 1, text: "Older answer format" }));
  check("An answer without recorded input has no Preanalyse Last call", (await lastCalls()).lastPreanalyse === null);
  writeFileSync(join(proposalDir, "preanalyse.json"), JSON.stringify({ calls: 2, attempts: [
    { id: "first", request: { prompt: "First input" } }, { id: "retry", request: { prompt: "Retry input" } },
  ] }));
  const withPreanalyse = await lastCalls();
  check("Preanalyse selects its last saved attempt across newer answer-only captures",
    withPreanalyse.lastPreanalyse?.dir === proposalDir && withPreanalyse.lastPreanalyse.call === "retry");
  renameSync(originalRules.path, originalRules.path + ".saved");
  const missingRules = await readRules();
  check("Missing Rules identifies the newest saved copy", missingRules.recovery?.copy === join(sourceOnlyDir, "before/rules.md"));
  mkdirSync(originalRules.path);
  let rulesError = "";
  try { await readRules(); } catch (error) { rulesError = (error as Error).message; }
  renameSync(originalRules.path, originalRules.path + ".directory");
  renameSync(originalRules.path + ".saved", originalRules.path);
  const restoredRules = await readRules();
  check("Rules names the unreadable file and opens it after repair", rulesError.includes(originalRules.path)
    && !!missingRules.none && !!originalRules.text && restoredRules.text === originalRules.text);
  const realCatalog = await workspaceAction("catalog", {}) as import("../../viewer/server/contract.js").Workspace;
  check("The catalog identifies a local handbook without a registered project folder",
    realCatalog.instances.find(item => item.name === localBook.name)?.noProjectFolder === true);
  const projectList = renderToStaticMarkup(h(simple.ProjectsScreen, { initial: { projects: screenProjects().projects, catalog: realCatalog } }));
  for (const name of [localBook.name, "rules-coding"]) {
    let reason = "";
    try { rootOf({ instance: name }); } catch (error) { reason = (error as Error).message; }
    const errorPage = renderToStaticMarkup(h(screen.OpenError, { error: reason, handbook: name, retry: () => {} }));
    const links = [...errorPage.matchAll(/href="([^"]+)"/g)].map(match => parseRoute(match[1]!.replaceAll("&amp;", "&")));
    const [book, projects] = links;
    const files = await workspaceAction("handbook-files", { instance: book.instance }) as { files: { path: string }[] };
    const file = await workspaceAction("handbook-file", { instance: book.instance, path: "index.md" }) as { text: string };
    check("Read handbook files opens readable files from the missing-folder screen for " + name,
      reason === "This handbook has no project folder on this machine." && errorPage.includes(">Read handbook files<") && book.mode === "handbook" && book.instance === name
      && files.files.some(item => item.path === "index.md") && file.text.length > 0);
    const projectLink = [...projectList.matchAll(/<a\b[^>]*>/g)].find(([tag]) => tag.includes(`data-project-row="${key}"`));
    const next = parseRoute(projectLink?.[0].match(/href="([^"]+)"/)?.[1] ?? "");
    check("All projects offers another local folder from " + name, projects.screen === "instances"
      && next?.screen === "project" && rootOf({ project: next.key }).root === hidden);
  }
  const { recordCapture, savedCaptures, savedCapture } = await import("../../src/gateway/edit/changes.js");
  const { record, registration } = await import("../../src/local/registry.js");
  const { SessionChangePage } = await vite.ssrLoadModule("/src/session-change.tsx");
  const sentence = "Each draft needs approval before publication.";
  const quote = "Please have someone approve every draft before it goes out.";
  const evidenceFile = "publication.md";
  const { captureFolder } = await import("../../src/local/door.js");
  const sessionRef = "abc00004";
  const firstAttempt = sessionRef + "/capture-first";
  const laterAttempt = join(localBook.traces, sessionRef, "rerun-later");
  mkdirSync(laterAttempt, { recursive: true });
  check("A missing named capture returns to its session instead of opening a different attempt",
    captureFolder(localBook.name, sessionRef, firstAttempt) === undefined
    && captureFolder(localBook.name, sessionRef) === laterAttempt);
  mkdirSync(join(localBook.traces, firstAttempt));
  check("A surviving named capture takes precedence over a later rerun",
    captureFolder(localBook.name, sessionRef, firstAttempt) === join(localBook.traces, firstAttempt));
  const capture = id + "/capture-2026-12-01T10-00-00";
  await recordCapture(localBook.name, capture, "Publication", [evidenceFile], async () => {
    writeFileSync(join(localBook.handbook, evidenceFile), sentence + "\n");
    return { written: [evidenceFile], removed: [] };
  });
  const change = [...savedCaptures(localBook.name)].find(row => row.capture === capture)!;
  for (const opened of [{ path: evidenceFile }, { path: evidenceFile, change: change.id }]) {
    const fileRoute = parseRoute(routeHash({ screen: "home", name: localBook.name, opened }));
    const loaded = await workspaceAction("home-file", { instance: fileRoute.name, path: fileRoute.opened.path, id: fileRoute.opened.change }) as { text: string; added: number[] };
    check("The home file address restores " + (opened.change ? "the saved change" : "the current file"),
      fileRoute.screen === "home" && !fileRoute.change && fileRoute.opened.change === opened.change
      && loaded.text.trim() === sentence && loaded.added.includes(1) === !!opened.change);
  }
  const state = registration(hidden);
  record(join(state, "project.json"), { project: hidden, name: localBook.name });
  const { latestQuietSession, latestSessionChange, handbookResults, start } = await import("../../src/local/recent.js");
  const { registered } = await import("../../src/local/registry.js");
  const localProject = registered(hidden)!;
  const { captureLog } = await import("../../src/gateway/auto/log.js");
  const stopped = { id: "stop-release", session: "release-notes", file: "/private/transcript.jsonl", reason: "ended", tries: 3, state: "failed", ended: "2026-12-11T09:00:00Z", why: "Codex has no login." };
  const stoppedFile = join(process.env.GCONTEXT_DATA_DIR!, localBook.name, "auto", "settled", stopped.id + ".json");
  record(stoppedFile, stopped);
  const homeAfterFailure = await workspaceAction("home", { instance: localBook.name }) as import("../../viewer/server/contract.js").HomeView;
  const failure = homeAfterFailure.changes.find(item => item.id === "failed:" + stopped.id);
  const log = captureLog(localBook.name, true);
  check("A stopped session without a capture names its log entry and gives the next step",
    failure?.title === "Session ID: release-notes" && failure.reason === stopped.why && failure.again?.includes("Continue this session with new messages") === true && failure.again.includes("gcontext log --all")
    && log.includes("release-notes") && log.includes("3 tries") && !JSON.stringify(failure).includes(stopped.file));
  renameSync(stoppedFile, stoppedFile + ".old");
  const legacyLatest = latestSessionChange(localProject);
  const legacyDetail = await workspaceAction("home-change", { instance: localBook.name, id: change.id }) as import("../../viewer/server/home.js").HomeChangeDetail;
  check("The latest change can open a saved edit from before receipts existed", legacyLatest?.id === change.id
    && legacyLatest.title === legacyDetail.title && legacyDetail.files[0]?.patch.includes(sentence) === true);
  const receiptPath = join(state, "results", id + ".json");
  const receipt = {
    id, host: "codex", session: id, title: "Publication from the session", time: change.time, capture, change: change.id,
    items: [{ file: evidenceFile, sentence, quote, reason: "Keep the approval rule." }], left: [],
  };
  const unchangedId = "abc00003";
  record(join(state, "results", unchangedId + ".json"), {
    ...receipt, id: unchangedId, host: "claude", capture: unchangedId, file: evidenceFile, change: undefined,
  });
  const result = handbookResults(localProject, id).find(row => row.receipt === unchangedId);
  const unchanged = await workspaceAction("home-change", { instance: localBook.name, receipt: result?.receipt }) as import("../../viewer/server/home.js").HomeChangeDetail;
  const unchangedPage = renderToStaticMarkup(h(SessionChangePage, { view: unchanged }));
  check("A receipt with verified evidence and no change reports that nothing was added",
    !unchanged.id && unchanged.files.length === 0 && unchanged.items[0]?.quote === quote
    && unchanged.items[0]?.reason === "Keep the approval rule." && unchangedPage.includes("Nothing added to the handbook."));
  mkdirSync(join(hidden, "handbook"), { recursive: true });
  writeFileSync(join(hidden, "handbook/index.md"), "# Temporary guide");
  record(join(state, "results", unchangedId + ".json"), {
    ...receipt, id: unchangedId, capture: unchangedId, change: undefined, file: evidenceFile,
    items: [...receipt.items, ...receipt.items], left: ["Already in the guide."],
  });
  const firstStart = JSON.parse(start(localProject, "claude", "first-review")).systemMessage as string;
  check("The next session describes a zero-write receipt without counting its evidence as added",
    firstStart.startsWith("1. ") && firstStart.includes("nothing added") && firstStart.includes("1 left out") && !firstStart.includes(evidenceFile) && !firstStart.includes("more"));
  record(receiptPath, { ...receipt, probe: true });
  check("A probe does not become the latest change through the older-capture fallback", !latestSessionChange(localProject));
  record(receiptPath, { ...receipt, change: "different-change" });
  check("A mismatched receipt does not identify a different saved change", !latestSessionChange(localProject));
  record(receiptPath, { ...receipt, file: evidenceFile, sentence });
  const nextStart = JSON.parse(start(localProject, "claude", "second-review")).systemMessage as string;
  check("The next session names the file and sentence of an applied change", nextStart.startsWith("Added to your handbook since your last session:") && nextStart.includes("added to " + evidenceFile) && nextStart.includes(sentence));
  check("The latest change uses the session title when its receipt exists", latestSessionChange(localProject)?.title === receipt.title);
  const quietTime = new Date(Date.parse(receipt.time) + 60_000).toISOString();
  record(join(state, "results", unchangedId + ".json"), { ...receipt, id: unchangedId, change: undefined, time: quietTime, title: "Read drafts", items: [], left: ["Already in the guide."] });
  const quiet = latestQuietSession(localProject);
  const quietDetail = await workspaceAction("home-change", { instance: localBook.name, receipt: quiet?.id }) as typeof unchanged;
  check("The latest quiet session opens its reason while the preceding edit remains available", quiet?.title === "Read drafts" && quietDetail.left.includes("Already in the guide.") && latestSessionChange(localProject)?.id === change.id);
  check("A legacy change at the same time leaves the latest session uncertain", !latestQuietSession(localProject, quietTime));
  const readChange = async () => await workspaceAction("home-change", { instance: localBook.name, id: change.id }) as import("../../viewer/server/home.js").HomeChangeDetail;
  const intact = await readChange();
  const changesView = await workspaceAction("home", { instance: localBook.name }) as import("../../viewer/server/contract.js").HomeView;
  const changesList = historyList(changesView);
  const selectedRow = changesList.split('data-change-id="' + change.id + '"')[1]?.split("</li>")[0] ?? "";
  const titleHref = selectedRow?.match(/<b><a href="([^"]+)"/)?.[1];
  const titleRoute = titleHref && parseRoute(titleHref.replaceAll("&amp;", "&"));
  const titleDetail = titleRoute && await workspaceAction("home-change", { instance: titleRoute.name, id: titleRoute.change }) as typeof intact;
  check("The session title on Handbook opens the saved source and reason", titleRoute?.change === change.id && titleDetail?.items[0]?.quote === quote
    && titleDetail.items[0]?.reason === receipt.items[0]!.reason && selectedRow.includes('data-change-file="' + evidenceFile + '"'));
  const editedFile = join(localBook.handbook, evidenceFile);
  const savedContent = readFileSync(editedFile, "utf8");
  const editedContent = savedContent + "Ask the editor on duty.\n";
  writeFileSync(editedFile, editedContent);
  let refusal = "";
  try { await workspaceAction("home-undo", { instance: localBook.name, id: change.id, scope: "selected" }); }
  catch (error) { refusal = String(error); }
  check("After a later edit, Undo names the file and directs the owner back to the saved comparison", refusal.includes(evidenceFile) && refusal.includes("Choose Cancel") && readFileSync(editedFile, "utf8") === editedContent);
  writeFileSync(editedFile, savedContent);
  const intactPage = renderToStaticMarkup(h(SessionChangePage, { view: intact }));
  check("With the saved comparison, the sentence appears once in the patch", intact.files[0]?.patch.includes("+" + sentence) === true
    && intactPage.includes("+ " + sentence) && intactPage.split(sentence).length === 2);
  const snapshot = join(savedCapture(localBook.name, change.id).dir, "after", evidenceFile);
  renameSync(snapshot, snapshot + ".missing");
  const incomplete = await readChange();
  const incompletePage = renderToStaticMarkup(h(SessionChangePage, { view: incomplete }));
  check("With the saved snapshot missing, the file shows the comparison issue, receipt sentence and source quote",
    incomplete.files[0]?.patch === "" && incomplete.files[0].issue === "The saved copies could not be compared."
    && incompletePage.includes("<p>The saved copies could not be compared.</p>")
    && incompletePage.includes("<b>" + sentence + "</b>") && incompletePage.includes("<blockquote>" + quote + "</blockquote>"));

  const recordPath = join(savedCapture(localBook.name, change.id).dir, "change.json");
  renameSync(recordPath, recordPath + ".missing");
  try {
    const restoredReceipt = await workspaceAction("home-change", { instance: localBook.name, receipt: id }) as typeof intact;
    const page = renderToStaticMarkup(h(SessionChangePage, { view: restoredReceipt, onUndo: () => {} }));
    check("A receipt outlives its comparison and shows the original evidence without Undo", restoredReceipt.missingRecord
      && page.includes("The saved file comparison is unavailable.") && [evidenceFile, sentence, quote, receipt.items[0]!.reason].every(value => page.includes(value))
      && !page.includes("Undo this change"));
    const retired = renderToStaticMarkup(h(SessionChangePage, { view: { ...restoredReceipt,
      items: [{ file: evidenceFile, action: "removed", sentence: "Record the release date.", quote: "Stop recording the release date.", reason: "" }] } }));
    check("The receipt identifies retired words when the comparison is missing", retired.includes("Removed from the handbook")
      && retired.includes("<b>Record the release date.</b>") && retired.includes("<blockquote>Stop recording the release date.</blockquote>"));
  } finally { renameSync(recordPath + ".missing", recordPath); }

  const fileReader = await vite.ssrLoadModule("/src/handbook-mode.tsx");
  const homeStamp = async () => (await workspaceAction("home-stamp", { instance: localBook.name }) as { stamp: string }).stamp;
  const readIndex = () => workspaceAction("home-file", { instance: localBook.name, path: "index.md" }) as Promise<{ text: string }>;
  const firstIndex = await readIndex(), firstStamp = await homeStamp();
  renameSync(join(localBook.handbook, "index.md"), join(localBook.handbook, "guide.md"));
  let missingFile = "";
  try { await workspaceAction("handbook-file", { instance: localBook.name, path: "index.md" }); }
  catch (error) { missingFile = (error as Error).message; }
  const staleFile = renderToStaticMarkup(h(fileReader.FileView, {
    path: "index.md", text: null, error: missingFile, raw: false, onRaw: () => {}, traces: localBook.traces, pending: [],
  }));
  const renamed = await workspaceAction("handbook-file", { instance: localBook.name, path: "guide.md" }) as { text: string };
  check("An old file link announces the read error and the renamed handbook file opens",
    !!missingFile && staleFile.includes('role="alert"') && staleFile.includes(missingFile) && renamed.text.length > 0);
  const missingStamp = await homeStamp();
  let homeFileError = "";
  try { await readIndex(); } catch (error) { homeFileError = (error as Error).message; }
  renameSync(join(localBook.handbook, "guide.md"), join(localBook.handbook, "index.md"));
  check("Handbook home refreshes the open file after removal and restoration", missingStamp !== firstStamp
    && homeFileError === "This file is not in the handbook now." && await homeStamp() !== missingStamp
    && (await readIndex()).text === firstIndex.text);
  renameSync(localBook.handbook, localBook.handbook + ".moved");
  try {
    for (const action of ["handbook-files", "handbook-file"]) {
      let failure = "";
      try { await workspaceAction(action, { instance: localBook.name, path: "index.md" }); }
      catch (error) { failure = (error as Error).message; }
      check(action + " names the unavailable handbook folder", failure.includes("Cannot read the handbook folder at " + localBook.handbook) && failure.includes("try again"));
    }
  } finally { renameSync(localBook.handbook + ".moved", localBook.handbook); }
  const noProject = renderToStaticMarkup(h(screen.OpenError, { error: "No report of this project.", retry: () => {} }));
  check("A page of a project that did not open offers what can help: the Handbook for a handbook with no project folder, and no Try again where a new try can not help", noFolder.includes("data-handbook-way") && noFolder.includes(">All projects<") && !noFolder.includes("Try again") && !noProject.includes("Try again") && renderToStaticMarkup(h(screen.OpenError, { error: "The local tool did not answer.", retry: () => {} })).includes("Try again"));
  check("The page error of a project has a frame and a title", /<main className="page-main"><h1>Project<\/h1><OpenError error=\{error\} retry=\{load\} handbook=\{name\} \/><\/main>/.test(projectSource));
  const handbookHome = await workspaceAction("home", { instance: localBook.name }) as import("../../viewer/server/contract.js").HomeView;
  const filesPage = await vite.ssrLoadModule("/src/files-page.tsx");
  const handbookPage = renderToStaticMarkup(h(filesPage.FilesPage, { view: handbookHome, about: null, onUndo: () => {}, onOlder: () => {} }));
  const emptyHandbookPage = renderToStaticMarkup(h(filesPage.FilesPage, { view: { ...handbookHome, files: [], problem: null }, about: null, onUndo: () => {}, onOlder: () => {} }));
  check("An empty handbook explains where to add a Markdown file and why a file can stay hidden", emptyHandbookPage.includes("<code>guide.md</code>") && emptyHandbookPage.includes("Files excluded from the handbook stay hidden."));
  check("Copy path on Handbook uses the absolute handbook folder", handbookPage.includes(`data-copy-path="${localBook.handbook}">Copy path</button>`));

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
  check("The line under the title says what to do with the words of the dock", shell.reviewLine(3) === "3 sessions were not added to the handbook. Open one, then choose Capture or Discard." && shell.reviewLine(1) === "1 session was not added to the handbook. Open it, then choose Capture or Discard." && shell.reviewLine(0) === "Nothing to do."
    && shell.reviewLine(1, 1) === "1 proposal waits for your decision. Open it, then choose Accept or Reject." && shell.reviewLine(3, 3) === "3 proposals wait for your decision. Open one, then choose Accept or Reject."
    && shell.reviewLine(3, 1) === "2 sessions were not added to the handbook: Capture or Discard. 1 proposal waits for your decision: Accept or Reject.");
  check("Review uses these: the filter, the first session, and the line", /const filter = reviewFilter\(chosen, rows\.data\)/.test(read("viewer/src/inspection-workspace.tsx")) && /firstSession\(rows\.data \?\? \[\], !!instance\.local\)/.test(read("viewer/src/inspection-workspace.tsx")) && /data-review-todo="">\{reviewLine\(todo, proposed\)\}/.test(read("viewer/src/inspection-workspace.tsx")));
  const props = (more: object) => ({ rows, total: rows.length, todo: 2, filter: "all", onFilter: () => {}, query: "", onQuery: () => {}, maps: [], route: { screen: "instance", instance: "/d/traces" }, open: () => {}, loading: false, error: null, retry: () => {}, ...more });
  const standalone = { ...rows[0], localSession: undefined, state: "done" };
  const proposal = { ...standalone, name: "approval", path: "/inbox/approval.json", title: "Keep the approval rule", status: "captured", addition: { status: "proposed" } };
  const pendingList = renderToStaticMarkup(h(shell.SessionList, props({ rows: [standalone, proposal] })));
  check("Only the waiting proposal shows To review beneath its title", pendingList.includes("Keep the approval rule, To review") && pendingList.split(">To review</span>").length === 2 && !pendingList.includes(">Ready</span>"));
  const olderPart = { screen: "capture", instance: "/d/traces", dir: "/d/traces/one/first" };
  const owner = { ...rows[0], previous: { dir: "/d/traces/one/latest" }, captures: [{ dir: olderPart.dir }] };
  const earlierList = renderToStaticMarkup(h(shell.SessionList, props({ rows: [owner, rows[1]], route: olderPart })));
  check("The sidebar marks the owner of an earlier capture as current",
    /aria-current="true" aria-label="Fix the login,/.test(earlierList) && (earlierList.match(/aria-current="true"/g) ?? []).length === 1);
  const readyRow = { ...rows[0], localSession: undefined, state: "done", status: "new" };
  const workingRows = ["waiting", "running"].map(status => ({ ...readyRow, addition: { status } }));
  const lockedRow = { ...readyRow, name: "active-capture" };
  const activeWorker = { state: "running", session: lockedRow.name };
  check("Next skips captures already in progress and selects a session with an available action",
    shell.nextSessionRow([...workingRows, lockedRow, readyRow], () => false, activeWorker) === readyRow
    && !shell.nextSessionRow([...workingRows, lockedRow], () => false, activeWorker));
  const selected = (item: { name: string }) => item.name === "f";
  const search = (query: string, filter = "all") => renderToStaticMarkup(h(shell.SessionList, props({
    query, filter, rows: shell.shownSessions(rows, filter, query, selected), noMatch: shell.noMatch(rows, filter, query),
    route: { screen: "instance", instance: "/d/traces", session: "f" },
  })));
  check("Review finds the selected session by its title with surrounding spaces",
    search("  Session of 29 Nov, 20:12  ").includes('aria-current="true"') && !search("  Session of 29 Nov, 20:12  ").includes("data-no-match"));
  check("Review points to All when a matching session is outside To do",
    search("Fix the login", "todo").includes("Choose All to search every session.")
    && !search("Fix the login").includes("data-no-match") && search("Fix the login").includes(">Fix the login<"));
  const absent = search("an unrelated session");
  check("Review keeps the selected session visible when the search misses", absent.includes('aria-current="true"') && absent.includes("data-no-match"));
  const noSelection = renderToStaticMarkup(h(shell.SessionList, props({ rows: [], noMatch: true, query: "unknown" })));
  check("An empty search result gives one message", noSelection.includes("data-no-match") && !noSelection.includes("No matching sessions."));
  const all = renderToStaticMarkup(h(shell.SessionList, props({ local: true })));
  const heads = [...all.matchAll(/<section><h2>([^<]+)<\/h2>/g)].map((found) => found[1]);
  const dayOf = (time: string) => { const day = kit.reportDay(at(time)); return day.charAt(0).toUpperCase() + day.slice(1); };
  check("The days of a local list have the form of every page: no year this year", heads.join("|") === [dayOf("2026-12-01T10:05:00"), dayOf("2026-11-30T11:36:00"), dayOf("2026-11-29T19:12:00")].join("|") && !heads.some((head) => /\d{4}/.test(head ?? "")), heads.join("|"));
  check("A local row has the time in 24 hours", all.includes("<time>10:05<"));
  check("All says in one calm line what the list holds", all.includes('data-list-says="">6 sessions that your agents sent from this project, also the 4 that have not ended yet.<'), all.match(/data-list-says="">[^<]*/)?.[0]);
  const sharedTitle = "Work as the implementer";
  const sharedMatches = renderToStaticMarkup(h(shell.SessionList, props({
    local: true, query: sharedTitle, rows: shell.shownSessions(rows, "all", sharedTitle, () => false),
  })));
  check("A title search shows every matching session without expanding a group",
    (sharedMatches.match(/class="session-item"/g) ?? []).length === 4 && !sharedMatches.includes("data-session-fold"));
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
  const missingPreview = renderToStaticMarkup(h(TooltipProvider, null, h(inspect.SessionScreen, {
    row: rows[0], instance: { name: localBook.name, traces: localBook.traces, local: true },
    preview: null, map: null, actions: {}, loading: false,
  })));
  check("Without a preview the session offers Capture history and omits the Capture and Discard instructions",
    missingPreview.includes("Capture history") && !missingPreview.includes(inspect.DECIDE));
  check("The dock of a local handbook says in one line what Capture and Discard do, in the words of the product", inspect.DECIDE === "Capture reads this session and uses your handbook rules to propose changes for review. Discard leaves the session out." && /const explain = instance\.local && preview && !note && !decided && !autoFailed && !gate \?/.test(source) && /\{noteSpan\}\{explain\}/.test(source));
  check("The line explains the actions without naming model calls or prices", !/model|call|\$|price|cost/i.test(inspect.DECIDE));

  // ---------- the Problems tab of Review (review-problems.tsx) ----------
  const rp = await vite.ssrLoadModule("/src/review-problems.tsx");
  const problem = (id: string, status: string, points: number) => ({ id, kind: "you-explained", check: "told", title: `Problem ${id}`, why: "You had to tell it",
    need: { text: "", proof: [] }, where: { state: "nowhere", file: null, line: null, text: null, seen: null, at: null },
    happened: [{ session: "claude-1", sessionTitle: null, at: null, message: null, what: null, you: null }], ended: "", cost: "stepped-in", occurrences: 1, points, tags: [],
    fix: { file: "docs/run.md", line: null, now: null, new: "One city runs with make run-city.", how: "append" }, status, pending: null });
  const saved = { project: "tides-1", problems: [problem("p1", "open", 4), problem("p2", "open", 9), problem("p3", "waiting", 2)], sessions: { a: ["p1", "p2", "p3"] }, checked: ["a", "b"] };
  const tabOf = (session: string | null, value: object | null = { data: saved, error: null, reload: () => {} }) =>
    renderToStaticMarkup(h(rp.ReviewProblemsContext.Provider, { value }, h(rp.ReviewProblemsTab, { session })));
  const tabList = tabOf("a");
  const cards = [...tabList.matchAll(/data-review-problem="([^"]+)"/g)].map((found) => found[1]);
  check("The Problems tab shows the problems of the session, the costliest first, each with its kind and what it costs", cards.join() === "p2,p1,p3" && tabList.includes(">You explained<") && tabList.includes(">Costs 9 points<") && !/\$|price|Impact|Findings/i.test(tabList), cards.join());
  check("An open problem has Apply change and Not a problem, and no Edit; a fixed one says Fixed, waiting", (tabList.match(/data-apply="/g) ?? []).length === 2 && (tabList.match(/data-dismiss="/g) ?? []).length === 2 && !tabList.includes("data-edit=") && tabList.includes(">Fixed, waiting<"));
  check("Each card opens the same problem on the Problems page", tabList.includes('href="#/project/tides-1/problems/p2"'));
  const unchecked = tabOf("c");
  check("A session that the check has not read says Not checked yet, with a link to Home, and never that the check runs with the capture",
    unchecked.includes('data-review-problems="unchecked"') && unchecked.includes("Not checked yet.") && unchecked.includes('href="#/project/tides-1"') && !/runs with the capture/i.test(unchecked));
  check("A checked session with no problem says so", tabOf("b").includes(">No problems in this session.<"));
  check("The count of the tab and of the row: the open problems of a checked session, nothing for a session with no check",
    rp.problemsCount({ data: saved }, "a") === 2 && rp.problemsCount({ data: saved }, "b") === 0 && rp.problemsCount({ data: saved }, "c") === null && rp.problemsNote({ data: saved }, "a") === "2 problems" && rp.problemsNote({ data: saved }, "b") === null);
  const tabbed = renderToStaticMarkup(h(TooltipProvider, null, h(rp.ReviewProblemsContext.Provider, { value: { data: saved, error: null, reload: () => {} } }, h(inspect.SessionScreen, {
    row: { ...rows[0], name: "a" }, instance: { name: localBook.name, traces: localBook.traces, local: true }, preview: null, map: null, actions: {}, loading: false,
  }))));
  check("Review of a local handbook has the tabs Proposal and Problems on the right pane, with the open count on Problems, and opens on Proposal",
    /data-pane-tab="proposal"[^>]*>Proposal</.test(tabbed) && /aria-selected="true" data-pane-tab="proposal"/.test(tabbed) && /data-pane-tab="problems">Problems<span class="pane-count" data-problem-count="">2</.test(tabbed));
  check("Without the saved checks (gcontext serve, or a proof with no data) the right pane keeps its one title", !missingPreview.includes("data-pane-tab"));
  const problemsServer = read("viewer/server/session-problems.ts"), routeText = read("viewer/server/route.ts");
  check("review-problems only reads: problemsNow and the saved checks, in process, never on gcontext serve, with no model call or write",
    /actions\.add\("review-problems"\); IN_PROCESS\.add\("review-problems"\)/.test(routeText) && /action === "review-problems"\)\) return send\(404/.test(routeText)
    && !/writeFile|mkdir|spawn|claude -p|confirmed/.test(problemsServer));

  // ---------- the card of the sessions on the Agents page ----------
  const agents = read("viewer/src/connection-page.tsx");
  check("Sessions on this Mac says where the sessions are, with the folder in mono, and its time has a label", agents.includes("gcontext saves each session of your agents in this project in its own folder on this Mac, not in your project. Each one shows in Review.") && /<p className="conn-inbox" data-inbox=""><code>\{short\(inbox\)\}<\/code><\/p>/.test(agents) && /<span data-newest="">Newest session <Seen/.test(agents) && /inbox=\{instance\.local \? instance\.inputs\.find\(input => input\.adapter\.startsWith\("package"\)\)\?\.location : undefined\}/.test(read("viewer/src/inspection-workspace.tsx")));

  // ---------- no tool name where it explains nothing ----------
  const mine = ["context-pages.tsx", "inspection-workspace.tsx", "home.tsx", "project-screen.tsx", "connection-page.tsx", "session-inspection.tsx"].map((file) => read(`viewer/src/${file}`).split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n"));
  check("The pages of this proof name no other tool in a sentence", mine.every((text) => !/>[^<{]*\b(show-context|context-health)\b/.test(text) && !/"[^"]*\bOpen in show-context\b/.test(text)));

  // ---------- the words file ----------
  const words = read("handbook/product/words/now/dashboard.md");
  const needed = ["N sessions to review", "for your files now", "left out", "no longer fit", "Newer than the report", "Waits for an analysis", "Heavy", "main agent", "Loaded at the start", "Tested versions", "test questions", "Not ended yet", "follow-up calls", "steps", "lost file", "times", "Poor", "Projects", "Your files changed after this report", "No longer in your files", "The file is there now", "Names that wait for Bernat"];
  const missing = needed.filter((word) => !words.includes(word));
  check("The words file holds the words of the pages, and the names that wait for Bernat", !missing.length && !words.includes("Review: N to do") && !/[\u2013\u2014]/.test(words), missing.join(", "));
} finally { await vite.close(); }

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/shell-pages.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/shell-pages.md`);
await exitTempRun(failed ? 1 : 0);
