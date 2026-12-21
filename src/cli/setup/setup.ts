import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, unlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import { withLock } from "../../gateway/state/lock.js";
import { dataDirectory } from "../../gateway/state/paths.js";
import { promptFile } from "../../gateway/prompt.js";
import { DisplayError, Fault, marked, messages } from "../../local/messages.js";
import { agentName, binary, legacyConnection } from "../../local/install.js";
import {
  json,
  local,
  nameOf,
  outside,
  plain,
  type Project,
  projectLock,
  projectInstruction,
  projectRoot,
  record,
  registered,
  registration,
  save,
} from "../../local/registry.js";
import { reset, restore } from "../../local/reset.js";
import { check, type Log, pagesOf, pathList } from "./check.js";
import { connect, host, logPath, say } from "./connect.js";
import { counts, fileList, type Files, number, scan, startBook } from "./files.js";
import { pick, preset } from "./preset.js";
import { measure } from "./usage.js";
import { address, doorPort, firstPort } from "../../local/door-address.js";
import { writeSharedSetupBlock } from "../init.js";

const brief = promptFile(new URL("./brief.md", import.meta.url));
const viewer = () => host() === "codex" ? "$gcontext" : "/gcontext";
const page = () => address(doorPort() ?? firstPort());
function output(person = "", instructions = "", end = true) {
  return [
    person && marked(person.trimEnd()),
    instructions && "--- for you ---\n" + instructions,
    end ? "Then: end your turn." : "Then: keep working.",
  ].filter(Boolean).join("\n");
}
function time(p: Project) {
  const seconds = Math.round((Date.now() - Date.parse(p.yesAt)) / 1000);
  return (seconds >= 60 ? Math.floor(seconds / 60) + "m " : "") + seconds % 60 + "s";
}
function guard(root: string) {
  const book = join(root, "handbook");
  let mode: Project["mode"] = "full";
  if (existsSync(book)) {
    const rules = join(book, "rules.md");
    if (!existsSync(join(book, "index.md")) || !existsSync(rules) || !/^## Keep\s*$/m.test(readFileSync(plain(rules), "utf8"))) {
      throw new Fault("HANDBOOK_EXISTS");
    }
    mode = "connect";
  }
  for (const path of ["AGENTS.md", "CLAUDE.md", ".claude/settings.json", ".claude/settings.local.json", ".mcp.json"]) {
    const file = join(root, path);
    if (!existsSync(file)) continue;
    const checked = path === "AGENTS.md" || path === "CLAUDE.md" ? projectInstruction(root, path) : plain(file);
    const text = readFileSync(checked, "utf8");
    if (legacyConnection(path, text)) {
      throw new Fault("OLD_SETUP", { path });
    }
  }
  if (!binary("uv")) throw new Fault("NO_UV");
  return mode;
}
function folder(root: string) {
  return relative(homedir(), root).split("/")[0] ?? "";
}
function start(root: string, files: Files, mode: Project["mode"]) {
  const { docCount } = counts(files);
  const size = files.docs.reduce((n, d) => n + (d.note ? 0 : d.words), 0);
  // The time follows the size of the docs that the agent reads and rewrites. Connecting an existing handbook only tests.
  const duration = say(mode === "connect" ? "duration-connect" : size < 3000 ? "duration-small" : size < 30000 ? "duration-medium" : "duration-large");
  const writes = say("writes");
  // A new install says so. An existing install says nothing: the person does not need its install command here.
  const installation = process.env.GCONTEXT_JUST_INSTALLED === "1" ? say("just-installed") + "\n\n" : "";
  const docs = `${docCount} ${docCount === "1" ? "document" : "documents"}`;
  const agent = agentName(host());
  const hint = process.platform === "darwin" && ["Documents", "Desktop", "Downloads"].includes(folder(root))
    ? " " + say("folderHint", { folder: folder(root) })
    : "";
  const { name, folders } = preset(pick(root, files));
  const folderNames = folders.map((f) => f.name).join(", ");
  return output(
    mode === "connect"
      ? say("start-connect", { agent, installation, writes, duration })
      : say("start", { agent, installation, writes, docs, words: number(size), duration, preset: name, folderNames }),
    say("start-next", { folderHint: hint, duration }),
  );
}
function register(project: string, mode: Project["mode"], files: Files) {
  const dir = registration(project), handbook = join(project, "handbook"), yesAt = new Date().toISOString();
  const p: Project = {
    project,
    name: nameOf(project),
    phase: "connecting",
    mode,
    yesAt,
    since: yesAt,
    checks: 0,
    rounds: 0,
    host: host(),
    session: process.env.CODEX_THREAD_ID || process.env.CLAUDE_CODE_SESSION_ID || "",
    preset: pick(project, files),
  };
  record(join(dir, "files.json"), files);
  record(join(dataDirectory(), p.name, "settings.json"), {
    handbook,
    reader: { name: "package" },
    rules: join(handbook, "rules.md"),
    review: false,
    exclude: ["references/", "rules.md"],
    factIndex: "code",
    capture: "two-calls",
    grouped: true,
    since: yesAt,
  });
  record(join(dir, "project.json"), p);
  return p;
}
// The blanks of the brief that name the preset and its folders, one indented list line for each folder.
function presetBrief(p: Project) {
  const { name, folders } = preset(p.preset);
  return { preset: name, folders: folders.map((f) => "  - " + f.name + "/: " + f.purpose).join("\n") };
}
function clearStop(p: Project) {
  const path = join(registration(p.project), "stop.json");
  if (existsSync(path)) unlinkSync(path);
}
function active(p: Project) {
  p.phase = "active";
  p.since = new Date().toISOString();
  record(join(registration(p.project), "project.json"), p);
}
async function resume(p: Project, sub: string) {
  const dir = registration(p.project), book = join(p.project, "handbook");
  const status = (log: Log) => output(say("status", {
    tests: log.tests, otherAgent: log.otherAgent, viewer: viewer(), page: page(), onOff: p.phase === "active" ? "on" : "off",
  }));
  if (sub === "stop") {
    if (p.phase === "active" || p.phase === "off") return status(json<Log>(join(dir, "log.json")));
    const text = say("stopped", { handbookLine: pagesOf(book).length ? say("pages") : "" });
    record(join(dir, "stop.json"), { text });
    return output(text);
  }
  const files = json<Files>(join(dir, "files.json"));
  if (p.phase === "connecting" || p.phase === "active" || p.phase === "off") {
    if (p.phase === "connecting" && p.mode === "full") startBook(p.project, files, p.preset);
    const log = await connect(p);
    clearStop(p);
    if (p.phase !== "connecting") {
      const file = join(dir, "log.json");
      record(file, { ...json<Log>(file), tests: log.tests, otherAgent: log.otherAgent });
      return status(log);
    }
    record(join(dir, "log.json"), log);
    if (p.mode === "connect") {
      writeSharedSetupBlock(p.project);
      active(p);
      return output(say("ready-connect", { tests: log.tests, otherAgent: log.otherAgent, viewer: viewer(), page: page(), time: time(p) }));
    }
    p.phase = "organizing";
    record(join(dir, "project.json"), p);
    return output(say("read-open", { ...counts(files), tests: log.tests }), brief({ fileList: fileList(p.project, files), ...presetBrief(p) }), false);
  }
  const stop = join(dir, "stop.json");
  if (sub !== "check" && !(sub === "" && existsSync(stop) && json<{ step?: number }>(stop).step === 5)) {
    const instructions = say("resume") + "\n\n" + brief({ fileList: fileList(p.project, files), ...presetBrief(p) }) + "\n\nPages already written:\n";
    return output("", instructions + pathList(pagesOf(book), 29900 - instructions.length), false);
  }
  const log = json<Log>(join(dir, "log.json"));
  const result = await check(p, files, log);
  clearStop(p);
  if (result.fix) return output("", result.fix, false);
  const usage = measure(p);
  const tokens = usage
    ? say("tokens", { input: number(usage.input + log.input), output: number(usage.output + log.output) })
    : say("unmeasured");
  writeSharedSetupBlock(p.project);
  active(p);
  return output(
    say("ready", {
      ...result.ready,
      tests: log.tests,
      otherAgent: log.otherAgent,
      viewer: viewer(), page: page(),
      time: time(p),
      tokens,
    }),
  );
}
export async function setup(args: string[]) {
  const [sub = ""] = args;
  if (args.length > 1 || !["", "yes", "check", "stop"].includes(sub)) return { text: say("help"), code: 0 };
  let root = "", p: Project | undefined;
  try {
    try {
      root = realpathSync(
        execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trimEnd(),
      );
    } catch {
      throw new Fault("NOT_GIT");
    }
    p = registered(root);
    if (!p && sub === "stop") return { text: output(say("declined")), code: 0 };
    if (!p) {
      const mode = guard(root);
      if (sub !== "yes") return { text: start(root, scan(root, false), mode), code: 0 };
    }
    outside(root, local());
    const text = await withLock(projectLock(root, "setup"), async () => {
      p = registered(root) ?? register(root, guard(root), scan(root));
      return resume(p, sub);
    });
    return { text, code: 0 };
  } catch (error) {
    let fault = error instanceof Fault ? error : new Fault("INTERNAL");
    const n = !p ? 1 : p.phase === "organizing" ? 5 : 2;
    if (!p && fault.code === "INTERNAL") {
      const first = (error instanceof Error ? error.message : String(error)).split(/[\r\n]/)[0]!.slice(0, 200);
      const fence = "`".repeat(1 + Math.max(0, ...[...first.matchAll(/`+/g)].map((m) => m[0].length)));
      fault = new Fault("INTERNAL_START", { error: fence + first + fence });
    }
    // The steps of System Settings are for macOS. Elsewhere a blocked folder is a plain permission of the file system.
    if (fault.code === "FOLDER_BLOCKED" && process.platform !== "darwin") {
      fault = new Fault("FOLDER_WRITE", { path: join(root, "handbook") });
    } else if (fault.code === "FOLDER_BLOCKED" && !["Documents", "Desktop", "Downloads"].includes(folder(root))) {
      fault = new Fault("FOLDER_BLOCKED_OTHER", { path: join(root, "handbook") });
    }
    try {
      if (fault.code === "INTERNAL" && p && !(error instanceof Fault)) {
        save(logPath(), ["gcontext setup " + sub, new Date().toISOString(), (error as Error).stack].join("\n"));
      }
    } catch { /* The data folder itself can be unavailable. */ }
    const values = fault.code === "INTERNAL"
      ? { log: logPath() }
      : fault.code === "FOLDER_BLOCKED"
      ? { folder: folder(root) }
      : fault.fields;
    const [what, action] = say(fault.code, values).split("\n");
    let done = say("done", { docCount: 0, pageCount: 0 }).split("\n")[0];
    if (p && n === 5) {
      try {
        const total = counts(json<Files>(join(registration(root), "files.json"))).docCount;
        done = say("done", { docCount: total, pageCount: number(pagesOf(join(root, "handbook")).length) }).split("\n")[1];
      } catch { /* State may be unreadable in the INTERNAL case. */ }
    }
    let text = say("stop-frame", { n, step: n === 1 ? "Start" : n === 2 ? "Connect" : "Check", what, action, done });
    if (n === 1) text = text.slice(0, text.lastIndexOf("\n\n"));
    try {
      if (p) record(join(registration(root), "stop.json"), { code: fault.code, step: n, text });
    } catch { /* Still show the stop if storage fails. */ }
    return { text: output(text, say("stop-next")), code: fault.code.startsWith("INTERNAL") ? 1 : 0 };
  }
}

export async function setupCLI(words: string[]) {
  const [command, sub] = words;
  const say = messages(new URL("../../local/messages.md", import.meta.url));
  if (command === "restore" && words.length !== 2) {
    throw new DisplayError(say("check-the-command-with-help"));
  }
  if (command === "restore" && sub) {
    plain(local());
    mkdirSync(local(), { recursive: true, mode: 0o700 });
    return withLock(join(local(), "machine.lock"), async () => restore(sub));
  }
  if (command === "reset" || command === "uninstall") {
    const args = words.slice(1), idx = args.indexOf("--project");
    if (command === "reset" && (!args[idx + 1] || idx < 0)) {
      throw new DisplayError(say("name-the-project-with-project"));
    }
    const options = args.filter((_, n) => command !== "reset" || n !== idx + 1);
    if (
      options.some((k) =>
        !(command === "reset" ? ["--project", "--with-handbook", "--machine-if-unused", "--dry-run"] : ["--dry-run"])
          .includes(k)
      ) || new Set(options).size !== options.length
    ) {
      throw new DisplayError(say("unknown-or-repeated-option-see-help"));
    }
    const project = command === "reset" ? projectRoot(args[idx + 1]) : undefined;
    if (project && project !== realpathSync(args[idx + 1]!)) {
      throw new DisplayError(say("name-the-project-root", { project }));
    }
    if (project) outside(project, dataDirectory());
    if (!existsSync(local())) return reset(project, args);
    return withLock(join(local(), "machine.lock"), async () => reset(project, args));
  }
}
