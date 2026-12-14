import { createInterface } from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join } from "node:path";
import { agentSpawn, commandEnd, commandLine, slash, windows } from "./command-line.js";

import { Fault } from "./messages.js";
export const agentName = (host: string) => host === "codex" ? "Codex" : "Claude Code";
import { randomUUID } from "node:crypto";
import { inside, json, local, outside, plain, record, save, sha } from "./registry.js";
import { dataDirectory } from "../gateway/state/paths.js";
import { DisplayError, messages } from "./messages.js";
import { statusLineCommand } from "./health-tool.js";
import { ensureWorker, stopWorker } from "./worker-start.js";
const say = messages(new URL("./messages.md", import.meta.url));
export const hosts = ["claude", "codex"] as const;
export type Host = typeof hosts[number];
export const configRoot = (host: Host) =>
  host === "claude"
    ? process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")
    : process.env.CODEX_HOME || join(homedir(), ".codex");
// The folders of PATH, split by the delimiter of the system (":" or ";").
export const pathFolders = (value = process.env.PATH ?? "") => value.split(delimiter).filter((p) => isAbsolute(p));
// The names of a program: on Windows also with each extension of PATHEXT (claude.cmd, uv.exe).
const programNames = (name: string) => windows
  ? [...(process.env.PATHEXT ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean).map((ext) => name + ext.toLowerCase()), name]
  : [name];
