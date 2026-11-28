import { basename } from "node:path";
import type { AdapterInput } from "../../gateway/contracts/connection.js";

// The free work signals of one Claude Code session ("Free work
// signals"). Pure: it reads the records that the reader already holds, so the span of the record is the span of the
// session (a claude-code/2 record holds only the lines of its session). No file read, no model call, and no command
// runs: the detector reads the structured tool events only (tool_use blocks with their input fields, and tool_result
// blocks with is_error). It never reads message text as a command. A sidechain line, a compaction summary
// (isCompactSummary), and a line or a tool event seen before (same uuid, same tool_use id) count once or not at all.
// The version names the detector. A change to the categories or to the rules gives a new version.
export const SIGNALS_DETECTOR = "claude-code-signals/1";

// The general tool categories. They are the documented tool names of Claude Code, and general command words, not the
// paths or the names of one project:
//   edit:      Edit, MultiEdit, Write, NotebookEdit. The file is input.file_path (input.notebook_path for a notebook).
//   shell:     Bash. The command is input.command. Commits and pushes are git commands of it.
//   web search: WebSearch, or an MCP tool whose name says web_search or search_web.
//   page fetch: WebFetch, or an MCP tool whose name says fetch, scrape, or browse. Counted apart from web searches.
//   subagent:  Agent, Task.
//   data query: an MCP tool whose name says query, sql, or execute_sql, or a shell command whose program is a database
//              client (psql, mysql, sqlite3, duckdb, bq, mongosh, clickhouse-client, redis-cli).
// A decision file is an edited path with a folder named decision or decisions, or a file name with "decision" in it.
// Any other edited .md file is a general document, counted apart.
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);
const SHELL_TOOLS = new Set(["Bash"]);
const SEARCH_TOOLS = new Set(["WebSearch"]);
const FETCH_TOOLS = new Set(["WebFetch"]);
const SUBAGENT_TOOLS = new Set(["Agent", "Task"]);
const MCP_SEARCH = /(^|_)(web_search|search_web)(_|$)/i;
const MCP_FETCH = /(^|_)(fetch|scrape|browse)(_|$)/i;
const MCP_QUERY = /(^|_)(query|sql|execute_sql|run_query)(_|$)/i;
const DATA_CLIENTS = new Set(["psql", "mysql", "sqlite3", "duckdb", "bq", "mongosh", "clickhouse-client", "redis-cli"]);
const DECISION_FOLDER = /^decisions?$/i;

// One count of operations. attempts: every event. succeeded: the result returned with no error. failed: the result
// returned an error. unknown: no result in the span, so the status is not known.
export type SignalCount = { attempts: number; succeeded: number; failed: number; unknown: number };
// A count of files: the distinct paths of the edit events, and the paths with at least one edit that succeeded.
export type FileCount = { attempts: number; succeeded: number; paths: string[]; confirmed: string[] };
export type WorkSignals = {
  available: true; detector: string; revision: string;
  // Elapsed time between the first and the last timestamp of the session, not active work time. null: no two times.
  minutes: number | null;
  decisionFiles: FileCount; docFiles: FileCount;
  commits: SignalCount; pushes: SignalCount; dataQueries: SignalCount; webSearches: SignalCount; pageFetches: SignalCount; subagents: SignalCount;
  // The matched commands and tool names, as evidence. At most 20 of each, in session order.
  evidence: { commits: string[]; pushes: string[]; dataQueries: string[]; webSearches: string[]; pageFetches: string[]; subagents: string[] };
};
// An adapter that cannot supply the signals. The viewer shows them as unavailable, never as zero.
export type NoSignals = { available: false; detector: string; reason: string };
export type SessionSignals = WorkSignals | NoSignals;

const object = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const count = (): SignalCount => ({ attempts: 0, succeeded: 0, failed: 0, unknown: 0 });
const EVIDENCE = 20;

// The programs of a shell command: the first word of each part between &&, ||, ;, and |, after any NAME=value words.
// The command is read as data. Nothing runs.
function programs(command: string): string[] {
  return command.split(/&&|\|\||;|\||\n/).flatMap((part) => {
    const words = part.trim().split(/\s+/).filter((word) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(word));
    return words[0] ? [basename(words[0])] : [];
  });
}
// A git subcommand of a shell command: git, then options (-C <dir>, -c <key=value>, --flag), then the subcommand.
function gitCommand(command: string, sub: string): boolean {
  return command.split(/&&|\|\||;|\||\n/).some((part) => new RegExp(`(^|\\s)git(\\s+(-C|-c)\\s+\\S+|\\s+--?[A-Za-z][\\w-]*(=\\S+)?)*\\s+${sub}(\\s|$)`).test(part.trim()));
}
const decisionPath = (path: string) => path.split("/").slice(0, -1).some((part) => DECISION_FOLDER.test(part)) || /decision/i.test(basename(path));

