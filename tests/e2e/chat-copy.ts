import { makeTempRun } from "./tmp-run.mjs";
// The proof of "Any chat app": the client chat-copy, "Chat app, copy and
// paste" (clients/chat-copy/client.json). It is a normal client (the maintainer, 2026-11-13: "another client"): a person adds an agent
// of it with a name, for example ChatGPT, and the block of that agent has the template of every client plus its actions:
// copy the handbook, copy the report prompt, paste the report. Nothing to
// download.
//
// The ways it can fail, written before the code. Each one is a check below.
// The handbook text (GET /chat/<name>/<agent>/start):
//  1. It misses the purpose, the root guide, a folder guide, or how to read it; or it says that the files are in an
//     attachment.
//  2. A file has no FILE: line, or two files run together, or the guides do not come first, or the other files are not
//     in path order.
//  3. A file is cut in the middle.
//  4. The text is over the budget. One allowed exception: a set of guides larger than the budget.
//  5. The guides are left out when the budget is small.
//  6. The left-out list is missing or wrong, or it shows when every file fits.
//  7. An exclude path, a hidden file, or a link out of the handbook goes into the text or the left-out list.
// The report prompt (GET /chat/<name>/<agent>/report):
//  8. It has a {{...}} blank left, or misses the keep, drop, or writing lines of rules.md.
//  9. A handbook with no rules.md, or with no folder guides, breaks the handbook text or the prompt.
// The client and its agents:
// 10. Add an agent with a name fails, gives a bad ID, replaces an agent that exists, takes an empty name, or takes a
//     client with no actions (a client of a command).
// 11. The added agent is not of the client chat-copy, or does not read and send.
// 12. The addresses of an agent: an agent that did not register gets the text; a copy is logged for another agent, or
//     not at all; the report prompt is logged; the old addresses /chat/<name>/start and /chat/<name>/send still answer.
// 13. The report through POST /text/<name>/<agent> fails, shows in no list, or the row is not ready to capture.
// 14. The block of the agent misses its actions (with <name> and <agent> filled), the fit of the handbook text, the two
//     calls with their seen times, or the test texts of the Test.
// 15. A handbook with no agent of chat-copy shows a chat block anyway (the special block of before).
// 16. The client file has no actions, or the built page lacks the steps, the status texts, the always visible Add an
//     agent with its cards, or the name field; or it still has the button + Add an agent, a download, or the old block.
// 17. New handbook does not pick chat-copy at the start, or the cards do not offer it.
// 18. A handbook with evidence in its settings: the block must say that it takes no text, and the send must refuse it
//     and write nothing.
// 19. An agent of chat-copy hides the package inbox block of team-brain or the local block of a local handbook.
// 20. gcontext viewer (a local handbook) has no addresses for the copy or the send, or its send takes a page of another
//     site.
// 21. The proof writes outside its temporary folders, or makes a model call.
// Remove an agent (DELETE /agents/<name>/<agent>, the maintainer: "can we add that we remove one also?"):
// 22. The remove deletes the sessions that the agent sent, or any file but its agent file and its log.
// 23. The removed agent can still copy the handbook or send.
// 24. The block of the removed agent stays, or the cards of Add an agent go.
// 25. An agent ID with "/" or "..", an unknown agent, or an unknown handbook removes something or answers 200.
// 26. A page of another site removes an agent through the browser of the person (a foreign Origin).
// 27. A count of the log that waits for its timer writes seen/<agent>.json again after the remove.
// 28. The block of a reader (Package inbox, Claude Code local folder) offers Remove, the built page has no confirm
//     step, or Remove does not work on gcontext viewer.
// The ways each client in its own folder can fail, written before
// the code:
// 29. gcontext viewer loses the /chat addresses, so a local handbook loses Copy the handbook, when they come through the
//     loader of client routes and the declared field local.
// 30. The fit line of the copy step goes away when it comes from the info address of the action in place of a fixed
//     /chat compare.
// 31. New handbook stops picking the chat app at the start when it reads pickFirst in place of the ID chat-copy.
// 32. The log counts a copy twice, or not at all, now that the chat route logs through the tools of the contract.
// 33. An agent of another client copies the handbook through /chat.
// The ways phase 2 (the chat app in clients/chat-copy/) can fail, written before the code:
// 34. The copy text or the report prompt changes when the prompt files move to clients/chat-copy/prompts/. The artifact
//     holds the whole texts: a diff of the artifact against the run before the move shows any change.
// 35. The core still needs the chat app: gcontext with a catalogue that has no chat-copy folder does not start, its
//     Connection tab fails, or /chat still answers the handbook text.
//
// The real CLI starts gcontext serve with the default budget of 40,000 characters, and then gcontext viewer with a small
// budget (GCONTEXT_CHAT_BUDGET, for the proof only), on a free port of 127.0.0.1 with temporary
// folders: the data folder, the handbooks folder, HOME, and the Claude folder. The calls of the page are plain HTTP
// requests. No capture, no Preanalyse, no model call.
//
//   npm run e2e:chat   writes tests/e2e/artifacts/chat-copy.md. Exit 0 only when every check passes.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const repo = resolve(".");
const run = makeTempRun("gcontext-chat-copy-");
const data = join(run, "data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const books = join(run, "handbooks"), claudeConfig = join(run, "claude-config");
const log: object[] = [];

const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const files = (folder: string) => existsSync(folder) ? readdirSync(folder).sort() : [];
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

for (const folder of [data, home, tmp, bin, books, claudeConfig]) mkdirSync(folder, { recursive: true });

// The real folders of the developer: the proof must not touch them.
const stamp = (folder: string) => existsSync(folder) ? `${statSync(folder).mtimeMs} ${readdirSync(folder).sort().join(",")}` : "absent";
const realFolders = [join(homedir(), ".gcontext"), join(homedir(), "gcontext-handbooks")];
const realBefore = realFolders.map(stamp);

// notes: a handbook with folders, guides, a folder with no guide, a rules.md with keep, drop, and writing lines, two
// exclude paths, hidden files, and a link out. Each file that is not a guide holds a marker: the start text must not.
const name = "notes", notes = join(books, name);
const RULES = [
  "# Rules of the handbook notes",
  "",
  "Agents: the person who plans the garden, in any chat app.",
  "Purpose: keep what a later chat needs to plan the garden.",
  "",
  "## Keep",
  "",
  "- plant-choice: A plant that we chose or dropped, with the reason.",
  "- soil-fact: A fact about the soil of a bed.",
  "",
  "## Drop",
  "",
  "- price: A price of one shop on one day.",
  "- small-talk: Talk that is not about the garden.",
  "",
  "## Writing",
  "",
  "- One bed per file.",
  "- Short sentences.",
  "",
].join("\n");
const handbookFiles: Record<string, string> = {
  "index.md": "# notes\n\nThe garden plan of the house. Folders:\n\n- beds/: one file for each bed.\n- tools/: how to use the tools.\n",
  "beds/index.md": "# Beds\n\nOne file for each bed of the garden.\n",
  "beds/north.md": "# North bed\n\nMARKER-NORTH: tomatoes, with basil at the edge.\n",
  "beds/south.md": "# South bed\n\nMARKER-SOUTH: clay soil, add sand in spring.\n",
  "tools/index.md": "# Tools\n\nHow to use each tool of the shed.\n",
  "tools/pump.md": "# Pump\n\nMARKER-PUMP: open the valve before the switch.",
  "misc/todo.md": "# To do\n\nMARKER-TODO: fix the fence.\n",
  "drafts/idea.md": "MARKER-DRAFT: a draft that is excluded.\n",
  "private.md": "MARKER-PRIVATE: an excluded file.\n",
  ".hidden.md": "MARKER-HIDDEN: a hidden file.\n",
  ".git/config": "MARKER-GIT\n",
  "beds/.cache.md": "MARKER-HIDDEN-2\n",
};
// Each file that is not a guide gets a longer text, so a small budget leaves out whole files.
for (const path of ["beds/north.md", "beds/south.md", "misc/todo.md", "tools/pump.md"]) handbookFiles[path] += `\n${"A line about this file, for its size. ".repeat(6).trim()}${path === "tools/pump.md" ? "" : "\n"}`;
for (const [path, text] of Object.entries(handbookFiles)) write(join(notes, path), text);
write(join(run, "outside/secret.md"), "MARKER-OUTSIDE: a file outside the handbook.\n");
symlinkSync(join(run, "outside/secret.md"), join(notes, "linked.md"));
symlinkSync(join(run, "outside"), join(notes, "linked-folder"));
const EXPECTED = ["beds/index.md", "beds/north.md", "beds/south.md", "index.md", "misc/todo.md", "tools/index.md", "tools/pump.md"];
const GUIDES = ["index.md", "beds/index.md", "tools/index.md"];
const OUT_MARKERS = ["MARKER-DRAFT", "MARKER-PRIVATE", "MARKER-HIDDEN", "MARKER-GIT", "MARKER-OUTSIDE", "drafts/", "private.md", ".hidden.md", "linked"];
write(join(data, name, "settings.json"), JSON.stringify({ handbook: notes, reader: { name: "package" }, exclude: ["drafts/", "private.md"] }, null, 2));
write(join(data, name, "rules.md"), RULES);

// big: a guide and 30 files of about 2,000 characters each: more than the default budget.
const BIG_FILES = Array.from({ length: 30 }, (_, i) => `docs/f${String(i + 1).padStart(2, "0")}.md`);
write(join(books, "big/index.md"), "# big\n\nThirty documents in docs/.\n");
for (const path of BIG_FILES) write(join(books, "big", path), `# ${path}\n\n${`BIG-${path} `.repeat(120)}\n`);
write(join(data, "big", "settings.json"), JSON.stringify({ handbook: join(books, "big"), reader: { name: "package" } }, null, 2));
write(join(data, "big", "rules.md"), "# Rules\n\nPurpose: test.\n\n## Keep\n\n- decision: A decision.\n");

// wide: one guide larger than the small budget, and one other file.
write(join(books, "wide/index.md"), `# wide\n\n${"A very long guide. ".repeat(200)}\n`);
write(join(books, "wide/a.md"), "# A\n\nMARKER-WIDE-A\n");
write(join(data, "wide", "settings.json"), JSON.stringify({ handbook: join(books, "wide"), reader: { name: "package" } }, null, 2));

// bare: no rules.md, no guide at all.
write(join(books, "bare/a.md"), "# A\n\nMARKER-A\n");
write(join(books, "bare/sub/b.md"), "# B\n\nMARKER-B\n");
write(join(data, "bare", "settings.json"), JSON.stringify({ handbook: join(books, "bare"), reader: { name: "package" } }, null, 2));

// strict: evidence in its settings.
write(join(books, "strict/index.md"), "# strict\n");
write(join(data, "strict", "settings.json"), JSON.stringify({ handbook: join(books, "strict"), reader: { name: "package" }, evidence: { decision: ["user"] } }, null, 2));
write(join(data, "strict", "rules.md"), "# Rules\n\nPurpose: test.\n\n## Keep\n\n- decision: A decision.\n");

// team-brain: the reader package, one package, no agent.
const brain = "team-brain";
write(join(books, "team-brain/index.md"), "# team-brain\n\nThe brain of the team.\n");
write(join(data, brain, "settings.json"), JSON.stringify({ handbook: join(books, "team-brain"), reader: { name: "package" } }, null, 2));
write(join(data, brain, "rules.md"), "# Rules\n\nPurpose: the brain.\n\n## Keep\n\n- case: A support case and its fix.\n");
write(join(data, brain, "inbox/2026-11-05-b.json"), `${JSON.stringify({ schema: 1, handbook: brain, session: "2026-11-05-b", agent: { name: "team-brain" }, sentAt: "2026-11-05T12:00:00Z", ended: true,
  parts: [{ text: "report (done): two subscriptions", origin: "report", at: "2026-11-05T09:10:00Z" }] }, null, 2)}\n`);

// local: a handbook of gcontext init, with its project on this machine.
const localProject = join(run, "projects/local");
mkdirSync(localProject, { recursive: true });
write(join(books, "local/index.md"), "# local\n\nThe local handbook.\n");
write(join(data, "local", "settings.json"), JSON.stringify({ handbook: join(books, "local"), reader: { name: "claude-code", project: localProject } }, null, 2));
write(join(data, "local", "rules.md"), "# Rules\n\nPurpose: local work.\n\n## Keep\n\n- decision: A decision.\n");

// taken: an agent chatgpt of the client curl is there already.
write(join(books, "taken/index.md"), "# taken\n");
write(join(data, "taken", "settings.json"), JSON.stringify({ handbook: join(books, "taken"), reader: { name: "package" } }, null, 2));
write(join(data, "taken", "rules.md"), "# Rules\n\nPurpose: test.\n\n## Keep\n\n- decision: A decision.\n");
write(join(data, "taken", "agents/chatgpt.json"), `${JSON.stringify({ schema: 2, id: "chatgpt", label: "chatgpt", client: "curl", does: "send" }, null, 2)}\n`);
// script: an agent of the client curl that reads and sends. It may not copy the handbook through /chat (way 33).
write(join(data, "taken", "agents/script.json"), `${JSON.stringify({ schema: 2, id: "script", label: "script", client: "curl", does: "both" }, null, 2)}\n`);

// A fake claude command: it records each call. Nothing may call it.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });

const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const env: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: books, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-answers") };

type Reply = { status: number; body: string; json: any; headers: Record<string, string | string[] | undefined> };
function http(port: number, method: string, path: string, body?: string, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, agent: false, headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", part => chunks.push(part));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let value: any = null;
        try { value = JSON.parse(text); } catch { value = null; }
        log.push({ request: `${method} ${path}`, body: body?.slice(0, 200), status: res.statusCode, answer: text.slice(0, 400) });
        done({ status: res.statusCode ?? 0, body: text, json: value, headers: res.headers });
      });
    });
    req.on("error", fail);
    req.setTimeout(120000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}
