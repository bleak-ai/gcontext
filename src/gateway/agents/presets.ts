// The agent files of a handbook: <state folder>/agents/<agent>.json, one for each agent that registers with the handbook
// on a server (POST /agents/<name>, handbook/agents/contract/). An agent file is the register of one agent: its client, what
// it does (read, send, or both), and the options of its client. A handbook has many agents.
// Schema 1 is the file of gcontext connect, as before 2026-11-12: the reader of the agent and the names of its two
// presets. It reads as the client with registerDefault in its client file (clients/<id>/client.json), and it reads and
// sends. Schema 2 names any client. The reader, the load preset, and the add preset are the fields of the session type
// Claude Code record: an agent of a client with sessionType claude-code-record has all three, any other agent none.
// The reader of a Claude Code agent belongs to the agent, not to the handbook: a handbook with a Claude Code agent file
// reads its Claude Code sessions with the readers of its agents (src/readers/inputs.ts). A handbook with none keeps the
// reader of settings.json.
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { LoadModeId } from "../load/contract.js";
import { writeJson } from "../load/state.js";
import { NAME, instancePaths } from "../state/paths.js";
import { defaultClient, sendsRecords } from "./clients.js";

// The load presets, by name. A load preset says how the agent gets the handbook: the load mode of the read display. Its
// start text belongs to the client that loads it (for example clients/claude-code/prompts/index-at-start.md).
// index-at-start: the root guide at the start; the agent opens the other files with the tools of the MCP door. More
// presets can come, each with its own name.
export const LOAD_PRESETS = {
  "index-at-start": { mode: "focus" as LoadModeId },
};
// The add presets, by name. An add preset says how new information reaches gcontext. whole-session: the agent sends the
// record of its session after each answer, and the person captures it in the viewer.
export const ADD_PRESETS = {
  "whole-session": { record: true },
};
export type LoadPresetName = keyof typeof LOAD_PRESETS;
export type AddPresetName = keyof typeof ADD_PRESETS;
export const DEFAULT_LOAD: LoadPresetName = "index-at-start";
export const DEFAULT_ADD: AddPresetName = "whole-session";

// What an agent does with the handbook: it reads, it sends, both, or none. The register sets it, and the switches Read
// and Write on the card of the agent change it. none: both
// are off, and the agent stays registered.
export const DOES = ["read", "send", "both", "none"] as const;
export type Does = typeof DOES[number];

const ClaudeCodeReader = z.object({
  name: z.literal("claude-code"),
  // The project folder on the machine of the agent. On the server it is a name only: the server never opens it.
  project: z.string().min(1),
  // The folder of the received records on the server. It has the shape of ~/.claude: projects/<project key>/.
  records: z.string().min(1),
}).strict();
const LoadPreset = z.enum(Object.keys(LOAD_PRESETS) as [LoadPresetName]);
const AddPreset = z.enum(Object.keys(ADD_PRESETS) as [AddPresetName]);
// The ID of the agent, in the addresses of its hooks and sends.
const AgentId = z.string().regex(NAME);
// The name that a person sees, for example MacBook.
const Label = z.string().min(1).max(80);

// The switch Automatic capture of the agent: true, a ready mark
// of a send of the agent starts a capture and its Accept. Absent: off, the default.
const Automatic = z.boolean().optional();
// The switch Handbook copy of the agent: true, the client of the agent
// keeps a read-only copy of the handbook in the project folder of the agent. Absent: off, the default.
const Copy = z.boolean().optional();
// The switch Change files of the agent (direct changes): true, the write
// tools of the door of the agent change the handbook files, each change with an Undo (src/gateway/edit/changes.ts).
// Absent: off, the default.
const ChangeFiles = z.boolean().optional();
// A file of schema 1 reads and sends. Since 2026-11-16 it can hold does, when a person turned Read or Write off on its
// card. Absent: both.
const AgentFileV1 = z.object({ schema: z.literal(1), id: AgentId, label: Label, reader: ClaudeCodeReader, load: LoadPreset, add: AddPreset, automatic: Automatic, copy: Copy, changeFiles: ChangeFiles,
  does: z.enum(DOES).optional() }).strict();
const AgentFileV2 = z.object({
  schema: z.literal(2), id: AgentId, label: Label,
  // The name of the client, for example curl.
  client: z.string().regex(NAME).max(64),
  does: z.enum(DOES),
  reader: ClaudeCodeReader.optional(), load: LoadPreset.optional(), add: AddPreset.optional(), automatic: Automatic, copy: Copy, changeFiles: ChangeFiles,
}).strict().superRefine((value, context) => {
  // The three fields of the session type Claude Code record come together.
  const some = !!(value.reader || value.load || value.add);
  for (const key of ["reader", "load", "add"] as const) {
    if (some && !value[key]) context.addIssue({ code: "custom", path: [key], message: `reader, load, and add come together: ${key} is missing` });
  }
});
export const AgentFile = z.discriminatedUnion("schema", [AgentFileV1, AgentFileV2]);
export type AgentFile = z.infer<typeof AgentFile>;

