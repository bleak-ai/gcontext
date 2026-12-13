// The server.ts of the client claude-code, "Claude Code" (client.json). POST /hooks/<name>/<agent>: one
// Claude Code hook of a connected agent, with the hook input as the request body, as the curl lines of gcontext connect
// (cli.ts) post it. The core runs the load code of the Claude Code reader with the load preset of the agent file
// (the tool claudeCodeLoad), and this file answers the JSON that Claude Code expects of the hook: the start text, the
// read record, the prompt, and the compaction. With ?status it answers the text of the status line. With the switch Read
// of the agent off, each hook gets {} and the status line an empty text. No model call.
// With ?copy=<version> it answers the files of the handbook copy, for
// the hook COPY of cli.ts. The body is not read as a hook input. The answer is JSON, always 200 for any agent of this client:
//   {"copy": "off"}                                the switch Handbook copy or the switch Read of the agent is off: the
//                                                  hook does nothing.
//   {"copy": "same", "version"}                    the version of the hook is the version now: no file.
//   {"copy": "files", "version", "files": [...]}   each file of tools.handbookFiles, {"path", "text"}.
// The version comes from the paths, the sizes, and the change times (tools.handbookVersion), so an unchanged handbook is
// not read. The public listener does not serve /hooks. When the switch is on, the start text adds the lines of
// prompts/copy-at-start.md.
// The log of what the server saw: the start hook is the start text, and the PostToolUse hook of the read tool of the
// door is a read. The status line, the prompt, and the compaction are not logged.
// The record of a session goes to POST /records/<name>/<agent> of the core, and the reads to the MCP door /mcp of the
// core. The core reaches this file only through clients/index.ts and the prefix /hooks of client.json.
// It uses only the tools of the contract (ClientTools) and its own files.
// The addresses of the plugin, with one part after /hooks:
//   POST /hooks/where    {"project", "machine"}: where the project goes. 200 {"name", "agent"}: the agent of this client
//                        whose project is the folder or contains it, the longest first. 404: no agent; the folder goes
//                        on the waiting list (waiting.ts), or it is ignored, and the answer has "ignored": true.
//   GET  /hooks/waiting  {"waiting": [...], "now"}: the waiting list for the Agents tab (the step with list in
//                        client.json), and the clock of the server, so the page splits the folders that asked after it
//                        opened from the older ones.
//   POST /hooks/ignore   {"project"}: Ignore on the Agents tab. A request with the Origin of another site gets 403.
// Connect is the register of the core, POST /agents/<name>, from the page.
// start (at the end of this file) is the part of this client in the Start box of a handbook of Start a handbook: the
// prompt for the agent (prompts/start.md) and the check of the plugin. While such a handbook has rules and no accepted
// capture, the start text is prompts/kickoff-at-start.md in place of prompts/index-at-start.md.
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ClientTools } from "../../src/gateway/agents/clients.js";
import { ignore, ignored, keepWaiting, waitingList, waitingSince } from "./waiting.js";

// The read tool of the MCP door, as Claude Code names it: the MCP server gcontext of the project (gcontext connect), and
// the MCP server gcontext of the plugin gcontext.
const DOOR_READ_TOOLS: readonly unknown[] = ["mcp__gcontext__read", "mcp__plugin_gcontext_gcontext__read"];
// The limit of the hook input, as for a local hook.
const LIMIT = 2_000_000;

// One prompt file of prompts/, read one time when this file loads. A blank is {{name}}. The rules are the rules of the
// prompt files of gcontext (src/gateway/prompt.ts), so the texts stay the same: the one line end at the end of the file
// is not part of the text; each blank is filled in one pass; a blank with no value throws, and so does a value with no
// blank.
const BLANK = /\{\{([A-Za-z0-9_-]+)\}\}/g;
function prompt(file: string): (values: Record<string, string>) => string {
  const text = readFileSync(new URL(`prompts/${file}`, import.meta.url), "utf8").replace(/\n$/, "");
  const blanks = new Set([...text.matchAll(BLANK)].map((match) => match[1]!));
  return (values) => {
    const missing = [...blanks].filter((blank) => !Object.hasOwn(values, blank));
    if (missing.length) throw new Error(`${file}: no value for ${missing.map((blank) => `{{${blank}}}`).join(", ")}.`);
    const extra = Object.keys(values).filter((key) => !blanks.has(key));
    if (extra.length) throw new Error(`${file} has no blank ${extra.map((blank) => `{{${blank}}}`).join(", ")}.`);
    return text.replace(BLANK, (_, blank: string) => values[blank]!);
  };
}

// The start text of each load preset of the core, by its name.
const INDEX_AT_START = prompt("index-at-start.md");
// The kickoff text: in place of the index while the handbook was
// made by Start a handbook, has rules, and has no content yet (tools.kickoffRules). After the first content
// (an accepted capture or a direct change) the index comes back. It is read only when a session starts.
const KICKOFF_AT_START = prompt("kickoff-at-start.md");
const startTexts = (tools: ClientTools, name: string) => ({
  "index-at-start": (values: Record<string, string>) => {
    const rules = tools.kickoffRules(name);
    return rules === undefined ? INDEX_AT_START(values) : KICKOFF_AT_START({ name: values.name ?? name, rules });
  },
});
// The lines that the start text adds when the switch Handbook copy of the agent is on.
const COPY_AT_START = prompt("copy-at-start.md");
// The prompt of the Start box, for the agent that sets up a handbook of Start a handbook (start below).
const START_PROMPT = prompt("start.md");