const asJson = { "content-type": "application/json" };
const action = async (port: number, actionName: string, body: object): Promise<any> => (await http(port, "POST", `/workspace/${actionName}`, JSON.stringify(body), asJson)).json;
const connection = (port: number, handbook: string) => action(port, "connection", { instance: handbook });
const addAgent = (port: number, handbook: string, label: string, client = "chat-copy") => http(port, "POST", "/workspace/agent-add", JSON.stringify({ instance: handbook, client, label }), asJson);
const copyText = (port: number, handbook: string, agent: string, what: "start" | "report" = "start") => http(port, "GET", `/chat/${handbook}/${agent}/${what}`);
const sendReport = (port: number, handbook: string, agent: string, text: string, headers: Record<string, string> = {}) => http(port, "POST", `/text/${handbook}/${agent}`, text, { "content-type": "text/plain; charset=utf-8", ...headers });
// The line of the info address of the copy step (the action info of clients/chat-copy/client.json), and the line that
// the fit of the handbook text must give.
const infoLine = async (port: number, block: any) => { const reply = await http(port, "GET", block?.actions?.[0]?.info ?? "/none"); return reply.status === 200 ? reply.body : `${reply.status} ${reply.body}`; };
const fitText = (included: number, all: number) => included >= all ? `All ${all} ${all === 1 ? "file fits" : "files fit"}.`
  : `${included} of ${all} files fit in one paste. The chat does not see the other ${all - included}. When it needs one, it asks you, and you paste it from the Handbook tab.`;
