// The addresses of gcontext viewer (viewer/vite.config.ts). gcontext viewer has no agent routes. It answers only what
// the actions of a client and Remove use on the page, so a local handbook has them too:
//   the addresses of each client with local: true in its client file (client-routes.ts)
//   POST /text/<name>/<agent>      the text send of the conventions (text.ts)
//   DELETE /agents/<name>/<agent>  the remove of one agent (agent-remove.ts)
//   DELETE /handbooks/<name>       the remove of one handbook (handbook-remove.ts)
// A send or a remove with the Origin of another site gets 403: a page of another site must not act through the browser
// of the person. gcontext serve answers all of them in routes.ts.
import type { IncomingMessage, ServerResponse } from "node:http";
import { agentRemoveRoute } from "./agent-remove.js";
import { clientRoutes } from "./client-routes.js";
import { handbookRemoveAddress } from "./handbook-remove.js";
import { fail, HttpError, pathParts, sameOrigin } from "./http.js";
import { textRoute } from "./text.js";

// One request: true when an address of this file answered it, false for the viewer.
export async function viewerRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  if (await (await clientRoutes({ local: true }))(req, res)) return true;
  if (await handbookRemoveAddress(req, res)) return true;
  const url = new URL(req.url ?? "/", "http://localhost");
  const [, route, name = "", agent = "", ...rest] = pathParts(url);
  const remove = route === "agents" && req.method === "DELETE";
  if (route !== "text" && !remove) return false;
  try {
    if (rest.length || !name || !agent) throw new HttpError(404, "Unknown address.");
    if (remove) { await agentRemoveRoute(req, res, name, agent); return true; }
    if (!sameOrigin(req)) throw new HttpError(403, "Send the text from the gcontext page of this server.");
    await textRoute(req, res, name, agent, url.searchParams);
  } catch (error) { fail(res, error); }
  return true;
}
