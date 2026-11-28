// The proof of the review marks: Good and Bad marks on a
// proposal, the Accept panel, and a trimmed Accept through the viewer action, the guided queue, and the command.
// Three test handbooks with fixed proposals in a temporary data folder. No model call: the review-prompt read shows
// the evidence of Ask why, and no Ask runs.
//
//   npm run e2e:review-marks   writes tests/e2e/artifacts/review-marks.md. Exit 0 only when every check passes.
//
// The ways it can fail, written before the build (the plan, "Ways it can fail", 1 to 22):
// 1. A Bad block is still in the handbook file after Accept.
// 2. A block that is not Bad is missing after Accept.
// 3. A Bad replacement does not bring back the previous wording.
// 4. A fully Bad new file is created, maybe empty.
// 5. The fact index keeps a fact of a left-out block, or loses a fact of a written block.
// 6. A restored text (Bad replacement or removal) has no current fact after Accept.
// 7. A fact whose span crosses a kept and a left-out block stays.
// 8. The hash or the line keys in the fact index do not match the written file.
// 9. A Bad line in an index.md changes the guide fingerprints, and the next capture rebuilds with model calls.
// 10. The marks are lost after a page reload.
// 11. A mark on one block also marks the same text in another block.
// 12. Marks of a previous proposal (a rerun) are applied to the new proposal.
// 13. A marks file that does not match after/ is applied.
// 14. A selection across two changes is marked.
// 15. Accept with all parts Bad writes nothing but says "Accepted", or the queue row says "accepted".
// 16. A link to a file that is not written gets no warning, in either direction.
// 17. A heading or a list intro is written with no body, and no warning shows.
// 18. A Bad heading rename leaves facts with the new section title.
// 19. The A key or the guided queue accepts with marks that changed after the Accept panel showed them.
// 20. gcontext accept on the command line ignores the marks.
// 21. A marks save during a capture is lost without a message. (Since 2026-11-16 it saves; during the Accept of its own
//     proposal it is refused with a message.)
// 22. The locked review allows a change of the marks.
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-review-marks-")));
const data = join(run, "data");
mkdirSync(data, { recursive: true });
process.env.GCONTEXT_DATA_DIR = data;
delete process.env.GCONTEXT_MODEL_PROVIDER;

