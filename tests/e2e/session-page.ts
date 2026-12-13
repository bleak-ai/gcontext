import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the session page (viewer/server/session-data.ts, viewer/src/session-page.tsx, the action session-view).
// It makes no model call. A small Claude Code transcript and a report of context-health are in a temporary folder. The
// action uses the real show-context tool of this machine as a library (its command on PATH), in a worker thread. The
// proof checks what the action reads, what it refuses and with which code, the tool that is missing, of another form,
// that throws, that ends its process, or that never ends, the limit of size, a transcript that grows, what the page
// draws, and the action through the real route. Every check of a date holds in any time zone.
//
//   npm run e2e:session-page   writes tests/e2e/artifacts/session-page.md. Exit 0 only when every check passes.
import { appendFileSync, mkdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import type { SessionFailure, SessionView } from "../../viewer/server/session-data.js";

const repo = resolve(".");
const run = makeTempRun("gcontext-session-page-");
const health = join(run, "health"), claude = join(run, "claude"), project = join(run, "tides");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
process.env.CONTEXT_HEALTH_HOME = health;
process.env.GCONTEXT_HEALTH_TOOL = join(run, "no-health-tool");
process.env.CLAUDE_CONFIG_DIR = claude;
const write = (path: string, value: unknown) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value)); };
for (const folder of [project, join(run, "data")]) mkdirSync(folder, { recursive: true });

let failed = 0;
const lines: string[] = ["# Proof of the session page", "", "No model call. A small transcript and a report in a temporary folder, read through the show-context tool of this machine.", "", `Time zone of this run: ${Intl.DateTimeFormat().resolvedOptions().timeZone}.`, ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };

const health_ = await import("../../viewer/server/health.js");
const { projectKey, showContext } = health_;
const key = projectKey(project);
// The real show-context, found the way the viewer finds it. The proof puts only that command on its own PATH.
const real = showContext();
check("show-context is on this machine (the proof needs it)", !!real, real ?? "not found");
if (!real) { lines.push("", "show-context is missing, so the proof stops."); writeFileSync(join(repo, "tests/e2e/artifacts/session-page.md"), lines.join("\n") + "\n"); await exitTempRun(1); }
const bin = join(run, "bin"), none = join(run, "no-bin");
mkdirSync(bin); mkdirSync(none);
symlinkSync(real!, join(bin, "show-context"));
// Stand-in tools: one of another form (no parseTranscript), one that throws, one that ends its process, one that never ends.
const standIn = (name: string, module: string) => {
  write(join(run, name, "tool", "bin", "show-context.mjs"), "");
  write(join(run, name, "tool", "src", "show-context.mjs"), module);
  return join(run, name, "tool");
};
const other = standIn("other", "export const version = 2;\n");
const throws = standIn("throws", "export function parseTranscript() { throw new Error('bad record at line 3'); }\n");
const exits = standIn("exits", "export function parseTranscript() { process.exit(3); }\n");
const loops = standIn("loops", "export function parseTranscript() { for (;;) {} }\n");
const path = process.env.PATH;
process.env.PATH = bin;

