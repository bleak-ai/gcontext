// The gcontext command. It sets up a handbook, lists its sessions, makes its fact index, runs the Preanalyse of its
// sessions, captures a session into a proposal, accepts or rejects the proposal, starts the viewer, serves a handbook to
// agents on other machines, connects a project to such a server, moves the saved data of the sessions after a move
// (relocate), switches a project on and off (on, off, remove; project.ts), adds one line to a handbook (remember), and
// shows what a new handbook can start from (seed-input). help.ts holds the help. A command with no
// handbook name takes the handbook of the folder (handbook-here.ts). "gcontext hook" is not here: bin/gcontext.js runs
// the small hook module (src/readers/claude-code/load/run.ts). Only preanalyse, capture, and build (without --dry, with "factIndex": "claude" in settings.json) call the
// model, with "model" of settings.json, through the model runner (src/models/runner.ts). The default build makes the
// fact index by code, with no model call.
// Usage: gcontext <command> ..., or node bin/gcontext.js <command> ... from any folder.
import { spawn } from "node:child_process";
import { isMainThread } from "node:worker_threads";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD } from "../built.js";
import { agentLine, handbookAgents, hasClaudeCodeReader } from "../gateway/agents/presets.js";
import { captureLog } from "../gateway/auto/log.js";
import { acceptByItself, acceptCapture, acceptsByItself, additionLink, captureDir, captureId, captureSession, failStopped, rejectCapture, SECRET_WAIT } from "../gateway/capture-flow.js";
import { changeTitle, undoLast } from "../gateway/edit/changes.js";
import { callsOf, captureMode } from "../gateway/steps/mode.js";
import { USER_STOP } from "../gateway/extraction/trace.js";
import { build } from "../gateway/facts/build.js";
import { retryIndex } from "../gateway/index-retry.js";
import { relocate } from "../gateway/relocate.js";
import { firstIndexBlock, needsIndexUpdate } from "../gateway/facts/preparation.js";
import { load } from "../gateway/facts/ledger.js";
import { MAP_LANES, preanalysisOf, runPreanalyse } from "../gateway/preanalyse/preanalyse.js";
import type { RecordMap } from "../gateway/preanalyse/contract.js";
import { review } from "../gateway/proposal/addition.js";
import { paths } from "../gateway/state/handbook.js";
import { NAME, dataDirectory, existingInstance, instancePaths } from "../gateway/state/paths.js";
import { ignoreSince, readSettings, startsBefore } from "../gateway/state/settings.js";
import { pendingTraces } from "../gateway/timings.js";
import { inspectSource, openRefusal } from "../readers/capture-selection.js";
import { listInbox, type InboxRow } from "../readers/inbox.js";
import { readInputs } from "../readers/inputs.js";
import { inboxFolder } from "../readers/package/inbox.js";
import { runClientCommand } from "./client-commands.js";
import { doctor } from "./doctor.js";
import { handbookHere } from "./handbook-here.js";
import { commandHelp, mainHelp } from "./help.js";
import { initHandbook } from "./init.js";
import { loadCommand } from "./load.js";
import { localHandbooksHere, openHandbook } from "./open.js";
import { projectOff, projectOn, projectRemove } from "./project.js";
import { seedGuide, seedInput } from "./seed-input.js";

const REPO = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const VIEWER_PORT = 4320;

class UsageError extends Error {}

// The words of the command line: the positional words, and the flags. A flag of BOOLEAN takes no value.
const BOOLEAN = new Set(["dry", "no-load", "help", "all", "status-line", "before-since", "guide"]);
function parse(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index]!;
    if (item === "-h") { flags.help = true; continue; }
    // The text of gcontext remember can start with "--" or come after it: a flag has no space in its name.
    if (item === "--") { positional.push(...argv.slice(index + 1)); break; }
    if (!/^--[^\s=]+(=|$)/.test(item)) { positional.push(item); continue; }
    const [key, inline] = item.slice(2).split(/=(.*)/s, 2) as [string, string | undefined];
    if (BOOLEAN.has(key)) { flags[key] = true; continue; }
    const value = inline ?? argv[++index];
    if (value === undefined || value.startsWith("--")) throw new UsageError(`--${key} needs a value.`);
    flags[key] = value;
  }
  return { positional, flags };
}

