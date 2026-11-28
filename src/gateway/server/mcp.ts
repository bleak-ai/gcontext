// POST /mcp/<name> and POST /mcp/<name>/<agent>: the MCP door of one handbook, with the official MCP SDK in its
// stateless form: each request gets its own server and transport. Three tools read: list a folder, read a file, search.
// The handbook folder is the limit: insideHandbook refuses "..", an absolute path, a hidden file, a link that leads
// out, and the exclude paths of settings.json. A read through the door counts for the read status through the
// PostToolUse hook of the read tool (native.ts). No model call.
// A fourth tool, report, only for an agent whose client declares doorSend (src/gateway/agents/clients.ts), that
// sends, of a handbook that takes text. It goes through the text
// send of the conventions (keepText of text.ts): the same limits, the same session in Sessions, and the same log of a
// send. It writes no file of the handbook: a person still accepts each proposal. The log counts it as a send, not a read.
// Four tools write, for direct changes (src/gateway/edit/changes.ts):
// write (a whole file), edit (replace an exact text), move (a file or a folder), and remove (a file or a folder). They
// are always in the tool list, as Claude Code and claude.ai keep the list of a server until a reconnect, and each one
// refuses unless the address names an agent with the switch Change files on (changeRefusal). They take the same limits
// as the read tools, and also refuse a link on the way, a folder that holds a hidden, excluded, or linked entry, and a
// change that changes or removes a line that protect of settings.json names. A move keeps every line, so it may take a
// protected line to a new path. Each change gets a record with the files before and after, for its Undo.
// With the agent in the address, the agent must be registered (routes.ts). An agent with its Read off
// still gets the door, so its client does not show a failed
// server, but tools/list has no read or write tool and the door gives no instructions: only report, when the agent
// sends through it. A direct call of another tool answers the tool error of mcp-read-off.md. Each request with a tools/call of an agent that reads is a read in the log of what the server saw (src/gateway/agents/seen.ts). One exception: the read tool of a Claude
// Code agent of gcontext connect. Its PostToolUse hook logs that read already (clients/claude-code/server.ts), so the door does not count it
// twice. /mcp/<name> logs nothing: its address names no agent.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync, type Dirent } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { within } from "../load/files.js";
import { promptFile } from "../prompt.js";
import { excluded, protector } from "../state/handbook.js";
import { changeRefusal, recordChange } from "../edit/changes.js";
import type { Settings } from "../state/settings.js";
import { doorSends } from "../agents/clients.js";
import { reads, sends, type Agent } from "../agents/presets.js";
import { agentOfProject, projectPath } from "../agents/projects.js";
import { markSeen } from "../agents/seen.js";
import { agentAt, body, HttpError } from "./http.js";
import { DOOR_SERVER, readAnswer } from "./read-answer.js";
import { rulesLines } from "./rules-lines.js";
import { keepText, takesNoText } from "./text.js";

