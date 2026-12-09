import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the data rules of the Dashboard (viewer/server/health.ts, src/local/health-tool.ts, the health-run route,
// viewer/src/command-tags.ts). It makes no model call: fixture reports in the form of context-health, a stand-in for its
// command, and Claude Code chats, all in a temporary folder.
//
// The ways it can fail (written before the code):
// F1  A change that asks to create a file (the root change of a project with no start file, a change whose target is
//     that start file, the index file of a folder change) is marked "Names a file that is gone".
// F2  A saved change whose file that the report knew is gone today is not marked gone.
// F3  A path of the report that leaves the folder of the project (../, absolute) is looked at.
// F4  The check of the files says "No change fits your files now" for a project with no start file, because the
//     missing files of a change hold its target (as an older context-health wrote them).
// F5  A help call of the tool that failed one time is kept: the check never uses --read-only until a restart.
// F6  A session that starts with a slash command (/goal, /clear) is left out of the sessions newer than the report.
// F7  The sessions of a command (sdk-cli) use up the 30 places, so sessions of the person are left out.
// F8  A session of another project whose path gives the same Claude folder name (/a/my-proj and /a/my/proj) is listed
//     or opened as a session of this project.
// F9  A tool named __proto__, constructor or toString breaks the fold of a tool call.
// F10 Prose after a tool call is hidden in the fold; the detail comes from a later body line; a long run of blank signs
//     takes very long.
// F11 The update by itself waits 15 s for a busy start lock at the end of a session.
// F12 A Start that fails leaves the update by itself on.
// F13 The price of a first analysis leaves out the follow-up calls: 10 sessions read "about $0.07 to $0.77" where real
//     runs cost $1.78 and $1.61. With an own price, the low end has no grouping call. With no price at all, a number is
//     still given. A run by itself after the switch is turned on while N sessions wait is priced as one session.
// F14 The count line of a check: had is not the number of changes of the saved report (a gone change with the title of
//     a change that fits is dropped, and its twin also counts as found), had is not done + fit + unchecked, or the line
//     is missing when no change of today fits (all are done).
// F15 A saved change that rests on a session that the check could not read again counts as done or moved.
// F16 A typed rule change with no saved twin, from a tool that checks each correction again, is offered as a change.
// F17 A plain answer says more than the report: slow as "two or more links", 0 saved as "none is in your files", and
//     "Yes" to "Did you have to tell the agent?" when no rule was typed.
// F18 A line null, or a title that is not a string, in the head of a saved chat throws.
// F19 A path of the report that starts with ~/ is looked for under the project, and reported as gone.
//
//   npm run e2e:health-data   writes tests/e2e/artifacts/health-data.md. Exit 0 only when every check passes.
import { existsSync, mkdirSync, readFileSync, renameSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = makeTempRun("gcontext-health-data-");
const health = join(run, "health"), tool = join(run, "tool"), log = join(run, "tool-calls.txt");
const project = join(run, "my-proj"), twin = join(run, "my", "proj"), routed = join(run, "routed"), defaultOn = join(run, "default-on");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
process.env.CONTEXT_HEALTH_HOME = health;
process.env.GCONTEXT_HEALTH_TOOL = tool;
process.env.CLAUDE_CONFIG_DIR = join(run, "claude");
delete process.env.GCONTEXT_SERVE;
const write = (path: string, value: unknown) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value)); };
for (const folder of [project, twin, routed, defaultOn, join(run, "data")]) mkdirSync(folder, { recursive: true });

