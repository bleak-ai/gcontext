// The proof of the Claude Code plugin, draft 3: one install line with
// --scope local in each project folder, and one Connect for each project. Draft 2 installed it for the whole machine. The plugin gcontext in clients/claude-code/plugin/ (its option server, its
// hooks, and its MCP server at /mcp/project), POST /hooks/where, the waiting list (GET /hooks/waiting, POST
// /hooks/ignore), Connect through the register, and the door by project.
//
// The ways it can fail, from the plan, written before the code. Each check below names the ways that it covers.
//  1. The hooks do not get CLAUDE_PLUGIN_OPTION_SERVER after --config. No proof without a real install: the live check
//     of the plan proves it. This proof checks that plugin.json declares the option server and that the hooks read
//     only CLAUDE_PLUGIN_OPTION_SERVER (check 12).
//  2. ${PWD} is not the project folder: Claude Code started in a subfolder (the longest match covers it), or started
//     from another folder with a path argument (not reachable without Claude Code: an open point).
//  3. ${user_config.server} does not expand in the MCP address. No proof without a real install: the live check of the
//     plan proves it. This proof checks the address and the header of .mcp.json, and the expanded address answers.
//  4. An unknown project prints the line at each prompt, not only at the start.
//  5. A project with the connect hooks gets a line or a second send from the plugin.
//  6. /hooks/where gives a project to the wrong handbook: a folder inside another connected folder, or two agents for
//     one folder.
//  7. The waiting list grows without end, or keeps a project after Connect.
//  8. Connect registers a project that is already connected to another handbook.
//  9. Ignore does not stop the line.
// 10. /mcp/project skips a check of /mcp/<name>/<agent> (exclude, a link out of the handbook, does).
// 11. The read of the plugin is not logged, or is logged twice (door and hook).
// 12. The send keeps the record under another project key than connect, so gtasks gets a second row of sessions after
//     a move.
// 13. The page checks the client by name for the waiting list. The card itself is rendered in npm run e2e:connection.
// 14. A request from a page of another site connects or ignores a project (the guard of the Origin, as for Remove).
// 15. The hook lines of the plugin and of connect drift apart.
// 16. A proof writes outside its temporary folders, or makes a model call.
// Kept from draft 1, and found while building:
// 17. A value (the project folder, the machine) breaks the JSON body of the where call, or runs as shell text.
// 18. With no server option, or a server that does not answer, the start blocks the session, or prints more than one
//     line.
// 19. Claude Code fills the ${...} forms of a plugin hook command itself, so a hook with ${...} breaks.
// 20. A start still registers the agent (draft 1), so the agent file or its log changes at each start.
// From the review of draft 2 (2026-11-13):
// 21. Each prompt, read, and compaction hook asks the server, so a server that accepts and never answers (an ssh tunnel
//     with the server away) makes every prompt of every project of the user wait.
// 22. The door by project lists the three tools in a project with no agent, so Claude sees gcontext tools that only
//     fail in every project that is not connected.
// From draft 3 (2026-11-14, the plugin in each project, never for the whole machine):
// 23. The command of step 1 on the card has no --scope local, so the plugin goes on for every folder of the user.
// 24. A text of the card, the plugin, the README, or the guides still says "one time on each machine" or "all
//     projects on this machine".
// 25. Step 1 shows "Done" for a project only because another project of the same machine called the server.
// From the viewer review, batch B (item 4):
// 26. Step 2 shows a done mark before a Connect, or offers a folder that asked the server before the page opened with
//     the brightest button: one click links the wrong project. The note promises "this project only" and hides the user
//     settings. The card has no line for the way with no plugin.
// 27. gcontext connect on a machine with no claude command registers the agent first, then fails: the card looks
//     connected.
// From the switches Read and Write of a card:
// 28. With Read off, the start prints "the handbook is not loaded" at each start, a hook gets an error, the status line
//     or the copy hook gets an error, the server logs a start or a read, or the door fails to start (initialize,
//     tools/list) so Claude Code shows a failed server.
// 29. With Read off, a tool of the door gives a file, or a write tool of Change files changes a file.
// 30. With Write off, the server keeps a record or a ready mark; does "none" does not round trip; the agent leaves.
//
// The real CLI starts gcontext serve on a free port of 127.0.0.1 with a temporary data folder and two test handbooks.
// The hook commands of hooks/hooks.json run through /bin/sh, as Claude Code runs them, with CLAUDE_PLUGIN_OPTION_SERVER,
// CLAUDE_PROJECT_DIR, fake hook input on stdin, and only /usr/bin and /bin on PATH. The page calls (Connect, Ignore) are
// plain HTTP requests with the Origin of the page. The MCP door is called over HTTP at the address of .mcp.json with
// its ${...} filled as Claude Code fills them. No Claude Code, no model call, and no network call outside 127.0.0.1.
//
//   npm run e2e:plugin   writes tests/e2e/artifacts/plugin.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer as httpServer, request as httpRequest, type Server } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";
import { COPY, COPY_EVENTS, EVENT, pluginHooks, SEND, SENDS, START } from "../../clients/claude-code/cli.js";
import { PLUGIN_READ_TOOL } from "../../src/gateway/server/read-answer.js";
import { claudeLoad } from "../../src/readers/claude-code/load/index.js";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-plugin-")));
const data = join(run, "data"), macData = join(run, "mac-data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const name = "gtasks", other = "gymsite";
const pluginFolder = join(repo, "clients/claude-code/plugin");
// The projects on the machine of the agent. gtasks, a link to it (Claude Code may start through a link), a subfolder
// of it, a folder inside it that goes to another handbook, and a folder whose name starts as gtasks.
const projects = join(run, "mac/Documents/projects");
const project = join(projects, "gtasks"), projectLink = join(run, "mac/gtasks-link"), subfolder = join(project, "src/cli");
const inner = join(project, "site"), lookalike = join(projects, "gtasks-old"), unknown = join(projects, "notes");
const keyOf = (folder: string) => folder.replace(/[^a-zA-Z0-9]/g, "-");
const records = join(data, name, "records/projects");
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111";
const machine = (spawnSync("/bin/hostname", ["-s"], { encoding: "utf8" }).stdout ?? "").replace(/[^A-Za-z0-9._-]/g, "");
const log: object[] = [];

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const files = (folder: string) => existsSync(folder) ? readdirSync(folder).sort() : [];
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

for (const folder of [data, macData, home, tmp, bin, subfolder, inner, lookalike, unknown]) mkdirSync(folder, { recursive: true });
symlinkSync(project, projectLink);

// The real folders of the developer: the proof must not touch them.
const stamp = (folder: string) => existsSync(folder) ? `${statSync(folder).mtimeMs} ${readdirSync(folder).sort().join(",")}` : "absent";
const realFolders = [join(homedir(), ".gcontext"), join(homedir(), "gcontext-handbooks"), join(homedir(), ".claude/plugins")];
const realBefore = realFolders.map(stamp);

// Two test handbooks on the server. gtasks excludes private/ and has a link out of the handbook.
const rules = "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- run-number: A count from one run.\n";
for (const book of [name, other]) {
  const folder = join(run, "handbooks", book);
  write(join(folder, "index.md"), `# ${book}\n\nThe handbook of ${book}.\n\n- product/: what the command does.\n`);
  write(join(folder, "product/index.md"), "# Product\n\nThe command keeps tasks in one JSON file.\n");
  write(join(data, book, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "claude-code", project: `/Users/other/${book}` }, since: "2026-01-01T00:00:00.000Z",
    ...(book === name && { exclude: ["private"] }) }, null, 2));
  write(join(data, book, "rules.md"), rules);
}
write(join(run, "handbooks", name, "private/secret.md"), "# Secret\n");
write(join(run, "outside.md"), "# Outside\n");
symlinkSync(join(run, "outside.md"), join(run, "handbooks", name, "out.md"));

// The record that Claude Code writes on the machine of the agent.
const transcript = join(run, "mac/claude-config/projects", keyOf(project), `${S1}.jsonl`);
const line = (uuid: string, type: "user" | "assistant", text: string, at: string) => `${JSON.stringify({ uuid, sessionId: S1, type, cwd: project, timestamp: at,
  gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] } })}\n`;
const record = line("m1", "user", "Add a due date to the gtask list command.", "2026-11-13T10:00:00.000Z") + line("m2", "assistant", "I add a due field.", "2026-11-13T10:05:00.000Z");
write(transcript, record);

// A fake claude command: it records each call. gcontext connect calls claude mcp add; nothing may call -p.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const claudeArgs = () => read(claudeCalls).split("\n").filter(Boolean).map(row => JSON.parse(row) as string[]);

// The environments. No gcontext or Claude variable of this shell reaches a child. The model runner is the stub with no
// answers: a model call would fail, never reach a model.
const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const serverEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: join(run, "handbooks-new"), NO_COLOR: "1",
  CLAUDE_CONFIG_DIR: join(run, "server-claude"), GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-answers") };
const macEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: macData, CLAUDE_CONFIG_DIR: join(run, "mac/claude-config"), NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };

