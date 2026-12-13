// The catalogue of clients: one folder for each client in clients/ of the repo, clients/<id>/ with its client.json
// (handbook/agents/write-a-client/, "A client file"). A client is a way to connect that
// follows the conventions. Its file gives the template that the Connection tab and New handbook of the viewer show: a
// name and an icon, a short reads and sends line for its card, one or two sentences, the HTTP calls that it makes, and
// the command to copy, and optional steps for a person. Each call names the kind of the log of what the server saw (seen.ts), so the tab shows when the
// server last saw it. A folder that does not fit is left out with its reason: it never stops the catalogue.
// The core never checks a client by its name. What a client needs from the core, it declares in its file: prefix, local,
// pickFirst, registerDefault, sessionType, commands, public, doorSend, info on an action, list and ignore on a step, the card: where, line, read, write, and mark, and ready (the reasons of its ready marks). The addresses of a client under its prefix come from its server.ts, through the
// static list clients/index.ts and the loader src/gateway/server/client-routes.ts, with the tools of ClientTools below.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { z } from "zod";
import { NAME } from "../state/paths.js";
import type { Does } from "./presets.js";
import { SEEN_KINDS, type SeenKind } from "./seen.js";

// The folder of the catalogue: clients/ of the repo. GCONTEXT_CLIENTS_DIR changes it for a proof only, for example a
// copy of the catalogue with one client less. The server.ts files still come from
// clients/index.ts: a client that is not in the folder has no routes.
export const CLIENTS_FOLDER = process.env.GCONTEXT_CLIENTS_DIR || fileURLToPath(new URL("../../../clients/", import.meta.url));

// The first part of the addresses of gcontext serve for the agents (src/gateway/server/routes.ts): the register, the
// text send, the records of the session type Claude Code record, the MCP door, the session packages, and the first
// rules of a handbook of Start a handbook.
export const AGENT_ROUTES = ["agents", "text", "records", "mcp", "packages", "rules"] as const;
// The commands of gcontext itself (src/cli/gcontext.ts). A client may not add one of them.
export const CORE_COMMANDS: readonly string[] = ["doctor", "init", "list", "load", "build", "inbox", "preanalyse", "capture", "retry", "accept", "reject",
  "undo", "log", "on", "off", "remove", "hook", "viewer", "serve", "relocate", "help"];
// The session types that an agent of a client sends. text: the base,
// POST /text. claude-code-record: the record of a Claude Code session, POST /records; its agent file has a reader, a
// load preset, and an add preset, and its register names the project folder.
export const SESSION_TYPES = ["text", "claude-code-record"] as const;

const Text = z.string().trim().min(1);
// One CLI command that a client adds to gcontext (src/cli/client-commands.ts). name: what a person types after gcontext.
// words: the count of its words; options: the names of its --options, each with a value. usage and about: its lines in
// gcontext --help; options help: one line under the commands.
const ClientCommand = z.object({
  name: z.string().regex(/^[a-z][a-z-]*$/),
  words: z.number().int().min(0).max(9),
  options: z.array(z.string().regex(/^[a-z][a-z-]*$/)),
  usage: Text,
  about: z.array(Text).min(1),
  optionsHelp: Text.optional(),
}).strict();
// One HTTP call of a client. address has the blanks <name> (the handbook) and <agent>, and may have others, such as
// <session>. The Test of an agent (the Connection tab) makes one step of each call but the register, with three optional
// texts: test, the instruction; testCommand, a command to copy under it; help, what to check when the call does not
// come within 1 minute. They take the blanks <server>, <name>, <agent>, and <project>, and a part in backticks shows as
// code. A call with no test shows its address as the instruction.
const ClientCall = z.object({
  method: z.enum(["GET", "POST", "PUT"]),
  address: z.string().startsWith("/"),
  does: Text,
  kind: z.enum(SEEN_KINDS),
  test: Text.optional(),
  testCommand: Text.optional(),
  help: Text.optional(),
});
// One action of a client that a person does on the page, on the block of each agent of the client. The Connection tab
// draws the actions as numbered steps, in the order of the file. An action has copy or paste:
//   copy    a GET address with <name> and <agent>: the page asks it, and copies its answer.
//   paste   a POST address with <name> and <agent>: the page sends the text of a box to it, as the text send of the
//           conventions does.
//   title   the step, in a few words. button: the text of its button. note: one sentence under the step. after: a quiet
//           line after the step. warn (paste only): start, the start of a text that is pasted by mistake, and text, the
//           warning that the page shows then.
//   info    a GET address with <name> and <agent>: the page asks it, and shows its answer as one line under the step,
//           for example "All 9 files fit." An answer that fails shows nothing.
const ClientAction = z.object({
  title: Text,
  button: Text,
  copy: z.string().startsWith("/").optional(),
  paste: z.string().startsWith("/").optional(),
  info: z.string().startsWith("/").optional(),
  note: Text.optional(),
  after: Text.optional(),
  warn: z.object({ start: Text, text: Text }).optional(),
}).strict().refine((action) => !!action.copy !== !!action.paste, "an action has copy or paste, one of them")
  .refine((action) => !action.warn || !!action.paste, "warn is only for a paste action");
