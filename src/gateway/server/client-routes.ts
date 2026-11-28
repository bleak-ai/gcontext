// The loader of the addresses of the clients. A client that
// declares a prefix in its client.json (src/gateway/agents/clients.ts) answers every address under it with the route
// of its server.ts. clients/index.ts lists the server.ts of each client as a static import, so the bundle of the Vite
// config and npm run check follow it. The core gives each route the tools of ClientTools as an argument, so a client
// never imports a second copy of the core.
//   gcontext serve   the routes of every client with a prefix (routes.ts).
//   gcontext viewer  only the routes of a client with local: true (viewer-routes.ts), for a local handbook.
// A client is left out with its reason, and the server goes on: a client file that does not read or claims a prefix
// that it may not own (readClients), a prefix with no server.ts in clients/index.ts, a server.ts with no route, or a
// server.ts that throws when it loads. The reasons go to the error output of the server, once, at the first request. A
// route that throws answers its error; the server goes on. No model call.
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { SERVERS } from "../../../clients/index.js";
import { CLIENTS_FOLDER, readClients, type ClientRoute, type ClientServer, type ClientTools, type LeftOut } from "../agents/clients.js";
import { LOAD_PRESETS, reads, sends } from "../agents/presets.js";
import { agentOfProject } from "../agents/projects.js";
import { markSeen } from "../agents/seen.js";
import { writeJson, type LoadConfig } from "../load/state.js";
import { dataDirectory, instancePaths } from "../state/paths.js";
import { nativeLoad } from "../../readers/claude-code/load/native.js";
import { agentAt, body, connectionOf, fail, handbookOf, HttpError, sameOrigin } from "./http.js";
import { files, text, type Door } from "./mcp.js";
import { rulesLines } from "./rules-lines.js";
import { kickoffRules } from "../state/start.js";

// The server.ts of each client, by client ID: a function that loads it.
export type ServerList = Readonly<Record<string, () => Promise<ClientServer>>>;
export type LoadedRoute = { id: string; prefix: string; local: boolean; route: ClientRoute; tools: ClientTools };

// The door of a handbook: its real folder and its exclude paths. A missing handbook folder throws 404.
const doorOf = (name: string): Door => {
  const settings = handbookOf(name);
  let root: string;
  try { root = realpathSync(settings.handbook); } catch { throw new HttpError(404, "The handbook folder does not exist on this server."); }
  return { root, exclude: settings.exclude };
};
const handbookFiles = (name: string) => {
  const door = doorOf(name), root = door.root;
  return files(door).sort((a, b) => (a < b ? -1 : 1)).flatMap((path) => {
    const content = text(join(root, path));
    return content === undefined ? [] : [{ path, text: content.replace(/\r\n/g, "\n") }];
  });
};
// The version of the files of the door: a hash of each path with its size and its change time, and of the exclude
// paths. A file that goes away between the list and its stat counts as gone.
const handbookVersion = (name: string) => {
  const door = doorOf(name);
  const hash = createHash("sha256").update(JSON.stringify(door.exclude));
  for (const path of files(door).sort((a, b) => (a < b ? -1 : 1))) {
    try { const stat = lstatSync(join(door.root, path)); hash.update(`\0${path}\0${stat.size}\0${stat.mtimeMs}`); } catch { continue; }
  }
  return hash.digest("hex").slice(0, 32);
};

