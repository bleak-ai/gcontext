// The proof of phase 1 of clients and conventions: the conventions (manual/advanced/conventions.md), the register
// of any client, many agents for one handbook, and the text send POST /text/<name>/<agent>.
//
// The ways phase 1 can fail, written before the code. Each one is a check below.
//  1. A send to gtasks (Claude Code records and an old-form agent file) gets 404, or the inbox fails.
//  2. A second agent on a handbook is refused (409), or it replaces the first one.
//  3. The old-form (schema 1) agent file stops working: its hooks or its record sends fail, or its file changes.
//  4. gcontext connect gets an agent file that it cannot read, or the file of connect changes its form.
//  5. The sent text shows in no list: not in gcontext inbox, not in the viewer.
//  6. The row shows open for 30 minutes, and the capture refuses it.
//  7. The row has no start time: it sorts first, and since of settings.json does not apply.
//  8. A capture of the text makes no proposal, or makes a model call.
//  9. A second send with the same id is replaced in silence, or refused with the same text.
// 10. Two sends with the same id at the same moment write two times, or both answer new.
// 11. Two sends without an id at the same moment get the same id.
// 12. An empty text, only spaces, not UTF-8, or over the size limit: no plain refusal at the send, a failure later.
// 13. A title with a new line, or an id that fails the session ID rule, is taken.
// 14. An id or an agent name with "/", "..", a space, or an encoded slash makes a path outside the folder.
// 15. A send to a handbook that does not exist does not give 404, or it writes something.
// 16. A send from an agent that did not register is taken, or its message does not say how to register.
// 17. A send from an agent that registered to read only is taken.
// 18. A handbook with evidence in settings.json takes plain text, and its capture drops every piece.
// 19. A broken agent file stops the other agents from sending, or stops the list of the handbook.
// 20. A broken agent file gives a raw error to its own hook or send, not a plain message.
// 21. A missing text folder gives an error row, or the sources of a handbook with no text change.
// 22. The register of a client that is not Claude Code asks for a project, or takes a bad client name or a bad does.
// 23. A handbook with only text agents loses the reader of settings.json: the package inbox of team-brain stops listing.
// 24. The curl lines of manual/advanced/conventions.md do not work as written: register, read through the MCP door, send, remove.
// 25. gcontext doctor and gcontext list fail with two agents, or hide a broken agent file.
// 26. The proof writes outside its temporary data folder, or makes a model call.
//
// The real CLI starts gcontext serve on a free port of 127.0.0.1 with a temporary data folder. The calls are the curl
// lines of manual/advanced/conventions.md, run with the curl of the system, and plain HTTP requests. The capture runs with the stub
// runner (src/models/stub.ts): fixed answers, no model call.
//
//   npm run e2e:text   writes tests/e2e/artifacts/text-send.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-text-send-")));
const data = join(run, "data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin"), replies = join(run, "replies");
const claudeConfig = join(run, "claude-config"), notes = join(run, "notes");
const name = "gtasks", macbook = "macbook", sender = "notes-script";
const handbook = join(run, "handbooks/gtasks"), macProject = "/Users/me/Documents/projects/gtasks";
const agentsDir = join(data, name, "agents"), textDir = join(data, name, "text");
const key = macProject.replace(/[^a-zA-Z0-9]/g, "-"), records = join(data, name, "records/projects", key);
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111";
const log: object[] = [];

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const files = (folder: string) => existsSync(folder) ? readdirSync(folder).sort() : [];
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
// Every file under a folder, as relative paths, for the checks that nothing is written.
const tree = (folder: string, prefix = ""): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? [`${prefix}${entry.name}/`, ...tree(join(folder, entry.name), `${prefix}${entry.name}/`)] : [`${prefix}${entry.name}`]).sort();

for (const folder of [data, home, tmp, bin, replies, claudeConfig, notes]) mkdirSync(folder, { recursive: true });

// The real data folder of the developer: the proof must not touch it.
const realData = join(homedir(), ".gcontext");
const realStamp = () => existsSync(realData) ? `${statSync(realData).mtimeMs} ${readdirSync(realData).sort().join(",")}` : "absent";
const realBefore = realStamp();

// gtasks on the server: a Claude Code handbook whose agent file has the old form (schema 1), as gcontext connect wrote
// it before 2026-11-12. The reader of settings.json names the Mac project, which is not on this machine.
const rules = "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- run-number: A count from one run.\n";
write(join(handbook, "index.md"), "# gtasks\n\nThe gtask command keeps tasks in one JSON file.\n");
write(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project: macProject }, since: "2026-01-01T00:00:00.000Z" }, null, 2));
write(join(data, name, "rules.md"), rules);
const oldAgent = { schema: 1, id: macbook, label: "MacBook", reader: { name: "claude-code", project: macProject, records: join(data, name, "records") }, load: "index-at-start", add: "whole-session" };
write(join(agentsDir, `${macbook}.json`), `${JSON.stringify(oldAgent, null, 2)}\n`);
const oldAgentBytes = read(join(agentsDir, `${macbook}.json`));
// The strict schema 1 of the agent file before this change: an old gcontext connect parses the answer of the register with it.
const OldAgentFile = z.object({ schema: z.literal(1), id: z.string(), label: z.string().min(1).max(80),
  reader: z.object({ name: z.literal("claude-code"), project: z.string().min(1), records: z.string().min(1) }).strict(),
  load: z.enum(["index-at-start"]), add: z.enum(["whole-session"]) }).strict();

