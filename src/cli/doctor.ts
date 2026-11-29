// gcontext doctor: the checks of the machine and of each handbook of the data folder. One line for each check, ok or
// FAIL, and one fix line for each failure. It makes no model call: claude --version only prints the version.
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "../gateway/facts/ledger.js";
import { paths } from "../gateway/state/handbook.js";
import { NAME, dataDirectory, instancePaths } from "../gateway/state/paths.js";
import { parseRules } from "../gateway/state/rules.js";
import { readSettings } from "../gateway/state/settings.js";
import { claudeProjectRecords } from "../readers/claude-code/records.js";
import { agentLine, agentsFolder, handbookAgents, hasClaudeCodeReader, sends } from "../gateway/agents/presets.js";
import { checkReadStatus } from "./load.js";
import { BUILD } from "../built.js";
import { gcontextOnPath } from "./on-path.js";
import { lockHolder } from "../gateway/state/lock.js";
import { autoLock } from "../gateway/auto/marks.js";
import { loginStatus } from "../local/install.js";

type Check = { ok: boolean; label: string; fix?: string };
const pass = (label: string): Check => ({ ok: true, label });
const fail = (label: string, fix: string): Check => ({ ok: false, label, fix });

// The gcontext command of the PATH. Another program with the same name, such as an old tool, runs in its place, so it
// fails. Another checkout of gcontext is only named. The hooks of a handbook need it: checkReadStatus of load.ts.
function command(): Check {
  const found = gcontextOnPath();
  if (found.state === "missing") return pass(`gcontext is not on the PATH: ${BUILD ? "npm install -g" : "npm link"} adds it`);
  if (found.state === "own") return pass(`gcontext command ${found.path}`);
  if (found.state === "other") return pass(`gcontext command ${found.path}: another ${found.kind}, ${found.folder}`);
  return fail(`gcontext on the PATH is ${found.path}, another program`, `Remove that program, or put the folder of npm ${BUILD ? "install -g" : "link"} first on the PATH: export PATH="$(npm prefix -g)/bin:$PATH".`);
}

// The first line of the output of a program, or null when it does not run.
function version(command: string): string | null {
  const run = spawnSync(command, ["--version"], { encoding: "utf8", timeout: 20_000 });
  return run.status === 0 ? (run.stdout || run.stderr).trim().split("\n")[0] ?? "" : null;
}

function machine(): Check[] {
  const checks: Check[] = [];
  const major = Number(process.versions.node.split(".")[0]);
  checks.push(major >= 22 ? pass(`Node ${process.versions.node}`) : fail(`Node ${process.versions.node}: gcontext needs Node 22 or later`, "Install Node 22 or later from https://nodejs.org."));
  const uv = version("uv");
  checks.push(uv ? pass(uv) : fail("uv is not on the PATH: the fact index runs its local embedding model with uv", "Install uv: https://docs.astral.sh/uv/getting-started/installation/"));
  const claude = version("claude");
  checks.push(claude ? pass(`claude ${claude}`) : fail("claude is not on the PATH: the model calls of gcontext run claude -p", "Install Claude Code (npm install -g @anthropic-ai/claude-code), then run claude once to log in."));
  if (claude) {
    // claude auth status makes no model call. It looks in the same home folder as the model runner.
    const home = process.env.GCONTEXT_CLAUDE_HOME;
    const auth = spawnSync("claude", ["auth", "status"], { encoding: "utf8", timeout: 20_000, env: { ...process.env, ...(home ? { HOME: home } : {}) } });
    checks.push(/"loggedIn"\s*:\s*true/.test(auth.stdout ?? "") ? pass("claude login")
      : fail("claude has no login: the model calls of gcontext use your Claude Code login", "Run claude once and log in."));
  }
  const codex = version("codex");
  checks.push(codex ? pass(`codex ${codex}`) : fail("codex is not on the PATH: gcontext captures Codex sessions with it", "Install Codex (npm install -g @openai/codex), then run codex login."));
  if (codex) {
    const auth = loginStatus("codex", "codex", process.env, process.cwd());
    checks.push(auth === true ? pass("codex login")
      : auth === false ? fail("codex has no login: gcontext uses your Codex login", "Run codex login.")
      : fail("codex login could not be checked", "Run codex login status, then sign in if needed."));
  }
  checks.push(command());
  const root = dataDirectory();
  if (!existsSync(root)) checks.push(pass(`data folder ${root} (missing: setup creates it)`));
  else if (!statSync(root).isDirectory()) checks.push(fail(`data folder ${root} is a file`, "Set GCONTEXT_DATA_DIR to a folder, or move the file aside."));
  else {
    try { accessSync(root, constants.W_OK); checks.push(pass(`data folder ${root}`)); }
    catch { checks.push(fail(`data folder ${root} is not writable`, `Give your user write access to ${root}.`)); }
  }
  return checks;
}

