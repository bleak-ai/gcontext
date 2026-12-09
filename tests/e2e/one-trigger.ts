import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { withLock } from "../../src/gateway/state/lock.js";
import { fixture, dailyProject } from "./setup-fixture.js";
import { exitTempRun, markFailed } from "./tmp-run.mjs";

const repo = new URL("../../", import.meta.url).pathname;
const scope = fixture();
const health = join(scope.root, "CONTEXT_HEALTH_HOME"), tool = join(scope.root, "health-tool"), healthLog = join(scope.root, "health-calls.txt");
scope.env.CONTEXT_HEALTH_HOME = health;
scope.env.GCONTEXT_HEALTH_TOOL = tool;
for (const folder of [health, join(tool, "bin")]) mkdirSync(folder, { recursive: true });
scope.put(join(tool, "bin", "context-health.mjs"), `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(healthLog)}, process.argv.slice(2).join(" ") + "\\n");`);

const rows = [
  "# One finished-session trigger proof",
  "",
  "All model work uses the setup fixture's fake runner. Every home and data folder is inside the temporary fixture.",
  "",
];
let failed = 0;
const check = (failure: string, value: boolean, detail = "") => {
  if (!value) failed += 1;
  rows.push(`- ${value ? "pass" : "FAIL"}: ${failure}${detail ? ` (${detail})` : ""}`);
  console.log(`${value ? "ok    " : "FAILED"} ${failure}${detail ? ` (${detail})` : ""}`);
};
const put = (file: string, body: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, body); };
const keyOf = (root: string) => `${root.split("/").at(-1)}-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
const event = (type: "SessionStart" | "SessionEnd", session: string, file: string) => scope.run(["local-event", "claude", type], {
  input: JSON.stringify({ cwd: scope.project, session_id: session, transcript_path: file, hook_event_name: type }),
});
const message = (session: string, text: string, seconds: number) => JSON.stringify({
  type: "user", uuid: `${session}-${seconds}`, cwd: scope.project, sessionId: session,
  timestamp: new Date(Date.now() + seconds * 1000).toISOString(), message: { role: "user", content: text },
});

try {
  const project = dailyProject(scope), key = keyOf(scope.project), folder = join(health, key);
  put(join(folder, "settings.json"), JSON.stringify({ root: scope.project }));
  put(join(health, ".auto.json"), JSON.stringify({ [key]: { on: false } }));
  const session = "one-trigger", transcript = join(scope.env.CLAUDE_CONFIG_DIR!, "projects", scope.project.replace(/[^A-Za-z0-9]/g, "-"), session + ".jsonl");
  const first = "The release note names the owner who approved it.";
  const firstLine = message(session, first, 0);
  put(transcript, firstLine + "\n");
  put(join(scope.env.HOME!, "sentence"), first);
  event("SessionStart", session, transcript);
  event("SessionEnd", session, transcript);
  event("SessionEnd", session, transcript);

  const queue = join(project.dir, "queue"), notes = join(folder, "finished");
  check("F7: two hook ends make one capture job and one finish note", readdirSync(queue).length === 1 && readdirSync(notes).length === 1);
  const note = JSON.parse(readFileSync(join(notes, session + ".json"), "utf8"));
  const firstJob = JSON.parse(readFileSync(join(queue, readdirSync(queue)[0]!), "utf8"));
  check("F7: the finish note carries the capture join key", note.captureId === firstJob.id && note.sessionId === session);

  scope.run("local-worker --once");
  const tail = [
    "The second campaign checks the translated release note.",
    "The second campaign records its approval time.",
    "The second campaign keeps the signed receipt.",
  ];
  put(transcript, [firstLine, ...tail.map((text, index) => message(session, text, 20 + index))].join("\n") + "\n");
  const grownAt = new Date(Date.now() + 12000);
  utimesSync(transcript, grownAt, grownAt);
  put(join(scope.env.HOME!, "sentence"), tail[0]!);
  event("SessionEnd", session, transcript);
  scope.run("local-worker --once");

  const jobs = readdirSync(queue).map((name) => JSON.parse(readFileSync(join(queue, name), "utf8")));
  const inputs = readdirSync(join(project.dir, "inputs")).map((name) => JSON.parse(readFileSync(join(project.dir, "inputs", name), "utf8")));
  const tailInput = inputs.find((input) => input.parts?.some((part: { text?: string }) => part.text === tail[0]));
  check("F10: a grown ended session reopens without another SessionStart", jobs.length === 2 && jobs.every((job) => job.done === true));
  check("F11: the second capture reads only the three new messages", tailInput?.parts?.length === 3 && tailInput.parts.every((part: { text?: string }) => tail.includes(part.text ?? "")));

  const busySession = "busy-trigger", busyTranscript = join(dirname(transcript), busySession + ".jsonl");
  put(busyTranscript, message(busySession, "A busy lock must not hold the hook.", 30) + "\n");
  event("SessionStart", busySession, busyTranscript);
  put(join(health, ".auto.json"), JSON.stringify({ [key]: { on: true } }));
  const mark = join(health, ".runs", key + ".json"), lock = mark.replace(/\.json$/, ".lock");
  mkdirSync(dirname(mark), { recursive: true });
  let release!: () => void, held!: () => void;
  const holding = new Promise<void>((done) => { release = done; });
  const ready = new Promise<void>((done) => { held = done; });
  const holder = withLock(lock, async () => { held(); await holding; });
  await ready;
  const began = Date.now();
  event("SessionEnd", busySession, busyTranscript);
  const elapsed = Date.now() - began;
  release();
  await holder;
  check("F21: a busy check lock does not hold the hook for 2.5 seconds", elapsed < 2500 && !existsSync(healthLog));

  const fakeCalls = existsSync(join(scope.env.HOME!, "calls")) ? readFileSync(join(scope.env.HOME!, "calls"), "utf8").trim().split("\n").filter(Boolean).length : 0;
  rows.push("", `Fake model calls: ${fakeCalls}.`, `Health model processes: ${existsSync(healthLog) ? readFileSync(healthLog, "utf8").trim().split("\n").filter(Boolean).length : 0}.`);
} catch (error) {
  failed += 1;
  rows.push(`- FAIL: ${error instanceof Error ? error.message : String(error)}`);
  console.error(error);
}

rows.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/one-trigger.md"), rows.join("\n") + "\n");
if (failed) markFailed();
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/one-trigger.md`);
await exitTempRun(failed ? 1 : 0);
