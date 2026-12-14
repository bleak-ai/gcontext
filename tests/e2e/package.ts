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
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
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

// Every process that runs from the temporary folder stops at the end (the door and the viewer are detached).
onTempCleanup(() => {
  const ps = spawnSync("/bin/ps", ["-ax", "-o", "pid=,command="], { encoding: "utf8" });
  return ps.stdout.split("\n").filter((line) => line.includes(run)).map((line) => Number(line.trim().split(/\s+/)[0]));
});

// 1. the tarball
const packs = join(run, "pack");
mkdirSync(packs);
execFileSync("npm", ["pack", "--pack-destination", packs, "--silent"], { cwd: repo, stdio: ["ignore", "ignore", "inherit"] });
const tarball = join(packs, `bleak-ai-gcontext-${version}.tgz`);
const listed = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" });
const need = ["dist/health/bin/context-health.mjs", "dist/health/bin/line.mjs", "dist/health/vendor/agent-trace/index.js", "dist/health/vendor/agent-trace/viewer.js", "dist/show-context/bin/show-context.mjs"];
check("The tarball carries the check tool, its vendored agent-trace and show-context", need.every((file) => listed.includes(`package/${file}`)),
  need.filter((file) => !listed.includes(`package/${file}`)).join(", "));
const privatePaths = spawnSync("sh", ["-c", `tar -xzOf '${tarball}' | grep -c '/Users/bsampera'`], { encoding: "utf8" }).stdout.trim();
check("The tarball has no path of the maintainer's Mac", privatePaths === "0", `${privatePaths} lines`);
check("The tarball has no test fixtures of the tools", !/package\/dist\/(health|show-context)\/(fixtures|test|e2e)\//.test(listed));

const prefix = join(run, "prefix");
execFileSync("npm", ["install", "-g", "--prefix", prefix, tarball, "--silent", "--no-audit", "--no-fund"], { stdio: ["ignore", "ignore", "inherit"] });
const installed = join(prefix, "lib", "node_modules", "@bleak-ai", "gcontext");
const line = join(installed, "dist", "health", "bin", "line.mjs");
const fake = join(repo, "health", "test", "fake-claude.mjs");

const nodes = (process.env.GCONTEXT_PACKAGE_NODES ?? process.execPath).split(",").filter(Boolean);
for (const node of nodes) {
  const nodeVersion = execFileSync(node, ["--version"], { encoding: "utf8" }).trim();
  const tag = `Node ${nodeVersion}`;
  const base = join(run, nodeVersion);
  const home = join(base, "home"), project = join(base, "notes-app"), answers = join(base, "answers");
  const nodeDir = join(base, "node");
  mkdirSync(nodeDir, { recursive: true });
  symlinkSync(node, join(nodeDir, "node"));
  mkdirSync(join(home, ".claude"), { recursive: true });
  mkdirSync(answers, { recursive: true });
  const port = await freePort();
  // 2. A PATH with only the prefix, this node and the system folders. No tool of the maintainer can answer.
  const env: NodeJS.ProcessEnv = {
    HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude"), GCONTEXT_DATA_DIR: join(base, "data"), TMPDIR: process.env.TMPDIR,
    PATH: `${join(prefix, "bin")}:${nodeDir}:/usr/bin:/bin`, GCONTEXT_NO_OPEN: "1", GCONTEXT_DOOR_PORT: String(port),
    CONTEXT_HEALTH_CLAUDE_BIN: fake, CONTEXT_HEALTH_FAKE_ANSWERS: answers, CONTEXT_HEALTH_FAKE_LOG: join(base, "calls.jsonl"),
    GCONTEXT_MODEL_PROVIDER: "stub", LANG: "en_US.UTF-8",
  };
  const gc = (...args: string[]) => spawnSync(join(prefix, "bin", "gcontext"), args, { cwd: project, env, encoding: "utf8", timeout: 240000 });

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
  const hookOf = (event: string) => (settings.hooks?.[event] ?? []).flatMap((g: { hooks?: { command?: string }[] }) => g.hooks ?? []).some((h: { command?: string }) => h.command?.includes(`'local-event' 'claude' '${event}'`));
  check(`${tag}: settings.json has the two session hooks`, hookOf("SessionStart") && hookOf("SessionEnd"), JSON.stringify(settings.hooks));
  check(`${tag}: the status line runs line.mjs of the installed package`, typeof settings.statusLine?.command === "string" && settings.statusLine.command.includes(line), JSON.stringify(settings.statusLine));

  // 4. the first report
  const reports = join(home, ".context-health");
  const key = `notes-app-${createHash("sha256").update(execFileSync("git", ["-C", project, "rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim()).digest("hex").slice(0, 6)}`;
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
  const health = join(installed, "dist", "health", "bin", "context-health.mjs");
  const checked = spawnSync(node, [health, "check", project, "--yes"], { cwd: project, env, encoding: "utf8", timeout: 240000 });
  const screen = spawnSync(node, [health, "screen", project], { cwd: project, env, encoding: "utf8", timeout: 120000 });
  let data: { problems?: { score?: { value?: number }; list?: { kind?: string }[] } } = {};
  try { data = JSON.parse(screen.stdout); } catch { /* checked below */ }
  const score = data.problems?.score?.value;
  check(`${tag}: the installed check reads the session and gives a score with an Out of date problem`, checked.status === 0 && typeof score === "number"
    && (data.problems?.list ?? []).some((item) => item.kind === "out-of-date"), `check ${checked.status} ${(checked.stderr || checked.stdout).slice(0, 300)} | score ${score}`);
  const after = spawnSync(node, [line], { input: statusInput, env, encoding: "utf8", timeout: 30000 });
  check(`${tag}: the status line shows that score`, after.status === 0 && typeof score === "number" && after.stdout.includes(`context ${score}`) && after.stdout.includes("1 problem"), after.stdout + after.stderr);
  const calls = existsSync(env.CONTEXT_HEALTH_FAKE_LOG!) ? readFileSync(env.CONTEXT_HEALTH_FAKE_LOG!, "utf8").trim().split("\n").filter(Boolean).length : 0;
  check(`${tag}: every model call went to the fake claude`, calls > 0, `${calls} fake calls`);

  // 8. gcontext show
  const show = gc("show");
  check(`${tag}: gcontext show finds show-context in the package`, !/show-context is missing/.test(show.stdout + show.stderr), (show.stdout + show.stderr).slice(0, 300));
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