async function handbook(name: string): Promise<Check[]> {
  const state = instancePaths(name);
  const checks: Check[] = [];
  let settings: ReturnType<typeof readSettings>;
  try { settings = readSettings(name); checks.push(pass(`settings ${state.settings}`)); }
  catch (error) { return [fail(`settings: ${(error as Error).message}`, `Edit ${state.settings}.`)]; }
  for (const [label, file] of [["handbook", state.lock], ["automatic capture", autoLock(state.root)]] as const) {
    const holder = lockHolder(file);
    if (holder) {
      const seconds = holder.time ? Math.max(0, Math.floor((Date.now() - Date.parse(holder.time)) / 1000)) : 0;
      checks.push(pass(`${label} lock is held${holder.pid ? ` by process ${holder.pid}` : ""}, age ${seconds} s`));
    }
  }
  try {
    const rules = parseRules(readFileSync(state.rules, "utf8"));
    checks.push(pass(`rules ${state.rules}: ${rules.keep.length} keep lines, ${rules.ban.length} drop lines${rules.keep.length ? "" : " (the purpose guides the capture)"}`));
  } catch (error) { checks.push(fail(`rules: ${(error as Error).message}`, `Fix ${state.rules}.`)); }
  const folder = settings.handbook;
  if (!existsSync(folder) || !statSync(folder).isDirectory()) checks.push(fail(`handbook folder ${folder} does not exist`, `Restore the handbook folder or correct its path in settings.json.`));
  else if (!existsSync(join(folder, "index.md"))) checks.push(fail(`handbook folder ${folder} has no index.md`, `Write ${join(folder, "index.md")}: the root guide of the handbook.`));
  else checks.push(pass(`handbook folder ${folder} with its index.md`));
  const reader = settings.reader;
  // A handbook on a server: the agents that registered (docs/agents/contract/). A file that does not read fails here, and
  // the other agents go on. The reader of a Claude Code agent reads the records that the agent sends; its project
  // folder is on the machine of the agent.
  const { agents, broken } = handbookAgents(name);
  for (const item of broken) checks.push(fail(`agent ${item.id}: the agent file does not read. ${item.error}`, `Register the agent again (manual/advanced/conventions.md), or fix ${join(agentsFolder(name), `${item.id}.json`)}.`));
  for (const agent of agents) checks.push(pass(`agent ${agentLine(agent)}`));
  const claude = agents.filter(hasClaudeCodeReader);
  if (claude.length || broken.length) {
    const seen = new Set<string>();
    for (const agent of claude.filter(sends)) {
      const location = (await claudeProjectRecords(agent.reader.project, agent.reader.records)).location;
      if (seen.has(location)) continue;
      seen.add(location);
      checks.push(existsSync(location) ? pass(`sessions ${location}: ${readdirSync(location).filter((file) => file.endsWith(".jsonl")).length} records`)
        : pass(`sessions ${location}: no record yet. The Stop hook of the agent sends the first one.`));
    }
  } else if (reader.name === "claude-code") {
    const display = checkReadStatus(name, fileURLToPath(new URL("../../", import.meta.url)));
    checks.push(display.ok ? pass(display.label) : fail(display.label, display.fix!));
    if (!existsSync(reader.project)) checks.push(fail(`project folder ${reader.project} does not exist`, `Fix reader.project in ${state.settings}.`));
    else {
      const location = (await claudeProjectRecords(reader.project)).location;
      if (existsSync(location)) checks.push(pass(`sessions ${location}: ${readdirSync(location).filter((file) => file.endsWith(".jsonl")).length} transcripts`));
      // A new project: Claude Code makes the folder with its first session.
      else checks.push(pass(`sessions ${location}: no session yet`));
    }
  } else {
    const location = reader.location ?? join(state.root, "inbox");
    checks.push(existsSync(location) ? pass(`sessions ${location}: ${readdirSync(location).filter((file) => file.endsWith(".json")).length} packages`)
      : fail(`sessions ${location} does not exist`, `Make the folder ${location}, or fix reader.location in ${state.settings}.`));
  }
  // The texts of the agents (POST /text). The folder comes with the first text.
  if (existsSync(state.text)) checks.push(pass(`texts ${state.text}: ${readdirSync(state.text).filter((file) => file.endsWith(".json")).length} texts`));
  try {
    const ledger = load(paths(name).ledger);
    // The first build is a step that the person starts. Until it ends, a capture of a handbook with content waits.
    // setup creates it for a handbook of the local version, so there it must exist.
    const state = ledger ? "the first build did not finish" : "not built yet";
    checks.push(ledger && ledger.firstBuild !== "open" ? pass(`fact index: ${ledger.entries.length} facts in ${Object.keys(ledger.files).length} files`)
      : settings.rules !== undefined && settings.factIndex === "code" ? fail(`fact index: ${state}`, `Build the fact index for ${name} in the viewer. No model call.`)
      : pass(`fact index: ${state}. Build the fact index for ${name} in the viewer before the first capture.`));
  } catch (error) { checks.push(fail("fact index: corrupt", (error as Error).message)); }
  return checks;
}

