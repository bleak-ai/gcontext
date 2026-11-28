// The proof of the repair of the operations with no file (gtasks, 2026-11-11). A real capture made a proposal in two
// groups, and in group 02 the model wrote two adds and two updates with a fact id but no "file". The code joined a path
// with undefined, and the viewer showed "14 changes could not be written" with the raw JSON of the answer.
// This proof replays the real answer of group 02 (tests/e2e/fixture/proposal-repair/answer.json, its operations on
// product/ and one new file) through the real apply code (groupAddition), on a copy of the two gtasks files of the trace
// (before/) and their facts, in a temporary data folder. One operation is added: an add after a fact that is not in the
// handbook, for an extra piece of its own. Then the real review code (proposalLines) and the real viewer functions
// (unwritten, UnwrittenWarning) read the result, and the old errors of the real capture.
// No model call: the call function gives the recorded answer.
//
//   npm run e2e:repair   writes tests/e2e/artifacts/proposal-repair.md. Exit 0 only when every check passes.
//
// The ways it can fail, written before the code:
// 1. An add with "id" and "after" of a known fact and no "file" is refused, or goes to another file.
// 2. An update with a fact id and no "file" is refused, or its record names no file.
// 3. An operation that names a fact that is not in the handbook fails the other operations of its group.
// 4. Its reason is not plain words: it holds JSON of the answer ("{"), or a path error of node.
// 5. Its error goes to every piece of the group, not only to its own piece.
// 6. The review shows an applied operation as refused, or counts one operation once for each of its pieces.
// 7. The viewer line holds JSON for an old capture, shows one reason two times, or opens by default.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const fixture = join(repo, "tests/e2e/fixture/proposal-repair");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-proposal-repair-")));
process.env.GCONTEXT_DATA_DIR = join(run, "data");
mkdirSync(join(run, "data"), { recursive: true });

const { groupAddition } = await import("../../src/gateway/proposal/group.js");
const { proposalLines } = await import("../../src/gateway/proposal/proposal.js");
const { diff } = await import("../../src/gateway/proposal/folders.js");
const { load, save } = await import("../../src/gateway/facts/ledger.js");
type Raw = Record<string, unknown> & { refused?: string; pieces?: string[] };

const lines: string[] = [];
let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  lines.push(`- ${ok ? "PASS" : "FAIL"}: ${name}${detail ? ` (${detail})` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${detail ? ` (${detail})` : ""}`);
};

// ---------- the replay of group 02 ----------
const answer = JSON.parse(readFileSync(join(fixture, "answer.json"), "utf8")) as { operations: Raw[]; pieces: Record<string, string> };
const ONE = "note-after-unknown-fact";
const unknown: Raw = { op: "add", id: "e999", after: "e999", text: "- A line after a fact that is not in the handbook.", pieces: [ONE] };
const replayed = { ...answer, operations: [...answer.operations, unknown] };
const labels = [...Object.keys(answer.pieces), ONE];

const dir = join(run, "addition");
const before = join(dir, "before"), after = join(dir, "after");
cpSync(join(fixture, "handbook"), before, { recursive: true });
cpSync(join(fixture, "handbook"), after, { recursive: true });
const ledger = load(join(fixture, "ledger.json"))!;
const top = new Set(["e7", "e19", "e31", "e32"]);
const group = {
  pieces: labels.map((label) => ({ label, text: answer.pieces[label] ?? "A line after e999.", top, likely: [], rare: [], queries: 0, by_words: 0, embedded: 0, seconds: 0 })),
  top, view_characters: 0,
};
let calls = 0;
const call = (prompt: string, options?: { label?: string }) => {
  calls++;
  return { label: options?.label ?? "call", model: "replay", prompt, answer: JSON.stringify(replayed), seconds: 0, turns: 0, tools: [], files_read: [], tokens: { input: 0, cache_write: 0, cache_read: 0, output: 0, thinking: 0 }, events: [] };
};
const result = groupAddition({ handbook: after, ledger, group, call });
const operations = result.answer.operations as Raw[];

