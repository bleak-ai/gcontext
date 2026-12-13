import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the Context map and the History of a project (viewer/server/health-context.ts,
// viewer/src/context-pages.tsx, the actions health-map and health-history of route.ts). It makes no model call. A small
// report, a history file, and a SQLite file of saved versions in the form that context-health writes are in a
// temporary folder. The proof checks what the actions read, that the page gets only what it draws, what the pages draw
// in each state, and the requests through the real route.
//
//   npm run e2e:context-pages   writes tests/e2e/artifacts/context-pages.md. Exit 0 only when every check passes.
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-context-pages-");
const health = join(run, "health"), project = join(run, "tides"), bare = join(run, "fresh-project");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
process.env.CONTEXT_HEALTH_HOME = health;
process.env.GCONTEXT_HEALTH_TOOL = join(run, "tool");
const write = (path: string, value: unknown) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value)); };
for (const folder of [project, bare, join(run, "data"), join(run, "tool", "bin")]) mkdirSync(folder, { recursive: true });
write(join(run, "tool", "bin", "context-health.mjs"), "process.exit(1);\n");

const { projectKey } = await import("../../viewer/server/health.js");
const { healthMap, healthHistory } = await import("../../viewer/server/health-context.js");
const key = projectKey(project), bareKey = projectKey(bare);
write(join(health, key, "settings.json"), { root: project });
write(join(health, key, "summary.json"), { at: "2026-11-24T11:34:36.579Z", shown: "score", score: 61, label: "mixed" });

