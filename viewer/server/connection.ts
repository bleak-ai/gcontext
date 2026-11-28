// The Connection tab of a handbook: one block for each agent, in the
// template of its client (clients/<id>/client.json of the repo), and for each call the last time that the server saw it
// (src/gateway/agents/seen.ts). Before the first logged call, the files tell: the time of the agent file for the
// register, and the newest record or text of the agent for the send. Read only, no model call.
//   agent        each registered agent. An agent file that does not read is one plain line: it never stops the view.
//   waiting      each client that the person picked at New handbook (clients of settings.json) with no agent yet.
//   unregistered a handbook with the reader package and no agent: the package inbox, with the time of its newest
//                package. A new handbook of New handbook shows it only once a package is there.
//   local        a handbook with the reader claude-code and no agent file: Claude Code on this machine, with no call
//                and the time of its newest record.
// The last two are the blocks of a reader, not of a client: their descriptions live next to their readers
// (src/readers/claude-code/connection-block.ts, src/readers/package/connection-block.ts).
// The times of the log include the counts that wait in memory for the log file (seenNow), so the Test of an agent sees
// a call at its next poll. The calls of an agent block carry the test texts of the client with every blank filled that
// the server knows: <name>, <agent>, <project>, <server> when GCONTEXT_CONNECT_ADDRESS is set (phase 3), and <public>
// when GCONTEXT_PUBLIC_ADDRESS is set.
// An agent block also carries what its card shows: the where
// sentence of its client with the blanks filled, and the Read and the Write row, each with the time and the test texts
// of the call of the row.
import { constants, existsSync, statSync } from "node:fs";
import { access, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { readClients, fill, type Client, type ClientAction, type ClientCall, type ClientRow, type ReaderBlock } from "../../src/gateway/agents/clients.js";
import { takesNoText } from "../../src/gateway/server/text.js";
import { agentsFolder, handbookAgents, hasClaudeCodeReader, readAgent, reads, sends, type Agent } from "../../src/gateway/agents/presets.js";
import { seenNow, type Seen, type SeenKind } from "../../src/gateway/agents/seen.js";
import { NAME, instancePaths } from "../../src/gateway/state/paths.js";
import { readSettings, type Settings } from "../../src/gateway/state/settings.js";
import { LOCAL_BLOCK } from "../../src/readers/claude-code/connection-block.js";
import { claudeProjectRecords } from "../../src/readers/claude-code/records.js";
import { INBOX_BLOCK } from "../../src/readers/package/connection-block.js";
import { inboxFolder } from "../../src/readers/package/inbox.js";
import type { AgentSwitches, BlockAction, ConnectionBlock, ConnectionCall, ConnectionCheck, ConnectionRow, ConnectionView, SeenTime } from "./contract.js";

// The read of an agent that reads with a client whose template has no read: the door with its agent.
const DOOR_READ: ClientCall = { method: "POST", address: "/mcp/<name>/<agent>", does: "reads a file", kind: "read" };

// The address of the server in the commands, from the setting of the server. Empty: the page uses its own address.
const connectAddress = () => (process.env.GCONTEXT_CONNECT_ADDRESS ?? "").trim().replace(/\/+$/, "") || null;
// The address of the public listener on the internet (src/gateway/server/public.ts), for the blank <public>. Empty: none.
const publicAddress = () => (process.env.GCONTEXT_PUBLIC_ADDRESS ?? "").trim().replace(/\/+$/, "") || null;

// The time of the newest file of a folder that passes the test, or undefined.
async function newest(folder: string, test: (file: string) => boolean): Promise<string | undefined> {
  if (!existsSync(folder)) return undefined;
  let best = 0;
  for (const file of await readdir(folder)) {
    if (!test(file)) continue;
    try { best = Math.max(best, (await stat(join(folder, file))).mtimeMs); } catch { /* gone since the listing */ }
  }
  return best ? new Date(best).toISOString() : undefined;
}

// The newest text of an agent in the text folder: a text package names the agent by its label.
async function newestText(name: string, agent: Agent): Promise<string | undefined> {
  const folder = instancePaths(name).text;
  if (!existsSync(folder)) return undefined;
  const files: Array<{ file: string; time: number }> = [];
  for (const file of await readdir(folder)) {
    if (!file.endsWith(".json") || file.startsWith(".")) continue;
    try { files.push({ file, time: (await stat(join(folder, file))).mtimeMs }); } catch { /* gone since the listing */ }
  }
  for (const { file, time } of files.sort((a, b) => b.time - a.time).slice(0, 500)) {
    try { if ((JSON.parse(await readFile(join(folder, file), "utf8")) as { agent?: { name?: unknown } }).agent?.name === agent.label) return new Date(time).toISOString(); }
    catch { /* not a package */ }
  }
  return undefined;
}

// The newest send of an agent from its files: the records of a Claude Code agent, else its texts.
export async function newestSend(name: string, agent: Agent): Promise<string | undefined> {
  if (!hasClaudeCodeReader(agent)) return newestText(name, agent);
  try { return await newest((await claudeProjectRecords(agent.reader.project, agent.reader.records)).location, (file) => file.endsWith(".jsonl")); }
  catch { return undefined; }
}

const logged = (seen: Seen, kind: SeenKind): SeenTime | undefined => seen[kind] && { last: seen[kind].last, count: seen[kind].count, from: "log" };
// A path in a home folder starts with ~, as the page writes it: the project folder on the machine of an agent.
const short = (path: string) => path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
// The test texts of a call with the blanks filled.
const testTexts = (call: ClientCall, values: Record<string, string>): Pick<ConnectionCall, "test" | "testCommand" | "help"> => ({
  ...(call.test && { test: fill(call.test, values) }), ...(call.testCommand && { testCommand: fill(call.testCommand, values) }), ...(call.help && { help: fill(call.help, values) }),
});
const fromFile = (last: string | undefined): SeenTime | undefined => last ? { last, from: "file" } : undefined;
const head = (client: Client | ReaderBlock): ConnectionBlock["client"] => ({ id: client.id, name: client.name, sentences: client.sentences, by: client.by,
  ...("mark" in client && client.mark && { mark: client.mark }), ...("off" in client && client.off && { off: client.off }) });

// The Read and the Write row of a client: read and write of
// its file. A client file without them, or a client that is not in the catalogue, gets them from its calls: the read
// call and the send call, with what the call does and its address.
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const fromCall = (call: ClientCall | undefined): ClientRow | undefined => call && (call.kind === "start" || call.kind === "read" || call.kind === "send")
  ? { text: capital(call.does), via: `via ${call.method} ${call.address}`, call: call.kind } : undefined;
const rowsOf = (client: Client, calls: ClientCall[]) => ({
  read: client.read ?? fromCall(calls.find((call) => call.kind === "read")), write: client.write ?? fromCall(calls.find((call) => call.kind === "send")) });
const fillRow = (row: ClientRow, values: Record<string, string>): ClientRow => {
  const { off: _off, ...rest } = row;
  return { ...rest, text: fill(row.text, values), via: fill(row.via, values) };
};
// A text with every blank filled, or undefined when a blank stays.
const filled = (text: string | undefined, values: Record<string, string>) => { const value = text && fill(text, values); return value && !/<[a-z]+>/.test(value) ? value : undefined; };

// A client that is not in the catalogue, for example a script of its own: the register, and the door read and the text
// send of the conventions, by what the agent does.
const ownClient = (agent: Agent): Client => ({
  id: agent.client, name: agent.client, icon: "", reads: "", sends: "", sentences: "", command: "", by: "", pick: false,
  calls: [{ method: "POST", address: "/agents/<name>", does: "registers", kind: "register" },
    ...(reads(agent) ? [DOOR_READ] : []),
    ...(sends(agent) ? [{ method: "POST" as const, address: "/text/<name>/<agent>", does: "sends text", kind: "send" as const }] : [])],
});

// The calls of an agent: the calls of its client, and the door read for an agent that reads with a client whose template
// has no read. A client with a copy action reads through it, not through the door.
const callsOf = (client: Client, agent: Agent) => reads(agent) && !client.calls.some((call) => call.kind === "read") && !client.actions?.some((action) => action.copy)
  ? [...client.calls, DOOR_READ] : client.calls;
// true: the agent reaches the door, POST /mcp/<name>/<agent>, so its write tools can change files when its switch is on.
// An agent that reads through a copy action (a chat where a person pastes the handbook) has no door.
const reachesDoor = (client: Client, agent: Agent) => reads(agent) && callsOf(client, agent).some((call) => call.address === DOOR_READ.address);
// true: the command of the client set the agent up, not its steps: a register with no client, which gives an agent file
// of schema 1 (gcontext connect).
const byCommand = (client: Client, agent: Agent) => agent.schema === 1 && !!client.command;

// The switches of each agent of a handbook, for the Rules flow and the Change dialog: automatic only for an agent of a
// client with ready marks that sends, changeFiles only for an agent that reaches the door. Reads the agent files and
// the catalogue only.
export function agentSwitches(name: string): AgentSwitches[] {
  const { clients: catalogue } = readClients();
  return handbookAgents(name).agents.map((agent) => {
    const client = catalogue.find((item) => item.id === agent.client) ?? ownClient(agent);
    return { id: agent.id, label: agent.label, client: client.name, sends: sends(agent),
      ...(client.ready && sends(agent) && { automatic: agent.automatic === true }), ...(reachesDoor(client, agent) && { changeFiles: agent.changeFiles === true }) };
  });
}

async function agentBlock(name: string, agent: Agent, catalogue: Client[]): Promise<ConnectionBlock> {
  const client = catalogue.find((item) => item.id === agent.client) ?? ownClient(agent);
  const calls = callsOf(client, agent);
  const seen = seenNow(name, agent.id);
  let fileTime: string | undefined;
  try { fileTime = statSync(join(agentsFolder(name), `${agent.id}.json`)).mtime.toISOString(); } catch { fileTime = undefined; }
  const registered = logged(seen, "register") ?? fromFile(fileTime);
  const sent = logged(seen, "send") ?? fromFile(await newestSend(name, agent));
  const at = (call: ClientCall) => call.kind === "register" ? registered : call.kind === "send" ? sent : logged(seen, call.kind);
  const server = connectAddress(), open = publicAddress();
  const values = { name, agent: agent.id, ...(agent.reader && { project: short(agent.reader.project) }), ...(server && { server }), ...(open && { public: open }) };
  // The steps of a public client come after the register, which the page does: its agent block shows them, filled.
  const steps = client.public && client.steps ? client.steps.map((step) => ({ ...step, ...(step.command && { command: fill(step.command, { name, agent: agent.id, ...(open && { public: open }) }) }),
    ...(step.note && { note: fill(step.note, { name, agent: agent.id }) }) })) : undefined;
  const shown = calls.map((call): ConnectionCall => ({ method: call.method, address: fill(call.address, { name, agent: agent.id }), does: call.does, kind: call.kind,
    ...(at(call) && { seen: at(call) }), ...testTexts(call, values) }));
  // The rows of the card: the call of a row gives its time and its test texts. An agent that only sends has no Read
  // row, an agent that only reads no Write row.
  const rows = rowsOf(client, calls);
  const command = byCommand(client, agent);
  const rowOf = (row: ClientRow | undefined): ConnectionRow | undefined => {
    if (!row) return undefined;
    const { call: kind, commandVia: _commandVia, ...texts } = fillRow(command && row.commandVia ? { ...row, via: row.commandVia } : row, { ...values, agent: agent.id });
    const { method: _method, address: _address, does: _does, kind: _kind, ...proof } = shown.find((call) => call.kind === kind) ?? { method: "", address: "", does: "", kind };
    // The Read row says what the agent gets at the start and what it opens later, so its time is the newer of the start
    // and the read. A session that answers from the start text alone still shows on the row.
    const start = kind === "read" ? shown.find((call) => call.kind === "start")?.seen : undefined;
    if (start && (!proof.seen || start.last > proof.seen.last)) proof.seen = start;
    return { ...texts, kind, ...proof };
  };
  const read = reads(agent) ? rowOf(rows.read) : undefined, write = sends(agent) ? rowOf(rows.write) : undefined;
  // The switches Read and Write: the rows of the agent as if both
  // were on, so a flip shows the row at once, and the off texts of the client file.
  const full: Agent = { ...agent, does: "both" };
  const fullClient = catalogue.find((item) => item.id === agent.client) ?? ownClient(full);
  const fullRows = rowsOf(fullClient, callsOf(fullClient, full));
  const offOf = (row: ClientRow | undefined) => row?.off && { text: fill(row.off.text, { name, agent: agent.id }), ...(row.off.more && { more: fill(row.off.more, { name, agent: agent.id }) }) };
  const flowOf = (on: boolean, now: ConnectionRow | undefined, row: ClientRow | undefined) => {
    const shownRow = now ?? rowOf(row), off = offOf(row);
    return { on, ...(shownRow && { row: shownRow }), ...(off && { off }) };
  };
  const flows = { read: flowOf(reads(agent), read, fullRows.read), write: flowOf(sends(agent), write, fullRows.write) };
  const whereLine = filled(client.where, { ...values, label: agent.label });
  return {
    key: `agent:${agent.id}`, state: "agent", title: agent.label, ...(agent.label !== agent.id && { id: agent.id }), ...(command && { byCommand: true }), client: head(client), ...(agent.reader && { where: agent.reader.project }), ...(whereLine && { whereLine }),
    ...(registered && { registered }), ...(!!client.actions?.length && { actions: blockActions(name, agent.id, client.actions) }),
    ...((client.actions?.some((action) => action.paste) || client.doorSend) && takesNoText(readSettings(name)) && { evidence: true }), ...(steps && { steps }),
    calls: shown, rows: { ...(read && { read }), ...(write && { write }) }, flows,
    // The switch Automatic capture: only for a client that declares ready marks. It needs Write: with Write off the card
    // shows it grey.
    ...(client.ready && { automatic: { on: agent.automatic === true, reasons: Object.values(client.ready) } }),
    // The switch Handbook copy: for each agent of a client that declares copy. The copy is for the person, so an agent that
    // only sends gets it too.
    ...(client.copy && { copy: { on: agent.copy === true } }),
    // The switch Change files: for each agent that reaches the door when it reads, as each one reaches the write tools
    // there. An agent that reads through a copy action has no door, so no switch. It needs Read.
    ...(reachesDoor(fullClient, full) && { changeFiles: { on: agent.changeFiles === true } }),
  };
}

// The actions of a client for one agent, with <name> and <agent> filled in their addresses. The page asks the info
// address of an action, and shows its answer under the step.
function blockActions(name: string, agent: string, actions: ClientAction[]): BlockAction[] {
  const values = { name, agent };
  return actions.map((action): BlockAction => ({ ...action, ...(action.copy && { copy: fill(action.copy, values) }), ...(action.paste && { paste: fill(action.paste, values) }),
    ...(action.info && { info: fill(action.info, values) }) }));
}

// A client of the catalogue with <name> filled in its calls, its command, and its steps. <agent> and <server> stay: the
// page fills them. read and write: its rows, from its calls when its file has none, for Add agent.
const forHandbook = (client: Client, name: string): Client => ({
  ...client, command: fill(client.command, { name }), calls: client.calls.map((call) => ({ ...call, address: fill(call.address, { name }) })),
  ...Object.fromEntries(Object.entries(rowsOf(client, client.calls)).filter(([, row]) => row).map(([side, row]) => [side, fillRow(row!, { name })])),
  ...(client.steps && { steps: client.steps.map((step) => ({ ...step, ...(step.command && { command: fill(step.command, { name }) }), ...(step.note && { note: fill(step.note, { name }) }) })) }),
});

export async function connectionView(name: string): Promise<ConnectionView> {
  const settings: Settings = readSettings(name);
  const { clients: catalogue, left } = readClients();
  const { agents, broken } = handbookAgents(name);
  const blocks: ConnectionBlock[] = [];
  const lines: ConnectionView["lines"] = broken.map(({ id, error }) => ({ text: `The agent file ${id}.json does not read. Register the agent again.`, detail: error }));
  for (const agent of agents) blocks.push(await agentBlock(name, agent, catalogue));
  for (const id of settings.clients ?? []) {
    if (agents.some((agent) => agent.client === id)) continue;
    const client = catalogue.find((item) => item.id === id);
    if (!client) { lines.push({ text: `The client ${id} of settings.json is not in the catalogue.` }); continue; }
    const filled = forHandbook(client, name);
    blocks.push({ key: `waiting:${id}`, state: "waiting", title: client.name, client: head(client), command: filled.command,
      calls: filled.calls.map((call) => ({ method: call.method, address: call.address, does: call.does, kind: call.kind })) });
  }
  // A broken agent file may have a reader of Claude Code records, which takes the place of the reader of settings.json:
  // then neither block shows. An agent with no such reader (curl, a client with actions) sends text only: the reader of
  // settings.json stays, as in src/readers/inputs.ts, and so does its block.
  if (!agents.some(hasClaudeCodeReader) && !broken.length) {
    const reader = settings.reader;
    if (reader.name === "claude-code") {
      let records: string | undefined;
      try { records = await newest((await claudeProjectRecords(reader.project)).location, (file) => file.endsWith(".jsonl")); } catch { records = undefined; }
      blocks.push({ key: "local", state: "local", title: LOCAL_BLOCK.name, client: head(LOCAL_BLOCK), where: reader.project, calls: [], ...(records && { newest: records }) });
    } else {
      const packages = await newest(inboxFolder(name), (file) => file.endsWith(".json") && !file.startsWith("."));
      // Only a handbook that got a package shows the inbox: nobody sends packages to a new handbook (Claude, 2026-11-13, after the maintainer asked what the empty block was).
      if (packages) {
        blocks.push({ key: "unregistered", state: "unregistered", title: INBOX_BLOCK.name, client: head(INBOX_BLOCK),
          calls: INBOX_BLOCK.calls.map((call) => ({ method: call.method, address: fill(call.address, { name }), does: call.does, kind: call.kind, seen: { last: packages, from: "file" as const } })) });
      }
    }
  }
  return { name, address: connectAddress(), public: publicAddress(), serve: process.env.GCONTEXT_SERVE === "1", blocks, lines,
    clients: catalogue.filter((client) => client.pick).map((client) => forHandbook(client, name)), left };
}

// The server side of the Test of an agent: the server checks its own part at once. now is the clock of the server at
// the start of the test: a call counts for the test when the server saw it after now. Three checks, each with a plain
// reason when it fails:
//   handbook  the handbook folder of settings.json reads.
//   agent     the agent file reads.
//   sends     the folder where the sends of the agent go can be written: the records folder of a Claude Code agent,
//             else the text folder. A missing folder is made, as the first send makes it. The write check asks the
//             system for write access, so it leaves no file. It needs the agent file.
// No model call.
const errorCode = (error: unknown) => (error as NodeJS.ErrnoException | undefined)?.code;
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
export async function connectionCheck(name: string, id: string): Promise<ConnectionCheck> {
  const now = new Date().toISOString();
  const checks: ConnectionCheck["checks"] = [];
  if (!NAME.test(name)) checks.push({ check: "handbook", ok: false, reason: `No handbook ${name} on this server.` });
  else {
    let settings: Settings | undefined;
    try { settings = readSettings(name); } catch (error) { checks.push({ check: "handbook", ok: false, reason: `The settings.json of ${name} does not read.`, detail: messageOf(error) }); }
    if (settings) {
      const folder = settings.handbook;
      try { await readdir(folder); checks.push({ check: "handbook", ok: true }); }
      catch (error) {
        const reason = errorCode(error) === "ENOENT" ? `The handbook folder ${folder} is missing.` : errorCode(error) === "ENOTDIR" ? `${folder} is not a folder.`
          : errorCode(error) === "EACCES" || errorCode(error) === "EPERM" ? `The server may not read the handbook folder ${folder}.` : `The handbook folder ${folder} does not read.`;
        checks.push({ check: "handbook", ok: false, reason, detail: messageOf(error) });
      }
    }
  }
  let agent: Agent | undefined;
  try {
    agent = NAME.test(name) ? readAgent(name, id) : undefined;
    checks.push(agent ? { check: "agent", ok: true } : { check: "agent", ok: false, reason: `No agent file ${id}.json. Register the agent again.` });
  } catch (error) { checks.push({ check: "agent", ok: false, reason: `The agent file ${id}.json does not read. Register the agent again.`, detail: messageOf(error) }); }
  if (!agent) checks.push({ check: "sends", ok: false, reason: "The agent file names the folder of the sends, so this check waits for it." });
  else {
    let folder = instancePaths(name).text;
    try {
      if (hasClaudeCodeReader(agent)) folder = (await claudeProjectRecords(agent.reader.project, agent.reader.records)).location;
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await access(folder, constants.W_OK);
      checks.push({ check: "sends", ok: true });
    } catch (error) {
      const reason = ["EACCES", "EPERM", "EROFS"].includes(errorCode(error) ?? "") ? `The server may not write in ${folder}.` : `The folder of the sends ${folder} cannot be written.`;
      checks.push({ check: "sends", ok: false, reason, detail: messageOf(error) });
    }
  }
  return { now, checks };
}

// The cards of New handbook.
export function clientsView() {
  const { clients, left } = readClients();
  return { clients: clients.filter((client) => client.pick), left };
}
