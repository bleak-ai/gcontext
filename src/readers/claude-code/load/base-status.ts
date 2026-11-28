import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { LoadConfig } from "../../../gateway/load/state.js";

// A child status command gets this variable, so a status command that calls the read status again prints no base.
const INNER = "GCONTEXT_STATUS_INNER";

const commandOf = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const line = value as Record<string, unknown>;
  return line.type === "command" && typeof line.command === "string" && line.command.trim() ? line.command : undefined;
};

function statusLineIn(file: string): unknown {
  try { return (JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>).statusLine; } catch { return undefined; }
}

// The status command that the read status replaced: the prior command of the local project settings, or else the
// command of the shared project settings, or else the command of the user settings. gcontext connect uses the same
// order (clients/claude-code/cli.ts). A gcontext status command does not count.
export function priorStatusCommand(previousStatusLine: unknown, project: string): string | undefined {
  const userDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  const command = [previousStatusLine, statusLineIn(join(project, ".claude/settings.json")), statusLineIn(join(userDir, "settings.json"))]
    .map(commandOf).find(Boolean);
  return command && !command.includes("gcontext-load.js") && !command.startsWith("gcontext hook status ") && !command.includes(INNER) ? command : undefined;
}

export const STATUS_INNER = INNER;

// Claude Code shows one status command, so the read status runs the prior one first and keeps its lines above the
// reads. It never fails the status.
export function baseStatus(config: LoadConfig, input: string): string {
  if (process.env[INNER]) return "";
  const command = priorStatusCommand(config.previousStatusLine, config.project);
  if (!command) return "";
  const run = spawnSync(command, { shell: true, input, env: { ...process.env, [INNER]: "1" }, encoding: "utf8", timeout: 5000 });
  return typeof run.stdout === "string" ? run.stdout.replace(/\n+$/, "") : "";
}