// The hooks of the plugin, as Claude Code reads them.
const hooksFile = json(join(pluginFolder, "hooks/hooks.json"));
const handlerOf = (event: string): any => hooksFile.hooks?.[event]?.[0]?.hooks?.[0];
const commandOf = (event: string): string => handlerOf(event)?.command ?? "";
const EVENTS = ["SessionStart", "UserPromptSubmit", "PostToolUse", "PreCompact", "Stop", "SessionEnd"];

// One hook command as Claude Code runs it: /bin/sh -c <command>, with the hook input on stdin, in the folder where
// Claude Code started, with the option of the plugin and the project folder of Claude Code. Only the system folders
// are on PATH: sh, curl, jq, grep, sed, tr, and hostname of macOS.
type Ran = { code: number | null; stdout: string; stderr: string; ms: number };
function hook(event: string, input: object, server: string | undefined, cwd = project, projectDir = cwd): Promise<Ran> {
  const env: NodeJS.ProcessEnv = { HOME: home, TMPDIR: tmp, PATH: "/usr/bin:/bin", CLAUDE_PROJECT_DIR: projectDir };
  if (server !== undefined) env.CLAUDE_PLUGIN_OPTION_SERVER = server;
  return new Promise(done => {
    const started = Date.now();
    const child = spawn("/bin/sh", ["-c", commandOf(event)], { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", part => { stdout += part; });
    child.stderr.on("data", part => { stderr += part; });
    const killer = setTimeout(() => child.kill("SIGKILL"), 70000);
    child.on("close", code => {
      clearTimeout(killer);
      const result = { code, stdout, stderr, ms: Date.now() - started };
      log.push({ hook: event, cwd, projectDir, server, input, ...result });
      done(result);
    });
    child.stdin.on("error", () => { /* the command does not read its input */ });
    child.stdin.end(JSON.stringify(input));
  });
}
const hookInput = (event: string, cwd = project, extra: object = {}) => ({ session_id: S1, transcript_path: transcript, cwd, permission_mode: "default", hook_event_name: event,
  ...(event === "PostToolUse" && { tool_name: PLUGIN_READ_TOOL, tool_input: { path: "index.md" }, tool_response: [{ type: "text", text: "index.md: lines 1-5 of 5\n\n# gtasks" }] }),
  ...(event === "SessionStart" && { source: "startup" }), ...extra });
// Every hook of the plugin in one folder, the start first. quiet: the five hooks after the start.
async function allHooks(server: string | undefined, cwd: string, projectDir = cwd): Promise<{ start: Ran; quiet: Array<[string, Ran]> }> {
  const start = await hook("SessionStart", hookInput("SessionStart", cwd), server, cwd, projectDir);
  const quiet: Array<[string, Ran]> = [];
  for (const event of EVENTS.slice(1)) quiet.push([event, await hook(event, hookInput(event, cwd), server, cwd, projectDir)]);
  return { start, quiet };
}
const lines = (text: string) => text.split("\n").filter(Boolean);
const systemMessage = (ran: Ran) => { const out = lines(ran.stdout); try { return out.length === 1 ? JSON.parse(out[0]!).systemMessage as string | undefined : undefined; } catch { return undefined; } };
const silent = (ran: Ran) => ran.code === 0 && !ran.stdout && !ran.stderr;

function cli(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 120000 });
  log.push({ command: ["gcontext", ...args], cwd, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// An HTTP request with exact headers (the Origin of a page). agent: false, so no connection is kept.
type Reply = { status: number; body: string; json: any };
function http(url: string, method: string, body?: string, headers: Record<string, string> = {}): Promise<Reply> {
  const at = new URL(url);
  return new Promise((done, fail) => {
    const req = httpRequest({ host: at.hostname, port: at.port, path: `${at.pathname}${at.search}`, method, agent: false,
      headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", part => chunks.push(part));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let value: any = null;
        try { value = JSON.parse(text); } catch { value = null; }
        log.push({ request: `${method} ${at.pathname}`, headers, body: body?.slice(0, 300), status: res.statusCode, answer: text.slice(0, 600) });
        done({ status: res.statusCode ?? 0, body: text, json: value });
      });
    });
    req.on("error", fail);
    req.setTimeout(60000, () => req.destroy(new Error(`${method} ${url} timed out`)));
    req.end(body);
  });
}

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
type Started = { child: ChildProcess; port: number; output: () => string };
async function startServe(): Promise<Started> {
  const free = await freePort();
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(free)], { cwd: run, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext serve ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await fetch(`http://127.0.0.1:${free}/`)).status === 200) return { child, port: free, output: () => output }; } catch { await sleep(100); }
  }
  throw new Error(`gcontext serve did not answer: ${output.slice(0, 600)}`);
}
async function stop(started: Started | undefined) {
  if (!started || started.child.exitCode !== null) return;
  const ended = new Promise(done => started.child.once("exit", done));
  started.child.kill("SIGTERM");
  await Promise.race([ended, sleep(15000)]);
}

// A listener in place of gcontext serve. count: it counts each request and answers 404. hang: it reads each request
// and never answers.
async function listener(mode: "count" | "hang"): Promise<{ server: Server; base: string; requests: string[] }> {
  const requests: string[] = [];
  const server = httpServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    req.resume();
    if (mode === "count") { res.statusCode = 404; res.end("{}"); }
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, requests };
}
const close = (server: Server) => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()); });

// The checks. Each one runs to its end or to its first failure.
type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "A project with no agent: the start hook prints one line, \"this project is not connected to a handbook\" with the server, and exit 0; the prompt, read, compaction, and send hooks print nothing; the project is on the waiting list with its real folder and the machine; no agent file is written (ways 4, 20)",
  2: "Connect is the register from the page: a request with the Origin of another site gets 403 and writes nothing; with the Origin of the page it writes the agent with the client claude-code, both, and the folder; the project leaves the waiting list; the next start answers the start text and writes nothing: the agent file keeps its bytes, its time, and its register count (ways 7, 14, 20)",
  3: "The reads: the read hook has the matcher mcp__plugin_gcontext_gcontext__read and logs one read; a read through the door by project is not logged again, and a list through it is logged once (way 11)",
  4: "The send: Stop and SessionEnd are async with timeout 60; the record is kept whole under the project key of connect, the key of the real folder, also when Claude Code starts through a link, and no other key (way 12)",
  5: "Where a folder goes: a subfolder of gtasks goes to gtasks; a folder inside gtasks that gymsite connected goes to gymsite, also its subfolders; gtasks-old, a folder whose name starts as gtasks, goes nowhere; Connect of gtasks to gymsite gets 409 and writes nothing, also through gcontext connect (ways 2, 6, 8)",
  6: "The door by project answers as /mcp/<name>/<agent>: a subfolder lists the files of gtasks; an exclude path, a hidden file, and a link out are refused; a list of an agent that only sends answers that reading is off; tools/list of gtasks has the three tools, and tools/list of a folder with no agent or of an empty header is empty; a direct tools/call there answers a tool error with the line of the plugin; GET gets 405; with no header, /mcp/project stays the door of a handbook named project (ways 2, 10, 22)",
  16: "The lag: with a server that accepts and never answers, the start ends within 3 seconds and writes \"none\" to the cache of the session; then the prompt, read, and compaction hooks end well under 1 second with no call. With no cache, a prompt hook asks once with 1 second and writes the cache; the next prompt makes no call. With no cache in a connected project, a read hook asks once, writes \"gtasks macbook-gtasks\", and the read is logged (way 21)",
  7: "The waiting list stays small: 55 new folders keep the newest 50, the oldest out first; an entry older than 30 days drops; a second call of a waiting folder within a minute does not write the file again (way 7)",
  8: "Ignore: a request with the Origin of another site gets 403 and changes nothing; from the page the folder leaves the list; then the start of that project prints nothing, the other hooks print nothing, and the folder does not come back on the list (ways 9, 14)",
  9: "A project with the hooks of gcontext connect gets nothing from the plugin: each of the six hooks prints nothing and makes no call; gcontext connect still refuses a project where the plugin is on (way 5)",
  10: "No server option: the start prints one line and exit 0, the other hooks print nothing, no call; a server that never answers: the start ends within 3 seconds with one line and exit 0; a closed port ends at once with one line (way 18)",
  11: "No drift: hooks.json is the output of pluginHooks of cli.ts (npm run plugin:hooks writes it), each hook runs the same script, START, EVENT, or SEND, as the hooks that gcontext connect writes, for the same events, and no command has a ${...} form (ways 15, 19)",
  12: "The plugin files: plugin.json declares the option server (a string, required), the hooks read only CLAUDE_PLUGIN_OPTION_SERVER of the plugin (and CLAUDE_PROJECT_DIR and TMPDIR), .mcp.json has the address ${user_config.server}/mcp/project and the header x-gcontext-project ${PWD}, and that address with the values filled answers tools/call list; the marketplace names the plugin folder; step 1 of the card is the install line with --marketplace, --scope local, and --config server=<server> (ways 1, 3)",
  13: "A project folder with a quote, a backslash, a space, and $(...) in its name goes on the waiting list as that exact path, and nothing of it runs (way 17)",
  14: "The page never checks the client by name: client-steps.tsx, connection-page.tsx, and agent-card.tsx name no client and no address of one; the list and ignore addresses come from the step of client.json; the core files of the door and the register name no client (way 13)",
  15: "The proof stays in its temporary folders and makes no model call (way 16)",
  17: "One project at a time: step 1 of the card, as the Connection view gives it, is the install line with --scope local, and each install line of the README and the guides has --scope local (way 23)",
  18: "No text says the plugin is for the whole machine: the card, plugin.json, the README, and the guides have no \"one time on each machine\", \"one time on the machine\", \"all projects on this machine\", \"all the projects of the user\", or \"for all projects\"; step 1 says the project folder and this project only (way 24)",
  19: "Step 1 is never done from another project: the card rendered with a waiting project of the same machine keeps step 1 with its number and its Copy, says no \"Done on\", and step 2 lists that project with Connect (way 25)",
  20: "No done mark before a Connect: with no folder, step 2 says \"Waiting for Claude Code in your project. Open a new conversation there.\"; a folder that asked after the page opened shows open, with its name field and Connect to <name>; a folder that asked before shows under one folded line \"1 other folder has the plugin\", with a quiet Connect and no name field; no step has a done mark; the note of step 1 names the user settings; the card has the line \"No plugin? Use gcontext connect\" (way 26)",
  22: "The switches Read and Write of the card: with Read off the agent file has does send; the start hook prints {} and no line, each other hook prints {} or nothing, the status line is empty, the copy hook answers off, and the server logs no start and no read; the door by project still answers initialize, with no instructions, and tools/list is empty, and a direct call of list, read, or the write tool answers that reading is off with no file and no change; the record send still works. With Write off too (does none), a record post and a ready mark get 403 and the server keeps nothing; gcontext list says paused; the agent stays. Both on again: the start text comes back (ways 28, 29, 30)",
  21: "gcontext connect with no claude command on PATH stops before the register: it says so, exits 1, and writes no agent file on the server, no settings, and no state (way 27)",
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

