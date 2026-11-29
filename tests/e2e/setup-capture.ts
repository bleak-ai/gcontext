// Failures: the wrong login handles a job, keys reach a runner, a duplicate end writes twice,
// a kept fact has no source, or targeted Undo loses another capture or a later human edit.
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
  scope.run(["undo", "--change", a.change]);
  scope.check(
    "Targeted Undo preserves the later disjoint file",
    !existsSync(join(h.book, a.file)) && existsSync(join(h.book, b.file)),
  );
  scope.put(join(h.book, b.file), "A later edit.");
  scope.run(["undo", "--change", b.change], { fail: true });
  scope.check("A later edit survives refused Undo", readFileSync(join(h.book, b.file), "utf8") === "A later edit.");
});
