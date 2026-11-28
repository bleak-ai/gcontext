// The ready marks of automatic capture. A client adds
// ?ready=<reason> to a send it already makes: the record send (POST /records) or the text send (POST /text, and the
// tool report of the door). The core keeps the mark and does not ask why: the reason is one short word of the client,
// for example ended. The core has no timer and no code of one client.
// A mark counts only for an agent with the switch Automatic capture on (automatic: true in its agent file). With the
// switch off, the core keeps nothing, so a later switch on does not capture old sends.
// The queue: one file for each mark in <state folder>/ready/. The worker of the server (viewer/server/automatic.ts)
// takes one mark at a time for the whole server, the oldest first, and moves it to ready/running/ while its capture
// runs, then to ready/done/ with its result. The last result of each session file is also in ready/sessions/, so the
// row of the session can show it. Nothing is deleted. No model call here.
import { randomBytes, createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import type { Agent } from "../agents/presets.js";
import { NAME, dataDirectory, hasRules, instancePaths } from "../state/paths.js";

// The reason word of a mark: small letters, digits, and -, up to 32 characters.
export const REASON = /^[a-z][a-z0-9-]{0,31}$/;
export const Mark = z.object({
  schema: z.literal(1), id: z.string().regex(/^[A-Za-z0-9._-]+$/), handbook: z.string().regex(NAME), agent: z.string().regex(NAME),
  // The session file on the server: a record of a Claude Code agent, or the package of a text.
  file: z.string().startsWith("/"), reason: z.string().regex(REASON), at: z.string(),
});
export type Mark = z.infer<typeof Mark>;
// The result of one mark, as the worker saves it in ready/done/ and ready/sessions/.
//   captured   a capture ran and its proposal is in the handbook (accepted), or it changed nothing (no-change).
//   nothing    no new message since the last capture, a discarded session, or the switch is off now: no capture.
//   failed     a refusal or a failed capture. error says why. The next mark of the session tries again.
export type MarkResult = { state: "captured" | "nothing" | "failed"; error?: string; dir?: string; status?: string; written?: string[]; ended: string };
export type SettledMark = Mark & { result: MarkResult };

const folder = (name: string) => resolve(instancePaths(name).root, "ready");
const digest = (value: string) => createHash("sha256").update(value).digest("hex").slice(0, 32);
const write = (file: string, value: unknown) => {
  writeFileSync(`${file}.next`, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${file}.next`, file);
};

// The reason of a send, from its query, or undefined with no ready. A reason that does not fit throws: the caller
// answers 400.
export function readyOf(query: URLSearchParams): string | undefined {
  const value = query.get("ready");
  if (value === null) return undefined;
  if (!REASON.test(value)) throw new Error("ready must be one short word: small letters, digits, and -, for example ended.");
  return value;
}

// Keeps one mark of a send that passed: "queued" when the agent has the switch on, "off" when it has not.
export function keepReady(name: string, agent: Agent, file: string, reason: string): "queued" | "off" {
  if (!agent.automatic) return "off";
  // The real path, as the session rows of the viewer name the file.
  try { file = realpathSync(file); } catch { /* The send wrote it; a missing file fails at the capture. */ }
  const at = new Date().toISOString();
  const id = `${at.replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
  mkdirSync(folder(name), { recursive: true, mode: 0o700 });
  write(resolve(folder(name), `${id}.json`), Mark.parse({ schema: 1, id, handbook: name, agent: agent.id, file, reason, at }));
  return "queued";
}

// The handbooks of the data folder: the folders with rules.
function handbooks(): string[] {
  const root = dataDirectory();
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory() && NAME.test(entry.name) && hasRules(entry.name)).map((entry) => entry.name);
}
function marksIn(dir: string): Mark[] {
  if (!existsSync(dir)) return [];
  const marks: Mark[] = [];
  for (const file of readdirSync(dir).filter((item) => item.endsWith(".json")).sort()) {
    try { marks.push(Mark.parse(JSON.parse(readFileSync(resolve(dir, file), "utf8")))); } catch { /* A file that does not read is no mark. */ }
  }
  return marks;
}
// The marks that wait, of every handbook of the server, the oldest first.
export const waitingMarks = (): Mark[] => handbooks().flatMap((name) => marksIn(folder(name))).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));

// The worker takes a mark: it moves to ready/running/. false: another process took it first.
export function takeMark(mark: Mark): boolean {
  const running = resolve(folder(mark.handbook), "running");
  mkdirSync(running, { recursive: true, mode: 0o700 });
  try { renameSync(resolve(folder(mark.handbook), `${mark.id}.json`), resolve(running, `${mark.id}.json`)); return true; } catch { return false; }
}
// The end of a mark: its result, in ready/done/ and as the last result of its session file.
export function settleMark(mark: Mark, result: Omit<MarkResult, "ended">): SettledMark {
  const settled: SettledMark = { ...mark, result: { ...result, ended: new Date().toISOString() } };
  const done = resolve(folder(mark.handbook), "done"), sessions = resolve(folder(mark.handbook), "sessions");
  mkdirSync(done, { recursive: true, mode: 0o700 });
  mkdirSync(sessions, { recursive: true, mode: 0o700 });
  const running = resolve(folder(mark.handbook), "running", `${mark.id}.json`);
  if (existsSync(running)) { write(running, settled); renameSync(running, resolve(done, `${mark.id}.json`)); }
  else write(resolve(done, `${mark.id}.json`), settled);
  write(resolve(sessions, `${digest(mark.file)}.json`), settled);
  return settled;
}
// At the start of the worker: a mark that was running when the server stopped waits again.
export function requeueRunning(): number {
  let count = 0;
  for (const name of handbooks()) {
    const running = resolve(folder(name), "running");
    for (const mark of marksIn(running)) {
      try { renameSync(resolve(running, `${mark.id}.json`), resolve(folder(name), `${mark.id}.json`)); count += 1; } catch { /* taken again */ }
    }
  }
  return count;
}
// The last result of the automatic capture of one session file, or undefined.
export function lastMark(name: string, file: string): SettledMark | undefined {
  const path = resolve(folder(name), "sessions", `${digest(file)}.json`);
  if (!existsSync(path)) return undefined;
  try { return JSON.parse(readFileSync(path, "utf8")) as SettledMark; } catch { return undefined; }
}
// The marks of one handbook that wait or run now, for the row of a session.
export function pendingFiles(name: string): Set<string> {
  return new Set([...marksIn(folder(name)), ...marksIn(resolve(folder(name), "running"))].map((mark) => mark.file));
}

// The file of a capture folder that says that the worker made it: the reason of its mark and its agent. The row and
// History show "automatic" with the text of the reason from the client file.
export const AUTOMATIC_FILE = "automatic.json";
export type AutomaticPart = { reason: string; agent: string; mark: string; at: string };
export function writeAutomatic(dir: string, mark: Mark): void {
  writeAutomaticPart(dir, { reason: mark.reason, agent: mark.agent, mark: mark.id, at: mark.at });
}
// The local automatic capture (src/gateway/auto/) writes the same file, with the agent "local".
export const writeAutomaticPart = (dir: string, part: AutomaticPart): void => write(resolve(dir, AUTOMATIC_FILE), part);
export function automaticOf(dir: string | undefined): AutomaticPart | undefined {
  if (!dir) return undefined;
  const path = resolve(dir, AUTOMATIC_FILE);
  if (!existsSync(path)) return undefined;
  try { return JSON.parse(readFileSync(path, "utf8")) as AutomaticPart; } catch { return undefined; }
}