// One step that a person does where the agent runs, for example in Claude Code or in a terminal, not on the page. The
// Connection tab draws the steps as numbered steps in Add an agent and on a waiting block. When a step has the blank
// <agent>, a name field above the steps fills it, and the page sends nothing: the agent registers itself.
//   title    the step, in a few words.
//   command  optional: a text to copy, with the blanks <server>, <name>, and <agent>. A new line is a new line of it.
//   note     optional: one sentence under the step. A part in backticks shows as code.
//   list     optional: a GET address of the client, with no blank. It answers {"waiting": [...]}: the agents that did
//            the steps and wait for a handbook, each with project (a folder), machine, and last (an ISO time). The page
//            asks it every 2 seconds and shows each item with an agent name field and the button Connect, which
//            registers the agent with the handbook of the page: POST /agents/<name> with the ID of the field, the client,
//            "does": "both", and the project. When the list has an item, the steps before it show as done.
//   ignore   optional, with list only: a POST address of the client. The quiet button Ignore of an item sends
//            {"project": <its folder>} to it.
const ClientStep = z.object({
  title: Text,
  command: Text.optional(),
  note: Text.optional(),
  list: z.string().regex(/^\/[a-z0-9][a-z0-9/_-]*$/, "list is an address with no blank, for example /notes/waiting").optional(),
  ignore: z.string().regex(/^\/[a-z0-9][a-z0-9/_-]*$/, "ignore is an address with no blank, for example /notes/ignore").optional(),
}).strict().refine((step) => !step.ignore || !!step.list, "ignore needs list");
// One row of the card of an agent on the Connection tab: Read (how the agent gets the handbook) or Write (how it sends
// to the handbook).
//   text  one sentence of what happens, that names who acts.
//   via   one grey line with the mechanism, for example "via the MCP tools list, read, search".
//   call  the kind of the call that proves the row (start, read, or send): the row shows when the server last saw it.
//   commandVia  optional: the grey line for an agent that the command of the client set up (a register with no client,
//               an agent file of schema 1), when its way differs from the steps: the hooks of gcontext connect in
//               place of the hooks of the plugin.
//   off   optional: what the card says when a person turns the switch of the row off.
//        text: what stops, after "Off: ". more: one grey
//         line of what the agent sees then. No off: the core line "Off: does not read the handbook" or "Off: does not
//         write to the handbook".
// The Test of the row uses the test texts of that call.
const ClientRow = z.object({ text: Text, via: Text, commandVia: Text.optional(), call: z.enum(["start", "read", "send"]),
  off: z.object({ text: Text, more: Text.optional() }).strict().optional() }).strict();
