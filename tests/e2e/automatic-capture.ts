// The proof of automatic capture: the ready mark of a client, the
// switch Automatic capture of an agent, the queue of the server, and the capture and the Accept with no click.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. A ready mark with the switch off starts something.
//  2. A ready mark with the switch on starts no capture, or more than one, or the handbook does not change with no click.
//  3. A lost SessionEnd mark is lost: its session is never captured.
//  4. Two ready marks of two projects at the same time: one does not run, or both run at the same time.
//  5. A ready mark during a running capture is lost, or runs at the same time.
//  6. A second ready mark with no new messages starts a capture.
//  7. A conversation that continues after "ended" gets no second part, or its second part takes the old messages again.
//  8. A conversation of two days with a gap of hours shows as more than one row.
//  9. A compaction summary counts as new work, or counts toward the message count of the client.
// 10. An old discarded message is captured again.
// 11. A refused capture (no first fact index, a lock) shows no message, or loops.
// 12. A client with no ready field shows a switch, or the core checks a client by its name.
// 13. Old claude-code/2 rows and packages do not work as before.
// 14. The proof writes outside its temporary folders, or makes a model call.
// 17. (the viewer review, items 2, 6, and 11) A session row has no agent, or the header shows the reader word and no
//     link to the card; the title of a captured session changes in Capture history; Source details keeps the old
//     words; Claude Code command tags show raw; the Changes list does not say gcontext, automatic, or gives the
//     automatic Accept an Undo; the catalog has no count or no automatic last change.
//
// The real CLI runs gcontext serve on a free port of 127.0.0.1 with a temporary data folder and the stub runner, and
// gcontext connect in two temporary projects with a fake claude command. The hook commands that connect writes run
// through /bin/sh as Claude Code runs them, with fake hook input on stdin and only /usr/bin and /bin on PATH. The
// switch is the viewer action of the card. No model call: the stub runner answers each call with a fixed text.
//
//   npm run e2e:automatic   writes tests/e2e/artifacts/automatic-capture.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { createServer as netServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";
import { READY_COUNT } from "../../clients/claude-code/cli.js";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-automatic-")));
const serverData = join(run, "server/data"), macData = join(run, "mac/data"), claudeConfig = join(run, "mac/claude-config");
const home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin"), replies = join(run, "replies"), calls = join(run, "model-calls.txt");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const list = (path: string) => existsSync(path) ? readdirSync(path).filter(name => name.endsWith(".json")).sort() : [];
const modelCalls = () => read(calls).split("\n").filter(Boolean).length;
for (const folder of [serverData, macData, claudeConfig, home, tmp, bin, replies]) mkdirSync(folder, { recursive: true });

// Three handbooks: alpha and beta, each with one project of the Mac, and gamma, whose handbook has a file with
// information and no fact index, so its captures are refused before any model call. A package handbook: inbox.
const RULES = (name: string) => `# Rules of the handbook ${name}\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- task-steps: How one task was done.\n`;
const projects: Record<string, string> = {};
for (const name of ["alpha", "beta", "gamma"]) {
  const handbook = join(run, "server/handbooks", name), project = join(run, "mac/projects", name);
  projects[name] = project;
  mkdirSync(project, { recursive: true });
  write(join(handbook, "index.md"), `# ${name}\n\nThe handbook of ${name}.\n`);
  if (name === "gamma") write(join(handbook, "notes.md"), "# Notes\n\nThe tide server keeps one page for each harbor.\n");
  write(join(serverData, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project }, since: "2026-01-01T00:00:00.000Z", grouped: false }, null, 2));
  write(join(serverData, name, "rules.md"), RULES(name));
}
const inboxHandbook = join(run, "server/handbooks/inbox");
write(join(inboxHandbook, "index.md"), "# inbox\n");
write(join(serverData, "inbox", "settings.json"), JSON.stringify({ handbook: inboxHandbook, reader: { name: "package" }, since: "2026-01-01T00:00:00.000Z", grouped: false }, null, 2));
write(join(serverData, "inbox", "rules.md"), RULES("inbox"));

// The fixed answers: the extraction gives one piece with a quote that every new message of this proof holds, and the
// proposal adds one line to index.md.
const QUOTE = "We keep the tide cache for 6 hours.";
cpSync(join(repo, "tests/e2e/stub"), replies, { recursive: true });
write(join(replies, "extract.txt"), JSON.stringify({ pieces: [{ id: "tide-cache", text: "The tide cache keeps the data for 6 hours.", type: "decision", line: "decision", use: "later", from: [QUOTE] }], discards: [] }));
write(join(replies, "operations.txt"), JSON.stringify({ operations: [{ op: "add", file: "index.md", text: "- The tide cache keeps the data for 6 hours." }], summary: "Adds the tide cache." }));

// The fake claude command of the Mac: connect calls it for the MCP server of the project.
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nprocess.exit(0);\n`, { mode: 0o755 });

const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
const serverEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: serverData, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: calls, GCONTEXT_LOCK_WAIT_MS: "2000",
  UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed") };
const macEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: macData, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1", PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` };
const hookEnv: NodeJS.ProcessEnv = { HOME: home, TMPDIR: tmp, PATH: "/usr/bin:/bin", CLAUDE_CONFIG_DIR: claudeConfig };

// The records of Claude Code on the Mac, one JSON line for each message.
const keyOf = (project: string) => project.replace(/[^a-zA-Z0-9]/g, "-");
const record = (name: string, session: string) => join(claudeConfig, "projects", keyOf(projects[name]!), `${session}.jsonl`);
const stored = (name: string, session: string) => join(serverData, name, "records/projects", keyOf(projects[name]!), `${session}.jsonl`);
let uuid = 0;
const line = (name: string, session: string, type: "user" | "assistant", text: string, at: string, extra: object = {}) => `${JSON.stringify({ uuid: `u${++uuid}`, sessionId: session,
  type, cwd: projects[name], timestamp: at, gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] }, ...extra })}\n`;
