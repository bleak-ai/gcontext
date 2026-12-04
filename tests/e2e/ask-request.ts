import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of Ask on the Handbook tab: the words of the owner
// become a request, a session in Sessions, and its capture makes one model call that writes the operations. Accept
// writes the file and the fact index as for any proposal.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. Ask makes no row in Sessions, or the row has no Request mark, or its title is not the words of the owner.
//  2. The request row shows as open, and the capture refuses it.
//  3. The capture of a request runs the Preanalyse or the extraction (a model call each), or it writes a preanalysis.
//  4. The capture of a request makes more than one model call, or calls claude -p.
//  5. The prompt of the request keeps the keep and drop lines of rules.md, or loses the writing rules or the operations.
//  6. The proposal of the request is not a normal proposal: no diff, the operations do not apply, or the status is not proposed.
//  7. Accept does not write the file, or the fact index keeps the old fact, or loses the superseded one.
//  8. A request with no related line makes a model call, or ends as failed or as a proposal, not "Nothing to change".
//  9. The Ask dialog is missing its title, its text, Cancel, or Propose changes, or it shows extra text. After Ask, the new row in
//     Sessions does not say that it is the request and that the proposal comes there (viewer review, item 8).
// 10. The proof writes outside its temporary folder.
//
// The model runner is the stub runner (src/models/stub.ts): a fixed answer, no model call. The embeddings of the fact
// index run with the local model of embed.py (no Claude call), with the caches of tests/e2e/runs/cache.
//
//   npm run e2e:ask   writes tests/e2e/artifacts/ask-request.md. Exit 0 only when every check passes.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-ask-request-");
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "asks", folder = join(run, "handbooks", name), state = join(data, name);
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

const { fileRecord, hash, load, save } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata, needsIndexUpdate } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { REQUEST_MEANING } = await import("../../src/gateway/facts/embeddings.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;
type Ledger = import("../../src/gateway/facts/ledger.js").Ledger;

// ---------- the test handbook, with a fact index that is up to date ----------

const WORKFLOW = `# Workflow

## Machines

- The laptop needs a restart each week.
- The server runs the viewer.

## Meetings

- The standup is on Monday at 9:00.
- Ana takes the notes of each meeting.
`;
write(join(folder, "index.md"), "# asks\n\n- [workflow.md](workflow.md): how the team works.\n");
write(join(folder, "workflow.md"), WORKFLOW);
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" } }, null, 2) + "\n");
const rules = read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name);
write(join(state, "rules.md"), rules);
const entry = (id: string, section: string, span: string): Entry => ({ id, file: "workflow.md", section, fact: span, span, words: [], status: "current" });
const facts: Entry[] = [
  entry("f1", "Workflow > Machines", "The laptop needs a restart each week."),
  entry("f2", "Workflow > Machines", "The server runs the viewer."),
  entry("f3", "Workflow > Meetings", "The standup is on Monday at 9:00."),
  entry("f4", "Workflow > Meetings", "Ana takes the notes of each meeting."),
];
const ledger: Ledger = { next: 5, files: { "workflow.md": fileRecord(WORKFLOW) }, entries: facts, preparation: indexMetadata(folder, included(readSetup(name))) };
save(join(state, "fact-index", "facts.json"), ledger);

// The fixed answer of the request call: one update and one supersede, by fact ID.
const ANSWER = { operations: [
  { op: "update", id: "f1", new_text: "The laptop needs a restart each month.", fact: "The laptop needs a restart each month." },
  { op: "supersede", id: "f4" },
], summary: "The restart is now monthly. The line about the notes is gone, as the owner asked." };
write(join(replies, "request.txt"), JSON.stringify(ANSWER));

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

check([], "The fact index of the test handbook is up to date, so a capture makes no build call", !needsIndexUpdate(name));