// The descriptions of the tools: the agent reads them.
const LIST = promptFile(new URL("mcp-list.md", import.meta.url));
const READ = promptFile(new URL("mcp-read.md", import.meta.url));
const SEARCH = promptFile(new URL("mcp-search.md", import.meta.url));
// The instructions of the door: the client puts them in the system prompt of each session, so an agent with only the
// door (claude.ai, any MCP client) knows which handbook the tools open and when to use them.
const INSTRUCTIONS = promptFile(new URL("mcp-instructions.md", import.meta.url));
// The description of report: the frame, and the rules of the handbook in it (the purpose, the keep and drop lines),
// or the text for a handbook with no keep or drop line.
const REPORT = promptFile(new URL("mcp-report.md", import.meta.url));
const REPORT_RULES = promptFile(new URL("mcp-report-rules.md", import.meta.url));
const REPORT_NO_RULES = promptFile(new URL("mcp-report-no-rules.md", import.meta.url));
// The answer of each tool of the door by project for a folder with no agent.
const NO_PROJECT = promptFile(new URL("mcp-no-project.md", import.meta.url));
// The answer of each tool but report for an agent with its Read off.
const READ_OFF = promptFile(new URL("mcp-read-off.md", import.meta.url));
// The descriptions of the write tools of direct changes.
const WRITE = promptFile(new URL("mcp-write.md", import.meta.url));
const EDIT = promptFile(new URL("mcp-edit.md", import.meta.url));
const MOVE = promptFile(new URL("mcp-move.md", import.meta.url));
const REMOVE = promptFile(new URL("mcp-remove.md", import.meta.url));
const VERSION = (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;

const MAX_FILE = 2_000_000, MAX_LINES = 2000, MAX_TEXT = 100_000, MAX_MATCHES = 50, MAX_FILES = 10_000;

// protect: the protect rules of settings.json, for the write tools. A door with none protects no line. agent: the agent
// of the address, for the write tools. A door with none changes no file.
export type Door = { root: string; exclude: string[]; protect?: string[]; agent?: string };
type Found = { real: string; path: string } | { refused: string };

const refuse = (text: string) => ({ content: [{ type: "text" as const, text }], isError: true });
const answer = (text: string) => ({ content: [{ type: "text" as const, text }] });
const hidden = (path: string) => path.split("/").some((part) => part.startsWith("."));
const excludedPath = (door: Door, path: string, folder: boolean) => {
  const parts = path.split("/");
  // An excluded folder also excludes everything under it.
  return parts.some((_, i) => excluded(door, parts.slice(0, i + 1).join("/"), i < parts.length - 1 || folder));
};
const excludedWritePath = (door: Door, path: string, folder: boolean) => excludedPath({ ...door, exclude: door.exclude.map((rule) => rule.toLowerCase()) }, path.toLowerCase(), folder);

// The real path of a path of the handbook, or the reason of a refusal.
export function insideHandbook(door: Door, path: string, kind: "file" | "folder"): Found {
  if (path.includes("\0")) return { refused: "The path is not valid." };
  if (isAbsolute(path) || path.startsWith("~")) return { refused: `Give a path inside the handbook, such as product/index.md, not ${path}.` };
  const parts = path.split("/").filter((part) => part && part !== ".");
  if (parts.includes("..")) return { refused: "A path with .. is refused. Give a path inside the handbook." };
  const wanted = parts.join("/");
  if (hidden(wanted)) return { refused: "A hidden file or folder is not part of the handbook." };
  let real: string;
  try { real = realpathSync(join(door.root, wanted)); } catch { return { refused: `${wanted || "The root"} is not in the handbook.` }; }
  if (!within(door.root, real)) return { refused: `${wanted} leads out of the handbook.` };
  const actual = relative(door.root, real).split(sep).join("/");
  const isFolder = statSync(real).isDirectory();
  if (actual && (hidden(actual) || excludedPath(door, wanted, isFolder) || excludedPath(door, actual, isFolder))) return { refused: `${wanted} is excluded by the settings of the handbook.` };
  if (kind === "folder" && !isFolder) return { refused: `${wanted} is a file. Use read.` };
  if (kind === "file" && !statSync(real).isFile()) return { refused: `${wanted || "The root"} is a folder. Use list.` };
  return { real, path: actual };
}

// The entries of a folder that the door shows: no hidden entry, no excluded entry, and no link.
function entries(door: Door, folder: string, path: string): Dirent[] {
  return readdirSync(folder, { withFileTypes: true }).filter((entry) => {
    const child = path ? `${path}/${entry.name}` : entry.name;
    return !entry.name.startsWith(".") && !entry.isSymbolicLink() && (entry.isDirectory() || entry.isFile()) && !excludedPath(door, child, entry.isDirectory());
  });
}

function list(door: Door, folder: string) {
  const found = insideHandbook(door, folder, "folder");
  if ("refused" in found) return refuse(found.refused);
  const items = entries(door, found.real, found.path);
  const guide = items.filter((entry) => entry.isFile() && entry.name === "index.md").map((entry) => entry.name);
  const folders = items.filter((entry) => entry.isDirectory()).map((entry) => `${entry.name}/`).sort();
  const files = items.filter((entry) => entry.isFile() && entry.name !== "index.md").map((entry) => entry.name).sort();
  const lines = [...guide, ...folders, ...files];
  return answer(`${found.path || "The root of the handbook"}:\n${lines.length ? lines.join("\n") : "(empty)"}`);
}

export function text(real: string): string | undefined {
  if (lstatSync(real).size > MAX_FILE) return undefined;
  try { return new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(real)); } catch { return undefined; }
}

