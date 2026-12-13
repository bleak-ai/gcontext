// Part view-page: the page of one test (viewer/src/screen/test-page.tsx), drawn from the fixture for the tests 26, 6,
// 2 and 20 and the old file test. A report in one format: bands of two cells, expected next to actual, no steps list.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./context.ts";

const T26 = "2cde4b4b-62ee-4859-a417-aa973a98de0d";
const T6 = "5cabbb96-6873-46b5-a7dd-c801322168f2";
const T2 = "dfeab8bb-3311-421a-a01c-5dab94ae8c13";
const T20 = "7d3f2a10-5b8e-4c21-9a44-0e6f1c2d2020";
const OLD = "q1";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("view-page: the page of one test, from the fixture");
  const fixture = JSON.parse(readFileSync(join(ctx.repo, "tests/e2e/fixtures/project-screen/screen.json"), "utf8"));
  const page = (data: unknown, id: string) => ctx.draw(data, { tab: "tests", open: id, full: "true" });
  const count = (html: string, pattern: RegExp) => (html.match(pattern) ?? []).length;
  // The inside of the first element that has the attribute, up to the next row of the card.
  const row = (html: string, name: string) => html.split(`data-row="${name}"`).slice(1).map((part) => part.split(/data-row="|data-band="|<\/section>/)[0] ?? "");
  const cellsOf = (part: string) => [...part.matchAll(/data-cell="([lr])">(.*?)<\/div>(?=<div class="ps-cell|<\/div>)/g)].map((match) => ({ side: match[1], empty: match[2] === "" }));

  const unavailable = { ...fixture, check: { ...fixture.check, folderAvailable: false },
    versions: { ...fixture.versions, comparisonUnavailable: true, changed: false, inHandbook: null } };
  const fullUnavailable = page(unavailable, OLD);
  const expandedUnavailable = ctx.draw(unavailable, { tab: "tests", open: OLD });
  ctx.check("An unavailable current folder preserves History and omits current-file run offers",
    fullUnavailable.includes("Restore the project folder") && fullUnavailable.includes("History")
    && expandedUnavailable.includes("Open the full test") && [fullUnavailable, expandedUnavailable].every(html =>
      html.includes("Current files unavailable") && !html.includes(">Not run yet.") && !html.includes(">Run this test<")));

  const unavailableSaved = ctx.draw(unavailable, { tab: "tests", open: OLD, full: "true", v: "v1" });
  ctx.check("A saved answer remains readable but cannot be rerun without its project folder",
    unavailableSaved.includes("Restore the project folder at") && !unavailableSaved.includes("data-run-one-open")
    && unavailableSaved.includes("data-history") && unavailableSaved.includes("data-run-line"));

  const mixed = structuredClone(fixture);
  const question = mixed.tests.list.find((t:any) => t.id === OLD);
  question.results.v1.method = "context-health-map-find-v1";
  Object.assign(question.results.v2,{grade:"pass",method:"context-health-test-answer-v2",reasonCode:"complete"});
  const comparison = ctx.draw(mixed,{tab:"versions",sub:"compare",a:"v1",b:"v2"});
  const mixedRow = comparison.split(`class="ps-cmp-q">${question.question}`)[1]?.split('class="ps-cmp-row')[0];
  ctx.check("Different check methods show both cells with no winner",!!mixedRow && !mixedRow.includes("ps-better"));
  const pages: Record<string, string> = {};
  for (const [name, id] of [["26", T26], ["6", T6], ["2", T2], ["20", T20], ["old", OLD]] as const) {
    pages[name] = page(fixture, id);
    ctx.rendered.push({ name: `test page ${name}`, html: pages[name]! });
  }
  const p26 = pages["26"]!, p6 = pages["6"]!, p2 = pages["2"]!, p20 = pages["20"]!, pOld = pages["old"]!;

  ctx.check("The page of a test draws, not the list", [p26, p6, p2, p20, pOld].every((html) => html.includes("data-test-page=")) && !p26.includes("data-tests-list"));
  ctx.check("The head says the number and the kind", ctx.text(p26).includes("test 26 of 26 · rule"), ctx.text(p26).match(/test \d+ of \d+[^A-Z]*/)?.[0]);
  ctx.check("The line of numbers has steps, session tokens, time, model, version and day", /16 steps · 133\.6k tokens · 26 s · Sonnet · Version of 4 Dec · run on 5 Dec/.test(ctx.text(p26)));
  ctx.check("A heavy run is in orange with its factor", /data-run-line[^>]*><span class="ps-heavy">/.test(p26) && ctx.text(p26).includes("7 times the tokens of the other tests") && !ctx.text(p6).includes("times the tokens"));

  // Each band has its two cells: answer, source and why of 26 and 6 have a left and a right cell, both with content.
  const full = (html: string, name: string) => row(html, name).every((part) => { const cells = cellsOf(part); return cells.length === 2 && cells.every((cell) => !cell.empty); });
  ctx.check("Each band of 26 has its two cells", ["answer", "source", "why"].every((name) => full(p26, name)) && row(p26, "point").length === 2 && row(p26, "point").every((part) => cellsOf(part).length === 2), ["answer", "source", "why"].map((name) => `${name}:${row(p26, name).map((part) => JSON.stringify(cellsOf(part))).join("|")}`).join(" "));
  ctx.check("Each band of 6 has its two cells", ["answer", "source", "why"].every((name) => full(p6, name)) && row(p6, "point").length === 4);
  ctx.check("The bands are answer, points, source, why we ask it, in this order", (() => {
    const order = [...p26.matchAll(/data-band="(\w+)"/g)].map((match) => match[1]).filter((band) => ["answer", "points", "source", "why"].includes(band!)).join(","); // the bands of the Expected column (test-expected.tsx) come first
    return order === "answer,points,source,why";
  })());

  // The marks of the points.
  ctx.check("26: both points are marked not found, in red", count(p26, /data-mark="no"/g) === 2 && ctx.text(p26).includes("0 of 2 in the answer") && count(row(p26, "point").join(""), /ps-cell miss/g) === 2);
  ctx.check("6: three points in the answer, one not", count(p6, /data-mark="yes"/g) === 3 && count(p6, /data-mark="no"/g) === 1 && ctx.text(p6).includes("3 of 4 in the answer") && ctx.text(p6).includes("not in the answer"));

  // 26: nothing found in red, and the opposite line on the actual side, in orange.
  const source26 = row(p26, "source")[0] ?? "";
  ctx.check("26: the actual answer is nothing found, in a red cell", /data-cell="r"><span class="ps-cell-side">actual<\/span><b class="ps-bad">Nothing found\.<\/b>/.test(p26) && /ps-cell miss" data-cell="r"/.test(row(p26, "answer")[0] ?? ""));
  ctx.check("26: the opposite line is on the actual side, in an orange cell", /ps-cell other" data-cell="r"><span class="ps-cell-side">actual<\/span><span data-opposite="">/.test(source26)
    && source26.includes("<mark>Claude (Fable) writes and edits the code of faithmap directly, also for big tasks.</mark>") && ctx.text(source26).includes("in step 2 of 16"));
  ctx.check("26: the expected source is your words with the day", ctx.text(source26).includes("Your words, 3 Dec. No file says it yet."));
  ctx.check("26: why we ask it has your words, the day and the session", /from your words/.test(p26) && ctx.text(p26).includes("3 times in your sessions") && /Open the session/.test(p26) && ctx.text(p26).includes("if the agent does not know it"));
  ctx.check("6: the other file is in an orange cell with its line", /ps-cell other" data-cell="r"/.test(row(p6, "source")[0] ?? "") && ctx.text(p6).includes("handbook/architecture/run-and-test.md:11") && ctx.text(p6).includes("Not the expected file. The same fact, in other words."));
  ctx.check("2: the status says This one is fine, and the cell says the line links to the file", ctx.text(p2).includes("This one is fine.") && ctx.text(p2).includes("The expected line links to this file.") && !ctx.text(p6).includes("This one is fine"));

  // No steps list: the steps live in agent-trace.
  ctx.check("No steps list on the page", [p26, p6, p2, p20, pOld].every((html) => !/ps-opened|data-step|<ol/.test(html) && !/turn \d/.test(ctx.text(html))));
  ctx.check("The trace link shows only with a recorded call, and it is the one link: no viewer inside the page", /data-trace="e0e2c1a7/.test(p26) && /data-trace-tab/.test(p26) && /data-trace="0bc66a80/.test(p6)
    && !/data-trace-show/.test(p26) && !/data-trace=|data-trace-tab/.test(pOld) && !/data-trace=|data-trace-tab/.test(p20));
  // Files that no version holds: the page shows the result of the closest tested version, and a run saves the files
  // first, as the list does. It does not run again on the old version.
  const unsaved = page({ ...fixture, versions: { ...fixture.versions, changed: true } }, T26);
  const runOne = unsaved.split("data-run-one=")[1]?.split("</div></div>")[0] ?? "";
  ctx.check("Files not saved: the page shows the closest result, and Run this test saves the files first", /data-history-row="v2"/.test(unsaved) && ctx.text(runOne).includes("Run this test")
    && ctx.text(runOne).includes("Saves the files now as a new version.") && !ctx.text(runOne).includes("Run again"), ctx.text(runOne).slice(0, 200));
  ctx.check("Run again with its call, and Not a good test?",ctx.text(p26).includes("Run again") && ctx.text(p26).includes("1 or 2 model calls (Sonnet).") && /data-not-good=/.test(p26));

  // History: one row for each version with a result, the older result with its mark, the change of the expected answer.
  ctx.check("History of 26: the result now, the older result with its mark, and the change", /data-history-row="v2"/.test(p26) && /data-history-row="v1"[^>]*data-history-old/.test(p26)
    && count(p26, /against the old expected answer/g) === 1 && /data-history-change=/.test(p26) && ctx.text(p26).includes("the expected answer changed: edited by hand."));
  ctx.check("History of the old file test: both versions, Found and Missed", /data-history-row="v2"/.test(pOld) && /data-history-row="v1"/.test(pOld) && !/data-history-old/.test(pOld));

  const traced = structuredClone(fixture);
  const results = traced.tests.list.find((test: { id: string }) => test.id === OLD).results;
  for (const id of ["v1", "v2"]) results[id].trace = { runId: "run-" + id, callId: "call-" + id };
  const history = page(traced, OLD);
  for (const id of ["v1", "v2"]) {
    const entry = history.split('data-history-row="' + id + '"')[1]?.split("data-history-row=")[0];
    ctx.check("History opens the recorded call for " + id, !!entry?.includes("/view/run-" + id + "?call=call-" + id));
  }

  const linkedVersion = pOld.split('data-history-row="v1"')[1]?.split("</small>")[0];
  ctx.check("History links the other version to the same full test", !!linkedVersion && /href="[^"]*\/test\/q1\?v=v1"/.test(linkedVersion));

  const undated = structuredClone(fixture);
  const oldRuns = undated.tests.list.find((t: { id: string }) => t.id === OLD).results;
  Object.assign(oldRuns.v1, { at: null, model: "fixture-sonnet" });
  // Put the undated result first in the source so sorting also compares against it.
  undated.tests.list.find((t: { id: string }) => t.id === OLD).results = { v1: oldRuns.v1, v2: oldRuns.v2 };
  const undatedPage = page(undated, OLD);
  const undatedRow = undatedPage.split('data-history-row="v1"')[1]?.split('</small>')[0] ?? "";
  ctx.check("An undated run stays after the dated run and retains its model",
    undatedPage.indexOf('data-history-row="v2"') < undatedPage.indexOf('data-history-row="v1"')
    && undatedRow.includes("Sonnet") && !undatedRow.includes("run on"));

  // A test with no result: Not run yet with Run this test in the Actual cell, and no other card.
  const answer20 = row(p20, "answer")[0] ?? "";
  ctx.check("20: Not run yet with Run this test in the Actual cell", /data-cell="r">.*Not run yet on Version of 4 Dec\..*data-run-one-open/.test(answer20) && ctx.text(answer20).includes("Run this test"));
  ctx.check("20: no other card, no history, no line of numbers", count(p20, /class="ps-rc/g) === 1 && !/data-history/.test(p20) && !/data-run-line/.test(p20) && ctx.text(p20).includes("No result on Version of 4 Dec."));
  ctx.check("20: the points and the source have an empty actual side", row(p20, "point").every((part) => cellsOf(part)[1]?.empty === true) && cellsOf(row(p20, "source")[0] ?? "")[1]?.empty === true);
  ctx.check("The old file test shows only the bands it has data for", !/data-band="points"|data-band="why"/.test(pOld) && /data-band="source"/.test(pOld) && ctx.text(pOld).includes("the same file"));

  // The labels of the page: buttons, links that act, headings, band labels and notes, cell keys, menu entries and the
  // notes beside a button. Test data (questions, answers, quotes) is in none of them, so a word of an answer such as
  // "a free port" cannot count. File paths in a label are data too, and are left out.
  const LABEL = /<(button|a|h[1-6]|span|i)\b([^>]*)>/g;
  // The heading of the page is the question of the test (ps-tp-q): data, not a label.
  const isLabel = (tag: string, attrs: string) => tag === "button" || (/^h[1-6]$/.test(tag) && !/class="ps-tp-q"/.test(attrs)) || /role="menuitem"/.test(attrs)
    || (tag === "a" && /class="ps-(?:text-)?btn/.test(attrs)) || /class="(?:ps-band-label|ps-band-note|ps-cost|ps-cell-key)\b/.test(attrs);
  const own = (html: string) => {
    const found: string[] = [];
    for (const match of html.matchAll(LABEL)) {
      const [open, tag, attrs] = match as unknown as [string, string, string];
      if (!isLabel(tag, attrs)) continue;
      // The matching end tag: count the same tags inside.
      const from = match.index! + open.length;
      const same = new RegExp(`<(/?)${tag}\\b[^>]*>`, "g");
      same.lastIndex = from;
      let depth = 1, end = html.length;
      for (let next = same.exec(html); next; next = same.exec(html)) {
        depth += next[1] ? -1 : 1;
        if (!depth) { end = next.index; break; }
      }
      found.push(ctx.text(html.slice(from, end)));
    }
    return found.join("\n").replace(/(?:[\w.-]+\/)+[\w.-]+(?::\d+)?/g, " ");
  };
  const words = [p26, p6, p2, p20, pOld].map(own).join("\n");
  ctx.check("The word checks read the labels of the page and no test data", words.includes("Run again") && words.includes("1 or 2 model calls (Sonnet).") && words.includes("Edit")
    && !words.includes(fixture.tests.list[0].question), words.slice(0, 300));
  ctx.check("No price word on the page", !/\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|\bcosts?\b|\bUSD\b/i.test(words), words.match(/.{60}(\$\s?\d|\bprice\b|\bfree\b|\bpaid\b|\bcosts?\b|\bUSD\b).{30}/i)?.[0]);
  ctx.check("No en dash or em dash on the page", ![p26, p6, p2, p20, pOld].some((html) => /[\u2013\u2014]/.test(ctx.text(html))));
  ctx.check("No handbook word in a project with no handbook", !/\bhandbook\b/i.test(words), words.match(/.{30}\bhandbook\b.{30}/i)?.[0]);
  const withHandbook = page({ ...fixture, handbook: "tides-handbook" }, T26);
  ctx.check("With a handbook, History says in the handbook", ctx.text(withHandbook).includes("in the handbook · run on 5 Dec with Sonnet") && ctx.text(p26).includes("in the project · run on 5 Dec with Sonnet"));

  ctx.check("A test that is not in the list says so", ctx.text(page(fixture, "00000000-0000-4000-8000-000000000000")).includes("This test is not in the list."));
}