export function candidates(name: string) {
  const scope = process.env.GCONTEXT_PROOF_BIN_ROOT;
  const dirs = pathFolders();
  if (!scope) {
    dirs.push(join(homedir(), ".local", "bin"), dirname(process.execPath));
    if (windows) { if (process.env.APPDATA) dirs.push(join(process.env.APPDATA, "npm")); }
    else dirs.push("/opt/homebrew/bin", "/usr/local/bin");
  }
  return [...new Set(dirs)].filter((d) => !scope || inside(scope, d) && d !== scope)
    .flatMap((d) => programNames(name).map((n) => join(d, n)));
}
function stable(path: string) {
  if (/[\\/](?:cmux-cli-shims|\.cmuxterm|\.npm[\\/]_npx|fnm_multishells)[\\/]/.test(path)) return false;
  const root = process.env.GCONTEXT_PROOF_BIN_ROOT;
  if (root) return inside(root, path) && path !== root;
  if (windows) return !inside(tmpdir(), path);
  return !/^\/(?:private\/)?(?:tmp\/|var\/folders\/)/.test(path);
}
export function binary(name: string) {
  for (const entry of candidates(name)) {
    try {
      const target = realpathSync(entry);
      if (!stable(entry) || !stable(target) || !statSync(target).isFile()) continue;
      accessSync(target, constants.X_OK);
      return entry;
    } catch {}
  }
  return undefined;
}
export function loginEnvironment(entries: string[], base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const username = userInfo().username;
  const env: NodeJS.ProcessEnv = {
    USER: username,
    LOGNAME: username,
    HOME: base.HOME || homedir(),
    GCONTEXT_BACKGROUND: "1",
    // The uv that setup checked comes first: the helper runs "uv" by name, and another folder can hold another uv.
    PATH: [
      ...new Set([
        ...([binary("uv")].filter(Boolean) as string[]).map(dirname),
        ...entries.map(dirname),
        dirname(process.execPath),
        ...(windows ? systemFolders(base) : ["/usr/bin", "/bin"]),
      ]),
    ].join(delimiter),
  };
  // Windows: the folders of the user and of the system that a program needs to start.
  const windowsKeys = ["USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "SystemDrive", "ComSpec", "PATHEXT", "TEMP", "TMP", "HOMEDRIVE", "HOMEPATH"];
  for (const key of ["SHELL", "TMPDIR", "LANG", "LC_ALL", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME", ...(windows ? windowsKeys : [])]) {
    if (base[key]) env[key] = base[key];
  }
  env.GCONTEXT_DATA_DIR = dataDirectory();
  for (const key of ["GCONTEXT_CAPTURE_LIMIT", "GCONTEXT_DOOR_PORT"]) if (process.env[key]) env[key] = process.env[key];
  if (process.env.GCONTEXT_PROOF_BIN_ROOT) {
    env.GCONTEXT_PROOF_BIN_ROOT = process.env.GCONTEXT_PROOF_BIN_ROOT;
    if (process.env.GCONTEXT_TEST_TIMEOUT_MS) env.GCONTEXT_TEST_TIMEOUT_MS = process.env.GCONTEXT_TEST_TIMEOUT_MS;
  }
  return env;
}
// Windows: the system folder, and the folder of git, which the helper needs.
function systemFolders(base: NodeJS.ProcessEnv) {
  const root = base.SystemRoot ?? process.env.SystemRoot ?? "C:\\Windows";
  const git = pathFolders(base.PATH ?? "").find((d) => existsSync(join(d, "git.exe")));
  return [join(root, "System32"), root, ...(git ? [git] : [])];
}
export function neutralCwd() {
  const cwd = join(local(), "runner");
  mkdirSync(cwd, { recursive: true, mode: 0o700 });
  return cwd;
}
export function authStatus(host: Host, inst: Install, ordinary = false) {
  const entry = inst.agents[host]!;
  return loginStatus(host, entry, ordinary ? process.env : loginEnvironment([entry], inst.environment), ordinary ? process.cwd() : neutralCwd());
}
export function loginStatus(host: Host, entry: string, env: NodeJS.ProcessEnv, cwd: string) {
  const start = agentSpawn(entry, host === "claude" ? ["auth", "status"] : ["login", "status"]);
  const r = spawnSync(start.command, start.args, {
    shell: start.shell,
    windowsHide: true,
    env,
    cwd,
    timeout: 8000,
    maxBuffer: 32768,
    encoding: "utf8",
  });
  if (r.error || r.signal) return undefined;
  if (host === "claude") {
    try {
      const value = JSON.parse(r.stdout).loggedIn;
      if (typeof value === "boolean") return value;
    } catch {}
  } else {
    const value = (r.stdout + "\n" + r.stderr).trim();
    if (r.status === 0 && /^logged in\b/i.test(value)) return true;
    if (/^not logged in\b/i.test(value)) return false;
  }
  return undefined;
}
export const receipt = () => join(local(), "install.json");
export type Owned = {
  path: string;
  before: string | null;
  after: string;
  hash?: string;
  commands?: Record<string, string>;
  // The status line that gcontext wrote in settings.json (the score of the check), so uninstall removes only its own.
  statusLine?: string;
};
export type Install = {
  // 2: the worker starts on demand. 1: the worker of 0.3.0, a launchd job (plist), which the next start takes off.
  version: 1 | 2;
  environment?: NodeJS.ProcessEnv;
  node: string;
  cli: string;
  files: Owned[];
  plist?: string;
  agents: Partial<Record<Host, string>>;
};
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// The launchd job of 0.3.0 and its plist in ~/Library/LaunchAgents. Only an install of 0.3.0 on macOS has one.
export const legacyPlist = (inst: Pick<Install, "plist">) =>
  inst.plist ?? join(homedir(), "Library/LaunchAgents", "ai.gcontext.capture.plist");
// Stop the launchd job of this plist. launchd removes a job after bootout returns, so wait until it is gone.
export function stopLaunchdJob(plist: string) {
  if (process.platform !== "darwin") return;
  const target = "gui/" + process.getuid!() + "/" + basename(plist, ".plist");
  const loaded = () => spawnSync("launchctl", ["print", target], { stdio: "ignore" }).status === 0;
  spawnSync("launchctl", ["bootout", target], { stdio: "ignore" });
  for (let i = 0; i < 50 && loaded(); i++) pause(200);
}
// Take the launchd job of 0.3.0 off: stop it, move its plist to originals/ (never delete it), and drop it from the
// receipt. Safe to run twice. It runs launchctl only when the receipt names a plist or one of gcontext is there.
export function removeLaunchdJob(inst: Install): Install {
  const { plist: _plist, ...rest } = inst;
  const path = legacyPlist(inst);
  const result: Install = { ...rest, version: 2, files: inst.files.filter((f) => f.path !== path) };
  if (process.platform !== "darwin") return result;
  const label = basename(path, ".plist");
  let text: string | null = null;
  try { text = readFileSync(path, "utf8"); } catch { /* No plist. */ }
  const owned = inst.files.find((f) => f.path === path);
  const ours = text !== null && (text === owned?.after ||
    text.includes("<string>" + label + "</string>") && text.includes("<string>local-worker</string>"));
  if (!inst.plist && !ours) return result;
  stopLaunchdJob(path);
  if (ours) {
    try {
      const aside = join(local(), "originals", label + "-" + randomUUID() + ".plist");
      mkdirSync(dirname(aside), { recursive: true, mode: 0o700 });
      try { renameSync(path, aside); } catch { renameSync(path, path + "." + randomUUID() + ".aside"); }
    } catch { /* Another start moved it first. */ }
  }
  return result;
}
function settingsJson(text: string, path: string) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Fault("SETTINGS_BROKEN", { path });
  }
}
function eventsOff(host: Host, path: string) {
  return new Fault(
    "EVENTS_OFF",
    { agent: agentName(host), path, setting: host === "claude" ? "disableAllHooks" : "hooks = false" },
    host,
  );
}

