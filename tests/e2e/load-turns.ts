// Native CLI and hook proof. Failure cases precede code in the turn-load-status decision.
import "./on-path.js";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-load-turns-")));
const project = join(run, "project"), handbook = join(run, "handbook"), data = join(run, "data"), name = "turns";
const state = join(data, name, "load"), config = join(state, "config.json");
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, "claude-config"), NO_COLOR: "1", GCONTEXT_DATA_DIR: data };
const priorStatus = { type: "command", command: "echo previous" };
for (const dir of [join(project, ".claude"), handbook, join(data, name)]) mkdirSync(dir, { recursive: true });
writeFileSync(join(project, ".claude/settings.local.json"), JSON.stringify({ statusLine: priorStatus }));
writeFileSync(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project } }));
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
write(join(handbook, "index.md"), "# Handbook\nProject references.\n");
write(join(handbook, "notes/cache.md"), "# Cache\nKeep the cache version.\n");
write(join(handbook, "notes/billing.md"), "# Billing\nUse the billing period.\n");
write(join(handbook, "notes/api.md"), "# API\nUse the API guide.\n");
write(join(handbook, "notes/manual.md"), Array.from({ length: 10 }, (_, i) => `Procedure line ${i + 1}.`).join("\n"));
const session = "turn-proof";
const checks: string[] = [];
const snapshots: { label: string; text: string }[] = [];
const events: { input: object; stdout: string }[] = [];
const check = (label: string, value: unknown) => { if (!value) throw new Error(label); checks.push(label); };
const base = { session_id: session, cwd: project };
function command(script: string, args: string[], input?: object): string {
  const result = spawnSync(process.execPath, [join(repo, script), ...args], { env, cwd: project, input: input ? JSON.stringify(input) : undefined, encoding: "utf8", timeout: 20000 });
  if (result.status !== 0 || result.error) throw new Error(result.stderr || String(result.error));
  if (input) events.push({ input, stdout: result.stdout });
  return result.stdout.trimEnd();
}
const cli = (...args: string[]) => command("bin/gcontext.js", ["load", name, ...args]);
const hook = (kind: string, extra: object = {}) => command("bin/gcontext-load.js", ["--config", config], { ...base, hook_event_name: kind, ...extra });
const status = (extra: object = {}) => command("bin/gcontext-load.js", ["--config", config, "--status"], { ...base, ...extra });
const currentPart = (text: string) => text.split("\n  Earlier")[0]!.split("\n  Before")[0]!;
const currentStatus = (extra: object = {}) => currentPart(status(extra));
const details = () => currentPart(cli("--details", "--session", session));
const noReads = (text: string) => text.includes("no handbook reads this turn") || text.includes("This turn: no reads");
const prompt = (text: string, promptId?: string) => hook("UserPromptSubmit", { prompt: text, ...(promptId ? { prompt_id: promptId } : {}) });
const recordCount = () => readdirSync(join(state, "sessions", session)).filter(file => file.endsWith(".json"))
  .reduce((count, file) => count + JSON.parse(readFileSync(join(state, "sessions", session, file), "utf8")).records.filter((record: { kind: string }) => record.kind === "read").length, 0);