let serve: Started | undefined, base = "";
const page = () => ({ origin: base, "content-type": "application/json" });
const foreign = { origin: "https://evil.example", "content-type": "application/json" };
const agentFile = (book: string, id: string) => join(data, book, "agents", `${id}.json`);
const waitingFile = () => join(data, ".server/claude-code-waiting.json");
const waiting = async (): Promise<any[]> => (await http(`${base}/hooks/waiting`, "GET")).json?.waiting ?? [];
const connect = (book: string, id: string, folder: string, headers = page()) => http(`${base}/agents/${book}`, "POST", JSON.stringify({ id, label: id, client: "claude-code", does: "both", project: folder }), headers);
const where = (folder: string) => http(`${base}/hooks/where`, "POST", JSON.stringify({ project: folder, machine: "testbox" }), { "content-type": "application/json" });
// The calls that the server saw, from the Connection view: it holds the counts that wait for the log file.
async function seenNow(book: string, id: string): Promise<Record<string, number>> {
  const view = (await http(`${base}/workspace/connection`, "POST", JSON.stringify({ instance: book }), { "content-type": "application/json" })).json;
  const block = view?.blocks?.find((item: any) => item.key === `agent:${id}`);
  return Object.fromEntries((block?.calls ?? []).map((item: any) => [item.kind, item.seen?.count ?? 0]));
}
let mcpId = 0;
const MCP_HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" };
async function door(folder: string | undefined, tool: string, args: object, path = "/mcp/project"): Promise<{ status: number; text: string; error: boolean; body: string }> {
  const reply = await http(`${base}${path}`, "POST", JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "tools/call", params: { name: tool, arguments: args } }),
    { ...MCP_HEADERS, ...(folder !== undefined && { "x-gcontext-project": folder }) });
  const raw = reply.body.trim().startsWith("{") ? reply.body : reply.body.split("\n").find(row => row.startsWith("data:"))?.slice(5) ?? "null";
  let value: any = null;
  try { value = JSON.parse(raw); } catch { value = null; }
  return { status: reply.status, text: (value?.result?.content ?? []).map((part: any) => part.text ?? "").join("\n"), error: value?.result?.isError === true || !!value?.error, body: reply.body };
}
// The texts that tell a person how to add the plugin: the card, the README of the client, the manual, and the guides of the docs.
// A file is read when it is in the repo.
const INSTALL_TEXTS = (): (readonly [string, string])[] => ["clients/claude-code/client.json", "clients/claude-code/README.md", "manual/advanced/server.md", "manual/advanced/setup.md", "docs/agents/claude-code/plugin/install.md", "docs/handbook/start/viewer.md"]
  .filter(file => existsSync(join(repo, file))).map(file => [file, read(join(repo, file))] as const);
const READ_OFF = "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab.";
const NOT_CONNECTED = (server: string) => `gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: ${server}`;

