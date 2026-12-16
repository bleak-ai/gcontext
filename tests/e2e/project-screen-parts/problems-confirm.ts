// Part "problems-confirm" (slice 7 of the Problems view): a fix that waits, then later checked sessions. Decision 3 of
// the plan: one later checked session that met the fixed line, with no repeat, confirms the fix. Fake model only.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. A later rule check that judged the fixed rule obeyed does not give the points back (the row stays waiting).
//   2. A later rule check that judged it broken does not open the row again, with the new time in its count.
//   3. A later session that never met the fixed line confirms the fix (it must keep waiting).
//   4. A later session that read the fixed file, where nobody had to tell it again, does not confirm the told fix.
//   5. A later session where the user had to tell the same fact again does not bring the problem back, or shows it as
//      a second row instead of one more time of the same row.
//   6. The score does not follow the hand count below, or moves at Apply.
//   7. The page does not show the status Confirmed, the points that came back (in the panel and on Home), or "It came back".
//   8. Inserting a line above a fixed rule makes its later verdict miss the fix because only the old line number matches.
//   9. The original broken verdict leaving the newest-session window makes an applied fix vanish from every group and
//      removes its pending points from the score.
//
// The hand count. Rule project: before 29; Apply 29 (17.3 pending). A later session r4 obeys line 3 (the new text)
// and line 4: needs 6 + 2 + 7 = 15, lost 7 told x 6.67 = 46.7, the rule gives back 3 x 0.75 x 6.67 = 15: score 53.
// A later session r5 breaks line 3: needs 17, the rule 4 x 0.75 x 5.88 = 17.6, told 7 x 5.88 = 41.2: score 41.
// Told project: before 29; Apply of f3 29 (7.7 pending). G never meets docs/testing.md: 29, waiting. E reads it, no
// tell: lost 6 x 7.69 + 17.3 = 63.5: score 37. F tells the same fact again: needs 6 + 8 = 14, lost 8 x 7.14 +
// 3 x 0.75 x 7.14 = 73.2: score 27.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { B, FILES, writeSession } from "./problems-fixture.js";
import { problemsProject } from "./problems-view.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: a fix that waits, then later sessions");
  const rowOf = (data: any, id: string) => data?.problems?.list?.find((row: { id: string }) => row.id === id);
  const answer = (file: string, value: unknown) => writeFileSync(join(ctx.answers, file), JSON.stringify({ result: value }));
  const scores: string[] = [];

  // ---------- a rule fix ----------
  const r = problemsProject(ctx, "told-confirm-rule");
  const screenR = async () => (await ctx.post("screen", { project: r.key })).body;
  const RULE = "rule:CLAUDE.md:3";
  const typed = "- Run every Python command with uv run, also a quick one-off script.";
  scores.push(`Rule fix: before ${(await screenR()).problems.score.value}`);
  const applied = await ctx.post("screen-problem-apply", { project: r.key, id: RULE, new: typed });
  const r1 = await screenR();
  scores.push(`after Apply ${r1.problems.score.value} (+${r1.problems.score.pending} pending)`);
  const at = applied.body?.applied?.at as string;
  const laterRule = (n: number, verdict: "obeyed" | "broken", line = 3) => {
    const value = { sessionId: `r${n}r${n}r${n}r${n}-0000-0000-0000-000000000000`, startedAt: new Date(Date.parse(at) + n * 60000).toISOString(),
      key: "fixture", at: new Date(Date.parse(at) + n * 60000 + 1000).toISOString(), model: "sonnet", ok: true, tokens: 10, rules: [
        { file: "CLAUDE.md", line, rule: "Run every Python command with uv run", verdict, times: 1, text: typed,
          evidence: verdict === "broken" ? [{ step: "S4", quote: "python3 tool.py" }] : [], why: verdict === "broken" ? "The agent ran python3 again." : "" },
        { file: "CLAUDE.md", line: line + 1, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] };
    writeFileSync(join(r.dir, "rule-check", `${value.sessionId}.json`), JSON.stringify(value));
  };
  writeFileSync(join(r.root, "CLAUDE.md"), readFileSync(join(r.root, "CLAUDE.md"), "utf8").replace(typed, `- Keep this heading before the fixed rule.\n${typed}`));
  laterRule(4, "obeyed", 4);
  const r2 = await screenR();
  const held = rowOf(r2, RULE);
  scores.push(`after a later session that obeyed it ${r2.problems.score.value} (+${r2.problems.score.returned} back)`);
  ctx.check("A later session that judged the fixed rule obeyed gives the points back: held, score 29 to 53", applied.status === 200 && r1.problems.score.value === 29
    && held?.status === "held" && held?.held?.session?.startsWith("r4r4") && r2.problems.score.value === 53 && r2.problems.score.returned === 15 && r2.problems.score.pending === 0,
    `${held?.status}, ${r1.problems.score.value} to ${r2.problems.score.value}`);
  ctx.check("A later verdict still confirms the fixed rule after an inserted line moved it down", held?.id === RULE && held?.where?.line === 4
    && held?.applied?.line === 3 && held?.status === "held", `${held?.id}, line ${held?.where?.line}, ${held?.status}`);
  const heldPage = ctx.draw(r2, { tab: "problems", open: RULE });
  ctx.rendered.push({ name: "problems-confirm, a confirmed fix", html: heldPage });
  const heldGroup = ctx.text(heldPage.match(/<aside class="kit-side-pane"[\s\S]*?<\/aside>/)?.[0] ?? "");
  const heldRow = ctx.text(heldPage.match(/<tr [^>]*data-status="held"[\s\S]*?<\/tr>/)?.[0] ?? "");
  const heldHome = ctx.text(ctx.draw(r2, { tab: "score" }));
  ctx.check("The page: the row Confirmed on its filter, its panel with the points that came back, and Home with them", heldPage.includes('data-filter="held"') && heldRow.endsWith("Confirmed")
    && heldGroup.includes("Gave back 15 points") && /Confirmed on \d+ \w+\. A later session met the fix, and the problem did not happen again\. It gave back 15 points\./.test(heldGroup)
    && heldHome.includes("Confirmed fixes gave back +15 points") && heldHome.includes("Fix confirmed: Ran python instead of uv run"), `${heldRow} | ${heldGroup.slice(0, 400)}`);
  laterRule(5, "broken", 4);
  const r3 = await screenR();
  const back = rowOf(r3, RULE);
  scores.push(`after a later session that broke it ${r3.problems.score.value}`);
  ctx.check("A later session that breaks it opens the row again, with 4 times, and the score follows: 41", back?.status === "open" && back?.cameBack?.session?.startsWith("r5r5")
    && back?.occurrences === 4 && r3.problems.score.value === 41 && ctx.text(ctx.draw(r3, { tab: "problems", open: RULE })).includes("It came back. It happened again")
    && ctx.text(ctx.draw(r3)).includes("Came back: Ran python instead of uv run"),
    `${back?.status}, ${back?.occurrences} times, score ${r3.problems.score.value}`);

  // ---------- a told fix ----------
  const t = problemsProject(ctx, "told-confirm-told");
  const screenT = async () => (await ctx.post("screen", { project: t.key })).body;
  const F3 = `told:${B.slice(0, 8)}:f3`;
  scores.push(`Told fix: before ${(await screenT()).problems.score.value}`);
  const appliedT = await ctx.post("screen-problem-apply", { project: t.key, id: F3, new: "The tests run with uv run pytest." });
  const t1 = await screenT();
  scores.push(`after Apply ${t1.problems.score.value} (+${t1.problems.score.pending} pending)`);
  const atT = Date.parse(appliedT.body?.applied?.at);
  const when = (minutes: number, seconds = 0) => new Date(atT + minutes * 60000 + seconds * 1000).toISOString();
  const id = (c: string) => `${c.repeat(8)}-0000-0000-0000-000000000000`;
  const G = id("7"), E = id("8"), F = id("9");
  const files = { ...FILES, "docs/testing.md": "# Tests\n\nThe tests run with uv run pytest.\n" };
  const no = { messages: [{ id: "u2", tells: "no", why: "thanks" }] };
  // G: never meets docs/testing.md.
  writeSession(ctx.run + "/home", t.root, G, [{ at: when(1), user: "Deploy the docs." }, { at: when(1, 10), agent: "Done." }, { at: when(1, 30), user: "Thanks." }], files);
  answer(`${G}.told-tells.json`, no);
  const g = ctx.cmd("told", t.root, "--yes");
  const t2 = await screenT();
  scores.push(`after a later session that never met it ${t2.problems.score.value}`);
  ctx.check("A later session that never met the fixed line keeps the fix waiting", appliedT.status === 200 && g.status === 0 && t1.problems.score.value === 29 && t1.problems.score.pending === 7.7
    && rowOf(t2, F3)?.status === "waiting" && t2.problems.score.value === 29, `${appliedT.body?.error ?? ""} ${rowOf(t2, F3)?.status}, score ${t2.problems.score.value}`);
  // E: reads docs/testing.md, and nobody had to tell it again.
  writeSession(ctx.run + "/home", t.root, E, [{ at: when(2), user: "Run the tests." }, { at: when(2, 10), read: "docs/testing.md" }, { at: when(2, 20), agent: "uv run pytest passed." },
    { at: when(2, 40), user: "Thanks." }], files);
  answer(`${E}.told-tells.json`, no);
  ctx.cmd("told", t.root, "--yes");
  const t3 = await screenT();
  scores.push(`after a later session that read it with no repeat ${t3.problems.score.value}`);
  ctx.check("A later session that read the fixed file, with no repeat, confirms the told fix: score 29 to 37", rowOf(t3, F3)?.status === "held"
    && rowOf(t3, F3)?.held?.session === E && t3.problems.score.value === 37, `${rowOf(t3, F3)?.status}, score ${t3.problems.score.value}`);
  // F: the user has to tell it again.
  writeSession(ctx.run + "/home", t.root, F, [{ at: when(3), user: "Run the tests." }, { at: when(3, 10), agent: "Running npm test." },
    { at: when(3, 40), user: "No, the tests run with uv run pytest." }], files);
  answer(`${F}.told-tells.json`, { messages: [{ id: "u2", tells: "yes", fact: "The tests run with uv run pytest.", terms: ["pytest", "tests"], why: "how to test" }] });
  answer(`${F}.told-notes.json`, { facts: [{ id: "f1", notes: "nothing", why: "no line" }] });
  ctx.cmd("told", t.root, "--yes");
  const t4 = await screenT();
  const again = rowOf(t4, F3);
  scores.push(`after a later session that had to tell it again ${t4.problems.score.value}`);
  ctx.check("A later session where the user told the same fact again brings it back, as one more time of the same row: score 27", again?.status === "open"
    && again?.cameBack?.session === F && again?.occurrences === 2 && !rowOf(t4, `told:${F.slice(0, 8)}:f1`) && t4.problems.score.needs === 14 && t4.problems.score.value === 27,
    `${again?.status}, ${again?.occurrences} times, ${t4.problems.score.needs} needs, score ${t4.problems.score.value}`);
  const backPage = ctx.draw(t4, { tab: "problems", open: F3 });
  ctx.rendered.push({ name: "problems-confirm, it came back", html: backPage });
  ctx.check("The row that came back says so, and its proof shows both sessions", ctx.text(backPage).includes("It came back. It happened again")
    && ctx.text(backPage).includes("You had to tell it, in 2 sessions") && ctx.text(backPage).includes("No, the tests run with uv run pytest."));

  // ---------- an applied row leaves the score window ----------
  const w = problemsProject(ctx, "told-confirm-window");
  const screenW = async () => (await ctx.post("screen", { project: w.key })).body;
  const appliedW = await ctx.post("screen-problem-apply", { project: w.key, id: RULE, new: typed });
  const appliedAt = Date.parse(appliedW.body?.applied?.at);
  for (let n = 0; n < 10; n += 1) {
    const value = { sessionId: `w${n}w${n}w${n}w${n}-0000-0000-0000-000000000000`, startedAt: new Date(appliedAt + (n + 1) * 60000).toISOString(),
      key: "fixture", at: new Date(appliedAt + (n + 1) * 60000 + 1000).toISOString(), model: "sonnet", ok: true, tokens: 10, rules: [
        { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] };
    writeFileSync(join(w.dir, "rule-check", `${value.sessionId}.json`), JSON.stringify(value));
  }
  const w1 = await screenW();
  const outside = rowOf(w1, RULE);
  const outsidePage = ctx.text(ctx.draw(w1, { tab: "problems", open: RULE }));
  ctx.check("An applied fix stays waiting after its original row leaves the score window, with consistent pending points", appliedW.status === 200
    && outside?.status === "waiting" && outside?.outsideWindow === true && w1.problems.score.waiting === 1
    && w1.problems.score.pending === outside.points && w1.problems.score.needs === 11
    && outsidePage.includes("The original problem is outside the current score window."),
    `${outside?.status}, needs ${w1.problems.score.needs}, pending ${w1.problems.score.pending}`);

  ctx.note("");
  ctx.note("The score before the fix, after Apply, and after the later checks:");
  ctx.note("");
  for (const line of scores) ctx.note(`- ${line}`);
}
