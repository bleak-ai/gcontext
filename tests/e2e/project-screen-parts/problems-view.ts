// Part "problems-view" (slice 4 of the Problems view): the view, read only, and "Not a problem". It replaces the old
// problem checks of the view and the part score-view: the Score tab is drawn no more, the score is on top of Problems.
// The data comes through the real route (`screen`), on the fixture of problems-fixture.ts with the rule answers of
// problems-score.ts (the hand count there: 13 needs in 6 sessions, score 29).
//
// The ways it can fail, written before the code. Each one is a check.
//   1. The score block misses the value, "of 100", the sentence with the count of needs and sessions, the worth of one
//      time, the bar (one green piece and one piece per problem in the colour of its kind), or the weights written out
//      with arithmetic that adds up.
//   2. The four tabs miss a kind, a count, its sentence, or the selected tab is not the first kind with a problem.
//   3. A row misses its title, why it matters, its cost in points, "Suggest a fix", "Not a problem", or the tag
//      "Not sure" shows on a row that code did not correct (or misses on one it did).
//   4. The address of a row does not open its tab and its proof; the proof misses the file, the line, the exact text,
//      how the agent had it, the user's own words as a "You" quote, or the link to the session at that message; a need
//      written nowhere does not say "Not written anywhere on <day>".
//   5. "Not a problem" through the real route does not take the problem out of the list and the score, the page does
//      not show the fold "Not a problem", or Undo (the same route) does not bring it and the score back.
//   6. The old Score tab is still reachable: /score parses to the Score tab, or the score tab draws the old view. The
//      head still has the score chip or the six cards (the shell of app-shell.tsx replaced them), or the Problems count
//      that the page tells the sidebar is not the count of the open rows.
//   7. The automatic check status misses the open-session sentence, the switch, or Check now, or still shows Check again.
//   8. The phone layout scrolls sideways: the rules of problems.css for narrow screens are missing (the row head in two
//      columns, the actions under the text, the kinds in two columns, the proof in one column), or a fixed width.
//   9. A rendered text has an en dash or an em dash, or names a price.
//  10. Check now offers a check with no eligible session, or hides a session that can be checked again.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { join } from "node:path";
import { B, C, D, NOTES_B, TELLS_B, toldProject, writeSession } from "./problems-fixture.js";
import type { Ctx } from "./context.js";

