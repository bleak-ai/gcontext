// Part "problems-view": Home and the Problems page, read only, and "Not a problem" (the plain redesign, phase 2 of
// .handoff/redesign-plan.md). The score is on Home, under "How it is computed"; the problems are a table with a filter by
// status and a side panel per row. The data comes through the real route (`screen`), on the fixture of
// problems-fixture.ts with the rule answers of problems-score.ts (the hand count there: 13 needs in 6 sessions, score 29).
//
// The ways it can fail, written before the code. Each one is a check.
//   1. Home misses the four numbers, or they do not match the Problems table (the open rows, the sum of their points,
//      the fixes that wait). "How it is computed" misses the value, "of 100", the sentence with the count of needs and
//      sessions, the worth of one time, the bar (one piece for the points kept and one piece per problem), or the
//      weights written out with arithmetic that adds up; or it is open on Home before the person asks, or closed on /score.
//   2. The filters miss Open, Fixed, waiting, Confirmed, Dismissed or All, or a count; Open is not the filter of a plain
//      address; the table is not sorted by points, or a kind shows as something else than its word.
//   3. A row misses its title, kind, handbook file, sessions, cost or status; its panel misses why it matters,
//      "Costs N points", Apply change, Edit, "Not a problem"; or the tag "Not sure" shows on a row that code did not
//      correct (or misses on one it did).
//   4. The address of a row does not open its panel and its proof; the proof misses the file, the line, the exact text,
//      how the agent had it, the user's own words as a "You" quote, or the link to the session at that message; a need
//      written nowhere does not say "Not written anywhere on <day>".
//   5. "Not a problem" through the real route does not take the problem out of the open rows and the score, the filter
//      Dismissed does not list it with Put back, or Undo (the same route) does not bring it and the score back.
//   6. /score draws the old Score tab, or opens something else than Home with the score. The head has a score chip or
//      the six cards (the shell of app-shell.tsx replaced them), or the Problems count that the page tells the sidebar
//      is not the count of the open rows.
//   7. The automatic check status on Home misses the open-session sentence, the switch, or Check now, or still shows
//      Check again. The Problems page does not link to it.
//   8. The phone layout scrolls sideways: the table does not scroll inside its frame, the panel is not a full page, or a
//      fixed width outside the table.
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

  // 1. Home: the numbers, and how the score is computed
  const list = ctx.draw(data, { tab: "problems" });
  const home = ctx.draw(data);
  const how = ctx.draw(data, { tab: "score" });
  const versionList = ["older", "current"].map(id => ({
    id, name: id, at: "2026-12-01", parentId: null, draft: false, changes: [], fixes: [], test: null,
  }));
  const withVersions = { ...data, versions: { list: versionList, inHandbook: "current", changed: false } };
  const oldPage = ctx.draw(withVersions, { tab: "problems", v: "older" });
  const currentPage = ctx.draw(withVersions, { tab: "problems" });
  ctx.check("Problems shows the table only on the current files",
    (oldPage.match(/data-score="none"/g) ?? []).length === 1 && !oldPage.includes("<table") && currentPage.includes('class="kit-table pb-table"'));
  for (const changed of [true, false]) {
    const versions = { ...withVersions, versions: { ...withVersions.versions, changed } };
    const selected = ctx.draw(versions, { tab: "problems", open: F3, v: "older" });
    const current = ctx.draw(versions, { tab: "problems", open: F3 });
    const link = selected.match(/href="([^"]+)">View problems for the current files</)?.[1];
    ctx.check("An older version leads to the current problem with working files changed=" + changed,
      !!link?.endsWith("/problems/" + encodeURIComponent(F3)) && !selected.includes("Apply change") && current.includes('data-ev="' + F3 + '"'));
  }
  const words = ctx.text(home);
  const trs = (html: string) => [...html.matchAll(/<tr [^>]*data-problem="([^"]+)" data-status="([a-z]+)"[\s\S]*?<\/tr>/g)].map((match) => ({ id: match[1]!, status: match[2]!, text: ctx.text(match[0]) }));
  const openRows = data.problems.list.filter((row: { status: string }) => row.status === "open");
  const openPoints = Math.round(openRows.reduce((sum: number, row: { points: number }) => sum + row.points, 0) * 10) / 10;
  const metrics = ctx.text(home.match(/<div class="kit-metrics">[\s\S]*?(?=<div class="home-cols"|<p class="home-noscore"|<section class="home-how")/)?.[0] ?? "");
  ctx.check("Home: four numbers, and they match the Problems table: the score, the sessions checked, the open rows with their points, the fixes that wait",
    metrics.startsWith("Score 29 Poor How it is computed Sessions checked 6") && metrics.includes(`Open problems ${openRows.length} cost ${openPoints} points`)
    && metrics.includes("Fixes waiting 0") && trs(list).length === openRows.length && trs(list).every((row) => row.status === "open"), metrics);
  ctx.check("How it is computed is closed on Home and open on /score", !home.includes('class="home-how"') && home.includes('aria-expanded="false" aria-controls="home-how" data-score-how=""')
    && how.includes('class="home-how"') && how.includes('aria-expanded="true"'));
  const scoreHtml = how.match(/<section class="home-how"[\s\S]*?<\/section>/)?.[0] ?? "";
  const scoreText = ctx.text(scoreHtml);
  const pieces = [...scoreHtml.matchAll(/<i (?:class="ok"|data-kind="([a-z-]+)") style="width:([\d.]+)%"/g)];
  ctx.check("How it is computed: 29 of 100, the needs in their sessions, the worth of one time", scoreText.startsWith("29 of 100. ")
    && scoreText.includes("Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you."), scoreText.slice(0, 220));
  ctx.check("The bar: one piece for the points kept and one piece per problem", pieces.length === 1 + data.problems.list.length
    && pieces[0]?.[1] === undefined && pieces.slice(1).every((piece) => ["ignored", "out-of-date", "you-explained", "not-found"].includes(piece[1] ?? "")), `${pieces.length} pieces`);
  ctx.check("The weights written out, with arithmetic that adds up: 7 x 7.7 and 3 x 5.8", scoreText.includes("You stepped in 7 × 7.7 = 53.9 points")
    && scoreText.includes("It did the wrong thing 3 × 5.8 = 17.4 points") && !scoreText.includes("It took the long way"), scoreText.slice(220, 420));

  // 2. the filters, and the table
  const filters = ctx.text(list.match(/<div class="kit-segmented"[\s\S]*?<\/div>/)?.[0] ?? "");
  const all = data.problems.list.length + data.problems.dismissed.length;
  const countOf = (status: string) => [...data.problems.list, ...data.problems.dismissed].filter((row: { status: string }) => row.status === status).length;
  const tabs = [`Open ${countOf("open")}`, `Fixed, waiting ${countOf("waiting")}`, `Confirmed ${countOf("held")}`, `Dismissed ${countOf("dismissed")}`, `All ${all}`];
  ctx.check("Six filters, each with its count: Open, Fixed, waiting, Confirmed, Dismissed, All", filters === tabs.join(" "), filters);
  ctx.check("A plain address shows the filter Open, and the table lists the open rows, the costly first", /<button type="button" aria-pressed="true">Open /.test(list)
    && list.includes('data-filter="open"') && JSON.stringify(trs(list).map((row) => row.id)) === JSON.stringify(openRows.slice().sort((a: { points: number }, b: { points: number }) => b.points - a.points).map((row: { id: string }) => row.id)));
  const kindWords = [...list.matchAll(/<td class="pb-kind">([^<]*)<\/td>/g)].map((match) => match[1]);
  ctx.check("Each kind is a word: Ignored, Out of date, You explained, Not found", kindWords.length === openRows.length
    && ["Ignored", "Out of date", "You explained", "Not found"].every((word) => kindWords.includes(word)) && kindWords.every((word) => ["Ignored", "Out of date", "You explained", "Not found"].includes(word!)), kindWords.join(", "));

  // 3. the rows, and the panel of one row
  // The side panel of the row that the address opens. rowOf names it as the old proof did: the part of the page about one row.
  const rowOf = (html: string, id: string) => html.includes(`data-problem-panel="${id}"`) ? html.match(/<aside class="kit-side-pane"[\s\S]*?<\/aside>/)?.[0] ?? "" : "";
  const ruleRow = trs(list).find((row) => row.id === RULE)?.text ?? "";
  ctx.check("A row of the table: the title, the kind, the handbook file, the sessions, the cost and the status", ruleRow === "Ran python instead of uv run, 4 times Ignored CLAUDE.md 3 17.3 points Open", ruleRow);
  const rulePanel = ctx.draw(data, { tab: "problems", open: RULE });
  const rule = ctx.text(rowOf(rulePanel, RULE));
  ctx.check("Its panel: the title, the kind, the status, Costs 17.3 points (its label and value), why it matters, the proof, Apply change, Edit, Not a problem", rule.startsWith("Ran python instead of uv run, 4 times Close Ignored Status Open Costs 17.3 points")
    && rule.includes("It did the wrong thing, in 3 sessions.") && rule.includes("Where it happened") && rule.includes("Where it is written") && rule.includes("Apply change Edit Not a problem"), rule);
  const explained = ctx.draw(data, { tab: "problems", open: F6 });
  ctx.check("The tag Not sure shows only on a row that code corrected", ctx.text(rowOf(explained, F6)).includes("Not sure") && !ctx.text(rowOf(ctx.draw(data, { tab: "problems", open: F4 }), F4)).includes("Not sure")
    && !rule.includes("Not sure") && !ctx.text(list).includes("Not sure"));

  // 4. the proof
  const opened = ctx.draw(data, { tab: "problems", open: F3 });
  ctx.rendered.push({ name: "problems-view, the list", html: list }, { name: "problems-view, an out of date row open", html: opened }, { name: "problems-view, you explained", html: explained });
  const row3 = rowOf(opened, F3), proof = ctx.text(row3);
  ctx.check("The address of a row opens its panel and its proof, over the table on its filter", opened.includes('data-filter="open"') && row3.includes(`data-ev="${F3}"`) && /<tr [^>]*data-problem="told:[^"]*:f3"[^>]*aria-selected="true"/.test(opened));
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
  const { EvidenceLink } = await ctx.load("/src/problems/panel.tsx");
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
  ctx.check("Back from evidence restores the opened row and its filter", rowOf(returned, F3).includes(`data-ev="${F3}"`)
    && returned.includes('data-filter="open"'), current);
  const nowhere = ctx.text(rowOf(ctx.draw(data, { tab: "problems", open: F4 }), F4));
  ctx.check("A need written nowhere says \"Not written anywhere on 1 Dec\"", nowhere.includes("Not written anywhere on 1 Dec."), nowhere.slice(0, 300));

  // 5. Not a problem, and Undo, through the real route
  const gone = await ctx.post("screen-dismiss", { project: p.key, id: F6 });
  const s2 = (await ctx.post("screen", { project: p.key })).body;
  const fold = ctx.draw(s2, { tab: "problems", show: "dismissed" });
  const foldPanel = ctx.text(rowOf(ctx.draw(s2, { tab: "problems", open: F6 }), F6));
  ctx.check("Not a problem takes the row out of the open rows and the score: 31 of 100, and the filter Dismissed lists it", gone.status === 200 && s2?.problems?.score?.value === 31
    && !s2.problems.list.some((row: { id: string }) => row.id === F6) && s2.problems.dismissed[0]?.id === F6
    && JSON.stringify(trs(fold).map((row) => `${row.id}:${row.status}`)) === JSON.stringify([`${F6}:dismissed`]) && trs(fold)[0]!.text.endsWith("Dismissed")
    && !trs(ctx.draw(s2, { tab: "problems" })).some((row) => row.id === F6), `${gone.body?.error ?? gone.status}, ${s2?.problems?.score?.value}`);
  ctx.check("Its panel says it no longer counts, with Put back, and no Apply", foldPanel.includes("Not a problem. It no longer counts on the score. Put back") && foldPanel.includes("Does not count on the score")
    && !foldPanel.includes("Apply change"), foldPanel.slice(-200));
  const back = await ctx.post("screen-dismiss", { project: p.key, id: F6, undo: true });
  const s3 = (await ctx.post("screen", { project: p.key })).body;
  ctx.check("Undo brings it back: 29 of 100, and no fold", back.status === 200 && s3?.problems?.score?.value === 29 && s3.problems.list.some((row: { id: string }) => row.id === F6)
    && trs(ctx.draw(s3, { tab: "problems", show: "dismissed" })).length === 0 && ctx.text(ctx.draw(s3, { tab: "problems", show: "dismissed" })).includes("No problem is dismissed."), String(s3?.problems?.score?.value));

  // 6. /score
  const route = parseRoute(`#/project/${p.key}/score?part=missing&session=abc&goal=i1`);
  const scoreTab = ctx.draw(data, { tab: "score" });
  ctx.check("/score opens Home with the score, with no part of the old Score tab", route.tab === "score" && route.part === undefined && route.goal === undefined
    && scoreTab.includes('<h1 class="ps-title">Home</h1>') && scoreTab.includes('class="home-how"') && !ctx.text(scoreTab).includes("Finds the file") && !ctx.text(scoreTab).includes("Checked by file"), JSON.stringify(route));
  const { shellFacts, scoreLevel } = await ctx.load("/src/screen/index.tsx");
  const open = data.problems.list.filter((row: { status: string }) => row.status === "open").length;
  const told = shellFacts(data);
  ctx.note(`sidebar facts: ${JSON.stringify(told)}`);
  ctx.check("The score shows on Home: 29 of 100, level poor; the head has no score chip and no cards; the Problems count of the sidebar is the count of open rows", scoreText.startsWith("29 of 100. ")
    && scoreLevel(29) === "poor" && !list.includes("ps-score-chip") && !list.includes("ps-nav-card") && !list.includes("data-card=") && (list.match(/<h1 class="ps-title">Problems<\/h1>/g) ?? []).length === 1
    && told.problems === open && told.tests === data.tests.list.length && told.versions === data.versions.list.length && told.auto === data.check.on, `${JSON.stringify(told)} | ${open}`);

  // 7. the automatic check status
  ctx.check("The check status names the open sessions, shows the switch, and offers quiet Check now", data.check.waiting === 4
    && words.includes("4 sessions are still open. They are checked when they end, or after 30 minutes with no new message.")
    && /Check each session when it ends: on\s*\. Turn off/.test(words) && words.includes("Check now")
    && !words.includes("Check again") && !/Check \d+ sessions/.test(words), words.match(/4 sessions[\s\S]{0,220}/)?.[0] ?? words.slice(0, 220));
  const homeLink = list.match(/<p class="pb-checkline"[\s\S]*?<\/p>/)?.[0] ?? "";
  ctx.check("The Problems page links to the check on Home, and has no check status of its own", ctx.text(homeLink) === "Score 29 of 100. The score and the check of your sessions are on Home ."
    && homeLink.includes(`href="#/project/${encodeURIComponent(ctx.key)}"`) && !list.includes("data-check-status"), homeLink);

  const off = { ...data.check, on: false };
  const fresh = ctx.v6Store();
  writeFileSync(join(fresh.dir, "settings.json"), JSON.stringify({ root: fresh.root }));
  const canCheck = async () => {
    const reply = await ctx.post("screen", { project: fresh.key });
    if (reply.status !== 200) throw Error(reply.body?.error);
    return ctx.draw(reply.body).includes("data-check=\"\"");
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
    && statusRoute.tab === undefined && !statusRoute.v && drawFresh(statusRoute).includes('data-check=""'));
  const waiting = ctx.text(ctx.draw({ ...data, check: off }));
  ctx.check("Open sessions stay visible with Check now when automatic checks are off", waiting.includes("4 sessions are still open.")
    && !waiting.includes("checked when") && waiting.includes("Check now") && waiting.includes("Turn on"));

  const largeReport = { ...data.problems.score, needs: 2001, perNeed: 0, value: 96, times: { steppedIn: 0, wrong: 100, long: 0 }, lost: { steppedIn: 0, wrong: 3.7, long: 0 } };
  const smallLosses = Array.from({ length: 100 }, (_, index) => ({
    ...data.problems.list[0], id: "small-" + index, kind: "ignored", cost: "wrong", status: "open", occurrences: 1, points: 0,
  }));
  const largePage = ctx.draw({ ...data, problems: { ...data.problems, list: smallLosses, score: largeReport } }, { tab: "score" });
  const lossWidths = [...largePage.matchAll(/<i data-kind="ignored" style="width:([\d.]+)%"/g)].map(match => Number(match[1]));
  const totalLoss = lossWidths.reduce((sum, width) => sum + width, 0);
  ctx.check("The bar shows the combined loss of 100 problems that each round to zero points",
    lossWidths.length === 100 && Math.abs(totalLoss - 7500 / 2001) < 0.000001);
  ctx.check("A score stays visible when points per need round to zero", largePage.includes('data-score="96"') && ctx.text(largePage).includes("100 times, 3.7 points lost") && !largePage.includes("No score yet."));

  const idle = { ...off, waiting: 0, last: null };
  const empty = ctx.text(ctx.draw({ ...data, check: idle, problems: { ...data.problems, score: null } }));
  ctx.check("A project without a score or check history makes no promise of a first check", empty.includes("No score yet.")
    && empty.includes("No session was checked yet.") && !empty.includes("When a session ends") && !empty.includes("The first check comes"));

  const firstVisit = { ...data, intents: { status: "not-analysed", list: [] }, problems: { ...data.problems, score: null },
    check: { ...idle, on: true, canCheck: false, pending: 0, older: { ...idle.older, count: 0 } } };
  const firstStep = "Send at least two messages in the same session";
  const firstProblems = ctx.draw(firstVisit, { tab: "problems" });
  ctx.check("Home explains how to get the first eligible session, and Problems links there",
    ctx.draw(firstVisit).includes(firstStep) && !ctx.draw(firstVisit).includes("Check now") && firstProblems.includes("data-home-check") && !firstProblems.includes("Check now")
    && !empty.includes(firstStep) && !ctx.draw({ ...firstVisit, check: { ...firstVisit.check, canCheck: true } }).includes(firstStep));

  const moved = { ...firstVisit, check: { ...firstVisit.check, folderAvailable: false } };
  ctx.check("A moved project names its missing folder on Home",
    ctx.draw(moved).includes("The project folder is unavailable") && ctx.draw(moved).includes(data.root) && !ctx.draw(moved).includes(firstStep));

  const checkedWithoutNeeds = ctx.text(ctx.draw({ ...data, check: idle, problems: { ...data.problems, score: { ...data.problems.score, sessions: 1, needs: 0, perNeed: null, value: null } } }));
  ctx.check("Saved checks without queue history do not claim no session was checked", checkedWithoutNeeds.includes("gcontext checked 1 session and found no rule or fact to score.") && !checkedWithoutNeeds.includes("No session was checked yet."));

  const several = ctx.text(ctx.draw({ ...firstVisit, problems: { ...data.problems, score: { ...data.problems.score, sessions: 3, needs: 0, value: null } } }));
  ctx.check("The score explains several completed sessions without a scorable rule or fact", several.includes("checked 3 sessions and found no rule or fact to score.") && !several.includes(firstStep));
  const last = { at: "2026-12-05T10:00:00Z", title: "Check history", sessions: [B], model: "sonnet", calls: { total: 1, capture: 0, check: 1 } };
  const history = ctx.text(ctx.draw({ ...data, check: { ...idle, last } }));
  ctx.check("The last check stays visible and can be run again with automatic checks off", history.includes("Last check:") && history.includes("Check now")
    && history.includes("Check history") && history.includes("1 model call") && !history.includes("gcontext checks each session when it ends."));

  // 8. the phone
  const css = readFileSync(join(ctx.repo, "viewer/src/problems/problems.css"), "utf8") + readFileSync(join(ctx.repo, "viewer/src/project-home.css"), "utf8");
  const kit = readFileSync(join(ctx.repo, "viewer/src/app-shell.css"), "utf8");
  const media = (width: number) => css.match(new RegExp(`@media \\(max-width: ${width}px\\) \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  // The two tables keep a min-width, inside their frame that scrolls sideways. Every other width is small.
  const widths = [...css.replace(/(?<![-\w])\.(pb-table|home-costly) \{ min-width: \d+px; \}/g, "").matchAll(/(?<![-\w])(?:min-|max-)?width:\s*(\d+)px/g)].map((match) => Number(match[1]));
  ctx.check("The phone layout: the table scrolls inside its frame, the panel is a full page, the facts of the panel in one column, no fixed width",
    /(?<![-\w])\.pb-table \{ min-width: 720px; \}/.test(css) && /\.kit-table-frame \{ overflow-x: auto;/.test(kit) && list.includes('class="kit-table-frame pb-frame"')
    && /@media \(max-width: 560px\) \{ \.kit-side-pane \{ width: 100vw;/.test(kit) && /\.pb-facts \{ grid-template-columns: 1fr;/.test(media(560))
    && widths.every((width) => width <= 560) && !/#[0-9a-f]{3,8}\b/i.test(css), `widths ${widths.join(", ")}`);

  // 9. the words
  const allText = [list, home, how, opened, explained, fold].map(ctx.text).join("\n");
  ctx.check("No en dash or em dash, no price, no Findings and no Impact, and no model call", !/[\u2013\u2014]/.test(allText) && !/\$\s?\d|\bUSD\b|\bprice\b|\bpaid\b/i.test(allText)
    && !/\b(Findings|Impact)\b/.test(allText) && ctx.calls().length === callsBefore,
    `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The rendered texts of Home and the Problems page (fixture, filter Open):");
  ctx.note("");
  ctx.note(`> ${metrics}`);
  ctx.note("");
  ctx.note(`> ${scoreText}`);
  ctx.note("");
  for (const t of tabs) ctx.note(`- Filter: ${t}`);
  for (const row of trs(list)) ctx.note(`- Row: ${row.text}`);
  ctx.note("");
  ctx.note("One opened row (Out of date), its panel:");
  ctx.note("");
  ctx.note(`> ${proof}`);
}
