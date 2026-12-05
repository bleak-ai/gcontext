// The context map and the history of a project for the viewer (viewer/src/context-pages.tsx). Both read only what
// context-health saved for the project in its report folder, and make no model call:
//
// - report.json: what loads at the start, the map of the context files (the steps of links from the start), the broken
//   links, the needs that the analyzed sessions recorded, and the sessions with their totals.
// - history.json: one line for each report run with a new result (score, analyzed sessions, start tokens).
// - map-versions/versions.sqlite: the saved versions of the context files, their scores, and the shared benchmark
//   questions with their results. It is opened read only.
//
// A report can hold thousands of files and many megabytes of sessions, so the page gets only what it draws.
//
// node:sqlite loads only when the history reads the saved versions (sqliteOf): it needs no flag only from Node 22.13,
// and on Node 22 it prints an ExperimentalWarning on stderr. A static import would load it in every worker of every
// action, and that stderr can become the error text of the route.
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { healthToolRoot } from "../../src/local/health-tool.js";
import type { Companion } from "./contract.js";
import { HealthRequest, companionsMissing, dataRoot, json, projectKey, reportOf, rootOf } from "./health.js";

// ---------- what the pages get ----------

// A context file on the map. route: the files between the start and this file, for a file 2 or more links away.
export type MapFile = { path: string; tokens: number; steps: number | null; route?: string[] };
export type MapGroup = { key: "start" | "one" | "two" | "far" | "none"; files: number; tokens: number; list: MapFile[]; more: number };
export type StartItem = { path: string; tokens: number | null; why: string; used: boolean | null };
// missing: with tool-missing, the companion tools that are not on this machine, for the sentence that installs them.
export type ContextMap = {
  state: "tool-missing" | "none" | "ready"; missing?: Companion[];
  name: string; path: string; at: string | null;
  start: { tokens: number; items: StartItem[]; later: number };
  files: { count: number; tokens: number };
  groups: MapGroup[];
  heaviest: MapFile[];
  broken: { total: number; list: Array<{ source: string; line: number | null; target: string }> };
  unreached: { total: number; tokens: number; list: Array<{ path: string; tokens: number; from: string | null }> };
  // From the analyzed sessions. null: no session is analyzed.
  needed: null | {
    sessions: number;
    top: Array<{ path: string; count: number; steps: number | null }>;
    never: { files: number; tokens: number };
    idleStart: Array<{ path: string; tokens: number }>;
  };
  // The files of the lists above as they are now, from one stat of each when the page opens (filesNow). gone: a listed
  // file that is no longer in the project. found: the target of a broken link that is there now. changed: the listed
  // files that changed after the report.
  now: { gone: string[]; found: string[]; changed: number };
};
export type HistoryReport = { at: string; shown: string; score: number | null; analysed: number; needs: number; method: string | null; startTokens: number | null; contextTokens: number | null; ignore: string };
// bench: passed and run count only the graded results, as context-health does (src/ui/structure-verdict.mjs).
// waiting: the results with no verdict yet (needs review, no reference text, not in the docs, claims a find).
export type HistoryVersion = {
  id: string; name: string; at: string; parent: string | null; files: number;
  score: number | null; note: string | null;
  changed: { added: number; edited: number; removed: number; paths: Array<{ path: string; kind: string }> };
  applied: string[];
  bench: null | { passed: number; run: number; waiting: number; lookups: number | null; seconds: number | null };
};
export type HistoryWeek = { start: string; sessions: number; readTokens: number; searches: number; firstTokens: number | null };
export type HistoryView = {
  state: "tool-missing" | "none" | "ready"; missing?: Companion[];
  name: string; path: string; at: string | null;
  reports: HistoryReport[];
  versions: null | { questions: number; list: HistoryVersion[] };
  weeks: HistoryWeek[];
  now: { direct: { direct: number; counted: number } | null; averageSteps: number | null; sessions: number; analysed: number };
};

// ---------- the parts of the report that the pages read ----------