// 1. Ask: the request row.
const WORDS = "The laptop needs a restart each month now, not each week.\nRemove the line that Ana takes the notes.";
const asked = await act("request-create", { instance: name, text: WORDS });
check([], "request-create answers the row and its revision", !asked.error && !!asked.input && !!asked.path && /^[a-f0-9]{64}$/.test(asked.revision ?? ""), asked.error ?? asked.session);
const pack = existsSync(asked.path ?? "") ? json(asked.path) : null;
check([1], "The request is a session package in the text folder, with kind request, the words as its text, and the first line as its title",
  !!pack && dirname(asked.path) === realpathSync(join(state, "text")) && pack.kind === "request" && pack.parts?.[0]?.text === WORDS && pack.title === WORDS.split("\n")[0] && pack.ended === true,
  pack ? `kind ${pack.kind}, title "${pack.title}"` : "no file");
let rows: any[] = await act("records", { instance: name });
let row = Array.isArray(rows) ? rows.find((item) => item.path === asked.path) : null;
const newRow = row;
check([1, 2], "Sessions lists the request at the top, as new, with the Request mark and its words as the title",
  !!row && rows[0]?.path === asked.path && row.request === true && row.status === "new" && row.state === "done" && row.title === WORDS.split("\n")[0],
  row ? `status ${row.status}, state ${row.state}, request ${row.request}, title "${row.title}"` : JSON.stringify(rows).slice(0, 200));
const preview = await act("preview", { instance: name, input: asked.input, path: asked.path });
check([1], "The preview of the request says request", preview.request === true);

// 2. The capture of the request, as the Ask button starts it.
const before = calls().length;
const capture = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
const dir: string = capture.dir ?? "";
check([2], "The capture of the request ends with a capture folder and no error", !!dir && !capture.error, capture.error ?? dir.replace(run, "<run>"));
const madeCalls = calls().slice(before);
check([3, 4], "The capture makes exactly one model call, the request call, and no Preanalyse, extraction, or build call",
  madeCalls.length === 1 && madeCalls[0] === "request", madeCalls.join(", ") || "none");
check([4], "No claude -p call", !existsSync(claudeCalls));
const trace = dir ? json(join(dir, "trace.json")) : {};
const extraction = (trace.stages ?? []).find((stage: any) => stage.name === "extraction");
check([3], "The extraction stage is skipped, with no call, and its summary says so", extraction?.status === "done" && /^Skipped: a request/.test(extraction?.summary ?? "") && !existsSync(join(dir, "calls")),
  extraction ? `${extraction.status}: ${extraction.summary}` : "no stage");
check([3], "No preanalysis: preanalyse.json is null and the state folder has no maps/", read(join(dir, "preanalyse.json")).trim() === "null" && !existsSync(join(state, "maps")));
const units = dir ? json(join(dir, "units.json")) : { pieces: [] };
check([3], "units.json holds one piece, the words of the request, and request.json marks the capture",
  units.pieces.length === 1 && units.pieces[0].text === WORDS && json(join(dir, "request.json")).text === WORDS);

// 3. The prompt of the request call.
const callsFile = join(dir, "addition", "calls.json");
const prompt: string = existsSync(callsFile) ? json(callsFile)[0]?.prompt ?? "" : "";
const parsedRules = rules.split("\n");
const keepText = parsedRules.find((line) => line.startsWith("- product-decision:"))!.split(": ").slice(1).join(": ");
const dropText = parsedRules.find((line) => line.startsWith("- code-path:"))!.split(": ").slice(1).join(": ");
const writingText = "Write each fact in the fewest words, in the form of the file.";
check([5], "The prompt is the request prompt: the owner asks, the words of the request, the operations, and the selected lines",
  prompt.startsWith("You keep a handbook. The owner of the handbook asks for the change below.") && prompt.includes(`<request>\n${WORDS}\n</request>`)
  && prompt.includes('{"op": "supersede", "id": "<fact id>"}') && prompt.includes("f1: The laptop needs a restart each week."));
check([5], "The prompt keeps the writing rules of rules.md, and has no keep line and no drop line", prompt.includes(writingText) && !prompt.includes(keepText) && !prompt.includes(dropText));