export async function doctor(): Promise<{ text: string; ok: boolean }> {
  const lines: string[] = [];
  const show = (checks: Check[]) => { for (const check of checks) lines.push(`${check.ok ? "ok  " : "FAIL"}  ${check.label}`, ...(check.fix ? [`      fix: ${check.fix}`] : [])); };
  const all: Check[] = machine();
  show(all);
  const root = dataDirectory();
  const names = existsSync(root) && statSync(root).isDirectory() ? readdirSync(root).filter((name) => NAME.test(name) && statSync(join(root, name)).isDirectory()).sort() : [];
  let count = 0;
  for (const name of names) {
    const state = instancePaths(name);
    if (!existsSync(state.settings) && !existsSync(state.rules)) {
      // A state folder of an earlier version: config.md and handbook.json.
      if (existsSync(join(state.root, "config.md"))) {
        const checks = [fail(`${state.root} is a state folder of an earlier version (config.md, handbook.json)`, `Keep a copy of the old rules. Run gcontext setup in the project folder.`)];
        lines.push("", `handbook ${name}`); show(checks); all.push(...checks); count += 1;
      }
      continue;
    }
    count += 1;
    const checks = await handbook(name);
    lines.push("", `handbook ${name}`);
    show(checks);
    all.push(...checks);
  }
  if (!count) lines.push("", `No handbook in ${root} yet. Run gcontext setup in the project folder.`);
  const failed = all.filter((check) => !check.ok).length;
  lines.push("", failed ? `${failed} ${failed === 1 ? "check fails" : "checks fail"}.` : "Every check passes.");
  return { text: `${lines.join("\n")}\n`, ok: !failed };
}