// The flags of a command: the known ones only, and the positional words of its form.
function expect(command: string, positional: string[], flags: Record<string, string | true>, words: number, known: string[]) {
  const unknown = Object.keys(flags).filter((flag) => !known.includes(flag));
  if (unknown.length) throw new UsageError(`gcontext ${command} has no option --${unknown[0]}.`);
  if (positional.length !== words) throw new UsageError(`gcontext ${command} takes ${words === 0 ? "no name" : words === 1 ? "one word" : `${words} words`}. See gcontext --help.`);
}
// The words of a command of one handbook: its name first, or none for the handbook of this folder (handbook-here.ts), then
// the rest of its form.
function handbookWords(command: string, positional: string[], flags: Record<string, string | true>, rest: number, known: string[]): [string, ...string[]] {
  expect(command, positional, flags, positional.length === rest ? rest : rest + 1, known);
  return positional.length === rest ? [handbookHere(), ...positional] : positional as [string, ...string[]];
}
const isHandbook = (name: string) => NAME.test(name) && existsSync(instancePaths(name).settings);
const value = (flags: Record<string, string | true>, key: string) => (typeof flags[key] === "string" ? flags[key] as string : undefined);
const out = (text: string) => process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);

// The local day and time of an ISO time, for example 2026-10-30 07:10.
const when = (iso?: string) => {
  if (!iso) return "                ";
  const at = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
};

// gcontext list: the handbooks of the data folder, with their folder, their reader, and their fact index.
function list(): number {
  const root = dataDirectory();
  const names = existsSync(root) ? readdirSync(root).filter((name) => NAME.test(name) && statSync(join(root, name)).isDirectory()).sort() : [];
  const rows: string[] = [];
  for (const name of names) {
    const state = instancePaths(name);
    if (!existsSync(state.settings)) {
      if (existsSync(join(state.root, "config.md"))) rows.push(`${name}\n  a state folder of an earlier version. In the folder of the project, run: gcontext init ${name} --rules ${join(state.root, "config.md")}`);
      continue;
    }
    try {
      const settings = readSettings(name);
      const ledger = load(paths(name).ledger);
      // A handbook with a Claude Code agent file reads with the readers of its agents (gcontext connect). A file that does
      // not read is named, and the other agents go on.
      const { agents, broken } = handbookAgents(name);
      const claude = agents.filter(hasClaudeCodeReader);
      const reader = claude.length ? claude.map((agent) => `claude-code of the agent ${agent.id}, project ${agent.reader.project} on its machine, records ${agent.reader.records}`).join("\n              ")
        : broken.length ? "the agent files: one does not read (gcontext doctor)"
        : settings.reader.name === "claude-code" ? `claude-code, project ${settings.reader.project}` : `package, ${inboxFolder(name)}`;
      const connected = [...agents.map((agent) => `\n  agent       ${agentLine(agent)}`), ...broken.map((item) => `\n  agent       ${item.id}: the agent file does not read. ${item.error}`)].join("");
      const texts = existsSync(instancePaths(name).text) ? `\n  texts       ${instancePaths(name).text}` : "";
      rows.push(`${name}\n  handbook    ${settings.handbook}\n  reader      ${reader}${connected}${texts}\n  since       ${settings.since ?? "(all sessions)"}\n  model       ${settings.model}\n  fact index  ${ledger && ledger.firstBuild !== "open" ? `${ledger.entries.length} facts` : ledger ? `the first build did not finish: gcontext build ${name}` : `not built yet: gcontext build ${name}`}`);
    } catch (error) { rows.push(`${name}\n  problem: ${(error as Error).message}`); }
  }
  out(rows.length ? `${rows.length} ${rows.length === 1 ? "handbook" : "handbooks"} in ${root}:\n\n${rows.join("\n\n")}` : `No handbook in ${root} yet. Run gcontext init in the folder of the project.`);
  return 0;
}

// gcontext inbox <name>: one line for each session, the oldest first. all (--before-since): also the sessions from before
// since of settings.json.
async function inbox(name: string, all: boolean): Promise<number> {
  const { rows, hidden, since, locations } = await listInbox(name);
  const lines = rows.map((row) => {
    if (row.label === "problem") return `problem    ${row.path}\n           ${(row.reason ?? "").replace(/\s+/g, " ")}`;
    const head = `${row.label.padEnd(10)} ${when(row.startedAt)}  ${String(row.parts ?? 0).padStart(4)} entries  ${row.session}`;
    const title = row.title ? `\n           ${row.title}` : "";
    const proposal = row.proposal ? `\n           proposal ${row.proposal.id} (${row.proposal.status})`
      : row.failed ? `\n           last capture ${row.failed.status}, no proposal: ${row.failed.id}` : "";
    const reason = row.reason ? `\n           ${row.reason}` : "";
    return `${head}${title}${proposal}${reason}`;
  });
  const shown = rows.length === 1 ? "1 session" : `${rows.length} sessions`;
  out([
    `${shown} of ${name}, from ${locations.join(", ") || "no session folder"}.`,
    ...(since ? [`${hidden} ${hidden === 1 ? "session starts" : "sessions start"} before ${since} (since of settings.json) and do not show.`] : []),
    ...(lines.length ? ["", ...lines] : []),
    ...(rows.some((row) => row.label === "new") ? ["", `Capture one: gcontext capture ${name} <session>${all ? " --before-since" : ""}`] : []),
  ].join("\n"));
  return 0;
}