// The answer, as the core answers: no cache, and a text or JSON.
function answer(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8"): void {
  if (res.headersSent) { res.end(); return; }
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
const partsOf = (url: URL) => url.pathname.split("/").map((part) => { try { return decodeURIComponent(part); } catch { return "\0"; } });

// The JSON body of a plugin address: an object, up to 20 KB.
async function objectOf(req: IncomingMessage, tools: ClientTools): Promise<Record<string, unknown>> {
  let value: unknown;
  try { value = JSON.parse((await tools.readBody(req, 20_000)).toString("utf8")); }
  catch (error) { if (error instanceof Error && "status" in error) throw error; throw tools.error(400, "The body must be JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw tools.error(400, "The body must be a JSON object.");
  return value as Record<string, unknown>;
}
// A project folder: an absolute path, with no "/" at its end.
function folderOf(value: unknown, tools: ClientTools): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 4096 || value.includes("\0")) throw tools.error(400, "project must be the absolute path of a folder.");
  return value.length > 1 ? value.replace(/\/+$/, "") || "/" : value;
}
// The name of a machine as the page shows it: letters, digits, ".", "_", and "-", up to 64.
const machineOf = (value: unknown) => typeof value === "string" ? value.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64) : "";

async function pluginRoute(req: IncomingMessage, res: ServerResponse, tools: ClientTools, what: string): Promise<void> {
  if (what === "waiting") {
    if (req.method !== "GET") throw tools.error(405, "GET only.");
    answer(res, 200, { waiting: waitingList(tools), now: new Date().toISOString() });
    return;
  }
  if (req.method !== "POST") throw tools.error(405, "POST only.");
  if (what === "ignore") {
    if (!tools.sameOrigin(req)) throw tools.error(403, "Ignore the project from the gcontext page of this server.");
    const project = folderOf((await objectOf(req, tools)).project, tools);
    ignore(tools, project);
    answer(res, 200, { ignored: project });
    return;
  }
  const body = await objectOf(req, tools);
  const project = folderOf(body.project, tools);
  const found = tools.projectAgent(project);
  if (found) { answer(res, 200, found); return; }
  if (ignored(tools, project)) { answer(res, 404, { error: "This project is ignored.", ignored: true }); return; }
  keepWaiting(tools, project, machineOf(body.machine));
  answer(res, 404, { error: "This project is not connected to a handbook. Connect it on the Agents tab of a handbook." });
}

export async function route(req: IncomingMessage, res: ServerResponse, tools: ClientTools): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const [, , name = "", agent = "", ...rest] = partsOf(url);
  if (!rest.length && !agent && ["where", "waiting", "ignore"].includes(name)) return pluginRoute(req, res, tools, name);
  if (rest.length || !name || !agent) throw tools.error(404, "Unknown address.");
  if (url.searchParams.has("copy")) return copyRoute(req, res, tools, name, agent, url.searchParams.get("copy") ?? "");
  const status = url.searchParams.has("status");
  // The switch Read of the agent is off: every hook gets a
  // quiet nothing, so the session starts with no error and no handbook. The status line is empty. Nothing is logged.
  if (readOff(tools, name, agent)) {
    if (req.method !== "POST") throw tools.error(405, "POST only.");
    await tools.readBody(req, LIMIT);
    if (status) answer(res, 200, "", "text/plain; charset=utf-8"); else answer(res, 200, {});
    return;
  }
  const load = tools.claudeCodeLoad(name, agent, startTexts(tools, name));
  if (req.method !== "POST") throw tools.error(405, "POST only.");
  let input: unknown;
  try { input = JSON.parse((await tools.readBody(req, LIMIT)).toString("utf8")); }
  catch (error) { if (error instanceof Error && "status" in error) throw error; throw tools.error(400, "The hook input must be JSON."); }
  if (!input || typeof input !== "object" || Array.isArray(input)) throw tools.error(400, "The hook input must be an object.");
  const { hook_event_name: event, tool_name: tool } = input as { hook_event_name?: unknown; tool_name?: unknown };
  if (!status && event === "SessionStart") tools.seen(name, agent, "start");
  if (!status && event === "PostToolUse" && DOOR_READ_TOOLS.includes(tool)) tools.seen(name, agent, "read");
  try {
    const result = load(input as Record<string, unknown>, status);
    if (status) answer(res, 200, String(result), "text/plain; charset=utf-8");
    else answer(res, 200, withCopyLines(result, tools, name, agent));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`gcontext serve: the hook of ${name}/${agent}: ${message}\n`);
    // A failed status answers an error, so the status line keeps its last known text. A failed hook reports itself
    // to the user, as a local hook does, and never stops the session.
    if (status) throw tools.error(500, message);
    answer(res, 200, { systemMessage: `gcontext load: ${message}` });
  }
}

