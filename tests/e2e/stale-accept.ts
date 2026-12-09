import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of an Accept after the handbook changed during the review (the owner, 2026-12-09: "This should be done
// automatically by the AI, ignoring or resolving the conflicts with the things that have been changed."). One test
// handbook of the local version with review on, requests made with Ask, and the Accept of the viewer (addition-accept,
// the same acceptCapture as gcontext capture and the worker). The model runner is the stub runner: fixed answers, no
// model call. The embeddings run with the local model of embed.py.
//
//   npm run e2e:stale-accept   writes tests/e2e/artifacts/stale-accept.md. Exit 0 only when every check passes.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. Another Accept changed a file that the proposal does not change, and Accept still refuses.
//  2. That Accept makes a model call.
//  3. That Accept loses the other change: the other file goes back to the text of the proposal time.
//  4. The fact index after it is wrong: a file has the hash of an old text, or a new fact is missing.
//  5. The page and the answer do not say what happened.
//  6. Undo of that Accept puts back the old snapshot: it undoes the other change too, or leaves the proposal text.
//  7. A file that the proposal changes changed too, and Accept writes the old proposal over it (the other change is lost).
//  8. In that case Accept makes no new proposal, makes more than one call for one piece, or does not accept the new one.
//  9. The old proposal is lost: its folder is not kept.
// 10. A remade proposal that changes nothing is written, or the handbook changes, or the page does not say it.
// 11. The rules changed during the review, and Accept writes anyway, or makes a model call.
// 12. The proof writes outside its temporary folder, or calls claude -p.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = makeTempRun("gcontext-stale-accept-");
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "stale", folder = join(run, "handbooks", name), state = join(data, name);
const stubKeys = join(run, "model-calls.txt"), claudeCalls = join(run, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const calls = () => read(stubKeys).split("\n").filter(Boolean).map((line) => line.split("\t")[1] ?? "");

mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const cache = (path: string) => resolve(process.env.GCONTEXT_E2E_CACHE || "tests/e2e/runs/cache", path);
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});

const { fileRecord, hash, load, save, stale } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { undoLast } = await import("../../src/gateway/edit/changes.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;

// ---------- the test handbook: two content files, a fact index that is up to date ----------

const WORKFLOW = `# Workflow

## Machines

- The laptop needs a restart each week.
- The server runs the viewer.
- Backups run each night.
`;
const NOTES = `# Notes

## Meetings

- The standup is on Monday at 9:00.
- Ana takes the notes of each meeting.
`;
write(join(folder, "index.md"), "# stale\n\n- [workflow.md](workflow.md): the machines.\n- [notes.md](notes.md): the meetings.\n");
write(join(folder, "workflow.md"), WORKFLOW);
write(join(folder, "notes.md"), NOTES);
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" }, review: true }, null, 2) + "\n");
write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));
const entry = (id: string, file: string, section: string, span: string): Entry => ({ id, file, section, fact: span, span, words: [], status: "current" });
save(join(state, "fact-index", "facts.json"), {
  next: 10, files: { "workflow.md": fileRecord(WORKFLOW), "notes.md": fileRecord(NOTES) }, preparation: indexMetadata(folder, included(readSetup(name))),
  entries: [
    entry("f1", "workflow.md", "Workflow > Machines", "The laptop needs a restart each week."),
    entry("f2", "workflow.md", "Workflow > Machines", "The server runs the viewer."),
    entry("f3", "workflow.md", "Workflow > Machines", "Backups run each night."),
    entry("n1", "notes.md", "Notes > Meetings", "The standup is on Monday at 9:00."),
    entry("n2", "notes.md", "Notes > Meetings", "Ana takes the notes of each meeting."),
  ],
});

// ---------- helpers ----------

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
const ledger = () => load(join(state, "fact-index", "facts.json"))!;
// The id of the current fact whose span holds a text, in the fact index now: a request answer names it.
const idOf = (text: string) => ledger().entries.find((item) => item.status === "current" && item.span.includes(text))?.id ?? "missing";
const answer = (n: number, operations: object[]) => write(join(replies, `request-${n}.txt`), JSON.stringify({ operations, summary: "The change of the request." }));
// One request, made with Ask and captured as the Ask button does: a proposal to review.
const proposal = async (words: string) => {
  const asked = await act("request-create", { instance: name, text: words });
  const made = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  const dir: string = made.dir ?? "";
  const status = dir && existsSync(join(dir, "addition", "status.json")) ? json(join(dir, "addition", "status.json")) : {};
  return { dir, status, error: made.error ?? asked.error };
};
const files = () => ({ workflow: read(join(folder, "workflow.md")), notes: read(join(folder, "notes.md")) });
const indexTrue = () => {
  const index = ledger(), delta = stale(folder, index);
  return { ok: !delta.changed.length && !delta.gone.length, detail: `stale ${JSON.stringify(delta)}` };
};
const results: string[] = [];

