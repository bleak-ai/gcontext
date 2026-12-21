// gcontext init: the setup of one handbook. It writes settings.json into the state folder, rules.md into the handbook
// folder, the starter handbook into an empty or missing handbook folder, the fact index (by code), and the load of the
// project: for a Claude Code handbook the hooks of gcontext load --on and the AGENTS.md block, for a package handbook
// the CLAUDE.md and AGENTS.md blocks. It makes no model call. With no arguments it runs in the folder of the project: the
// name is the name of the folder, made valid, and the handbook is <project>/handbook/. The name, --project, and
// --handbook override these. A second init on the same name keeps the saved handbook, updates the settings of its flags,
// keeps the rules and the state, and writes the load again. A handbook of before 2026-11-23 has its rules in the state
// folder: a second init keeps them there. A clone of a project brings handbook/ with its rules.md: init uses it. While
// the root index.md of the handbook holds a {{...}} blank, the AGENTS.md block and the start text of
// the hooks get the setup line: the agent offers to set up the handbook with the seed skill. A second init after the
// setup writes the block without it.
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { build } from "../gateway/facts/build.js";
import { firstBuildDone, load as loadLedger } from "../gateway/facts/ledger.js";
import { promptFile } from "../gateway/prompt.js";
import { paths as handbookPaths } from "../gateway/state/handbook.js";
import { localCapture, reviews } from "../gateway/state/local.js";
import { dataDirectory, hasServerData, NAME, instancePaths } from "../gateway/state/paths.js";
import { parseRules } from "../gateway/state/rules.js";
import { readRules } from "../gateway/state/rules-text.js";
import { DEFAULT_MODEL, READERS, SettingsFile, writeSettings, type ReaderName } from "../gateway/state/settings.js";
import { handbookIsNew } from "../gateway/load/files.js";
import type { LoadModeId } from "../gateway/load/contract.js";
import { installLoad, loadModes, oldBlockNote } from "./load.js";
import { firstOnPath, hookProblem } from "./on-path.js";
import { sharedProjectInstruction } from "../local/registry.js";

export type InitOptions = {
  name?: string; project?: string; handbook?: string; reader?: string; rules?: string; since?: string; load: boolean; statusLine?: boolean;
};

// The markers of the load block. The page This handbook of the viewer (viewer/server/texts.ts) shows the text between them.
export const BEGIN = "<!-- gcontext:begin -->";
export const END = "<!-- gcontext:end -->";
const BLOCK = new RegExp(`${BEGIN}[\\s\\S]*?${END}\\n?`, "g");
// The text between the markers, and the setup line of a new handbook.
const BLOCK_TEXT = promptFile(new URL("./load-block.md", import.meta.url));
const SETUP_LINE = promptFile(new URL("./load-setup.md", import.meta.url));
// The same line for a handbook of the local version, with the path of its rules.
const LOCAL_SETUP_LINE = promptFile(new URL("./load-setup-local.md", import.meta.url));

const expand = (path: string) => resolve(path === "~" ? homedir() : path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);
const count = (text: string, word: string) => text.split(word).length - 1;

// Writes through a temporary file, so a reader never sees half a file. A symlink stays a symlink: the write goes to the
// file that it points to.
export function write(file: string, text: string) {
  const target = existsSync(file) && lstatSync(file).isSymbolicLink() ? realpathSync(file) : file;
  writeFileSync(`${target}.${process.pid}.next`, text);
  renameSync(`${target}.${process.pid}.next`, target);
}

// The real path of a path that may not exist yet: the real path of its nearest folder that exists, then the rest.
const realOf = (path: string): string => existsSync(path) ? realpathSync(path) : dirname(path) === path ? path : join(realOf(dirname(path)), basename(path));

// The handbook name of a folder name: lower case, each character that a name cannot hold becomes "-", and no ".", "_",
// or "-" at the start or the end. An empty result means that the folder name gives no name.
export const folderName = (folder: string) => folder.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/^[._-]+|[._-]+$/g, "");