// 4. The proposal.
const status = json(join(dir, "addition", "status.json"));
const operations = json(join(dir, "addition", "operations.json"));
const applied = operations.pieces?.[0]?.operations ?? [];
check([6], "The proposal is proposed, changes workflow.md, and has a diff", status.status === "proposed" && JSON.stringify(status.changed) === '["workflow.md"]' && read(join(dir, "addition", "changes.diff")).includes("+- The laptop needs a restart each month."),
  `${status.status}, ${JSON.stringify(status.changed)}`);
check([6], "The operations are one update and one supersede, and both apply", applied.length === 2 && applied[0].op === "update" && applied[1].op === "supersede" && applied.every((item: any) => !item.refused) && !(operations.errors ?? []).length,
  applied.map((item: any) => `${item.op} ${item.id}${item.refused ? ` refused: ${item.refused}` : ""}`).join(", "));
const selection = json(join(dir, "addition", "pieces", "01-request", "selection.json"));
check([6], "The selection of the request names its related lines", Array.isArray(selection.related) && selection.related.includes("f1") && selection.related.includes("f4"), `related ${JSON.stringify(selection.related)}`);
const review = await act("addition-review", { instance: name, dir });
check([6], "The review page reads the proposal as any other", !review.error && Array.isArray(review.pieces), review.error ?? `${review.pieces?.length} piece`);
rows = await act("records", { instance: name });
row = rows.find((item: any) => item.path === asked.path);
check([6], "The row of the request now has a proposal to review", row?.status === "captured" && row?.addition?.status === "proposed", `${row?.status}, ${row?.addition?.status}`);
const afterProposal = read(join(dir, "addition", "after", "workflow.md"));

// 5. Accept.
const accepted = await act("addition-accept", { instance: name, dir });
const written = read(join(folder, "workflow.md"));
check([7], "Accept writes workflow.md: the new restart line, and no line about the notes", accepted.status === "accepted" && written === afterProposal
  && written.includes("- The laptop needs a restart each month.") && !written.includes("each week") && !written.includes("Ana takes the notes"), accepted.error ?? JSON.stringify(accepted.written));
const index = load(join(state, "fact-index", "facts.json"))!;
const current = index.entries.filter((item) => item.status === "current");
check([7], "The fact index has the new fact, and no current fact of the old restart line or of the notes",
  current.some((item) => item.fact === "The laptop needs a restart each month.") && !current.some((item) => /each week|Ana takes/.test(item.fact)) && index.files["workflow.md"]?.hash === hash(written),
  current.map((item) => `${item.id}: ${item.fact}`).join(" | "));
check([7], "The fact index stays up to date after Accept", !needsIndexUpdate(name));

// 6. A request with no related line.
const OFF = "Order oat milk for the office kitchen before Friday.";
const second = await act("request-create", { instance: name, text: OFF });
const beforeSecond = calls().length;
const nothing = await act("capture", { instance: name, input: second.input, path: second.path, revision: second.revision, confirmed: true });
const nothingStatus = nothing.dir ? json(join(nothing.dir, "addition", "status.json")) : {};
const nothingSelection = nothing.dir ? json(join(nothing.dir, "addition", "pieces", "01-request", "selection.json")) : {};
check([8], "A request with no related line makes no model call", calls().length === beforeSecond && !existsSync(claudeCalls), `${calls().length - beforeSecond} calls`);
check([8], "It ends as no-change with nothing: true, and the handbook does not change", !nothing.error && nothingStatus.status === "no-change" && nothingStatus.nothing === true && read(join(folder, "workflow.md")) === written,
  nothing.error ?? `${nothingStatus.status}, nothing ${nothingStatus.nothing}`);
const outcome = await act("capture-outcome", { instance: name, dir: nothing.dir });
rows = await act("records", { instance: name });
const nothingRow = rows.find((item: any) => item.path === second.path);
check([8], "The row of that request reads as captured with nothing: true (the viewer says Nothing to change)", nothingRow?.request === true && nothingRow?.status === "captured" && nothingRow?.addition?.nothing === true && outcome.status === "no-change",
  `${nothingRow?.status}, ${JSON.stringify(nothingRow?.addition)}`);