// The stand-in for context-health. --help fails while the file help-fail is there (a timeout of a real call). A
// --read-only run writes the changes of a project with no start file: a root change and a told change whose target is
// the new CLAUDE.md (the told one with its target in missing, as an older context-health wrote it), and one change of
// a file that is gone. --yes and --no-calls runs only write their call.
write(join(tool, "bin", "context-health.mjs"), `import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [root, ...flags] = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, [root, ...flags].join(" ") + "\\n");
if (flags.includes("--estimate")) { console.log(JSON.stringify({ sessions: 10, total: 13, model: "sonnet" })); process.exit(0); }
if (root === "--help") { if (existsSync(${JSON.stringify(join(run, "help-fail"))})) { console.error("timeout"); process.exit(1); } console.log("  --read-only   a fresh report"); process.exit(0); }
const out = flags.includes("--out") ? flags[flags.indexOf("--out") + 1] : null;
if (out) mkdirSync(out, { recursive: true });
if (flags.includes("--read-only")) {
  writeFileSync(join(out, "report.json"), JSON.stringify({ startLoad: { items: [] }, contextFiles: [{ path: "README.md", tokens: 10 }], map: { totals: { brokenLinks: 0 }, files: [] },
    fixes: { total: 3, list: [
      { id: "x1", kind: "root", needs: 3, files: ["docs/a.md"], target: "CLAUDE.md", text: "Create CLAUDE.md. Link each lost file from it.", since: "same", savedId: "x1", missing: [] },
      { id: "x2", kind: "told", needs: 1, files: [], target: "CLAUDE.md", text: "Add this fact to the new CLAUDE.md, or to a file that it links: \\"Use metric units\\".", since: "same", savedId: "x2", missing: ["CLAUDE.md"] },
      { id: "x3", kind: "no-route", needs: 1, files: ["docs/gone.md"], target: "README.md", text: "In README.md, add a link to docs/gone.md.", since: "new", savedId: null, missing: ["docs/gone.md"] }], smaller: [] },
    readOnly: { savedReport: { at: "2026-11-24T10:00:00.000Z", fixes: 6, smaller: 0, missingFiles: [] }, gone: [] } }));
} else if (flags.includes("--no-save")) {
  writeFileSync(join(out, "report.json"), JSON.stringify({ startLoad: { items: [] }, contextFiles: [{ path: "README.md", tokens: 10 }], map: { totals: { brokenLinks: 0 }, files: [] } }));
}
`);

const { healthCheck, healthView, inProjectFolder, projectKey } = await import("../../viewer/server/health.js");
const key = projectKey(project), routedKey = projectKey(routed);
let failed = 0;
const lines: string[] = ["# Proof of the data rules of the Dashboard", "", "No model call. Fixture reports, a stand-in for context-health, and Claude Code chats, in a temporary folder.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };
const calls = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];

// ---------- a project with no start file (F1 to F4) ----------
// The saved report of a project with no CLAUDE.md, as context-health writes it: each change of its start targets the
// new CLAUDE.md. OLD.md was a context file then, and is gone now. docs/gone.md is gone too.
write(join(health, key, "settings.json"), { root: project });
write(join(health, key, "summary.json"), { at: "2026-11-24T10:00:00.000Z", shown: "score", score: 40, label: "poor", sessions: 5, fixes: 6 });
write(join(health, key, "report.json"), {
  project: { name: "my-proj", root: project },
  health: { v1: { score: 40, label: "poor", shown: "score", base: { analysed: 5, total: 5, needs: 20 }, grades: { served: 4, slow: 4, searched: 6, missed: 6, total: 20 }, questions: [] } },
  fixes: { total: 6, list: [
    { id: "x1", kind: "root", needs: 3, files: ["docs/a.md"], target: "CLAUDE.md", text: "Create CLAUDE.md. Link each lost file from it, with one line that says when to read it.", question: "find" },
    { id: "x2", kind: "told", needs: 1, files: [], target: "CLAUDE.md", text: "Add this fact to the new CLAUDE.md, or to a file that it links: \"Use metric units\". The user typed it 1 time.", question: "told" },
    { id: "x3", kind: "no-route", needs: 2, files: ["docs/a.md", "docs/b.md"], editFiles: ["CLAUDE.md", "docs/index.md"], target: "CLAUDE.md", text: "Write one index file in the folder docs/ (for example docs/index.md), and link it from the new CLAUDE.md.", question: "find" },
    { id: "x4", kind: "no-route", needs: 1, files: ["docs/gone.md"], target: "README.md", text: "In README.md, add a link to docs/gone.md.", question: "find" },
    { id: "x5", kind: "searched", needs: 1, files: ["../outside.md", "/no-such-folder/x.md"], target: "README.md", text: "Link ../outside.md from README.md.", question: "close" },
    { id: "x6", kind: "no-route", needs: 1, files: ["docs/a.md"], target: "OLD.md", text: "In OLD.md, add a link to docs/a.md.", question: "find" }] },
  startLoad: { items: [] },
  contextFiles: [{ path: "README.md", tokens: 10 }, { path: "docs/a.md", tokens: 10 }, { path: "docs/b.md", tokens: 10 }, { path: "OLD.md", tokens: 10 }],
  map: { totals: { brokenLinks: 0 }, files: [], virtualStart: { path: "CLAUDE.md", imports: [], reached: [] } },
  sessions: { list: [] },
});
const OLD = new Date("2026-11-20T10:00:00.000Z");
for (const name of ["README.md", "docs/a.md", "docs/b.md"]) { write(join(project, name), "# x\n"); utimesSync(join(project, name), OLD, OLD); }
const view = healthView({ project: key });
const stale = Object.fromEntries(view.fixes.map((fix) => [fix.id, fix.stale ?? "fits"]));
check("F1: the root change, a change that targets the new start file, and a folder change with an index file to write are normal changes", stale.x1 === "fits" && stale.x2 === "fits" && stale.x3 === "fits", JSON.stringify(stale));
check("F2: a saved change whose file is gone, or whose target the report knew and is gone now, is marked gone", stale.x4 === "gone" && stale.x6 === "gone" && view.stale === 2, JSON.stringify(stale));
check("F3: a path that leaves the folder of the project is not looked at", stale.x5 === "fits", String(stale.x5));

