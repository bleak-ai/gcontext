import { freeRange, alive } from "./view-fixture.js";
// Failures: Stop, compaction or a second chat consumes the first. A partial rollout
// or a null path loses an end. A nearby file, tool output or a resumed turn enters
// the wrong range. A duplicate end or helper restart must not apply the change twice.
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { proof, repo } from "./setup-fixture.js";
import { dailyProject } from "./setup-fixture.js";
await proof("events", async (scope) => {
  const { dir } = dailyProject(scope), { env, project, put, run, check } = scope;
  const queue = join(dir, "queue"), results = join(dir, "results"), store = join(env.CODEX_HOME!, "sessions/2026");
  const callbacks = JSON.parse(readFileSync(join(env.CODEX_HOME!, "hooks.json"), "utf8")).hooks;
  const event = (type: string, id = "shared", extra: Record<string, unknown> = {}) => {
    const r = spawnSync("/bin/sh", ["-c", callbacks[type][0].hooks[0].command], {
      cwd: project,
      env,
      input: JSON.stringify({ cwd: project, session_id: id, transcript_path: null, hook_event_name: type, ...extra }),
      encoding: "utf8",
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  event("SessionStart");
  event("SessionStart", "other");
  event("SessionStart", "shared", { source: "compact" });
  event("SessionEnd", "shared", { hook_event_name: "Stop" });
  run("local-worker --once");
  check(
    "Two open chats and compacting a turn create zero jobs",
    run("doctor").includes("Waiting for session end") && !existsSync(queue),
  );
  const foreign = join(scope.root, "clone");
  put(join(foreign, ".git/HEAD"), "fixture");
  assert.equal(event("SessionStart", "outside", { cwd: foreign }), "");
  const file = join(store, "rollout-unrelated-name.jsonl");
  const id = "shared",
    one = "A signed delivery receipt closes the campaign.",
    two = "The second campaign needs a human reviewer.";
  const header = JSON.stringify({ type: "session_meta", payload: { id, cwd: project, source: "cli" } });
  const message = (text: string) =>
    JSON.stringify({
      type: "response_item",
      timestamp: new Date().toISOString(),
      payload: { role: "user", type: "message", content: [{ type: "input_text", text }] },
    });
  const initial = [
    header,
    JSON.stringify({ type: "event_msg", payload: { type: "task_complete" } }),
    JSON.stringify({ type: "response_item", payload: { type: "function_call_output", output: "hidden tool output" } }),
    message(one),
  ].join("\n");
  put(file, initial + "\n{");
  event("SessionEnd");
  event("SessionEnd");
  run("local-worker --once");
  check(
    "A partial final line is retriable and two ends enqueue one job",
    run("doctor").includes("gcontext could not find the saved chat of this session.") && readdirSync(queue).length === 1,
  );
  put(file, initial + "\n");
  put(join(env.HOME!, "sentence"), one);
  const job = JSON.parse(readFileSync(join(queue, readdirSync(queue)[0]!), "utf8"));
  await new Promise(resolve => setTimeout(resolve, 2100));
  env.GCONTEXT_DOOR_PORT = String(await freeRange());
  const helper = spawn(process.execPath, [env.GCONTEXT_PROOF_CLI || join(repo, "bin/gcontext.js"), "local-worker"], {
    cwd: project,
    env,
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  helper.stderr.on("data", (s) => {
    stderr += s;
  });
  try {
    for (let n = 0; n < 100 && helper.exitCode === null && !existsSync(join(results, job.id + ".json")); n++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    assert(existsSync(join(results, job.id + ".json")), stderr + " " + run("doctor"));
  } finally {
    if (helper.exitCode === null && helper.signalCode === null) {
      const stopped = new Promise<void>((r) => helper.once("exit", () => r()));
      helper.kill("SIGTERM");
      await stopped;
      assert(!alive(helper.pid!));
    }
  }
  const completed = JSON.parse(readFileSync(join(queue, job.id + ".json"), "utf8"));
  check(
    "A restarted helper reads the exact header ID and only user text",
    completed.done && completed.parts.length === 1 && completed.parts[0].text === one,
  );
  event("SessionStart", "shared", { source: "resume" });
  put(file, initial + "\n" + message(two));
  put(join(env.HOME!, "sentence"), two);
  event("SessionEnd", "shared", { transcript_path: file });
  run("local-worker --once");
  const items = readdirSync(results).map((n) => JSON.parse(readFileSync(join(results, n), "utf8")));
  check(
    "A resumed session produces just one new ended range",
    items.length === 2 && items.some((r) => r.items[0]?.quote === two) && items.some((r) => r.items[0]?.quote === one),
  );
  const later = items.find((r) => r.items[0]?.quote === two);
  const input = JSON.parse(readFileSync(join(dir, "inputs", later.id + ".json"), "utf8"));
  assert.deepEqual(input.parts.map((part: any) => part.text), [two]);
  check(
    "The second open chat still has no capture",
    run("doctor").includes("other: Waiting for session end") && items.every((r) => r.session !== "other"),
  );
});
