// Part view-expected: the editor of the expected answer (viewer/src/screen/test-expected.tsx) on the page of one test,
// drawn from the fixture. The menu, the editor by hand with Save off, the agent's answer before and after, the band of
// the saved change with Undo, and the proposal of the fixture rewrite row. A state of the editor is set with
// startEditor before the draw, as the link "Edit the expected answer" of the list does.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./context.ts";

const T26 = "2cde4b4b-62ee-4859-a417-aa973a98de0d";
const T6 = "5cabbb96-6873-46b5-a7dd-c801322168f2";
const T2 = "dfeab8bb-3311-421a-a01c-5dab94ae8c13";
const T20 = "7d3f2a10-5b8e-4c21-9a44-0e6f1c2d2020";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("view-expected: the editor of the expected answer, from the fixture");
  const fixture = JSON.parse(readFileSync(join(ctx.repo, "tests/e2e/fixtures/project-screen/screen.json"), "utf8"));
  const editor = await ctx.load("/src/screen/test-expected.tsx");
  const copy = () => JSON.parse(JSON.stringify(fixture));
  const testOf = (data: any, id: string) => data.tests.list.find((test: any) => test.id === id);
  const page = (data: unknown, id: string, start?: string) => {
    editor.startEditor(id, start ?? null); // a draw on the server runs no effect, so the start of the last draw is cleared here
    const html = ctx.draw(data, { tab: "tests", open: id, full: "true" });
    ctx.rendered.push({ name: `expected ${id.slice(0, 4)} ${start ?? "page"}`, html });
    return html;
  };
  const citedTest = testOf(fixture,T2);
  const citedResult = {...citedTest.results.v2,grade:"pass",answer:"The agent explains the steps in its own words.",citations:[{path:citedTest.results.v2.citedFile,quote:"The exact file passage."}]};
  const proposed = editor.agentFlow(citedTest,citedResult);
  ctx.check("An information answer keeps its paraphrase separate from the verified quote",proposed.after.answer === citedResult.answer && proposed.after.quote === "The exact file passage." &&
    !editor.agentFlow(citedTest,{...citedResult,citations:[]}));
  const between = (html: string, from: string, to: RegExp) => { const part = html.split(from)[1] ?? ""; return part.split(to)[0] ?? ""; };
  const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;

  // The page as it opens: the Edit button in the head of Expected, the menu closed.
  const p6 = page(fixture, T6);
  const head6 = between(p6, 'class="ps-cells head"', /data-band=/);
  ctx.check("The Edit button is in the head cell of Expected, the menu closed", /data-cell="l">Expected.*data-edit-menu=/.test(head6) && !/data-cell="r">[^]*data-edit-menu=/.test(head6) && !/data-edit-menu-open/.test(p6));
  ctx.check("6: Use this as the expected answer is in the Actual source cell", /data-row="source"[^]*?data-cell="r">[^]*?data-use-agent=""/.test(p6) && ctx.text(p6).includes("Use this as the expected answer"));
  const p26 = page(fixture, T26);
  ctx.check("26 (not in the context): no Use this as the expected answer", !/data-use-agent/.test(p26));

  // The menu: three entries, each says what it does, Rewrite with AI says its model call.
  const menu6 = page(fixture, T6, "menu");
  const entries = [...menu6.matchAll(/data-edit-entry="(\w+)"/g)].map((match) => match[1]).join(",");
  ctx.check("The menu of 6 has Edit by hand, Use the agent's answer, Rewrite with AI", entries === "hand,agent,ai", entries);
  ctx.check("Each entry says what it does, Rewrite with AI says 1 model call (Sonnet)", ctx.text(menu6).includes("Edit by hand Change the answer, the points and the source")
    && ctx.text(menu6).includes("Use the agent's answer Take what the agent answered, with its file") && ctx.text(menu6).includes("Rewrite with AI 1 model call (Sonnet)"));
  const menu26 = page(fixture, T26, "menu");
  ctx.check("The menu of 26 (a conflict, no citation) offers the line of the file instead of the agent's answer", [...menu26.matchAll(/data-edit-entry="(\w+)"/g)].map((match) => match[1]).join(",") === "hand,context,ai"
    && ctx.text(menu26).includes("Take what index.md says now"));

  // The editor by hand: the Expected cells become fields, the read-only Expected bands leave, the Actual cells stay.
  const hand6 = page(fixture, T6, "hand");
  ctx.check("The head says you are editing it, with no Edit button", ctx.text(hand6).includes("Expected you are editing it") && !/data-edit-menu=/.test(hand6));
  ctx.check("The read-only bands answer, points and source leave while editing", !/data-band="answer"|data-band="points"|data-band="source"/.test(hand6)
    && [...hand6.matchAll(/data-band="([\w-]+)"/g)].map((match) => match[1]).join(",") === "edit-answer,edit-points,edit-source,edit-save,why");
  ctx.check("The fields hold the expected answer now: the answer, 4 points, the file and the exact words", /<textarea[^>]*data-edit-answer[^>]*>Copy the database first/.test(hand6)
    && count(hand6, /data-edit-point="\d"/g) === 4 && /<option value="handbook\/plans\/belief-chains\.md" selected/.test(hand6) && /data-edit-quote[^>]*>- Try the new app/.test(hand6)
    && /aria-checked="true"[^>]*data-edit-mode="file"/.test(hand6) && ctx.text(hand6).includes("Add a point"));
  ctx.check("The Actual cells stay beside the fields: the agent's answer and its file", /data-row="edit-answer"[^]*?data-cell="r">[^]*?To look at the new app/.test(hand6)
    && /data-row="edit-source"[^]*?ps-cell other" data-cell="r"[^]*?run-and-test\.md:11/.test(hand6));
  ctx.check("Save is off while the words are not checked in the file", /<button[^>]*disabled=""[^>]*data-expected-save=""[^>]*>Save the expected answer/.test(hand6)
    && ctx.text(hand6).includes("Checking the words in this file") && ctx.text(hand6).includes("The old result stays in History."));
  const words26 = page(fixture, T26, "hand");
  ctx.check("26 (your words): My words is picked, the gap note shows, Save is on", /aria-checked="true"[^>]*data-edit-mode="words"/.test(words26) && /data-edit-gap/.test(words26)
    && ctx.text(words26).includes("No file says it yet. The test becomes a gap test.") && /<button[^>]*data-expected-save=""[^>]*>Save the expected answer/.test(words26) && !/disabled=""[^>]*data-expected-save/.test(words26));
  const context26 = page(fixture, T26, "context");
  ctx.check("26: the line of the file fills the editor, on that file, and is its one point, so Save waits only for the quote check", /<option value="handbook\/index\.md" selected/.test(context26) && /data-edit-quote[^>]*>Claude \(Fable\) writes and edits/.test(context26)
    && count(context26, /data-edit-point="\d"/g) === 1 && /value="Claude \(Fable\) writes and edits/.test(context26.match(/<input[^>]*data-edit-point="0"[^>]*>/)?.[0] ?? ""), context26.match(/<input[^>]*data-edit-point="0"[^>]*>/)?.[0]);

  // The agent's answer: before and after in two cells, only the marked points, nothing saved before Save.
  const agent6 = page(fixture, T6, "agent");
  const proposal = between(agent6, 'data-row="proposal"', /data-save-row/);
  ctx.check("The agent's answer: before and after in two cells", /data-band="proposal"/.test(agent6) && ctx.text(agent6).includes("take the agent's answer as the expected answer")
    && /ps-cell old" data-cell="l"><span class="ps-cell-key">before/.test(proposal) && /data-cell="r"><span class="ps-cell-key">after/.test(proposal));
  ctx.check("After holds the agent's answer, its file and line, and the 3 marked points", count(between(proposal, 'after</span>', /<\/div>/), /<li>/g) === 3
    && ctx.text(proposal).includes("handbook/architecture/run-and-test.md:11") && ctx.text(agent6).includes("3 of 4"));
  ctx.check("Save as the expected answer, Edit it by hand and Cancel", ctx.text(agent6).includes("Save as the expected answer") && ctx.text(agent6).includes("Edit it by hand") && !/data-use-agent/.test(agent6));
  const none = copy();
  testOf(none, T2).results.v2.points = [false, false, false, false];
  const none2 = page(none, T2, "agent");
  ctx.check("With no marked point, the page says so and offers Edit by hand or Rewrite with AI", /data-none-marked/.test(none2) && ctx.text(none2).includes("found none of the expected points")
    && ctx.text(none2).includes("Edit by hand") && ctx.text(none2).includes("Rewrite with AI") && !/data-expected-save/.test(none2));

  // The saved change: the band with the day, the way and Undo, then before and now.
  ctx.check("26: the band expected answer changed with the day, the way and Undo", /data-band="changed"/.test(p26) && ctx.text(p26).includes("expected answer changed 5 Dec · edited by hand Undo")
    && /data-expected-undo="c9a1f3e2/.test(p26));
  const changed = between(p26, 'data-row="changed"', /data-band=/);
  ctx.check("26: before in a muted cell and now beside it", /ps-cell old" data-cell="l"><span class="ps-cell-key">before/.test(changed) && ctx.text(changed).includes("Opus subagents implement the build.")
    && ctx.text(changed).includes("now Implementation is done by Opus subagents") && ctx.text(changed).includes("1 point · your words") && ctx.text(changed).includes("2 points · your words"));
  const unrun = copy();
  testOf(unrun, T26).results = {};
  const unrun26 = page(unrun, T26);
  ctx.check("After a change with no run, the Actual cell says Not run on this expected answer yet with Run this test", /data-row="answer"[^]*?data-cell="r">[^]*?Not run on this expected answer yet\.[^]*?data-run-one-open/.test(unrun26), ctx.text(between(unrun26, "data-row=\"answer\"", /data-band=/)).slice(0, 300));
  const noUndo = copy();
  testOf(noUndo, T26).changes[0].canUndo = false;
  ctx.check("A change that cannot be undone draws no band", !/data-band="changed"/.test(page(noUndo, T26)));

  // Rewrite with AI: the proposal of the fixture row of 6, and the form for one sentence.
  ctx.check("6: the AI proposal of the fixture row, before and after, with the quote line", /data-band="rewrite"/.test(p6) && /data-band="ai-proposal"/.test(p6)
    && /value="Expect the steps of run-and-test\.md/.test(p6) && ctx.text(p6).includes("The quote is in handbook/architecture/run-and-test.md, line 11.")
    && /data-row="ai-proposal"[^]*?data-cell="r"><span class="ps-cell-key">after/.test(p6) && ctx.text(p6).includes("Rewrite again"));
  ctx.check("6: the rewrite says 1 model call (Sonnet), with Save as the expected answer", ctx.text(p6).includes("1 model call (Sonnet). It reads the files and looks for a quote.") && ctx.text(between(p6, 'data-band="ai-proposal"', /data-band="answer"/)).includes("Save as the expected answer"));
  const ai26 = page(fixture, T26, "ai");
  ctx.check("26: Rewrite with AI asks for one sentence, Rewrite is off while it is empty", ctx.text(ai26).includes("what is true now, in one sentence") && /<button[^>]*disabled=""[^>]*data-rewrite-go=""[^>]*>Rewrite</.test(ai26));
  const running = copy();
  running.job = { kind: "rewrite", id: T26, state: "running", at: "2026-12-05T13:00:00.000Z", error: null, traceRunId: "5c7e9a1b-3d5f-4a7c-9e1b-2d4f6a8c0601" };
  const run26 = page(running, T26);
  ctx.check("While the rewrite runs: the waiting line and Watch it live", ctx.text(run26).includes("An agent writes the answer and its points") && /data-live-show="5c7e9a1b/.test(run26) && !/data-rewrite-go/.test(run26));
  const failed = copy();
  testOf(failed, T6).rewrite = { ...testOf(failed, T6).rewrite, status: "failed", proposal: null, quoteCheck: null, reason: "The agent quoted words that no file holds." };
  const failed6 = page(failed, T6);
  ctx.check("A failed rewrite says why and saves nothing", ctx.text(failed6).includes("The agent quoted words that no file holds. Nothing changed on the test.") && !/data-band="ai-proposal"/.test(failed6));

  // The status word is the one of kit.tsx, on the head and in History.
  ctx.check("The page uses the status word of the kit", /class="ps-status-word bad ps-status" data-status="not-in-context"/.test(p26) && /ps-status-word [a-z]+ ps-tp-word/.test(p26));

  // Words: no price, no free or paid, no dash, no handbook word in a project with no handbook.
  const pages = [p6, p26, menu6, menu26, hand6, words26, context26, agent6, none2, unrun26, ai26, run26, failed6, page(fixture, T20, "menu")];
  const own = (html: string) => {
    let text = html.replace(/<[^>]+>/g, "").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&amp;/g, "&");
    for (const test of fixture.tests.list) {
      const parts = [test.question, test.expected, test.reference.answer, test.reference.quote, test.need, test.conflict?.text, test.rewrite?.sentence, test.rewrite?.proposal?.answer, test.rewrite?.proposal?.quote,
        ...test.reference.points, ...(test.rewrite?.proposal?.points ?? []), ...test.changes.flatMap((change: any) => [change.before.answer, change.after.answer]),
        ...Object.values(test.results).map((result: any) => result.answer), ...Object.values(test.results).map((result: any) => result.reason)];
      for (const part of parts) if (part) { text = text.split(String(part)).join(" "); text = text.split(String(part).replace(/`/g, "")).join(" "); }
    }
    return text.replace(/(?:[\w.-]+\/)+[\w.-]+(?::\d+)?/g, " ");
  };
  const words = pages.map(own).join("\n");
  ctx.check("No price word, no free or paid", !/\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|\bcosts?\b|\bUSD\b/i.test(words), words.match(/.{60}(\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|\bcosts?\b|\bUSD\b).{30}/i)?.[0]);
  ctx.check("No en dash or em dash", !pages.some((html) => /[–—]/.test(ctx.text(html))));
  ctx.check("No handbook word in a project with no handbook", !/\bhandbook\b/i.test(words), words.match(/.{30}\bhandbook\b.{30}/i)?.[0]);
}
