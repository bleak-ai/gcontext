// The proof of the viewer speed work: the quick read-only actions run in the server process, and the session rows of an
// unchanged record come from a cache under the state folder of the handbook. The checks are the failure list, written
// before the code. A generated handbook with many large Claude Code records, a temporary data folder, and the stub
// runner. No model call and no network call outside 127.0.0.1.
//
//   npm run e2e:speed   writes tests/e2e/artifacts/viewer-speed.md. Exit 0 only when every check passes.
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-viewer-speed-")));
const home = join(run, "home"), data = join(run, "data"), claudeConfig = join(run, "claude-config"), replies = join(run, "replies");
const project = join(home, "projects/speed"), handbook = join(home, "handbooks/speed"), name = "speed", state = join(data, name);
for (const folder of [home, data, claudeConfig, replies, project, handbook, state]) mkdirSync(folder, { recursive: true });
Object.assign(process.env, { HOME: home, GCONTEXT_DATA_DIR: data, CLAUDE_CONFIG_DIR: claudeConfig, GCONTEXT_MODEL_PROVIDER: "stub",
  GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: join(run, "calls.txt"), UV_CACHE_DIR: resolve("tests/e2e/runs/cache/uv"),
  UV_PYTHON_INSTALL_DIR: resolve("tests/e2e/runs/cache/python"), FASTEMBED_CACHE_PATH: resolve("tests/e2e/runs/cache/fastembed") });
delete process.env.GCONTEXT_ROW_CACHE;

// The handbook speed, with the claude-code reader, and a second handbook broken whose settings.json does not read.
writeFileSync(join(state, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project }, since: "2026-01-01T00:00:00.000Z", grouped: false }));
const rules = "# Rules of the handbook speed\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: Decisions with reasons.\n\n## Drop\n\n- task-steps: How one task was done.\n";
writeFileSync(join(state, "rules.md"), rules);
writeFileSync(join(handbook, "index.md"), "# Speed\n\nProject knowledge.\n");
mkdirSync(join(data, "broken"), { recursive: true });
writeFileSync(join(data, "broken/settings.json"), "{ this is not JSON");
writeFileSync(join(data, "broken/rules.md"), rules);
writeFileSync(join(replies, "extract.txt"), JSON.stringify({ pieces: [], discards: [] }));
writeFileSync(join(replies, "preanalyse.txt"), readFileSync(join(repo, "tests/e2e/stub/preanalyse.txt"), "utf8"));

// The records folder of the project, as Claude Code names it.
const records = join(claudeConfig, "projects", realpathSync(project).replace(/[^a-zA-Z0-9]/g, "-"));
mkdirSync(records, { recursive: true });
const cwd = realpathSync(project);
type Line = Record<string, unknown>;
const user = (session: string, uuid: string, text: string, at: string): Line => ({ uuid, sessionId: session, type: "user", cwd, gitBranch: "main", timestamp: at, message: { role: "user", content: text } });
const agent = (session: string, uuid: string, text: string, at: string, tool?: { id: string; command: string }): Line => ({ uuid, sessionId: session, type: "assistant", cwd, gitBranch: "main", timestamp: at,
  message: { role: "assistant", content: [{ type: "text", text }, ...(tool ? [{ type: "tool_use", id: tool.id, name: "Bash", input: { command: tool.command } }] : [])] } });
const result = (session: string, uuid: string, id: string, output: string, at: string): Line => ({ uuid, sessionId: session, type: "user", cwd, gitBranch: "main", timestamp: at,
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content: output, is_error: false }] } });
const writeRecord = (session: string, lines: Line[]) => { const file = join(records, `${session}.jsonl`); writeFileSync(file, lines.map(item => JSON.stringify(item)).join("\n") + "\n"); return file; };
const at = (day: number, minute: number) => new Date(Date.UTC(2026, 9, day, 8, 0, 0) + minute * 1000).toISOString();

