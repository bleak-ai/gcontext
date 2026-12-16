// Part "problems-rewrite" (slice 6 of the Problems view): "Ask the AI to rewrite it" (one model call, the fake model)
// and "Send as a proposal" (a draft version), through the real route, on the fixture of problems-view.ts.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. The button does not name its cost before the call: "1 model call (Sonnet)".
//   2. Asking with no words makes a call, or one ask makes more than one call, or not with the model Sonnet.
//   3. The answer of the AI does not replace the New line of the change, or a reload loses it.
//   4. A bad answer (another file, an empty line) replaces the change, or shows no error: the change before must stay.
//   5. Send as a proposal changes a file of the project, makes no draft version with the fix, or the panel does not say
//      "Sent as a proposal" with the way to the draft, or still offers Apply change. The score moves.
//   6. Using the draft (Use this version) does not move the row to "Fixed, waiting to see".
//   7. A rendered text has an en dash or an em dash.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { B } from "./problems-fixture.js";
import { problemsProject } from "./problems-view.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: Ask the AI to rewrite it, and Send as a proposal");
  const p = problemsProject(ctx, "told-rewrite");
  const S = B.slice(0, 8), F3 = `told:${S}:f3`, F5 = `told:${S}:f5`;
  const key = createHash("sha256").update(F3).digest("hex").slice(0, 16);
  const screen = async () => (await ctx.post("screen", { project: p.key })).body;
  const rowOf = (data: any, id: string) => data?.problems?.list?.find((row: { id: string }) => row.id === id);
  const answer = (result: unknown) => writeFileSync(join(ctx.answers, `${key}.problem-rewrite.json`), JSON.stringify({ result, total_cost_usd: 0 }));
  const rewriteCalls = () => ctx.calls().filter((call) => call.stdin.startsWith("context-health problem-rewrite "));
  const files = () => ["CLAUDE.md", "docs/index.md", "docs/run.md", "docs/testing.md", "docs/sources.md"].map((name) => readFileSync(join(p.root, name), "utf8")).join("\n---\n");

  const s0 = await screen();
  const before = rowOf(s0, F3)?.fix;
  const panel = ctx.draw(s0, { tab: "problems", fix: F3 });
  ctx.check("The button names its cost before the call: 1 model call (Sonnet)", ctx.text(panel).includes("Ask the AI to rewrite it 1 model call (Sonnet)")
    && panel.includes(`data-rewrite="${F3}"`) && before?.how === "replace" && before?.file === "docs/testing.md", JSON.stringify(before));

  // 2. no words, no call
  const none = await ctx.post("screen-problem-rewrite", { project: p.key, id: F3, ask: "  ", new: before?.new });
  ctx.check("Asking with no words is refused, with no call", none.status !== 200 && rewriteCalls().length === 0, none.body?.error ?? String(none.status));

  // 3. a good answer replaces the New line
  const good = "The tests run with uv run pytest; npm test is gone.";
  answer({ file: "docs/testing.md", line: 3, how: "replace", new: good });
  const asked = await ctx.post("screen-problem-rewrite", { project: p.key, id: F3, ask: "Say that npm test is gone, and name the new command.", new: before?.new });
  const job = await ctx.waitJob(p.key);
  const calls = rewriteCalls();
  const argv = calls[0]?.argv ?? [];
  ctx.check("One call, with the model Sonnet, for the asked problem", asked.status === 200 && job?.state === "done" && calls.length === 1
    && argv[argv.indexOf("--model") + 1] === "sonnet" && calls[0]!.stdin.includes("Say that npm test is gone") && calls[0]!.stdin.includes("Run the tests with npm test."),
    `${asked.body?.error ?? job?.error ?? job?.state}, ${calls.length} calls, model ${argv[argv.indexOf("--model") + 1]}`);
  const s1 = await screen();
  const rewritten = rowOf(s1, F3);
  const page1 = ctx.draw(s1, { tab: "problems", fix: F3 });
  ctx.rendered.push({ name: "problems-rewrite, after the AI", html: page1 });
  ctx.check("The answer replaces the New line, and a reload keeps it", rewritten?.fix?.new === good && rewritten?.rewrite?.used === true
    && rewriteCalls().length === 1 && page1.includes(`>${good}</textarea>`) && ctx.text(page1).includes("The AI rewrote it from your words. You can still edit it."),
    JSON.stringify(rewritten?.fix));

  // 4. bad answers keep the change before
  answer({ file: "docs/run.md", line: 3, how: "replace", new: "Run the tests with uv run pytest." });
  await ctx.post("screen-problem-rewrite", { project: p.key, id: F3, ask: "Shorter, please.", new: good });
  const failed = await ctx.waitJob(p.key);
  const s2 = await screen();
  const page2 = ctx.draw({ ...s2, job: failed }, { tab: "problems", fix: F3 });
  ctx.check("An answer for another file shows an error, and the change before stays", failed?.state === "failed" && /another file/.test(failed?.error ?? "")
    && rowOf(s2, F3)?.fix?.new === good && rowOf(s2, F3)?.rewrite?.ok === false && ctx.text(page2).includes("The AI picked another file (docs/run.md). The change above stays."),
    `${failed?.state}: ${failed?.error}`);
  answer({ file: "docs/testing.md", line: 3, how: "replace", new: "   " });
  await ctx.post("screen-problem-rewrite", { project: p.key, id: F3, ask: "Make it empty.", new: good });
  const empty = await ctx.waitJob(p.key);
  ctx.check("An empty line shows an error, and the change before stays", empty?.state === "failed" && /empty line/.test(empty?.error ?? "")
    && rowOf(await screen(), F3)?.fix?.new === good && rewriteCalls().length === 3, `${empty?.error}, ${rewriteCalls().length} calls in all`);

  // 5. Send as a proposal
  const snapshot = files();
  const versions = s2.versions.list.length;
  const sent = await ctx.post("screen-problem-propose", { project: p.key, id: F5, new: "- Sources must be public records only, never a bought data feed." });
  const s3 = await screen();
  const draft = s3.versions.list.find((version: { id: string }) => version.id === sent.body?.proposed?.versionId);
  const row5 = rowOf(s3, F5);
  const page3 = ctx.draw(s3, { tab: "problems", open: F5 });
  ctx.rendered.push({ name: "problems-rewrite, a proposal", html: page3 });
  const side5 = page3.includes(`data-problem-panel="${F5}"`) ? page3.match(/<aside class="kit-side-pane"[\s\S]*?<\/aside>/)?.[0] ?? "" : "";
  const text5 = ctx.text(side5);
  ctx.check("Send as a proposal changes no file of the project, and saves a draft with the fix", sent.status === 200 && files() === snapshot && draft?.draft === true
    && JSON.stringify(draft?.fixes?.map((fix: { id: string }) => fix.id)) === JSON.stringify([F5]) && s3.versions.list.length > versions, sent.body?.error ?? "");
  ctx.check("The panel says Sent as a proposal, leads to the draft, and offers no Apply change; the score stays", row5?.status === "open" && row5?.proposed?.versionId === draft?.id
    && text5.includes("Sent as a proposal. Nothing changed yet. It waits as a draft in Versions. Open the draft") && !side5.includes("data-apply=") && side5.includes(`data-dismiss="${F5}"`)
    && side5.includes(`/versions/${draft?.id}`) && s3.problems.score.value === s2.problems.score.value, text5.slice(0, 300));

  // 6. Use this version: the draft is in the project, and the fix waits
  const shown = (await ctx.post("screen-version-diff", { project: p.key, a: "handbook", b: draft?.id })).body?.changes?.map((change: { path: string }) => change.path) ?? [];
  const used = await ctx.post("screen-version-use", { project: p.key, versionId: draft?.id, shown });
  const s4 = await screen();
  ctx.check("Using the draft writes the line, and the row waits in Fixed, waiting to see", used.status === 200 && JSON.stringify(shown) === JSON.stringify(["docs/sources.md"])
    && readFileSync(join(p.root, "docs/sources.md"), "utf8").includes("- Sources must be public records only, never a bought data feed.")
    && rowOf(s4, F5)?.status === "waiting" && !rowOf(s4, F5)?.proposed, `${used.body?.error ?? used.status}, ${rowOf(s4, F5)?.status}`);

  const all = [panel, page1, page2, page3].map(ctx.text).join("\n");
  ctx.check("No en dash or em dash", !/[\u2013\u2014]/.test(all));

  ctx.note("");
  ctx.note("The call log line of the rewrite (the fake model):");
  ctx.note("");
  ctx.note(`- argv: \`${(calls[0]?.argv ?? []).filter((arg) => !arg.includes("\n")).slice(0, 12).join(" ")}\``);
  ctx.note(`- head: \`${calls[0]?.stdin.split("\n")[0] ?? ""}\``);
  ctx.note(`- the new line: ${good}`);
  ctx.note("");
  ctx.note(`The proposal: draft "${draft?.name}", fixes ${JSON.stringify(draft?.fixes ?? [])}, changes ${JSON.stringify(draft?.changes ?? [])}.`);
}
