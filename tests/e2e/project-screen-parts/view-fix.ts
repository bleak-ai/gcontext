// Part view-fix: the action card of the page of one test (viewer/src/screen/test-fix.tsx), drawn from the fixture. The
// decision as two cells by case (a conflict for 26, a duplicate for 6, a fine case for 2), no fix band before a pick
// that needs a change, the diff and the draft of the fixture fix row of 26, the same test before and after, and no
// price or "about N model calls".
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./context.ts";

const T26 = "2cde4b4b-62ee-4859-a417-aa973a98de0d";
const T6 = "5cabbb96-6873-46b5-a7dd-c801322168f2";
const T2 = "dfeab8bb-3311-421a-a01c-5dab94ae8c13";
const T20 = "7d3f2a10-5b8e-4c21-9a44-0e6f1c2d2020";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("view-fix: the action card of the page of one test, from the fixture");
  const fixture = JSON.parse(readFileSync(join(ctx.repo, "tests/e2e/fixtures/project-screen/screen.json"), "utf8"));
  const page = (data: unknown, id: string) => ctx.draw(data, { tab: "tests", open: id, full: "true" });
  // A copy of the fixture with one test changed.
  const withTest = (id: string, change: (test: any) => void, more: (data: any) => void = () => {}) => {
    const data = structuredClone(fixture);
    change(data.tests.list.find((test: any) => test.id === id));
    more(data);
    return data;
  };
  // The action card alone: from its section to the History card or the end.
  const card = (html: string) => {
    const start = html.indexOf("data-action-card=");
    if (start < 0) return "";
    const end = html.indexOf("data-history=", start);
    return html.slice(start, end < 0 ? undefined : end);
  };
  const picked = (html: string) => [...html.matchAll(/aria-checked="true"[^>]*data-pick="(\w+)"/g)].map((match) => match[1]);
  const choices = (html: string) => [...html.matchAll(/role="radio" aria-checked="(?:true|false)" class="ps-cell ps-fx-choice"/g)].length;

  const cases = [
    ["complete","pass",""],["source-updated","pass",""],["update-source","pass","Update the test"],
    ["duplicate","pass","Clean the duplicate"],["missing-content","miss","Propose changes"],["hard-to-find","miss","Propose changes"],
    ["answer-missed","miss","Edit the expected answer"],["answer-missed","miss","Run again"],
    ["conflict","decision","Choose what is true"],["check-failed","unchecked","Run again"],["incomplete-test","unchecked","Edit the expected answer"]
  ] as const;
  for (const [code,grade,action] of cases) {
    for (const handbook of [null,"handbook"]) {
      const fixtureCase = withTest(T2,t => {
        t.callRange = {min:2,max:2};
        t.results.v2 = {...t.results.v2,grade,reasonCode:code,reason:"Check the tide readings.",logId:3,reference:t.reference,
          verdict:grade === "pass" ? "found" : grade === "miss" ? "missed" : "waiting",heavy:null,checkedWrong:action === "Run again",
          marks:[],citations:[],flags:{conflicts:[{point:0,opposing:{path:"guide.md",from:3,quote:"Use the old station."}}]}};
      },data => {data.handbook = handbook;});
      const html = page(fixtureCase,T2), body = card(html);
      const primary = [...body.matchAll(/<button[^>]*class="ps-btn"[^>]*>([^<]*)<\/button>/g)].map(m=>m[1]);
      const verdict = {pass:"Passed",miss:"Missed",decision:"Needs your decision",unchecked:"Could not check"}[grade];
      ctx.check(`${verdict}, ${code}: ${action || "no primary action"}`,ctx.text(html).includes(verdict) &&
        primary.join("|") === action && body.includes("Review the evidence") && (code !== "duplicate" || body.includes("Both files are fine")) &&
        (code !== "conflict" || !body.includes("data-propose=")),primary.join(", ") || "no primary action");
    }
  }

  // ---------- 26: a conflict, the owner picked What you said, and the fix row is ready ----------
  const p26 = page(fixture, T26), c26 = card(p26), t26 = ctx.text(c26);
  ctx.rendered.push({ name: "test page 26 with the action card", html: p26 });
  ctx.check("26: the card asks Which one is true now? with two cells", /data-case="conflict"/.test(c26) && t26.includes("Which one is true now?") && choices(c26) === 2);
  ctx.check("26: What you said has the words and the day, the other cell the file line", t26.includes("What you said") && t26.includes("In a session, 3 Dec")
    && t26.includes("then implement with opus subagents, fable is just for planning and reviewing") && t26.includes("What the project says") && t26.includes("handbook/index.md:16")
    && t26.includes("Claude (Fable) writes and edits the code of faithmap directly, also for big tasks."), t26.slice(0, 400));
  ctx.check("26: the saved pick is What you said", JSON.stringify(picked(c26)) === '["owner"]', JSON.stringify(picked(c26)));
  ctx.check("26: the line names test 20 and links to its page", /data-other-test="7d3f2a10/.test(c26) && t26.includes("Test 20 expects the project line.") && c26.includes(`/test/${T20}`));
  ctx.check("26: the band fix the context, with Copy a prompt and Propose changes", /data-band="fix"/.test(c26) && /data-path="prompt"/.test(c26) && /data-path="propose"/.test(c26)
    && t26.includes("Show the prompt") && t26.includes("No model call here.") && t26.includes("1 agent run (Opus)."));
  ctx.check("26: Propose changes is off while the draft is open", /<button type="button" class="ps-btn(?: ghost)?" disabled="" data-propose=""/.test(c26));
  ctx.check("26: the proposed changes show the diff of the fix row with its file and line", /data-band="proposal"/.test(c26) && /data-fix-file="handbook\/index.md"/.test(c26)
    && c26.includes('<div class="ps-diff-head">handbook/index.md:16</div>') && /class="ps-diff-rm">-- Claude \(Fable\) writes/.test(c26) && /class="ps-diff-add">\+- Claude writes the code of faithmap/.test(c26));
  ctx.check("26: the note about test 20, whose quote changed", /data-quote-gone="7d3f2a10/.test(c26) && t26.includes("Test 20 quotes a line of handbook/index.md that changed."));
  ctx.check("26: Saved as the draft, and the project did not change", /data-draft-saved="v4"/.test(c26) && /Saved as the draft\s*Fix for test 26\s*\. Your project did not change\./.test(t26), t26.match(/Saved as.{60}/)?.[0]);
  ctx.check("26: before and after has the parent and the draft, with the result now and Not run on the draft yet", /data-band="before-after"/.test(c26) && /data-before-after/.test(c26)
    && t26.includes("Version of 4 Dec") && t26.includes("in the project") && t26.includes("Fix for test 26") && t26.includes("Not run on the draft yet.")
    && /data-cmp="steps"><div class="ps-fx-cmp-k">Steps<\/div><div class="ps-cell" data-cell="before">16<\/div>/.test(c26) && /data-cmp="tokens">.*?133\.6k/.test(c26));
  ctx.check("26: Run this test on the draft (1 or 2 model calls), Discard the draft, Compare and Use this version", /data-draft-run/.test(c26) && /data-run-one="2cde4b4b/.test(c26) && t26.includes("Run this test on the draft")
    && t26.includes("1 or 2 model calls (Sonnet).") && /data-discard="f4b2c1d0/.test(c26) && /data-compare/.test(c26) && c26.includes("/versions/compare/v2/v4") && /data-use="v4"/.test(c26));

  // 26 with a result on the draft: the band says what changed, the after cells are green, and Run all tests on the draft.
  const after = withTest(T26, (test) => {
    test.results.v4 = { ...test.results.v2, status: "found", verdict: "found", citedFile: "handbook/index.md", citedLine: 16, steps: 2, tokens: 12400, seconds: 4, answer: "Opus subagents implement, and Fable only plans and reviews.", heavy: null, at: "2026-12-05T13:40:00.000Z" };
  });
  const cAfter = card(page(after, T26)), tAfter = ctx.text(cAfter);
  ctx.check("26 on the draft: the band says found on the draft, the after side is green", tAfter.includes("found on the draft") && /class="ps-cell hit" data-cell="after">2</.test(cAfter) && tAfter.includes("12.4k") && tAfter.includes("4 s"));
  ctx.check("26 on the draft: Run the other 4 tests on the draft (the ones with no result there), no Run this test", /data-run-tests="v4"/.test(cAfter) && tAfter.includes("Run the other 4 tests on the draft")
    && tAfter.includes("4 to 8 model calls (Sonnet).") && !/data-run-one=/.test(cAfter), tAfter.match(/Run the other.{60}/)?.[0]);
  // More steps on the draft with the same verdict and fewer tokens: the note of the band is not green.
  const moreSteps = card(page(withTest(T26, (test) => { test.results.v4 = { ...test.results.v2, steps: 20, tokens: 90000, at: "2026-12-05T13:40:00.000Z" }; }), T26));
  ctx.check("26 on the draft with more steps: the band says it in the warn color", /class="ps-band-note warn">20 steps instead of 16</.test(moreSteps), moreSteps.match(/ps-band-note[^<]*/)?.[0]);

  // 26 with no pick and no fix row: the question, and no fix band.
  const fresh = card(page(withTest(T26, (test) => { test.decision = null; test.fix = null; }), T26));
  ctx.check("26 before a pick: two cells, none picked, no fix band", choices(fresh) === 2 && picked(fresh).length === 0 && !/data-fix-paths|data-band="fix"|data-band="proposal"/.test(fresh));

  // 26 after a proposal that ended with no change: the finished job stays in the screen data. Propose changes is on, and
  // a click must open its confirm again. The proof has no DOM to click in, so it asks the rule that the card draws with.
  const fixCard = await ctx.load("/src/screen/test-fix.tsx");
  const doneJob = { kind: "test-fix", id: T26, state: "done", at: "2026-12-05T13:30:00.000Z", error: null, traceRunId: null };
  const empty = card(page(withTest(T26, (test) => { test.fix = { ...test.fix, status: "empty", reason: "The files already say it.", files: [], quotesGone: [] }; }, (data) => { data.job = doneJob; }), T26));
  ctx.check("26 after an empty proposal: the card says so, and Propose changes is on", /data-fix-status="empty"/.test(empty) && ctx.text(empty).includes("The agent proposed no change.")
    && /<button type="button" class="ps-btn" data-propose=""/.test(empty) && !/data-propose-running/.test(empty), empty.match(/<button[^>]*data-propose=""/)?.[0]);
  ctx.check("A second click on Propose changes opens the confirm after a finished job, and not while one runs", fixCard.proposeConfirm(true, doneJob) === true
    && fixCard.proposeConfirm(true, { ...doneJob, state: "failed" }) === true && fixCard.proposeConfirm(true, { ...doneJob, state: "running" }) === false && fixCard.proposeConfirm(false, null) === false);

  // 26 with What the project says: the line as the expected answer, and Remove this test.
  const ctxPick = card(page(withTest(T26, (test) => { test.decision = { pick: "context", at: "2026-12-05T13:20:00.000Z" }; test.fix = null; }), T26)), tCtx = ctx.text(ctxPick);
  ctx.check("26, the file is true: Use the line as the expected answer and Remove this test, no fix band", /data-context-use/.test(ctxPick) && tCtx.includes("Use the project line as the expected answer")
    && tCtx.includes("No model call. Test 20 already expects this line.") && /data-context-remove/.test(ctxPick) && tCtx.includes("Remove this test") && !/data-fix-paths/.test(ctxPick));

  const ctxDraft = card(page(withTest(T26, (test) => { test.decision = { pick: "context", at: "2026-12-05T13:20:00.000Z" }; }), T26));
  ctx.check("26, the file is true, with a draft still open: no fix band and no draft", /data-context-use/.test(ctxDraft) && !/data-fix-paths|data-band="proposal"/.test(ctxDraft));

  // ---------- 6: a duplicate ----------
  const p6 = page(fixture, T6), c6 = card(p6), t6 = ctx.text(c6);
  ctx.rendered.push({ name: "test page 6 with the action card", html: p6 });
  ctx.check("6: the card asks Is it fine that this is in two files? with two cells", /data-case="duplicate"/.test(c6) && t6.includes("Is it fine that this is in two files?") && choices(c6) === 2
    && t6.includes("Yes, both files are fine") && t6.includes("No, it is a duplicate"));
  ctx.check("6: no fix band before a pick", !/data-fix-paths|data-band="fix"/.test(c6));
  const both6 = ctx.text(card(page(withTest(T6, (test) => { test.decision = { pick: "both", at: "2026-12-05T13:20:00.000Z" }; }), T6)));
  ctx.check("6, both files are fine: Accept both files, no model call, no fix band", both6.includes("Accept both files") && both6.includes("No model call. The result becomes Found.") && !both6.includes("Propose changes"));
  const clean6 = card(page(withTest(T6, (test) => { test.decision = { pick: "clean", at: "2026-12-05T13:20:00.000Z" }; }), T6));
  ctx.check("6, a duplicate: the fix band shows", /data-band="fix"/.test(clean6) && /data-fix-paths/.test(clean6) && !/data-band="proposal"/.test(clean6));

  // ---------- 2: a fine case ----------
  const p2 = page(fixture, T2), c2 = card(p2), t2 = ctx.text(c2);
  ctx.rendered.push({ name: "test page 2 with the action card", html: p2 });
  ctx.check("2: the card asks Which file should this test expect? with two cells", /data-case="fine"/.test(c2) && t2.includes("Which file should this test expect?") && choices(c2) === 2
    && t2.includes("Both files") && t2.includes("Only belief-pipeline.md"));
  ctx.check("2: no fix band, also after a pick", !/data-fix-paths/.test(c2) && !/data-fix-paths/.test(card(page(withTest(T2, (test) => { test.decision = { pick: "other", at: "2026-12-05T13:20:00.000Z" }; }), T2))));

  // ---------- a missed test with no conflict: no question, the two ways at once ----------
  const missed = card(page(withTest(T6, (test) => { test.results.v2 = { ...test.results.v2, status: "missed", verdict: "missed", citedFile: null, citedLine: null, answer: null }; }), T6));
  ctx.check("A missed test with no conflict: no question to pick, Fix the context with its two ways", /data-case="fix"/.test(missed) && choices(missed) === 0 && /data-fix-paths/.test(missed) && ctx.text(missed).includes("Fix the context"));
  // A found test, and a test with no result: no card.
  const found = page(withTest(T6, (test) => { test.results.v2 = { ...test.results.v2, status: "found", citedFile: test.reference.source }; }), T6);
  ctx.check("A found test and a test with no result have no action card", !/data-action-card/.test(found) && !/data-action-card/.test(page(fixture, T20)));

  // ---------- the words ----------
  const cards = [c26, cAfter, fresh, ctxPick, c6, clean6, c2, missed];
  const words = cards.map((html) => ctx.text(html)).join("\n");
  ctx.check("No price and no about N model calls", !/\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|\bUSD\b|about \d+ model calls/i.test(words), words.match(/.{40}(\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|about \d+ model calls).{20}/i)?.[0]);
  ctx.check("No en dash or em dash in the card", !/[–—]/.test(words));
  // The fixture text names handbook/ files; the words of the page itself say project.
  const own = words.replace(/(?:[\w.-]+\/)+[\w.-]+(?::\d+)?/g, " ");
  ctx.check("No handbook word in a project with no handbook", !/\bhandbook\b/i.test(own), own.match(/.{30}\bhandbook\b.{30}/i)?.[0]);
  const book = ctx.text(card(page({ ...fixture, handbook: "tides-handbook" }, T26)));
  ctx.check("With a handbook the card says What the handbook says", book.includes("What the handbook says") && book.includes("Then the handbook must change.") && /Your handbook did not change\./.test(book));
}
