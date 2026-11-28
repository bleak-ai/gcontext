import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { dataDirectory, instancePaths, NAME, rulesInside } from "../gateway/state/paths.js";
import { localCapture } from "../gateway/state/local.js";
import { readSettings, READERS, writeSettings } from "../gateway/state/settings.js";
import { adapterByName } from "../readers/index.js";
import { inventory, safeLabel } from "../gateway/load/files.js";
import { viewOf, writeJson, type LoadConfig } from "../gateway/load/state.js";
import type { LoadModeId } from "../gateway/load/contract.js";
import type { Adapter } from "../readers/contract.js";
import { clientsOff } from "./client-commands.js";
import { handbookHere } from "./handbook-here.js";
import { hookProblem } from "./on-path.js";
import { disabledHooks, object, plain, quote, same, settingsAt, withoutCommands, type Json } from "./project-settings.js";

export const loadModes: LoadModeId[] = ["tree", "status", "focus"];
type Load = NonNullable<Adapter["load"]>;

// The commands of one installation. "gcontext hook <event> <name>" since 2026-11-23: gcontext is found on the PATH, so an
// update of Node or of gcontext keeps the hooks, and a name needs no quotes (NAME). installedHookCommand of the saved
// configuration says the form: HOOK, or the whole command of an earlier installation, with the paths of Node and of
// bin/gcontext-load.js. The earlier form works until the next --on, which replaces it.
const HOOK = "gcontext hook";
type Commands = { event: (event: string) => string; guard: string; status: string };
// "gcontext hook" always ends with 0. A missing gcontext, an older one, or another program with its name fails, and a hook
// that ends with 2 blocks the prompt or the tool call in Claude Code. So a failure ends with 0 too, and the start says it.
const NOT_RUNNING = "gcontext does not run in this session: the gcontext command on the PATH is missing, older, or another program. See which one: which gcontext";
const bareCommand = (event: string, name: string) => `${HOOK} ${event} ${name}`;
const hookLine = (event: string, name: string) => `${bareCommand(event, name)} || ${event === "SessionStart" ? `echo '${JSON.stringify({ systemMessage: NOT_RUNNING })}'` : "true"}`;
const commandsOf = (name: string, load: Load): Commands => ({ event: (event) => hookLine(event, name), guard: hookLine(load.guard.event, name), status: bareCommand("status", name) });
const earlierCommands = (command: string, load: Load): Commands => ({ event: () => command, guard: `${command} ${load.guard.flag}`, status: `${command} --status` });
const earlierCommand = (repo: string, config: string) => `${quote(process.execPath)} ${quote(resolve(repo, "bin/gcontext-load.js"))} --config ${quote(config)}`;

// The settings without the hooks of one installation: its load hooks and its guard, in both forms. The hooks of the user
// and of another handbook stay.
function withoutOwned(settings: Json, name: string, config: string, load: Load, installed?: string): Json {
  const commands = commandsOf(name, load), events = [...hookEvents(load, true), load.guard.event];
  // The bare command is the form of 2026-11-23 and 2026-11-24.
  const owned = new Set([...events.map(commands.event), ...events.map((event) => bareCommand(event, name)), commands.guard]);
  if (installed && installed !== HOOK) owned.add(installed).add(earlierCommands(installed, load).guard);
  // An earlier command of this configuration, with any Node and any checkout.
  for (const groups of Object.values(object(settings.hooks) ? settings.hooks : {})) for (const group of groups as Json[]) for (const handler of group.hooks as Json[]) {
    const command = String(handler.command ?? "");
    if (command.includes("gcontext-load.js") && command.includes(`--config ${quote(config)}`)) owned.add(command);
  }
  return withoutCommands(settings, owned);
}
// The project settings as they were before the status line of this installation. A line that the user changed stays.
function withoutStatusLine(settings: Json, current: LoadConfig | undefined): Json {
  const next = { ...settings };
  if (current?.installedStatusLine !== undefined && same(next.statusLine, current.installedStatusLine)) {
    if (current.previousStatusLine === undefined) delete next.statusLine;
    else next.statusLine = current.previousStatusLine;
  }
  return next;
}