const seenOf = (handbook: string, agent: string): any => { const file = join(data, handbook, "seen", `${agent}.json`); return existsSync(file) ? json(file).calls : undefined; };
const blockOf = (view: any, agent: string) => view?.blocks?.find((block: any) => block.key === `agent:${agent}`);
// The log is written at most once in 5 seconds for each agent (src/gateway/agents/seen.ts).
const FLUSH = 5600;

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
type Started = { child: ChildProcess; port: number };
async function start(command: "serve" | "viewer", extra: NodeJS.ProcessEnv = {}): Promise<Started> {
  const free = await freePort();
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), command, "--port", String(free)], { cwd: run, env: { ...env, ...extra }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext ${command} ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await http(free, "GET", "/")).status === 200) return { child, port: free }; } catch { await sleep(100); }
  }
  throw new Error(`gcontext ${command} did not answer: ${output.slice(0, 600)}`);
}
async function stop(started: Started | undefined) {
  if (!started || started.child.exitCode !== null) return;
  const ended = new Promise(done => started.child.once("exit", done));
  started.child.kill("SIGTERM");
  await Promise.race([ended, sleep(15000)]);
}

// The parts of a handbook text: the text before the first FILE: line, each file (a FILE: line starts one, and the text
// up to the next FILE: line is its body), and the left-out section: its paths and its last line, or null.
const LEFT_HEAD = "\n## Files not in this text\n";
const LEFT_LINE = "These files are not in this text. If you need one, ask me, and I paste it.";
function parseText(text: string): { head: string; files: Array<{ path: string; body: string }>; left: string[] | null; leftLine?: string } {
  const [main, after, ...more] = text.split(LEFT_HEAD);
  if (more.length) throw new Error("two left-out sections");
  const files: Array<{ path: string; body: string }> = [];
  let head = "";
  for (const line of main!.split("\n")) {
    const found = /^FILE: (.+)$/.exec(line);
    if (found) files.push({ path: found[1]!, body: "" });
    else if (files.length) files.at(-1)!.body += `${line}\n`;
    else head += `${line}\n`;
  }
  if (after === undefined) return { head, files, left: null };
  const rows = after.trim().split("\n");
  const leftLine = rows.pop();
  return { head, files, left: rows.filter((row) => row.trim()).map((row) => row.replace(/^- /, "")), leftLine };
}
const sameBody = (body: string, want: string) => body.replace(/\n+$/, "\n") === want.replace(/\n?$/, "\n");
const blanks = (text: string) => text.match(/\{\{[^}]*\}\}/g) ?? [];

// The checks of one handbook text against the files of its handbook. contents: the text of each file that the text may
// hold, by path. The guides come first (the root guide first), then the other files in path order, each one whole; the
// left-out list is exactly the rest, with its line, and only when a file is left out; the text is within the budget,
// unless only the guides are in and they are larger than the budget.
function validate(text: string, contents: Record<string, string>, budget: number): { included: string[]; left: string[]; over: boolean } {
  const parts = parseText(text);
  const paths = Object.keys(contents);
  const guides = paths.filter(path => path === "index.md" || path.endsWith("/index.md")).sort((a, b) => a === "index.md" ? -1 : b === "index.md" ? 1 : a < b ? -1 : 1);
  const others = paths.filter(path => !guides.includes(path)).sort((a, b) => a < b ? -1 : 1);
  const got = parts.files.map(file => file.path);
  ensure(isDeepStrictEqual(got.slice(0, guides.length), guides), `the guides first: ${JSON.stringify(got.slice(0, guides.length))}, want ${JSON.stringify(guides)}`);
  const count = got.length - guides.length;
  ensure(isDeepStrictEqual(got.slice(guides.length), others.slice(0, count)), `the other files in path order: ${JSON.stringify(got.slice(guides.length))}`);
  for (const file of parts.files) ensure(sameBody(file.body, contents[file.path]!), `${file.path} is cut or changed: ${JSON.stringify(file.body.slice(-120))}`);
  const rest = others.slice(count);
  if (rest.length) ensure(isDeepStrictEqual(parts.left, rest) && parts.leftLine === LEFT_LINE, `the left-out list: ${JSON.stringify(parts.left)} and "${parts.leftLine}", want ${JSON.stringify(rest)}`);
  else ensure(parts.left === null && !text.includes(LEFT_LINE), "a left-out section when every file fits");
  const over = text.length > budget;
  ensure(!over || count === 0, `the text has ${text.length} characters, over the budget of ${budget}, with ${count} files that are not guides`);
  ensure(text.includes("When the handbook does not answer the question, say so. Do not guess.") && !/attach/i.test(parts.head), `how to read: ${parts.head}`);
  ensure(!blanks(text).length, `a blank: ${blanks(text).join(", ")}`);
  return { included: got, left: rest, over };
}
const notesContents = Object.fromEntries(EXPECTED.map(path => [path, handbookFiles[path]!]));
const bigContents = Object.fromEntries([["index.md", read(join(books, "big/index.md"))], ...BIG_FILES.map(path => [path, read(join(books, "big", path))])]);
const wideContents = { "index.md": read(join(books, "wide/index.md")), "a.md": read(join(books, "wide/a.md")) };