const { diff } = await import("../../src/gateway/proposal/folders.js");
const { fileRecord, hash, load, save, stale } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata, manifest, needsIndexUpdate } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { changesOf, markOf, markProblems, textHash } = await import("../../src/gateway/proposal/changes.js");
const { decisionLock, proposalFiles } = await import("../../src/gateway/proposal/marks.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;
type Ledger = import("../../src/gateway/facts/ledger.js").Ledger;
type Block = import("../../src/gateway/proposal/changes.js").Block;
type Mark = import("../../src/gateway/proposal/changes.js").Mark;

const lines: string[] = [];
let failed = 0;
const covered = new Set<number>();
const check = (failures: number[], name: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  if (ok) failures.forEach((n) => covered.add(n));
  const tag = failures.length ? ` [${failures.join(", ")}]` : "";
  lines.push(`- ${ok ? "PASS" : "FAIL"}${tag}: ${name}${detail ? ` (${detail})` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}${tag}  ${name}${detail ? ` (${detail})` : ""}`);
};
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const write = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const entry = (id: string, file: string, section: string, span: string, status: Entry["status"] = "current"): Entry => ({ id, file, section, fact: span, span, words: [], status });

// ---------- the test handbooks ----------

type Files = Record<string, string>;
// One handbook with a live fact index, and one capture with a fixed proposal (before/, after/, the diff, the facts).
function handbook(name: string, before: Files, after: Files, live: Entry[], proposed: Entry[], pieces: { label: string; operations: object[] }[]) {
  const root = join(run, name), folder = join(root, "handbook"), state = join(data, name);
  for (const [path, text] of Object.entries(before)) write(join(folder, path), text);
  write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" } }, null, 2) + "\n");
  write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));
  const setup = readSetup(name);
  const liveLedger: Ledger = { next: 30, files: {}, entries: live, preparation: indexMetadata(folder, included(setup)) };
  for (const path of Object.keys(before)) if (!path.endsWith("index.md")) liveLedger.files[path] = fileRecord(before[path]!);
  save(join(state, "fact-index", "facts.json"), liveLedger);
  const capture = join(state, "traces", "session-1", "capture-2026-11-11T10-00-00-000");
  const addition = join(capture, "addition");
  for (const [path, text] of Object.entries(before)) write(join(addition, "before", path), text);
  for (const [path, text] of Object.entries(after)) write(join(addition, "after", path), text);
  const proposalLedger: Ledger = { next: 30, files: {}, entries: proposed, preparation: indexMetadata(join(addition, "after")) };
  for (const path of Object.keys(after)) if (!path.endsWith("index.md")) proposalLedger.files[path] = fileRecord(after[path]!);
  save(join(addition, "facts.json"), proposalLedger);
  const changed = Object.keys(after).filter((path) => before[path] !== after[path]).sort();
  writeFileSync(join(addition, "changes.diff"), diff(addition, false));
  writeFileSync(join(addition, "manifest.json"), JSON.stringify(manifest(join(addition, "before"))));
  writeFileSync(join(addition, "inputs.json"), JSON.stringify({ rules: hash(read(join(state, "rules.md"))), settings: hash(read(join(state, "settings.json"))) }));
  writeFileSync(join(addition, "operations.json"), JSON.stringify({ summary: "", errors: [], pieces: pieces.map((piece) => ({ ...piece, summary: "", errors: [] })) }));
  writeFileSync(join(addition, "status.json"), JSON.stringify({ status: "proposed", changed, before: Object.fromEntries(changed.map((path) => [path, before[path] === undefined ? null : hash(before[path]!)])), ledger: hash(read(join(state, "fact-index", "facts.json"))), at: new Date().toISOString() }));
  write(join(capture, "trace.json"), JSON.stringify({ instance: name, id: "session-1/capture-2026-11-11T10-00-00-000", session: "session-1", status: "done" }));
  write(join(capture, "source.json"), JSON.stringify({ id: "session-1", paragraphs: [{ index: 0, text: "Run npm run check before each commit. The laptop restarted. Chrome is found by run.sh.", origin: "proof#0" }], excluded: [] }));
  write(join(capture, "units.json"), JSON.stringify({ sourceId: "session-1", discards: [], lines: { keep: [{ id: "technical-decision", text: "A technical decision, with its reason." }], ban: [] },
    pieces: pieces.map((piece) => ({ id: piece.label, sourceId: "session-1", text: piece.label, line: "technical-decision", from: ["Run npm run check before each commit"] })) }));
  return { name, folder, state, capture, addition };
}

// The main handbook: a replacement, two equal added lines, a heading rename, a replacement in two blocks, a removal, a
// new section with a list intro, a new file, and a link to it in index.md.
const workflowBefore = `# Workflow

## Before a commit

- Keep commits small.
- Write a clear message.

## Tests

Tests run with \`npm test\`.

## Machines

- The laptop needs a restart each week.
- The server runs the viewer.
`;
const workflowAfter = `# Workflow

## Before a commit

- Keep each commit small and focused.
- Write a clear message.
- Run \`npm run check\` before each commit.
- Run \`npm run check\` before each commit.

## Test commands

The E2E proof runs with \`npm run e2e\`.

It needs no model call.

## Machines

- The server runs the viewer.

## Release

Steps before a release:

- Tag the commit.
`;
const indexBefore = "# Handbook\n\n- dev/workflow.md: how to work in this repo.\n";
const indexAfter = "# Handbook\n\n- dev/workflow.md: how to work in this repo.\n- architecture/e2e.md: how the E2E checks find a browser.\n";
const e2eAfter = "## E2E checks\n\n### Browser\n\n- `run.sh` finds Chrome by itself.\n- Mac: Google Chrome.\n";
const W = "dev/workflow.md", E = "architecture/e2e.md";
const live = [
  entry("e1", W, "Before a commit", "Keep commits small."), entry("e2", W, "Before a commit", "Write a clear message."),
  entry("e3", W, "Tests", "Tests run with `npm test`."), entry("e4", W, "Machines", "The laptop needs a restart each week."),
  entry("e5", W, "Machines", "The server runs the viewer."),
];
const proposed = [
  { ...live[0]!, status: "superseded" as const }, live[1]!, { ...live[2]!, status: "superseded" as const }, live[4]!,
  entry("e20", W, "Before a commit", "Keep each commit small and focused."),
  entry("e10", W, "Before a commit", "Run `npm run check` before each commit."), entry("e11", W, "Before a commit", "Run `npm run check` before each commit."),
  entry("e12", W, "Test commands", "The E2E proof runs with `npm run e2e`."), entry("e13", W, "Test commands", "It needs no model call."),
  entry("e14", W, "Release", "Tag the commit."), entry("e15", W, "Release", "Steps before a release:\n\n- Tag the commit."),
  entry("e16", E, "E2E checks > Browser", "`run.sh` finds Chrome by itself."), entry("e17", E, "E2E checks > Browser", "Mac: Google Chrome."),
];
const main = handbook("marks-view", { "index.md": indexBefore, [W]: workflowBefore }, { "index.md": indexAfter, [W]: workflowAfter, [E]: e2eAfter }, live, proposed, [
  { label: "check-before-commit", operations: [{ op: "add", file: W, text: "- Run `npm run check` before each commit." }] },
  { label: "laptop", operations: [{ op: "supersede", id: "e4", file: W }] },
  { label: "e2e-browser", operations: [{ op: "new_file", file: E, text: e2eAfter }, { op: "add", file: "index.md", text: "- architecture/e2e.md: how the E2E checks find a browser." }] },
]);

