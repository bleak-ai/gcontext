// The handbook setup of the gateway: where the files of the handbook are, and which files and lines it may change.
// The handbook stays plain files with no gcontext file in it. The state folder is in the data folder
// (~/.gcontext/<name>/): settings.json and rules.md (the two files that the user edits), fact-index/ (facts.json and
// the vectors), builds/ and additions/ (one folder each, kept).
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { NAME, dataDirectory, instancePaths, rulesInside } from "./paths.js";
import { parseRules } from "./rules.js";
import { readSettings } from "./settings.js";

// The setup that the gateway code reads: settings.json with its defaults, and the Writing section of rules.md.
export type Setup = {
  handbook: string; // the absolute path of the handbook folder
  exclude: string[]; // paths the gateway does not read or change: a file, a folder that ends with "/", or "*.<ext>"
  rules?: string; // the path of the rules file in the handbook folder, when it is there. exclude holds it too
  protect: string[]; // regular expressions: a line that matches one cannot be changed or removed, only added to
  model: string; // the model of every call of this handbook, with the Claude login of the developer
  // The code check of the pieces of a session (evidence.ts): for the ID of a keep line, or "*" for every piece, the
  // kinds of source part (words of the reader, such as "user") that one quote at least must come from.
  evidence?: Record<string, string[]>;
  // The writing rules of this handbook (## Writing of rules.md): the proposal prompt adds them after its general rules.
  // Its rules joined with one space, as sentences: each list item with no list mark.
  writing?: string;
  // One proposal call for each group of pieces in place of one for each piece (group.ts). true by default.
  grouped?: boolean;
  // The effort level of the proposal calls (claude -p --effort: low, medium, high, xhigh, max). Absent: the default of
  // the gateway (ADDITION_EFFORT in addition.ts). false: no flag, so the default of claude. The build calls never get it.
  effort?: string | false;
  // How the fact index gets its entries: "code" or "claude" (factIndex of settings.json). Absent: "code".
  factIndex?: import("./settings.js").FactIndexMode;
};

// Until 2026-11-01 the fact index was ledger/ledger.json. The first read after that moves it to fact-index/facts.json.
function moveOldFactIndex(root: string) {
  const old = join(root, "ledger");
  const next = join(root, "fact-index");
  if (!existsSync(old) || existsSync(next)) return;
  renameSync(old, next);
  if (existsSync(join(next, "ledger.json"))) renameSync(join(next, "ledger.json"), join(next, "facts.json"));
}

// The fact index of a proposal: facts.json of its folder, or ledger.json in a proposal from before 2026-11-01.
export const proposalFacts = (dir: string) => existsSync(join(dir, "facts.json")) || !existsSync(join(dir, "ledger.json")) ? join(dir, "facts.json") : join(dir, "ledger.json");

export function paths(instance: string) {
  if (!NAME.test(instance)) throw new Error(`"${instance}" is not a handbook name.`);
  const root = join(dataDirectory(), instance);
  moveOldFactIndex(root);
  return {
    root,
    setup: join(root, "settings.json"),
    ledger: join(root, "fact-index", "facts.json"),
    vectors: join(root, "fact-index"),
    builds: join(root, "builds"),
    additions: join(root, "additions"),
  };
}

export function readSetup(instance: string): Setup {
  const settings = readSettings(instance);
  const rulesFile = instancePaths(instance).rules;
  const writing = existsSync(rulesFile) ? parseRules(readFileSync(rulesFile, "utf8")).writingLines.join(" ") : "";
  const rules = rulesInside(settings.handbook, settings.rules);
  return {
    handbook: resolve(settings.handbook), exclude: settings.exclude, protect: settings.protect, model: settings.model, grouped: settings.grouped, factIndex: settings.factIndex,
    ...(rules && { rules }), ...(settings.evidence && { evidence: settings.evidence }), ...(settings.effort !== undefined && { effort: settings.effort }), ...(writing && { writing }),
  };
}

// The MCP door (src/gateway/server/mcp.ts) uses the same exclude rules.
export const excluded = (setup: Pick<Setup, "exclude">, path: string, folder: boolean) => setup.exclude.some((rule) =>
  rule.startsWith("*.") ? !folder && path.endsWith(rule.slice(1))
    : rule.endsWith("/") ? folder && `${path}/` === rule || path.startsWith(rule)
      : path === rule);

