// gcontext setup --basic: basic gcontext for the project of the current folder, with no handbook. The agent of the user
// runs it from one pasted sentence, so the user never types a command. It:
//   1. adds the SessionStart and SessionEnd hooks of gcontext to ~/.claude/settings.json (the check after each session),
//   2. writes the /gcontext command (~/.claude/commands/gcontext.md), which opens the project screen,
//   3. adds the health hint to the status line, or says the one line to add when a status line is already there,
//   4. makes a first report of the project with no model call, and turns the check after each session on.
// It changes nothing in the context files of the project. Each step that is already done is left as it is.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { healthCommand, healthData, healthKey, healthToolRoot, setAuto } from "../local/health-tool.js";

const q = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

type Settings = { hooks?: Record<string, Array<{ matcher?: string; hooks?: Array<{ type: string; command?: string }> }>>; statusLine?: { type: string; command?: string } } & Record<string, unknown>;

export async function basicSetup(cwd: string): Promise<string> {
  const root = gitRoot(cwd);
  const said: string[] = [];
  const cli = resolve(fileURLToPath(new URL("../../bin/gcontext.js", import.meta.url)));
  const node = process.execPath;

  // 1. the hooks
  const file = join(homedir(), ".claude", "settings.json");
  const settings: Settings = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  settings.hooks ??= {};
  let changed = false;
  for (const event of ["SessionStart", "SessionEnd"]) {
    const list = settings.hooks[event] ??= [];
    if (list.some((group) => (group.hooks ?? []).some((hook) => hook.command?.includes(`'local-event' 'claude' '${event}'`)))) continue;
    list.push({ hooks: [{ type: "command", command: [node, cli, "local-event", "claude", event].map(q).join(" ") }] });
    changed = true;
  }
  said.push(changed ? "The check after each session is installed." : "The check after each session was already installed.");

  // 3. the status line
  const tool = healthToolRoot();
  const line = tool ? [node, join(tool, "bin", "line.mjs")].map(q).join(" ") : null;
  if (line && !settings.statusLine) {
    settings.statusLine = { type: "command", command: line };
    changed = true;
    said.push("The status line shows the health of the context, with a link to view and fix it.");
  } else if (line && !settings.statusLine?.command?.includes("line.mjs") && !settings.statusLine?.command?.includes("gcontext-statusline")) {
    said.push(`You already have a status line. To show the health of the context in it, add the output of this command to it (it reads the same input): ${line}`);
  } else said.push("The status line already shows the health of the context.");
  if (changed) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
  }

  // 2. /gcontext
  const command = join(homedir(), ".claude", "commands", "gcontext.md");
  const text = `Run \`${[node, cli, "captures"].map(q).join(" ")}\` in this project. Copy only the text between the marker lines, word for word. Omit the markers and write nothing else. On failure, copy the marked error and stop.\n`;
  // A /gcontext command that gcontext did not write (it names no gcontext.js) stays as it is.
  const before = existsSync(command) ? readFileSync(command, "utf8") : null;
  if (before === null || before !== text && before.includes("gcontext.js")) {
    mkdirSync(dirname(command), { recursive: true });
    writeFileSync(command, text);
    said.push("Type /gcontext in Claude Code to open the health of this project.");
  } else if (before !== text) said.push(`You already have your own /gcontext command, so it stays. To open the health of this project from Claude Code, add a command that runs: ${[node, cli, "captures"].map(q).join(" ")}`);
  else said.push("Type /gcontext in Claude Code to open the health of this project.");

  // 4. the first report, and the check on
  const data = healthData(), health = healthCommand();
  if (!data || !health) return [...said, "The health tool is missing from this install of gcontext."].join("\n");
  if (!existsSync(join(data, healthKey(root), "settings.json")))
    execFileSync(node, [health, root, "--no-calls", "--no-open"], { stdio: "ignore", timeout: 180000 });
  await setAuto(healthKey(root), { on: true });
  said.push(`The project ${root} is checked after each session from now on. The first score comes after the next session ends.`);
  return said.join("\n");
}

function gitRoot(cwd: string): string {
  try { return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8" }).trim(); } catch { return resolve(cwd); }
}