// The events of the hooks. A handbook of the local version (state/local.ts) captures its sessions by itself, so it has
// SessionEnd too.
const hookEvents = (load: Load, local: boolean): string[] => [...load.events, ...(local ? load.local.events : [])];

// The other handbook of the same project whose installation shows the status line. A project has one status line, so a
// second handbook installs its hooks and its guard, and leaves the status line to the first.
function statusOwner(name: string, project: string): string | undefined {
  const root = dataDirectory();
  for (const other of existsSync(root) ? readdirSync(root).filter(value => value !== name && NAME.test(value)) : []) {
    const file = join(root, other, "load/config.json");
    if (!existsSync(file)) continue;
    let config: LoadConfig;
    try { config = JSON.parse(readFileSync(file, "utf8")) as LoadConfig; } catch { continue; }
    if (config.enabled && config.project === project && config.installedStatusLine !== undefined) return other;
  }
  return undefined;
}

// One line when CLAUDE.md of the project still has the load block of an earlier init. gcontext does not remove it.
export function oldBlockNote(project: string): string | undefined {
  const file = join(project, "CLAUDE.md");
  if (!existsSync(file) || !readFileSync(file, "utf8").includes("<!-- gcontext:begin -->")) return undefined;
  return "CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.";
}

export interface ReadStatusCheck { ok: boolean; enabled: boolean; label: string; fix?: string }

// The handlers of one command in the hooks of one event, with the matcher of their group.
function handlersOf(local: Json, event: string, command: string): { matcher: unknown; handler: Json }[] {
  const groups = object(local.hooks) && Array.isArray(local.hooks[event]) ? local.hooks[event] as Json[] : [];
  return groups.flatMap(group => (group.hooks as Json[]).filter(handler => handler.command === command).map(handler => ({ matcher: group.matcher, handler })));
}

// Check project installation only. Claude still controls trust and native hook execution.
export function checkReadStatus(name: string, repo: string): ReadStatusCheck {
  const enable = `gcontext load ${name} --on`;
  const broken = (label: string, fix = enable): ReadStatusCheck => ({ ok: false, enabled: true, label: `read status: ${label}`, fix });
  const configFile = join(instancePaths(name).root, "load/config.json");
  try {
    const settings = readSettings(name);
    if (settings.reader.name !== "claude-code") return { ok: true, enabled: false, label: "read status: not available for this reader" };
    const off: ReadStatusCheck = { ok: true, enabled: false, label: "read status: off; handbook guard: off", fix: enable };
    if (!existsSync(configFile)) return off;
    let current: LoadConfig;
    try { current = JSON.parse(readFileSync(configFile, "utf8")) as LoadConfig; }
    catch { return broken("saved configuration is not valid JSON", `Fix ${configFile}.`); }
    if (!current || current.schema !== 1 || typeof current.enabled !== "boolean" || !loadModes.includes(current.mode)) {
      return broken("saved configuration is invalid", `Fix ${configFile}.`);
    }
    if (!current.enabled) return off;
    const project = realpathSync(settings.reader.project);
    if (current.project !== project) return broken("the saved project path has changed", "Restore the prior project path, turn the display off, then update the project path.");
    if (current.name !== name || !sameFolder(current.stateDir, join(instancePaths(name).root, "load")) || current.handbook !== realpathSync(settings.handbook)) {
      return broken("the saved handbook settings have changed");
    }
    const load = adapterByName(READERS[settings.reader.name]).load!;
    const earlier = earlierCommand(repo, configFile);
    if (current.installedHookCommand !== HOOK && (current.installedHookCommand !== earlier || !existsSync(resolve(repo, "bin/gcontext-load.js")))) return broken("the installation path has changed");
    const commands = current.installedHookCommand === HOOK ? commandsOf(name, load) : earlierCommands(earlier, load);
    const problem = current.installedHookCommand === HOOK ? hookProblem() : undefined;
    if (problem) return broken("the hooks do not find gcontext", problem);
    const local = settingsAt(join(project, ".claude/settings.local.json"), false);
    if (disabledHooks(project, local)) return broken("project hooks are disabled", `Set disableAllHooks to false in the Claude Code project settings, then run ${enable}.`);
    for (const event of hookEvents(load, localCapture(settings))) {
      const handlers = handlersOf(local, event, commands.event(event)).filter(({ matcher, handler }) => (event === "PostToolUse" ? matcher === "Read" : matcher === undefined)
        && handler.type === "command" && handler.async !== true);
      if (handlers.length !== 1) return broken(`the ${event} hook is missing or duplicated`);
    }
    const guards = handlersOf(local, load.guard.event, commands.guard);
    if (!guards.length) return { ok: false, enabled: true, label: "handbook guard: missing", fix: enable };
    if (guards.length > 1 || guards[0]!.matcher !== load.guard.matcher || guards[0]!.handler.type !== "command" || guards[0]!.handler.async === true) {
      return { ok: false, enabled: true, label: "handbook guard: changed", fix: enable };
    }
    if (current.mode !== "tree" && current.installedStatusLine !== undefined) {
      const expected = { type: "command", command: commands.status, padding: 0, ...(current.mode === "focus" ? { refreshInterval: 1 } : {}) };
      if (!same(local.statusLine, expected) || !same(current.installedStatusLine, expected)) return broken("the project status command has changed");
    }
    const shared = current.mode !== "tree" && current.installedStatusLine === undefined && statusOwner(name, project) ? ", without the status line of the project" : "";
    const display = current.mode === "focus" ? `read status: installed (Claude Code)${shared}` : `handbook display: ${current.mode} (legacy mode)${shared}`;
    return { ok: true, enabled: true, label: `${display}; handbook guard: ok` };
  } catch (error) { return broken((error as Error).message); }
}