// myproject: a local Claude Code handbook with its project folder on this machine and no agent file. The curl lines of
// manual/advanced/conventions.md run against it as written.
const myProject = join(run, "projects/myproject"), myHandbook = join(run, "handbooks/myproject");
mkdirSync(myProject, { recursive: true });
write(join(myHandbook, "index.md"), "# myproject\n\nThe handbook of myproject.\n");
write(join(data, "myproject", "settings.json"), JSON.stringify({ handbook: myHandbook, reader: { name: "claude-code", project: myProject } }, null, 2));
write(join(data, "myproject", "rules.md"), rules);
// team-brain: a handbook with the reader package and one package in its inbox. strict: a handbook with evidence.
const brain = "team-brain", brainInbox = join(data, brain, "inbox"), P1 = "2026-11-05-claude-ai-0900";
write(join(run, "handbooks/team-brain/index.md"), "# team-brain\n");
write(join(data, brain, "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/team-brain"), reader: { name: "package" } }, null, 2));
write(join(data, brain, "rules.md"), rules);
write(join(brainInbox, `${P1}.json`), `${JSON.stringify({ schema: 1, handbook: brain, session: P1, agent: { name: "team-brain" }, sentAt: "2026-11-05T12:00:00Z",
  title: "Find why a member was charged twice", ended: true, parts: [{ text: "report (done): two subscriptions", origin: "report", at: "2026-11-05T09:10:00Z" }] }, null, 2)}\n`);
const strict = "strict";
write(join(run, "handbooks/strict/index.md"), "# strict\n");
write(join(data, strict, "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/strict"), reader: { name: "package" }, evidence: { decision: ["user"] } }, null, 2));
write(join(data, strict, "rules.md"), rules);

// The fixed answers of the stub runner for the capture of the text: one piece, the fact index of index.md, and one new file.
const NOTE = "We decided to keep the standup on Monday at 9:00, because the team plans the week then.";
write(join(replies, "extract.txt"), JSON.stringify({ pieces: [{ id: "monday-standup", text: "The team keeps the standup on Monday at 9:00, because it plans the week then.",
  type: "decision", line: "decision", use: "The time of the standup.", from: [NOTE] }], discards: [] }));
write(join(replies, "build.txt"), JSON.stringify({ entries: [{ file: "index.md", section: "", fact: "The gtask command keeps tasks in one JSON file.", span: "The gtask command keeps tasks in one JSON file.", words: ["tasks"] }] }));
write(join(replies, "group.txt"), JSON.stringify({ operations: [{ op: "new_file", file: "meetings.md", text: "# Meetings\n\n- The standup is on Monday at 9:00: the team plans the week then.\n", pieces: ["monday-standup"] }],
  pieces: { "monday-standup": "A new file for the meetings." } }));
write(join(notes, "meeting-notes.md"), `# Meeting notes\n\n${NOTE}\nAna takes the notes.\n`);

// A fake claude command: it records each call. A capture with the stub runner must never call it.
const claudeCalls = join(run, "claude-calls.jsonl"), stubKeys = join(run, "model-calls.txt");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });

// The environments. No gcontext or Claude variable of this shell reaches a child.
const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
const serverEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed") };