type Path = { path: string; via?: string | null; line?: number | null };
type StartLine = { path: string; tokens: number | null; via?: string; what?: string };
type Report = {
  totals?: { startLoadTokens?: number };
  startLoad?: StartLine[] | { items?: StartLine[] };
  later?: unknown[];
  contextFiles?: Array<{ path: string; tokens: number }> | { list: Array<{ path: string; tokens: number }> };
  map?: { files?: Array<{ path: string; steps: number | null; tokens?: number; route?: Path[]; linkedFrom?: Path[] }>; broken?: Array<{ source: string; line: number | null; target: string }> };
  needs?: { sessions?: Array<{ intents?: Array<{ needs?: Array<{ kind?: string; path?: string; state?: string }> }> }> };
  health?: { v1?: { base?: { analysed?: number; total?: number }; grades?: { served?: number; total?: number }; penalty?: { items?: Array<{ path: string; tokens: number | null; used: boolean }> } } };
  routes?: { metrics?: { directReach?: { direct: number; counted: number }; averageRoute?: { steps: number | null } } };
  sessions?: { list?: Array<{ startedAt?: string; totals?: { readTokens?: number; searches?: number }; usage?: { firstRequestTokens?: number } }> };
};
type Summary = { at?: string };
type Line = { at?: string; headline?: string; shown?: string; score?: number | null; analysed?: number; needs?: number; method?: string; startLoadTokens?: number; contextTokens?: number; ignore?: string[] };

const tilde = (path: string) => path === homedir() || path.startsWith(homedir() + "/") ? "~" + path.slice(homedir().length) : path;
const LIST = 300, SHORT = 12;
const byTokens = (a: { tokens: number }, b: { tokens: number }) => b.tokens - a.tokens;

// The report folder of a request, with the parts that both pages need.
function folder(body: unknown) {
  const { root } = rootOf(HealthRequest.parse(body));
  // No tool, no numbers, as on the Dashboard (health.ts).
  const data = healthToolRoot() ? dataRoot() : null;
  const dir = data ? join(data, projectKey(root)) : null;
  const report = dir ? reportOf(dir) as unknown as Report | undefined : undefined;
  return { dir, report, root, base: { name: basename(root), path: tilde(root) } };
}

// ---------- the context map ----------

// The start load item says why it loads in the words of context-health ("@ import in CLAUDE.md").
const why = (text: string | undefined) => text ? text[0]!.toUpperCase() + text.slice(1) : "Loads at the start";
const groupOf = (steps: number | null): MapGroup["key"] => steps == null ? "none" : steps <= 0 ? "start" : steps === 1 ? "one" : steps === 2 ? "two" : "far";

// The files of the lists as they are now: one stat for each path that the page gets, and only in the folder of the
// project. A path that leaves the folder (an absolute path, a user file, ..) is not checked: it is neither gone nor
// found. The check is free and fast (a few hundred stats), and it tells the page when the report is older than the files.
export function filesNow(root: string, paths: Iterable<string>, targets: Iterable<string>, at: string | null): ContextMap["now"] {
  const base = resolve(root), since = at ? Date.parse(at) : NaN;
  // A path with ~/ is a file of the home folder, as the report writes it: resolved under the project it would be a file
  // that never existed there, so it is skipped too.
  const inside = (path: string) => { if (path === "~" || path.startsWith("~/")) return null; const full = resolve(base, path); return full.startsWith(base + sep) ? full : null; };
  const stat = (full: string) => { try { return statSync(full); } catch { return null; } };
  const gone: string[] = [], found: string[] = [];
  let changed = 0;
  for (const path of new Set(paths)) {
    const full = inside(path);
    if (!full) continue;
    const info = stat(full);
    if (!info) gone.push(path);
    else if (!Number.isNaN(since) && info.mtimeMs > since) changed += 1;
  }
  for (const path of new Set(targets)) { const full = inside(path); if (full && stat(full)) found.push(path); }
  return { gone, found, changed };
}