// A data folder behind a link (/tmp on a Mac) has two paths.
const sameFolder = (a: string, b: string) => a === b || existsSync(a) && existsSync(b) && realpathSync(a) === realpathSync(b);

export type LoadInstall = { state: "installed" | "updated" | "unchanged"; text: string };

// The installation of the load for one Claude Code handbook: the start hook, the read hooks, and the guard. The status
// command comes only with statusLine (--status-line) or when this installation shows it already, when the mode has one
// and no other handbook of the project shows it. init, --on, and gcontext on use it. A second run with nothing to change
// writes nothing.
export function installLoad(name: string, mode: LoadModeId, options: { preview?: boolean; statusLine?: boolean } = {}): LoadInstall {
  const preview = options.preview ?? false;
  const settings = readSettings(name);
  const reader = adapterByName(READERS[settings.reader.name]);
  if (!reader.load || settings.reader.name !== "claude-code") throw new Error(`The ${settings.reader.name} reader does not support the read display. Use a Claude Code handbook.`);
  const load = reader.load;
  const project = realpathSync(settings.reader.project), handbook = realpathSync(settings.handbook);
  const stateDir = join(instancePaths(name).root, "load"), configFile = join(stateDir, "config.json");
  const current: LoadConfig | undefined = existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")) as LoadConfig : undefined;
  const commands = commandsOf(name, load);
  const claudeDir = join(project, ".claude"), settingsFile = join(claudeDir, "settings.local.json");
  if (existsSync(claudeDir) && lstatSync(claudeDir).isSymbolicLink()) throw new Error(`Refuse to write through the linked folder: ${claudeDir}`);
  if (current && current.project !== project) throw new Error("The read display points at an older project path. Restore that path and turn it off first.");
  const problem = preview ? undefined : hookProblem();
  if (problem) throw new Error(problem);
  const original = settingsAt(settingsFile);
  const next = withoutStatusLine(withoutOwned(original, name, configFile, load, current?.installedHookCommand), current);
  // A project that shows the status line of gcontext keeps it. After --off it needs the flag again.
  const shows = !!current?.enabled && current.installedStatusLine !== undefined && same(original.statusLine, current.installedStatusLine);
  if (disabledHooks(project, original)) throw new Error("Project hooks are disabled. Set disableAllHooks to false in the Claude Code project settings, then enable the display again.");
  const config: LoadConfig = { schema: 1, name, mode, handbook, project, stateDir, enabled: true, installedHookCommand: HOOK };
  const hooks = (next.hooks ?? {}) as Json;
  const local = localCapture(settings);
  for (const event of hookEvents(load, local)) {
    const group = { ...(event === "PostToolUse" ? { matcher: "Read" } : {}), hooks: [{ type: "command", command: commands.event(event), timeout: (local && load.local.timeouts[event]) || 15 }] };
    hooks[event] = [...((hooks[event] ?? []) as unknown[]), group];
  }
  const guard = { matcher: load.guard.matcher, hooks: [{ type: "command", command: commands.guard, timeout: 15 }] };
  hooks[load.guard.event] = [...((hooks[load.guard.event] ?? []) as unknown[]), guard];
  next.hooks = hooks;
  const wanted = mode !== "tree" && (options.statusLine || shows);
  const owner = wanted ? statusOwner(name, project) : undefined;
  const hasStatus = wanted && !owner;
  if (hasStatus) {
    config.previousStatusLine = next.statusLine;
    config.installedStatusLine = { type: "command", command: commands.status, padding: 0, ...(mode === "focus" ? { refreshInterval: 1 } : {}) };
    next.statusLine = config.installedStatusLine;
  }
  inventory(handbook, rulesInside(handbook, settings.rules));
  const label = mode === "focus" ? "read status" : `${mode} display`;
  const statusNote = owner ? `The status line of the project stays with the handbook ${safeLabel(owner)}.\n`
    : hasStatus ? "The prior project status command is saved for restore on disable.\n" : "";
  const guardNote = "The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.\n";
  const captureNote = local ? "Each session is captured when it ends, in the background. The capture makes model calls.\n" : "";
  if (preview) return { state: "unchanged", text: `Preview: ${label} for ${name}\nProject: ${project}\nHandbook: ${handbook}\nSettings: ${settingsFile}\n${captureNote}${hasStatus ? "This replaces the project status command. The read lines show below the output of the replaced command, or of your user status command. Disabling restores the prior command unless you change it after setup.\n" : statusNote}${guardNote}No file changed. No model call.` };
  const unchanged = same(plain(next), plain(original)) && current !== undefined && same(plain(config), plain(current));
  if (!unchanged) {
    mkdirSync(claudeDir, { recursive: true });
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    // Keep an exact settings snapshot for inspection. Never overwrite an earlier backup.
    writeJson(join(stateDir, `settings-before-${Date.now()}.json`), original);
    writeJson(configFile, config);
    writeJson(settingsFile, next);
  }
  if (!preview && localCapture(settings) && settings.offWindows?.length && settings.offWindows.at(-1)?.to === undefined) {
    writeSettings(name, { ...settings, offWindows: settings.offWindows.map((window, index, all) => index === all.length - 1 ? { ...window, to: new Date().toISOString() } : window) });
  }
  const state = unchanged ? "unchanged" : current?.enabled ? "updated" : "installed";
  return { state, text: `Enabled ${label} for ${safeLabel(name)}.\nProject: ${project}\nHandbook: ${handbook}\n${statusNote}${guardNote}${captureNote}Start a new Claude Code conversation in that project.\nCheck setup: gcontext load ${name} --check\nShow the recorded tree: gcontext load ${name} --show\nDisable: gcontext load ${name} --off\nNo model call.` };
}