function read(door: Door, path: string, offset = 1, limit = MAX_LINES) {
  const found = insideHandbook(door, path, "file");
  if ("refused" in found) return refuse(found.refused);
  const content = text(found.real);
  if (content === undefined) return refuse(`${found.path} is not a text file of up to 2 MB.`);
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (!lines.length) return answer(`${found.path}: empty file`);
  if (offset > lines.length) return refuse(`${found.path} has ${lines.length} lines. Give an offset from 1 to ${lines.length}.`);
  const selected: string[] = [];
  let size = 0;
  for (const line of lines.slice(offset - 1, offset - 1 + Math.min(limit, MAX_LINES))) {
    if (selected.length && size + line.length + 1 > MAX_TEXT) break;
    selected.push(line);
    size += line.length + 1;
  }
  return answer(readAnswer(found.path, offset, offset + selected.length - 1, lines.length, selected.join("\n")));
}

// The text files of the handbook that the door shows, as paths.
export function files(door: Door, folder = door.root, path = ""): string[] {
  return entries(door, folder, path).flatMap((entry) => {
    const child = path ? `${path}/${entry.name}` : entry.name;
    return entry.isDirectory() ? files(door, join(folder, entry.name), child) : [child];
  }).slice(0, MAX_FILES);
}

function search(door: Door, words: string) {
  const terms = words.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return refuse("Give one or more words.");
  const matches: string[] = [];
  let more = 0;
  for (const path of files(door).sort()) {
    const content = text(join(door.root, path));
    if (content === undefined) continue;
    content.replace(/\r\n/g, "\n").split("\n").forEach((line, index) => {
      if (!terms.every((term) => line.toLowerCase().includes(term))) return;
      if (matches.length < MAX_MATCHES) matches.push(`${path}:${index + 1}: ${line.trim().slice(0, 200)}`);
      else more += 1;
    });
  }
  if (!matches.length) return answer(`No match for ${words}.`);
  return answer([...matches, ...(more ? [`${more} more matches. Use more words.`] : [])].join("\n"));
}

// ---------- the write tools of direct changes ----------

type Target = { real: string; path: string; kind: "file" | "folder" | "none" } | { refused: string };

// A path that a write tool changes, makes, moves, or removes: the same limits as a read, and no link on the way. kind
// says what is at the path now. gcontext remember uses it too (src/gateway/edit/remember.ts): who names the writer.
export function changeTarget(door: Door, path: string, folder = false, who = "The door", existingFolder = false): Target {
  if (path.includes("\0")) return { refused: "The path is not valid." };
  if (isAbsolute(path) || path.startsWith("~")) return { refused: `Give a path inside the handbook, such as product/index.md, not ${path}.` };
  const parts = path.split("/").filter((part) => part && part !== ".");
  if (parts.includes("..")) return { refused: "A path with .. is refused. Give a path inside the handbook." };
  const wanted = parts.join("/");
  if (!wanted) return { refused: "Give a path inside the handbook, not the root." };
  if (hidden(wanted)) return { refused: "A hidden file or folder is not part of the handbook." };
  let at = door.root, kind: "file" | "folder" | "none" = "none";
  for (const [index, part] of parts.entries()) {
    at = join(at, part);
    let stat;
    try { stat = lstatSync(at); } catch { kind = "none"; break; }
    if (stat.isSymbolicLink()) return { refused: `${parts.slice(0, index + 1).join("/")} is a link. ${who} does not change a link or what is behind it.` };
    if (index < parts.length - 1 && !stat.isDirectory()) return { refused: `${parts.slice(0, index + 1).join("/")} is a file, not a folder.` };
    kind = stat.isDirectory() ? "folder" : stat.isFile() ? "file" : "none";
  }
  if (!wanted.endsWith(".md") && !(folder && kind === "none") && !(existingFolder && kind === "folder")) return { refused: `${wanted} is not a Markdown file.` };
  if (excludedWritePath(door, wanted, folder || kind === "folder")) return { refused: `${wanted} is excluded by the settings of the handbook.` };
  return { real: join(door.root, wanted), path: wanted, kind };
}

