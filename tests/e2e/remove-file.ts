// The proof of remove_file: a proposal can remove a whole file, also a
// guide (index.md), and an update with no fact id and empty new text removes the text of its span, such as the line of
// a guide that links to the removed file.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. The update with empty text of a guide line is refused ("The change has no new text."), as before 2026-11-14.
//  2. remove_file is refused or unknown ("Code does not know this kind of change."), so nothing changes.
//  3. The proposal does not show the removed file: it is not in status.json "changed", the diff has no "deleted file",
//     or the path of the file in the diff is wrong (git names a removed file a/before/<path> b/before/<path>).
//  4. The review does not show the old text of the removed file: no removal passage, an incomplete passage, no old text
//     in the operation of the review, or the viewer file shows it as a plain document.
//  5. Something changes in the handbook or in the fact index before Accept.
//  6. Accept does not remove the file, leaves the empty folder, or leaves the link line in the root index.md.
//  7. Accept leaves a fact of a removed file in the fact index, or its file record, or the fact index needs a build after it.
//  8. Accept removes a folder that still holds a file, or a file that the proposal did not remove.
//  9. Reject changes the handbook or the fact index.
// 10. A remove_file of a missing file, of ../x, of an absolute path, of the root index.md, of a hidden file, of a file
//     that the settings exclude, or of a file with a protected line is not refused, or is refused with no clear reason.
// 11. An operation after a remove_file on the same file applies.
// 12. An update by fact id with empty text removes the fact (the choice: it stays refused, supersede removes a fact).
// 13. A refusal stops the other operations of the same answer.
// 14. The prompt does not tell the model about remove_file or the empty update.
// 15. The proof makes a model call, or writes outside its temporary folder.
// 16. The Accept panel says "Written" for a removed file or a removed line, so the person cannot see what Accept does.
//
// The model runner is the stub runner (src/models/stub.ts): a fixed answer for each request, no model call. The
// embeddings of the fact index run with the local model of embed.py (no Claude call), with the caches of tests/e2e/runs/cache.
//
//   npm run e2e:remove-file   writes tests/e2e/artifacts/remove-file.md. Exit 0 only when every check passes.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-remove-file-")));
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "removes", folder = join(run, "handbooks", name), state = join(data, name);
const stubKeys = join(run, "model-calls.txt"), claudeCalls = join(run, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const calls = () => read(stubKeys).split("\n").filter(Boolean).map((line) => line.split("\t")[1] ?? "");

// A fake claude command: it records each call. The stub runner must never call it.
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});