// The session of a capture or a Preanalyse: its ID or its path, as gcontext inbox prints them.
// hint: the command takes --before-since.
async function sessionRow(name: string, wanted: string, hint = false): Promise<InboxRow> {
  const { rows, since } = await listInbox(name);
  const found = rows.filter((row) => row.session === wanted || row.path === wanted);
  if (!found.length) throw new Error(`No session ${wanted} in the inbox of ${name}. A session that starts before since of settings.json does not show. See: gcontext inbox ${name}${hint && since ? `\nTake a session from before ${since}: gcontext capture ${name} ${wanted} --before-since` : ""}`);
  if (found.length > 1) throw new Error(`${wanted} names ${found.length} sessions. Use the session ID of gcontext inbox ${name}.`);
  return found[0]!;
}

// A session as its row names it: its title, else its ID, with the day and the time of its start.
const sessionName = (row: InboxRow) => `${row.title ?? row.session}${row.startedAt ? ` (${when(row.startedAt)})` : ""}`;
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 300);
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

type Outcome = { kind: "done" | "refused" | "failed"; text: string };
// One Preanalyse, as its line says it. It never throws: an error is a failed Preanalyse.
async function preanalyseRow(name: string, row: InboxRow): Promise<Outcome> {
  try {
    const saved = await runPreanalyse({ instance: name, input: row.input, path: row.path });
    if (saved.state === "done") return { kind: "done", text: "done" };
    const { characters, limit } = saved.size;
    if (saved.refused) return { kind: "refused", text: `refused (${(characters - limit).toLocaleString("en-US")} characters over ${limit.toLocaleString("en-US")})` };
    return { kind: "failed", text: `failed (${oneLine(saved.error ?? saved.errors?.join("; ") ?? "no reason")})` };
  } catch (error) { return { kind: "failed", text: `failed (${oneLine(error instanceof Error ? error.message : String(error))})` }; }
}

// gcontext preanalyse <name> [<session>]: the same code as the Preanalyse button of the viewer
// (src/gateway/preanalyse/preanalyse.ts), so the viewer shows each result. With no session: each session of gcontext
// inbox (since of settings.json applies) with no preanalysis, or with an older one (a done preanalysis whose session,
// source edit, reader, prompt, or answer shape changed). A failed, refused, or unfinished one does not run again by
// itself. With a session: that one again. One model call for each session, with no correction call and no retry. An
// input over the limit is refused before the call. The exit code is 1 when a Preanalyse failed.
async function preanalyse(name: string, wanted?: string): Promise<number> {
  const todo: InboxRow[] = [];
  const notes: string[] = [];
  if (wanted) {
    const row = await sessionRow(name, wanted);
    // A row with no state did not read (listInbox).
    if (!row.state) throw new Error(`The session does not read: ${row.reason}`);
    todo.push(row);
  } else {
    const { rows } = await listInbox(name);
    const inputs = await readInputs(name);
    let ready = 0;
    const kept: string[] = [];
    for (const row of rows) {
      if (!row.state) continue;
      const input = inputs.find((item) => item.id === row.input);
      let saved: RecordMap | undefined;
      // A preanalysis that does not read is no preanalysis: the session runs.
      try { saved = input && await preanalysisOf(name, input, row.path); } catch { saved = undefined; }
      if (!saved || saved.current === "older") todo.push(row);
      else if (saved.current === "ready") ready += 1;
      else kept.push(`  ${row.session}  ${sessionName(row)}: the last Preanalyse ${saved.current === "pending" ? "did not end" : saved.refused ? "was refused" : "failed"}`);
    }
    const unread = rows.filter((row) => !row.state).length;
    if (kept.length) notes.push(`Not run again: ${count(kept.length, "session")}. Run one again: gcontext preanalyse ${name} <session>`, ...kept);
    if (unread) notes.push(`${count(unread, "session")} ${unread === 1 ? "does" : "do"} not read and ${unread === 1 ? "has" : "have"} no Preanalyse. See: gcontext inbox ${name}`);
    if (!todo.length) {
      out([`Nothing to preanalyse in ${name}: ${rows.length ? `${count(ready, "session")} with a current preanalysis.` : "no session."}`, ...notes].join("\n"));
      return 0;
    }
  }
  process.stderr.write(`Preanalyse of ${count(todo.length, "session")} of ${name}, with the model ${readSettings(name).model}: one model call for each session.\n`);
  // Up to MAP_LANES at the same time, as the job of the viewer. The lines come in the order of the sessions.
  const outcomes = todo.map(() => { let done!: (outcome: Outcome) => void; return { promise: new Promise<Outcome>((resolve) => { done = resolve; }), done }; });
  let next = 0;
  const lane = async () => { while (next < todo.length) { const index = next++; outcomes[index]!.done(await preanalyseRow(name, todo[index]!)); } };
  const lanes = Promise.all(Array.from({ length: Math.min(MAP_LANES, todo.length) }, lane));
  const counts = { done: 0, refused: 0, failed: 0 };
  for (const [index, row] of todo.entries()) {
    const outcome = await outcomes[index]!.promise;
    counts[outcome.kind] += 1;
    out(`${sessionName(row)}: ${outcome.text}`);
  }
  await lanes;
  out([`Preanalyse of ${name}: ${counts.done} done, ${counts.refused} refused, ${counts.failed} failed.`, ...notes].join("\n"));
  return counts.failed ? 1 : 0;
}