function applyFiles(files: Owned[], made: Owned[]) {
  for (const f of files) {
    const before = existsSync(f.path) ? readFileSync(plain(f.path), "utf8") : null;
    if (before !== f.before) throw new DisplayError(say("file-changed", { path: f.path }));
    if (before !== null) save(join(local(), "originals", sha(f.path) + "-" + randomUUID()), before);
    save(f.path, f.after);
    made.push(f);
  }
}
function rollBack(files: Owned[]) {
  for (const f of files.reverse()) {
    if (readFileSync(f.path, "utf8") !== f.after) continue;
    if (f.before !== null) save(f.path, f.before);
    else renameSync(f.path, f.path + "." + randomUUID() + ".aside");
  }
}
function installation(cli = realpathSync(process.argv[1]!)): Install {
  const entries = hosts.map((h) => [h, binary(h)]).filter(([, file]) => file);
  const agents: Install["agents"] = Object.fromEntries(entries);
  const prior = existsSync(receipt()) ? json<Install>(receipt()) : undefined;
  return {
    version: 2,
    node: process.execPath,
    cli,
    agents,
    files: prior?.files ?? [],
    environment: loginEnvironment(Object.values(agents)),
    ...(prior?.plist && { plist: prior.plist }),
  };
}
function agentFiles(project: string, host: Host, inst: Install, owned: Owned[]) {
  const { node, cli } = inst;
  const files: { change: Owned; restore: string | null }[] = [];
  const commands = Object.fromEntries(
    ["SessionStart", "SessionEnd"].map((e) => [e, commandLine(node, cli, "local-event", host, e)]),
  );
  const path = join(configRoot(host), host === "claude" ? "settings.json" : "hooks.json");
  outside(project, path);
  const before = existsSync(path) ? readFileSync(path, "utf8") : null;
  let restore = before;
  {
    const cfg = settingsJson(before ?? "{}", path);
    if (cfg?.disableAllHooks) throw eventsOff(host, path);
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg) || cfg.disableAllHooks) {
      throw new DisplayError(say("enable-session-events-in", { path }));
    }
    cfg.hooks ??= {};
    const baseline = structuredClone(cfg);
    let adopted = false;
    for (const [event, command] of Object.entries(commands)) {
      cfg.hooks[event] ??= [];
      const old = owned.find((f) => f.path === path)?.commands?.[event];
      const suffix = commandEnd("local-event", host, event);
      let found = false;
      for (const [i, group] of cfg.hooks[event].entries()) {
        const hooks = group.hooks ?? [];
        for (const [j, entry] of hooks.entries()) {
          if (!(old ? entry.command === old : typeof entry.command === "string" && entry.command.endsWith(suffix))) continue;
          entry.command = command;
          found = true;
          if (!old) {
            baseline.hooks[event][i].hooks.splice(j, 1);
            if (!baseline.hooks[event][i].hooks.length) baseline.hooks[event].splice(i, 1);
            adopted = true;
          }
          break;
        }
        if (found) break;
      }
      if (!found) cfg.hooks[event].push({ hooks: [{ type: "command", command }] });
      if (found && !old) {
        if (!baseline.hooks[event].length) delete baseline.hooks[event];
      }
    }
    if (adopted) {
      if (!Object.keys(baseline.hooks).length) delete baseline.hooks;
      restore = JSON.stringify(baseline, null, 2) + "\n";
    }
    // The status line of the check, the same one that basic setup writes. Only when there is none yet, or when it is
    // the one gcontext wrote before: a status line of the person stays.
    let statusLine: string | undefined;
    const line = host === "claude" ? statusLineCommand(node) : null;
    const ownLine = owned.find((f) => f.path === path)?.statusLine;
    if (line && (!cfg.statusLine || ownLine && cfg.statusLine.command === ownLine)) {
      cfg.statusLine = { type: "command", command: line };
      statusLine = line;
    }
    const after = JSON.stringify(cfg, null, 2) + "\n";
    files.push({ change: { path, before, after, hash: sha(after), commands, ...(statusLine && { statusLine }) }, restore });
  }
  // The shortcuts: /gcontext (and $gcontext in Codex) opens the captures, /gcontext-show opens show-context for the
  // session. A file that gcontext did not write and that does not have the form of its template stays as it is.
  const shortcuts = host === "claude"
    ? claudeCommands.map((name) => ({ path: join(configRoot(host), "commands", name), template: new URL("./commands/" + name, import.meta.url) }))
    : [{ path: join(homedir(), ".agents/skills/gcontext/SKILL.md"), template: new URL("../../skills/gcontext/SKILL.md", import.meta.url) }];
  for (const { path: shortcut, template: url } of shortcuts) {
    outside(project, shortcut);
    const original = existsSync(shortcut) ? readFileSync(shortcut, "utf8") : null;
    const [prefix, suffix] = readFileSync(url, "utf8").split("{{command}}") as [string, string];
    if (original === null || owned.some((f) => f.path === shortcut) ||
        original.length >= prefix.length + suffix.length && original.startsWith(prefix) && original.endsWith(suffix)) {
      const word = slash(shortcut).endsWith("/gcontext-show.md") ? "show" : "captures";
      const after = prefix + commandLine(node, cli, word) + suffix;
      files.push({ change: { path: shortcut, before: original, after, hash: sha(after) }, restore: null });
    }
  }
  return files;
}
// The Claude Code commands that setup writes in <config>/commands/, each from its template in ./commands/.
const claudeCommands = ["gcontext.md", "gcontext-show.md"];
function entryHost(f: Owned): Host {
  const path = slash(f.path);
  return path.endsWith("/settings.json") || claudeCommands.some((name) => path.endsWith("/commands/" + name)) ? "claude" : "codex";
}
export function installAgentEntries(project: string, inst: Install, made: Owned[], onFault: (host: Host, fault: Fault) => void) {
  const files = [...inst.files];
  for (const h of hosts) {
    if (!inst.agents[h]) continue;
    const registered = files.filter((f) => f.path !== inst.plist && entryHost(f) === h);
    try {
      if (h === "claude") projectEvents(project);
      // Check the host settings before writing its command and entries.
      verifyHost(h, registered);
      const additions = agentFiles(project, h, inst, registered);
      for (const { change: next, restore } of additions) {
        const index = files.findIndex((f) => f.path === next.path);
        const prior = files[index];
        if (
          prior && (prior.after === next.after || next.commands && JSON.stringify(next.commands) === JSON.stringify(prior.commands) && next.statusLine === prior.statusLine)
        ) {
          continue;
        }
        applyFiles([next], made);
        if (prior) files[index] = { ...next, before: prior.before };
        else files.push({ ...next, before: restore });
      }
    } catch (error) {
      if (!(error instanceof Fault)) throw error;
      onFault(h, error);
    }
  }
  return { ...inst, files };
}

