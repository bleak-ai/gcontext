// The proof of the npm package as a new user gets it: npm pack, an install into a temporary prefix, and the setup path
// that gcontext.ai tells people to follow. It makes no model call: the check runs with the fake claude binary
// (health/test/fake-claude.mjs) and answers that this file writes.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. The tarball misses the check tool (dist/health), the session page (dist/show-context) or the vendored
//      agent-trace, or it carries a path of the maintainer's Mac.
//   2. The installed package resolves a tool from the checkout or from PATH instead of its own copy (a false pass on a
//      Mac that has context-health or show-context installed): the PATH of the run holds only the prefix and node.
//   3. gcontext setup --basic fails, writes no hooks, no status line, or a status line outside the installed package.
//   4. The first report lands outside the temporary home, or not at all.
//   5. The status line (line.mjs) does not run on this Node, or prints nothing.
//   6. gcontext captures prints missing-project-tool, or an address that is not the project screen of this project.
//   7. A session with a correction, checked by the installed tool, gives no score, or the status line does not show it.
//   8. gcontext show finds no show-context in the package.
//
//   npm run e2e:package                         packs, installs and checks on the Node that runs it.
//   GCONTEXT_PACKAGE_NODES=/a/node,/b/node npm run e2e:package    the same install, checked on each of these Node binaries.
//   Writes tests/e2e/artifacts/package.md. Exit 0 only when every check passes.
import { execFileSync, spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { basename, delimiter, dirname, join, resolve } from "node:path";
import { fakeAgentSource, fakeUvSource, writeProgram } from "./fake-agents.js";
import { exitTempRun, makeTempRun, onTempCleanup } from "./tmp-run.mjs";

const repo = resolve(".");
const run = makeTempRun("gcontext-package-");
const version = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).version as string;
const results: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  results.push({ name, ok, ...(detail && { detail }) });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? `\n     ${detail}` : ""}`);
};
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const freePort = () => new Promise<number>((done) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => done(p)); }); });

const windows = process.platform === "win32";
// Every process that runs from the temporary folder stops at the end (the door and the viewer are detached). POSIX asks
// ps. Windows has no ps: the processes are the ones that the files of the run name (the helper, the viewer, a check).
const pidsIn = (folder: string): number[] => {
  const found: number[] = [];
  const visit = (dir: string) => {
    for (const entry of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== "node_modules" && entry.name !== ".removed") visit(path); continue; }
      if (!/^(worker|door|\.viewer)\.json$/.test(entry.name) && !dir.endsWith(".runs")) continue;
      try { const pid = JSON.parse(readFileSync(path, "utf8")).pid; if (Number.isSafeInteger(pid) && pid > 1) found.push(pid); } catch { /* not a process file */ }
    }
  };
  visit(folder);
  return found;
};
onTempCleanup(() => {
  if (windows) return [...new Set(pidsIn(run))].filter((pid) => { try { process.kill(pid, 0); return true; } catch { return false; } });
  const ps = spawnSync("/bin/ps", ["-ax", "-o", "pid=,command="], { encoding: "utf8" });
  return ps.stdout.split("\n").filter((line) => line.includes(run)).map((line) => Number(line.trim().split(/\s+/)[0]));
});

// 1. the tarball
const packs = join(run, "pack");
mkdirSync(packs);
execFileSync("npm", ["pack", "--pack-destination", packs, "--silent"], { cwd: repo, stdio: ["ignore", "ignore", "inherit"], shell: windows });
const tarball = join(packs, `bleak-ai-gcontext-${version}.tgz`);
// tar runs in the folder of the tarball with its bare name: tar on Windows reads "C:" as a host.
const tar = (...args: string[]) => execFileSync("tar", [...args, basename(tarball)], { cwd: packs, maxBuffer: 1024 * 1024 * 1024 });
const listed = tar("-tzf").toString("utf8");
const need = ["dist/health/bin/context-health.mjs", "dist/health/bin/line.mjs", "dist/health/vendor/agent-trace/index.js", "dist/health/vendor/agent-trace/viewer.js", "dist/show-context/bin/show-context.mjs"];
check("The tarball carries the check tool, its vendored agent-trace and show-context", need.every((file) => listed.includes(`package/${file}`)),
  need.filter((file) => !listed.includes(`package/${file}`)).join(", "));
const privatePaths = String(tar("-xzOf").toString("latin1").split("\n").filter((text) => text.includes("/Users/bsampera")).length);
check("The tarball has no path of the maintainer's Mac", privatePaths === "0", `${privatePaths} lines`);
check("The tarball has no test fixtures of the tools", !/package\/dist\/(health|show-context)\/(fixtures|test|e2e)\//.test(listed));

const prefix = join(run, "prefix");
execFileSync("npm", ["install", "-g", "--prefix", prefix, tarball, "--silent", "--no-audit", "--no-fund"], { stdio: ["ignore", "ignore", "inherit"], shell: windows });
// npm on Windows puts the package in <prefix>/node_modules and the command in <prefix>/gcontext.cmd.
const installed = windows ? join(prefix, "node_modules", "@bleak-ai", "gcontext") : join(prefix, "lib", "node_modules", "@bleak-ai", "gcontext");
const line = join(installed, "dist", "health", "bin", "line.mjs");
const fake = join(repo, "health", "test", "fake-claude.mjs");

// The shells that run a hook command or the status line, as Claude Code runs them: sh on macOS and Linux. On Windows
// Git Bash, and PowerShell when Git Bash is missing: both run each line.
type Shell = { name: string; run: (command: string, cwd: string, env: NodeJS.ProcessEnv, input: string) => SpawnSyncReturns<string> };
const gitFolder = windows ? dirname(dirname(execFileSync("where", ["git"], { encoding: "utf8" }).split(/\r?\n/)[0]!.trim())) : "";
const shells: Shell[] = windows ? [
  { name: "Git Bash", run: (command, cwd, env, input) => spawnSync(join(gitFolder, "bin", "bash.exe"), ["-c", command], { cwd, env, input, encoding: "utf8", timeout: 120000 }) },
  { name: "PowerShell", run: (command, cwd, env, input) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { cwd, env, input, encoding: "utf8", timeout: 120000 }) },
] : [{ name: "sh", run: (command, cwd, env, input) => spawnSync("sh", ["-c", command], { cwd, env, input, encoding: "utf8", timeout: 120000 }) }];
const gcontextBin = windows ? join(prefix, "gcontext.cmd") : join(prefix, "bin", "gcontext");
// The form of a path in a command line of settings.json: forward slashes on Windows.
const slash = (path: string) => windows ? path.replaceAll("\\", "/") : path;
// The key of a project folder as gcontext and the check tool make it: path.resolve of the folder, drive letter upper case.
const canonicalRoot = (path: string) => { const full = resolve(path); return windows ? full[0]!.toUpperCase() + full.slice(1) : full; };

const nodes = (process.env.GCONTEXT_PACKAGE_NODES ?? process.execPath).split(",").filter(Boolean);
for (const node of nodes) {
  const nodeVersion = execFileSync(node, ["--version"], { encoding: "utf8" }).trim();
  const tag = `Node ${nodeVersion}`;
  const base = join(run, nodeVersion);
  const home = join(base, "home"), project = join(base, "notes-app"), answers = join(base, "answers");
  // POSIX: a folder with only this node. Windows makes no link without rights: the folder of node.
  const nodeDir = windows ? dirname(node) : join(base, "node");
  if (!windows) { mkdirSync(nodeDir, { recursive: true }); symlinkSync(node, join(nodeDir, "node")); }
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(answers, { recursive: true });
  const port = await freePort();
  // 2. A PATH with only the prefix, this node and the system folders. No tool of the maintainer can answer.
  const env: NodeJS.ProcessEnv = {
    HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), GCONTEXT_DATA_DIR: join(base, "data"), TMPDIR: process.env.TMPDIR,
    PATH: windows ? [prefix, nodeDir, join(gitFolder, "cmd"), join(process.env.SystemRoot!, "System32"), process.env.SystemRoot!, join(process.env.SystemRoot!, "System32", "WindowsPowerShell", "v1.0")].join(delimiter)
      : `${join(prefix, "bin")}:${nodeDir}:/usr/bin:/bin`, GCONTEXT_NO_OPEN: "1", GCONTEXT_DOOR_PORT: String(port),
    CONTEXT_HEALTH_CLAUDE_BIN: fake, CONTEXT_HEALTH_FAKE_ANSWERS: answers, CONTEXT_HEALTH_FAKE_LOG: join(base, "calls.jsonl"),
    GCONTEXT_MODEL_PROVIDER: "stub", LANG: "en_US.UTF-8",
    // Windows: the home is USERPROFILE for node, and a program needs the folders of the system.
    ...(windows && { USERPROFILE: home, ...Object.fromEntries(["SystemRoot", "SystemDrive", "ComSpec", "PATHEXT", "TEMP", "TMP", "APPDATA", "LOCALAPPDATA", "WINDIR"].flatMap((k) => process.env[k] ? [[k, process.env[k]]] : [])) }),
  };
  const gc = (...args: string[]) => spawnSync(gcontextBin, args, { cwd: project, env, encoding: "utf8", timeout: 240000, shell: windows });

  const files: Record<string, string> = {
    "CLAUDE.md": "# Notes app\n\n- Tests: [docs/testing.md](docs/testing.md)\n",
    "docs/testing.md": "# Tests\n\nRun the tests with npm test.\n",
  };
  for (const [file, text] of Object.entries(files)) write(join(project, file), text);
  const gitEnv = { ...env, GIT_AUTHOR_DATE: "2026-12-01T09:00:00Z", GIT_COMMITTER_DATE: "2026-12-01T09:00:00Z" };
  for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start"]]) execFileSync("git", ["-C", project, ...args], { env: gitEnv });

  const v = gc("--version");
  check(`${tag}: gcontext --version is ${version}`, v.status === 0 && v.stdout.trim().endsWith(version), v.stdout + v.stderr);

  // 3. basic setup
  const basic = gc("setup", "--basic");
  const said = basic.stdout + basic.stderr;
  check(`${tag}: setup --basic ends with 0 and says the check, the status line and /gcontext`, basic.status === 0
    && /check after each session is installed/.test(said) && /status line shows/.test(said) && /\/gcontext/.test(said), said.slice(0, 600));
  const settings = existsSync(join(home, ".claude", "settings.json")) ? JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8")) : {};
  const hookOf = (event: string) => (settings.hooks?.[event] ?? []).flatMap((g: { hooks?: { command?: string }[] }) => g.hooks ?? []).some((h: { command?: string }) => h.command?.includes(windows ? ` local-event claude ${event}` : `'local-event' 'claude' '${event}'`));
  check(`${tag}: settings.json has the two session hooks`, hookOf("SessionStart") && hookOf("SessionEnd"), JSON.stringify(settings.hooks));
  check(`${tag}: the status line runs line.mjs of the installed package`, typeof settings.statusLine?.command === "string" && settings.statusLine.command.includes(slash(line)), JSON.stringify(settings.statusLine));

  // 4. the first report
  const reports = join(home, ".context-health");
  const key = `notes-app-${createHash("sha256").update(canonicalRoot(execFileSync("git", ["-C", project, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim())).digest("hex").slice(0, 6)}`;
  check(`${tag}: the first report is in the temporary home`, existsSync(join(reports, key, "settings.json")), existsSync(reports) ? readdirSync(reports).join(", ") : "no folder");

  // 5. the status line before any session
  const statusInput = JSON.stringify({ cwd: project, workspace: { current_dir: project } });
  const first = spawnSync(node, [line], { input: statusInput, env, encoding: "utf8", timeout: 30000 });
  check(`${tag}: the status line prints one line`, first.status === 0 && first.stdout.trim().length > 0 && !first.stdout.includes("\n\n"), first.stdout + first.stderr);

  // 6. the project screen
  const open = gc("captures");
  const address = /http:\/\/127\.0\.0\.1:\d+\/\S+/.exec(open.stdout)?.[0] ?? "";
  check(`${tag}: gcontext captures prints the address of the project screen`, open.status === 0 && !/context-health/.test(open.stdout + open.stderr) && address.includes(`/p/`),
    (open.stdout + open.stderr).slice(0, 400));
  if (address) {
    const page = await fetch(address).then((answer) => answer.status).catch((error) => String(error));
    check(`${tag}: the project screen answers`, page === 200, String(page));
  }

  // 7. a session with a correction, checked by the installed tool
  const session = "11111111-0000-0000-0000-000000000000";
  const records = [
    { type: "attachment", timestamp: "2026-12-02T10:00:00.000Z", attachment: { type: "instructions", files: [{ path: join(project, "CLAUDE.md"), content: files["CLAUDE.md"], type: "Project" }] } },
    { type: "user", timestamp: "2026-12-02T10:00:01.000Z", message: { role: "user", content: "Fix the failing order total." }, promptSource: "typed", origin: { kind: "human" } },
    { type: "assistant", timestamp: "2026-12-02T10:00:20.000Z", message: { id: "m1", role: "assistant", model: "claude-test", content: [{ type: "text", text: "Running npm test, as docs/testing.md says." }], usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "user", timestamp: "2026-12-02T10:01:00.000Z", message: { role: "user", content: "npm test is the old command, use npm run test:unit." }, promptSource: "typed", origin: { kind: "human" } },
    { type: "assistant", timestamp: "2026-12-02T10:01:20.000Z", message: { id: "m2", role: "assistant", model: "claude-test", content: [{ type: "text", text: "Running npm run test:unit." }], usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "user", timestamp: "2026-12-02T10:02:00.000Z", message: { role: "user", content: "Thanks." }, promptSource: "typed", origin: { kind: "human" } },
  ].map((record, n) => ({ isSidechain: false, userType: "external", cwd: project, sessionId: session, version: "2.1.300", gitBranch: "main", entrypoint: "cli", uuid: `s-${n}`, ...record }));
  write(join(home, ".claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-"), `${session}.jsonl`), records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  write(join(answers, `${session}.told-tells.json`), JSON.stringify({ result: { messages: [
    { id: "u2", tells: "yes", fact: "The tests run with npm run test:unit.", terms: ["npm test", "test:unit"], why: "how to test" },
    { id: "u3", tells: "no", why: "thanks" },
  ] } }));
  write(join(answers, `${session}.told-notes.json`), JSON.stringify({ result: { facts: [
    { id: "f1", notes: "different", path: "docs/testing.md", line: 3, quote: "Run the tests with npm test", why: "older way" },
  ] } }));
  // The rule check: CLAUDE.md has no rule line that this session obeyed or broke.
  write(join(answers, `${session}.rule-check.json`), JSON.stringify({ result: { rules: [] } }));
  // The intents of the session, and no duplicates between them.
  write(join(answers, `${session}.intents.json`), JSON.stringify({ result: { intents: [{ start: 1, goal: 'Fix the failing order total', corrections: [] }] } }));
  write(join(answers, 'duplicates.json'), JSON.stringify({ result: { facts: [] } }));
  // The session ends as Claude Code ends it: the SessionEnd command of settings.json runs in a shell, with the hook input
  // on stdin. The hook starts the check in the background, and the check calls the fake claude.
  const hookCommand = (event: string) => (settings.hooks?.[event] ?? []).flatMap((g: { hooks?: { command?: string }[] }) => g.hooks ?? [])
    .map((h: { command?: string }) => h.command ?? "").find((command: string) => command.includes("local-event")) ?? "";
  const transcriptPath = realpathSync(join(home, ".claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-"), `${session}.jsonl`));
  const hookEnv = { ...env };
  delete hookEnv.GCONTEXT_BACKGROUND;
  const ended = shells.map((shell) => ({ shell: shell.name, run: shell.run(hookCommand("SessionEnd"), project, hookEnv,
    JSON.stringify({ hook_event_name: "SessionEnd", cwd: project, session_id: session, transcript_path: transcriptPath, reason: "exit" })) }));
  check(`${tag}: the SessionEnd hook of settings.json runs in ${shells.map((s) => s.name).join(" and ")} and ends with 0`,
    ended.every((e) => e.run.status === 0), ended.map((e) => `${e.shell}: ${e.run.status} ${(e.run.stderr ?? "").slice(0, 300)}`).join(" | "));
  const health = join(installed, "dist", "health", "bin", "context-health.mjs");
  const queueFile = join(reports, key, "check-queue.json");
  const checkedState = () => { try { return JSON.parse(readFileSync(queueFile, "utf8")).sessions?.[session]?.state as string | undefined; } catch { return undefined; } };
  for (const until = Date.now() + 120000; Date.now() < until && !["checked", "failed"].includes(checkedState() ?? "");) await new Promise((done) => setTimeout(done, 500));
  check(`${tag}: the hook started the check, and the check marked the session checked`, checkedState() === "checked", `state ${checkedState()}`);
  const screen = spawnSync(node, [health, "screen", project], { cwd: project, env, encoding: "utf8", timeout: 120000 });
  let data: { problems?: { score?: { value?: number }; list?: { kind?: string }[] } } = {};
  try { data = JSON.parse(screen.stdout); } catch { /* checked below */ }
  const score = data.problems?.score?.value;
  check(`${tag}: the check read the session and gives a score with an Out of date problem`, typeof score === "number"
    && (data.problems?.list ?? []).some((item) => item.kind === "out-of-date"), `score ${score} ${(screen.stderr || "").slice(0, 300)}`);
  // The status line as Claude Code runs it: the command of settings.json in a shell, with its input on stdin.
  const lines = shells.map((shell) => ({ shell: shell.name, run: shell.run(settings.statusLine?.command ?? "", project, env, statusInput) }));
  check(`${tag}: the status line command of settings.json shows that score in ${shells.map((s) => s.name).join(" and ")}`,
    typeof score === "number" && lines.every((l) => l.run.status === 0 && l.run.stdout.includes(`context ${score}`) && l.run.stdout.includes("1 problem")),
    lines.map((l) => `${l.shell}: ${l.run.stdout}${l.run.stderr}`).join(" | "));
  const calls = existsSync(env.CONTEXT_HEALTH_FAKE_LOG!) ? readFileSync(env.CONTEXT_HEALTH_FAKE_LOG!, "utf8").trim().split("\n").filter(Boolean).length : 0;
  check(`${tag}: every model call went to the fake claude`, calls > 0, `${calls} fake calls`);

  // 8. gcontext show
  const show = gc("show");
  check(`${tag}: gcontext show finds show-context in the package`, !/show-context is missing/.test(show.stdout + show.stderr), (show.stdout + show.stderr).slice(0, 300));

  // 9. The helper of handbook setup starts on demand. A second project with a small handbook takes the connect mode, so
  // setup only tests the helper. The setup test passes only when a helper picks the request up.
  const second = join(base, "campaigns"), fakes = join(base, "fake-bin");
  write(join(second, "handbook", "index.md"), "# Campaigns\n\n- [rules.md](rules.md): what to keep.\n");
  write(join(second, "handbook", "rules.md"), "# Rules of the handbook campaigns\n\nAgents: the agents of the campaigns.\nPurpose: keep the decisions about campaigns.\n\n## Keep\n\n- campaign-decision: A decision about a campaign, with its reason.\n\n## Drop\n\n- one-task: How one task was done.\n");
  write(join(second, "README.md"), "# Campaigns\n");
  for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start"]]) execFileSync("git", ["-C", second, ...args], { env: gitEnv });
  for (const host of ["claude", "codex"] as const) writeProgram(fakes, host, fakeAgentSource(host, { CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR, CODEX_HOME: join(home, ".codex") }));
  writeProgram(join(base, "fake-uv"), "uv", fakeUvSource());
  const setupEnv: NodeJS.ProcessEnv = { ...env, CODEX_HOME: join(home, ".codex"), GCONTEXT_PROOF_BIN_ROOT: run,
    PATH: [join(base, "fake-uv"), fakes, env.PATH].join(delimiter) };
  const sg = (...args: string[]) => spawnSync(gcontextBin, args, { cwd: second, env: setupEnv, encoding: "utf8", timeout: 240000, shell: process.platform === "win32" });
  const offer = sg("setup"), connected = sg("setup", "yes");
  const state = join(env.GCONTEXT_DATA_DIR!, ".local");
  const workerInfo = () => { try { return JSON.parse(readFileSync(join(state, "worker.json"), "utf8")) as { pid: number; build: string }; } catch { return undefined; } };
  const alive = (pid?: number) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
  check(`${tag}: handbook setup connects the project and both helper tests pass`, connected.status === 0 && /Test with Claude Code: passed/.test(connected.stdout) && /handbook is ready|connected/i.test(connected.stdout),
    (offer.stdout + offer.stderr).slice(0, 300) + " || " + (connected.stdout + connected.stderr).slice(0, 900) +
      ["setup-error.txt", "worker.log"].map((name) => existsSync(join(state, name)) ? ` || ${name}: ${readFileSync(join(state, name), "utf8").slice(0, 1500)}` : "").join(""));
  const helper = workerInfo();
  check(`${tag}: the helper runs on demand and wrote its process`, alive(helper?.pid), JSON.stringify(helper));
  const doorFile = (() => { try { return JSON.parse(readFileSync(join(state, "door.json"), "utf8")) as { port: number }; } catch { return undefined; } })();
  const door = doorFile ? await fetch(`http://127.0.0.1:${doorFile.port}/door`).then((r) => r.json()).catch((error) => ({ error: String(error) })) : { error: "no door.json" };
  check(`${tag}: the door of the helper answers with the package version`, door?.door === "gcontext" && String(door?.version ?? "").startsWith(version), JSON.stringify(door));
  // A session of the second project ends through the hook. The helper takes it from the queue.
  const done = "22222222-0000-0000-0000-000000000000", sentence = "Campaign launches need two approvals.";
  const at = new Date().toISOString();
  const secondChat = join(home, ".claude", "projects", realpathSync(second).replace(/[^A-Za-z0-9]/g, "-"), `${done}.jsonl`);
  write(secondChat, [
    { type: "user", timestamp: at, uuid: "c-1", cwd: second, sessionId: done, message: { role: "user", content: sentence } },
    { type: "assistant", timestamp: at, uuid: "c-2", cwd: second, sessionId: done, message: { role: "assistant", content: [{ type: "text", text: "Noted." }] } },
  ].map((r) => JSON.stringify(r)).join("\n") + "\n");
  write(join(home, "sentence"), sentence);
  write(join(home, "claude-mode"), "drop");
  const secondSettings = JSON.parse(readFileSync(join(home, ".claude", "settings.json"), "utf8"));
  const secondHook = (secondSettings.hooks?.SessionEnd ?? []).flatMap((g: { hooks?: { command?: string }[] }) => g.hooks ?? [])
    .map((h: { command?: string }) => h.command ?? "").find((c: string) => c.includes("local-event")) ?? "";
  const fired = shells[0]!.run(secondHook, second, hookEnv, JSON.stringify({ hook_event_name: "SessionEnd", cwd: second, session_id: done, transcript_path: realpathSync(secondChat) }));
  const queueEntry = () => {
    try {
      const projects = join(state, "projects");
      for (const k of readdirSync(projects)) {
        const q = join(projects, k, "queue");
        for (const f of existsSync(q) ? readdirSync(q) : []) {
          const e = JSON.parse(readFileSync(join(q, f), "utf8"));
          if (e.session === done) return e as { done?: boolean; error?: string };
        }
      }
    } catch { /* not yet */ }
    return undefined;
  };
  for (const until = Date.now() + 60000; Date.now() < until && !queueEntry()?.done;) await new Promise((r) => setTimeout(r, 300));
  check(`${tag}: the helper captures the session that the hook ended (the queue entry is done)`, fired.status === 0 && queueEntry()?.done === true,
    `hook ${fired.status} ${(fired.stderr ?? "").slice(0, 200)} | entry ${JSON.stringify(queueEntry() && { done: queueEntry()!.done, error: queueEntry()!.error, code: (queueEntry() as { code?: string }).code, attempts: (queueEntry() as { attempts?: number }).attempts })} | worker.log: ${existsSync(join(state, "worker.log")) ? readFileSync(join(state, "worker.log"), "utf8").slice(-1500) : ""}`);
  // 10. No path of a system service: no launchd job on macOS.
  check(`${tag}: no system service is installed (no LaunchAgents in the home)`, !existsSync(join(home, "Library", "LaunchAgents")));
  const removed = sg("uninstall");
  const afterSettings = existsSync(join(home, ".claude", "settings.json")) ? readFileSync(join(home, ".claude", "settings.json"), "utf8") : "";
  for (const until = Date.now() + 10000; Date.now() < until && alive(helper?.pid);) await new Promise((r) => setTimeout(r, 200));
  check(`${tag}: gcontext uninstall stops the helper and removes the hooks`, removed.status === 0 && !alive(helper?.pid) && !afterSettings.includes("local-event"),
    (removed.stdout + removed.stderr).slice(0, 300));
}

const passed = results.every((result) => result.ok);
write(join(repo, "tests", "e2e", "artifacts", "package.md"), [
  `# npm package proof: @bleak-ai/gcontext ${version}`, "",
  `Run: ${new Date().toISOString()}. Nodes: ${nodes.map((node) => execFileSync(node, ["--version"], { encoding: "utf8" }).trim()).join(", ")}. No model call: the fake claude answered.`, "",
  ...results.map((result) => `- ${result.ok ? "ok" : "FAILED"}: ${result.name}${result.ok || !result.detail ? "" : ` (${result.detail.replace(/\n/g, " ")})`}`), "",
  passed ? "Every check passed." : "Some checks failed.", "",
].join("\n"));
console.log(passed ? `\nEvery check passed (${results.length}).` : `\n${results.filter((r) => !r.ok).length} of ${results.length} checks failed.`);
await exitTempRun(passed ? 0 : 1);
