// The Dashboard of a project: how well the agent finds what it needs. The numbers come from the report that
// context-health saved for the folder of the project (report.json in its data folder).
//
// health and health-projects read files. health-estimate asks the context-health command what an analysis would run.
// health-check counts the files again with the command, with no model call and no save (see healthCheck).
// health-root says where a run of a project goes: the route starts and keeps the run (route.ts). session-read starts
// the page of show-context for one session. None of these makes a model call.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, readSync, readdirSync, realpathSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import { autoOf, healthCommand, healthData, healthToolRoot, setAuto } from "../../src/local/health-tool.js";
import { configRoot } from "../../src/local/install.js";
import { projects } from "../../src/local/registry.js";
import { analysisMark, type AnalysisMark } from "./contract.js";
import type { DashboardErrorGroup, DashboardEvidence, DashboardHealthView, ScoreMath } from "./dashboard-data.js";
import type { Companion, HealthCheck, HealthCost, HealthEstimate, HealthFiles, HealthFix, HealthGrade, HealthHandbook, HealthItem, HealthNumber, HealthPrice, HealthProject, HealthQuestion, HealthScore, HealthSession, HealthView, SessionRead } from "./contract.js";

// ---------- where context-health keeps its reports ----------

// The rule of context-health (its src/data-folder.mjs): CONTEXT_HEALTH_HOME, else out/ in a git checkout of the tool,
// else ~/.context-health.
export const dataRoot = healthData;
export const projectKey = (root: string) => `${basename(root)}-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
export const json = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };
const parsed = <T>(text: string): T | undefined => { try { return JSON.parse(text) as T; } catch { return undefined; } };
const tilde = (path: string) => path === homedir() || path.startsWith(homedir() + "/") ? "~" + path.slice(homedir().length) : path;

// ---------- the report ----------

type Need = { id?: string; kind?: string; path?: string | null; state?: string; text?: string; savedPath?: string | null;
  firstEvent?: number; firstMessage?: number; message?: number; thread?: string };
type ReportEvent = { i?: number; kind?: string; tool?: string; path?: string; message?: number; thread?: string; resultPaths?: string[] };
type ReportSession = { sessionId?: string; title?: string | null; startedAt?: string; folder?: string;
  messages?: Array<{ n?: number; kind?: string; text?: string; cut?: boolean }>; events?: ReportEvent[];
  totals?: { reads?: number; readTokens?: number; searches?: number } };
// since and missing: only in a report of a --read-only run (src/since-saved.mjs of context-health): what the change was in
// the saved report, and the files that it is about and that no longer exist.
// savedId: the id of the same change in the saved report, null for a new one.
// unchecked: a saved change of readOnly.gone that rests on a session that the run could not read again.
type Fix = { id: string; kind: string; needs?: number; files?: string[]; editFiles?: string[]; target?: string; text: string; since?: "same" | "changed" | "new"; savedId?: string | null; missing?: string[]; unchecked?: boolean };
type ScoreItem = { kind: string; label: string; count: string; text: string; path?: string | null; uses?: number; grade?: string; steps?: number; saved?: boolean; savedPath?: string | null; tokens?: number };
type Cost = { status?: string; costUsd?: number | null };
type Report = {
  project?: { name: string; root: string };
  health?: { v1?: {
    score: number | null; label: "good" | "mixed" | "poor" | null; shown: string;
    base?: { analysed: number; total: number; needs: number };
    grades?: Record<HealthGrade | "total", number>;
    reason?: string | null;
    proof?: { status?: string; text?: string; sessions?: { used?: number; leftOut?: Array<{ reason?: string }> }; checks?: { enough?: boolean; searchRate?: boolean | null; typedFactRate?: boolean | null }; grades?: { served?: { needs?: number }; other?: { needs?: number } } } | null;
    penalty?: { points: number; unusedTokens?: number };
    questions?: Array<{ key: string; title: string; answer: string | null; items?: ScoreItem[] }>;
  } };
  fixes?: { total: number; list: Fix[]; smaller?: Fix[] };
  startLoad?: { items?: Array<{ path: string; tokens: number }> } | Array<{ path: string; tokens: number }>;
  contextFiles?: Array<{ path: string; tokens: number }> | { list: Array<{ path: string; tokens: number }> };
  map?: { broken?: Array<{ source: string; target: string; line?: number }>; totals?: { brokenLinks?: number }; files?: Array<{ path: string; steps: number | null }> };
  routes?: { intents?: Array<{ sessionId?: string; intentId?: string; needs?: Array<{ needId?: string; path: string }> }>; metrics?: { directReach?: { percent: number; direct: number; counted: number }; averageRoute?: { steps: number | null } } };
  duplicates?: { facts?: unknown[]; check?: Cost };
  sessions?: { oldPaths?: string[]; list?: ReportSession[] };
  needs?: { sessions?: Array<{ sessionId?: string; check?: Cost; intents?: Array<{ intentId?: string; needs?: Need[] }> }> };
  // The analysis of each session: ok is a session in the score. Its price is the one that Claude Code reported.
  intents?: { sessions?: Array<Cost & { sessionId?: string; intents?: Array<{ id?: string; goal?: string }> }> };
  groups?: Cost;
};
// The saved options of a project in its report folder (settings.json of context-health).
type Settings = { root?: string; oldPaths?: string[]; config?: string | null; sessions?: string | number; intentsModel?: string; claudeSettingsHome?: string | null; ignore?: string[] };
type Summary = { at?: string; shown?: string; score?: number | null; label?: "good" | "mixed" | "poor" | null; sessions?: number; fixes?: number; pending?: { sessions?: number } };

// The report of one folder, read again only when the file changed. A report can be more than 100 megabytes, so only the
// last two reports that were read stay in memory: the page of one project, and the one before it.
const kept = new Map<string, { stamp: string; report: Report }>(), KEPT = 2;
export function reportOf(dir: string): Report | undefined {
  const file = join(dir, "report.json");
  let stamp: string;
  try { const info = statSync(file); stamp = `${info.mtimeMs}:${info.size}`; } catch { return undefined; }
  const before = kept.get(file);
  kept.delete(file);
  if (before?.stamp === stamp) { kept.set(file, before); return before.report; }
  const report = json<Report>(file);
  if (report) kept.set(file, { stamp, report });
  while (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  return report;
}
export const keptReports = () => kept.size;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const number = (value: number) => value.toLocaleString("en-US");
// The headline and the reason of one suggested change. The report has the kind, the files, the target and the text of
// the edit. A rule that the person typed is in quotes in that text. path: the file that the headline names, for mono.
// The report names at most five files in the text of a change, then "and N more". The files of the change are all in
// its list, in the same order, so the copy for the agent names each of them.
function fullText(fix: Fix): string {
  const files = fix.files ?? [], more = /, and ([\d,]+) more\b/.exec(fix.text);
  if (!more || Number(more[1]!.replace(/,/g, "")) !== files.length - 5) return fix.text;
  return fix.text.replace(more[0], `, ${files.slice(5).join(", ")}`);
}
function fixOf(fix: Fix, stale?: HealthFix["stale"]): HealthFix {
  const files = fix.files ?? [], first = files[0];
  const rule = fix.kind === "told" ? /"([^"]+)"/.exec(fix.text)?.[1] : undefined;
  const others = files.length > 1 ? ` and ${plural(files.length - 1, "other file", "other files")}` : "";
  const title = fix.kind === "root" ? `Give the agent a starting point in ${fix.target}`
    : fix.kind === "told" ? (rule ? `${fix.text.startsWith("Add ") ? "Write down" : "Link the rule"}: ${rule}` : "Write down the rule you supplied")
    : fix.kind === "searched" ? `Make ${first ?? "these files"}${others} easier to find`
    : fix.kind === "one-source" ? `Resolve conflicting guidance in ${fix.target}`
    : fix.kind === "no-route" ? `Link ${first ?? "this file"}${others} from ${fix.target}`
    : "Review this change";
  const why = fix.kind === "root" ? "No file of the project loads at the start of a session."
    : fix.kind === "no-route" ? `No link leads from the start to ${files.length === 1 ? "this file" : `these ${files.length} files`}, and past work needed ${files.length === 1 ? "it" : "them"}.`
    : fix.kind === "told" ? "You had to type this rule."
    : fix.kind === "searched" ? `The agent found ${files.length === 1 ? "this file" : `these ${files.length} files`} without following a link.`
    : fix.kind === "one-source" ? "The project gives different values for the same fact." : "";
  return { id: fix.id, title, why, text: fix.text, copy: fullText(fix), ...(fix.kind !== "told" && first && { path: first }), ...(fix.needs && { needs: fix.needs }), ...(stale && { stale }) };
}
// The files of a report that existed when it was made: its map, its context files, its start load.
function knownFiles(report: Report): Set<string> {
  const start = Array.isArray(report.startLoad) ? report.startLoad : report.startLoad?.items ?? [];
  const context = Array.isArray(report.contextFiles) ? report.contextFiles : report.contextFiles?.list ?? [];
  return new Set([...(report.map?.files ?? []), ...context, ...start].map((item) => item?.path).filter((path): path is string => !!path));
}
// The files that a saved change names (the rule of src/since-saved.mjs of context-health): the files it is about, and
// its target and the files it edits only when the report knew them as files. A change can ask to create its target (the
// new start file of a root change, the start file of a project that has none) or a file to edit (the index file of a
// folder change): such a file is not gone, it is not there yet.
const namedFiles = (fix: Fix, known: Set<string>) => [...new Set([...(fix.files ?? []),
  ...[fix.kind === "root" ? undefined : fix.target, ...(fix.editFiles ?? [])].filter((item): item is string => !!item && known.has(item))])];
// Check each path once per page load. Null means the path is gone. Undefined means we could not check it.
function fileTimes(root: string) {
  const times = new Map<string, number | null | undefined>();
  const fullOf = (path: string) => {
    if (path.startsWith("~/")) { const full = resolve(homedir(), path.slice(2)); return full.startsWith(homedir() + sep) ? full : undefined; }
    if (isAbsolute(path)) return undefined;
    const full = resolve(root, path);
    return full.startsWith(root + sep) ? full : undefined;
  };
  return (path: string) => {
    if (!times.has(path)) {
      const full = fullOf(path);
      let value: number | null | undefined;
      if (full) {
        try { value = statSync(full).mtimeMs; } catch (error) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOENT" || code === "ENOTDIR") value = null;
        }
      }
      times.set(path, value);
    }
    return times.get(path);
  };
}

// A saved proposal can go stale when a file it concerns changes. Dashboard findings use only existence checks.
function staleOf(timeOf: ReturnType<typeof fileTimes>, since: number | null, known: Set<string>): (fix: Fix) => HealthFix["stale"] {
  return (fix) => {
    const named = namedFiles(fix, known).map(timeOf).filter((value): value is number | null => value !== undefined);
    if (named.some((value) => value === null)) return "gone";
    const own = (fix.files ?? []).map(timeOf).filter((value): value is number => typeof value === "number");
    return since !== null && own.some((value) => value > since) ? "changed" : undefined;
  };
}

// Older reports marked "thin" can already have a score and a completed git history check.
const MIN_NEEDS = 20, MIN_PROOF_GROUP = 10;
const needsOf = (score?: Score) => score?.base?.needs ?? score?.grades?.total ?? 0;
function stateOf(score?: Score): HealthView["state"] {
  if (score?.shown === "score" && score.score != null) return "score";
  if (score?.shown === "thin") {
    if (needsOf(score) < MIN_NEEDS) return "thin";
    return score.proof?.status === "pass" && score.score != null ? "score" : "not-proven";
  }
  if (score?.shown === "not-proven") return "not-proven";
  return "no-data";
}

function estimateFor(score?: Score): number | undefined {
  if (!score || stateOf(score) !== "not-proven") return undefined;
  const needs = needsOf(score), value = score.score;
  if (!Number.isSafeInteger(needs) || needs < MIN_NEEDS || typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) return undefined;
  const proof = score.proof, checks = proof?.checks;
  if (proof?.status !== "not-enough" || checks?.enough !== false) return undefined;
  if (![checks.searchRate, checks.typedFactRate].every((check) => check === null || check === true)) return undefined;
  const served = proof.grades?.served?.needs, other = proof.grades?.other?.needs;
  if (typeof served !== "number" || !Number.isSafeInteger(served) || served < 0 ||
      typeof other !== "number" || !Number.isSafeInteger(other) || other < 0 ||
      (served >= MIN_PROOF_GROUP && other >= MIN_PROOF_GROUP)) return undefined;
  return value;
}

// What the files alone decide, from the context map of a report: the context files, the start, the context files that
// no link reaches from the start, and the links to a missing file.
function filesOf(report: Report): HealthFiles {
  const start = Array.isArray(report.startLoad) ? report.startLoad : report.startLoad?.items ?? [];
  const context = Array.isArray(report.contextFiles) ? report.contextFiles : report.contextFiles?.list ?? [];
  const steps = new Map((report.map?.files ?? []).map((file) => [file.path, file.steps] as const));
  const startPaths = new Set(start.map((item) => item.path));
  return {
    count: context.length, tokens: context.reduce((sum, file) => sum + (file.tokens ?? 0), 0),
    start: start.length, startTokens: start.reduce((sum, item) => sum + (item.tokens ?? 0), 0),
    unreachable: context.filter((file) => !startPaths.has(file.path) && steps.get(file.path) == null).length,
    broken: report.map?.totals?.brokenLinks ?? 0,
  };
}
// The price of past runs, as Claude Code reported it: each analyzed session, and the checks (the grouping, the search
// for facts in two places, and the check of each session). Fewer than 3 sessions with a price give no size.
const price = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
function priceOf(report: Report): HealthPrice | null {
  const sessions = (report.intents?.sessions ?? []).filter((item) => item.status === "ok").map((item) => item.costUsd).filter(price);
  if (sessions.length < 3) return null;
  const checks = [report.groups?.costUsd, report.duplicates?.check?.costUsd, ...(report.needs?.sessions ?? []).map((item) => item.check?.costUsd)].filter(price);
  return { low: Math.min(...sessions), high: Math.max(...sessions), checks: checks.reduce((sum, value) => sum + value, 0), runs: sessions.length };
}
// The newest sessions that the score reads: the setting of the project, else the default of context-health.
const limitOf = (settings: Settings | undefined) => { const value = Number(settings?.sessions ?? 20); return Number.isInteger(value) && value > 0 ? value : 20; };
// The same for the folder of a project, for the page of a session (the words of a session left out as too old).
export const limitFor = (root: string) => { const data = dataRoot(); return limitOf(data ? json<Settings>(join(data, projectKey(root), "settings.json")) : undefined); };

type Score = NonNullable<NonNullable<Report["health"]>["v1"]>;

function scoreMath(score?: Score): ScoreMath | null {
  const grades = score?.grades;
  if (!grades?.total) return null;
  const full = grades.served ?? 0, half = (grades.slow ?? 0) + (grades.searched ?? 0);
  const halfPoints = half / 2, points = full + halfPoints;
  const unusedStart = score?.penalty?.unusedTokens ?? 0;
  return { needs: grades.total, full, half, missed: grades.missed ?? 0, halfPoints, points,
    percent: Math.round(100 * points / grades.total), penalty: score?.penalty?.points ?? 0, unusedStart };
}

function scoreReason(state: HealthView["state"], score?: Score): string | null {
  if (state === "score") return null;
  const analyzed = score?.base?.analysed, needs = needsOf(score);
  if (analyzed === 0 || (analyzed == null && !needs)) return "No sessions have been analyzed yet.";
  if (!needs) return "The analyzed sessions did not need any context files or rules.";
  if (state === "thin") return `A score needs ${MIN_NEEDS} recorded needs, and the report has ${needs}.`;
  if (state === "not-proven") {
    const proof = score?.proof;
    if (!proof?.status) return "The saved report has no git history check to confirm the score.";
    if (proof?.status === "no-data") return "The git history check could not run because no analyzed session needed a file.";
    if (proof?.status === "not-enough" || proof?.checks?.enough === false) {
      const served = proof.grades?.served?.needs, other = proof.grades?.other?.needs;
      if ([proof.text, score?.reason].some((text) => typeof text === "string" && text.includes("not a git repository"))) return "The git history check needs a git repository to see what the agent could read at the time.";
      const leftOut = proof.sessions?.leftOut;
      if (proof.sessions?.used === 0 && Array.isArray(leftOut) && leftOut.length && leftOut.every((entry) => entry?.reason === "no-commit-before")) return "The git history check could not use these sessions because the project had no commit before they started.";
      if (served == null || other == null) return "The git history check needs at least 10 needs in each group from sessions with a commit.";
      return `The git history check needs at least 10 needs in each group, and found ${served} served and ${other} slow or missed needs in sessions with a commit.`;
    }
    if (score?.proof?.checks?.searchRate === false) return "The git history check found that the agent did not search less often for needs it could reach from the start.";
    if (score?.proof?.checks?.typedFactRate === false) return "The git history check found that you typed rules more often for needs the agent could reach from the start.";
    return "The git history check did not confirm the score.";
  }
  return "The last analysis did not produce a score.";
}

const evidenceKey = (...parts: Array<string | number | null | undefined>) => JSON.stringify(parts);
const factEvidenceKey = (text: string, file?: string | null) => evidenceKey(text.replace(/\s+/g, " ").trim(), file ?? null);
const readIdOf = (session: string, event: ReportEvent) => createHash("sha256")
  .update(evidenceKey(session, event.i, event.path, event.message, event.thread, event.tool)).digest("hex");

function dashboardEvidence(report: Report) {
  const files = new Map<string, DashboardEvidence[]>(), facts = new Map<string, DashboardEvidence[]>();
  const sessions = new Map((report.sessions?.list ?? []).map((session) => [session.sessionId, session]));
  const goals = new Map((report.intents?.sessions ?? []).flatMap((session) =>
    (session.intents ?? []).map((intent) => [evidenceKey(session.sessionId, intent.id), intent.goal] as const)));
  const routes = new Set((report.routes?.intents ?? []).flatMap((intent) => (intent.needs ?? []).flatMap((need) =>
    need.needId ? [evidenceKey(intent.sessionId, intent.intentId, need.needId, need.path)] : [])));
  const seen = new Set<string>();
  for (const entry of report.needs?.sessions ?? []) {
    const id = entry.sessionId, session = sessions.get(id);
    if (!id || !session) continue;
    const events = new Map(session.events?.map((event) => [event.i, event]));
    const title = session.title ?? sessionTitle(session.messages?.find((message) => message.kind === "user")?.text) ?? "Session with no title";
    for (const intent of entry.intents ?? []) for (const need of intent.needs ?? []) {
      if (!intent.intentId || !need.id) continue;
      const key = evidenceKey(id, intent.intentId, need.id, need.path);
      const fact = need.kind === "missing" && typeof need.text === "string" ? factEvidenceKey(need.text, need.savedPath) : null;
      const file = need.kind === "file" && need.path && routes.has(key) ? need.path : null;
      if ((!fact && !file) || seen.has(key)) continue;
      const event = file && need.firstEvent != null ? events.get(need.firstEvent) : undefined;
      const message = (file ? need.firstMessage : need.message) ?? event?.message ?? null;
      const thread = (file ? need.thread ?? event?.thread : "main") ?? null;
      if (message == null) continue;
      const read = Boolean(event?.kind === "read" && event.path === file && event.message === message && event.thread === thread);
      const readId = read && event && (thread === "main" || /^agent:[A-Za-z0-9_-]+$/.test(thread ?? "")) ? readIdOf(id, event) : null;
      const rows = fact ? facts : files, group = fact ?? file!;
      const evidence = rows.get(group) ?? [];
      evidence.push({ sessionId: id, title, date: session.startedAt ?? null, goal: goals.get(evidenceKey(id, intent.intentId)) ?? null, message, thread, read, readId });
      rows.set(group, evidence);
      seen.add(key);
    }
  }
  return { files, facts };
}

function dashboardErrors(report: Report, timeOf: ReturnType<typeof fileTimes>): DashboardErrorGroup[] {
  const groups = new Map<DashboardErrorGroup["kind"], DashboardErrorGroup["items"]>(
    (["missed", "far", "links", "rules", "unused"] as const).map((kind) => [kind, []]),
  );
  const items = (key: string) => report.health?.v1?.questions?.find((question) => question.key === key)?.items ?? [];
  const countOf = (item: ScoreItem) => item.uses ?? item.tokens ?? Number(/^[\d,]+/.exec(item.count)?.[0].replace(/,/g, "") ?? 0);
  const live = (path: string) => timeOf(path) !== null;
  const evidence = dashboardEvidence(report);
  const put = (kind: DashboardErrorGroup["kind"], text: string, paths: string[], count: number, occasions?: DashboardEvidence[]) => {
    groups.get(kind)?.push({ text, paths, count, ...(occasions?.length && { evidence: occasions }) });
  };
  const factPath = (item: ScoreItem) => item.savedPath ?? item.path;
  const factKey = (item: ScoreItem) => factEvidenceKey(item.label, factPath(item));
  const told = new Map(items("told").map((item) => [factKey(item), item]));
  const missedFacts = new Set<string>();
  const putFact = (item: ScoreItem) => {
    const key = factKey(item), file = factPath(item);
    if (missedFacts.has(key) || item.saved || told.get(key)?.saved || (file && !live(file))) return;
    if (!file && told.has(key)) return;
    missedFacts.add(key);
    const count = countOf(item);
    const place = file ? ` The rule is in ${file}, but no link reaches that file from the start.` : "";
    put("missed", `The agent needed this fact ${plural(count, "time", "times")} and could not find it. “${item.label}”${place}`, file ? [file] : [], count, evidence.facts.get(key));
  };
  for (const item of items("find")) {
    if (item.kind === "fact") { putFact(item); continue; }
    if (item.kind !== "file") continue;
    const file = item.path ?? item.label;
    if (!live(file)) continue;
    const count = countOf(item), occasions = evidence.files.get(file);
    const across = occasions?.length === count ? ` across ${plural(new Set(occasions.map((occasion) => occasion.sessionId)).size, "session", "sessions")}` : "";
    const reads = occasions?.filter((occasion) => occasion.read).length ?? 0;
    const readSummary = reads === 0 ? "" : reads === count ? " The agent read it each time." : ` The report records ${plural(reads, "read", "reads")}.`;
    put("links", `No link reaches ${file} from the start, and it was needed ${plural(count, "time", "times")}${across}.${readSummary}`, [file], count, occasions);
  }
  for (const item of items("close")) {
    if (item.kind !== "file") continue;
    const file = item.path ?? item.label;
    if (!live(file)) continue;
    const count = countOf(item), steps = item.steps ?? report.map?.files?.find((entry) => entry.path === file)?.steps;
    if (steps != null && steps >= 2) {
      const typed = items("told").flatMap((rule) => rule.saved && factPath(rule) === file ? evidence.facts.get(factKey(rule)) ?? [] : []);
      put("far", `${file} was needed ${plural(count, "time", "times")} and is ${steps} links from the start.`, [file], count, [...(evidence.files.get(file) ?? []), ...typed]);
    }
  }
  for (const link of report.map?.broken ?? []) {
    if (live(link.source) && typeof timeOf(link.target) !== "number") put("links", `${link.source}${link.line ? ` on line ${link.line}` : ""} links to the missing file ${link.target}.`, [link.source, link.target], 1);
  }
  for (const item of items("told")) {
    if (item.saved) continue;
    if (factPath(item)) { putFact(item); continue; }
    const count = countOf(item);
    put("rules", `You typed this rule ${plural(count, "time", "times")}, and it is in no file. “${item.label}”`, [], count, evidence.facts.get(factKey(item)));
  }
  if ((report.health?.v1?.penalty?.points ?? 0) > 0) for (const item of items("lean")) {
    const file = item.path ?? item.label;
    if (live(file)) put("unused", `${file} loads ${plural(countOf(item), "token", "tokens")} at the start and was never used.`, [file], countOf(item));
  }
  return [...groups].flatMap(([kind, rows]) => rows.length ? [{ kind, items: rows.sort((a, b) => b.count - a.count) }] : []);
}

// A question shows ITEMS items, and More shows up to REST others.
const ITEMS = 5, REST = 45;
function view(root: string, handbook: string | null): DashboardHealthView {
  const key = projectKey(root), data = dataRoot();
  const empty: DashboardHealthView = { scoreReason: "No sessions have been analyzed yet.", scoreMath: null, errors: [], key, name: basename(root), path: tilde(root), handbook, auto: { on: null, last: null }, state: "none", score: null, label: null, at: null, analysed: 0, sessions: 0, reports: 0, needs: 0, parts: [], questions: [], fixes: [], fixTotal: 0, smaller: [], stale: 0, limit: limitOf(data ? json<Settings>(join(data, key, "settings.json")) : undefined), price: null, files: { count: 0, tokens: 0, needed: null, start: 0, startTokens: 0, unreachable: 0, broken: 0 }, numbers: [], recent: [] };
  // No tool, no numbers: a report folder that CONTEXT_HEALTH_HOME names is not read without the tool, so the page never
  // offers a run that cannot start.
  if (!data || !healthToolRoot()) return { ...empty, state: "tool-missing", missing: companionsMissing(), recent: [] };
  const dir = join(data, key), report = reportOf(dir), summary = json<Summary>(join(dir, "summary.json"));
  if (!report) return { ...empty, recent: openSessions(root, []) };
  const v1 = report.health?.v1, grades = v1?.grades;
  const context = Array.isArray(report.contextFiles) ? report.contextFiles : report.contextFiles?.list ?? [];
  const needed = new Set<string>();
  for (const session of report.needs?.sessions ?? []) for (const intent of session.intents ?? []) for (const need of intent.needs ?? []) if (need.path && need.state !== "gone") needed.add(need.path);
  const used = context.filter((file) => needed.has(file.path)).length;
  const list = report.sessions?.list ?? [];
  const reads = list.reduce((sum, session) => sum + (session.totals?.reads ?? 0), 0), searches = list.reduce((sum, session) => sum + (session.totals?.searches ?? 0), 0);
  const analysed = v1?.base?.analysed ?? 0;
  const numbers: HealthNumber[] = [];
  const metrics = report.routes?.metrics;
  if (metrics?.averageRoute?.steps != null) numbers.push({ value: String(metrics.averageRoute.steps), text: "links to a needed file, on average" });
  if (report.duplicates?.facts?.length) numbers.push({ value: number(report.duplicates.facts.length), text: report.duplicates.facts.length === 1 ? "fact is written in two places" : "facts are written in two places" });
  if (list.length) numbers.push({ value: number(reads), text: `reads in the ${plural(list.length, "session", "sessions")} of the report` }, { value: number(searches), text: `searches in the ${plural(list.length, "session", "sessions")} of the report` });
  const state = stateOf(v1);
  let reportMs: number | null = summary?.at ? Date.parse(summary.at) : NaN;
  if (!Number.isFinite(reportMs)) { try { reportMs = statSync(join(dir, "report.json")).mtimeMs; } catch { reportMs = null; } }
  const timeOf = fileTimes(root);
  const stale = staleOf(timeOf, reportMs, knownFiles(report));
  const fixes = (report.fixes?.list ?? []).map((fix) => fixOf(fix, stale(fix)));
  const errors = dashboardErrors(report, timeOf);
  return {
    ...empty, state, scoreEstimate: estimateFor(v1), scoreReason: scoreReason(state, v1), scoreMath: scoreMath(v1), errors,
    ...(errors.some((group) => group.items.some((item) => item.evidence?.some((occasion) => occasion.readId))) && { showContextAvailable: !!showContext() }),
    score: state === "score" ? v1!.score : null, label: state === "score" ? v1!.label : null,
    at: summary?.at ?? null, analysed, sessions: list.length, reports: json<unknown[]>(join(dir, "history.json"))?.length ?? 0,
    needs: grades?.total ?? 0,
    parts: grades ? (["served", "slow", "searched", "missed"] as const).map((grade) => ({ grade, count: grades[grade] ?? 0 })) : [],
    questions: (v1?.questions ?? []).map((question): HealthQuestion => ({
      key: question.key, title: TITLES[question.title] ?? question.title, answer: answerOf(question.key, question.answer, grades),
      items: (question.items ?? []).slice(0, ITEMS).map((item): HealthItem => ({ kind: item.kind as HealthItem["kind"], label: item.label, count: item.count, text: item.text })),
      more: Math.max(0, (question.items ?? []).length - ITEMS),
      ...((question.items ?? []).length > ITEMS && { rest: (question.items ?? []).slice(ITEMS, ITEMS + REST).map((item): HealthItem => ({ kind: item.kind as HealthItem["kind"], label: item.label, count: item.count, text: item.text })) }),
    })),
    fixes, fixTotal: Math.max(report.fixes?.total ?? 0, report.fixes?.list?.length ?? 0),
    smaller: (report.fixes?.smaller ?? []).map((fix) => fixOf(fix, stale(fix))), stale: fixes.filter((fix) => fix.stale).length, price: priceOf(report),
    files: { ...filesOf(report), needed: analysed ? used : null },
    numbers,
    recent: openSessions(root, reportSessions(report), reportMs),
  };
}
// The answer of a question of the report, as the page says it. "Are the needed files close to the start? Yes" is true of
// the files that a link reaches. When no need was reached by a link at all, Yes says the wrong thing next to 0 needs
// found directly, so the page says what is true.
//
// Some answers of the report are short forms that a first user can not read ("32 files slow", "4 rules typed, 0 already
// saved"). The known forms of context-health (src/score-v1.mjs) are said again in plain words. An answer of another form
// stays as the report says it.
const TITLES: Record<string, string> = { "Is the start load lean?": "Is everything that loads at the start used?" };
const whole = (text: string) => Number(text.replace(/,/g, ""));
export function answerOf(key: string, answer: string | null, grades: Record<string, number> | undefined): string {
  if (key === "close" && answer === "Yes" && grades && (grades.total ?? 0) > 0 && (grades.served ?? 0) + (grades.slow ?? 0) === 0) return "No need was reached by a link from the start";
  if (answer == null) return "No data";
  const slow = key === "close" ? /^([\d,]+) files? slow$/.exec(answer) : null;
  // Slow is two or more links, or one link behind a folder link only (gradeOf of src/score-v1.mjs).
  if (slow) return `${slow[1]} ${whole(slow[1]!) === 1 ? "file is" : "files are"} not close to the start (two or more links, or only a folder link)`;
  // "Yes" to this question means that no rule was typed: the true answer is no.
  if (key === "told" && answer === "Yes") return "No, you typed no rule by hand.";
  const told = key === "told" ? /^([\d,]+) rules? typed, ([\d,]+) already saved$/.exec(answer) : null;
  if (told) {
    const typed = whole(told[1]!), saved = whole(told[2]!);
    // Saved counts a rule in a file that a link reaches from the start. A rule can be in a file with no route: it is in
    // your files, but not saved for the agent.
    const where = saved === 0 ? (typed === 1 ? "It is not in a file that the agent reaches." : "None is in a file that the agent reaches.")
      : saved >= typed ? (typed === 1 ? "It is in a file that the agent reaches." : "All of them are in files that the agent reaches.")
      : `${told[2]} of them ${saved === 1 ? "is" : "are"} in a file that the agent reaches.`;
    return `You told the agent ${told[1]} ${typed === 1 ? "rule" : "rules"} by hand. ${where}`;
  }
  return answer;
}

// ---------- the sessions ----------

// The sessions of the report, newest first. A session that context-health analyzed for the score has the mark.
function reportSessions(report: Report): HealthSession[] {
  const scored = new Set((report.intents?.sessions ?? []).filter((item) => item.status === "ok").map((item) => item.sessionId));
  return (report.sessions?.list ?? []).filter((item) => item.sessionId && item.startedAt)
    .map((item): HealthSession => ({ id: item.sessionId!, title: item.title || sessionTitle(item.messages?.find((message) => message.kind === "user" && message.text?.trim())?.text) || "Session with no title", start: item.startedAt!, reads: item.totals?.reads ?? 0, readTokens: item.totals?.readTokens ?? 0, ...(scored.has(item.sessionId) && { scored: true as const }) }))
    .sort((a, b) => b.start.localeCompare(a.start));
}
// The sessions of Claude Code that are open now in the folder of the project (the files of its sessions folder, one for
// each process that is alive). An open session of the report gets the mark. Another one comes first, with its name.
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; } };
export function openNow(root: string): Array<{ id: string; title: string; start: string }> {
  const dir = join(configRoot("claude"), "sessions");
  let names: string[];
  try { names = readdirSync(dir).filter((name) => name.endsWith(".json")); } catch { return []; }
  return names.flatMap((name) => {
    const agent = json<{ pid?: number; sessionId?: string; cwd?: string; kind?: string; name?: string; startedAt?: number }>(join(dir, name));
    if (!agent?.sessionId || agent.cwd !== root || agent.kind !== "interactive" || !Number.isSafeInteger(agent.pid) || !alive(agent.pid!)) return [];
    // The name that Claude Code gives a process is not the title of a session. The row has the word Open, so the title
    // says only that there is none yet.
    return [{ id: agent.sessionId, title: "Session with no title", start: new Date(agent.startedAt ?? Date.now()).toISOString() }];
  });
}
// The sessions that are open now, then the sessions of the folder of the project that the report does not have yet
// (newer than the report, or all of them with no report: after), then the sessions of the report. An open session of
// the folder or of the report gets the mark.
function openSessions(root: string, listed: HealthSession[], after: number | null = null): HealthSession[] {
  const open = openNow(root), ids = new Set(open.map((item) => item.id)), known = new Set(listed.map((item) => item.id));
  const fresh = folderSessions(root, known, after);
  const seen = new Set([...known, ...fresh.map((item) => item.id)]);
  // An open session that is in no list has the title of its saved chat when there is one, as its page has.
  const extra = open.filter((item) => !seen.has(item.id)).map((item): HealthSession => ({ ...item, title: titleIn(root, item.id) ?? item.title, reads: 0, readTokens: 0, open: true }));
  const mark = (item: HealthSession) => ids.has(item.id) ? { ...item, open: true as const } : item;
  // The sessions that the report does not have and the ones that it has are one list by their start: a session that the
  // report left out (one message, older than the newest of the score) can have started before the report.
  return [...extra.sort((a, b) => b.start.localeCompare(a.start)), ...[...fresh, ...listed].sort((a, b) => b.start.localeCompare(a.start)).map(mark)];
}

// The title of a session from its first message, cut on a word: the same rule on the Dashboard and on the page of a
// session (session-data.ts), so a row and its page have the same title. Pasted text keeps its words.
const TITLE = 90;
export function sessionTitle(text: string | null | undefined): string | null {
  const line = (text ?? "").replace(/<\/?pasted[_-]?(?:content|text)?(?:\s[^>]*)?>/gi, "").replace(/\s+/g, " ").trim();
  if (!line) return null;
  if (line.length <= TITLE) return line;
  const cut = line.slice(0, TITLE), space = cut.lastIndexOf(" ");
  return `${(space > TITLE * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}...`;
}
// The Claude projects folders of a project: projects/<the path, with - for each sign that is not a letter or a digit>
// (and the older form with - for / and . only), each a real folder inside the Claude projects folder.
export function claudeFolders(root: string, claudeSettingsHome = configRoot("claude")): string[] {
  let base: string;
  try { base = realpathSync(join(claudeSettingsHome, "projects")); } catch { return []; }
  return [...new Set([root.replace(/[^A-Za-z0-9]/g, "-"), root.replaceAll("/", "-").replaceAll(".", "-")])].flatMap((name) => {
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name === "." || name === "..") return [];
    try { const dir = realpathSync(join(base, name)); return dir.startsWith(base + sep) ? [dir] : []; } catch { return []; }
  });
}
// The head of a saved chat: the title (a title that the person gave, else the one of Claude Code, else the first
// message, else the words of the first command of the person, else "Session with no title"), the time of its first
// record, the folder where it ran (the first cwd), and if it is a session of a person. A session of a command, such as
// the analysis itself (claude -p, entrypoint sdk-cli), is not: it has no record with another entrypoint. A session that
// starts with a slash command (/goal, /clear, /model, a skill) is one. Only the first HEAD bytes are read, and the
// answer is kept while the file keeps its time and its size. null: the file can not be read.
const HEAD = 64 * 1024, FOLDER_SESSIONS = 30;
type Head = { title: string; start: string | null; cwd: string | null; sessionId: string | null; person: boolean } | null;
const heads = new Map<string, { stamp: string; head: Head }>();
const ID = /^([A-Za-z0-9][A-Za-z0-9._-]*)\.jsonl$/;
const NO_TITLE = "Session with no title";
function headOf(file: string, stamp: string): Head {
  const before = heads.get(file);
  if (before?.stamp === stamp) return before.head;
  let text = "";
  try {
    const fd = openSync(file, "r");
    try { const buffer = Buffer.alloc(HEAD); text = buffer.toString("utf8", 0, readSync(fd, buffer, 0, HEAD, 0)); } finally { closeSync(fd); }
  } catch { return null; }
  const lines = text.split("\n");
  if (text.length >= HEAD) lines.pop();
  let start: string | null = null, cwd: string | null = null, sessionId: string | null = null, first: string | null = null, args: string | null = null, named: string | null = null, given: string | null = null, people = 0, command = 0;
  for (const line of lines) {
    let record: { type?: string; timestamp?: string; cwd?: string; sessionId?: string; entrypoint?: string; isMeta?: boolean; isSidechain?: boolean; customTitle?: string; aiTitle?: string; message?: { content?: unknown } };
    try { record = JSON.parse(line); } catch { continue; }
    // A line that is not an object (null, a number, a list) is not a record.
    if (!record || typeof record !== "object" || Array.isArray(record)) continue;
    if (record.entrypoint === "sdk-cli") command += 1; else if (record.entrypoint) people += 1;
    if (!start && typeof record.timestamp === "string" && !Number.isNaN(Date.parse(record.timestamp))) start = new Date(record.timestamp).toISOString();
    if (!cwd && typeof record.cwd === "string" && record.cwd) cwd = record.cwd;
    if (!sessionId && typeof record.sessionId === "string" && !record.isSidechain) sessionId = record.sessionId;
    if (record.type === "custom-title" && typeof record.customTitle === "string" && record.customTitle.trim()) given = record.customTitle.trim();
    if (record.type === "ai-title" && typeof record.aiTitle === "string" && record.aiTitle.trim()) named = record.aiTitle.trim();
    if (first || record.type !== "user" || record.isMeta || record.isSidechain) continue;
    const content = record.message?.content;
    const words = typeof content === "string" ? content : Array.isArray(content) ? content.filter((block) => block?.type === "text").map((block) => String(block.text ?? "")).join("\n") : "";
    // A command of Claude Code, its output, or a finished task is not a message of the person. The words after the
    // first command of the person are a title when there is no other one.
    if (!args) args = /<command-args>([\s\S]*?)<\/command-args>/.exec(words)?.[1]?.trim() || null;
    if (words.trim() && !/^\s*<(?:command-|local-command|bash-|task-notification|system-reminder)/.test(words)) first = words;
  }
  const head: Head = { title: given ?? named ?? sessionTitle(first) ?? sessionTitle(args) ?? NO_TITLE, start, cwd, sessionId, person: !(command && !people) };
  heads.set(file, { stamp, head });
  while (heads.size > 600) heads.delete(heads.keys().next().value!);
  return head;
}
// The name of a Claude projects folder is lossy: /a/my-proj, /a/my/proj and /a/my.proj share one folder. So a session
// counts for the project only when it ran in the folder of the project or in a folder under it (its first cwd). A head
// with no cwd can not tell, and counts.
function ranIn(root: string, cwd: string | null): boolean {
  if (!cwd) return true;
  const under = (path: string, top: string) => path === top || path.startsWith(top.endsWith(sep) ? top : top + sep);
  if (under(cwd, root)) return true;
  try { return under(realpathSync(cwd), realpathSync(root)); } catch { return false; }
}
// The sessions of the folder of the project that the report does not have: not in known, and newer than after (the
// time of the report) when there is one. Newest first, the sessions of a person that ran in the project, at most
// FOLDER_SESSIONS. The heads are kept, so a later look reads only the files that changed.
function folderSessions(root: string, known: Set<string>, after: number | null): HealthSession[] {
  const files = claudeFolders(root).flatMap((dir) => {
    let names: string[];
    try { names = readdirSync(dir); } catch { return []; }
    return names.flatMap((name) => {
      const id = ID.exec(name)?.[1];
      if (!id || known.has(id)) return [];
      try { const info = statSync(join(dir, name)); return info.isFile() && (after === null || info.mtimeMs > after) ? [{ id, file: join(dir, name), time: info.mtimeMs, stamp: `${info.mtimeMs}:${info.size}` }] : []; } catch { return []; }
    });
  }).sort((a, b) => b.time - a.time);
  const seen = new Set<string>(), found: HealthSession[] = [];
  for (const item of files) {
    if (found.length >= FOLDER_SESSIONS) break;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const head = headOf(item.file, item.stamp);
    if (head?.person && ranIn(root, head.cwd)) found.push({ id: item.id, title: head.title, start: head.start ?? new Date(item.time).toISOString(), reads: 0, readTokens: 0, fresh: true });
  }
  return found.sort((a, b) => b.start.localeCompare(a.start));
}
// The title of the head of a saved chat in the folder of the project, or null.
export function titleIn(root: string, id: string): string | null {
  const file = inProjectFolder(root, id);
  if (!file) return null;
  try { const info = statSync(file); const title = headOf(file, `${info.mtimeMs}:${info.size}`)?.title; return title && title !== NO_TITLE ? title : null; } catch { return null; }
}
// A session whose saved chat is in the Claude projects folder of the project (a real file in that folder) and that ran
// in the folder of the project (see ranIn).
export function inProjectFolder(root: string, id: string, requireCwd = false, claudeSettingsHome?: string): string | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) return null;
  for (const dir of claudeFolders(root, claudeSettingsHome)) {
    try {
      const file = realpathSync(join(dir, `${id}.jsonl`)), info = statSync(file);
      if (file !== join(dir, `${id}.jsonl`) || !info.isFile()) continue;
      const head = headOf(file, `${info.mtimeMs}:${info.size}`);
      if (head && (!requireCwd || head.cwd) && (!head.sessionId || head.sessionId === id) && ranIn(root, head.cwd)) return file;
    } catch { /* not here */ }
  }
  return null;
}

// ---------- the context-health command, with no model call ----------

function run(args: string[]): Promise<string> {
  const tool = healthCommand();
  if (!tool) return Promise.reject(new Error("The context analysis is not on this machine."));
  return new Promise((done, fail) => execFile(process.execPath, [tool, ...args], { maxBuffer: 64 * 1024 * 1024, timeout: 120000 },
    (error, stdout, stderr) => error ? fail(new Error(lastLine(stderr) || lastLine(stdout) || "The context analysis did not answer.")) : done(stdout)));
}
// The last line of an output that is a sentence. A stack or a version line of Node is not one.
const lastLine = (text: string) => text.trim().split("\n").map((line) => line.trim()).filter((line) => line && !/^(Node\.js v|at |\^|node:)/.test(line)).at(-1) ?? "";

// ---------- the actions ----------

// The key of a project is the name of its folder and 6 signs of a hash, so it can hold a space or any other sign of a
// folder name. It is one part of a path: no slash, no backslash, no NUL, and not "." or "..". rootOf then keeps only a key
// that projectKey gives for the folder that it finds.
const Key = z.string().min(1).max(300).refine((key) => !/[/\\\0]/.test(key) && key !== "." && key !== "..", "This is not the key of a project.");
const Request = z.object({ instance: z.string().min(1).optional(), project: Key.optional() });
export { Request as HealthRequest };
// The folder of the project: of a handbook of the local version by its registration, of a report folder by its settings.
// A handbook that context-health has not looked at yet has no report folder: its key then names the folder of its
// registration, so its context pages and its open sessions answer with their empty state.
export function rootOf(request: z.infer<typeof Request>): { root: string; handbook: string | null } {
  if (request.instance) {
    const project = projects().find((item) => item.name === request.instance);
    if (!project) throw new Error("This handbook has no project folder on this machine.");
    return { root: project.project, handbook: project.name };
  }
  const data = dataRoot();
  const saved = data && request.project ? json<{ root?: string }>(join(data, request.project, "settings.json"))?.root : undefined;
  const local = projects();
  const root = saved ?? (request.project ? local.find((item) => projectKey(item.project) === request.project)?.project : undefined);
  if (!root || projectKey(root) !== request.project) throw new Error("No report of this project.");
  return { root, handbook: local.find((item) => item.project === root)?.name ?? null };
}
export function healthView(body: unknown): DashboardHealthView {
  const { root, handbook } = rootOf(Request.parse(body));
  return { ...view(root, handbook), auto: autoOf(projectKey(root)) };
}
// The switch of the update by itself, for one project.
export async function healthAuto(body: unknown): Promise<{ on: boolean }> {
  const request = Request.extend({ on: z.boolean() }).parse(body);
  await setAuto(projectKey(rootOf(request).root), { on: request.on });
  return { on: request.on };
}
// A summary can carry a confirmed score, but an estimate needs the proof from the full report.
function scoreOf(dir: string): HealthScore {
  const summary = json<Summary>(join(dir, "summary.json"));
  const report = !summary || summary.shown === "thin" || summary.shown === "not-proven" ? reportOf(dir)?.health?.v1 : undefined;
  const scored = report ? stateOf(report) === "score" : summary?.shown === "score" && summary.score != null;
  const result = report ?? summary;
  return { score: scored ? result?.score ?? null : null, label: scored ? result?.label ?? null : null, scoreEstimate: estimateFor(report), at: summary?.at ?? null, fixes: summary?.fixes ?? 0, waits: summary?.pending?.sessions ?? 0 };
}
// The rows of the home page: the projects with a report and no handbook of the local version, by name, and the score of
// each handbook of the local version, by its name, with the folder of its project.
export function healthProjects(): { projects: HealthProject[]; handbooks: Record<string, HealthHandbook> } {
  const data = dataRoot(), local = projects();
  // With no tool or no report folder yet, a handbook still has its key, so its top bar has the ways to its Context map
  // and History. The rows have no score then: the list says one time why.
  if (!data || !healthToolRoot() || !existsSync(data)) return { projects: [], handbooks: Object.fromEntries(local.map((item): [string, HealthHandbook] => [item.name, { key: projectKey(item.project), project: basename(item.project), path: tilde(item.project), score: null, label: null, at: null, fixes: 0, waits: 0 }])) };
  const withHandbook = new Set(local.map((item) => item.project));
  const rows = readdirSync(data, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry): HealthProject[] => {
    const root = json<{ root?: string }>(join(data, entry.name, "settings.json"))?.root;
    if (!root || projectKey(root) !== entry.name || withHandbook.has(root) || !existsSync(root)) return [];
    return [{ key: entry.name, name: basename(root), path: tilde(root), ...scoreOf(join(data, entry.name)) }];
  }).sort((a, b) => a.name.localeCompare(b.name));
  return { projects: rows, handbooks: Object.fromEntries(local.map((item): [string, HealthHandbook] => { const key = projectKey(item.project); return [item.name, { key, project: basename(item.project), path: tilde(item.project), ...scoreOf(join(data, key)) }]; })) };
}
// What an analysis would run now. It asks context-health, which reads the sessions and makes no model call for this.
// The question takes seconds on a project with many sessions, so the answer is kept for a minute, for the same report.
const ESTIMATE_MS = 60000;
const estimates = new Map<string, { stamp: string; at: number; answer: HealthEstimate }>();
const asking = new Map<string, Promise<HealthEstimate>>();
// The stamp of the report of a project: a new report makes a kept estimate old.
function reportStamp(key: string): string {
  try { const info = statSync(join(dataRoot() ?? "", key, "report.json")); return `${info.mtimeMs}:${info.size}`; } catch { return ""; }
}
export async function healthEstimate(body: unknown): Promise<HealthEstimate> {
  const request = Request.extend({ fresh: z.boolean().optional() }).parse(body);
  return estimateOf(rootOf(request).root, request.fresh === true);
}
// The mark of one session for its page (session-data.ts), by the same estimate as the rows of the Dashboard
// (analysisMark of contract.ts). A kept estimate of the same report answers at once, also an older one: the page of an
// open session reads again every few seconds, and the question takes seconds. An older one is asked again behind it.
// No tool, or a question that fails: null.
export async function sessionMark(root: string, id: string): Promise<AnalysisMark> {
  const key = projectKey(root), kept = estimates.get(key);
  if (kept && kept.stamp === reportStamp(key)) {
    if (Date.now() - kept.at >= ESTIMATE_MS) estimateOf(root).catch(() => undefined);
    return analysisMark(id, kept.answer);
  }
  try { return analysisMark(id, await estimateOf(root)); } catch { return null; }
}
// One question to the command at a time for a project: a second one while it runs gets the same answer.
function estimateOf(root: string, fresh = false): Promise<HealthEstimate> {
  const key = projectKey(root), running = asking.get(key);
  if (running) return running;
  const job = askEstimate(root, fresh).finally(() => asking.delete(key));
  asking.set(key, job);
  return job;
}
async function askEstimate(root: string, fresh: boolean): Promise<HealthEstimate> {
  const data = dataRoot(), key = projectKey(root), stamp = reportStamp(key);
  const before = estimates.get(key);
  if (!fresh && before && before.stamp === stamp && Date.now() - before.at < ESTIMATE_MS) return before.answer;
  const line = parsed<{ sessions?: number; total?: number; model?: string; ids?: unknown; skipped?: unknown; skippedTotal?: unknown }>((await run([root, "--estimate"])).trim().split("\n").at(-1) ?? "");
  if (!line) throw new Error("The context analysis gave no estimate.");
  const own = reportOf(join(data ?? "", key));
  // A context-health of tonight names the sessions that it counts: the page marks the same sessions. An older one does
  // not, and the page keeps its words of before.
  const ids = Array.isArray(line.ids) ? line.ids.filter((id): id is string => typeof id === "string") : null;
  const skipped = Array.isArray(line.skipped) ? line.skipped.filter((item): item is { id: string; reason: string } => typeof item?.id === "string" && typeof item?.reason === "string").map(({ id, reason }) => ({ id, reason })) : [];
  const sessions = line.sessions ?? 0, total = line.total ?? 0, ownParts = own ? partsOf(own) : null;
  // The prices of the other projects count only for a project with no price of its own.
  const others = ownParts && ownParts.sessions.length >= 3 ? [] : await othersParts(key);
  const cost = costOf(sessions, total, ownParts, others), one = costOf(1, 0, ownParts, others);
  const answer: HealthEstimate = { sessions, total, model: line.model ?? "", ...(!(own && priceOf(own)) && { others: othersOf(others) }),
    cost, runCost: { ...one, firstRunSessions: sessions },
    ...(ids && { ids, skipped, skippedTotal: typeof line.skippedTotal === "number" ? line.skippedTotal : skipped.length }) };
  estimates.set(key, { stamp, at: Date.now(), answer });
  return answer;
}
// A free check of the files: context-health counts the files of the project again with no model call, and writes its
// report in a new folder of the temp folder, which goes at the end. A context-health that knows --read-only makes a
// fresh report from the saved model answers and the files of today: the counts, and the changes that fit the files now
// (freshOf). An older one counts with --no-calls and --no-save, and gives the counts only. The saved report, the score, and the cache of the project stay as they are: a count
// with no analysis can drop a real score (see healthRoot), so this never writes in the report folder. The options of
// the project come from its settings, so the count is the one an analysis would make. One check of a project at a time:
// a second question while one runs gets the same answer.
//
// The command with --no-save writes only report.json and report.html in the folder of --out (no summary.json), so the
// counts come from report.json. It can be many megabytes, so a worker thread parses it and sends back only the counts.
// The saved fix sessions of the project are not passed: the command has no option for them, and the counts of the
// check are the ones of the files alone, which no session changes.
// A viewer that stops in the middle of a check leaves its folder, with the parsed text of the sessions. Each check first
// removes the folders of earlier checks that are older than 10 minutes (no check takes that long: the command stops at 2).
const CHECK_PREFIX = "gcontext-check-", CHECK_OLD_MS = 10 * 60000;
function clearOldChecks() {
  let names: string[];
  try { names = readdirSync(tmpdir()).filter((name) => name.startsWith(CHECK_PREFIX)); } catch { return; }
  for (const name of names) {
    const path = join(tmpdir(), name);
    try { const info = statSync(path); if (info.isDirectory() && Date.now() - info.mtimeMs > CHECK_OLD_MS) rmSync(path, { recursive: true, force: true }); } catch { /* gone, or not ours to read */ }
  }
}
// The counts of filesOf, from a report file, in a worker thread. The same rules as filesOf, in plain JavaScript. A report
// of a --read-only run also gives its changes (each with since and missing) and the saved changes that went away
// (readOnly.gone): only the fields of a change that the page uses.
const COUNTS = `(() => {
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
let report;
try { report = JSON.parse(readFileSync(workerData.file, "utf8")); } catch { parentPort.postMessage(null); return; }
const start = Array.isArray(report.startLoad) ? report.startLoad : (report.startLoad && report.startLoad.items) || [];
const context = Array.isArray(report.contextFiles) ? report.contextFiles : (report.contextFiles && report.contextFiles.list) || [];
const steps = new Map(((report.map && report.map.files) || []).map((file) => [file.path, file.steps]));
const startPaths = new Set(start.map((item) => item.path));
const pick = (fix) => ({ id: String(fix.id), kind: String(fix.kind), needs: fix.needs, files: fix.files, editFiles: fix.editFiles, target: fix.target, text: String(fix.text || ""), since: fix.since, savedId: fix.savedId, missing: Array.isArray(fix.missing) ? fix.missing : [], unchecked: fix.unchecked === true });
const fixes = report.fixes || {}, read = report.readOnly;
const savedReport = read && read.savedReport;
parentPort.postMessage({
  files: {
    count: context.length, tokens: context.reduce((sum, file) => sum + (file.tokens || 0), 0),
    start: start.length, startTokens: start.reduce((sum, item) => sum + (item.tokens || 0), 0),
    unreachable: context.filter((file) => !startPaths.has(file.path) && steps.get(file.path) == null).length,
    broken: (report.map && report.map.totals && report.map.totals.brokenLinks) || 0,
  },
  fixes: read ? { list: (fixes.list || []).map(pick), smaller: (fixes.smaller || []).map(pick), gone: (read.gone || []).map(pick), verdicts: read.savedVerdicts === true,
    saved: savedReport && typeof savedReport.fixes === "number" ? savedReport.fixes + (savedReport.smaller || 0) : null } : null,
});
})();`;
// verdicts: the tool keeps the saved verdicts of the corrections (readOnly.savedVerdicts). saved: the changes of the saved
// report (list and smaller), null with no saved report.
export type Fresh = { list: Fix[]; smaller: Fix[]; gone: Fix[]; verdicts?: boolean; saved?: number | null };
type Counted = { files: HealthFiles; fixes: Fresh | null };
function countsOf(file: string): Promise<Counted> {
  return new Promise((done, fail) => {
    const worker = new Worker(COUNTS, { eval: true, workerData: { file } });
    const no = () => fail(new Error("The context analysis wrote no count of the files."));
    worker.once("message", (answer: Counted | null) => { void worker.terminate(); if (answer) done(answer); else no(); });
    worker.once("error", no);
    worker.once("exit", no);
  });
}
// Does the context-health of this machine know --read-only? Its help text says so. The answer is asked one time for each
// version of the command (its file and its time), and kept when the call worked.
const helps = new Map<string, boolean>();
async function knowsReadOnly(): Promise<boolean> {
  const tool = healthCommand();
  if (!tool) return false;
  let stamp = tool;
  try { stamp += `:${statSync(tool).mtimeMs}`; } catch { /* the run says what is wrong */ }
  const known = helps.get(stamp);
  if (known !== undefined) return known;
  // A call that failed (a timeout, a tool with no help) answers no for this check only: the next check asks again.
  try { const answer = /--read-only\b/.test(await run(["--help"])); helps.set(stamp, answer); return answer; } catch { return false; }
}
const checking = new Map<string, Promise<HealthCheck>>();
export function healthCheck(body: unknown): Promise<HealthCheck> {
  const { root } = rootOf(Request.parse(body)), data = dataRoot(), key = projectKey(root);
  const running = checking.get(key);
  if (running) return running;
  const job = (async (): Promise<HealthCheck> => {
    const fresh = await knowsReadOnly();
    const saved = data ? json<Settings>(join(data, key, "settings.json")) : undefined;
    const options = [
      ...(saved?.oldPaths ?? []).flatMap((path) => ["--old-path", path]),
      ...(saved?.config ? ["--config", saved.config] : []),
      ...(saved?.claudeSettingsHome ? ["--claude-settings-home", saved.claudeSettingsHome] : []),
      ...(saved?.sessions != null ? ["--sessions", String(saved.sessions)] : []),
      ...(saved?.intentsModel ? ["--intents-model", saved.intentsModel] : []),
      ...(Array.isArray(saved?.ignore) ? ["--ignore", saved.ignore.join(",") || "none"] : []),
    ];
    clearOldChecks();
    const folder = mkdtempSync(join(tmpdir(), CHECK_PREFIX));
    try {
      // --read-only reads the saved options and the saved model answers itself, and writes only in --out.
      await run(fresh ? [root, "--read-only", "--no-open", "--out", join(folder, "report")]
        : [root, "--no-calls", "--no-open", "--no-save", "--out", join(folder, "report"), "--cache", join(folder, "cache"), ...options]);
      const counted = await countsOf(join(folder, "report", "report.json"));
      const report = data ? reportOf(join(data, key)) : undefined;
      return { at: new Date().toISOString(), now: counted.files, was: report ? filesOf(report) : null, ...(counted.fixes && { fresh: freshOf(counted.fixes) }) };
    } finally { rmSync(folder, { recursive: true, force: true }); }
  })().finally(() => checking.delete(key));
  checking.set(key, job);
  return job;
}
// The changes of a --read-only run for the page: the ones that fit the files of today (no file that they name is gone),
// the saved changes that no longer fit, and how many changes of today name a file that is gone (hidden). Only the files
// that a change is about count: its target and the files it edits can be files that it asks to create (an older
// context-health put them in missing too).
// A saved change no longer fits when context-health found no twin of it today (readOnly.gone), or when its twin names a
// file that is gone. Such a change is done or moved (gone), unless it rests on a session that the run could not read
// again (unchecked: the check can not tell). A saved change whose title is the title of a change that fits is that
// change: it counts as kept, and the change of today that has its title is not one more. So had, the changes of the
// saved report, is always done + fit + unchecked. kept: the saved ids of the changes that fit; added: the changes that
// fit and that the report did not have.
// A typed rule change of today with no saved twin, from a tool that does not keep the saved verdicts, is hidden: such a
// tool checks each correction again and makes typed rules of facts that the paid analysis dismissed.
export function freshOf(fixes: Fresh): NonNullable<HealthCheck["fresh"]> {
  const hidden = (fix: Fix) => !fixes.verdicts && fix.kind === "told" && fix.savedId === null;
  const fits = (fix: Fix) => !(fix.missing ?? []).some((path) => (fix.files ?? []).includes(path));
  const list = fixes.list.filter((fix) => !hidden(fix)), smaller = fixes.smaller.filter((fix) => !hidden(fix));
  const all = [...list, ...smaller], fit = all.filter(fits), unfit = all.filter((fix) => !fits(fix));
  const known = fixes.saved != null || fixes.gone.length > 0 || all.some((fix) => fix.savedId !== undefined);
  const kept = new Set(fit.map((fix) => fix.savedId).filter((id): id is string => typeof id === "string"));
  const byTitle = new Map(fit.map((fix) => [fixOf(fix).title, fix] as const));
  const adopted = new Set<Fix>();
  // The saved changes that are not in the list that fits: by their id in the saved report, each one time.
  const seen = new Set<string>();
  const left = [...fixes.gone.filter((fix) => !kept.has(fix.id)).map((fix) => ({ id: fix.id, fix })),
    ...unfit.filter((fix) => typeof fix.savedId === "string").map((fix) => ({ id: fix.savedId as string, fix }))]
    .filter((item) => !seen.has(item.id) && !!seen.add(item.id));
  const gone: HealthFix[] = [], unchecked: HealthFix[] = [];
  for (const { id, fix } of left) {
    const shown = fixOf(fix), twin = byTitle.get(shown.title);
    if (twin) { kept.add(id); if (twin.savedId === null) adopted.add(twin); continue; }
    (fix.unchecked ? unchecked : gone).push(shown);
  }
  const added = fit.filter((fix) => fix.savedId === null && !adopted.has(fix)).length;
  return {
    fixes: list.filter(fits).map((fix) => fixOf(fix)), smaller: smaller.filter(fits).map((fix) => fixOf(fix)),
    gone, unchecked, unfit: unfit.filter((fix) => typeof fix.savedId !== "string").length,
    ...(known && { kept: [...kept], added, counts: { had: kept.size + gone.length + unchecked.length, done: gone.length, fit: kept.size, added, unchecked: unchecked.length } }),
  };
}

// The prices of past runs on the other projects of this Mac, from their reports, for a project that has no price of
// its own yet: the analysis of each session, and the follow-up calls of the last run (the grouping, the search for
// facts in two places, and the check of each session). Each report is read in a worker thread, and its prices are kept
// while the file stays the same. A report over OTHER_MB is not read: the price is a hint, not worth a long read.
const OTHER_MB = 40;
const PRICES = `(() => {
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
let report;
try { report = JSON.parse(readFileSync(workerData.file, "utf8")); } catch { parentPort.postMessage(null); return; }
const ok = (value) => typeof value === "number" && Number.isFinite(value) && value >= 0;
const one = (value) => ok(value) ? value : null;
parentPort.postMessage({
  sessions: ((report.intents && report.intents.sessions) || []).filter((item) => item && item.status === "ok" && ok(item.costUsd)).map((item) => item.costUsd),
  groups: one(report.groups && report.groups.costUsd), duplicates: one(report.duplicates && report.duplicates.check && report.duplicates.check.costUsd),
  checks: ((report.needs && report.needs.sessions) || []).map((item) => item && item.check && item.check.costUsd).filter(ok),
});
})();`;
// The prices of one report: each analyzed session, and each follow-up call of its run.
export type CostParts = { sessions: number[]; groups: number | null; duplicates: number | null; checks: number[] };
function partsOf(report: Report): CostParts {
  const one = (value: unknown) => price(value) ? value : null;
  return { sessions: (report.intents?.sessions ?? []).filter((item) => item.status === "ok").map((item) => item.costUsd).filter(price),
    groups: one(report.groups?.costUsd), duplicates: one(report.duplicates?.check?.costUsd), checks: (report.needs?.sessions ?? []).map((item) => item.check?.costUsd).filter(price) };
}
const otherPrices = new Map<string, { stamp: string; parts: CostParts | null }>();
function pricesIn(file: string): Promise<CostParts | null> {
  return new Promise((done) => {
    const worker = new Worker(PRICES, { eval: true, workerData: { file }, resourceLimits: { maxOldGenerationSizeMb: 1024 } });
    worker.once("message", (answer: CostParts | null) => { void worker.terminate(); done(answer && Array.isArray(answer.sessions) ? answer : null); });
    worker.once("error", () => done(null));
    worker.once("exit", () => done(null));
  });
}
// The prices of each other project with a price of one session at least.
async function othersParts(except: string): Promise<CostParts[]> {
  const data = dataRoot();
  if (!data) return [];
  let names: string[];
  try { names = readdirSync(data).filter((name) => !name.startsWith(".") && name !== except); } catch { return []; }
  const found: CostParts[] = [];
  for (const name of names) {
    const root = json<{ root?: string }>(join(data, name, "settings.json"))?.root, file = join(data, name, "report.json");
    if (!root || projectKey(root) !== name || !existsSync(root)) continue;
    let stamp: string, size: number;
    try { const info = statSync(file); stamp = `${info.mtimeMs}:${info.size}`; size = info.size; } catch { continue; }
    if (size > OTHER_MB * 1024 * 1024) continue;
    let kept = otherPrices.get(file);
    if (kept?.stamp !== stamp) { kept = { stamp, parts: await pricesIn(file) }; otherPrices.set(file, kept); }
    if (kept.parts?.sessions.length) found.push(kept.parts);
  }
  return found;
}
// The older answer for a project with no price: the lowest and the highest price of one session on the other projects.
function othersOf(parts: CostParts[]): HealthEstimate["others"] {
  const all = parts.flatMap((item) => item.sessions);
  return all.length >= 3 ? { low: Math.min(...all), high: Math.max(...all), projects: parts.length } : null;
}

// The price of a run, from the lowest to the highest that it can cost. It is never lower than what a run does:
// - sessions wait: each one is analyzed (the lowest and the highest price of one session so far), and a run with a new
//   session always groups the work again (the low end adds the grouping call). The high end adds all follow-up calls of
//   the last run (the check of each session can run again when the files changed) and a check of each new session.
// - no session waits, but calls do: the follow-up calls only, each at the lowest price of one, up to all of them.
// With the prices of the other projects, the low end takes the lowest grouping call of a project, and the high end the
// follow-up calls of the project where they cost the most.
// basis: own, others, none. With fewer than 3 prices of one session there is no number (none).
const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
const followUps = (parts: CostParts) => [parts.groups, parts.duplicates, ...parts.checks].filter((value): value is number => value !== null);
export function costOf(sessions: number, calls: number, own: CostParts | null, others: CostParts[]): HealthCost {
  const ownOk = !!own && own.sessions.length >= 3;
  const list = ownOk ? [own!] : others.filter((item) => item.sessions.length);
  const prices = list.flatMap((item) => item.sessions);
  if (prices.length < 3) return { low: null, high: null, basis: "none" };
  const basis = ownOk ? { basis: "own" as const } : { basis: "others" as const, projects: list.length };
  const calls1 = list.flatMap(followUps), checks = list.flatMap((item) => item.checks);
  const groups = list.map((item) => item.groups).filter((value): value is number => value !== null);
  const allUps = Math.max(0, ...list.map((item) => sum(followUps(item))));
  if (sessions > 0) {
    const low = sessions * Math.min(...prices) + (groups.length ? Math.min(...groups) : 0);
    const high = sessions * (Math.max(...prices) + Math.max(0, ...checks)) + allUps;
    return { low, high, ...basis };
  }
  if (calls <= 0) return { low: 0, high: 0, ...basis };
  if (!calls1.length) return { low: null, high: null, basis: "none" };
  return { low: calls * Math.min(...calls1), high: Math.max(allUps, calls * Math.max(...calls1)), ...basis };
}

// What a run of the project needs (route.ts starts it): the report folder, the folder of the project, the command, and
// the file of its run, and if a report is there. The route keeps one run for each project, so the page can follow it, come back to it, and stop it.
export function healthRoot(body: unknown): { key: string; root: string; command: string; mark: string; report: boolean } {
  const { root } = rootOf(Request.parse(body));
  const command = healthCommand(), data = dataRoot();
  if (!command || !data) throw new Error("The context analysis is not on this machine.");
  const key = projectKey(root);
  // The file of a run is beside the report folders, not in one: context-health renames an old report folder only when
  // the new one does not exist yet.
  return { key, root, command, mark: join(data, ".runs", `${key}.json`), report: existsSync(join(data, key, "report.json")) };
}

// ---------- one session in show-context ----------

// The companion tools that are not on this machine, in this order. Both are looked for again at each call, so a tool
// that the agent installs later counts on the next read of a page.
export const companionsMissing = (): Companion[] => [...(healthToolRoot() ? [] : ["context-health" as const]), ...(showContext() ? [] : ["show-context" as const])];
// The show-context command, by the folders of PATH. null: it is not on this machine. A folder counts only when the
// command leads to a checkout of the tool, which holds bin/show-context.mjs, so another file of the same name is never
// taken for it (the same guard as healthToolRoot of src/local/health-tool.ts).
export function showContext(): string | null {
  const selected = process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
  if (selected) {
    const file = resolve(selected, "bin", "show-context.mjs");
    return existsSync(file) ? file : null;
  }
  // The show-context/ folder of this repo comes first, when gcontext runs from its checkout.
  const own = fileURLToPath(new URL("../../show-context/bin/show-context.mjs", import.meta.url));
  if (existsSync(own)) return own;
  for (const dir of (process.env.PATH ?? "").split(":")) {
    // A relative folder of PATH would resolve against the folder where the viewer started: it does not count.
    if (!dir || !isAbsolute(dir)) continue;
    try {
      const file = join(dirname(dirname(realpathSync(join(dir, "show-context")))), "bin", "show-context.mjs");
      if (existsSync(file)) return file;
    } catch { /* not in this folder */ }
  }
  return null;
}

function sessionReadFile(root: string, id: string, oldPaths: string[], listed: ReportSession | undefined, exact: boolean, claudeSettingsHome: string): string | null {
  const projectFile = [root, ...oldPaths].map((path) => inProjectFolder(path, id, exact, claudeSettingsHome)).find(Boolean) ?? null;
  if (!listed?.folder || !/^[A-Za-z0-9._-]+$/.test(listed.folder) || [".", ".."].includes(listed.folder)) return projectFile;
  try {
    const base = realpathSync(join(claudeSettingsHome, "projects"));
    const expected = join(base, listed.folder, `${id}.jsonl`);
    const file = realpathSync(expected), info = statSync(file);
    if (file !== expected || !info.isFile()) return projectFile;
    const head = headOf(file, `${info.mtimeMs}:${info.size}`);
    const roots = [root, ...oldPaths];
    if (head?.cwd && (!head.sessionId || head.sessionId === id) && roots.some((path) => ranIn(path, head.cwd))) return file;
  } catch { /* the report's copy is gone */ }
  return projectFile;
}

const ReadTarget = z.object({
  path: z.string().min(1).max(8192), toolUseId: z.string().min(1).max(256),
  recordId: z.string().min(1).max(256).optional(), at: z.union([z.string().max(128), z.number()]).optional(),
  agentId: z.string().regex(/^[A-Za-z0-9_-]+$/).max(128).optional(),
});
const READ_UNAVAILABLE = "The saved chat no longer has a matching file read.";
const READ_WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { lstatSync, readFileSync, readdirSync, realpathSync } = require("node:fs");
const { dirname, basename, join } = require("node:path");
(async () => {
  const { url, input } = workerData;
  const { file } = input;
  const sub = join(dirname(file), basename(file, ".jsonl"), "subagents");
  let bytes = 0;
  const maxBytes = 200 * 1024 * 1024;
  const allowed = (path) => {
    const candidate = path === file || (dirname(path) === sub && /^agent-[A-Za-z0-9_-]+\\.(?:jsonl|meta\\.json)$/.test(basename(path)));
    if (!candidate && path !== sub) return null;
    try { return realpathSync(path) === path ? lstatSync(path) : null; } catch { return null; }
  };
  const kind = (path) => allowed(path)?.isDirectory() ? "folder" : "none";
  const list = (path) => path === sub && kind(path) === "folder" ? readdirSync(path) : [];
  const readText = (path) => {
    const info = allowed(path);
    if (!info?.isFile()) return null;
    bytes += info.size;
    if (bytes > maxBytes) throw new Error("Saved chat too large");
    try { return readFileSync(path, "utf8"); } catch { return null; }
  };
  try {
    const { resolveReadEvent } = await import(url);
    if (typeof resolveReadEvent !== "function") return parentPort.postMessage({ outdated: true });
    parentPort.postMessage({ target: resolveReadEvent({ ...input, readText, kind, list }) });
  } catch { parentPort.postMessage({}); }
})();
`;
function exactRead(file: string, root: string, report: Report, listed: ReportSession, expected: ReportEvent,
  claudeSettingsHome: string, oldPaths: string[]): Promise<z.infer<typeof ReadTarget>> {
  const tool = healthToolRoot();
  const module = tool && join(tool, "src", "sessions.mjs");
  const outdated = "Opening an exact read needs a newer version of context-health.";
  if (!module || !existsSync(module)) return Promise.reject(new Error(outdated));
  const files = knownFiles(report);
  for (const event of listed.events ?? []) {
    if (event.path) files.add(event.path);
    for (const result of event.resultPaths ?? []) files.add(result);
  }
  const expectedIndices = (listed.events ?? []).flatMap((event) =>
    event.i != null && event.kind === "read" && event.path === expected.path && event.message === expected.message
      && event.thread === expected.thread && (!expected.tool || event.tool === expected.tool) ? [event.i] : []);
  return new Promise((done, fail) => {
    const input = { file, expected, expectedIndices, root, home: homedir(), claudeSettingsHome, oldPaths, files: [...files] };
    const worker = new Worker(READ_WORKER, {
      eval: true, workerData: { url: pathToFileURL(module).href, input },
      resourceLimits: { maxOldGenerationSizeMb: 4096 }, stdout: true, stderr: true,
    });
    const finish = (action: () => void) => { clearTimeout(timer); action(); void worker.terminate(); };
    const reject = () => finish(() => fail(new Error(READ_UNAVAILABLE)));
    const timer = setTimeout(reject, 30000);
    worker.once("error", reject);
    worker.once("exit", reject);
    worker.once("message", ({ target, outdated: missing }: { target?: unknown; outdated?: boolean }) => {
      const read = ReadTarget.safeParse(target);
      const agent = expected.thread === "main" ? undefined : expected.thread?.slice(6);
      if (missing) finish(() => fail(new Error(outdated)));
      else if (read.success && read.data.agentId === agent) finish(() => done(read.data));
      else reject();
    });
  });
}

// The page of show-context for one session of the project. show-context starts its own local page and prints the
// address. It reads the saved chat and makes no model call. Only a session of this project is opened: one of its
// report, one that is open now in its folder, or one whose saved chat is in the Claude projects folder of the project.
export async function sessionRead(body: unknown): Promise<SessionRead> {
  const request = Request.extend({
    session: z.string().regex(/^[0-9a-f][0-9a-f-]{7,63}$/),
    readId: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    message: z.number().int().positive().optional(),
    workspaceParent: z.string().optional(),
  }).parse(body);
  const { root } = rootOf(request), data = dataRoot();
  const dir = data ? join(data, projectKey(root)) : undefined;
  const report = dir ? reportOf(dir) : undefined;
  const settings = request.workspaceParent && dir ? json<Settings>(join(dir, "settings.json")) : undefined;
  const configuredHome = settings?.claudeSettingsHome;
  const claudeSettingsHome = typeof configuredHome === "string" && isAbsolute(configuredHome) ? configuredHome : configRoot("claude");
  const oldPaths = [...new Set([...(report?.sessions?.oldPaths ?? []), ...(settings?.oldPaths ?? [])]
    .filter((path) => typeof path === "string" && isAbsolute(path)))];
  const listed = report?.sessions?.list?.find((item) => item.sessionId === request.session);
  const file = sessionReadFile(root, request.session, oldPaths, listed, !!(request.workspaceParent || request.readId || request.message), claudeSettingsHome);
  if (!file) {
    if (listed || openNow(root).some((item) => item.id === request.session)) throw new Error("The saved chat of this session is not on this machine.");
    throw new Error("This session is not a session of the project.");
  }
  const event = request.readId && listed?.events?.find((item) => item.kind === "read" && readIdOf(request.session, item) === request.readId);
  if (request.readId && !event) throw new Error(READ_UNAVAILABLE);
  const prompt = request.message && !request.readId ? listed?.messages?.find((row) => row.n === request.message && row.kind === "user") : undefined;
  if (request.message && !prompt?.text) throw new Error("This message could not be located in the saved transcript.");
  const command = showContext();
  if (!command) throw new Error("The page of a session needs show-context, which is not on this machine.");
  const target = event && report && listed ? await exactRead(file, root, report, listed, event, claudeSettingsHome, oldPaths) : null;
  const output = await new Promise<string>((done, fail) => execFile(process.execPath, [command, "--transcript", file, "--no-open", "--no-file"],
    { timeout: 30000, env: { ...process.env, SHOW_CONTEXT_WORKSPACE_PARENT: request.workspaceParent,
      SHOW_CONTEXT_WORKSPACE_MESSAGE: prompt?.text ? JSON.stringify({ text: prompt.text, cut: prompt.cut === true }) : undefined } },
    (error, stdout, stderr) => error ? fail(new Error(lastLine(stderr) || lastLine(stdout) || "The page of the session did not open.")) : done(stdout)));
  const found = /https?:\/\/127\.0\.0\.1:\d+\/[^\s·]+/.exec(output)?.[0];
  if (!found) throw new Error(lastLine(output) || "The page of the session did not open.");
  // The viewer is dark, so the page of the tool opens in its dark look too. A query or a hash of the address stays. An
  // older show-context does not know theme and shows its own look.
  const url = new URL(found);
  if (request.workspaceParent) {
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.search || url.hash ||
      !/^\/[a-f0-9]{64}\/$/.test(url.pathname)) throw new Error("Update show-context to open transcripts in gcontext.");
    const response = await fetch(url, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(3000) });
    if (!response.ok || response.headers.get("content-security-policy") !== `frame-ancestors ${request.workspaceParent}`) {
      throw new Error("Update show-context to open transcripts in gcontext.");
    }
  }
  url.searchParams.set("theme", "dark");
  if (target) url.searchParams.set("read", JSON.stringify(target));
  if (prompt?.text) url.searchParams.set("message", "1");
  return { url: url.href };
}