export function install(project: string, onFault: (host: Host, fault: Fault) => void = (_, error) => {
  throw error;
}) {
  outside(project, local());
  const made: Owned[] = [];
  try {
    const inst = installAgentEntries(project, installation(), made, onFault);
    return installHelper(project, inst);
  } catch (error) {
    rollBack(made);
    throw error;
  }
}

// Record the receipt and start the worker. A worker of an earlier receipt (another node, program, or environment)
// stops first, so the next one runs with the new values.
export function installHelper(project: string, inst = installation(), cli = inst.cli): Install {
  outside(project, local());
  const prior = existsSync(receipt()) ? json<Install>(receipt()) : undefined;
  const result: Install = { ...removeLaunchdJob(inst), cli };
  record(receipt(), result);
  if (
    !prior || prior.node !== result.node || prior.cli !== result.cli ||
    JSON.stringify(prior.environment) !== JSON.stringify(result.environment)
  ) {
    stopWorker();
  }
  ensureWorker();
  return result;
}
export function projectEvents(project: string) {
  for (const name of [".claude/settings.json", ".claude/settings.local.json"]) {
    const path = plain(join(project, name));
    if (existsSync(path) && settingsJson(readFileSync(path, "utf8"), path).disableAllHooks) {
      throw eventsOff("claude", path);
    }
  }
}