export function healthMap(body: unknown): ContextMap {
  const { dir, report, root, base } = folder(body);
  const empty: ContextMap = { state: "none", ...base, at: null, start: { tokens: 0, items: [], later: 0 }, files: { count: 0, tokens: 0 }, groups: [], heaviest: [], broken: { total: 0, list: [] }, unreached: { total: 0, tokens: 0, list: [] }, needed: null, now: { gone: [], found: [], changed: 0 } };
  if (!dir) return { ...empty, state: "tool-missing", missing: companionsMissing() };
  if (!report) return empty;
  const start = Array.isArray(report.startLoad) ? report.startLoad : report.startLoad?.items ?? [];
  const context = Array.isArray(report.contextFiles) ? report.contextFiles : report.contextFiles?.list ?? [];
  const onMap = new Map((report.map?.files ?? []).map((file) => [file.path, file] as const));
  const startPaths = new Set(start.map((item) => item.path));
  const penalty = new Map((report.health?.v1?.penalty?.items ?? []).map((item) => [item.path, item] as const));
  const analysed = report.health?.v1?.base?.analysed ?? 0;

  // Each context file with its steps. A file of the start load is at the start even when the map has no line for it.
  const files: MapFile[] = context.map((file) => {
    const line = onMap.get(file.path);
    const steps = startPaths.has(file.path) ? 0 : line?.steps ?? null;
    const route = steps != null && steps >= 2 ? (line?.route ?? []).slice(1, -1).map((step) => step.path) : undefined;
    return { path: file.path, tokens: file.tokens ?? 0, steps, ...(route?.length && { route }) };
  });
  const keys: MapGroup["key"][] = ["start", "one", "two", "far", "none"];
  const groups = keys.map((key): MapGroup => {
    const list = files.filter((file) => groupOf(file.steps) === key).sort(byTokens);
    return { key, files: list.length, tokens: list.reduce((sum, file) => sum + file.tokens, 0), list: list.slice(0, LIST), more: Math.max(0, list.length - LIST) };
  });
  const unreached = files.filter((file) => file.steps == null).sort(byTokens);

  // The needs of the analyzed sessions: how many pieces of work needed each file. A file that is gone does not count.
  let needed: ContextMap["needed"] = null;
  if (analysed > 0) {
    const counts = new Map<string, number>();
    for (const session of report.needs?.sessions ?? []) for (const intent of session.intents ?? []) {
      const paths = new Set((intent.needs ?? []).filter((need) => need.path && need.kind !== "fact" && need.state !== "gone").map((need) => need.path!));
      for (const path of paths) counts.set(path, (counts.get(path) ?? 0) + 1);
    }
    const steps = new Map(files.map((file) => [file.path, file.steps] as const));
    const top = [...counts].filter(([path]) => steps.has(path)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, SHORT)
      .map(([path, count]) => ({ path, count, steps: steps.get(path) ?? null }));
    const never = files.filter((file) => !counts.has(file.path));
    needed = {
      sessions: analysed, top,
      never: { files: never.length, tokens: never.reduce((sum, file) => sum + file.tokens, 0) },
      idleStart: [...penalty.values()].filter((item) => !item.used).map((item) => ({ path: item.path, tokens: item.tokens ?? 0 })).sort(byTokens),
    };
  }

  const broken = report.map?.broken ?? [], at = json<Summary>(join(dir, "summary.json"))?.at ?? null;
  const heaviest = [...files].sort(byTokens).slice(0, SHORT), brokenList = broken.slice(0, LIST), unreachedList = unreached.slice(0, LIST);
  // Only the files that the page gets: the start, the open groups, and the lists.
  const listed = [
    ...start.map((item) => item.path), ...groups.flatMap((group) => group.list.slice(0, LIST).map((file) => file.path)), ...heaviest.map((file) => file.path),
    ...unreachedList.flatMap((file) => [file.path, onMap.get(file.path)?.linkedFrom?.[0]?.path ?? ""].filter(Boolean)), ...brokenList.map((link) => link.source),
    ...(needed?.top.map((file) => file.path) ?? []), ...(needed?.idleStart.map((file) => file.path) ?? []),
  ];
  return {
    state: "ready", ...base, at,
    start: {
      tokens: report.totals?.startLoadTokens ?? start.reduce((sum, item) => sum + (item.tokens ?? 0), 0),
      items: start.map((item) => ({ path: item.path, tokens: item.tokens ?? null, why: why(item.via), used: analysed > 0 ? penalty.get(item.path)?.used ?? null : null })),
      later: report.later?.length ?? 0,
    },
    files: { count: files.length, tokens: files.reduce((sum, file) => sum + file.tokens, 0) },
    groups,
    heaviest,
    broken: { total: broken.length, list: brokenList.map((link) => ({ source: link.source, line: link.line ?? null, target: link.target })) },
    unreached: {
      total: unreached.length, tokens: unreached.reduce((sum, file) => sum + file.tokens, 0),
      list: unreachedList.map((file) => ({ path: file.path, tokens: file.tokens, from: onMap.get(file.path)?.linkedFrom?.[0]?.path ?? null })),
    },
    needed,
    now: filesNow(root, listed, brokenList.map((link) => link.target), at),
  };
}

