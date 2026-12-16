// Part view-list: the list of the Tests view (package P3), drawn from the fixture of the project screen.
// It fails when the groups are missing or out of order, a chip has the wrong count, the heavy cost of test 26 is not
// orange (or another cost is), the short form of test 26 lacks a side, the expected words or the opposite line, a
// text says a price, "free" or "paid", "handbook" shows for a project with no handbook, or a text has a dash.
// Removing a match must keep a filter with a match left. Removing its last match must
// hide its chip, select All, and show every remaining row.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Test } from "../../../viewer/src/screen/types.ts";
import type { Ctx } from "./context.ts";

export default async function (ctx: Ctx): Promise<void> {
  const { check, draw, text, section, rendered, repo } = ctx;
  section("view-list. The list of tests");
  const fixture = JSON.parse(readFileSync(join(repo, "tests/e2e/fixtures/project-screen/screen.json"), "utf8"));
  const T26 = "2cde4b4b-62ee-4859-a417-aa973a98de0d";
  const beforeReport = { ...fixture, tests: { ...fixture.tests, list: [],
    suggest: { ready: false, next: "check", reason: "Suggest tests needs a project report.", draft: null } } };
  const missingReport = draw(beforeReport, { tab: "tests", v: "v1" });
  const statusLink = missingReport.match(/href="([^"]+)">View check status<\/a>/)?.[1];
  check("Tests links a missing report to the current check status on Home even from a saved version",
    !!statusLink && /^#\/project\/[^/?]+$/.test(statusLink) && missingReport.includes("Suggest tests needs a project report."));

  const beforeGuide = { ...beforeReport, tests: { ...beforeReport.tests, suggest: {
    ready: false, next: "map", reason: "The project has no context files yet.", draft: null } } };
  const mapLink = draw(beforeGuide, { tab: "tests", v: "v1" }).match(/href="([^"]+)">Open Map<\/a>/)?.[1];
  check("Tests links a missing guide to the current Map", !!mapLink && mapLink.endsWith("/lanes"));

  const list = draw(fixture, { tab: "tests" });
  const open = draw(fixture, { tab: "tests", open: T26 });
  const withBook = draw({ ...fixture, handbook: "handbook" }, { tab: "tests" });
  rendered.push({ name: "view-list, the list", html: list }, { name: "view-list, test 26 open", html: open }, { name: "view-list, with a handbook", html: withBook });
  const failed = structuredClone(fixture);
  const retry = failed.tests.list.find((t:any) => t.id === T26);
  retry.results.v2 = {...retry.results.v2,grade:"unchecked",verdict:"waiting",reasonCode:"check-failed",reason:"The judge returned no marks."};
  retry.callRange={min:2,max:2};
  check("The failed check has a verdict and joins the bulk retry",text(draw(failed,{tab:"tests"})).includes("including failed checks") &&
    text(draw(failed,{tab:"tests",open:T26})).includes("Could not check"));
  const olderDecision = structuredClone(fixture);
  const oldTest = olderDecision.tests.list.find((item: Test) => item.id === T26);
  oldTest.results.v2 = { ...oldTest.results.v2, status: "needs-decision", verdict: "waiting", grade: undefined,
    fileCheck: true, citedFile: "approval.md", answer: "The release needs a second reviewer." };
  olderDecision.tests.list = [oldTest];
  const decisionList = draw(olderDecision, { tab: "tests", open: T26 });
  check("One earlier file check offers to check the answer", text(decisionList).includes("Check the answer") && !text(decisionList).includes("test with no result"));
  const missing = { ...oldTest, id: "never-run", results: {} };
  const mixed = { ...olderDecision, tests: { ...olderDecision.tests, list: [oldTest, missing] } };
  check("A saved file check and an untested question offer two answer checks", text(draw(mixed, { tab: "tests" })).includes("Check 2 answers"));
  check("An older run awaiting a decision shows its result and saved evidence",
    decisionList.includes('data-group="decide"') && text(decisionList).includes("1 has a result")
    && text(decisionList).includes("The release needs a second reviewer.") && !decisionList.includes('data-group="none"'));
  oldTest.results.v1 = { ...oldTest.results.v2, method: "answer-check", fileCheck: false, grade: "pass", verdict: "found" };
  const comparison = draw(olderDecision, { tab: "versions", sub: "compare", a: "v2", b: "v1" });
  check("Comparing the saved file check with an answer check shows both outcomes and the same-check guidance",
    text(comparison).includes("Checked by file") && text(comparison).includes("Passed")
    && text(comparison).includes("Run both versions with the same check.")
    && !text(comparison).includes("No test ran on both versions yet.") && !text(comparison).includes("is better"));
  const words = text(list);

  check("The line says how many tests and how many have a result", words.includes("5 tests. 4 have a result."), words.slice(0, 200));
  const groups = [...list.matchAll(/data-group="([a-z]+)"/g)].map((match) => match[1]);
  check("The groups by status, in order, and only the ones with a test: decision, another file, found, not run", JSON.stringify(groups) === JSON.stringify(["decide", "two", "found", "none"]), groups.join(", "));
  check("The group names show", ["Needs your decision", "Found in another file", "Found", "Not run yet"].every((name) => words.includes(name)) && !words.includes("Missed 0"));
  const chip = (id: string) => text(list.match(new RegExp(`<button[^>]*data-kind="${id}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "").replace(/\s+/g, " ").trim();
  const chips = ["all", "overview", "how", "rule", "yours"].map(chip);
  check("The chips by kind and Your corrections, with their counts, and no chip for a kind with no test", JSON.stringify(chips) === JSON.stringify(["All 5", "Overview 1", "How 1", "Rule 2", "Your corrections 2"]) && !list.includes('data-kind="state"'), chips.join(" | "));
  const { InitialTestsFilter } = await ctx.load("/src/screen/tests.tsx");
  const { ProjectScreenView } = await ctx.load("/src/screen/index.tsx");
  const tests: Test[] = fixture.tests.list;
  const [firstRule, lastRule] = tests.filter(test => test.kind === "rule");
  if (!firstRule || !lastRule) throw new Error("The removal fixture needs two rule tests.");
  const afterFirst = tests.filter(test => test.id !== firstRule.id);
  const afterLast = afterFirst.filter(test => test.id !== lastRule.id);
  function checkSelection(selected: string, rows: Test[], pressed: string, expected: Test[]) {
    const initial = { ...fixture, tests: { ...fixture.tests, list: rows } };
    const html = renderToStaticMarkup(h(InitialTestsFilter.Provider, { value: selected },
      h(ProjectScreenView, { project: ctx.key, route: { screen: "project", key: ctx.key, tab: "tests" }, initial })));
    const buttons = html.match(/<button\b[^>]*>/g) ?? [];
    const active = buttons.filter(button => button.includes('data-kind=') && button.includes('aria-pressed="true"'))
      .map(button => button.match(/data-kind="([^"]+)"/)?.[1]);
    const ids = [...html.matchAll(/data-test-side="([^"]+)"/g)].map(match => match[1]).sort();
    const expectedIds = expected.map(test => test.id).sort();
    check(`${selected} with ${rows.length} tests left selects only ${pressed} and shows its rows`,
      active.length === 1 && active[0] === pressed && JSON.stringify(ids) === JSON.stringify(expectedIds)
      && (pressed === selected || !html.includes(`data-kind="${selected}"`)),
      `Pressed ${active.join(", ")}. Rows ${ids.join(", ")}.`);
  }
  // Both rule tests have corrections. Keep the same selection across the two removal snapshots.
  for (const selected of ["rule", "yours"]) {
    checkSelection(selected, afterFirst, selected, [lastRule]);
    checkSelection(selected, afterLast, "all", afterLast);
  }

  const heavy = [...list.matchAll(/<span class="ps-row-cost ps-heavy"[^>]*>([^<]*)<\/span>/g)].map((match) => match[1]);
  check("Only the cost of test 26 is orange: 16 steps, 133.6k tokens, 26 s", JSON.stringify(heavy) === JSON.stringify(["16 steps · 133.6k tokens · 26 s"]), heavy.join(" | ") || "none");
  check("A row says its kind, its work and where it comes from", words.includes("Rule · Orchestrate big multi-agent build tasks · from your correction on 3 Dec") && words.includes("you corrected this on 2 Dec"));
  check("A test with no result says Not run", /Not run(?! yet)/.test(words));

  const short = open.match(/<div class="ps-short" data-short="[^"]+">[\s\S]*$/)?.[0] ?? "";
  const shortText = text(short);
  check("The short form of test 26 has the expected side with the owner's words", short.includes('data-side="expected"') && shortText.includes("Implementation is done by Opus subagents.") && shortText.includes("Your words, 3 Dec"), shortText.slice(0, 160));
  check("The short form of test 26 has the actual side: nothing found, and the line that says the opposite", short.includes('data-side="actual"') && shortText.includes("Nothing found.") && shortText.includes("handbook/index.md:16 says the opposite"), shortText.slice(0, 400));
  check("The short form has the reason, Open the full test, Run again with its calls, and Not a good test?", shortText.includes("You decide which one is true.") && shortText.includes("Open the full test")
    && shortText.includes("Run again 1 or 2 model calls (Sonnet).") && shortText.includes("Not a good test?") && open.includes(`href="#/project/${ctx.key}/test/${T26}"`), shortText.slice(-260));

  const all = [list, open, withBook].map(text).join("\n");
  check("No text says a price, free or paid", !/\$\s?\d|\bUSD\b|\bprice\b|\bfree\b|\bpaid\b/i.test(all));
  const noPaths = (html: string) => text(html).replace(/handbook\/[\w./:-]+/g, "");
  check("\"handbook\" shows only with a handbook", !/handbook/i.test(noPaths(list)) && !/handbook/i.test(noPaths(open)) && text(withBook).includes("from the handbook and your sessions"));
  check("No text of the list has an en dash or an em dash", !/[–—]/.test(all));
}
