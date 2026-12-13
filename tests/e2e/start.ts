import { makeTempRun } from "./tmp-run.mjs";
// The proof of Start a handbook: the empty Create, a handbook
// with no rules, PUT /rules/<name>, the commands of the prompt of the Start box, the four checks, the kickoff text, and
// the refusal of a capture before the rules. Since the rules can change at any time, also GET
// /rules/<name>, the later saves with the version, their records in the Changes list, and their Undo.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. The empty Create writes a rules.md, a {{...}} blank, or no start mark; the viewer does not list the handbook, or
//     its Rules page, Agents tab, or Sessions tab fails with no rules.
//  2. A capture of a handbook with no rules runs, opens a capture folder, or reaches a model call; or the preview of a
//     session fails with no rules, so the person cannot see it.
//  3. PUT /rules takes a text that the Rules page refuses (no keep line, an ID of gcontext), a page of another site,
//     or a second save that overwrites the rules.
//  4. The prompt keeps a blank, names another handbook or server, or a command of it does not run as it is.
//  5. The connect command registers another agent ID, client, or project than Connect of the waiting list.
//  6. A check turns done before its event, or not after it; the order of the checks changes.
//  7. The kickoff text does not come at the start, keeps a blank, or stays after the first accepted capture.
//  8. A handbook of today shows the Start box, or gets the kickoff text.
//  9. The box shows a subtitle, a hint, or a cost note, or stays when every check is done; the page keeps the select or
//     the client cards.
// 10. The proof writes outside its temporary folders, or makes a model call.
// 11. GET /rules answers another text or version than rules.md has. A later save with an old version, with none, or
//     with no version overwrites the rules; a refused save changes rules.md; a save during a capture writes.
// 12. A later save keeps no record, a record with no agent or no text before, or a second record for the same text; the
//     Changes list does not show it; Undo does not bring the old text back, runs over a newer change or during a capture.
// 13. The read and the save commands of the prompt do not run with sh, curl, and jq, or the save sends no version.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-start-");
const data = join(run, "data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const books = join(run, "handbooks"), claudeConfig = join(run, "claude-config"), project = join(run, "projects", "short-videos");
const name = "demo", today = "today";
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111";
const DEMO_SERVER = "http://localhost:4330";
const log: object[] = [];

const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const tree = (folder: string, prefix = ""): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? [`${prefix}${entry.name}/`, ...tree(join(folder, entry.name), `${prefix}${entry.name}/`)] : [`${prefix}${entry.name}`]).sort();
for (const folder of [data, home, tmp, bin, books, claudeConfig, project]) mkdirSync(folder, { recursive: true });

const stamp = (folder: string) => existsSync(folder) ? `${statSync(folder).mtimeMs} ${readdirSync(folder).sort().join(",")}` : "absent";
const realFolders = [join(homedir(), ".gcontext"), join(homedir(), "gcontext-handbooks")];
const realBefore = realFolders.map(stamp);

// A fake claude command: it records each call. Nothing may call claude -p.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });

const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const env: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: books, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-answers") };

type Reply = { status: number; body: string; json: any };
let port = 0, base = "";
function call(method: string, path: string, body?: string | Buffer, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, agent: false, headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", part => chunks.push(part));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let value: any = null;
        try { value = JSON.parse(text); } catch { value = null; }
        log.push({ request: `${method} ${path}`, body: typeof body === "string" ? body.slice(0, 300) : body ? `${body.length} bytes` : undefined, status: res.statusCode, answer: text.slice(0, 600) });
        done({ status: res.statusCode ?? 0, body: text, json: value });
      });
    });
    req.on("error", fail);
    req.setTimeout(120000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}
const asJson = { "content-type": "application/json" };
const action = async (actionName: string, body: object): Promise<Reply> => call("POST", `/workspace/${actionName}`, JSON.stringify(body), asJson);
const startView = async (handbook = name, server = base) => (await action("handbook-start", { instance: handbook, server })).json;
const checksOf = (view: any) => view.checks.map((check: any) => `${check.done ? "x" : "-"} ${check.label}`).join(" | ");
const doneOf = (view: any) => view.checks.map((check: any) => check.done ? 1 : 0).join("");
const putRules = (text: string, headers: Record<string, string> = {}, query = "") => call("PUT", `/rules/${name}${query}`, text, { "content-type": "text/markdown", ...headers });
const getRules = (headers: Record<string, string> = {}) => call("GET", `/rules/${name}`, undefined, headers);
const versionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const hookStart = (agent: string, handbook = name, cwd = project) => call("POST", `/hooks/${handbook}/${agent}`, JSON.stringify({ session_id: S1, transcript_path: join(cwd, `${S1}.jsonl`), cwd,
  permission_mode: "default", hook_event_name: "SessionStart" }), asJson);
