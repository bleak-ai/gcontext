// The data of one session for the session page of the viewer (viewer/src/session-page.tsx): what loaded at the start,
// and what the main agent read for each message, with the tokens. It comes from the show-context tool, which stays its
// own tool: the viewer finds its folder behind the show-context command and runs parseTranscript of its module
// (src/show-context.mjs) in a worker thread, with a limit on size and time. The worker reads the saved chat itself, so
// the server thread never holds it. One worker runs at a time: a second page of the same chat shares it, and other
// reads wait in a short queue. Then the server turns the small answer into the view below. No model call.
//
// Only a session of the project is read: one of its report, one that is open now in its folder, or one whose transcript
// is in the Claude projects folder of the project (a session newer than the report). Only a transcript in the Claude
// projects folder is read.
//
// The two "tokens read" of a session. The report of the context analysis (context-health) counts the files read, by the
// Read tool and by commands that print a file, by the main agent and its subagents, each read again counted again, with
// tokens estimated from the characters. show-context counts everything that the main agent read (files, searches,
// listings, skills, web pages, tools), measured from the growth of the input. So either one can be the larger one. The
// page names each number by what it counts.
import { realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import { registered } from "../../src/local/registry.js";
import { sessionProblems, type SessionProblems } from "./session-problems.js";
import { handbookResults } from "../../src/local/recent.js";
import { configRoot } from "../../src/local/install.js";
import type { AnalysisMark } from "./contract.js";
import { HealthRequest, dataRoot, inProjectFolder, json, openNow, projectKey, reportOf, limitFor, rootOf, sessionMark, sessionTitle, showContext, titleIn } from "./health.js";

// ---------- the view that the page draws ----------

// How a source came into the context: a file read (the Read tool, or a shell command that prints a file), a search or
// a listing, a skill, a web page, or another tool (MCP).
export type SessionHow = "read" | "search" | "skill" | "web" | "tool";
// label: a path (mono on the page) or the words of a search. detail: the command of a search or of a shell read, or the
// tool. tokens: null when it could not be measured. context: the path is a context file of the project in its report.
export type SessionSource = { label: string; path: boolean; detail: string | null; how: SessionHow; tokens: number | null; context: boolean };
// What came into the chat as a message: a message of the person, a command that the person ran (! in Claude Code), the
// output of that command, or a background task that finished (the person did not write it).
export type SessionKind = "message" | "command" | "output" | "task";
// One turn: what came in, and what the agent read to answer it. n: the number of a message of the person, else null.
// text is cut at TEXT characters (cut: true). unmeasured: the reads with no size. compacted: the conversation was
// compacted before this turn.
export type SessionTurn = { n: number | null; kind: SessionKind; text: string; cut: boolean; at: string | null; tokens: number; unmeasured: number; reads: SessionSource[]; compacted: boolean };
// One part of what loaded at the start: the system prompt, the tools, the instruction files, and more. project: the file
// is in the folder of the project. report: the tokens of the file in the report of the context analysis (the number of
// the Dashboard), null when the report does not know it as a start file.
export type SessionLoad = { key: string; name: string; detail: string | null; tokens: number | null; files: Array<{ path: string; tokens: number | null; project: boolean; report: number | null }> };
export type SessionHeavy = { label: string; path: boolean; detail: string | null; how: SessionHow; tokens: number; times: number; context: boolean };
// Where the session stands in the report of the project: in the score, analyzed (the report shows no score yet), in
// the report and not analyzed, newer than the report, older and not in the report, or no report yet.
export type SessionInReport = "score" | "analyzed" | "not-analyzed" | "newer" | "not-in-report" | "no-report";
// analysis: the mark of the session by the estimate of an analysis, the same as its row on the Dashboard (waits, or the
// reason why an analysis leaves it out), null when the estimate does not name it or can not be asked.
export type SessionView = {
  related?: SessionProblems;
  handbookResults?: ReturnType<typeof handbookResults>;
  project: string; handbook: string | null; id: string; title: string;
  start: string | null; end: string | null; open: boolean; report: SessionInReport; analysis: AnalysisMark; limit: number;
  // reads, readTokens: of the main agent (show-context). files: the files read of the report of the context analysis,
  // null when the report does not list the session. projectStart: the tokens of the files of the project that loaded at
  // the start, null when none did. reportStart: the tokens of the project files that load at the start of every session
  // as the report counts them (the number of the Dashboard), only for a session of the report whose start had each of
  // those files: a session of another time ran with other files, and gets its own measure (projectStart). Else null.
  totals: {
    reads: number; readTokens: number; startTokens: number | null; projectStart: number | null; reportStart: { tokens: number; files: number } | null; lastInput: number | null;
    messages: number; commands: number; tasks: number; compactions: number;
    files: { reads: number; tokens: number } | null;
  };
  load: SessionLoad[]; turns: SessionTurn[]; heaviest: SessionHeavy[];
};
// The errors of session-view. The page decides by the code, not by the words.
// not-ours: not a session of this project, or no report of it, or no valid id. no-transcript: the saved chat is not on
// this machine. no-tool: show-context is missing. tool-form: its module has another form. too-large: the saved chat is
// over the size limit. tool-failed: show-context failed, stopped, or took too long on this saved chat.
export type SessionCode = "not-ours" | "no-transcript" | "no-tool" | "tool-form" | "too-large" | "tool-failed";
export type SessionFailure = { error: string; code: SessionCode };
class Refused extends Error { constructor(readonly code: SessionCode, message: string) { super(message); } }

// TEXT: a message longer than this is cut (Show the whole message shows this much, and says that more is in show-context).
const TEXT = 20000, HEAVIEST = 10;
// The limits of one read of a saved chat. A chat of 31 MB takes about 175 ms. A chat far over that is refused, and a
// read that takes too long is stopped. The proof lowers them.
export const LIMITS = { bytes: 200 * 1024 * 1024, ms: 30000, heapMb: 4096, queue: 4 };

export const NOT_OURS = "This session is not a session of the project.";
export const GONE = "The saved chat of this session is not on this machine.";
export const NO_TOOL = "This page needs show-context, which is not on this Mac.";
export const OTHER_FORM = "The show-context on this Mac has a form that this page does not know.";

// ---------- the form of show-context, and the worker that runs it ----------

// The parts of the model of parseTranscript that this page uses. The worker keeps only these, so the answer is small.
type ScFile = { path?: string; name?: string; size?: number; unmeasured?: boolean };
type ScRead = { kind?: string; name?: string; location?: string; size?: number; unmeasured?: boolean; turnIndex?: number; toolUseIds?: string[]; items?: string[]; files?: ScFile[] };
type ScItem = { type?: string; role?: string; text?: string; recordIndex?: number; turnIndex?: number };
type ScPart = { key?: string; name?: string; detail?: string; size?: number; unmeasured?: boolean; items?: Array<{ name?: string; size?: number; unmeasured?: boolean }> };
type ScModel = { startLoadTokens?: number | null; latestInputTokens?: number | null; totalReadTokens?: number; compactions?: number; startLoad?: { total?: number | null; parts?: ScPart[] }; reads: ScRead[]; conversation: ScItem[];
  // From the saved chat, by the worker: the time of the record of each message (by its index), the first and the last
  // time, and the command of each shell read (by the id of its tool call).
  times: Record<number, string | null>; first: string | null; last: string | null; commands: Record<string, string> };

// The worker is plain JavaScript, so it needs no loader. It reads the saved chat, imports the module of the tool fresh
// each time (a new version of the tool counts at once), runs parseTranscript, and sends back only the fields above. An
// error, an exit or a crash of the tool ends the worker, never the server.
const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const pick = (value, keys) => { const out = {}; for (const key of keys) if (value && value[key] !== undefined) out[key] = value[key]; return out; };
// The time of a record. The index that show-context gives a record counts the lines that are not empty, in order.
const timeOf = (line) => { const found = /"timestamp":\\s*"([^"]+)"/.exec(line), at = found && found[1]; return at && !Number.isNaN(Date.parse(at)) ? new Date(at).toISOString() : null; };
(async () => {
  let mod;
  try { mod = await import(workerData.url); } catch { parentPort.postMessage({ code: "tool-form" }); return; }
  if (typeof mod.parseTranscript !== "function") { parentPort.postMessage({ code: "tool-form" }); return; }
  let source;
  try { source = readFileSync(workerData.file, "utf8"); } catch { parentPort.postMessage({ code: "no-transcript" }); return; }
  let m;
  try { m = mod.parseTranscript(source, workerData.options); }
  catch (error) { parentPort.postMessage({ code: "tool-failed", reason: String(error && error.message || error) }); return; }
  if (!m || !Array.isArray(m.reads) || !Array.isArray(m.conversation)) { parentPort.postMessage({ code: "tool-form" }); return; }
  const lines = source.split("\\n").filter((line) => line.trim());
  source = null;
  const conversation = m.conversation.filter((item) => item && (item.type === "compact" || (item.type === "message" && item.role === "user"))).map((item) => pick(item, ["type", "role", "text", "recordIndex", "turnIndex"]));
  const times = {};
  for (const item of conversation) if (typeof item.recordIndex === "number" && lines[item.recordIndex] !== undefined) times[item.recordIndex] = timeOf(lines[item.recordIndex]);
  let first = null, last = null;
  for (let index = 0; index < lines.length && !first; index += 1) first = timeOf(lines[index]);
  for (let index = lines.length - 1; index >= 0 && !last; index -= 1) last = timeOf(lines[index]);
  // The commands of the shell reads, by the id of their tool call. Only the lines with a tool call are parsed.
  const ids = new Set(m.reads.filter((read) => Array.isArray(read.files) && read.files.length).flatMap((read) => read.toolUseIds || []));
  const commands = {};
  if (ids.size) for (const line of lines) {
    if (!line.includes('"tool_use"')) continue;
    try {
      const blocks = (JSON.parse(line).message || {}).content;
      if (Array.isArray(blocks)) for (const block of blocks) if (block && block.type === "tool_use" && ids.has(block.id) && block.input && typeof block.input.command === "string") commands[block.id] = block.input.command.slice(0, 2000);
    } catch {}
  }
  const parts = (m.startLoad && Array.isArray(m.startLoad.parts) ? m.startLoad.parts : []).map((part) => ({ ...pick(part, ["key", "name", "detail", "size", "unmeasured"]), items: (part.items || []).map((item) => pick(item, ["name", "size", "unmeasured"])) }));
  parentPort.postMessage({ model: {
    startLoadTokens: m.startLoadTokens, latestInputTokens: m.latestInputTokens, totalReadTokens: m.totalReadTokens,
    compactions: Array.isArray(m.compactions) ? m.compactions.length : 0,
    startLoad: { total: m.startLoad && m.startLoad.total, parts },
    reads: m.reads.map((read) => ({ ...pick(read, ["kind", "name", "location", "size", "unmeasured", "turnIndex", "toolUseIds", "items"]), files: (read.files || []).map((file) => pick(file, ["path", "name", "size", "unmeasured"])) })),
    conversation, times, first, last, commands,
  } });
})();
`;
function parsed(file: string, session: string): Promise<ScModel> {
  const command = showContext();
  if (!command) return Promise.reject(new Refused("no-tool", NO_TOOL));
  // The folder of the tool is two up from bin/show-context.mjs.
  const url = pathToFileURL(join(dirname(dirname(command)), "src", "show-context.mjs")).href;
  return new Promise((done, fail) => {
    let over = false;
    const worker = new Worker(WORKER, { eval: true, workerData: { url, file, options: { sessionId: session, home, allowUnfinishedRow: true } }, resourceLimits: { maxOldGenerationSizeMb: LIMITS.heapMb }, stdout: true, stderr: true });
    const finish = (action: () => void) => { if (over) return; over = true; clearTimeout(timer); action(); void worker.terminate(); };
    const timer = setTimeout(() => finish(() => fail(new Refused("tool-failed", `show-context took more than ${count(LIMITS.ms / 1000)} seconds on this saved chat, so it was stopped.`))), LIMITS.ms);
    worker.on("message", (answer: { model?: ScModel; code?: SessionCode; reason?: string }) => finish(() => {
      if (answer.model) done(answer.model);
      else if (answer.code === "tool-form") fail(new Refused("tool-form", OTHER_FORM));
      else if (answer.code === "no-transcript") fail(new Refused("no-transcript", GONE));
      else fail(new Refused("tool-failed", `show-context could not read this session: ${(answer.reason ?? "no reason").replace(/[.\s]+$/, "")}.`));
    }));
    worker.on("error", (error) => finish(() => fail(new Refused("tool-failed", /memory/i.test(String(error)) ? "This saved chat needs more memory than the viewer gives one read." : "show-context stopped while it read this session."))));
    worker.on("exit", () => finish(() => fail(new Refused("tool-failed", "show-context stopped while it read this session."))));
  });
}

// ---------- where the transcript is ----------

const inside = (path: string, dir: string) => path.startsWith(dir + sep);
// startLoad: what loaded at the start of this session, as the report read it. The start page of a gcontext handbook is
// an item of type "gcontext hook" only in a session whose start hook gave it (src/sessions.mjs of context-health).
type Listed = { title?: string | null; folder?: string; messages?: Array<{ kind?: string; text?: string }>; totals?: { reads?: number; readTokens?: number }; startLoad?: Array<{ path?: string; type?: string }> };
// The transcript of a session of this project, with its row in the report, or an error. Claude Code keeps the sessions
// of a folder in projects/<the path, with - for each sign that is not a letter or a digit>. The report names the Claude
// folder of each session (a worktree has its own one). An open session is in the folder of the project.
function transcriptOf(root: string, id: string): { file: string; listed: Listed | undefined } {
  const data = dataRoot();
  const listed = data ? reportOf(join(data, projectKey(root)))?.sessions?.list?.find((item) => item.sessionId === id) as Listed | undefined : undefined;
  if (!listed && !openNow(root).some((item) => item.id === id)) {
    // A session that the report does not have yet: its transcript must be a real file in the folder of the project.
    const file = inProjectFolder(root, id);
    if (!file) throw new Refused("not-ours", NOT_OURS);
    return { file, listed: undefined };
  }
  const folders = [...new Set([listed?.folder, root.replace(/[^A-Za-z0-9]/g, "-"), root.replaceAll("/", "-").replaceAll(".", "-")])]
    .filter((name): name is string => !!name && /^[A-Za-z0-9._-]+$/.test(name) && name !== "." && name !== "..");
  let base: string;
  try { base = realpathSync(join(configRoot("claude"), "projects")); } catch { throw new Refused("no-transcript", GONE); }
  for (const folder of folders) {
    let file: string;
    try { file = realpathSync(join(base, folder, `${id}.jsonl`)); } catch { continue; }
    if (inside(file, base)) return { file, listed };
  }
  throw new Refused("no-transcript", GONE);
}
// The files that load at the start of every session, as the report counts them: the path under the project, the tokens,
// and if it loads by a hook (the field hook of the report is "gcontext" for the start page of a gcontext handbook, which
// its start hook loads; the via text is not used: an import of a file of the handbook names the handbook too).
function reportStartOf(root: string): Array<{ path: string; tokens: number; hook: boolean }> {
  const data = dataRoot();
  const report = data ? reportOf(join(data, projectKey(root))) as { startLoad?: unknown } | undefined : undefined;
  const raw = report?.startLoad, items = Array.isArray(raw) ? raw : (raw as { items?: unknown[] } | undefined)?.items ?? [];
  return (items as Array<{ path?: string; tokens?: number; hook?: string }>).filter((item) => typeof item.path === "string" && typeof item.tokens === "number")
    .map((item) => ({ path: item.path!, tokens: item.tokens!, hook: item.hook === "gcontext" }));
}
// The context files of the project that its report knows: its list of context files, and the files of its map.
function contextFiles(root: string): Set<string> {
  const data = dataRoot();
  const report = data ? reportOf(join(data, projectKey(root))) : undefined;
  const files = Array.isArray(report?.contextFiles) ? report.contextFiles : report?.contextFiles?.list ?? [];
  return new Set([...files.map((file) => file.path), ...(report?.map?.files ?? []).map((file) => file.path)].filter(Boolean));
}

// ---------- from the model of show-context to the view ----------

const home = homedir();
// A path as the page shows it: under the project folder from there, under the home folder with ~.
// The scratchpad of a Claude Code session (a temporary folder with a long name) is "scratchpad".
function shown(given: string, root: string): string {
  // show-context writes some paths with ~ for the home folder.
  const path = given.startsWith("~/") ? home + given.slice(1) : given;
  if (!isAbsolute(path)) return path;
  const scratch = /^(?:\/private)?\/tmp\/claude-\d+\/[^/]+\/[0-9a-f-]{36}\/scratchpad(?=\/|$)/.exec(path);
  if (scratch) return "scratchpad" + path.slice(scratch[0].length);
  if (inside(path, root)) return relative(root, path);
  if (inside(path, home)) return "~" + path.slice(home.length);
  return path;
}
const local = (label: string) => !label.startsWith("~") && !label.startsWith("/") && !label.startsWith("scratchpad");
// show-context names a start file under the project as <folder name>/<path>. The page names it as the reads do.
function startPath(path: string, root: string): string {
  const own = basename(root) + "/";
  return path.startsWith(own) ? path.slice(own.length) : shown(path, root);
}
const tokensOf = (size: number | undefined, unmeasured: boolean | undefined) => unmeasured || typeof size !== "number" ? null : Math.max(0, Math.round(size));
function howOf(read: ScRead): SessionHow {
  if (read.kind === "explore") return "search";
  if (read.kind === "skill") return "skill";
  if (read.kind === "web") return "web";
  if (read.kind === "mcp") return "tool";
  return "read";
}
// A path that a shell command named with a variable ($f, ${DIR}/x): the real file is not known.
// A read of a shell command with no path at all is shown the same way.
const variable = (path: string | undefined) => !path || /\$(?:\{|[A-Za-z_])/.test(path);
// show-context gives a shell read whose file it could not tell the name of the read (its description) as its path.
const unnamed = (read: ScRead, file: ScFile) => variable(file.path) || (file.path === read.name && !isAbsolute(file.path!) && !file.path!.startsWith("~") && /\s/.test(file.path!));
// A one line form of a text, cut at max characters on a word.
function shortened(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max), space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, "")}...`;
}
// The sources of one read. A read of files has one row for each file. A search has one row with its words and its
// command. A file that a shell command named with a variable is shown as that command, not as a path.
function sourcesOf(read: ScRead, root: string, known: Set<string>, commands: Map<string, string>): SessionSource[] {
  const how = howOf(read);
  if (how === "read" && read.files?.length) return read.files.map((file) => {
    const path = file.path || file.name || read.name || "file";
    const named = read.items?.length ? `${read.items.slice(0, 3).join(", ")}${read.items.length > 3 ? `, and ${read.items.length - 3} more` : ""}` : "";
    const tokens = tokensOf(file.size, file.unmeasured ?? read.unmeasured);
    if (path === "other output") return { label: "Other output of the command", path: false, detail: null, how, tokens, context: false };
    // One command printed several files with one size: show-context names it "3 files", or "2 files in <folder>" with
    // the folder as its path. The page names the files, and the folder when it is known.
    if (/^\d+ files?(?: in |$)/.test(file.name ?? path)) {
      const folder = / in /.test(file.name ?? "") && path !== file.name ? `in ${shown(path, root)}` : null;
      return { label: named || "Several files of one command", path: !!named, detail: folder, how, tokens, context: false };
    }
    if (unnamed(read, file)) {
      const command = read.toolUseIds?.map((id) => commands.get(id)).find(Boolean);
      const words = (read.name ?? "").trim();
      // show-context names a read with no description by the start of its command.
      const described = words && !(command && command.replace(/\s+/g, " ").startsWith(words.replace(/\s+/g, " ")));
      return { label: described ? words : "A shell command that printed a file", path: false, detail: command ? shortened(command, 160) : null, how, tokens, context: false };
    }
    const label = shown(path, root);
    return { label, path: true, detail: null, how, tokens, context: local(label) && known.has(label) };
  });
  const name = (read.name || "").trim(), location = (read.location || "").trim();
  // A listing of "." or a group named "2 files" says nothing. Its command does.
  const empty = !name || name === "." || /^\d+ files?$/.test(name);
  const label = empty ? location || "A search with no name" : name;
  const detail = how === "search" && location && location !== label ? location : how === "tool" ? location || null : null;
  return [{ label, path: false, detail, how, tokens: tokensOf(read.size, read.unmeasured), context: false }];
}
// A long text cut at max characters on a space, with its lines kept.
function clipped(text: string, max: number): string {
  const cut = text.slice(0, max), space = cut.search(/\s\S*$/);
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}...`;
}
// What came in as a message, and its text in plain words. Claude Code wraps some of it in tags: a finished background
// task, a command that the person ran with !, its output, and pasted text.
const tagged = (text: string, tag: string) => new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(text)?.[1]?.trim() ?? "";
function kindOf(raw: string): { kind: SessionKind; text: string } {
  if (raw.startsWith("<task-notification>")) {
    const summary = tagged(raw, "summary");
    return { kind: "task", text: summary ? `A background task finished: ${summary.replace(/[.\s]+$/, "")}.` : "A background task finished." };
  }
  if (raw.startsWith("<bash-input>")) return { kind: "command", text: tagged(raw, "bash-input") };
  if (raw.startsWith("<bash-stdout>") || raw.startsWith("<bash-stderr>")) {
    const out = [tagged(raw, "bash-stdout"), tagged(raw, "bash-stderr")].filter(Boolean).join("\n");
    return { kind: "output", text: out };
  }
  // Pasted text keeps its words, without the tags.
  return { kind: "message", text: raw.replace(/<\/?pasted[_-]?(?:content|text)?(?:\s[^>]*)?>/gi, "").trim() };
}

// listed: the session is in the report, so the numbers of the report can be its numbers. hooked: the report says that
// the start hook of the handbook gave this session its start page.
function build(model: ScModel, root: string, title: string | null, handbook: boolean, listed: boolean, hookLoaded = false): Omit<SessionView, "project" | "handbook" | "id" | "open" | "report" | "analysis" | "limit"> {
  const times = model.times ?? {};
  const items = model.conversation.filter((item) => item.type === "message" && item.role === "user" && typeof item.text === "string");
  // A compaction between two messages marks the next one.
  const compactTurns = new Set(model.conversation.filter((item) => item.type === "compact").map((item) => (item.turnIndex ?? -1) + 1));
  let person = 0;
  const turns: SessionTurn[] = items.map((item, index) => {
    const { kind, text } = kindOf((item.text ?? "").trim());
    const n = kind === "message" ? ++person : null;
    return { n, kind, text: text.length > TEXT ? clipped(text, TEXT) : text, cut: text.length > TEXT, at: times[item.recordIndex ?? -1] ?? null, tokens: 0, unmeasured: 0, reads: [], compacted: compactTurns.has(item.turnIndex ?? index) };
  });
  const turnAt = new Map(items.map((item, index) => [item.turnIndex ?? index, index]));
  if (!turns.length && model.reads.length) turns.push({ n: null, kind: "message", text: "", cut: false, at: model.first ?? null, tokens: 0, unmeasured: 0, reads: [], compacted: false });
  const files = contextFiles(root);
  const commands = new Map(Object.entries(model.commands ?? {}));
  const heavy = new Map<string, SessionHeavy>();
  let reads = 0;
  for (const read of model.reads) {
    // A read before the first message counts with the first message.
    const turn = turns[turnAt.get(read.turnIndex ?? 0) ?? 0];
    for (const row of sourcesOf(read, root, files, commands)) {
      reads += 1;
      if (!turn) continue;
      turn.reads.push(row);
      if (row.tokens == null) { turn.unmeasured += 1; continue; }
      turn.tokens += row.tokens;
      const key = `${row.how}\0${row.label}\0${row.detail ?? ""}`, before = heavy.get(key);
      if (before) { before.tokens += row.tokens; before.times += 1; }
      else heavy.set(key, { label: row.label, path: row.path, detail: row.detail, how: row.how, tokens: row.tokens, times: 1, context: row.context });
    }
  }
  // The detail of a part when it is a short count ("4 files", "53 skills"). The hooks and the other part have a long one.
  // A start file that the report knows gets the number of the report beside it. The start page of a gcontext handbook
  // loads through a hook: the Hooks part names it, with the number of the report.
  const started = listed ? reportStartOf(root) : [], byPath = new Map(started.map((item) => [item.path, item.tokens]));
  // The start page of the handbook counts as loaded only in a session whose own start load in the report holds it: a
  // session from before the handbook, or one where the hook did not run, did not get it.
  const hooked = hookLoaded ? started.filter((item) => item.hook) : [];
  const load = (model.startLoad?.parts ?? []).map((part): SessionLoad => {
    const files = (part.items ?? []).map((item) => { const path = startPath(item.name ?? "", root), project = !!path && local(path); return { path, tokens: tokensOf(item.size, item.unmeasured), project, report: project ? byPath.get(path) ?? null : null }; });
    const hooks = part.key === "hooks" && (hooked.length > 0 || (handbook && !listed));
    if (hooks) for (const item of hooked) if (!files.some((file) => file.path === item.path)) files.push({ path: item.path, tokens: null, project: true, report: item.tokens });
    return {
      key: part.key ?? "", name: part.name ?? "", detail: hooks ? "Holds the start page of your handbook" : part.detail && part.detail.length <= 48 && part.key !== "hooks" && part.key !== "other" ? part.detail : null,
      tokens: tokensOf(part.size, part.unmeasured), files,
    };
  }).filter((part) => part.name);
  const own = load.flatMap((part) => part.files).filter((file) => file.project && file.tokens != null);
  // The number of the report is the number of this session only when each start file of the report loaded in it.
  const loaded = new Set(load.flatMap((part) => part.files).map((file) => file.path));
  const same = started.length > 0 && started.every((item) => loaded.has(item.path));
  if (!same) for (const part of load) for (const file of part.files) file.report = null;
  const first = turns.find((turn) => turn.kind === "message" && turn.text)?.text;
  return {
    title: title || sessionTitle(first) || "Session with no message",
    start: model.first ?? null, end: model.last ?? null,
    totals: {
      reads, readTokens: model.totalReadTokens ?? 0, startTokens: model.startLoadTokens ?? model.startLoad?.total ?? null,
      projectStart: own.length ? own.reduce((sum, file) => sum + file.tokens!, 0) : null, lastInput: model.latestInputTokens ?? null,
      reportStart: same ? { tokens: started.reduce((sum, item) => sum + item.tokens, 0), files: started.length } : null,
      messages: person, commands: turns.filter((turn) => turn.kind === "command").length, tasks: turns.filter((turn) => turn.kind === "task").length,
      compactions: model.compactions ?? 0, files: null,
    },
    load, turns,
    heaviest: [...heavy.values()].sort((a, b) => b.tokens - a.tokens).slice(0, HEAVIEST),
  };
}

// ---------- the action ----------

// The view of a transcript is kept while the file does not change (its time and its size), so the poll of an open
// session is cheap, and a transcript that grew is read again. A request for a file that a read already reads shares
// that read. One worker runs at a time in the whole viewer, and at most LIMITS.queue reads wait for it: a read of
// 200 MB takes seconds and much memory, so more at once could stop the viewer. A read past the queue gets a clear sentence.
const kept = new Map<string, { stamp: string; view: ReturnType<typeof build> }>(), KEPT = 12;
const running = new Map<string, Promise<ReturnType<typeof build>>>();
const waiting: Array<() => void> = [];
let busy = false;
// The proof reads how many reads wait and run.
export const readsNow = () => ({ running: busy ? 1 : 0, waiting: waiting.length });
async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (busy) {
    if (waiting.length >= LIMITS.queue) throw new Refused("tool-failed", "The viewer reads other sessions now. Try again in a moment.");
    await new Promise<void>((done) => waiting.push(done));
  } else busy = true;
  // The turn goes straight to the next read in the queue, so no new read can start between them.
  try { return await work(); } finally { const next = waiting.shift(); if (next) next(); else busy = false; }
}
const Request = HealthRequest.extend({ session: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/) });
const count = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
const mb = (bytes: number) => count(bytes / 1024 / 1024);

async function viewOf(body: unknown): Promise<SessionView> {
  const request = Request.safeParse(body);
  if (!request.success) throw new Refused("not-ours", "This is not the id of a session.");
  let where: ReturnType<typeof rootOf>;
  try { where = rootOf(request.data); } catch (error) { throw new Refused("not-ours", error instanceof Error ? error.message : String(error)); }
  const { root, handbook } = where, id = request.data.session;
  const { file, listed } = transcriptOf(root, id);
  // The question of the estimate runs beside the read of the saved chat.
  const marked = sessionMark(root, id);
  let stamp: string, size: number;
  try { const info = statSync(file); stamp = `${info.mtimeMs}:${info.size}`; size = info.size; } catch { throw new Refused("no-transcript", GONE); }
  if (size > LIMITS.bytes) throw new Refused("too-large", `The saved chat of this session is ${mb(size)} MB. This page reads saved chats up to ${mb(LIMITS.bytes)} MB.`);
  // A new report can list the session: the kept view counts with it.
  stamp += listed ? ":listed" : "";
  let built = kept.get(file)?.stamp === stamp ? kept.get(file)!.view : undefined;
  if (!built) {
    const key = file;
    let pending = running.get(key);
    if (!pending) {
      // The title of the report, else the first message of the person in the report, by the rule of the Dashboard row. A
      // session that the report does not have takes the title of the head of its saved chat, as its row does.
      const title = listed ? listed.title || sessionTitle(listed.messages?.find((item) => item.kind === "user" && item.text?.trim())?.text) : titleIn(root, id);
      pending = inTurn(async () => build(await parsed(file, id), root, title ?? null, handbook !== null, !!listed, !!listed?.startLoad?.some((item) => item?.type === "gcontext hook")));
      running.set(key, pending);
      pending.then((view) => { kept.delete(file); kept.set(file, { stamp, view }); if (kept.size > KEPT) kept.delete(kept.keys().next().value!); }, () => { /* the caller gets the error */ })
        .finally(() => running.delete(key));
    }
    built = await pending;
  }
  const files = listed?.totals && typeof listed.totals.readTokens === "number" ? { reads: listed.totals.reads ?? 0, tokens: listed.totals.readTokens } : null;
  const project = handbook && registered(root);
  return { project: projectKey(root), handbook, id, handbookResults: project ? handbookResults(project, id) : [], related: await sessionProblems(root, id), open: openNow(root).some((item) => item.id === id), report: inReportOf(root, id, !!listed, built.start), analysis: await marked, limit: limitFor(root), ...built, totals: { ...built.totals, files } };
}
// Where a session stands in the report (SessionInReport): the analysis of each session in the report, and the time of
// the report (its summary, else the time of the file).
function inReportOf(root: string, id: string, listed: boolean, start: string | null): SessionInReport {
  const data = dataRoot();
  if (!data) return "no-report";
  const dir = join(data, projectKey(root)), report = reportOf(dir);
  if (!report) return "no-report";
  if (listed) {
    const ok = (report.intents?.sessions ?? []).some((item) => item.sessionId === id && item.status === "ok");
    return !ok ? "not-analyzed" : report.health?.v1?.shown === "score" ? "score" : "analyzed";
  }
  let at = Date.parse(json<{ at?: string }>(join(dir, "summary.json"))?.at ?? "");
  if (!Number.isFinite(at)) { try { at = statSync(join(dir, "report.json")).mtimeMs; } catch { at = NaN; } }
  const began = start ? Date.parse(start) : NaN;
  return Number.isFinite(at) && Number.isFinite(began) && began > at ? "newer" : "not-in-report";
}
// The answer of the action: the view, or { error, code }. An error is an answer, so the route sends its code too.
export async function sessionView(body: unknown): Promise<SessionView | SessionFailure> {
  try { return await viewOf(body); }
  catch (error) {
    if (error instanceof Refused) return { error: error.message, code: error.code };
    return { error: `This session could not be read: ${error instanceof Error ? error.message : String(error)}`, code: "tool-failed" };
  }
}