// The files under a folder, as paths of the handbook, or the reason of a refusal: a hidden, excluded, or linked entry.
function folderFiles(door: Door, real: string, path: string): string[] | { refused: string } {
  const out: string[] = [];
  for (const entry of readdirSync(real, { withFileTypes: true })) {
    const child = `${path}/${entry.name}`;
    if (entry.name.startsWith(".")) return { refused: `${path} holds the hidden entry ${child}. The door does not change it.` };
    if (entry.isSymbolicLink()) return { refused: `${path} holds the link ${child}. The door does not change a link.` };
    if (excludedWritePath(door, child, entry.isDirectory())) return { refused: `${path} holds ${child}, which the settings of the handbook exclude.` };
    if (entry.isDirectory()) {
      const inner = folderFiles(door, join(real, entry.name), child);
      if (!Array.isArray(inner)) return inner;
      out.push(...inner);
    } else if (entry.isFile()) out.push(child);
    else return { refused: `${child} is not a file or a folder.` };
  }
  return out;
}

// The first protected line of before that after does not keep, with the same text, as many times.
function lostLine(door: Door, before: string, after: string): string | undefined {
  if (!door.protect?.length) return undefined;
  const isProtected = protector({ protect: door.protect });
  const left = new Map<string, number>();
  for (const line of after.split("\n")) left.set(line, (left.get(line) ?? 0) + 1);
  for (const line of before.split("\n").filter(isProtected)) {
    const count = left.get(line) ?? 0;
    if (!count) return line;
    left.set(line, count - 1);
  }
  return undefined;
}
const protectedRefusal = (path: string, line: string) => `${path} has the protected line "${line.trim()}". The settings of the handbook protect it: it cannot change or go.`;

const lineCount = (value: string) => value.split("\n").length - (value.endsWith("\n") ? 1 : 0);
function writeText(real: string, value: string) {
  mkdirSync(dirname(real), { recursive: true });
  writeFileSync(`${real}.gcontext-write`, value);
  renameSync(`${real}.gcontext-write`, real);
}
// The folders that hold nothing after a move or a remove go, up to the root of the handbook.
function prune(door: Door, folder: string) {
  for (let at = folder; at.startsWith(`${door.root}${sep}`) && existsSync(at) && !readdirSync(at).length; at = dirname(at)) rmdirSync(at);
}

async function writeTool(name: string, door: Door, path: string, value: string) {
  const off = changeRefusal(name, door.agent);
  if (off) return refuse(off);
  const found = changeTarget(door, path);
  if ("refused" in found) return refuse(found.refused);
  if (found.kind === "folder") return refuse(`${found.path} is a folder. Give the path of a file.`);
  if (Buffer.byteLength(value) > MAX_FILE) return refuse("The text is longer than 2 MB.");
  const old = found.kind === "file" ? text(found.real) : undefined;
  if (found.kind === "file" && old === undefined) return refuse(`${found.path} is not a text file of up to 2 MB. The door does not change it.`);
  const lost = old === undefined ? undefined : lostLine(door, old, value);
  if (lost !== undefined) return refuse(protectedRefusal(found.path, lost));
  await recordChange(name, door.agent!, { kind: old === undefined ? "new" : "changed", path: found.path }, () => writeText(found.real, value));
  return answer(`${old === undefined ? "Made" : "Wrote"} ${found.path}: ${lineCount(value)} lines.`);
}

