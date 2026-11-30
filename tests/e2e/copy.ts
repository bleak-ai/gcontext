import { makeTempRun } from "./tmp-run.mjs";
// The proof of the handbook copy: the switch Handbook copy of an
// agent, the address ?copy of POST /hooks/<name>/<agent> of the client claude-code, and the hook COPY of cli.ts in
// gcontext connect and in the plugin.
//
// The ways it can fail, written before the code. Each check below names the ways that it covers.
//  1. The switch is off, and the hook still makes a folder, an exclude line, or a lock that stays.
//  2. The switch is on, and the copy misses a file, has another text, or CHANGES.md does not list every file as new.
//     The exclude line is missing, or the start text does not say that the copy is for the person.
//  3. A change through the door (Change files on) does not reach the copy, or CHANGES.md misses a changed, new, or removed
//     path, or names a path that did not change. A removed file stays in the copy.
//  4. A run with no change rewrites the copy or CHANGES.md, or the server answers the files again.
//  5. Two runs at the same time break the copy: a mix of two updates, a half folder, or a lock that stays.
//  6. A server that does not answer, answers an error, or answers a cut JSON breaks the copy or leaves the lock.
//  7. An excluded path, a hidden file, or a link out of the handbook gets into the copy.
//  8. A forged answer writes outside the copy: a path with "..", a leading "/", a backslash, or a hidden part.
//  9. A read-only agent (no sends) gets no copy.
// 10. The plugin path (through /hooks/where) gets no copy, or a copy in another folder.
// 11. A project in a git worktree gets its exclude line in the wrong file; a project with no git gets an exclude file.
// 12. The public listener serves the copy address.
// 13. gcontext load <name> --off leaves the exclude lines or the hook, or removes the folder, or does not say it stays.
// 14. hooks.json is not the output of pluginHooks, or the plugin and connect run another COPY script, with another
//     timeout, not async, or on other events; a command has a ${...} form.
// 15. The .old and .new folders pile up in the project folder.
// 16. The proof writes outside its temporary folders, or makes a model call.
//
// The real CLI starts gcontext serve on a free port of 127.0.0.1 with a temporary data folder and one test handbook.
// The hook commands run through /bin/sh as Claude Code runs them, with only /usr/bin and /bin on PATH (sh, curl, jq,
// git of macOS). Small listeners stand in for a server that is down, answers 500, answers a cut JSON, or forges paths.
// No Claude Code, no model call.
//
//   npm run e2e:copy   writes tests/e2e/artifacts/copy.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer as httpServer, type Server } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { COPY, COPY_EVENTS, pluginHooks } from "../../clients/claude-code/cli.js";
import { PLUGIN_READ_TOOL } from "../../src/gateway/server/read-answer.js";
import { claudeLoad } from "../../src/readers/claude-code/load/index.js";

const repo = resolve(".");
const run = makeTempRun("gcontext-copy-");
const data = join(run, "data"), macData = join(run, "mac-data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const name = "gtasks";
const handbook = join(run, "handbooks", name);
const projects = join(run, "mac/projects");
// The projects: main (gcontext connect, in git), reader (a read-only agent of the plugin), tree (a git worktree of
// main), plain (no git).
const main = join(projects, "main"), reader = join(projects, "reader"), tree = join(projects, "tree"), plain = join(projects, "plain");
const log: object[] = [];

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync("/usr/bin/git", args, { cwd, encoding: "utf8", env: { PATH: "/usr/bin:/bin", HOME: home } });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
};

for (const folder of [data, macData, home, tmp, bin, reader, plain]) mkdirSync(folder, { recursive: true });

// The real folders of the developer: the proof must not touch them.
const stamp = (folder: string) => existsSync(folder) ? `${statSync(folder).mtimeMs} ${readdirSync(folder).sort().join(",")}` : "absent";
const realFolders = [join(homedir(), ".gcontext"), join(homedir(), "gcontext-handbooks")];
const realBefore = realFolders.map(stamp);

// The handbook: two guides, a note, a file in a deep folder, an excluded folder, a hidden file, and a link out.
const HANDBOOK: Record<string, string> = {
  "index.md": "# gtasks\n\nThe handbook of gtasks.\n\n- product/: what the command does.\n- notes.md: loose notes.\n",
  "product/index.md": "# Product\n\nThe command keeps tasks in one JSON file.\n",
  "product/cli/flags.md": "# Flags\n\n- --due: a due date.\n",
  "notes.md": "# Notes\n\nA file with a space name follows.\n",
  "people/the team.md": "# The team\n\nAna and Joan.\n",
};
for (const [path, text] of Object.entries(HANDBOOK)) write(join(handbook, path), text);
write(join(handbook, "private/secret.md"), "# Secret\n");
write(join(handbook, ".hidden.md"), "# Hidden\n");
write(join(run, "outside.md"), "# Outside\n");
symlinkSync(join(run, "outside.md"), join(handbook, "out.md"));
const rules = "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- run-number: A count from one run.\n";
write(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project: "/Users/other/gtasks" }, since: "2026-01-01T00:00:00.000Z", exclude: ["private"] }, null, 2));
write(join(data, name, "rules.md"), rules);

// main is a git repo with one commit; tree is a worktree of it.
mkdirSync(main, { recursive: true });
git(main, "init", "-q");
write(join(main, "README.md"), "# main\n");
git(main, "add", "README.md");
git(main, "-c", "user.name=proof", "-c", "user.email=proof@example.com", "commit", "-q", "-m", "first");
git(main, "worktree", "add", "-q", tree);

