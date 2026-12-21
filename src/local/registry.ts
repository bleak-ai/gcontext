import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { dataDirectory } from "../gateway/state/paths.js";
import { canonical } from "./command-line.js";
import { DisplayError, messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
export const sha = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
export const local = () => join(dataDirectory(), ".local");
// True when file is base or inside it. path.relative, so it holds for "/" and "\\" alike.
export const inside = (base: string, file: string) => {
  const path = relative(base, file);
  return path === "" || !isAbsolute(path) && path.split(sep)[0] !== "..";
};
// The key of a file inside base, with "/" on every system: the form of safe() and of the saved records.
export const keyOf = (base: string, file: string) => relative(base, file).split(sep).join("/");
export const info = (p: string) => lstatSync(p, { throwIfNoEntry: false });
export function plain(path: string) {
  const file = resolve(path), parent = dirname(file);
  if (parent !== file) plain(parent);
  const stat = info(file);
  if (stat?.isSymbolicLink() && !["/tmp", "/var", "/etc", "/home"].includes(file)) {
    throw new DisplayError(say("move-the-link-aside-first", { file }));
  }
  if (stat?.isFile() && stat.nlink !== 1) throw new DisplayError(say("file-has-another-link", { file }));
  return file;
}
export function projectInstruction(project: string, name: "AGENTS.md" | "CLAUDE.md") {
  const file = resolve(project, name), stat = info(file);
  if (!stat?.isSymbolicLink()) return plain(file);
  const other = resolve(project, name === "AGENTS.md" ? "CLAUDE.md" : "AGENTS.md");
  if (resolve(dirname(file), readlinkSync(file)) !== other) return plain(file);
  plain(other);
  return other;
}
export function sharedProjectInstruction(project: string) {
  const agents = join(project, "AGENTS.md"), claude = join(project, "CLAUDE.md");
  if (!existsSync(agents) || !existsSync(claude)) return;
  const agentsFile = projectInstruction(project, "AGENTS.md");
  const claudeFile = projectInstruction(project, "CLAUDE.md");
  return agentsFile === claudeFile ? agentsFile : undefined;
}
export function outside(project: string, file: string) {
  plain(file);
  let parent = resolve(file);
  while (!existsSync(parent)) parent = dirname(parent);
  if (inside(project, resolve(realpathSync(parent), relative(parent, file)))) {
    throw new DisplayError(say("choose-a-path-outside-the-project", { file }));
  }
}
export function safe(base: string, key: string) {
  if (
    !key || isAbsolute(key) ||
    key.split("/").some((x) => !x || x === ".." || x === "." || x.toLowerCase() === ".git") || /[\\\x00-\x1f]/.test(key)
  ) {
    throw new DisplayError(say("invalid-relative-path", { key }));
  }
  let path = plain(base);
  for (const component of key.split("/")) {
    if (existsSync(path)) {
      const names = readdirSync(path);
      const match = names.find((n) => n.normalize("NFC").toLowerCase() === component.normalize("NFC").toLowerCase());
      if (match && match.normalize("NFC") !== component.normalize("NFC")) {
        throw new DisplayError(say("use-the-exact-spelling-of", { join: join(path, match) }));
      }
    }
    path = plain(join(path, component));
  }
  return path;
}
export function save(file: string, bytes: string | Buffer) {
  plain(file);
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + randomUUID() + ".tmp";
  writeFileSync(tmp, bytes, { flag: "wx", mode: info(file) ? info(file)!.mode & 0o777 : 0o600 });
  renameSync(tmp, file);
}
export function json<T>(p: string): T {
  return JSON.parse(readFileSync(plain(p), "utf8")) as T;
}
export const record = (p: string, v: unknown) => save(p, JSON.stringify(v, null, 2) + "\n");
export function projectRoot(cwd = process.cwd()) {
  let path = canonical(realpathSync(cwd));
  while (!info(join(path, ".git")) && dirname(path) !== path) path = dirname(path);
  if (!info(join(path, ".git"))) throw new DisplayError(say("open-a-git-project-first"));
  return path;
}
export const registration = (p: string) => join(local(), "projects", sha(p).slice(0, 24));
export function projectLock(project: string, operation: "worker" | "events" | "setup") {
  const dir = plain(join(local(), "locks"));
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return join(dir, sha(project) + "." + operation);
}
export type Project = {
  project: string;
  name: string;
  phase: "organizing" | "connecting" | "active" | "off";
  since: string;
  session: string;
  host: string;
  yesAt: string;
  mode: "full" | "connect";
  checks: number;
  rounds: number;
  // The preset of a new handbook (templates/presets/). Missing in a setup from before presets: code-repo.
  preset?: string;
};
export function projects(): Project[] {
  const dir = join(local(), "projects");
  return (existsSync(dir) ? readdirSync(dir) : []).map(k => join(dir, k, "project.json"))
    .filter(file => existsSync(file)).map(file => json<Project>(file));
}
export function registered(p: string) {
  const f = join(registration(p), "project.json");
  return existsSync(f) ? json<Project>(f) : undefined;
}
export function current() {
  const p = registered(projectRoot());
  if (!p) throw new DisplayError(say("run-gcontext-setup"));
  return p;
}
export function walk(root: string, skip: (key: string) => boolean = () => false) {
  const paths: string[] = [];
  function visit(dir: string) {
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name), key = keyOf(root, path);
      if (skip(key)) continue;
      paths.push(key);
      if (lstatSync(path).isDirectory()) visit(path);
    }
  }
  if (existsSync(root)) visit(plain(root));
  return paths;
}
export function tree(root: string, skip?: (key: string) => boolean) {
  return Object.fromEntries(
    walk(root, skip).map((key) => {
      const f = join(root, key), s = lstatSync(f);
      return [key, [s.mode, s.isFile() ? sha(readFileSync(f)) : s.isSymbolicLink() ? readlinkSync(f) : ""]];
    }),
  );
}
export const nameOf = (p: string) =>
  "local-" + basename(p).replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 35) + "-" + sha(p).slice(0, 12);
