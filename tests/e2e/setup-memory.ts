// Failures: a repeated memory note changes the book, a contradiction replaces current
// guidance, a retry duplicates the report, or Undo writes back to the private note.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { proof } from "./setup-fixture.js";
import { dailyProject } from "./setup-fixture.js";
await proof("memory", (scope) => {
  const h = dailyProject(scope);
  const old = "Delivery receipts expire after 12 hours.";
  scope.put(join(h.book, "product/retention.md"), "# Retention\n\n" + old + "\n");
  const direct = h.end("claude", "direct", old);
  scope.check(
    "A fact written directly stays in its page and appears among the reasons",
    !direct.change && direct.left.some((s: string) => s.includes("product/retention.md")),
  );
  const records = join(scope.env.CLAUDE_CONFIG_DIR!, "projects", scope.project.replace(/[^a-zA-Z0-9]/g, "-"));
  scope.put(join(records, "ownership.jsonl"), JSON.stringify({ cwd: scope.project, sessionId: "ownership" }));
  const note = join(records, "memory/retention.md"), changed = old.replace("12", "24");
  scope.put(note, changed);
  const r = h.end("codex", "memory", "Delivery receipts identify the publishing channel.");
  const report = join(h.book, "references/memory-review.md"), body = readFileSync(report, "utf8");
  scope.check(
    "The decision shows both versions and their locations",
    body.includes(old) && body.includes(changed) && body.includes("memory:retention.md") &&
      body.includes("product/retention.md"),
  );
  scope.run(["undo", "--change", r.change]);
  scope.check(
    "Undo restores the report and keeps the private note",
    !existsSync(report) && readFileSync(note, "utf8") === changed,
  );
  h.end("claude", "again", "Campaign approval requires a human reviewer.");
  scope.check("The already observed note stays consumed after Undo", !existsSync(report));
});