// The icon of a kind: paths of an SVG in a 24 by 24 box, drawn as lines, and the hue (0 to 360) of the lines. No
// hue: the lines take the color of the text. Only path data, so a client file brings no markup.
const ClientMark = z.object({
  paths: z.array(z.string().regex(/^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]+$/, "a path is SVG path data only")).min(1).max(8),
  hue: z.number().min(0).max(360).optional(),
}).strict();
export const ClientFile = z.object({
  id: z.string().regex(NAME).max(64),
  name: Text,
  icon: Text,
  reads: Text,
  sends: Text,
  sentences: Text,
  calls: z.array(ClientCall),
  // The command to copy, with the blanks <server>, <name>, and <agent>. A new line separates two commands. A command
  // with <agent> gets a name field above it on the page, which fills the blank.
  command: z.string(),
  // One line above the command of a client with steps: when to use the command. Absent: "Other way, with gcontext
  // installed on this machine:".
  commandNote: Text.optional(),
  by: Text,
  // true: the client shows in Add an agent and in New handbook.
  pick: z.boolean(),
  // The actions of the client on the page, as numbered steps. A client with actions needs no command on a machine: a
  // person adds its agent with a name on the page.
  actions: z.array(ClientAction).optional(),
  // The steps that a person does where the agent runs, as numbered steps. Never merged with actions: the actions are
  // what the page does. With steps, the command shows under them as the other way.
  steps: z.array(ClientStep).min(1).optional(),
  // true: New handbook picks the client at the start. When two clients set it, both are picked.
  pickFirst: z.boolean().optional(),
  // The address prefix that the client owns, one part, for example /notes. Its server.ts answers every address under it.
  prefix: z.string().regex(/^\/[a-z0-9][a-z0-9-]*$/, "a prefix is / and one name of small letters, digits, and -, for example /notes").optional(),
  // true: gcontext viewer also answers the addresses of its prefix, for a local handbook. gcontext serve always does.
  local: z.boolean().optional(),
  // true: a register with no client (the body of an earlier gcontext connect) and an agent file of schema 1 mean this
  // client. Only one client may set it.
  registerDefault: z.boolean().optional(),
  // What the agents of the client send. Absent: text.
  sessionType: z.enum(SESSION_TYPES).optional(),
  // The CLI commands that the client adds to gcontext, from its cli.ts.
  commands: z.array(ClientCommand).optional(),
  // true: the public listener of gcontext serve (src/gateway/server/public.ts) serves the door of its agents,
  // POST /mcp/<name>/<agent>. The page registers its agents by name: an agent on another site cannot register itself.
  public: z.boolean().optional(),
  // true: the door (src/gateway/server/mcp.ts) adds the tool report for its agents that send. report goes through the
  // text send of the conventions.
  doorSend: z.boolean().optional(),
  // The card of an agent (the Connection tab). where: one sentence of where the agent works, with the blanks <label>
  // (the name of the agent), <agent>, <name>, and <project> (the project folder of the agent). line: one line under the
  // name of the kind in Add agent. read and write: the two rows; no read: the Read row says that the agent does not
  // read the handbook. mark: the icon of the kind.
  where: Text.optional(),
  line: Text.optional(),
  read: ClientRow.optional(),
  write: ClientRow.optional(),
  mark: ClientMark.optional(),
  // The ready marks of the client: each reason word that its
  // sends carry in ?ready=, with the words that the viewer shows after "automatic, ", for example
  // "ended": "the conversation ended". A client with ready gets the switch Automatic capture on the card of each agent
  // that sends. A client with no ready never sends a mark, and its card shows no switch.
  ready: z.record(z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, "a reason is one short word: small letters, digits, and -"), Text).optional()
    .refine((ready) => !ready || Object.keys(ready).length > 0, "ready needs at least one reason"),
  // true: the client can keep a read-only copy of the handbook on the machine of an agent.
  // Each of its agents gets the switch Handbook copy on its card.
  // A client with no copy shows no switch.
  copy: z.boolean().optional(),
  // How a person turns off an agent of the client where it runs, with the blank <name>, for example the command that
  // takes the hooks out of the project. Remove handbook shows it under each agent, since Remove changes no project.
  off: Text.optional(),
  // true: Start a handbook of the viewer makes the handbook for
  // the agents of this client, and its server.ts exports start (ClientStart): the prompt and the plugin check of the
  // Start box. The first client of the catalogue with start is the one.
  start: z.boolean().optional(),
}).refine((client) => !client.start || !!client.prefix, { message: "start needs a prefix: its server.ts exports start", path: ["start"] }).refine((client) => !client.local || !!client.prefix, { message: "local needs a prefix", path: ["local"] })
  .refine((client) => !client.read || client.calls.some((call) => call.kind === client.read!.call),
    { message: "the call of a row is the kind of one of the calls of the client", path: ["read", "call"] })
  .refine((client) => !client.write || client.calls.some((call) => call.kind === client.write!.call),
    { message: "the call of a row is the kind of one of the calls of the client", path: ["write", "call"] })
  .refine((client) => (client.steps ?? []).every((step) => [step.list, step.ignore].every((address) => !address || (!!client.prefix && address.startsWith(`${client.prefix}/`)))),
    { message: "the list and ignore addresses of a step are under the prefix of the client", path: ["steps"] });