// The proposal folder, as addition.ts writes it: the record of each piece, the ledger, and the diff.
save(join(dir, "facts.json"), ledger);
writeFileSync(join(dir, "changes.diff"), diff(dir, false));
const errors = [...new Set(result.records.flatMap((record) => record.errors))].map((error) => `${result.records.filter((record) => record.errors.includes(error)).map((record) => record.label).join(", ")}: ${error}`);
writeFileSync(join(dir, "operations.json"), JSON.stringify({ errors, pieces: result.records }, null, 2));
const review = { pieces: proposalLines("repair", dir) };

{
  const fileless = answer.operations.map((operation, index) => ({ operation, index })).filter((item) => !item.operation.file);
  const decisions = readFileSync(join(after, "product/decisions.md"), "utf8");
  const features = readFileSync(join(after, "product/features.md"), "utf8");
  check("The replay made one call, with the recorded answer", calls === 1, `${calls} call`);
  check("The real answer has four operations with no file", fileless.length === 4, fileless.map((item) => `${item.operation.op} ${item.operation.id}`).join(", "));
  const fixed = fileless.map((item) => operations[item.index]!);
  check("Each of the four gets the file of its fact from the ledger, and applies", fixed.every((operation) => !operation.refused) && fixed.map((operation) => operation.file).join() === "product/decisions.md,product/decisions.md,product/features.md,product/features.md", fixed.map((operation) => `${operation.op} ${operation.after ?? operation.id} -> ${operation.file}${operation.refused ? " REFUSED" : ""}`).join("; "));
  check("An add with the same id and after keeps after only", fixed.filter((operation) => operation.op === "add").every((operation) => operation.after && operation.id === undefined));
  // The lines with text of the file: a new paragraph comes after a blank line.
  const line = (text: string, start: string) => text.split("\n").filter((item) => item.trim()).findIndex((item) => item.startsWith(start));
  check("The add after e32 is the next paragraph after the e32 line in product/decisions.md", line(decisions, "Open: hooks may be allowed") === line(decisions, "There is no hook-based live activity feed") + 1);
  check("The add after e7 is the next paragraph after the e7 line in product/decisions.md", line(decisions, "Under question: the user works on the Mac") === line(decisions, "The tool is for the author only.") + 1);
  check("The updates of e19 and e31 are in product/features.md", features.includes("Not in the page now: the user would select a part") && features.includes("Planned: the UI would copy the prompt"));

  const refused = operations.filter((operation) => operation.refused);
  check("Only the add after the unknown fact e999 is refused", refused.length === 1 && refused[0]!.after === "e999", refused.map((operation) => operation.refused).join("; "));
  check("Its reason is plain words", refused[0]?.refused === "The add after e999: The fact e999 is not in the handbook.", refused[0]?.refused);
  check("The other operations of the group apply: the new file, the add with a file, and the update by its span",
    operations.length === 8 && operations.filter((operation) => !operation.refused).length === 7 && readFileSync(join(after, "plans/known-bugs.md"), "utf8").includes("# Known bugs")
      && decisions.includes("## What gtasks must not do") && features.includes("Not in the page now: a click on a file path would copy it."));
  const owner = result.records.filter((record) => record.errors.length).map((record) => record.label);
  check("The reason goes to its own piece only", owner.join() === ONE, owner.join(", ") || "none");
  const all = [...result.answer.errors, ...result.records.flatMap((record) => record.errors), ...operations.flatMap((operation) => operation.refused ?? [])];
  check("No reason holds a { or a path error of node", all.length > 0 && all.every((reason) => !reason.includes("{") && !reason.includes("argument must be")), `${all.length} reasons`);
}

