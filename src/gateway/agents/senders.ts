// Who sent a session (item 6): the agent of a session row, so the
// viewer shows the agent and not the reader word. A Claude Code record is in the records folder of the agent that sent
// it (POST /records/<name>/<agent>). A session package names its agent by its label (POST /text/<name>/<agent>). A
// request of Ask is "you". The capture and the Preanalyse use the same agent for the attribute agent of their trace
// (src/gateway/otlp.ts). Reads the agent files only, no model call.
import { readClients } from "./clients.js";
import { handbookAgents, hasClaudeCodeReader, sends, type Agent } from "./presets.js";
import { claudeProjectRecords } from "../../readers/claude-code/records.js";
import type { SavedInput } from "../../readers/inputs.js";

// id and client: when an agent file of the handbook has this label. A request has the label "you".
export type SessionAgent = { id?: string; label: string; client?: string };
export type Senders = { byInput: (input: SavedInput) => SessionAgent | undefined; byLabel: (label: string) => SessionAgent };

// The senders of one handbook, read once for a listing.
export async function sendersOf(instance: string): Promise<Senders> {
  let agents: Agent[] = [];
  try { agents = handbookAgents(instance).agents; } catch { agents = []; }
  let clients: Map<string, string>;
  try { clients = new Map(readClients().clients.map((client) => [client.id, client.name])); } catch { clients = new Map(); }
  const of = (agent: Agent): SessionAgent => ({ id: agent.id, label: agent.label, client: clients.get(agent.client) ?? agent.client });
  const byLocation = new Map<string, SessionAgent>();
  for (const agent of agents.filter((item) => hasClaudeCodeReader(item) && sends(item))) {
    try {
      const { location } = await claudeProjectRecords(agent.reader!.project, agent.reader!.records);
      if (!byLocation.has(location)) byLocation.set(location, of(agent));
    } catch { /* A records folder that does not read: the rows show no agent. */ }
  }
  return {
    byInput: (input) => byLocation.get(input.location),
    byLabel: (label) => { const agent = agents.find((item) => item.label === label) ?? agents.find((item) => item.id === label); return agent ? of(agent) : { label }; },
  };
}

// The agent of one row: a request is you; a package names its agent; else the agent of the records folder.
export function rowAgent(senders: Senders, input: SavedInput, facts: { request?: true; sender?: string }): SessionAgent | undefined {
  if (facts.request) return { label: "you" };
  if (facts.sender) return senders.byLabel(facts.sender);
  return senders.byInput(input);
}

// The label of the agent of one session, for a trace. A read that fails gives none: it never fails a capture.
export async function agentLabel(instance: string, input: SavedInput, facts: { request?: true; sender?: string }): Promise<string | undefined> {
  try { return rowAgent(await sendersOf(instance), input, facts)?.label; } catch { return undefined; }
}