async function editTool(name: string, door: Door, path: string, before: string, after: string) {
  const off = changeRefusal(name, door.agent);
  if (off) return refuse(off);
  const found = changeTarget(door, path);
  if ("refused" in found) return refuse(found.refused);
  if (found.kind !== "file") return refuse(found.kind === "folder" ? `${found.path} is a folder. Give the path of a file.` : `${found.path} is not in the handbook. Use write for a new file.`);
  const old = text(found.real);
  if (old === undefined) return refuse(`${found.path} is not a text file of up to 2 MB. The door does not change it.`);
  if (!before) return refuse("Give the old text: the exact text in the file that the new text replaces.");
  const count = old.split(before).length - 1;
  if (!count) return refuse(`The old text is not in ${found.path}. Read the file and give its exact text.`);
  if (count > 1) return refuse(`The old text is in ${found.path} ${count} times. Give a longer text that is there one time only.`);
  const at = old.indexOf(before);
  const next = old.slice(0, at) + after + old.slice(at + before.length);
  const lost = lostLine(door, old, next);
  if (lost !== undefined) return refuse(protectedRefusal(found.path, lost));
  await recordChange(name, door.agent!, { kind: "changed", path: found.path }, () => writeText(found.real, next));
  return answer(`Changed ${found.path}: ${lineCount(next)} lines now.`);
}

async function moveTool(name: string, door: Door, from: string, to: string) {
  const off = changeRefusal(name, door.agent);
  if (off) return refuse(off);
  const source = changeTarget(door, from, false, "The door", true);
  if ("refused" in source) return refuse(source.refused);
  if (source.kind === "none") return refuse(`${source.path} is not in the handbook.`);
  const folder = source.kind === "folder";
  const destination = changeTarget(door, to, folder);
  if ("refused" in destination) return refuse(destination.refused);
  if (destination.kind !== "none") return refuse(`${destination.path} exists already. Give a new path, or remove it first.`);
  if (destination.path === source.path || destination.path.startsWith(`${source.path}/`)) return refuse(`${source.path} cannot move into itself.`);
  let files: string[] | undefined;
  if (folder) {
    const inner = folderFiles(door, source.real, source.path);
    if (!Array.isArray(inner)) return refuse(inner.refused);
    const blocked = inner.map((file) => `${destination.path}${file.slice(source.path.length)}`).find((file) => excludedPath(door, file, false));
    if (blocked) return refuse(`${blocked} is excluded by the settings of the handbook.`);
    files = inner;
  }
  await recordChange(name, door.agent!, { kind: "moved", from: source.path, to: destination.path, ...(files && { files }) }, () => {
    mkdirSync(dirname(destination.real), { recursive: true });
    renameSync(source.real, destination.real);
    prune(door, dirname(source.real));
  });
  return answer(`Moved ${source.path}${folder ? "/" : ""} to ${destination.path}${folder ? "/" : ""}.`);
}

async function removeTool(name: string, door: Door, path: string) {
  const off = changeRefusal(name, door.agent);
  if (off) return refuse(off);
  const found = changeTarget(door, path, false, "The door", true);
  if ("refused" in found) return refuse(found.refused);
  if (found.kind === "none") return refuse(`${found.path} is not in the handbook.`);
  const list = found.kind === "folder" ? folderFiles(door, found.real, found.path) : [found.path];
  if (!Array.isArray(list)) return refuse(list.refused);
  for (const file of list) {
    const old = text(join(door.root, file));
    const lost = old === undefined ? undefined : lostLine(door, old, "");
    if (lost !== undefined) return refuse(protectedRefusal(file, lost));
  }
  await recordChange(name, door.agent!, { kind: "removed", path: found.path, ...(found.kind === "folder" && { files: list }) }, () => {
    if (found.kind === "folder") rmSync(found.real, { recursive: true }); else unlinkSync(found.real);
    prune(door, dirname(found.real));
  });
  return answer(found.kind === "folder" ? `Removed ${found.path}/ with ${list.length} files.` : `Removed ${found.path}.`);
}

// The description of report for a handbook, filled from its rules.md as the report prompt of the chat app copy client.
export function reportDescription(name: string): string {
  const rules = rulesLines(name);
  const list = (lines: Array<{ id: string; text: string }>) => lines.length ? lines.map((line) => `- ${line.id}: ${line.text}`).join("\n") : "- (none)";
  const text = rules && (rules.keep.length || rules.drop.length)
    ? REPORT_RULES({ purpose: rules.purpose ? `Purpose: ${rules.purpose}` : rules.top, keep: list(rules.keep), drop: list(rules.drop) }).trim()
    : REPORT_NO_RULES({ name });
  return REPORT({ name, rules: text });
}