// The large records: each about 4 MB, with long texts and long tool output, as real Claude Code transcripts.
const BIG = 12;
const filler = (seed: number, size: number) => Array.from({ length: Math.ceil(size / 60) }, (_, i) => `line ${seed}-${i} of the work output with some words to read.`).join("\n").slice(0, size);
for (let n = 0; n < BIG; n++) {
  const session = `big-${String(n).padStart(2, "0")}-aaaa-4aaa-8aaa-000000000000`;
  const lines: Line[] = [];
  for (let turn = 0; turn < 450; turn++) {
    const minute = turn * 2;
    lines.push(user(session, `${session}-u${turn}`, `Turn ${turn}: please check the build of part ${turn}.\n${filler(turn, 1200)}`, at(1 + n, minute)));
    lines.push(agent(session, `${session}-a${turn}`, `I check part ${turn} now.\n${filler(turn + 1, 1500)}`, at(1 + n, minute + 1), { id: `${session}-t${turn}`, command: turn % 50 === 0 ? "git commit -m step" : `npm run check -- part${turn}` }));
    lines.push(result(session, `${session}-r${turn}`, `${session}-t${turn}`, filler(turn + 2, 6000), at(1 + n, minute + 1)));
  }
  writeRecord(session, lines);
}
// The small records of the state checks.
const small = (session: string, day: number, texts: string[], now = false) => writeRecord(session, texts.map((text, i) =>
  i % 2 === 0 ? user(session, `${session}-${i}`, text, now ? new Date(Date.now() - 60_000 + i * 1000).toISOString() : at(day, i * 60))
    : agent(session, `${session}-${i}`, text, now ? new Date(Date.now() - 60_000 + i * 1000).toISOString() : at(day, i * 60))));
const ALPHA = "alpha-aaaa-4aaa-8aaa-111111111111", BRAVO = "bravo-bbbb-4bbb-8bbb-222222222222", CHARLIE = "charlie-cccc-4ccc-8ccc-333333333333";
const DELTA = "delta-dddd-4ddd-8ddd-444444444444", ECHO = "echo-eeee-4eee-8eee-555555555555", FOX = "fox-ffff-4fff-8fff-666666666666";
const alphaFile = small(ALPHA, 20, ["Use the cached tide source because it works offline.", "Agreed, the cache works offline."]);
const bravoFile = small(BRAVO, 21, ["Drop the old export script.", "Done, the script is gone."]);
const charlieFile = small(CHARLIE, 0, ["Start the new parser.", "Working on the parser."], true);
const deltaLines = [user(DELTA, `${DELTA}-0`, "Title word Kappa: plan the release notes.", at(22, 0)), agent(DELTA, `${DELTA}-1`, "I plan the notes.", at(22, 1))];
const deltaFile = writeRecord(DELTA, deltaLines);
const echoFile = small(ECHO, 23, ["Pick the tide provider for Europe.", "Harborline covers Europe."]);
const foxFile = small(FOX, 24, ["An old session that an older reader discarded.", "It stays discarded."]);
// An old claude-code/2 discard mark of fox: <transcript>#<key>. The /3 row of fox must read as discarded.
const { readInputs, writeInputs } = await import("../../src/readers/inputs.js");
const [input] = await readInputs(name);
const foxKey = `${FOX}.jsonl#${at(24, 0).replace(/\.\d{3}Z$/, "Z").replace(/[-:]/g, "")}`;
await writeInputs(name, [{ ...input!, discarded: [foxKey] }]);
const recordBytes = readdirSync(records).reduce((sum, file) => sum + statSync(join(records, file)).size, 0);