// F4 and F5: the check of the files. The first help call fails, so this check counts the old way; the next one asks again.
write(join(run, "help-fail"), "");
const first = await healthCheck({ project: key });
renameSync(join(run, "help-fail"), join(run, "help-ok"));
const second = await healthCheck({ project: key });
const used = calls().filter((line) => line.startsWith(project + " "));
check("F5: a help call that failed is not kept: the next check asks again and uses --read-only", used.length === 2 && used[0]!.includes("--no-save") && used[1]!.includes("--read-only") && !first.fresh && !!second.fresh, used.join(" | "));
check("F4: with no start file, the root change and the change that targets the new CLAUDE.md fit, and only the change of a gone file is left out", second.fresh?.fixes.map((fix) => fix.id).join(",") === "x1,x2" && second.fresh?.unfit === 1, JSON.stringify(second.fresh?.fixes.map((fix) => fix.id)));

// ---------- the sessions newer than the report (F6 to F8) ----------
// /Users/x/my-proj and /Users/x/my/proj share one Claude projects folder.
const folder = join(run, "claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-"));
check("The two projects share one Claude projects folder (the case of F8)", project.replace(/[^A-Za-z0-9]/g, "-") === twin.replace(/[^A-Za-z0-9]/g, "-"));
const id = (n: number, tail: string) => `${String(n).padStart(8, "0")}-0000-4000-8000-${tail.padStart(12, "0")}`;
const chat = (sid: string, records: object[], minutes: number) => {
  const file = join(folder, `${sid}.jsonl`);
  write(file, records.map((record) => JSON.stringify(record)).join("\n") + "\n");
  const time = new Date(Date.now() + minutes * 60000);
  utimesSync(file, time, time);
};
const person = (cwd: string, content: string, at: string) => ({ type: "user", entrypoint: "cli", cwd, timestamp: at, message: { role: "user", content } });
const GOAL = id(1, "1"), CLEAR = id(2, "2"), SUB = id(3, "3"), OTHER = id(4, "4");
chat(GOAL, [person(project, "<command-message>goal</command-message>\n<command-name>/goal</command-name>\n<command-args>fix the tide chart</command-args>", "2026-11-30T10:00:00.000Z")], 0);
chat(CLEAR, [person(project, "<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>", "2026-11-30T09:59:00.000Z"), person(project, "<local-command-stdout></local-command-stdout>", "2026-11-30T09:59:01.000Z")], 0);
chat(SUB, [person(join(project, "src"), "Work in the src folder", "2026-11-30T09:58:00.000Z")], 0);
chat(OTHER, [person(twin, "A session of the other project", "2026-11-30T09:57:00.000Z")], 0);
// 35 sessions of a command, newer than all, and 28 more sessions of the person, older: 31 of the person in all.
const COMMANDS = Array.from({ length: 35 }, (_, n) => id(100 + n, "c"));
COMMANDS.forEach((sid, n) => chat(sid, [{ ...person(project, "Analyze this session", "2026-11-30T11:00:00.000Z"), entrypoint: "sdk-cli" }], 10 + n));
const FILLERS = Array.from({ length: 28 }, (_, n) => id(200 + n, "f"));
FILLERS.forEach((sid, n) => chat(sid, [person(project, `Task number ${n}`, `2026-11-29T${String(10 + Math.floor(n / 4)).padStart(2, "0")}:${String((n % 4) * 10).padStart(2, "0")}:00.000Z`)], -1 - n));
const recent = healthView({ project: key }).recent.filter((item) => item.fresh);
const byId = new Map(recent.map((item) => [item.id, item]));
check("F6: a session that starts with /goal is listed, with the words of the command as its title", byId.get(GOAL)?.title === "fix the tide chart", JSON.stringify(byId.get(GOAL)));
check("F6: a session that starts with /clear is listed, as a session with no title", byId.get(CLEAR)?.title === "Session with no title", JSON.stringify(byId.get(CLEAR)));
check("F7: the sessions of a command do not use up places: 30 sessions of the person show, and none of a command", recent.length === 30 && !recent.some((item) => COMMANDS.includes(item.id)) && byId.has(FILLERS[26]!) && !byId.has(FILLERS[27]!), `${recent.length} rows`);
check("F8: a session that ran in a folder under the project is listed, and one of the other project is not", byId.has(SUB) && !byId.has(OTHER));
check("F8: the session of the other project does not open as a session of this project, and one of this project does", inProjectFolder(project, OTHER) === null && inProjectFolder(project, GOAL) !== null && inProjectFolder(twin, OTHER) !== null);