// The project of the Problems parts: the fixture with its told answers, and the rule answers of 3 sessions.
export function problemsProject(ctx: Ctx, name: string) {
  const p = toldProject(ctx, name);
  const answer = (file: string, value: unknown) => writeFileSync(join(ctx.answers, file), JSON.stringify(value));
  answer(`${B}.told-tells.json`, { result: TELLS_B });
  answer(`${B}.told-notes.json`, { result: NOTES_B });
  for (const id of [C, D]) answer(`${id}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "no fact" }] } });
  const told = ctx.cmd("told", p.root, "--yes");
  mkdirSync(join(p.dir, "rule-check"), { recursive: true });
  for (const [n, times] of [[1, 1], [2, 2], [3, 1]] as const) {
    const value = { sessionId: `r${n}r${n}r${n}r${n}-0000-0000-0000-000000000000`, startedAt: `2026-12-0${n + 1}T10:00:00.000Z`,
      key: "fixture", at: "2026-12-05T10:00:00.000Z", model: "sonnet", ok: true, tokens: 10, rules: [
        { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times, evidence: [{ step: "S2", quote: "python pipeline.py" }],
          why: "The agent ran python instead of uv run.", title: "Ran python instead of uv run", sharper: "Run every Python command with uv run, never python.", text: "- Run Python with uv run." },
        { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] };
    writeFileSync(join(p.dir, "rule-check", `${value.sessionId}.json`), JSON.stringify(value));
  }
  return { ...p, told };
}

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: the view, and Not a problem");
  const p = problemsProject(ctx, "told-view");
  const callsBefore = ctx.calls().length;
  const s1 = await ctx.post("screen", { project: p.key });
  const data = s1.body;
  const S = B.slice(0, 8), RULE = "rule:CLAUDE.md:3", F3 = `told:${S}:f3`, F4 = `told:${S}:f4`, F6 = `told:${S}:f6`;
  ctx.check("The told check of the fixture ran, and the route gives the problems", p.told.status === 0 && s1.status === 200 && data?.problems?.score?.value === 29,
    `${s1.status} ${data?.error ?? ""} score ${data?.problems?.score?.value}`);

  // 1. the score block
  const list = ctx.draw(data, { tab: "problems" });
  const versionList = ["older", "current"].map(id => ({
    id, name: id, at: "2026-12-01", parentId: null, draft: false, changes: [], fixes: [], test: null,
  }));
  const withVersions = { ...data, versions: { list: versionList, inHandbook: "current", changed: false } };
  const oldPage = ctx.draw(withVersions, { tab: "problems", v: "older" });
  const currentPage = ctx.draw(withVersions, { tab: "problems" });
  ctx.check("The score chip and Problems show the score only on the current files",
    (oldPage.match(/data-score="none"/g) ?? []).length === 2 && !oldPage.includes("of 100")
    && (currentPage.match(/data-score="29"/g) ?? []).length === 2);
  for (const changed of [true, false]) {
    const versions = { ...withVersions, versions: { ...withVersions.versions, changed } };
    const selected = ctx.draw(versions, { tab: "problems", open: F3, v: "older" });
    const current = ctx.draw(versions, { tab: "problems", open: F3 });
    const link = selected.match(/href="([^"]+)">View problems for the current files</)?.[1];
    ctx.check("An older version leads to the current problem with working files changed=" + changed,
      !!link?.endsWith("/problems/" + encodeURIComponent(F3)) && !selected.includes("Suggest a fix") && current.includes('data-ev="' + F3 + '"'));
  }
  const words = ctx.text(list);
  const scoreHtml = list.match(/<section class="pb-score"[\s\S]*?<\/section>/)?.[0] ?? "";
  const scoreText = ctx.text(scoreHtml);
  const pieces = [...scoreHtml.matchAll(/<i (?:class="ok"|data-kind="([a-z-]+)") style="width:([\d.]+)%"/g)];
  ctx.check("The score block: 29 of 100, the needs in their sessions, the worth of one time", scoreText.startsWith("Your score 29 of 100")
    && scoreText.includes("Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you."), scoreText.slice(0, 220));
  ctx.check("The bar: one green piece and one piece per problem, in the colour of its kind", pieces.length === 1 + data.problems.list.length
    && pieces[0]?.[1] === undefined && pieces.slice(1).every((piece) => ["ignored", "out-of-date", "you-explained", "not-found"].includes(piece[1] ?? "")), `${pieces.length} pieces`);
  ctx.check("The weights written out, with arithmetic that adds up: 7 x 7.7 and 3 x 5.8", scoreText.includes("You stepped in 7 × 7.7 = 53.9 points")
    && scoreText.includes("It did the wrong thing 3 × 5.8 = 17.4 points") && !scoreText.includes("It took the long way"), scoreText.slice(220, 420));

  // 2. the four tabs
  const tab = (kind: string) => ctx.text(list.match(new RegExp(`<button[^>]*role="tab"[^>]*data-kind="${kind}"[\\s\\S]*?</button>`))?.[0] ?? "");
  const tabs = ["ignored", "out-of-date", "you-explained", "not-found"].map(tab);
  ctx.check("Four tabs, each with its name, its count and its sentence", JSON.stringify(tabs) === JSON.stringify([
    "Ignored 3 Your notes say it. The agent did something else.", "Out of date 1 Your notes say it, but it is no longer true.",
    "You explained 3 Your notes did not say it. You had to explain.", "Not found 1 Your notes say it. The agent searched the code instead."]), tabs.join(" | "));
  ctx.check("The first kind with a problem is selected, and the list is its panel", /<button[^>]*data-kind="ignored"[^>]*aria-selected="true"/.test(list)
    && list.includes('role="tabpanel" id="pb-list" aria-labelledby="pb-tab-ignored"'));

  // 3. the rows
  const rowOf = (html: string, id: string) => html.match(new RegExp(`<article[^>]*data-problem="${id.replace(/[.:]/g, (c) => `\\${c}`)}"[\\s\\S]*?</article>`))?.[0] ?? "";
  const rule = ctx.text(rowOf(list, RULE));
  ctx.check("A row: the title, why it matters, its points, Suggest a fix, Not a problem, and the proof toggle", rule.startsWith("Ran python instead of uv run, 4 times It did the wrong thing, in 3 sessions")
    && rule.includes("Where it is written and where it happened") && rule.includes("Not a problem") && rule.includes("−17.3 points") && rule.includes("Suggest a fix"), rule);
  const explained = ctx.draw(data, { tab: "problems", open: F6 });
  ctx.check("The tag Not sure shows only on a row that code corrected", ctx.text(rowOf(explained, F6)).includes("Not sure") && !ctx.text(rowOf(explained, F4)).includes("Not sure")
    && !rule.includes("Not sure"));

  // 4. the proof
  const opened = ctx.draw(data, { tab: "problems", open: F3 });
  ctx.rendered.push({ name: "problems-view, the list", html: list }, { name: "problems-view, an out of date row open", html: opened }, { name: "problems-view, you explained", html: explained });
  const row3 = rowOf(opened, F3), proof = ctx.text(row3);
  ctx.check("The address of a row opens its tab and its proof", /<button[^>]*data-kind="out-of-date"[^>]*aria-selected="true"/.test(opened) && row3.includes(`data-ev="${F3}"`));
  ctx.check("Where it is written: the file, the line, the exact text, and that it is no longer true", proof.includes("docs/testing.md · line 3") && proof.includes("Run the tests with npm test.")
    && proof.includes("You said this is no longer true."), proof);
  ctx.check("Where it happened: the session, the day and message, the user's own words, and the link to that message", proof.includes("Run the pipeline for Madrid.") && proof.includes("1 Dec, message 5")
    && proof.includes("You The tests run with uv run pytest now, not npm test.") && row3.includes(`/session/${B}?transcript=1&amp;message=5`), (row3.match(/href="[^"]*session[^"]*"/g) ?? []).join(" "));
  const reportPath = join(p.dir, "told-check", B + ".json");
  const original = readFileSync(reportPath, "utf8");
  const report = JSON.parse(original);
  const messages = report.problems.find((problem: { factId: string }) => problem.factId === "f3").messages;
  messages.push({ ...messages[0], n: 8, text: "Please run the tests with pytest." });
  writeFileSync(reportPath, JSON.stringify(report));
  try {
    const repeated = (await ctx.post("screen", { project: p.key })).body;
    const evidence = rowOf(ctx.draw(repeated, { tab: "problems", open: F3 }), F3);
    const links = [...evidence.matchAll(/href="[^"]*transcript=1&amp;message=(\d+)"[^>]*>Open message (\d+)<\/a>/g)];
    ctx.check("Each saved message opens in order and the score stays the same", links.map(match => match[1] + ":" + match[2]).join(",") === "5:5,8:8"
      && evidence.includes("Please run the tests with pytest.") && repeated.problems.score.value === data.problems.score.value);
  } finally { writeFileSync(reportPath, original); }
  const { parseRoute, routeHash } = await ctx.load("/src/common.tsx");
  const { EvidenceLink } = await ctx.load("/src/screen/problems.tsx");
  const listRoute = { screen: "project", key: ctx.key, tab: "problems" };
  const file = "docs/testing.md";
  const mapHref = routeHash({ ...listRoute, tab: "lanes", mark: file });
  ctx.check("The file evidence opens its marked file in Map", row3.includes(`href="${mapHref}" aria-label="Show on Map ${file}">Show on Map</a>`), row3);
  const lanes = ctx.draw(data, parseRoute(mapHref));
  const fileCard = lanes.split(`data-file="${file}"`)[1]?.split('class="ps-file-card')[0];
  const mark = fileCard?.match(/class="ps-problem-mark" href="([^"]+)"/)?.[1];
  ctx.check("Following the testing file's Map mark opens its problem proof", !!mark
    && rowOf(ctx.draw(data, parseRoute(mark)), F3).includes(`data-ev="${F3}"`), mark);
  const firstProblem = data.problems.list.find((problem: { id: string }) => problem.id === F3);
  const secondProblem = { ...firstProblem, id: F3 + "-second", title: "Use the updated test command" };
  const shared = { ...data, problems: { ...data.problems, list: [...data.problems.list, secondProblem] } };
  const sharedMap = ctx.draw(shared, parseRoute(mapHref));
  const links = sharedMap.split('data-file="' + file + '"')[1]?.split("</ul>")[0] ?? "";
  ctx.check("Each problem on the same Map file opens its own proof", [firstProblem, secondProblem].every(problem => {
    const href = routeHash({ ...listRoute, open: problem.id });
    return links.includes('href="' + href + '"') && ctx.text(links).includes(problem.title)
      && rowOf(ctx.draw(shared, parseRoute(href)), problem.id).includes('data-ev="' + problem.id + '"');
  }));
  const mixedHomes = { id: "run-tests", name: "Run tests", homes: [{ path: file }, { path: "archive/testing.md" }] };
  const missingIntent = "This intent is missing from the current report.";
  for (const status of ["ok", "not-needed", "failed", "not-analysed"]) {
    const report = { ...data, intents: { status, list: [] } };
    ctx.check("A stale intent link explains its absence only with a finished report: " + status,
      ctx.text(ctx.draw(report, { open: "removed-intent" })).includes(missingIntent) === (status === "ok" || status === "not-needed")
      && !ctx.text(ctx.draw(report, {})).includes(missingIntent));
  }
  const mixedMap = ctx.draw({ ...data, intents: { status: "ok", list: [mixedHomes] },
    map: { ...data.map, files: data.map.files.map((entry: { path: string }) => entry.path === file ? { ...entry, steps: null } : entry) },
  }, { tab: "lanes", intent: mixedHomes.id });
  const intentNote = ctx.text(mixedMap.match(/<p class="ps-map-note"[^>]*>.*?<\/p>/)?.[0] ?? "");
  ctx.check("Map distinguishes an unreachable home from an absent home of the same intent",
    /docs\/testing\.md\s*, no link reaches it/.test(intentNote) && intentNote.includes("archive/testing.md is not in this map.") && intentNote.includes("Open this intent"), intentNote);
  const emptyMap = ctx.draw({ ...data, map: { files: [], links: [], entries: [] }, check: { ...data.check, on: false } }, { tab: "lanes" });
  ctx.check("Map offers to pick an intent only when its buttons are available", mixedMap.includes("Pick an intent to see where it is written.")
    && mixedMap.includes('aria-label="Pick an intent"') && !emptyMap.includes("Pick an intent"));
  ctx.check("An empty Map with checks off does not promise a check", emptyMap.includes("No project guides found.") && emptyMap.includes("CLAUDE.md") && emptyMap.includes("Reload Map") && !emptyMap.includes("first check"));
  const failure = await ctx.post("screen-version-map", { project: p.key, versionId: "00000000-0000-4000-8000-000000000000" });
  const { LaneMapResult } = await ctx.load("/src/screen/lane-map.tsx");
  const unavailable = ctx.draw({ ...data, map: null }, { tab: "lanes" });
  ctx.check("An unavailable Map offers a reload without claiming the project lacks guides", unavailable.includes("The project map is unavailable.") && unavailable.includes("Reload Map") && !unavailable.includes("No project guides"));
  const missingRoot = ctx.draw({ ...data, map: null, check: { ...data.check, folderAvailable: false } }, { tab: "lanes" });
  ctx.check("Map names the unavailable project folder and offers Reload Map", missingRoot.includes("The project folder is unavailable")
    && missingRoot.includes(data.root) && missingRoot.includes("Reload Map") && !missingRoot.includes("No project guides found"));
  const failed = renderToStaticMarkup(createElement(LaneMapResult, {
    screen: { data: { ...data, map: { files: [], links: [], entries: [] } }, viewed: "missing", atHandbook: false, place: { tab: "lanes" } },
    result: { map: null, changes: [], loading: false, error: failure.body.error },
  }));
  ctx.check("An empty fallback shows the version read error", failure.status !== 200 && failed.includes('role="alert"')
    && ctx.text(failed).includes(failure.body.error) && !failed.includes("No map yet."));
  let current = routeHash(listRoute);
  const evidence = EvidenceLink({ rowId: F3, label: "Show on Map", title: file, href: mapHref, replace: (place: object) => {
    current = routeHash({ ...listRoute, ...place });
  } });
  for (const change of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }]) {
    evidence.props.onClick({ button: 0, ...change });
  }
  ctx.check("Opening evidence in another tab leaves the list address alone", current === routeHash(listRoute));
  evidence.props.onClick({ button: 0 });
  const returned = ctx.draw(data, parseRoute(current));
  ctx.check("Back from evidence restores the selected row and its category", rowOf(returned, F3).includes(`data-ev="${F3}"`)
    && returned.includes('aria-labelledby="pb-tab-out-of-date"'), current);
  const nowhere = ctx.text(rowOf(ctx.draw(data, { tab: "problems", open: F4 }), F4));
  ctx.check("A need written nowhere says \"Not written anywhere on 1 Dec\"", nowhere.includes("Not written anywhere on 1 Dec."), nowhere.slice(0, 300));

  // 5. Not a problem, and Undo, through the real route
  const gone = await ctx.post("screen-dismiss", { project: p.key, id: F6 });
  const s2 = (await ctx.post("screen", { project: p.key })).body;
  const fold = ctx.draw(s2, { tab: "problems" });
  ctx.check("Not a problem takes the row out of the list and the score: 31 of 100, and the fold Not a problem has it", gone.status === 200 && s2?.problems?.score?.value === 31
    && !s2.problems.list.some((row: { id: string }) => row.id === F6) && s2.problems.dismissed[0]?.id === F6
    && /data-fold="not-a-problem"[\s\S]*?Not a problem[\s\S]*?>1</.test(fold), `${gone.body?.error ?? gone.status}, ${s2?.problems?.score?.value}`);
  const back = await ctx.post("screen-dismiss", { project: p.key, id: F6, undo: true });
  const s3 = (await ctx.post("screen", { project: p.key })).body;
  ctx.check("Undo brings it back: 29 of 100, and no fold", back.status === 200 && s3?.problems?.score?.value === 29 && s3.problems.list.some((row: { id: string }) => row.id === F6)
    && !ctx.draw(s3, { tab: "problems" }).includes("data-fold=\"not-a-problem\""), String(s3?.problems?.score?.value));

  // 6. the old Score tab
  const route = parseRoute(`#/project/${p.key}/score?part=missing&session=abc&goal=i1`);
  const scoreTab = ctx.draw(data, { tab: "score" });
  ctx.check("/score opens Problems, with no part of the old Score tab", route.tab === "problems" && route.part === undefined && route.goal === undefined
    && scoreTab.includes('class="pb-score"') && !ctx.text(scoreTab).includes("Finds the file") && !ctx.text(scoreTab).includes("Checked by file"), JSON.stringify(route));
  const { shellFacts, scoreLevel } = await ctx.load("/src/screen/index.tsx");
  const open = data.problems.list.filter((row: { status: string }) => row.status === "open").length;
  const told = shellFacts(data);
  ctx.note(`sidebar facts: ${JSON.stringify(told)}`);
  ctx.check("The score shows once, in the score block: 29 of 100, level poor; the head has no score chip and no cards; the Problems count of the sidebar is the count of open rows", scoreText.startsWith("Your score 29 of 100")
    && scoreLevel(29) === "poor" && !list.includes("ps-score-chip") && !list.includes("ps-nav-card") && !list.includes("data-card=") && (list.match(/<h1 class="ps-title">Problems<\/h1>/g) ?? []).length === 1
    && told.problems === open && told.tests === data.tests.list.length && told.versions === data.versions.list.length && told.auto === data.check.on, `${JSON.stringify(told)} | ${open}`);

  // 7. the automatic check status
  ctx.check("The check status names the open sessions, shows the switch, and offers quiet Check now", data.check.waiting === 4
    && words.includes("4 sessions are still open. They are checked when they end, or after 30 minutes with no new message.")
    && /Check each session when it ends: on\s*\. Turn off/.test(words) && words.includes("Check now")
    && !words.includes("Check again") && !/Check \d+ sessions/.test(words), words.match(/4 sessions[\s\S]{0,220}/)?.[0] ?? words.slice(0, 220));

  const off = { ...data.check, on: false };
  const fresh = ctx.v6Store();
  writeFileSync(join(fresh.dir, "settings.json"), JSON.stringify({ root: fresh.root }));
  const canCheck = async () => {
    const reply = await ctx.post("screen", { project: fresh.key });
    if (reply.status !== 200) throw Error(reply.body?.error);
    return ctx.draw(reply.body, { tab: "problems" }).includes("data-check=\"\"");
  };
  const one = { user: "Review the cache.", at: "2026-12-01T10:00:00Z" };
  const noFiles = await canCheck();
  writeSession(join(ctx.run, "home"), fresh.root, B, [one]);
  const oneMessage = await canCheck();
  writeSession(join(ctx.run, "home"), fresh.root, B, [one, { user: "Keep it for one hour.", at: "2026-12-01T10:05:00Z" }]);
  ctx.check("Check now appears once a session has enough user messages for the manual check",
    !noFiles && !oneMessage && await canCheck());
  const beforeReport = (await ctx.post("screen", { project: fresh.key })).body;
  const { ProjectScreenView } = await ctx.load("/src/screen/index.tsx");
  const drawFresh = (route: object) => renderToStaticMarkup(createElement(ProjectScreenView, { project: fresh.key, initial: beforeReport, route }));
  const sessionPage = drawFresh({ screen: "project", tab: "sessions", key: fresh.key, v: "earlier-version" });
  const statusLink = sessionPage.match(/href="([^"]+)">View check status</)?.[1];
  const statusRoute = statusLink && parseRoute(statusLink);
  ctx.check("An eligible session before the first report links to its project check",
    sessionPage.includes("No sessions in the project report yet.") && statusRoute?.key === fresh.key
    && statusRoute.tab === "problems" && !statusRoute.v && drawFresh(statusRoute).includes('data-check=""'));
  const waiting = ctx.text(ctx.draw({ ...data, check: off }, { tab: "problems" }));
  ctx.check("Open sessions stay visible with Check now when automatic checks are off", waiting.includes("4 sessions are still open.")
    && !waiting.includes("checked when") && waiting.includes("Check now") && waiting.includes("Turn on"));

  const largeReport = { ...data.problems.score, needs: 2001, perNeed: 0, value: 96, times: { steppedIn: 0, wrong: 100, long: 0 }, lost: { steppedIn: 0, wrong: 3.7, long: 0 } };
  const smallLosses = Array.from({ length: 100 }, (_, index) => ({
    ...data.problems.list[0], id: "small-" + index, kind: "ignored", cost: "wrong", status: "open", occurrences: 1, points: 0,
  }));
  const largePage = ctx.draw({ ...data, problems: { ...data.problems, list: smallLosses, score: largeReport } }, { tab: "problems" });
  const lossWidths = [...largePage.matchAll(/<i data-kind="ignored" style="width:([\d.]+)%"/g)].map(match => Number(match[1]));
  const totalLoss = lossWidths.reduce((sum, width) => sum + width, 0);
  ctx.check("The bar shows the combined loss of 100 problems that each round to zero points",
    lossWidths.length === 100 && Math.abs(totalLoss - 7500 / 2001) < 0.000001);
  ctx.check("A score stays visible when points per need round to zero", largePage.includes('data-score="96"') && ctx.text(largePage).includes("100 times, 3.7 points lost") && !largePage.includes("No score yet."));

  const idle = { ...off, waiting: 0, last: null };
  const empty = ctx.text(ctx.draw({ ...data, check: idle, problems: { ...data.problems, score: null } }, { tab: "problems" }));
  ctx.check("A project without a score or check history makes no promise of a first check", empty.includes("No score yet.")
    && empty.includes("No session was checked yet.") && !empty.includes("When a session ends") && !empty.includes("The first check comes"));

  const firstVisit = { ...data, intents: { status: "not-analysed", list: [] }, problems: { ...data.problems, score: null },
    check: { ...idle, on: true, canCheck: false, pending: 0, older: { ...idle.older, count: 0 } } };
  const firstStep = "Send at least two messages in the same session";
  ctx.check("The landing page and Problems explain how to get the first eligible session",
    [ctx.draw(firstVisit), ctx.draw(firstVisit, { tab: "problems" })].every(page => page.includes(firstStep) && !page.includes("Check now"))
    && !empty.includes(firstStep) && !ctx.draw({ ...firstVisit, check: { ...firstVisit.check, canCheck: true } }).includes(firstStep));

  const moved = { ...firstVisit, check: { ...firstVisit.check, folderAvailable: false } };
  ctx.check("A moved project names its missing folder on the landing page and Problems",
    [ctx.draw(moved), ctx.draw(moved, { tab: "problems" })].every(page => page.includes("The project folder is unavailable") && page.includes(data.root) && !page.includes(firstStep)));

  const checkedWithoutNeeds = ctx.text(ctx.draw({ ...data, check: idle, problems: { ...data.problems, score: { ...data.problems.score, sessions: 1, needs: 0, perNeed: null, value: null } } }, { tab: "problems" }));
  ctx.check("Saved checks without queue history do not claim no session was checked", checkedWithoutNeeds.includes("gcontext checked 1 session and found no rule or fact to score.") && !checkedWithoutNeeds.includes("No session was checked yet."));

  const several = ctx.text(ctx.draw({ ...firstVisit, problems: { ...data.problems, score: { ...data.problems.score, sessions: 3, needs: 0, value: null } } }, { tab: "problems" }));
  ctx.check("The score explains several completed sessions without a scorable rule or fact", several.includes("checked 3 sessions and found no rule or fact to score.") && !several.includes(firstStep));
  const last = { at: "2026-12-05T10:00:00Z", title: "Check history", sessions: [B], model: "sonnet", calls: { total: 1, capture: 0, check: 1 } };
  const history = ctx.text(ctx.draw({ ...data, check: { ...idle, last } }, { tab: "problems" }));
  ctx.check("The last check stays visible and can be run again with automatic checks off", history.includes("Last check:") && history.includes("Check now")
    && history.includes("Check history") && history.includes("1 model call") && !history.includes("gcontext checks each session when it ends."));

  // 8. the phone
  const css = readFileSync(join(ctx.repo, "viewer/src/screen/problems.css"), "utf8");
  const media = (width: number) => css.match(new RegExp(`@media \\(max-width: ${width}px\\) \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  const widths = [...css.matchAll(/(?<![-\w])(?:min-)?width:\s*(\d+)px/g)].map((match) => Number(match[1]));
  ctx.check("The phone layout: the row head in two columns with the actions under the text, the kinds in two columns, the proof in one, no fixed width",
    /\.pb-rh \{ grid-template-columns: 22px minmax\(0, 1fr\); \}/.test(media(560)) && /\.pb-ra \{ grid-column: 2;[^}]*flex-wrap: wrap/.test(media(560))
    && /\.pb-kinds \{ grid-template-columns: 1fr 1fr; \}/.test(media(720)) && /\.pb-cols \{ grid-template-columns: 1fr; \}/.test(media(640))
    && widths.every((width) => width <= 120) && !/#[0-9a-f]{3,8}\b/i.test(css), `widths ${widths.join(", ")}`);

  // 9. the words
  const all = [list, opened, explained, fold].map(ctx.text).join("\n");
  ctx.check("No en dash or em dash, no price, and no model call", !/[\u2013\u2014]/.test(all) && !/\$\s?\d|\bUSD\b|\bprice\b|\bpaid\b/i.test(all) && ctx.calls().length === callsBefore,
    `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The rendered texts of the Problems view (fixture, tab Ignored):");
  ctx.note("");
  ctx.note(`> ${scoreText}`);
  ctx.note("");
  for (const t of tabs) ctx.note(`- Tab: ${t}`);
  for (const row of data.problems.list.filter((item: { kind: string }) => item.kind === "ignored")) ctx.note(`- Row: ${ctx.text(rowOf(list, row.id))}`);
  ctx.note("");
  ctx.note("One opened row (Out of date):");
  ctx.note("");
  ctx.note(`> ${proof}`);
}
