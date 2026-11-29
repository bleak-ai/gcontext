import { shared } from "../../local/messages.js";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";

// An absolute folder from a setting. A leading "~" is the home folder; a relative path is relative to the working folder.
const folderOf = (raw: string) => {
  const expanded = raw === "~" || raw.startsWith("~/") ? resolve(homedir(), raw.slice(2)) : raw;
  return isAbsolute(expanded) ? expanded : resolve(process.cwd(), expanded);
};

// The data directory holds one state folder for each handbook. GCONTEXT_DATA_DIR wins, then ~/.gcontext.
export const dataDirectory = (fallback?: string): string => folderOf(process.env.GCONTEXT_DATA_DIR || fallback || "~/.gcontext");

// Server state must keep the permissions chosen by its operator. Local init and hooks use this without a process flag.
export function hasServerData(data: string): boolean {
  if (existsSync(resolve(data, ".server"))) return true;
  let names: string[];
  try { names = readdirSync(data); } catch { return false; }
  return names.some((name) => {
    try { return readdirSync(resolve(data, name, "agents")).length > 0; } catch { return false; }
  });
}

// The folder of the handbook folders that New handbook of the viewer makes: GCONTEXT_HANDBOOKS_DIR, then
// ~/gcontext-handbooks.
export const handbooksDirectory = (): string => folderOf(process.env.GCONTEXT_HANDBOOKS_DIR || "~/gcontext-handbooks");

export type InstancePaths = ReturnType<typeof instancePaths>;

// Preserve ordinary host IDs. Other identities get distinct, bounded path components instead
// of colliding after punctuation replacement. Never interpret an identity as a relative path.
export function sessionKey(session: string): string {
  if (!session.trim()) throw new Error("A session needs a nonempty ID.");
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(session)) return session;
  const prefix = session.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "session";
  // The reserved prefix keeps encoded names disjoint from IDs accepted unchanged above.
  return `~${prefix}-${createHash("sha256").update(session).digest("hex")}`;
}

export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

// settings.json of a state folder as it is, for the keys that decide where the rules are and who captures (local.ts).
// Tolerant: undefined with no file, with a file that is not JSON, or with a value that is not an object. readSettings of
// settings.ts makes the strict read.
export function rawSettings(root: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(resolve(root, "settings.json"), "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}
// The rules file of a handbook: the key rules of settings.json, an absolute path (a handbook with its rules in the
// project), else rules.md of the state folder. Every reader of the rules uses it, through instancePaths(name).rules.
export function rulesFile(instance: string): string {
  const root = resolve(dataDirectory(), instance);
  const rules = rawSettings(root)?.rules;
  return typeof rules === "string" && isAbsolute(rules) ? rules : resolve(root, "rules.md");
}

// The path of the rules file in the handbook folder (POSIX), or undefined when the rules are somewhere else. rules: the
// key rules of settings.json. The rules file is no handbook file: the fact index, the load tree, the calls, and the doors
// leave it out, also when settings.json has no exclude line for it, and no proposal writes it.
const realPath = (path: string) => { try { return resolve(realpathSync(dirname(path)), basename(path)); } catch { return resolve(path); } };
export function rulesInside(handbook: string, rules: unknown): string | undefined {
  if (typeof rules !== "string" || !isAbsolute(rules)) return undefined;
  for (const [root, file] of [[resolve(handbook), resolve(rules)], [realPath(handbook), realPath(rules)]] as const) {
    const path = relative(root, file);
    if (path && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path)) return path.split(sep).join("/");
  }
  return undefined;
}

// The state folder of one handbook: the two files that the user edits, rules.md and settings.json, and the state of
// gcontext: the lock of a capture and the traces of the captures. handbook.ts names the files of the fact index and
// the proposals in the same folder. text: the texts that the agents send (POST /text, src/gateway/server/text.ts), one
// session package for each text. changes: the direct changes of the agents with the switch Change files on
// (src/gateway/edit/changes.ts), one folder for each change with the files before and after.
export function instancePaths(instance: string) {
  if (!NAME.test(instance)) throw new Error(`"${instance}" is not a handbook name. Use letters, digits, ".", "_", and "-".`);
  const root = resolve(dataDirectory(), instance);
  return {
    root,
    // Read when a caller asks for it: the path is in settings.json (rulesFile).
    get rules() { return rulesFile(instance); },
    settings: resolve(root, "settings.json"),
    lock: resolve(root, "lock"),
    text: resolve(root, "text"),
    changes: resolve(root, "changes"),
    traces: resolve(root, "traces"),
    trace: (session: string) => resolve(root, "traces", sessionKey(session)),
  };
}

// The ID of a capture that a change record holds. A record of before 2026-11-24 can hold a path that leaves traces/ and
// comes back ("../../../private/tmp/.../<session>/capture-<time>"), when the data folder was behind a link: the ID is its
// last two parts.
export const savedCaptureId = (saved: string): string => saved.startsWith("..") || isAbsolute(saved) ? saved.split(/[/\\]/).slice(-2).join("/") : saved;

// A handbook exists when its state folder has rules.md or settings.json: a handbook of Start a handbook has no rules.md
// until its agent saves the rules.
export function existingInstance(instance: string): InstancePaths {
  const paths = instancePaths(instance);
  if (!existsSync(paths.rules) && !existsSync(paths.settings)) throw new Error(shared("missing-book", { instance, folder: dataDirectory() }));
  return paths;
}

// true: the handbook has its rules file. A handbook of Start a handbook has none until its agent saves the rules
// (PUT /rules/<name>, src/gateway/server/rules-route.ts). A capture of a handbook with no rules does not run: NO_RULES.
export const hasRules = (instance: string): boolean => existsSync(instancePaths(instance).rules);
export const NO_RULES = "No rules yet.";