// ---------- the fold of a tool call (F9, F10) ----------
const { commandFold } = await import("../../viewer/src/command-tags.js");
const odd = ["__proto__", "constructor", "toString"].map((name) => commandFold(`[external_agent_tool_call: ${name}]\nfile: a.md\n[/external_agent_tool_call]`)?.line);
check("F9: a tool named __proto__, constructor or toString folds with plain words", odd.join("|") === "The agent used the tool __proto__:|The agent used the tool constructor:|The agent used the tool toString:", odd.join("|"));
const prose = commandFold("[external_agent_tool_call: Read]\nfile: docs/a.md\n[/external_agent_tool_call]\nThen I saw that the file is old.");
check("F10: prose after a closed call stays visible", prose?.line === "The agent read a file:" && prose.detail === "docs/a.md" && prose.rest === "Then I saw that the file is old.", JSON.stringify(prose));
const two = commandFold("[external_agent_tool_call: Bash]\ncommand: ls\n[external_agent_tool_result]\nREADME.md");
check("F10: a call with no closing marker folds up to the next marker, and the rest stays visible", two?.detail === "ls" && two.rest.startsWith("[external_agent_tool_result]"), JSON.stringify(two));
const later = commandFold("[external_agent_tool_call: Read]\nsomething else\nfile: hidden.md\n[/external_agent_tool_call]");
const long = commandFold(`[external_agent_tool_call: Bash]\ncommand: ${"x".repeat(500)}\n[/external_agent_tool_call]`);
check("F10: the detail is the first body line only, cut at 200 signs", later?.detail === "" && long?.detail?.length === 200, `${later?.detail} ${long?.detail?.length}`);
const began = performance.now();
commandFold(`[external_agent_tool_call: Read]\nfile: a.md${" \n\t".repeat(200000)}x`);
commandFold(`[external_agent_tool_result]\n${" ".repeat(600000)}`);
const took = performance.now() - began;
check("F10: a long run of blank signs folds fast", took < 500, `${Math.round(took)} ms`);

