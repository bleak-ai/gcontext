// Part "problems-fix" (slice 5 of the Problems view): Apply and Undo, with the new line that the user can edit. Through
// the real route (screen-problem-apply, screen-problem-undo), on the fixture of problems-view.ts. No model call.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. Apply writes another text than the one the user typed, on another line, or changes anything else of the project.
//   2. Apply saves no version with the fix (by the title of the problem), or no version of the files from before.
//   3. After Apply the row does not wait in "Fixed, waiting to see" with "+N pending", or the score moves before a later
//      session confirms the fix.
//   4. Apply writes when the line of Now changed since the check, or takes an empty line or a line with a line break.
//   5. Undo does not give back the file as it was, or the row does not come back to open.
//   6. Undo writes over a later change of the same line, instead of refusing.
//   7. The panel misses the change with Apply change, Edit and Not a problem; Edit misses the file and its line, the line
//      it replaces, the editable new line, the hint, "Ask the AI to rewrite it" with its cost, Apply, Send as a proposal
//      or Cancel; the waiting row misses its status, its result line with Undo, or the points it gives back.
//   8. A model call is made.
//   9. A hand-written addition is written a second time or offered as a draft.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { B } from "./problems-fixture.js";
import { problemsProject } from "./problems-view.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: Apply and Undo");
  const p = problemsProject(ctx, "told-fix");
  const callsBefore = ctx.calls().length;
  const S = B.slice(0, 8), RULE = "rule:CLAUDE.md:3", F3 = `told:${S}:f3`, F4 = `told:${S}:f4`;
  const screen = async () => (await ctx.post("screen", { project: p.key })).body;
  const files = () => {
    const out: Record<string, string> = {};
    for (const name of ["CLAUDE.md", "docs/index.md", "docs/run.md", "docs/testing.md", "docs/sources.md"]) out[name] = readFileSync(join(p.root, name), "utf8");
    return out;
  };
  const changed = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).filter((name) => a[name] !== b[name]);
  const rowOf = (data: any, id: string) => data?.problems?.list?.find((row: { id: string }) => row.id === id);

  const s0 = await screen();
  const versionsBefore = s0.versions.list.length;
  // 7. the panel of the row, then Edit, as the address /problems?fix=<id> opens it
  const sideOf = (html: string) => html.match(/<aside class="kit-side-pane"[\s\S]*?<\/aside>/)?.[0] ?? "";
  const read = ctx.text(sideOf(ctx.draw(s0, { tab: "problems", open: RULE })));
  ctx.check("The panel: the change, read only, with Apply change, Edit, Not a problem, and what Apply does", read.includes("Proposed change CLAUDE.md · line 3 - - Run Python with uv run. + - Run every Python command with uv run, never python.")
    && read.includes("Apply change Edit Not a problem Apply writes this line and saves a version. You can undo it. No model call."), read.slice(read.indexOf("Proposed change"), read.indexOf("Proposed change") + 300));
  const panel = ctx.draw(s0, { tab: "problems", fix: RULE });
  const fixHtml = panel.match(/<div class="pb-fix"[\s\S]*?<\/aside>/)?.[0] ?? "";
  const fixText = ctx.text(fixHtml);
  ctx.check("Edit: the file and line, the line it replaces, the editable new line, the hint, Ask the AI with its cost, Apply, Send as a proposal, Cancel", panel.includes(`data-fix="${RULE}" data-step="edit"`)
    && fixText.includes("CLAUDE.md · line 3 - - Run Python with uv run.")
    && /<textarea class="pb-ed"[^>]*>- Run every Python command with uv run, never python\.<\/textarea>/.test(panel)
    && fixText.includes("Type in the green line to change it. What you see is exactly what gets written.")
    && fixText.includes("Ask the AI to rewrite it 1 model call (Sonnet)") && fixText.includes("Apply Send as a proposal Cancel Apply saves a new version now, and you can undo it.")
    && !panel.includes("data-edit="), fixText.slice(0, 400));
  ctx.rendered.push({ name: "problems-fix, the fix open", html: panel });

  // 1 to 3. Apply the rule fix with a line that the user edited
  const typed = "- Run every Python command with uv run, also a quick one-off script.";
  const before = files();
  const applied = await ctx.post("screen-problem-apply", { project: p.key, id: RULE, new: typed });
  const after = files();
  const lines = after["CLAUDE.md"]!.split("\n");
  ctx.check("Apply writes exactly the typed line on line 3 of CLAUDE.md, and nothing else", applied.status === 200 && lines[2] === typed
    && JSON.stringify(changed(before, after)) === JSON.stringify(["CLAUDE.md"])
    && after["CLAUDE.md"] === before["CLAUDE.md"]!.replace("- Run Python with uv run.", typed), `${applied.body?.error ?? applied.status}, ${changed(before, after).join(", ")}`);
  const s1 = await screen();
  const made = s1.versions.list.find((version: { id: string }) => version.id === applied.body?.applied?.versionId);
  const parent = s1.versions.list.find((version: { id: string }) => version.id === applied.body?.applied?.parentId);
  ctx.check("It saves the files from before as a version, and a new version with the fix by its title, in the project now", !!made && !!parent && made.parentId === parent.id
    && JSON.stringify(made.fixes) === JSON.stringify([{ id: RULE, name: "Ran python instead of uv run, 4 times" }]) && s1.versions.inHandbook === made.id
    && s1.versions.list.length === versionsBefore + 2, `${versionsBefore} to ${s1.versions.list.length} versions`);
  const waiting = rowOf(s1, RULE);
  ctx.check("The row waits in Fixed, waiting to see, with +17.3 pending, and the score stays 29", waiting?.status === "waiting" && waiting?.pending === 17.3
    && s1.problems.score.value === 29 && s1.problems.score.pending === 17.3 && s1.problems.score.waiting === 1 && waiting?.applied?.after === typed,
    `${waiting?.status}, ${waiting?.pending}, score ${s1.problems.score.value}`);
  const waitPage = ctx.draw(s1, { tab: "problems", open: RULE });
  ctx.rendered.push({ name: "problems-fix, a fix waits", html: waitPage });
  const group = ctx.text(sideOf(waitPage));
  const waitRow = ctx.text(waitPage.match(/<tr [^>]*data-status="waiting"[\s\S]*?<\/tr>/)?.[0] ?? "");
  const homeWait = ctx.text(ctx.draw(s1, { tab: "score" }));
  ctx.check("The page: the row Fixed, waiting on its filter, its panel with the typed line, the result line with Undo and the points it gives back, and Home with the fix that waits",
    waitPage.includes('data-filter="waiting"') && waitRow === "Ran python instead of uv run, 4 times Ignored CLAUDE.md 3 17.3 points Fixed, waiting"
    && group.includes(`+ ${typed}`) && /Applied on \d+ \w+\. CLAUDE\.md · line 3 changed, and saved as a new version\. Undo/.test(group)
    && group.includes("It gives back 17.3 points when a later session uses the file without the same problem.") && waitPage.includes(`data-undo="${RULE}"`)
    && homeWait.includes("Fixes waiting 1 for a later session") && homeWait.includes("1 fix waiting: +17.3 points when a later session confirms it.")
    && homeWait.includes("Fix applied: Ran python instead of uv run, 4 times, CLAUDE.md line 3"), `${waitRow} | ${group.slice(0, 300)}`);

  // 5. Undo gives the file back
  const undone = await ctx.post("screen-problem-undo", { project: p.key, id: RULE });
  const s2 = await screen();
  ctx.check("Undo gives back the file as it was, and the row is open again", undone.status === 200 && JSON.stringify(files()) === JSON.stringify(before)
    && rowOf(s2, RULE)?.status === "open" && s2.problems.score.pending === 0, undone.body?.error ?? "");

  // 4. Apply refuses a changed line, an empty line, and a line break
  const testing = join(p.root, "docs/testing.md");
  const original = readFileSync(testing, "utf8");
  writeFileSync(testing, original.replace("Run the tests with npm test.", "Run the tests with make test."));
  const moved = files();
  const refused = await ctx.post("screen-problem-apply", { project: p.key, id: F3, new: "The tests run with uv run pytest." });
  ctx.check("Apply refuses when the line of Now changed since the check, and writes nothing", refused.status !== 200 && /changed/.test(refused.body?.error ?? "")
    && JSON.stringify(files()) === JSON.stringify(moved) && rowOf(await screen(), F3)?.status === "open", refused.body?.error ?? String(refused.status));
  writeFileSync(testing, original);
  const empty = await ctx.post("screen-problem-apply", { project: p.key, id: F3, new: "  " });
  const broken = await ctx.post("screen-problem-apply", { project: p.key, id: F3, new: "one\ntwo" });
  ctx.check("Apply refuses an empty line and a line with a line break", empty.status !== 200 && broken.status !== 200 && JSON.stringify(files()) === JSON.stringify(before),
    `${empty.body?.error} | ${broken.body?.error}`);

  const fix = rowOf(s0, F3).fix;
  const manual = original.replace(fix.now, fix.new) + fix.now + "\n";
  writeFileSync(testing, manual);
  const manualFiles = files();
  const stateFile = join(p.dir, "screen-state.json");
  const stateBefore = readFileSync(stateFile, "utf8");
  const versionIds = async () => (await screen()).versions.list.map((version: { id: string }) => version.id).sort().join(",");
  const savedIds = await versionIds();
  for (const id of [F4, `told:${S}:f2`]) {
    const addition = rowOf(s0, id).fix;
    const path = join(p.root, addition.file), previous = readFileSync(path, "utf8");
    const rows = previous.trimEnd().split("\n");
    const position = addition.how === "append" ? rows.length : addition.line;
    rows.splice(position, 0, addition.new);
    const byHand = rows.join("\n") + "\n";
    writeFileSync(path, byHand);
    for (const action of ["propose", "apply"]) {
      const reply = await ctx.post(`screen-problem-${action}`, { project: p.key, id, new: addition.new });
      ctx.check(`${action} finds the existing ${addition.how} instruction without duplicating it or saving a version`,
        reply.status !== 200 && reply.body?.error?.includes(`${addition.file} at line ${position + 1}`) &&
        readFileSync(path, "utf8") === byHand && readFileSync(stateFile, "utf8") === stateBefore && await versionIds() === savedIds,
        reply.body?.error ?? String(reply.status));
    }
    writeFileSync(path, previous);
  }
  for (const action of ["apply", "propose"]) {
    const result = await ctx.post(`screen-problem-${action}`, { project: p.key, id: F3, new: fix.new });
    ctx.check(`${action} reports the manual fix at line 3 and leaves the other copy, versions and problem state alone`,
      result.status !== 200 && /already applied/i.test(result.body?.error ?? "")
      && JSON.stringify(files()) === JSON.stringify(manualFiles) && readFileSync(stateFile, "utf8") === stateBefore
      && await versionIds() === savedIds, result.body?.error ?? String(result.status));
  }
  const shifted = "# Project guide\n" + original;
  writeFileSync(testing, shifted);
  const proposed = await ctx.post("screen-problem-propose", { project: p.key, id: F3, new: fix.new });
  ctx.check("Send as a proposal finds the unique old sentence on line 4 and leaves the file alone",
    proposed.status === 200 && proposed.body?.proposed?.line === 4 && readFileSync(testing, "utf8") === shifted, proposed.body?.error ?? "");
  const relocated = await ctx.post("screen-problem-apply", { project: p.key, id: F3, new: fix.new });
  ctx.check("Apply replaces the unique old sentence on line 4",
    relocated.status === 200 && relocated.body?.applied?.line === 4 && readFileSync(testing, "utf8") === shifted.replace(fix.now, fix.new),
    relocated.body?.error ?? "");

  // 6. Undo refuses after a later change
  const added = "- We never commit the data folder, also not a sample of it.";
  const claude = join(p.root, "CLAUDE.md");
  for (const sample of [
    { name: "no final newline", start: "# Marée" },
    { name: "a final newline", start: "# Marée\n" },
    { name: "an empty file", start: "" },
    { name: "later edits above and below the fix", start: "# Tides", edited: "# Oceans", tail: "Another line.\n" },
    { name: "an older record", start: "# Tides", legacy: true },
  ]) {
    writeFileSync(claude, sample.start);
    const apply = await ctx.post("screen-problem-apply", { project: p.key, id: F4, new: added });
    const separator = sample.start.length && !sample.start.endsWith("\n") ? "\n" : "";
    const expectedApply = sample.start + separator + added + "\n";
    const appliedBytes = readFileSync(claude);
    if (sample.edited && sample.tail) {
      writeFileSync(claude, appliedBytes.toString().replace(sample.start, sample.edited) + sample.tail);
    }
    if (sample.legacy && apply.status === 200) {
      const state = JSON.parse(readFileSync(stateFile, "utf8"));
      delete state.applied.find((entry: { id: string }) => entry.id === F4).addedSeparator;
      writeFileSync(stateFile, JSON.stringify(state));
    }
    const undo = await ctx.post("screen-problem-undo", { project: p.key, id: F4 });
    const expectedUndo = sample.edited ? sample.edited + "\n" + sample.tail : sample.start + (sample.legacy ? "\n" : "");
    ctx.check(`Append and Undo preserve the expected bytes for ${sample.name}`,
      apply.status === 200 && appliedBytes.equals(Buffer.from(expectedApply))
      && undo.status === 200 && readFileSync(claude).equals(Buffer.from(expectedUndo)), apply.body?.error ?? undo.body?.error ?? "");
  }
  writeFileSync(claude, before["CLAUDE.md"]!);
  const appended = await ctx.post("screen-problem-apply", { project: p.key, id: F4, new: added });
  const withFix = readFileSync(claude, "utf8");
  ctx.check("You explained adds the typed line at the end of the start file", appended.status === 200 && withFix === `${before["CLAUDE.md"]}${added}\n`, appended.body?.error ?? "");
  writeFileSync(claude, withFix.replace(added, "- We never commit the data folder."));
  const later = readFileSync(claude, "utf8");
  const late = await ctx.post("screen-problem-undo", { project: p.key, id: F4 });
  ctx.check("Undo refuses after a later change of that line, and writes nothing", late.status !== 200 && late.body?.error === "Changed again later. Undo the newer change first."
    && readFileSync(claude, "utf8") === later && rowOf(await screen(), F4)?.status === "waiting", late.body?.error ?? String(late.status));

  ctx.check("No model call", ctx.calls().length === callsBefore, `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The project after Apply of the rule fix with the edited line (then undone):");
  ctx.note("");
  ctx.note("```diff");
  ctx.note("--- CLAUDE.md");
  ctx.note("+++ CLAUDE.md");
  ctx.note("@@ line 3 @@");
  ctx.note("-- Run Python with uv run.");
  ctx.note(`+${typed}`);
  ctx.note("```");
  ctx.note("");
  ctx.note("The versions after Apply:");
  ctx.note("");
  for (const version of s1.versions.list) ctx.note(`- ${version.name}${version.id === s1.versions.inHandbook ? " (in the project)" : ""}${version.fixes.length ? `, fixes: ${version.fixes.map((fix: { name: string }) => fix.name).join(", ")}` : ""}`);
}