const append = (name: string, session: string, text: string) => { const file = record(name, session); write(file, read(file) + text); };
const turn = (name: string, session: string, words: string, at: string) => line(name, session, "user", `${words} ${QUOTE}`, at) + line(name, session, "assistant", `Done: ${words}.`, at.replace(/:00\.000Z$/, ":30.000Z"));

// One hook command as Claude Code runs it. kill: end the hook after this many ms, as Claude Code ends a SessionEnd hook.
function sh(command: string, input: object, cwd: string, kill?: number): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise(done => {
    const child = spawn("/bin/sh", ["-c", command], { cwd, env: hookEnv, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    child.stdout.on("data", part => { stdout += part; });
    child.stderr.on("data", part => { stderr += part; });
    const killer = setTimeout(() => child.kill("SIGKILL"), kill ?? 70000);
    child.on("close", code => { clearTimeout(killer); done({ code, stdout, stderr }); });
    child.stdin.on("error", () => { /* the command does not read its input */ });
    child.stdin.end(JSON.stringify(input));
  });
}
const hookInput = (name: string, session: string, event: string) => ({ session_id: session, transcript_path: record(name, session), cwd: projects[name], hook_event_name: event });

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const port = (server.address() as { port: number }).port; server.close(() => done(port)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
function cli(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

const port = await freePort();
const base = `http://127.0.0.1:${port}`;
async function workspace(action: string, body: object): Promise<any> {
  return (await fetch(`${base}/workspace/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
}
const rows = async (name: string): Promise<any[]> => { const value = await workspace("records", { instance: name }); if (!Array.isArray(value)) throw new Error(`records: ${JSON.stringify(value)}`); return value; };
const rowOf = async (name: string, session: string) => (await rows(name)).find(row => row.name === session);
const done = (name: string) => list(join(serverData, name, "ready/done")).map(file => json(join(serverData, name, "ready/done", file)));
const waitingNow = (name: string) => list(join(serverData, name, "ready")).length;
const runningNow = (name: string) => list(join(serverData, name, "ready/running")).length;
// Waits until the handbook has count settled marks and none waits or runs.
async function settled(name: string, count: number, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    if (done(name).length >= count && !waitingNow(name) && !runningNow(name)) return done(name);
  }
  throw new Error(`${name}: ${done(name).length} of ${count} marks settled in ${ms} ms; ${waitingNow(name)} wait, ${runningNow(name)} run`);
}
const captures = (name: string, session: string) => {
  const folder = join(serverData, name, "traces", session);
  return existsSync(folder) ? readdirSync(folder).filter(item => /^capture-/.test(item)).sort().map(item => join(folder, item)) : [];
};
const sourceTexts = (dir: string) => (json(join(dir, "source.json")).paragraphs as Array<{ text: string }>).map(part => part.text);
const handbookIndex = (name: string) => read(join(run, "server/handbooks", name, "index.md"));

// The checks. Each runs to its end or to its first failure.
const TITLES: Record<number, string> = {
  1: "A ready mark with the switch off starts nothing: the send answers ready off, no mark file, no capture, no model call",
  2: "A ready mark with the switch on starts exactly one capture, and the handbook changes with no click: the proposal is accepted by the server",
  3: "A lost SessionEnd mark arrives later: Claude Code ends the hook during its 2 seconds, and the next send of the same agent sends the mark, and the session is captured",
  4: "Two ready marks of two projects at the same time both run, one after the other",
  5: "A ready mark during a running capture waits, then runs",
  6: "A second ready mark with no new messages starts nothing",
  7: "A conversation that continues after ended gets a second part with only the new messages",
  8: "A conversation of two days with a gap of hours stays one row",
  9: `A compaction summary never counts as new work and never counts toward the message count (${READY_COUNT})`,
  10: "An old discarded message is never captured again, and a discarded conversation starts nothing",
  11: "A refused capture (no first fact index, a lock) shows its message on the row and does not loop; the next mark tries again",
  12: "A client with no ready field shows no switch, and the core has no check of a client name",
  13: "Old claude-code/2 rows and packages still work as before",
  14: "The proof stays in its temporary folders and makes no model call",
  17: "A session says who sent it, and the Changes list and the home line say what gcontext did by itself (the viewer review, items 2, 6, and 11): the row has its agent, the header links to its card, the title stays the row title, Source details says Agent and File on the server, command tags fold into one line, Changes says gcontext, automatic with no Undo, and the catalog has the count and the last change",
  16: "The switch says what it does (the viewer review, item 3): under You allow, Capture and accept by itself, off: you capture and accept each session in Sessions; on: gcontext captures and accepts with no review, model calls run on the server, and the triggers of client.json; no other switch speaks of model calls",
  15: "The viewer shows what gcontext did by itself: Accepted by gcontext with the reason and the agent in the dock, part N of M, auto on the row, the failed message on the row (the viewer review, item 1)",
};
type Result = { ok: boolean; notes: string[]; error?: string };
const results = new Map<number, Result>();
async function check(n: number, body: (note: (text: string) => void) => Promise<void>) {
  const notes: string[] = [];
  try { await body(text => notes.push(text)); results.set(n, { ok: true, notes }); }
  catch (error) { results.set(n, { ok: false, notes, error: message(error) }); }
}
const ensure = (ok: unknown, text: string) => { if (!ok) throw new Error(text); };

let server: { child: ChildProcess; output: () => string } | undefined;
const commands: Record<string, { stop: string; end: string; compact: string }> = {};
const hookOf = (settings: any, event: string) => (settings.hooks[event] as any[]).flatMap(group => group.hooks).map((item: any) => String(item.command)).find(command => command.includes("/records/"))!;
const switchTo = async (name: string, agent: string, on: boolean) => {
  const reply = await workspace("agent-automatic", { instance: name, agent, on });
  ensure(!reply?.error && reply.on === on, `the switch of ${name}/${agent}: ${JSON.stringify(reply)}`);
};
try {
  // gcontext serve, then gcontext connect in each project.
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(port)], { cwd: run, env: serverEnv, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  server = { child, output: () => output };
  for (let i = 0; ; i++) {
    if (child.exitCode !== null || i > 600) throw new Error(`gcontext serve did not start: ${output.slice(0, 600)}`);
    try { if ((await fetch(`${base}/`)).status === 200) break; } catch { /* not yet */ }
    await sleep(100);
  }
  for (const name of ["alpha", "beta", "gamma"]) {
    const connected = cli(macEnv, projects[name]!, "connect", base, name, "--agent", `${name}-mac`);
    if (connected.code !== 0) throw new Error(`gcontext connect ${name}: ${connected.stderr}`);
    const settings = json(join(projects[name]!, ".claude/settings.local.json"));
    commands[name] = { stop: hookOf(settings, "Stop"), end: hookOf(settings, "SessionEnd"), compact: hookOf(settings, "PreCompact") };
  }
  const send = (name: string, session: string, hook: "stop" | "end" | "compact", kill?: number) =>
    sh(commands[name]![hook], hookInput(name, session, hook === "stop" ? "Stop" : hook === "end" ? "SessionEnd" : "PreCompact"), projects[name]!, kill);

  await check(1, async note => {
    write(record("alpha", "a-off"), turn("alpha", "a-off", "Plan the tide page.", "2026-11-10T08:00:00.000Z"));
    const sent = await send("alpha", "a-off", "end");
    ensure(sent.code === 0, `the SessionEnd hook: ${sent.code} ${sent.stderr}`);
    ensure(read(stored("alpha", "a-off")) === read(record("alpha", "a-off")), "the record did not arrive");
    await sleep(2500);
    ensure(!list(join(serverData, "alpha", "ready")).length && !done("alpha").length && !existsSync(join(serverData, "alpha", "ready", "running")), "a mark was kept with the switch off");
    ensure(!captures("alpha", "a-off").length && modelCalls() === 0, "a capture ran with the switch off");
    const card = (await workspace("connection", { instance: "alpha" })).blocks.find((block: any) => block.key === "agent:alpha-mac");
    ensure(card?.automatic?.on === false && card.automatic.reasons.length === 3, `the card has no switch, or it is on: ${JSON.stringify(card?.automatic)}`);
    note(`The SessionEnd hook sent the record with ?ready=ended. The switch is off by default (the card: ${JSON.stringify(card.automatic)}), so the server kept no mark: no file in ready/, no capture, no model call.`);
  });

  await check(2, async note => {
    await switchTo("alpha", "alpha-mac", true);
    ensure(json(join(serverData, "alpha/agents/alpha-mac.json")).automatic === true, "the agent file has no automatic: true");
    const before = handbookIndex("alpha");
    write(record("alpha", "a1"), turn("alpha", "a1", "Add the tide cache.", "2026-11-11T09:00:00.000Z"));
    await send("alpha", "a1", "end");
    const marks = await settled("alpha", 1);
    const parts = captures("alpha", "a1");
    ensure(parts.length === 1, `${parts.length} captures of a1, not 1`);
    ensure(json(join(parts[0]!, "automatic.json")).reason === "ended", "the capture has no automatic.json with the reason ended");
    ensure(json(join(parts[0]!, "addition/status.json")).status === "accepted", `the proposal is ${json(join(parts[0]!, "addition/status.json")).status}, not accepted`);
    ensure(handbookIndex("alpha") !== before && handbookIndex("alpha").includes("The tide cache keeps the data for 6 hours."), "the handbook did not change");
    ensure(marks[0].result.state === "captured" && marks[0].result.status === "accepted", `the mark: ${JSON.stringify(marks[0].result)}`);
    const row = await rowOf("alpha", "a1");
    ensure(row?.captures?.length === 1 && row.captures[0].automatic === "automatic, the conversation ended" && row.captures[0].result === "accepted, 1 file", `the row: ${JSON.stringify(row?.captures)}`);
    note(`One mark, one capture (${parts[0]!.split("/traces/")[1]}), accepted by the server: index.md has the new line. The row says "${row.captures[0].automatic}", "${row.captures[0].result}". Model calls: ${modelCalls()}.`);
  });

  await check(3, async note => {
    const doneBefore = done("alpha").length;
    write(record("alpha", "a-lost"), turn("alpha", "a-lost", "Name the tide stations.", "2026-11-11T10:00:00.000Z"));
    // Claude Code ends the SessionEnd hook after 0.5 s, during its 2 seconds of wait: nothing reaches the server.
    await send("alpha", "a-lost", "end", 500);
    const pending = join(tmp, "gcontext-ready", "a-lost.end");
    ensure(read(pending).trim().split("\n")[0]?.endsWith("/records/alpha/alpha-mac"), `no unsent end mark on the Mac: ${read(pending)}`);
    await sleep(2500);
    ensure(!existsSync(stored("alpha", "a-lost")) && done("alpha").length === doneBefore, "the killed hook still sent");
    // The next conversation of the same agent: its first answer, a Stop hook with few messages, sends the lost mark.
    write(record("alpha", "a-next"), line("alpha", "a-next", "user", "Hello.", "2026-11-11T11:00:00.000Z"));
    await send("alpha", "a-next", "stop");
    const marks = await settled("alpha", doneBefore + 1);
    const last = marks.at(-1);
    ensure(last.reason === "ended" && last.file.endsWith("a-lost.jsonl") && last.result.status === "accepted", `the mark: ${JSON.stringify(last)}`);
    ensure(captures("alpha", "a-lost").length === 1 && read(pending) === "", "a-lost is not captured, or its end file is not empty");
    ensure(!captures("alpha", "a-next").length, "the Stop of a-next with one message started a capture");
    note(`The killed SessionEnd hook left ${pending} with the record address. The Stop hook of the next conversation sent the record of a-lost with ready=ended, emptied the file, and the server captured a-lost and accepted it. a-next got no mark: 1 message, under ${READY_COUNT}.`);
  });

  await check(4, async note => {
    await switchTo("beta", "beta-mac", true);
    const alphaBefore = done("alpha").length;
    write(record("alpha", "a2"), turn("alpha", "a2", "Sort the harbors.", "2026-11-12T09:00:00.000Z"));
    write(record("beta", "b1"), turn("beta", "b1", "Draw the tide curve.", "2026-11-12T09:00:00.000Z"));
    await Promise.all([send("alpha", "a2", "end"), send("beta", "b1", "end")]);
    const [alpha, beta] = [(await settled("alpha", alphaBefore + 1)).at(-1), (await settled("beta", 1)).at(-1)];
    ensure(alpha.result.status === "accepted" && beta.result.status === "accepted", `the marks: ${JSON.stringify([alpha.result, beta.result])}`);
    const [first, second] = [alpha, beta].sort((x, y) => x.result.ended.localeCompare(y.result.ended));
    const startOf = (mark: any) => json(join(mark.result.dir, "trace.json")).startedAt as string;
    ensure(startOf(second) >= first.result.ended, `the second capture started at ${startOf(second)}, before the first ended at ${first.result.ended}`);
    note(`Both marks ran: ${first.handbook} ended ${first.result.ended}, then ${second.handbook} started ${startOf(second)}. One capture at a time for the whole server.`);
  });

  await check(5, async note => {
    const before = done("alpha").length;
    write(record("alpha", "a3"), turn("alpha", "a3", "Add the moon phase.", "2026-11-12T10:00:00.000Z"));
    write(record("alpha", "a4"), turn("alpha", "a4", "Add the wind.", "2026-11-12T10:00:00.000Z"));
    await send("alpha", "a3", "end");
    for (const end = Date.now() + 20000; !runningNow("alpha") && Date.now() < end;) await sleep(20);
    ensure(runningNow("alpha") === 1, "the capture of a3 did not start");
    // The send of a4 as the hook makes it, with no wait of 2 seconds, so it comes while a3 runs.
    const form = new FormData();
    form.set("input", JSON.stringify(hookInput("alpha", "a4", "SessionEnd")));
    form.set("record", new Blob([read(record("alpha", "a4"))]), "a4.jsonl");
    const sentA4 = await (await fetch(`${base}/records/alpha/alpha-mac?ready=ended`, { method: "POST", body: form })).json();
    ensure(sentA4.ready === "queued", `the send of a4: ${JSON.stringify(sentA4)}`);
    const during = { waiting: waitingNow("alpha"), running: runningNow("alpha") };
    ensure(during.running === 1 && during.waiting === 1, `during the capture of a3: ${JSON.stringify(during)}`);
    const marks = (await settled("alpha", before + 2)).slice(-2);
    ensure(marks[0].file.endsWith("a3.jsonl") && marks[1].file.endsWith("a4.jsonl") && marks.every((mark: any) => mark.result.status === "accepted"), `the marks: ${JSON.stringify(marks.map((mark: any) => [mark.file, mark.result]))}`);
    note(`The mark of a4 came while a3 ran: ${during.running} running, ${during.waiting} waiting. Then a4 ran, and both were accepted.`);
  });

  await check(6, async note => {
    const before = done("alpha").length, callsBefore = modelCalls(), parts = captures("alpha", "a1").length;
    await send("alpha", "a1", "end");
    const mark = (await settled("alpha", before + 1)).at(-1);
    ensure(mark.result.state === "nothing" && captures("alpha", "a1").length === parts && modelCalls() === callsBefore, `the second mark: ${JSON.stringify(mark.result)}`);
    note(`A second ended mark of a1 with no new message: "${mark.result.error}". No capture, no model call.`);
  });

  await check(7, async note => {
    const before = done("alpha").length;
    append("alpha", "a1", turn("alpha", "a1", "Keep the cache on disk.", "2026-11-12T15:00:00.000Z"));
    await send("alpha", "a1", "end");
    await settled("alpha", before + 1);
    const parts = captures("alpha", "a1");
    ensure(parts.length === 2, `${parts.length} captures of a1, not 2`);
    const texts = sourceTexts(parts[1]!), context = (json(join(parts[1]!, "source.json")).context ?? []).map((part: any) => part.text);
    ensure(texts.length === 2 && texts[0]!.startsWith("Keep the cache on disk.") && !texts.some(text => text.startsWith("Add the tide cache.")), `the second part took: ${JSON.stringify(texts)}`);
    ensure(context.some((text: string) => text.startsWith("Add the tide cache.")), "the second part has no earlier context");
    const row = await rowOf("alpha", "a1");
    ensure(row?.captures?.length === 2 && row.captures.every((part: any) => part.automatic === "automatic, the conversation ended"), `the row: ${JSON.stringify(row?.captures)}`);
    note(`Part 2 of a1 took only the new messages: ${JSON.stringify(texts)}, with ${context.length} earlier messages as context. The row has 2 parts.`);
  });

  await check(8, async note => {
    const before = done("alpha").length;
    write(record("alpha", "a-days"), turn("alpha", "a-days", "Start the harbor list.", "2026-11-12T08:00:00.000Z"));
    await send("alpha", "a-days", "stop");
    append("alpha", "a-days", turn("alpha", "a-days", "Finish the harbor list.", "2026-11-13T19:00:00.000Z"));
    await send("alpha", "a-days", "end");
    await settled("alpha", before + 1);
    const listed = (await rows("alpha")).filter(row => row.name === "a-days");
    ensure(listed.length === 1 && listed[0].state === "done" && listed[0].parts === 4, `the rows of a-days: ${JSON.stringify(listed.map(row => [row.name, row.state, row.parts]))}`);
    ensure(captures("alpha", "a-days").length === 1 && sourceTexts(captures("alpha", "a-days")[0]!).length === 4, "a-days is not one capture of its 4 messages");
    note(`a-days has messages on 12 Nov 08:00 and 13 Nov 19:00, a gap of 35 hours: one row, state ${listed[0].state}, ${listed[0].parts} entries, one capture of all of them.`);
  });

  await check(9, async note => {
    const summary = (at: string) => line("alpha", "a-long", "user", "This session is being continued from a previous conversation. Summary of old work.", at, { isCompactSummary: true, isVisibleInTranscriptOnly: true });
    // READY_COUNT - 1 main messages and 10 compaction summaries: no count mark.
    let text = "";
    for (let i = 0; i < READY_COUNT - 1; i++) text += line("alpha", "a-long", i % 2 ? "assistant" : "user", `Step ${i}. ${QUOTE}`, `2026-11-13T08:${String(Math.floor(i / 2)).padStart(2, "0")}:00.000Z`);
    for (let i = 0; i < 10; i++) text += summary(`2026-11-13T09:${String(i).padStart(2, "0")}:00.000Z`);
    write(record("alpha", "a-long"), text);
    const before = done("alpha").length;
    await send("alpha", "a-long", "stop");
    await sleep(2500);
    ensure(done("alpha").length === before && !waitingNow("alpha") && !captures("alpha", "a-long").length, "the summaries counted toward the count");
    append("alpha", "a-long", line("alpha", "a-long", "user", `One more. ${QUOTE}`, "2026-11-13T10:00:00.000Z"));
    await send("alpha", "a-long", "stop");
    const mark = (await settled("alpha", before + 1)).at(-1);
    ensure(mark.reason === "count" && mark.result.status === "accepted", `the count mark: ${JSON.stringify(mark)}`);
    const texts = sourceTexts(captures("alpha", "a-long")[0]!);
    ensure(texts.length === READY_COUNT && !texts.some(text => text.includes("Summary of old work")), `the capture took ${texts.length} parts, or a summary`);
    // A compaction: PreCompact sends the mark compacted; the summary after it is no new work.
    append("alpha", "a-long", summary("2026-11-13T11:00:00.000Z") + line("alpha", "a-long", "user", `After the compaction. ${QUOTE}`, "2026-11-13T11:05:00.000Z"));
    await send("alpha", "a-long", "compact");
    const compacted = (await settled("alpha", before + 2)).at(-1);
    const second = captures("alpha", "a-long")[1];
    ensure(compacted.reason === "compacted" && compacted.result.status === "accepted" && second && JSON.stringify(sourceTexts(second)) === JSON.stringify([`After the compaction. ${QUOTE}`]), `the compaction mark: ${JSON.stringify(compacted.result)}`);
    const row = await rowOf("alpha", "a-long");
    ensure(row.captures.map((part: any) => part.automatic).join(" | ") === `automatic, after ${READY_COUNT} new messages | automatic, after compaction`, `the row: ${JSON.stringify(row.captures)}`);
    note(`${READY_COUNT - 1} messages and 10 summaries: no mark. One more message: the mark count, and a capture of the ${READY_COUNT} messages with no summary. Then PreCompact: the mark compacted, and a part with only the message after it. The row: ${row.captures.map((part: any) => part.automatic).join("; ")}.`);
  });

  await check(10, async note => {
    // a-old: a conversation with an old claude-code/2 discard mark on its first cut (8:00), and new messages 3 hours later.
    write(record("alpha", "a-old"), turn("alpha", "a-old", "Old discarded work.", "2026-11-13T08:00:00.000Z"));
    await send("alpha", "a-old", "stop");
    const input = (await workspace("catalog", {})).instances.find((item: any) => item.name === "alpha").inputs[0];
    write(join(serverData, "alpha/capture-inputs.json"), JSON.stringify([{ id: input.id, discarded: ["a-old.jsonl#20261113T080000Z"] }]));
    append("alpha", "a-old", turn("alpha", "a-old", "New work after the break.", "2026-11-13T11:00:00.000Z"));
    const before = done("alpha").length;
    await send("alpha", "a-old", "end");
    await settled("alpha", before + 1);
    const texts = sourceTexts(captures("alpha", "a-old")[0]!);
    ensure(texts.length === 2 && texts[0]!.startsWith("New work after the break.") && !texts.some(text => text.startsWith("Old discarded work.")), `the capture took: ${JSON.stringify(texts)}`);
    // A conversation discarded on the page: its mark starts nothing.
    write(record("alpha", "a-gone"), turn("alpha", "a-gone", "Work that the person discards.", "2026-11-13T12:00:00.000Z"));
    await send("alpha", "a-gone", "stop");
    const discarded = await workspace("discard", { instance: "alpha", input: input.id, path: join(input.location, "a-gone.jsonl"), discarded: true });
    ensure(!discarded.error, `discard: ${discarded.error}`);
    const callsBefore = modelCalls();
    await send("alpha", "a-gone", "end");
    const mark = (await settled("alpha", before + 2)).at(-1);
    ensure(mark.result.state === "nothing" && !captures("alpha", "a-gone").length && modelCalls() === callsBefore, `the mark of a-gone: ${JSON.stringify(mark.result)}`);
    note(`a-old: the old discard mark of its 8:00 cut kept "Old discarded work." out; the capture took ${JSON.stringify(texts)}. a-gone, discarded on the page: "${mark.result.error}", no capture.`);
  });

  await check(11, async note => {
    // gamma: a file with information and no fact index. The capture stops before any model call.
    await switchTo("gamma", "gamma-mac", true);
    write(record("gamma", "g1"), turn("gamma", "g1", "Name the harbor pages.", "2026-11-13T09:00:00.000Z"));
    const callsBefore = modelCalls();
    await send("gamma", "g1", "end");
    const marks = await settled("gamma", 1);
    ensure(marks[0].result.state === "failed" && /no fact index/.test(marks[0].result.error), `the mark: ${JSON.stringify(marks[0].result)}`);
    await sleep(3000);
    ensure(done("gamma").length === 1 && !waitingNow("gamma") && modelCalls() === callsBefore, "the refused capture ran again");
    const row = await rowOf("gamma", "g1");
    ensure(row?.automatic?.error === marks[0].result.error && row.automatic.words === "the conversation ended", `the row: ${JSON.stringify(row?.automatic)}`);
    // alpha: a lock of another process. Refused, no loop; the next mark after the lock goes runs.
    const lock = join(serverData, "alpha/lock");
    write(lock, JSON.stringify({ pid: 1, time: new Date().toISOString() }));
    write(record("alpha", "a-lock"), turn("alpha", "a-lock", "Check the lock.", "2026-11-13T13:00:00.000Z"));
    const before = done("alpha").length;
    await send("alpha", "a-lock", "end");
    const locked = (await settled("alpha", before + 1)).at(-1);
    ensure(locked.result.state === "failed" && /locked/.test(locked.result.error), `the mark under the lock: ${JSON.stringify(locked.result)}`);
    await sleep(3000);
    ensure(done("alpha").length === before + 1 && !waitingNow("alpha"), "the refused capture ran again");
    const lockedRow = await rowOf("alpha", "a-lock");
    ensure(lockedRow?.automatic?.error === locked.result.error, `the row under the lock: ${JSON.stringify(lockedRow?.automatic)}`);
    renameSync(lock, join(run, "lock-moved-aside"));
    await send("alpha", "a-lock", "end");
    const again = (await settled("alpha", before + 2)).at(-1);
    ensure(again.result.status === "accepted" && !(await rowOf("alpha", "a-lock")).automatic, `the next mark: ${JSON.stringify(again.result)}`);
    note(`gamma: "${marks[0].result.error}" on the row, one mark, no model call, no second try. alpha under a lock: "${locked.result.error}" on the row, no second try. After the lock went, the next ended mark captured a-lock, and the row has no failure.`);
  });

  await check(15, async note => {
    // The production components of the viewer, rendered on the server from the rows of this run. No browser.
    const a1 = await rowOf("alpha", "a1"), g1 = await rowOf("gamma", "g1");
    ensure(a1?.captures?.length === 2 && g1?.automatic, `the rows: ${JSON.stringify({ a1: a1?.captures, g1: g1?.automatic })}`);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let auto = "", manual = "", rowsHtml = "", place: unknown = null, words = "";
    try {
      const page = await vite.ssrLoadModule("/src/capture-page.tsx");
      const screens = await vite.ssrLoadModule("/src/session-inspection.tsx");
      const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
      const first = a1.captures[0], at = json(join(first.dir, "addition/status.json")).at ?? first.time;
      auto = renderToStaticMarkup(h(page.DecidedState, { outcome: { word: "Accepted", kind: "accepted" }, part: first, at, rejection: "" }));
      manual = renderToStaticMarkup(h(page.DecidedState, { outcome: { word: "Accepted", kind: "accepted" }, part: { ...first, automatic: undefined, reason: undefined, agent: undefined }, at, rejection: "" }));
      place = screens.partPlace(a1, first.dir);
      words = screens.partWords(first);
      const traces = join(serverData, "alpha/traces");
      rowsHtml = renderToStaticMarkup(h(shell.SessionList, { rows: [a1, g1], total: 2, todo: 1, filter: "all", onFilter: () => undefined, query: "", onQuery: () => undefined, maps: [],
        route: { screen: "instance", instance: traces }, open: () => undefined, loading: false, error: null, retry: () => undefined }));
    } finally { await vite.close(); }
    const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
    ensure(/Accepted by gcontext, \d/.test(plain(auto)) && plain(auto).includes("Automatic: the conversation ended. Agent: alpha-mac.") && auto.includes("data-decided-by=\"gcontext\""), `the dock of an automatic part: ${plain(auto)}`);
    ensure(/Accepted by you, \d/.test(plain(manual)) && !plain(manual).includes("Automatic"), `the dock of a part by hand: ${plain(manual)}`);
    ensure(JSON.stringify(place) === JSON.stringify({ at: 1, of: 2 }) && words === "Automatic: the conversation ended. Accepted, 1 file.", `the part: ${JSON.stringify(place)} ${words}`);
    const autoMarks = (rowsHtml.match(/data-auto-mark=""/g) ?? []).length;
    ensure(autoMarks === 2 && plain(rowsHtml).includes(`Automatic capture failed. ${g1.automatic.error}`), `the rows: ${autoMarks} auto marks; ${plain(rowsHtml)}`);
    note(`The dock of part 1 of a1: "${plain(auto)}". A part by hand: "${plain(manual)}". The meta line: part ${(place as any).at} of ${(place as any).of}; the History menu line: "${words}".`);
    note(`The rows: a1 and g1 each carry "auto" next to the time, and g1 shows "Automatic capture failed. ${g1.automatic.error}"`);
  });

  await check(17, async note => {
    const a1 = await rowOf("alpha", "a1");
    ensure(a1?.agent?.id === "alpha-mac" && a1.agent.label && a1.agent.client === "Claude Code", `the agent of a1: ${JSON.stringify(a1?.agent)}`);
    const changes = await workspace("handbook-changes", { instance: "alpha" });
    const autoRows = (changes.rows ?? []).filter((row: any) => row.who === "automatic");
    ensure(autoRows.length >= 2 && autoRows.every((row: any) => row.agent === a1.agent.label && !row.change && row.session?.title) && autoRows.some((row: any) => a1.captures.some((part: any) => part.dir === row.session.dir)),
      `the Changes rows of alpha: ${JSON.stringify(changes).slice(0, 300)}`);
    const catalog = await workspace("catalog", {});
    const alpha = catalog.instances?.find((item: any) => item.name === "alpha");
    ensure(typeof alpha?.todo === "number" && alpha.last?.who === "automatic", `the catalog of alpha: ${JSON.stringify({ todo: alpha?.todo, last: alpha?.last })}`);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    const out: Record<string, string> = {};
    let title = "", historyTitle = "", fold: any = null;
    try {
      const screens = await vite.ssrLoadModule("/src/session-inspection.tsx");
      const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
      const views = await vite.ssrLoadModule("/src/direct-changes.tsx");
      const tags = await vite.ssrLoadModule("/src/command-tags.ts");
      const traces = join(serverData, "alpha/traces");
      out.meta = renderToStaticMarkup(h("div", null, h(screens.SessionMeta, { time: a1.started, messages: a1.parts, reader: "claude-code/3", agent: a1.agent, traces, last: null })));
      out.metaOpen = renderToStaticMarkup(h("div", null, h(screens.SessionMeta, { time: a1.started, messages: a1.parts, agent: a1.agent, traces, last: "2026-11-15T21:02:00.000Z" })));
      const source = { id: "s", paragraphs: [{ index: 0, text: "x", origin: "o" }], excluded: [] };
      out.details = renderToStaticMarkup(h(screens.SourceDetails, { source, reader: "claude-code/3", settings: null, path: "/srv/records/a1.jsonl", agent: a1.agent }));
      const commandText = "<local-command-caveat>The command below was run directly in Claude Code.</local-command-caveat>\n<command-name>/effort</command-name>\n<local-command-stdout>Set effort level to high</local-command-stdout>";
      fold = tags.commandFold(commandText);
      out.messages = renderToStaticMarkup(h(screens.Messages, { parts: [{ index: 0, text: commandText, origin: "o" }, { index: 1, text: "again almost full", origin: "o" }] }));
      title = shell.sessionTitle(a1);
      historyTitle = shell.rowTitleOf([a1])(a1.captures[0].dir);
      out.changes = renderToStaticMarkup(h(views.HandbookChangeList, { rows: autoRows, traces, busy: false, onOpen: () => undefined, onUndo: () => undefined }));
    } finally { await vite.close(); }
    const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/\s+/g, " ").trim();
    ensure(plain(out.meta!).endsWith(a1.agent.label) && !plain(out.meta!).includes("claude-code") && /href="#\/instance\?instance=[^"]*mode=connection&amp;agent=alpha-mac"/.test(out.meta!), `the header meta: ${out.meta}`);
    ensure(plain(out.metaOpen!).includes("open, last message"), `the open meta: ${plain(out.metaOpen!)}`);
    ensure(plain(out.details!).startsWith(`Source details Agent ${a1.agent.label} (Claude Code) File on the server /srv/records/a1.jsonl`) && plain(out.details!).includes("Messages in this part") && !plain(out.details!).includes("Reader"), `Source details: ${plain(out.details!)}`);
    ensure(fold?.line === "/effort, a Claude Code command (3 lines)" && fold.rest === "" && plain(out.messages!).includes("/effort, a Claude Code command (3 lines)") && !out.messages!.includes("local-command-caveat") && plain(out.messages!).includes("again almost full"),
      `the command fold: ${JSON.stringify(fold)} ${plain(out.messages!)}`);
    ensure(title && historyTitle === title && title === (a1.title || a1.first), `the titles: row ${title}, history ${historyTitle}`);
    ensure(plain(out.changes!).includes(`gcontext, automatic`) && plain(out.changes!).includes(title) && !out.changes!.includes("data-change-undo"), `the Changes rows: ${plain(out.changes!)}`);
    // The label of a connect agent is the name of the machine: the artifact says <label>.
    const hide = (text: string) => text.replaceAll(a1.agent.label, "<label>");
    note(hide(`a1: agent ${JSON.stringify(a1.agent)}, title "${title}" in the row and in Capture history. The header meta: "${plain(out.meta!)}", with the link to the card.`));
    note(hide(`Source details: "${plain(out.details!)}". The command fold: "${fold.line}".`));
    note(hide(`Changes of alpha: ${plain(out.changes!)}. The catalog: ${JSON.stringify({ todo: alpha.todo, last: alpha.last })}.`));
  });

  await check(12, async note => {
    const registered =await fetch(`${base}/agents/alpha`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "notes", client: "curl", does: "send" }) });
    ensure(registered.status === 200, `the register of curl: ${registered.status}`);
    const card = (await workspace("connection", { instance: "alpha" })).blocks.find((block: any) => block.key === "agent:notes");
    ensure(card && card.automatic === undefined, `the curl card has a switch: ${JSON.stringify(card?.automatic)}`);
    const refused = await workspace("agent-automatic", { instance: "alpha", agent: "notes", on: true });
    ensure(/no switch/.test(refused?.error ?? ""), `the switch of curl: ${JSON.stringify(refused)}`);
    const text = await fetch(`${base}/text/alpha/notes?ready=ended`, { method: "POST", body: "A note." });
    ensure(text.status === 201 && (await text.json()).ready === "off", "the text send with ready of curl");
    const bad = await fetch(`${base}/text/alpha/notes?ready=Not%20a%20word`, { method: "POST", body: "A note." });
    ensure(bad.status === 400, `a bad reason word: ${bad.status}`);
    const core = ["src/gateway/ready/marks.ts", "viewer/server/automatic.ts", "viewer/server/automatic-rows.ts", "src/gateway/server/records.ts", "src/gateway/server/text.ts", "viewer/src/agent-card.tsx"];
    // Comments and import lines (the path of the Claude Code reader of the core) do not count: a check by name is code.
    const named = core.filter(file => /claude-code|chat-copy|"curl"|connector/.test(read(join(repo, file)).replace(/\/\/.*$/gm, "").replace(/^import .*$/gm, "")));
    ensure(!named.length, `a core file names a client: ${named.join(", ")}`);
    const words = json(join(repo, "clients/claude-code/client.json")).ready;
    ensure(words.count === `after ${READY_COUNT} new messages`, `the words of count in client.json do not say ${READY_COUNT}: ${words.count}`);
    note(`The curl card has no switch, and the switch action refuses it. A text send of curl with ?ready=ended answers ready off. The core files ${core.join(", ")} name no client outside comments. client.json says "${words.count}", READY_COUNT is ${READY_COUNT}.`);
  });

  await check(16, async note => {
    const card = (await workspace("connection", { instance: "alpha" })).blocks.find((block: any) => block.key === "agent:alpha-mac");
    ensure(card?.automatic, `the card of alpha-mac has no switch: ${JSON.stringify(card?.automatic)}`);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let on = "", off = "";
    try {
      const cards = await vite.ssrLoadModule("/src/agent-card.tsx");
      const only = (value: boolean) => ({ key: card.key, automatic: { ...card.automatic, on: value }, ...(card.changeFiles && { changeFiles: { on: false } }), ...(card.copy && { copy: { on: false } }) });
      on = renderToStaticMarkup(h(cards.AllowGroup, { instance: "alpha", block: only(true), changed: () => undefined }));
      off = renderToStaticMarkup(h(cards.AllowGroup, { instance: "alpha", block: only(false), changed: () => undefined }));
    } finally { await vite.close(); }
    const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/\s+/g, " ").trim();
    const onText = "Capture and accept by itself on gcontext captures each session of this agent and accepts the changes. No review. Model calls run on the server. It starts when the conversation ends, after compaction, and after 100 new messages.";
    ensure(plain(on).startsWith(`You allow ${onText}`) && /data-automatic-switch="on"/.test(on) && (plain(on).match(/Model calls/g) ?? []).length === 1, `the switch on: ${plain(on)}`);
    ensure(plain(off).startsWith("You allow Capture and accept by itself off You capture and accept each session in Sessions.") && !plain(off).includes("Model calls"), `the switch off: ${plain(off)}`);
    note(`On: "${onText}" Off: "Capture and accept by itself off You capture and accept each session in Sessions." The words of the triggers come from ready of client.json.`);
  });

  await check(13, async note => {
    // A package that is not ended stays open by quietMinutes, as before.
    const open = { schema: 1, handbook: "inbox", session: "p1", agent: { name: "intake" }, sentAt: new Date().toISOString(), title: "An open package", ended: false,
      parts: [{ text: "overview: ok", origin: "tool", at: new Date().toISOString() }] };
    const put = await fetch(`${base}/packages/inbox/p1`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(open) });
    ensure(put.status === 201, `PUT /packages: ${put.status}`);
    const row = (await rows("inbox")).find(item => item.name === "p1");
    ensure(row?.state === "open" && row.status === "new", `the package row: ${JSON.stringify(row)}`);
    const proof = spawnSync("npm", ["run", "e2e:sessions"], { cwd: repo, encoding: "utf8", timeout: 300000 });
    ensure(proof.status === 0, `npm run e2e:sessions: ${proof.status} ${proof.stdout.slice(-600)}`);
    note(`A package with ended false shows as open, as before (quietMinutes of the package reader). npm run e2e:sessions passes: the old claude-code/2 capture, its discard and delete marks, and the old queued cut path.`);
  });

  await check(14, async note => {
    ensure(modelCalls() === 0 || read(calls).split("\n").filter(Boolean).every(entry => /\t(extract|operations)/.test(entry)), "a call that is not of the stub");
    ensure(!existsSync(join(repo, ".gcontext")) && serverEnv.GCONTEXT_DATA_DIR!.startsWith(run), "the data folder is outside the run folder");
    note(`Every call went to the stub runner (${modelCalls()} calls: extract and operations). The data folders are in ${run}.`);
  });
} catch (error) {
  results.set(0, { ok: false, notes: [], error: `the setup: ${message(error)}${server ? `\n${server.output().slice(-800)}` : ""}` });
} finally {
  if (server && server.child.exitCode === null) {
    const ended = new Promise(done => server!.child.once("exit", done));
    server.child.kill("SIGTERM");
    await Promise.race([ended, sleep(10000)]);
  }
}

const lines = ["# Automatic capture proof", "", "Run: `npm run e2e:automatic`. The real CLI runs `gcontext serve` with the stub runner and `gcontext connect` in temporary projects. The hook commands that connect writes run through /bin/sh with fake hook input. No model call.", ""];
const setup = results.get(0);
if (setup) lines.push(`FAIL: ${setup.error}`, "");
let failed = !!setup;
for (const [n, title] of Object.entries(TITLES)) {
  const result = results.get(Number(n));
  if (!result?.ok) failed = true;
  lines.push(`${result?.ok ? "PASS" : "FAIL"}  ${n}. ${title}`);
  for (const text of result?.notes ?? []) lines.push(`      ${text}`);
  if (result?.error) lines.push(`      ${result.error}`);
}
lines.push("", `Run folder: ${run}`, "");
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/automatic-capture.md"), lines.join("\n"));
console.log(lines.join("\n"));
process.exitCode = failed ? 1 : 0;
