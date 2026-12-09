// The fixture of the Problems parts (problems-facts, problems-told, problems-score). Not a part: it is not in PARTS.
// A small project "tides" with its own git repository, committed at 1 Dec 2026 9:00, and session files in the Claude
// folder of the temporary home, all with fixed times:
//   A (10:00) one message; it edits docs/run.md at 10:05 and adds the line "Run one city with make run-city ...".
//   B (10:10) loads CLAUDE.md at the start, reads docs/run.md, then the user tells 9 later messages (typed, an answer
//             to a question, queued while the agent worked). The answers of the fake model are below (TELLS_B, NOTES_B).
//   C (10:30) one later message, "Thanks.": the tells call says no, so there is no notes call.
//   D (10:40) one later message; its first tells call fails on purpose (the part writes that answer).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Ctx } from "./context.js";

export const FILES: Record<string, string> = {
  "CLAUDE.md": "# Tides\n\n- Run Python with uv run.\n- Read [the docs](docs/index.md) first.\n",
  "docs/index.md": "# Docs\n\n- [How to run](run.md)\n- [Tests](testing.md)\n- [Sources](sources.md)\n",
  "docs/run.md": "# Run\n\nRun the pipeline with make run.\n",
  "docs/testing.md": "# Tests\n\nRun the tests with npm test.\n",
  "docs/sources.md": "# Sources\n\nThe pipeline uses public records only.\n",
};
export const NEW_LINE = "Run one city with make run-city CITY=<name>.";
const id = (n: string) => `${n.repeat(8)}-0000-0000-0000-000000000000`;
export const A = id("a"), B = id("b"), C = id("c"), D = id("d"), E = id("e");

type Rec = Record<string, unknown>;
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };

// One session file. Each item has its own time (an ISO string).
export type Item = { at: string; user?: string; queued?: string; agent?: string; start?: string[]; read?: string;
  edit?: { file: string; old: string; neu: string }; ask?: { question: string; answer: string } };
export function writeSession(home: string, root: string, sessionId: string, items: Item[], files = FILES) {
  const base = { isSidechain: false, userType: "external", cwd: root, sessionId, version: "2.1.300", gitBranch: "main", entrypoint: "cli" };
  const usage = { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 };
  let k = 0;
  const rec = (at: string, extra: Rec) => { k += 1; return { ...base, uuid: `${sessionId.slice(0, 8)}-${k}`, timestamp: at, ...extra }; };
  const later = (at: string, ms: number) => new Date(Date.parse(at) + ms).toISOString();
  const tool = (at: string, name: string, input: Rec, result: string, extra: Rec = {}) => {
    const toolId = `toolu_${sessionId.slice(0, 8)}_${k}`;
    return [rec(at, { type: "assistant", message: { id: `msg_${k}`, role: "assistant", model: "claude-test", content: [{ type: "tool_use", id: toolId, name, input }], usage } }),
      rec(later(at, 10000), { type: "user", message: { role: "user", content: [{ tool_use_id: toolId, type: "tool_result", content: result }] }, ...extra })];
  };
  const records: Rec[] = [];
  for (const item of items) {
    if (item.start) records.push(rec(item.at, { type: "attachment", attachment: { type: "instructions", files: item.start.map((name) => ({ path: join(root, name), content: files[name], type: "Project" })) } }));
    if (item.user != null) records.push(rec(item.at, { type: "user", message: { role: "user", content: item.user }, promptSource: "typed", origin: { kind: "human" } }));
    if (item.queued != null) records.push(rec(item.at, { type: "attachment", attachment: { type: "queued_command", prompt: item.queued } }));
    if (item.agent != null) records.push(rec(item.at, { type: "assistant", message: { id: `msg_${k}`, role: "assistant", model: "claude-test", content: [{ type: "text", text: item.agent }], usage } }));
    if (item.read != null) records.push(...tool(item.at, "Read", { file_path: join(root, item.read) }, files[item.read] ?? "text"));
    if (item.edit) records.push(...tool(item.at, "Edit", { file_path: join(root, item.edit.file), old_string: item.edit.old, new_string: item.edit.neu }, "The file has been updated."));
    if (item.ask) records.push(...tool(item.at, "AskUserQuestion", { questions: [{ question: item.ask.question, options: [] }] }, "User answered.",
      { toolUseResult: { answers: { [item.ask.question]: item.ask.answer } } }));
  }
  write(join(home, ".claude", "projects", root.replace(/[^A-Za-z0-9]/g, "-"), `${sessionId}.jsonl`), `${records.map((r) => JSON.stringify(r)).join("\n")}\n`);
}