function readInput(path: string, promptId?: string, startLine = 1, count?: number): object {
  const filePath = join(handbook, path), lines = readFileSync(filePath, "utf8").replace(/\n$/, "").split("\n");
  const content = lines.slice(startLine - 1, count === undefined ? undefined : startLine - 1 + count).join("\n");
  return { ...base, hook_event_name: "PostToolUse", ...(promptId ? { prompt_id: promptId } : {}), tool_name: "Read",
    tool_input: { file_path: filePath }, tool_response: { type: "text", file: { filePath, content, startLine, numLines: content.split("\n").length, totalLines: lines.length } } };
}
const read = (path: string, promptId?: string, start = 1, count?: number) => command("bin/gcontext-load.js", ["--config", config], readInput(path, promptId, start, count));
const parallelRead = (input: object): Promise<void> => new Promise((done, reject) => {
  const child = spawn(process.execPath, [join(repo, "bin/gcontext-load.js"), "--config", config], { env, stdio: ["pipe", "pipe", "pipe"] });
  let output = ""; child.stdout.on("data", chunk => output += String(chunk));
  child.on("error", reject); child.on("close", code => { events.push({ input, stdout: output }); code === 0 ? done() : reject(new Error(output)); });
  child.stdin.end(JSON.stringify(input));
});
let failure: string | undefined;
try {
  cli("--mode", "focus");
  const installed = JSON.parse(readFileSync(join(project, ".claude/settings.local.json"), "utf8"));
  check("Focus installs a native status command with a one second refresh", installed.statusLine.command === `gcontext hook status ${name}` && installed.statusLine.refreshInterval === 1);
  const start = JSON.parse(hook("SessionStart", { source: "startup" })).hookSpecificOutput?.additionalContext ?? "";
  check("Startup gives the start text with the rules of use and waits for a native Read", start.includes("Do not write or change files in the handbook folder")
    && noReads(status()) && recordCount() === 0);
  const first = prompt("Explain cache", "first");
  check("A matching prompt leaves the display empty before a Read", noReads(status()) && recordCount() === 0);
  check("Focus sends no text or inline report at a prompt", !JSON.parse(first).hookSpecificOutput && !JSON.parse(first).systemMessage);
  read("notes/cache.md", "first");
  read("notes/manual.md", "first", 2, 3);
  snapshots.push({ label: "First turn", text: status() });
  check("Native Read adds its exact range to the current turn", status().includes("manual.md (partial)") && details().includes("notes/manual.md: read 2-4") && status().includes("cache.md"));
  prompt("Quasar nebula", "second");
  snapshots.push({ label: "Next turn with no Read", text: status() });
  check("An empty turn clears the prior turn without reloading text", noReads(status()) && !currentStatus().includes("notes/"));
  check("A stale status prompt ID cannot restore the earlier report", noReads(status({ prompt_id: "first" })));
  read("notes/manual.md", "second", 2, 3);
  check("Reading the same file in a later turn produces a new read record", status().includes("manual.md") && details().includes("notes/manual.md: read 2-4") && !currentStatus().includes("cache.md"));
  const count = recordCount();
  read("notes/manual.md", "second", 2, 3);
  check("A duplicate Read in one turn does not duplicate its range", recordCount() === count && status().split("manual.md").length === 2);
  read("notes/api.md", "first");
  check("A late read stays out of the current turn", !currentStatus().includes("api.md"));
  prompt("Explain cache", "third");
  check("Repeating a matching prompt adds no file to the display", noReads(status()));
  prompt("Explain billing", "fourth");
  read("notes/billing.md", "fourth");
  await Promise.all([parallelRead(readInput("notes/manual.md", "fourth", 1, 2)), parallelRead(readInput("notes/api.md", "fourth"))]);
  snapshots.push({ label: "Native reads in parallel", text: status() });
  check("A later turn shows only its native reads", details().includes("notes/billing.md: read 1-2")
    && details().includes("notes/manual.md: read 1-2") && details().includes("notes/api.md: read 1-2") && !currentStatus().includes("cache.md"));
  hook("PostToolUse", { prompt_id: "fourth", tool_name: "Read", tool_input: { file_path: join(handbook, "notes/cache.md") }, tool_response: { is_error: true } });
  check("A failed Read does not add a status row", !currentStatus().includes("cache.md"));
  prompt("Quasar nebula");
  read("notes/manual.md", undefined, 5, 2);
  check("A client without prompt IDs can record reads in its current turn", details().includes("notes/manual.md: read 5-6") && !currentStatus().includes("billing.md"));
  prompt("Quasar nebula");
  check("Identical prompts without IDs still start separate turns", noReads(status()));
  const saved = readdirSync(join(state, "sessions", session)).filter(file => file.endsWith(".json"))
    .map(file => JSON.parse(readFileSync(join(state, "sessions", session, file), "utf8")));
  check("Saved turn boundaries do not copy user prompt text", saved.filter(event => event.event.kind === "prompt").every(event => !("prompt" in event.event)));
  hook("PreCompact", { trigger: "manual" });
  hook("SessionStart", { source: "compact" });
  check("Compaction clears current reads without supplying text", noReads(details()) && !currentStatus().includes("notes/"));
  hook("SessionStart", { source: "resume" });
  check("Resume shows a fresh start instead of an earlier turn", noReads(status()) && !currentStatus().includes("notes/"));
  check("Another session does not inherit the turn report", status({ session_id: "other" }).includes("no handbook reads this turn"));
  const legacy = join(state, "sessions", "legacy"); mkdirSync(legacy, { recursive: true });
  writeFileSync(join(legacy, "old.json"), JSON.stringify({ session: "legacy", at: "2026-11-07T00:00:00Z", event: { kind: "start", source: "startup", changed: true }, records: [{ path: "index.md", text: "# Old", startLine: 1, endLine: 1, totalLines: 1, hash: "old", kind: "read" }] }));
  check("Old events without turn IDs remain readable", status({ session_id: "legacy" }).includes("index.md") && cli("--details", "--session", "legacy").includes("index.md: read 1-1"));
  prompt("Quasar nebula", "large");
  for (let index = 0; index < 10; index++) {
    const path = `extra/${index === 0 ? "unsafe\u001b[31m\nname" : `file-${index}`}.md`;
    write(join(handbook, path), "# Extra\n"); read(path, "large");
  }
  const bounded = status({ terminal_width: 44 });
  snapshots.push({ label: "Bounded turn report", text: bounded });
  // The prior project status command prints its own line above the reads. The limits apply to the read lines.
  const readLines = (text: string) => text.split("\n").slice(1);
  check("The prior project status command shows above the turn report", bounded.startsWith("previous\n"));
  check("The turn report limits rows and columns with a visible omitted count", readLines(bounded).length <= 10 && readLines(bounded).every(line => line.length <= 44) && /\+\d+ more files/.test(bounded));
  check("File names cannot inject terminal controls into the turn report", !bounded.includes("\u001b") && bounded.includes("unsafe?[31m?name"));
  check("Narrow terminals keep bounded output", readLines(status({ terminal_width: 2 })).every(line => line.length <= 2));
  const history = cli("--show", "--session", session);
  check("The full session tree keeps evidence from earlier turns", history.includes("notes/") && history.includes("cache.md"));
  cli("--mode", "status"); cli("--mode", "focus"); cli("--mode", "tree");
  check("Switching out of focus restores the original status command", JSON.stringify(JSON.parse(readFileSync(join(project, ".claude/settings.local.json"), "utf8")).statusLine) === JSON.stringify(priorStatus));
  cli("--mode", "focus"); cli("--off");
  check("Disabling focus restores the original status command", JSON.stringify(JSON.parse(readFileSync(join(project, ".claude/settings.local.json"), "utf8")).statusLine) === JSON.stringify(priorStatus));
} catch (error) { failure = String(error); process.exitCode = 1; }
write(join(run, "events.json"), JSON.stringify(events, null, 2));
const artifact = ["# Focus status by turn proof", "", "Run: `node --import tsx tests/e2e/load-turns.ts`.", "", "Native CLI and hook processes. No live model calls. No browser checks.", "",
  ...checks.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), "",
  ...snapshots.flatMap(({ label, text }) => [`## ${label}`, "", "```text", text, "```", ""]), `Run files: ${run}`, ""].join("\n");
write(join(repo, "tests/e2e/artifacts/load-turns.md"), artifact);
console.log(artifact);