export type Client = z.infer<typeof ClientFile>;
export type ClientCall = z.infer<typeof ClientCall>;
export type ClientAction = z.infer<typeof ClientAction>;
export type ClientStep = z.infer<typeof ClientStep>;
export type ClientRow = z.infer<typeof ClientRow>;
export type ClientMark = z.infer<typeof ClientMark>;
export type ClientCommand = z.infer<typeof ClientCommand>;
export type LeftOut = { file: string; reason: string };
// The block of a reader on the Connection tab, for a handbook with no agent: a reader is not a client, so its
// description lives next to the reader (src/readers/claude-code/connection-block.ts, src/readers/package/connection-block.ts).
export type ReaderBlock = Pick<Client, "id" | "name" | "sentences" | "by" | "calls">;

// The first part of the addresses of the core: the agent routes of gcontext serve, the remove of a handbook
// (src/gateway/server/handbook-remove.ts), the actions and the files of the viewer, and the paths of the Vite dev server. No client may own one of them as its prefix.
export const CORE_PREFIXES: readonly string[] = [...AGENT_ROUTES, "handbooks", "workspace", "assets", "fs", "src", "node_modules"].map((part) => `/${part}`);

// The clients of a folder, sorted by folder name, and the client files that are left out with their reason. A client is
// a folder <id>/ with its file client.json; a plain file of the folder, such as index.ts, is not a client. A client is
// also left out when its prefix is a core address, or when a client before it, by folder name, owns the same prefix,
// sets registerDefault too, or adds the same CLI command. A CLI command of the core leaves it out too.
export function readClients(folder = CLIENTS_FOLDER): { clients: Client[]; left: LeftOut[] } {
  const clients: Client[] = [];
  const left: LeftOut[] = [];
  const ids = existsSync(folder) ? readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : [];
  for (const id of ids) {
    const file = `${id}/client.json`;
    if (!existsSync(join(folder, file))) { left.push({ file, reason: "client.json is missing" }); continue; }
    let raw: unknown;
    try { raw = JSON.parse(readFileSync(join(folder, file), "utf8")); }
    catch (error) { left.push({ file, reason: `not JSON: ${error instanceof Error ? error.message : String(error)}` }); continue; }
    const parsed = ClientFile.safeParse(raw);
    if (!parsed.success) {
      const has = (key: PropertyKey) => !!raw && typeof raw === "object" && Object.hasOwn(raw, key);
      left.push({ file, reason: parsed.error.issues.map((issue) => issue.path.length === 1 && !has(issue.path[0]!) ? `${String(issue.path[0])} is missing`
        : `${issue.path.join(".") || "the file"}: ${issue.message}`).join("; ") });
      continue;
    }
    if (parsed.data.id !== id) { left.push({ file, reason: `the id ${parsed.data.id} is not the name of the folder` }); continue; }
    const prefix = parsed.data.prefix;
    if (prefix && CORE_PREFIXES.includes(prefix)) { left.push({ file, reason: `the prefix ${prefix} is an address of the core` }); continue; }
    const owner = prefix && clients.find((client) => client.prefix === prefix);
    if (owner) { left.push({ file, reason: `the prefix ${prefix} belongs to the client ${owner.id}` }); continue; }
    const first = parsed.data.registerDefault && clients.find((client) => client.registerDefault);
    if (first) { left.push({ file, reason: `registerDefault belongs to the client ${first.id}` }); continue; }
    const names = (parsed.data.commands ?? []).map((command) => command.name);
    const core = names.find((command) => CORE_COMMANDS.includes(command));
    if (core) { left.push({ file, reason: `the command ${core} is a command of gcontext` }); continue; }
    const taken = names.map((command) => ({ command, by: clients.find((client) => client.commands?.some((item) => item.name === command)) })).find((item) => item.by);
    if (taken) { left.push({ file, reason: `the command ${taken.command} belongs to the client ${taken.by!.id}` }); continue; }
    if (new Set(names).size !== names.length) { left.push({ file, reason: "a command is there twice" }); continue; }
    clients.push(parsed.data);
  }
  return { clients, left };
}