// 7. The Ask box.
let markup = "", listed = "", capturing = "";
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const views = await vite.ssrLoadModule("/src/handbook-mode.tsx");
  markup = renderToStaticMarkup(h(views.AskForm, { text: "", busy: false, problem: null, onText: () => {}, onAsk: () => {}, onClose: () => {} }));
  const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
  const list = (items: any[], running: unknown = null) => renderToStaticMarkup(h(shell.SessionList, { rows: items, total: items.length, todo: items.length, filter: "all", onFilter: () => {}, query: "", onQuery: () => {}, maps: [],
    route: { screen: "instance", instance: join(state, "traces") }, open: () => {}, loading: false, error: null, retry: () => {}, running }));
  listed = list([newRow, nothingRow]);
  capturing = list([newRow], { state: "running", session: newRow?.name });
} catch (error) { markup = `error: ${error instanceof Error ? error.message : String(error)}`; }
finally { await vite.close(); }
const rowNote = (html: string) => (html.match(/data-request-note=""[^>]*>([^<]*)</g) ?? []).map((found) => found.replace(/^[^>]*>/, "").replace(/<$/, ""));
check([9], "After Ask, the new row says: Your request. The proposal comes here. A captured request row does not",
  JSON.stringify(rowNote(listed)) === JSON.stringify(["Your request. The proposal comes here."]) && JSON.stringify(rowNote(capturing)) === JSON.stringify(["Your request. The proposal comes here."]) && /data-status="Capturing"/.test(capturing),
  `${JSON.stringify(rowNote(listed))} ${JSON.stringify(rowNote(capturing))}`);
check([9], "The Ask dialog has only the title, the textarea with its placeholder, Cancel, and Propose changes", markup.includes(">Change the handbook</h2>") && markup.includes("<textarea") && /data-ask-cancel[^>]*>Cancel</.test(markup) && /data-ask-button[^>]*>Propose changes</.test(markup) && !markup.includes("model call") && markup.includes('placeholder="What should change in the handbook?"'), markup.slice(0, 300));

// 8. The proof stays in its folder.
const paths = [asked.path, second.path, dir, nothing.dir, folder, state].filter(Boolean) as string[];
check([10], "The requests, the captures, the handbook, and the state folder are all under the temporary folder", paths.length === 6 && paths.every((path) => path.startsWith(`${run}/`)) && readdirSync(join(state, "text")).length === 2);

// ---------- the artifact ----------

const notCovered = Array.from({ length: 10 }, (_, index) => index + 1).filter((way) => !covered.has(way));
const artifact = `# Ask the handbook proof

Run by \`npm run e2e:ask\`. One test handbook with an up-to-date fact index in a temporary data folder
(\`${run}\`). The model runner is the stub runner: one fixed answer, no model call. The embeddings run with the local
model of embed.py.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}. Ways checked: ${[...covered].sort((a, b) => a - b).join(", ")}.${notCovered.length ? ` Not checked: ${notCovered.join(", ")}.` : ""}

## Checks

${lines.join("\n")}

## The request

\`\`\`
${WORDS}
\`\`\`

The model calls of the stub runner, by label: ${calls().join(", ") || "none"}.

## The related lines

A line relates when its meaning score is at least ${REQUEST_MEANING}, or when it shares a rare word with the request.

- The request: related ${JSON.stringify(selection.related)}, best meaning scores ${JSON.stringify(selection.best)}
- "${OFF}": related ${JSON.stringify(nothingSelection.related)}, best meaning scores ${JSON.stringify(nothingSelection.best)}

## The prompt of the request call

\`\`\`
${prompt}
\`\`\`

## workflow.md after Accept

\`\`\`markdown
${written}\`\`\`
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/ask-request.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/ask-request.md`);
await exitTempRun(failed ? 1 : 0);
