// Part "problems-score" (slice 3 of the Problems view): the problems and the score (health/src/problems.mjs), as
// `context-health screen` gives them in `problems` (the old list is `oldProblems`), and the score in screen-summary.json. Pure code, no model call
// after the told check of the fixture.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. A rule broken in 3 sessions gives 3 rows, or one row with the wrong count of occurrences.
//   2. A rule break costs a full need, or a told problem costs 3/4 (decision 4: every rule break costs 3/4, every told
//      problem the full need).
//   3. The count of needs is not the rule lines judged (obeyed or broken) plus the told problems, so the score of the
//      fixture is not the hand count written below.
//   4. "Not a problem" keeps the problem in the loss or in the count.
//   5. The suggested change goes to the wrong place: Out of date does not replace its line, You explained does not go
//      to the file whose lines matched best, else to the start file.
//   6. A problem that code had to correct has no "not-sure" tag, or one that code did not touch has it.
//   7. screen-summary.json misses the new score and its method, or the old score field changes its meaning.
//   8. A number or a text has an en dash or an em dash.
//
// The hand count. Rule check, sessions r1, r2, r3: CLAUDE.md:3 broken in all 3 (1, 2 and 1 times), CLAUDE.md:4 obeyed
// in all 3: 6 judged rule lines. Told check, session B: 7 told problems (problems-fixture.ts); C and D: none.
//   needs = 6 + 7 = 13, each worth 100 / 13 = 7.69 points
//   lost  = the rule: 3 x 0.75 = 2.25 needs, the told problems: 7 x 1 = 7 needs, so 9.25 needs = 71.15 points
//   score = round(100 - 71.15) = 29
// After "Not a problem" on one told problem: needs = 12, lost = 8.25 needs = 68.75 points, score = round(31.25) = 31.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { B, C, D, NOTES_B, TELLS_B, toldProject } from "./problems-fixture.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: the list and the score");
  const p = toldProject(ctx, "told-score");
  const answer = (name: string, value: unknown) => writeFileSync(join(ctx.answers, name), JSON.stringify(value));
  answer(`${B}.told-tells.json`, { result: TELLS_B });
  answer(`${B}.told-notes.json`, { result: NOTES_B });
  for (const id of [C, D]) answer(`${id}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "no fact" }] } });
  const told = ctx.cmd("told", p.root, "--yes");
  mkdirSync(join(p.dir, "rule-check"), { recursive: true });
  const rule = (n: number, times: number) => ({ sessionId: `r${n}r${n}r${n}r${n}-0000-0000-0000-000000000000`, startedAt: `2026-12-0${n + 1}T10:00:00.000Z`,
    key: "fixture", at: "2026-12-05T10:00:00.000Z", model: "sonnet", ok: true, tokens: 10, rules: [
      { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times, evidence: [{ step: "S2", quote: "python pipeline.py" }],
        why: "The agent ran python instead of uv run.", title: "Ran python instead of uv run", sharper: "Run every Python command with uv run, never python.", text: "- Run Python with uv run." },
      { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] });
  for (const [n, times] of [[1, 1], [2, 2], [3, 1]] as const) {
    const value = rule(n, times);
    writeFileSync(join(p.dir, "rule-check", `${value.sessionId}.json`), JSON.stringify(value));
  }
  const callsBefore = ctx.calls().length;
  const s1 = ctx.cmd("screen", p.root);
  const found = s1.value?.problems;
  const list: any[] = found?.list ?? [];
  const row = (id: string) => list.find((item) => item.id === id);
  const ruleRow = row("rule:CLAUDE.md:3");
  ctx.check("The told check of the fixture ran, and `screen` gives the new problems beside the old fields", told.status === 0 && s1.status === 0 && !!found
    && Array.isArray(s1.value?.oldProblems?.open), told.value?.error ?? s1.value?.error ?? "");
  ctx.check("The rule broken in 3 sessions is one Ignored row with 3 occurrences, and the obeyed rule is no row", list.filter((item) => item.check === "rule").length === 1
    && ruleRow?.kind === "ignored" && ruleRow?.occurrences === 3 && ruleRow?.title === "Ran python instead of uv run, 4 times" && !row("rule:CLAUDE.md:4"),
    ruleRow ? `${ruleRow.title}, ${ruleRow.occurrences} occurrences` : "no row");
  ctx.check("A rule break costs 3/4 of a need (it did the wrong thing), a told problem the full need (you stepped in)",
    ruleRow?.cost === "wrong" && ruleRow?.why === "It did the wrong thing" && ruleRow?.points === 17.3
    && row(`told:${B.slice(0, 8)}:f1`)?.cost === "stepped-in" && row(`told:${B.slice(0, 8)}:f1`)?.points === 7.7 && row(`told:${B.slice(0, 8)}:f1`)?.why === "You had to tell it",
    `rule ${ruleRow?.points}, told ${row(`told:${B.slice(0, 8)}:f1`)?.points}`);
  const score = found?.score;
  ctx.check("The score equals the hand count: 13 needs in 6 sessions, 29 of 100", score?.needs === 13 && score?.sessions === 6 && score?.value === 29
    && score?.lost?.wrong === 17.3 && score?.lost?.steppedIn === 53.8 && score?.method === "problems-v1"
    && score?.sentence === "Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you.",
    `${score?.value}, ${score?.needs} needs, ${score?.sessions} sessions, lost ${JSON.stringify(score?.lost)}`);
  const kindsCount = found?.counts ?? {};
  ctx.check("The counts per kind: 3 Ignored, 1 Out of date, 3 You explained, 1 Not found", kindsCount.ignored === 3 && kindsCount["out-of-date"] === 1
    && kindsCount["you-explained"] === 3 && kindsCount["not-found"] === 1, JSON.stringify(kindsCount));
  const told3 = row(`told:${B.slice(0, 8)}:f3`), told4 = row(`told:${B.slice(0, 8)}:f4`), told7 = row(`told:${B.slice(0, 8)}:f7`);
  ctx.check("Out of date replaces its line; You explained goes to the file whose lines matched best, else to the start file",
    told3?.fix?.how === "replace" && told3?.fix?.file === "docs/testing.md" && told3?.fix?.line === 3 && told3?.fix?.now === "Run the tests with npm test."
    && told4?.fix?.how === "append" && told4?.fix?.file === "CLAUDE.md" && told7?.fix?.how === "append" && told7?.fix?.file === "docs/run.md"
    && ruleRow?.fix?.how === "replace" && ruleRow?.fix?.new === "- Run every Python command with uv run, never python.",
    `${JSON.stringify(told3?.fix)} ${JSON.stringify(told4?.fix)} ${JSON.stringify(told7?.fix)}`);
  ctx.check("Where it is written, and where it happened, with the words of the user", told4?.where?.state === "nowhere" && told3?.where?.state === "stale"
    && row(`told:${B.slice(0, 8)}:f5`)?.where?.state === "file" && row(`told:${B.slice(0, 8)}:f2`)?.where?.seen === "start load"
    && told3?.happened?.[0]?.you === "The tests run with uv run pytest now, not npm test." && told3?.need?.proof?.[0]?.who === "you");
  ctx.check("Only a problem that code corrected has the tag \"not-sure\"", JSON.stringify(row(`told:${B.slice(0, 8)}:f6`)?.tags) === JSON.stringify(["not-sure"])
    && JSON.stringify(told7?.tags) === JSON.stringify(["not-sure"]) && row(`told:${B.slice(0, 8)}:f1`)?.tags?.length === 0);
  const summary = () => JSON.parse(readFileSync(join(p.dir, "screen-summary.json"), "utf8"));
  const sum1 = summary();
  ctx.check("screen-summary.json has the new score with its method, and the old score field keeps the old score", sum1.problemScore === 29 && sum1.problemMethod === "problems-v1"
    && sum1.problemNeeds === 13 && sum1.score === (s1.value?.score?.value ?? null), JSON.stringify(sum1));

  const dismissed = ctx.cmd("dismiss", p.root, `--id=told:${B.slice(0, 8)}:f6`);
  const s2 = ctx.cmd("screen", p.root);
  const after = s2.value?.problems;
  ctx.check("\"Not a problem\" takes the problem out of the loss and of the count: 12 needs, 31 of 100", dismissed.status === 0 && after?.score?.needs === 12
    && after?.score?.value === 31 && !after?.list?.some((item: { id: string }) => item.id === `told:${B.slice(0, 8)}:f6`)
    && after?.dismissed?.[0]?.id === `told:${B.slice(0, 8)}:f6` && summary().problemScore === 31, `${after?.score?.value}, ${after?.score?.needs} needs`);
  ctx.check("No en dash or em dash in a number or a text, and no model call", !/[\u2013\u2014]/.test(JSON.stringify(found)) && !/[\u2013\u2014]/.test(JSON.stringify(after))
    && ctx.calls().length === callsBefore, `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The problem list of the fixture, before \"Not a problem\":");
  ctx.note("");
  ctx.note("| Problem | Kind | Cost | Occurrences | Points | Tags | Fix |");
  ctx.note("| --- | --- | --- | --- | --- | --- | --- |");
  for (const item of list) ctx.note(`| ${item.title} | ${item.kind} | ${item.cost} | ${item.occurrences} | ${item.points} | ${item.tags.join(", ")} | ${item.fix.how} ${item.fix.file}${item.fix.line ? `:${item.fix.line}` : ""} |`);
  ctx.note("");
  ctx.note(`The sum: ${score?.needs} needs in ${score?.sessions} sessions, each ${score?.perNeed} points. Lost: it did the wrong thing ${score?.lost?.wrong}, you stepped in ${score?.lost?.steppedIn}. Score ${score?.value}. After "Not a problem" on one told problem: ${after?.score?.needs} needs, score ${after?.score?.value}.`);
}