// The fields are the ones of a real report. The map has a file that is not a context file, and many sessions with
// events that the page must not get.
const route = (...paths: string[]) => paths.map((path, index) => ({ path, via: index ? "link" : "start", line: index ? 3 : null }));
const ctx = [
  { path: "CLAUDE.md", tokens: 1364 }, { path: "docs/index.md", tokens: 900 }, { path: "docs/backlog.md", tokens: 6955 },
  { path: "docs/decisions/city-pages.md", tokens: 7645 }, { path: "docs/reports/seed-diff.md", tokens: 42288 },
  { path: "docs/plans/results-hub.md", tokens: 16733 }, { path: "docs/design/handoff.md", tokens: 3502 },
];
write(join(health, key, "report.json"), {
  project: { name: "tides", root: project },
  totals: { startLoadTokens: 1364, contextFiles: ctx.length, contextTokens: ctx.reduce((sum, file) => sum + file.tokens, 0) },
  startLoad: [{ scope: "project", what: "instructions", path: "CLAUDE.md", tokens: 1364, via: "project instructions" }],
  later: [{ scope: "project", what: "nested instructions", path: "docs/CLAUDE.md", tokens: 30, trigger: "the agent reads a file in docs/" }],
  contextFiles: ctx.map((file) => ({ ...file, kind: "doc", why: "linked" })),
  map: {
    totals: { brokenLinks: 2 },
    files: [
      { path: "CLAUDE.md", context: true, steps: 0, route: route("CLAUDE.md"), linkedFrom: [] },
      { path: "docs/index.md", context: true, steps: 1, route: route("CLAUDE.md", "docs/index.md"), linkedFrom: [] },
      { path: "docs/backlog.md", context: true, steps: 1, route: route("CLAUDE.md", "docs/backlog.md"), linkedFrom: [] },
      { path: "docs/decisions/city-pages.md", context: true, steps: 2, route: route("CLAUDE.md", "docs/backlog.md", "docs/decisions/city-pages.md"), linkedFrom: [] },
      { path: "docs/reports/seed-diff.md", context: true, steps: 4, route: route("CLAUDE.md", "docs/index.md", "docs/a.md", "docs/b.md", "docs/reports/seed-diff.md"), linkedFrom: [] },
      { path: "docs/plans/results-hub.md", context: true, steps: null, route: [], linkedFrom: [] },
      { path: "docs/design/handoff.md", context: true, steps: null, route: [], linkedFrom: [{ path: "docs/design/index.md", via: "mention", line: 12 }] },
      { path: "src/app.ts", context: false, steps: 2, route: [], linkedFrom: [] },
    ],
    broken: [{ source: "docs/backlog.md", line: 209, target: "dist/preview.html", raw: "../dist/preview.html" }, { source: "docs/index.md", line: 4, target: "docs/gone.md", raw: "gone.md" }, { source: "docs/index.md", line: 9, target: "../outside.md", raw: "../../outside.md" }],
  },
  needs: { sessions: [
    { sessionId: "s1", intents: [{ intentId: "i1", needs: [{ kind: "file", path: "docs/backlog.md", state: "path" }, { kind: "file", path: "docs/backlog.md", state: "path" }, { kind: "file", path: "docs/plans/results-hub.md", state: "no_path" }] },
      { intentId: "i2", needs: [{ kind: "file", path: "docs/backlog.md", state: "path" }, { kind: "file", path: "docs/old.md", state: "gone" }, { kind: "fact", text: "Keep it short" }] }] },
  ] },
  health: { v1: { score: 61, label: "mixed", shown: "score", base: { analysed: 2, total: 3, needs: 4 }, grades: { served: 35, slow: 20, searched: 30, missed: 18, total: 103 },
    penalty: { items: [{ path: "CLAUDE.md", tokens: 1364, used: true }, { path: "docs/index.md", tokens: 900, used: false }] } } },
  routes: { metrics: { directReach: { percent: 38, direct: 39, counted: 103 }, averageRoute: { steps: 1.8, needs: 85 } } },
  sessions: { totals: { sessions: 3 }, list: [
    { sessionId: "s1", title: "Seeds", startedAt: "2026-11-23T14:33:57.964Z", events: Array.from({ length: 400 }, (_, index) => ({ kind: "read", path: `secret-event-${index}.md` })), usage: { firstRequestTokens: 57085 }, totals: { reads: 15, readTokens: 24191, searches: 8 } },
    { sessionId: "s2", title: "Cities", startedAt: "2026-11-25T10:00:00.000Z", events: [], usage: { firstRequestTokens: 55000 }, totals: { reads: 2, readTokens: 2000, searches: 2 } },
    { sessionId: "s3", title: "Old", startedAt: "2026-11-12T09:00:00.000Z", events: [], usage: { firstRequestTokens: 40000 }, totals: { reads: 40, readTokens: 231685, searches: 43 } },
  ] },
});
write(join(health, key, "history.json"), [
  { at: "2026-11-23T18:49:29.850Z", kind: "report", shown: "no-data", score: null, headline: "No data (method v1).", analysed: 0, needs: 0, startLoadTokens: 5918, contextTokens: 575536 },
  { at: "2026-11-23T18:49:48.859Z", kind: "report", ignore: ["user", "skills"], shown: "no-data", score: null, headline: "No data (method v2).", analysed: 0, needs: 0, startLoadTokens: 1364, contextTokens: 565150 },
  { at: "2026-11-23T19:26:35.661Z", kind: "report", ignore: ["user", "skills"], shown: "score", score: 58, headline: "58 mixed (method v2)", analysed: 10, needs: 103, startLoadTokens: 1364, contextTokens: 565150 },
  { at: "2026-11-24T11:34:36.579Z", kind: "report", method: "v3", ignore: ["user", "skills"], shown: "score", score: 61, headline: "61 mixed (method v3)", analysed: 10, needs: 103, startLoadTokens: 1364, contextTokens: 565150 },
]);
// The saved versions, in the schema of context-health (src/ui/map-versions.mjs, user_version 4).
mkdirSync(join(health, key, "map-versions"), { recursive: true });
const db = new DatabaseSync(join(health, key, "map-versions", "versions.sqlite"));
db.exec(`CREATE TABLE versions (id TEXT PRIMARY KEY, name TEXT NOT NULL, nameKey TEXT UNIQUE NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, revision TEXT NOT NULL, fileCount INTEGER NOT NULL, snapshot TEXT NOT NULL, metadata TEXT, basis TEXT);
  CREATE TABLE questions (id TEXT PRIMARY KEY, question TEXT NOT NULL, questionKey TEXT UNIQUE NOT NULL, expected TEXT NOT NULL, metadata TEXT);
  CREATE TABLE results (versionId TEXT REFERENCES versions(id), questionId TEXT REFERENCES questions(id), data TEXT NOT NULL, PRIMARY KEY (versionId, questionId));
  CREATE TABLE refactor (slot INTEGER PRIMARY KEY CHECK (slot = 1), id TEXT UNIQUE NOT NULL, versionId TEXT NOT NULL, revision TEXT NOT NULL, startedAt TEXT NOT NULL, startingFilesHash TEXT NOT NULL, existingPaths TEXT NOT NULL, reviewedRevision TEXT);
  PRAGMA user_version = 4;`);
const addVersion = db.prepare("INSERT INTO versions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)");
addVersion.run("v1", "Original map", "original map", "2026-11-27T20:46:50.578Z", "2026-11-27T20:46:50.578Z", "r1", 7, "SNAPSHOT-OF-ALL-FILES", JSON.stringify({ score: 61, shown: "score", grades: { total: 103 } }));
addVersion.run("v2", "Guides by task", "guides by task", "2026-11-29T17:57:46.287Z", "2026-11-29T17:57:46.287Z", "r2", 8, "SNAPSHOT-OF-ALL-FILES", JSON.stringify({ score: 0, shown: "no-sessions", scoreReason: "No sessions run on this version.", parentId: "v1", source: "refactor",
  changedFiles: [{ path: "CLAUDE.md", kind: "edited" }, { path: "docs/guides/index.md", kind: "added" }, { path: "docs/PLAN.md", kind: "removed" }], appliedFixes: [{ title: "Link the plans from the start" }] }));
