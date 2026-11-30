import { makeTempRun } from "./tmp-run.mjs";
// The proof of the first server slice: gcontext serve with the viewer, /hooks, /records,
// and /mcp on one port of 127.0.0.1, and gcontext connect on the Mac side. The checks are the failure list of the plan,
// written before the code. The real CLI starts the server on a free port with a temporary data folder. The hook
// commands that gcontext connect writes run through /bin/sh, as Claude Code runs them, with fake hook input on stdin,
// only /usr/bin and /bin on PATH, and no gcontext variable. The MCP door is called over HTTP. The Mac side and the
// server side are two data folders on this machine. A fake claude command records the MCP setup calls. The captures
// use the stub runner. No model call and no network call outside 127.0.0.1.
//
//   npm run e2e:server   writes tests/e2e/artifacts/server-slice.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { connect as netConnect, createServer as netServer, type Server, type Socket } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const repo = resolve(".");
const run = makeTempRun("gcontext-server-slice-");
const name = "gtasks", agent = "macbook", tailnet = "example-host.example.ts.net";
// The server: its data folder and the handbook. The Mac: its data folder, the project, and the Claude Code folder.
const serverData = join(run, "server/data"), handbook = join(run, "server/handbooks/gtasks");
const macData = join(run, "mac/data"), project = join(run, "mac/Documents/projects/gtasks"), projectAway = `${project}-not-on-this-machine`;
const claudeConfig = join(run, "mac/claude-config"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin"), replies = join(run, "replies");
const key = project.replace(/[^a-zA-Z0-9]/g, "-");
const macRecords = join(claudeConfig, "projects", key), serverRecords = join(serverData, name, "records/projects", key);
const settingsFile = join(project, ".claude/settings.local.json"), agentFile = join(serverData, name, "agents", `${agent}.json`);
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111", S2 = "22222222-bbbb-4bbb-8bbb-222222222222", S3 = "33333333-cccc-4ccc-8ccc-333333333333";

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const log: object[] = [];

for (const folder of [serverData, macData, project, claudeConfig, home, tmp, bin, replies, macRecords]) mkdirSync(folder, { recursive: true });

// The handbook on the server. drafts/ is excluded in settings.json. shared/ and outside.txt are links that lead out of
// the handbook.
write(join(handbook, "index.md"), "# gtasks\n\nThe handbook of gtasks.\n\n- product/: what the gtask command does.\n- architecture/: how it is built.\n");
write(join(handbook, "product/index.md"), "# Product\n\nThe gtask command keeps tasks in one JSON file.\n\nRule: a task has one owner.\n");
write(join(handbook, "architecture/index.md"), "# Architecture\n\nThe CLI is one Node file.\n");
write(join(handbook, "drafts/plan.md"), "# Draft\n\nzebra-draft-word\n");
write(join(run, "secret.md"), "secret-outside-word\n");
write(join(run, "outside-folder/secret.md"), "secret-outside-word\n");
symlinkSync(join(run, "secret.md"), join(handbook, "outside.txt"));
symlinkSync(join(run, "outside-folder"), join(handbook, "shared"));
symlinkSync(join(run, "secret.md"), join(serverData, "linked-secret.md"));
// The state of gtasks on the server: copied from the Mac, with the server handbook path. The reader of settings.json
// still names the Mac project. The agent file of gcontext connect gives the reader on the server.
write(join(serverData, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project }, since: "2026-01-01T00:00:00.000Z",
  grouped: false, exclude: ["drafts/"], protect: ["^Rule:"] }, null, 2));
write(join(serverData, name, "rules.md"), "# Rules of the handbook gtasks\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- run-number: A count from one run.\n");
write(join(replies, "extract.txt"), JSON.stringify({ pieces: [], discards: [] }));
// The fake claude command of the Mac: it records each call. connect and --off call it for the MCP server of the project.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd() }) + "\\n");\n`, { mode: 0o755 });
const calls = (): { args: string[]; cwd: string }[] => read(claudeCalls).split("\n").filter(Boolean).map(line => JSON.parse(line));

// The handbooks of the package address and of gcontext relocate. team-brain reads packages from its default inbox.
// moved read its packages from a folder of the Mac before the move.
const packageName = "team-brain", packageInbox = join(serverData, packageName, "inbox");
const movedName = "moved", movedOld = join(run, "mac/moved-inbox"), movedHandbook = join(run, "server/handbooks/moved");
const P1 = "2026-11-05-claude-ai-0900", P2 = "2026-11-05-claude-ai-1000", P3 = "2026-11-05-claude-ai-1100", P4 = "2026-11-05-claude-ai-1200";
const R1 = "2026-11-04-bo-claude-code-0900", R2 = "2026-11-04-bo-claude-code-1000";
const pkg = (session: string, extra: object = {}) => ({ schema: 1, handbook: packageName, session, agent: { name: "team-brain" }, sentAt: "2026-11-05T12:00:00Z",
  title: "Find why a member was charged twice", ended: true, parts: [{ text: "overview: ok", origin: "tool", at: "2026-11-05T09:00:00Z" }, { text: "report (done): two subscriptions", origin: "report", at: "2026-11-05T09:10:00Z" }], ...extra });
const validPackage = (path: string, session: string) => { try { return json(path).session === session; } catch { return false; } };
for (const [handbookName, folder, reader] of [[packageName, join(run, "server/handbooks/team-brain"), { name: "package" }], [movedName, movedHandbook, { name: "package", location: movedOld }]] as const) {
  write(join(folder, "index.md"), `# ${handbookName}\n`);
  write(join(serverData, handbookName, "settings.json"), JSON.stringify({ handbook: folder, reader, since: "2026-01-01T00:00:00.000Z" }, null, 2));
  write(join(serverData, handbookName, "rules.md"), read(join(serverData, name, "rules.md")));
}
for (const session of [R1, R2]) write(join(movedOld, `${session}.json`), `${JSON.stringify({ ...pkg(session), handbook: movedName, title: `Session ${session}` }, null, 2)}\n`);
write(join(replies, "preanalyse.txt"), readFileSync(join(repo, "tests/e2e/stub/preanalyse.txt"), "utf8"));

// The records that Claude Code writes on the Mac: one JSON line for each message.
const line = (session: string, uuid: string, type: "user" | "assistant", text: string, at: string) => `${JSON.stringify({ uuid, sessionId: session, type, cwd: project, timestamp: at,
  gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] } })}\n`;
const m1 = line(S1, "m1", "user", "Add a due date to the gtask list command.", "2026-11-01T10:00:00.000Z");
const m2 = line(S1, "m2", "assistant", "The CLI keeps tasks in one JSON file. I add a due field.", "2026-11-01T10:05:00.000Z");
const m3 = line(S1, "m3", "user", "Sort the list by the due date.", "2026-11-02T09:00:00.000Z");
const m4 = line(S1, "m4", "assistant", "The list sorts by the due date now.", "2026-11-02T09:05:00.000Z");
const m5 = line(S1, "m5", "user", "Show the overdue tasks in red.", "2026-11-02T09:30:00.000Z");
const b1 = line(S2, "b1", "user", "Explain the task page layout.", "2026-11-03T10:00:00.000Z");
const b2 = line(S2, "b2", "assistant", "The task page has one list.", "2026-11-03T10:02:00.000Z");
const record = (session: string) => join(macRecords, `${session}.jsonl`);
const stored = (session: string) => join(serverRecords, `${session}.jsonl`);

// The environments. No gcontext or Claude variable of this shell reaches a child.
const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
const serverEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: serverData, GCONTEXT_HOSTS: tailnet, CLAUDE_CONFIG_DIR: claudeConfig,
  GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: join(run, "model-calls.txt"), NO_COLOR: "1",
  UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed") };
const macEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: macData, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1", PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
// Claude Code runs a hook through a shell. Only the system folders are on PATH: curl and jq of macOS.
const hookEnv: NodeJS.ProcessEnv = { HOME: home, TMPDIR: tmp, PATH: "/usr/bin:/bin", CLAUDE_CONFIG_DIR: claudeConfig };