// A fake claude command: it records each call. gcontext connect calls claude mcp add; nothing may call -p.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const claudeArgs = () => read(claudeCalls).split("\n").filter(Boolean).map(row => JSON.parse(row) as string[]);

const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$|GIT_)/.test(k)) clean[k] = v;
const serverEnv = (publicPort: number): NodeJS.ProcessEnv => ({ ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: join(run, "handbooks-new"), NO_COLOR: "1",
  CLAUDE_CONFIG_DIR: join(run, "server-claude"), GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-answers"), GCONTEXT_PUBLIC_PORT: String(publicPort), GCONTEXT_PUBLIC_NO_LOGIN: "1" });
const macEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: macData, CLAUDE_CONFIG_DIR: join(run, "mac/claude-config"), NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };

function cli(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 120000 });
  log.push({ command: ["gcontext", ...args], cwd, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

// One hook command as Claude Code runs it: /bin/sh -c <command>, the hook input on stdin, only the system folders on PATH.
type Ran = { code: number | null; stdout: string; stderr: string; ms: number };
function sh(command: string, args: string[], cwd: string, input: object, extra: NodeJS.ProcessEnv = {}): Promise<Ran> {
  const env: NodeJS.ProcessEnv = { HOME: home, TMPDIR: tmp, PATH: "/usr/bin:/bin", CLAUDE_PROJECT_DIR: cwd, ...extra };
  return new Promise(done => {
    const started = Date.now();
    const child = spawn("/bin/sh", ["-c", command, ...(args.length ? ["gcontext", ...args] : [])], { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", part => { stdout += part; });
    child.stderr.on("data", part => { stderr += part; });
    const killer = setTimeout(() => child.kill("SIGKILL"), 90000);
    child.on("close", code => {
      clearTimeout(killer);
      const result = { code, stdout, stderr, ms: Date.now() - started };
      log.push({ hook: args.length ? "COPY" : command.slice(0, 60), args, cwd, ...result });
      done(result);
    });
    child.stdin.on("error", () => { /* the command does not read its input */ });
    child.stdin.end(JSON.stringify(input));
  });
}
const S1 = "22222222-bbbb-4bbb-8bbb-222222222222";
const hookInput = (event: string, cwd: string) => ({ session_id: S1, transcript_path: join(run, "none.jsonl"), cwd, hook_event_name: event, ...(event === "SessionStart" && { source: "startup" }) });
// The COPY script of cli.ts with its two arguments, as the hooks run it.
const copyRun = (address: string, project: string) => sh(COPY, [address, project], project, hookInput("Stop", project));
const silent = (ran: Ran) => ran.code === 0 && !ran.stdout && !ran.stderr;

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
type Started = { child: ChildProcess; port: number; publicPort: number; output: () => string };
async function startServe(): Promise<Started> {
  const free = await freePort(), publicPort = await freePort();
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(free)], { cwd: run, env: serverEnv(publicPort), stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext serve ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await fetch(`http://127.0.0.1:${free}/`)).status === 200) return { child, port: free, publicPort, output: () => output }; } catch { await sleep(100); }
  }
  throw new Error(`gcontext serve did not answer: ${output.slice(0, 600)}`);
}
async function stop(started: Started | undefined) {
  if (!started || started.child.exitCode !== null) return;
  const ended = new Promise(done => started.child.once("exit", done));
  started.child.kill("SIGTERM");
  await Promise.race([ended, sleep(15000)]);
}
// A listener in place of gcontext serve that answers each request with the function.
async function listener(answer: (res: import("node:http").ServerResponse) => void): Promise<{ server: Server; base: string; requests: string[] }> {
  const requests: string[] = [];
  const server = httpServer((req, res) => { requests.push(`${req.method} ${req.url}`); req.resume(); req.on("end", () => answer(res)); });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}`, requests };
}
const close = (server: Server) => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()); });

// The files of a folder: path to text, with the hidden files of the copy (.version, .files) apart.
function tree_(root: string, path = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(join(root, path))) return out;
  for (const entry of readdirSync(join(root, path), { withFileTypes: true })) {
    const child = path ? `${path}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, tree_(root, child));
    else out[child] = lstatSync(join(root, child)).isSymbolicLink() ? "<link>" : readFileSync(join(root, child), "utf8");
  }
  return out;
}
const copyOf = (project: string) => tree_(join(project, "gcontext-handbook"));
// The handbook files that the copy must hold: the files of the handbook folder, no excluded, hidden, or linked one.
const expected = () => Object.fromEntries(Object.entries(tree_(handbook)).filter(([path, text]) => !path.startsWith("private/") && !path.split("/").some(part => part.startsWith(".")) && text !== "<link>"));
// The copy without its own files: CHANGES.md, .version, .files.
const filesOf = (copy: Record<string, string>) => Object.fromEntries(Object.entries(copy).filter(([path]) => !["CHANGES.md", ".version", ".files"].includes(path)));
const sortedKeys = (value: Record<string, string>) => Object.keys(value).sort();
// The sections of CHANGES.md: the paths under each heading.
function changes(project: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  let section = "";
  for (const line of read(join(project, "gcontext-handbook/CHANGES.md")).split("\n")) {
    if (line.startsWith("## ")) { section = line.slice(3); out[section] = []; }
    else if (line.startsWith("- ") && section) out[section]!.push(line.slice(2));
  }
  for (const key of Object.keys(out)) out[key]!.sort();
  return out;
}
const lock = (project: string) => join(project, ".gcontext-handbook.lock");
const leftovers = (project: string) => readdirSync(project).filter(entry => entry.startsWith(".gcontext-handbook.")).sort();

