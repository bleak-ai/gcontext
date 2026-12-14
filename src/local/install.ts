import { BUILD } from "../built.js";
import { createInterface } from "node:readline";
import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";

import { Fault } from "./messages.js";
export const agentName = (host: string) => host === "codex" ? "Codex" : "Claude Code";
import { randomUUID } from "node:crypto";
import { json, local, outside, plain, record, save, sha } from "./registry.js";
import { dataDirectory } from "../gateway/state/paths.js";
import { DisplayError, messages } from "./messages.js";
import { statusLineCommand } from "./health-tool.js";
const say = messages(new URL("./messages.md", import.meta.url));
export const hosts = ["claude", "codex"] as const;
export type Host = typeof hosts[number];
export const configRoot = (host: Host) =>
  host === "claude"
    ? process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")
    : process.env.CODEX_HOME || join(homedir(), ".codex");
export function candidates(name: string) {
  const scope = process.env.GCONTEXT_PROOF_BIN_ROOT;
  const dirs = (process.env.PATH ?? "").split(":").filter((p) => p.startsWith("/"));
  if (!scope) {
    dirs.push(join(homedir(), ".local/bin"), dirname(process.execPath), "/opt/homebrew/bin", "/usr/local/bin");
  }
  return [...new Set(dirs)].filter((d) => !scope || d.startsWith(scope + "/")).map((d) => join(d, name));
}
function stable(path: string) {
  if (/\/(?:cmux-cli-shims|\.cmuxterm|\.npm\/_npx|fnm_multishells)\//.test(path)) return false;
  const root = process.env.GCONTEXT_PROOF_BIN_ROOT;
  if (root) return path.startsWith(root + "/");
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
    PATH: [
      ...new Set([
        ...entries.map(dirname),
        dirname(process.execPath),
        ...([binary("uv")].filter(Boolean) as string[]).map(dirname),
        "/usr/bin",
        "/bin",
      ]),
    ].join(":"),
  };
  for (const key of ["SHELL", "TMPDIR", "LANG", "LC_ALL", "CLAUDE_CONFIG_DIR", "CODEX_HOME", "XDG_CONFIG_HOME"]) {
    if (base[key]) env[key] = base[key];
  }
  env.GCONTEXT_DATA_DIR = dataDirectory();
  if (process.env.GCONTEXT_HELPER_LABEL) env.GCONTEXT_HELPER_LABEL = process.env.GCONTEXT_HELPER_LABEL;
  if (process.env.GCONTEXT_PROOF_BIN_ROOT) {
    env.GCONTEXT_PROOF_BIN_ROOT = process.env.GCONTEXT_PROOF_BIN_ROOT;
    if (process.env.GCONTEXT_TEST_TIMEOUT_MS) env.GCONTEXT_TEST_TIMEOUT_MS = process.env.GCONTEXT_TEST_TIMEOUT_MS;
  }
  return env;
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
  const r = spawnSync(entry, host === "claude" ? ["auth", "status"] : ["login", "status"], {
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
  version: 1;
  environment?: NodeJS.ProcessEnv;
  node: string;
  cli: string;
  files: Owned[];
  plist: string;
  agents: Partial<Record<Host, string>>;
};
const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
const xml = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const label = process.env.GCONTEXT_HELPER_LABEL || "ai.gcontext.capture";
export function launch(...args: string[]) {
  const result = spawnSync("launchctl", args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Fault("HELPER_START");
  }
}
export const gui = () => "gui/" + process.getuid!();
const loaded = () => spawnSync("launchctl", ["print", gui() + "/" + label], { encoding: "utf8" }).status === 0;
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// launchd removes a job after bootout returns, so wait until it is gone. A bootstrap right after a bootout fails.
export function stopJob() {
  if (!loaded()) return;
  spawnSync("launchctl", ["bootout", gui() + "/" + label], { encoding: "utf8" });
  for (let i = 0; i < 50 && loaded(); i++) pause(200);
}
export function startJob(plist: string) {
  for (let i = 0; i < 10 && !loaded(); i++) {
    if (spawnSync("launchctl", ["bootstrap", gui(), plist], { encoding: "utf8" }).status === 0) break;
    pause(500);
  }
  launch("print", gui() + "/" + label);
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
    version: 1,
    node: process.execPath,
    cli,
    agents,
    files: prior?.files ?? [],
    environment: loginEnvironment(Object.values(agents)),
    plist: join(homedir(), "Library/LaunchAgents", label + ".plist"),
  };
}
function agentFiles(project: string, host: Host, inst: Install, owned: Owned[]) {
  const { node, cli } = inst;
  const files: { change: Owned; restore: string | null }[] = [];
  const commands = Object.fromEntries(
    ["SessionStart", "SessionEnd"].map((e) => [e, [node, cli, "local-event", host, e].map(quote).join(" ")]),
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
      const suffix = ["local-event", host, event].map(quote).join(" ");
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
      const word = shortcut.endsWith("/gcontext-show.md") ? "show" : "captures";
      const after = prefix + [node, cli, word].map(quote).join(" ") + suffix;
      files.push({ change: { path: shortcut, before: original, after, hash: sha(after) }, restore: null });
    }
  }
  return files;
}
// The Claude Code commands that setup writes in <config>/commands/, each from its template in ./commands/.
const claudeCommands = ["gcontext.md", "gcontext-show.md"];
function entryHost(f: Owned): Host {
  return f.path.endsWith("/settings.json") || claudeCommands.some((name) => f.path.endsWith("/commands/" + name)) ? "claude" : "codex";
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

export function installHelper(project: string, inst = installation(), cli = inst.cli): Install {
  if (process.platform !== "darwin") throw new Fault("NOT_MAC");
  outside(project, local());
  const { plist, node, environment: env = {} } = inst;
  const jobText =
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><!-- gcontext ${BUILD ?? "checkout"} --><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${
      [node, cli, "local-worker"].map((s) => "<string>" + xml(s) + "</string>").join("")
    }</array><key>RunAtLoad</key><true/><key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict><key>EnvironmentVariables</key><dict>${
      Object.entries(env).map(([k, v]) => "<key>" + k + "</key><string>" + xml(v!) + "</string>").join("")
    }</dict><key>StandardErrorPath</key><string>${xml(join(local(), "worker.log"))}</string></dict></plist>\n`;
  const oldJob = inst.files.find((f) => f.path === plist);
  const before = existsSync(plist) ? readFileSync(plain(plist), "utf8") : null;
  const adopt = !oldJob && before?.includes("<string>" + label + "</string>") && before.includes("<string>local-worker</string>");
  if (!adopt && before !== (oldJob?.after ?? null)) throw new DisplayError(say("file-changed", { path: plist }));
  const job = { path: plist, before, after: jobText, hash: sha(jobText) };
  const made: Owned[] = [];
  let started = false, stopped = false;
  try {
    if (before !== jobText || adopt) {
      if (adopt || oldJob) {
        stopJob();
        stopped = true;
      }
      applyFiles([job], made);
      startJob(plist);
      started = true;
    }
    launch("print", gui() + "/" + label);
    const files = [...inst.files.filter((f) => f.path !== plist), { ...job, before: oldJob?.before ?? null }];
    const result = { ...inst, cli, files };
    record(receipt(), result);
    return result;
  } catch (error) {
    try {
      if (started) stopJob();
    } finally {
      rollBack(made);
      if (stopped) startJob(plist);
    }
    throw error;
  }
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
  const file = inst.files.find((f) => f.commands && f.path.endsWith("/hooks.json"));
  const approval = () => new Fault("HOOK-APPROVAL", {}, "codex");
  if (!file?.commands || binary("codex") !== exe) throw approval();
  const child = spawn(exe, ["app-server"], {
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
  const job = inst.files.find((f) => f.path === inst.plist);
  if (!job || readFileSync(plain(inst.plist), "utf8") !== job.after) {
    throw new DisplayError(say("installed-file-changed", { path: inst.plist }));
  }
}
