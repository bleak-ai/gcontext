// POST /records/<name>/<agent>: the raw record of one session, sent by the Stop hook after each answer (the add preset
// whole-session). The body is a form with two parts: input, the hook input, and record, the file of the record. The
// server keeps it in <records>/projects/<project key>/<session>.jsonl, the shape of ~/.claude/projects/, so the
// claude-code reader of the agent reads it as it reads the records on the Mac. No model call.
// Claude Code writes the record while the hook sends it, so the last line can be half written. The server keeps whole
// lines only. Each send holds the full record, so the next send completes the half line, and a send after an outage
// holds everything.
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { ADD_PRESETS, type ClaudeCodeAgent } from "../agents/presets.js";
import { markSeen } from "../agents/seen.js";
import { keepReady, readyOf } from "../ready/marks.js";
import { claudeProjectRecords } from "../../readers/claude-code/records.js";
import { body, HttpError, send } from "./http.js";

// A record of one session can be large: tool output stays in it.
const LIMIT = 256 * 1024 * 1024;
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.jsonl$/;
// One write at a time for each file, so an older send that ends late cannot replace a newer one. The package address
// (packages.ts) uses the same queue.
const queues = new Map<string, Promise<unknown>>();
export async function oneAtATime<T>(file: string, run: () => Promise<T>): Promise<T> {
  const result = (queues.get(file) ?? Promise.resolve()).then(run, run);
  const settled = result.catch(() => undefined);
  queues.set(file, settled);
  try { return await result; } finally { if (queues.get(file) === settled) queues.delete(file); }
}

// The whole lines of bytes, written to file through a temporary file. A send that holds only a part of the kept record
// (an older send) changes nothing.
export async function keepRecord(file: string, bytes: Buffer): Promise<{ state: "written" | "unchanged" | "empty"; bytes: number }> {
  const whole = bytes.subarray(0, bytes.lastIndexOf(10) + 1);
  if (!whole.length) return { state: "empty", bytes: 0 };
  const run = async () => {
    if (existsSync(file)) {
      const current = await readFile(file);
      if (current.length >= whole.length && current.subarray(0, whole.length).equals(whole)) return { state: "unchanged" as const, bytes: current.length };
    }
    const next = `${file}.${randomUUID()}.next`;
    await writeFile(next, whole, { mode: 0o600 });
    await rename(next, file);
    return { state: "written" as const, bytes: whole.length };
  };
  return oneAtATime(file, run);
}

// ?ready=<reason>: the ready mark of the client (src/gateway/ready/marks.ts). The server keeps the record first, then
// the mark of its session file when the agent has the switch Automatic capture on. The answer says "ready": "queued"
// or "off". A record with no whole line keeps no mark.
export async function recordRoute(req: IncomingMessage, res: ServerResponse, name: string, { agent }: { agent: ClaudeCodeAgent }, query = new URLSearchParams()): Promise<void> {
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  if (!ADD_PRESETS[agent.add].record) throw new HttpError(409, `The add preset ${agent.add} of the agent ${agent.id} takes no record.`);
  let reason: string | undefined;
  try { reason = readyOf(query); } catch (error) { throw new HttpError(400, (error as Error).message); }
  const raw = await body(req, LIMIT);
  let form: FormData;
  try { form = await new Response(raw, { headers: { "content-type": String(req.headers["content-type"] ?? "") } }).formData(); }
  catch { throw new HttpError(400, "The body must be a form with the parts input and record."); }
  const input = form.get("input"), file = form.get("record");
  let hook: { session_id?: unknown };
  try { hook = JSON.parse(typeof input === "string" ? input : ""); } catch { throw new HttpError(400, "The part input must be the JSON of the hook."); }
  if (!file || typeof file === "string") throw new HttpError(400, "The part record must be a file.");
  // The file name of the record on the Mac, as Claude Code named it: <session>.jsonl.
  const fileName = FILE.test(file.name) ? file.name : typeof hook.session_id === "string" && FILE.test(`${hook.session_id}.jsonl`) ? `${hook.session_id}.jsonl` : undefined;
  if (!fileName) throw new HttpError(400, "The record has no session file name.");
  const { location } = await claudeProjectRecords(agent.reader.project, agent.reader.records);
  await mkdir(location, { recursive: true, mode: 0o700 });
  const kept = await keepRecord(join(location, fileName), Buffer.from(await file.arrayBuffer()));
  const ready = reason && kept.state !== "empty" ? keepReady(name, agent, join(location, fileName), reason) : undefined;
  send(res, 200, { record: fileName, ...kept, ...(ready && { ready }) });
  markSeen(name, agent.id, "send");
}
