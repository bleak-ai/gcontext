// DELETE /agents/<name>/<agent>: the remove of one agent (handbook/agents/contract/). The maintainer, 2026-11-13: "can we add that we
// remove one also?". The server deletes the agent file agents/<agent>.json and the log seen/<agent>.json of the
// handbook, and ends the tokens of the login of its public door (oauth-store.ts), nothing else: the sessions that the
// agent sent (records, texts) stay in Sessions. After it, the server refuses the calls of the agent as for any agent
// that did not register. No model call.
//   200  { removed: <agent> }
//   403  a request with the Origin of another site: a page of another site must not remove through the browser of the
//        person.
//   404  no handbook <name>, an agent ID that does not fit the name rules, or no agent <agent>.
// gcontext serve answers it in routes.ts; gcontext viewer answers it too (viewer-routes.ts).
import { rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { agentIds, agentsFolder } from "../agents/presets.js";
import { forgetSeen } from "../agents/seen.js";
import { NAME } from "../state/paths.js";
import { handbookOf, HttpError, sameOrigin, send } from "./http.js";
import { endDoor } from "./oauth-store.js";

export async function agentRemoveRoute(req: IncomingMessage, res: ServerResponse, name: string, id: string): Promise<void> {
  if (req.method !== "DELETE") throw new HttpError(405, "DELETE only.");
  if (!sameOrigin(req)) throw new HttpError(403, "Remove the agent from the gcontext page of this server.");
  handbookOf(name);
  // The ID must fit the name rules and be an agent file of the handbook: no "/", no "..", no other file.
  if (!NAME.test(id) || !agentIds(name).includes(id)) throw new HttpError(404, `No agent ${id} for the handbook ${name}.`);
  rmSync(join(agentsFolder(name), `${id}.json`));
  forgetSeen(name, id);
  endDoor(name, id);
  send(res, 200, { removed: id });
}