type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "The switch off: the start and the answer hook of gcontext connect end silent and make no folder, no lock, no exclude line; ?copy answers {\"copy\":\"off\"}; the start text has no line about the copy (way 1)",
  2: "The switch on, from the page: the start hook makes gcontext-handbook/ with each handbook file and its exact text, .version, .files, and CHANGES.md with every file under New; the exclude file of the repo has gcontext-handbook/ and .gcontext-handbook.*; no lock stays; the start text says the copy is for the person and to use the gcontext tools (way 2)",
  3: "A change through the door with Change files on (one file changed, one removed, one new): the answer hook updates the copy to the handbook; CHANGES.md lists exactly that changed, removed, and new path; the removed file is gone from the copy (way 3)",
  4: "A run with no change: ?copy with the version of the copy answers \"same\" and no files; the copy, CHANGES.md, and its time stay; a touch with no new text writes only the version (way 4)",
  5: "Two runs at the same time after a change: the copy is whole and the handbook exactly; no lock stays; a stale lock (older than 10 minutes) is taken, a fresh one makes the hook end with no change (way 5)",
  6: "A server that is down, answers 500, answers a cut JSON, answers files with no version, or closes the socket: the copy stays byte for byte, and no lock stays (way 6)",
  7: "An excluded folder, a hidden file, and a link out of the handbook are not in the copy, and not in the answer of ?copy (way 7)",
  8: "A forged answer with a path with .., a leading /, a backslash, or a hidden part: the whole update is refused, nothing is written outside the copy, and the copy stays (way 8)",
  9: "A read-only agent of the plugin (does read, no sends) and a send-only agent (does send, no reads) both have the switch and get the copy through the plugin hook at Stop, in their project folders (ways 9, 10)",
  10: "The plugin path through /hooks/where: the SessionStart copy hook of hooks.json, with no cache yet, finds the agent and makes the copy; a project with no agent gets nothing (way 10)",
  11: "A project in a git worktree gets its exclude lines in the exclude file of the main repo (git rev-parse --git-path info/exclude); a project with no git gets its copy and no exclude file (way 11)",
  12: "The public listener answers 404 for POST /hooks/<name>/<agent>?copy (way 12)",
  13: "gcontext load <name> --off takes the exclude lines and the COPY hooks out, keeps the folder gcontext-handbook/, and says that it stays (way 13)",
  14: "No drift: hooks.json is the output of pluginHooks; the plugin and connect run the same COPY script in a group of its own, async, timeout 60, at SessionStart and Stop only; no command has a ${...} form; COPY has no single quote (way 14)",
  15: "No pile up: after many updates the project folder has at most .gcontext-handbook.old next to the copy; the old folders go to <TMPDIR>/gcontext-handbook-trash/ (way 15)",
  16: "The proof stays in its temporary folders and makes no model call (way 16)",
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
const post = async (path: string, body: object, headers: Record<string, string> = page()) => {
  const res = await fetch(`${base}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  const text = await res.text();
  let value: any = null;
  try { value = JSON.parse(text); } catch { value = null; }
  log.push({ request: `POST ${path}`, body, status: res.status, answer: text.slice(0, 400) });
  return { status: res.status, text, json: value };
};
const act = (action: string, body: object) => post(`/workspace/${action}`, body);
const register = (id: string, project: string, does: "read" | "send" | "both") => post(`/agents/${name}`, { id, label: id, client: "claude-code", does, project });
const copyAsk = (agent: string, version = "") => fetch(`${base}/hooks/${name}/${agent}?copy=${version}`, { method: "POST" }).then(async res => ({ status: res.status, json: await res.json().catch(() => null) as any }));
let mcpId = 0;
async function door(agent: string, tool: string, args: object) {
  const res = await fetch(`${base}/mcp/${name}/${agent}`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method: "tools/call", params: { name: tool, arguments: args } }) });
  const body = await res.text();
  const raw = body.trim().startsWith("{") ? body : body.split("\n").find(row => row.startsWith("data:"))?.slice(5) ?? "null";
  const value = JSON.parse(raw);
  const text = (value?.result?.content ?? []).map((part: any) => part.text ?? "").join("\n");
  log.push({ door: tool, args, answer: text.slice(0, 300) });
  if (value?.result?.isError || value?.error) throw new Error(`the door ${tool}: ${text || JSON.stringify(value?.error)}`);
  return text;
}
const excludeFile = (project: string) => resolve(project, git(project, "rev-parse", "--git-path", "info/exclude"));
const EXCLUDE_LINES = ["gcontext-handbook/", ".gcontext-handbook.*"];
const hasLines = (file: string) => EXCLUDE_LINES.every(line => read(file).split("\n").includes(line));
const hooksFile = json(join(repo, "clients/claude-code/plugin/hooks/hooks.json"));
const pluginCopy = (event: string): string => hooksFile.hooks?.[event]?.at(-1)?.hooks?.[0]?.command ?? "";
const settingsOf = (project: string) => json(join(project, ".claude/settings.local.json"));
// The COPY command and the start command that gcontext connect wrote.
const connectCommand = (project: string, event: string, index: number): string => settingsOf(project).hooks[event][index].hooks[0].command;

try {
  serve = await startServe();
  base = `http://127.0.0.1:${serve.port}`;
  const agent = "mac-main";
  const connected = cli(macEnv, main, "connect", base, name, "--agent", agent);
  if (connected.code !== 0) throw new Error(`gcontext connect: ${connected.stderr}`);
  const startOf = () => connectCommand(main, "SessionStart", 0);
  const copyStart = () => connectCommand(main, "SessionStart", 1), copyStop = () => connectCommand(main, "Stop", 1);
  const startText = async () => JSON.parse((await sh(startOf(), [], main, hookInput("SessionStart", main))).stdout || "{}").hookSpecificOutput?.additionalContext ?? "";

  await check(1, async note => {
    const start = await sh(copyStart(), [], main, hookInput("SessionStart", main));
    const stopped = await sh(copyStop(), [], main, hookInput("Stop", main));
    ensure(silent(start) && silent(stopped), `the hooks: ${JSON.stringify([start, stopped])}`);
    ensure(!existsSync(join(main, "gcontext-handbook")) && leftovers(main).length === 0, `a folder: ${readdirSync(main).join(", ")}`);
    ensure(!existsSync(excludeFile(main)) || !hasLines(excludeFile(main)), "an exclude line");
    const asked = await copyAsk(agent);
    ensure(asked.status === 200 && isDeepStrictEqual(asked.json, { copy: "off" }), `?copy: ${asked.status} ${JSON.stringify(asked.json)}`);
    const text = await startText();
    ensure(/This project has the gcontext handbook gtasks/.test(text) && !text.includes("gcontext-handbook/"), `the start text: ${text.slice(0, 200)}`);
    note(`The SessionStart and Stop COPY hooks of connect ended silent in ${start.ms} and ${stopped.ms} ms. No folder, no lock, no exclude line. ?copy answered ${JSON.stringify(asked.json)}. The start text has no copy line.`);
  });

  await check(2, async note => {
    const refused = await act("agent-copy", { instance: name, agent: "nobody", on: true });
    ensure(refused.status >= 400, `agent-copy of an unknown agent: ${refused.status}`);
    const on = await act("agent-copy", { instance: name, agent, on: true });
    ensure(on.status === 200 && json(join(data, name, "agents", `${agent}.json`)).copy === true, `agent-copy: ${on.status} ${on.text}`);
    const view = await act("connection", { instance: name });
    const block = view.json?.blocks?.find((item: any) => item.key === `agent:${agent}`);
    ensure(isDeepStrictEqual(block?.copy, { on: true }), `the card: ${JSON.stringify(block?.copy)}`);
    const ran = await sh(copyStart(), [], main, hookInput("SessionStart", main));
    ensure(silent(ran), `the start COPY: ${JSON.stringify(ran)}`);
    const copy = copyOf(main);
    ensure(isDeepStrictEqual(filesOf(copy), expected()), `the copy: ${sortedKeys(copy).join(", ")}`);
    ensure(/^[a-f0-9]{32}\n$/.test(copy[".version"] ?? ""), `.version: ${copy[".version"]}`);
    ensure(isDeepStrictEqual(changes(main), { New: sortedKeys(expected()) }), `CHANGES.md: ${JSON.stringify(changes(main))}`);
    ensure(hasLines(excludeFile(main)), `the exclude file: ${read(excludeFile(main))}`);
    ensure(git(main, "status", "--porcelain").split("\n").every(line => !line.includes("gcontext-handbook")), `git status: ${git(main, "status", "--porcelain")}`);
    ensure(!existsSync(lock(main)), "the lock stays");
    const text = await startText();
    ensure(text.includes("The folder gcontext-handbook/ in this project is a read-only copy of the handbook gtasks") && text.includes("use the gcontext tools"), `the start text: ${text.slice(-300)}`);
    note(`agent-copy of an unknown agent: ${refused.status}. agent-copy on: the agent file has copy: true, and the card shows ${JSON.stringify(block.copy)}.`);
    note(`The start COPY took ${ran.ms} ms. The copy: ${sortedKeys(copy).join(", ")}.`);
    note(`CHANGES.md:\n${read(join(main, "gcontext-handbook/CHANGES.md")).replace(/\d{4}-\d\d-\d\d \d\d:\d\d/, "<time>")}`);
    note(`The exclude file ${excludeFile(main).replace(run, "<run>")} ends with: ${read(excludeFile(main)).trim().split("\n").slice(-2).join(" | ")}. git status shows no copy path.`);
    note(`The start text ends with: ${text.split("\n").at(-1)}`);
  });

  await check(3, async note => {
    const started = await act("agent-change-files", { instance: name, agent, on: true });
    ensure(started.status === 200 && started.json?.on === true, `agent-change-files: ${started.status} ${started.text.slice(0, 200)}`);
    await door(agent, "write", { path: "product/index.md", text: "# Product\n\nThe command keeps tasks in one SQLite file.\n" });
    await door(agent, "remove", { path: "notes.md" });
    await door(agent, "write", { path: "product/cli/output.md", text: "# Output\n\nPlain lines.\n" });
    const ran = await sh(copyStop(), [], main, hookInput("Stop", main));
    ensure(silent(ran), `the Stop COPY: ${JSON.stringify(ran)}`);
    const copy = copyOf(main);
    ensure(isDeepStrictEqual(filesOf(copy), expected()), `the copy: ${sortedKeys(filesOf(copy)).join(", ")} against ${sortedKeys(expected()).join(", ")}`);
    ensure(!("notes.md" in copy), "notes.md stays");
    ensure(isDeepStrictEqual(changes(main), { Changed: ["product/index.md"], New: ["product/cli/output.md"], Removed: ["notes.md"] }), `CHANGES.md: ${JSON.stringify(changes(main))}`);
    ensure(existsSync(join(main, ".gcontext-handbook.old/index.md")) && !existsSync(lock(main)), `the folders: ${leftovers(main).join(", ")}`);
    const ended = await act("agent-change-files", { instance: name, agent, on: false });
    ensure(ended.status === 200, `agent-change-files: ${ended.status} ${ended.text.slice(0, 200)}`);
    note(`Change files on; through the door: write product/index.md, remove notes.md, write product/cli/output.md. The Stop COPY took ${ran.ms} ms.`);
    note(`CHANGES.md:\n${read(join(main, "gcontext-handbook/CHANGES.md")).replace(/\d{4}-\d\d-\d\d \d\d:\d\d/, "<time>")}`);
    note(`Next to the copy: ${leftovers(main).join(", ")}. Change files off again.`);
  });

  await check(4, async note => {
    const version = read(join(main, "gcontext-handbook/.version")).trim();
    const asked = await copyAsk(agent, version);
    ensure(isDeepStrictEqual(asked.json, { copy: "same", version }), `?copy with the version: ${JSON.stringify(asked.json)}`);
    const before = { copy: copyOf(main), time: statSync(join(main, "gcontext-handbook/CHANGES.md")).mtimeMs, folders: leftovers(main) };
    const ran = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    ensure(silent(ran), `the run: ${JSON.stringify(ran)}`);
    const after = { copy: copyOf(main), time: statSync(join(main, "gcontext-handbook/CHANGES.md")).mtimeMs, folders: leftovers(main) };
    ensure(isDeepStrictEqual(after, before), "the run with no change changed the copy");
    // A touch: the same text with a new time gives a new version, and no changed path.
    const at = new Date(Date.now() + 5000);
    utimesSync(join(handbook, "index.md"), at, at);
    const touched = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    const third = { copy: copyOf(main), time: statSync(join(main, "gcontext-handbook/CHANGES.md")).mtimeMs };
    ensure(silent(touched) && third.time === before.time && isDeepStrictEqual(filesOf(third.copy), filesOf(before.copy)) && read(join(main, "gcontext-handbook/CHANGES.md")) === before.copy["CHANGES.md"]
      && third.copy[".version"] !== before.copy[".version"], "the touch changed more than the version");
    note(`?copy with the version of the copy answered ${JSON.stringify(asked.json).replace(version, "<version>")}. The run left the copy, CHANGES.md, and its time as they were.`);
    note(`After a touch of index.md (same text, new time): a new version in .version, the same files, and the same CHANGES.md.`);
  });

  await check(5, async note => {
    write(join(handbook, "product/cli/flags.md"), "# Flags\n\n- --due: a due date.\n- --tag: a tag.\n");
    const [a, b] = await Promise.all([copyRun(`${base}/hooks/${name}/${agent}`, main), copyRun(`${base}/hooks/${name}/${agent}`, main)]);
    ensure(silent(a) && silent(b), `the runs: ${JSON.stringify([a, b])}`);
    let copy = copyOf(main);
    ensure(isDeepStrictEqual(filesOf(copy), expected()) && !existsSync(lock(main)), `the copy after two runs: ${sortedKeys(copy).join(", ")}, lock ${existsSync(lock(main))}`);
    ensure(isDeepStrictEqual(changes(main), { Changed: ["product/cli/flags.md"] }), `CHANGES.md: ${JSON.stringify(changes(main))}`);
    // A fresh lock: the hook ends, nothing changes. A stale lock: the hook takes it.
    write(join(handbook, "people/the team.md"), "# The team\n\nAna, Joan, and Pau.\n");
    mkdirSync(lock(main));
    const blocked = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    ensure(silent(blocked) && copyOf(main)["people/the team.md"] === HANDBOOK["people/the team.md"] && existsSync(lock(main)), "a fresh lock did not stop the hook");
    const old = new Date(Date.now() - 11 * 60 * 1000);
    utimesSync(lock(main), old, old);
    const taken = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    copy = copyOf(main);
    ensure(silent(taken) && copy["people/the team.md"] === "# The team\n\nAna, Joan, and Pau.\n" && !existsSync(lock(main)), "a stale lock was not taken");
    note(`Two runs at the same time after a change of product/cli/flags.md: ${a.ms} and ${b.ms} ms. The copy is the handbook, CHANGES.md lists Changed: product/cli/flags.md, and no lock stays.`);
    note("A fresh lock made the hook end with no change. A lock 11 minutes old was taken, and the change of people/the team.md arrived.");
  });

  await check(6, async note => {
    write(join(handbook, "index.md"), `${HANDBOOK["index.md"]}- people/: the team.\n`);
    const before = copyOf(main);
    const rows: string[] = [];
    const down = await freePort();
    const cases: Array<[string, (res: import("node:http").ServerResponse) => void]> = [
      ["500", res => { res.statusCode = 500; res.end("{\"error\":\"down\"}"); }],
      ["a cut JSON", res => { res.statusCode = 200; res.end("{\"copy\":\"files\",\"version\":\"abc123\",\"files\":[{\"path\":\"index.md\",\"text\":\"# cut"); }],
      ["files with no version", res => { res.statusCode = 200; res.end(JSON.stringify({ copy: "files", files: [{ path: "index.md", text: "# no version\n" }] })); }],
      ["a socket that closes", res => { res.socket?.destroy(); }],
    ];
    const ranDown = await copyRun(`http://127.0.0.1:${down}/hooks/${name}/${agent}`, main);
    ensure(silent(ranDown) && isDeepStrictEqual(copyOf(main), before) && !existsSync(lock(main)), "a server that is down changed the copy");
    rows.push(`a closed port: ${ranDown.ms} ms, the copy stays`);
    for (const [label, answer] of cases) {
      const fake = await listener(answer);
      const ran = await copyRun(`${fake.base}/hooks/${name}/${agent}`, main);
      await close(fake.server);
      ensure(silent(ran) && isDeepStrictEqual(copyOf(main), before) && !existsSync(lock(main)), `${label} changed the copy or left the lock`);
      rows.push(`${label}: ${ran.ms} ms, ${fake.requests.length} request, the copy stays`);
    }
    // The real server again: the copy catches up.
    const ran = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    ensure(silent(ran) && isDeepStrictEqual(filesOf(copyOf(main)), expected()), "the copy did not catch up");
    note(`${rows.join("\n")}\nThen the real server: the copy catches up with the change of index.md.`);
  });

  await check(7, async note => {
    const asked = await copyAsk(agent);
    const paths = (asked.json?.files ?? []).map((file: any) => file.path).sort();
    ensure(isDeepStrictEqual(paths, sortedKeys(expected())), `the answer: ${paths.join(", ")}`);
    const copy = copyOf(main);
    for (const path of ["private/secret.md", ".hidden.md", "out.md"]) ensure(!(path in copy) && !paths.includes(path), `${path} is in the copy`);
    note(`The answer of ?copy and the copy hold: ${paths.join(", ")}. Not private/secret.md (excluded), .hidden.md (hidden), out.md (a link out).`);
  });

  await check(8, async note => {
    const before = copyOf(main), outside = readdirSync(projects).sort(), runTop = readdirSync(run).sort();
    const rows: string[] = [];
    for (const path of ["../evil.md", "/tmp/evil.md", "a\\b.md", ".version", "product/.hidden.md", "product/../../evil.md", "sub/..", ""]) {
      const fake = await listener(res => { res.statusCode = 200; res.end(JSON.stringify({ copy: "files", version: "forged1", files: [{ path: "index.md", text: "# forged\n" }, { path, text: "# evil\n" }] })); });
      const ran = await copyRun(`${fake.base}/hooks/${name}/${agent}`, main);
      await close(fake.server);
      ensure(silent(ran) && isDeepStrictEqual(copyOf(main), before) && !existsSync(lock(main)), `the path ${JSON.stringify(path)} changed the copy`);
      ensure(!existsSync(join(projects, "evil.md")) && !existsSync(join(main, "evil.md")) && !existsSync("/tmp/evil.md"), `the path ${JSON.stringify(path)} wrote outside`);
      rows.push(`${JSON.stringify(path)}: refused, the copy stays`);
    }
    // A path with a line end is refused before any file.
    const fake = await listener(res => { res.statusCode = 200; res.end(JSON.stringify({ copy: "files", version: "forged2", files: [{ path: "x.md\n../evil.md", text: "# evil\n" }] })); });
    const ran = await copyRun(`${fake.base}/hooks/${name}/${agent}`, main);
    await close(fake.server);
    ensure(silent(ran) && isDeepStrictEqual(copyOf(main), before), "a path with a line end changed the copy");
    rows.push("\"x.md\\n../evil.md\": refused, the copy stays");
    ensure(isDeepStrictEqual(readdirSync(projects).sort(), outside) && isDeepStrictEqual(readdirSync(run).sort(), runTop), "a new entry outside the copy");
    // The control: the same forged answer with only good paths is written, so each refusal above is the path.
    const control = await listener(res => { res.statusCode = 200; res.end(JSON.stringify({ copy: "files", version: "forged3", files: [{ path: "index.md", text: "# forged\n" }, { path: "a b/c.md", text: "# good\n" }] })); });
    const written = await copyRun(`${control.base}/hooks/${name}/${agent}`, main);
    await close(control.server);
    ensure(silent(written) && copyOf(main)["index.md"] === "# forged\n" && copyOf(main)["a b/c.md"] === "# good\n", "the control answer was not written");
    const back = await copyRun(`${base}/hooks/${name}/${agent}`, main);
    ensure(silent(back) && isDeepStrictEqual(filesOf(copyOf(main)), expected()), "the real server did not bring the copy back");
    rows.push("The control, the same answer with the good paths index.md and \"a b/c.md\": written. Then the real server brought the copy back.");
    note(rows.join("\n"));
  });

  await check(9, async note => {
    const made = await register("reader-box", reader, "read");
    ensure(made.status === 200, `the register: ${made.status} ${made.text}`);
    await act("agent-copy", { instance: name, agent: "reader-box", on: true });
    ensure(json(join(data, name, "agents/reader-box.json")).does === "read", "not a read-only agent");
    const ran = await sh(pluginCopy("Stop"), [], reader, hookInput("Stop", reader), { CLAUDE_PLUGIN_OPTION_SERVER: base });
    ensure(silent(ran), `the plugin Stop copy: ${JSON.stringify(ran)}`);
    ensure(isDeepStrictEqual(filesOf(copyOf(reader)), expected()), `the copy of reader: ${sortedKeys(copyOf(reader)).join(", ")}`);
    const sender = join(projects, "sender");
    mkdirSync(sender, { recursive: true });
    ensure((await register("sender-box", sender, "send")).status === 200, "the register of sender");
    const card = await act("agent-copy", { instance: name, agent: "sender-box", on: true });
    ensure(json(join(data, name, "agents/sender-box.json")).copy === true, `the switch of a send-only agent: ${JSON.stringify(card)}`);
    const sent = await sh(pluginCopy("Stop"), [], sender, hookInput("Stop", sender), { CLAUDE_PLUGIN_OPTION_SERVER: base });
    ensure(silent(sent) && isDeepStrictEqual(filesOf(copyOf(sender)), expected()), `the copy of sender: ${JSON.stringify(sent)} ${sortedKeys(copyOf(sender)).join(", ")}`);
    note(`The agent reader-box does read only. The Stop copy hook of the plugin took ${ran.ms} ms and made <run>/mac/projects/reader/gcontext-handbook/ with ${Object.keys(filesOf(copyOf(reader))).length} files. reader has no git: no exclude file. The agent sender-box does send only: its card has the switch, and the Stop copy hook made its copy too, with ${Object.keys(filesOf(copyOf(sender))).length} files.`);
  });

  await check(10, async note => {
    const cache = join(tmp, `gcontext-plugin-${S1}`);
    const fresh = join(projects, "fresh"), nobody = join(projects, "nobody");
    mkdirSync(fresh, { recursive: true }); mkdirSync(nobody, { recursive: true });
    ensure((await register("fresh-box", fresh, "both")).status === 200, "the register of fresh");
    await act("agent-copy", { instance: name, agent: "fresh-box", on: true });
    const input = (cwd: string) => ({ ...hookInput("SessionStart", cwd), session_id: `${S1}-${cwd.split("/").at(-1)}` });
    const ran = await sh(pluginCopy("SessionStart"), [], fresh, input(fresh), { CLAUDE_PLUGIN_OPTION_SERVER: base });
    ensure(silent(ran) && isDeepStrictEqual(filesOf(copyOf(fresh)), expected()), `the plugin start copy: ${JSON.stringify(ran)} ${sortedKeys(copyOf(fresh)).join(", ")}`);
    ensure(read(join(tmp, `gcontext-plugin-${S1}-fresh`)).trim() === `${name} fresh-box`, `the cache: ${read(join(tmp, `gcontext-plugin-${S1}-fresh`))}`);
    const none = await sh(pluginCopy("SessionStart"), [], nobody, input(nobody), { CLAUDE_PLUGIN_OPTION_SERVER: base });
    ensure(silent(none) && !existsSync(join(nobody, "gcontext-handbook")), "a project with no agent got a copy");
    ensure(!existsSync(cache) || read(cache).trim() !== "", "the cache");
    note(`The SessionStart copy hook of the plugin, with no cache: it asked /hooks/where, wrote the cache "${name} fresh-box", and made the copy in ${ran.ms} ms. A project with no agent: no copy, no output.`);
  });

  await check(11, async note => {
    ensure((await register("tree-box", tree, "both")).status === 200, "the register of tree");
    ensure((await register("plain-box", plain, "both")).status === 200, "the register of plain");
    for (const id of ["tree-box", "plain-box"]) await act("agent-copy", { instance: name, agent: id, on: true });
    const before = read(excludeFile(main));
    const inTree = await copyRun(`${base}/hooks/${name}/tree-box`, tree);
    const file = excludeFile(tree);
    ensure(silent(inTree) && isDeepStrictEqual(filesOf(copyOf(tree)), expected()), `the worktree copy: ${JSON.stringify(inTree)}`);
    ensure(file === excludeFile(main) && hasLines(file) && read(file) === before, `the exclude file of the worktree: ${file}`);
    ensure(git(tree, "status", "--porcelain").split("\n").every(line => !line.includes("gcontext-handbook")), `git status of the worktree: ${git(tree, "status", "--porcelain")}`);
    const inPlain = await copyRun(`${base}/hooks/${name}/plain-box`, plain);
    ensure(silent(inPlain) && isDeepStrictEqual(filesOf(copyOf(plain)), expected()) && !existsSync(join(plain, ".git")), `the plain copy: ${JSON.stringify(inPlain)}`);
    note(`The worktree <run>/mac/projects/tree: git rev-parse --git-path info/exclude gives ${file.replace(run, "<run>")}, the file of the main repo; its lines were there already, so it did not change. git status of the worktree shows no copy path.`);
    note("The project with no git: the copy, and no .git, no exclude file.");
  });

  await check(12, async note => {
    const at = `http://127.0.0.1:${serve!.publicPort}`;
    const reply = await fetch(`${at}/hooks/${name}/${agent}?copy=`, { method: "POST" });
    const body = await reply.text();
    ensure(reply.status === 404 && !body.includes("files"), `the public listener: ${reply.status} ${body.slice(0, 200)}`);
    note(`POST /hooks/${name}/${agent}?copy= on the public listener: ${reply.status} ${body}`);
  });

  await check(13, async note => {
    const off = cli(macEnv, main, "load", name, "--off");
    ensure(off.code === 0, `--off: ${off.code} ${off.stderr}`);
    const text = off.stdout + off.stderr;
    ensure(!EXCLUDE_LINES.some(line => read(excludeFile(main)).split("\n").includes(line)), `the exclude file: ${read(excludeFile(main))}`);
    ensure(existsSync(join(main, "gcontext-handbook/index.md")) && /gcontext-handbook\/ stays/.test(text), `the folder or the words: ${text}`);
    const hooks = JSON.stringify(settingsOf(main).hooks ?? {});
    ensure(!hooks.includes("gcontext-handbook"), "a COPY hook stays");
    note(`gcontext load ${name} --off:\n${text.trim().replaceAll(run, "<run>")}`);
  });

  await check(14, async note => {
    ensure(isDeepStrictEqual(hooksFile, pluginHooks(claudeLoad.events, PLUGIN_READ_TOOL)), "hooks.json is not the output of pluginHooks: run npm run plugin:hooks");
    ensure(!COPY.includes("'"), "COPY has a single quote");
    const scriptOf = (command: string) => command.match(/sh -c '([^']*)' gcontext /)?.[1];
    const project = join(projects, "compare");
    mkdirSync(project, { recursive: true });
    const made = cli(macEnv, project, "connect", base, name, "--agent", "compare-box");
    ensure(made.code === 0, `connect: ${made.stderr}`);
    const settings = settingsOf(project);
    const rows: string[] = [];
    for (const [event, groups] of Object.entries(hooksFile.hooks as Record<string, any[]>)) {
      const ours = groups.filter(group => scriptOf(group.hooks[0].command) === COPY), theirs = (settings.hooks[event] as any[]).filter(group => scriptOf(group.hooks[0].command) === COPY);
      const want = (COPY_EVENTS as readonly string[]).includes(event) ? 1 : 0;
      ensure(ours.length === want && theirs.length === want, `${event}: ${ours.length} COPY groups in the plugin, ${theirs.length} in connect`);
      if (!want) continue;
      ensure(groups.at(-1) === ours[0] && settings.hooks[event].at(-1) === theirs[0], `${event}: COPY is not the last group`);
      for (const group of [ours[0], theirs[0]]) ensure(group.hooks.length === 1 && group.hooks[0].async === true && group.hooks[0].timeout === 60 && !group.matcher, `${event}: ${JSON.stringify(group)}`);
      rows.push(`${event}: COPY, the last group, async, timeout 60, in the plugin and in connect`);
    }
    const commands = Object.values(hooksFile.hooks).flatMap((groups: any) => groups.flatMap((group: any) => group.hooks.map((item: any) => item.command as string)));
    ensure(commands.every(command => !command.includes("${")), "a hook command has a ${...} form");
    note(rows.join("\n"));
  });

  await check(15, async note => {
    // Many updates in a row, each with a change.
    for (let i = 0; i < 4; i++) {
      write(join(handbook, "product/cli/output.md"), `# Output\n\nPlain lines, round ${i}.\n`);
      ensure(silent(await copyRun(`${base}/hooks/${name}/plain-box`, plain)), `round ${i}`);
    }
    const folders = leftovers(plain);
    ensure(isDeepStrictEqual(folders, [".gcontext-handbook.old"]), `next to the copy: ${folders.join(", ")}`);
    ensure(isDeepStrictEqual(filesOf(copyOf(plain)), expected()), "the copy after the rounds");
    const trash = existsSync(join(tmp, "gcontext-handbook-trash")) ? readdirSync(join(tmp, "gcontext-handbook-trash")).length : 0;
    ensure(trash >= 3, `the trash holds ${trash}`);
    note(`After 4 more updates the project folder holds ${["gcontext-handbook", ...folders].join(", ")}. <TMPDIR>/gcontext-handbook-trash/ holds ${trash} old folders of all the projects of this proof.`);
  });

  await check(16, async note => {
    const calls = claudeArgs();
    ensure(calls.every(args => args[0] === "mcp" && ["add", "remove"].includes(args[1]!)), `the fake claude command got: ${JSON.stringify(calls)}`);
    ensure(isDeepStrictEqual(realFolders.map(stamp), realBefore), "a real folder changed");
    ensure(!existsSync(join(data, name, "traces")), "a capture ran");
    note(`GCONTEXT_DATA_DIR, HOME, and TMPDIR are folders of <run>. The model runner is the stub with no answers. The fake claude command got ${calls.length} calls, all claude mcp add or remove. ~/.gcontext and ~/gcontext-handbooks did not change.`);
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
const plainText = (text: string) => text.replaceAll(run, "<run>").replaceAll(`127.0.0.1:${serve?.port ?? 0}`, "127.0.0.1:<port>").replaceAll(`127.0.0.1:${serve?.publicPort ?? 0}`, "127.0.0.1:<public port>")
  .replace(/\d+ (and \d+ )?ms/g, "<n> ms").replace(/127\.0\.0\.1:\d+/g, "127.0.0.1:<port>");
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${plainText(result.error)}` : ""}`,
  ...result.notes.map(text => plainText(text).split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Handbook copy proof",
  "",
  "Repeat: `npm run e2e:copy` (`tsx tests/e2e/copy.ts`). Exit 0 only when every check passes.",
  "",
  "The handbook copy: the switch Handbook copy of an agent, `?copy` on `POST /hooks/<name>/<agent>` of the client claude-code, and the hook COPY of clients/claude-code/cli.ts in `gcontext connect` and in the plugin. The real CLI runs `gcontext serve` on a free port of 127.0.0.1 with a temporary data folder, one test handbook, and the public listener with no login. The hooks run through /bin/sh with only /usr/bin and /bin on PATH. Small listeners stand in for a server that is down, answers 500, answers a cut JSON, or forges paths. No Claude Code, no model call.",
  "",
  "The ways the copy can fail are at the top of tests/e2e/copy.ts, written before the proof. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  "Run files: `<run>/commands.json` holds each hook run, command, request, and answer.",
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/copy.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/copy.md. Run files: ${run}`);
process.exitCode = passed === TOTAL ? 0 : 1;
