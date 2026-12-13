// Part "store" (package P1): the store of context-health only adds (health/src/ui/map-versions.mjs, schema 7).
// It opens the version 6 fixture, upgrades it with a backup copy, and proves the history of the expected answer,
// the result log, a retired test, the work of a test and a child version made from whole texts. No model call.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Ctx } from "./context.ts";

const FIND = "01d61fa8-d64a-4506-9491-aa1185f88284";   // "How do we run the pipeline?": a find test, found on both versions
const PHRASE = "66dd7f33-7836-40e3-b257-a6e0b0b389b8"; // "Fixture judged: complete": a phrase test, a result on Version A only

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("The store only adds (schema 7)");
  const store = await import(join(ctx.repo, "health/src/ui/map-versions.mjs"));
  const s = ctx.v6Store();
  const sql = <T>(query: string, ...args: unknown[]): T[] => {
    const db = new DatabaseSync(s.file, { readOnly: true });
    try { return db.prepare(query).all(...(args as [])) as T[]; } finally { db.close(); }
  };
  const schema = (file = s.file) => {
    const db = new DatabaseSync(file, { readOnly: true });
    try { return (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version; } finally { db.close(); }
  };
  const bench = (...args: string[]) => ctx.cmd("bench", s.root, ...args);
  const view = (value: any) => JSON.stringify({ questions: value?.questions, versions: value?.versions?.map((v: any) => ({ id: v.id, results: v.results })) });
  const verdicts = (value: any, id: string) => Object.values(value?.questions?.find((q: any) => q.id === id)?.results ?? {}).map((r: any) => r.verdict);
  const files = (root: string) => {
    const out: Record<string, string> = {};
    const walk = (folder: string) => {
      for (const name of readdirSync(folder)) {
        if (name === ".git") continue;
        const path = join(folder, name);
        if (statSync(path).isDirectory()) walk(path); else out[path.slice(root.length + 1)] = readFileSync(path, "utf8");
      }
    };
    walk(root);
    return JSON.stringify({ files: out, git: execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" }) });
  };

  // 1. A version 6 store opens with the new code, and a read does not change it.
  const before = bench("--state");
  ctx.check("bench --state reads the version 6 store", before.status === 0 && before.value?.questions?.length === 2, before.stderr.slice(0, 300));
  ctx.check("A read leaves the store at version 6, with no backup copy", schema() === 6 && !existsSync(join(s.dir, "map-versions", "versions.v6.sqlite")));
  const oldResults = sql<{ versionId: string; questionId: string; data: string }>("SELECT versionId, questionId, data FROM results ORDER BY rowid");

  // 2. The first write makes the backup copy, the three tables, and one resultLog row for each old result.
  store.retireQuestion({ dir: s.dir, questionId: PHRASE, why: "first write" });
  store.restoreQuestion({ dir: s.dir, questionId: PHRASE });
  const backup = join(s.dir, "map-versions", "versions.v6.sqlite");
  ctx.check("The first write upgrades the store to version 7", schema() === 7, `user_version ${schema()}`);
  ctx.check("The backup copy versions.v6.sqlite exists, at version 6, with the old results", existsSync(backup) && schema(backup) === 6
    && (() => { const db = new DatabaseSync(backup, { readOnly: true }); try { return (db.prepare("SELECT count(*) AS n FROM results").get() as { n: number }).n === oldResults.length; } finally { db.close(); } })());
  const log = sql<{ versionId: string; questionId: string; data: string }>("SELECT versionId, questionId, data FROM resultLog ORDER BY id");
  ctx.check(`resultLog has one row for each old result (${oldResults.length})`, log.length === oldResults.length
    && log.every((row, n) => row.versionId === oldResults[n]?.versionId && row.questionId === oldResults[n]?.questionId && row.data === oldResults[n]?.data));
  const upgraded = bench("--state");
  ctx.check("bench --state gives the same tests and results as before the upgrade", view(upgraded.value) === view(before.value), view(upgraded.value).slice(0, 400));
  const second = statSync(backup).mtimeMs;
  store.setDecision({ dir: s.dir, questionId: FIND, pick: "owner" });
  ctx.check("A later write does not copy the store again", statSync(backup).mtimeMs === second);
  const decision = JSON.parse(sql<{ metadata: string }>("SELECT metadata FROM questions WHERE id = ?", FIND)[0]?.metadata ?? "{}").decision;
  ctx.check("The decision is saved with the number of the expected answer", decision?.pick === "owner" && decision?.rev === 1 && Boolean(decision?.at));

  // 3. A new expected answer keeps the old results in the history, and the test counts as not run.
  const versions = upgraded.value.versions as Array<{ id: string; revision: string; name: string }>;
  const versionB = versions.find((v) => v.name === "Version B")!;
  const changed = store.setExpected({ dir: s.dir, questionId: FIND, way: "by-hand", rev: 1,
    reference: { answer: "With uv run.", points: ["uv run"], quote: "Python runs with uv run.", source: "docs/run.md", mine: false } });
  const edited = bench("--state");
  ctx.check("A new expected answer: the test counts as not run on both versions", JSON.stringify(verdicts(edited.value, FIND)) === '["not-run","not-run"]', JSON.stringify(verdicts(edited.value, FIND)));
  ctx.check("No result row is deleted", sql("SELECT 1 FROM results").length === oldResults.length);
  const history = store.resultHistory({ dir: s.dir, questionId: FIND });
  ctx.check("The history keeps both old results, marked as graded on expected answer 1", history.length === 2 && history.every((r: any) => !r.current && r.rev === 1 && r.status === "found"));
  const changes = store.questionChangesOf({ dir: s.dir, questionId: FIND });
  ctx.check("One change row, from 1 to 2, with the old and the new quote, and it can be undone", changes.length === 1 && changes[0].fromRev === 1 && changes[0].toRev === 2
    && changes[0].before.quote === "Run the pipeline with make run." && changes[0].after.quote === "Python runs with uv run." && changes[0].canUndo === true && changed.rev === 2);
  let stale = "";
  try { store.setExpected({ dir: s.dir, questionId: FIND, way: "by-hand", rev: 1, reference: { quote: "Run it.", source: "docs/run.md", points: [] } }); } catch (error) { stale = (error as Error).message; }
  ctx.check("A save with the number of before is refused", /changed since the page showed it/.test(stale), stale);

  // A run on the new expected answer replaces the result of Version B in results; the old run stays in resultLog.
  const test = (store.mapState({ dir: s.dir }).questions as any[]).find((q) => q.id === FIND);
  store.recordResult({ dir: s.dir, revision: versionB.revision, questionRevision: test.revision, result: { versionId: versionB.id, questionId: FIND,
    status: "missed", answer: "", finding: null, measuredAt: new Date().toISOString() } });
  ctx.check("A new run replaces the row in results and adds a row to resultLog", sql("SELECT 1 FROM results").length === oldResults.length && sql("SELECT 1 FROM resultLog").length === oldResults.length + 1);
  ctx.check("The new run counts on Version B", bench("--state").value?.questions?.find((q: any) => q.id === FIND)?.results?.[versionB.id]?.verdict === "missed");

  // 4. Undo makes the old results count again, also the one that the new run replaced in results.
  store.undoExpected({ dir: s.dir, questionId: FIND, changeId: changed.changeId });
  const undone = bench("--state");
  ctx.check("Undo: the old results count again on both versions", JSON.stringify(verdicts(undone.value, FIND)) === '["found","found"]', JSON.stringify(verdicts(undone.value, FIND)));
  ctx.check("Undo: bench --state is the same as before the change", view(undone.value) === view(before.value));
  const afterUndo = store.questionChangesOf({ dir: s.dir, questionId: FIND });
  ctx.check("Undo adds a change row (way undo) and nothing can be undone after it", afterUndo.length === 2 && afterUndo[1].way === "undo" && afterUndo.every((c: any) => !c.canUndo));
  const again = store.setExpected({ dir: s.dir, questionId: FIND, way: "by-hand", rev: 1,
    reference: { answer: "With make run.", points: ["make run"], quote: "Run the pipeline with make run.", source: "docs/run.md", accepted: ["CLAUDE.md"] } });
  ctx.check("A next change gets a number above every number used before (3)", again.rev === 3);
  ctx.check("The result of expected answer 2 is not counted for expected answer 3",
    store.resultHistory({ dir: s.dir, questionId: FIND }).filter((r: any) => r.rev === 2).every((r: any) => !r.current));

  // 5. A retired test leaves --state and a run. Its rows stay in the file, and it blocks the same question.
  const pendingBefore = bench("--estimate", "--version", versionB.id).value?.questions;
  store.retireQuestion({ dir: s.dir, questionId: PHRASE, why: "Not a good test" });
  const retired = bench("--state").value;
  ctx.check("A retired test leaves bench --state", retired?.questions?.length === 1 && !retired.questions.some((q: any) => q.id === PHRASE));
  const pendingAfter = bench("--estimate", "--version", versionB.id).value?.questions;
  ctx.check("A retired test leaves a run (the find test still waits for expected answer 3)", pendingBefore === 2 && pendingAfter === 1, `before ${pendingBefore}, after ${pendingAfter}`);
  ctx.check("Its rows are still in the file", sql("SELECT 1 FROM questions WHERE id = ?", PHRASE).length === 1 && sql("SELECT 1 FROM results WHERE questionId = ?", PHRASE).length === 1);
  ctx.check("mapState lists it under retired", (store.mapState({ dir: s.dir }).retired as any[]).some((q) => q.id === PHRASE));
  let blocked = "";
  try { store.addQuestion({ dir: s.dir, question: "Fixture judged: complete", expected: "Anything." }); } catch (error) { blocked = (error as Error).message; }
  ctx.check("A retired test blocks a new test with the same question", /already in the project/.test(blocked), blocked);
  let refused = "";
  try { store.recordResult({ dir: s.dir, revision: versionB.revision, result: { versionId: versionB.id, questionId: PHRASE, status: "found" } }); } catch (error) { refused = (error as Error).message; }
  ctx.check("A result of a retired test is refused", /removed/.test(refused), refused);
  store.restoreQuestion({ dir: s.dir, questionId: PHRASE });
  ctx.check("Restore puts it back with its result", bench("--state").value?.questions?.length === 2 && verdicts(bench("--state").value, PHRASE).includes("missed"));

  // 6. A child version from whole texts, saved only in the store, and the work of a test.
  const project = files(s.root);
  const parent = store.readSnapshot({ dir: s.dir, versionId: versionB.id });
  const made = store.createChildFromFiles({ dir: s.dir, root: s.root, versionId: versionB.id, revision: versionB.revision, name: "Fix of test 1",
    files: [{ path: "docs/run.md", text: "# Run\n\nRun the pipeline with make run. Python runs with uv run.\n\nSee [the guide](guide.md).\n" },
      { path: "docs/guide.md", text: "# Guide\n\nThe pipeline writes to out/.\n" }],
    metadata: { draft: true } });
  const child = (made.versions as any[]).find((v) => v.id === made.createdVersionId);
  const saved = store.readSnapshot({ dir: s.dir, versionId: made.createdVersionId });
  ctx.check("createChildFromFiles saves a child of the parent", child?.parentId === versionB.id && child?.draft === true && saved.files.length === parent.files.length + 1
    && saved.files.find((f: any) => f.path === "docs/run.md")?.text.includes("See [the guide]"));
  ctx.check("The links are counted again", saved.links.some((l: any) => l.from === "docs/run.md" && l.to === "docs/guide.md"));
  ctx.check("createChildFromFiles changes no file of the project", files(s.root) === project);
  const work = store.saveTestWork({ dir: s.dir, questionId: FIND, kind: "fix", status: "ready", data: { parentId: versionB.id, draftId: made.createdVersionId, draftName: "Fix of test 1", files: [], quotesGone: [], decision: "owner", reason: null, trace: null } });
  ctx.check("A fix is saved as an open work row", store.readTestWork({ dir: s.dir, questionId: FIND, open: true }).length === 1 && work.status === "ready");
  store.closeTestWork({ dir: s.dir, id: work.id });
  const draft = (store.mapState({ dir: s.dir }).versions as any[]).find((v) => v.id === made.createdVersionId);
  ctx.check("Close: the work is discarded, its draft version is marked discarded, and both rows stay", store.readTestWork({ dir: s.dir, questionId: FIND, open: true }).length === 0
    && store.readTestWork({ dir: s.dir, id: work.id })[0]?.status === "discarded" && draft?.discarded === true);

  const { versionViews } = await import(join(ctx.repo, "health/src/screen-versions.mjs"));
  const absent = versionViews({ dir: s.dir, root: join(s.root, "absent-project-folder") });
  ctx.check("Saved versions keep their names when the current folder cannot be compared",
    absent.comparisonUnavailable && !absent.changed && absent.inHandbook === null
    && absent.list.some((version: { id: string; name: string }) => version.id === versionB.id && version.name === versionB.name));

  const { testsOf } = await import(join(ctx.repo, "health/src/screen-questions.mjs"));
  const absentTests = testsOf({ outDir: s.dir, root: join(s.root, "absent-project-folder") });
  ctx.check("A saved test remains reachable from Tests when its project folder is unavailable",
    absentTests.list.some((test: { id: string }) => test.id === FIND) && absentTests.problem.includes("current files are unavailable"));

  const currentQuestion = store.mapState({ dir: s.dir }).questions.find((q: any) => q.id === FIND);
  const writeAttempt = (method: string, status: string, callId: string) => store.recordResult({
    dir: s.dir, revision: versionB.revision, questionRevision: currentQuestion.revision,
    result: { questionId: FIND, versionId: versionB.id, method, status, trace: { runId: "mixed", callId } },
  });
  const latest = (information: boolean) => store.mapState({ dir: s.dir, information }).results
    .find((r: any) => r.versionId === versionB.id && r.questionId === FIND);
  writeAttempt("context-health-map-find-v1", "missed", "file-1");
  writeAttempt(store.INFORMATION_METHOD, "found", "answer-1");
  ctx.check("The structure reader finds its earlier file result", latest(false)?.trace?.callId === "file-1");
  writeAttempt("context-health-map-find-v1", "found", "file-2");
  ctx.check("Both methods keep their latest grade and call", latest(true)?.trace?.callId === "answer-1" && latest(true)?.status === "found" && latest(false)?.trace?.callId === "file-2");
  writeAttempt(store.INFORMATION_METHOD, "unchecked", "answer-2");
  const mixed = store.resultHistory({ dir: s.dir, questionId: FIND }).slice(-4);
  ctx.check("A failed check follows the pass in history and stays visible", latest(true)?.status === "unchecked" &&
    mixed.every((r: any, i: number) => i === 0 || r.logId > mixed[i - 1].logId),
    mixed.map((r: any) => [r.logId, r.status, r.trace.callId].join(" ")).join(", "));
}