// The catalogue of CLIENTS_FOLDER, read once for the process: the register, the agent files, and the CLI read it often.
let shipped: { clients: Client[]; left: LeftOut[] } | undefined;
export const catalogue = () => shipped ??= readClients();
// The client of a register with no client and of an agent file of schema 1, or undefined.
export const defaultClient = (): string | undefined => catalogue().clients.find((client) => client.registerDefault)?.id;
// true: the agents of the client send the session type Claude Code record.
export const sendsRecords = (client: string) => catalogue().clients.some((item) => item.id === client && item.sessionType === "claude-code-record");
// true: the client declares public: the public listener serves the door of its agents.
export const isPublic = (client: string) => catalogue().clients.some((item) => item.id === client && item.public === true);
// true: the client declares doorSend: the door adds the tool report for its agents that send.
export const doorSends = (client: string) => catalogue().clients.some((item) => item.id === client && item.doorSend === true);
// The ready reasons of a client and their words (ready of its client file), or undefined: the client sends no mark.
export const readyWords = (client: string): Record<string, string> | undefined => catalogue().clients.find((item) => item.id === client)?.ready;
// true: the client declares copy: each of its agents gets the switch Handbook copy.
export const keepsCopy = (client: string) => catalogue().clients.some((item) => item.id === client && item.copy === true);

// The contract of the server.ts of a client.
// server.ts exports one function, route(request, response, tools), that answers the requests under the prefix of the
// client. It answers with the response; an error that it throws gets the status of the error (tools.error) or 500, and
// the message, as JSON. The core gives it these tools, and only these. A new tool comes only when a client needs it.
// There is no write tool: the sends of a client go through the core addresses, such as POST /text/<name>/<agent>.
export type ClientTools = {
  // The body of a request, up to limit bytes. Over the limit it throws 413, and the connection closes after the answer.
  readBody(request: IncomingMessage, limit: number): Promise<Buffer>;
  // The load of the Claude Code reader for one agent of this client (the session type Claude Code record): the check of
  // the agent (registered, of this client, reads, and has a reader of Claude Code records; else 404, 403, or 409), then
  // a function that answers one hook input as the load code of a local hook does, with the load preset of the agent
  // file. start: the start text of each load preset, by its name, for example index-at-start. status: the text of the
  // status line. The read records stay in <state folder>/load/sessions/ of the core.
  claudeCodeLoad(name: string, agent: string, start: Readonly<Record<string, (values: Record<string, string>) => string>>): (input: Record<string, unknown>, status: boolean) => unknown;
  // The text files of the handbook that the door shows (no exclude path, no hidden file, no link out), in path order,
  // with their text. A file that is not UTF-8 or is larger than 2 MB is left out. A missing handbook folder throws 404.
  handbookFiles(name: string): Array<{ path: string; text: string }>;
  // The version of those files, cheap: a hash of the paths, the sizes, and the change times of the files that the door
  // shows, and of the exclude paths. No file is read. A change of a file, a new file, and a removed file give a new version.
  handbookVersion(name: string): string;
  // The parsed lines of rules.md of the handbook, or undefined with no rules.md. purpose: the value of the line
  // Purpose:, else empty. top: the text above the first section, without headings. A line in the old form is left out.
  rules(name: string): ClientRules | undefined;
  // The whole text of rules.md for the kickoff text at the start of a session:
  // only while the handbook was made by Start a handbook, has rules, and has no content yet (accepted capture or direct change). Else undefined.
  kickoffRules(name: string): string | undefined;
  // The check of an agent: the handbook exists, the agent registered, it is an agent of this client, and it does what
  // need says. Else it throws 404, 409, or 403 with the words for the person. copy: the switch Handbook copy of the agent.
  // reads and sends: the switches Read and Write of its card (does). A client whose agent calls by itself answers a quiet
  // nothing when its flow is off, so the session of the agent shows no error.
  agent(name: string, id: string, need: "read" | "send" | "any"): { id: string; label: string; does: Does; copy: boolean; reads: boolean; sends: boolean };
  // The log of what the server saw: one call of the agent, of this kind.
  seen(name: string, agent: string, kind: SeenKind): void;
  // false: the request has the Origin of another site. A page of another site must not act through the browser of the
  // person.
  sameOrigin(request: IncomingMessage): boolean;
  // The agent of this client for a project folder, over all the handbooks of the server: the agent of the session type
  // Claude Code record whose project is the folder or contains it, the longest project first (src/gateway/agents/projects.ts).
  // undefined: no such agent.
  projectAgent(project: string): { name: string; agent: string } | undefined;
  // One JSON file of this client for the whole server, not for one handbook: <data folder>/.server/<client>-<key>.json.
  // key: small letters, digits, and "-". read gives undefined for a missing file or a file that does not read. write
  // goes through a temporary file. For example the waiting list of the Claude Code plugin.
  file(key: string): { read(): unknown; write(value: unknown): void };
  // An error with an HTTP status, to throw.
  error(status: number, message: string): Error;
};
export type ClientRules = { purpose: string; top: string; keep: Array<{ id: string; text: string }>; drop: Array<{ id: string; text: string }>; writing: string[] };
export type ClientRoute = (request: IncomingMessage, response: ServerResponse, tools: ClientTools) => void | Promise<void>;
// start, optional: the part of the client in the Start box of a handbook of Start a handbook (viewer/server/start.ts),
// for a client that the start picks (clients of settings.json).
// handbook: the name, the server address that the Agents tab uses in its commands, the IDs that a line of rules.md must
// not use, and the time the handbook was made. It gives the prompt for the agent with every blank filled, and plugin:
// true when the client saw its agent ask from a project folder that is not connected yet, after since.
export type ClientStart = (handbook: { name: string; server: string; reserved: readonly string[]; since: string }, tools: ClientTools) => { prompt: string; plugin: boolean; kickoffHint?: string };
export type ClientServer = { route: ClientRoute; start?: ClientStart };