const line = (uuid: string, type: "user" | "assistant", text: string, time: string) => `${JSON.stringify({ uuid, sessionId: S1, type, cwd: project, timestamp: time,
  gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] } })}\n`;
async function sendRecord(agent: string): Promise<Reply> {
  const form = new FormData();
  form.set("input", JSON.stringify({ session_id: S1, transcript_path: join(project, `${S1}.jsonl`), cwd: project, permission_mode: "default", hook_event_name: "Stop" }));
  form.set("record", new Blob([line("k1", "user", "Kickoff: the project makes short videos for Instagram.", "2026-11-16T10:00:00.000Z")
    + line("k2", "assistant", "Found: one video each week, vertical format.", "2026-11-16T10:01:00.000Z")]), `${S1}.jsonl`);
  const encoded = new Response(form);
  return call("POST", `/records/${name}/${agent}`, Buffer.from(await encoded.arrayBuffer()), { "content-type": encoded.headers.get("content-type")! });
}
// The code block of the prompt after a line that holds marker: the lines between ```sh and ```, without the indent.
function blockAfter(prompt: string, marker: string): string {
  const rows = prompt.slice(prompt.indexOf(marker)).split("\n");
  const from = rows.findIndex(row => row.trim() === "```sh"), to = rows.findIndex((row, i) => i > from && row.trim() === "```");
  if (from < 0 || to < 0) throw new Error(`no code block after "${marker}"`);
  return rows.slice(from + 1, to).map(row => row.replace(/^ {5}/, "")).join("\n");
}
const sh = (script: string, cwd: string) => {
  const ran = spawnSync("sh", ["-c", script], { cwd, env, encoding: "utf8", timeout: 30000 });
  log.push({ shell: script.slice(0, 400), cwd, code: ran.status, stdout: ran.stdout, stderr: ran.stderr });
  return { code: ran.status, stdout: ran.stdout ?? "", stderr: ran.stderr ?? "" };
};

const RULES = "# Rules of the handbook demo\n\nAgents: Claude Code in the project short-videos.\nPurpose: a later session finds how to make and publish the short videos.\n\n## Keep\n\n- video-format: A choice of format, length, or style of a video, with its reason.\n- publish-step: A step of how a video is published.\n\n## Drop\n\n- one-draft: The text of one draft.\n\n## Writing\n\n- One short section for each topic.\n";

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
let child: ChildProcess | undefined, output = "";
process.on("exit", () => child?.kill("SIGKILL"));
async function startServe(): Promise<void> {
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(port)], { cwd: run, env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext serve ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await call("GET", "/")).status === 200) return; } catch { await sleep(100); }
  }
  throw new Error(`gcontext serve did not answer: ${output.slice(0, 600)}`);
}

type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "The empty Create of Start a handbook, with no client in the request: one index.md with no blank, no rules.md, start \"empty\" and the client that declares start (claude-code) in settings.json; the viewer lists it; the Rules page says no rules yet; the Agents tab and the Sessions listing answer; the Start box has the prompt and four open checks (way 1)",
  2: "Before the rules: the preview of a session works, the capture and the capture queue are refused with \"No rules yet.\", no capture folder opens, and the Rules page refuses a save (way 2)",
  3: "PUT /rules/<name>: GET answers no text and no version; an empty text, a text with no keep line, and a text with the ID secret of gcontext give 400; another site gives 403 (PUT and GET); the save command of the prompt (if-match: none) gives 200 with the version and writes the text; GET answers the text and its version; a second save with no version gives 428, and a second first save (if-match: none) gives 409, and both change nothing; only Rules saved turns done (ways 3, 4, 6, 11)",
  4: "The plugin asks from the project folder (POST /hooks/where): the folder appears in the shared waiting list and neither handbook is connected (way 6)",
  5: "The connect command of the prompt, run with sh in the project folder: it registers the agent that Connect of the waiting list proposes (the machine and the folder name), with the client claude-code, does both, and the project of pwd -P; the folder leaves the waiting list; a second run changes nothing; Project connected turns done (ways 4, 5, 6)",
  6: "The kickoff text at the session start: kickoff-at-start.md with the name and the rules filled, no blank, not the index text (way 7)",
  7: "A session record of the agent arrives: Kickoff session arrived turns done, First content in the handbook stays open (way 6)",
  8: "A capture with files is accepted: every check is done, the box goes, and the next session start gets the index text again (ways 6, 7, 9)",
  9: "A handbook of today (start coding): no prompt and no check, its agent gets the index text, never the kickoff (way 8)",
  10: "The page, rendered with the viewer components through Vite: Start a handbook has one name field and Create, no select and no client card; the box has Start, For your agent with Copy and the prompt, Checks with four rows in order (done rows filled, waiting rows muted), and no other text; the box is hidden when every check is done or there is no prompt (ways 9)",
  11: "The prompt for the handbook demo on the server http://localhost:4330 (printed below) keeps no blank, names demo and the server in every command (way 4)",
  12: "The rules change at any time: the read command of the prompt prints the version and the text; the save command with that version gives 200 and a new version; an old version and none give 409, no version 428, a bad text 400, a held lock 409 with the capture message, and none of them changes rules.md; the same text keeps no record; each replace has a record of the kind rules with its agent (or an agent), the text before and after, in the Changes list as rules changed, by ...; Undo over a newer change and Undo during a capture are refused; Undo brings back the old text and its version; the fact index counts no rules change (ways 11, 12, 13)",
  13: "The proof stays in its temporary folders: ~/.gcontext and ~/gcontext-handbooks did not change, the model runner is the stub, and the fake claude command got no call (way 10)",
};
const TOTAL = Object.keys(TITLES).length;
const results = new Map<number, Result>();
async function check(n: number, body: (note: (text: string) => void) => Promise<void>) {
  const notes: string[] = [];
  try { await body(text => notes.push(text)); results.set(n, { ok: true, notes }); }
  catch (error) { results.set(n, { ok: false, notes, error: message(error) }); }
  const result = results.get(n)!;
  console.log(`${result.ok ? "pass" : "FAIL"}  ${n}. ${TITLES[n]}${result.error ? `\n      ${result.error}` : ""}`);
}
const ensure = (ok: unknown, text: string) => { if (!ok) throw new Error(text); };