export const loadHelp = `Usage: gcontext load [<name>] --on [--status-line] [--preview]
       gcontext load [<name>] --check
       gcontext load [<name>] --show [--session <id>]
       gcontext load [<name>] --details [--session <id>]
       gcontext load [<name>] --off

With no name: the handbook of this folder.

--on installs the Claude Code project hooks of the handbook. The start hook gives the agent the root guide and the
rules of use. The guard asks you before a file tool writes into the handbook. Start a new conversation after setup.
gcontext init runs --on for a Claude Code handbook.
--status-line also shows the handbook reads in the status line of Claude Code. Without it, the status line does not change.
--preview describes the setup without writing. --check checks the project installation.
--show prints the full saved read tree. --details adds exact line ranges.
--off removes the hooks and the guard, and restores the prior status command if it is still owned. In a project of
gcontext connect, --off also removes the curl hooks, the status line, and the MCP server gcontext of connect.
No model call.`;

export async function loadCommand(args: string[], repo: string): Promise<string> {
  if (args.includes("--help") || args.includes("-h") || !args.length) return loadHelp;
  const named = !args[0]!.startsWith("--"), name = named ? args[0]! : handbookHere(), rest = named ? args.slice(1) : args;
  let mode: LoadModeId | undefined, on = false, check = rest.length === 0, off = false, show = false, details = false, preview = false, statusLine = false, session: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    const option = rest[i];
    if (option === "--mode") { const value = rest[++i]; if (!loadModes.includes(value as LoadModeId)) throw new Error(loadHelp); mode = value as LoadModeId; }
    else if (option === "--session") { session = rest[++i]; if (!session || session.startsWith("--")) throw new Error(loadHelp); }
    else if (option === "--off") off = true;
    else if (option === "--on") on = true;
    else if (option === "--check") check = true;
    else if (option === "--show") show = true;
    else if (option === "--details") details = true;
    else if (option === "--preview") preview = true;
    else if (option === "--status-line") statusLine = true;
    else throw new Error(loadHelp);
  }
  if (Number(!!mode) + Number(on) + Number(check) + Number(off) + Number(show) + Number(details) !== 1 || (session && !show && !details) || (preview && !mode && !on) || (statusLine && !on)) throw new Error(loadHelp);
  // --mode is of the load trials: it names a display, so the status line of that display comes with it.
  const display = { preview, statusLine: statusLine || !!mode };
  if (on) mode = "focus";
  // A project of a client with a cli.ts, such as gcontext connect: --off gives back its settings first, through the off
  // of each client (src/cli/client-commands.ts). Its machine needs no handbook state, so the local load turns off only
  // when it is on.
  const disconnected = off ? await clientsOff(name) : undefined;
  const localConfig = join(instancePaths(name).root, "load/config.json");
  if (disconnected !== undefined && !(existsSync(localConfig) && (JSON.parse(readFileSync(localConfig, "utf8")) as LoadConfig).enabled)) return disconnected;
  const settings = readSettings(name);
  const reader = adapterByName(READERS[settings.reader.name]);
  if (!reader.load || settings.reader.name !== "claude-code") throw new Error(`The ${settings.reader.name} reader does not support the read display. Use a Claude Code handbook.`);
  const project = realpathSync(settings.reader.project), handbook = realpathSync(settings.handbook);
  const note = oldBlockNote(project);
  const withNote = (text: string) => note ? `${text}\n${note}` : text;
  if (check) {
    const result = checkReadStatus(name, repo);
    if (!result.ok) throw new Error(withNote(`${result.label}\nFix: ${result.fix}`));
    return withNote(`${name}: ${result.label}${!result.enabled && result.fix ? `\nEnable: ${result.fix}` : ""}`);
  }
  if (mode) return withNote(installLoad(name, mode, display).text);
  const stateDir = join(instancePaths(name).root, "load"), configFile = join(stateDir, "config.json");
  const current: LoadConfig | undefined = existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")) as LoadConfig : undefined;
  if (current && current.project !== project) throw new Error("The read display points at an older project path. Restore that path and turn it off first.");
  if (show || details) {
    if (!current) return `No read display has been enabled. Run: gcontext load ${name} --on`;
    if (!session) {
      const folder = join(stateDir, "sessions");
      const candidates = existsSync(folder) ? readdirSync(folder).filter(id => lstatSync(join(folder, id)).isDirectory()) : [];
      const recent = candidates.map(id => ({ id, last: readdirSync(join(folder, id)).filter(file => file.endsWith(".json")).sort().at(-1) ?? "" }))
        .sort((a, b) => b.last.localeCompare(a.last))[0];
      if (recent?.last) session = (JSON.parse(readFileSync(join(folder, recent.id, recent.last), "utf8")) as { session: string }).session;
    }
    if (!session) return "No session load has been recorded. Start a new Claude Code conversation.";
    const view = viewOf(current, session, inventory(handbook, rulesInside(handbook, settings.rules)));
    if (details) {
      const report = reader.load.modes[current.mode]?.details;
      if (!report) throw new Error(`Enable the read display first: gcontext load ${name} --on`);
      return report(view);
    }
    return reader.load.modes[current.mode]?.history?.(view)
      ?? reader.load.modes.tree!.status!(view, { kind: "status", changed: false });
  }
  if (!current) return disconnected ?? "The read display is already off.";
  removeLoad(name);
  return [disconnected, `Read display and handbook guard disabled for ${name}. Start a new conversation. Saved read records remain in ${stateDir}.`].filter(Boolean).join("\n");
}