// ---------- the review and the viewer ----------
const server = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
type Blocked = { count: number; reasons: string[]; lost: number };
let newMarkup = "", oldMarkup = "", newBlocked: Blocked | null = null, oldBlocked: Blocked | null = null;
try {
  const screens = await server.ssrLoadModule("/src/session-inspection.tsx");
  const operationsOf = review.pieces.flatMap((piece) => piece.operations);
  check("The review shows every applied operation as applied, with its file", operationsOf.filter((operation) => operation.applied).every((operation) => !!operation.file) && operationsOf.filter((operation) => !operation.applied).every((operation) => operation.error === "The add after e999: The fact e999 is not in the handbook."));
  const addition = { errors, pieces: review.pieces.map((piece) => ({ id: piece.id })) };
  newBlocked = screens.unwritten(addition, review);
  check("The viewer counts 1 change not written, 1 reason, and 1 piece not in the proposal", newBlocked!.count === 1 && newBlocked!.reasons.length === 1 && newBlocked!.lost === 1, JSON.stringify(newBlocked));
  newMarkup = renderToStaticMarkup(h(screens.UnwrittenWarning, newBlocked));
  check("The line says the count and the lost piece, closed, with Show why", newMarkup.startsWith("<details class=\"warn-line\" role=\"alert\" data-not-written=\"\"><summary>") && !/<details[^>]* open/.test(newMarkup)
    && newMarkup.includes("<span class=\"warn-line-text\">1 change could not be written. 1 piece is not in this proposal.</span>") && newMarkup.includes(">Show why</span>"));

  // A capture saved before the fix: the errors of the real capture, with the JSON of the answer before each reason.
  const old = JSON.parse(readFileSync(join(fixture, "old-errors.json"), "utf8")) as { errors: string[]; pieceErrors: string[]; pieces: string[] };
  const oldDir = join(run, "old-addition");
  cpSync(join(fixture, "handbook"), join(oldDir, "before"), { recursive: true });
  cpSync(join(fixture, "handbook"), join(oldDir, "after"), { recursive: true });
  writeFileSync(join(oldDir, "changes.diff"), "");
  save(join(oldDir, "facts.json"), load(join(fixture, "ledger.json"))!);
  writeFileSync(join(oldDir, "operations.json"), JSON.stringify({ errors: old.errors, pieces: old.pieces.map((label) => ({ label, errors: old.pieceErrors, operations: answer.operations })) }));
  const oldReview = { pieces: proposalLines("repair", oldDir) };
  oldBlocked = screens.unwritten({ errors: old.errors, pieces: old.pieces.map((id) => ({ id })) }, oldReview);
  check("An old capture: 2 changes not written, not 14", oldBlocked!.count === 2, `${oldBlocked!.count}, before the fix the viewer said 14`);
  check("An old capture: each reason once, one line, no JSON", oldBlocked!.reasons.length === 1 && oldBlocked!.reasons.every((reason) => !reason.includes("{") && !reason.includes("\n")), oldBlocked!.reasons.join(" | "));
  check("An old error with no matching operation is cut before its JSON", screens.plainReason(old.errors[0]!) === "The \"path\" argument must be of type string. Received undefined" && screens.plainReason("a, b: {\"op\":\"x\"") === "a, b", screens.plainReason(old.errors[0]!));
  oldMarkup = renderToStaticMarkup(h(screens.UnwrittenWarning, oldBlocked));
  check("No viewer line holds a {", !newMarkup.includes("{") && !oldMarkup.includes("{"));
} finally {
  await server.close();
}

// ---------- the artifact ----------
const table = operations.map((operation) => `| ${operation.op} | ${operation.file ?? ""} | ${operation.after ?? operation.id ?? ""} | ${operation.refused ? `refused: ${operation.refused}` : "applied"} |`);
const decisionsDiff = diff(dir, false).split("diff --git").find((part) => part.includes("product/decisions.md")) ?? "";
const artifact = `# Proposal repair proof

Run by \`npm run e2e:repair\`. The real answer of group 02 of the gtasks capture of 2026-11-11 (its operations on product/ and
one new file), plus one add after the fact e999 that is not in the handbook. No model call.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}.

## Checks

${lines.join("\n")}

## The operations after the apply

| op | file | fact | result |
| --- | --- | --- | --- |
${table.join("\n")}

## The viewer line

New capture: ${newBlocked ? `${newBlocked.count} change, ${newBlocked.lost} piece lost, reasons: ${newBlocked.reasons.join(" | ")}` : "not rendered"}

\`\`\`html
${newMarkup.replace(/<svg[\s\S]*?<\/svg>/g, "<svg/>")}
\`\`\`

Old capture (the real errors, saved before the fix): ${oldBlocked ? `${oldBlocked.count} changes, reasons: ${oldBlocked.reasons.join(" | ")}` : "not rendered"}

\`\`\`html
${oldMarkup.replace(/<svg[\s\S]*?<\/svg>/g, "<svg/>")}
\`\`\`

## The diff of product/decisions.md

\`\`\`diff
diff --git${decisionsDiff.trimEnd()}
\`\`\`
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/proposal-repair.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/proposal-repair.md`);
process.exit(failed ? 1 : 0);