// One call of report: the text send of the conventions for the agent of the door. A refusal is a tool error with the
// words of POST /text.
async function report(name: string, settings: Settings, agent: Agent, value: { text: string; title?: string; id?: string; test?: boolean }) {
  try {
    const result = await keepText(name, settings, agent, value);
    if (result.body.state === "test") return answer(`Test passed: the report can be sent to the handbook ${name}. Nothing was written.`);
    if (result.body.state === "unchanged") return answer(`This report was sent already, as the session ${result.body.session}. Nothing changed.`);
    return answer(`Sent. The report is the session ${result.body.session} in Sessions of the handbook ${name}. A person reviews it there: nothing changes in the handbook before the person accepts a proposal.`);
  } catch (error) { return refuse(error instanceof Error ? error.message : String(error)); }
}

// The door of a handbook. sender: the handbook and the agent for the tool report, only when the door adds it.
function doorServer(name: string, door: Door, sender?: { settings: Settings; agent: Agent }): McpServer {
  const purpose = rulesLines(name)?.purpose;
  const server = new McpServer({ name: DOOR_SERVER, version: VERSION }, { instructions: INSTRUCTIONS({ name, purpose: purpose ? ` Its purpose: ${purpose}` : "" }).trim() });
  server.registerTool("list", { description: LIST({ name }), inputSchema: { folder: z.string().optional() }, annotations: { readOnlyHint: true } },
    async ({ folder }) => list(door, folder ?? ""));
  server.registerTool("read", { description: READ({ name }), annotations: { readOnlyHint: true },
    inputSchema: { path: z.string().min(1), offset: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(MAX_LINES).optional() } },
    async ({ path, offset, limit }) => read(door, path, offset, limit));
  server.registerTool("search", { description: SEARCH({ name }), inputSchema: { words: z.string().min(1) }, annotations: { readOnlyHint: true } },
    async ({ words }) => search(door, words));
  if (sender) {
    server.registerTool("report", { description: reportDescription(name), annotations: { readOnlyHint: false },
      inputSchema: { text: z.string(), title: z.string().optional(), id: z.string().optional(), test: z.boolean().optional() } },
      async (value) => report(name, sender.settings, sender.agent, value));
  }
  const writes = { readOnlyHint: false, destructiveHint: true, idempotentHint: false };
  server.registerTool("write", { description: WRITE({ name }), inputSchema: { path: z.string().min(1), text: z.string() }, annotations: writes },
    async ({ path, text: value }) => writeTool(name, door, path, value));
  server.registerTool("edit", { description: EDIT({ name }), inputSchema: { path: z.string().min(1), old: z.string(), new: z.string() }, annotations: writes },
    async ({ path, old, new: next }) => editTool(name, door, path, old, next));
  server.registerTool("move", { description: MOVE({ name }), inputSchema: { from: z.string().min(1), to: z.string().min(1) }, annotations: writes },
    async ({ from, to }) => moveTool(name, door, from, to));
  server.registerTool("remove", { description: REMOVE({ name }), inputSchema: { path: z.string().min(1) }, annotations: writes },
    async ({ path }) => removeTool(name, door, path));
  return server;
}

// The door of an agent with its Read off that still sends through report: report is its only tool, with no instructions.
function reportOnlyServer(name: string, sender: { settings: Settings; agent: Agent }): McpServer {
  const server = new McpServer({ name: DOOR_SERVER, version: VERSION });
  server.registerTool("report", { description: reportDescription(name), annotations: { readOnlyHint: false },
    inputSchema: { text: z.string(), title: z.string().optional(), id: z.string().optional(), test: z.boolean().optional() } },
    async (value) => report(name, sender.settings, sender.agent, value));
  return server;
}

// The door of a project folder with no agent (projectDoor): no tool in tools/list, so Claude sees no gcontext tool in
// a project that is not connected. A direct tools/call still gets the line of mcp-no-project.md as a tool error.
function noProjectServer(line: string): Server {
  const server = new Server({ name: DOOR_SERVER, version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [] }));
  server.setRequestHandler(CallToolRequestSchema, async () => refuse(line));
  return server;
}