// The server: the workspace route of the viewer on a free port. trace names where each action ran.
const { workspaceRoute } = await import("../../viewer/server/route.js");
const traces: Array<{ action: string; where: string }> = [];
const route = (workspaceRoute as (root: string, options: object) => ReturnType<typeof workspaceRoute>)(repo, { trace: (action: string, where: string) => traces.push({ action, where }) });
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async (action: string, body: object = {}): Promise<{ status: number; body: any }> => {
  const response = await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instance: name, ...body }) });
  return { status: response.status, body: await response.json() };
};
const job = async (started: any): Promise<any> => {
  let value = started;
  for (let n = 0; n < 1200 && value?.state === "running"; n++) {
    await new Promise(done => setTimeout(done, 50));
    value = await (await fetch(base + "jobs/" + value.id)).json();
  }
  return value;
};
const rows = async () => (await post("records")).body as any[];
// The listing with the cache off: the reference. Every file is read again, as before the cache.
const uncached = async (action = "records") => { process.env.GCONTEXT_ROW_CACHE = "off"; try { return (await post(action)).body; } finally { delete process.env.GCONTEXT_ROW_CACHE; } };
const row = (list: any[], session: string) => list.find(item => item.name === session || String(item.path).includes(session));
const where = (action: string) => [...new Set(traces.filter(item => item.action === action).map(item => item.where))];
const cacheFiles = (): string[] => {
  const folder = join(state, "cache/rows");
  const found: string[] = [];
  const walk = (dir: string) => { if (!existsSync(dir)) return; for (const entry of readdirSync(dir, { withFileTypes: true })) entry.isDirectory() ? walk(join(dir, entry.name)) : found.push(join(dir, entry.name)); };
  walk(folder);
  return found.filter(file => file.endsWith(".json"));
};
const timed = async <T>(work: () => Promise<T>): Promise<[T, number]> => { const start = performance.now(); const value = await work(); return [value, Math.round(performance.now() - start)]; };

