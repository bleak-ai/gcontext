// The public listener of gcontext serve: a second
// plain HTTP server, next to the listener of the tailnet, for a chat app on the internet (a connector of claude.ai). A
// tunnel (Cloudflare) gives it a public name. It listens on 127.0.0.1 only, on GCONTEXT_PUBLIC_PORT, in one of two modes:
//   login     GCONTEXT_OIDC_CLIENT_ID, GCONTEXT_OIDC_CLIENT_SECRET, GCONTEXT_ALLOWED_EMAILS, and GCONTEXT_PUBLIC_ADDRESS
//             are set (GCONTEXT_OIDC_ISSUER is Google by default). The door needs a token of the login (oauth.ts).
//             GCONTEXT_PUBLIC_NO_LOGIN is ignored.
//   no login  no login value and GCONTEXT_PUBLIC_NO_LOGIN=1 (phase A): the agent name in the address is the secret.
// Else it stays closed, and the output says why.
// It answers the door of mcp.ts, POST /mcp/<name>/<agent>, for a registered agent (Read on or off), of a client that declares
// public in its client file (src/gateway/agents/clients.ts). GET there gets 405, as on the door of the tailnet. With the
// login it also answers the addresses of the login (oauth.ts), and the door first needs a token for that door: a
// missing, wrong, old, or other token, an unknown handbook, an unknown agent, and an agent of a client with no public all
// get the same 401. With no login they get the same 404. Every other address gets the same 404, so the port shows no
// name. This module imports only the door, the login, and the agent lookup: never the routes of the tailnet listener
// (routes.ts), the viewer, or the routes of the clients (client-routes.ts). The listener of the tailnet does not change.
// No model call. Nothing here writes a request, a header, or a token to the output.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isPublic } from "../agents/clients.js";
import { readAgent, type Agent } from "../agents/presets.js";
import { NAME } from "../state/paths.js";
import { readSettings, type Settings } from "../state/settings.js";
import { HttpError, pathParts, send } from "./http.js";
import { mcpRoute } from "./mcp.js";
import { doorGrant, loginOf, oauthRoute, unauthorized, type Login } from "./oauth.js";

const UNKNOWN = { error: "Unknown address." };
const unknown = (res: ServerResponse) => send(res, 404, UNKNOWN);

// The handbook and the agent of a public door, or undefined for every reason alike.
function publicDoor(name: string, id: string): { settings: Settings; agent: Agent } | undefined {
  if (!NAME.test(name) || !NAME.test(id)) return undefined;
  let settings: Settings, agent: Agent | undefined;
  try { settings = readSettings(name); agent = readAgent(name, id); } catch { return undefined; }
  // An agent with its Read off still gets its door: the tools answer that reading is off (mcp.ts), and report works
  // while its Write is on.
  if (!agent || !isPublic(agent.client)) return undefined;
  return { settings, agent };
}

// One request of the public listener. login: the login of the listener, or undefined with no login.
export async function publicRoute(req: IncomingMessage, res: ServerResponse, login?: Login): Promise<void> {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (login && await oauthRoute(req, res, login, (name, id) => !!publicDoor(name, id))) return;
    const [, route, name = "", id = "", ...rest] = pathParts(url);
    const isDoorPath = route === "mcp" && !!name && !!id && !rest.length;
    if (!isDoorPath) { unknown(res); return; }
    const found = publicDoor(name, id);
    if (login && (!found || !doorGrant(req, login, name, id))) { unauthorized(res, login, url.pathname); return; }
    if (!found) { unknown(res); return; }
    await mcpRoute(req, res, name, found.settings, found.agent);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    // A body over its limit is not read to its end (http.ts): the connection closes after the answer.
    if (status === 413 && !res.headersSent) res.setHeader("Connection", "close");
    send(res, status, { jsonrpc: "2.0", error: { code: -32000, message: error instanceof Error ? error.message : String(error) }, id: null });
  }
}

// The state of the public listener from the environment: off (no GCONTEXT_PUBLIC_PORT), closed with its reason, or the
// port to open with its login (undefined: no login). ignored: a line about GCONTEXT_PUBLIC_NO_LOGIN in login mode.
export function publicPort(env: NodeJS.ProcessEnv = process.env): { port: number; login?: Login; ignored?: string } | { closed: string } | undefined {
  const raw = (env.GCONTEXT_PUBLIC_PORT ?? "").trim();
  if (!raw) return undefined;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1 || port > 65535) return { closed: `GCONTEXT_PUBLIC_PORT is ${raw}, not a port from 1 to 65535.` };
  const login = loginOf(env);
  if (login && "missing" in login) return { closed: `the login lacks ${login.missing.join(", ")}.` };
  if (login) return { port, login, ...(env.GCONTEXT_PUBLIC_NO_LOGIN && { ignored: " GCONTEXT_PUBLIC_NO_LOGIN is ignored: the login is on." }) };
  if (env.GCONTEXT_PUBLIC_NO_LOGIN !== "1") {
    return { closed: "it has no login. Set GCONTEXT_OIDC_CLIENT_ID, GCONTEXT_OIDC_CLIENT_SECRET, GCONTEXT_ALLOWED_EMAILS, and GCONTEXT_PUBLIC_ADDRESS for the login, or GCONTEXT_PUBLIC_NO_LOGIN=1 to open it with the agent name as the secret." };
  }
  return { port };
}

// Starts the public listener when the environment asks for it, and says so on the output of the server. undefined: no
// listener.
export function startPublic(): Server | undefined {
  const state = publicPort();
  if (!state) return undefined;
  if ("closed" in state) { console.error(`gcontext serve: GCONTEXT_PUBLIC_PORT is set, but the public listener stays closed: ${state.closed}`); return undefined; }
  const { login } = state;
  const server = createServer((req, res) => {
    publicRoute(req, res, login).catch(() => send(res, 500, { error: "The server failed." }));
  });
  server.on("error", (error) => console.error(`gcontext serve: the public listener on 127.0.0.1:${state.port} did not start: ${error.message}`));
  server.listen(state.port, "127.0.0.1", () => {
    const mode = login
      ? `With login: the door needs a token. Sign-in by ${login.issuer}, for ${login.emails.size} allowed email${login.emails.size === 1 ? "" : "s"}. Public address ${login.public}.${state.ignored ?? ""}`
      : "No login: the agent name is the secret (GCONTEXT_PUBLIC_NO_LOGIN=1).";
    console.log(`gcontext serve: the public listener: http://127.0.0.1:${state.port}/ answers only POST /mcp/<name>/<agent> for an agent of a client with public${login ? ", and the addresses of the login" : ""}. ${mode}`);
  });
  return server;
}
