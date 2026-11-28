// The hooks of the load, the guard, and the status line of one handbook, and the background process of the local
// automatic capture. Two entries:
// - hookCommand: "gcontext hook <event> <name>", the command that gcontext load --on writes. It finds the handbook by its
//   name in the data folder, so the command holds no path of Node or of a checkout. <event> is an event of Claude Code
//   (PreToolUse is the guard), status, worker, or viewer (the page again, no browser). It never prints an error and always ends with 0.
// - loadCommandLine: bin/gcontext-load.js --config <file> [--guard|--status|--worker], the command of an installation of
//   before 2026-11-23. It works as before.
// The parts load when their event needs them, so SessionEnd ends at once.
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BACKGROUND } from "../../../gateway/auto/marks.js";
import { instancePaths, NAME, rawSettings } from "../../../gateway/state/paths.js";
import { isLocal, markSession, startSession, stateRoot } from "./hooks.js";
import type { LoadConfig } from "../../../gateway/load/state.js";

function readConfig(path: string | undefined): LoadConfig {
  if (!path || !isAbsolute(path)) throw new Error("The load hook needs an absolute --config path.");
  const value = JSON.parse(readFileSync(path, "utf8")) as LoadConfig;
  if (value.schema !== 1 || !["tree", "status", "focus"].includes(value.mode) || typeof value.enabled !== "boolean"
    || ![value.handbook, value.project, value.stateDir].every(item => typeof item === "string" && isAbsolute(item))
    || typeof value.name !== "string") throw new Error("The load configuration is invalid.");
  return value;
}

async function readInput(guard: boolean): Promise<string> {
  // A Write event holds the whole file text, so the guard reads a larger event.
  const limit = guard ? 64_000_000 : 2_000_000;
  let input = "";
  for await (const chunk of process.stdin) {
    input += String(chunk);
    if (input.length > limit) throw new Error(`The load event exceeds ${limit / 1_000_000} MB.`);
  }
  return input;
}

// kind: what the command asks for. event: the event of the command line; without it, the event of the input. worker: the
// arguments of node that run the background process. quiet: an answer with nothing in it is no output.
type Entry = { kind: "event" | "guard" | "status"; event?: string; worker: string[]; wake?: string[]; quiet: boolean };
async function hook(config: LoadConfig, { kind, event: named, worker, wake, quiet }: Entry): Promise<void> {
  const status = kind === "status";
  const input = await readInput(kind === "guard");
  const value: unknown = JSON.parse(input);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("The load event must be an object.");
  const event = { ...value as Record<string, unknown>, ...(named && { hook_event_name: named }) };
  if (kind === "guard") {
    const decision = (await import("./guard.js")).guardWrite(config, event);
    if (decision) process.stdout.write(`${JSON.stringify(decision)}\n`);
    return;
  }
  const local = !status && isLocal(config);
  if (local && (event.hook_event_name === "SessionEnd" || event.hook_event_name === "PreCompact")) {
    // A capture that cannot start never stops the compaction.
    try { markSession(config, event, worker); } catch { /* The next start finds the session. */ }
  }
  // SessionEnd has no output.
  if (event.hook_event_name === "SessionEnd") return;
  let line: string | undefined;
  let result;
  try { result = (await import("./native.js")).nativeLoad(config, event, status); }
  catch (error) {
    if (local && event.hook_event_name === "SessionStart") {
      try { line = (await import("../../../gateway/auto/line.js")).startLine(stateRoot(config), config.name); } catch { /* Keep the old quiet failure. */ }
      if (line) { process.stdout.write(`${JSON.stringify({ systemMessage: line })}\n`); return; }
    }
    throw error;
  }
  if (status) {
    const text = [(await import("./base-status.js")).baseStatus(config, input), result].filter(Boolean).join("\n");
    if (text || !quiet) process.stdout.write(`${text}\n`);
    return;
  }
  if (local && event.hook_event_name === "SessionStart") {
    try { line = await startSession(config, event, worker, wake); } catch { /* The start text goes on without the line. */ }
    const output = result as { systemMessage?: string };
    if (line) output.systemMessage = output.systemMessage ? `${output.systemMessage}\n${line}` : line;
  }
  if (!quiet || Object.keys(result).length) process.stdout.write(`${JSON.stringify(result)}\n`);
}

const worker = async (config: LoadConfig) => (await import("../../../gateway/auto/worker.js")).workerProcess(config.name);

// args: the words after "gcontext hook".
export async function hookCommand(args: string[]): Promise<void> {
  const [event, name] = args;
  if (!event || !name || !NAME.test(name)) return;
  try {
    const { claudeLoad } = await import("./index.js");
    const guard = event === claudeLoad.guard.event;
    if (!guard && event !== "status" && event !== "worker" && event !== "viewer" && ![...claudeLoad.events, ...claudeLoad.local.events].some((known) => known === event)) return;
    // A hook that the background process starts does nothing: a capture never starts a capture.
    if (event !== "worker" && event !== "viewer" && process.env[BACKGROUND]) return;
    const config = readConfig(join(instancePaths(name).root, "load", "config.json"));
    if (config.name !== name || !config.enabled) return;
    if (event === "worker") return await worker(config);
    // The place of this file, or dist/ of the package.
    if (event === "viewer") {
      // The viewer is no background capture.
      delete process.env[BACKGROUND];
      return await (await import("../../../cli/open.js")).wakeViewer(fileURLToPath(new URL("../../../../", import.meta.url)));
    }
    await hook(config, { kind: guard ? "guard" : event === "status" ? "status" : "event", ...(event !== "status" && { event }), worker: [process.argv[1]!, "hook", "worker", name], wake: [process.argv[1]!, "hook", "viewer", name], quiet: true });
  } catch { /* A load failure never blocks the agent of the user, grants a permission, or prints a text. */ }
}

// argv: the arguments of bin/gcontext-load.js, after its path.
export async function loadCommandLine(argv: string[]): Promise<void> {
  const path = argv[argv.indexOf("--config") + 1];
  const guard = argv.includes("--guard"), status = argv.includes("--status");
  const read = () => readConfig(argv.includes("--config") ? path : undefined);
  if (argv.includes("--worker")) return worker(read());
  if (process.env[BACKGROUND]) return;
  let config: LoadConfig | undefined;
  try {
    config = read();
    await hook(config, { kind: guard ? "guard" : status ? "status" : "event", worker: [process.argv[1]!, "--worker", "--config", path!], quiet: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // A load failure never blocks the agent of the user or grants permission. A handbook of before the local version
    // reports it. A handbook of the local version, a hook with no configuration, a SessionEnd, and the guard print
    // nothing, so the tool call goes on through the normal permission flow.
    const known = config && rawSettings(stateRoot(config));
    if (!guard && config && known && !isLocal(config)) {
      process.stdout.write(status ? "gcontext: load report unavailable\n" : `${JSON.stringify({ systemMessage: `gcontext load: ${message}` })}\n`);
      process.stderr.write(`gcontext load: ${message}\n`);
    }
  }
}