// Two paths are one file when both exist and resolve to the same real path, for example AGENTS.md as a link to CLAUDE.md.
const sameFile = (a: string, b: string) => existsSync(a) && existsSync(b) && realpathSync(a) === realpathSync(b);

// The load block of the project: CLAUDE.md loads the root index.md of the handbook with @, AGENTS.md names its path.
// The handbook path is relative to the project when the handbook is inside it (blockPath), so the block works in each
// clone of the repo. Claude Code reads a relative @ import from the folder of the file that holds it. skill: the path of
// the seed skill, for the setup line of a new handbook. The setup line is the last line before the end marker, so the
// seed removes it and leaves the block of a second init. rules: the path of the rules of a handbook of the local version.
export function loadBlock(handbook: string, at: boolean, skill?: string, rules?: string): string {
  const text = BLOCK_TEXT({ at: at ? "@" : "", index: join(handbook, "index.md"), setup: !skill ? "" : rules ? LOCAL_SETUP_LINE({ skill, rules }) : SETUP_LINE({ skill }) });
  return [BEGIN, text.replace(/\n+$/, ""), END].join("\n");
}

// One block in one file: a new file (create only), a block at the end, or the old block replaced. A file that had the
// block two times keeps one. A begin marker with no end marker stops init before any write of this file.
function writeBlock(file: string, block: string, create: boolean): "made" | "added" | "replaced" | "unchanged" | null {
  if (!existsSync(file)) {
    if (!create) return null;
    write(file, `${block}\n`);
    return "made";
  }
  const text = readFileSync(file, "utf8");
  const begins = count(text, BEGIN);
  if (begins !== count(text, END)) throw new Error(`${file} has a ${BEGIN} marker without its ${END} marker, or the other way. Fix the file, then run gcontext init again.`);
  if (!begins) {
    const base = text && !text.endsWith("\n") ? `${text}\n` : text;
    write(file, `${base}${base.trim() ? "\n" : ""}${block}\n`);
    return "added";
  }
  let first = true;
  const next = text.replace(BLOCK, () => (first ? ((first = false), `${block}\n`) : ""));
  if (next === text) return "unchanged";
  write(file, next);
  return "replaced";
}

export function writeSharedSetupBlock(project: string) {
  const file = sharedProjectInstruction(project);
  if (file) writeBlock(file, loadBlock("handbook", true), false);
}

// The gcontext blocks that name this handbook go out of AGENTS.md and CLAUDE.md of the project (gcontext remove). A block
// of another handbook, every other text, and the files stay. The names of the changed files.
export function legacyInstructions(project:string,handbook:string) {
 const paths=[blockPath(realpathSync(project),handbook),handbook,realOf(handbook)].map(p=>join(p,"index.md"));
 const rows:{path:string;after:string}[]=[];
 for(const name of ["AGENTS.md","CLAUDE.md"]){const file=join(project,name);if(!existsSync(file))continue;
 const path=realpathSync(file);if(!path.startsWith(project+"/"))throw Error("Instruction file points outside the project: "+file);
 if(rows.some(row=>row.path===path))continue;
 const text=readFileSync(path,"utf8");if(count(text,BEGIN)!==count(text,END))throw Error("Incomplete handbook markers in "+path);
 const after=text.replace(new RegExp(`(\\n?)(${BLOCK.source})`,"g"),(whole:string,prefix:string,block:string,at:number)=>
 block.split("\n").some(line=>paths.some(index=>line.endsWith(": "+index)||line.endsWith(": @"+index)))?(at+whole.length===text.length?"":prefix):whole);
 if(after!==text)rows.push({path,after});}return rows;
}
export function removeBlock(project: string, handbook: string): string[] {
  if (!existsSync(project)) return [];
  const indexes = [...new Set([blockPath(realpathSync(project), handbook), handbook, realOf(handbook)])].map((path) => join(path, "index.md"));
  const ours = (block: string) => block.split("\n").some((line) => indexes.some((index) => line.endsWith(`: ${index}`) || line.endsWith(`: @${index}`)));
  const done: string[] = [];
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const file = join(project, name);
    if (!existsSync(file)) continue;
    const text = readFileSync(file, "utf8");
    // The empty line that writeBlock put before a block at the end goes too.
    const next = text.replace(new RegExp(`(\\n?)(${BLOCK.source})`, "g"), (whole: string, before: string, block: string, at: number) =>
      !ours(block) ? whole : at + whole.length === text.length ? "" : before);
    if (next === text) continue;
    write(file, next);
    done.push(name);
  }
  return done;
}