type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "Add an agent with a name: ChatGPT gives the agent chatgpt of chat-copy that reads and sends, and Claude app gives claude-app; an empty name, a name with no letter, a name that is taken, and the client curl (a command) are refused and write nothing (ways 10, 11)",
  2: "The addresses of an agent: the handbook text and the report prompt of chatgpt answer; an agent that did not register gets 404; an agent of the client curl that reads gets 409; the old addresses /chat/<name>/start and /chat/<name>/send are gone (ways 12, 33)",
  3: "Default budget, all files fit: the handbook text of notes has the purpose, how to read it, the guides first (the root guide first), then every other file in path order, each one whole; no left-out section; no word of an attachment; within 40,000 characters (ways 1, 2, 3, 6)",
  4: "Default budget, too many files: the text of big stays within 40,000 characters, every file in it is whole, and the left-out list is exactly the files after the first one that does not fit, with its line (ways 3, 4, 6)",
  5: "The exclude paths, the hidden files, and the links out stay out of the text and the left-out list (way 7)",
  6: "The report prompt: each keep line, drop line, and writing rule of rules.md, the purpose, no {{ (way 8)",
  7: "A handbook with no rules.md and no guide: the handbook text and the report prompt work, with no {{ (way 9)",
  8: "The report through POST /text/notes/chatgpt keeps a session; the row shows in Sessions as new and done, ready to capture (way 13)",
  9: "The block of chatgpt: the client chat-copy, its three actions with the addresses of chatgpt, the info address of the copy step and its fit line (all 7 files), the two calls with their seen times from the log for chatgpt only, and the test texts of the Test; the report prompt and the fit line are not logged (ways 12, 14, 30, 32)",
  10: "A handbook with no agent of chat-copy has no chat block; its Add an agent offers chat-copy first, and New handbook gets chat-copy first (ways 15, 17)",
  11: "The client file and the built page: the actions of chat-copy, with the info address, pickFirst, the prefix /chat, and local; the page has the steps, the status texts, the info line, Add an agent with its cards and the name field, and New handbook picks the clients with pickFirst; no + Add an agent, no download, no old block, no ID chat-copy in the page (ways 16, 17, 31)",
  12: "A handbook with evidence: the block of its agent says that it takes no text, and the send gives 409 and writes nothing (way 18)",
  13: "team-brain with an agent of chat-copy keeps the package inbox block (way 19)",
  14: "A small budget on gcontext viewer: the guides of notes stay, the later files are left out whole, the left-out list is right, the text is within the budget, and the fit line of the block says so through the loader of client routes (ways 3, 4, 5, 6, 29, 30)",
  15: "A guide larger than the small budget: the guide goes in whole, every other file is in the left-out list; the text is over the budget, the one allowed exception (ways 4, 5)",
  16: "A local handbook on gcontext viewer: Add an agent writes the agent file, the handbook text and the send work, the local block stays, and a send with the Origin of another site gets 403 (ways 19, 20)",
  17: "The proof stays in its temporary folders and makes no model call (way 21)",
  18: "Remove on gcontext serve: the agent chatgpt of team-brain goes with its log, its session stays and still lists, its copy and its send are refused, its block goes, the package inbox block and the cards stay, and a count that waited does not write the log again (ways 22, 23, 24, 27)",
  19: "Remove refuses an ID with .. or /, an unknown agent, an unknown handbook, and a foreign Origin, and writes nothing (ways 25, 26)",
  20: "Remove on gcontext viewer: the agent of the local handbook goes, its session stays, the local block stays and has no Remove; the built page has the confirm step (way 28)",
  21: "gcontext serve with a copy of the catalogue that has no chat-copy folder: it starts, the Connection tab of notes works with the agent chatgpt as a block of an unknown client, Add an agent and New handbook offer no chat-copy, and /chat gives 404 (way 35)",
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
// Each agent that the proof adds on gcontext serve, by handbook, with its answer.
async function added(port: number, handbook: string, label: string): Promise<string> {
  const reply = await addAgent(port, handbook, label);
  ensure(reply.status === 200 && reply.json?.agent, `Add an agent ${label} to ${handbook}: ${reply.status} ${reply.body}`);
  return reply.json.agent;
}