export function legacyConnection(path: string, text: string): boolean {
  if (path.endsWith(".md")) return text.includes("<!-- gcontext:begin -->");
  const mentions = (value: unknown): boolean => typeof value === "string" ? /gcontext/i.test(value) :
    !!value && typeof value === "object" && Object.values(value).some(mentions);
  let config;
  try { config = JSON.parse(text); } catch { return false; }
  if (path !== ".mcp.json") return mentions(config?.hooks) || mentions(config?.statusLine);
  return Object.entries(config?.mcpServers ?? {}).some(([name, server]) => {
    const entry = server as { command?: unknown; args?: unknown } | null;
    return mentions(name) || mentions(entry?.command) || mentions(entry?.args);
  });
}

// Only request the local hook inventory. Codex computes the trust state for the current commands.
export async function codexEvents(inst: Install, project: string) {
  const exe = inst.agents.codex;
  if (!exe) return;
  const file = inst.files.find((f) => f.commands && slash(f.path).endsWith("/hooks.json"));
  const approval = () => new Fault("HOOK-APPROVAL", {}, "codex");
  if (!file?.commands || binary("codex") !== exe) throw approval();
  const start = agentSpawn(exe, ["app-server"]);
  const child = spawn(start.command, start.args, {
    shell: start.shell,
    windowsHide: true,
    cwd: project,
    env: loginEnvironment([exe], inst.environment),
    stdio: ["pipe", "pipe", "ignore"],
  });
  child.on("error", () => child.stdout.destroy());
  child.stdin.on("error", () => child.stdout.destroy());
  const timer = setTimeout(() => child.kill("SIGKILL"), 8000);
  const send = (msg: object) => child.stdin.write(JSON.stringify(msg) + "\n");
  try {
    send({
      id: 1,
      method: "initialize",
      params: {
        clientInfo: { name: "gcontext", version: "0.1.0" },
        capabilities: { experimentalApi: true },
      },
    });
    for await (const line of createInterface({ input: child.stdout })) {
      const response = JSON.parse(line);
      if (response.error) throw approval();
      if (response.id === 1) {
        send({ method: "initialized" });
        send({ id: 2, method: "hooks/list", params: { cwds: [project] } });
      } else if (response.id === 2) {
        type Hook = { sourcePath: string; eventName: string; command?: string; enabled: boolean; trustStatus: string };
        const entry = response.result?.data?.find((e: { cwd: string }) => e.cwd === project);
        if (!entry || entry.errors?.length) throw approval();
        for (const [event, cmd] of Object.entries(file.commands)) {
          const hook = (entry.hooks as Hook[]).find((h) =>
            h.sourcePath === file.path && h.command === cmd &&
            h.eventName.toLowerCase().replaceAll("_", "") === event.toLowerCase()
          );
          if (!hook || !["managed", "trusted"].includes(hook.trustStatus)) throw approval();
          if (!hook.enabled) throw eventsOff("codex", join(dirname(file.path), "config.toml"));
        }
        return;
      }
    }
    throw approval();
  } catch (e) {
    throw e instanceof Fault ? e : approval();
  } finally {
    clearTimeout(timer);
    child.stdin.end();
    child.kill();
  }
}
function verifyHost(host: Host, files: Owned[]) {
  if (host === "codex") {
    const settings = plain(join(configRoot("codex"), "config.toml"));
    if (
      existsSync(settings) && /^\s*(?:features\.)?hooks\s*=\s*false\s*(?:#.*)?$/m.test(readFileSync(settings, "utf8"))
    ) {
      throw eventsOff("codex", settings);
    }
  }
  for (const f of files) {
    const body = readFileSync(plain(f.path), "utf8");
    if (f.commands) {
      const cfg = settingsJson(body, f.path);
      if (cfg.disableAllHooks) {
        throw eventsOff(f.path.endsWith("hooks.json") ? "codex" : "claude", f.path);
      }
      for (const [event, command] of Object.entries(f.commands)) {
        if (
          cfg.disableAllHooks ||
          !cfg.hooks?.[event]?.some((g: { matcher?: string; hooks?: { type?: string; command: string }[] }) =>
            (!g.matcher || g.matcher === "*") && g.hooks?.some((h) => h.type === "command" && h.command === command)
          )
        ) {
          throw new DisplayError(say("restore-the-entry-in", { event, path: f.path }));
        }
      }
    } else if (body !== f.after) throw new DisplayError(say("installed-file-changed", { path: f.path }));
  }
}

export function verify(inst: Install, healthy: readonly Host[] = hosts) {
  for (const host of healthy) {
    if (inst.agents[host]) verifyHost(host, inst.files.filter((f) => f.path !== inst.plist && entryHost(f) === host));
  }
}
