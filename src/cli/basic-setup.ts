// gcontext setup --basic: basic gcontext for the project of the current folder, with no handbook. The agent of the user
// runs it from one pasted sentence, so the user never types a command. It:
//   1. adds the SessionStart and SessionEnd hooks of gcontext to settings.json in the Claude config folder (the check after each session),
//   2. writes the /gcontext command (commands/gcontext.md in that folder), which opens the project screen,
//   3. adds the health hint to the status line, or says the one line to add when a status line is already there,
//   4. makes a first report of the project with no model call, and turns the check after each session on.
// It changes nothing in the context files of the project. Each step that is already done is left as it is.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { configRoot } from "../local/install.js";
import { dirname, join, resolve } from "node:path";
import { ownCliPath } from "./on-path.js";
import { healthCommand, healthData, healthKey, setAuto } from "../local/health-tool.js";

const q = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

type Settings = { hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ type: string; command?: string }> }>>; statusLine?: { type: string; command?: string } } & Record<string, unknown>;

export async function basicSetup(cwd: string): Promise<string> {
  const health = healthCommand();
  const data = healthData();
  if (!health || !data) {
    throw new Error("Basic setup needs context-health. Set GCONTEXT_HEALTH_TOOL to the folder containing bin/context-health.mjs and run setup --basic again.");
  }
  const root = gitRoot(cwd);
  const said: string[] = [];
  const cli = ownCliPath();
  const node = process.execPath;
  const oldCli = join(dirname(dirname(cli)), "dist", "bin", "gcontext.js");

  // 1. the hooks
  const config = configRoot("claude");
  const file = join(config, "settings.json");
  const settings: Settings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  settings.hooks ??= {};
  let changed = false;
  for (const event of ["SessionStart", "SessionEnd"]) {
    const list = settings.hooks[event] ??= [];
    const args = ["local-event", "claude", event];
    const command = [node, cli, ...args].map(q).join(" ");
    const legacy = [oldCli, ...args].map(q).join(" ");
    let installed = false;
    for (const group of list) {
      for (const hook of group.hooks ?? []) {
        if (hook.type !== "command") continue;
        // Match one shell-quoted executable followed by the exact old arguments.
        const tail = hook.command?.match(/^'(?:[^']|'\\'')*\/node' (.*)$/s)?.[1];
        if (tail === legacy || tail === [cli, ...args].map(q).join(" ") && hook.command !== command) {
          hook.command = command;
          changed = true;
        }
        if (hook.command === command) installed = true;
      }
    }
    if (installed) continue;
    list.push({ hooks: [{ type: "command", command }] });
    changed = true;
  }
  said.push(changed ? "The check after each session is installed." : "The check after each session was already installed.");

  // 3. the status line
  const line = [node, join(dirname(health), "line.mjs")].map(q).join(" ");
  if (!settings.statusLine) {
    settings.statusLine = { type: "command", command: line };
    changed = true;
    said.push("The status line shows the health of the context, with a link to view and fix it.");
  } else if (!settings.statusLine?.command?.includes("line.mjs") && !settings.statusLine?.command?.includes("gcontext-statusline")) {
    said.push(`You already have a status line. To show the health of the context in it, add the output of this command to it (it reads the same input): ${line}`);
  } else said.push("The status line already shows the health of the context.");
  if (changed) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
  }

  // 2. /gcontext
  const command = join(config, "commands", "gcontext.md");
  const template = readFileSync(new URL("../local/commands/gcontext.md", import.meta.url), "utf8");
  const captures = [node, cli, "captures"].map(q).join(" ");
  const text = template.replace("{{command}}", () => captures);
  const before = existsSync(command) ? readFileSync(command, "utf8") : null;
  if (before === null || before !== text && generatedShortcut(before, template)) {
    mkdirSync(dirname(command), { recursive: true });
    writeFileSync(command, text);
    said.push("Type /gcontext in Claude Code to open the health of this project.");
  } else if (before !== text) said.push(`You already have your own /gcontext command, so it stays. To open the health of this project from Claude Code, add a command that runs: ${captures}`);
  else said.push("Type /gcontext in Claude Code to open the health of this project.");

  // 4. the first report, and the check on
  if (!existsSync(join(data, healthKey(root), "settings.json")))
    execFileSync(node, [health, root, "--no-calls", "--no-open"], { stdio: "ignore", timeout: 180000 });
  await setAuto(healthKey(root), { on: true });
  said.push(`The project ${root} is checked after each session from now on. The first score comes after the next session ends.`);
  return said.join("\n");
}

function generatedShortcut(before: string, template: string): boolean {
  const command = /^(Run `)'\/(?:[^']|'\\'')*' '(?:[^']|'\\'')*\/bin\/gcontext\.js' 'captures'(?=`)/m;
  if (!command.test(before)) return false;
  const normalized = before.replace(command, "$1{{command}}");
  // The original generated template had no description. Keep its exact fingerprint for upgrades.
  return normalized === template || createHash("sha256").update(normalized).digest("hex") ===
    "a6d98d1e32bbc6256c329d1eb4bc68007d5843fb9c3dfc167642f757d998e344";
}

function gitRoot(cwd: string): string {
  try { return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim(); } catch { return resolve(cwd); }
}