// ---------- (a) the other change is in another file ----------

answer(1, [{ op: "update", id: "f1", new_text: "The laptop needs a restart each month.", fact: "The laptop needs a restart each month." }]);
answer(2, [{ op: "update", id: "n1", new_text: "The standup is on Tuesday at 10:00.", fact: "The standup is on Tuesday at 10:00." }]);
const a = await proposal("The laptop needs a restart each month now, not each week.");
const b = await proposal("The standup moves to Tuesday at 10:00, not Monday at 9:00.");
check([], "Two requests make two proposals: one changes workflow.md, one changes notes.md",
  a.status.status === "proposed" && JSON.stringify(a.status.changed) === '["workflow.md"]' && b.status.status === "proposed" && JSON.stringify(b.status.changed) === '["notes.md"]',
  `${a.error ?? a.status.status} ${JSON.stringify(a.status.changed)}, ${b.error ?? b.status.status} ${JSON.stringify(b.status.changed)}`);
const acceptedB = await act("addition-accept", { instance: name, dir: b.dir });
check([], "The second proposal is accepted first: notes.md changes during the review of the first", acceptedB.status === "accepted" && files().notes.includes("Tuesday at 10:00"), acceptedB.error ?? "");
const beforeA = calls().length;
const acceptedA = await act("addition-accept", { instance: name, dir: a.dir, marks: "none" });
const afterA = files();
results.push(`(a) Accept answer: ${JSON.stringify(acceptedA)}`);
check([1], "Accept of the first proposal writes it", acceptedA.status === "accepted" && JSON.stringify(acceptedA.written) === '["workflow.md"]', acceptedA.error ?? JSON.stringify(acceptedA.written));
check([2], "It makes no model call", calls().length === beforeA, `${calls().length - beforeA} calls`);
check([3], "Both changes are in the handbook: the new restart line, and the new standup line",
  afterA.workflow.includes("restart each month") && !afterA.workflow.includes("each week") && afterA.notes.includes("Tuesday at 10:00") && !afterA.notes.includes("Monday at 9:00"));
const truthA = indexTrue();
const currentA = ledger().entries.filter((item) => item.status === "current").map((item) => item.fact);
check([4], "The fact index matches every file now, and holds both new facts and neither old one",
  truthA.ok && currentA.includes("The laptop needs a restart each month.") && currentA.some((fact) => fact.includes("Tuesday at 10:00")) && !currentA.some((fact) => /each week|Monday at 9:00/.test(fact)), truthA.detail);
const noteA = "The handbook changed while you reviewed (notes.md). Your proposal changes other files, so it was written as it was.";
const statusA = json(join(a.dir, "addition", "status.json"));
check([5], "The answer and status.json say it in one line", acceptedA.note === noteA && statusA.accept_note === noteA, statusA.accept_note);
const undone = await undoLast(name).catch((error: Error) => error);
const afterUndo = files();
check([6], "Undo takes back only this Accept: workflow.md is as before, notes.md keeps the other change",
  !(undone instanceof Error) && afterUndo.workflow === WORKFLOW && afterUndo.notes === afterA.notes, undone instanceof Error ? undone.message : `undone ${undone?.capture}`);
const truthUndo = indexTrue();
check([6], "The fact index after Undo matches the files", truthUndo.ok, truthUndo.detail);

// ---------- (b) the other change is in the same file ----------

answer(3, [{ op: "update", id: idOf("The server runs the viewer."), new_text: "The server runs the viewer and the API.", fact: "The server runs the viewer and the API." }]);
const c = await proposal("The server runs the viewer and the API now.");
answer(4, [{ op: "update", id: idOf("Backups run each night."), new_text: "Backups run each hour.", fact: "Backups run each hour." }]);
const d = await proposal("Backups run each hour now, not each night.");
check([], "Two more requests make two proposals on workflow.md", c.status.status === "proposed" && d.status.status === "proposed" && c.status.changed?.includes("workflow.md") && d.status.changed?.includes("workflow.md"),
  `${c.error ?? c.status.status}, ${d.error ?? d.status.status}`);
const acceptedD = await act("addition-accept", { instance: name, dir: d.dir });
check([], "The second one is accepted first: workflow.md changes during the review of the first", acceptedD.status === "accepted" && files().workflow.includes("Backups run each hour."), acceptedD.error ?? "");
// The answer of the remade proposal names the fact of the current index.
answer(5, [{ op: "update", id: idOf("The server runs the viewer."), new_text: "The server runs the viewer and the API.", fact: "The server runs the viewer and the API." }]);
const beforeC = calls().length;
const acceptedC = await act("addition-accept", { instance: name, dir: c.dir, marks: "none" });
const afterC = files();
results.push(`(b) Accept answer: ${JSON.stringify(acceptedC)}`);
const madeC = calls().slice(beforeC);
check([8], "Accept makes the proposal again with one request call, and accepts it", acceptedC.status === "accepted" && madeC.length === 1 && madeC[0] === "request", acceptedC.error ?? madeC.join(", "));
check([7], "Both changes are in workflow.md: the new server line, and the backups line of the other Accept",
  afterC.workflow.includes("The server runs the viewer and the API.") && afterC.workflow.includes("Backups run each hour.") && !afterC.workflow.includes("each night"), afterC.workflow.replace(/\n/g, " | "));