try {
  serve = await startServe();
  base = `http://127.0.0.1:${serve.port}`;

  await check(1, async note => {
    const { start, quiet } = await allHooks(base, projectLink, projectLink);
    ensure(start.code === 0 && systemMessage(start) === NOT_CONNECTED(base) && !start.stderr, `the start: ${start.code} ${start.stdout} ${start.stderr}`);
    for (const [event, ran] of quiet) ensure(silent(ran), `the ${event} hook: ${ran.code} ${ran.stdout} ${ran.stderr}`);
    const again = await hook("UserPromptSubmit", hookInput("UserPromptSubmit", projectLink), base, projectLink);
    ensure(silent(again), `a second prompt printed: ${again.stdout}`);
    const list = await waiting();
    ensure(list.length === 1 && list[0].project === project && list[0].machine === machine && list[0].first && list[0].last, `the waiting list: ${JSON.stringify(list)}`);
    ensure(!existsSync(join(data, name, "agents")) && !existsSync(join(data, other, "agents")), "an agent file was written");
    note(`Claude Code starts through the link <run>/mac/gtasks-link. The start printed ${start.stdout.trim().replaceAll(String(serve!.port), "<port>")} in ${start.ms} ms. The five other hooks and a second prompt printed nothing.`);
    note(`The waiting list: ${JSON.stringify(list.map(item => ({ ...item, project: item.project.replace(run, "<run>"), machine: item.machine === machine ? "<hostname -s>" : item.machine, first: "<time>", last: "<time>" })))}. No agent file.`);
  });

  const agent = "macbook-gtasks";
  await check(2, async note => {
    const refused = await connect(name, agent, project, foreign);
    ensure(refused.status === 403 && !existsSync(agentFile(name, agent)), `Connect from another site: ${refused.status} ${refused.body}`);
    const made = await connect(name, agent, project);
    ensure(made.status === 200, `Connect: ${made.status} ${made.body}`);
    const file = json(agentFile(name, agent));
    ensure(isDeepStrictEqual(file, { schema: 2, id: agent, label: agent, client: "claude-code", does: "both",
      reader: { name: "claude-code", project, records: join(data, name, "records") }, load: "index-at-start", add: "whole-session" }), `the agent file: ${JSON.stringify(file)}`);
    const list = await waiting();
    ensure(list.length === 0, `the waiting list after Connect: ${JSON.stringify(list)}`);
    await sleep(5600);
    const before = { bytes: read(agentFile(name, agent)), time: statSync(agentFile(name, agent)).mtimeMs, register: (await seenNow(name, agent)).register };
    // Claude Code starts through the link; the cwd of its hook input is the physical folder, as for gcontext connect.
    const started = await hook("SessionStart", hookInput("SessionStart", project), base, projectLink);
    const text = JSON.parse(started.stdout || "{}").hookSpecificOutput?.additionalContext ?? "";
    ensure(started.code === 0 && /This project has the gcontext handbook gtasks/.test(text), `the start after Connect: ${started.stdout.slice(0, 300)}`);
    const after = { bytes: read(agentFile(name, agent)), time: statSync(agentFile(name, agent)).mtimeMs, register: (await seenNow(name, agent)).register };
    ensure(isDeepStrictEqual(after, before), `the start changed the agent: ${JSON.stringify({ before: before.time, after: after.time, registers: [before.register, after.register] })}`);
    const seen = await seenNow(name, agent);
    ensure(seen.start === 1, `the start count: ${JSON.stringify(seen)}`);
    note(`Connect with the Origin https://evil.example: ${refused.status} ${refused.body}`);
    note(`Connect with the Origin of the page: ${made.status}. The agent file: ${JSON.stringify(file).replaceAll(run, "<run>")}. The waiting list is empty.`);
    note(`The start after Connect answered the start text (${text.length} characters) in ${started.ms} ms. The agent file kept its bytes and its time, and the register count stayed ${after.register}. The Connection view counts: ${JSON.stringify(seen)}.`);
  });

  await check(3, async note => {
    ensure(hooksFile.hooks.PostToolUse?.[0]?.matcher === PLUGIN_READ_TOOL && PLUGIN_READ_TOOL === "mcp__plugin_gcontext_gcontext__read", `the matcher: ${hooksFile.hooks.PostToolUse?.[0]?.matcher}`);
    const before = await seenNow(name, agent);
    const viaDoor = await door(project, "read", { path: "index.md" });
    ensure(viaDoor.status === 200 && !viaDoor.error && viaDoor.text.startsWith("index.md: lines 1-"), `the read through the door: ${viaDoor.status} ${viaDoor.body.slice(0, 200)}`);
    const readHook = await hook("PostToolUse", hookInput("PostToolUse"), base);
    ensure(readHook.code === 0 && !readHook.stderr, `the read hook: ${readHook.code} ${readHook.stderr}`);
    const afterRead = await seenNow(name, agent);
    const listed = await door(project, "list", {});
    const afterList = await seenNow(name, agent);
    ensure(afterRead.read === (before.read ?? 0) + 1 && afterList.read === afterRead.read + 1 && afterList.start === before.start, `the counts: ${JSON.stringify({ before, afterRead, afterList })}`);
    ensure(listed.status === 200 && listed.text.includes("product/"), `the list: ${listed.body.slice(0, 200)}`);
    note(`The matcher is ${PLUGIN_READ_TOOL}. The read count: ${before.read ?? 0}, then ${afterRead.read} after a read through the door by project and its read hook, then ${afterList.read} after a list through the door.`);
  });

  await check(4, async note => {
    for (const event of ["Stop", "SessionEnd"]) {
      const handler = handlerOf(event);
      ensure(handler?.async === true && handler?.timeout === 60, `${event}: ${JSON.stringify(handler)}`);
    }
    const before = (await seenNow(name, agent)).send ?? 0;
    const stopped = await hook("Stop", hookInput("Stop", project, { stop_hook_active: false }), base, projectLink);
    ensure(silent(stopped), `the Stop hook: ${stopped.code} ${stopped.stdout} ${stopped.stderr}`);
    const kept = join(records, keyOf(project), `${S1}.jsonl`);
    ensure(read(kept) === record, `the record under ${keyOf(project)}: ${read(kept).length} bytes`);
    ensure(isDeepStrictEqual(files(records), [keyOf(project)]), `the project keys: ${files(records).join(", ")}`);
    const ended = await hook("SessionEnd", hookInput("SessionEnd", subfolder, { reason: "exit" }), base, subfolder);
    ensure(silent(ended) && read(kept) === record && isDeepStrictEqual(files(records), [keyOf(project)]), `the SessionEnd hook in a subfolder: ${ended.code} ${files(records).join(", ")}`);
    const after = (await seenNow(name, agent)).send ?? 0;
    ensure(after === before + 2, `the send count: ${before}, then ${after}`);
    note(`Stop and SessionEnd: async, timeout 60. Stop through the link took ${stopped.ms} ms (it waits 2 seconds). SessionEnd from the subfolder src/cli sent too. The record is records/projects/${keyOf(project).replaceAll(keyOf(run), "<run>")}/${S1}.jsonl with its ${record.length} bytes: the key of the real folder, as gcontext connect keys it, and the only key.`);
  });

  await check(5, async note => {
    const made = await connect(other, "macbook-site", inner);
    ensure(made.status === 200, `Connect of site to gymsite: ${made.status} ${made.body}`);
    const rows: string[] = [];
    for (const [folder, want] of [[project, name], [subfolder, name], [inner, other], [join(inner, "pages"), other], [lookalike, undefined], [`${project}/`, name]] as const) {
      const reply = await where(folder);
      rows.push(`${folder.replace(run, "<run>")}: ${reply.status} ${reply.body}`);
      ensure(want ? reply.status === 200 && reply.json?.name === want : reply.status === 404, `where ${folder}: ${reply.status} ${reply.body}`);
    }
    const started = await hook("SessionStart", hookInput("SessionStart", inner), base, inner);
    ensure(/This project has the gcontext handbook gymsite/.test(JSON.parse(started.stdout || "{}").hookSpecificOutput?.additionalContext ?? ""), `the start in site: ${started.stdout.slice(0, 200)}`);
    const agentsBefore = files(join(data, other, "agents"));
    const twice = await connect(other, "second-gtasks", project);
    ensure(twice.status === 409 && /connected to the handbook gtasks already/.test(twice.json?.error ?? "") && isDeepStrictEqual(files(join(data, other, "agents")), agentsBefore), `Connect of gtasks to gymsite: ${twice.status} ${twice.body}`);
    const viaCli = cli(macEnv, project, "connect", base, other, "--agent", "cli-gtasks");
    ensure(viaCli.code !== 0 && /connected to the handbook gtasks already/.test(viaCli.stderr + viaCli.stdout) && isDeepStrictEqual(files(join(data, other, "agents")), agentsBefore)
      && !existsSync(join(project, ".claude/settings.local.json")), `gcontext connect of gtasks to gymsite: ${viaCli.code} ${viaCli.stderr}`);
    note(`gymsite connected <run>/mac/Documents/projects/gtasks/site. POST /hooks/where:\n${rows.join("\n")}`);
    note(`The start in site answers the start text of gymsite. Connect of gtasks to gymsite: ${twice.status} ${twice.json?.error?.replaceAll(run, "<run>")}`);
    note(`gcontext connect of gtasks to gymsite: exit ${viaCli.code}, and no agent file, no settings file.`);
  });

  await check(6, async note => {
    const rows: string[] = [];
    const row = (what: string, reply: { status: number; text: string; error: boolean }) => rows.push(`${what}: ${reply.status}${reply.error ? " tool error" : ""} ${reply.text.split("\n")[0]!.replaceAll(String(serve!.port), "<port>")}`);
    const fromSub = await door(subfolder, "list", {});
    row("list from src/cli", fromSub);
    ensure(fromSub.status === 200 && !fromSub.error && fromSub.text.includes("product/") && !fromSub.text.includes("private"), `the list from a subfolder: ${fromSub.body.slice(0, 300)}`);
    for (const path of ["private/secret.md", ".hidden.md", "out.md", "../outside.md"]) {
      const reply = await door(project, "read", { path });
      row(`read ${path}`, reply);
      ensure(reply.error, `the read of ${path} passed: ${reply.body.slice(0, 200)}`);
    }
    write(agentFile(other, "sender"), `${JSON.stringify({ schema: 2, id: "sender", label: "sender", client: "claude-code", does: "send",
      reader: { name: "claude-code", project: join(projects, "sender"), records: join(data, other, "records") }, load: "index-at-start", add: "whole-session" }, null, 2)}\n`);
    const sendOnly = await door(join(projects, "sender"), "list", {});
    rows.push(`list from a project of an agent that only sends: ${sendOnly.status} ${sendOnly.body.slice(0, 160)}`);
    // Since the switches Read and Write: the door starts for an agent with Read off, and each tool answers that reading is off.
    ensure(sendOnly.status === 200 && sendOnly.error && sendOnly.text === READ_OFF, `an agent that only sends: ${sendOnly.status} ${sendOnly.body.slice(0, 200)}`);
    const toolNames = async (folder: string) => {
      const reply = await http(`${base}/mcp/project`, "POST", JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "tools/list", params: {} }), { ...MCP_HEADERS, "x-gcontext-project": folder });
      const value = JSON.parse(reply.body.trim().startsWith("{") ? reply.body : reply.body.split("\n").find(item => item.startsWith("data:"))?.slice(5) ?? "null");
      return { status: reply.status, tools: Array.isArray(value?.result?.tools) ? value.result.tools.map((tool: any) => tool.name).sort() : undefined, body: reply.body };
    };
    const connectedTools = await toolNames(subfolder), unknownTools = await toolNames(unknown), emptyTools = await toolNames("");
    ensure(isDeepStrictEqual(connectedTools.tools, ["edit", "list", "move", "read", "remove", "search", "write"]), `tools/list of gtasks: ${connectedTools.body.slice(0, 200)}`);
    ensure(unknownTools.status === 200 && isDeepStrictEqual(unknownTools.tools, []), `tools/list of a folder with no agent: ${unknownTools.status} ${unknownTools.body.slice(0, 200)}`);
    ensure(emptyTools.status === 200 && isDeepStrictEqual(emptyTools.tools, []), `tools/list with an empty header: ${emptyTools.status} ${emptyTools.body.slice(0, 200)}`);
    rows.push(`tools/list from src/cli: ${connectedTools.tools!.join(", ")}; from a folder with no agent: [] ; with an empty header: []`);
    for (const tool of ["list", "read", "search"]) {
      const reply = await door(unknown, tool, tool === "read" ? { path: "index.md" } : tool === "search" ? { words: "task" } : {});
      row(`${tool} from a folder with no agent`, reply);
      ensure(reply.status === 200 && reply.error && reply.text === NOT_CONNECTED(base), `${tool} with no agent: ${reply.body.slice(0, 300)}`);
    }
    const get = await http(`${base}/mcp/project`, "GET", undefined, { "x-gcontext-project": project, accept: "text/event-stream" });
    rows.push(`GET: ${get.status}`);
    ensure(get.status === 405, `GET: ${get.status}`);
    const noHeader = await door(undefined, "list", {});
    rows.push(`no header: ${noHeader.status} ${noHeader.body.slice(0, 120)}`);
    ensure(noHeader.status === 404 && /No handbook project/.test(noHeader.body), `no header: ${noHeader.status} ${noHeader.body.slice(0, 200)}`);
    note(`POST /mcp/project with the header x-gcontext-project:\n${rows.join("\n").replaceAll(run, "<run>")}`);
  });

  await check(7, async note => {
    const many = Array.from({ length: 55 }, (_, i) => join(projects, `many-${String(i).padStart(2, "0")}`));
    for (const folder of many) {
      const reply = await where(folder);
      ensure(reply.status === 404 && !reply.json?.ignored, `where ${folder}: ${reply.status}`);
    }
    const list = await waiting();
    ensure(list.length === 50 && list[0].project === many[54] && list.at(-1).project === many[5] && !list.some(item => item.project === lookalike || item.project === many[4]), `the list of 55: ${list.length} ${list[0]?.project} ${list.at(-1)?.project}`);
    const state = json(waitingFile());
    const old = new Date(Date.now() - 31 * 24 * 3600 * 1000).toISOString();
    state.waiting[0] = { ...state.waiting[0], first: old, last: old };
    write(waitingFile(), JSON.stringify(state));
    const after = await waiting();
    ensure(after.length === 49 && !after.some(item => item.project === many[54]), `an entry of 31 days: ${after.length}`);
    const time = statSync(waitingFile()).mtimeMs;
    await sleep(20);
    await where(many[53]!);
    ensure(statSync(waitingFile()).mtimeMs === time, "a second call within a minute wrote the file");
    note(`55 new folders: the list keeps 50, from many-54 to many-05; many-00 to many-04 and the older gtasks-old of check 5 went out. An entry 31 days old drops: 49 left. A second call of many-53 at once did not write the file.`);
  });

  await check(8, async note => {
    const folder = join(projects, "scratch");
    mkdirSync(folder, { recursive: true });
    const first = await hook("SessionStart", hookInput("SessionStart", folder), base, folder);
    ensure(systemMessage(first) === NOT_CONNECTED(base), `the start before Ignore: ${first.stdout}`);
    const stateBefore = read(waitingFile());
    const refused = await http(`${base}/hooks/ignore`, "POST", JSON.stringify({ project: folder }), foreign);
    ensure(refused.status === 403 && read(waitingFile()) === stateBefore, `Ignore from another site: ${refused.status} ${refused.body}`);
    const ignored = await http(`${base}/hooks/ignore`, "POST", JSON.stringify({ project: folder }), page());
    ensure(ignored.status === 200 && !(await waiting()).some(item => item.project === folder), `Ignore: ${ignored.status} ${ignored.body}`);
    const { start, quiet } = await allHooks(base, folder);
    ensure(silent(start), `the start after Ignore: ${start.code} ${start.stdout} ${start.stderr}`);
    for (const [event, ran] of quiet) ensure(silent(ran), `the ${event} hook after Ignore: ${ran.stdout}`);
    ensure(!(await waiting()).some(item => item.project === folder), "the folder came back on the list");
    const reply = await where(folder);
    ensure(reply.status === 404 && reply.json?.ignored === true, `where of an ignored folder: ${reply.status} ${reply.body}`);
    note(`Ignore from https://evil.example: ${refused.status} ${refused.body}. From the page: ${ignored.status} ${ignored.body.replaceAll(run, "<run>")}.`);
    note(`After Ignore, the six hooks printed nothing; POST /hooks/where answers ${reply.status} ${reply.body}; the folder is not on the list.`);
  });

  await check(9, async note => {
    const counter = await listener("count");
    const both = join(projects, "connected");
    const connectHooks = { hooks: { SessionStart: [{ hooks: [{ type: "command", command: `sh -c '...' gcontext ${base}/hooks/${name}/macbook example-host ${name}`, timeout: 10 }] }],
      Stop: [{ hooks: [{ type: "command", command: `sh -c '...' gcontext ${base}/records/${name}/macbook`, async: true, timeout: 60 }] }] } };
    write(join(both, ".claude/settings.local.json"), `${JSON.stringify(connectHooks, null, 2)}\n`);
    try {
      const { start, quiet } = await allHooks(counter.base, both);
      ensure(silent(start), `the start: ${start.code} ${start.stdout} ${start.stderr}`);
      for (const [event, ran] of quiet) ensure(silent(ran), `the ${event} hook: ${ran.stdout} ${ran.stderr}`);
      const sub = await hook("SessionStart", hookInput("SessionStart", join(both)), counter.base, both, both);
      ensure(silent(sub) && counter.requests.length === 0, `the listener got: ${counter.requests.join(", ")}`);
      note(`A project whose .claude/settings.local.json has the hooks of gcontext connect: the six hooks of the plugin printed nothing, and the listener in place of the server got ${counter.requests.length} requests.`);
    } finally { await close(counter.server); }
    const pluginProject = join(projects, "plugin-on");
    const settings = `${JSON.stringify({ enabledPlugins: { "gcontext@gcontext": true } }, null, 2)}\n`;
    write(join(pluginProject, ".claude/settings.local.json"), settings);
    const callsBefore = claudeArgs().length, agentsBefore = files(join(data, name, "agents"));
    const refused = cli(macEnv, pluginProject, "connect", base, name, "--agent", "plugin-on");
    ensure(refused.code !== 0 && /The plugin gcontext@gcontext is on in this project/.test(refused.stderr + refused.stdout), `connect: ${refused.code} ${refused.stdout} ${refused.stderr}`);
    ensure(read(join(pluginProject, ".claude/settings.local.json")) === settings && claudeArgs().length === callsBefore && isDeepStrictEqual(files(join(data, name, "agents")), agentsBefore),
      "connect wrote something");
    note(`gcontext connect in a project with "enabledPlugins": {"gcontext@gcontext": true}: exit ${refused.code}, "${(refused.stderr || refused.stdout).trim().split("\n")[0]}". Nothing changed.`);
  });

  await check(10, async note => {
    const counter = await listener("count");
    try {
      for (const server of [undefined, ""]) {
        const { start, quiet } = await allHooks(server, project);
        ensure(start.code === 0 && /^gcontext: the plugin has no server address\./.test(systemMessage(start) ?? "") && !start.stderr && start.ms < 1000, `no server ${JSON.stringify(server)}: ${start.stdout}`);
        for (const [event, ran] of quiet) ensure(silent(ran) && ran.ms < 1000, `no server, the ${event} hook: ${ran.stdout}`);
      }
      ensure(counter.requests.length === 0, `the listener got: ${counter.requests.join(", ")}`);
    } finally { await close(counter.server); }
    const hang = await listener("hang");
    let slow: Ran = { code: null, stdout: "", stderr: "", ms: 0 };
    try {
      slow = await hook("SessionStart", hookInput("SessionStart"), hang.base);
      ensure(slow.code === 0 && /^gcontext: no handbook is loaded: the server 127\.0\.0\.1 did not answer the plugin \(HTTP 000\)\.$/.test(systemMessage(slow) ?? "") && slow.ms < 3000, `a server that never answers: ${slow.code} in ${slow.ms} ms: ${slow.stdout}`);
      ensure(hang.requests.length === 1 && hang.requests[0] === "POST /hooks/where", `the listener got: ${hang.requests.join(", ")}`);
    } finally { await close(hang.server); }
    const closed = await freePort();
    const refused = await hook("SessionStart", hookInput("SessionStart"), `http://127.0.0.1:${closed}`);
    ensure(refused.code === 0 && /did not answer the plugin/.test(systemMessage(refused) ?? "") && refused.ms < 2000, `a closed port: ${refused.code} in ${refused.ms} ms: ${refused.stdout}`);
    note(`No server option, and an empty one: the start printed one line, "the plugin has no server address. ...", the other hooks nothing; no request.`);
    note(`A server that never answers: ${slow.ms} ms, exit 0, ${slow.stdout.trim()}. It got only POST /hooks/where. A closed port: ${refused.ms} ms, one line.`);
  });

  await check(11, async note => {
    ensure(isDeepStrictEqual(hooksFile, pluginHooks(claudeLoad.events, PLUGIN_READ_TOOL)), "hooks.json is not the output of pluginHooks(claudeLoad.events, PLUGIN_READ_TOOL): run npm run plugin:hooks");
    const scriptOf = (command: string) => command.match(/sh -c '([^']*)' gcontext /)?.[1];
    for (const script of [START, EVENT, SEND, COPY]) ensure(!script.includes("'"), "a script has a single quote");
    const commands = Object.values(hooksFile.hooks).flatMap((groups: any) => groups.flatMap((group: any) => group.hooks.map((item: any) => item.command as string)));
    // Nine commands: the four hooks of the load, the three sends (Stop, SessionEnd, and PreCompact, the ready marks of
    // automatic capture), and the two handbook copy hooks
    // (SessionStart and Stop; npm run e2e:copy proves them).
    ensure(commands.length === 9, `${commands.length} hook commands, not 9`);
    ensure(commands.every(command => !command.includes("${")), "a hook command has a ${...} form");
    const connectProject = join(projects, "connect-compare");
    mkdirSync(connectProject, { recursive: true });
    const connected = cli(macEnv, connectProject, "connect", base, other, "--agent", "connectbox");
    ensure(connected.code === 0, `gcontext connect: ${connected.code} ${connected.stderr}`);
    const settings = json(join(connectProject, ".claude/settings.local.json"));
    const events = Object.keys(hooksFile.hooks).sort();
    ensure(isDeepStrictEqual(Object.keys(settings.hooks).sort(), events) && isDeepStrictEqual(events, [...claudeLoad.events, "Stop", "SessionEnd"].sort()), `the events: plugin ${events.join(", ")}, connect ${Object.keys(settings.hooks).join(", ")}`);
    const rows: string[] = [];
    // Each group of each event: the load group first, then the send group of a send event, then the copy group.
    const sendHook = (event: string) => SENDS.find(item => item.event === event)?.hook;
    const copies = (event: string) => (COPY_EVENTS as readonly string[]).includes(event);
    for (const event of events) {
      const groups = hooksFile.hooks[event] as any[];
      ensure(groups.length === settings.hooks[event].length && groups.length === (claudeLoad.events.includes(event as never) ? 1 : 0) + (sendHook(event) ? 1 : 0) + (copies(event) ? 1 : 0), `${event}: ${groups.length} groups in the plugin, ${settings.hooks[event].length} in connect`);
      groups.forEach((group, index) => {
        const ours = group.hooks[0], theirs = settings.hooks[event][index].hooks[0];
        const script = scriptOf(ours.command);
        ensure(script && script === scriptOf(theirs.command), `${event}: the plugin runs another script than connect`);
        const copy = copies(event) && index === groups.length - 1;
        const send = !!sendHook(event) && index === groups.length - 1 - (copies(event) ? 1 : 0);
        ensure(script === (copy ? COPY : event === "SessionStart" ? START : send ? SEND : EVENT), `${event}: the script is not the one of cli.ts`);
        if (send) ensure(ours.command.trim().endsWith(` ${sendHook(event)}`) && theirs.command.trim().endsWith(` '${sendHook(event)}'`), `${event}: the send does not name its hook ${sendHook(event)}`);
        ensure(ours.timeout === theirs.timeout && !!ours.async === !!theirs.async, `${event}: the timeout or async differ`);
        rows.push(`${event}: ${script === START ? "START" : script === SEND ? `SEND ${sendHook(event)}` : script === COPY ? "COPY" : "EVENT"}, timeout ${ours.timeout}${ours.async ? ", async" : ""}${group.matcher ? `, matcher ${group.matcher} (connect: ${settings.hooks[event][index].matcher})` : ""}`);
      });
    }
    note(`hooks.json is the output of pluginHooks, and no command has \${. The same script as the hooks that gcontext connect wrote:\n${rows.join("\n")}`);
  });

  await check(12, async note => {
    const manifest = json(join(pluginFolder, ".claude-plugin/plugin.json"));
    ensure(isDeepStrictEqual(Object.keys(manifest.userConfig ?? {}), ["server"]) && manifest.userConfig.server.type === "string" && manifest.userConfig.server.required === true
      && manifest.userConfig.server.title && manifest.userConfig.server.description, `userConfig: ${JSON.stringify(manifest.userConfig)}`);
    const commands = Object.values(hooksFile.hooks).flatMap((groups: any) => groups.flatMap((group: any) => group.hooks.map((item: any) => item.command as string)));
    const variables = new Set(commands.flatMap(command => [...command.matchAll(/\$([A-Z][A-Z0-9_]*)/g)].map(match => match[1]!)));
    ensure(isDeepStrictEqual([...variables].sort(), ["CLAUDE_PLUGIN_OPTION_SERVER", "CLAUDE_PROJECT_DIR", "TMPDIR"]), `the variables of the hooks: ${[...variables].join(", ")}`);
    const mcpFile = json(join(pluginFolder, ".mcp.json"));
    const server = mcpFile.mcpServers?.gcontext;
    ensure(server?.type === "http" && server.url === "${user_config.server}/mcp/project" && isDeepStrictEqual(server.headers, { "x-gcontext-project": "${PWD}" }), `.mcp.json: ${JSON.stringify(mcpFile)}`);
    const filled = (text: string) => text.replace("${user_config.server}", base).replace("${PWD}", subfolder);
    const url = filled(server.url);
    const reply = await http(url, "POST", JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "tools/call", params: { name: "list", arguments: {} } }),
      { ...MCP_HEADERS, "x-gcontext-project": filled(server.headers["x-gcontext-project"]) });
    ensure(reply.status === 200 && reply.body.includes("index.md") && reply.body.includes("product/"), `the filled address: ${reply.status} ${reply.body.slice(0, 200)}`);
    const market = json(join(repo, ".claude-plugin/marketplace.json"));
    ensure(market.name === "gcontext" && market.plugins?.length === 1 && market.plugins[0].name === "gcontext" && market.plugins[0].source === "./clients/claude-code/plugin" && manifest.name === "gcontext", `marketplace.json: ${JSON.stringify(market)}`);
    const steps = json(join(repo, "clients/claude-code/client.json")).steps;
    ensure(steps.length === 2 && steps[0].command === "claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>", `the steps: ${JSON.stringify(steps)}`);
    const pluginFiles = readdirSync(pluginFolder, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(pluginFolder.length + 1)).sort();
    ensure(!pluginFiles.some(file => file.endsWith(".sh")), `a shell script in the plugin: ${pluginFiles.join(", ")}`);
    note(`userConfig: ${JSON.stringify(manifest.userConfig)}. The hooks read the variables ${[...variables].sort().join(" and ")}.`);
    note(`.mcp.json: ${JSON.stringify(server)}. Filled as Claude Code fills it (the server, and \${PWD} the folder src/cli): tools/call list answered ${reply.status}. The marketplace gcontext: the plugin gcontext in ./clients/claude-code/plugin, version ${manifest.version}, files ${pluginFiles.join(", ")}.`);
    note(`Step 1 of the card: ${steps[0].command}`);
  });

  await check(13, async note => {
    const odd = join(projects, "it's \"odd\" \\ $(touch PWNED) `touch PWNED2`");
    mkdirSync(odd, { recursive: true });
    const started = await hook("SessionStart", hookInput("SessionStart", odd), base, odd);
    ensure(systemMessage(started) === NOT_CONNECTED(base), `the start in the odd folder: ${started.code} ${started.stdout} ${started.stderr}`);
    ensure((await waiting()).some(item => item.project === odd), "the odd folder is not on the list as its exact path");
    const pwned = [odd, project, projects, run, tmp].filter(folder => existsSync(join(folder, "PWNED")) || existsSync(join(folder, "PWNED2")));
    ensure(!pwned.length, `a value ran as shell text: ${pwned.join(", ")}`);
    note(`The folder ${JSON.stringify(odd.replace(run, "<run>"))}: the start printed the line, the list has the exact path, and no PWNED file exists.`);
  });

  await check(14, async note => {
    const pageFiles = ["viewer/src/client-steps.tsx", "viewer/src/connection-page.tsx", "viewer/src/agent-card.tsx"];
    for (const file of pageFiles) {
      const text = read(join(repo, file)).replace(/^\s*\/\/.*$/gm, "");
      // claude-code-record is a session type (sessionType of a client file), not the name of a client.
      ensure(!/claude-code(?!-record)|Claude Code|\/hooks|chat-copy|curl/.test(text), `${file} names a client or one of its addresses`);
    }
    for (const file of ["src/gateway/agents/projects.ts", "src/gateway/server/routes.ts", "src/gateway/server/mcp.ts", "src/gateway/server/client-routes.ts"]) {
      const text = read(join(repo, file)).replace(/^\s*\/\/.*$/gm, "");
      ensure(!/["'`]claude-code["'`]|["'`]\/hooks/.test(text), `${file} names the client claude-code in its code`);
    }
    const step = json(join(repo, "clients/claude-code/client.json")).steps[1];
    ensure(step.list === "/hooks/waiting" && step.ignore === "/hooks/ignore", `the list step: ${JSON.stringify(step)}`);
    note(`${pageFiles.join(" and ")} name no client and no client address outside comments. The step "${step.title}" of clients/claude-code/client.json declares list ${step.list} and ignore ${step.ignore}. The rendered card is check 30 of npm run e2e:connection.`);
  });

  await check(16, async note => {
    const cache = (session: string) => join(tmp, `gcontext-plugin-${session}`);
    const session = (n: number) => `22222222-bbbb-4bbb-8bbb-00000000000${n}`;
    const hang = await listener("hang");
    try {
      const S = session(1);
      const started = await hook("SessionStart", hookInput("SessionStart", project, { session_id: S }), hang.base);
      ensure(started.code === 0 && /did not answer the plugin/.test(systemMessage(started) ?? "") && started.ms < 3000 && read(cache(S)) === "none\n", `the start: ${started.ms} ms ${started.stdout} cache ${JSON.stringify(read(cache(S)))}`);
      const times: string[] = [];
      for (const event of ["UserPromptSubmit", "PostToolUse", "PreCompact"]) {
        const ran = await hook(event, hookInput(event, project, { session_id: S }), hang.base);
        times.push(`${event} ${ran.ms} ms`);
        ensure(silent(ran) && ran.ms < 500, `the ${event} hook after the start: ${ran.ms} ms ${ran.stdout} ${ran.stderr}`);
      }
      ensure(hang.requests.length === 1, `the server got: ${hang.requests.join(", ")}`);
      const S2 = session(2);
      const first = await hook("UserPromptSubmit", hookInput("UserPromptSubmit", project, { session_id: S2 }), hang.base);
      const second = await hook("UserPromptSubmit", hookInput("UserPromptSubmit", project, { session_id: S2 }), hang.base);
      ensure(silent(first) && first.ms >= 900 && first.ms < 2000 && read(cache(S2)) === "none\n", `a prompt with no cache: ${first.ms} ms, cache ${JSON.stringify(read(cache(S2)))}`);
      ensure(silent(second) && second.ms < 500 && hang.requests.length === 2, `the next prompt: ${second.ms} ms, ${hang.requests.length} requests`);
      note(`A server that accepts and never answers. The start: ${started.ms} ms, one line, cache "none". After it: ${times.join(", ")}, and the server got only the one where call of the start.`);
      note(`A new session with no cache: the first prompt took ${first.ms} ms (one where call with 1 second) and wrote "none"; the next prompt took ${second.ms} ms with no call.`);
    } finally { await close(hang.server); }
    const S3 = session(3);
    const before = (await seenNow(name, "macbook-gtasks")).read ?? 0;
    const readHook = await hook("PostToolUse", hookInput("PostToolUse", project, { session_id: S3 }), base);
    const after = (await seenNow(name, "macbook-gtasks")).read ?? 0;
    ensure(readHook.code === 0 && read(cache(S3)) === "gtasks macbook-gtasks\n" && after === before + 1, `a read with no cache in gtasks: ${readHook.code} ${readHook.stderr} cache ${JSON.stringify(read(cache(S3)))} reads ${before} then ${after}`);
    note(`A read hook with no cache in gtasks: it asked once, wrote "gtasks macbook-gtasks" to the cache, and the read count went from ${before} to ${after}.`);
  });

  await check(17, async note => {
    const view = (await http(`${base}/workspace/connection`, "POST", JSON.stringify({ instance: name }), { "content-type": "application/json" })).json;
    const card = view?.clients?.find((client: any) => client.id === "claude-code");
    const install = card?.steps?.[0]?.command ?? "";
    ensure(install === "claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>", `step 1 of the card: ${JSON.stringify(card?.steps?.[0])}`);
    const lines = INSTALL_TEXTS().flatMap(([file, text]) => text.split("\n").filter(row => row.includes("claude plugin install")).map(row => [file, row.trim()] as const));
    ensure(lines.length >= 3, `the install lines: ${JSON.stringify(lines)}`);
    for (const [file, row] of lines) ensure(row.includes("--scope local"), `${file} has an install line with no --scope local: ${row}`);
    note(`Step 1 of the card in the Connection view: ${install}`);
    note(`The install lines of ${[...new Set(lines.map(([file]) => file))].join(", ")} all have --scope local (${lines.length} lines).`);
  });

  await check(18, async note => {
    const texts = [...INSTALL_TEXTS(), ["clients/claude-code/plugin/.claude-plugin/plugin.json", read(join(pluginFolder, ".claude-plugin/plugin.json"))] as const];
    const machineWide = /one time on (each|the) machine|all (the )?projects (on|of) (this|the) (machine|user)|for all (the )?projects|one install line on each machine/i;
    for (const [file, text] of texts) {
      const found = text.split("\n").find(row => machineWide.test(row));
      ensure(!found, `${file} says the plugin is for the whole machine: ${found?.trim().slice(0, 200)}`);
    }
    const step = json(join(repo, "clients/claude-code/client.json")).steps[0];
    ensure(/project folder/.test(step.title) && /this project only/.test(step.note ?? ""), `step 1 of the card: ${JSON.stringify(step)}`);
    note(`Read: ${texts.map(([file]) => file).join(", ")}. None says one time on each machine or all projects.`);
    note(`Step 1 of the card: "${step.title}". Its note: "${step.note}"`);
  });

  await check(19, async note => {
    const card = json(join(repo, "clients/claude-code/client.json"));
    const item = { project: "/Users/me/Documents/projects/notes", machine: machine || "macbook", first: new Date(Date.now() - 60_000).toISOString(), last: new Date(Date.now() - 8000).toISOString() };
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let listed = "";
    try {
      const steps = await vite.ssrLoadModule("/src/client-steps.tsx");
      listed = renderToStaticMarkup(h(steps.StepsView, { client: card.id, name: card.name, steps: card.steps, handbook: name, server: base, pageAddress: false, records: true, taken: [],
        waiting: { items: [item], error: null, again: () => undefined } }));
    } finally { await vite.close(); }
    const plainText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    const first = listed.match(/<li[^>]*data-step-number="1"[^>]*>[\s\S]*?<\/li>/)?.[0] ?? "";
    ensure(first && !/class="done"/.test(first) && !first.includes("✓") && first.includes(">1<") && first.includes(">Copy<")
      && plainText(first).includes(`--scope local --config server=${base}`), `step 1 with a waiting project of another folder: ${plainText(first)}`);
    ensure(!listed.includes("Done on") && !listed.includes("data-done-on"), `a step says Done on: ${plainText(listed)}`);
    ensure(listed.includes(`data-found="${item.project}"`) && plainText(listed).includes(`Connect to ${name}`), `step 2 does not list the project: ${plainText(listed)}`);
    note(`A waiting project ~/Documents/projects/notes on the same machine. Step 1: ${plainText(first).replaceAll(String(serve!.port), "<port>")}`);
    note("No step says Done on. Step 2 lists the project with Connect to gtasks.");
  });

  await check(20, async note => {
    const card = json(join(repo, "clients/claude-code/client.json"));
    const opened = new Date(Date.now() - 5 * 60_000).toISOString();
    const fresh = { project: "/Users/me/Documents/projects/scratch", machine: "macbook", first: new Date(Date.now() - 60_000).toISOString(), last: new Date(Date.now() - 30_000).toISOString() };
    const older = { project: "/Users/me/Documents/bleak-dev/gcontext-framework", machine: "macbook", first: new Date(Date.now() - 2 * 86400_000).toISOString(), last: new Date(Date.now() - 86400_000).toISOString() };
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    const out: Record<string, string> = {};
    try {
      const steps = await vite.ssrLoadModule("/src/client-steps.tsx");
      const render = (items: unknown[]) => renderToStaticMarkup(h(steps.StepsView, { client: card.id, name: card.name, steps: card.steps, handbook: name, server: base, pageAddress: false, records: true, taken: [],
        waiting: { items, error: null, again: () => undefined, opened } }));
      out.none = render([]); out.olderOnly = render([older]); out.both = render([fresh, older]);
    } finally { await vite.close(); }
    const plainText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    const wait = "Waiting for Claude Code in your project. Open a new conversation there.";
    for (const [key, html] of Object.entries(out)) ensure(!/class="done"/.test(html) && !html.includes("✓"), `a done mark in ${key}: ${plainText(html)}`);
    ensure(plainText(out.none!).includes(wait) && !out.none!.includes("data-found"), `no folder: ${plainText(out.none!)}`);
    ensure(plainText(out.olderOnly!).includes(wait) && plainText(out.olderOnly!).includes("1 other folder has the plugin") && /<details class="conn-older"/.test(out.olderOnly!)
      && !out.olderOnly!.includes(`Connect to ${name}`) && /class="conn-act" [^>]*data-connect=""/.test(out.olderOnly!) && !out.olderOnly!.includes("data-found-agent"), `an older folder only: ${plainText(out.olderOnly!)}`);
    const top = out.both!.split("<details")[0]!;
    ensure(top.includes(`data-found="${fresh.project}"`) && plainText(top).includes(`Connect to ${name}`) && top.includes("data-found-agent") && !top.includes(older.project) && !plainText(top).includes(wait)
      && out.both!.split("<details")[1]?.includes(`data-found="${older.project}"`), `a new and an older folder: ${plainText(out.both!)}`);
    ensure(card.steps[0].note === "The plugin is on for this project only. Claude Code keeps the marketplace and the server address in your user settings.", `the note of step 1: ${card.steps[0].note}`);
    const view = (await http(`${base}/workspace/connection`, "POST", JSON.stringify({ instance: name }), { "content-type": "application/json" })).json;
    const listed = view?.clients?.find((item: any) => item.id === "claude-code");
    ensure(listed?.commandNote === "No plugin? Use gcontext connect, with gcontext installed on this machine:" && listed?.command === `gcontext connect <server> ${name}`, `the command line of the card: ${JSON.stringify({ note: listed?.commandNote, command: listed?.command })}`);
    note(`No folder: "${wait}" An older folder only: the wait line, then the folded line "1 other folder has the plugin" with a quiet Connect. A new and an older folder: the new one open with Connect to ${name}, the older one folded. No done mark in the three.`);
    note(`The note of step 1: "${card.steps[0].note}" The line above the command: "${listed.commandNote}"`);
  });

  await check(21, async note => {
    const project = join(projects, "no-claude");
    mkdirSync(project, { recursive: true });
    const empty = join(run, "empty-bin");
    mkdirSync(empty, { recursive: true });
    const agentsBefore = files(join(data, name, "agents"));
    const ran = cli({ ...macEnv, PATH: empty }, project, "connect", base, name, "--agent", "no-claude");
    ensure(ran.code !== 0 && /The claude command is not on PATH\. Install Claude Code, then run gcontext connect again\. No agent was registered\./.test(ran.stderr + ran.stdout), `connect with no claude: ${ran.code} ${ran.stderr}`);
    ensure(!existsSync(agentFile(name, "no-claude")) && isDeepStrictEqual(files(join(data, name, "agents")), agentsBefore) && !existsSync(join(project, ".claude")) && !existsSync(join(macData, name, "load/connect.json")),
      `connect with no claude left a trace: ${JSON.stringify(files(join(data, name, "agents")))}`);
    note(`gcontext connect with PATH=<run>/empty-bin: exit ${ran.code}, "${(ran.stderr || ran.stdout).trim().split("\n")[0]}". No agent file, no .claude folder, no connect.json.`);
  });

  await check(22, async note => {
    const flow = (which: "read" | "send", on: boolean) => http(`${base}/workspace/agent-flow`, "POST", JSON.stringify({ instance: name, agent, flow: which, on }), page());
    const off = await flow("read", false);
    ensure(off.status === 200 && off.json?.does === "send" && json(agentFile(name, agent)).does === "send", `Read off: ${off.status} ${off.body}`);
    const before = await seenNow(name, agent);
    const { start, quiet } = await allHooks(base, project);
    ensure(start.code === 0 && start.stdout.trim() === "{}" && !start.stderr && !systemMessage(start), `the start with Read off: ${start.code} ${start.stdout} ${start.stderr}`);
    for (const [event, ran] of quiet) ensure(ran.code === 0 && !ran.stderr && ["", "{}"].includes(ran.stdout.trim()), `the ${event} hook with Read off: ${ran.code} ${ran.stdout} ${ran.stderr}`);
    const status = await http(`${base}/hooks/${name}/${agent}?status`, "POST", JSON.stringify(hookInput("SessionStart")), { "content-type": "application/json" });
    const copy = await http(`${base}/hooks/${name}/${agent}?copy=`, "POST", "{}", { "content-type": "application/json" });
    ensure(status.status === 200 && status.body === "" && copy.status === 200 && isDeepStrictEqual(copy.json, { copy: "off" }), `the status line and the copy: ${status.status} "${status.body}" ${copy.status} ${copy.body}`);
    const tools = await http(`${base}/mcp/project`, "POST", JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "tools/list", params: {} }), { ...MCP_HEADERS, "x-gcontext-project": project });
    const init = await http(`${base}/mcp/project`, "POST", JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "proof", version: "1" } } }),
      { ...MCP_HEADERS, "x-gcontext-project": project });
    const toolList = (JSON.parse(tools.body.trim().startsWith("{") ? tools.body : tools.body.split("\n").find(row => row.startsWith("data:"))?.slice(5) ?? "null")?.result?.tools ?? []).map((tool: any) => tool.name).sort();
    ensure(init.status === 200 && /"serverInfo"/.test(init.body) && tools.status === 200 && isDeepStrictEqual(toolList, []) && !/"instructions"/.test(init.body),
      `the door with Read off: initialize ${init.status} ${init.body.slice(0, 120)}; tools/list ${tools.status} ${toolList.join(", ")}`);
    const handbookBefore = read(join(run, "handbooks", name, "index.md"));
    const answers = [await door(project, "list", {}), await door(project, "read", { path: "index.md" }), await door(project, "write", { path: "index.md", text: "# changed\n" })];
    ensure(answers.every(reply => reply.status === 200 && reply.error && reply.text === READ_OFF) && read(join(run, "handbooks", name, "index.md")) === handbookBefore,
      `the tools with Read off: ${answers.map(reply => `${reply.status} ${reply.text}`).join(" | ")}`);
    const after = await seenNow(name, agent);
    ensure(after.start === before.start && after.read === before.read && (after.send ?? 0) > (before.send ?? 0), `the log with Read off: ${JSON.stringify({ before, after })}`);
    // Write off too: does none.
    const none = await flow("send", false);
    ensure(none.status === 200 && none.json?.does === "none" && json(agentFile(name, agent)).does === "none", `Write off: ${none.status} ${none.body}`);
    const stateFiles = () => (readdirSync(join(data, name), { recursive: true }) as string[]).filter(item => !String(item).startsWith("seen")).map(String).sort();
    const filesBefore = stateFiles(), recordBefore = read(join(records, keyOf(project), `${S1}.jsonl`));
    const posted = await http(`${base}/records/${name}/${agent}?ready=ended`, "POST", `${record}{"type":"user","message":"one more"}\n`, { "content-type": "application/x-ndjson" });
    ensure(posted.status === 403 && /paused/.test(posted.json?.error ?? "") && isDeepStrictEqual(stateFiles(), filesBefore) && read(join(records, keyOf(project), `${S1}.jsonl`)) === recordBefore,
      `a record post with Write off: ${posted.status} ${posted.body}`);
    const listed = cli(serverEnv, run, "list");
    ensure(listed.code === 0 && listed.stdout.includes(`${agent} (${agent}): claude-code, paused`), `gcontext list: ${listed.code} ${listed.stdout} ${listed.stderr}`);
    const view = (await http(`${base}/workspace/connection`, "POST", JSON.stringify({ instance: name }), { "content-type": "application/json" })).json;
    const block = view?.blocks?.find((item: any) => item.key === `agent:${agent}`);
    ensure(block && block.flows.read.on === false && block.flows.write.on === false, `the block with does none: ${JSON.stringify(block?.flows)}`);
    // Both on again.
    const back = [await flow("read", true), await flow("send", true)];
    const again = await hook("SessionStart", hookInput("SessionStart", project), base, projectLink);
    ensure(back.every(reply => reply.status === 200) && json(agentFile(name, agent)).does === "both"
      && /This project has the gcontext handbook gtasks/.test(JSON.parse(again.stdout || "{}").hookSpecificOutput?.additionalContext ?? ""), `both on again: ${again.stdout.slice(0, 200)}`);
    note(`Read off: the agent file has "does": "send". The start hook printed ${start.stdout.trim()}; the other hooks printed ${quiet.map(([event, ran]) => `${event} "${ran.stdout.trim()}"`).join(", ")}.`);
    note(`The status line: ${status.status} "${status.body}". The copy hook: ${copy.body}. The log: start ${before.start} then ${after.start}, read ${before.read} then ${after.read}.`);
    note(`The door by project: initialize ${init.status} with no instructions, tools/list [${toolList.join(", ")}]; list, read, and write answer the tool error "${READ_OFF}". index.md did not change.`);
    note(`Write off too ("does": "none"): POST /records with ?ready=ended: ${posted.status} ${posted.json?.error}. No file of the state folder changed. gcontext list: ${listed.stdout.split("\n").find(row => row.includes("paused"))?.trim().replaceAll(run, "<run>")}`);
    note("Both on again: the start answers the start text.");
  });

  await check(15, async note => {
    const calls = claudeArgs();
    ensure(calls.every(args => args[0] === "mcp" && ["add", "remove"].includes(args[1]!)), `the fake claude command got: ${JSON.stringify(calls)}`);
    const realAfter = realFolders.map(stamp);
    ensure(isDeepStrictEqual(realAfter, realBefore), `a real folder changed: ${JSON.stringify({ realBefore, realAfter })}`);
    ensure(!files(data).some(item => existsSync(join(data, item, "traces"))), "a capture ran");
    note(`GCONTEXT_DATA_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got ${calls.length} calls, all claude mcp add or remove. ~/.gcontext, ~/gcontext-handbooks, and ~/.claude/plugins did not change. No claude plugin install ran.`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  await stop(serve);
  for (const child of children) child.kill("SIGKILL");
}

for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: "did not run" });
write(join(run, "commands.json"), JSON.stringify(log, null, 2));
const passed = [...results.values()].filter(result => result.ok).length;
// The artifact names the temporary folder <run>, the port <port>, and the machine <hostname -s>, so a new run changes
// only what changed.
const plainPaths = (text: string) => text.replaceAll(run, "<run>").replaceAll(keyOf(run), "<run>").replaceAll(`127.0.0.1:${serve?.port ?? 0}`, "127.0.0.1:<port>")
  .replace(/\d+ ms/g, "<n> ms").replaceAll(machine ? `on ${machine}` : "\0", "on <hostname -s>");
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${plainPaths(result.error)}` : ""}`,
  ...result.notes.map(text => plainPaths(text).split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Plugin proof",
  "",
  "Repeat: `npm run e2e:plugin` (`tsx tests/e2e/plugin.ts`). Exit 0 only when every check passes.",
  "",
  "The Claude Code plugin gcontext, draft 3: one install line with `--scope local` in each project folder, one Connect for each project. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder and the test handbooks gtasks and gymsite. The hook commands of clients/claude-code/plugin/hooks/hooks.json run through /bin/sh as Claude Code runs them: CLAUDE_PLUGIN_OPTION_SERVER, CLAUDE_PROJECT_DIR, fake hook input on stdin, and only /usr/bin and /bin on PATH. Connect and Ignore are HTTP requests with the Origin of the page. The MCP door by project is called at the address of .mcp.json with its values filled. The card is rendered with the page code of client-steps.tsx through Vite. Two small listeners stand in for a server that refuses everything and a server that never answers. `gcontext connect` runs with a fake claude command. No Claude Code, no `claude plugin install`, no model call.",
  "",
  "The ways the plugin can fail are at the top of tests/e2e/plugin.ts, from the plan, written before the code. Each check names the ways that it covers. Ways 1 and 3 (the option and ${user_config.server} after a real install) need the live check of the plan. The second case of way 2 (Claude Code started from another folder with a path argument) needs Claude Code: an open point.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  "Run files: `<run>/commands.json` holds each hook run, command, request, and answer.",
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/plugin.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/plugin.md. Run files: ${run}`);
process.exitCode = passed === TOTAL ? 0 : 1;
