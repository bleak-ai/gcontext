import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { realpathSync } from "node:fs";
import { NAME, rawSettings } from "../gateway/state/paths.js";
import { legacyInstructions } from "../cli/init.js";
import { legacyUserSettings } from "../cli/load.js";
import { lockHeld, withLock } from "../gateway/state/lock.js";
import { randomUUID } from "node:crypto";
import { dataDirectory } from "../gateway/state/paths.js";
import { type Install, legacyPlist, receipt, stopLaunchdJob } from "./install.js";
import { ensureWorker, stopWorker } from "./worker-start.js";
import {
  info,
  inside,
  json,
  local,
  nameOf,
  plain,
  projectLock,
  record,
  registered,
  registration,
  save,
  sha,
  tree,
} from "./registry.js";
import { messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
type Move = { path: string; backup: string; after: string | null; digest: string };
// helper: the machine part was removed, so restore starts the helper again. service: the same in a manifest of 0.3.0
// (the path of its launchd plist).
type Manifest = { moves: Move[]; helper?: boolean; service?: string };
const digest = (path: string) =>
  statSync(path).isDirectory() ? sha(JSON.stringify(tree(path))) : sha(readFileSync(path));
const removed = () => join(dataDirectory(), ".removed");
export async function reset(project: string | undefined, args: string[]) {
  const root = join(local(), "projects");
  const projects = existsSync(root)
    ? readdirSync(root).map((k) => json<{ project: string }>(join(root, k, "project.json")).project).filter((p) =>
      !project || p === project
    ).sort()
    : [];
  const locks = projects.flatMap((p) => (["events", "setup", "worker"] as const).map((kind) => projectLock(p, kind)));
  const enter = (index: number): Promise<string> =>
    index === locks.length
      ? Promise.resolve(resetOwned(project, args))
      : withLock(locks[index]!, () => enter(index + 1), 1000);
  return enter(0);
}
function resetOwned(project: string | undefined, args: string[]) {
  const projects = join(local(), "projects");
  const all = existsSync(projects)
    ? readdirSync(projects).map((k) => json<{ project: string }>(join(projects, k, "project.json")).project)
    : [];
  const selected = project ? all.filter((p) => p === project) : all, others = all.filter((p) => !selected.includes(p));
  const backup = join(removed(), new Date().toISOString().replaceAll(":", "-") + "-" + randomUUID());
  const moves: Move[] = [];
  const add = (path: string, after: string | null = null) => {
    plain(path);
    if (info(path)) moves.push({ path, backup: join(backup, String(moves.length)), after, digest: digest(path) });
  };
  if (project) add(join(local(), "starting", nameOf(project)));
  for (const p of selected) {
    const reg = registered(p)!;
    if (
      [
        join(registration(p), "events.lock"),
        join(registration(p), "setup.lock"),
        join(registration(p), "worker.lock"),
        join(dataDirectory(), reg.name, "lock"),
      ].some(lockHeld)
    ) {
      throw Error(say("work-is-running-in-retry-reset-when-it-ends", { p }));
    }
    add(registration(p));
    add(join(dataDirectory(), reg.name));
    for (const row of legacyInstructions(p, join(p, "handbook"))) add(row.path, row.after);
    if (args.includes("--with-handbook") && reg.mode === "full") add(join(p, "handbook"));
    if (args.includes("--with-handbook") && !reg.mode) {
      const before = json<Record<string, unknown>>(join(registration(p), "before.json"));
      const collect = (key: string) => {
        const path = join(p, key);
        if (!info(path)) return;
        if (!(key in before)) add(path);
        else if (info(path)?.isDirectory()) for (const child of readdirSync(path)) collect(key + "/" + child);
      };
      collect("handbook");
    }
  }
  const uncertain: string[] = [];
  let legacy = false;
  if (project && !selected.length && existsSync(dataDirectory())) {
    for (const name of readdirSync(dataDirectory()).filter((n) => NAME.test(n))) {
      const state = join(dataDirectory(), name),
        settings = rawSettings(state),
        reader = settings?.reader as { name?: string; project?: string } | undefined;
      if (
        reader?.name !== "claude-code" || !reader.project || !existsSync(reader.project) ||
        realpathSync(reader.project) !== project
      ) {
        continue;
      }
      const book = settings?.handbook;
      if (typeof book !== "string" || typeof settings?.rules !== "string") {
        throw Error(say("verify-ownership-of-the-earlier-installation", { state }));
      }
      if (lockHeld(join(state, "lock"))) throw Error(say("a-capture-is-running-in", { state }));
      if (legacy) throw Error(say("more-than-one-old-handbook-names-this-project-inspect", { state }));
      legacy = true;
      const config = legacyUserSettings(name, project);
      if (config) add(config.path, config.after);
      for (const row of legacyInstructions(project, book)) add(row.path, row.after);
      const exclude = join(project, ".git/info/exclude");
      if (config && existsSync(exclude)) {
        const text = readFileSync(plain(exclude), "utf8");
        if (text.endsWith(".claude/settings.local.json\n")) {
          uncertain.push(
            say("kept-the-existing-claude-settings-local-json-entry-in-the", { exclude }),
          );
        }
      }
      add(state);
      if (args.includes("--with-handbook") && book === join(project, "handbook")) add(book);
    }
  }
  if (project && !selected.length && !legacy) {
    for (const f of [".claude/settings.json", ".claude/settings.local.json", "AGENTS.md", "CLAUDE.md", ".mcp.json"]) {
      const path = join(project, f);
      if (existsSync(path) && /gcontext/i.test(readFileSync(path, "utf8"))) {
        throw Error(say("inspect-existing-gcontext-ownership-before-reset", { path }));
      }
    }
  }
  const removeMachine = !others.length && (!project || args.includes("--machine-if-unused")) && existsSync(receipt());
  const tests = join(local(),"tests");
  if (existsSync(tests) && !removeMachine) {
    for (const file of readdirSync(tests).filter(f => /^[a-f0-9-]+\.json$/.test(f))) {
      if (!selected.includes(json<{project:string}>(join(tests,file)).project)) continue;
      const base = join(tests,file.slice(0,-5));
      for (const suffix of [".json",".started",".folder",".result.json"]) add(base+suffix);
    }
  }
  let oldJob: Install | undefined;
  if (removeMachine) {
    const inst = json<Install>(receipt());
    if (inst.version !== 2) oldJob = inst;
    for (const f of inst.files) {
      if (!existsSync(f.path)) continue;
      const now = readFileSync(plain(f.path), "utf8");
      if (now === f.after) add(f.path, f.before);
      else if (f.commands) {
        const cfg = JSON.parse(now);
        for (const [key, cmd] of Object.entries(f.commands)) {
          const groups = cfg.hooks?.[key];
          if (!Array.isArray(groups)) continue;
          cfg.hooks[key] = groups.flatMap((g: { hooks?: { command: string }[] }) => {
            if (!g.hooks?.some((h) => h.command === cmd)) return [g];
            const hooks = g.hooks.filter((h) => h.command !== cmd);
            return hooks.length ? [{ ...g, hooks }] : [];
          });
          if (!cfg.hooks[key].length) delete cfg.hooks[key];
        }
        if (cfg.hooks && !Object.keys(cfg.hooks).length) delete cfg.hooks;
        if (f.statusLine && cfg.statusLine?.command === f.statusLine) delete cfg.statusLine;
        add(f.path, JSON.stringify(cfg, null, 2) + "\n");
      } else throw Error(say("installed-file-changed", { path: f.path }));
    }
    add(receipt());
    for (const key of ["originals", "runner", "tests", "setup-error.txt", "wake", "worker.log", "worker.json", "door.json"]) add(join(local(), key));
  }
  const plan = [
    project ? "Project: " + project : say("all-registered-projects"),
    ...(!moves.length ? ["No owned files to move."] : []),
    "Other registered projects: " + (others.join(", ") || "None."),
    ...uncertain,
    ...moves.map((m) => m.path),
  ].join("\n");
  if (args.includes("--dry-run") || !moves.length) return plan;
  mkdirSync(backup, { recursive: true, mode: 0o700 });
  for (const m of moves) {
    if (statSync(m.path).dev !== statSync(backup).dev) {
      throw Error(say("choose-a-backup-on-the-same-volume", { path: m.path }));
    }
  }
  const manifest = join(backup, "restore.json");
  record(manifest, { moves, helper: removeMachine });
  if (removeMachine) {
    stopWorker();
    if (oldJob) stopLaunchdJob(legacyPlist(oldJob));
  }
  for (const m of moves) {
    if (digest(m.path) !== m.digest) throw Error(say("file-changed", { path: m.path }));
    renameSync(m.path, m.backup);
    if (m.after !== null) save(m.path, m.after);
  }
  return say("restore-manifest", { plan, manifest });
}
export function restore(file: string) {
  file = plain(resolve(file));
  if (!inside(removed(), file) || !file.endsWith("/restore.json")) {
    throw Error(say("choose-the-saved-restore-manifest"));
  }
  const m = json<Manifest>(file);
  const pending = m.moves.filter((i) => existsSync(i.backup));
  for (const i of pending) {
    plain(i.path);
    if (
      digest(i.backup) !== i.digest || info(i.path) && (i.after === null || readFileSync(i.path, "utf8") !== i.after)
    ) {
      throw Error(say("restore-stopped-at", { path: i.path }));
    }
  }
  for (const i of pending.reverse()) {
    mkdirSync(dirname(i.path), { recursive: true });
    if (info(i.path)) renameSync(i.path, i.backup + ".later");
    renameSync(i.backup, i.path);
  }
  if (m.helper || m.service) {
    try { ensureWorker(); } catch { /* The next session starts it. */ }
  }
  return pending.length === 1 ? say("restored-one") : say("restored-many", { count: pending.length });
}