// One agent, as the code uses it: a schema 1 file has the client with registerDefault, and it reads and sends.
export type Agent = {
  schema: 1 | 2; id: string; label: string; client: string; does: Does;
  reader?: z.infer<typeof ClaudeCodeReader>; load?: LoadPresetName; add?: AddPresetName; automatic?: boolean; copy?: boolean; changeFiles?: boolean;
};
// An agent of the session type Claude Code record: its reader, its load preset, and its add preset.
export type ClaudeCodeAgent = Agent & Required<Pick<Agent, "reader" | "load" | "add">>;
// A schema 1 file is an agent of the client with registerDefault, and it reads and sends unless its does says other. With
// no such client in the catalogue it does not read.
// The client claude-code was named claude-code-hooks until 2026-11-13.
// A schema 2 agent file of a test machine may still name the old ID: it reads as claude-code. The one alias by name.
const RENAMED_CLIENTS: Readonly<Record<string, string>> = { "claude-code-hooks": "claude-code" };
export function agentOf(file: AgentFile): Agent {
  if (file.schema === 2) return Object.hasOwn(RENAMED_CLIENTS, file.client) ? { ...file, client: RENAMED_CLIENTS[file.client]! } : file;
  const client = defaultClient();
  if (!client) throw new Error("an agent file of schema 1 needs a client with registerDefault in the catalogue (clients/), and there is none");
  return { ...file, client, does: file.does ?? "both" };
}
// true: the agent sends the session type Claude Code record: it has a reader, a load preset, and an add preset.
export const sendsClaudeCodeRecords = (agent: Agent): agent is ClaudeCodeAgent => !!agent.reader && !!agent.load && !!agent.add;
// true: the agent file has a reader of Claude Code records, whatever its client. The readers of a handbook, the Connection
// tab, gcontext list, and gcontext doctor key on it, not on the name of the client.
export const hasClaudeCodeReader = (agent: Agent): agent is Agent & { reader: z.infer<typeof ClaudeCodeReader> } => agent.reader?.name === "claude-code";
export const sends = (agent: Pick<Agent, "does">) => agent.does === "send" || agent.does === "both";
export const reads = (agent: Pick<Agent, "does">) => agent.does === "read" || agent.does === "both";
// The does of an agent with one flow switched: read is Read, send is Write.
export const doesOf = (read: boolean, send: boolean): Does => read && send ? "both" : read ? "read" : send ? "send" : "none";
const DOES_WORDS: Record<Does, string> = { both: "read and send", read: "read", send: "send", none: "paused" };
// One line about an agent, for gcontext list and gcontext doctor.
export const agentLine = (agent: Agent) => `${agent.id} (${agent.label}): ${agent.client}, ${DOES_WORDS[agent.does]}`
  + (hasClaudeCodeReader(agent) ? `, load ${agent.load}, add ${agent.add}, project ${agent.reader.project} on its machine` : "");

export const agentsFolder = (name: string) => join(instancePaths(name).root, "agents");
export const recordsFolder = (name: string) => join(instancePaths(name).root, "records");