const addQuestion = db.prepare("INSERT INTO questions VALUES (?, ?, ?, ?, ?)");
for (const id of ["q1", "q2", "q3", "q4", "q5"]) addQuestion.run(id, `Question ${id}?`, `question ${id}?`, "answer", "{}");
const addResult = db.prepare("INSERT INTO results VALUES (?, ?, ?)");
addResult.run("v1", "q1", JSON.stringify({ status: "found", lookups: 4, elapsedMs: 9000, revision: "r1" }));
addResult.run("v1", "q2", JSON.stringify({ status: "missed", lookups: 8, elapsedMs: 25000, revision: "r1" }));
addResult.run("v1", "q3", JSON.stringify({ status: "error", error: "Claude could not start.", revision: "r1" }));
addResult.run("v1", "q4", JSON.stringify({ status: "needs-review", lookups: 5, elapsedMs: 9000, revision: "r1" }));
addResult.run("v1", "q5", JSON.stringify({ status: "not-in-context", lookups: 7, elapsedMs: 9000, revision: "r1" }));
addResult.run("v2", "q1", JSON.stringify({ status: "found-elsewhere", lookups: 3, elapsedMs: 8000, revision: "r2" }));
addResult.run("v2", "q2", JSON.stringify({ status: "correct", lookups: 2, elapsedMs: 12000, revision: "old-revision" }));
db.close();
// The files of the project now: every listed file is there and older than the report, but one file that no link
// reaches is gone (docs/plans/results-hub.md), the target of one broken link is there now (dist/preview.html), and one file
// changed after the report (docs/backlog.md). A file outside the folder of the project (../outside.md) is there too, and
// the map must not look at it.
const old = new Date("2026-11-20T10:00:00Z");
for (const path of ["CLAUDE.md", "docs/index.md", "docs/backlog.md", "docs/decisions/city-pages.md", "docs/reports/seed-diff.md", "docs/design/handoff.md", "docs/design/index.md", "dist/preview.html"]) {
  write(join(project, path), "# text\n");
  if (path !== "docs/backlog.md") utimesSync(join(project, path), old, old);
}
write(join(run, "outside.md"), "# outside\n");
// A second project: a report with no analyzed session, no history, and no saved version.
write(join(health, bareKey, "settings.json"), { root: bare });
write(join(bare, "AGENTS.md"), "# agents\n");
write(join(health, bareKey, "report.json"), { project: { name: "fresh-project", root: bare }, startLoad: [], contextFiles: [{ path: "AGENTS.md", tokens: 58 }], map: { files: [{ path: "AGENTS.md", context: true, steps: 0 }], broken: [] }, health: { v1: { shown: "no-data", base: { analysed: 0, total: 1, needs: 0 } } }, sessions: { list: [] } });