// true: the agent is registered and its switch Read is off. Any other refusal of the check for a read throws, with its
// words, as before the switch.
function readOff(tools: ClientTools, name: string, agent: string): boolean {
  try { tools.agent(name, agent, "read"); return false; }
  catch (error) {
    if ((error as { status?: unknown }).status === 403 && !tools.agent(name, agent, "any").reads) return true;
    throw error;
  }
}

// The start text with the lines of the copy, when the switch Handbook copy of the agent is on. Any other answer stays.
function withCopyLines(result: unknown, tools: ClientTools, name: string, agent: string): unknown {
  const output = (result as { hookSpecificOutput?: { hookEventName?: unknown; additionalContext?: unknown } } | undefined)?.hookSpecificOutput;
  if (output?.hookEventName !== "SessionStart" || typeof output.additionalContext !== "string") return result;
  if (!tools.agent(name, agent, "read").copy) return result;
  return { ...(result as object), hookSpecificOutput: { ...output, additionalContext: `${output.additionalContext}\n\n${COPY_AT_START({ name })}` } };
}

// POST /hooks/<name>/<agent>?copy=<version>: the files of the handbook copy. The version of the hook is letters and
// digits, or empty for a hook with no copy yet. The version is taken before the files, so a change during the read gives
// a new version at the next call.
async function copyRoute(req: IncomingMessage, res: ServerResponse, tools: ClientTools, name: string, agent: string, held: string): Promise<void> {
  if (req.method !== "POST") throw tools.error(405, "POST only.");
  const { copy, reads } = tools.agent(name, agent, "any");
  await tools.readBody(req, 20_000);
  // The switch Handbook copy is off, or the switch Read: the hook does nothing.
  if (!copy || !reads) { answer(res, 200, { copy: "off" }); return; }
  const version = tools.handbookVersion(name);
  if (held && held === version) { answer(res, 200, { copy: "same", version }); return; }
  answer(res, 200, { copy: "files", version, files: tools.handbookFiles(name) });
}

// The part of this client in the Start box of a handbook of Start a handbook (ClientStart of the core,
// viewer/server/start.ts). The prompt is prompts/start.md with every blank filled as a command that runs as it is:
//   install  the command of the first step of client.json, with <server> filled.
//   save     PUT /rules/<name> of the core with the rules as the body, from a here-document, with the header if-match:
//            none (the first save) and ?agent=<the agent ID of connect below>, so that a later save with the version
//            that the agent read names it in the Changes list.
//   read     GET /rules/<name> of the core: the version on the first line, then the text.
//   connect  POST /agents/<name> of the core with the body of Connect of the waiting list (client-steps.tsx of the
//            viewer): the agent ID that the page proposes, the machine (hostname -s, as the plugin sends it) and the
//            folder name, cut to the name rules; the project is pwd -P, as the plugin sends it. jq builds the JSON, as in
//            the hooks of the plugin.
// plugin: the waiting list has a folder that asked since the handbook was made (waiting.ts).
const STEPS = (JSON.parse(readFileSync(new URL("client.json", import.meta.url), "utf8")) as { steps?: Array<{ command?: string }> }).steps ?? [];
const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
// A code block under the list item of step 5 of start.md: its lines start with five spaces.
const block = (lines: string[]) => `\n\n${["```sh", ...lines, "```"].map((line) => `     ${line}`).join("\n")}`;
export function start(handbook: { name: string; server: string; reserved: readonly string[]; since: string }, tools: ClientTools): { prompt: string; plugin: boolean; kickoffHint?: string } {
  const { name, server } = handbook;
  const install = STEPS[0]?.command?.replaceAll("<server>", server).replaceAll("<name>", name) ?? "";
  const agent = `p=$(pwd -P); m=$(hostname -s 2>/dev/null | tr -cd 'A-Za-z0-9._-'); a=$(printf '%s-%s' "\${m:-agent}" "$(basename "$p")" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9._-]+/-/g; s/^[-.]+//; s/-+$//' | cut -c1-64 | sed -E 's/[-.]+$//')`;
  const save = block([`${agent}; curl -sS -X PUT ${quote(`${server}/rules/${name}`)}"?agent=\${a:-agent}" -H 'if-match: none' -H 'content-type: text/markdown; charset=utf-8' --data-binary @- <<'RULES'`, "<the rules>", "RULES"]);
  const read = `\`curl -sS ${quote(`${server}/rules/${name}`)} | jq -r '.version, .text'\``;
  const body = `jq -cn --arg id "\${a:-agent}" --arg p "$p" '{id: $id, label: $id, client: "claude-code", does: "both", project: $p}'`;
  const connect = block([`${agent}; ${body} | curl -sS -X POST ${quote(`${server}/agents/${name}`)} -H 'content-type: application/json' --data-binary @-`]);
  const reserved = handbook.reserved.map((id) => `\`${id}\``).join(", ");
  return { prompt: START_PROMPT({ name, server, reserved, save, read, install, connect }), plugin: waitingSince(tools, handbook.since),
    kickoffHint: "Close Claude Code and reopen it in the connected project folder to start your kickoff session." };
}