// The signals of one record. revision: the revision of the source bytes that the caller read (the raw revision of the
// reader), so a saved count names what it counted.
export function claudeSignals(input: AdapterInput, revision: string): WorkSignals {
  const seenLines = new Set<string>();
  const uses = new Map<string, { name: string; input: Record<string, unknown> }>();
  const results = new Map<string, boolean>();
  let first: number | null = null;
  let last: number | null = null;
  for (const record of input.records) {
    const line = object(record.value);
    if (line.isSidechain === true || line.isCompactSummary === true) continue;
    if (typeof line.uuid === "string") { if (seenLines.has(line.uuid)) continue; seenLines.add(line.uuid); }
    const at = typeof line.timestamp === "string" ? Date.parse(line.timestamp) : NaN;
    if (Number.isFinite(at)) { first = first === null ? at : Math.min(first, at); last = last === null ? at : Math.max(last, at); }
    if (line.type !== "user" && line.type !== "assistant") continue;
    const content = object(line.message).content;
    if (!Array.isArray(content)) continue;
    for (const block of content.map(object)) {
      if (block.type === "tool_use" && typeof block.id === "string" && typeof block.name === "string" && !uses.has(block.id)) uses.set(block.id, { name: block.name, input: object(block.input) });
      if (block.type === "tool_result" && typeof block.tool_use_id === "string" && !results.has(block.tool_use_id)) results.set(block.tool_use_id, block.is_error === true);
    }
  }
  const signals: WorkSignals = {
    available: true, detector: SIGNALS_DETECTOR, revision,
    minutes: first !== null && last !== null && last > first ? Math.round((last - first) / 60_000) : first !== null ? 0 : null,
    decisionFiles: { attempts: 0, succeeded: 0, paths: [], confirmed: [] }, docFiles: { attempts: 0, succeeded: 0, paths: [], confirmed: [] },
    commits: count(), pushes: count(), dataQueries: count(), webSearches: count(), pageFetches: count(), subagents: count(),
    evidence: { commits: [], pushes: [], dataQueries: [], webSearches: [], pageFetches: [], subagents: [] },
  };
  const tally = (key: "commits" | "pushes" | "dataQueries" | "webSearches" | "pageFetches" | "subagents", id: string, evidence: string) => {
    const target = signals[key];
    target.attempts += 1;
    const failed = results.get(id);
    if (failed === undefined) target.unknown += 1; else if (failed) target.failed += 1; else target.succeeded += 1;
    if (signals.evidence[key].length < EVIDENCE) signals.evidence[key].push(evidence.slice(0, 200));
  };
  const file = (target: FileCount, id: string, path: string) => {
    target.attempts += 1;
    if (!target.paths.includes(path)) target.paths.push(path);
    if (results.get(id) === false) { target.succeeded += 1; if (!target.confirmed.includes(path)) target.confirmed.push(path); }
  };
  for (const [id, use] of uses) {
    const mcp = use.name.startsWith("mcp__") ? use.name.split("__").at(-1) ?? "" : "";
    if (EDIT_TOOLS.has(use.name)) {
      const path = typeof use.input.file_path === "string" ? use.input.file_path : typeof use.input.notebook_path === "string" ? use.input.notebook_path : "";
      if (!path) continue;
      if (decisionPath(path)) file(signals.decisionFiles, id, path);
      else if (path.endsWith(".md")) file(signals.docFiles, id, path);
    } else if (SHELL_TOOLS.has(use.name)) {
      const command = typeof use.input.command === "string" ? use.input.command : "";
      if (!command) continue;
      if (gitCommand(command, "commit")) tally("commits", id, command);
      if (gitCommand(command, "push")) tally("pushes", id, command);
      if (programs(command).some((program) => DATA_CLIENTS.has(program))) tally("dataQueries", id, command);
    } else if (SEARCH_TOOLS.has(use.name) || (mcp && MCP_SEARCH.test(mcp))) {
      tally("webSearches", id, typeof use.input.query === "string" ? `${use.name}: ${use.input.query}` : use.name);
    } else if (FETCH_TOOLS.has(use.name) || (mcp && MCP_FETCH.test(mcp))) {
      tally("pageFetches", id, typeof use.input.url === "string" ? `${use.name}: ${use.input.url}` : use.name);
    } else if (SUBAGENT_TOOLS.has(use.name)) {
      tally("subagents", id, typeof use.input.description === "string" ? `${use.name}: ${use.input.description}` : use.name);
    } else if (mcp && MCP_QUERY.test(mcp)) {
      tally("dataQueries", id, use.name);
    }
  }
  return signals;
}