// gcontext capture <name> <session>: the same code as the Capture button of the viewer (src/gateway/capture-flow.ts).
// Ctrl-C stops the capture at the next model call, until the proposal starts.
// A handbook of the local version that does not review accepts the proposal at once (acceptsByItself).
async function capture(name: string, wanted: string): Promise<number> {
  let row = await sessionRow(name, wanted, true);
  // A capture whose process ended before its proposal does not take the session.
  if (row.label === "captured" && row.failed && failStopped(name, join(existingInstance(name).traces, row.failed.id))) row = await sessionRow(name, wanted, true);
  // The guard of capture-flow.ts refuses these too. The command says it before the first line of the capture.
  if (row.label === "problem") throw new Error(`The session does not read: ${row.reason}`);
  // The current Claude Code reader can capture a fixed range while work continues.
  if (row.label === "open" && row.adapter !== "claude-code/3") throw new Error(openRefusal(row.adapter));
  if (row.label === "captured") throw new Error(`This session is captured already${row.proposal ? ` (proposal ${row.proposal.id}, ${row.proposal.status})` : ""}. Review its capture before new work. Rejected messages stay processed.${startsBefore(readSettings(name))(row.startedAt) ? ` Its messages from before since of settings.json, or from the time gcontext was off: gcontext capture ${name} ${wanted} --before-since` : ""}`);
  if (row.label === "discarded") throw new Error("This session is discarded. Restore it in the viewer to capture it.");
  const { view } = await inspectSource({ instance: name, input: row.input, path: row.path });
  const model = readSettings(name).model;
  // The guard of capture-flow.ts refuses it too. The command says it before the first line of the capture.
  const first = firstIndexBlock(name);
  if (first) throw new Error(first);
  if (needsIndexUpdate(name)) process.stderr.write("This capture also updates the fact index with model calls.\n");
  // The steps capture (steps/mode.ts): Jev decides, and one Claude call writes each group of kept passages.
  const chosen = captureMode(readSettings(name), false).mode;
  const claude = callsOf(chosen).claude;
  const calls = chosen === "steps" ? `Jev calls for Select, Compare, and Place, and about ${claude} Claude call` : chosen === "shortlist" ? `Jev calls for the shortlist, Compare, and Place, and about ${claude} Claude call for each folder that changes` : chosen === "filter" ? `Jev calls for the filter, and about ${claude} model calls` : `About ${claude} model calls`;
  process.stderr.write(`Capture of ${row.title ?? row.session} (${row.parts ?? 0} entries), with the model ${model}. ${calls}. Ctrl-C stops it before the proposal.\n`);
  const controller = new AbortController();
  let storing = false;
  const stop = () => { if (!storing) { process.stderr.write("Stopping at the next model call.\n"); controller.abort(USER_STOP); } };
  process.on("SIGINT", stop);
  try {
    const result = await captureSession({ instance: name, input: row.input, path: row.path, revision: view.revision }, {
      signal: controller.signal,
      onStorage: () => { storing = true; process.stderr.write("The extraction is done. Making the proposal: the capture cannot stop now.\n"); },
    });
    const id = result.dir ? captureId(name, result.dir) : undefined;
    if (result.stopped) { out(`Stopped. The session stays new.${id ? `\nCapture folder: ${result.dir}` : ""}`); return 1; }
    if (result.error) {
      out(`The capture failed: ${result.error}${result.dir ? `\nCapture folder: ${result.dir}` : ""}\nA failed capture does not take the session: it stays new.`);
      return 1;
    }
    const dir = result.dir!;
    const link = additionLink(dir);
    const byItself = link?.status === "proposed" && acceptsByItself(name);
    const description = existsSync(join(dir, "addition", "description.json")) ? JSON.parse(readFileSync(join(dir, "addition", "description.json"), "utf8")) as { title?: string; description?: string } : {};
    const trace = JSON.parse(readFileSync(join(dir, "trace.json"), "utf8")) as { title?: string };
    const title = description.title ?? trace.title;
    // The note of a steps handbook that used the two-call capture, for example with no Jev key (steps/mode.ts).
    const mode = existsSync(join(dir, "capture-mode.json")) ? JSON.parse(readFileSync(join(dir, "capture-mode.json"), "utf8")) as { mode?: string; note?: string } : {};
    const lines = [
      ...(title ? [title, ...(description.description ? [description.description] : []), ""] : []),
      ...(mode.note ? [mode.note, ""] : []),
      existsSync(join(dir, "addition", "status.json")) ? review(join(dir, "addition"), !!process.stdout.isTTY) : "No proposal.",
      "",
      `Capture folder: ${dir}`,
      ...(byItself ? [] : link?.status === "proposed" ? [`Proposal: ${id}`, `Accept: gcontext accept ${name} ${id}`, `Reject: gcontext reject ${name} ${id}`]
        : link?.status === "failed" ? [`The proposal failed: ${link.error ?? "see the capture folder"}`] : []),
    ];
    out(lines.join("\n"));
    if (byItself) {
      try { const { written, removed } = await acceptByItself(name, dir); out(acceptedText(name, written, removed)); }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === SECRET_WAIT) { out(`${message}\nOpen it: gcontext viewer`); return 0; }
        out(`The proposal is not accepted: ${message}\nThe handbook did not change. The session stays new.`); return 1;
      }
    }
    return link?.status === "failed" ? 1 : 0;
  } finally { process.off("SIGINT", stop); }
}