// The hooks, the guard, and the status line of one installation go out of the project settings: gcontext load --off,
// gcontext off, and gcontext remove. The hooks and the settings of the user stay, and the file stays. An installation
// whose configuration is gone still loses its hooks. false: the project has none.
export function legacyUserSettings(name:string,project:string) {
 const settings=readSettings(name),load=adapterByName(READERS[settings.reader.name]).load;
 if(!load||settings.reader.name!=="claude-code"||realpathSync(settings.reader.project)!==project)throw Error("Verify legacy registration "+name);
 const config=join(instancePaths(name).root,"load/config.json");
 const current:LoadConfig|undefined=existsSync(config)?JSON.parse(readFileSync(config,"utf8")):undefined;
 if(current&&current.project!==project)throw Error("Check the saved project in "+config);
 const file=join(project,".claude/settings.local.json"),old=settingsAt(file);
 const next=withoutStatusLine(withoutOwned(old,name,config,load,current?.installedHookCommand),current);
 if(object(next.hooks)&&!Object.keys(next.hooks).length&&object(old.hooks)&&Object.keys(old.hooks).length)delete next.hooks;
 return same(plain(next),plain(old))?undefined:{path:file,after:JSON.stringify(next,null,2)+"\n"};
}
export function removeLoad(name: string): boolean {
  const settings = readSettings(name);
  const load = adapterByName(READERS[settings.reader.name]).load;
  if (!load || settings.reader.name !== "claude-code" || !existsSync(settings.reader.project)) return false;
  const project = realpathSync(settings.reader.project);
  const stateDir = join(instancePaths(name).root, "load"), configFile = join(stateDir, "config.json");
  const current: LoadConfig | undefined = existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")) as LoadConfig : undefined;
  const claudeDir = join(project, ".claude"), settingsFile = join(claudeDir, "settings.local.json");
  if (existsSync(claudeDir) && lstatSync(claudeDir).isSymbolicLink()) throw new Error(`Refuse to write through the linked folder: ${claudeDir}`);
  if (current && current.project !== project) throw new Error("The read display points at an older project path. Restore that path and turn it off first.");
  const original = settingsAt(settingsFile);
  const next = withoutStatusLine(withoutOwned(original, name, configFile, load, current?.installedHookCommand), current);
  // The last hook of gcontext was the only hook: the key goes with it.
  if (object(next.hooks) && !Object.keys(next.hooks).length && object(original.hooks) && Object.keys(original.hooks).length) delete next.hooks;
  const changed = !same(plain(next), plain(original));
  if (current) { mkdirSync(stateDir, { recursive: true, mode: 0o700 }); writeJson(configFile, { ...current, enabled: false }); }
  if (changed) writeJson(settingsFile, next);
  // The off time starts only when the capture was on, and when no off time runs.
  const last = settings.offWindows?.at(-1), wasOn = current?.enabled || changed;
  if (wasOn && localCapture(settings) && (!last || last.to !== undefined)) writeSettings(name, { ...settings, offWindows: [...(settings.offWindows ?? []), { from: new Date().toISOString() }] });
  return changed;
}