let failed = 0;
const lines: string[] = ["# Proof of the Context map and the History", "", "No model call. A report, a history file, and a SQLite file of saved versions in the form of context-health, in a temporary folder.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };

// ---------- what the actions read ----------
const map = healthMap({ project: key });
check("The start: its tokens, each file with why it loads, and the files that load later", map.start.tokens === 1364 && map.start.items[0]?.path === "CLAUDE.md" && map.start.items[0]?.why === "Project instructions" && map.start.later === 1);
check("The context files by distance: at the start, 1 link, 2 links, 3 or more, no link", map.groups.map((group) => `${group.key}:${group.files}`).join(" ") === "start:1 one:2 two:1 far:1 none:2", map.groups.map((group) => `${group.key}:${group.files}`).join(" "));
check("A group counts its tokens and lists its files, largest first", map.groups[1]?.tokens === 7855 && map.groups[1]?.list[0]?.path === "docs/backlog.md");
check("A file 2 or more links away has the files between the start and it", map.groups[3]?.list[0]?.route?.join(" > ") === "docs/index.md > docs/a.md > docs/b.md");
check("A file that is not a context file is not on the map", !JSON.stringify(map).includes("src/app.ts"));
check("The files that no link reaches, with the only file that links one of them", map.unreached.total === 2 && map.unreached.list[0]?.path === "docs/plans/results-hub.md" && map.unreached.list[1]?.from === "docs/design/index.md");
check("The broken links, with their file and line", map.broken.total === 3 && map.broken.list[0]?.source === "docs/backlog.md" && map.broken.list[0]?.line === 209);
check("The largest files come first", map.heaviest[0]?.path === "docs/reports/seed-diff.md" && map.heaviest[0]?.steps === 4);
check("The needed files count each piece of work one time, and a file that is gone does not count", map.needed?.top.map((file) => `${file.path}:${file.count}`).join(" ") === "docs/backlog.md:2 docs/plans/results-hub.md:1", map.needed?.top.map((file) => `${file.path}:${file.count}`).join(" "));
check("The files never needed, and the start files never needed", map.needed?.never.files === 5 && map.needed?.idleStart.map((item) => item.path).join() === "docs/index.md");
check("The files of the lists as they are now: the listed file that is gone, the broken link whose file is there now, and the files that changed after the report", JSON.stringify(map.now.gone) === JSON.stringify(["docs/plans/results-hub.md"]) && JSON.stringify(map.now.found) === JSON.stringify(["dist/preview.html"]) && map.now.changed === 1, JSON.stringify(map.now));
check("The check of the files never looks outside the folder of the project", !map.now.found.includes("../outside.md") && !map.now.gone.includes("../outside.md") && /full\.startsWith\(base \+ sep\)/.test(readFileSync(join(repo, "viewer/server/health-context.ts"), "utf8")));
check("A map whose files are all there says nothing is gone", (() => { const now = healthMap({ project: bareKey }).now; return now.gone.length === 0 && now.found.length === 0; })());
check("The page gets no session event of the report", !JSON.stringify(map).includes("secret-event") && !JSON.stringify(healthHistory({ project: key })).includes("secret-event"));
const history = healthHistory({ project: key });
check("The reports of history.json, oldest first, with the way of scoring from the headline", history.reports.map((report) => `${report.score ?? "-"}:${report.method}`).join(" ") === "-:v1 -:v2 58:v2 61:v3", history.reports.map((report) => `${report.score ?? "-"}:${report.method}`).join(" "));
const versions = history.versions?.list ?? [];
check("The saved versions in their order, with the parent, the changes, and the applied fix", versions.map((version) => version.name).join() === "Original map,Guides by task" && versions[1]?.parent === "Original map" && versions[1]?.changed.added === 1 && versions[1]?.changed.edited === 1 && versions[1]?.changed.removed === 1 && versions[1]?.applied[0] === "Link the plans from the start");
check("A version with no session has no score, and keeps the reason", versions[0]?.score === 61 && versions[1]?.score === null && versions[1]?.note === "No sessions run on this version.");
check("A benchmark counts only the graded results, as context-health does (needs-review and not-in-context wait for a verdict), without failed runs and old revisions", versions[0]?.bench?.passed === 1 && versions[0]?.bench?.run === 2 && versions[0]?.bench?.waiting === 2 && versions[1]?.bench?.run === 1 && versions[1]?.bench?.passed === 1 && history.versions?.questions === 5, JSON.stringify(versions.map((version) => version.bench)));
check("The page gets no saved snapshot of the files", !JSON.stringify(history).includes("SNAPSHOT-OF-ALL-FILES"));
check("The sessions by week, with the middle session of each week", history.weeks.map((week) => `${week.start}:${week.sessions}:${week.readTokens}`).join(" ") === "2026-11-09:1:231685 2026-11-23:2:13096", history.weeks.map((week) => `${week.start}:${week.sessions}:${week.readTokens}`).join(" "));
check("Found directly is the count of the Dashboard (health.v1.grades.served), not routes.metrics.directReach", history.now.direct?.direct === 35 && history.now.direct?.counted === 103 && history.now.averageSteps === 1.8 && history.now.sessions === 3 && history.now.analysed === 2);
const freshMap = healthMap({ project: bareKey }), freshHistory = healthHistory({ project: bareKey });
check("A report with no analyzed session has no needs, and no history nor saved version", freshMap.state === "ready" && freshMap.needed === null && freshHistory.reports.length === 0 && freshHistory.versions === null && freshHistory.weeks.length === 0);
let refused = "";
try { healthMap({ project: "no-such-project-000000" }); } catch (error) { refused = (error as Error).message; }
check("A report folder that does not exist is refused", refused === "No report of this project.", refused);

// ---------- node:sqlite loads only to read the versions, and its warning never reaches stderr ----------
const contextSource = readFileSync(join(repo, "viewer/server/health-context.ts"), "utf8");
check("health-context.ts has no static import of node:sqlite, so the actions of every worker do not load it", !/^import (?!type )[^;]*["']node:sqlite["']/m.test(contextSource) && /^import type [^;]*["']node:sqlite["']/m.test(contextSource));
{
  const realLoad = process.getBuiltinModule, warnings: string[] = [];
  const listen = (warning: Error) => warnings.push(`${warning.name}: ${warning.message}`);
  // Let the fixture database import finish reporting its own warning.
  await new Promise<void>((done) => setImmediate(done));
  process.on("warning", listen);
  // A Node 22 that prints the warning when node:sqlite loads.
  (process as { getBuiltinModule: unknown }).getBuiltinModule = (id: string) => { if (id === "node:sqlite") process.emitWarning("SQLite is an experimental feature and might change at any time", "ExperimentalWarning"); return realLoad.call(process, id); };
  const loud = healthHistory({ project: key });
  await new Promise((done) => setTimeout(done, 20));
  check("The ExperimentalWarning of node:sqlite is dropped, so it can not become an error text of the route", loud.versions?.list.length === 2 && !warnings.some((text) => /sqlite/i.test(text)), warnings.join(" | "));
  // A Node 22 before 22.13: no node:sqlite without a flag.
  (process as { getBuiltinModule: unknown }).getBuiltinModule = (id: string) => id === "node:sqlite" ? undefined : realLoad.call(process, id);
  let quiet: ReturnType<typeof healthHistory> | null = null, thrown = "";
  try { quiet = healthHistory({ project: key }); } catch (error) { thrown = (error as Error).message; }
  check("With no node:sqlite the history answers with no saved version, and the rest of the page", !thrown && quiet?.state === "ready" && quiet.versions === null && quiet.reports.length === 4, thrown);
  (process as { getBuiltinModule: unknown }).getBuiltinModule = realLoad;
  process.off("warning", listen);
}

// ---------- what the pages draw ----------
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const page = await vite.ssrLoadModule("/src/context-pages.tsx");
  const drawMap = (value: unknown) => renderToStaticMarkup(h(page.ContextMapView, { map: value }));
  const drawHistory = (value: unknown) => renderToStaticMarkup(h(page.HistoryPageView, { view: value }));
  const mapPage = drawMap(map);
  check("The map: the start with its tokens and why, and the five groups as buttons", mapPage.includes('data-ctx-start="1364"') && mapPage.includes("tokens of your project files load at the start of every session") && mapPage.includes("Project instructions") && ["At the start", "1 link away", "2 links away", "3 or more links", "No link reaches"].every((word) => mapPage.includes(word)) && (mapPage.match(/data-ctx-group=/g) ?? []).length === 5);
  check("The files of a group are closed until a click", !mapPage.includes("data-ctx-open"));
  check("The lists that an agent can act on each have Copy for your agent", ["unreached", "broken", "heaviest"].every((name) => mapPage.includes(`data-ctx-copy="${name}"`)) && mapPage.includes("No link reaches 2 files") && mapPage.includes("3 links point to a missing file"));
  check("The number column of a list says its unit over it, as the page of a session does, and a list with no numbers has none", (mapPage.match(/<p class="ctx-unit" data-ctx-unit="">tokens<\/p>/g) ?? []).length === 2 && !/data-ctx-list="broken">.*?data-ctx-unit.*?data-ctx-list="heaviest"/s.test(mapPage));
  check("The text for the agent says what to do and names each file", page.unreachedText(map).startsWith("No link from the start of a session reaches") && page.unreachedText(map).includes("- docs/design/handoff.md (only docs/design/index.md links it") && page.brokenText(map).includes("- docs/index.md, line 4: docs/gone.md") && page.heavyText(map).includes("docs/reports/seed-diff.md (42,288 tokens)"));
  check("Paths are in mono", mapPage.includes("<code>docs/backlog.md</code>") && mapPage.includes("<code>docs/design/index.md</code>"));
  check("What the work needed, with the distance, and the files never needed", mapPage.includes("What the work needed") && mapPage.includes("2 times") && mapPage.includes('data-ctx-never="5"') && mapPage.includes('data-ctx-idle="1"') && mapPage.includes("never needed: <code>docs/index.md</code>"));
  // The files changed after the report: one line at the top with the words of the Dashboard and its quiet check, the
  // marks, and the copy that leaves the marked rows out.
  const idle = { result: null, running: false, problem: null, check: () => {} };
  const staleMap = renderToStaticMarkup(h(page.ContextMapView, { map, check: idle }));
  check("The map says at the top that the files changed after the report, with Check the files again as a quiet action", staleMap.includes("Your files changed after this report. 1 listed file is gone, and 1 broken link works now: they are marked and left out of Copy for your agent.") && /class="page-quiet" data-ctx-check-files="">Check the files again</.test(staleMap) && staleMap.indexOf("data-ctx-changed") < staleMap.indexOf("ctx-hero") && !mapPage.includes("data-ctx-check-files"));
  check("A gone file and a broken link that works now are marked calmly, and Copy for your agent leaves them out", (staleMap.match(/data-ctx-gone="">No longer in your files</g) ?? []).length >= 1 && staleMap.includes('data-ctx-found="">The file is there now<') && !page.unreachedText(map).includes("results-hub.md") && page.unreachedText(map).includes("docs/design/handoff.md") && !page.brokenText(map).includes("dist/preview.html") && page.brokenText(map).includes("docs/gone.md") && staleMap.includes('data-ctx-left="unreached">1 marked row is left out of the copy.<') && staleMap.includes('data-ctx-left="broken">1 marked row is left out of the copy.<'));
  const checked = { ...idle, result: { at: new Date().toISOString(), now: { count: 6, tokens: 70000, start: 1, startTokens: 1400, unreachable: 1, broken: 1 }, was: { count: 7, tokens: 79387, start: 1, startTokens: 1364, unreachable: 2, broken: 3 } } };
  const checkedMap = renderToStaticMarkup(h(page.ContextMapView, { map, check: checked }));
  check("After the check, each head has the count of the files now beside the count of the report, and the lists stay the ones of the report", checkedMap.includes('data-ctx-now="unreached">now 1, was 2<') && checkedMap.includes('data-ctx-now="broken">now 1, was 3<') && checkedMap.includes('data-ctx-now="files">now 6, was 7<') && checkedMap.includes('data-ctx-now="start">now 1,400, was 1,364<') && /data-ctx-checked="">Counted [^<]*\. The lists stay the ones of the report\.<\/p>/.test(checkedMap) && !checkedMap.includes("the counts beside the heads") && !checkedMap.includes("data-ctx-check-files"));
  const calmMap = drawMap({ ...map, now: { gone: [], found: [], changed: 0 } });
  check("With no change in the files there is no line at the top and no mark", !calmMap.includes("data-ctx-changed") && !calmMap.includes("data-ctx-gone") && !calmMap.includes("data-ctx-left"));
  const freshPage = drawMap(freshMap);
  check("With no analyzed session the map says so in one sentence, and the clean state says so too", freshPage.includes("No session is analyzed yet, so the map cannot say which files the work needed.") && freshPage.includes("data-ctx-clean"));
  check("No report has one calm sentence, and no context analysis has the words of the Dashboard with the sentence for the agent", drawMap({ ...freshMap, state: "none" }).includes('data-ctx-empty="none"') && drawMap({ ...freshMap, state: "tool-missing", missing: ["context-health"] }).includes("This page needs context-health, which is not on this Mac yet.") && drawMap({ ...freshMap, state: "tool-missing", missing: ["context-health"] }).includes("npm install -g context-health"));
  const noReport = "Open Project, then Problems";
  check("Empty History and Context map name the visible route to session checks", drawHistory({ ...freshHistory, state: "none" }).includes(noReport) && drawMap({ ...freshMap, state: "none" }).includes(noReport));
  const historyPage = drawHistory(history);
  check("The history: the chart of the scored reports with their sessions", historyPage.includes('data-ctx-chart="2"') && historyPage.includes("Score over time: 58 on 23 Nov, 61 on 24 Nov") && historyPage.includes("10 sessions"));
  check("Each move of the score says why under the chart, and a new way of scoring says that it is not the work of the person", historyPage.includes('data-ctx-moves="1"') && historyPage.includes("<b>58 to 61</b>") && historyPage.includes("New way of scoring, so this move does not come from a change in your files."));
  check("The reports say what changed, newest first", historyPage.includes("Score from 58 to 61. New way of scoring.") && historyPage.includes("Leaves out your own files and skills. Start from 5,918 to 1,364 tokens.") && historyPage.indexOf("Score from 58 to 61") < historyPage.indexOf("First report"));
  check("The versions, newest first, with the score, the benchmark, and the changes", historyPage.indexOf("Guides by task") < historyPage.indexOf("Original map</b>") && historyPage.includes("1 of 2") && historyPage.includes("2 wait for a verdict") && historyPage.includes("5 test questions now") && historyPage.includes("A version is a copy of your context files that the analysis saved and tested.") && /<details class="page-more ctx-how-tested" data-ctx-how=""><summary>How a version is tested<\/summary>/.test(historyPage) && historyPage.includes("Each version was asked only the test questions that it was tested with, and a row counts only the answers that have a verdict, so the counts differ from row to row.") && historyPage.includes("can differ from the report scores in Context health over time") && historyPage.includes("made from Original map") && historyPage.includes("Files: 1 added, 1 edited, 1 removed"));
  check("The sessions by week and the numbers of now", historyPage.includes('data-ctx-sessions="3"') && historyPage.includes("Tokens of files read in a session") && historyPage.includes("Tokens loaded at the start") && !historyPage.includes("First request") && !historyPage.includes("context analysis") && historyPage.includes("35 of 103") && historyPage.includes("needs found directly"));
  const freshHistoryPage = drawHistory(freshHistory);
  check("With no score, no version, and no session the history says so without empty frames", freshHistoryPage.includes("No report of this project has a score yet.") && !freshHistoryPage.includes("data-ctx-versions") && !freshHistoryPage.includes("data-ctx-sessions") && !freshHistoryPage.includes("data-ctx-reports"));
  check("No page names a tool: the words are the ones of the Dashboard (the context analysis)", [mapPage, historyPage, freshPage, freshHistoryPage].every((html) => !html.includes("context-health")));
  check("Both pages say the time of the report as the Dashboard does", mapPage.includes("Report of ") && historyPage.includes("Report of ") && !mapPage.includes("updated "));

  // A version with no score: an empty place in its row, and one sentence over the list. Many rows in a row never say it.
  const saved = history.versions!;
  const someNone = drawHistory({ ...history, versions: { ...saved, list: saved.list.map((version, index) => index === 0 ? { ...version, score: null, note: "No sessions run on this version." } : { ...version, score: 61, note: null }) } });
  const allNone = drawHistory({ ...history, versions: { ...saved, list: saved.list.map((version) => ({ ...version, score: null, note: "No sessions run on this version." })) } });
  check("A version with no score has an empty place with the reason on hover, and one sentence says how many have none", someNone.includes('data-ctx-noscore="1"> 1 version has no score yet.<') && someNone.includes('<span class="ctx-version-score" title="No sessions run on this version."></span>') && !someNone.includes("No score yet<")
    && allNone.includes("> No version has a score yet.<") && (allNone.match(/No score yet|no score yet/g) ?? []).length === 0, someNone.match(/data-ctx-noscore.*?<\/span>/)?.[0]);
  // The open parts come back with the page (keep-place.ts), as on the Dashboard.
  const place = await vite.ssrLoadModule("/src/keep-place.ts");
  place.placePart("group", "two");
  const backMap = drawMap(map);
  place.placePart("group", null);
  check("The open group of the map comes back with the page", backMap.includes('data-ctx-open="two"') && backMap.includes('<span data-ctx-unit="">tokens</span>') && !drawMap(map).includes("data-ctx-open"));
  const firstVersion = saved.list.find((version) => version.changed.paths.length > 0 || version.applied.length > 0);
  if (firstVersion) {
    place.placePart(`version ${firstVersion.id}`, true);
    const backHistory = drawHistory(history);
    place.placePart(`version ${firstVersion.id}`, false);
    check("An open version of the History comes back with the page", backHistory.includes('class="ctx-version-more"') && !historyPage.includes('class="ctx-version-more"'));
  }
  check("The lists are the one list with hairlines of the pages", mapPage.includes('class="page-list ctx-files"') && historyPage.includes('class="page-list ctx-versions"') && historyPage.includes('class="page-list ctx-rows"') && historyPage.includes('class="page-facts ctx-now"'));

  // The panel and its numbers are the ones of the Dashboard.
  check("The map uses the panel, the numbers, and the bar of the Dashboard, with no boxed tiles", mapPage.includes('class="page-panel ctx-hero"') && mapPage.includes('class="page-grades ctx-groups"') && mapPage.includes('class="page-bar ctx-bar-share"') && mapPage.includes('class="page-number"') && !mapPage.includes("ctx-meter") && historyPage.includes('class="page-panel ctx-hero ctx-score-panel"'));

  // Copy for your agent: the shared copy of the Dashboard, the texts in a .md file, and the truth about a long list.
  const pageSource = readFileSync(join(repo, "viewer/src/context-pages.tsx"), "utf8");
  // The copy is one piece of every page of a project (viewer/src/page-kit.tsx). The Dashboard takes it from there too.
  check("Copy for your agent uses the one useCopy of the pages, which says when the browser refuses", /import \{[^}]*\buseCopy\b[^}]*\} from "\.\/page-kit\.tsx"/.test(pageSource) && !/function useCopy/.test(pageSource) && /export function useCopy/.test(readFileSync(join(repo, "viewer/src/page-kit.tsx"), "utf8")) && !/function useCopy/.test(readFileSync(join(repo, "viewer/src/dashboard.tsx"), "utf8")));
  check("The texts for the agent are in context-copy.md, not in the code", !pageSource.includes("point to a file that does not exist") && readFileSync(join(repo, "viewer/src/context-copy.md"), "utf8").includes("point to a file that does not exist") && pageSource.includes('from "./context-copy.md?raw"'));
  const many = Array.from({ length: 300 }, (_, index) => ({ source: `docs/page-${index}.md`, line: index + 1, target: `docs/gone-${index}.md` }));
  const longMap = { ...map, broken: { total: 2927, list: many } };
  const longPage = drawMap(longMap), longText = page.brokenText(longMap);
  check("A long list copies the first 300 and says so, in the text and on the button", longText.includes("This list is the first 300 of 2,927.") && (longText.match(/^- /gm) ?? []).length === 300 && longPage.includes("Copy the first 300 for your agent") && !page.brokenText(map).includes("first"));
  check("More counts what it opens, and names the total of the report", longPage.includes("294 more of 2,927"));

  // The score chart keeps its labels apart when the reports are close in time.
  const hour = 3600e3, base = Date.parse("2026-11-20T09:00:00Z");
  const close = [0, 1, 2, 3, 4, 5].map((step) => ({ at: new Date(base + step * hour).toISOString(), shown: "score", score: 50 + step, analysed: 10 + step, needs: 100, method: "v3", startTokens: 1, contextTokens: 1, ignore: "" }));
  close.push({ ...close[5]!, at: new Date(base + 7 * 24 * hour).toISOString(), score: 70 });
  const closePage = drawHistory({ ...history, reports: close });
  const shownLabels = Number(/data-ctx-labels="(\d+)"/.exec(closePage)?.[1]);
  check("Close reports: the chart keeps the first and the last labels, thins the rest, and shows them on hover or focus", shownLabels === 2 && (closePage.match(/class="ctx-pt" tabindex="0"/g) ?? []).length === 5 && page.labelled([0, 10, 20, 200, 400], 72).join() === "true,false,false,true,true" && page.labelled([0, 10], 72).join() === "false,true", String(shownLabels));

  // The week charts are drawn in pixels: the same height and text size for 1 week and for 14, and at most 12 bars.
  const weekly = (n: number) => Array.from({ length: n }, (_, index) => ({ start: new Date(Date.parse("2026-09-07T00:00:00Z") + index * 7 * 24 * hour).toISOString().slice(0, 10), sessions: index + 1, readTokens: 1000 * (index + 1), searches: index, firstTokens: 50000 }));
  const sizes = [1, 2, 3, 6, 14].map((n) => { const html = drawHistory({ ...history, weeks: weekly(n) }); const svg = /data-ctx-weeks="sessions" data-ctx-bars="(\d+)"><figcaption>[^<]*<\/figcaption><div class="ctx-chart-box"><svg width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)"/.exec(html); return svg ? `${svg[1]}:${svg[3]}:${svg[2] === svg[4] && svg[3] === svg[5]}` : "none"; });
  check("Week charts have one height and real pixels for 1, 2, 3, 6, and 14 weeks, and show the last 12", sizes.join(" ") === "1:118:true 2:118:true 3:118:true 6:118:true 12:118:true", sizes.join(" "));

  // A week starts on Monday in UTC on the server, and its label is that Monday everywhere.
  const zone = process.env.TZ;
  process.env.TZ = "America/Los_Angeles";
  const west = drawHistory(history);
  if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone;
  check("West of UTC the week of Monday 23 Nov is still labeled 23 Nov", west.includes("week of 23 Nov") && !west.includes("week of 22 Nov"));

  // Errors use the form of the Dashboard. A wrong project has no Try again.
  const wrongPage = renderToStaticMarkup(h(page.Waiting, { title: "History", name: "history", error: "No report of this project.", retry: () => {} }));
  const flakyPage = renderToStaticMarkup(h(page.Waiting, { title: "Context map", name: "map", error: "fetch failed", retry: () => {} }));
  check("An error has the form of the Dashboard, and a wrong project has no Try again", wrongPage.includes('class="page-error"') && wrongPage.includes("All projects") && !wrongPage.includes("data-ctx-retry") && flakyPage.includes("data-ctx-retry") && flakyPage.includes("gcontext could not open the Context map of this project. fetch failed"));
  check("The pages use no hex color in their styles", !/#[0-9a-fA-F]{3,8}\b/.test((await import("node:fs")).readFileSync(join(repo, "viewer/src/context-pages.css"), "utf8")));
} finally { await vite.close(); }

// ---------- through the route ----------
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const handler = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post = (action: string, body: unknown) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json" } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void handler(req, res);
});
const viaMap = await post("health-map", { project: key }), viaHistory = await post("health-history", { project: key });
check("The route answers the map and the history of a project", viaMap.status === 200 && viaMap.body?.groups?.length === 5 && viaHistory.status === 200 && viaHistory.body?.versions?.list?.length === 2, `${viaMap.status} ${viaHistory.status}`);
const size = JSON.stringify(viaMap.body).length + JSON.stringify(viaHistory.body).length;
check("The answers are small: the page gets only what it draws", size < 20000, `${size} characters`);
const wrong = await post("health-map", { project: "../etc" });
check("A project name that is not a report folder is refused", wrong.status >= 400, String(wrong.status));
process.env.GCONTEXT_SERVE = "1";
const served = await Promise.all(["health-map", "health-history"].map((action) => post(action, { project: key })));
delete process.env.GCONTEXT_SERVE;
check("gcontext serve has none of these actions", served.every((answer) => answer.status === 404), served.map((answer) => answer.status).join(","));

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/context-pages.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/context-pages.md`);
await exitTempRun(failed ? 1 : 0);
