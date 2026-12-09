// Part "problems-view" (slice 4 of the Problems view): the view, read only, and "Not a problem". It replaces the old
// problem checks of the view and the part score-view: the Score tab is drawn no more, the score is on top of Problems.
// The data comes through the real route (`screen`), on the fixture of problems-fixture.ts with the rule answers of
// problems-score.ts (the hand count there: 13 needs in 6 sessions, score 29).
//
// The ways it can fail, written before the code. Each one is a check.
//   1. The score block misses the value, "of 100", the sentence with the count of needs and sessions, the worth of one
//      time, the bar (one green piece and one piece per problem in the colour of its kind), or the weights written out
//      with arithmetic that adds up.
//   2. The four tabs miss a kind, a count, its sentence, or the selected tab is not the first kind with a problem.
//   3. A row misses its title, why it matters, its cost in points, "Suggest a fix", "Not a problem", or the tag
//      "Not sure" shows on a row that code did not correct (or misses on one it did).
//   4. The address of a row does not open its tab and its proof; the proof misses the file, the line, the exact text,
//      how the agent had it, the user's own words as a "You" quote, or the link to the session at that message; a need
//      written nowhere does not say "Not written anywhere on <day>".
//   5. "Not a problem" through the real route does not take the problem out of the list and the score, the page does
//      not show the fold "Not a problem", or Undo (the same route) does not bring it and the score back.
//   6. The old Score tab is still reachable: /score parses to the Score tab, the score tab draws the old view, or the
//      score chip does not show the new score and open Problems. The Problems card does not count the open rows.
//   7. Check again does not say how many sessions the rule and told checks have not read, and the calls for them.
//   8. The phone layout scrolls sideways: the rules of problems.css for narrow screens are missing (the row head in two
//      columns, the actions under the text, the kinds in two columns, the proof in one column), or a fixed width.
//   9. A rendered text has an en dash or an em dash, or names a price.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { B, C, D, NOTES_B, TELLS_B, toldProject } from "./problems-fixture.js";
import type { Ctx } from "./context.js";