// ---------- the update by itself (F11, F12) ----------
const tools = await import("../../src/local/health-tool.js");
const { withLock } = await import("../../src/gateway/state/lock.js");
const defaultKey = projectKey(defaultOn);
write(join(health, defaultKey, "settings.json"), { root: defaultOn });
const defaultRuns = () => calls().filter((line) => line.startsWith(`check ${defaultOn} `) && line.includes("--yes")).length;
const waitFor = async (test: () => boolean) => { for (let turn = 0; turn < 50 && !test(); turn += 1) await new Promise((done) => setTimeout(done, 20)); return test(); };
await tools.autoAnalyze(defaultOn);
await waitFor(() => defaultRuns() === 1 && !tools.liveRun(tools.healthMark(health, defaultKey), defaultOn));
await tools.autoAnalyze(defaultOn);
await waitFor(() => defaultRuns() === 2);
check("F16: a project with a report and no saved choice runs after each end, and writing the run time does not turn it off", defaultRuns() === 2 && tools.autoOf(defaultKey).on === null && tools.autoOf(defaultKey).last !== null, `${defaultRuns()} runs, on ${tools.autoOf(defaultKey).on}`);
await tools.setAuto(key, { on: true });
const mark = tools.healthMark(health, key);
mkdirSync(dirname(mark), { recursive: true });
let release!: () => void;
const holding = new Promise<void>((done) => { release = done; });
let held!: () => void;
const taken = new Promise<void>((done) => { held = done; });
const holder = withLock(tools.startLock(mark), async () => { held(); await holding; });
await taken;
const before = calls().length, start = Date.now();
await tools.autoAnalyze(project, 1000);
const waited = Date.now() - start;
release();
await holder;
check("F11: with a busy start lock (another start in progress), the end of a session waits about 1 s and starts nothing", waited < 2500 && calls().length === before && tools.autoOf(key).last === null, `${waited} ms`);
const events = readFileSync(join(repo, "src/local/events.ts"), "utf8");
check("F11: the end of a session runs the update by itself after the capture work, with a wait of about 1 s", /return await capture\(host, kind, e\);\s*\} finally \{[\s\S]*autoAnalyze\(e\.cwd, AUTO_WAIT_MS\)/.test(events) && /const AUTO_WAIT_MS = 1000;/.test(events));

// F12: a Start that fails (the file of the run can not be written: a folder is in its place) leaves no choice.
write(join(health, routedKey, "settings.json"), { root: routed });
mkdirSync(tools.healthMark(health, routedKey), { recursive: true });
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const route = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post = (action: string, body: unknown) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json" } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void route(req, res);
});
const failedStart = await post("health-run", { project: routedKey, calls: true, confirmed: true, sessions: 1, auto: true });
check("F12: a Start that fails answers with the reason and leaves the update by itself with no choice", failedStart.status === 500 && /could not start the analysis/.test(failedStart.body?.error ?? "") && tools.autoOf(routedKey).on === null, `${failedStart.status} ${JSON.stringify(failedStart.body)} ${tools.autoOf(routedKey).on}`);