function parseAgent(file: string): Agent {
  let raw: unknown;
  try { raw = JSON.parse(readFileSync(file, "utf8")); } catch (error) { throw new Error(`${file} is not JSON: ${(error as Error).message}`); }
  const parsed = AgentFile.safeParse(raw);
  if (!parsed.success) throw new Error(`${file}: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "the root"}: ${issue.message}`).join("; ")}`);
  if (parsed.data.reader && !isAbsolute(parsed.data.reader.project)) throw new Error(`${file}: reader.project must be an absolute path`);
  if (parsed.data.reader && !isAbsolute(parsed.data.reader.records)) throw new Error(`${file}: reader.records must be an absolute path`);
  return agentOf(parsed.data);
}

// The IDs of the agent files of a handbook.
export function agentIds(name: string): string[] {
  const folder = agentsFolder(name);
  return existsSync(folder) ? readdirSync(folder).filter((file) => file.endsWith(".json") && NAME.test(file.slice(0, -5))).map((file) => file.slice(0, -5)).sort() : [];
}

// One agent file, or undefined when it does not exist. A file that does not fit throws, and the error names the field.
export function readAgent(name: string, id: string): Agent | undefined {
  if (!NAME.test(id)) return undefined;
  const file = join(agentsFolder(name), `${id}.json`);
  return existsSync(file) ? parseAgent(file) : undefined;
}

// The agents of a handbook. A file that does not read goes to broken with its reason: it does not stop the others.
export function handbookAgents(name: string): { agents: Agent[]; broken: Array<{ id: string; error: string }> } {
  const agents: Agent[] = [];
  const broken: Array<{ id: string; error: string }> = [];
  for (const id of agentIds(name)) {
    try { const agent = readAgent(name, id); if (agent) agents.push(agent); }
    catch (error) { broken.push({ id, error: error instanceof Error ? error.message : String(error) }); }
  }
  return { agents, broken };
}

// Makes or updates the agent file of one agent (POST /agents/<name>). A value with no client is the register of gcontext
// connect: schema 1, as before, so a connect of an earlier version reads the answer. A value with a client gives schema 2.
// An agent of a client of the session type Claude Code record (or of schema 1) gets its reader and presets.
// A Claude Code agent keeps the presets of its file: the server keeps the choice of each agent, and a switch of preset is
// a change on the server. A value with no label keeps the label of the file, else the label is the ID. A file that does
// not read is replaced: the register is its fix. A register that changes nothing writes nothing: the plugin of Claude
// Code registers at each start, and the time of the file stays the time
// of the last change.
export function saveAgent(name: string, value: { id: string; label?: string; project?: string; client?: string; does?: Does }): AgentFile {
  const file = join(agentsFolder(name), `${value.id}.json`);
  let current: Agent | undefined, written: AgentFile | undefined;
  try {
    current = readAgent(name, value.id);
    written = current && AgentFile.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch { current = undefined; written = undefined; }
  const claude = value.client === undefined || sendsRecords(value.client);
  if (claude && (!value.project || !isAbsolute(value.project))) throw new Error("The project folder must be an absolute path.");
  const label = value.label ?? current?.label ?? value.id;
  const options = claude ? { reader: { name: "claude-code", project: value.project, records: recordsFolder(name) }, load: current?.load ?? DEFAULT_LOAD, add: current?.add ?? DEFAULT_ADD } : {};
  // A register keeps the switches Automatic capture, Handbook copy, and Change files of the agent: the person sets them on
  // the page, not the agent. A register with no client (gcontext connect) also keeps Read and Write: its body has no does.
  // A register with a client names does, and that does wins.
  const automatic = { ...(current?.automatic && { automatic: true }), ...(current?.copy && { copy: true }), ...(current?.changeFiles && { changeFiles: true }) };
  const kept = value.client === undefined && current && current.does !== "both" ? { does: current.does } : {};
  const agent = AgentFile.parse(value.client === undefined
    ? { schema: 1, id: value.id, label, ...options, ...automatic, ...kept }
    : { schema: 2, id: value.id, label, client: value.client, does: value.does, ...options, ...automatic });
  if (written && isDeepStrictEqual(written, agent)) return agent;
  mkdirSync(agentsFolder(name), { recursive: true, mode: 0o700 });
  writeJson(file, agent);
  return agent;
}

// The switch Automatic capture of one agent, from the Connection tab: on writes automatic: true in its agent file, off
// takes the field out. The other fields stay. A file that does not read, or no agent, throws.
export const setAutomatic = (name: string, id: string, on: boolean): AgentFile => setSwitch(name, id, "automatic", on);
// The switch Handbook copy of one agent, from the Connection tab, the same way: copy: true, or no field.
export const setCopy = (name: string, id: string, on: boolean): AgentFile => setSwitch(name, id, "copy", on);
// The switch Change files of one agent, from the Connection tab, the same way: changeFiles: true, or no field.
export const setChangeFiles = (name: string, id: string, on: boolean): AgentFile => setSwitch(name, id, "changeFiles", on);
// The switches Read and Write of one agent, from its card on the Agents tab: flow read is Read, send is Write. It changes
// does in the agent file and keeps every other field. The switches Automatic capture, Handbook copy, and Change files keep
// their values: an off flow only makes them wait. A file of schema 1 keeps does only when it is not both.
export function setFlow(name: string, id: string, flow: "read" | "send", on: boolean): AgentFile {
  const agent = readAgent(name, id);
  if (!agent) throw new Error(`No agent ${id} for the handbook ${name}.`);
  const does = doesOf(flow === "read" ? on : reads(agent), flow === "send" ? on : sends(agent));
  const file = join(agentsFolder(name), `${id}.json`);
  const { does: _old, ...rest } = AgentFile.parse(JSON.parse(readFileSync(file, "utf8")));
  const next = AgentFile.parse(rest.schema === 1 && does === "both" ? rest : { ...rest, does });
  writeJson(file, next);
  return next;
}
function setSwitch(name: string, id: string, key: "automatic" | "copy" | "changeFiles", on: boolean): AgentFile {
  if (!readAgent(name, id)) throw new Error(`No agent ${id} for the handbook ${name}.`);
  const file = join(agentsFolder(name), `${id}.json`);
  const { [key]: _old, ...rest } = AgentFile.parse(JSON.parse(readFileSync(file, "utf8")));
  const next = AgentFile.parse(on ? { ...rest, [key]: true } : rest);
  writeJson(file, next);
  return next;
}