// ---------- the history ----------

// The saved versions of the context files, read only. context-health keeps them in SQLite (src/ui/map-versions.mjs).
// A benchmark result passes with the words of its page: correct, found, found in another file, found (judged). A
// result is graded as context-health grades it (src/ui/structure-verdict.mjs): found, found-elsewhere, found-judged,
// missed, and the correct or incorrect of the older way of asking. The rest waits for a verdict, and a failed run is
// not a result.
const PASS = new Set(["correct", "found", "found-elsewhere", "found-judged"]);
const WAITING = new Set(["needs-review", "no-reference", "not-in-context", "claims-found"]);
type Sqlite = { DatabaseSync: typeof DatabaseSync };
// node:sqlite, loaded only here. Its ExperimentalWarning (Node 22) is dropped, so it never reaches stderr. undefined:
// this Node has no node:sqlite without a flag, and the page says that there is no saved version.
export function sqliteOf(): Sqlite | undefined {
  const emit = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const kind = typeof rest[0] === "string" ? rest[0] : (rest[0] as { type?: string } | undefined)?.type ?? (warning as Error)?.name;
    if (kind === "ExperimentalWarning" && /sqlite/i.test(String((warning as Error)?.message ?? warning))) return;
    return (emit as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as typeof process.emitWarning;
  try {
    const load = (process as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    const module = load?.call(process, "node:sqlite") as Partial<Sqlite> | undefined;
    return typeof module?.DatabaseSync === "function" ? module as Sqlite : undefined;
  } catch {
    return undefined;
  } finally {
    process.emitWarning = emit;
  }
}
type VersionRow = { id: string; name: string; createdAt: string; fileCount: number; revision: string; metadata: string | null };
type Metadata = { parentId?: string; shown?: string; score?: number | null; scoreReason?: string | null; changedFiles?: Array<{ path: string; kind: string }>; appliedFixes?: Array<{ title?: string }>; discarded?: boolean };
type ResultRow = { versionId: string; questionId: string; status: string | null; lookups: number | null; elapsedMs: number | null; revision: string | null; questionRevision?: string | null; sourceBaseline?: Partial<ResultRow> };
type Test = { question: string; expected: string; grading?: string; expectedFile?: string; expectedRev?: number; retired?: unknown; revision: string; firstRevision: string };
const average = (values: Array<number | null>) => {
  const numbers = values.filter((value): value is number => typeof value === "number");
  return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : null;
};
// The hash of the expected answer of a test: questionRevision of context-health (src/ui/map-versions.mjs). A result
// counts only for the expected answer it was graded on.
const revisionOf = (test: Omit<Test, "revision" | "firstRevision">) => createHash("sha256").update(JSON.stringify((test.expectedRev ?? 1) > 1
  ? [test.question, test.expected, "rev", test.expectedRev] : test.grading === "source" ? [test.question, test.grading, test.expectedFile] : [test.question, test.expected])).digest("hex");
const parsed = <T,>(text: string | null, empty: T): T => { try { return text ? JSON.parse(text) as T : empty; } catch { return empty; } };

// The results that count, as the Tests view counts them (state() of src/ui/map-versions.mjs): a result graded on the
// expected answer of the test now, and after an Undo of the expected answer, the newest one of resultLog on the same
// files. A removed test (metadata.retired, version 7) keeps its rows, but it counts no more.
function countedResults(db: DatabaseSync, schema: number, revisions: Map<string, string>): ResultRow[] {
  const rows = db.prepare(`SELECT id, question, expected, ${schema >= 2 ? "metadata" : "NULL AS metadata"} FROM questions`).all() as unknown as Array<{ id: string; question: string; expected: string; metadata: string | null }>;
  const tests = new Map<string, Test>(), retired = new Set<string>();
  for (const row of rows) {
    const value = { ...row, ...parsed<Record<string, unknown>>(row.metadata, {}) } as Omit<Test, "revision" | "firstRevision">;
    if (value.retired) { retired.add(row.id); continue; }
    tests.set(row.id, { ...value, revision: revisionOf(value), firstRevision: revisionOf({ ...value, expectedRev: 1 }) });
  }
  const gradedOn = (test: Test, result: ResultRow) => (result.questionRevision ?? test.firstRevision) === test.revision;
  const kept = new Set<string>(), out: ResultRow[] = [];
  // The version and the test of a row are its columns; the data of an old store may not repeat them.
  type Row = { versionId: string; questionId: string; data: string };
  const read = (row: Row) => ({ ...parsed<ResultRow>(row.data, {} as ResultRow), versionId: row.versionId, questionId: row.questionId });
  for (const row of db.prepare("SELECT versionId, questionId, data FROM results ORDER BY rowid").all() as unknown as Row[]) {
    const { sourceBaseline, ...result } = read(row);
    if (retired.has(result.questionId)) continue;
    const test = tests.get(result.questionId), key = `${result.versionId} ${result.questionId}`;
    if (!test || (test.grading !== "source" && gradedOn(test, result))) { kept.add(key); out.push(result); }
    else if (test.grading === "source" && result.questionRevision === test.revision) { kept.add(key); out.push(result); }
    else if (test.grading === "source" && sourceBaseline?.questionRevision === test.revision) { kept.add(key); out.push({ ...result, ...sourceBaseline }); }
  }
  if (schema >= 7) {
    for (const row of db.prepare("SELECT versionId, questionId, data FROM resultLog ORDER BY id DESC").all() as unknown as Row[]) {
      const { sourceBaseline: _baseline, ...result } = read(row);
      const test = tests.get(result.questionId), key = `${result.versionId} ${result.questionId}`;
      if (kept.has(key) || !test || test.grading === "source" || !gradedOn(test, result) || revisions.get(result.versionId) !== result.revision) continue;
      kept.add(key);
      out.push(result);
    }
  }
  return out;
}

function versionsOf(dir: string): HistoryView["versions"] {
  const file = join(dir, "map-versions", "versions.sqlite");
  if (!existsSync(file)) return null;
  let db: DatabaseSync | undefined;
  try {
    const sqlite = sqliteOf();
    if (!sqlite) return null;
    db = new sqlite.DatabaseSync(file, { readOnly: true, timeout: 2000 });
    const schema = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
    if (schema < 1) return null;
    const rows = db.prepare(`SELECT id, name, createdAt, fileCount, revision, ${schema >= 2 ? "metadata" : "NULL AS metadata"} FROM versions ORDER BY rowid`).all() as unknown as VersionRow[];
    // A removed test (metadata.retired, version 7) keeps its rows, but it counts no more, as in the Tests view.
    const retired = schema >= 2 ? "json_extract(metadata, '$.retired') IS NOT NULL" : "0";
    const questions = (db.prepare(`SELECT count(*) AS n FROM questions WHERE NOT (${retired})`).get() as { n: number }).n;
    const results = countedResults(db, schema, new Map(rows.map((row) => [row.id, row.revision] as const)));
    const names = new Map(rows.map((row) => [row.id, row.name] as const));
    // A discarded draft (Discard the draft of Propose changes) leaves the list, as in Versions. Its row stays.
    const list = rows.map((row) => ({ row, meta: parsed<Metadata>(row.metadata, {}) })).filter(({ meta }) => meta.discarded !== true).map(({ row, meta }): HistoryVersion => {
      const changed = meta.changedFiles ?? [];
      // A result of an older revision of the version does not count: context-health clears those, this is a guard.
      const all = results.filter((result) => result.versionId === row.id && result.status !== "error" && (!result.revision || result.revision === row.revision));
      const mine = all.filter((result) => !WAITING.has(result.status ?? "")), waiting = all.length - mine.length;
      const lookups = average(mine.map((result) => result.lookups ?? null)), elapsed = average(mine.map((result) => result.elapsedMs ?? null));
      const scored = meta.shown === "score" && meta.score != null;
      return {
        id: row.id, name: row.name, at: row.createdAt, parent: meta.parentId ? names.get(meta.parentId) ?? null : null, files: row.fileCount,
        score: scored ? meta.score! : null, note: scored ? null : meta.scoreReason ?? null,
        changed: { added: changed.filter((item) => item.kind === "added").length, edited: changed.filter((item) => item.kind === "edited").length, removed: changed.filter((item) => item.kind === "removed").length, paths: changed.slice(0, LIST).map((item) => ({ path: item.path, kind: item.kind })) },
        applied: (meta.appliedFixes ?? []).map((fix) => fix.title ?? "").filter(Boolean),
        bench: all.length ? { passed: mine.filter((result) => PASS.has(result.status ?? "")).length, run: mine.length, waiting, lookups: lookups == null ? null : Math.round(lookups * 10) / 10, seconds: elapsed == null ? null : Math.round(elapsed / 1000) } : null,
      };
    });
    return { questions, list };
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

// The middle value of a list of numbers.
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b), half = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[half]! : Math.round((sorted[half - 1]! + sorted[half]!) / 2);
}
// The Monday (UTC) of the week of a time.
function weekOf(time: string): string {
  const day = new Date(time);
  day.setUTCHours(0, 0, 0, 0);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}
// The sessions of the report by week: how many, and the middle session of the week: tokens read, searches, and the
// tokens of its first request (what the agent carries before it reads anything).
function weeksOf(report: Report): HistoryWeek[] {
  const weeks = new Map<string, Array<{ read: number; searches: number; first: number | null }>>();
  for (const session of report.sessions?.list ?? []) {
    if (!session.startedAt || Number.isNaN(Date.parse(session.startedAt))) continue;
    const week = weekOf(session.startedAt);
    const list = weeks.get(week) ?? [];
    list.push({ read: session.totals?.readTokens ?? 0, searches: session.totals?.searches ?? 0, first: session.usage?.firstRequestTokens ?? null });
    weeks.set(week, list);
  }
  return [...weeks].sort((a, b) => a[0].localeCompare(b[0])).map(([start, list]) => {
    const firsts = list.map((item) => item.first).filter((value): value is number => value != null && value > 0);
    return { start, sessions: list.length, readTokens: median(list.map((item) => item.read)), searches: median(list.map((item) => item.searches)), firstTokens: firsts.length ? median(firsts) : null };
  });
}

export function healthHistory(body: unknown): HistoryView {
  const { dir, report, base } = folder(body);
  const at = dir ? json<Summary>(join(dir, "summary.json"))?.at ?? null : null;
  const empty: HistoryView = { state: "none", ...base, at: null, reports: [], versions: null, weeks: [], now: { direct: null, averageSteps: null, sessions: 0, analysed: 0 } };
  if (!dir) return { ...empty, state: "tool-missing", missing: companionsMissing() };
  const lines = json<Line[]>(join(dir, "history.json"));
  const reports = (Array.isArray(lines) ? lines : []).filter((line) => line?.at && !Number.isNaN(Date.parse(line.at))).map((line): HistoryReport => ({
    at: line.at!, shown: line.shown ?? "no-data", score: line.shown === "score" && line.score != null ? line.score : null,
    analysed: line.analysed ?? 0, needs: line.needs ?? 0, method: line.method ?? /\(method (v\d+)\)/.exec(line.headline ?? "")?.[1] ?? null,
    startTokens: line.startLoadTokens ?? null, contextTokens: line.contextTokens ?? null, ignore: (line.ignore ?? []).join(","),
  }));
  const versions = versionsOf(dir);
  if (!report && !reports.length && !versions) return empty;
  // Found directly: the count of the Dashboard (health.ts reads the same grades), so both pages say the same number.
  // routes.metrics.directReach counts in another way and is not shown.
  const metrics = report?.routes?.metrics, grades = report?.health?.v1?.grades;
  return {
    state: "ready", ...base, at, reports, versions, weeks: report ? weeksOf(report) : [],
    now: {
      direct: grades?.total ? { direct: grades.served ?? 0, counted: grades.total } : null,
      averageSteps: metrics?.averageRoute?.steps ?? null,
      sessions: report?.sessions?.list?.length ?? 0, analysed: report?.health?.v1?.base?.analysed ?? 0,
    },
  };
}
