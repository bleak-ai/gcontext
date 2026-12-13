// Failures: the wrong login handles a job, keys reach a runner, a duplicate end writes twice,
// a kept fact has no source, or targeted Undo loses another capture or a later human edit.
// A reader must be able to find the evidence for the right session from its log entry alone.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { proof } from "./setup-fixture.js";
import { dailyProject } from "./setup-fixture.js";
await proof("capture", async (scope) => {
  const h = dailyProject(scope);
  const sentence = "Campaign releases require approval from a second reviewer.";
  const a = h.end("claude", "approval", sentence);
  scope.check(
    "A daily decision that resembles the setup check stays in daily history",
    !a.probe && a.items.some((i: any) => i.quote === sentence),
  );
  const b = h.end("codex", "delivery", "The second campaign records the publishing channel.");
  scope.check(
    "Both signed-in runner formats produced a traceable change",
    !!a.change && !!b.change && a.host === "claude" && b.host === "codex",
  );
  const changes = join(scope.env.GCONTEXT_DATA_DIR!, h.p.name, "changes"), before = readdirSync(changes).sort();
  const queue = join(h.dir, "queue", a.id + ".json"), end = JSON.parse(readFileSync(queue, "utf8"));
  scope.put(queue, JSON.stringify({ ...end, done: false }));
  renameSync(join(h.dir, "results", a.id + ".json"), join(scope.root, "saved-result.json"));
  const progress = createHash("sha256").update("claude:approval").digest("hex");
  renameSync(join(h.dir, "progress", progress + ".json"), join(scope.root, "saved-progress.json"));
  scope.run("local-worker --once");
  const recovered = JSON.parse(readFileSync(join(h.dir, "results", a.id + ".json"), "utf8"));
  scope.check(
    "Restart after apply recovers the same evidence without a second change",
    recovered.change === a.change && recovered.sentence === a.sentence &&
      JSON.stringify(before) === JSON.stringify(readdirSync(changes).sort()),
  );
  const off = scope.run(["off", h.p.name]);
  const input = JSON.stringify({ cwd: scope.project, session_id: "paused", hook_event_name: "SessionStart" });
  scope.check(
    "Named off stops capture and loading for Claude Code and Codex",
    off.includes("Claude Code and Codex") &&
      scope.run(["local-event", "claude", "SessionStart"], { input }) === "" &&
      scope.run(["local-event", "codex", "SessionStart"], { input }) === "",
  );
  const on = scope.run(["on", h.p.name]);
  scope.check("Named on resumes both agents", on.includes("Claude Code and Codex"));
  const undoCommand = `gcontext undo ${h.p.name} --change ${a.change}`;
  const detail = () => scope.run(["log", "--capture", a.capture]);
  // The comparison must come from this capture even after someone edits the file or undoes it.
  const savedDiff = (id: string) => scope.run(["log", h.p.name, "--capture", id, "--diff"]);
  const newFileDiff = savedDiff(a.id);
  scope.check("Capture detail points to a comparison of the saved handbook files",
    detail().includes(`gcontext log ${h.p.name} --capture ${a.id} --diff`) &&
    newFileDiff.includes(a.file) && newFileDiff.includes("+" + a.sentence));
  const history = scope.run(["log", "--all"]);
  for (const receipt of [a, b]) {
    const entry = history.split("\n\n").find(block => block.includes(receipt.change));
    const command = entry?.match(/^  Read the change and why with (gcontext log .+)$/m)?.[1];
    const evidence = command ? scope.run(command.split(" ").slice(1)) : "";
    scope.check(`The ${receipt.host} log entry opens its saved line, source and reason`,
      !!command && evidence.includes(receipt.file) && evidence.includes(receipt.sentence) &&
      evidence.includes(`From the session: "${receipt.items[0].quote}"`) &&
      evidence.includes(`Saved because: ${receipt.items[0].reason}`));
    if (receipt === a && command) scope.output(command, evidence);
  }
  scope.check("The log and capture detail give the command to take back the older change",
    scope.run(["log", "--all"]).includes(undoCommand) && detail().includes(undoCommand));
  const confirmation = scope.run(["undo", h.p.name, "--change", a.change]);
  scope.check(
    "Targeted Undo preserves the later disjoint file",
    !existsSync(join(h.book, a.file)) && existsSync(join(h.book, b.file)) &&
      confirmation.includes(a.change) && confirmation.includes(a.file) && !detail().includes(undoCommand),
  );
  scope.put(join(h.book, b.file), "A later edit.");
  scope.check("Comparing an undone capture still shows the file that session created", savedDiff(a.id) === newFileDiff);
  scope.run(["undo", "--change", b.change], { fail: true });
  scope.check("A later edit survives refused Undo", readFileSync(join(h.book, b.file), "utf8") === "A later edit.");
  // A retired instruction must not appear as a new rule at the next session start or in history.
  scope.put(join(scope.env.HOME!, "claude-mode"), "edit-line");
  let span = "A later edit.";
  let updatedId = "";
  let updateDiff = "";
  for (const [action, source, replacement] of [
    ["replaced", "Record the release date.", "Record the release date."],
    ["removed", "Stop recording the release date.", ""],
  ] as const) {
    scope.put(join(scope.env.HOME!, "edit-line.json"), JSON.stringify({
      op: "update", file: b.file, span, new_text: replacement, pieces: ["decision"],
    }));
    const receipt = h.end("claude", action, source);
    const next = scope.run(["local-event", "claude", "SessionStart"], {
      input: JSON.stringify({ cwd: scope.project, session_id: "read-" + action, hook_event_name: "SessionStart" }),
    });
    const summary = JSON.parse(next).systemMessage ?? "";
    const logged = scope.run(["log", h.p.name, "--capture", receipt.id]);
    scope.check(`The next session and the log identify the instruction that was ${action}`,
      receipt.items.some((i: any) => i.action === action) &&
      summary.includes(action === "removed" ? "removed from " + b.file : "updated in " + b.file) &&
      summary.includes(replacement || span) && !summary.includes("Added to your handbook") &&
      logged.split("\n")[2] === (action === "removed" ? "Removed" : "Updated") &&
      logged.includes(source) && readFileSync(join(h.book, b.file), "utf8").trim() === replacement);
    scope.output("Session start after the line was " + action, summary);
    const historical = savedDiff(receipt.id);
    scope.check(`The saved comparison shows the text ${action} in ${b.file}`,
      historical.includes(b.file) && historical.includes("-" + span) &&
      (!replacement || historical.includes("+" + replacement)));
    if (action === "replaced") {
      updatedId = receipt.id;
      updateDiff = historical;
    }
    span = replacement;
  }
  scope.put(join(h.book, b.file), "The current policy is different again.\n");
  scope.check("A later removal and a human edit leave the older comparison intact",
    savedDiff(updatedId) === updateDiff && !updateDiff.includes("different again"));
  // A secret can be in a removed line even when every new line is safe to show.
  const oldCopy = join(changes, JSON.parse(readFileSync(join(h.dir, "results", updatedId + ".json"), "utf8")).change, "before", b.file);
  const oldBytes = readFileSync(oldCopy, "utf8");
  const marker = "ghp_" + "abcdefgh".repeat(4);
  scope.put(oldCopy, oldBytes + "\n" + marker);
  const hidden = savedDiff(updatedId);
  scope.check("A secret in the earlier copy hides the comparison", hidden.includes("may contain a secret") && !hidden.includes(marker));
  scope.put(oldCopy, oldBytes);
  renameSync(oldCopy, join(scope.root, "missing-before-copy.md"));
  const incomplete = savedDiff(updatedId);
  scope.check("A missing copy reports the affected file without substituting current text", incomplete.includes(b.file) &&
    incomplete.includes("could not be compared") && !incomplete.includes("different again"));
  renameSync(join(scope.root, "missing-before-copy.md"), oldCopy);
  scope.check("The saved comparison works with no Git on PATH", scope.run(["log", h.p.name, "--capture", updatedId, "--diff"],
    { env: { PATH: scope.bin } }) === updateDiff);
  scope.output("Saved comparison after a later edit", updateDiff);
  scope.check("A comparison needs a capture ID", scope.run(["log", "--diff"], { fail: true }).includes("--capture"));
});