function cli(...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd: run, env: serverEnv, encoding: "utf8", timeout: 180000 });
  log.push({ command: ["gcontext", ...args], code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// A shell line as a person runs it on another machine: only the system folders on PATH, so no gcontext, and SERVER set.
function shell(line: string, cwd = notes): { code: number | null; stdout: string; stderr: string } {
  const result = spawnSync("/bin/sh", ["-c", line], { cwd, env: { HOME: home, TMPDIR: tmp, PATH: "/usr/bin:/bin", SERVER: base }, encoding: "utf8", timeout: 60000 });
  log.push({ shell: line, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// An HTTP request with an exact path and a raw body.
type Reply = { status: number; body: string; json: any };
function http(method: string, path: string, body?: string | Buffer, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", part => chunks.push(part));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let value: any = null;
        try { value = JSON.parse(text); } catch { value = null; }
        log.push({ request: `${method} ${path}`, body: typeof body === "string" ? body.slice(0, 200) : body ? `${body.length} bytes` : undefined, status: res.statusCode, answer: text.slice(0, 600) });
        done({ status: res.statusCode ?? 0, body: text, json: value });
      });
    });
    req.on("error", fail);
    req.setTimeout(60000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}
const sendText = (handbookName: string, agent: string, text: string | Buffer, query = "") => http("POST", `/text/${handbookName}/${agent}${query}`, text);
const register = (handbookName: string, body: object) => http("POST", `/agents/${handbookName}`, JSON.stringify(body), { "content-type": "application/json" });
async function workspace(action: string, body: object): Promise<any> {
  const response = await fetch(`${base}/workspace/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return response.json();
}
const catalogInputs = async (handbookName: string): Promise<any[]> => (await workspace("catalog", {})).instances?.find((item: any) => item.name === handbookName)?.inputs ?? [];

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });

// The checks. Each one runs to its end or to its first failure.
type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "A curl agent (does send, no project) registers on gtasks next to its old-form Claude Code agent: both files stay, and the Claude Code agent keeps its hooks and record sends (ways 1, 2, 3)",
  2: "The register of gcontext connect: a body with no client gives the old-form file that an old connect reads. A second Claude Code agent adds its records folder; two agents with one records folder give one source (way 4)",
  3: "A bad register: a bad client name, a bad does, a project for curl, no project for claude-code, no does, a path in the ID: 400, and no file (way 22)",
  4: "The curl lines of manual/advanced/conventions.md, as written: register, read through the MCP door, send, and remove; after the remove, the session stays and a send is refused (way 24)",
  5: "A text with a title: the row shows as new in gcontext inbox and in the viewer, with its title and the time of the receive, after the older Claude Code session (ways 5, 6, 7)",
  6: "since of settings.json applies to a text (way 7)",
  7: "A capture of the text with the stub runner gives a proposal, with no model call (ways 8, 26)",
  8: "The same id: the same text answers unchanged; another text or title answers 409; the file stays (way 9)",
  9: "Two sends of one new id at the same moment: one 201, one 200, one file (way 10)",
  10: "Two sends with no id at the same moment: two sessions (way 11)",
  11: "A text that is empty, only spaces, not UTF-8, or too long, and a bad title or id: a plain refusal, and nothing written (ways 12, 13)",
  12: "Path tricks in the handbook, the agent, and the id: refused, and nothing written (way 14)",
  13: "A send to an unknown handbook: 404, and no folder (way 15)",
  14: "An agent that did not register: 404 with the register line. An agent that registered to read only: 403 (ways 16, 17)",
  15: "A handbook with evidence in settings.json refuses a text with a plain message (way 18)",
  16: "A broken agent file: the other agents send and list; its own send and hook get a plain message (ways 19, 20)",
  17: "Before any text: a handbook keeps its sources, and a missing text folder is no error (way 21)",
  18: "A package handbook with a curl agent keeps its inbox and lists the text next to it; a local Claude Code handbook keeps the reader of settings.json (way 23)",
  19: "gcontext doctor and gcontext list show every agent and the texts, and name the broken agent file; a new register fixes it (way 25)",
  20: "The proof stays in its temporary folder and makes no model call (way 26)",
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
const needs = (value: unknown, text: string) => { if (!value) throw new Error(`needs ${text}`); };

// The Claude Code record of one session, as Claude Code writes it on the Mac, and the inputs of its hooks.
const line = (uuid: string, type: "user" | "assistant", text: string, at: string) => `${JSON.stringify({ uuid, sessionId: S1, type, cwd: macProject, timestamp: at,
  gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] } })}\n`;
const record = line("m1", "user", "Add a due date to the gtask list command.", "2026-11-01T10:00:00.000Z") + line("m2", "assistant", "The CLI keeps tasks in one JSON file. I add a due field.", "2026-11-01T10:05:00.000Z");
const hookInput = (event: string) => ({ session_id: S1, transcript_path: join(macProject, `${S1}.jsonl`), cwd: macProject, permission_mode: "default", hook_event_name: event, source: "startup" });
async function sendRecord(agent: string): Promise<Reply> {
  const form = new FormData();
  form.set("input", JSON.stringify(hookInput("Stop")));
  form.set("record", new Blob([record]), `${S1}.jsonl`);
  const encoded = new Response(form);
  const bytes = Buffer.from(await encoded.arrayBuffer());
  return http("POST", `/records/${name}/${agent}`, bytes, { "content-type": encoded.headers.get("content-type")! });
}
const startHook = (agent: string) => http("POST", `/hooks/${name}/${agent}`, JSON.stringify(hookInput("SessionStart")), { "content-type": "application/json" });

let port = 0, base = "";
let serve: { child: ChildProcess; output: () => string } | undefined;
const sent: { session?: string; before?: number; after?: number } = {};
try {
  port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(port)], { cwd: run, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  serve = { child, output: () => output };
  let up = false;
  for (let i = 0; i < 1200 && !up; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext serve ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { up = (await http("GET", "/")).status === 200; } catch { await sleep(100); }
  }
  if (!up) throw new Error(`gcontext serve did not answer: ${output.slice(0, 600)}`);

  await check(17, async note => {
    const gtasks = await catalogInputs(name), brainInputs = await catalogInputs(brain);
    ensure(gtasks.length === 1 && gtasks[0].location === records && !gtasks[0].text, `the sources of gtasks: ${JSON.stringify(gtasks)}`);
    ensure(brainInputs.length === 1 && brainInputs[0].location === brainInbox && !brainInputs[0].text, `the sources of team-brain: ${JSON.stringify(brainInputs)}`);
    ensure(!existsSync(textDir) && !existsSync(join(data, brain, "text")), "a text folder exists before any send");
    const rows = await workspace("records", { instance: brain });
    ensure(Array.isArray(rows) && rows.length === 1 && rows.every((row: any) => !row.error), `the viewer list of team-brain: ${JSON.stringify(rows).slice(0, 300)}`);
    const inbox = cli("inbox", name);
    ensure(inbox.code === 0 && !/problem/.test(inbox.stdout), `gcontext inbox ${name}: ${inbox.stdout}${inbox.stderr}`);
    note(`The sources of gtasks: ${gtasks.map((item: any) => item.location).join(", ")}. The sources of team-brain: ${brainInputs.map((item: any) => item.location).join(", ")}. No text folder, no error row.`);
  });

  await check(1, async note => {
    const answer = shell(`curl -sS -X POST "$SERVER/agents/${name}" -H 'content-type: application/json' -d '{"id":"${sender}","label":"My notes","client":"curl","does":"send"}'`);
    const made = JSON.parse(answer.stdout || "{}");
    ensure(answer.code === 0 && made.schema === 2 && made.id === sender && made.client === "curl" && made.does === "send" && !("reader" in made), `the register: ${answer.stdout}${answer.stderr}`);
    ensure(isDeepStrictEqual(files(agentsDir), [`${macbook}.json`, `${sender}.json`]), `the agent files: ${files(agentsDir).join(", ")}`);
    ensure(read(join(agentsDir, `${macbook}.json`)) === oldAgentBytes, "the old-form agent file changed");
    const recordSend = await sendRecord(macbook);
    ensure(recordSend.status === 200 && recordSend.json?.state === "written" && existsSync(join(records, `${S1}.jsonl`)), `the record send of ${macbook}: ${recordSend.status} ${recordSend.body}`);
    const hook = await startHook(macbook);
    ensure(hook.status === 200 && String(hook.json?.hookSpecificOutput?.additionalContext ?? "").includes("gcontext tools"), `the start hook of ${macbook}: ${hook.status} ${hook.body.slice(0, 300)}`);
    const hookOfSender = await startHook(sender);
    ensure([403, 409].includes(hookOfSender.status), `the start hook of ${sender}: ${hookOfSender.status} ${hookOfSender.body}`);
    note(`The register line printed: ${answer.stdout.trim()}`);
    note(`agents/ holds ${files(agentsDir).join(", ")}. ${macbook}.json keeps its bytes (schema 1).`);
    note(`The record send of ${macbook}: ${recordSend.status} ${recordSend.body.trim()}. Its start hook: ${hook.status}, with the start text.`);
    note(`A hook of ${sender} (client curl): ${hookOfSender.status} ${hookOfSender.json?.error}`);
  });

  await check(2, async note => {
    const connectBody = await register(name, { id: "laptop", label: "Laptop", project: "/Users/me/code/gtasks-laptop" });
    const old = OldAgentFile.safeParse(connectBody.json);
    ensure(connectBody.status === 200 && old.success && connectBody.json.reader.records === join(data, name, "records"), `the connect register: ${connectBody.status} ${connectBody.body} ${old.error?.message ?? ""}`);
    const twin = await register(name, { id: "macbook-2", label: "MacBook 2", client: "claude-code", does: "both", project: macProject });
    ensure(twin.status === 200 && twin.json.schema === 2 && twin.json.client === "claude-code" && twin.json.reader?.project === macProject && twin.json.load === "index-at-start" && twin.json.add === "whole-session", `the schema 2 Claude Code register: ${twin.status} ${twin.body}`);
    const hook = await startHook("macbook-2");
    ensure(hook.status === 200 && String(hook.json?.hookSpecificOutput?.additionalContext ?? "").includes("gcontext tools"), `the start hook of macbook-2: ${hook.status} ${hook.body.slice(0, 200)}`);
    const inputs = await catalogInputs(name);
    const claude = inputs.filter((item: any) => item.adapter === "claude-code/3");
    ensure(claude.length === 2 && claude.some((item: any) => item.location === records) && new Set(claude.map((item: any) => item.location)).size === 2, `the Claude Code sources: ${JSON.stringify(inputs)}`);
    note(`The body of connect ({"id","label","project"}) gives ${connectBody.status} and a file that the strict schema 1 of the earlier connect reads: ${connectBody.body.trim()}`);
    note(`A schema 2 register of the client claude-code gives ${twin.status}; its start hook answers ${hook.status}.`);
    note(`gtasks has ${claude.length} Claude Code sources for 3 Claude Code agents: ${claude.map((item: any) => item.location).join(", ")}. macbook and macbook-2 share one records folder.`);
  });

  await check(3, async note => {
    const before = tree(agentsDir);
    const bad = await Promise.all([
      register(name, { id: "bad-client", client: "my client", does: "send" }),
      register(name, { id: "bad-does", client: "curl", does: "write" }),
      register(name, { id: "curl-project", client: "curl", does: "send", project: "/Users/me/x" }),
      register(name, { id: "hooks-no-project", client: "claude-code", does: "both" }),
      register(name, { id: "no-does", client: "curl" }),
      register(name, { id: "../x", client: "curl", does: "send" }),
    ]);
    ensure(bad.every(item => item.status === 400 && typeof item.json?.error === "string"), `the answers: ${bad.map(item => `${item.status} ${item.body}`).join("; ")}`);
    ensure(isDeepStrictEqual(tree(agentsDir), before), `agents/ changed: ${tree(agentsDir).join(", ")}`);
    for (const item of bad) note(`${item.status}: ${item.json.error}`);
  });

  await check(4, async note => {
    const doc = read(join(repo, "manual/advanced/conventions.md"));
    const blocks = [...doc.matchAll(/```text\n([\s\S]*?)```/g)].map(match => match[1]!.trim()).filter(block => block.startsWith("curl"));
    ensure(blocks.length === 4, `manual/advanced/conventions.md has ${blocks.length} curl blocks, not 4`);
    const [registerLine, removeLine, readLine, sendLine] = blocks as [string, string, string, string];
    const registered = shell(registerLine);
    const agent = JSON.parse(registered.stdout || "{}");
    ensure(registered.code === 0 && agent.id === "notes-script" && agent.client === "curl" && existsSync(join(data, "myproject/agents/notes-script.json")), `the register line: ${registered.stdout}${registered.stderr}`);
    const readAnswer = shell(readLine);
    const text = JSON.parse(readAnswer.stdout || "{}")?.result?.content?.[0]?.text ?? "";
    ensure(readAnswer.code === 0 && text.startsWith("index.md: lines 1-3 of 3") && text.includes("# myproject"), `the read line: ${readAnswer.stdout}${readAnswer.stderr}`);
    const sentAnswer = shell(sendLine);
    const reply = JSON.parse(sentAnswer.stdout || "{}");
    ensure(sentAnswer.code === 0 && reply.state === "new" && existsSync(join(data, "myproject/text", `${reply.session}.json`)), `the send line: ${sentAnswer.stdout}${sentAnswer.stderr}`);
    const kept = json(join(data, "myproject/text", `${reply.session}.json`));
    ensure(kept.title === "First note" && kept.parts?.[0]?.text === "A first note for the handbook.", `the kept package: ${JSON.stringify(kept).slice(0, 300)}`);
    const removed = shell(removeLine);
    ensure(removed.code === 0 && JSON.parse(removed.stdout || "{}").removed === "notes-script" && !existsSync(join(data, "myproject/agents/notes-script.json"))
      && existsSync(join(data, "myproject/text", `${reply.session}.json`)), `the remove line: ${removed.stdout}${removed.stderr}`);
    const after = shell(sendLine);
    ensure(after.code === 0 && /No agent notes-script/.test(after.stdout), `a send after the remove: ${after.stdout}${after.stderr}`);
    note(`Register:\n${registerLine}\n  ${registered.stdout.trim()}`);
    note(`Read:\n${readLine}\n  ${readAnswer.stdout.trim().slice(0, 300)}`);
    note(`Send:\n${sendLine}\n  ${sentAnswer.stdout.trim()}`);
    note(`Remove:\n${removeLine}\n  ${removed.stdout.trim()}. The session ${reply.session} stays. The send line again: ${after.stdout.trim().slice(0, 160)}`);
  });

  await check(5, async note => {
    sent.before = Date.now();
    const answer = shell(`curl -sS -w '\\n%{http_code}' --data-binary @meeting-notes.md "$SERVER/text/${name}/${sender}?title=Meeting%20notes"`);
    sent.after = Date.now();
    const [body, status] = answer.stdout.trim().split("\n");
    const reply = JSON.parse(body ?? "{}");
    ensure(status === "201" && reply.state === "new" && typeof reply.session === "string", `the send: ${answer.stdout}${answer.stderr}`);
    sent.session = reply.session;
    const kept = json(join(textDir, `${reply.session}.json`));
    ensure(kept.handbook === name && kept.session === reply.session && kept.agent?.name === "My notes" && kept.ended === true && kept.title === "Meeting notes"
      && kept.parts?.length === 1 && kept.parts[0].origin === "text" && kept.startedAt === kept.sentAt, `the kept package: ${JSON.stringify(kept).slice(0, 400)}`);
    const at = Date.parse(kept.startedAt);
    ensure(at >= sent.before - 1000 && at <= sent.after + 1000, `the start time ${kept.startedAt} is not the time of the receive`);
    ensure((statSync(textDir).mode & 0o777) === 0o700, `the text folder has the mode ${(statSync(textDir).mode & 0o777).toString(8)}`);
    const inbox = cli("inbox", name);
    const lines = inbox.stdout.split("\n");
    const textLine = lines.findIndex(row => row.includes(reply.session));
    const recordLine = lines.findIndex(row => row.includes(S1));
    ensure(inbox.code === 0 && textLine > 0 && /^new /.test(lines[textLine]!) && lines[textLine + 1]?.trim() === "Meeting notes" && recordLine > 0 && recordLine < textLine,
      `gcontext inbox: ${inbox.stdout}${inbox.stderr}`);
    const rows = await workspace("records", { instance: name });
    const row = rows.find((item: any) => item.name === reply.session);
    ensure(row && row.status === "new" && row.state === "done" && row.title === "Meeting notes" && row.started === kept.startedAt && !row.error, `the viewer row: ${JSON.stringify(row)}`);
    ensure(rows.some((item: any) => item.name === S1 && !item.error), `the viewer list has no Claude Code row: ${JSON.stringify(rows).slice(0, 300)}`);
    note(`The send answered ${status}: ${body}`);
    note(`gcontext inbox ${name}:\n${inbox.stdout.trimEnd()}`);
    note(`The viewer row: status ${row.status}, state ${row.state}, title "${row.title}", started ${row.started}, ${row.parts} entry.`);
  });

  await check(6, async note => {
    needs(sent.session, "the text of check 5");
    const settingsFile = join(data, name, "settings.json");
    const saved = read(settingsFile);
    const since = new Date(Date.now() + 3600_000).toISOString();
    try {
      write(settingsFile, JSON.stringify({ ...JSON.parse(saved), since }, null, 2));
      const inbox = cli("inbox", name);
      ensure(inbox.code === 0 && !inbox.stdout.includes(sent.session!) && /before .*since of settings\.json/.test(inbox.stdout), `gcontext inbox with since ${since}: ${inbox.stdout}${inbox.stderr}`);
      const rows = await workspace("records", { instance: name });
      ensure(Array.isArray(rows) && !rows.some((item: any) => item.name === sent.session), `the viewer list with since ${since}: ${JSON.stringify(rows).slice(0, 300)}`);
      note(`With since ${since}, gcontext inbox does not list the text:\n${inbox.stdout.trimEnd()}`);
    } finally { write(settingsFile, saved); }
  });

  await check(7, async note => {
    needs(sent.session, "the text of check 5");
    const captured = cli("capture", name, sent.session!);
    // The proposal ID: <session>/capture-<time>. The first line of the review, "Proposal: proposed", is its status.
    const proposal = /^Proposal: (\S+\/capture-\S+)$/m.exec(captured.stdout)?.[1];
    ensure(captured.code === 0 && proposal, `gcontext capture: ${captured.code} ${captured.stdout}${captured.stderr}`);
    const status = json(join(data, name, "traces", proposal!, "addition/status.json"));
    ensure(status.status === "proposed" && status.changed?.includes("meetings.md"), `the proposal: ${JSON.stringify(status)}`);
    const calls = read(stubKeys).split("\n").filter(Boolean).map(row => row.split("\t")[1]);
    ensure(calls.length > 0 && !existsSync(claudeCalls), `the calls: stub ${JSON.stringify(calls)}, claude ${read(claudeCalls)}`);
    const inbox = cli("inbox", name);
    ensure(new RegExp(`^captured .*${sent.session}`, "m").test(inbox.stdout), `gcontext inbox after the capture: ${inbox.stdout}`);
    note(`gcontext capture ${name} ${sent.session} printed:\n${captured.stdout.trimEnd()}`);
    note(`The calls, all to the stub runner: ${calls.join(", ")}. The fake claude command got no call.`);
  });

  await check(8, async note => {
    const id = "notes-2026-11-12";
    const first = await sendText(name, sender, "The release moves to Friday.", `?id=${id}`);
    ensure(first.status === 201 && first.json?.session === id, `the first send: ${first.status} ${first.body}`);
    const file = join(textDir, `${id}.json`), bytes = read(file);
    await sleep(20);
    const again = await sendText(name, sender, "The release moves to Friday.", `?id=${id}`);
    const other = await sendText(name, sender, "The release moves to Monday.", `?id=${id}`);
    const titled = await sendText(name, sender, "The release moves to Friday.", `?id=${id}&title=Release`);
    ensure(again.status === 200 && again.json?.state === "unchanged", `the same text: ${again.status} ${again.body}`);
    ensure(other.status === 409 && titled.status === 409 && typeof other.json?.error === "string", `another text or title: ${other.status} ${other.body}; ${titled.status} ${titled.body}`);
    ensure(read(file) === bytes, "the file changed");
    note(`The same text: ${again.status} ${again.body}. Another text: ${other.status} ${other.body}. Another title: ${titled.status}. The file keeps its bytes.`);
  });

  await check(9, async note => {
    const id = "same-moment";
    const both = await Promise.all([sendText(name, sender, "Two sends at once.", `?id=${id}`), sendText(name, sender, "Two sends at once.", `?id=${id}`)]);
    ensure(isDeepStrictEqual(both.map(item => item.status).sort(), [200, 201]), `the answers: ${both.map(item => `${item.status} ${item.body}`).join("; ")}`);
    ensure(files(textDir).filter(file => file.includes(id)).length === 1, `the text folder: ${files(textDir).join(", ")}`);
    note(`The answers: ${both.map(item => `${item.status} ${item.json?.state}`).join(" and ")}. One file, no temporary file.`);
  });

  await check(10, async note => {
    const before = files(textDir);
    const both = await Promise.all([sendText(name, sender, "First note at once."), sendText(name, sender, "Second note at once.")]);
    ensure(both.every(item => item.status === 201 && item.json?.state === "new"), `the answers: ${both.map(item => `${item.status} ${item.body}`).join("; ")}`);
    const [a, b] = both.map(item => item.json.session as string);
    ensure(a !== b && files(textDir).length === before.length + 2 && existsSync(join(textDir, `${a}.json`)) && existsSync(join(textDir, `${b}.json`)), `the sessions: ${a}, ${b}`);
    note(`Two sessions: ${a} and ${b}.`);
  });

  await check(11, async note => {
    const before = tree(join(data, name));
    const cases: Array<[string, () => Promise<Reply>, number]> = [
      ["an empty text", () => sendText(name, sender, ""), 400],
      ["only spaces and new lines", () => sendText(name, sender, "  \n\t \n"), 400],
      ["bytes that are not UTF-8", () => sendText(name, sender, Buffer.from([0x48, 0x69, 0xff, 0xfe, 0x0a])), 400],
      ["200,001 characters", () => sendText(name, sender, "a".repeat(200_001)), 413],
      ["900,000 bytes", () => sendText(name, sender, "b".repeat(900_000)), 413],
      ["a title with a new line", () => sendText(name, sender, "A text.", "?title=one%0Atwo"), 400],
      ["an empty title", () => sendText(name, sender, "A text.", "?title=%20"), 400],
      ["an id that starts with a dash", () => sendText(name, sender, "A text.", "?id=-bad"), 400],
      ["an id of 129 characters", () => sendText(name, sender, "A text.", `?id=${"x".repeat(129)}`), 400],
    ];
    for (const [what, reply, expected] of cases) {
      let answer: Reply;
      try { answer = await reply(); } catch (error) { throw new Error(`${what}: the request failed: ${message(error)}`); }
      ensure(answer.status === expected && typeof answer.json?.error === "string" && !answer.json.error.includes("{"), `${what}: ${answer.status} ${answer.body.slice(0, 200)}`);
      note(`${what}: ${answer.status} ${answer.json.error}`);
    }
    const exact = await sendText(name, sender, "c".repeat(200_000), "?id=exactly-the-limit");
    ensure(exact.status === 201, `200,000 characters: ${exact.status} ${exact.body}`);
    ensure(isDeepStrictEqual(tree(join(data, name)).filter(path => !path.includes("exactly-the-limit")), before), "a refused send wrote a file");
    note(`200,000 characters: ${exact.status}, the limit itself is taken. No refused send wrote a file.`);
  });

  await check(12, async note => {
    const before = tree(data);
    const tricks: Array<[string, string]> = [
      ["the agent ..%2Fx", `/text/${name}/..%2Fx`], ["the agent a%2Fb", `/text/${name}/a%2Fb`], ["the agent a%20b", `/text/${name}/a%20b`],
      ["the agent %2E%2E", `/text/${name}/%2E%2E`], ["the agent .. (the path goes up)", `/text/${name}/..`], ["the handbook ..%2Fgtasks", `/text/..%2F${name}/${sender}`],
      ["the id ..", `/text/${name}/${sender}?id=..`], ["the id ../x", `/text/${name}/${sender}?id=../x`], ["the id a%2Fb", `/text/${name}/${sender}?id=a%2Fb`],
      ["the id a%20b", `/text/${name}/${sender}?id=a%20b`], ["the id %2E", `/text/${name}/${sender}?id=%2E`],
    ];
    for (const [what, path] of tricks) {
      const answer = await http("POST", path, "A text with a trick.");
      ensure([400, 404].includes(answer.status) && typeof answer.json?.error === "string", `${what}: ${answer.status} ${answer.body.slice(0, 200)}`);
      note(`${what}: ${answer.status} ${answer.json.error}`);
    }
    ensure(isDeepStrictEqual(tree(data), before), `the data folder changed: ${tree(data).filter(path => !before.includes(path)).join(", ")}`);
    note("The data folder has the same files before and after.");
  });

  await check(13, async note => {
    const answer = await sendText("nobody", sender, "A text.");
    ensure(answer.status === 404 && !existsSync(join(data, "nobody")), `${answer.status} ${answer.body}`);
    note(`${answer.status}: ${answer.json.error} No folder ${join(data, "nobody")}.`);
  });

  await check(14, async note => {
    const before = tree(join(data, name));
    const ghost = await sendText(name, "ghost", "A text.");
    ensure(ghost.status === 404 && /Register it first: curl -X POST <server>\/agents\/gtasks/.test(ghost.json?.error ?? ""), `an agent that did not register: ${ghost.status} ${ghost.body}`);
    const reader = await register(name, { id: "reader-bot", client: "curl", does: "read" });
    ensure(reader.status === 200, `the register of reader-bot: ${reader.status} ${reader.body}`);
    const readOnly = await sendText(name, "reader-bot", "A text.");
    ensure(readOnly.status === 403 && /read only/.test(readOnly.json?.error ?? ""), `an agent that reads only: ${readOnly.status} ${readOnly.body}`);
    ensure(isDeepStrictEqual(tree(join(data, name)).filter(path => !path.includes("reader-bot")), before), "a refused send wrote a file");
    note(`An agent that did not register: ${ghost.status} ${ghost.json.error}`);
    note(`An agent that registered to read only: ${readOnly.status} ${readOnly.json.error}`);
  });

  await check(15, async note => {
    const made = await register(strict, { id: sender, client: "curl", does: "send" });
    ensure(made.status === 200, `the register: ${made.status} ${made.body}`);
    const answer = await sendText(strict, sender, "A decision with a reason.");
    ensure(answer.status === 409 && /evidence/.test(answer.json?.error ?? "") && !existsSync(join(data, strict, "text")), `${answer.status} ${answer.body}`);
    note(`${answer.status}: ${answer.json.error}`);
  });

  await check(16, async note => {
    write(join(agentsDir, "broken.json"), "{ not json\n");
    const send = await sendText(name, sender, "A text next to a broken agent file.");
    ensure(send.status === 201, `the send of ${sender}: ${send.status} ${send.body}`);
    const inbox = cli("inbox", name);
    ensure(inbox.code === 0 && inbox.stdout.includes(send.json.session) && inbox.stdout.includes(S1), `gcontext inbox: ${inbox.stdout}${inbox.stderr}`);
    const rows = await workspace("records", { instance: name });
    ensure(Array.isArray(rows) && rows.some((item: any) => item.name === send.json.session) && rows.some((item: any) => item.name === S1) && rows.every((item: any) => !item.error), `the viewer list: ${JSON.stringify(rows).slice(0, 300)}`);
    const hook = await startHook(macbook);
    ensure(hook.status === 200, `the start hook of ${macbook}: ${hook.status}`);
    const own = await sendText(name, "broken", "A text from the broken agent.");
    const ownHook = await startHook("broken");
    for (const answer of [own, ownHook]) ensure(answer.status === 500 && /does not read\. Register the agent again/.test(answer.json?.error ?? ""), `the broken agent: ${answer.status} ${answer.body}`);
    note(`With agents/broken.json not JSON: the send of ${sender} gives ${send.status}, gcontext inbox and the viewer list both sources, and the start hook of ${macbook} gives ${hook.status}.`);
    note(`The send of broken: ${own.status} ${own.json.error}`);
    note(`The start hook of broken: ${ownHook.status}.`);
  });

  await check(19, async note => {
    needs(existsSync(join(agentsDir, "broken.json")), "the broken agent file of check 16");
    const doctor = cli("doctor");
    const section = doctor.stdout.split("\nhandbook ").find(part => part.startsWith(`${name}\n`)) ?? "";
    ensure(/FAIL\s+agent broken: the agent file does not read/.test(section) && section.includes(`ok    agent ${macbook} (MacBook): claude-code, read and send`)
      && section.includes(`ok    agent ${sender} (My notes): curl, send`) && new RegExp(`ok    texts ${textDir}: \\d+ texts`).test(section), `gcontext doctor:\n${doctor.stdout}${doctor.stderr}`);
    const list = cli("list");
    ensure(list.code === 0 && list.stdout.includes(`agent       ${sender} (My notes): curl, send`) && list.stdout.includes("agent       broken: the agent file does not read") && list.stdout.includes(`texts       ${textDir}`), `gcontext list:\n${list.stdout}${list.stderr}`);
    note(`gcontext doctor, the part of ${name}:\nhandbook ${section.trimEnd()}`);
    note(`gcontext list, the part of ${name}:\n${list.stdout.split("\n\n").find(part => part.startsWith(name))?.trimEnd()}`);
    const fixed = await register(name, { id: "broken", client: "curl", does: "send" });
    const after = await sendText(name, "broken", "A text after the fix.");
    ensure(fixed.status === 200 && after.status === 201, `the register of broken: ${fixed.status} ${fixed.body}; its send: ${after.status} ${after.body}`);
    note(`A new register of broken replaces the file (${fixed.status}), and its send gives ${after.status}.`);
  });

  await check(18, async note => {
    const made = await register(brain, { id: sender, client: "curl", does: "send" });
    const send = await sendText(brain, sender, "A note for the brain.", "?title=Brain%20note");
    ensure(made.status === 200 && send.status === 201, `the register and the send: ${made.status} ${made.body}; ${send.status} ${send.body}`);
    const inputs = await catalogInputs(brain);
    ensure(inputs.length === 2 && inputs[0].location === brainInbox && inputs[1].text === true, `the sources of team-brain: ${JSON.stringify(inputs)}`);
    const inbox = cli("inbox", brain);
    ensure(inbox.code === 0 && inbox.stdout.includes(P1) && inbox.stdout.includes(send.json.session) && inbox.stdout.includes("Brain note"), `gcontext inbox ${brain}: ${inbox.stdout}${inbox.stderr}`);
    const mine = await catalogInputs("myproject");
    ensure(mine.length === 2 && mine[0].adapter === "claude-code/3" && mine[0].project === myProject && mine[1].text === true, `the sources of myproject: ${JSON.stringify(mine)}`);
    note(`team-brain: ${inputs.map((item: any) => `${item.location}${item.text ? " (text)" : ""}`).join(", ")}.`);
    note(`gcontext inbox ${brain}:\n${inbox.stdout.trimEnd()}`);
    note(`myproject, with the curl agent of check 4: ${mine.map((item: any) => `${item.adapter} ${item.location}${item.text ? " (text)" : ""}`).join(", ")}.`);
  });

  await check(20, async note => {
    // gcontext doctor runs claude --version (check 19): it prints the version and calls no model. Any other call fails.
    const claudeArgs = read(claudeCalls).split("\n").filter(Boolean).map(row => JSON.parse(row) as string[]);
    ensure(claudeArgs.every(args => isDeepStrictEqual(args, ["--version"])), `the fake claude command got calls: ${read(claudeCalls)}`);
    ensure(realStamp() === realBefore, `the data folder of the developer changed: ${realBefore} then ${realStamp()}`);
    const listed = cli("list");
    ensure(listed.stdout.includes(data), "gcontext list does not use the temporary data folder");
    note(`GCONTEXT_DATA_DIR=${data}, HOME=${home}, GCONTEXT_MODEL_PROVIDER=stub. The fake claude command got ${claudeArgs.length ? claudeArgs.map(args => `claude ${args.join(" ")}`).join(", ") + " (gcontext doctor)" : "no call"}, no -p. ~/.gcontext did not change (${realBefore === "absent" ? "absent" : "same time and names"}).`);
    note(`The stub runner got ${read(stubKeys).split("\n").filter(Boolean).length} calls, all in check 7.`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  if (serve && serve.child.exitCode === null) {
    const ended = new Promise(done => serve!.child.once("exit", done));
    serve.child.kill("SIGTERM");
    await Promise.race([ended, sleep(10000)]);
  }
  for (const child of children) child.kill("SIGKILL");
}

for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: "did not run" });
write(join(run, "commands.json"), JSON.stringify(log, null, 2));
const passed = [...results.values()].filter(result => result.ok).length;
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${result.error}` : ""}`,
  ...result.notes.map(text => text.split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Text send proof",
  "",
  "Repeat: `npm run e2e:text` (`tsx tests/e2e/text-send.ts`). Exit 0 only when every check passes.",
  "",
  "Phase 1 of the plan of clients and conventions: manual/advanced/conventions.md, the register of any client, many agents for one handbook, and the text send `POST /text/<name>/<agent>`. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder. The register, read, and send lines run with the curl of the system, through /bin/sh, with only /usr/bin and /bin on PATH: the lines of manual/advanced/conventions.md run as written. The capture runs with the stub runner (fixed answers). A fake claude command records any call. No model call. No network call outside 127.0.0.1.",
  "",
  "The ways phase 1 can fail are at the top of tests/e2e/text-send.ts, written before the code. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  `Run files: ${run}. commands.json holds each command, request, and answer.`,
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/text-send.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/text-send.md`);
process.exitCode = passed === TOTAL ? 0 : 1;
