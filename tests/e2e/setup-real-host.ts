import { makeTempRun } from "./tmp-run.mjs";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import type { Project } from "../../src/local/registry.js";
import type { Receipt } from "../../src/local/capture.js";
import { messages } from "../../src/local/messages.js";

const say = messages(new URL("./setup-real-host.md", import.meta.url));
const repo = fileURLToPath(new URL("../../", import.meta.url)), cli = join(repo, "dist/cli.js");
if (!existsSync(cli)) throw Error(say("build"));
console.log(
  "This check starts a separate Mac login helper, tests both signed-in agents, captures two finished sessions, undoes their changes and stops the helper. At most 6 model calls.",
);
if (process.argv.slice(2).join(" ") !== "--approved") throw Error("This check needs --approved.");
if (process.platform !== "darwin") throw Error("This check needs macOS.");
const scratch = makeTempRun("gcontext-host-");
process.env.GCONTEXT_DATA_DIR = join(scratch, "state");
process.env.GCONTEXT_HELPER_LABEL = "ai.gcontext.capture.check";
const { hosts, installHelper, launch, gui, label } = await import("../../src/local/install.js");
const { requestTest } = await import("../../src/local/test.js");
const { record, local, nameOf, registration, json } = await import("../../src/local/registry.js");
const { startBook } = await import("../../src/cli/setup/files.js");
const { undoTarget } = await import("../../src/gateway/edit/changes.js");
const start = Date.now(), time = new Date(start).toISOString();
const project = join(homedir(), "Documents/gcontext-real-host-check", time.replaceAll(":", "-"));
const state = registration(project), name = nameOf(project);
const plist = join(homedir(), "Library/LaunchAgents", label + ".plist");
const report = [
  "# Real Mac setup check",
  "",
  "Repeat with owner approval using `npm run check:setup-real-host -- --approved`.",
  "",
  "Project: " + project,
  "Data: " + scratch,
];
if (existsSync(plist)) {
  try { launch("bootout", gui() + "/" + label); } catch { /* An earlier check may already have stopped. */ }
  renameSync(plist, join(scratch, "earlier-check.plist"));
}
report.push("Earlier plist: " + (existsSync(join(scratch, "earlier-check.plist")) ? join(scratch, "earlier-check.plist") : "none"));
try {
  mkdirSync(project, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: project });
  for (
    const [file, body] of [["README.md", "The project publishes reviewed campaigns."], [
      "research.md",
      "The team studies campaign approval.",
    ], ["design.md", "An owner reviews each release."]]
  ) {
    writeFileSync(join(project, file!), body!);
  }
  startBook(project, { docs: [], hashes: {}, large: [] });
  const p: Project = {
    project,
    name,
    phase: "active",
    since: time,
    yesAt: time,
    mode: "full",
    host: "claude",
    session: "setup",
    checks: 0,
    rounds: 0,
  };
  record(join(state, "project.json"), p);
  const handbook = join(project, "handbook");
  record(join(process.env.GCONTEXT_DATA_DIR, name, "settings.json"), {
    handbook,
    rules: join(handbook, "rules.md"),
    reader: { name: "package" },
    review: false,
    exclude: ["references/", "rules.md"],
    factIndex: "code",
    capture: "two-calls",
    grouped: true,
    since: time,
  });
  const inst = installHelper(project, undefined, cli);
  report.push("Plist: " + inst.plist, "Job variables: " + Object.keys(inst.environment ?? {}).sort().join(", "));
  console.log(say("allow"));
  const tests = await requestTest(project);
  for (const host of hosts) {
    report.push(host + " at " + inst.agents[host] + ": " + JSON.stringify(tests[host]));
    assert.equal(tests[host].code, "passed");
  }
  for (const host of hosts) {
    const id = randomUUID(), session = randomUUID();
    const text = [
      "We reviewed the campaign release process.",
      "Each release needs a named reviewer.",
      "A signed receipt records approval.",
      "Keep that receipt for twelve hours.",
      "Use the review desk to publish.",
      "The team accepted this decision.",
    ];
    const parts = text.map((text, i) => ({ text, origin: "line:" + (i + 1), kind: i % 2 ? "assistant" : "user", at: time }));
    const file = join(state, "queue", id + ".json"), result = join(state, "results", id + ".json");
    record(file, { host, id, session, parts, start: time, time, attempts: 7 });
    record(join(local(), "wake"), id);
    const deadline = Date.now() + 600000;
    while (!existsSync(result)) {
      const pending = json<{ error?: string }>(file);
      if (pending.error || Date.now() >= deadline) throw Error(pending.error || "Timed out waiting for " + host);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    const receipt = json<Receipt>(result);
    if (receipt.error) throw Error(receipt.error);
    report.push(host + " capture: " + (receipt.change ?? "nothing added") + ", tokens: " + (receipt.tokens ?? "unknown"));
    if (receipt.change) await undoTarget(name, receipt.change);
  }
  report.push("Passed.");
} catch (error) {
  report.push("Failed: " + String(error));
  throw error;
} finally {
  try {
    if (existsSync(plist)) {
      try { launch("bootout", gui() + "/" + label); }
      finally { renameSync(plist, join(scratch, "check.plist")); }
    }
  } finally {
    report.push("Check plist: " + (existsSync(join(scratch, "check.plist")) ? join(scratch, "check.plist") : "none"));
    report.push("Elapsed: " + Math.round((Date.now() - start) / 1000) + " seconds.");
    writeFileSync(join(repo, "tests/e2e/artifacts/setup-real-host.md"), report.join("\n") + "\n");
  }
}