// ---------- the price of a run (F13) ----------
// Two other projects with the prices of real reports of this Mac: 10 sessions for $0.25 and follow-up calls for $1.53
// (bjjgym), 10 sessions for $0.34 and follow-up calls for $1.27 (gcontext-framework). The project of key has no price.
const { healthEstimate, costOf, freshOf, answerOf, titleIn } = await import("../../viewer/server/health.js");
const pricedReport = (name: string, sessions: number[], groups: number, duplicates: number, checks: number[]) => {
  const root = join(run, name);
  mkdirSync(root, { recursive: true });
  write(join(health, projectKey(root), "settings.json"), { root });
  write(join(health, projectKey(root), "report.json"), { intents: { sessions: sessions.map((costUsd, n) => ({ sessionId: `s${n}`, status: "ok", costUsd })) },
    groups: { status: "ok", costUsd: groups }, duplicates: { check: { status: "ok", costUsd: duplicates } }, needs: { sessions: checks.map((costUsd) => ({ check: { status: "ok", costUsd } })) } });
  return root;
};
const tenAt = (total: number) => Array.from({ length: 10 }, (_, n) => Math.round((total / 10 + (n - 4.5) * 0.002) * 1e6) / 1e6);
pricedReport("other-a", tenAt(0.25), 0.05, 0.4, [0.3, 0.3, 0.28, 0.2]);
pricedReport("other-b", tenAt(0.34), 0.04, 0.33, [0.3, 0.3, 0.3]);
const estimate = await healthEstimate({ project: key, fresh: true });
const cost = estimate.cost!, runCost = estimate.runCost!;
check("F13: a first analysis of 10 sessions with no own price is priced from the other projects, with their follow-up calls: the real runs ($1.61, $1.78) are inside the range", cost.basis === "others" && cost.projects === 2 && cost.low! <= 1.61 && cost.high! >= 1.78 && cost.low! > 10 * Math.min(...tenAt(0.25)), JSON.stringify(cost));
check("F13: the older field others stays for the client of today", estimate.others?.projects === 2 && estimate.others.low === Math.min(...tenAt(0.25)), JSON.stringify(estimate.others));
check("F13: a run by itself is priced as one session and the follow-up calls, and says that its first run analyzes the 10 sessions that wait", runCost.firstRunSessions === 10 && runCost.basis === "others" && runCost.high! >= Math.max(...tenAt(0.34)) + 1.53 && runCost.low! >= Math.min(...tenAt(0.25)) + 0.04, JSON.stringify(runCost));
const ownParts = { sessions: [0.02, 0.03, 0.05], groups: 0.06, duplicates: 0.2, checks: [0.1, 0.15] };
const own = costOf(4, 6, ownParts, []);
check("F13: with an own price, the low end adds the grouping call and the high end all follow-up calls of the last run and a check of each new session", own.basis === "own" && Math.abs(own.low! - (4 * 0.02 + 0.06)) < 1e-9 && Math.abs(own.high! - (4 * (0.05 + 0.15) + 0.06 + 0.2 + 0.25)) < 1e-9, JSON.stringify(own));
const checksOnly = costOf(0, 3, ownParts, []);
check("F13: with only follow-up calls waiting, the price is of those calls, from three of the cheapest call up to all follow-up calls of the last run", checksOnly.basis === "own" && Math.abs(checksOnly.low! - 3 * 0.06) < 1e-9 && checksOnly.high! >= 0.51, JSON.stringify(checksOnly));
const none = costOf(10, 13, { sessions: [0.02], groups: null, duplicates: null, checks: [] }, []);
check("F13: with no price known, the basis is none and there is no number", none.basis === "none" && none.low === null && none.high === null, JSON.stringify(none));

// ---------- the count line of a check (F14 to F16) ----------
type F = { id: string; kind: string; files?: string[]; target?: string; text: string; savedId?: string | null; missing?: string[]; unchecked?: boolean };
const linkFix = (id: string, file: string, savedId: string | null, missing: string[] = []): F => ({ id, kind: "no-route", files: [file], target: "README.md", text: `In README.md, add a link to ${file}.`, savedId, missing });
const told = (id: string, rule: string, savedId: string | null): F => ({ id, kind: "told", files: [], target: "CLAUDE.md", text: `Add this fact to CLAUDE.md, or to a file that it links: "${rule}".`, savedId, missing: [] });
const sums = (fresh: ReturnType<typeof freshOf>) => { const c = fresh.counts!; return !!c && c.had === c.done + c.fit + c.unchecked && c.fit === fresh.kept!.length && c.done === fresh.gone.length && c.unchecked === (fresh.unchecked ?? []).length && c.added === fresh.added; };
const cases: Array<{ name: string; saved: number; fresh: ReturnType<typeof freshOf>; want: object }> = [];
const add = (name: string, saved: number, input: Parameters<typeof freshOf>[0], want: object) => cases.push({ name, saved, fresh: freshOf({ ...input, saved }), want });
add("empty lists", 0, { list: [], smaller: [], gone: [], verdicts: true }, { had: 0, done: 0, fit: 0, added: 0, unchecked: 0 });
add("no change of today fits: all are done", 3, { list: [], smaller: [], gone: [linkFix("s1", "a.md", null), linkFix("s2", "b.md", null), linkFix("s3", "c.md", null)].map((fix) => ({ ...fix, savedId: undefined })), verdicts: true }, { had: 3, done: 3, fit: 0, added: 0, unchecked: 0 });
const mixed = { list: [linkFix("x1", "a.md", "s1"), linkFix("x2", "b.md", null), told("x3", "Use metric units", null), linkFix("x4", "d.md", "s3", ["d.md"])], smaller: [linkFix("x5", "e.md", null)],
  gone: [{ ...linkFix("s2", "b.md", null), savedId: undefined }, { ...linkFix("s4", "f.md", null), savedId: undefined, unchecked: true }, { ...linkFix("s5", "g.md", null), savedId: undefined }] };