// ---------- the transcripts ----------
const folder = project.replace(/[^A-Za-z0-9]/g, "-");
const A = "aaaa1111-0000-4000-8000-000000000001", B = "bbbb2222-0000-4000-8000-000000000002", C = "cccc3333-0000-4000-8000-000000000003";
// Noon UTC: two times one minute apart are on the same local day in every time zone.
let clock = Date.parse("2026-11-28T12:00:00.000Z");
const at = (minutes = 1) => new Date((clock += minutes * 60000)).toISOString();
const user = (text: string, extra: Record<string, unknown> = {}) => ({ type: "user", cwd: project, timestamp: at(), message: { role: "user", content: text }, ...extra });
const results = (items: Array<[string, string]>) => ({ type: "user", cwd: project, timestamp: at(0), message: { role: "user", content: items.map(([id, text]) => ({ type: "tool_result", tool_use_id: id, content: text })) } });
const assistant = (id: string, total: number, blocks: unknown[]) => ({ type: "assistant", cwd: project, timestamp: at(), message: { id, role: "assistant", content: blocks, usage: { input_tokens: total, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
const read = (id: string, file: string) => ({ type: "tool_use", id, name: "Read", input: { file_path: file } });
const bash = (id: string, command: string, description?: string) => ({ type: "tool_use", id, name: "Bash", input: { command, ...(description && { description }) } });
const text = (value: string) => ({ type: "text", text: value });
const body = (size: number) => Array.from({ length: Math.ceil(size / 40) }, (_, index) => `${index + 1}\tline of the file with some words in it`).join("\n");
const many = ["a", "b", "c", "d", "e", "f", "g", "h"];
const transcript = [
  // Record the working directory so the start estimate uses the same instruction paths in every temporary folder.
  { type: "attachment", cwd: project, timestamp: at(0), attachment: { type: "environment", snapshot: { workingDirectory: project } } },
  { type: "attachment", cwd: project, timestamp: at(0), attachment: { type: "instructions", files: [{ path: join(project, "CLAUDE.md"), content: "Read docs/index.md first. ".repeat(40) }, { path: join(project, "AGENTS.md"), content: "Keep answers brief. ".repeat(20) }] } },
  user("Why is the tide cache slow?\nLook at the cache and tell me."),
  assistant("m1", 10000, [text("I will read the cache."), read("t1", join(project, "src/cache.ts"))]),
  results([["t1", body(2000)]]),
  assistant("m2", 10500, [read("t2", join(project, "docs/tides.md"))]),
  results([["t2", body(30000)]]),
  assistant("m3", 17500, [text("The cache reads the whole table each time.")]),
  { type: "system", subtype: "compact_boundary", cwd: project, timestamp: at() },
  user("Fix it, and check every file of src."),
  assistant("m4", 18000, many.map((name, index) => read(`r${index}`, join(project, `src/${name}.ts`)))),
  results(many.map((name, index) => [`r${index}`, body(400)])),
  assistant("m5", 18800, [bash("g1", "grep -rn cache src", "Find the uses of the cache")]),
  results([["g1", "src/a.ts:1: cache\nsrc/b.ts:2: cache"]]),
  assistant("m6", 19100, [text("Done.")]),
  // A background task that finished: it comes in as a message, the person did not write it.
  user("<task-notification>\n<task-id>t9</task-id>\n<status>completed</status>\n<summary>Agent \"Check the cache\" finished</summary>\n</task-notification>", { origin: { kind: "task-notification" } }),
  // A file named by a shell variable: the read is the command, not a path.
  assistant("m7", 19500, [bash("v1", "f=src/cache.ts; cat \"$f\"", "Show the cache file")]),
  results([["v1", body(1200)]]),
  assistant("m8", 19900, [bash("l1", "ls")]),
  results([["l1", "a.ts\nb.ts\ncache.ts"]]),
  assistant("m9", 20000, [text("All fine.")]),
  // A command that the person ran with !, and its output.
  user("<bash-input>npm test</bash-input>"),
  user("<bash-stdout>all 12 tests pass</bash-stdout><bash-stderr></bash-stderr>"),
];
// Two days later: a new day, and a message with pasted text.
clock += 2 * 86400000;
transcript.push(user("Thanks. Here is the log:\n<pasted_content>cache hit 98%</pasted_content>"), assistant("m10", 20100, [text("Good.")]));
const jsonl = (records: unknown[]) => records.map((record) => JSON.stringify(record)).join("\n") + "\n";
write(join(claude, "projects", folder, `${A}.jsonl`), jsonl(transcript));
// B: open now in the folder of the project, not in the report.
clock = Date.parse("2026-11-30T12:00:00.000Z");
const fileB = join(claude, "projects", folder, `${B}.jsonl`);
write(fileB, jsonl([user("Add a test for the cache"), assistant("n1", 9000, [text("On it.")])]));
write(join(claude, "sessions", "1.json"), { pid: process.pid, sessionId: B, cwd: project, kind: "interactive", startedAt: Date.parse("2026-11-30T12:00:00.000Z") });
// C: in the report, but its transcript is a link to a file outside the Claude projects folder.
write(join(run, "outside", `${C}.jsonl`), jsonl([user("Secret"), assistant("o1", 100, [text("x")])]));
symlinkSync(join(run, "outside", `${C}.jsonl`), join(claude, "projects", folder, `${C}.jsonl`));
// D: a transcript in the folder of the project that is not a session of the project.
const D = "dddd4444-0000-4000-8000-000000000004";
write(join(claude, "projects", folder, `${D}.jsonl`), jsonl([user("Not listed"), assistant("p1", 100, [text("x")])]));

// E: a session of a project with a gcontext handbook: its start hook loads the start page of the handbook.
const E = "eeee6666-0000-4000-8000-000000000006";
clock = Date.parse("2026-11-25T12:00:00.000Z");
write(join(claude, "projects", folder, `${E}.jsonl`), jsonl([
  { type: "attachment", cwd: project, timestamp: at(0), attachment: { type: "instructions", files: [{ path: join(project, "CLAUDE.md"), content: "Read docs/index.md first. ".repeat(40) }] } },
  { type: "attachment", cwd: project, timestamp: at(0), attachment: { type: "hook_additional_context", content: ["# The handbook of tides\nStart here. ".repeat(10)] } },
  user("Where is the tide table?"), assistant("q1", 6000, [text("In docs.")])]));
write(join(health, key, "settings.json"), { root: project });
// The report: A with the files read that context-health counted (here more than the main agent, as with subagents), and
// E has the start page of the handbook in its own start load (type "gcontext hook", as src/sessions.mjs of context-health
// writes it for a session whose start hook gave it). A has not.
// docs/tides.md as a context file of the project.
write(join(health, key, "report.json"), { project: { name: "tides", root: project }, health: { v1: { score: null, label: null, shown: "no-data", questions: [] } },
  contextFiles: { list: [{ path: "CLAUDE.md", tokens: 250 }, { path: "docs/tides.md", tokens: 7000 }] },
  // The start of every session as the report counts it: the number of the Dashboard.
  startLoad: [{ scope: "project", what: "instructions", path: "CLAUDE.md", tokens: 250, via: "project instructions" }, { scope: "project", what: "instructions", path: "handbook/index.md", tokens: 397, via: "gcontext handbook (its start hook loads the start page)", hook: "gcontext" }],
  sessions: { list: [
    { sessionId: A, folder, title: "Tide cache speed", startedAt: "2026-11-28T12:00:00.000Z", totals: { reads: 23, readTokens: 31000, searches: 1 } },
    { sessionId: E, folder, title: "Tide table", startedAt: "2026-11-25T12:00:00.000Z", totals: { reads: 0, readTokens: 0, searches: 0 }, startLoad: [{ path: "CLAUDE.md", type: "project" }, { path: "handbook/index.md", type: "gcontext hook", tokens: 397 }] },
    { sessionId: C, folder, title: "Outside", startedAt: "2026-11-27T12:00:00.000Z", totals: { reads: 0, readTokens: 0, searches: 0 } },
    { sessionId: "eeee5555-0000-4000-8000-000000000005", folder: "..", title: "Escape", startedAt: "2026-11-26T12:00:00.000Z" },
  ] } });

// ---------- what the action reads ----------
const data = await import("../../viewer/server/session-data.js");
const { sessionView, LIMITS } = data;
const failure = (value: SessionView | SessionFailure): SessionFailure | null => "error" in value ? value : null;
const ok = async (body: unknown): Promise<SessionView> => { const value = await sessionView(body); if ("error" in value) throw new Error(value.error); return value; };
const refused = async (body: unknown) => failure(await sessionView(body)) ?? { error: "", code: "" };
const view = await ok({ project: key, session: A });
check("The session has the title of the report, its start, its end, and is not open", view.title === "Tide cache speed" && view.start === "2026-11-28T12:00:00.000Z" && !!view.end && view.end > view.start! && view.open === false, `${view.title} ${view.start} ${view.end}`);
const kinds = view.turns.map((turn) => `${turn.kind}:${turn.n ?? "-"}`).join(" ");
check("Each turn has its kind: three messages of the person (numbered), a finished task, a command and its output", kinds === "message:1 message:2 task:- command:- output:- message:3", kinds);
const first = view.turns[0]!;
check("The reads of the first message: the files under the project as relative paths, with tokens", first.reads.map((row) => `${row.how}:${row.label}:${row.tokens}`).join(" ") === "read:src/cache.ts:500 read:docs/tides.md:7000" && first.tokens === 7500, first.reads.map((row) => `${row.how}:${row.label}:${row.tokens}`).join(" "));
const second = view.turns[1]!;
check("The second message has eight file reads and one search, the search with its command", second.reads.length === 9 && second.reads.filter((row) => row.how === "read").length === 8 && second.reads.at(-1)?.how === "search" && second.reads.at(-1)?.label === "Find the uses of the cache" && second.reads.at(-1)?.detail === "grep -rn cache src", second.reads.map((row) => `${row.how}:${row.label}`).join(" "));
check("A compaction between two messages marks the next message", !first.compacted && second.compacted && view.totals.compactions === 1);
check("Only what the person wrote counts as a message: 3 messages, 1 command, 1 background task", view.totals.messages === 3 && view.totals.commands === 1 && view.totals.tasks === 1, JSON.stringify(view.totals));
const task = view.turns[2]!, command = view.turns[3]!, output = view.turns[4]!, last = view.turns[5]!;
check("The task, the command, and its output are in plain words, with no tags", task.text === "A background task finished: Agent \"Check the cache\" finished." && command.text === "npm test" && output.text === "all 12 tests pass" && !view.turns.some((turn) => /<\/?(?:bash|task|pasted)/.test(turn.text)), `${task.text} | ${command.text} | ${output.text}`);
check("Pasted text keeps its words without the tags", last.text === "Thanks. Here is the log:\ncache hit 98%", JSON.stringify(last.text));
const shell = task.reads.find((row) => row.label === "Show the cache file");
check("A file named by a shell variable shows as its command, not as a path", !!shell && shell.path === false && shell.detail === "f=src/cache.ts; cat \"$f\"" && !view.turns.some((turn) => turn.reads.some((row) => row.path && row.label.includes("$"))), JSON.stringify(shell));
check("The totals of the main agent: reads, tokens read, the start, the project files of the start, the context at the end", view.totals.reads === 13 && view.totals.readTokens >= 8600 && view.totals.startTokens === 10000 && view.totals.projectStart === 9213 && view.totals.lastInput === 20100, JSON.stringify(view.totals));
check("The files read of the report come with the view, apart from the reads of the main agent", view.totals.files?.reads === 23 && view.totals.files?.tokens === 31000, JSON.stringify(view.totals.files));
check("The heaviest reads come first, the heaviest is the 7,000 token file, a context file of the report", view.heaviest[0]?.label === "docs/tides.md" && view.heaviest[0]?.tokens === 7000 && view.heaviest[0]?.context === true && view.heaviest.some((item) => item.label === "src/cache.ts" && !item.context), view.heaviest.slice(0, 3).map((item) => `${item.label}:${item.tokens}:${item.context}`).join(" "));
check("No heaviest read has a name that says nothing (\".\", \"2 files\")", view.heaviest.every((item) => item.label.trim() && item.label !== "." && !/^\d+ files?$/.test(item.label)), view.heaviest.map((item) => item.label).join(" | "));
const instructions = view.load.find((part) => part.key === "instructions");
check("What loaded at the start has its parts, and the instruction files with tokens, marked as project files", !!instructions && instructions.files.map((file) => file.path).join(",") === "CLAUDE.md,AGENTS.md" && instructions.files.every((file) => typeof file.tokens === "number" && file.tokens > 0 && file.project) && view.load.reduce((sum, part) => sum + (part.tokens ?? 0), 0) === 10000, JSON.stringify(instructions?.files));
const open = await ok({ project: key, session: B });
check("A session that is open now in the folder of the project opens, says that it is open, has the first message as its title, and no files of a report", open.open === true && open.title === "Add a test for the cache" && open.turns.length === 1 && open.totals.files === null, `${open.open} ${open.title}`);
// The kept view: a transcript that grew gives a new view.
appendFileSync(fileB, jsonl([user("Now run it"), assistant("n2", 9400, [text("Ran.")])]));
const grown = await ok({ project: key, session: B });
check("A transcript that grew gives a new view, not the kept one", grown.turns.length === 2 && grown.turns[1]!.text === "Now run it" && grown.totals.lastInput === 9400, `${grown.turns.length} turns`);
// D is not in the report and not open, but its saved chat is in the Claude projects folder of the project: a session
// newer than the report. It opens, and its row on the Dashboard has the same title as its page.
const newer = await ok({ project: key, session: D });
const future = new Date(Date.now() + 3600000);
utimesSync(join(claude, "projects", folder, `${D}.jsonl`), future, future);
// The Dashboard reads the report only with context-health on the machine: a stand-in command for this one read.
// The stand-in answers the estimate as a context-health of tonight: an analysis reads D now, and leaves A out.
write(join(run, "ch-tool", "bin", "context-health.mjs"), `console.log(JSON.stringify({ sessions: 1, total: 2, model: "sonnet", ids: [${JSON.stringify(D)}], skipped: [{ id: ${JSON.stringify(A)}, reason: "one-message" }], skippedTotal: 1 }));\n`);
process.env.GCONTEXT_HEALTH_TOOL = join(run, "ch-tool");
const row = health_.healthView({ project: key }).recent.find((item) => item.id === D);
// The page of a session takes the state of its row from the same estimate: D waits, A (in the report) keeps its word.
const waitsView = await ok({ project: key, session: D }), leftView = await ok({ project: key, session: A });
process.env.GCONTEXT_HEALTH_TOOL = join(run, "no-health-tool");
check("The page of a session gets the mark of its row from the estimate: waits, or the reason it is left out", JSON.stringify(waitsView.analysis) === JSON.stringify({ waits: true }) && JSON.stringify(leftView.analysis) === JSON.stringify({ reason: "one-message" }) && newer.analysis === null && waitsView.limit === 20, `${JSON.stringify(waitsView.analysis)} ${JSON.stringify(leftView.analysis)} ${JSON.stringify(newer.analysis)}`);
check("A session whose saved chat is in the folder of the project opens, though the report does not have it yet, and its Dashboard row has the title of its page", newer.id === D && newer.title === "Not listed" && newer.totals.files === null && row?.fresh === true && row?.title === newer.title, `${newer.title} ${JSON.stringify(row)}`);
const notOurs = await refused({ project: key, session: "ffff7777-0000-4000-8000-000000000007" });
check("A session that is not in the report, not open, and has no saved chat in the folder of the project is refused with the code not-ours", notOurs.code === "not-ours" && notOurs.error === data.NOT_OURS);
// The start: the number of the report for a start file that it knows, and the start page of a handbook under Hooks.
const instr = view.load.find((part) => part.key === "instructions")!;
// A did not load the start page of the handbook, which the report counts at the start of every session: it ran with
// other files, so it keeps its own measure. E loaded each start file of the report, so it carries the numbers of the report.
check("A session that did not load each start file of the report keeps its own measure, with no number of the report", instr.files.every((file) => file.report === null) && view.totals.reportStart === null && view.totals.projectStart !== null, JSON.stringify(view.totals.reportStart));
const withHook = await ok({ project: key, session: E });
const hooks = withHook.load.find((part) => part.key === "hooks");
check("A session of the report that loaded each start file of the report carries the number of the report, the one of the Dashboard, and the totals carry the start of the report", withHook.load.find((part) => part.key === "instructions")?.files.find((file) => file.path === "CLAUDE.md")?.report === 250 && withHook.totals.reportStart?.tokens === 647 && withHook.totals.reportStart?.files === 2, JSON.stringify(withHook.totals.reportStart));
check("The page says where the session stands in the report: in the report and not analyzed, or not in the report (a session of 30 Nov under a report of today)", view.report === "not-analyzed" && withHook.report === "not-analyzed" && newer.report === "not-in-report", `${view.report} ${newer.report}`);
// A session that the report does not have has no number of the report, also when it loaded the same files.
const newerStart = newer.load.flatMap((part) => part.files);
check("A session that the report does not have shows only its own measure", newer.totals.reportStart === null && newerStart.every((file) => file.report === null), JSON.stringify(newer.totals.reportStart));
check("With a gcontext handbook, the Hooks part says that it holds the start page of the handbook, and names it with the number of the report", hooks?.detail === "Holds the start page of your handbook" && hooks?.files.some((file) => file.path === "handbook/index.md" && file.report === 397 && file.tokens === null && file.project) === true, JSON.stringify(hooks));
const outside = await refused({ project: key, session: C });
check("A transcript that links outside the Claude projects folder is not read: no-transcript", outside.code === "no-transcript" && outside.error === data.GONE);
check("A report folder name that leaves the projects folder is not used", (await refused({ project: key, session: "eeee5555-0000-4000-8000-000000000005" })).code === "no-transcript");
check("A session id with a path in it is refused before any read: not-ours", (await refused({ project: key, session: "../x" })).code === "not-ours");
const noReport = await refused({ project: "nothing-000000", session: A });
check("A project with no report is refused: not-ours", noReport.code === "not-ours" && noReport.error === "No report of this project.");
// The view of a saved chat is kept while the file does not change, so each read of a tool below follows a change of
// the file (an empty line, which show-context skips).
const touch = () => appendFileSync(fileB, "\n");
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = none;
touch();
check("Without show-context the action says so: no-tool", (await refused({ project: key, session: B })).code === "no-tool");
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = other;
check("A show-context of another form: tool-form", (await refused({ project: key, session: B })).code === "tool-form");
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = throws;
const thrown = await refused({ project: key, session: B });
check("A tool that throws: tool-failed, with its reason", thrown.code === "tool-failed" && thrown.error.includes("bad record at line 3"), thrown.error);
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = exits;
touch();
const ended = await refused({ project: key, session: B });
check("A tool that ends its process ends only its worker: tool-failed, and this process lives on", ended.code === "tool-failed" && process.exitCode !== 3, ended.error);
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = loops;
LIMITS.ms = 1500;
touch();
const began = Date.now();
const stuck = await refused({ project: key, session: B });
check("A tool that never ends is stopped at the time limit: tool-failed", stuck.code === "tool-failed" && Date.now() - began < 6000 && stuck.error.includes("took more than"), `${Date.now() - began} ms: ${stuck.error}`);
// One worker at a time: two requests for the same saved chat share one read, and a read of another chat waits in the
// queue. With no room in the queue it gets a clear sentence at once.
touch();
appendFileSync(join(claude, "projects", folder, `${A}.jsonl`), "\n");
const sameA = sessionView({ project: key, session: B }), sameB = sessionView({ project: key, session: B });
await new Promise((done) => setTimeout(done, 50));
const during = data.readsNow();
LIMITS.queue = 0;
const full = await refused({ project: key, session: A });
LIMITS.queue = 4;
const queued = sessionView({ project: key, session: A });
await new Promise((done) => setTimeout(done, 50));
const waitingNow = data.readsNow();
await Promise.all([sameA, sameB, queued]);
check("One worker reads at a time: the same chat shares its read, another chat waits, and a full queue answers at once", during.running === 1 && during.waiting === 0 && waitingNow.waiting === 1 && full.code === "tool-failed" && full.error === "The viewer reads other sessions now. Try again in a moment." && JSON.stringify(data.readsNow()) === '{"running":0,"waiting":0}', `${JSON.stringify(during)} ${JSON.stringify(waitingNow)} ${full.error}`);
LIMITS.ms = 30000;
process.env.GCONTEXT_SHOW_CONTEXT_TOOL = dirname(dirname(real!));
touch();
check("After the tool failed, threw, ended, and hung, the next read works", (await ok({ project: key, session: B })).turns.length === 2);
LIMITS.bytes = 1000;
const large = await refused({ project: key, session: A });
check("A saved chat over the size limit is refused with a clear sentence: too-large", large.code === "too-large" && /is \d+ MB\. This page reads saved chats up to \d+ MB\./.test(large.error), large.error);
LIMITS.bytes = 200 * 1024 * 1024;

// ---------- what the page draws ----------
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const page = await vite.ssrLoadModule("/src/session-page.tsx");
  const { reportTime } = await vite.ssrLoadModule("/src/dashboard.tsx") as { reportTime: (time: string, now?: Date) => string };
  const tool = page.sessionTool(key, B);
  const now = new Date("2026-12-05T12:00:00.000Z");
  const draw = (value: unknown) => renderToStaticMarkup(h(page.SessionBody, { view: value, tool, now }));
  const repeated = draw({ ...view, handbook: "tides", handbookResults: ["newer", "older"].map(id => ({ receipt: id, change: id, time: now.toISOString(), paths: ["index.md", "guide.md"] })) });
  check("Same-minute changes name the affected guide and distinguish both links", ["2 of 2", "1 of 2"].every(label => repeated.includes(label)) && repeated.split("guide.md + 1 more").length === 3);
  const markup = draw(view);
  const { ProjectScreen } = await vite.ssrLoadModule("/src/project-screen.tsx");
  const { routeHash } = await vite.ssrLoadModule("/src/common.tsx");
  for (const id of [A, B]) {
    const summary = { screen: "project", key, view: "session", id };
    const transcript = renderToStaticMarkup(h(ProjectScreen, { project: key, route: { ...summary, transcript: true, message: 2 } }));
    check("Transcript returns to its project Sessions list: " + id, transcript.includes('href="' + routeHash({ screen: "project", key, tab: "sessions" }) + '">Sessions<'));
    check("Transcript opens the selected session summary without its message locator: " + id, transcript.includes('href="' + routeHash(summary) + '"') && transcript.includes(">Session summary"));
  }
  check("The head: the title, the day as the Dashboard writes it, how long it lasted", markup.includes(">Tide cache speed<") && markup.includes(`>${reportTime(view.start!, now)}</time>`) && markup.includes("lasted 2 days"));
  check("The head names each number by what it counts: the main agent, and the files read of the report with subagents", /data-sess-total="main"><b>[\d,]+<\/b><span>tokens: all that the main agent read \(files, searches, tool output\), in 13 reads for 3 messages, 1 command and 1 background task</.test(markup)
    && markup.includes('data-sess-total="files"><b>31,000</b><span>tokens: files only, workers included, in 23 reads<') && markup.includes('data-sess-why=""'));
  const hooked = draw(withHook);
  check("The start: its sum is in the head of the part and is said one time more only in the panel, with the tokens of the project files in the number and the words of the project screen, and one line that says why the measure of the session can differ", /<b>[\d,]+<\/b><span>tokens load at the start\. Your project files: 647 tokens, as on the project screen/.test(hooked) && /<h2 id="sess-load">Loaded at the start<\/h2><span data-sess-start="">10,000 tokens<\/span>/.test(markup) && !markup.includes("everything Claude Code loads") && markup.includes('<small class="page-word">project file</small>')
    && /data-sess-report="" title="The measure of this session: [\d,]+">250</.test(hooked) && hooked.includes("The measure of this session splits the whole start by length, so its number for a file can differ.") && !hooked.includes("of them your project files"), hooked.match(/data-sess-total="start">.*?<\/li>/)?.[0]);
  check("A session that ran with other start files shows the measure of the session, and says so", markup.includes("<b>10,000</b><span>tokens load at the start, 9,213 of them your project files, by the measure of this session") && !markup.includes("data-sess-start-why") && !markup.includes("as on the Dashboard"));
  check("The line under the title says in one calm word where the session stands in the report", markup.includes('<small class="page-word" data-sess-report-state="not-analyzed">In the report, not analyzed</small>') && draw({ ...view, report: "score" }).includes('<span class="sess-state"><i class="page-mark" aria-hidden="true"></i><small class="page-word" data-sess-report-state="score">In the score</small></span>') && !markup.includes('class="sess-state"><i') && draw({ ...view, report: "newer" }).includes(">Newer than the report<"));
  // The head says the same word as the row of the session on the Dashboard, with the same calm word of the kit.
  const waitsHead = draw({ ...view, report: "newer", analysis: { waits: true } }), leftHead = draw({ ...view, report: "not-in-report", analysis: { reason: "over-limit" }, limit: 20 }), listedLeft = draw({ ...view, analysis: { reason: "one-message" } });
  check("A session that waits says Waits for an analysis in its head, as its row, and a session that the report does not have says why an analysis leaves it out", waitsHead.includes('<small class="page-word" data-sess-report-state="waits">Waits for an analysis</small>') && !waitsHead.includes("Newer than the report") && leftHead.includes('data-sess-report-state="left-out">Older than the newest 20, not analyzed<') && listedLeft.includes(">In the report, not analyzed<") && draw({ ...view, report: "no-report", analysis: null }).includes(">Not analyzed yet<"), waitsHead.match(/class="sess-state".*?<\/span>/)?.[0]);
  check("The lists of numbers say their unit, and the start says its sum with it", markup.includes('<h2 id="sess-heavy">Heaviest reads of the main agent</h2><span>tokens</span>') && markup.includes('<h2 id="sess-load">Loaded at the start</h2><span data-sess-start="">10,000 tokens</span>'));
  check("A closed part under the totals, How these are counted, says that a read is an estimate and why the same read can show two numbers", /<details class="page-more sess-how-counted" data-sess-how=""><summary>How these are counted<\/summary>/.test(markup) && markup.includes("The tokens of a read of the main agent are an estimate from the growth of its input.") && markup.includes("The project screen counts the files read, subagents included, from their length. The number of the main agent holds all it read: files, searches, skills, web pages and tools. So the same read can show two numbers that differ a little.") && !markup.includes("sess-note"));
  const longText = Array.from({ length: 300 }, (_, index) => `word${index}`).join(" ");
  const keep = await vite.ssrLoadModule("/src/keep-place.ts");
  keep.placePart("whole 0", true);
  const whole = draw({ ...view, turns: [{ ...view.turns[0]!, text: longText, cut: false }] }), wholeCut = draw({ ...view, turns: [{ ...view.turns[0]!, text: longText, cut: true }] });
  keep.placePart("whole 0", false);
  check("Show the whole message shows all of it with no dots, and a message cut by the viewer says where the rest is", whole.includes("word299</p>") && !whole.includes("data-sess-cut") && wholeCut.includes("This message goes on. View transcript to read the full message."));
  check("One word for one count: reads, never sources", !/\bsources?\b/i.test(markup));
  check("A heavy read has its tokens marked, a small one has not; a context file is marked", /data-heavy="">7,000</.test(markup) && !/data-heavy="">500</.test(markup) && markup.includes("<code>docs/tides.md</code>") && markup.includes('data-sess-context=""'));
  check("The lists say that they are of the main agent", markup.includes(">Your messages and what the main agent read<") && markup.includes(">Heaviest reads of the main agent<"));
  check("A message with many reads folds them, and says how many more", markup.includes('data-sess-more=""') && markup.includes("3 more reads"));
  // The open parts come back with the page (keep-place.ts), as on the Dashboard.
  const place = await vite.ssrLoadModule("/src/keep-place.ts");
  for (let at = 0; at < view.turns.length; at++) place.placePart(`reads ${at}`, true);
  const opened = draw(view);
  for (let at = 0; at < view.turns.length; at++) place.placePart(`reads ${at}`, false);
  check("The reads that the person opened come back with the page", !opened.includes("3 more reads") && /data-sess-more=""[^>]*>Show less</.test(opened) && !/data-sess-more=""[^>]*>Show less</.test(markup));
  check("The mark of a context file stays a mark with its reason, and is no link", markup.includes('data-sess-context="" title="A context file of this project. The Context map lists them."') && !/<a [^>]*data-sess-context/.test(markup));
  check("The parts of the page are the shared pieces of every page: the panel, the facts, the lists with hairlines", markup.includes('class="page-panel sess-hero"') && markup.includes('class="page-facts"') && markup.includes('class="page-list sess-heavy"') && markup.includes('class="page-list sess-load"'));
  check("The compaction is said in its place", markup.includes("The conversation was compacted here"));
  check("The task, the command, and the output show in plain words, no tag", markup.includes('data-sess-kind="task"') && markup.includes("You ran a command: </span><code>npm test</code>") && markup.includes("The output of your command:") && !/&lt;\/?(?:bash|task|pasted)/.test(markup));
  check("A turn on a new day shows the day; the next turn on the same day shows only the time", markup.includes(`>${reportTime(last.at!, now)}</time>`) && page.turnTime(second.at, first.at, now) === reportTime(second.at!, now).split(", ")[1] && /^\d{2}:\d{2}$/.test(page.turnTime(second.at, first.at, now)));
  check("The day of a turn holds in this time zone: one minute later on the same day is only the clock, two days later has the day", /^\d{2}:\d{2}$/.test(page.turnTime("2026-11-28T12:01:00.000Z", "2026-11-28T12:00:00.000Z", now)) && page.turnTime("2026-11-30T12:00:00.000Z", "2026-11-28T12:00:00.000Z", now).includes(", "));
  check("Numbers are written as the Dashboard writes them (1,234)", markup.includes(">31,000<") && markup.includes(">7,000<"));
  check("View transcript is there, quiet, and the way back is Sessions, the tab of the project screen", markup.includes('href="' + tool.href + '" data-sess-tool="">View transcript</a>') && /class="page-quiet sess-tool"/.test(markup) && markup.includes(`href="#/project/${key}/sessions"`) && markup.includes(">Sessions</a>") && !markup.includes(">Dashboard<") && !markup.includes("page-main-act"));
  check("A project with a handbook goes back to the Sessions of the same project", draw({ ...view, handbook: "local-tides" }).includes(`href="#/project/${key}/sessions"`));
  const openMarkup = draw(grown);
  check("An open session says Not ended yet, the word of Review, and the context now, and only the number of the main agent", openMarkup.includes('data-sess-now=""><i aria-hidden="true"></i>Not ended yet<') && !openMarkup.includes("Open now") && openMarkup.includes("tokens in the context now") && openMarkup.includes('data-sess-open=""') && !openMarkup.includes('data-sess-total="files"') && !openMarkup.includes("data-sess-why"));
  const empty = draw({ ...grown, turns: [], heaviest: [], load: [], totals: { ...grown.totals, reads: 0, messages: 0 } });
  check("A session with no message yet says so, with no name of a tool in the sentence", empty.includes("This session has no message yet.") && empty.includes("The agent read nothing that could be measured.") && !/show-context could/.test(empty));
  const loading = renderToStaticMarkup(h(page.SessionPage, { project: key, session: A }));
  check("Before the data the page shows the loading state and the way back to Sessions", loading.includes('aria-label="Loading"') && loading.includes(`href="#/project/${key}/sessions"`));
  check("How long a session lasted, in words", page.lasted("2026-11-28T09:00:00.000Z", "2026-11-28T10:22:00.000Z") === "1 h 22 min" && page.lasted("2026-11-28T09:00:00.000Z", "2026-11-28T09:00:20.000Z") === "under a minute");
  // The errors, by their code.
  const fail = (text: string, code: string | null) => renderToStaticMarkup(h(page.SessionFailed, { error: new page.SessionError(text, code), retry: () => {}, tool }));
  const noTool = fail(data.NO_TOOL, "no-tool");
  check("No show-context: one sentence, the install sentence for the agent with its copy as the one filled button, Try again, and no View transcript", (noTool.match(/class="page-main-act"/g) ?? []).length === 1 && /class="page-main-act"[^>]*>Copy for your agent</.test(noTool) && noTool.includes(data.NO_TOOL) && noTool.includes(page.INSTALL) && noTool.includes("npm install -g show-context") && noTool.includes("Copy for your agent") && noTool.includes("Try again") && !noTool.includes("View transcript"));
  const wrong = fail(data.NOT_OURS, "not-ours");
  check("A session that is not of the project: the sentence and All projects, no Try again, no page of the tool", wrong.includes(data.NOT_OURS) && wrong.includes("All projects") && !wrong.includes("Try again") && !wrong.includes("View transcript") && wrong.includes('class="page-error"'));
  const form = fail(data.OTHER_FORM, "tool-form");
  check("A tool of another form: View transcript as the one action, no Try again", form.includes("View transcript") && /class="page-act sess-tool"/.test(form) && !form.includes("Try again"));
  const net = fail("The server did not answer (HTTP 502). It may be restarting.", null);
  check("An error with no code (the server did not answer): Try again", net.includes("Try again") && !net.includes("View transcript"));
} finally { await vite.close(); }

// ---------- through the route ----------
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const route = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post = (action: string, body: unknown) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json" } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void route(req, res);
});
const answer = await post("session-view", { project: key, session: A });
check("The action session-view answers through the route", answer.status === 200 && answer.body?.title === "Tide cache speed" && answer.body?.turns?.length === 6, `${answer.status}`);
const no = await post("session-view", { project: key, session: "ffff7777-0000-4000-8000-000000000007" });
check("A refused session answers with its error and its code through the route", no.status >= 400 && no.body?.error === data.NOT_OURS && no.body?.code === "not-ours", `${no.status} ${JSON.stringify(no.body)}`);
process.env.GCONTEXT_SERVE = "1";
const served = await post("session-view", { project: key, session: A });
delete process.env.GCONTEXT_SERVE;
check("gcontext serve has no session page action", served.status === 404, String(served.status));
process.env.PATH = path;

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/session-page.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/session-page.md`);
await exitTempRun(failed ? 1 : 0);