function cli(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  log.push({ command: ["gcontext", ...args], cwd, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// One hook command as Claude Code runs it: /bin/sh -c <command>, with the hook input on stdin.
function sh(command: string, input: object | string, cwd = project): Promise<{ code: number | null; stdout: string; stderr: string; ms: number }> {
  return new Promise(done => {
    const started = Date.now();
    const child = spawn("/bin/sh", ["-c", command], { cwd, env: hookEnv, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", part => { stdout += part; });
    child.stderr.on("data", part => { stderr += part; });
    const killer = setTimeout(() => child.kill("SIGKILL"), 70000);
    child.on("close", code => {
      clearTimeout(killer);
      const result = { code, stdout, stderr, ms: Date.now() - started };
      log.push({ hook: command.slice(0, 160), input: typeof input === "string" ? input.slice(0, 200) : input, ...result });
      done(result);
    });
    child.stdin.on("error", () => { /* the command does not read its input */ });
    child.stdin.end(typeof input === "string" ? input : JSON.stringify(input));
  });
}

// An HTTP request with free headers, such as the Host header of a proxy.
function http(port: number, path: string, headers: Record<string, string> = {}, method = "GET", body?: string): Promise<{ status: number; body: string; type: string; cache: string }> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, headers }, res => {
      let text = "";
      res.on("data", part => { text += part; });
      res.on("end", () => done({ status: res.statusCode ?? 0, body: text, type: String(res.headers["content-type"] ?? ""), cache: String(res.headers["cache-control"] ?? "") }));
    });
    req.on("error", fail);
    req.setTimeout(20000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const port = (server.address() as { port: number }).port; server.close(() => done(port)); }); });
const canConnect = (host: string, port: number) => new Promise<boolean>(done => {
  const socket = netConnect({ host, port });
  socket.setTimeout(1500, () => { socket.destroy(); done(false); });
  socket.on("connect", () => { socket.destroy(); done(true); });
  socket.on("error", () => done(false));
});

// gcontext serve, or gcontext viewer, as a child process.
type Started = { child: ChildProcess; output: () => string };
const children = new Set<ChildProcess>();
function start(env: NodeJS.ProcessEnv, ...args: string[]): Started {
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd: run, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  child.on("exit", () => children.delete(child));
  return { child, output: () => output };
}
async function ready(started: Started, port: number): Promise<void> {
  for (let i = 0; i < 300; i++) {
    if (started.child.exitCode !== null) throw new Error(`The server ended with code ${started.child.exitCode}: ${started.output().trim().slice(0, 600)}`);
    try { if ((await http(port, "/")).status === 200) return; } catch { /* not listening yet */ }
    await sleep(100);
  }
  throw new Error(`The server did not answer on port ${port}: ${started.output().trim().slice(0, 600)}`);
}
async function stop(started: Started | undefined): Promise<void> {
  if (!started || started.child.exitCode !== null) return;
  const ended = new Promise(done => started.child.once("exit", done));
  started.child.kill("SIGTERM");
  await Promise.race([ended, sleep(10000)]);
  if (started.child.exitCode === null) { started.child.kill("SIGKILL"); await ended; }
}
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });

// The checks. Each one runs to its end or to its first failure. A later check can fail because an earlier one did.
type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "The server is off: the start hook ends within 5 seconds with one line, the send fails with no message, and the next send holds the full record",
  2: "A half line: the server keeps whole lines only, and the next send completes it",
  3: "A large record: a 50 MB record does not slow the answer",
  4: "Two sessions at the same time: each record has its own file, and each read goes to the session of its hook",
  5: "An unknown handbook or agent in the address: the server answers an error, and the hook prints nothing that stops the session",
  6: "A read outside the handbook: the MCP door refuses ../, a link that leads out, and the exclude paths; protect",
  7: "The viewer file read: /fs/read stays limited to the data folder and the handbook folders",
  8: "The host name: the viewer accepts the tailnet name of the server, and the viewer of today does not change",
  9: "The Mac folder on the server: the reader never needs the Mac project folder",
  10: "The captures before the move: History shows them, and the next capture takes only the new messages",
  11: "A slow status: the status line shows the last known text within 2 seconds, never an error",
  12: "No listener outside: the server listens on 127.0.0.1 only",
  13: "Connect and off: gcontext connect keeps the other hooks and the prior status line, and gcontext load gtasks --off gives them back",
  14: "The package address, an unknown handbook or a handbook with the claude-code reader: 404, no write",
  15: "The package address, a package for another handbook, an invalid package, or a session that is not the one of the address: 400, no write",
  16: "The package address, a new package: 201, and gcontext inbox on the server lists it",
  17: "The package address, the same package with another sentAt: 200 unchanged, the file does not change",
  18: "The package address, a changed package or an invalid file in the inbox: 409, the file does not change",
  19: "The package address, two sends of the same new package at the same time: one 201, one 200",
  20: "gcontext relocate: a Preanalyse, a discard mark, and a source edit under the old ID show under the new ID; --dry and a second run move nothing",
  21: "The built viewer: gcontext serve sends the built page and its hashed files with a long cache, and the routes still answer with no-store",
};
const TOTAL = Object.keys(TITLES).length;
const results = new Map<number, Result>();
async function check(n: number, body: (note: (text: string) => void) => Promise<void>) {
  const notes: string[] = [];
  try { await body(text => notes.push(text)); results.set(n, { ok: true, notes }); }
  catch (error) { results.set(n, { ok: false, notes, error: message(error) }); }
}
const ensure = (ok: unknown, text: string) => { if (!ok) throw new Error(text); };
const needs = (value: unknown, text: string) => { if (!value) throw new Error(`needs ${text}`); };

// The hook inputs of Claude Code.
const hookInput = (session: string, event: string, extra: object = {}) => ({ session_id: session, transcript_path: record(session), cwd: project,
  permission_mode: "default", hook_event_name: event, ...extra });
const statusInput = (session: string) => ({ session_id: session, transcript_path: record(session), cwd: project, model: { id: "claude", display_name: "Claude" },
  workspace: { current_dir: project, project_dir: project }, version: "2.1" });

// Our entries in the project settings: the hooks whose command names the address of this handbook and agent.
const owned = (settings: any, event: string): any[] => (settings?.hooks?.[event] ?? []).flatMap((group: any) => group.hooks.map((handler: any) => ({ matcher: group.matcher, ...handler })))
  .filter((handler: any) => String(handler.command).includes(`/${name}/${agent}`));
const commands = { start: "", prompt: "", read: "", compact: "", send: "", status: "" };

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
let server: Started | undefined;
let mcpId = 0;
async function mcp(method: string, params: object, handbookName = name): Promise<{ status: number; value: any }> {
  const response = await fetch(`${base}/mcp/${handbookName}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method, params }) });
  const text = await response.text();
  const data = text.trim().startsWith("{") ? text : text.split("\n").find(row => row.startsWith("data:"))?.slice(5) ?? "null";
  let value: any = null;
  try { value = JSON.parse(data); } catch { value = { text }; }
  log.push({ mcp: method, params, status: response.status, value });
  return { status: response.status, value };
}
const tool = async (toolName: string, args: object) => (await mcp("tools/call", { name: toolName, arguments: args })).value?.result;
const toolText = (result: any) => (result?.content ?? []).map((part: any) => part.text ?? "").join("\n");
// The viewer actions, as the viewer page sends them.
async function workspace(action: string, body: object): Promise<any> {
  const response = await fetch(`${base}/workspace/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ instance: name, ...body }) });
  return response.json();
}
async function job(started: any): Promise<any> {
  let value = started;
  for (let i = 0; i < 1200 && value?.state === "running"; i++) {
    await sleep(100);
    value = await (await fetch(`${base}/workspace/jobs/${value.id}`)).json();
  }
  return value;
}
async function captureRow(path: string, input: string): Promise<any> {
  const view = await workspace("preview", { input, path });
  if (view.error) throw new Error(`preview: ${view.error}`);
  return job(await workspace("capture", { input, path, revision: view.revision, confirmed: true }));
}
const rows = async (): Promise<any[]> => { const value = await workspace("records", {}); if (!Array.isArray(value)) throw new Error(`records: ${JSON.stringify(value)}`); return value; };