// What a proposal may not name: "rules" for the rules file of the handbook, which no operation writes or removes (in any
// case of letters: a Mac opens rules.md as RULES.md too), and true for an excluded path, which no operation removes.
export type Closed = (path: string, newFile?: boolean) => boolean | "rules";
const namedPathClosed = (setup: Setup, path: string): boolean | "rules" => {
  const clean = normalize(path).replace(/^(\.\/)+/, "");
  if (setup.rules !== undefined && clean.toLowerCase() === setup.rules.toLowerCase()) return "rules";
  if (isAbsolute(path) || clean.startsWith("..") || clean.split("/").some((part) => part.startsWith(".")) || !clean.endsWith(".md")) return true;
  return excluded({ exclude: setup.exclude.map((rule) => rule.toLowerCase()) }, clean.toLowerCase(), false);
};
export const closedPaths = (setup: Setup): Closed => (path, newFile = false) => {
  const named = namedPathClosed(setup, path);
  if (named) return named;
  try { assertWritePath(setup, path, newFile); return false; } catch { return true; }
};

// No part of a path below the handbook folder is a link. The handbook folder itself may be one.
export function assertNoLink(folder: string, path: string): void {
  let current = realpathSync(folder);
  const root = current;
  for (const part of path.split("/")) {
    current = join(current, part);
    try { if (lstatSync(current).isSymbolicLink()) throw new Error(`${relative(root, current)} is a link. gcontext does not change a link or what is behind it.`); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") break; throw error; }
  }
}

// Every handbook write checks the real disk. The handbook root itself may be a link, but a named file may not be one,
// and the nearest existing parent must stay inside the real handbook root.
export function assertWritePath(setup: Setup, path: string, newFile = false): string {
  const clean = normalize(path).replace(/^(\.\/)+/, "");
  const closed = namedPathClosed(setup, clean);
  if (closed === "rules") throw new Error(`${clean} holds the rules of the handbook. It cannot be changed here.`);
  if (closed) throw new Error(`${clean} is not a Markdown file that gcontext may change.`);
  const root = realpathSync(setup.handbook);
  const target = join(root, clean);
  assertNoLink(root, clean);
  let parent = dirname(target);
  while (!existsSync(parent) && dirname(parent) !== parent) parent = dirname(parent);
  const actualParent = realpathSync(parent);
  const fromRoot = relative(root, actualParent);
  if (fromRoot === ".." || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) throw new Error(`${clean} leads outside the handbook.`);
  try {
    const stat = lstatSync(target);
    if (stat.isSymbolicLink()) throw new Error(`${clean} is a link. gcontext does not change a link.`);
    if (newFile) throw new Error(`${clean} already exists in the handbook.`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return clean;
}

// The Markdown files of the handbook that the gateway reads, as sorted paths. An excluded folder is not walked.
export function included(setup: Setup, folder = ""): string[] {
  return readdirSync(join(setup.handbook, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.name.startsWith(".") || entry.isSymbolicLink() || excluded(setup, path, entry.isDirectory())) return [];
    if (entry.isDirectory()) return included(setup, path);
    return path.endsWith(".md") ? [path] : [];
  }).sort();
}

// The index.md files of the handbook, as the extraction gets them: what the handbook holds.
export function handbookIndex(setup: Setup): string {
  return included(setup).filter((path) => path === "index.md" || path.endsWith("/index.md"))
    .map((path) => `<file path="${path}">\n${readFileSync(resolve(setup.handbook, path), "utf8").trim()}\n</file>`).join("\n\n");
}

// A copy of the included files in a new folder. The calls run there, outside the repo, so no CLAUDE.md reaches them.
export function stage(setup: Setup, to: string): string[] {
  mkdirSync(to, { recursive: true });
  const list = included(setup);
  for (const path of list) {
    mkdirSync(dirname(join(to, path)), { recursive: true });
    cpSync(join(setup.handbook, path), join(to, path));
  }
  return list;
}

// The time for a folder name, for example 2026-10-25T09-12-01-004.
export const stamp = () => new Date().toISOString().slice(0, 23).replace(/[:.]/g, "-");

export const protector = (setup: Pick<Setup, "protect">) => {
  const rules = setup.protect.map((rule) => new RegExp(rule));
  return (line: string) => rules.some((rule) => rule.test(line));
};
