import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { markFailed, onTempCleanup, stopProcessGroups } from "./tmp-run.mjs";
// @ts-expect-error The shared launcher is plain Node and also runs before TypeScript.
import { sandbox } from "./setup-sandbox.mjs";
import { fakeAgentSource, fakeUvSource, writeProgram } from "./fake-agents.js";
export const repo = fileURLToPath(new URL("../../", import.meta.url));
type Options = { fail?: boolean; cwd?: string; input?: string; env?: NodeJS.ProcessEnv };
// The data folders of the fixtures: each can have a helper that runs on demand (src/local/worker-start.ts).
const dataFolders: string[] = [];
// Install state from an earlier local release for compatibility proofs.
export function legacyProject(project: string, env: NodeJS.ProcessEnv, options: { name?: string; handbook?: string; reader?: string; load?: boolean; statusLine?: boolean } = {}, resources = repo) {
  const source = 'import {initHandbook} from ' + JSON.stringify(join(repo, "src/cli/init.ts")) +
    '; await initHandbook(JSON.parse(process.argv[1]), process.argv[2]);';
  const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), "--input-type=module", "-e", source,
    JSON.stringify({ project, load: true, ...options }), resources], { cwd: project, env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}
const workerPid = (data: string) => {
  try {
    const pid = JSON.parse(readFileSync(join(data, ".local/worker.json"), "utf8")).pid;
    return Number.isSafeInteger(pid) && pid > 1 ? [pid as number] : [];
  } catch { return []; }
};
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
onTempCleanup(() => dataFolders.flatMap(workerPid));
// Stop the helper of a fixture and keep it from starting: its lock is held by this proof process, which lives. The
// proofs that drive the worker by hand (local-worker --once) use it, so no helper runs at the same time.
export function blockWorker(env: NodeJS.ProcessEnv) {
  const data = env.GCONTEXT_DATA_DIR!;
  for (const pid of workerPid(data).filter(alive)) {
    for (const signal of ["SIGTERM", "SIGKILL"] as const) {
      try { process.kill(-pid, signal); } catch { try { process.kill(pid, signal); } catch { break; } }
      for (let i = 0; i < 100 && alive(pid); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      if (!alive(pid)) break;
    }
  }
  mkdirSync(join(data, ".local/locks"), { recursive: true });
  writeFileSync(join(data, ".local/locks/worker-main"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
}
export function allowWorker(env: NodeJS.ProcessEnv) {
  const lock = join(env.GCONTEXT_DATA_DIR!, ".local/locks/worker-main");
  if (existsSync(lock)) renameSync(lock, lock + "." + Date.now() + ".released");
}
export function fixture() {
  const { root, env, bin } = sandbox() as { root: string; env: Record<string, string>; bin: string };
  dataFolders.push(env.GCONTEXT_DATA_DIR!);
  const put = (file: string, body: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  };
  const project = join(env.HOME!, "Documents", "marketing-agent");
  put(join(project, "README.md"), "# Test project\n\nDelivery requires approval from the project owner.\n");
  for (const args of [["init", "-q"], ["add", "README.md"]]) {
    assert.equal(spawnSync("git", args, { cwd: project, env }).status, 0);
  }
  env.PATH = join(root, "software") + ":" + env.PATH;
  writeProgram(join(root, "software"), "uv", fakeUvSource());
  env.GCONTEXT_PROOF_CLI = join(repo, existsSync(join(repo, "dist/cli.js")) ? "dist/cli.js" : "bin/gcontext.js");
  env.GCONTEXT_TEST_START_MS = "6000";
  const run = (args: string | string[], opts: Options = {}) => {
    const words = typeof args === "string" ? args.split(" ") : args;
    const r = spawnSync(process.execPath, [env.GCONTEXT_PROOF_CLI || join(repo, "bin/gcontext.js"), ...words], {
      cwd: opts.cwd ?? project,
      env: { ...env, ...opts.env },
      input: opts.input ?? "",
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      timeout: 90000,
    });
    if (r.error) throw r.error;
    assert.equal(r.status === 0, !opts.fail, words.join(" ") + "\n" + r.stdout + r.stderr);
    return r.stdout + r.stderr;
  };
  return { root, env, project, bin, put, run };
}
export async function proof(
  name: string,
  work: (
    scope: ReturnType<typeof fixture> & {
      output: (command: string, text: string) => void;
      check: (label: string, value: boolean) => void;
    },
  ) => unknown,
) {
  const standalone = name.startsWith("view") || name === "sessions";
  const command = standalone ? "e2e:" + name : "e2e:setup" + (name === "flow" ? "" : "-" + name);
  const rows = [
    "# Setup " + name + " proof",
    "",
    "Repeat with `" + (name === "sessions" ? "npm run " : "node tests/e2e/setup-sandbox.mjs run ") + command + "`.",
    "",
    "Temporary home, fake agent executables, the real helper started on demand, model runner set to stub.",
    "",
  ];
  try {
    const scope = fixture();
    rows.push("Fixture: " + scope.root, "");
    await work({
      ...scope,
      output: (command: string, text: string) => rows.push("", "## " + command, "", "~~~~text", text.trimEnd(), "~~~~"),
      check: (label, value) => {
        assert(value, label);
        rows.push("- Passed. " + label);
      },
    });
    rows.push("", "Result: passed.");
  } catch (e) {
    markFailed();
    rows.push("", "Result: failed. " + String(e).split("\n")[0]);
    throw e;
  } finally {
    const pids = dataFolders.flatMap(workerPid).filter(alive);
    await stopProcessGroups(pids);
    assert(!pids.some(alive), "A fixture helper is still running");
    if (pids.length) rows.push("Fixture helpers stopped: " + pids.join(", ") + ".");
    dataFolders.length = 0;
    writeFileSync(join(repo, "tests/e2e/artifacts/" + (standalone ? "" : "setup-") + name + ".md"), rows.join("\n") + "\n");
  }
}
export function agents(scope: ReturnType<typeof fixture>, absent: string[] = []) {
  const { env, bin } = scope;
  for (const host of ["claude", "codex"] as const) writeProgram(bin, host, fakeAgentSource(host, env));
  for (const host of absent) renameSync(join(bin, host), join(bin, host + "-absent"));
  env.ANTHROPIC_API_KEY = "fixture-only";
  env.CMUX_SOCKET_PATH = "fixture-only";
  if (!env.CODEX_THREAD_ID) env.CLAUDE_CODE_SESSION_ID ??= "organizer";
}

// The root guide of a setup handbook with its placeholder filled and the product line made a link, as the agent does
// when it writes the first page of product/.
export function rootGuide(book: string, sentence: string) {
  return readFileSync(join(book, "index.md"), "utf8").replace(/\{\{.*?\}\}/g, sentence)
    .replace("- product/ (no pages yet):", "- [product/](product/index.md):");
}
export function dailyProject(scope: ReturnType<typeof fixture>, active = true) {
  const { root, env, project, put, run } = scope;
  const book = join(project, "handbook");
  agents(scope);
  const requestAt = new Date().toISOString();
  const read = run("setup yes");
  assert(read.includes("Step 3 of 5"), read);
  const base = join(env.GCONTEXT_DATA_DIR!, ".local/projects"), dir = join(base, readdirSync(base)[0]!);
  const report = join(book, "references/setup-report.md");
  put(
    report,
    readFileSync(report, "utf8").replace(
      "| README.md | | | |",
      "| README.md | current | product/overview.md | Project overview. |",
    ) + "None.\n",
  );
  put(join(book, "index.md"), rootGuide(book, "Delivery"));
  put(join(book, "product/index.md"), "[Overview](overview.md): The delivery rules.");
  put(join(book, "product/overview.md"), readFileSync(join(project, "README.md"), "utf8"));
  if (active) {
    const ready = run("setup check");
    assert(ready.includes("Your handbook is ready"), ready);
  }
  // From here the proofs run the worker by hand.
  blockWorker(env);
  const p = JSON.parse(readFileSync(join(dir, "project.json"), "utf8"));
  function end(host: "claude" | "codex", session: string, text: string) {
    const at = new Date().toISOString(),
      file = host === "claude"
        ? join(env.CLAUDE_CONFIG_DIR!, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), session + ".jsonl")
        : join(env.CODEX_HOME!, "sessions", "rollout-" + session + ".jsonl");
    const rows = host === "claude"
      ? [{
        type: "user",
        uuid: session,
        cwd: project,
        sessionId: session,
        timestamp: at,
        message: { role: "user", content: text },
      }]
      : [{ type: "session_meta", payload: { id: session, cwd: project, source: "cli" } }, {
        type: "response_item",
        timestamp: at,
        payload: { role: "user", type: "message", content: [{ type: "input_text", text }] },
      }];
    put(file, rows.map((r) => JSON.stringify(r)).join("\n"));
    put(join(env.HOME!, "sentence"), text);
    for (const type of ["SessionStart", "SessionEnd", "SessionEnd"]) {
      run(["local-event", host, type], {
        input: JSON.stringify({ cwd: project, session_id: session, transcript_path: file, hook_event_name: type }),
      });
    }
    run("local-worker --once");
    const results = join(dir, "results");
    const result = existsSync(results) &&
      readdirSync(results).map((n) => JSON.parse(readFileSync(join(results, n), "utf8"))).find((r) => r.session === session);
    if (!result) throw Error("No receipt for " + session + " in " + dir);
    return result;
  }
  return { book, dir, p, end, requestAt };
}
