import { realpathSync } from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import { promptFile } from "../../../gateway/prompt.js";
import { handbookIsNew, realTarget, safeLabel, within } from "../../../gateway/load/files.js";
import type { LoadConfig } from "../../../gateway/load/state.js";
import { claudeLoad } from "./index.js";

const REASON = promptFile(new URL("guard.md", import.meta.url));
const object = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

// The guard of the handbook: a native PreToolUse event of a file tool. A target inside the handbook gives the decision
// ask, so the user says yes or no. A target outside, a new handbook, or an event of another kind gives undefined: no
// output, and the tool call goes on through the normal permission flow. The real paths decide, so a relative path, a
// "..", and a symbolic link give the file that the write reaches.
export function guardWrite(config: LoadConfig, input: Record<string, unknown>): object | undefined {
  if (!config.enabled || input.hook_event_name !== claudeLoad.guard.event) return undefined;
  if (!(claudeLoad.guard.tools as readonly string[]).includes(String(input.tool_name))) return undefined;
  const args = object(input.tool_input);
  const path = args?.file_path ?? args?.notebook_path;
  if (typeof path !== "string" || !path.trim()) return undefined;
  const base = typeof input.cwd === "string" && isAbsolute(input.cwd) ? input.cwd : config.project;
  const target = realTarget(isAbsolute(path) ? path : `${base}${sep}${path}`);
  const root = realpathSync.native(config.handbook);
  if (!within(root, target) || handbookIsNew(root)) return undefined;
  const label = relative(root, target).split(sep).join("/") || ".";
  return { hookSpecificOutput: { hookEventName: claudeLoad.guard.event, permissionDecision: "ask",
    permissionDecisionReason: REASON({ name: safeLabel(config.name), path: safeLabel(label) }) } };
}