const { fileRecord, load, save } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata, needsIndexUpdate } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { proposalFiles } = await import("../../src/gateway/proposal/marks.js");
const { filePassages, markOf, markResult } = await import("../../src/gateway/proposal/changes.js");
const { operations: operationsText } = await import("../../src/gateway/proposal/operations.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;
type Ledger = import("../../src/gateway/facts/ledger.js").Ledger;

// ---------- the test handbook: the wifi-fix case, with a fact index that is up to date ----------

const WIFI_LINK = "- [Wi-Fi fix](modules/wifi-fix/index.md): how to fix the Wi-Fi of the laptop. Deprecated.";
const PRINTER_LINK = "- [Printer](modules/printer/index.md): how to use the printer of the office.";
const ROOT = `# removes

The guides of this handbook.

- [notes.md](notes.md): the notes of the team.
${WIFI_LINK}
${PRINTER_LINK}
- [keep.md](keep.md): the lines that stay.
`;
// The guide of the module: 40 lines of content, and no other file in its folder.
const WIFI = `# Wi-Fi fix\n\nThe steps to fix the Wi-Fi of the laptop.\n\n${Array.from({ length: 36 }, (_, index) => `- Step ${index + 1}: check the Wi-Fi setting number ${index + 1}.`).join("\n")}\n`;
const PRINTER = "# Printer\n\n- The printer needs the blue cable.\n- The toner is in the second drawer.\n";
const NOTES = "# Notes\n\n- The wifi-fix module is deprecated since November.\n- The printer guide is old.\n- The standup is on Monday at 9:00.\n";
const OLD = "# Wi-Fi notes\n\n- The Wi-Fi router restarts at night.\n- The Wi-Fi password is in the vault.\n";
const KEEP = "# Keep\n\n- Keep: the office opens at 8:00.\n";
const SECRET = "# Secret\n\n- A private line.\n";
const files: Record<string, string> = {
  "index.md": ROOT, "modules/wifi-fix/index.md": WIFI, "modules/printer/index.md": PRINTER, "notes.md": NOTES,
  "old/wifi-notes.md": OLD, "keep.md": KEEP, "private/secret.md": SECRET, ".hidden.md": "# Hidden\n",
};
for (const [path, text] of Object.entries(files)) write(join(folder, path), text);
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" }, exclude: ["private/"], protect: ["^- Keep:"] }, null, 2) + "\n");
write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));
const entry = (id: string, file: string, section: string, span: string): Entry => ({ id, file, section, fact: span, span, words: [], status: "current" });
const facts: Entry[] = [
  entry("n1", "notes.md", "Notes", "The wifi-fix module is deprecated since November."),
  entry("n2", "notes.md", "Notes", "The printer guide is old."),
  entry("n3", "notes.md", "Notes", "The standup is on Monday at 9:00."),
  entry("o1", "old/wifi-notes.md", "Wi-Fi notes", "The Wi-Fi router restarts at night."),
  entry("o2", "old/wifi-notes.md", "Wi-Fi notes", "The Wi-Fi password is in the vault."),
  entry("k1", "keep.md", "Keep", "Keep: the office opens at 8:00."),
];
const ledger: Ledger = {
  next: 1, entries: facts, preparation: indexMetadata(folder, included(readSetup(name))),
  files: { "notes.md": fileRecord(NOTES), "old/wifi-notes.md": fileRecord(OLD), "keep.md": fileRecord(KEEP) },
};
save(join(state, "fact-index", "facts.json"), ledger);

// A copy of every file of the handbook folder, and the fact index, to compare.
const snapshot = (root = folder, prefix = ""): Record<string, string> => Object.fromEntries(readdirSync(join(root, prefix)).flatMap((entryName) => {
  const path = prefix ? `${prefix}/${entryName}` : entryName;
  return statSync(join(root, path)).isDirectory() ? [[`${path}/`, ""], ...Object.entries(snapshot(root, path))] : [[path, readFileSync(join(root, path), "utf8")]];
}));
const same = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(a) === JSON.stringify(b);
const factIndex = () => read(join(state, "fact-index", "facts.json"));

// ---------- the checks ----------

