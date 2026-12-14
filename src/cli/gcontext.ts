import { shared } from "../local/messages.js";
import { spawn } from "node:child_process";
import { isMainThread } from "node:worker_threads";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD } from "../built.js";
import { captureLog } from "../gateway/auto/log.js";
import { acceptByItself, acceptsByItself, additionLink, captureId, captureSession, failStopped, SECRET_WAIT } from "../gateway/capture-flow.js";
import { changeTitle, undoLast, undoTarget } from "../gateway/edit/changes.js";
import { callsOf, captureMode } from "../gateway/steps/mode.js";
import { USER_STOP } from "../gateway/extraction/trace.js";
import { build } from "../gateway/facts/build.js";
import { firstIndexBlock, needsIndexUpdate } from "../gateway/facts/preparation.js";
import { load } from "../gateway/facts/ledger.js";
import { review } from "../gateway/proposal/addition.js";
import { paths } from "../gateway/state/handbook.js";
import { NAME, dataDirectory, existingInstance, instancePaths } from "../gateway/state/paths.js";
import { ignoreSince, readSettings } from "../gateway/state/settings.js";
import { pendingTraces } from "../gateway/timings.js";
import { inspectSource, openRefusal } from "../readers/capture-selection.js";
import { listInbox, type InboxRow } from "../readers/inbox.js";
import { runClientCommand } from "./client-commands.js";
import { doctor } from "./doctor.js";
import { handbookHere } from "./handbook-here.js";
import { commandHelp, mainHelp } from "./help.js";
import { loadCommand } from "./load.js";
import { openHandbook, runningViewerAddress } from "./open.js";
import { projectOff, projectOn } from "./project.js";
import { seedGuide, seedInput } from "./seed-input.js";

const REPO = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");
const VIEWER_PORT = 4320;

class UsageError extends Error {}

// The words of the command line: the positional words, and the flags. A flag of BOOLEAN takes no value.
const BOOLEAN = new Set(["dry", "help", "all", "status-line", "before-since", "guide", "diff"]);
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

// The session of a capture or a Preanalyse: its ID or its path, as gcontext inbox prints them.
// hint: the command takes --before-since.
async function sessionRow(name: string, wanted: string): Promise<InboxRow> {
  const { rows, since } = await listInbox(name);
  const found = rows.filter((row) => row.session === wanted || row.path === wanted);
  if (!found.length) throw new Error(shared("session-not-found", { wanted, name }));
  if (found.length > 1) throw new Error(shared("session-ambiguous", { wanted, count: found.length }));
  return found[0]!;
}

