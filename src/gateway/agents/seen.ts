// What the server saw each agent do: <state folder>/seen/<agent>.json. For each kind of call, the last time and the count.
// It is the proof that the client of an agent works (the Connection tab of the viewer). It is not in agents/, so the
// list of the agent files never reads it.
//   register  POST /agents/<name> (routes.ts)
//   start     the SessionStart hook of a Claude Code agent (clients/claude-code/server.ts), and the copy of a
//             handbook text (clients/chat-copy/server.ts). A client logs through the tool seen of the contract.
//   read      the PostToolUse hook of the read tool of the door (clients/claude-code/server.ts), and a tools/call through the door with the
//             agent in its address, /mcp/<name>/<agent> (mcp.ts)
//   send      POST /records (records.ts) and POST /text (text.ts)
// The status line calls every second: it is not logged. Only gcontext serve writes the log, in one process: the counts
// stay in memory, and the file of an agent is written at most once in WRITE_EVERY milliseconds. The first call after a
// quiet time is written at once; the calls after it wait for a timer. The process writes the rest when it exits. A crash
// loses the counts of a few seconds. Each write goes through a temporary file, so a reader never sees half a file.
// The Connection view reads seenNow: the counts in memory, which also hold the counts that wait for the timer, so the
// Test of an agent sees a call within its 2 second poll. In gcontext serve the routes and the viewer actions load this
// file as two module copies (the config bundle of Vite, and tsImport of viewer/server/route.ts), so the counts in memory
// live on globalThis: both copies use the same map.
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { writeJson } from "../load/state.js";
import { instancePaths } from "../state/paths.js";

export const SEEN_KINDS = ["register", "start", "read", "send"] as const;
export type SeenKind = typeof SEEN_KINDS[number];
const SeenCall = z.object({ last: z.string(), count: z.number().int().nonnegative() });
export type SeenCall = z.infer<typeof SeenCall>;
export type Seen = Partial<Record<SeenKind, SeenCall>>;
const SeenFile = z.object({ schema: z.literal(1), agent: z.string(), calls: z.partialRecord(z.enum(SEEN_KINDS), SeenCall) });

export const WRITE_EVERY = 5000;
export const seenFolder = (name: string) => join(instancePaths(name).root, "seen");
const seenFile = (name: string, agent: string) => join(seenFolder(name), `${agent}.json`);

// The log of one agent. A missing file, or a file that does not read, gives no calls.
export function readSeen(name: string, agent: string): Seen {
  const file = seenFile(name, agent);
  if (!existsSync(file)) return {};
  try { return SeenFile.parse(JSON.parse(readFileSync(file, "utf8"))).calls; } catch { return {}; }
}

type Entry = { name: string; agent: string; calls: Seen; written: number; dirty: boolean; timer?: NodeJS.Timeout };
const shared = globalThis as unknown as Record<symbol, unknown>;
const ENTRIES = Symbol.for("gcontext.seen.entries"), EXIT = Symbol.for("gcontext.seen.exit");
const entries = (shared[ENTRIES] ??= new Map<string, Entry>()) as Map<string, Entry>;
const keyOf = (name: string, agent: string) => `${name}/${agent}`;

// The calls of one agent as the server knows them now: the counts in memory of this process, else the log file.
export function seenNow(name: string, agent: string): Seen {
  const entry = entries.get(keyOf(name, agent));
  return entry ? structuredClone(entry.calls) : readSeen(name, agent);
}

function flush(entry: Entry): void {
  if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
  if (!entry.dirty) return;
  entry.written = Date.now();
  entry.dirty = false;
  try {
    mkdirSync(seenFolder(entry.name), { recursive: true, mode: 0o700 });
    writeJson(seenFile(entry.name, entry.agent), { schema: 1, agent: entry.agent, calls: entry.calls });
  } catch (error) {
    // The log never fails a call of an agent.
    process.stderr.write(`gcontext serve: the log of ${entry.name}/${entry.agent} is not written: ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

// The remove of an agent (src/gateway/server/agent-remove.ts): the counts in memory go with no write, and the log file
// goes, so a timer that waits does not write it again.
export function forgetSeen(name: string, agent: string): void {
  const entry = entries.get(keyOf(name, agent));
  if (entry?.timer) clearTimeout(entry.timer);
  entries.delete(keyOf(name, agent));
  rmSync(seenFile(name, agent), { force: true });
}

// The remove of a handbook (src/gateway/server/handbook-remove.ts): the counts in memory of all its agents go with no
// write, so a timer that waits, or the exit of the process, does not make its state folder again.
export function forgetHandbookSeen(name: string): void {
  for (const [key, entry] of entries) {
    if (entry.name !== name) continue;
    if (entry.timer) clearTimeout(entry.timer);
    entries.delete(key);
  }
}

// One call of an agent that the server answered. The name and the agent passed the name rules of the address.
export function markSeen(name: string, agent: string, kind: SeenKind): void {
  const key = keyOf(name, agent);
  let entry = entries.get(key);
  if (!entry) {
    // The counts of an earlier run of the server go on.
    entry = { name, agent, calls: readSeen(name, agent), written: 0, dirty: false };
    entries.set(key, entry);
  }
  entry.calls[kind] = { last: new Date().toISOString(), count: (entry.calls[kind]?.count ?? 0) + 1 };
  entry.dirty = true;
  const wait = entry.written + WRITE_EVERY - Date.now();
  if (wait <= 0) { flush(entry); return; }
  const waiting = entry;
  waiting.timer ??= setTimeout(() => flush(waiting), wait).unref();
}

// gcontext serve ends with process.exit on SIGTERM (Vite), so the exit event writes the counts that wait. One handler for
// the process, also with two module copies.
if (!shared[EXIT]) {
  shared[EXIT] = true;
  process.on("exit", () => { for (const entry of entries.values()) flush(entry); });
}