// The project of the Problems parts: the fixture with its told answers, and the rule answers of 3 sessions.
export function problemsProject(ctx: Ctx, name: string) {
  const p = toldProject(ctx, name);
  const answer = (file: string, value: unknown) => writeFileSync(join(ctx.answers, file), JSON.stringify(value));
  answer(`${B}.told-tells.json`, { result: TELLS_B });
  answer(`${B}.told-notes.json`, { result: NOTES_B });
  for (const id of [C, D]) answer(`${id}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "no fact" }] } });
  const told = ctx.cmd("told", p.root, "--yes");
  mkdirSync(join(p.dir, "rule-check"), { recursive: true });
  for (const [n, times] of [[1, 1], [2, 2], [3, 1]] as const) {
    const value = { sessionId: `r${n}r${n}r${n}r${n}-0000-0000-0000-000000000000`, startedAt: `2026-12-0${n + 1}T10:00:00.000Z`,
      key: "fixture", at: "2026-12-05T10:00:00.000Z", model: "sonnet", ok: true, tokens: 10, rules: [
        { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times, evidence: [{ step: "S2", quote: "python pipeline.py" }],
          why: "The agent ran python instead of uv run.", title: "Ran python instead of uv run", sharper: "Run every Python command with uv run, never python.", text: "- Run Python with uv run." },
        { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] };
    writeFileSync(join(p.dir, "rule-check", `${value.sessionId}.json`), JSON.stringify(value));
  }
  return { ...p, told };
}

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: the view, and Not a problem");
  const p = problemsProject(ctx, "told-view");
  const callsBefore = ctx.calls().length;
  const s1 = await ctx.post("screen", { project: p.key });
  const data = s1.body;
  const S = B.slice(0, 8), RULE = "rule:CLAUDE.md:3", F3 = `told:${S}:f3`, F4 = `told:${S}:f4`, F6 = `told:${S}:f6`;
  ctx.check("The told check of the fixture ran, and the route gives the problems", p.told.status === 0 && s1.status === 200 && data?.problems?.score?.value === 29,
    `${s1.status} ${data?.error ?? ""} score ${data?.problems?.score?.value}`);

  // 1. the score block
  const list = ctx.draw(data, { tab: "problems" });
  const words = ctx.text(list);
  const scoreHtml = list.match(/<section class="pb-score"[\s\S]*?<\/section>/)?.[0] ?? "";
  const scoreText = ctx.text(scoreHtml);
  const pieces = [...scoreHtml.matchAll(/<i (?:class="ok"|data-kind="([a-z-]+)") style="width:([\d.]+)%"/g)];
  ctx.check("The score block: 29 of 100, the needs in their sessions, the worth of one time", scoreText.startsWith("Your score 29 of 100")
    && scoreText.includes("Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points. A problem takes away what it cost you."), scoreText.slice(0, 220));
  ctx.check("The bar: one green piece and one piece per problem, in the colour of its kind", pieces.length === 1 + data.problems.list.length
    && pieces[0]?.[1] === undefined && pieces.slice(1).every((piece) => ["ignored", "out-of-date", "you-explained", "not-found"].includes(piece[1] ?? "")), `${pieces.length} pieces`);
  ctx.check("The weights written out, with arithmetic that adds up: 7 x 7.7 and 3 x 5.8", scoreText.includes("You stepped in 7 × 7.7 = 53.9 points")
    && scoreText.includes("It did the wrong thing 3 × 5.8 = 17.4 points") && !scoreText.includes("It took the long way"), scoreText.slice(220, 420));

  // 2. the four tabs
  const tab = (kind: string) => ctx.text(list.match(new RegExp(`<button[^>]*role="tab"[^>]*data-kind="${kind}"[\\s\\S]*?</button>`))?.[0] ?? "");
  const tabs = ["ignored", "out-of-date", "you-explained", "not-found"].map(tab);
  ctx.check("Four tabs, each with its name, its count and its sentence", JSON.stringify(tabs) === JSON.stringify([
    "Ignored 3 Your notes say it. The agent did something else.", "Out of date 1 Your notes say it, but it is no longer true.",
    "You explained 3 Your notes did not say it. You had to explain.", "Not found 1 Your notes say it. The agent searched the code instead."]), tabs.join(" | "));
  ctx.check("The first kind with a problem is selected, and the list is its panel", /<button[^>]*data-kind="ignored"[^>]*aria-selected="true"/.test(list)
    && list.includes('role="tabpanel" id="pb-list" aria-labelledby="pb-tab-ignored"'));

  // 3. the rows
  const rowOf = (html: string, id: string) => html.match(new RegExp(`<article[^>]*data-problem="${id.replace(/[.:]/g, (c) => `\\${c}`)}"[\\s\\S]*?</article>`))?.[0] ?? "";
  const rule = ctx.text(rowOf(list, RULE));
  ctx.check("A row: the title, why it matters, its points, Suggest a fix, Not a problem, and the proof toggle", rule.startsWith("Ran python instead of uv run, 4 times It did the wrong thing, in 3 sessions")
    && rule.includes("Where it is written and where it happened") && rule.includes("Not a problem") && rule.includes("−17.3 points") && rule.includes("Suggest a fix"), rule);
  const explained = ctx.draw(data, { tab: "problems", open: F6 });
  ctx.check("The tag Not sure shows only on a row that code corrected", ctx.text(rowOf(explained, F6)).includes("Not sure") && !ctx.text(rowOf(explained, F4)).includes("Not sure")
    && !rule.includes("Not sure"));

  // 4. the proof
  const opened = ctx.draw(data, { tab: "problems", open: F3 });
  ctx.rendered.push({ name: "problems-view, the list", html: list }, { name: "problems-view, an out of date row open", html: opened }, { name: "problems-view, you explained", html: explained });
  const row3 = rowOf(opened, F3), proof = ctx.text(row3);
  ctx.check("The address of a row opens its tab and its proof", /<button[^>]*data-kind="out-of-date"[^>]*aria-selected="true"/.test(opened) && row3.includes(`data-ev="${F3}"`));
  ctx.check("Where it is written: the file, the line, the exact text, and that it is no longer true", proof.includes("docs/testing.md · line 3") && proof.includes("Run the tests with npm test.")
    && proof.includes("You said this is no longer true."), proof);
  ctx.check("Where it happened: the session, the day and message, the user's own words, and the link to that message", proof.includes("Run the pipeline for Madrid.") && proof.includes("1 Dec, message 5")
    && proof.includes("You The tests run with uv run pytest now, not npm test.") && row3.includes(`/session/${B}?transcript=1&amp;message=5`), (row3.match(/href="[^"]*session[^"]*"/g) ?? []).join(" "));
  const nowhere = ctx.text(rowOf(ctx.draw(data, { tab: "problems", open: F4 }), F4));
  ctx.check("A need written nowhere says \"Not written anywhere on 1 Dec\"", nowhere.includes("Not written anywhere on 1 Dec."), nowhere.slice(0, 300));

  // 5. Not a problem, and Undo, through the real route
  const gone = await ctx.post("screen-dismiss", { project: p.key, id: F6 });
  const s2 = (await ctx.post("screen", { project: p.key })).body;
  const fold = ctx.draw(s2, { tab: "problems" });
  ctx.check("Not a problem takes the row out of the list and the score: 31 of 100, and the fold Not a problem has it", gone.status === 200 && s2?.problems?.score?.value === 31
    && !s2.problems.list.some((row: { id: string }) => row.id === F6) && s2.problems.dismissed[0]?.id === F6
    && /data-fold="not-a-problem"[\s\S]*?Not a problem[\s\S]*?>1</.test(fold), `${gone.body?.error ?? gone.status}, ${s2?.problems?.score?.value}`);
  const back = await ctx.post("screen-dismiss", { project: p.key, id: F6, undo: true });
  const s3 = (await ctx.post("screen", { project: p.key })).body;
  ctx.check("Undo brings it back: 29 of 100, and no fold", back.status === 200 && s3?.problems?.score?.value === 29 && s3.problems.list.some((row: { id: string }) => row.id === F6)
    && !ctx.draw(s3, { tab: "problems" }).includes("data-fold=\"not-a-problem\""), String(s3?.problems?.score?.value));

  // 6. the old Score tab
  const { parseRoute } = await ctx.load("/src/common.tsx");
  const route = parseRoute(`#/project/${p.key}/score?part=missing&session=abc&goal=i1`);
  const scoreTab = ctx.draw(data, { tab: "score" });
  ctx.check("/score opens Problems, with no part of the old Score tab", route.tab === "problems" && route.part === undefined && route.goal === undefined
    && scoreTab.includes('class="pb-score"') && !ctx.text(scoreTab).includes("Finds the file") && !ctx.text(scoreTab).includes("Checked by file"), JSON.stringify(route));
  const chip = list.match(/<a class="ps-score-chip"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
  const card = ctx.text(list.match(/<a class="ps-nav-card"[^>]*data-card="problems"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "");
  ctx.note(`chip: ${chip}`);
  ctx.check("The score chip shows the new score, Score 29, and opens Problems; the Problems card counts the open rows", ctx.text(chip) === "Score 29" && chip.includes(`href="#/project/${ctx.key}/problems"`)
    && chip.includes('data-level="poor"') && card === `Problems ${data.problems.list.filter((row: { status: string }) => row.status === "open").length}`, `${ctx.text(chip)} | ${card} | ${data.problems.list.filter((row: { status: string }) => row.status === "open").length}`);

  // 7. Check again
  const { checksCost } = await ctx.load("/src/screen/kit.tsx");
  const kit = readFileSync(join(ctx.repo, "viewer/src/screen/kit.tsx"), "utf8");
  ctx.check("Check again names the told check and the calls for the sessions the checks have not read", data.problems.unchecked === 3
    && checksCost(data) === "The rule check and the told check have not read 3 sessions yet: about 9 model calls for them."
    && kit.includes("one call for the intents, the rule check, and the told check.") && words.includes("Check again"), `${data.problems.unchecked}: ${checksCost(data)}`);

  // 8. the phone
  const css = readFileSync(join(ctx.repo, "viewer/src/screen/problems.css"), "utf8");
  const media = (width: number) => css.match(new RegExp(`@media \\(max-width: ${width}px\\) \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? "";
  const widths = [...css.matchAll(/(?<![-\w])(?:min-)?width:\s*(\d+)px/g)].map((match) => Number(match[1]));
  ctx.check("The phone layout: the row head in two columns with the actions under the text, the kinds in two columns, the proof in one, no fixed width",
    /\.pb-rh \{ grid-template-columns: 22px minmax\(0, 1fr\); \}/.test(media(560)) && /\.pb-ra \{ grid-column: 2;[^}]*flex-wrap: wrap/.test(media(560))
    && /\.pb-kinds \{ grid-template-columns: 1fr 1fr; \}/.test(media(720)) && /\.pb-cols \{ grid-template-columns: 1fr; \}/.test(media(640))
    && widths.every((width) => width <= 120) && !/#[0-9a-f]{3,8}\b/i.test(css), `widths ${widths.join(", ")}`);

  // 9. the words
  const all = [list, opened, explained, fold].map(ctx.text).join("\n");
  ctx.check("No en dash or em dash, no price, and no model call", !/[\u2013\u2014]/.test(all) && !/\$\s?\d|\bUSD\b|\bprice\b|\bpaid\b/i.test(all) && ctx.calls().length === callsBefore,
    `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The rendered texts of the Problems view (fixture, tab Ignored):");
  ctx.note("");
  ctx.note(`> ${scoreText}`);
  ctx.note("");
  for (const t of tabs) ctx.note(`- Tab: ${t}`);
  for (const row of data.problems.list.filter((item: { kind: string }) => item.kind === "ignored")) ctx.note(`- Row: ${ctx.text(rowOf(list, row.id))}`);
  ctx.note("");
  ctx.note("One opened row (Out of date):");
  ctx.note("");
  ctx.note(`> ${proof}`);
}