// The handbook path of the load block: relative to the project when the handbook is inside it, else absolute.
function blockPath(project: string, handbook: string): string {
  const path = relative(project, realOf(handbook));
  return path === ".." || path.startsWith("../") || isAbsolute(path) ? handbook : path;
}

// The files of a folder, as paths relative to it, sorted.
export function filesOf(folder: string, base = folder): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    return entry.isDirectory() ? filesOf(path, base) : [relative(base, path)];
  }).sort();
}

// The hooks of gcontext load --on, for a Claude Code handbook. A load that the user switched off stays off, and an
// enabled load keeps its mode. A failure does not stop init: the load row says it, with the command to try again.
const HOOKS_ON = new Set(["installed", "updated", "unchanged"]);
type SavedLoad = { enabled?: unknown; mode?: unknown };
const loadFile = (name: string) => join(instancePaths(name).root, "load", "config.json");
const switchedOff = (name: string): boolean => { try { return (JSON.parse(readFileSync(loadFile(name), "utf8")) as SavedLoad).enabled === false; } catch { return false; } };
function installHooks(name: string, statusLine: boolean): string {
  const configFile = loadFile(name);
  let current: SavedLoad | undefined;
  try { current = existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")) as SavedLoad : undefined; }
  catch { return `not installed: ${configFile} is not JSON. Fix it, then run gcontext load ${name} --on`; }
  if (current?.enabled === false) return `off. To switch them on: gcontext load ${name} --on`;
  const mode = loadModes.includes(current?.mode as LoadModeId) ? current!.mode as LoadModeId : "focus";
  try { return installLoad(name, mode, { statusLine }).state; }
  catch (error) { return `not installed: ${(error as Error).message.replace(/\.?$/, ".")} Then run gcontext load ${name} --on`; }
}

// A handbook folder is empty when it is missing or holds nothing but .DS_Store.
export const emptyFolder = (folder: string) => !existsSync(folder) || readdirSync(folder).every((name) => name === ".DS_Store");

// The default rules of New handbook of the viewer: templates/rules.md with the name. projectRules: the rules that init
// writes into the handbook folder, templates/rules-project.md.
export const starterRules = (repo: string, name: string) => readFileSync(join(repo, "templates", "rules.md"), "utf8").replaceAll("{{name}}", name);
const projectRules = (repo: string, name: string) => readFileSync(join(repo, "templates", "rules-project.md"), "utf8").replaceAll("{{name}}", name);

// Whether a rules.md of a handbook folder is the rules of a handbook: it has a purpose line or a line of a section. A
// text with another subject (the rules of a game) is not.
function isRules(text: string): boolean {
  const { keep, ban, writingLines, folders } = readRules(text, new Set());
  return keep.length + ban.length + writingLines.length + folders.length > 0 || /^Purpose:/m.test(text);
}
const rulesIn = (handbook: string) => { const file = join(handbook, "rules.md"); return existsSync(file) && statSync(file).isFile() ? readFileSync(file, "utf8") : undefined; };
// The handbook folder of a clone: its root guide and its rules.
const isHandbook = (handbook: string) => existsSync(join(handbook, "index.md")) && isRules(rulesIn(handbook) ?? "");

// The fact index of a new handbook, by code. A failure does not stop init: the answer is the line that says what to run.
// uv runs the local embedding model, for the index and for each capture.
async function firstIndex(name: string): Promise<{ facts: number; problem?: string } | undefined> {
  const log = console.log;
  try { if (firstBuildDone(loadLedger(handbookPaths(name).ledger))) return undefined; } catch { /* The build says it. */ }
  const noUv = firstOnPath("uv") ? undefined : `uv is not on the PATH, and a capture needs it. Install uv (https://docs.astral.sh/uv/), then run gcontext build ${name}`;
  console.log = () => {};
  try {
    await build(name);
    return { facts: loadLedger(handbookPaths(name).ledger)?.entries.length ?? 0, problem: noUv };
  } catch (error) {
    return { facts: 0, problem: noUv ?? `not built: ${(error instanceof Error ? error.message : String(error)).replace(/\s+/g, " ").trim().slice(0, 160)}. Run gcontext build ${name}` };
  } finally { console.log = log; }
}

// Whether a folder is in a git repository: a .git in it or in a parent.
const inGit = (folder: string): boolean => existsSync(join(folder, ".git")) || dirname(folder) !== folder && inGit(dirname(folder));

// The files of the starter handbook, templates/handbook/, by path, with {{name}} filled. The other {{...}} texts stay for
// the seed skill; New handbook of the viewer drops them (viewer/server/create.ts).
export function starterHandbook(repo: string, name: string): Map<string, string> {
  const template = join(repo, "templates", "handbook");
  return new Map(filesOf(template).map((path) => [path, readFileSync(join(template, path), "utf8").replaceAll("{{name}}", name)]));
}

// Writes the files of a handbook, each through a temporary file.
export function writeHandbookFiles(handbook: string, files: Map<string, string>): void {
  for (const [path, text] of files) {
    const target = join(handbook, path);
    mkdirSync(resolve(target, ".."), { recursive: true });
    write(target, text);
  }
}

export async function initHandbook(options: InitOptions, repo: string): Promise<string> {
  // Every check before the first write.
  const projectPath = expand(options.project ?? process.cwd());
  if (!existsSync(projectPath) || !statSync(projectPath).isDirectory()) throw new Error(`The project folder ${projectPath} does not exist.`);
  const project = realpathSync(projectPath);
  if (project === "/" || project === realOf(homedir())) throw new Error(`${project} is ${project === "/" ? "the root folder" : "the home folder"}, not the folder of a project. Run gcontext init in the folder of a project.`);
  const name = options.name ?? folderName(basename(project));
  if (!NAME.test(name)) throw new Error(`The folder name "${basename(project)}" gives no valid handbook name. Run gcontext init <name> with a name of letters, digits, ".", "_", and "-".`);
  const paths = instancePaths(name);
  let prior: Partial<SettingsFile> = {};
  if (existsSync(paths.settings)) {
    try { prior = JSON.parse(readFileSync(paths.settings, "utf8")) as Partial<SettingsFile>; }
    catch (error) { throw new Error(`${paths.settings} is not JSON (${(error as Error).message}). Fix it, then run gcontext init again.`); }
  }
  // A name that belongs to the handbook of another project. --project moves it on purpose, as before.
  const priorProject = prior.reader?.name === "claude-code" && prior.reader.project ? realOf(expand(prior.reader.project)) : undefined;
  if (priorProject && priorProject !== project && options.project === undefined) {
    throw new Error(`The name ${name} belongs to the handbook of the project ${priorProject}. Nothing is written. Run gcontext init <other name> to set up a handbook for ${project}.`);
  }
  // The handbook: --handbook, else the saved handbook, else <project>/handbook/.
  const source = options.handbook !== undefined ? "--handbook" : prior.handbook ? "saved" : "default";
  const handbook = source === "--handbook" ? expand(options.handbook!) : source === "saved" ? expand(prior.handbook!) : join(project, "handbook");
  if (existsSync(handbook) && !statSync(handbook).isDirectory()) throw new Error(`The handbook path ${handbook} is a file, not a folder.`);
  // A handbook with the rules of a state folder keeps them there. A new one has them in the handbook folder, so git brings
  // them to each clone.
  const newSetup = !existsSync(paths.settings) && !existsSync(join(paths.root, "rules.md"));
  const handbookReal = realOf(handbook), handbookToProject = relative(handbookReal, project);
  if (newSetup && (!handbookToProject || handbookToProject !== ".." && !handbookToProject.startsWith("../") && !isAbsolute(handbookToProject))) {
    throw new Error(`The handbook folder ${handbook} cannot be the project folder or a parent of it. Nothing is written. Choose a folder inside the project, such as handbook/.`);
  }
  if (source === "default" && !emptyFolder(handbook) && !isHandbook(handbook)) {
    throw new Error(`The project already has a folder ${handbook} with files, and no settings point to it. Nothing is written. Run gcontext init --handbook handbook to use that folder, or gcontext init --handbook <dir> for another one.`);
  }
  const readerName = (options.reader ?? prior.reader?.name ?? "claude-code") as ReaderName;
  if (!Object.hasOwn(READERS, readerName)) throw new Error(`--reader must be one of: ${Object.keys(READERS).join(", ")}.`);
  let since = prior.since ?? new Date().toISOString();
  if (options.since !== undefined) {
    const time = Date.parse(options.since);
    if (!Number.isFinite(time)) throw new Error(`--since ${options.since} is not a date. Use a form such as 2026-10-29 or 2026-10-29T08:00:00Z.`);
    since = new Date(time).toISOString();
  }
  const rulesPath = newSetup ? join(handbook, "rules.md") : paths.rules;
  const keepRules = existsSync(rulesPath);
  const inProjectRules = newSetup || prior.rules !== undefined;
  if (newSetup && keepRules) {
    const text = rulesIn(handbook) ?? "";
    if (!isRules(text)) throw new Error(`${rulesPath} is not the rules of a handbook. Nothing is written. gcontext writes its rules there: give that file another name, or use --handbook <dir> for another folder.`);
    try { parseRules(text); } catch (error) { throw new Error(`${rulesPath}: ${(error as Error).message} Nothing is written.`); }
  }
  let rulesText: string | null = null;
  if (!keepRules) {
    if (options.rules) {
      const file = expand(options.rules);
      if (!existsSync(file)) throw new Error(`The rules file ${file} does not exist.`);
      rulesText = readFileSync(file, "utf8");
    } else {
      rulesText = inProjectRules ? projectRules(repo, name) : starterRules(repo, name);
    }
    parseRules(rulesText);
  }

  // The hooks call gcontext on the PATH.
  const problem = options.load && readerName === "claude-code" && !switchedOff(name) ? hookProblem() : undefined;
  if (problem) throw new Error(`${problem} Nothing is written. gcontext init --no-load sets the handbook up with no hooks.`);

  // The state folder and settings.json. A second init keeps every key that it does not set.
  const data = dataDirectory(), existed = existsSync(data);
  mkdirSync(data, { recursive: true, mode: 0o700 });
  if (!existed || !hasServerData(data)) chmodSync(data, 0o700);
  mkdirSync(paths.root, { recursive: true, mode: 0o700 });
  const priorReader = prior.reader;
  const inbox = join(paths.root, "inbox");
  const reader: SettingsFile["reader"] = readerName === "claude-code"
    ? { name: "claude-code", project }
    : { name: "package", location: priorReader?.name === "package" && priorReader.location ? priorReader.location : inbox };
  const kept = Object.fromEntries(Object.entries(prior).filter(([key]) => Object.hasOwn(SettingsFile.shape, key))) as Partial<SettingsFile>;
  const settings: SettingsFile = {
    ...kept, handbook, reader, since, model: prior.model ?? DEFAULT_MODEL, grouped: prior.grouped ?? true,
    exclude: prior.exclude ?? (newSetup ? ["rules.md"] : []), protect: prior.protect ?? [], ...(newSetup && { rules: rulesPath }),
  };
  const settingsState = !existsSync(paths.settings) ? "new" : JSON.stringify(prior) === JSON.stringify(settings) ? "unchanged" : "updated";
  writeSettings(name, settings);
  if (reader.name === "package") mkdirSync(reader.location!, { recursive: true, mode: 0o700 });

  // The starter handbook, only into an empty or missing folder. {{name}} becomes the name; the other {{...}} texts stay
  // for the seed skill.
  const starter = emptyFolder(handbook);
  let starterFiles: string[] = [];
  if (starter) {
    const files = starterHandbook(repo, name);
    starterFiles = [...files.keys()];
    writeHandbookFiles(handbook, files);
  }
  // After the starter handbook: rules.md in the folder must not make it look full.
  if (rulesText !== null) {
    mkdirSync(dirname(rulesPath), { recursive: true });
    write(rulesPath, rulesText.endsWith("\n") ? rulesText : `${rulesText}\n`);
  }
  // The fact index of a handbook of the local version. A handbook that has one, or that makes it with model calls
  // ("factIndex": "claude"), or of before 2026-11-23, builds it with gcontext build, as before.
  const index = settings.rules !== undefined && (settings.factIndex ?? "code") === "code" ? await firstIndex(name) : undefined;

  // The load. The setup line goes in while the root index.md of the handbook holds a {{...}} blank: then the handbook is
  // new, and the agent offers to set it up with the seed skill. A Claude Code handbook gets the project hooks of
  // gcontext load --on: the start text holds the root guide, the rules of use, and the setup line. CLAUDE.md gets no
  // block. AGENTS.md keeps its block for Codex, when the file exists and is not a link to CLAUDE.md. A package handbook
  // gets the blocks as before.
  const isNew = handbookIsNew(handbook);
  const skill = "the output of running `gcontext seed-input --guide`";
  const claudeFile = join(project, "CLAUDE.md");
  const agentsFile = join(project, "AGENTS.md");
  type Block = ReturnType<typeof writeBlock>;
  let load: { claude: Block | "hooks"; agents: Block | "same"; hooks?: string; note?: string } | null = null;
  if (options.load) {
    const path = blockPath(project, handbook);
    const setup = isNew ? skill : undefined;
    const rules = inProjectRules ? join(blockPath(project, dirname(rulesPath)), basename(rulesPath)) : undefined;
    if (reader.name === "claude-code") {
      const agents = sameFile(agentsFile, claudeFile) ? "same" : writeBlock(agentsFile, loadBlock(path, false, setup, rules), false);
      load = { claude: "hooks", agents, hooks: installHooks(name, !!options.statusLine), note: oldBlockNote(project) };
    } else {
      // CLAUDE.md first. When AGENTS.md is the same file (a link), it already holds that block, and it gets no second one.
      const claude = writeBlock(claudeFile, loadBlock(path, true, setup, rules), true);
      load = { claude, agents: sameFile(agentsFile, claudeFile) ? "same" : writeBlock(agentsFile, loadBlock(path, false, setup, rules), false) };
    }
  }

  let localExclude = false;
  if (options.load && reader.name === "claude-code") {
    const path = ".claude/settings.local.json";
    const ignored = spawnSync("git", ["check-ignore", "-q", "--", path], { cwd: project });
    if (ignored.status === 1) {
      const found = spawnSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: project, encoding: "utf8" });
      if (found.status === 0 && found.stdout.trim()) {
        const file = resolve(project, found.stdout.trim());
        const before = existsSync(file) ? readFileSync(file, "utf8") : "";
        if (!before.split(/\r?\n/).includes(path)) appendFileSync(file, `${before && !before.endsWith("\n") ? "\n" : ""}${path}\n`);
        localExclude = true;
      }
    }
  }

  // The report: the handbook, the rules, the load, and the next step. gcontext list shows the other settings. A path in
  // the project is relative to it; a path in the home folder starts with ~.
  const home = homedir();
  const short = (path: string) => path === home ? "~" : path.startsWith(`${home}/`) ? `~/${path.slice(home.length + 1)}` : path;
  const inProject = (path: string) => isAbsolute(path) ? short(path) : `./${path}`;
  const here = realOf(process.cwd()) === project;
  const row = (label: string, text: string) => `  ${label.padEnd(11)}${text}`;
  const words = { made: "new", added: "block added", replaced: "block replaced", unchanged: "unchanged", same: "a link to CLAUDE.md: one block" } as const;
  const loadRows = !load ? [row("load", "not written (--no-load)")]
    : load.claude === "hooks"
      ? [row("load", `Claude Code hooks (${load.hooks})`),
        ...(load.agents === "same" ? [row("", "AGENTS.md (a link to CLAUDE.md: no block)")] : load.agents ? [row("", `AGENTS.md (${words[load.agents]})`)] : []),
        ...(load.note ? [row("", load.note)] : [])]
      : [row("load", `CLAUDE.md (${words[load.claude!]})`), ...(load.agents ? [row("", `AGENTS.md (${words[load.agents]})`)] : [])];
  const rulesNote = keepRules ? (options.rules ? " (kept: rules.md exists, so --rules is not used)" : " (kept)") : options.rules ? ` (a copy of ${short(expand(options.rules))})` : "";
  const setupStep = !isNew ? null
    : load && reader.name === "claude-code" && HOOKS_ON.has(load.hooks ?? "") ? `open Claude Code in ${here ? "this folder" : "the project folder"}. It sets up the handbook with you.`
    : "ask your agent to run gcontext seed-input --guide and follow its output. It sets up the handbook with you.";
  const local = localCapture(settings), hooksOn = !!load && reader.name === "claude-code" && HOOKS_ON.has(load.hooks ?? "");
  const viewStep = local && hooksOn ? `work as usual. Each session is captured when it ends, in the background. The capture makes model calls.${reviews(settings) ? " A proposal waits for Accept: gcontext viewer" : " See the handbook and each change: gcontext. Take a change back: gcontext undo"}`
    : reader.name === "claude-code" ? "gcontext viewer" : `write session packages into ${short(reader.location!)}, then run gcontext viewer`;
  const lines = [
    `Handbook ${name} is set up. No model call.`,
    "",
    ...(here ? [] : [row("project", short(project))]),
    row("handbook", `${inProject(blockPath(project, handbook))} (${starter ? `${starterFiles.length} starter files` : "kept"})`),
    row("rules", `${inProjectRules ? inProject(join(blockPath(project, dirname(rulesPath)), basename(rulesPath))) : short(rulesPath)}${rulesNote}`),
    ...(index?.problem ? [row("fact index", index.problem)] : index?.facts ? [row("fact index", `${index.facts} ${index.facts === 1 ? "fact" : "facts"}`)] : []),
    ...(settingsState === "updated" ? [row("settings", `${short(paths.settings)} (updated)`)] : []),
    ...loadRows,
    ...(localExclude ? [row("git", ".claude/settings.local.json added to the local git exclude")] : []),
    ...(local && !reviews(settings) && !inGit(realOf(handbook)) ? [row("git", "no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init")] : []),
    "",
    ...(setupStep ? [`Next: ${setupStep}`, `Then: ${viewStep}`] : [`Next: ${viewStep}`]),
  ];
  return `${lines.join("\n")}\n`;
}