// The blocks of the main proposal, found by their text.
const blocksOf = (addition: string) => proposalFiles(addition).flatMap((file) => changesOf(file).flatMap((change) => change.blocks ?? []));
const allBlocks = blocksOf(main.addition);
const blockAt = (file: string, text: string, nth = 0) => {
  const found = allBlocks.filter((block) => block.file === file && block.text.includes(text));
  if (!found[nth]) throw new Error(`No block ${nth} with ${text} in ${file}`);
  return found[nth]!;
};
const bad = (block: Block, comment?: string) => markOf(block, "bad", comment);
const good = (block: Block) => markOf(block, "good");

// ---------- the viewer route, with the actions in this process ----------

const route = workspaceRoute(repo, { run: (action, body) => workspaceAction(action, body) });
const server = httpServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async <T = any>(action: string, body: object): Promise<T & { error?: string }> => (await (await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json()) as T & { error?: string };
const at = (target: typeof main) => ({ instance: target.name, dir: target.capture });
type Preview = { hash: string; result: import("../../src/gateway/proposal/changes.js").MarksResult; error?: string };

let previewMarkup = "", nothingMarkup = "", allOutMarkup = "", finalPreview: Preview | null = null, cliOutput = "";
try {
  // ---------- the marks of the main proposal ----------
  const empty = await post("review-marks", at(main));
  check([], "A capture with no marks reads as open, with the hash none", !empty.error && empty.open === true && empty.marks.length === 0 && empty.hash === "none", empty.error);

  const firstRun = blockAt(W, "Run `npm run check`", 0), secondRun = blockAt(W, "Run `npm run check`", 1);
  const linkBlock = blockAt("index.md", "architecture/e2e.md");
  // The other direction of a link: the new file is written, its link in index.md is Bad.
  let saved = await post("review-marks", { ...at(main), marks: [bad(linkBlock)], base: "none" });
  let preview = await post<Preview>("accept-preview", at(main));
  check([16], "A new file that is written, with its link marked Bad, gets a warning", !preview.error && preview.result.warnings.some((item) => item.kind === "link-dropped" && item.target === E && item.file === "index.md"), preview.result?.warnings.map((item) => item.text).join(" | "));

  // The main marks, without the index line: the new file is Bad, its link is not.
  const mainMarks: Mark[] = [
    bad(blockAt(W, "Keep each commit small")), good(firstRun), bad(secondRun, "Repeated line."), bad(blockAt(W, "## Test commands")),
    bad(blockAt(W, "It needs no model call.")), bad(blockAt(W, "The laptop needs a restart")), bad(blockAt(W, "Tag the commit.")),
    ...allBlocks.filter((block) => block.file === E).map((block) => bad(block, "Only one machine.")),
  ];
  saved = await post("review-marks", { ...at(main), marks: mainMarks, base: saved.hash });
  check([], "The server saves the marks and answers their hash", !saved.error && saved.marks.length === mainMarks.length && saved.hash !== "none", saved.error);
  const stored = JSON.parse(read(join(main.capture, "review/marks.json")));
  check([], "marks.json holds the file, the lines, the hash of each line, the mark, and the comment, never a viewer ID",
    stored.marks.every((mark: Mark) => mark.file && mark.first > 0 && mark.last >= mark.first && mark.hashes.length === mark.last - mark.first + 1 && ["good", "bad"].includes(mark.mark)) && !read(join(main.capture, "review/marks.json")).includes("#"));
  check([11], "A mark on one of two equal lines marks that line only", stored.marks.filter((mark: Mark) => mark.file === W && mark.hashes[0] === firstRun.hashes[0]).map((mark: Mark) => `${mark.first}:${mark.mark}`).join() === `${firstRun.first}:good,${secondRun.first}:bad`);

  preview = await post<Preview>("accept-preview", at(main));
  const warnings = preview.result.warnings;
  const missing = warnings.find((item) => item.kind === "link-missing");
  check([16], "index.md links to the new file that is not written: a warning with Mark the link as bad too", !!missing && missing.file === "index.md" && missing.target === E && !!missing.fix?.length, missing?.text);
  check([17], "The list intro with no list under it gets a warning", warnings.some((item) => item.kind === "empty" && item.text.includes("Steps before a release:")), warnings.map((item) => item.text).join(" | "));
  check([], "The panel lists each change as Written, Trimmed, or Not written", preview.result.changes.some((item) => item.outcome === "trimmed") && preview.result.changes.some((item) => item.outcome === "not written") && preview.result.changes.some((item) => item.outcome === "written"),
    preview.result.changes.map((item) => `${item.file}#${item.index} ${item.outcome}`).join(", "));

  // The fix of the warning: the link is Bad too.
  saved = await post("review-marks", { ...at(main), marks: [...mainMarks, ...missing!.fix!], base: saved.hash });
  finalPreview = await post<Preview>("accept-preview", at(main));
  check([16], "After the fix, the link warning is gone", !finalPreview.error && !finalPreview.result.warnings.some((item) => item.kind.startsWith("link")));

  // 10: a new route, as after a page reload, reads the same marks.
  const again = workspaceRoute(repo, { run: (action, body) => workspaceAction(action, body) });
  const reloaded = await new Promise<any>((done) => {
    const other = httpServer((req, res) => { void again(req, res); });
    other.listen(0, "127.0.0.1", async () => {
      const port = (other.address() as { port: number }).port;
      const reply = await (await fetch(`http://127.0.0.1:${port}/workspace/review-marks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(at(main)) })).json();
      other.close(); done(reply);
    });
  });
  check([10], "After a reload, the marks and their hash are the same", reloaded.hash === saved.hash && reloaded.marks.length === saved.marks.length);

  // 14: a mark on lines of two blocks or two changes is refused.
  // The lines from the first added line of one change to the heading of the next change, with their true hashes.
  const lastLine = blockAt(W, "## Test commands").last;
  const lines14 = read(join(main.addition, "after", W)).split("\n").slice(firstRun.first - 1, lastLine);
  const acrossReply = await post("review-marks", { ...at(main), marks: [{ ...bad(firstRun), last: lastLine, hashes: lines14.map(textHash) }], base: saved.hash });
  check([14], "A mark across two changes is refused, and the marks do not change", !!acrossReply.error && (await post("review-marks", at(main))).hash === saved.hash, acrossReply.error);
  check([14], "The change split refuses a range that is not one block", markProblems(proposalFiles(main.addition), [{ ...bad(firstRun), last: secondRun.last, hashes: [...firstRun.hashes, ...secondRun.hashes] }]).length === 1);

  // 13: a mark whose hashes do not match after/ is refused; a marks file with a wrong hash is refused at read and at Accept.
  const wrong = await post("review-marks", { ...at(main), marks: [{ ...bad(firstRun), hashes: ["0000000000"] }], base: saved.hash });
  check([13], "A mark whose line hash does not match after/ is refused", !!wrong.error && wrong.error.includes("does not match"), wrong.error);

  // 21: since the viewer review, item 5 (2026-11-16): a save while a capture holds the lock of the handbook saves (a
  // capture never blocks a mark). A save while the Accept of this same proposal runs (the lock of the decision) is
  // refused with a message, and nothing changes.
  const lock = join(main.state, "lock");
  writeFileSync(lock, JSON.stringify({ pid: process.pid, time: new Date().toISOString(), trace: "session-2/capture" }));
  const during = await post("review-marks", { ...at(main), marks: saved.marks, base: saved.hash });
  renameSync(lock, `${lock}.proof`);
  check([21], "A marks save during a capture of the handbook saves, and the marks stay as they were", !during.error && during.hash === saved.hash, during.error);
  const decision = decisionLock(main.capture);
  writeFileSync(decision, JSON.stringify({ pid: process.pid, time: new Date().toISOString(), trace: "Accept" }));
  const underAccept = await post("review-marks", { ...at(main), marks: [], base: saved.hash });
  renameSync(decision, `${decision}.proof`);
  check([21], "A marks save during the Accept of its own proposal is refused with a message, and the saved marks stay", !!underAccept.error && underAccept.error.includes("not saved") && (await post("review-marks", at(main))).hash === saved.hash, underAccept.error);

  // Why on more scopes: the evidence takes a list of blocks. A read, no model call.
  const ref = (block: Block) => ({ file: block.file, side: block.side, first: block.first, last: block.last, hashes: block.hashes });
  const changeWhy = await post("review-prompt", { ...at(main), kind: "explain", selection: { blocks: [ref(firstRun), ref(secondRun)] } });
  const fileWhy = await post("review-prompt", { ...at(main), kind: "explain", selection: { blocks: allBlocks.filter((block) => block.file === E).map(ref) } });
  const removedWhy = await post("review-prompt", { ...at(main), kind: "explain", selection: { blocks: [ref(blockAt(W, "The laptop needs a restart"))] } });
  const twoFiles = await post("review-prompt", { ...at(main), kind: "explain", selection: { blocks: [ref(firstRun), ref(linkBlock)] } });
  check([], "Ask why takes the blocks of a change, of a file, and of removed text, with the pieces that wrote them; no model call",
    !changeWhy.error && changeWhy.fixed.includes("check-before-commit") && !fileWhy.error && fileWhy.fixed.includes("e2e-browser") && !removedWhy.error && removedWhy.fixed.includes("\"removed\":true") && removedWhy.fixed.includes("laptop") && !!twoFiles.error,
    [changeWhy.error, fileWhy.error, removedWhy.error].filter(Boolean).join(" | "));
  check([], "The prompt text of Ask why stays in explain.md", changeWhy.instructions === read(join(repo, "src/gateway/review/explain.md")).replace(/\n$/, "") || changeWhy.instructions === read(join(repo, "src/gateway/review/explain.md")));

  // 19: Accept without the hash, or with an old hash, is refused.
  const noHash = await post("addition-accept", at(main));
  const oldHash = await post("addition-accept", { ...at(main), marks: preview.hash });
  check([19], "Accept with no marks hash, or with the hash of older marks, is refused and writes nothing",
    !!noHash.error && !!oldHash.error && oldHash.error.includes("marks changed") && read(join(main.folder, W)) === workflowBefore && !existsSync(join(main.folder, E)), oldHash.error);

  // ---------- Accept through the viewer action ----------
  const accepted = await post("addition-accept", { ...at(main), marks: finalPreview.hash });
  check([], "Accept with the hash of the Accept panel writes", !accepted.error && accepted.status === "accepted", accepted.error);
  const written = read(join(main.folder, W));
  check([1], "No Bad block is in the handbook", !written.includes("Keep each commit small") && written.split("Run `npm run check`").length === 2 && !written.includes("## Test commands") && !written.includes("It needs no model call.") && !written.includes("Tag the commit."));
  check([2], "Every block that is not Bad is written", written.includes("- Run `npm run check` before each commit.") && written.includes("The E2E proof runs with `npm run e2e`.") && written.includes("## Release") && written.includes("Steps before a release:") && written.includes("- Write a clear message."));
  check([3], "A Bad replacement brings back the previous wording; a partly Bad replacement does not", written.includes("- Keep commits small.") && written.includes("## Tests\n") && !written.includes("Tests run with `npm test`."));
  check([], "A Bad removal keeps the old text", written.includes("- The laptop needs a restart each week.\n- The server runs the viewer."));
  check([], "The trimmed file has no double blank line and one end of line", !written.includes("\n\n\n") && written.endsWith(":\n") && !written.endsWith("\n\n"));
  check([4], "The fully Bad new file is not created", !existsSync(join(main.folder, E)));
  check([9], "index.md stays as it was: its Bad line is not written", read(join(main.folder, "index.md")) === indexBefore);
  const ledger = load(join(main.state, "fact-index", "facts.json"))!;
  const current = ledger.entries.filter((item) => item.status === "current");
  const ids = current.map((item) => item.id).sort();
  check([5], "The fact index keeps the facts of the written blocks only", ids.join() === ["e1", "e10", "e12", "e2", "e4", "e5"].sort().join() && current.every((item) => written.includes(item.span)), ids.join(", "));
  check([5], "No fact of the new file that is not written, and no record of it", !ledger.entries.some((item) => item.file === E) && !ledger.files[E]);
  check([6], "The restored texts have their live facts back, as current", current.some((item) => item.id === "e1" && item.span === "Keep commits small.") && current.some((item) => item.id === "e4"));
  check([7], "A fact whose span crosses a kept and a left-out block is dropped", !ledger.entries.some((item) => item.id === "e15"));
  check([18], "A Bad heading rename: the kept fact under it has the old section title", current.find((item) => item.id === "e12")?.section === "Tests", current.find((item) => item.id === "e12")?.section);
  check([8], "The hash and the line keys of the written file match the fact index", ledger.files[W]?.hash === fileRecord(written).hash && JSON.stringify(ledger.files[W]?.lines) === JSON.stringify(fileRecord(written).lines) && stale(main.folder, ledger).changed.length === 0);
  const guides = indexMetadata(main.folder, included(readSetup(main.name))).guides;
  check([9], "The guide fingerprints come from the written handbook, so the next capture needs no build", JSON.stringify(ledger.preparation?.guides) === JSON.stringify(guides) && needsIndexUpdate(main.name) === false);
  const status = JSON.parse(read(join(main.addition, "status.json")));
  check([], "status.json records the written files and the left-out parts with their comments", status.status === "accepted" && JSON.stringify(status.written) === JSON.stringify([W]) && status.left_out.length === finalPreview.result.leftOut.length && status.left_out.some((part: { comment?: string }) => part.comment === "Repeated line."));

  // 22: after Accept the marks are read only.
  const lockedRead = await post("review-marks", at(main));
  const lockedSave = await post("review-marks", { ...at(main), marks: [], base: lockedRead.hash });
  check([22], "After Accept the marks read as closed, and a save is refused", lockedRead.open === false && lockedRead.marks.length > 0 && !!lockedSave.error && read(join(main.capture, "review/marks.json")).includes("Repeated line."), lockedSave.error);
  const lockedWhy = await post("review-prompt", { ...at(main), kind: "explain", selection: { blocks: [ref(firstRun)] } });
  check([], "After Accept, Why still reads its prompt", !lockedWhy.error);

  // ---------- the guided queue ----------
  const notesBefore = "# Notes\n\n- One.\n";
  const notesAfter = "# Notes\n\n- One.\n- Two.\n- Three.\n";
  const queued = handbook("marks-queue", { "index.md": "# Q\n\n- notes.md: notes.\n", "notes.md": notesBefore }, { "index.md": "# Q\n\n- notes.md: notes.\n", "notes.md": notesAfter },
    [entry("e1", "notes.md", "", "One.")], [entry("e1", "notes.md", "", "One."), entry("e2", "notes.md", "", "Two."), entry("e3", "notes.md", "", "Three.")],
    [{ label: "notes", operations: [{ op: "add", file: "notes.md", text: "- Two.\n- Three." }] }]);
  writeFileSync(join(queued.state, "guided-queue.json"), JSON.stringify({ id: "proof-queue", state: "running", guided: { schema: 1, instance: queued.name, revision: 1, cursor: 0, phase: "review", paused: false }, queue: [{ input: "proof-input", path: "proof-record", name: "Notes session", state: "done", outcome: "proposed", dir: queued.capture }] }));
  const qBlocks = blocksOf(queued.addition);
  const two = qBlocks.find((block) => block.text === "- Two.")!, three = qBlocks.find((block) => block.text === "- Three.")!;
  let qSaved = await post("review-marks", { ...at(queued), marks: [bad(two)], base: "none" });
  const shown = await post<Preview>("accept-preview", at(queued));
  qSaved = await post("review-marks", { ...at(queued), marks: [bad(two), good(three)], base: qSaved.hash });
  const decide = async (marks: string) => {
    const job = await post("queue-current", { instance: queued.name });
    return post("queue-decide", { instance: queued.name, id: job.id, revision: job.guided.revision, input: "proof-input", path: "proof-record", dir: queued.capture, choice: "accept", marks });
  };
  let job = await decide(shown.hash);
  check([19], "The guided queue refuses Accept with marks that changed after the Accept panel showed them", job.queue?.[0]?.outcome === "proposed" && /marks changed/.test(job.guided?.error ?? "") && read(join(queued.folder, "notes.md")) === notesBefore, job.guided?.error);
  qSaved = await post("review-marks", { ...at(queued), marks: [bad(two), bad(three)], base: qSaved.hash });
  const nothing = await post<Preview>("accept-preview", at(queued));
  job = await decide(nothing.hash);
  check([15], "All parts Bad: the panel says Nothing to write, Accept is refused, and the queue row is not accepted",
    nothing.result.nothing === true && job.queue?.[0]?.outcome === "proposed" && /Nothing to write/.test(job.guided?.error ?? "") && JSON.parse(read(join(queued.addition, "status.json"))).status === "proposed", job.guided?.error);
  qSaved = await post("review-marks", { ...at(queued), marks: [bad(two)], base: qSaved.hash });
  const ready = await post<Preview>("accept-preview", at(queued));
  job = await decide(ready.hash);
  check([1, 2], "The guided queue accepts with the shown marks: the Bad line is left out", job.queue?.[0]?.outcome === "accepted" && read(join(queued.folder, "notes.md")) === "# Notes\n\n- One.\n- Three.\n", read(join(queued.folder, "notes.md")).replace(/\n/g, "\\n"));

  // 12: the marks of another proposal are refused.
  const other = handbook("marks-rerun", { "index.md": "# R\n\n- notes.md: notes.\n", "notes.md": notesBefore }, { "index.md": "# R\n\n- notes.md: notes.\n", "notes.md": "# Notes\n\n- One.\n- Four.\n" },
    [entry("e1", "notes.md", "", "One.")], [entry("e1", "notes.md", "", "One."), entry("e4", "notes.md", "", "Four.")], [{ label: "notes", operations: [{ op: "add", file: "notes.md", text: "- Four." }] }]);
  cpSync(join(queued.capture, "review/marks.json"), join(other.capture, "review/marks.json"));
  const foreignRead = await post("review-marks", at(other));
  const foreignPreview = await post("accept-preview", at(other));
  check([12], "The marks file of another proposal is refused at read and in the Accept panel, which Accept reads too", !!foreignRead.error && foreignRead.error.includes("another proposal") && !!foreignPreview.error, foreignRead.error);
  // 13: a marks file of this proposal with a line hash that does not match after/.
  const otherBlock = blocksOf(other.addition)[0]!;
  writeFileSync(join(other.capture, "review/marks.json"), JSON.stringify({ version: 1, proposal: textHash(read(join(other.addition, "changes.diff"))), marks: [{ ...bad(otherBlock), hashes: ["00000000000000"] }] }));
  const badFile = await post("accept-preview", at(other));
  check([13], "A marks file that does not match after/ is refused, and Accept writes nothing", !!badFile.error && badFile.error.includes("do not match") && read(join(other.folder, "notes.md")) === notesBefore, badFile.error);
  writeFileSync(join(other.capture, "review/change.json"), JSON.stringify({ id: "rule-1", status: "done" }));
  const rerunSave = await post("review-marks", { ...at(other), marks: [] });
  check([12], "A previous proposal (a rerun replaced it) refuses a save of marks", !!rerunSave.error, rerunSave.error);

  // ---------- the command ----------
  const cli = handbook("marks-cli", { "index.md": "# C\n\n- notes.md: notes.\n", "notes.md": notesBefore }, { "index.md": "# C\n\n- notes.md: notes.\n", "notes.md": notesAfter },
    [entry("e1", "notes.md", "", "One.")], [entry("e1", "notes.md", "", "One."), entry("e2", "notes.md", "", "Two."), entry("e3", "notes.md", "", "Three.")],
    [{ label: "notes", operations: [{ op: "add", file: "notes.md", text: "- Two.\n- Three." }] }]);
  const cBlocks = blocksOf(cli.addition);
  await post("review-marks", { ...at(cli), marks: [bad(cBlocks.find((block) => block.text === "- Three.")!, "Not needed.")], base: "none" });
  const command = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "accept", cli.name, "session-1/capture-2026-11-11T10-00-00-000"], { cwd: run, env: { ...process.env, GCONTEXT_DATA_DIR: data }, encoding: "utf8" });
  cliOutput = `${command.stdout}${command.stderr}`;
  check([20], "gcontext accept writes without the Bad line and prints the left-out part with its comment",
    command.status === 0 && read(join(cli.folder, "notes.md")) === "# Notes\n\n- One.\n- Two.\n" && cliOutput.includes("Left out") && cliOutput.includes("- Three.") && cliOutput.includes("(comment: Not needed.)"), cliOutput.trim().replace(/\n/g, " / "));

  // ---------- the viewer views, rendered from the results ----------
  const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
  try {
    const views = await vite.ssrLoadModule("/src/review-marks.tsx");
    const none = () => {};
    previewMarkup = renderToStaticMarkup(h(views.AcceptView, { preview, busy: false, error: null, onAccept: none, onFix: none, onClose: none }));
    nothingMarkup = renderToStaticMarkup(h(views.AcceptView, { preview: nothing, busy: false, error: null, onAccept: none, onClose: none }));
    check([16, 17], "The Accept panel shows Written, Trimmed, Not written, the warnings, and Mark the link as bad too",
      previewMarkup.includes(">Trimmed<") && previewMarkup.includes(">Not written<") && previewMarkup.includes(">Written<") && previewMarkup.includes("Mark the link as bad too") && previewMarkup.includes("Steps before a release:") && previewMarkup.includes("Accept and write"));
    check([15], "All parts Bad: the button of the panel says Nothing to write and is off", /<button[^>]*disabled=""[^>]*data-accept-write=""|<button[^>]*data-accept-write=""[^>]*disabled=""/.test(nothingMarkup) && nothingMarkup.includes("Nothing to write"));
    const mark = (value: string | null) => () => value;
    const six = Array.from({ length: 6 }, () => firstRun);
    let n = 0;
    const words = views.triggerWords(six, () => (n++ % 3 === 0 ? "bad" : null), false);
    check([], "The button of a change carries its mark: Out, Good, Not written, and 2 of 6 lines out",
      views.triggerWords([firstRun], mark("bad"), false).text === "Out" && views.triggerWords([firstRun], mark("good"), false).text === "Good" && views.triggerWords([firstRun], mark("bad"), true).text === "Not written" && words.text === "2 of 6 lines out", words.text);
    // The viewer review, 2026-11-15, item 10: one count, one click to undo, no dead end, no Learn rules.
    const count = views.acceptCount({ lines: 2, badLines: 1 });
    check([], "The dock has one count: the Accept button says writes 1 of 2 lines, and no count when no line is out",
      count === "1 of 2 lines" && views.acceptCount({ lines: 2, badLines: 0 }) === null, String(count));
    check([], "A click on an Out or a Good button (a change or a file) opens its panel with Undo; a mixed or unmarked button opens the bar; a locked review opens the bar",
      views.clickKind("bad", true) === "bad" && views.clickKind("good", true) === "good" && views.clickKind("mixed", true) === "bar" && views.clickKind(null, true) === "bar" && views.clickKind("bad", false) === "bar");
    const texts = [views.markText("good", false, false), views.markText("bad", false, false), views.markText("bad", true, false), views.markText("bad", false, true)];
    check([], "The Good and Bad panels say only what Accept does, with no Learn rules", texts[0] === "Written at Accept." && texts[1] === "Not written at Accept." && texts.every((text: string) => !/Learn rules/.test(text)), texts.join(" | "));
    const page = await vite.ssrLoadModule("/src/capture-page.tsx");
    allOutMarkup = renderToStaticMarkup(h(page.AllOutState, {}));
    check([15], "All parts Bad: the dock says Every part is out, and that Reject keeps the marks", allOutMarkup.includes("Every part is out") && allOutMarkup.includes("Reject keeps your marks and the reasons."), allOutMarkup);
  } finally { await vite.close(); }
} catch (error) {
  failed++;
  lines.push(`- FAIL: the proof stopped: ${error instanceof Error ? error.stack : String(error)}`);
  console.log(error);
} finally { server.close(); }

// ---------- the artifact ----------
const notCovered = Array.from({ length: 22 }, (_, i) => i + 1).filter((n) => !covered.has(n));
const artifact = `# Review marks proof

Run by \`npm run e2e:review-marks\`. Three test handbooks with fixed proposals in a temporary data folder
(\`${run}\`). No model call: Ask why is checked by its prompt read only.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}. Failures of the plan checked: ${[...covered].sort((a, b) => a - b).join(", ")}.${notCovered.length ? ` Not checked: ${notCovered.join(", ")}.` : ""}

## Checks

${lines.join("\n")}

## The Accept panel of the main proposal, after the link fix

${finalPreview ? "" : "Not read."}
\`\`\`json
${JSON.stringify(finalPreview?.result.changes.map((item) => ({ file: item.file, change: item.index, outcome: item.outcome, bad: item.bad, blocks: item.blocks })) ?? [], null, 2)}
\`\`\`

## dev/workflow.md after Accept

\`\`\`markdown
${read(join(main.folder, W))}\`\`\`

## gcontext accept

\`\`\`
${cliOutput.trim()}
\`\`\`
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/review-marks.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/review-marks.md`);
process.exit(failed ? 1 : 0);