// gcontext capture <name> <session>: the same code as the Capture button of the viewer (src/gateway/capture-flow.ts).
// Ctrl-C stops the capture at the next model call, until the proposal starts.
// A handbook of the local version that does not review accepts the proposal at once (acceptsByItself).
async function capture(name: string, wanted: string): Promise<number> {
  let row = await sessionRow(name, wanted);
  // A capture whose process ended before its proposal does not take the session.
  if (row.label === "captured" && row.failed && failStopped(name, join(existingInstance(name).traces, row.failed.id))) row = await sessionRow(name, wanted);
  // The guard of capture-flow.ts refuses these too. The command says it before the first line of the capture.
  if (row.label === "problem") throw new Error(`gcontext could not read this session: ${row.reason}`);
  // The current Claude Code reader can capture a fixed range while work continues.
  if (row.label === "open" && row.adapter !== "claude-code/3") throw new Error(openRefusal(row.adapter));
  if (row.label === "captured") throw new Error(`This session is captured already${row.proposal ? ` (proposal ${row.proposal.id}, ${row.proposal.status})` : ""}. Review its capture before new work. Rejected messages stay processed.`);
  if (row.label === "discarded") throw new Error(shared("session-discarded"));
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
      ...(byItself ? [] : link?.status === "proposed" ? [`Proposal: ${id}`, shared("review-in-viewer")]
        : link?.status === "failed" ? [`The proposal failed: ${link.error ?? "see the capture folder"}`] : []),
    ];
    out(lines.join("\n"));
    if (byItself) {
      try { const { written, removed, note } = await acceptByItself(name, dir); out(`${note ? `${note}\n` : ""}${acceptedText(name, written, removed)}`); }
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

async function undo(name: string, id?: string): Promise<number> {
  const change = id === undefined ? await undoLast(name) : await undoTarget(name, id);
  if (!change) { out(`Nothing to undo in ${name}.`); return 0; }
  const { before, after } = { before: change.before ?? [], after: change.after ?? [] };
  const rows = change.kind !== "capture" ? change.paths.map((path) => `  ${path}`)
    : [...new Set([...before, ...after])].sort().map((path) => `  ${path}${before.includes(path) ? "" : " (removed, the capture made it)"}`);
  const title = changeTitle(change);
  const label = id !== undefined && id !== title ? `${id} (${title})` : title;
  out([`Undone: ${label}`, ...rows, ...(change.kind === "capture" ? ["The files are as they were before the capture. The session stays captured."] : ["The files are as they were before the change."])].join("\n"));
  return 0;
}

// gcontext viewer [--port <n>]: the viewer with the same environment, GCONTEXT_DATA_DIR included.
// gcontext serve [--port <n>]: the same viewer with the routes of the connected agents (src/gateway/server/routes.ts),
// on 127.0.0.1 only. tailscale serve gives it an address on the tailnet (handbook/server/setup/).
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
  if (!serve && env.GCONTEXT_VIEWER === "foreground" && !env.GCONTEXT_NO_OPEN && !env.SSH_CONNECTION && !env.SSH_TTY && (process.platform !== "linux" || env.DISPLAY || env.WAYLAND_DISPLAY)) listen.push("--open");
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
  if (["local-worker", "local-sweep", "setup"].includes(selected ?? "")) {
    delete process.env.GCONTEXT_OTLP_URL;
    delete process.env.GCONTEXT_PHOENIX_URL;
  }
  if (
    ["local-event", "local-worker", "local-sweep", "setup", "restore", "reset", "uninstall", "news-ack", "captures"].includes(
      selected ?? "",
    )
  ) {
    if (isMainThread) process.umask(0o077);
  }
  if (["off", "on", "doctor"].includes(selected ?? "") && process.argv.length <= 4 && !process.argv[3]?.startsWith("-")) {
    const { projectRoot, projects, registered, registration, projectLock, record } = await import("../local/registry.js");
    let root: string | undefined;
    try {
      root = projectRoot();
    } catch {}
    const named = process.argv[3];
    const p = named ? projects().find((item) => item.name === named) : root && registered(root);
    if (p) {
      if (selected === "doctor") {
        const { localDoctor } = await import("../local/diagnostics.js");
        out(await localDoctor(p));
        return 0;
      }
      if (!["active", "off"].includes(p.phase)) throw Error("Finish setup before switching capture.");
      const { withLock } = await import("../gateway/state/lock.js");
      const retried = await withLock(projectLock(p.project, "worker"), async () => {
        await withLock(projectLock(p.project, "events"), async () => {
          const state = registered(p.project);
          if (!state) throw Error("Project was reset.");
          if (selected === "on" && state.phase === "off") state.since = new Date().toISOString();
          state.phase = selected === "on" ? "active" : "off";
          record(join(registration(p.project), "project.json"), state);
        });
        return selected === "on" ? (await import("../local/events.js")).retryAfterLogin(p) : 0;
      });
      out(shared("project-switch", { state: selected, project: p.project }));
      if (retried) out(shared(retried === 1 ? "retry-login-one" : "retry-login-many", { n: retried }));
      return 0;
    }
  }
  if (process.argv[2] === "captures" && process.argv.length === 3) {
    const { current } = await import("../local/registry.js");
    const { marked, messages } = await import("../local/messages.js");
    const say = messages(new URL("../local/messages.md", import.meta.url));
    try {
      // /gcontext: the project screen of this project, with or without a handbook. A project that the health tool has
      // not looked at yet gets a first report with no model call, so the screen has its files and its sessions.
      const { healthCommand, healthData, healthKey } = await import("../local/health-tool.js");
      const { openProject } = await import("./open.js");
      const { spawnSync } = await import("node:child_process");
      const { existsSync } = await import("node:fs");
      const { dirname, join, resolve } = await import("node:path");
      let root: string;
      let handbook: string | undefined;
      try {
        const project = current();
        root = project.project;
        handbook = project.name;
      } catch {
        // The git root of the folder: a report of a parent folder would check every project below it.
        const top = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: process.cwd(), encoding: "utf8" });
        const { canonical } = await import("../local/command-line.js");
        root = canonical(top.status === 0 && top.stdout.trim() ? top.stdout.trim() : process.cwd());
        const data = healthData();
        for (let dir = root; data; dir = dirname(dir)) {
          if (existsSync(join(data, healthKey(dir), "settings.json"))) { root = dir; break; }
          if (dirname(dir) === dir) break;
        }
      }
      const data = healthData(), tool = healthCommand();
      if (!tool) {
        if (handbook) {
          out(await openHandbook([handbook], REPO, "captures"));
          return 0;
        }
        out(marked(say("missing-project-tool")));
        return 1;
      }
      if (data && !existsSync(join(data, healthKey(root), "settings.json"))) {
        const run = spawnSync(process.execPath, [tool, root, "--no-calls", "--no-open"], { encoding: "utf8", timeout: 120000 });
        const output = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
        // The command can refuse and still end well (for example a data folder inside the project): it says why.
        const said = existsSync(join(data, healthKey(root), "settings.json")) ? null : output.trim().split("\n").at(-1) || "The first check of this project failed.";
        if (said) { out(marked(said)); return 1; }
      }
      out(await openProject(healthKey(root), REPO));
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
      await captureEnd(p, e, parts, Number(process.env.GCONTEXT_CAPTURE_LIMIT) || Infinity);
    });
    return 0;
  }
  if (process.argv[2] === "local-sweep") {
    const { sweepFinished } = await import("../local/finished.js");
    await sweepFinished(process.argv[3]);
    return 0;
  }
  if (["setup", "restore", "reset", "uninstall"].includes(process.argv[2] ?? "")) {
    if (process.argv.slice(3).some((word) => word === "--help" || word === "-h")) {
      out(commandHelp(selected!)!);
      return 0;
    }
    if (selected === "setup" && process.argv.slice(3).includes("--basic")) {
      if (process.argv.length !== 4) throw new UsageError("Use gcontext setup --basic on its own. See gcontext setup --help.");
      const { basicSetup } = await import("./basic-setup.js");
      out(await basicSetup(process.cwd()));
      return 0;
    }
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
  if (["--version", "-v"].includes(process.argv[2] ?? "") || process.argv[2] === "version" && process.argv.length === 3) { out((JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { version: string }).version); return 0; }
  // No word: short help, plus the address when a viewer already runs. Never start a viewer or open a browser.
  if (process.argv.length === 2) {
    const address = await runningViewerAddress();
    out(mainHelp() + (address ? `\n\nViewer: ${address}` : ""));
    return 0;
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
    // The command of /gcontext-show (src/local/commands/gcontext-show.md). Its one line goes to stdout, also on a
    // failure, because the agent answers with that line.
    case "show": {
      expect(command, words, flags, 0, []);
      const { showSession } = await import("../local/show.js");
      try {
        out(showSession());
        return 0;
      } catch (error) {
        out(error instanceof Error ? error.message : String(error));
        return 1;
      }
    }
    case "doctor": {
      expect(command, words, flags, 0, []);
      const result = await doctor();
      out(result.text);
      return result.ok ? 0 : 1;
    }
    // Older installed agent instructions use these commands to prepare a handbook
    // and capture selected sessions with the person's consent.
    case "seed-input": {
      const [name] = handbookWords(command, words, flags, 0, ["guide"]);
      out(flags.guide ? seedGuide(name) : await seedInput(name));
      return 0;
    }
    case "build": {
      const [name] = handbookWords(command, words, flags, 0, ["dry"]);
      existingInstance(name);
      await build(name, { dry: !!flags.dry });
      return 0;
    }
    case "capture": {
      const [name, session] = handbookWords(command, words, flags, 1, ["before-since"]);
      if (flags["before-since"]) ignoreSince();
      return capture(name, session!);
    }
    case "undo": {
      if (typeof flags.change === "string") {
        const [name] = handbookWords(command, words, flags, 0, ["change"]);
        return undo(name, flags.change);
      }
      const [name] = handbookWords(command, words, flags, 0, []);
      existingInstance(name);
      return undo(name);
    }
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
      if (flags.diff && typeof flags.capture !== "string") throw new UsageError("--diff needs --capture <id>.");
      if (typeof flags.capture === "string") {
        const [name] = handbookWords(command, words, flags, 0, ["capture", "diff"]);
        const { registeredName, results } = await import("../local/recent.js");
        const item = results(registeredName(name)).find(r => r.capture === flags.capture || r.id === flags.capture || r.id === flags.capture + "-failed");
        if (!item) throw Error("Unknown capture.");
        const { receiptLog } = await import("../local/result-log.js");
        if (flags.diff && item.change && item.written) {
          const { sessionChange } = await import("../local/session-change.js");
          const { files } = await sessionChange(name, item.change);
          out(files.map(file => [file.kind + " " + file.path, file.issue ?? file.patch].filter(Boolean).join("\n")).join("\n\n"));
        } else out(flags.diff ? "No saved file changes." : receiptLog(name, item));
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
    case "viewer":
    case "serve": {
      expect(command, words, flags, 0, ["port"]);
      const port = Number(value(flags, "port") ?? VIEWER_PORT);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new UsageError("--port needs a port number.");
      return viewer(port, command === "serve");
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
