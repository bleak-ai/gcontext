// The routes of gcontext serve for the agents that connect to a handbook on this server, next to the viewer. The viewer
// config (viewer/vite.config.ts) adds them only when gcontext serve starts it. handbook/agents/contract/ is the contract of the
// register, the read, and the send for any client.
//   POST /agents/<name>             the register: make or update the agent file of one agent. Many agents for a handbook
//   DELETE /agents/<name>/<agent>   the remove of one agent: its agent file and its log go, its sessions stay (agent-remove.ts)
//   DELETE /handbooks/<name>        the remove of one handbook: its state folder goes, and its handbook folder when
//                                   gcontext made it (handbook-remove.ts)
//   POST /text/<name>/<agent>       the send of the conventions: the text of one session (text.ts)
//   POST /records/<name>/<agent>    the raw record of one session, kept whole lines only
//   POST /mcp/<name>                the MCP door: list, read, search. Its write tools refuse: no agent
//   POST /mcp/<name>/<agent>        the same door for one registered agent: the server logs its reads. With its Read
//                                   off, the door starts and each tool answers that reading is off
//   POST /mcp/project               the door by project, for the Claude Code plugin: the header x-gcontext-project
//                                   names the project folder, and the server finds the handbook and the agent
//                                   (mcp.ts, projectDoor). With no such header it stays the door of a handbook named
//                                   project.
//   PUT /packages/<name>/<session>  one session package of a package handbook, written one time (packages.ts)
//   GET /rules/<name>               the rules of a handbook and their version, for its agent (rules-route.ts)
//   PUT /rules/<name>               the rules from its agent: the first rules (Start a handbook), or a replace with the
//                                   version that it read in if-match (rules-route.ts)
//   /<prefix>/...                   the addresses of a client that declares a prefix in its client file
//                                   (client-routes.ts, clients/index.ts)
// An unknown handbook or agent gets 404, with the register line for an agent. No route makes a model call. The server
// listens on 127.0.0.1 only; the tailnet (tailscale serve) is the gate. Each call that an agent makes is logged in
// <state folder>/seen/<agent>.json (src/gateway/agents/seen.ts): the register, the start text, the read, and the send.
import type { IncomingMessage, ServerResponse } from "node:http";
import { AGENT_ROUTES, defaultClient, sendsRecords } from "../agents/clients.js";
import { DOES, saveAgent, type Does } from "../agents/presets.js";
import { projectElsewhere } from "../agents/projects.js";
import { markSeen } from "../agents/seen.js";
import { NAME } from "../state/paths.js";
import { agentAt, body, connectionOf, handbookOf, HttpError, pathParts, sameOrigin, send } from "./http.js";
import { agentRemoveRoute } from "./agent-remove.js";
import { handbookRemoveAddress } from "./handbook-remove.js";
import { clientRoutes } from "./client-routes.js";
import { mcpRoute, projectDoor, PROJECT_HEADER } from "./mcp.js";
import { packageRoute } from "./packages.js";
import { recordRoute } from "./records.js";
import { rulesRoute } from "./rules-route.js";
import { textRoute } from "./text.js";