const acceptedText = (name: string, written: string[], removed: string[]) => written.length || removed.length
  ? [...(written.length ? [`Written into the handbook: ${written.join(", ")}`] : []), ...(removed.length ? [`Removed from the handbook: ${removed.join(", ")}`] : []), `Take it back: gcontext undo ${name}`].join("\n")
  : "No file changed.";

// gcontext undo <name>: the newest change that is not undone goes back, and the files as they were before it come back.
async function undo(name: string): Promise<number> {
  const change = await undoLast(name);
  if (!change) { out(`Nothing to undo in ${name}.`); return 0; }
  const { before, after } = { before: change.before ?? [], after: change.after ?? [] };
  const rows = change.kind !== "capture" ? change.paths.map((path) => `  ${path}`)
    : [...new Set([...before, ...after])].sort().map((path) => `  ${path}${before.includes(path) ? "" : " (removed, the capture made it)"}`);
  out([`Undone: ${changeTitle(change)}`, ...rows, ...(change.kind === "capture" ? ["The files are as they were before the capture. The session stays captured."] : ["The files are as they were before the change."])].join("\n"));
  return 0;
}

// The capture folder of a proposal: its ID (<session>/capture-<time>), its folder, or a session ID, whose newest capture
// with a proposal to review it names.
function proposalDir(name: string, wanted: string): string {
  const traces = existingInstance(name).traces;
  const direct = [resolve(wanted), join(traces, wanted)].find((dir) => existsSync(join(dir, "addition", "status.json")));
  if (direct) return captureDir(name, direct);
  const folder = instancePaths(name).trace(wanted);
  const found = existsSync(folder) ? readdirSync(folder).filter((entry) => /^(capture|rerun)-/.test(entry)).sort().reverse()
    .map((entry) => join(folder, entry)).find((dir) => additionLink(dir)?.status === "proposed") : undefined;
  if (!found) throw new Error(`No proposal ${wanted} to review in ${name}. Use the proposal ID that gcontext capture printed, or see gcontext inbox ${name}.`);
  return found;
}