const original = { permissions: { allow: ["Bash(npm test)"] }, statusLine: { type: "command", command: "echo previous" },
  hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo keep-start" }] }], PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo keep-bash" }] }] } };
let connected: any, connectOutput = "", connectAgain = "", statusBefore = "", preMove: { dir?: string } = {};

try {
  write(settingsFile, `${JSON.stringify(original, null, 2)}\n`);
  write(record(S1), m1 + m2);

  // Start gcontext serve on a free port.
  server = start(serverEnv, "serve", "--port", String(port));
  let serverError = "";
  try { await ready(server, port); } catch (error) { serverError = message(error); }

  await check(12, async note => {
    ensure(!serverError, `gcontext serve did not start: ${serverError}`);
    ensure(await canConnect("127.0.0.1", port), `127.0.0.1:${port} does not answer`);
    const outside = Object.values(networkInterfaces()).flat().filter(item => item && !item.internal && item.family === "IPv4").map(item => item!.address);
    for (const address of outside) ensure(!(await canConnect(address, port)), `${address}:${port} answers: the server listens outside 127.0.0.1`);
    const pids = [server!.child.pid!];
    for (let i = 0; i < pids.length; i++) pids.push(...spawnSync("pgrep", ["-P", String(pids[i])], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).map(Number));
    const sockets = spawnSync("lsof", ["-nP", "-a", "-p", pids.join(","), "-iTCP", "-sTCP:LISTEN"], { encoding: "utf8" }).stdout.split("\n").slice(1).filter(Boolean);
    ensure(sockets.length > 0, "lsof shows no listening socket of the server");
    const addresses = sockets.map(row => row.match(/TCP (\S+) \(LISTEN\)/)?.[1] ?? row);
    ensure(addresses.every(address => address.startsWith("127.0.0.1:")), `a socket listens on another address: ${addresses.join(", ")}`);
    note(`Listening sockets of the server processes: ${addresses.join(", ")}. Not reachable on ${outside.join(", ") || "(no other IPv4 address)"}.`);
  });

  await check(8, async note => {
    needs(!serverError, "the server");
    const page = await http(port, "/", { host: tailnet });
    ensure(page.status === 200 && page.body.includes("<html"),`GET / with the tailnet host gave ${page.status}: ${page.body.slice(0, 120)}`);
    const other = await http(port, "/", { host: "other.example.com" });
    ensure(other.status === 403, `GET / with an unknown host gave ${other.status}, not 403`);
    const action = await http(port, "/workspace/catalog", { host: tailnet, origin: `https://${tailnet}`, "content-type": "application/json" }, "POST", "{}");
    ensure(action.status === 200 && JSON.parse(action.body).instances?.some((item: any) => item.name === name), `a viewer action through the tailnet address gave ${action.status}: ${action.body.slice(0, 160)}`);
    note(`With GCONTEXT_HOSTS=${tailnet}: GET / gives ${page.status}, an unknown host gives ${other.status}, a viewer action with the https origin of the tailnet name gives ${action.status}.`);
    // The viewer of today: no GCONTEXT_HOSTS, and no server routes.
    const viewerPort = await freePort();
    const { GCONTEXT_HOSTS: _hosts, ...viewerEnv } = serverEnv;
    const viewer = start(viewerEnv, "viewer", "--port", String(viewerPort));
    try {
      await ready(viewer, viewerPort);
      const refused = await http(viewerPort, "/", { host: tailnet });
      const door = await http(viewerPort, `/mcp/${name}`, { "content-type": "application/json", accept: "application/json, text/event-stream" }, "POST", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
      ensure(refused.status === 403, `gcontext viewer accepts the tailnet host with no GCONTEXT_HOSTS (${refused.status})`);
      ensure(!door.body.includes("\"jsonrpc\""), "gcontext viewer answers the MCP door");
      note(`gcontext viewer with no GCONTEXT_HOSTS: the tailnet host gives ${refused.status}, and POST /mcp/${name} gives ${door.status} with no MCP answer.`);
    } finally { await stop(viewer); }
  });

  // gcontext serve runs vite build, then vite preview: no dev client, no module transforms on demand.
  await check(21, async note => {
    needs(!serverError, "the server");
    ensure(server!.output().includes("gcontext serve: the viewer is built in"), `serve did not say that the viewer is built: ${server!.output().slice(0, 400)}`);
    const page = await http(port, "/");
    const scripts = [...page.body.matchAll(/<script[^>]*src="([^"]+)"/g)].map(match => match[1]!);
    ensure(page.status === 200 && scripts.length > 0 && scripts.every(src => src.startsWith("/assets/")), `GET / gave ${page.status} with the scripts ${scripts.join(", ")}`);
    ensure(!page.body.includes("/@vite/client") && !page.body.includes("/src/main.tsx"), `GET / is the dev page: ${page.body.slice(0, 300)}`);
    ensure(page.cache === "no-store", `GET / has the cache header ${JSON.stringify(page.cache)}`);
    const script = await http(port, scripts[0]!);
    ensure(script.status === 200 && /javascript/.test(script.type) && script.cache.includes("max-age=31536000") && script.cache.includes("immutable"), `GET ${scripts[0]} gave ${script.status} ${script.type} ${JSON.stringify(script.cache)}`);
    ensure(!script.body.includes("import.meta.hot") && !script.body.includes("/@vite/"), `${scripts[0]} holds dev code`);
    const missing = await http(port, "/assets/missing-file.js");
    ensure(missing.cache === "no-store", `a missing asset has the cache header ${JSON.stringify(missing.cache)}`);
    const dev = await http(port, "/@vite/client");
    ensure(!/javascript/.test(dev.type), `GET /@vite/client gave ${dev.status} ${dev.type}`);
    const list = await http(port, `/fs/list?path=${encodeURIComponent(handbook)}`);
    ensure(list.status === 200 && JSON.parse(list.body).some((entry: any) => entry.name === "index.md") && list.cache === "no-store", `/fs/list gave ${list.status} ${JSON.stringify(list.cache)}: ${list.body.slice(0, 160)}`);
    const action = await http(port, "/workspace/catalog", { "content-type": "application/json" }, "POST", "{}");
    ensure(action.status === 200 && JSON.parse(action.body).instances?.some((item: any) => item.name === name) && action.cache === "no-store", `/workspace/catalog gave ${action.status} ${JSON.stringify(action.cache)}`);
    const hook = await http(port, `/hooks/${name}/ghost`, { "content-type": "application/json" }, "POST", JSON.stringify(hookInput(S1, "SessionStart")));
    ensure(/json/.test(hook.type) && "error" in JSON.parse(hook.body) && hook.cache === "no-store", `POST /hooks/${name}/ghost gave ${hook.status} ${hook.type} ${JSON.stringify(hook.cache)}: ${hook.body.slice(0, 160)}`);
    const door = await http(port, `/mcp/${name}`, { "content-type": "application/json", accept: "application/json, text/event-stream" }, "POST", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }));
    ensure(door.body.includes("\"jsonrpc\""), `POST /mcp/${name} gave ${door.status} with no MCP answer: ${door.body.slice(0, 160)}`);
    note(`gcontext serve printed: ${server!.output().split("\n").find(row => row.includes("the viewer is built"))?.trim()}`);
    note(`GET / gives ${page.status}, Cache-Control ${page.cache}, scripts ${scripts.join(", ")}, no /@vite/client. GET ${scripts[0]} gives ${script.status} ${script.type}, ${script.body.length} bytes, Cache-Control ${script.cache}.`);
    note(`A missing asset: ${missing.status}, Cache-Control ${missing.cache}. GET /@vite/client: ${dev.status} ${dev.type}, not a script.`);
    note(`GET /fs/list of the handbook: ${list.status}. POST /workspace/catalog: ${action.status}. POST /hooks/${name}/ghost: ${hook.status} ${hook.body.trim()}. POST /mcp/${name} tools/list: ${door.status}. Each with Cache-Control ${list.cache}.`);
  });

  // Before the move: a capture of the session from the Claude Code folder of the Mac, with the reader of settings.json.
  try {
    const [row] = await rows();
    if (!row || row.name !== S1) throw new Error(`the inbox before the move has no row of the session: ${JSON.stringify(row)}`);
    const done = await captureRow(row.path, row.input);
    if (done?.state !== "done" || !done.result?.dir) throw new Error(`the capture before the move did not end: ${JSON.stringify(done).slice(0, 300)}`);
    const accepted = await workspace("addition-accept", { dir: done.result.dir });
    if (accepted?.error) throw new Error(`accept: ${accepted.error}`);
    preMove = { dir: done.result.dir };
  } catch (error) { preMove = {}; log.push({ preMove: message(error) }); }

  // The package address. team-brain reads packages from its default inbox.
  const put = (handbookName: string, session: string, body: object | string) => http(port, `/packages/${encodeURIComponent(handbookName)}/${encodeURIComponent(session)}`,
    { "content-type": "application/json" }, "PUT", typeof body === "string" ? body : JSON.stringify(body));
  const answer = (reply: { body: string }): any => { try { return JSON.parse(reply.body); } catch { return { text: reply.body }; } };
  const files = (folder: string) => existsSync(folder) ? readdirSync(folder).sort() : [];

  await check(14, async note => {
    needs(!serverError, "the server");
    const sent = await Promise.all([put("nobody", P1, pkg(P1, { handbook: "nobody" })), put(name, P1, pkg(P1, { handbook: name })), put("../team-brain", P1, pkg(P1))]);
    ensure(sent.every(item => item.status === 404), `the answers: ${sent.map(item => `${item.status} ${item.body.slice(0, 120)}`).join("; ")}`);
    ensure(!existsSync(join(serverData, "nobody")) && !existsSync(join(serverData, name, "inbox")) && files(packageInbox).length === 0, "a send made a folder or a file");
    note(`PUT /packages/nobody, /packages/${name} (the claude-code reader), and /packages/..%2Fteam-brain give ${sent.map(item => item.status).join(", ")}: ${sent.map(item => answer(item).error).join(" | ")}`);
  });

  await check(15, async note => {
    needs(!serverError, "the server");
    const sent = await Promise.all([
      put(packageName, P1, pkg(P1, { handbook: name })),
      put(packageName, P1, pkg(P1, { parts: [] })),
      put(packageName, P1, "not json"),
      put(packageName, P2, pkg(P1)),
    ]);
    ensure(sent.every(item => item.status === 400), `the answers: ${sent.map(item => `${item.status} ${item.body.slice(0, 160)}`).join("; ")}`);
    ensure(files(packageInbox).length === 0, `the inbox holds ${files(packageInbox).join(", ")}`);
    note(`Another handbook, no parts, a body that is not JSON, and a session that is not the one of the address give ${sent.map(item => item.status).join(", ")}:`);
    for (const item of sent) note(`  ${answer(item).error}`);
  });

  let firstBytes = "";
  await check(16, async note => {
    needs(!serverError, "the server");
    const sent = await put(packageName, P1, pkg(P1));
    ensure(sent.status === 201 && answer(sent).state === "new", `the answer: ${sent.status} ${sent.body}`);
    ensure(isDeepStrictEqual(files(packageInbox), [`${P1}.json`]), `the inbox holds ${files(packageInbox).join(", ")}`);
    firstBytes = read(join(packageInbox, `${P1}.json`));
    ensure(json(join(packageInbox, `${P1}.json`)).title === pkg(P1).title, "the file is not the package");
    const listed = cli(serverEnv, run, "inbox", packageName);
    ensure(listed.code === 0 && listed.stdout.includes(P1) && /^new /m.test(listed.stdout), `gcontext inbox: ${listed.stdout}${listed.stderr}`);
    note(`PUT /packages/${packageName}/${P1} gives ${sent.status}: ${sent.body}`);
    note(`gcontext inbox ${packageName}:\n${listed.stdout.trimEnd()}`);
  });

  await check(17, async note => {
    needs(firstBytes, "the new package (check 16)");
    const sent = await put(packageName, P1, pkg(P1, { sentAt: "2026-11-06T08:00:00Z" }));
    ensure(sent.status === 200 && answer(sent).state === "unchanged", `the answer: ${sent.status} ${sent.body}`);
    ensure(read(join(packageInbox, `${P1}.json`)) === firstBytes, "the file changed");
    note(`The same package with sentAt 2026-11-06T08:00:00Z gives ${sent.status}: ${sent.body}. The file keeps its bytes, with the first sentAt.`);
  });

  await check(18, async note => {
    needs(firstBytes, "the new package (check 16)");
    const changed = await put(packageName, P1, pkg(P1, { title: "Another title" }));
    ensure(changed.status === 409 && /would change/.test(changed.body), `the changed package: ${changed.status} ${changed.body}`);
    ensure(read(join(packageInbox, `${P1}.json`)) === firstBytes, "the file changed");
    write(join(packageInbox, `${P3}.json`), "{ not a package\n");
    const invalid = await put(packageName, P3, pkg(P3));
    ensure(invalid.status === 409 && read(join(packageInbox, `${P3}.json`)) === "{ not a package\n", `the invalid file: ${invalid.status} ${invalid.body}`);
    note(`A changed title gives ${changed.status}: ${changed.body}`);
    note(`An invalid file in the inbox gives ${invalid.status}: ${invalid.body}. The file stays as it was.`);
  });

  await check(19, async note => {
    needs(!serverError, "the server");
    const both = await Promise.all([put(packageName, P4, pkg(P4)), put(packageName, P4, pkg(P4, { sentAt: "2026-11-06T09:00:00Z" }))]);
    const statuses = both.map(item => item.status).sort();
    ensure(isDeepStrictEqual(statuses, [200, 201]), `the answers: ${both.map(item => `${item.status} ${item.body}`).join("; ")}`);
    ensure(files(packageInbox).filter(item => item.startsWith(".")).length === 0 && validPackage(join(packageInbox, `${P4}.json`), P4), `the inbox: ${files(packageInbox).join(", ")}`);
    note(`Two sends at the same time give ${both.map(item => `${item.status} ${answer(item).state}`).join(" and ")}. The inbox holds ${files(packageInbox).join(", ")}, no temporary file.`);
  });

  // gcontext relocate (Part 3). The handbook moved read its packages from a Mac folder. Its Preanalyse, discard mark,
  // and source edit are under the input ID of that folder. Then the move: the packages go to the default inbox of the
  // state folder, and settings.json loses reader.location.
  await check(20, async note => {
    needs(!serverError, "the server");
    const as = (body: object) => ({ instance: movedName, ...body });
    const before = await workspace("records", as({}));
    ensure(Array.isArray(before) && before.length === 2, `the rows before the move: ${JSON.stringify(before).slice(0, 300)}`);
    const oldId = before[0].input;
    const r1 = before.find((row: any) => row.path.endsWith(`/${R1}.json`)), r2 = before.find((row: any) => row.path.endsWith(`/${R2}.json`));
    needs(r1 && r2, "the two rows");
    const discarded = await workspace("discard", as({ input: oldId, path: r2.path, discarded: true }));
    ensure(!discarded?.error, `discard: ${JSON.stringify(discarded)}`);
    const view = await workspace("preview", as({ input: oldId, path: r1.path }));
    ensure(view?.revision, `preview: ${JSON.stringify(view).slice(0, 200)}`);
    const edited = await workspace("edit", as({ input: oldId, path: r1.path, revision: view.revision, texts: ["overview: ok, edited before the move", "report (done): two subscriptions"] }));
    ensure(edited?.edited === true, `edit: ${JSON.stringify(edited).slice(0, 200)}`);
    // The Preanalyse after the edit, so it is ready: every revision matches.
    const pre = cli(serverEnv, run, "preanalyse", movedName, R1);
    ensure(pre.code === 0 && /done/.test(pre.stdout), `gcontext preanalyse with the stub runner: ${pre.stdout}${pre.stderr}`);
    const ready = await workspace("maps", as({}));
    ensure(ready?.[0]?.current === "ready", `the Preanalyse before the move: ${JSON.stringify(ready).slice(0, 200)}`);
    // The move.
    renameSync(movedOld, join(serverData, movedName, "inbox"));
    write(join(serverData, movedName, "settings.json"), JSON.stringify({ handbook: movedHandbook, reader: { name: "package" }, since: "2026-01-01T00:00:00.000Z" }, null, 2));
    const state = () => JSON.stringify({ inputs: read(join(serverData, movedName, "capture-inputs.json")), maps: files(join(serverData, movedName, "maps/v2")),
      inside: files(join(serverData, movedName, "maps/v2")).map(id => files(join(serverData, movedName, "maps/v2", id))), edits: files(join(serverData, movedName, "source-edits")),
      texts: files(join(serverData, movedName, "source-edits")).map(file => read(join(serverData, movedName, "source-edits", file))) });
    const lost = await workspace("records", as({}));
    const newId = lost[0]?.input;
    ensure(newId && newId !== oldId && lost.every((row: any) => row.status === "new"), `the rows after the move, before relocate: ${JSON.stringify(lost).slice(0, 300)}`);
    const atStart = state();
    const dry = cli(serverEnv, run, "relocate", movedName, "--dry");
    ensure(dry.code === 0 && dry.stdout.includes(oldId) && dry.stdout.includes(newId) && state() === atStart, `relocate --dry: ${dry.code} ${dry.stdout}${dry.stderr}`);
    const moved = cli(serverEnv, run, "relocate", movedName);
    ensure(moved.code === 0 && moved.stdout.includes(oldId) && moved.stdout.includes(newId), `relocate: ${moved.code} ${moved.stdout}${moved.stderr}`);
    const rows2 = await workspace("records", as({}));
    const row1 = rows2.find((row: any) => row.path.endsWith(`/${R1}.json`)), row2 = rows2.find((row: any) => row.path.endsWith(`/${R2}.json`));
    ensure(row2?.status === "discarded" && row1?.status === "new" && rows2.every((row: any) => row.input === newId), `the rows after relocate: ${JSON.stringify(rows2).slice(0, 300)}`);
    const maps = await workspace("maps", as({}));
    ensure(Array.isArray(maps) && maps.length === 1 && maps[0].input === newId && maps[0].session === R1 && maps[0].state === "done" && maps[0].current === "ready", `the Preanalyses after relocate: ${JSON.stringify(maps).slice(0, 300)}`);
    const shown = await workspace("preview", as({ input: newId, path: row1.path }));
    ensure(shown?.edited === true && shown.source?.paragraphs?.[0]?.text === "overview: ok, edited before the move", `the preview after relocate: ${JSON.stringify(shown).slice(0, 300)}`);
    const afterMove = state();
    const again = cli(serverEnv, run, "relocate", movedName);
    ensure(again.code === 0 && state() === afterMove, `a second relocate: ${again.code} ${again.stdout}${again.stderr}`);
    note(`Before the move the rows have the input ${oldId}. After the move, before relocate, they have ${newId}, and both rows are new: no Preanalyse, no discard mark.`);
    note(`gcontext relocate ${movedName} --dry printed, and changed nothing:\n${dry.stdout.trimEnd()}`);
    note(`gcontext relocate ${movedName} printed:\n${moved.stdout.trimEnd()}`);
    note(`After relocate: ${R2} is ${row2.status}, the Preanalyse of ${R1} is ${maps[0].state} (${maps[0].current}), and the preview of ${R1} shows the edit: "${shown.source.paragraphs[0].text}".`);
    note(`A second gcontext relocate ${movedName} printed, and changed nothing:\n${again.stdout.trimEnd()}`);
  });

  // gcontext connect on the Mac, two times: the second run changes nothing.
  const first = cli(macEnv, project, "connect", base, name, "--agent", agent, "--label", "MacBook");
  const afterFirst = existsSync(settingsFile) ? read(settingsFile) : "";
  const second = cli(macEnv, project, "connect", base, name, "--agent", agent, "--label", "MacBook");
  connectOutput = first.stdout + first.stderr;
  connectAgain = second.stdout + second.stderr;
  connected = first.code === 0 && second.code === 0 ? json(settingsFile) : undefined;
  if (connected) {
    commands.start = owned(connected, "SessionStart")[0]?.command ?? "";
    commands.prompt = owned(connected, "UserPromptSubmit")[0]?.command ?? "";
    commands.read = owned(connected, "PostToolUse")[0]?.command ?? "";
    commands.compact = owned(connected, "PreCompact")[0]?.command ?? "";
    commands.send = owned(connected, "Stop")[0]?.command ?? "";
    commands.status = connected.statusLine?.command ?? "";
  }
  log.push({ connect: { first: first.code, second: second.code, unchanged: afterFirst === read(settingsFile) } });
  const hooksReady = () => needs(connected && commands.start && commands.send && commands.status, `gcontext connect (${connectOutput.trim().slice(0, 300)})`);

  await check(5, async note => {
    hooksReady();
    for (const [what, to] of [["handbook", `/nobody/${agent}`], ["agent", `/${name}/ghost`]] as const) {
      const swap = (command: string) => command.replaceAll(`/${name}/${agent}`, to);
      const started = await sh(swap(commands.start), hookInput(S1, "SessionStart", { source: "startup" }));
      const lines = started.stdout.trim().split("\n");
      const answer = JSON.parse(lines[0] || "{}");
      ensure(started.code === 0 && lines.length === 1 && typeof answer.systemMessage === "string" && answer.systemMessage.includes("not loaded"), `the start hook with an unknown ${what}: ${started.code} ${started.stdout}${started.stderr}`);
      ensure(answer.continue !== false && !answer.decision && !answer.hookSpecificOutput, `the start hook with an unknown ${what} stops or loads the session`);
      const prompt = await sh(swap(commands.prompt), hookInput(S1, "UserPromptSubmit", { prompt: "hello", prompt_id: "x" }));
      ensure(prompt.code === 0 && prompt.stdout === "" && prompt.stderr === "", `the prompt hook with an unknown ${what} printed: ${prompt.stdout}${prompt.stderr}`);
      const sent = await sh(swap(commands.send), hookInput(S1, "Stop", { stop_hook_active: false }));
      ensure(sent.code === 0 && sent.stdout === "" && sent.stderr === "", `the send hook with an unknown ${what} printed: ${sent.stdout}${sent.stderr}`);
      const status = await sh(swap(commands.status), statusInput("unknown-session"));
      ensure(status.code === 0 && !/curl|error|404/i.test(status.stdout + status.stderr), `the status with an unknown ${what} shows an error: ${status.stdout}${status.stderr}`);
      note(`Unknown ${what}: the start hook prints one line: ${answer.systemMessage}`);
    }
    ensure(!existsSync(join(serverData, "nobody")), "a send to an unknown handbook made a state folder");
    const direct = await Promise.all([
      http(port, `/hooks/nobody/${agent}`, { "content-type": "application/json" }, "POST", JSON.stringify(hookInput(S1, "SessionStart"))),
      http(port, `/hooks/${name}/ghost`, { "content-type": "application/json" }, "POST", JSON.stringify(hookInput(S1, "SessionStart"))),
      http(port, `/records/${name}/ghost`, { "content-type": "application/json" }, "POST", "{}"),
      http(port, "/mcp/nobody", { "content-type": "application/json", accept: "application/json, text/event-stream" }, "POST", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })),
    ]);
    ensure(direct.every(item => item.status === 404), `the server answers ${direct.map(item => item.status).join(", ")}, not 404`);
    const unknown = cli(macEnv, project, "connect", base, "nobody", "--agent", agent);
    ensure(unknown.code !== 0 && /nobody/.test(unknown.stderr) && read(settingsFile) === JSON.stringify(connected, null, 2) + "\n", `connect to an unknown handbook: ${unknown.code} ${unknown.stderr}`);
    note(`Direct calls: /hooks/nobody, /hooks/${name}/ghost, /records/${name}/ghost, /mcp/nobody give ${direct.map(item => item.status).join(", ")}. gcontext connect to an unknown handbook ends with code ${unknown.code} and changes nothing: ${unknown.stderr.trim()}`);
  });

  await check(6, async note => {
    needs(!serverError, "the server");
    const init = await mcp("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "server-slice-proof", version: "1" } });
    ensure(init.status === 200 && init.value?.result?.serverInfo?.name === "gcontext", `initialize: ${init.status} ${JSON.stringify(init.value).slice(0, 200)}`);
    const instructions = String(init.value?.result?.instructions ?? "");
    ensure(instructions.includes(`gcontext handbook ${name}`) && instructions.includes("Its purpose: keep project knowledge.") && instructions.includes('"the handbook"'), `the door gives no instructions with the name and the purpose: ${instructions.slice(0, 200)}`);
    note(`The door gives instructions with the name and the purpose: ${instructions.split("\n")[0]}`);
    const listed = await mcp("tools/list", {});
    const names = (listed.value?.result?.tools ?? []).map((item: any) => item.name).sort();
    ensure(isDeepStrictEqual(names, ["edit", "list", "move", "read", "remove", "search", "write"]), `the door has the tools ${names.join(", ")}`);
    const refused: string[] = [];
    for (const path of ["../secret.md", "outside.txt", "shared/secret.md", "drafts/plan.md", "drafts", "/etc/hosts", "product/../../secret.md", ".hidden.md"]) {
      const result = await tool("read", { path });
      ensure(result?.isError === true && !toolText(result).includes("secret-outside-word") && !toolText(result).includes("zebra-draft-word"), `read ${path} is not refused: ${toolText(result).slice(0, 160)}`);
      refused.push(`read ${path}: ${toolText(result).split("\n")[0]}`);
    }
    for (const folder of ["..", "drafts", "shared"]) {
      const result = await tool("list", { folder });
      ensure(result?.isError === true, `list ${folder} is not refused: ${toolText(result).slice(0, 160)}`);
      refused.push(`list ${folder}: ${toolText(result).split("\n")[0]}`);
    }
    const root = toolText(await tool("list", {}));
    ensure(root.includes("index.md") && root.includes("product/") && !root.includes("drafts") && !root.includes("outside") && !root.includes("shared"), `list of the root: ${root}`);
    for (const words of ["zebra-draft-word", "secret-outside-word"]) {
      const found = await tool("search", { words });
      ensure(!toolText(found).includes(words) || /no match/i.test(toolText(found)), `search ${words} finds text outside the handbook: ${toolText(found)}`);
    }
    const hit = toolText(await tool("search", { words: "JSON file" }));
    ensure(hit.includes("product/index.md"), `search JSON file: ${hit}`);
    const page = toolText(await tool("read", { path: "product/index.md" }));
    ensure(page.includes("Rule: a task has one owner."), "read of product/index.md");
    note(refused.join("; "));
    note(`list of the root: ${root.replace(/\n/g, " | ")}. search "JSON file": ${hit.replace(/\n/g, " | ")}`);
    note("protect: the settings protect the lines that match ^Rule:. protect holds line patterns for writes, not paths. The door has no write tool (tools: list, read, search), so it cannot change a protected line. A read returns the protected line as it is.");
  });

  // The load of two sessions through the actual hook commands and the door.
  const loads: Record<string, string> = {};
  await check(4, async note => {
    hooksReady();
    for (const [session, turn, path] of [[S1, "a1", "product/index.md"], [S2, "b1", "architecture/index.md"]] as const) {
      const started = await sh(commands.start, hookInput(session, "SessionStart", { source: "startup" }));
      const context = JSON.parse(started.stdout || "{}").hookSpecificOutput?.additionalContext ?? "";
      ensure(started.code === 0 && context.includes("gcontext tools") && context.includes("The handbook of gtasks."), `the start hook of ${session}: ${started.stdout.slice(0, 300)}${started.stderr}`);
      loads[session] = context;
      const prompt = await sh(commands.prompt, hookInput(session, "UserPromptSubmit", { prompt: "work", prompt_id: turn }));
      ensure(prompt.code === 0 && prompt.stdout.trim() === "{}", `the prompt hook of ${session}: ${prompt.stdout}${prompt.stderr}`);
      const result = await tool("read", { path });
      ensure(result && !result.isError && toolText(result).includes(path), `the door read of ${path}: ${JSON.stringify(result).slice(0, 200)}`);
      const readHook = await sh(commands.read, hookInput(session, "PostToolUse", { tool_name: "mcp__gcontext__read", tool_input: { path }, tool_response: result.content, tool_use_id: `${turn}-read`, prompt_id: turn }));
      ensure(readHook.code === 0 && readHook.stderr === "", `the read hook of ${session}: ${readHook.stdout}${readHook.stderr}`);
    }
    const statusA = await sh(commands.status, statusInput(S1)), statusB = await sh(commands.status, statusInput(S2));
    ensure(statusA.stdout.startsWith("previous\n") && statusA.stdout.includes("product/index.md") && !statusA.stdout.includes("architecture/index.md"), `the status of the first session: ${statusA.stdout}`);
    ensure(statusB.stdout.includes("architecture/index.md") && !statusB.stdout.includes("product/index.md"), `the status of the second session: ${statusB.stdout}`);
    statusBefore = statusA.stdout;
    // Both sessions send their records at the same time.
    write(record(S1), m1 + m2 + m3);
    write(record(S2), b1 + b2);
    const sends = await Promise.all([sh(commands.send, hookInput(S1, "Stop", { stop_hook_active: false })), sh(commands.send, hookInput(S2, "Stop", { stop_hook_active: false }))]);
    ensure(sends.every(item => item.code === 0 && item.stdout === "" && item.stderr === ""), `the sends: ${JSON.stringify(sends)}`);
    ensure(read(stored(S1)) === m1 + m2 + m3 && read(stored(S2)) === b1 + b2, `the records on the server: ${readdirSync(serverRecords).join(", ")}`);
    note(`Status of the first session:\n${statusA.stdout.trimEnd()}`);
    note(`Status of the second session:\n${statusB.stdout.trimEnd()}`);
    note(`Records on the server: ${readdirSync(serverRecords).sort().join(", ")} in ${serverRecords}.`);
  });

  await check(2, async note => {
    hooksReady();
    const half = m4.slice(0, 40);
    write(record(S1), m1 + m2 + m3 + half);
    const first = await sh(commands.send, hookInput(S1, "Stop", { stop_hook_active: false }));
    ensure(first.code === 0 && read(stored(S1)) === m1 + m2 + m3, `after a send with a half line, the server holds: ${JSON.stringify(read(stored(S1)).slice(-80))}`);
    write(record(S1), m1 + m2 + m3 + m4);
    const second = await sh(commands.send, hookInput(S1, "Stop", { stop_hook_active: false }));
    ensure(second.code === 0 && read(stored(S1)) === m1 + m2 + m3 + m4, "the next send does not complete the record");
    note(`The record had ${half.length} bytes of a half last line. The server kept ${Buffer.byteLength(m1 + m2 + m3)} bytes, 3 whole lines. The next send gave 4 lines, the same bytes as the Mac record.`);
  });

  await check(7, async note => {
    needs(!serverError, "the server");
    const fs = (path: string) => http(port, `/fs/read?path=${encodeURIComponent(path)}`);
    const allowed = await Promise.all([fs(join(serverData, name, "settings.json")), fs(join(handbook, "index.md")), fs(stored(S1))]);
    ensure(allowed.every(item => item.status === 200), `reads inside: ${allowed.map(item => item.status).join(", ")}`);
    const outside = await Promise.all([fs(join(run, "secret.md")), fs(join(serverData, "linked-secret.md")), fs(join(handbook, "outside.txt")), fs("/etc/hosts"), fs(record(S1))]);
    ensure(outside.every(item => item.status === 403 && !item.body.includes("secret-outside-word")), `reads outside: ${outside.map(item => item.status).join(", ")}`);
    note(`Inside (settings.json, the root guide, a received record): ${allowed.map(item => item.status).join(", ")}. Outside (a file, a link in the data folder, a link in the handbook, /etc/hosts, the Mac record): ${outside.map(item => item.status).join(", ")}.`);
  });

  // The Mac project folder is not on this machine while the server works: its path is a name only.
  let away = false;
  let after: { row?: any; capture?: any; source?: any; history?: string[] } = {};
  await check(9, async note => {
    hooksReady();
    const saved = json(agentFile);
    ensure(saved.schema === 1 && saved.id === agent && saved.label === "MacBook" && saved.reader?.name === "claude-code" && saved.reader.project === project
      && saved.reader.records === join(serverData, name, "records") && saved.load === "index-at-start" && saved.add === "whole-session", `the agent file: ${JSON.stringify(saved)}`);
    renameSync(project, projectAway); away = true;
    ensure(!existsSync(project), "the project folder is still there");
    const started = await sh(commands.start, hookInput(S1, "SessionStart", { source: "resume" }), projectAway);
    ensure(started.code === 0 && JSON.parse(started.stdout || "{}").hookSpecificOutput?.additionalContext?.includes("gcontext tools"), `the start hook: ${started.stdout}${started.stderr}`);
    const status = await sh(commands.status, statusInput(S1), projectAway);
    ensure(status.code === 0 && status.stdout.includes("gtasks"), `the status: ${status.stdout}${status.stderr}`);
    const listed = await rows();
    const row = listed.find(item => item.name === S1);
    ensure(listed.length === 2 && row && !row.error && listed.every(item => !item.error), `the viewer inbox: ${JSON.stringify(listed).slice(0, 400)}`);
    after.row = row;
    const catalog = await workspace("catalog", {});
    const inputs = catalog.instances?.find((item: any) => item.name === name)?.inputs ?? [];
    ensure(inputs.length === 1 && inputs[0].location === serverRecords, `the source of the reader: ${JSON.stringify(inputs)}`);
    const captured = await captureRow(row.path, row.input);
    ensure(captured?.state === "done" && captured.result?.dir && !captured.result.error, `the capture: ${JSON.stringify(captured).slice(0, 300)}`);
    after.capture = captured;
    after.source = json(join(captured.result.dir, "source.json"));
    const inbox = cli(serverEnv, run, "inbox", name);
    ensure(inbox.code === 0 && inbox.stdout.includes(serverRecords) && inbox.stdout.includes(S1) && inbox.stdout.includes(S2), `gcontext inbox: ${inbox.stdout}${inbox.stderr}`);
    const list = cli(serverEnv, run, "list");
    ensure(list.code === 0 && list.stdout.includes(agent), `gcontext list: ${list.stdout}${list.stderr}`);
    note(`The agent file: ${JSON.stringify(saved)}`);
    note(`With ${project} gone, the start hook, the status, the viewer inbox (${listed.length} sessions: ${listed.map(item => `${item.title ?? item.name} ${item.status}`).join("; ")}), a capture, gcontext inbox, and gcontext list work. The source of the reader is ${inputs[0].location}.`);
    note(`gcontext inbox on the server:\n${inbox.stdout.trimEnd()}`);
  });
  if (away) { renameSync(projectAway, project); away = false; }

  await check(10, async note => {
    needs(preMove.dir, "the capture before the move");
    needs(after.capture, "the capture after the move (check 9)");
    const history = readdirSync(dirname(preMove.dir!)).filter(entry => /^capture-/.test(entry)).sort();
    const listing = await http(port, `/fs/list?path=${encodeURIComponent(dirname(preMove.dir!))}`);
    ensure(listing.status === 200 && history.length === 2 && JSON.parse(listing.body).filter((item: any) => /^capture-/.test(item.name)).length === 2, `History of the session: ${listing.status} ${listing.body}`);
    ensure(json(join(preMove.dir!, "addition/status.json")).status === "accepted", "the capture before the move is not accepted");
    ensure(after.row.status === "new" && after.row.parts === 2, `the row after the move: ${after.row.status}, ${after.row.parts} messages`);
    const texts = after.source.paragraphs.map((part: any) => part.text);
    ensure(isDeepStrictEqual(texts, ["Sort the list by the due date.", "The list sorts by the due date now."]), `the new capture took: ${JSON.stringify(texts)}`);
    ensure((after.source.context ?? []).some((part: any) => part.text.startsWith("Add a due date")), "the earlier messages are not the context");
    note(`History of ${S1} (the viewer reads it with /fs/list): ${history.join(", ")}. The first one is from before the move, accepted.`);
    note(`After the move the row is ${after.row.status} with ${after.row.parts} messages. The new capture took: ${texts.join(" / ")}. Context: ${after.source.context.length} earlier messages.`);
  });

  await check(1, async note => {
    hooksReady();
    // The last status text before the server goes off.
    statusBefore = (await sh(commands.status, statusInput(S1))).stdout;
    await stop(server); server = undefined;
    // Nothing listens on the port.
    const off = await sh(commands.start, hookInput(S1, "SessionStart", { source: "startup" }));
    const lines = off.stdout.trim().split("\n");
    const answer = JSON.parse(lines[0] || "{}");
    ensure(off.code === 0 && off.ms < 5000 && lines.length === 1 && String(answer.systemMessage).includes("not loaded") && !answer.hookSpecificOutput && answer.continue !== false,
      `the start hook with the server off: ${off.code}, ${off.ms} ms, ${off.stdout}${off.stderr}`);
    const prompt = await sh(commands.prompt, hookInput(S1, "UserPromptSubmit", { prompt: "go on", prompt_id: "off" }));
    ensure(prompt.code === 0 && prompt.stdout === "" && prompt.stderr === "", `the prompt hook with the server off: ${prompt.stdout}${prompt.stderr}`);
    write(record(S1), m1 + m2 + m3 + m4 + m5);
    const sent = await sh(commands.send, hookInput(S1, "Stop", { stop_hook_active: false }));
    ensure(sent.code === 0 && sent.stdout === "" && sent.stderr === "" && read(stored(S1)) === m1 + m2 + m3 + m4, `the send with the server off: ${sent.code} ${sent.stdout}${sent.stderr}`);
    note(`Server off (nothing listens): the start hook ended in ${off.ms} ms with one line: ${answer.systemMessage}`);
    note(`The prompt hook and the send hook ended with code 0 and printed nothing.`);
    // A server that takes the connection and never answers, as a host that hangs.
    const sockets = new Set<Socket>();
    const hung: Server = netServer(socket => { sockets.add(socket); socket.on("error", () => {}); });
    await new Promise<void>(done => hung.listen(port, "127.0.0.1", done));
    try {
      const slow = await sh(commands.start, hookInput(S1, "SessionStart", { source: "startup" }));
      const slowAnswer = JSON.parse(slow.stdout.trim().split("\n")[0] || "{}");
      ensure(slow.code === 0 && slow.ms < 5000 && slow.stdout.trim().split("\n").length === 1 && String(slowAnswer.systemMessage).includes("not loaded"), `the start hook with a server that hangs: ${slow.ms} ms ${slow.stdout}${slow.stderr}`);
      note(`Server hangs: the start hook ended in ${slow.ms} ms with one line: ${slowAnswer.systemMessage}`);
      await check(11, async inner => {
        const status = await sh(commands.status, statusInput(S1));
        ensure(status.code === 0 && status.ms < 2000 && status.stdout === statusBefore && status.stderr === "", `the status with a server that hangs: ${status.ms} ms, ${JSON.stringify(status.stdout)} ${status.stderr}`);
        const fresh = await sh(commands.status, statusInput("44444444-dddd-4ddd-8ddd-444444444444"));
        ensure(fresh.code === 0 && fresh.ms < 2000 && fresh.stdout === "previous\n" && fresh.stderr === "", `the status of a new session with a server that hangs: ${fresh.ms} ms, ${JSON.stringify(fresh.stdout)}`);
        inner(`The status of the first session ended in ${status.ms} ms with its last known text:\n${status.stdout.trimEnd()}`);
        inner(`The status of a session with no known text ended in ${fresh.ms} ms with the prior status line only: ${JSON.stringify(fresh.stdout)}.`);
      });
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise(done => hung.close(done));
    }
    server = start(serverEnv, "serve", "--port", String(port));
    await ready(server, port);
    const back = await sh(commands.send, hookInput(S1, "Stop", { stop_hook_active: false }));
    ensure(back.code === 0 && read(stored(S1)) === m1 + m2 + m3 + m4 + m5, "the next send after the server is back does not hold the full record");
    note("The server is back on the same port. The next send holds the full record: 5 lines, with the message written while the server was off.");
  });
  if (!results.has(11)) await check(11, async () => needs(false, "check 1 to reach the server that hangs"));

  await check(3, async note => {
    hooksReady();
    const stop = owned(connected, "Stop")[0];
    ensure(stop?.async === true && stop.type === "command", `the Stop hook is not async: ${JSON.stringify(stop)}`);
    const big: string[] = [line(S3, "c1", "user", "Import the old task list.", "2026-11-04T08:00:00.000Z")];
    let size = Buffer.byteLength(big[0]!);
    const filler = "x".repeat(1000);
    for (let i = 0; size < 50 * 1024 * 1024; i++) {
      const row = line(S3, `c-${i}`, "assistant", `Imported row ${i}. ${filler}`, "2026-11-04T08:01:00.000Z");
      big.push(row); size += Buffer.byteLength(row);
    }
    write(record(S3), big.join(""));
    let sentAt = 0;
    const sending = sh(commands.send, hookInput(S3, "Stop", { stop_hook_active: false })).then(result => { sentAt = Date.now(); return result; });
    await sleep(30);
    const statusStart = Date.now();
    const status = await sh(commands.status, statusInput(S1));
    const statusEnd = Date.now();
    const sent = await sending;
    ensure(status.code === 0 && statusEnd - statusStart < 1000 && status.stdout.includes("gtasks"), `the status during the send: ${statusEnd - statusStart} ms`);
    ensure(sent.code === 0 && sent.stderr === "" && existsSync(stored(S3)) && statSync(stored(S3)).size === size && readFileSync(stored(S3)).equals(readFileSync(record(S3))), `the 50 MB send: ${sent.code} ${sent.stderr}`);
    note(`The Stop hook is async (Claude Code does not wait for it). A ${(size / 1024 / 1024).toFixed(1)} MB record took ${sent.ms} ms to send. During the send, the status answered in ${statusEnd - statusStart} ms${sentAt > statusEnd ? ", before the send ended" : ""}. The server holds the same ${size} bytes.`);
  });

  await check(13, async note => {
    hooksReady();
    ensure(isDeepStrictEqual(connected.permissions, original.permissions), "the permissions changed");
    // SessionStart and Stop also have the hook of the handbook copy, a group of its own at the end
    // (npm run e2e:copy).
    const copyHook = (event: string) => owned(connected, event).filter((handler: any) => handler.command.includes("gcontext-handbook"));
    for (const event of ["SessionStart", "Stop"]) ensure(copyHook(event).length === 1 && copyHook(event)[0].async === true, `the copy hook of ${event}`);
    ensure(owned(connected, "SessionStart").length === 2 && connected.hooks.SessionStart.some((group: any) => group.hooks.some((handler: any) => handler.command === "echo keep-start")), "the start hooks");
    ensure(connected.hooks.PostToolUse.some((group: any) => group.matcher === "Bash" && group.hooks[0].command === "echo keep-bash"), "the Bash hook of the user");
    const reads = owned(connected, "PostToolUse");
    ensure(reads.length === 1 && reads[0].matcher === "mcp__gcontext__read", `the read hook: ${JSON.stringify(reads)}`);
    for (const event of ["UserPromptSubmit", "SessionEnd"]) ensure(owned(connected, event).length === 1, `one ${event} hook`);
    ensure(owned(connected, "Stop").length === 2, "the Stop hooks: the send, then the copy");
    // PreCompact: the hook of the load, then the send with the ready mark compacted.
    const compacts = owned(connected, "PreCompact");
    ensure(compacts.length === 2 && !compacts[0].command.includes("/records/") && compacts[1].command.includes("/records/") && compacts[1].async === true, "the PreCompact hooks: the load, then the send");
    ensure(!connected.hooks.PreToolUse, "connect installs a guard");
    ensure(connected.statusLine?.type === "command" && connected.statusLine.command.includes("curl") && connected.statusLine.command.includes("echo previous"), `the status line: ${JSON.stringify(connected.statusLine)}`);
    const state = json(join(macData, name, "load/connect.json"));
    ensure(isDeepStrictEqual(state.previousStatusLine, original.statusLine), `the prior status line is not saved: ${JSON.stringify(state)}`);
    const adds = calls().filter(call => call.args[0] === "mcp" && call.args[1] === "add");
    ensure(adds.length >= 1 && adds.every(call => call.cwd === project) && adds.at(-1)!.args.join(" ") === `mcp add --scope local --transport http gcontext ${base}/mcp/${name}/${agent}`, `the MCP setup: ${JSON.stringify(adds)}`);
    ensure(/no change|unchanged/i.test(connectAgain), `the second connect: ${connectAgain}`);
    const offRun = cli(macEnv, project, "load", name, "--off");
    ensure(offRun.code === 0, `gcontext load ${name} --off: ${offRun.stdout}${offRun.stderr}`);
    const back = json(settingsFile);
    ensure(isDeepStrictEqual(back, original), `the settings after --off: ${JSON.stringify(back)}`);
    const removes = calls().filter(call => call.args.join(" ") === "mcp remove --scope local gcontext");
    ensure(removes.length === 1 && removes[0]!.cwd === project, `the MCP removal: ${JSON.stringify(calls())}`);
    ensure(json(join(macData, name, "load/connect.json")).enabled === false, "the connect state is still on");
    note(`gcontext connect printed:\n${connectOutput.trimEnd()}`);
    note(`A second connect printed: ${connectAgain.trim().split("\n")[0]}`);
    note(`gcontext load ${name} --off printed: ${offRun.stdout.trim()}`);
    note(`The fake claude command got: ${calls().map(call => `claude ${call.args.join(" ")}`).join("; ")}.`);
    note(`The project settings after --off are the same as before connect: ${JSON.stringify(back)}`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  await stop(server);
  for (const child of children) child.kill("SIGKILL");
}

for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: "did not run" });
write(join(run, "commands.json"), JSON.stringify(log, null, 2));
const passed = [...results.values()].filter(result => result.ok).length;
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${result.error}` : ""}`,
  ...result.notes.map(text => text.split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifactFile = join(repo, "tests/e2e/artifacts/server-slice.md");
// The output of the run before the build stays in the artifact, under its own heading.
const before = read(artifactFile).match(/## Before [\s\S]*?(?=\n## Latest run|$)/)?.[0]?.trimEnd();
const artifact = [
  "# Server first slice proof",
  "",
  "Repeat: `npm run e2e:server` (`tsx tests/e2e/server-slice.ts`). Exit 0 only when every check passes.",
  "",
  "The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder, and `gcontext connect` and `gcontext load gtasks --off` in a temporary project. The hook commands that connect writes run through /bin/sh with fake hook input on stdin, only /usr/bin and /bin on PATH, and no gcontext variable. The MCP door is called over HTTP. A fake claude command records the MCP setup calls of connect and --off. The captures run through the viewer actions of the server with the stub runner. No model call. No network call outside 127.0.0.1.",
  "",
  "Check 14 of the plan (secrets) is a known fact, not a check: the record on the server holds what Claude Code wrote. The reader drops the secret files before any model call, as on the Mac.",
  "",
  ...(before ? [before, ""] : []),
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  ...(connected ? ["", "## The project settings that gcontext connect wrote", "", "The port and the folders are those of this run.", "", "```json", JSON.stringify(connected, null, 2), "```"] : []),
  "",
  `Run files: ${run}. commands.json holds each command, hook input, and answer.`,
  "",
].join("\n");
write(artifactFile, artifact);
console.log(artifact);
process.exitCode = passed === TOTAL ? 0 : 1;