// POST /agents/<name> with { id, label, client, does, project }: the agent file of one agent (src/gateway/agents/presets.ts).
// A body with no client is the body of gcontext connect, { id, label, project }: the client with registerDefault in its
// client file, with an agent file of schema 1, as before. project is only for a client of the session type Claude Code
// record: the project folder on the machine of the agent. With no label, the label of the agent file stays, else the
// label is the ID. A second register with the same values writes nothing (saveAgent).
// Connect on the Agents tab is this register, from the page:
// a request with the Origin of another site gets 403, as for Remove. A project folder that an agent of another handbook
// has already gets 409: one folder, one handbook.
async function agentRoute(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  if (!sameOrigin(req)) throw new HttpError(403, "Connect the agent from the gcontext page of this server.");
  handbookOf(name);
  let value: { id?: unknown; label?: unknown; project?: unknown; client?: unknown; does?: unknown };
  try { value = JSON.parse((await body(req, 100_000)).toString("utf8")); } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, "The body must be JSON."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "The body must be a JSON object.");
  if (typeof value.id !== "string" || !NAME.test(value.id)) throw new HttpError(400, "The agent ID must use letters, digits, \".\", \"_\", and \"-\".");
  const label = typeof value.label === "string" && value.label.trim() ? value.label.trim().slice(0, 80) : undefined;
  if (value.client !== undefined && (typeof value.client !== "string" || !NAME.test(value.client) || value.client.length > 64)) {
    throw new HttpError(400, "The client must be a name of up to 64 characters: letters, digits, \".\", \"_\", and \"-\". For example curl.");
  }
  if (value.client !== undefined && !DOES.includes(value.does as Does)) throw new HttpError(400, "does must be read, send, both, or none.");
  if (value.client === undefined && !defaultClient()) throw new HttpError(400, "Name the client of the agent, for example curl: no client of this server takes a register with no client.");
  const claude = value.client === undefined || sendsRecords(value.client);
  if (claude && (typeof value.project !== "string" || !value.project.startsWith("/"))) throw new HttpError(400, "The project folder must be an absolute path.");
  if (!claude && value.project !== undefined) throw new HttpError(400, "project is only for a client whose agents send Claude Code records.");
  const other = claude ? projectElsewhere(name, value.project as string) : undefined;
  if (other) throw new HttpError(409, `The folder ${value.project as string} is connected to the handbook ${other.name} already (agent ${other.agent.id}). One folder goes to one handbook: remove that agent on the Agents tab of ${other.name} first.`);
  send(res, 200, saveAgent(name, { id: value.id, label, ...(claude && { project: value.project as string }),
    ...(value.client !== undefined && { client: value.client as string, does: value.does as Does }) }));
  markSeen(name, value.id, "register");
}

// One request: true when a route of this file answered it, false for the viewer.
export async function serverRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const [, route, name = "", agent = "", ...rest] = pathParts(url);
  if (await handbookRemoveAddress(req, res)) return true;
  if (!(AGENT_ROUTES as readonly string[]).includes(route ?? "")) return (await clientRoutes({ local: false }))(req, res);
  try {
    // The door takes the agent in its address or not: /mcp/<name> stays for the agents of an earlier gcontext connect.
    const parts = (route === "agents" && req.method !== "DELETE") || (route === "mcp" && !agent) || route === "rules" ? 1 : 2;
    if (rest.length || (parts === 1 ? agent !== "" || !name : !name || !agent)) throw new HttpError(404, "Unknown address.");
    if (route === "rules") await rulesRoute(req, res, name);
    else if (route === "agents" && req.method === "DELETE") await agentRemoveRoute(req, res, name, agent);
    else if (route === "agents") await agentRoute(req, res, name);
    else if (route === "text") await textRoute(req, res, name, agent, url.searchParams);
    else if (route === "records") await recordRoute(req, res, name, connectionOf(name, agent, "send"), url.searchParams);
    else if (route === "packages") await packageRoute(req, res, name, agent);
    else if (name === "project" && !agent && req.headers[PROJECT_HEADER] !== undefined) await projectDoor(req, res);
    // Any registered agent: with Read off the door still starts, and each tool answers that reading is off (mcp.ts).
    else if (agent) { const found = agentAt(name, agent, "any"); await mcpRoute(req, res, name, found.settings, found.agent); }
    else await mcpRoute(req, res, name, handbookOf(name));
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const text = error instanceof Error ? error.message : String(error);
    // A body over its limit is not read to its end (http.ts): the connection closes after the answer.
    if (status === 413 && !res.headersSent) res.setHeader("Connection", "close");
    if (route === "mcp") send(res, status, { jsonrpc: "2.0", error: { code: -32000, message: text }, id: null });
    else send(res, status, { error: text });
  }
  return true;
}
