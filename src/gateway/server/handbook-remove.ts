// DELETE /handbooks/<name>: the remove of one handbook (handbook/server/handbooks/remove.md). The maintainer, 2026-11-13:
// "Real delete". The body is { "confirm": "<name>" } with the name of the handbook. The server ends the logins of the
// public door of each agent (oauth-store.ts), deletes the handbook folder when gcontext made it, and deletes the state
// folder last. A handbook folder stays where it is when it is not strictly inside GCONTEXT_HANDBOOKS_DIR (for example a
// project repository of gcontext init), when it is that folder itself, when it is a link, or when another handbook uses
// it. All checks run before the first delete. While the state folder is there, the server still knows the handbook, so
// a failed delete leaves a handbook that the person can remove again. Remove does not touch a project folder or a chat
// app: the agents get 404 on each call after it. No model call.
//   200  { removed: <name>, handbook: "deleted" | "left", handbookPath: <path>, agents: [{ id, label?, project? }] }
//   400  a body that is not JSON.
//   403  a request with the Origin of another site: a page of another site must not remove through the browser of the
//        person.
//   404  no handbook <name>.
//   409  a capture runs (the lock file of the state folder), or confirm is not the name.
//   500  a delete fails.
// gcontext serve answers it in routes.ts; gcontext viewer answers it too (viewer-routes.ts).
import { existsSync, lstatSync, readdirSync, realpathSync, rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAbsolute, join, relative, resolve } from "node:path";
import { agentIds, readAgent } from "../agents/presets.js";
import { forgetHandbookSeen } from "../agents/seen.js";
import { dataDirectory, handbooksDirectory, instancePaths, NAME } from "../state/paths.js";
import { readSettings } from "../state/settings.js";
import { lockHeld } from "../state/lock.js";
import { body, fail, handbookOf, HttpError, pathParts, sameOrigin, send } from "./http.js";
import { endDoor } from "./oauth-store.js";

export type HandbookRemoveReply = {
  removed: string; handbook: "deleted" | "left"; handbookPath: string;
  agents: Array<{ id: string; label?: string; project?: string }>;
};

// true: child is strictly inside parent.
const inside = (parent: string, child: string) => { const rel = relative(parent, child); return !!rel && !rel.startsWith("..") && !isAbsolute(rel); };
const real = (path: string) => { try { return realpathSync(path); } catch { return undefined; } };

// The handbook folders of the other handbooks of this server, as real paths.
function otherFolders(name: string): string[] {
  const root = dataDirectory();
  const names = existsSync(root) ? readdirSync(root).filter((item) => NAME.test(item) && item !== name && existsSync(join(root, item, "settings.json"))) : [];
  return names.flatMap((item) => { try { const path = readSettings(item).handbook; return [real(path) ?? resolve(path)]; } catch { return []; } });
}

// The folder to delete, or undefined when the handbook folder stays. A missing folder inside the handbooks folder has
// nothing to delete, and counts as deleted.
function folderToDelete(name: string, path: string): { goes: boolean; target?: string } {
  const books = handbooksDirectory();
  if (!existsSync(path)) return { goes: inside(books, resolve(path)) };
  const root = real(books);
  if (!root || lstatSync(path).isSymbolicLink() || !lstatSync(path).isDirectory()) return { goes: false };
  const target = realpathSync(path);
  if (!inside(root, target)) return { goes: false };
  if (otherFolders(name).some((other) => other === target || inside(other, target) || inside(target, other))) return { goes: false };
  return { goes: true, target };
}

export async function handbookRemoveRoute(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (req.method !== "DELETE") throw new HttpError(405, "DELETE only.");
  if (!sameOrigin(req)) throw new HttpError(403, "Remove the handbook from the gcontext page of this server.");
  const settings = handbookOf(name);
  let value: unknown = {};
  const text = (await body(req, 10_000)).toString("utf8").trim();
  if (text) { try { value = JSON.parse(text); } catch { throw new HttpError(400, "The body must be JSON: { \"confirm\": \"<name>\" }."); } }
  const confirm = value && typeof value === "object" && !Array.isArray(value) ? (value as { confirm?: unknown }).confirm : undefined;
  if (confirm !== name) throw new HttpError(409, `Type the name of the handbook to remove it: the body must be { "confirm": "${name}" }.`);
  const paths = instancePaths(name);
  if (lockHeld(paths.lock)) throw new HttpError(409, `A capture runs on the handbook ${name}. Remove it when the capture ends.`);
  const folder = folderToDelete(name, settings.handbook);
  const agents = agentIds(name).map((id) => {
    try { const agent = readAgent(name, id); return { id, ...(agent && { label: agent.label }), ...(agent?.reader && { project: agent.reader.project }) }; }
    catch { return { id }; }
  });
  // The deletes. The state folder goes last.
  for (const agent of agents) endDoor(name, agent.id);
  forgetHandbookSeen(name);
  if (folder.target) rmSync(folder.target, { recursive: true });
  rmSync(paths.root, { recursive: true });
  send(res, 200, { removed: name, handbook: folder.goes ? "deleted" : "left", handbookPath: settings.handbook, agents } satisfies HandbookRemoveReply);
}

// One request of gcontext serve or gcontext viewer: true when the address is /handbooks/..., which this file answers.
export async function handbookRemoveAddress(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const [, route, name = "", ...rest] = pathParts(new URL(req.url ?? "/", "http://localhost"));
  if (route !== "handbooks") return false;
  try {
    if (rest.length || !name) throw new HttpError(404, "Unknown address.");
    await handbookRemoveRoute(req, res, name);
  } catch (error) { fail(res, error); }
  return true;
}