const lines: string[] = [];
const covered = new Set<number>();
let failed = 0;
const check = (ways: number[], title: string, ok: boolean, detail = "") => {
  if (!ok) failed++; else ways.forEach((way) => covered.add(way));
  lines.push(`- ${ok ? "PASS" : "FAIL"}${ways.length ? ` [${ways.join(", ")}]` : ""}: ${title}${detail ? ` (${detail})` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${title}${detail ? ` (${detail})` : ""}`);
};
const act = async (action: string, body: object): Promise<any> => {
  try { return await workspaceAction(action, body); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};
// A request through Ask, with a fixed answer for its one call. It answers the folder of the capture.
const request = async (words: string, answer: object): Promise<{ dir: string; error?: string }> => {
  write(join(replies, "request.txt"), JSON.stringify(answer));
  const asked = await act("request-create", { instance: name, text: words });
  const capture = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  return { dir: capture.dir ?? "", ...(capture.error || asked.error ? { error: capture.error ?? asked.error } : {}) };
};

check([], "The fact index of the test handbook is up to date, so a capture makes no build call", !needsIndexUpdate(name));

// 1. The prompt.
const listed = operationsText(true);
check([14], "The operations of the prompt list remove_file, the empty update, and the line for a subject that goes",
  listed.includes('{"op": "remove_file", "file": "<path>"}') && listed.includes("An empty new_text removes that text.") && listed.includes("When a subject goes from the handbook, remove its files with remove_file"));
const requestPrompt = read(join(repo, "src/gateway/proposal/addition-request.md"));
check([14], "The request prompt names the empty update for a line with no fact id", requestPrompt.includes("or an update with empty new_text when it has no fact id"));

// 2. The wifi-fix request: the proposal.
const WORDS = "remove the entries for the wifi-fix, id deprecated";
const ACCEPT_ANSWER = { operations: [
  { op: "remove_file", file: "modules/wifi-fix/index.md" },
  { op: "update", file: "index.md", span: `\n${WIFI_LINK}`, new_text: "" },
  { op: "remove_file", file: "old/wifi-notes.md" },
  { op: "supersede", id: "n1" },
  { op: "add", file: "modules/wifi-fix/index.md", text: "- One more step." },
], summary: "The Wi-Fi fix module and its notes are gone, with the link to them." };
const handbookBefore = snapshot(), indexBefore = factIndex();
const before = calls().length;
const first = await request(WORDS, ACCEPT_ANSWER);
const dir = first.dir;
check([15], "The capture of the request makes exactly one model call, the request call, and no claude -p call", calls().slice(before).join(",") === "request" && !existsSync(claudeCalls), calls().slice(before).join(", ") || first.error || "none");
const status = dir ? json(join(dir, "addition", "status.json")) : {};
const ops = dir ? json(join(dir, "addition", "operations.json")).pieces?.[0]?.operations ?? [] : [];
const describe = (list: any[]) => list.map((item) => `${item.op} ${item.file ?? item.id}${item.refused ? ` refused: ${item.refused}` : ""}`).join("; ");
check([1, 2, 13], "The two remove_file, the empty update of the root index.md, and the supersede apply",
  ops.length === 5 && ops.slice(0, 4).every((item: any) => !item.refused), describe(ops));
check([11, 13], "The add to the removed modules/wifi-fix/index.md after its remove_file is refused, and the operations before it stay",
  /^The add to modules\/wifi-fix\/index\.md: The file modules\/wifi-fix\/index\.md is removed by an earlier change of this proposal\.$/.test(ops[4]?.refused ?? ""), ops[4]?.refused);
check([3], "The proposal is proposed and changes the root index.md, the two removed files, and notes.md",
  status.status === "proposed" && JSON.stringify(status.changed) === JSON.stringify(["index.md", "modules/wifi-fix/index.md", "notes.md", "old/wifi-notes.md"]), `${status.status}, ${JSON.stringify(status.changed)}`);
const diff = read(join(dir, "addition", "changes.diff"));
check([3], "changes.diff shows the removed guide as a deleted file with all its old lines, and the link line as removed",
  /diff --git a\/before\/modules\/wifi-fix\/index\.md b\/before\/modules\/wifi-fix\/index\.md\ndeleted file mode/.test(diff)
  && WIFI.trimEnd().split("\n").every((line) => diff.includes(`\n-${line}\n`) || diff.endsWith(`\n-${line}`)) && diff.includes(`\n-${WIFI_LINK}\n`));
const proposal = dir ? proposalFiles(join(dir, "addition")) : [];
const wifiFile = proposal.find((file) => file.path === "modules/wifi-fix/index.md");
const passages = wifiFile ? filePassages(wifiFile) : { passages: [], complete: false, problem: "no file" };
check([3, 4], "The proposal files name the removed guide by its path, and its changes are one complete removal with the whole old text",
  !!wifiFile && proposal.every((file) => !file.path.startsWith("before/") && !file.path.startsWith("after/")) && passages.complete && passages.passages.length === 1
  && passages.passages[0]!.change === "removal" && passages.passages[0]!.old === WIFI && (passages.passages[0]!.blocks ?? []).length === 38,
  `${proposal.map((file) => file.path).join(", ")}; ${passages.passages.length} passages, complete ${passages.complete}, ${(passages.passages[0]?.blocks ?? []).length} blocks`);
const review = await act("addition-review", { instance: name, dir });
const reviewed = (review.pieces?.[0]?.operations ?? []).find((item: any) => item.op === "remove_file" && item.file === "modules/wifi-fix/index.md");
check([4], "The review of the server gives the remove_file as applied, with the old text of the file and no new line",
  !review.error && !!reviewed && reviewed.applied && reviewed.old === WIFI.trimEnd() && reviewed.lines.length === 0, review.error ?? JSON.stringify(reviewed).slice(0, 160));

// The file of the proposal pane of the viewer, from the capture folder as the viewer reads it.
let markup = "", removedModel: any = null;
const nodeReader = {
  list: async (path: string) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }).map((item) => ({ name: item.name, isDirectory: item.isDirectory() })) : null),
  read: async (path: string) => (existsSync(path) && statSync(path).isFile() ? readFileSync(path, "utf8") : null),
  lock: async () => null,
};
let acceptMarkup = "";
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const loader = await vite.ssrLoadModule("/src/loader.ts");
  const views = await vite.ssrLoadModule("/src/handbook-review.tsx");
  const capture = await loader.loadCapture(nodeReader, dir);
  const models = views.handbookReviewFiles(capture, null);
  removedModel = models.find((model: any) => model.path === "modules/wifi-fix/index.md") ?? null;
  if (removedModel) markup = renderToStaticMarkup(h(views.ReviewFileView, { model: removedModel, showSource: false, showContext: false, onToggleSource: () => {}, onToggleContext: () => {} }));
  const marksView = await vite.ssrLoadModule("/src/review-marks.tsx");
  acceptMarkup = renderToStaticMarkup(h(marksView.AcceptView, { preview: { hash: "x", result: markResult(proposal, []) }, busy: false, error: null, onAccept: () => {}, onClose: () => {} }));
} catch (error) { markup = `error: ${error instanceof Error ? error.message : String(error)}`; }
finally { await vite.close(); }
check([4], "The viewer shows the removed guide as a removed document, with its old text as removed content",
  removedModel?.removed === true && removedModel?.complete === true && markup.includes('aria-label="Removed document"') && markup.includes("data-file-removed"),
  markup.startsWith("error") ? markup : `removed ${removedModel?.removed}, ${markup.length} characters`);