// The tools of one client: the agent check knows the client.
export const toolsFor = (client: string): ClientTools => ({
  handbookFiles,
  handbookVersion,
  rules: rulesLines,
  kickoffRules,
  agent: (name, id, need) => {
    const { agent } = agentAt(name, id, need);
    if (agent.client !== client) throw new HttpError(409, `The agent ${id} uses the client ${agent.client}, not ${client}.`);
    return { id: agent.id, label: agent.label, does: agent.does, copy: agent.copy === true, reads: reads(agent), sends: sends(agent) };
  },
  seen: (name, agent, kind) => markSeen(name, agent, kind),
  readBody: (request, limit) => body(request, limit),
  claudeCodeLoad: (name, id, start) => {
    const { settings, agent } = connectionOf(name, id, "read");
    if (agent.client !== client) throw new HttpError(409, `The agent ${id} uses the client ${agent.client}, not ${client}.`);
    const text = Object.hasOwn(start, agent.load) ? start[agent.load] : undefined;
    if (!text) throw new HttpError(500, `The client ${client} has no start text for the load preset ${agent.load}.`);
    // The read records of each session stay in <state folder>/load/sessions/, as for a local load.
    const config: LoadConfig = { schema: 1, name, mode: LOAD_PRESETS[agent.load].mode, handbook: settings.handbook, project: agent.reader.project,
      stateDir: join(instancePaths(name).root, "load"), enabled: true };
    return (input, status) => nativeLoad(config, input, status, { start: text });
  },
  sameOrigin,
  error: (status, message) => new HttpError(status, message),
  projectAgent: (project) => {
    const found = agentOfProject(project, (agent) => agent.client === client);
    return found && { name: found.name, agent: found.agent.id };
  },
  file: (key) => {
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(key)) throw new Error(`"${key}" is not a key of a client file. Use small letters, digits, and "-".`);
    // A folder name with a dot first is never a handbook name, so the list of handbooks never reads it.
    const folder = join(dataDirectory(), ".server"), path = join(folder, `${client}-${key}.json`);
    return {
      read: () => { try { return JSON.parse(readFileSync(path, "utf8")) as unknown; } catch { return undefined; } },
      write: (value) => { mkdirSync(folder, { recursive: true, mode: 0o700 }); writeJson(path, value); },
    };
  },
});

const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

// The routes of the clients of a catalogue folder, and the clients that are left out of them with their reason. The
// left-out clients of the catalogue itself (readClients) are not repeated here: the Connection tab shows them.
export async function loadClientRoutes(folder = CLIENTS_FOLDER, servers: ServerList = SERVERS): Promise<{ routes: LoadedRoute[]; left: LeftOut[] }> {
  const routes: LoadedRoute[] = [];
  const left: LeftOut[] = [];
  const { clients } = readClients(folder);
  for (const client of clients) {
    const file = `${client.id}/server.ts`;
    const load = Object.hasOwn(servers, client.id) ? servers[client.id] : undefined;
    if (!client.prefix) {
      if (load) left.push({ file, reason: "the client has a server.ts and declares no prefix in its client.json" });
      continue;
    }
    if (!load) { left.push({ file, reason: `the client declares the prefix ${client.prefix}, and clients/index.ts has no server.ts for it` }); continue; }
    let server: ClientServer;
    try { server = await load(); } catch (error) { left.push({ file, reason: `server.ts throws when it loads: ${messageOf(error)}` }); continue; }
    if (typeof server?.route !== "function") { left.push({ file, reason: "server.ts exports no function route" }); continue; }
    routes.push({ id: client.id, prefix: client.prefix, local: client.local === true, route: server.route, tools: toolsFor(client.id) });
  }
  return { routes, left };
}

// One request for the routes of the clients: true when its address is under the prefix of a client, and that client
// answered it. A route that answers nothing gives 404.
export const clientRouter = (routes: LoadedRoute[]) => async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  const found = routes.find((item) => path === item.prefix || path.startsWith(`${item.prefix}/`));
  if (!found) return false;
  try {
    await found.route(req, res, found.tools);
    if (!res.headersSent) throw new HttpError(404, "Unknown address.");
  } catch (error) { fail(res, error); }
  return true;
};

// The router of the shipped catalogue, loaded once for the process. local: only the clients with local: true.
let loaded: Promise<LoadedRoute[]> | undefined;
export async function clientRoutes(options: { local: boolean }): Promise<(req: IncomingMessage, res: ServerResponse) => Promise<boolean>> {
  loaded ??= loadClientRoutes().then(({ routes, left }) => {
    for (const item of left) console.error(`gcontext: the client ${item.file} is left out: ${item.reason}.`);
    return routes;
  });
  const routes = await loaded;
  return clientRouter(options.local ? routes.filter((item) => item.local) : routes);
}
