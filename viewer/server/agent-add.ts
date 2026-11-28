// Add an agent with a name, on the Connection tab: for a client with actions (clients/, src/gateway/agents/clients.ts),
// a client whose agent is a person at a page, and for a client that declares public, whose agent is a chat on another
// site that cannot register itself. Such a client needs no command on a machine, so the page registers its agent. The action writes the
// agent file as the register POST /agents/<name> does (saveAgent), on gcontext serve and on gcontext viewer alike. The
// tab shows the time of the agent file as the register. No model call.
//   label   the name that a person sees, for example ChatGPT. The ID of the agent comes from it: small letters, digits,
//           and "-", for example chatgpt.
// It refuses an unknown handbook, a client with no actions and no public, an empty name, a name with no letter or digit, and a name
// whose ID is an agent of the handbook already.
import { z } from "zod";
import { readClients } from "../../src/gateway/agents/clients.js";
import { agentIds, saveAgent } from "../../src/gateway/agents/presets.js";
import { NAME } from "../../src/gateway/state/paths.js";
import { readSettings } from "../../src/gateway/state/settings.js";

const Request = z.object({ instance: z.string().regex(NAME), client: z.string().min(1), label: z.string() });
export type AgentAddReply = { agent: string; label: string };

// The ID of an agent from its name: ChatGPT gives chatgpt, Claude app gives claude-app.
export const agentId = (label: string) => label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/, "");

export function addAgent(body: unknown): AgentAddReply {
  const parsed = Request.safeParse(body);
  if (!parsed.success) throw new Error("Name the handbook, the client, and the agent.");
  const { instance, client: clientId } = parsed.data;
  readSettings(instance);
  const client = readClients().clients.find((item) => item.id === clientId);
  if (!client) throw new Error(`The client ${clientId} is not in the catalogue.`);
  if (!client.actions?.length && !client.public) throw new Error(`The client ${client.name} connects with its command. Run the command where the agent runs.`);
  const label = parsed.data.label.trim().replace(/\s+/g, " ");
  if (!label) throw new Error("Give the agent a name, for example ChatGPT.");
  if (label.length > 80) throw new Error("The name has more than 80 characters.");
  const id = agentId(label);
  if (!id || !NAME.test(id)) throw new Error("The name needs a letter or a digit.");
  if (agentIds(instance).includes(id)) throw new Error(`The handbook has an agent ${id} already. Give another name.`);
  saveAgent(instance, { id, label, client: client.id, does: "both" });
  return { agent: id, label };
}