check([4], "The viewer markup holds the old lines of the removed guide", markup.includes("Step 1: check the Wi-Fi setting number 1.") && markup.includes("Step 36: check the Wi-Fi setting number 36."));
// The first capture embeds the facts of the new test index (its vectors and their mark), so the facts and the file
// records are compared, not the whole file.
const factsOf = (text: string) => { const value = JSON.parse(text); return JSON.stringify({ entries: value.entries.map(({ words, ...rest }: Entry) => rest), files: value.files }); };
check([5], "Nothing in the handbook changes before Accept", same(snapshot(), handbookBefore));
check([5], "The facts and the file records of the fact index do not change before Accept: the facts of the removed files stay until Accept", factsOf(factIndex()) === factsOf(indexBefore));

// A Bad mark on every block of the removed guide keeps it: Accept would not remove it. With no mark, Accept removes it.
const bad = (passages.passages[0]?.blocks ?? []).map((block) => markOf(block, "bad"));
const kept = markResult(proposal, bad).files.find((file) => file.path === "modules/wifi-fix/index.md");
const plain = markResult(proposal, []).files.find((file) => file.path === "modules/wifi-fix/index.md");
check([4], "The marks of the review work on a removed file: with every block Bad it is not written (it stays), with no mark it is written (removed)",
  kept?.outcome === "not written" && kept.text === null && plain?.outcome === "written" && plain.text === null, `${kept?.outcome}, ${plain?.outcome}`);

