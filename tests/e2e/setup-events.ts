import { freeRange, alive } from "./view-fixture.js";
// Failures: Stop, compaction or a second chat consumes the first. A partial rollout
// or a null path loses an end. A nearby file, tool output or a resumed turn enters
// the wrong range. A duplicate end or helper restart must not apply the change twice.
// A capture waiting for its saved chat disappears from the log, or still looks delayed after it succeeds.
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { allowWorker, blockWorker, proof, repo } from "./setup-fixture.js";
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
    run("doctor").includes("gcontext could not find the session record.") && readdirSync(queue).length === 1,
  );
  const delayed = run("log");
  const job = JSON.parse(readFileSync(join(queue, readdirSync(queue)[0]!), "utf8"));
  check("The log explains why the finished session is waiting and when it can retry",
    delayed.includes("gcontext could not find the session record.") && delayed.includes("Next try from ") &&
    !delayed.includes("No capture in"));
  // Pausing a project must preserve an earlier queued decision. A message written
  // while capture is off must stay out when this session resumes after the pause.
  run("off");
  const duringPause = message("This conversation took place with capture paused.");
  put(file, initial + "\n" + duringPause + "\n");
  run("local-worker --once");
  check("The paused project keeps its earlier capture waiting",
    run("log").includes("Capture is paused.") && !existsSync(join(results, job.id + ".json")));
  run("on");
  put(join(env.HOME!, "sentence"), one);
  await new Promise(resolve => setTimeout(resolve, 2100));
  allowWorker(env);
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
  blockWorker(env);
  const completed = JSON.parse(readFileSync(join(queue, job.id + ".json"), "utf8"));
  check(
    "A restarted helper reads the exact header ID and only user text",
    completed.done && completed.parts.length === 1 && completed.parts[0].text === one,
  );
  const after = run("log");
  check("The saved change replaces the waiting entry after recovery",
    after.includes(one) && !after.includes("Next try from ") && !after.includes("could not find the session record"));
  event("SessionStart", "shared", { source: "resume" });
  put(file, initial + "\n" + duringPause + "\n" + message(two));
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
  const otherFile = join(store, "rollout-other.jsonl");
  const otherHeader = JSON.stringify({ type: "session_meta", payload: { id: "other", cwd: project, source: "cli" } });
  put(otherFile, otherHeader + "\n{");
  event("SessionEnd", "other", { transcript_path: otherFile });
  run("off");
  const undated = JSON.parse(message("A private message written while capture was off."));
  delete undated.timestamp;
  put(otherFile, otherHeader + "\n" + JSON.stringify(undated));
  run("on");
  run("local-worker --once");
  const pending = readdirSync(queue).map(name => JSON.parse(readFileSync(join(queue, name), "utf8")))
    .find(end => end.session === "other");
  check("A late transcript with no message times stays out of capture across a pause",
    pending?.attempts === 1 && pending.code === "no-record" && !pending.parts &&
    !existsSync(join(results, pending.id + ".json")));

  // An expired login must not strand a saved session once the person signs in again.
  const signedOut = "expired-login", delayedFile = join(store, "rollout-expired-login.jsonl");
  const decision = "Record the name of the person who approved the delivery.";
  event("SessionStart", signedOut);
  put(delayedFile, JSON.stringify({ type: "session_meta", payload: { id: signedOut, cwd: project, source: "cli" } }) + "\n" + message(decision));
  put(join(env.HOME!, "sentence"), decision);
  put(join(env.HOME!, "codex-mode"), "out");
  event("SessionEnd", signedOut, { transcript_path: delayedFile });
  run("local-worker --once");
  const failedPath = readdirSync(queue).map(name => join(queue, name))
    .find(path => JSON.parse(readFileSync(path, "utf8")).session === signedOut)!;
  const failed = JSON.parse(readFileSync(failedPath, "utf8"));
  assert.equal(failed.code, "sign-in");
  put(failedPath, JSON.stringify({ ...failed, attempts: 8 }));
  const name = JSON.parse(readFileSync(join(dir, "project.json"), "utf8")).name;
  const retry = "gcontext on " + name;
  function historyFailures() {
    const source = 'import {homeView} from "./viewer/server/home.ts"; const view = await homeView({instance: process.argv[1]}); console.log(JSON.stringify(view.changes.filter(row => row.kind === "failed")));';
    const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), "--input-type=module", "-e", source, name], { cwd: repo, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as Array<{ id: string; title: string; reason: string }>;
  }
  const stopped = historyFailures().find(row => row.id === failed.id + "-failed");
  check("Handbook changes identifies the stopped session and gives both recovery commands",
    !!stopped && stopped.reason.includes("codex login") && stopped.reason.includes(retry) && run("log").includes(stopped.title));
  const blocked = run("log");
  check("The stopped login entry explains how to sign in and retry the saved session",
    blocked.includes("codex login") && blocked.includes(retry));
  run(retry.split(" ").slice(1));
  check("A signed-out agent stays stopped", JSON.parse(readFileSync(failedPath, "utf8")).attempts === 8);
  put(join(env.HOME!, "edit-line.json"), JSON.stringify({
    op: "update", file: items.find(r => r.items[0]?.quote === one).file, span: one, new_text: decision, pieces: ["decision"],
  }));
  put(join(env.HOME!, "codex-mode"), "edit-line");
  const resumed = run(retry.split(" ").slice(1));
  run("local-worker --once");
  check("Recovery clears the stopped session from Handbook changes", !historyFailures().some(row => row.id === failed.id + "-failed"));
  const saved = JSON.parse(readFileSync(join(results, failed.id + ".json"), "utf8"));
  check("After sign-in the printed command recovers the original session and its source",
    resumed.includes("Queued 1 saved session for capture.") && saved.items.some((i: { quote: string }) => i.quote === decision) &&
    !!saved.change && !run("log").includes("not signed in"));
});