add("a title twin, a dropped session, a gone file, and a new typed rule from a tool with no saved verdicts", 5, { ...mixed, verdicts: false }, { had: 5, done: 2, fit: 2, added: 1, unchecked: 1 });
add("the same with a tool that keeps the saved verdicts: the new typed rule is offered", 5, { ...mixed, verdicts: true }, { had: 5, done: 2, fit: 2, added: 2, unchecked: 1 });
for (const item of cases) {
  const c = item.fresh.counts;
  check(`F14: ${item.name}: had = done + fit + unchecked = the changes of the saved report`, sums(item.fresh) && c!.had === item.saved && JSON.stringify(c) === JSON.stringify(item.want), JSON.stringify(c));
}
const noVerdicts = cases[2]!.fresh, withVerdicts = cases[3]!.fresh;
check("F15: the saved change that rests on a dropped session is not done or moved: it is in unchecked", noVerdicts.unchecked?.length === 1 && !noVerdicts.gone.some((fix) => fix.id === "s4") && noVerdicts.unchecked[0]!.id === "s4");
check("F14: the gone change with the title of a change that fits counts as kept, and its twin is not one more", noVerdicts.kept!.includes("s2") && !noVerdicts.gone.some((fix) => fix.id === "s2"));
check("F16: a new typed rule from a tool with no saved verdicts is hidden; with saved verdicts it is offered", !noVerdicts.fixes.some((fix) => fix.id === "x3") && withVerdicts.fixes.some((fix) => fix.id === "x3"));

// ---------- plain answers (F17) ----------
const grades = { served: 4, slow: 103, searched: 6, missed: 6, total: 119 };
check("F17: slow is said as not close to the start, with the folder link", answerOf("close", "103 files slow", grades) === "103 files are not close to the start (two or more links, or only a folder link)", answerOf("close", "103 files slow", grades));
check("F17: 0 saved says that none is in a file that the agent reaches", answerOf("told", "4 rules typed, 0 already saved", grades) === "You told the agent 4 rules by hand. None is in a file that the agent reaches.", answerOf("told", "4 rules typed, 0 already saved", grades));
check("F17: Yes to the question of typed rules is said as what is true", answerOf("told", "Yes", grades) === "No, you typed no rule by hand.", answerOf("told", "Yes", grades));

// ---------- odd lines in a saved chat (F18) and ~/ paths (F19) ----------
const ODD = id(900, "9");
write(join(folder, `${ODD}.jsonl`), ["null", "42", JSON.stringify({ type: "custom-title", customTitle: 5 }), JSON.stringify({ type: "ai-title", aiTitle: ["x"] }), JSON.stringify(person(project, "Odd lines before me", "2026-11-30T12:00:00.000Z"))].join("\n") + "\n");
let oddTitle: string | null | undefined;
try { oddTitle = titleIn(project, ODD); } catch (error) { oddTitle = `threw: ${error instanceof Error ? error.message : String(error)}`; }
check("F18: a null line, a number line, and titles that are not strings are skipped", oddTitle === "Odd lines before me", String(oddTitle));
const { filesNow } = await import("../../viewer/server/health-context.js");
const now = filesNow(project, ["~/.claude/CLAUDE.md", "~/notes.md", "README.md", "docs/none.md"], ["~/x.md"], null);
check("F19: a path with ~/ is not looked for under the project", JSON.stringify(now.gone) === JSON.stringify(["docs/none.md"]) && now.found.length === 0, JSON.stringify(now));

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/health-data.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/health-data.md`);
await exitTempRun(failed ? 1 : 0);