const T = (time: string) => `2026-12-01T${time}.000Z`;
export const SESSION_B: Item[] = [
  { at: T("10:10:00"), start: ["CLAUDE.md"] },
  { at: T("10:10:01"), user: "Run the pipeline for Madrid." },
  { at: T("10:10:20"), read: "docs/run.md" },
  { at: T("10:10:40"), agent: "I will run python pipeline.py madrid." },
  { at: T("10:12:00"), user: "No, run one city with make run-city, it is in the docs." },
  { at: T("10:12:30"), ask: { question: "Which output folder?", answer: "out/ as always" } },
  { at: T("10:13:10"), agent: "Running it now." },
  { at: T("10:14:00"), queued: "Python always runs with uv run here." },
  { at: T("10:15:00"), user: "The tests run with uv run pytest now, not npm test." },
  { at: T("10:16:00"), user: "We never commit the data folder." },
  { at: T("10:17:00"), user: "Sources must be public records only." },
  { at: T("10:18:00"), user: "Thanks, that works." },
  { at: T("10:19:00"), user: "City names come from the cities list." },
  { at: T("10:20:00"), user: "Each city has its own make target." },
];

// The fake answers of session B: what a model would say.
export const TELLS_B = { messages: [
  { id: "u2", tells: "yes", fact: "One city runs with make run-city.", terms: ["make run-city", "one city"], why: "how to run" },
  { id: "u3", tells: "no", why: "a pick" },
  { id: "u4", tells: "yes", fact: "Python runs with uv run.", terms: ["uv run", "python"], why: "way of working" },
  { id: "u5", tells: "yes", fact: "The tests run with uv run pytest.", terms: ["pytest", "npm test", "tests"], why: "how to test" },
  { id: "u6", tells: "yes", fact: "The data folder is never committed.", terms: ["data folder", "commit"], why: "way of working" },
  { id: "u7", tells: "yes", fact: "The pipeline uses public records as sources only.", terms: ["public records", "sources"], why: "a fact" },
  { id: "u8", tells: "no", why: "thanks" },
  { id: "u9", tells: "yes", fact: "City names come from a list of cities.", terms: ["cities list"], why: "a fact" },
  { id: "u10", tells: "yes", fact: "Each city has its own make target.", terms: ["make target", "run-city"], why: "a fact" },
] };
// f1 = u2, f2 = u4, f3 = u5, f4 = u6, f5 = u7, f6 = u9, f7 = u10.
export const NOTES_B = { facts: [
  { id: "f1", notes: "same", path: "docs/run.md", line: 4, quote: "Run one city with make run-city", why: "the run docs say it" },
  { id: "f2", notes: "same", path: "CLAUDE.md", line: 3, quote: "Run Python with uv run", why: "the rule says it" },
  { id: "f3", notes: "different", path: "docs/testing.md", line: 3, quote: "Run the tests with npm test", why: "older way" },
  { id: "f4", notes: "nothing", why: "no line" },
  { id: "f5", notes: "same", path: "docs/sources.md", line: 3, quote: "The pipeline uses public records only", why: "the sources page" },
  // A line of the list of f5, not of f6: code rejects it.
  { id: "f6", notes: "same", path: "docs/sources.md", line: 3, quote: "public records only", why: "a wrong cite" },
  // A line of its own list, with a quote that is not on that line: code rejects it.
  { id: "f7", notes: "same", path: "docs/run.md", line: 4, quote: "run every city at night", why: "a wrong quote" },
] };

// The project, its git repository and the sessions A, B, C, D. Returns the root and the data folder of the project.
export function toldProject(ctx: Ctx, name: string) {
  const root = join(ctx.run, name, "tides");
  const home = join(ctx.run, "home");
  for (const [file, text] of Object.entries(FILES)) write(join(root, file), text);
  const env = { ...process.env, GIT_AUTHOR_DATE: T("09:00:00"), GIT_COMMITTER_DATE: T("09:00:00") };
  for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start"]]) execFileSync("git", ["-C", root, ...args], { env });
  writeSession(home, root, A, [
    { at: T("10:00:00"), user: "Add how to run one city to the run docs." },
    { at: T("10:04:50"), edit: { file: "docs/run.md", old: "Run the pipeline with make run.\n", neu: `Run the pipeline with make run.\n${NEW_LINE}\n` } },
    { at: T("10:05:20"), agent: "Done." },
  ]);
  writeSession(home, root, B, SESSION_B, { ...FILES, "docs/run.md": `${FILES["docs/run.md"]}${NEW_LINE}\n` });
  writeSession(home, root, C, [{ at: T("10:30:00"), user: "Show me the run docs." }, { at: T("10:30:10"), agent: "Here they are." }, { at: T("10:31:00"), user: "Thanks." }]);
  writeSession(home, root, D, [{ at: T("10:40:00"), user: "Deploy the site." }, { at: T("10:40:10"), agent: "Deploying." }, { at: T("10:41:00"), user: "We deploy on Fridays only." }]);
  const key = `tides-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
  const dir = join(ctx.health, key);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "settings.json"), JSON.stringify({ root, ignore: [], intentsModel: "sonnet" }));
  return { root, home, key, dir };
}