const statusC = json(join(c.dir, "addition", "status.json"));
const noteC = "The handbook changed while you reviewed (workflow.md). Your proposal also changes workflow.md, so gcontext made the proposal again on the new files and wrote it.";
check([5, 8], "The new proposal is accepted, and the answer and status.json say it in one line", statusC.status === "accepted" && acceptedC.note === noteC && statusC.accept_note === noteC, statusC.accept_note);
const asideC = readdirSync(c.dir).filter((entry) => entry.startsWith("addition-before-remake-"));
check([9], "The old proposal stays in its own folder, as it was", asideC.length === 1 && json(join(c.dir, asideC[0]!, "status.json")).status === "proposed" && existsSync(join(c.dir, asideC[0]!, "after", "workflow.md")), asideC.join(", "));
const truthC = indexTrue();
check([4], "The fact index matches every file after the remade Accept", truthC.ok, truthC.detail);

// ---------- (b2) the remade proposal changes nothing ----------

answer(6, [{ op: "update", id: idOf("The laptop needs a restart each week."), new_text: "The laptop needs a restart each day.", fact: "The laptop needs a restart each day." }]);
const e = await proposal("The laptop needs a restart each day now.");
// A person edits the same file by hand during the review, and the request is done already.
const handEdit = files().workflow.replace("The laptop needs a restart each week.", "The laptop needs a restart each day.");
write(join(folder, "workflow.md"), handEdit);
answer(7, []);
const beforeE = calls().length;
const acceptedE = await act("addition-accept", { instance: name, dir: e.dir, marks: "none" });
const statusE = json(join(e.dir, "addition", "status.json"));
results.push(`(b2) Accept answer: ${JSON.stringify(acceptedE)}`);
const noteE = "The handbook changed while you reviewed (workflow.md). gcontext made the proposal again on the new files, and it changes nothing now. The handbook did not change.";
check([10], "A remade proposal with no change is not written: Accept says so, and the handbook keeps the hand edit",
  e.status.status === "proposed" && acceptedE.error === noteE && statusE.status === "no-change" && statusE.accept_note === noteE && files().workflow === handEdit && calls().length === beforeE + 1,
  acceptedE.error ?? JSON.stringify(acceptedE));

// ---------- (c) the rules changed ----------

answer(8, [{ op: "update", id: idOf("Ana takes the notes"), new_text: "Ben takes the notes of each meeting.", fact: "Ben takes the notes of each meeting." }]);
const f = await proposal("Ben takes the notes of each meeting now, not Ana.");
write(join(folder, "workflow.md"), `${files().workflow}- The printer is on the second floor.\n`);
write(join(state, "rules.md"), `${read(join(state, "rules.md"))}\n- Keep each line short.\n`);
const beforeF = calls().length, notesBeforeF = files().notes;
const acceptedF = await act("addition-accept", { instance: name, dir: f.dir, marks: "none" });
check([11], "With changed rules, Accept still refuses, writes nothing, and makes no call",
  f.status.status === "proposed" && acceptedF.error === "The rules or settings changed during review. Make a new proposal before accepting." && files().notes === notesBeforeF && calls().length === beforeF && json(join(f.dir, "addition", "status.json")).status === "proposed",
  acceptedF.error ?? JSON.stringify(acceptedF));

// ---------- the folder ----------

check([12], "No claude -p call, and every capture is under the temporary folder", !existsSync(claudeCalls) && [a, b, c, d, e, f].every((item) => item.dir.startsWith(`${run}/`)));

// ---------- the artifact ----------

const notCovered = Array.from({ length: 12 }, (_, index) => index + 1).filter((way) => !covered.has(way));
if (notCovered.length) { failed++; lines.push(`- FAIL: ways with no passing check: ${notCovered.join(", ")}`); }
const artifact = `# Accept after the handbook changed proof

Run by \`npm run e2e:stale-accept\`. One test handbook of the local version with review on, in a temporary data folder.
Requests made with Ask, and the Accept of the viewer. The model runner is the stub runner: fixed answers, no model call.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}.

## Checks

${lines.join("\n")}

## The answers of Accept

${results.map((item) => `- ${item.replaceAll(run, "<run>")}`).join("\n")}

## The model calls of the stub runner, by label

${calls().join(", ") || "none"}

## workflow.md at the end

\`\`\`markdown
${files().workflow.trimEnd()}
\`\`\`
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/stale-accept.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/stale-accept.md`);
await exitTempRun(failed ? 1 : 0);