const DEFAULT_BUDGET = 40_000;
const shown = { start: "", big: "", small: "", wide: "", report: "", bareStart: "", bareReport: "", block: "" };
let smallBudget = 0;
let serve: Started | undefined, viewer: Started | undefined;
try {
  serve = await start("serve");
  const port = serve.port;

  await check(1, async note => {
    const first = await addAgent(port, name, "ChatGPT");
    ensure(first.status === 200 && first.json?.agent === "chatgpt", `ChatGPT: ${first.status} ${first.body}`);
    const agent = json(join(data, name, "agents/chatgpt.json"));
    ensure(isDeepStrictEqual(agent, { schema: 2, id: "chatgpt", label: "ChatGPT", client: "chat-copy", does: "both" }), `the agent file: ${JSON.stringify(agent)}`);
    const second = await addAgent(port, name, "  Claude   app ");
    ensure(second.status === 200 && second.json?.agent === "claude-app" && json(join(data, name, "agents/claude-app.json")).label === "Claude app", `Claude app: ${second.status} ${second.body}`);
    const before = files(join(data, name, "agents"));
    const refused = [await addAgent(port, name, ""), await addAgent(port, name, "!!!"), await addAgent(port, name, "chatgpt"), await addAgent(port, name, "Script", "curl"), await addAgent(port, "taken", "ChatGPT")];
    ensure(refused.every(reply => reply.status === 400 && reply.json?.error), `the refusals: ${refused.map(reply => `${reply.status} ${reply.body}`).join("; ")}`);
    ensure(isDeepStrictEqual(files(join(data, name, "agents")), before) && json(join(data, "taken", "agents/chatgpt.json")).client === "curl", "a refused add wrote a file");
    note(`ChatGPT gives ${JSON.stringify(agent)}. "  Claude   app " gives claude-app with the label "Claude app".`);
    note(`Refused: ${refused.map(reply => reply.json.error).join(" | ")}`);
  });

  await check(2, async note => {
    const start = await copyText(port, name, "chatgpt");
    const report = await copyText(port, name, "chatgpt", "report");
    ensure(start.status === 200 && start.body.startsWith("# The handbook notes") && report.status === 200 && report.body.startsWith("The chat ends here."), `the texts: ${start.status} ${report.status}`);
    const nobody = await copyText(port, name, "nobody");
    ensure(nobody.status === 404 && /Register it first/.test(nobody.json?.error ?? "") && !seenOf(name, "nobody"), `an agent that did not register: ${nobody.status} ${nobody.body}`);
    const other = await copyText(port, "taken", "script");
    ensure(other.status === 409 && other.json?.error === "The agent script uses the client curl, not chat-copy." && !seenOf("taken", "script"), `an agent of curl: ${other.status} ${other.body}`);
    const old = [await http(port, "GET", `/chat/${name}/start`), await http(port, "POST", `/chat/${name}/send`, "A report.")];
    ensure(old.every(reply => reply.status === 404), `the old addresses: ${old.map(reply => `${reply.status} ${reply.body}`).join("; ")}`);
    ensure(!existsSync(join(data, name, "agents/chat.json")), "an agent chat was registered");
    note(`GET /chat/${name}/chatgpt/start: ${start.status}, ${start.body.length} characters. GET /chat/${name}/chatgpt/report: ${report.status}. An agent nobody: ${nobody.status} ${nobody.json.error} An agent of curl: ${other.status} ${other.json.error}`);
    note(`The old addresses: ${old.map(reply => reply.status).join(", ")}.`);
  });

  await check(3, async note => {
    const start = (await copyText(port, name, "chatgpt")).body;
    shown.start = start;
    ensure(start.includes("Purpose: keep what a later chat needs to plan the garden.") && start.includes("The handbook is below in this text."), "no purpose, or no line that the handbook is below");
    const result = validate(start, notesContents, DEFAULT_BUDGET);
    ensure(result.included.length === EXPECTED.length && !result.left.length, `the files: ${JSON.stringify(result)}`);
    note(`The text has ${start.length} characters and all ${result.included.length} files, in this order: ${result.included.join(", ")}.`);
  });

  await check(4, async note => {
    const agent = await added(port, "big", "ChatGPT");
    const text = (await copyText(port, "big", agent)).body;
    shown.big = text;
    const result = validate(text, bigContents, DEFAULT_BUDGET);
    ensure(!result.over && result.left.length && result.included.length > 1, `big: ${text.length} characters, ${JSON.stringify(result).slice(0, 300)}`);
    // The first left-out file would not fit: with it, the text would be over the budget.
    const next = bigContents[result.left[0]!]!;
    ensure(text.length + next.length + result.left[0]!.length + 8 > DEFAULT_BUDGET, "the first left-out file would fit");
    const bigView = await connection(port, "big");
    const block = blockOf(bigView, agent);
    const fit = await infoLine(port, block);
    ensure(block?.actions?.[0]?.info === `/chat/big/${agent}/fit` && fit === fitText(result.included.length, BIG_FILES.length + 1), `the fit line of the block: ${fit} ${JSON.stringify(block?.actions?.[0] ?? bigView).slice(0, 400)}`);
    note(`big: ${BIG_FILES.length + 1} files of ${Object.values(bigContents).reduce((sum: number, text) => sum + (text as string).length, 0)} characters. The text has ${text.length} characters: the guide and ${result.included.length - 1} files. Left out: ${result.left[0]} to ${result.left.at(-1)} (${result.left.length} files). The fit line says: ${fit}`);
  });

  await check(5, async note => {
    for (const marker of OUT_MARKERS) ensure(!shown.start.includes(marker), `${marker} in the handbook text`);
    note("Not in the text or the left-out list: drafts/ and private.md (exclude of settings.json), .hidden.md, .git/, beds/.cache.md (hidden), linked.md and linked-folder/ (links out).");
  });

  await check(6, async note => {
    const report = (await copyText(port, name, "chatgpt", "report")).body;
    shown.report = report;
    for (const line of ["plant-choice: A plant that we chose or dropped, with the reason.", "soil-fact: A fact about the soil of a bed.",
      "price: A price of one shop on one day.", "small-talk: Talk that is not about the garden.", "One bed per file.", "Short sentences.",
      "keep what a later chat needs to plan the garden"]) ensure(report.includes(line), `the report prompt misses: ${line}`);
    ensure(report.indexOf("plant-choice") < report.indexOf("price:"), "the drop lines come before the keep lines");
    ensure(!blanks(report).length, `a blank: ${blanks(report).join(", ")}`);
    note(`The report prompt has ${report.split("\n").length} lines.`);
  });

  await check(7, async note => {
    const agent = await added(port, "bare", "ChatGPT");
    const start = (await copyText(port, "bare", agent)).body, report = (await copyText(port, "bare", agent, "report")).body;
    ensure(!blanks(report).length && report.length > 200 && report.includes("bare"), `the report prompt of bare: ${report}`);
    const result = validate(start, { "a.md": "# A\n\nMARKER-A\n", "sub/b.md": "# B\n\nMARKER-B\n" }, DEFAULT_BUDGET);
    ensure(isDeepStrictEqual(result.included, ["a.md", "sub/b.md"]), `the files of bare: ${JSON.stringify(result)}`);
    shown.bareStart = start;
    shown.bareReport = report;
    note("bare has no rules.md, no index.md, and a folder with no guide. Its texts are in the artifact below.");
  });

  await check(8, async note => {
    const first = await sendReport(port, name, "chatgpt", "Topic: the north bed.\n\n- We chose tomatoes for the north bed, because it gets the most sun.\n");
    ensure(first.status === 201 && first.json?.state === "new", `the send: ${first.status} ${first.body}`);
    const rows = await action(port, "records", { instance: name });
    const row = Array.isArray(rows) && rows.find((item: any) => item.name === first.json.session);
    ensure(row && row.status === "new" && row.state === "done" && !row.error, `the row: ${JSON.stringify(row)}`);
    const kept = json(join(data, name, "text", `${first.json.session}.json`));
    ensure(kept.parts.length === 1 && kept.parts[0].origin === "text" && kept.ended === true && kept.agent.name === "ChatGPT", `the kept package: ${JSON.stringify(kept)}`);
    note(`The send answered ${first.status} ${first.body}. The row shows in Sessions as new and done, from the agent ChatGPT.`);
  });

  await check(9, async note => {
    await sleep(FLUSH);
    const seen = seenOf(name, "chatgpt");
    ensure(seen?.start?.count === 2 && seen?.send?.count === 1 && !seen?.read && !seenOf(name, "claude-app"), `the log of chatgpt: ${JSON.stringify(seen)}; of claude-app: ${JSON.stringify(seenOf(name, "claude-app"))}`);
    const view = await connection(port, name);
    const block = blockOf(view, "chatgpt");
    ensure(block && block.title === "ChatGPT" && block.client.id === "chat-copy" && !block.evidence, `the block: ${JSON.stringify(block).slice(0, 300)}`);
    ensure(isDeepStrictEqual(block.actions.map((item: any) => item.copy ?? item.paste), [`/chat/${name}/chatgpt/start`, `/chat/${name}/chatgpt/report`, `/text/${name}/chatgpt`]), `the actions: ${JSON.stringify(block.actions)}`);
    ensure(block.actions[0].info === `/chat/${name}/chatgpt/fit` && !block.actions[1].info && !block.actions[2].info, `the info addresses: ${JSON.stringify(block.actions.map((item: any) => item.info))}`);
    const fit = await infoLine(port, block);
    ensure(fit === fitText(EXPECTED.length, EXPECTED.length), `the fit line: ${fit}`);
    const again = blockOf(await connection(port, name), "chatgpt");
    ensure(again.calls[0].seen.count === block.calls[0].seen.count && again.calls[0].seen.count === 2, `the fit line was logged: ${JSON.stringify(again.calls[0].seen)}`);
    ensure(isDeepStrictEqual(block.calls.map((call: any) => `${call.method} ${call.address} ${call.does}`), [`GET /chat/${name}/chatgpt/start copies the handbook`, `POST /text/${name}/chatgpt sends a report`]), `the calls: ${JSON.stringify(block.calls)}`);
    ensure(block.calls.every((call: any) => call.seen && call.test && call.help) && block.calls[0].seen.from === "log", `the seen and test texts: ${JSON.stringify(block.calls)}`);
    ensure(view.blocks.filter((item: any) => item.client.id === "chat-copy").length === 2 && !view.blocks.some((item: any) => item.key === "chat-copy"), `the blocks: ${view.blocks.map((item: any) => item.key).join(", ")}`);
    shown.block = [`${block.title} · ${block.client.name}`, block.client.sentences,
      ...block.actions.map((item: any, i: number) => `${i + 1}. ${item.title} [${item.button}] ${item.copy ?? item.paste}${item.note ? ` · ${item.note}` : ""}${item.info ? ` · info ${item.info}: ${fit}` : ""}${item.after ? `\n   ${item.after}` : ""}`),
      ...block.calls.map((call: any) => `${call.method} ${call.address}  ${call.does}  ${call.seen ? `seen ${call.seen.count ?? ""} (${call.seen.from})` : "waiting"}  · test: ${call.test}`)].join("\n");
    note(`The log of chatgpt: ${JSON.stringify(seen)}. claude-app has no log: the copies of chatgpt count for chatgpt only.`);
  });

  await check(10, async note => {
    const view = await connection(port, "strict");
    ensure(!view.blocks.some((item: any) => item.client.id === "chat-copy"), `a chat block on strict: ${JSON.stringify(view.blocks)}`);
    ensure(view.clients[0]?.id === "chat-copy" && view.clients.some((client: any) => client.id === "curl"), `the clients of Add an agent: ${view.clients.map((client: any) => client.id).join(", ")}`);
    const cards = await action(port, "clients", {});
    ensure(cards.clients[0]?.id === "chat-copy", `the cards of New handbook: ${cards.clients.map((client: any) => client.id).join(", ")}`);
    note(`strict, with no agent, has the blocks [${view.blocks.map((item: any) => item.key).join(", ")}] and no chat block. Add an agent offers ${view.clients.map((client: any) => client.id).join(", ")}.`);
  });

  await check(11, async note => {
    const client = json(join(repo, "clients/chat-copy/client.json"));
    ensure(client.pick === true && client.actions?.length === 3 && client.actions[2].warn?.start === "# The handbook" && client.actions[0].info === "/chat/<name>/<agent>/fit", `the client file: ${JSON.stringify(client.actions)}`);
    ensure(client.pickFirst === true && client.prefix === "/chat" && client.local === true, `the declared fields: ${JSON.stringify({ pickFirst: client.pickFirst, prefix: client.prefix, local: client.local })}`);
    const assets = join(repo, "viewer/dist/assets");
    const script = files(assets).filter(file => file.endsWith(".js")).map(file => read(join(assets, file))).join("\n");
    for (const text of ["Add agent", "Name of the agent", "Sent. gcontext captures it now.", "to capture it.", "The copy failed. Select the text below, and copy it by hand.",
      "data-info", "handbook-start", "agent-add", "conn-steps"]) ensure(script.includes(text), `the built page has no ${text}`);
    for (const text of ["+ Add an agent", "Download the handbook file", "Copy and paste · any chat app", "ChatGPT Project", "\"chat-copy\"", "files fit", "Nothing changes before you accept them."]) ensure(!script.includes(text), `the built page still has "${text}"`);
    note(`The actions of clients/chat-copy/client.json: ${client.actions.map((item: any) => `${item.title} [${item.button}]`).join("; ")}. The built page holds the steps, the status texts, Add agent with the name field, the info line, and the Start box (Start a handbook picks no client card since 2026-11-16); no + Add an agent button, no download, and no ID chat-copy or fit words in the page: they come from the client file and its info address. pickFirst ${client.pickFirst}, prefix ${client.prefix}, local ${client.local}.`);
  });

  await check(12, async note => {
    const agent = await added(port, "strict", "ChatGPT");
    const block = blockOf(await connection(port, "strict"), agent);
    ensure(block?.evidence === true, `the block of strict: ${JSON.stringify(block)}`);
    const reply = await sendReport(port, "strict", agent, "A report.");
    ensure(reply.status === 409 && /evidence/.test(reply.json?.error ?? "") && !existsSync(join(data, "strict", "text")), `the send: ${reply.status} ${reply.body}`);
    note(`The send answered ${reply.status}: ${reply.json.error}`);
  });

  await check(13, async note => {
    const agent = await added(port, brain, "ChatGPT");
    const reply = await sendReport(port, brain, agent, "Topic: a support case.\n\n- A double charge comes from a retry of the webhook.\n");
    ensure(reply.status === 201, `the send: ${reply.status} ${reply.body}`);
    const view = await connection(port, brain);
    ensure(view.blocks.some((item: any) => item.key === "unregistered") && blockOf(view, agent), `the blocks: ${view.blocks.map((item: any) => item.key).join(", ")}`);
    note(`team-brain with the agent chatgpt has the blocks ${view.blocks.map((item: any) => item.key).join(", ")}.`);
  });

  // A snapshot of every file of a folder with its text, to show what a remove changed.
  const snapshot = (folder: string): Record<string, string> => {
    const out: Record<string, string> = {};
    const walk = (dir: string, prefix: string) => { for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name), `${prefix}${entry.name}/`); else out[`${prefix}${entry.name}`] = read(join(dir, entry.name));
    } };
    if (existsSync(folder)) walk(folder, "");
    return out;
  };

  await check(18, async note => {
    const agent = "chatgpt";
    await sleep(FLUSH);
    // A copy right before the remove: its count waits in memory for the timer of the log.
    ensure((await copyText(port, brain, agent)).status === 200, "the copy before the remove");
    ensure((await copyText(port, brain, agent)).status === 200, "the second copy before the remove");
    const before = snapshot(join(data, brain));
    const reply = await http(port, "DELETE", `/agents/${brain}/${agent}`);
    ensure(reply.status === 200 && reply.json?.removed === agent, `the remove: ${reply.status} ${reply.body}`);
    const after = snapshot(join(data, brain));
    const gone = Object.keys(before).filter(path => !(path in after)).sort();
    const changed = Object.keys(after).filter(path => before[path] !== after[path]);
    ensure(isDeepStrictEqual(gone, [`agents/${agent}.json`, `seen/${agent}.json`]) && !changed.length, `the remove changed: gone ${JSON.stringify(gone)}, changed ${JSON.stringify(changed)}`);
    const texts = Object.keys(after).filter(path => path.startsWith("text/"));
    ensure(texts.length === 1, `the texts of team-brain: ${JSON.stringify(texts)}`);
    const rows = await action(port, "records", { instance: brain });
    ensure(Array.isArray(rows) && rows.some((row: any) => `text/${row.name}.json` === texts[0]), `the sessions of team-brain: ${JSON.stringify(rows).slice(0, 300)}`);
    const copy = await copyText(port, brain, agent), send = await sendReport(port, brain, agent, "A report after the remove.");
    ensure(copy.status === 404 && send.status === 404 && /Register it first/.test(send.json?.error ?? ""), `after the remove: copy ${copy.status}, send ${send.status} ${send.body}`);
    const view = await connection(port, brain);
    ensure(!blockOf(view, agent) && view.blocks.some((item: any) => item.key === "unregistered") && view.clients.map((client: any) => client.id).join(",") === "chat-copy,claude-code,connector,curl", `the view: ${JSON.stringify(view.blocks.map((item: any) => item.key))} ${view.clients.map((client: any) => client.id)}`);
    await sleep(FLUSH);
    ensure(!existsSync(join(data, brain, "seen", `${agent}.json`)), "the log came back after the remove");
    note(`DELETE /agents/${brain}/${agent}: ${reply.status} ${reply.body}. Gone: ${gone.join(", ")}. Nothing else changed; the session ${texts[0]} stays and lists in Sessions.`);
    note(`After the remove: the copy gives ${copy.status}, the send gives ${send.status} (${send.json.error.slice(0, 80)}...). The blocks: ${view.blocks.map((item: any) => item.key).join(", ")}; the cards: ${view.clients.map((client: any) => client.id).join(", ")}. ${FLUSH} ms later, no seen/${agent}.json.`);
  });

  await check(19, async note => {
    const before = snapshot(data);
    const tries = [
      await http(port, "DELETE", `/agents/${name}/..`), await http(port, "DELETE", `/agents/${name}/..%2Fsettings`), await http(port, "DELETE", `/agents/${name}/a%2Fb`),
      await http(port, "DELETE", `/agents/${name}/chatgpt/more`), await http(port, "DELETE", `/agents/${name}/nobody`), await http(port, "DELETE", `/agents/nohandbook/chatgpt`),
    ];
    ensure(tries.every(reply => reply.status === 404), `the refusals: ${tries.map(reply => `${reply.status} ${reply.body}`).join("; ")}`);
    const foreign = await http(port, "DELETE", `/agents/${name}/chatgpt`, undefined, { origin: "https://example.com" });
    ensure(foreign.status === 403, `a foreign Origin: ${foreign.status} ${foreign.body}`);
    const after = snapshot(data);
    const lost = Object.keys(before).filter(path => !(path in after));
    ensure(!lost.length && existsSync(join(data, name, "agents/chatgpt.json")), `a refused remove deleted: ${JSON.stringify(lost)}`);
    note(`404 for: .., ..%2Fsettings, a%2Fb, chatgpt/more, nobody, and a handbook nohandbook. 403 for the Origin https://example.com: ${foreign.json?.error}`);
  });

  const wideAgent = await added(port, "wide", "ChatGPT");
  await stop(serve);
  // The small budget: the text of notes with every file, minus 400 characters, so the last files do not fit.
  smallBudget = shown.start.length - 400;
  viewer = await start("viewer", { GCONTEXT_CHAT_BUDGET: String(smallBudget) });

  await check(14, async note => {
    const start = (await copyText(viewer!.port, name, "chatgpt")).body;
    shown.small = start;
    const result = validate(start, notesContents, smallBudget);
    ensure(!result.over && result.left.length && result.included.length > GUIDES.length, `the small text: ${start.length} characters, ${JSON.stringify(result)}`);
    const block = blockOf(await connection(viewer!.port, name), "chatgpt");
    const fit = await infoLine(viewer!.port, block);
    ensure(fit === fitText(result.included.length, EXPECTED.length), `the fit line on gcontext viewer: ${fit}`);
    note(`Budget ${smallBudget}: the text has ${start.length} characters, the ${GUIDES.length} guides and ${result.included.length - GUIDES.length} other files. Left out: ${result.left.join(", ")}. The fit line on gcontext viewer says: ${fit}`);
  });

  await check(15, async note => {
    const text = (await copyText(viewer!.port, "wide", wideAgent)).body;
    shown.wide = text;
    const result = validate(text, wideContents, smallBudget);
    ensure(result.over && isDeepStrictEqual(result.included, ["index.md"]) && isDeepStrictEqual(result.left, ["a.md"]), `wide: ${text.length} characters, ${JSON.stringify(result)}`);
    note(`The guide of wide has ${wideContents["index.md"].length} characters, more than the budget of ${smallBudget}. The text has ${text.length} characters: the whole guide, and a.md in the left-out list. This is the one case where the text is over the budget: the guides always go in.`);
  });

  await check(16, async note => {
    const agent = await added(viewer!.port, "local", "ChatGPT");
    ensure(json(join(data, "local", "agents", `${agent}.json`)).client === "chat-copy", "no agent file on the local handbook");
    const start = await copyText(viewer!.port, "local", agent);
    ensure(start.status === 200 && start.body.includes("The local handbook."), `the handbook text on gcontext viewer: ${start.status} ${start.body.slice(0, 200)}`);
    const reply = await sendReport(viewer!.port, "local", agent, "Topic: local work.\n\n- We keep the build on one machine.\n");
    ensure(reply.status === 201, `the send on gcontext viewer: ${reply.status} ${reply.body}`);
    const before = files(join(data, "local", "text")).length;
    const foreign = await sendReport(viewer!.port, "local", agent, "A report from another site.", { origin: "https://example.com" });
    ensure(foreign.status === 403 && files(join(data, "local", "text")).length === before, `a send with another Origin: ${foreign.status} ${foreign.body}`);
    const view = await connection(viewer!.port, "local");
    ensure(view.blocks.some((item: any) => item.key === "local") && blockOf(view, agent), `the blocks: ${view.blocks.map((item: any) => item.key).join(", ")}`);
    note(`gcontext viewer: Add an agent wrote agents/${agent}.json, the handbook text answers, the send answered ${reply.status}, a send with Origin https://example.com answered ${foreign.status}, and the Connection tab has the blocks ${view.blocks.map((item: any) => item.key).join(", ")}.`);
  });

  await check(20, async note => {
    const agent = "chatgpt";
    const texts = files(join(data, "local", "text"));
    const reply = await http(viewer!.port, "DELETE", `/agents/local/${agent}`);
    ensure(reply.status === 200 && !existsSync(join(data, "local", "agents", `${agent}.json`)) && isDeepStrictEqual(files(join(data, "local", "text")), texts), `the remove on gcontext viewer: ${reply.status} ${reply.body}`);
    const view = await connection(viewer!.port, "local");
    ensure(view.blocks.some((item: any) => item.key === "local" && item.state === "local") && !blockOf(view, agent), `the blocks: ${view.blocks.map((item: any) => item.key).join(", ")}`);
    const assets = join(repo, "viewer/dist/assets");
    const script = files(assets).filter(file => file.endsWith(".js")).map(file => read(join(assets, file))).join("\n");
    for (const text of ["Remove the agent ", "? The sessions it sent stay in Sessions.", "data-remove-open", "data-remove-confirm", "DELETE"]) ensure(script.includes(text), `the built page has no ${text}`);
    note(`gcontext viewer: DELETE /agents/local/${agent} gives ${reply.status}; the ${texts.length} text of the local handbook stays. The blocks: ${view.blocks.map((item: any) => item.key).join(", ")}. Remove shows only on a block of state agent; the local block has state local. The built page holds the confirm step.`);
  });

  await check(21, async note => {
    await stop(viewer);
    const catalogue = join(run, "clients-no-chat");
    for (const id of files(join(repo, "clients"))) {
      if (id === "chat-copy" || !existsSync(join(repo, "clients", id, "client.json"))) continue;
      write(join(catalogue, id, "client.json"), read(join(repo, "clients", id, "client.json")));
    }
    const plainServe = await start("serve", { GCONTEXT_CLIENTS_DIR: catalogue });
    try {
      const page = await http(plainServe.port, "GET", "/");
      ensure(page.status === 200, `GET /: ${page.status}`);
      const view = await connection(plainServe.port, name);
      const block = blockOf(view, "chatgpt");
      ensure(view && !view.error && block && block.client.id === "chat-copy" && !block.actions && !view.left.length, `the Connection view: ${JSON.stringify(view).slice(0, 400)}`);
      ensure(!view.clients.some((client: any) => client.id === "chat-copy") && view.clients.map((client: any) => client.id).join(",") === "claude-code,connector,curl", `Add an agent: ${view.clients.map((client: any) => client.id)}`);
      const cards = await action(plainServe.port, "clients", {});
      ensure(cards.clients.map((client: any) => client.id).join(",") === "claude-code,connector,curl", `New handbook: ${JSON.stringify(cards)}`);
      const copy = await copyText(plainServe.port, name, "chatgpt");
      const report = await copyText(plainServe.port, name, "chatgpt", "report");
      ensure(copy.status === 404 && report.status === 404, `/chat on a catalogue with no chat-copy: ${copy.status} ${copy.body.slice(0, 120)}; ${report.status}`);
      note(`GCONTEXT_CLIENTS_DIR is a copy of clients/ with ${files(catalogue).join(" and ")} only. GET / gives ${page.status}. The Connection view of ${name} has the blocks ${view.blocks.map((item: any) => item.key).join(", ")}; chatgpt shows as a block of an unknown client, with no steps. Add an agent and New handbook offer ${cards.clients.map((client: any) => client.id).join(", ")}.`);
      note(`GET /chat/${name}/chatgpt/start gives ${copy.status}: ${copy.body.slice(0, 120)}. GET /chat/${name}/chatgpt/report gives ${report.status}.`);
    } finally { await stop(plainServe); }
  });

  await check(17, async note => {
    ensure(!existsSync(claudeCalls), `the fake claude command got: ${read(claudeCalls)}`);
    const realAfter = realFolders.map(stamp);
    ensure(isDeepStrictEqual(realAfter, realBefore), `a real folder changed: ${JSON.stringify({ realBefore, realAfter })}`);
    const traces = files(data).filter(item => existsSync(join(data, item, "traces")));
    ensure(!traces.length, `a capture ran: ${traces.join(", ")}`);
    note(`GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of ${run}. The model runner is the stub with no answers. The fake claude command got no call. No handbook has a capture. ~/.gcontext and ~/gcontext-handbooks did not change.`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  await stop(viewer);
  await stop(serve);
  for (const child of children) child.kill("SIGKILL");
}

for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: "did not run" });
write(join(run, "commands.json"), JSON.stringify(log, null, 2));
const passed = [...results.values()].filter(result => result.ok).length;
const plain = (text: string) => text.replaceAll(run, "<run>");
const fence = (text: string) => ["````text", plain(text).trimEnd(), "````"].join("\n");
// The end of a long text: its last lines.
const tail = (text: string, lines: number) => text.trimEnd().split("\n").slice(-lines).join("\n");
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${plain(result.error)}` : ""}`,
  ...result.notes.map(text => plain(text).split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Chat copy proof",
  "",
  "Repeat: `npm run e2e:chat` (`tsx tests/e2e/chat-copy.ts`). Exit 0 only when every check passes.",
  "",
  "\"Any chat app\", a client of the conventions: the client `chat-copy`, \"Chat app, copy and paste\", a normal client. A person adds an agent of it with a name. Its block has the template of every client plus the actions of its client file: copy the handbook, copy the report prompt, paste the report. The handbook text holds the guides and then the other files, whole, within a budget of 40,000 characters; the files that do not fit are listed at the end.",
  "",
  `The real CLI runs \`gcontext serve\` with the default budget, then \`gcontext viewer\` with a small budget of ${smallBudget} characters (\`GCONTEXT_CHAT_BUDGET\`, for the proof only), on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, and Claude. The calls of the page are plain HTTP requests. No capture, no Preanalyse, no model call. \`<run>\` is the temporary folder.`,
  "",
  "The one allowed case over the budget: the guides always go in, so a set of guides larger than the budget gives a longer text, with every other file in the left-out list (check 15).",
  "",
  "The ways it can fail are at the top of tests/e2e/chat-copy.ts, written before the code. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  "## The block of the agent ChatGPT of notes, as the Connection view gives it",
  "",
  fence(shown.block),
  "",
  "## The handbook text of notes, default budget (all files fit)",
  "",
  fence(shown.start),
  "",
  `## The handbook text of notes, budget ${smallBudget}`,
  "",
  fence(shown.small),
  "",
  "## The end of the handbook text of big, default budget",
  "",
  fence(tail(shown.big, 16)),
  "",
  "## The report prompt of notes",
  "",
  fence(shown.report),
  "",
  "## The handbook text of bare (no rules.md, no guide)",
  "",
  fence(shown.bareStart),
  "",
  "## The report prompt of bare",
  "",
  fence(shown.bareReport),
  "",
  "Run files: `<run>/commands.json` holds each request and answer.",
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/chat-copy.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/chat-copy.md. Run files: ${run}`);
process.exitCode = passed === TOTAL ? 0 : 1;
