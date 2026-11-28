// The hooks of the local automatic capture, for a handbook of the local version (src/gateway/state/local.ts). SessionEnd
// and PreCompact write one mark and start one background process (src/gateway/auto/). SessionStart writes a start, starts
// the background process, and gives the start line. A headless run (claude -p) has no person who reads the line, so its
// start does nothing here. Light imports only: SessionEnd must end in well under 1 second.
import { chmodSync, existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { addMark, addStart, startDetached, startWorker } from "../../../gateway/auto/marks.js";
import { within } from "../../../gateway/load/files.js";
import { hasServerData, rawSettings } from "../../../gateway/state/paths.js";
import { localCapture } from "../../../gateway/state/local.js";
import type { LoadConfig } from "../../../gateway/load/state.js";

type Input = Record<string, unknown>;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
// The state folder of the handbook: the load configuration is in <state folder>/load/.
export const stateRoot = (config: LoadConfig) => resolve(config.stateDir, "..");
export const isLocal = (config: LoadConfig): boolean => localCapture(rawSettings(stateRoot(config)));

// Whether this event is one of the project of the handbook, with the load on.
function ours(config: LoadConfig, input: Input): boolean {
  if (!config.enabled || !text(input.session_id) || !text(input.cwd)) return false;
  try { return within(realpathSync(config.project), realpathSync(text(input.cwd))); } catch { return false; }
}
function projectRoot(config: LoadConfig, input: Input): boolean {
  try { return realpathSync(config.project) === realpathSync(text(input.cwd)); } catch { return false; }
}

// worker: the arguments of node that run the background process of this handbook.
export function markSession(config: LoadConfig, input: Input, worker: string[]): void {
  const file = text(input.transcript_path);
  if (!ours(config, input) || !projectRoot(config, input) || !isAbsolute(file) || !existsSync(file)) return;
  addMark(stateRoot(config), { session: text(input.session_id), file: realpathSync(file), reason: input.hook_event_name === "PreCompact" ? "compact" : "ended" });
  startWorker(stateRoot(config), worker);
}

// wake: the arguments of node that start the page again, when a person opened it before and it ended by itself.
export async function startSession(config: LoadConfig, input: Input, worker: string[], wake?: string[]): Promise<string | undefined> {
  if (!ours(config, input) || input.source === "compact" || process.env.CLAUDE_CODE_ENTRYPOINT === "sdk-cli") return undefined;
  if (!projectRoot(config, input)) return `gcontext: this session is not captured, open Claude Code in ${config.project}.`;
  {
    const data = resolve(stateRoot(config), "..");
    if (!hasServerData(data)) {
    try { const stat = statSync(data); if ((!process.getuid || stat.uid === process.getuid()) && (stat.mode & 0o077)) chmodSync(data, 0o700); } catch { /* Capture still works when the mode cannot change. */ }
    }
  }
  const { startLine } = await import("../../../gateway/auto/line.js");
  const line = startLine(stateRoot(config), config.name);
  addStart(stateRoot(config), text(input.session_id));
  startWorker(stateRoot(config), worker);
  const { wakesViewer } = await import("../../../gateway/state/viewer-file.js");
  if (wake && wakesViewer(resolve(stateRoot(config), ".."))) startDetached(stateRoot(config), wake);
  return line;
}