const checks: Array<{ text: string; pass: boolean; detail?: string }> = [];
const check = (text: string, pass: unknown, detail?: string) => { checks.push({ text, pass: !!pass, ...(detail && { detail }) }); process.stdout.write(`${pass ? "PASS" : "FAIL"} ${text}${detail ? ` (${detail})` : ""}\n`); };
const timing: Record<string, number | string> = {};
let crash: string | undefined;
try {
  // Load the action code once, so the first listing measures the records and not the module load. Not the catalog: it
  // lists the sessions of each handbook for the home page, so it fills the row cache.
  await post("viewer-settings", {});
  const [first, cold] = await timed(rows);
  const [second, warm] = await timed(rows);
  const [, warm2] = await timed(rows);
  const [reference, off] = await timed(() => uncached());
  // The home page (the viewer review, item 11): the catalog counts the sessions to do of each handbook on the server.
  const [catalog, home] = await timed(() => post("catalog", {}));
  Object.assign(timing, { "records, first run (cold cache), ms": cold, "records, cached run, ms": warm, "records, cached run again, ms": warm2, "records, cache off, ms": off, "catalog with the home line, ms": home });
  const speedItem = catalog.body.instances?.find((item: any) => item.name === name), brokenItem = catalog.body.instances?.find((item: any) => item.name === "broken");
  check("The catalog gives the count to do of each handbook, fast, and a broken handbook keeps its problem with no count", typeof speedItem?.todo === "number" && speedItem.todo === (first as any[]).filter((item: any) => item.status !== "discarded" && (item.status === "new" || item.status === "failed" || ["proposed", "running", "waiting"].includes(item.addition?.status ?? ""))).length
    && brokenItem?.problem && brokenItem.todo === undefined && home < 1000, `todo ${speedItem?.todo}, ${home} ms`);
  check(`The listing has the ${BIG} large records and the 6 small ones`, Array.isArray(first) && first.length === BIG + 6, `rows ${Array.isArray(first) ? first.length : JSON.stringify(first)}`);
  check("The cached listing equals the first listing and the listing with the cache off", isDeepStrictEqual(first, second) && isDeepStrictEqual(second, reference));
  check("The cached run is at least 3 times faster than the first run", warm * 3 <= cold, `first ${cold} ms, cached ${warm} ms`);
  const files = cacheFiles();
  const cacheBytes = files.reduce((sum, file) => sum + statSync(file).size, 0);
  Object.assign(timing, { "record files, MB": (recordBytes / 1e6).toFixed(1), "row cache files": files.length, "row cache, MB": (cacheBytes / 1e6).toFixed(2) });
  check("The row cache is on disk under the state folder, one file for each record", files.length === BIG + 6, `${files.length} files`);
  check("The row cache is under 10% of the size of the records", cacheBytes > 0 && cacheBytes < recordBytes / 10, `${(cacheBytes / 1e6).toFixed(2)} MB for ${(recordBytes / 1e6).toFixed(1)} MB of records`);
  check("The old claude-code/2 discard mark of fox still reads as discarded", row(first, FOX)?.status === "discarded");

  // A changed record shows at once: an appended message, then an edit in place with the same size.
  writeFileSync(deltaFile, readFileSync(deltaFile, "utf8") + JSON.stringify(user(DELTA, `${DELTA}-2`, "Also add the upgrade notes.", at(22, 2))) + "\n");
  let listed = await rows();
  check("An appended message shows at once", row(listed, DELTA)?.parts === 3 && isDeepStrictEqual(listed, await uncached()), `parts ${row(listed, DELTA)?.parts}`);
  const before = statSync(deltaFile);
  writeFileSync(deltaFile, readFileSync(deltaFile, "utf8").replace("Title word Kappa", "Title word Sigma"));
  utimesSync(deltaFile, before.atime, new Date(before.mtimeMs + 5000));
  listed = await rows();
  check("An edit in place with the same size shows at once", statSync(deltaFile).size === before.size && /Sigma/.test(row(listed, DELTA)?.title ?? "") && isDeepStrictEqual(listed, await uncached()), `title ${row(listed, DELTA)?.title}`);

  // A new capture changes the row state at once. The capture runs in a worker, with the stub runner.
  check("alpha starts as new", row(listed, ALPHA)?.status === "new");
  const view = (await post("preview", { input: input!.id, path: alphaFile })).body;
  const captured = await job((await post("capture", { input: input!.id, path: alphaFile, revision: view.revision, confirmed: true })).body);
  listed = await rows();
  check("A new capture changes the row state at once", captured?.state === "done" && row(listed, ALPHA)?.status === "captured" && !!row(listed, ALPHA)?.previous
    && isDeepStrictEqual(listed, await uncached()), `capture ${captured?.state} ${captured?.result?.error ?? ""}, row ${row(listed, ALPHA)?.status}`);

  // A discard and an undo show at once.
  await post("discard", { input: input!.id, path: bravoFile, discarded: true });
  listed = await rows();
  const discarded = row(listed, BRAVO)?.status;
  check("A discard shows at once", discarded === "discarded" && isDeepStrictEqual(listed, await uncached()), `row ${discarded}`);
  await post("discard", { input: input!.id, path: bravoFile, discarded: false });
  listed = await rows();
  check("An undo of the discard shows at once", row(listed, BRAVO)?.status === "new" && isDeepStrictEqual(listed, await uncached()), `row ${row(listed, BRAVO)?.status}`);

  // A close mark shows at once.
  check("charlie starts open", row(listed, CHARLIE)?.state === "open");
  const closed = await post("close", { input: input!.id, path: charlieFile });
  listed = await rows();
  check("A close mark shows at once", !closed.body.error && row(listed, CHARLIE)?.state === "done" && isDeepStrictEqual(listed, await uncached()), `row ${row(listed, CHARLIE)?.state} ${closed.body.error ?? ""}`);

  // A preanalysis, then a source edit and a record change: the maps listing says older at once.
  const mapped = await job((await post("map", { items: [{ input: input!.id, path: echoFile }], confirmed: true })).body);
  let maps = (await post("maps")).body as any[];
  const echoMap = () => maps.find(item => String(item.path).includes(ECHO));
  check("A preanalysis reads as ready", mapped?.state === "done" && echoMap()?.current === "ready" && isDeepStrictEqual(maps, await uncached("maps")), `map ${mapped?.state}, ${echoMap()?.current}`);
  maps = (await post("maps")).body;
  check("The cached maps listing equals the listing with the cache off", echoMap()?.current === "ready" && isDeepStrictEqual(maps, await uncached("maps")));
  check("The maps listing keeps the revisions of now in the cache", existsSync(join(state, "cache/maps", input!.id)) && readdirSync(join(state, "cache/maps", input!.id)).length === 1);
  writeFileSync(echoFile, readFileSync(echoFile, "utf8") + JSON.stringify(user(ECHO, `${ECHO}-9`, "And Asia later.", at(23, 9))) + "\n");
  maps = (await post("maps")).body;
  check("A record change makes the preanalysis older at once", echoMap()?.current === "older" && (echoMap()?.changed ?? []).includes("session") && isDeepStrictEqual(maps, await uncached("maps")),
    `${echoMap()?.current} ${JSON.stringify(echoMap()?.changed)}`);
  const echoView = (await post("preview", { input: input!.id, path: echoFile })).body;
  const edited = await post("edit", { input: input!.id, path: echoFile, revision: echoView.revision, texts: ["Pick the tide provider for all of Europe.", "Harborline covers Europe.", "And Asia later."] });
  maps = (await post("maps")).body;
  check("A source edit makes the preanalysis older at once", !edited.body.error && echoMap()?.current === "older" && JSON.stringify(echoMap()?.changed) === JSON.stringify(["session", "edits"])
    && isDeepStrictEqual(maps, await uncached("maps")), `${edited.body.error ?? ""} ${echoMap()?.current} ${JSON.stringify(echoMap()?.changed)}`);

  // A corrupt or old cache file is ignored and written again.
  const all = cacheFiles();
  all.forEach((file, i) => writeFileSync(file, i % 2 ? "{ not json" : JSON.stringify({ version: "rows/0", old: true })));
  listed = await rows();
  const rewritten = cacheFiles().every(file => { try { const value = JSON.parse(readFileSync(file, "utf8")); return !value.old; } catch { return false; } });
  check("A corrupt or old cache file is ignored and written again", all.length > 0 && isDeepStrictEqual(listed, await uncached()) && rewritten, `${all.length} files`);

  // gcontext inbox reads the same rows with the cache.
  const { listInbox } = await import("../../src/readers/inbox.js");
  const inbox = await listInbox(name);
  process.env.GCONTEXT_ROW_CACHE = "off";
  const inboxOff = await listInbox(name);
  delete process.env.GCONTEXT_ROW_CACHE;
  check("gcontext inbox gives the same rows with the cache and without it", inbox.rows.length === BIG + 6 && isDeepStrictEqual(inbox, inboxOff), `${inbox.rows.length} rows`);

  // An in-process action that throws answers an error, and the server keeps answering.
  const broken = await post("records", { instance: "broken" });
  const missing = await post("handbook-file", { path: "../../etc/passwd" });
  const after = await post("catalog", {});
  check("An in-process action that throws answers an error", broken.status === 400 && typeof broken.body.error === "string" && missing.status === 400 && typeof missing.body.error === "string",
    `${broken.status} ${broken.body.error}; ${missing.status} ${missing.body.error}`);
  check("The server keeps answering after the error", after.status === 200 && Array.isArray(after.body.instances) && (await rows()).length === BIG + 6);

  // Where each action ran.
  for (const action of ["catalog", "records", "maps", "preview", "handbook-file"]) check(`${action} runs in the server process`, isDeepStrictEqual(where(action), ["process"]), JSON.stringify(where(action)));
  for (const action of ["capture", "discard", "close", "edit", "map"]) check(`${action} still runs in a worker`, isDeepStrictEqual(where(action), ["worker"]), JSON.stringify(where(action)));
} catch (error) { crash = error instanceof Error ? error.stack ?? error.message : String(error); check("The proof ran to its end", false, crash); }
server.close();

const passed = checks.filter(item => item.pass).length;
const lines = ["# Viewer speed proof", "", "Repeat:", "", "```text", "npm run e2e:speed", "```", "",
  "A generated handbook with large Claude Code records, a temporary data folder, and the stub runner. No model call.", "",
  `## Latest run: ${passed} of ${checks.length} checks pass`, "", ...checks.map(item => `- ${item.pass ? "PASS" : "FAIL"}: ${item.text}${item.detail ? ` (${item.detail})` : ""}`), "",
  "## Timing on this machine", "", "| Measure | Value |", "| --- | --- |", ...Object.entries(timing).map(([key, value]) => `| ${key} | ${value} |`), "",
  `Temporary run: ${run}`, ""];
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/viewer-speed.md"), lines.join("\n"));
process.stdout.write(`${passed} of ${checks.length} checks pass. Artifact: tests/e2e/artifacts/viewer-speed.md\n`);
process.exit(passed === checks.length ? 0 : 1);
