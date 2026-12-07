// Part view-list: the list of the Tests view (package P3), drawn from the fixture of the project screen.
// It fails when the groups are missing or out of order, a chip has the wrong count, the heavy cost of test 26 is not
// orange (or another cost is), the short form of test 26 lacks a side, the expected words or the opposite line, a
// text says a price, "free" or "paid", "handbook" shows for a project with no handbook, or a text has a dash.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./context.ts";

export default async function (ctx: Ctx): Promise<void> {
  const { check, draw, text, section, rendered, repo } = ctx;
  section("view-list. The list of tests");
  const fixture = JSON.parse(readFileSync(join(repo, "tests/e2e/fixtures/project-screen/screen.json"), "utf8"));
  const T26 = "2cde4b4b-62ee-4859-a417-aa973a98de0d";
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
  const words = text(list);

  check("The line says how many tests and how many have a result", words.includes("5 tests. 4 have a result."), words.slice(0, 200));
  const groups = [...list.matchAll(/data-group="([a-z]+)"/g)].map((match) => match[1]);
  check("The groups by status, in order, and only the ones with a test: decision, another file, found, not run", JSON.stringify(groups) === JSON.stringify(["decide", "two", "found", "none"]), groups.join(", "));
  check("The group names show", ["Needs your decision", "Found in another file", "Found", "Not run yet"].every((name) => words.includes(name)) && !words.includes("Missed 0"));
  const chip = (id: string) => text(list.match(new RegExp(`<button[^>]*data-kind="${id}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "").replace(/\s+/g, " ").trim();
  const chips = ["all", "overview", "how", "rule", "yours"].map(chip);
  check("The chips by kind and Your corrections, with their counts, and no chip for a kind with no test", JSON.stringify(chips) === JSON.stringify(["All 5", "Overview 1", "How 1", "Rule 2", "Your corrections 2"]) && !list.includes('data-kind="state"'), chips.join(" | "));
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