let agentId = "", demoPrompt = "";
const state = join(data, name), handbook = join(books, name);
try {
  await startServe();

  await check(1, async note => {
    const created = await action("handbook-create", { name, start: "empty" });
    ensure(created.status === 200 && created.json.files?.join(",") === "index.md", `Create: ${created.body}`);
    const index = read(join(handbook, "index.md"));
    ensure(index.startsWith("# demo handbook") && !index.includes("{{"), `index.md: ${index}`);
    ensure(!existsSync(join(state, "rules.md")), "the empty Create wrote rules.md");
    const settings = json(join(state, "settings.json"));
    ensure(settings.start === "empty" && settings.clients.join(",") === "claude-code" && settings.reader.name === "package", `settings.json: ${JSON.stringify(settings)}`);
    const catalog = (await action("catalog", {})).json;
    ensure(catalog.instances.some((item: any) => item.name === name && !item.problem), `the catalog: ${JSON.stringify(catalog.instances)}`);
    const rules = (await action("rules-view", { instance: name })).json;
    ensure(rules.none === true && rules.text === "" && rules.parts === null && rules.parseError === null && rules.versions.length === 0, `rules-view: ${JSON.stringify(rules)}`);
    const tab = await action("connection", { instance: name });
    ensure(tab.status === 200 && tab.json.blocks.some((block: any) => block.state === "waiting" && block.client.id === "claude-code"), `the Agents tab: ${tab.body.slice(0, 300)}`);
    const records = await action("records", { instance: name });
    ensure(records.status === 200 && Array.isArray(records.json), `the Sessions listing: ${records.body}`);
    const view = await startView();
    ensure(view.prompt && view.checks.length === 4 && doneOf(view) === "0000", `the box: ${JSON.stringify(view)}`);
    ensure(checksOf(view) === "- Rules saved | - Project connected | - Kickoff session arrived | - First content in the handbook", `the checks: ${checksOf(view)}`);
    note(`Create answered ${JSON.stringify(created.json.files)}. The state folder holds ${tree(state).join(", ")}. settings.json: start ${settings.start}, clients ${settings.clients.join(",")}. The Rules page: none. The checks: ${checksOf(view)}.`);
  });

  await check(2, async note => {
    write(join(state, "inbox", "pkg-a.json"), `${JSON.stringify({ schema: 1, handbook: name, session: "pkg-a", agent: { name: "notes" }, sentAt: "2026-11-16T09:00:00Z", ended: true,
      parts: [{ text: "A note that came before the rules.", origin: "note", at: "2026-11-16T08:59:00Z" }] }, null, 2)}\n`);
    const rows = (await action("records", { instance: name })).json;
    const row = rows.find((item: any) => !item.error);
    ensure(row, `no row: ${JSON.stringify(rows)}`);
    const preview = await action("preview", { instance: name, input: row.input, path: row.path });
    ensure(preview.status === 200 && preview.json.revision && preview.json.keep.length === 0, `the preview: ${preview.body.slice(0, 300)}`);
    const readable = await action("queue", { instance: name, input: row.input, paths: [row.path], confirmed: true });
    ensure(readable.json?.error === "No rules yet.", `the capture queue check: ${readable.body}`);
    const started = await action("capture", { instance: name, input: row.input, path: row.path, revision: preview.json.revision, confirmed: true });
    ensure(started.status === 202 && started.json.id, `the capture: ${started.body}`);
    let job: any = started.json;
    for (let i = 0; i < 200 && job.state === "running"; i++) { await sleep(100); job = (await call("GET", `/workspace/jobs/${job.id}`)).json; }
    ensure(job.state === "failed" && job.result?.error === "No rules yet.", `the capture job: ${JSON.stringify(job)}`);
    ensure(!existsSync(join(state, "traces")) || !tree(join(state, "traces")).some(path => /capture-|rerun-/.test(path)), `a capture folder: ${tree(join(state, "traces")).join(", ")}`);
    const save = await action("rules-save", { instance: name, text: RULES, base: "" });
    ensure(/no rules yet/.test(save.json?.error ?? ""), `the Rules page save: ${save.body}`);
    note(`The preview of the package pkg-a answers with no keep line. The capture queue check: "${readable.json.error}". The capture job: ${job.state}, "${job.result.error}". No capture folder. The Rules page save: "${save.json.error}".`);
  });

  await check(3, async note => {
    const empty = await putRules("   \n");
    const noKeep = await putRules("# Rules\n\nPurpose: x.\n\n## Drop\n\n- one-draft: The text of one draft.\n");
    const builtIn = await putRules(RULES.replace("- one-draft: The text of one draft.", "- secret: A key."));
    const other = await putRules(RULES, { origin: "https://evil.example" });
    const otherGet = await getRules({ origin: "https://evil.example" });
    const none = await getRules();
    ensure(none.status === 200 && none.json.text === null && none.json.version === null, `GET before the rules: ${none.status} ${none.body}`);
    ensure(empty.status === 400 && noKeep.status === 400 && builtIn.status === 400 && other.status === 403 && otherGet.status === 403, `the refusals: ${[empty, noKeep, builtIn, other, otherGet].map(item => `${item.status} ${item.body}`).join(" | ")}`);
    ensure(!existsSync(join(state, "rules.md")), "a refused save wrote rules.md");
    const prompt = (await startView()).prompt as string;
    const save = blockAfter(prompt, "Save the rules:").replace("<the rules>", RULES.replace(/\n$/, ""));
    const ran = sh(save, project);
    const answer = JSON.parse(ran.stdout || "null");
    ensure(ran.code === 0 && answer?.saved === name && answer.keep.join(",") === "video-format,publish-step" && answer.drop.join(",") === "one-draft" && answer.version === versionOf(RULES), `the save command: ${ran.code} ${ran.stdout} ${ran.stderr}`);
    ensure(read(join(state, "rules.md")) === RULES, `rules.md: ${read(join(state, "rules.md"))}`);
    ensure(!existsSync(join(state, "changes")), `the first save made a record: ${tree(join(state, "changes")).join(", ")}`);
    const got = await getRules();
    ensure(got.status === 200 && got.json.text === RULES && got.json.version === versionOf(RULES), `GET after the save: ${got.body}`);
    const again = await putRules(RULES.replace("one-draft", "two-drafts"));
    const first = await putRules(RULES.replace("one-draft", "two-drafts"), { "if-match": "none" });
    ensure(again.status === 428 && again.json.error === `The handbook has rules. Read them first (GET /rules/${name}), then save the whole text with the header if-match: <version>.`
      && first.status === 409 && first.json.error === `The rules changed since you read them. Read them again (GET /rules/${name}), then save the whole text with the header if-match: <version>.`
      && read(join(state, "rules.md")) === RULES, `the second save: ${again.status} ${again.body} | ${first.status} ${first.body}`);
    const view = await startView();
    ensure(doneOf(view) === "1000", `the checks: ${checksOf(view)}`);
    const rules = (await action("rules-view", { instance: name })).json;
    ensure(!rules.none && rules.parts?.keep.length === 2, `rules-view after the save: ${JSON.stringify(rules).slice(0, 300)}`);
    note(`Refused: empty ${empty.status} "${empty.json.error}"; no keep line ${noKeep.status} "${noKeep.json.error}"; ID secret ${builtIn.status} "${builtIn.json.error}"; another site ${other.status}.`);
    note(`GET before the rules: ${none.body}. GET after: version ${got.json.version}, the text of rules.md. GET from another site: ${otherGet.status}.`);
    note(`The save command of the prompt:\n${save}\nanswered ${ran.stdout.trim()}. No record for the first save. A second save with no version: ${again.status} "${again.json.error}" With if-match: none: ${first.status} "${first.json.error}" The checks: ${checksOf(view)}.`);
  });

  await check(4, async note => {
    const other = await action("handbook-create", { name: "harbor", start: "empty" });
    ensure(other.status === 200, other.body);
    const where = await call("POST", "/hooks/where", JSON.stringify({ project, machine: "testmac" }), asJson);
    ensure(where.status === 404, `the plugin call: ${where.status} ${where.body}`);
    const waiting = (await call("GET", "/hooks/waiting")).json.waiting;
    ensure(waiting.some((item: { project: string }) => item.project === project), JSON.stringify(waiting));
    ensure(doneOf(await startView("harbor")) === "0000", "the waiting folder appeared connected to harbor");
    const view = await startView();
    ensure(doneOf(view) === "1000", `the checks: ${checksOf(view)}`);
    note(`POST /hooks/where answered ${where.status}: ${where.json.error} The checks: ${checksOf(view)}.`);
  });

  await check(5, async note => {
    const prompt = (await startView()).prompt as string;
    const connect = blockAfter(prompt, "Connect this folder to the handbook:");
    const host = spawnSync("hostname", ["-s"], { encoding: "utf8" }).stdout.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let proposed = "";
    try { proposed = (await vite.ssrLoadModule("/src/client-steps.tsx")).proposedAgent({ project, machine: host, last: new Date().toISOString() }); } finally { await vite.close(); }
    const ran = sh(connect, project);
    ensure(ran.code === 0, `the connect command: ${ran.code} ${ran.stderr}`);
    const answer = JSON.parse(ran.stdout);
    agentId = answer.id;
    const file = json(join(state, "agents", `${proposed}.json`));
    // The body of Connect of the waiting list (Found of viewer/src/client-steps.tsx).
    const button = { id: proposed, label: proposed, client: "claude-code", does: "both", project };
    ensure(agentId === proposed && file.id === button.id && file.label === button.label && file.client === button.client && file.does === button.does && file.reader?.project === button.project,
      `the agent: ${JSON.stringify(file)}, the button would send ${JSON.stringify(button)}`);
    const waiting = (await call("GET", "/hooks/waiting")).json.waiting;
    ensure(!waiting.some((item: any) => item.project === project), `the waiting list: ${JSON.stringify(waiting)}`);
    const before = read(join(state, "agents", `${proposed}.json`));
    const second = sh(connect, project);
    ensure(second.code === 0 && read(join(state, "agents", `${proposed}.json`)) === before, `the second connect: ${second.stdout} ${second.stderr}`);
    const view = await startView();
    ensure(doneOf(view) === "1100", `the checks: ${checksOf(view)}`);
    ensure(view.kickoffHint?.includes("reopen it in the connected project folder"), JSON.stringify(view));
    ensure(doneOf(await startView("harbor")) === "0000", "connecting demo marked harbor connected");
    note(`The connect command:\n${connect}\nIn ${project.replace(run, "<run>")} on the host ${host} it registered ${agentId}, the ID that Connect proposes. The agent file: client ${file.client}, does ${file.does}, project ${file.reader.project.replace(run, "<run>")}. The checks: ${checksOf(view)}.`);
  });

  await check(6, async note => {
    const start = await hookStart(agentId);
    const text: string = start.json?.hookSpecificOutput?.additionalContext ?? "";
    ensure(start.status === 200 && text.startsWith("This project has the gcontext handbook demo. It is new and empty. This session is its kickoff") && text.includes(RULES.trim()) && !text.includes("{{")
      && !text.includes("It is on a server, not in this folder"), `the start text: ${start.body.slice(0, 500)}`);
    note(`The start text (${text.length} characters) begins: "${text.split("\n")[0]}" and holds the rules.`);
  });

  await check(7, async note => {
    const sent = await sendRecord(agentId);
    ensure(sent.status >= 200 && sent.status < 300, `the record: ${sent.status} ${sent.body}`);
    const view = await startView();
    ensure(doneOf(view) === "1110", `the checks: ${checksOf(view)}`);
    ensure(!view.kickoffHint, "the restart instruction remained after the session arrived");
    note(`POST /records/demo/${agentId} answered ${sent.status}. The checks: ${checksOf(view)}.`);
  });

  await check(8, async note => {
    // An accepted capture, as Accept leaves it: the capture folder with addition/status.json, and the changed file.
    const dir = join(state, "traces", S1, "capture-2026-11-16T10-05-00");
    write(join(dir, "addition", "status.json"), `${JSON.stringify({ status: "accepted", changed: ["index.md"] }, null, 2)}\n`);
    writeFileSync(join(handbook, "index.md"), `${read(join(handbook, "index.md"))}\n- One video each week, vertical format.\n`);
    const view = await startView();
    ensure(doneOf(view) === "1111", `the checks: ${checksOf(view)}`);
    const start = await hookStart(agentId);
    const text: string = start.json?.hookSpecificOutput?.additionalContext ?? "";
    ensure(text.startsWith("This project has the gcontext handbook demo. It is on a server, not in this folder.") && !text.includes("kickoff") && text.includes("One video each week"), `the start text: ${text.slice(0, 400)}`);
    note(`The checks: ${checksOf(view)}. The next start text begins: "${text.split("\n")[0]}" and holds the root guide with the accepted line.`);
  });

  await check(9, async note => {
    const created = await action("handbook-create", { name: today, start: "coding", clients: ["claude-code"] });
    ensure(created.status === 200, `Create: ${created.body}`);
    const view = await startView(today);
    ensure(view.prompt === null && view.checks.length === 0, `the box of today: ${JSON.stringify(view)}`);
    const other = join(run, "projects", "today");
    mkdirSync(other, { recursive: true });
    const reg = await call("POST", `/agents/${today}`, JSON.stringify({ id: "mac-today", label: "mac-today", client: "claude-code", does: "both", project: other }), asJson);
    ensure(reg.status === 200, `the register: ${reg.body}`);
    const text: string = (await hookStart("mac-today", today, other)).json?.hookSpecificOutput?.additionalContext ?? "";
    ensure(text.startsWith("This project has the gcontext handbook today. It is on a server") && !text.includes("kickoff"), `the start text of today: ${text.slice(0, 300)}`);
    note(`today: handbook-start answered ${JSON.stringify(view)}; its agent gets "${text.split("\n")[0]}"`);
  });

  await check(10, async note => {
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    const out: Record<string, string | boolean> = {};
    try {
      const page = await vite.ssrLoadModule("/src/connection-page.tsx");
      const mid = { prompt: "Set up the gcontext handbook demo.", checks: [["Rules saved", true], ["Project connected", false], ["Kickoff session arrived", false], ["First content in the handbook", false]].map(([label, done]) => ({ label, done })) };
      out.box = renderToStaticMarkup(h(page.StartBoxView, { view: mid }));
      out.startPage = renderToStaticMarkup(h(page.StartHandbookPage, { created: () => undefined }));
      out.openMid = page.startOpen(mid);
      out.openDone = page.startOpen({ ...mid, checks: mid.checks.map(item => ({ ...item, done: true })) });
      out.openNone = page.startOpen({ prompt: null, checks: [] });
    } finally { await vite.close(); }
    const box = out.box as string, startPage = out.startPage as string;
    const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    ensure(plain(box) === "Start For your agent Copy Set up the gcontext handbook demo. Checks Rules saved , done Project connected , waiting Kickoff session arrived , waiting First content in the handbook , waiting",
      `the box text: ${plain(box)}`);
    ensure(/<h2>Start<\/h2>/.test(box) && /<h3>For your agent<\/h3><button type="button" class="conn-create"/.test(box) && /<pre data-start-prompt="">/.test(box), `the box parts: ${box}`);
    ensure((box.match(/<li class="done"/g) ?? []).length === 1 && (box.match(/<li class="wait"/g) ?? []).length === 3 && (box.match(/<svg/g) ?? []).length === 1, `the check rows: ${box}`);
    ensure(out.openMid === true && out.openDone === false && out.openNone === false, `startOpen: ${JSON.stringify(out)}`);
    ensure(/<h1>Start a handbook<\/h1>/.test(startPage) && (startPage.match(/<input/g) ?? []).length === 1 && /<button type="submit" class="conn-create" disabled="">Create<\/button>/.test(startPage)
      && !startPage.includes("<select") && !startPage.includes("conn-card") && startPage.includes(">Makes an empty handbook on this server. No model call. Then you connect your first agent.</p>"), `Start a handbook: ${startPage}`);
    const built = readdirSync(join(repo, "viewer/dist/assets")).filter(file => file.endsWith(".js")).map(file => read(join(repo, "viewer/dist/assets", file))).join("\n");
    ensure(built.includes("+ Start a handbook") && !built.includes("+ New handbook") && !built.includes("Which agents will connect?"), "the built page still has New handbook");
    note(`The box: ${plain(box)}. Start a handbook: ${plain(startPage)}. The built page offers + Start a handbook, no + New handbook.`);
  });

  await check(11, async note => {
    const view = await startView(name, DEMO_SERVER);
    demoPrompt = view.prompt;
    ensure(!/\{\{|<server>|<name>/.test(demoPrompt) && demoPrompt.includes(`curl -sS -X PUT '${DEMO_SERVER}/rules/demo'"?agent=`) && demoPrompt.includes(`\`curl -sS '${DEMO_SERVER}/rules/demo' | jq -r '.version, .text'\``) && demoPrompt.includes(`curl -sS -X POST '${DEMO_SERVER}/agents/demo'`)
      && demoPrompt.includes(`--config server=${DEMO_SERVER}`) && !demoPrompt.includes(base), `the prompt: ${demoPrompt}`);
    note(`${demoPrompt.split("\n").length} lines, below.`);
  });

  await check(12, async note => {
    const v1 = versionOf(RULES);
    const RULES2 = RULES.replace("- one-draft: The text of one draft.", "- one-draft: The text of one draft.\n- old-trend: A trend that is over.");
    const RULES3 = RULES2.replace("One short section for each topic.", "One short section for each topic, with its date.");
    const v2 = versionOf(RULES2), v3 = versionOf(RULES3);
    const rulesNow = () => read(join(state, "rules.md"));
    const records = () => existsSync(join(state, "changes")) ? readdirSync(join(state, "changes")).length : 0;
    const prompt = (await startView()).prompt as string;
    // The read command: the inline command of the line "To change the rules later".
    const readCommand = /read them first: `([^`]+)`, then save the whole text with the version you read\./.exec(prompt)?.[1];
    ensure(readCommand, `no read command in the prompt: ${prompt}`);
    const readRun = sh(readCommand!, project);
    ensure(readRun.code === 0 && readRun.stdout === `${v1}\n${RULES}\n`, `the read command: ${readRun.code} ${JSON.stringify(readRun.stdout)} ${readRun.stderr}`);
    const read1 = readRun.stdout.split("\n")[0]!;
    // The save command of the prompt, with the version that the read command printed in place of none.
    const saveCommand = blockAfter(prompt, "Save the rules:");
    ensure(saveCommand.includes("-H 'if-match: none'") && saveCommand.includes("?agent="), `the save command sends no version or no agent: ${saveCommand}`);
    const save = saveCommand.replace("-H 'if-match: none'", `-H 'if-match: ${read1}'`).replace("<the rules>", RULES2.replace(/\n$/, ""));
    const saved = sh(save, project);
    const answer = JSON.parse(saved.stdout || "null");
    ensure(saved.code === 0 && answer?.saved === name && answer.version === v2 && answer.drop.join(",") === "one-draft,old-trend" && rulesNow() === RULES2, `the later save: ${saved.code} ${saved.stdout} ${saved.stderr}`);
    ensure(records() === 1, `records after the later save: ${records()}`);
    // The refusals: none of them changes rules.md or adds a record.
    const old = await putRules(RULES3, { "if-match": v1 });
    const noneVersion = await putRules(RULES3, { "if-match": "none" });
    const noVersion = await putRules(RULES3);
    const bad = await putRules(RULES3.replace("- old-trend: A trend that is over.", "- secret: A key."), { "if-match": v2 });
    const badAgent = await putRules(RULES3, { "if-match": v2 }, "?agent=no%20name");
    write(join(state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
    const locked = await putRules(RULES3, { "if-match": v2 });
    renameSync(join(state, "lock"), join(state, "lock.released"));
    const changedText = `The rules changed since you read them. Read them again (GET /rules/${name}), then save the whole text with the header if-match: <version>.`;
    ensure(old.status === 409 && old.json.error === changedText && noneVersion.status === 409 && noneVersion.json.error === changedText && noVersion.status === 428 && bad.status === 400
      && badAgent.status === 400 && locked.status === 409 && locked.json.error === "A capture is running. Save after it ends.", `the refusals: ${[old, noneVersion, noVersion, bad, badAgent, locked].map(item => `${item.status} ${item.body}`).join(" | ")}`);
    ensure(rulesNow() === RULES2 && records() === 1, `a refused save changed something: ${records()} records`);
    // The same text: 200, the same version, no record. A quoted version as an ETag passes too.
    const same = await putRules(RULES2, { "if-match": `"${v2}"` });
    ensure(same.status === 200 && same.json.version === v2 && records() === 1, `the same text: ${same.status} ${same.body} ${records()} records`);
    // A save with no agent: the record says an agent.
    const third = await putRules(RULES3, { "if-match": v2 });
    ensure(third.status === 200 && third.json.version === v3 && rulesNow() === RULES3 && records() === 2, `the third save: ${third.body}`);
    const got = await getRules();
    ensure(got.json.text === RULES3 && got.json.version === v3, `GET: ${got.body}`);
    // The Changes list: two rules rows, newest first; the older one is blocked by the newer.
    const list = (await action("handbook-changes", { instance: name })).json.rows.filter((row: any) => row.change?.kind === "rules");
    const [newer, older] = list;
    ensure(list.length === 2 && newer.agent === "an agent" && older.agent === agentId && older.change.agent === agentId && newer.change.blocked === undefined && older.change.blocked === true
      && older.files.length === 1 && older.files[0].path === "rules.md" && older.files[0].added === 1 && older.files[0].removed === 0, `the Changes list: ${JSON.stringify(list)}`);
    const texts = (await action("direct-change-texts", { instance: name, id: older.change.id })).json;
    ensure(texts.before === RULES && texts.after === RULES2, `the texts of the older record: ${JSON.stringify(texts)}`);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let markup = "";
    try {
      const views = await vite.ssrLoadModule("/src/direct-changes.tsx");
      markup = renderToStaticMarkup(h(views.HandbookChangeList, { rows: list, traces: name, busy: false, onOpen: () => undefined, onUndo: () => undefined }));
    } finally { await vite.close(); }
    const plain = markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    ensure(plain.includes("rules changed, by an agent rules.md +1 -1") && plain.includes(`rules changed, by ${agentId} rules.md +1`) && plain.includes("Changed again later. Undo the newer change first."), `the rows: ${plain}`);
    // Undo: over a newer change and during a capture it refuses; then it brings the texts back, newest first.
    const early = await action("direct-change-undo", { instance: name, id: older.change.id });
    write(join(state, "lock"), JSON.stringify({ pid: process.pid, time: new Date().toISOString() }));
    const busy = await action("direct-change-undo", { instance: name, id: newer.change.id });
    renameSync(join(state, "lock"), join(state, "lock.released"));
    ensure(early.json?.error === "Changed again later. Undo the newer change first." && busy.json?.error === "A capture is running. Save after it ends." && rulesNow() === RULES3, `the refused Undo: ${early.body} | ${busy.body}`);
    const undo1 = await action("direct-change-undo", { instance: name, id: newer.change.id });
    ensure(undo1.status === 200 && undo1.json.undone && rulesNow() === RULES2, `the Undo of the newer: ${undo1.body}`);
    const undo2 = await action("direct-change-undo", { instance: name, id: older.change.id });
    ensure(undo2.status === 200 && undo2.json.undone && rulesNow() === RULES && (await getRules()).json.version === v1, `the Undo of the older: ${undo2.body}`);
    const direct = (await action("direct-changes", { instance: name })).json;
    ensure(direct.behind === 0 && direct.changes.filter((change: any) => change.kind === "rules" && change.undone).length === 2, `direct-changes: ${JSON.stringify(direct).slice(0, 400)}`);
    const page = (await action("rules-view", { instance: name })).json;
    ensure(page.text === RULES && page.parseError === null, `the Rules page: ${JSON.stringify(page).slice(0, 300)}`);
    note(`The read command of the prompt:\n${readCommand}\nprinted the version ${read1} on its first line, then the text.`);
    note(`The save command with that version answered ${saved.stdout.trim()}.`);
    note(`Refused, rules.md unchanged: old version ${old.status}; if-match none ${noneVersion.status}; no if-match ${noVersion.status} "${noVersion.json.error}"; ID secret ${bad.status}; agent "no name" ${badAgent.status}; lock held ${locked.status} "${locked.json.error}". The same text: ${same.status}, no record.`);
    note(`The Changes list: ${plain}. The older record: before is the first rules, after the second.`);
    note(`Undo of the older first: "${early.json.error}" Undo during a capture: "${busy.json.error}" Undo of the newer, then the older: rules.md is the first text again, version ${v1}. The fact index counts ${direct.behind} files behind.`);
  });

  await check(13, async note => {
    const calls = read(claudeCalls).split("\n").filter(Boolean);
    ensure(!calls.length, `the fake claude command got: ${calls.join(" | ")}`);
    ensure(isDeepStrictEqual(realFolders.map(stamp), realBefore), "a real folder changed");
    note(`GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, TMPDIR, and CLAUDE_CONFIG_DIR are folders of <run>. GCONTEXT_MODEL_PROVIDER is stub with no answers. The fake claude command got no call. ~/.gcontext and ~/gcontext-handbooks did not change.`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  if (child && child.exitCode === null) { const ended = new Promise(done => child!.once("exit", done)); child.kill("SIGTERM"); await Promise.race([ended, sleep(15000)]); }
}

for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: "did not run" });
write(join(run, "commands.json"), JSON.stringify(log, null, 2));
const passed = [...results.values()].filter(result => result.ok).length;
// The host name of this machine is not in the artifact: it becomes <host>.
const hostName = spawnSync("hostname", ["-s"], { encoding: "utf8" }).stdout.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 64);
const plainPaths = (text: string) => text.replaceAll(run, "<run>").replaceAll(`127.0.0.1:${port}`, "127.0.0.1:<port>").replace(hostName.length > 2 ? new RegExp(hostName.replace(/[.]/g, "\\."), "gi") : /$^/, "<host>");
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${plainPaths(result.error)}` : ""}`,
  ...result.notes.map(text => plainPaths(text).split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Start a handbook proof",
  "",
  "Repeat: `npm run e2e:start` (`tsx tests/e2e/start.ts`). Exit 0 only when every check passes.",
  "",
  "Start a handbook. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, TMPDIR, and Claude. The viewer actions and the agent calls are HTTP requests. The save and the connect commands are cut from the prompt of the Start box and run with `sh` in a temporary project folder, with the real curl, jq, and hostname. The plugin call, the session record, and the accepted capture are faked the way the other proofs fake them. No capture runs, no Preanalyse, no model call. `<run>` is the temporary folder and `<port>` the port of the server.",
  "",
  "The ways it can fail are at the top of tests/e2e/start.ts, written before the code. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  "## The prompt for the handbook demo on http://localhost:4330",
  "",
  "````text",
  demoPrompt || "(not made)",
  "````",
  "",
  "Run files: `<run>/commands.json` holds each request, command, and answer.",
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/start.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/start.md. Run files: ${run}`);
process.exitCode = passed === TOTAL ? 0 : 1;