// The contract of the cli.ts of a client: run(command, words, options, tools) runs one of the commands of its client
// file, after the core checked its words and options, and gives the text to print. off(name, tools), optional: the
// part of the client in gcontext load <name> --off; it gives the text to print, or undefined when the client has
// nothing on for that handbook. An error that it throws ends the command with its message.
export type CliTools = {
  // true: the text fits the names of handbooks and agents: letters, digits, ".", "_", and "-".
  isName(text: string): boolean;
  // The state folder of a handbook on this machine, <data folder>/<name>/.
  stateFolder(name: string): string;
  // Writes a JSON file through a temporary file.
  writeJson(path: string, value: unknown): void;
  // The settings of a Claude Code project (src/cli/project-settings.ts): read a settings file (an error names a file
  // that is not JSON), the check that the project turned its hooks off, the settings without some hook commands, a deep
  // compare, a plain copy, and one shell word.
  settings: {
    read(file: string): Record<string, unknown>;
    hooksOff(project: string, local: Record<string, unknown>): boolean;
    withoutCommands(settings: Record<string, unknown>, commands: Set<string>): Record<string, unknown>;
    same(a: unknown, b: unknown): boolean;
    plain(value: unknown): unknown;
    quote(value: string): string;
  };
  // The load of the Claude Code reader: its hook events, the prior status command of a project, the variable that a
  // status command of gcontext sets for its inner command, and the parse of an agent file that a server answers (it
  // throws when it is not an agent with a reader of Claude Code records). records: true when its add preset sends
  // records.
  claudeCode: {
    events: readonly string[];
    priorStatusCommand(previousStatusLine: unknown, project: string): string | undefined;
    statusInner: string;
    agentFile(value: unknown): { id: string; label: string; reader: { name: string; project: string; records: string }; load: string; add: string; records: boolean };
  };
  // The MCP door (src/gateway/server/mcp.ts): the name of its MCP server in a project, and the name of its read tool.
  door: { server: string; readTool: string };
};
export type ClientCli = {
  run(command: string, words: string[], options: Record<string, string>, tools: CliTools): Promise<string>;
  off?(name: string, tools: CliTools): string | undefined;
};

// A text of a client with its blanks filled, for example the address of a call or the command.
export const fill = (text: string, values: Record<string, string>) => text.replace(/<([a-z]+)>/g, (blank, key: string) => values[key] ?? blank);