const acceptRows = [...acceptMarkup.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((match) => match[1]!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
check([16], "The Accept panel says Removed for the removed guide (the whole file) and for the removed link line, never Written",
  acceptRows.some((row) => row.startsWith("Removed modules/wifi-fix/index.md The whole file")) && acceptRows.some((row) => row.startsWith("Removed index.md")) && !acceptRows.some((row) => row.startsWith("Written")),
  acceptRows.join(" | ") || acceptMarkup.slice(0, 200));

// 3. Accept.
const accepted = await act("addition-accept", { instance: name, dir });
const handbookAfter = snapshot();
check([6], "Accept removes modules/wifi-fix/index.md and its empty folder, and old/wifi-notes.md and its empty folder",
  accepted.status === "accepted" && !existsSync(join(folder, "modules/wifi-fix")) && !existsSync(join(folder, "old")), accepted.error ?? JSON.stringify(json(join(dir, "addition", "status.json")).removed));
check([6], "Accept removes the link line from the root index.md, and leaves its other lines with no extra blank line",
  read(join(folder, "index.md")) === ROOT.replace(`${WIFI_LINK}\n`, ""), JSON.stringify(read(join(folder, "index.md"))));
check([8], "Accept keeps the folder modules/ with the printer guide, and every file the proposal did not change",
  read(join(folder, "modules/printer/index.md")) === PRINTER && read(join(folder, "keep.md")) === KEEP && read(join(folder, "private/secret.md")) === SECRET && read(join(folder, ".hidden.md")) === "# Hidden\n"
  && read(join(folder, "notes.md")) === NOTES.replace("- The wifi-fix module is deprecated since November.\n", ""));
check([6], "status.json of the proposal names the removed files", JSON.stringify(json(join(dir, "addition", "status.json")).removed) === JSON.stringify(["modules/wifi-fix/index.md", "old/wifi-notes.md"]));
const index = load(join(state, "fact-index", "facts.json"))!;
check([7], "The fact index has no fact and no file record of the removed files, and keeps the other facts",
  !index.entries.some((item) => item.file === "old/wifi-notes.md" || item.file.startsWith("modules/wifi-fix/")) && !index.files["old/wifi-notes.md"]
  && index.entries.some((item) => item.id === "n2" && item.status === "current") && index.entries.some((item) => item.id === "k1" && item.status === "current"),
  index.entries.map((item) => `${item.id} ${item.file} ${item.status}`).join(" | "));
check([7], "The fact index stays up to date after Accept, so the next capture makes no build call", !needsIndexUpdate(name));

// 4. A second request with the refusals, then Reject.
const REJECT_ANSWER = { operations: [
  { op: "remove_file", file: "missing.md" },
  { op: "remove_file", file: "../x.md" },
  { op: "remove_file", file: "/etc/hosts" },
  { op: "remove_file", file: "index.md" },
  { op: "remove_file", file: ".hidden.md" },
  { op: "remove_file", file: "private/secret.md" },
  { op: "remove_file", file: "keep.md" },
  { op: "update", id: "n2", new_text: "" },
  { op: "remove_file", file: "modules/printer/index.md" },
  { op: "remove_file", file: "modules/printer/index.md" },
  { op: "update", file: "index.md", span: PRINTER_LINK, new_text: "" },
], summary: "The printer guide goes." };
const beforeReject = snapshot(), indexBeforeReject = factIndex();
const second = await request("Remove the printer guide, it is old.", REJECT_ANSWER);
const secondOps = second.dir ? json(join(second.dir, "addition", "operations.json")).pieces?.[0]?.operations ?? [] : [];
const reasons = secondOps.map((item: any) => item.refused ?? null);
const expected = [
  "The removal of the file missing.md: The file missing.md does not exist.",
  "The removal of the file ../x.md: ../x.md is not a Markdown file that gcontext may change.",
  "The removal of the file /etc/hosts: /etc/hosts is not a Markdown file that gcontext may change.",
  "The removal of the file index.md: The root index.md is the guide of the handbook. It cannot be removed.",
  "The removal of the file .hidden.md: .hidden.md is not a Markdown file that gcontext may change.",
  "The removal of the file private/secret.md: private/secret.md is not a Markdown file that gcontext may change.",
  'The removal of the file keep.md: The file holds a line that the rules of the handbook protect: "- Keep: the office opens at 8:00.".',
  "The update of n2: The change has no new text. A fact that goes is a supersede.",
];
check([10], "A remove_file of a missing file, of ../x.md, of an absolute path, of the root index.md, of a hidden file, of an excluded file, and of a file with a protected line is refused with its reason",
  expected.slice(0, 7).every((reason, index) => reasons[index] === reason), reasons.slice(0, 7).join(" | "));
check([12], "An update by fact id with empty text stays refused, and its fact stays", reasons[7] === expected[7] && read(join(second.dir, "addition", "after", "notes.md")).includes("- The printer guide is old."), reasons[7]);
check([11, 13], "The first remove_file of the printer guide and the empty update of its link apply; the second remove_file of it is refused",
  reasons[8] === null && reasons[10] === null && reasons[9] === "The removal of the file modules/printer/index.md: The file modules/printer/index.md is removed by an earlier change of this proposal.",
  `${reasons[8]} | ${reasons[9]} | ${reasons[10]}`);
const secondStatus = second.dir ? json(join(second.dir, "addition", "status.json")) : {};
check([3, 5], "The second proposal shows the printer guide as removed, and the handbook does not change before Reject",
  secondStatus.status === "proposed" && JSON.stringify(secondStatus.changed) === JSON.stringify(["index.md", "modules/printer/index.md"]) && same(snapshot(), beforeReject) && factIndex() === indexBeforeReject,
  `${secondStatus.status}, ${JSON.stringify(secondStatus.changed)}`);
const rejected = await act("addition-reject", { instance: name, dir: second.dir });
check([9], "Reject changes nothing: the printer guide, its folder, its link, and the fact index stay",
  rejected.status === "rejected" && same(snapshot(), beforeReject) && factIndex() === indexBeforeReject && read(join(folder, "modules/printer/index.md")) === PRINTER, rejected.error ?? rejected.status);

// 5. The proof stays in its folder.
check([15], "No claude -p call in the whole proof, and the captures, the handbook, and the state folder are under the temporary folder",
  !existsSync(claudeCalls) && [dir, second.dir, folder, state].every((path) => !!path && path.startsWith(`${run}/`)));

// ---------- the artifact ----------

const ways = 15;
const notCovered = Array.from({ length: ways }, (_, index) => index + 1).filter((way) => !covered.has(way));
const fence = (text: string, kind = "") => `\`\`\`${kind}\n${text.endsWith("\n") ? text : `${text}\n`}\`\`\``;
const tree = (files: Record<string, string>) => Object.keys(files).sort().join("\n");
const artifact = `# remove_file proof

Run by \`npm run e2e:remove-file\`. One test handbook with an up-to-date fact index in a temporary data folder
(\`${run}\`). The model runner is the stub runner: one fixed answer for each request, no model call. The embeddings run
with the local model of embed.py.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}. Ways checked: ${[...covered].sort((a, b) => a - b).join(", ")}.${notCovered.length ? ` Not checked: ${notCovered.join(", ")}.` : ""}

## Checks

${lines.join("\n")}

The model calls of the stub runner, by label: ${calls().join(", ") || "none"}.

## The wifi-fix request

Request: \`${WORDS}\`. The fixed answer:

${fence(JSON.stringify(ACCEPT_ANSWER, null, 2), "json")}

The operations as they applied: ${describe(ops)}.

## changes.diff of the wifi-fix proposal

${fence(diff, "diff")}

## The handbook files before and after Accept

Before:

${fence(tree(handbookBefore))}

After:

${fence(tree(handbookAfter))}

The root index.md after Accept:

${fence(read(join(folder, "index.md")), "markdown")}

## The refusals of the second request (then Reject)

${secondOps.map((item: any) => `- \`${JSON.stringify({ op: item.op, ...(item.file && { file: item.file }), ...(item.id && { id: item.id }) })}\`: ${item.refused ?? "applied"}`).join("\n")}
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/remove-file.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/remove-file.md`);
process.exit(failed ? 1 : 0);
