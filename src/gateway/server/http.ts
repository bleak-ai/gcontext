// The helpers of the routes of gcontext serve (routes.ts): the answer, the body of a request, and the handbook and the
// agent of an address.
import type { IncomingMessage, ServerResponse } from "node:http";
import { readAgent, reads, sends, sendsClaudeCodeRecords, type Agent, type ClaudeCodeAgent } from "../agents/presets.js";
import { NAME } from "../state/paths.js";
import { readSettings, type Settings } from "../state/settings.js";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function send(res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8"): void {
  if (res.headersSent) { res.end(); return; }
  res.statusCode = status;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

// The body of a request, up to limit bytes. Over the limit it keeps no more bytes and fails at once with 413. It does
// not destroy the request: the answer goes out, and closes the connection (routes.ts), so a client that keeps its
// connections open does not send its next request on a broken one.
export function body(req: IncomingMessage, limit: number): Promise<Buffer<ArrayBuffer>> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const take = (chunk: Buffer) => {
      size += chunk.length;
      if (size <= limit) { chunks.push(chunk); return; }
      req.off("data", take);
      req.resume();
      chunks.length = 0;
      fail(new HttpError(413, `The request is larger than ${Math.round(limit / 1_000_000)} MB.`));
    };
    req.on("data", take);
    req.once("end", () => done(Buffer.concat(chunks)));
    req.once("error", fail);
    // A client that goes away before the end of its body: the promise must not wait for ever.
    req.once("close", () => fail(new HttpError(400, "The request ended before its body.")));
  });
}

// The settings of a handbook of this server.
export function handbookOf(name: string): Settings {
  if (!NAME.test(name)) throw new HttpError(404, `No handbook ${name} on this server.`);
  try { return readSettings(name); } catch { throw new HttpError(404, `No handbook ${name} on this server.`); }
}

// The settings of a handbook and one registered agent of it, for an address that reads or sends. An agent that did not
// register gets 404, and the message gives the register line (handbook/agents/contract/). An agent file that does not read
// gets 500 with its reason, and an agent that does not do what the address needs gets 403.
// need "any": any registered agent, for an address that the agent neither reads nor sends through, such as the handbook
// copy of the Claude Code client.
export function agentAt(name: string, id: string, need: "read" | "send" | "any"): { settings: Settings; agent: Agent } {
  const settings = handbookOf(name);
  if (!NAME.test(id)) throw new HttpError(404, `"${id}" is not an agent ID. Use letters, digits, ".", "_", and "-", and start with a letter or a digit.`);
  let agent: Agent | undefined;
  try { agent = readAgent(name, id); }
  catch (error) { throw new HttpError(500, `The agent file of ${id} on this server does not read. Register the agent again. ${error instanceof Error ? error.message : String(error)}`); }
  if (!agent) {
    throw new HttpError(404, `No agent ${id} for the handbook ${name}. Register it first: curl -X POST <server>/agents/${name} -H 'content-type: application/json' -d '{"id":"${id}","client":"curl","does":"${need}"}'. A Claude Code agent runs gcontext connect on its machine.`);
  }
  if (need !== "any" && (need === "send" ? !sends(agent) : !reads(agent))) {
    const state = agent.does === "none" ? "is paused: Read and Write are off" : `does ${agent.does} only, not ${need}`;
    throw new HttpError(403, `The agent ${id} ${state}. Turn on ${need === "read" ? "Read" : "Write"} on its card in gcontext, Agents tab, or register it again with "does": "${need}" or "both".`);
  }
  return { settings, agent };
}

// The settings of a handbook and one of its agents of the session type Claude Code record: the record sends, and the
// load of the Claude Code reader for the hooks of a client.
export function connectionOf(name: string, id: string, need: "read" | "send"): { settings: Settings; agent: ClaudeCodeAgent } {
  const { settings, agent } = agentAt(name, id, need);
  if (!sendsClaudeCodeRecords(agent)) throw new HttpError(409, `The agent ${id} of the client ${agent.client} has no reader of Claude Code records. Only an agent that sends Claude Code records has them.`);
  return { settings, agent };
}

// false: the request has the Origin of another site. No Origin (curl, a script) passes.
export const sameOrigin = (req: IncomingMessage) => !req.headers.origin || req.headers.origin === `http://${req.headers.host}` || req.headers.origin === `https://${req.headers.host}`;

// The answer of an error: the status of an HttpError, else 500, and the message as JSON. A body over its limit is not
// read to its end (body above): the connection closes after the answer.
export function fail(res: ServerResponse, error: unknown): void {
  const status = error instanceof HttpError ? error.status : 500;
  if (status === 413 && !res.headersSent) res.setHeader("Connection", "close");
  send(res, status, { error: error instanceof Error ? error.message : String(error) });
}

// The parts of the path of a request, decoded. A part that does not decode is "\0", which no route takes.
export const pathParts = (url: URL) => url.pathname.split("/").map((part) => { try { return decodeURIComponent(part); } catch { return "\0"; } });