// gcontext viewer [--port <n>]: the viewer with the same environment, GCONTEXT_DATA_DIR included.
// gcontext serve [--port <n>]: the same viewer with the routes of the connected agents (src/gateway/server/routes.ts),
// on 127.0.0.1 only. tailscale serve gives it an address on the tailnet (docs/server/setup/).
// gcontext viewer runs the Vite dev server. gcontext serve builds the viewer once, then runs the Vite preview server of
// the built files: a slow server sends a few bundled files instead of many modules that it transforms on demand.
// The package holds the built files and the built config (scripts/build-package.mjs), so there both run the preview
// server and build nothing. The native config loader writes no temporary file.
async function viewer(port: number, serve = false): Promise<number> {
  let vite: string;
  try { vite = join(dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin", "vite.js"); }
  catch (error) { throw BUILD ? new Error(`The viewer needs the package vite, and this install of gcontext does not have it. Install gcontext again with the network on.`) : error; }
  const env = { ...process.env };
  delete env.GCONTEXT_SERVE;
  delete env.GCONTEXT_VIEWER;
  if (serve) env.GCONTEXT_SERVE = "1";
  else env.GCONTEXT_VIEWER = process.env.GCONTEXT_VIEWER_BACKGROUND === "1" ? "background" : "foreground";
  if (!serve) env.GCONTEXT_VIEWER_STARTER = String(process.ppid);
  const hosts = (process.env.GCONTEXT_HOSTS ?? "").split(",").map((host) => host.trim()).filter(Boolean);
  out(serve ? `gcontext serve: http://127.0.0.1:${port}/  the viewer, /agents and /text for any agent (manual/advanced/conventions.md), /hooks, /records, and /mcp for the connected agents, and /packages for the session packages (data folder ${dataDirectory()}). Host names: ${hosts.length ? hosts.join(", ") : "localhost only (set GCONTEXT_HOSTS)"}. Ctrl-C stops it.`
    : `The viewer: http://127.0.0.1:${port}/  (data folder ${dataDirectory()}). Ctrl-C stops it.`);
  const listen = ["--host", "127.0.0.1", "--port", String(port), "--strictPort"];
  if (BUILD) return (await viteRun([vite, "preview", ...listen, "--config", join(REPO, "vite.config.js"), "--configLoader", "native"], env, false)).code;
  if (serve) {
    const start = Date.now();
    const built = await viteRun([vite, "build", "--logLevel", "warn"], env, true);
    if (built.stopped) return 0;
    if (built.code !== 0) {
      process.stderr.write(`${built.output}gcontext serve: the build of the viewer failed (vite build ended with ${built.code}). The server did not start.\n`);
      return 1;
    }
    out(`gcontext serve: the viewer is built in ${((Date.now() - start) / 1000).toFixed(1)} s (viewer/dist).`);
    return (await viteRun([vite, "preview", ...listen], env, false)).code;
  }
  return (await viteRun([vite, ...listen], env, false)).code;
}

// One run of Vite in viewer/. Vite stops when its stdin ends. A service (systemd) has no stdin, so Vite gets a pipe that
// stays open. A stop by Ctrl-C or SIGTERM goes to Vite, and ends the command with 0. quiet: the output is kept and
// returned, not shown.
function viteRun(args: string[], env: NodeJS.ProcessEnv, quiet: boolean): Promise<{ code: number; stopped: boolean; output: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd: join(REPO, "viewer"), env, stdio: ["pipe", quiet ? "pipe" : "inherit", quiet ? "pipe" : "inherit"] });
    let output = "";
    child.stdout?.on("data", (part) => { output += part; });
    child.stderr?.on("data", (part) => { output += part; });
    let stopped = false;
    const forward = (signal: NodeJS.Signals) => () => { stopped = true; child.kill(signal); };
    const onInt = forward("SIGINT");
    const onTerm = forward("SIGTERM");
    process.on("SIGINT", onInt);
    process.on("SIGTERM", onTerm);
    child.on("error", (error) => { process.off("SIGINT", onInt); process.off("SIGTERM", onTerm); process.stderr.write(`gcontext: the viewer did not start: ${error.message}\n`); done({ code: 1, stopped, output }); });
    child.on("exit", (code, signal) => { process.off("SIGINT", onInt); process.off("SIGTERM", onTerm); done({ code: stopped ? 0 : code ?? (signal ? 0 : 1), stopped, output }); });
  });
}