const NOT_READS = new Set(["report", "write", "edit", "move", "remove"]);
// The tools/call requests of one JSON-RPC message or batch that the log counts as a read. An agent with a load preset
// (the session type Claude Code record) has a read hook that counts its read tool, so the door counts only its list and
// search. A call of report is a send: keepText logs it, and only when it passes. A call of a write tool is not
// a read.
function logsRead(message: unknown, agent: Agent): boolean {
  return (Array.isArray(message) ? message : [message]).some((item: { method?: unknown; params?: { name?: unknown } } | null) =>
    item?.method === "tools/call" && !NOT_READS.has(String(item.params?.name)) && !(agent.load && item.params?.name === "read"));
}

// true: the door of this agent has the tool report: its client declares doorSend, it sends, and the handbook takes text.
const hasReport = (settings: Settings, agent: Agent) => doorSends(agent.client) && sends(agent) && !takesNoText(settings);

export async function mcpRoute(req: IncomingMessage, res: ServerResponse, name: string, settings: Settings, agent?: Agent): Promise<void> {
  // The stateless door has no event stream and no session to end: GET and DELETE get 405, as the MCP spec allows.
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  let root: string;
  try { root = realpathSync(settings.handbook); } catch { throw new HttpError(404, `The handbook folder of ${name} does not exist on this server.`); }
  // The door with an agent reads the body here, to log a read, and gives it to the transport. A request that the
  // transport refuses is not logged.
  let message: unknown;
  if (agent) {
    try { message = JSON.parse((await body(req, MAX_FILE)).toString("utf8")); } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, "The body must be JSON-RPC."); }
  }
  const off = agent && !reads(agent) ? READ_OFF({}).trim() : undefined;
  const sender = agent && hasReport(settings, agent) ? { settings, agent } : undefined;
  // Read off: the door has no read tool and no write tool in tools/list, and no instructions, so Claude does not try the
  // handbook. An agent that still sends through report keeps only report. A direct tools/call of another tool gets the
  // line of mcp-read-off.md as a tool error.
  const server = off ? (sender ? reportOnlyServer(name, sender) : noProjectServer(off))
    : doorServer(name, { root, exclude: settings.exclude, protect: settings.protect, ...(agent && { agent: agent.id }) }, sender);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void transport.close(); void server.close(); });
  await server.connect(transport);
  if (!agent) { await transport.handleRequest(req, res); return; }
  await transport.handleRequest(req, res, message);
  if (res.statusCode < 400 && !off && logsRead(message, agent)) markSeen(name, agent.id, "read");
}

// POST /mcp/project: the door by project, for the MCP server of the Claude Code plugin.
// The plugin has one address for every project, so the header
// x-gcontext-project names the project folder (the plugin sends ${PWD}, the folder where Claude Code starts). The server
// finds the agent of that folder (agentOfProject: the agent whose project is the folder or contains it, the longest
// first), then answers as /mcp/<name>/<agent>: the same checks (the agent is registered; Read off gives the off answer), the same files (exclude, no link out),
// and the same log. A folder with no agent (or an empty header) gets a door with no tool in tools/list; a direct
// tools/call answers one line: connect the project on the Connection tab. GET gets 405, as on every door.
export const PROJECT_HEADER = "x-gcontext-project";
export async function projectDoor(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  const raw = req.headers[PROJECT_HEADER];
  // A header is bytes; Node reads them as latin1. The plugin sends the folder in UTF-8.
  const folder = projectPath(typeof raw === "string" ? Buffer.from(raw, "latin1").toString("utf8") : undefined);
  const found = folder ? agentOfProject(folder) : undefined;
  if (found) {
    const { settings, agent } = agentAt(found.name, found.agent.id, "any");
    await mcpRoute(req, res, found.name, settings, agent);
    return;
  }
  const server = (process.env.GCONTEXT_CONNECT_ADDRESS ?? "").trim().replace(/\/+$/, "") || `http://${req.headers.host ?? "127.0.0.1"}`;
  const door = noProjectServer(NO_PROJECT({ server }));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void transport.close(); void door.close(); });
  await door.connect(transport);
  await transport.handleRequest(req, res);
}
