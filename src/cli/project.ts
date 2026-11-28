// gcontext on, off, and remove: the hooks and the state of the handbook of one project. No model call.
// - on: the hooks of the project (gcontext load --on). The sessions that wait are captured after the next hook.
// - off: the hooks go out of the project settings, and no session is captured by itself. The marks that wait stay.
// - remove: the hooks and the blocks of AGENTS.md and CLAUDE.md that name this handbook go out of the project, and the
//   state folder moves to <data folder>/.removed/<name>-<time>/. Nothing is deleted, and the handbook folder is not
//   touched. It refuses while a capture or a build runs. A name of a handbook never starts with ".", so no command, no
//   hook, and no server sees .removed.
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { autoFolder, autoLock, waiting } from "../gateway/auto/marks.js";
import { stamp } from "../gateway/state/handbook.js";
import { localCapture, reviews } from "../gateway/state/local.js";
import { takeLock } from "../gateway/state/lock.js";
import { dataDirectory, existingInstance, instancePaths } from "../gateway/state/paths.js";
import { readSettings } from "../gateway/state/settings.js";
import type { LoadModeId } from "../gateway/load/contract.js";
import { removeBlock } from "./init.js";
import { installLoad, loadModes, removeLoad } from "./load.js";

// The settings of a handbook of a project of this machine.
function projectSettings(name: string, command: string) {
  existingInstance(name);
  const settings = readSettings(name), reader = settings.reader;
  if (reader.name !== "claude-code") throw new Error(`gcontext ${command} is for a handbook of a Claude Code project. The handbook ${name} has the reader ${reader.name}.`);
  return { settings, project: reader.project };
}
const marks = (name: string) => waiting(instancePaths(name).root).length;

export function projectOn(name: string, statusLine: boolean): string {
  const { settings } = projectSettings(name, "on");
  const configFile = join(instancePaths(name).root, "load", "config.json");
  const saved = existsSync(configFile) ? (JSON.parse(readFileSync(configFile, "utf8")) as { mode?: LoadModeId }).mode : undefined;
  const { state } = installLoad(name, saved && loadModes.includes(saved) ? saved : "focus", { statusLine });
  const wait = marks(name);
  return [`gcontext is on for ${name}: the Claude Code hooks are ${state}.`,
    ...(localCapture(settings) ? [`Each session is captured when it ends, in the background. The capture makes model calls.${reviews(settings) ? " A proposal waits for Accept." : ""}`] : []),
    ...(localCapture(settings) ? ["Sessions from the time gcontext was off are not captured."] : []),
    ...(wait ? [`${wait} ${wait === 1 ? "session waits" : "sessions wait"}. The next start of Claude Code in the project captures ${wait === 1 ? "it" : "them"}.`] : []),
    "Start a new Claude Code conversation in the project."].join("\n");
}

export function projectOff(name: string): string {
  const { settings } = projectSettings(name, "off");
  const changed = removeLoad(name), wait = marks(name);
  return [changed ? `gcontext is off for ${name}: the Claude Code hooks are out of the project.` : `gcontext is off for ${name}: the project had no hooks.`,
    ...(localCapture(settings) ? [`No session is captured by itself.${wait ? ` ${wait} ${wait === 1 ? "session waits" : "sessions wait"}.` : ""} The handbook and its state stay.`] : []),
    `Switch it on again: gcontext on ${name}`].join("\n");
}

const CAPTURE_RUNS = "A capture or a build runs. Try again when it ends. Nothing is removed.";
export async function projectRemove(name: string): Promise<string> {
  const { settings, project } = projectSettings(name, "remove");
  const paths = instancePaths(name);
  // Both locks, so no capture starts in between. They move with the folder: a lock of a process that ended is free.
  const take = async (lock: string) => { try { return await takeLock(lock, -1); } catch { throw new Error(CAPTURE_RUNS); } };
  const worker = existsSync(autoFolder(paths.root)) ? await take(autoLock(paths.root)) : undefined;
  let handbook: Awaited<ReturnType<typeof take>>;
  try { handbook = await take(paths.lock); } catch (error) { await worker?.release(); throw error; }
  let to: string;
  const out: string[] = [];
  try {
    if (removeLoad(name)) out.push("the Claude Code hooks");
    out.push(...removeBlock(project, settings.handbook).map((file) => `the gcontext block of ${file}`));
    const removed = join(dataDirectory(), ".removed");
    mkdirSync(removed, { recursive: true, mode: 0o700 });
    // The time has milliseconds. A folder with the same name is another remove, so it stays.
    for (let n = 1; ; n += 1) { to = join(removed, `${name}-${stamp()}${n > 1 ? `-${n}` : ""}`); if (!existsSync(to)) break; }
  } catch (error) { await handbook.release(); await worker?.release(); throw error; }
  renameSync(paths.root, to);
  return [`The handbook ${name} is removed from gcontext. Nothing is deleted.`,
    ...(out.length ? [`Out of the project: ${out.join(", ")}.`] : []),
    `The handbook folder ${settings.handbook} is as it was.`,
    `Its state is in ${to}`,
    "Start a new Claude Code conversation in the project. To set it up again: gcontext init"].join("\n");
}