async function main(): Promise<number> {
  const selected = process.argv[2];
  if (["local-worker", "setup"].includes(selected ?? "")) {
    delete process.env.GCONTEXT_OTLP_URL;
    delete process.env.GCONTEXT_PHOENIX_URL;
  }
  if (
    ["local-event", "local-worker", "guide", "setup", "restore", "reset", "uninstall", "news-ack", "captures"].includes(
      selected ?? "",
    )
  ) {
    if (isMainThread) process.umask(0o077);
  }
  if (["off", "on", "doctor"].includes(selected ?? "") && process.argv.length === 3) {
    const { projectRoot, registered, registration, projectLock, record } = await import("../local/registry.js");
    let root: string | undefined;
    try {
      root = projectRoot();
    } catch {}
    const p = root && registered(root);
    if (p) {
      if (selected === "doctor") {
        const { localDoctor } = await import("../local/diagnostics.js");
        out(await localDoctor(p));
        return 0;
      }
      if (!["active", "off"].includes(p.phase)) throw Error("Finish setup before switching capture.");
      const { withLock } = await import("../gateway/state/lock.js");
      await withLock(projectLock(p.project, "worker"), async () => {
        if (!registered(p.project)) throw Error("Project was reset.");
        if (selected === "on" && p.phase === "off") p.since = new Date().toISOString();
        p.phase = selected === "on" ? "active" : "off";
        record(join(registration(p.project), "project.json"), p);
      });
      out("Capture is " + selected + " for " + p.project);
      return 0;
    }
  }
  if (process.argv[2] === "captures" && process.argv.length === 3) {
    const { current } = await import("../local/registry.js");
    const { marked, messages } = await import("../local/messages.js");
    const say = messages(new URL("../local/messages.md", import.meta.url));
    try {
      out(await openHandbook([current().name], REPO, "captures"));
    } catch {
      out(marked(say("captures-failed")));
      return 1;
    }
    return 0;
  }
  if (process.argv[2] === "news-ack") {
    const { current, projectLock, registered } = await import("../local/registry.js");
    const { withLock } = await import("../gateway/state/lock.js");
    const { acknowledge, acknowledgeReceipt } = await import("../local/recent.js");
    const p = current();
    await withLock(projectLock(p.project, "events"), async () => {
      if (!registered(p.project)) return;
      if (process.argv[3]) acknowledgeReceipt(p, process.argv[3]);
      else acknowledge(p, "codex", process.env.CODEX_THREAD_ID ?? "");
    });
    return 0;
  }
  if (process.argv[2] === "local-event") {
    const { event } = await import("../local/events.js");
    const s = await event(process.argv[3] as "claude" | "codex", process.argv[4]!);
    if (s) out(s);
    return 0;
  }
  if (process.argv[2] === "local-worker") {
    const { worker } = await import("../local/events.js");
    const { captureEnd } = await import("../local/capture.js");
    await worker(process.argv.includes("--once"), async (p, e, parts) => {
      await captureEnd(p, e, parts, process.env.GCONTEXT_HELPER_LABEL === "ai.gcontext.capture.check" ? 2 : Infinity);
    });
    return 0;
  }
  if (["guide", "setup", "restore", "reset", "uninstall"].includes(process.argv[2] ?? "")) {
    const { setup, setupCLI } = await import("./setup/setup.js");
    if (selected === "setup") {
      const result = await setup(process.argv.slice(3));
      out(result.text);
      return result.code;
    }
    out((await setupCLI(process.argv.slice(2)))!);
    return 0;
  }
  if (process.argv[2] === "load") { out(await loadCommand(process.argv.slice(3), REPO)); return 0; }
  // The package.json of the checkout, or of dist/ in the package (scripts/build-package.mjs).
  if (process.argv[2] === "--version" || process.argv[2] === "-v") { out((JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { version: string }).version); return 0; }
  // No word: the first screen of the handbook of this folder. No handbook of the local version here: the help.
  if (process.argv.length === 2) {
    const names = localHandbooksHere();
    if (names.length) { out(await openHandbook(names, REPO)); return 0; }
  }
  const { positional, flags } = parse(process.argv.slice(2));
  const [command, ...words] = positional;
  if (flags.help || command === "help" || !command) {
    const asked = command === "help" ? words[0] : command;
    if (asked && commandHelp(asked) === undefined) throw new UsageError(`gcontext has no command ${asked}. See gcontext --help.`);
    (command || flags.help ? process.stdout : process.stderr).write(`${asked ? commandHelp(asked) : mainHelp()}\n`);
    return command || flags.help ? 0 : 2;
  }
  switch (command) {
    case "doctor": {
      expect(command, words, flags, 0, []);
      const result = await doctor();
      out(result.text);
      return result.ok ? 0 : 1;
    }
    case "init": {
      if (words.length > 1) throw new UsageError("gcontext init takes one name or none. See gcontext --help.");
      expect(command, words, flags, words.length, ["project", "handbook", "reader", "rules", "since", "no-load", "status-line"]);
      out(await initHandbook({ name: words[0], project: value(flags, "project"), handbook: value(flags, "handbook"), reader: value(flags, "reader"), rules: value(flags, "rules"), since: value(flags, "since"), load: !flags["no-load"], statusLine: !!flags["status-line"] }, REPO));
      return 0;
    }
    case "list":
      expect(command, words, flags, 0, []);
      return list();
    case "build": {
      const [name] = handbookWords(command, words, flags, 0, ["dry"]);
      existingInstance(name);
      await build(name, { dry: !!flags.dry });
      return 0;
    }
    case "inbox": {
      const [name] = handbookWords(command, words, flags, 0, ["before-since"]);
      if (flags["before-since"]) ignoreSince();
      return inbox(name, !!flags["before-since"]);
    }
    case "preanalyse": {
      if (words.length > 2) throw new UsageError("gcontext preanalyse takes a handbook name or none, and a session or none. See gcontext preanalyse --help.");
      expect(command, words, flags, words.length, []);
      // One word: a handbook of that name, else a session of the handbook of this folder.
      const named = words.length === 2 || words.length === 1 && isHandbook(words[0]!);
      return preanalyse(named ? words[0]! : handbookHere(), named ? words[1] : words[0]);
    }
    case "capture": {
      const [name, session] = handbookWords(command, words, flags, 1, ["before-since"]);
      if (flags["before-since"]) ignoreSince();
      return capture(name, session!);
    }
    case "retry": {
      const [name, proposal] = handbookWords(command, words, flags, 1, []);
      const result = await retryIndex(name, proposalDir(name, proposal!));
      out(result.error ?? `Proposal: ${captureId(name, result.dir!)}`);
      return result.error ? 1 : 0;
    }
    case "accept": {
      const [name, proposal] = handbookWords(command, words, flags, 1, []);
      const { written, leftOut } = await acceptCapture(name, proposalDir(name, proposal!));
      out(written.length ? `Accepted. Written into the handbook: ${written.join(", ")}` : "Accepted. No file changed.");
      // The parts that the review marked Bad, in the viewer: Accept did not write them.
      if (leftOut.length) out([`Left out, marked Bad in the review (${leftOut.length}):`, ...leftOut.map((part) => `  ${part.file}, lines ${part.first} to ${part.last}${part.side === "before" ? " (removed text, kept)" : ""}: ${part.text.split("\n")[0]!.trim().slice(0, 100)}${part.comment ? ` (comment: ${part.comment})` : ""}`)].join("\n"));
      return 0;
    }
    case "reject": {
      const [name, proposal] = handbookWords(command, words, flags, 1, ["reason"]);
      await rejectCapture(name, proposalDir(name, proposal!), value(flags, "reason"));
      out("Rejected. The handbook did not change. The session stays captured.");
      return 0;
    }
    case "undo": {
      if (typeof flags.change === "string") {
        const [name] = handbookWords(command, words, flags, 0, ["change"]);
        const { undoTarget } = await import("../gateway/edit/changes.js");
        out("Undone: " + (await undoTarget(name, flags.change)).id);
        return 0;
      }
      const [name] = handbookWords(command, words, flags, 0, []);
      existingInstance(name);
      return undo(name);
    }
    case "seed-input":
      out(flags.guide ? seedGuide(handbookWords(command, words, flags, 0, ["guide"])[0]) : await seedInput(handbookWords(command, words, flags, 0, ["guide"])[0]));
      return 0;
    case "remember": {
      const [name, line] = handbookWords(command, words, flags, 1, ["file"]);
      const file = value(flags, "file");
      if (!file) throw new UsageError("gcontext remember needs --file, the path of a file in the handbook. See gcontext remember --help.");
      const { remember } = await import("../gateway/edit/remember.js");
      const { path, made } = await remember(name, file, line!);
      out(`${made ? "Made" : "Added to"} ${path} of the handbook ${name}.\nTake it back: gcontext undo ${name}`);
      return 0;
    }
    case "log":
      if (typeof flags.capture === "string") {
        const [name] = handbookWords(command, words, flags, 0, ["capture"]);
        const { registeredName, results } = await import("../local/recent.js");
        const item = results(registeredName(name)).find(r => r.capture === flags.capture || r.id === flags.capture || r.id === flags.capture + "-failed");
        if (!item) throw Error("Unknown capture.");
        const { receiptLog } = await import("../local/result-log.js");
        out(receiptLog(item));
        return 0;
      }
      out(captureLog(handbookWords(command, words, flags, 0, ["all"])[0], !!flags.all));
      return 0;
    case "on":
      out(projectOn(handbookWords(command, words, flags, 0, ["status-line"])[0], !!flags["status-line"]));
      return 0;
    case "off":
      out(projectOff(handbookWords(command, words, flags, 0, [])[0]));
      return 0;
    case "remove":
      out(await projectRemove(handbookWords(command, words, flags, 0, [])[0]));
      return 0;
    case "viewer":
    case "serve": {
      expect(command, words, flags, 0, ["port"]);
      const port = Number(value(flags, "port") ?? VIEWER_PORT);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UsageError("--port needs a port number.");
      return viewer(port, command === "serve");
    }
    case "relocate": {
      const [name] = handbookWords(command, words, flags, 0, ["dry"]);
      existingInstance(name);
      const result = await relocate(name, !!flags.dry);
      out(result.text);
      return result.ok ? 0 : 1;
    }
  }
  // A command of a client: the commands of its client.json, run by its cli.ts (client-commands.ts).
  const options = Object.fromEntries(Object.keys(flags).map((key) => [key, value(flags, key) ?? ""]));
  const text = await runClientCommand(command, words, options, (declared) => expect(command, words, flags, declared.words, declared.options));
  if (text !== undefined) { out(text); return 0; }
  throw new UsageError(`gcontext has no command ${command}. See gcontext --help.`);
}

// The embedding server of a proposal (embed.py --serve) keeps its pipes open, so the command ends here, after its output
// and after the sends of its spans to Phoenix (timings.ts: at most 10 s, and none with no GCONTEXT_OTLP_URL).
const exit = (code: number) => { process.exitCode = code; void pendingTraces().then(() => process.stdout.write("", () => process.exit(code))); };
main().then(exit, (error: unknown) => {
  process.stderr.write(`gcontext: ${error instanceof Error ? error.message : String(error)}\n`);
  exit(error instanceof UsageError ? 2 : 1);
});
