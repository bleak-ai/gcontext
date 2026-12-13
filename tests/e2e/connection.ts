import { makeTempRun } from "./tmp-run.mjs";
// The proof of phases 2 and 3 of clients and conventions. Phase 2: the log of what the server saw, the
// door with the agent in its address, the catalogue of clients (clients/), the Connection tab, and New handbook with
// Create. Phase 3: the Test of an agent: the server side check, the calls in memory, ?test=1, and the test texts.
//
// The ways phase 2 can fail, written before the code. Each one is a check below.
//  1. The log file lands in agents/, and every hook of the handbook fails on a file that is not an agent file.
//  2. The status line writes the log every second, or shows in the log at all.
//  3. Two calls at the same moment break the log file, or lose a count.
//  4. gtasks shows no date after the deploy, because no call was logged yet: the register and the send must come from
//     the agent file and the newest record.
//  5. A read through the old door address /mcp/<name> breaks, or a read is logged for the wrong agent.
//  6. The Connection tab of team-brain (the reader package, no agent), or of a local handbook, is empty or fails.
//  7. A broken agent file stops the tab.
//  8. Create takes a name that exists, a bad name, or a handbook folder that exists with files.
//  9. Create writes into a project folder, or outside the data folder and the handbooks folder.
// 10. A handbook made by Create has a {{...}} blank in its start text, or in any other of its files.
// 11. A handbook made by Create has no source, so its Sessions tab fails before the first agent.
// 12. A client file with a missing field breaks the catalogue.
// 13. The proof writes outside its temporary folders, or makes a model call.
// Found while building:
// 14. The door with the agent takes an agent that did not register, or an agent that registered to send only reads a
//     file through it (since 2026-11-16 the door starts for it, and each tool answers that reading is off).
// 15. A curl agent shows a read call, or its register and its send do not show.
// 16. gcontext connect still writes /mcp/<name>, or a second connect of a project with the old address keeps it.
// 17. A read with the read tool of a Claude Code agent counts two times: at its PostToolUse hook and at the door.
// 18. The counts that wait for the timer are lost when gcontext serve stops.
// 19. Create works on gcontext serve only, not on gcontext viewer.
// 20. A handbook made by Create does not show in the list of the viewer, or the viewer may not read its folder.
// 21. The commands of the waiting clients name the wrong handbook, or the server address of GCONTEXT_CONNECT_ADDRESS
//     does not reach the page.
// The ways phase 3 (the Test of an agent) can fail, written before the code:
// 22. The server side check says ok for a handbook folder that is missing or an agent file that does not read, or it
//     answers a stack, a schema error, or a failed action instead of a plain reason.
// 23. The server side check leaves a file in the folder of the sends, checks the wrong folder (the text folder for a
//     Claude Code agent), or does not make a missing folder.
// 24. A call shows in the Connection view only after the 5 second write of the log, so a step waits 5 seconds or more.
// 25. The clock of the check and the clock of the log differ: a call from before the start of the test counts, or a call
//     after it does not.
// 26. A test send (?test=1) writes a text, so it shows in Sessions, or it is not counted as a send.
// 27. A test send skips a check of a normal send: an agent that did not register, an agent that reads only, an empty
//     text, or a handbook with evidence gets 200. A test value other than 1 sends a real text.
// 28. A test text of a registered agent keeps a blank (<server>, <name>, <agent>, <project>) on gcontext serve with
//     GCONTEXT_CONNECT_ADDRESS set, or names the wrong handbook, agent, or project.
// 29. A client file with no test texts does not load any more, or a client of gcontext misses the test or the help of a
//     call.
// 30. The test command of the curl step does not work when a person copies it: wrong address, or the step does not
//     turn done.
// The ways each client in its own folder can fail, written before
// the code:
// 31. A client folder with a broken client.json, or a server.ts that throws, stops the catalogue or the server in place
//     of being left out with its reason.
// 32. A client claims a core address (/text, /agents, /workspace, ...) as its prefix, and the loader takes it.
// 33. Two clients claim one prefix, and both answer, or the first loses it.
// 34. A declared prefix with no server.ts in clients/index.ts, or a local client with no prefix, loads with no reason.
// 35. The reader blocks ("Claude Code, local folder", "Package inbox") go away when their files leave clients/.
// 36. The catalogue still offers the two reader descriptions, or loses chat-copy, claude-code, or curl.
// (npm run check skipping a client folder is checked by tsconfig.json, which includes clients/**/*.ts.)
// The ways phase 3 (the Claude Code client in clients/claude-code/, first named claude-code-hooks) can fail, written before the code:
// 37. A hook call with the old body of gtasks (the curl lines that gcontext connect wrote into settings.local.json) gets
//     another answer after the move: the start text, the empty answers, the status line, or an error.
// 38. The session stops arriving: POST /records of a connected agent fails, or keeps other bytes.
// 39. A schema 1 agent file, or a register with no client (the body of an earlier gcontext connect), fails or names
//     another client, now that registerDefault of a client file names it in place of the core.
// 40. Two clients set registerDefault, and both are taken; or a client claims a CLI command of the core, or one that
//     another client owns.
// 41. gcontext connect is gone, or gcontext load <name> --off no longer disconnects, when both come from the client folder
//     through the loader.
// 42. The start or the read of a Claude Code agent is no longer logged, or a read counts twice (hook and door).
// The ways the rename to clients/claude-code/ and the plugin can
// fail, written before the code:
// 43. A schema 2 agent file of a test machine with "client": "claude-code-hooks" (the old ID) no longer reads, shows as
//     an unknown client, or its hooks get 409.
// 44. A read through the plugin (the tool mcp__plugin_gcontext_gcontext__read) is not logged at the read hook, or a
//     PostToolUse hook of another tool is logged as a read.
// 45. The rename changes an answer of the calls of gtasks (check 26).
// The ways the steps field and the card of the plugin can fail, from the
// plan, written before the code. The plugin itself is npm run e2e:plugin (tests/e2e/plugin.ts).
// 46. The name field of the card registers an agent by mistake, or the steps keep <agent> when the field is empty.
// 47. The steps of a client file break the loader of a client with actions.
// Found while building:
// 48. The card loses the command of the client, or does not say that it is the other way; the line about the address of
//     the page is gone when the server has no GCONTEXT_CONNECT_ADDRESS.
// The ways the card of draft 2 of the plugin can fail, from the
// plan, written before the code. The plugin itself is npm run e2e:plugin.
// 49. The card still shows the env block of draft 1, or a step keeps a blank.
// 50. The waiting list on the page does not show an item, or shows it with a wrong folder, machine, time, agent name,
//     Connect, or Ignore; the steps before the list do not turn done.
// 51. Connect from a page of another site registers the agent, or Connect of a folder that another handbook has
//     registers it a second time.
// 52. Ignore from a page of another site works, or an ignored folder comes back on the list.
// The ways Remove handbook (handbook/server/handbooks/remove.md) can fail, written before the code:
// 53. A page of another site removes a handbook through the browser of the person.
// 54. A missing or wrong confirm, an unknown handbook, or a name with ".." reaches a delete.
// 55. Remove runs while a capture runs (the lock file), and the capture writes into a folder that is gone.
// 56. A check fails after the first delete, so the handbook is half gone and cannot be removed again.
// 57. Remove deletes a handbook folder outside GCONTEXT_HANDBOOKS_DIR (a project repository), the handbooks folder
//     itself, or a folder outside it through a link.
// 58. Remove deletes a handbook folder that another handbook still uses.
// 59. After Remove the handbook stays in the list, an agent of it still sends or reads, or a login of its public door
//     still works.
// 60. A log count that waits for its timer writes the seen file after Remove, so a part of the state folder comes back.
// 61. gcontext viewer does not answer the address, or a client may claim the prefix /handbooks.
// 62. The Connection tab has no Remove block, or the dialog lets Remove go before the typed name matches, or does not
//     list the agents with their project folders and say that there is no way back.
// The ways the cards of the Connection tab can fail, written
// before the code:
// 63. An agent has no card or two cards, or its where sentence keeps a blank (<project>, <label>) or has the sentence
//     of another kind.
// 64. A Read or a Write row shows a time that the server did not see, the time of another call, or no "never" before
//     the first call; a row maps to the wrong call (the read of chat-copy is its start call).
// 65. A status word (Working, Not used yet, Part working, Quiet) shows on a card.
// 66. The menu misses How it was set up, Test the connection, or Remove agent, or it shows before the click.
// 67. A test row stays waiting after its call comes, turns green for a call from before the start of the test, or the
//     test send of curl writes a text.
// 68. Add agent registers no agent, or its new card shows a time on a row.
// 69. A kind with no read shows a read row with a time, or says nothing; a curl agent that reads shows no read row.
// 70. The texts of a kind are written in the viewer, or the viewer checks a client by its name; a client file with a
//     bad read, write, or mark loads, or a client file without them stops loading.
// 71. The actions of a kind (Copy the handbook, Paste the report) leave its card.
// The ways the agent card of the viewer review (items 3 and 4, and
// its bugs) can fail, written before the code:
// 72. The switches look like the observed rows (a label Write or Auto with an arrow), have short names, or a switch
//     other than Automatic capture speaks of model calls; the Change files text does not say where the Undo is.
// 73. A chat copy agent shows a Change files switch, though it has no door; an agent that reaches the door has none.
// 74. The card title is the ID when the agent has a label; the tab still says Connection, New handbook still says
//     clients.
// 75. The Rules flow says "Changes wait for your Accept" while an agent is automatic, or does not name the agents.
// 76. curl in Add agent has no name field, its setup sends a real text in place of the ?test=1 send, and How it was set
//     up of a curl agent shows my-notes.
// 77. How it was set up of an agent of gcontext connect shows the plugin steps, and its rows say "of the plugin".
// The ways New handbook and the home page (viewer review, items 7 and 11) can fail, written before the code:
// 78. Create with Empty makes a folder, keeps a keep line, loses the purpose, or takes no purpose; Create with Coding
//     project keeps the purpose of the template in place of the one given.
// 79. The purpose cannot change on the Rules page of a handbook with no keep line, or a capture of a handbook with no
//     keep line is refused (the maintainer, 2026-11-16: "Purpose is enough"), or its extraction does not get the purpose and an
//     empty keep list.
// 80. New handbook has fields with no label, no Empty start, or a picked card with no check mark; the Rules page of a
//     new handbook has no first line with Agents; a purpose that does not start with a verb reads "exists to"; Remove
//     shows no Undo.
// 81. The home page shows the server path, not what waits and the last change; a handbook with nothing to do opens
//     on Sessions; an empty server has no sentence and no New handbook; the catalog has no count.
// The ways the switches Read and Write of a card can fail,
// written before the code:
// 82. A switch writes no does, writes it with the other flow changed, or drops automatic, copy, or changeFiles of the
//     agent file; does "none" does not round trip through the view.
// 83. A row that is off keeps its text and its time, or shows no "Off:" line; the off texts name a client but come
//     from the core, or a client with no off text gets no line.
// 84. A switch of You allow whose flow is off stays free, loses its saved value, or has no line that says what to turn on.
// 85. Both off shows no Paused chip, or one off shows it; the agent leaves the list.
// 86. A refused save leaves the switch in its new position, or shows no error.
//
// The real CLI starts gcontext serve on a free port of 127.0.0.1 with temporary folders: the data folder, the handbooks
// folder, HOME, and the Claude folder. The calls of the agents are plain HTTP requests, as the hooks of connect and
// curl make them. The viewer actions are called over HTTP. A fake claude command records each call. No capture, no
// Preanalyse, no model call.
//
//   npm run e2e:connection   writes tests/e2e/artifacts/connection.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer as httpServer, request as httpRequest, type ServerResponse } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";
import { CORE_PREFIXES, readClients, type ClientServer } from "../../src/gateway/agents/clients.js";
import { clientRouter, loadClientRoutes } from "../../src/gateway/server/client-routes.js";

const repo = resolve(".");
const run = makeTempRun("gcontext-connection-");
const data = join(run, "data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const newBooks = join(run, "handbooks-new"), claudeConfig = join(run, "claude-config"), macData = join(run, "mac-data");
const name = "gtasks", macbook = "macbook", macProject = "/Users/me/Documents/projects/gtasks";
const agentsDir = join(data, name, "agents"), seenDir = join(data, name, "seen");
const key = macProject.replace(/[^a-zA-Z0-9]/g, "-"), records = join(data, name, "records/projects", key);
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111", S0 = "00000000-aaaa-4aaa-8aaa-000000000000";
const CONNECT_ADDRESS = "http://localhost:4330";
const log: object[] = [];

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const files = (folder: string) => existsSync(folder) ? readdirSync(folder).sort() : [];
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const at = (iso: string) => new Date(iso);
// Every file under a folder, as relative paths.
const tree = (folder: string, prefix = ""): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? [`${prefix}${entry.name}/`, ...tree(join(folder, entry.name), `${prefix}${entry.name}/`)] : [`${prefix}${entry.name}`]).sort();
// A copy of the client folders of clients/: each <id>/client.json. The other files of a folder are not needed.
const copyCatalogue = (copy: string) => { for (const id of files(join(repo, "clients"))) if (existsSync(join(repo, "clients", id, "client.json"))) write(join(copy, id, "client.json"), read(join(repo, "clients", id, "client.json"))); };
const allText = (folder: string) => tree(folder).filter(path => !path.endsWith("/")).map(path => ({ path, text: read(join(folder, path)) }));

for (const folder of [data, home, tmp, bin, newBooks, claudeConfig, macData]) mkdirSync(folder, { recursive: true });

// The real folders of the developer: the proof must not touch them.
const stamp = (folder: string) => existsSync(folder) ? `${statSync(folder).mtimeMs} ${readdirSync(folder).sort().join(",")}` : "absent";
const realFolders = [join(homedir(), ".gcontext"), join(homedir(), "gcontext-handbooks")];
const realBefore = realFolders.map(stamp);

const rules = "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n\n## Drop\n\n- run-number: A count from one run.\n";

// gtasks on the server, as on the day of the deploy: a Claude Code handbook whose agent file has the old form (schema 1)
// and two records, and no log yet. The times of the files are fixed, so the view must give exactly them.
const handbook = join(run, "handbooks/gtasks");
write(join(handbook, "index.md"), "# gtasks\n\nThe gtask command keeps tasks in one JSON file.\n");
write(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project: macProject } }, null, 2));
write(join(data, name, "rules.md"), rules);
const agentFile = join(agentsDir, `${macbook}.json`);
write(agentFile, `${JSON.stringify({ schema: 1, id: macbook, label: "MacBook", reader: { name: "claude-code", project: macProject, records: join(data, name, "records") }, load: "index-at-start", add: "whole-session" }, null, 2)}\n`);
const line = (session: string, uuid: string, type: "user" | "assistant", text: string, time: string) => `${JSON.stringify({ uuid, sessionId: session, type, cwd: macProject, timestamp: time,
  gitBranch: "main", message: type === "user" ? { role: "user", content: text } : { role: "assistant", content: [{ type: "text", text }] } })}\n`;
const record = line(S1, "m1", "user", "Add a due date to the gtask list command.", "2026-11-11T12:40:00.000Z") + line(S1, "m2", "assistant", "I add a due field.", "2026-11-11T13:05:00.000Z");
write(join(records, `${S0}.jsonl`), line(S0, "o1", "user", "An older session.", "2026-11-01T09:00:00.000Z"));
write(join(records, `${S1}.jsonl`), record);
const REGISTERED = "2026-11-10T09:00:00.000Z", OLDER = "2026-11-01T09:30:00.000Z", NEWEST = "2026-11-11T13:05:00.000Z";
utimesSync(agentFile, at(REGISTERED), at(REGISTERED));
utimesSync(join(records, `${S0}.jsonl`), at(OLDER), at(OLDER));
utimesSync(join(records, `${S1}.jsonl`), at(NEWEST), at(NEWEST));

// team-brain: the reader package, two packages, no agent.
const brain = "team-brain", brainInbox = join(data, brain, "inbox");
write(join(run, "handbooks/team-brain/index.md"), "# team-brain\n");
write(join(data, brain, "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/team-brain"), reader: { name: "package" } }, null, 2));
write(join(data, brain, "rules.md"), rules);
const pkg = (session: string) => `${JSON.stringify({ schema: 1, handbook: brain, session, agent: { name: "team-brain" }, sentAt: "2026-11-05T12:00:00Z", ended: true,
  parts: [{ text: "report (done): two subscriptions", origin: "report", at: "2026-11-05T09:10:00Z" }] }, null, 2)}\n`;
const PACKAGE_OLD = "2026-11-04T08:00:00.000Z", PACKAGE_NEW = "2026-11-05T12:00:00.000Z";
write(join(brainInbox, "2026-11-04-a.json"), pkg("2026-11-04-a"));
write(join(brainInbox, "2026-11-05-b.json"), pkg("2026-11-05-b"));
utimesSync(join(brainInbox, "2026-11-04-a.json"), at(PACKAGE_OLD), at(PACKAGE_OLD));
utimesSync(join(brainInbox, "2026-11-05-b.json"), at(PACKAGE_NEW), at(PACKAGE_NEW));

// local: a handbook of gcontext init, with its project on this machine and its records in the Claude folder.
const localProject = join(run, "projects/local"), localKey = localProject.replace(/[^a-zA-Z0-9]/g, "-");
mkdirSync(localProject, { recursive: true });
write(join(run, "handbooks/local/index.md"), "# local\n");
write(join(data, "local", "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/local"), reader: { name: "claude-code", project: localProject } }, null, 2));
write(join(data, "local", "rules.md"), rules);
const LOCAL_NEWEST = "2026-11-09T17:20:00.000Z";
write(join(claudeConfig, "projects", localKey, "local-session.jsonl"), line("local-session", "l1", "user", "A local session.", "2026-11-09T17:00:00.000Z"));
utimesSync(join(claudeConfig, "projects", localKey, "local-session.jsonl"), at(LOCAL_NEWEST), at(LOCAL_NEWEST));

// renamed: a handbook of a test machine whose agent file has schema 2 and the old client ID claude-code-hooks.
const renamedProject = "/Users/me/Documents/projects/renamed";
write(join(run, "handbooks/renamed/index.md"), "# renamed\n");
write(join(data, "renamed", "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/renamed"), reader: { name: "claude-code", project: renamedProject } }, null, 2));
write(join(data, "renamed", "rules.md"), rules);
write(join(data, "renamed", "agents", "testbox.json"), `${JSON.stringify({ schema: 2, id: "testbox", label: "Test box", client: "claude-code-hooks", does: "both",
  reader: { name: "claude-code", project: renamedProject, records: join(data, "renamed", "records") }, load: "index-at-start", add: "whole-session" }, null, 2)}\n`);

// A folder of the handbooks folder that holds a file: Create must refuse its name.
write(join(newBooks, "occupied/notes.md"), "# My notes\n");

// A fake claude command: it records each call. gcontext connect calls claude mcp add and remove; nothing may call -p.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const claudeArgs = () => read(claudeCalls).split("\n").filter(Boolean).map(row => JSON.parse(row) as string[]);

// The environments. No gcontext or Claude variable of this shell reaches a child. The model runner is the stub with no
// answers: a model call would fail, never reach a model.
const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const baseEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: newBooks, CLAUDE_CONFIG_DIR: claudeConfig, NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-answers") };
const serverEnv: NodeJS.ProcessEnv = { ...baseEnv, GCONTEXT_CONNECT_ADDRESS: CONNECT_ADDRESS };

// An HTTP request with an exact path and a raw body. agent: false, so no connection is kept between requests.
type Reply = { status: number; body: string; json: any };
function http(port: number, method: string, path: string, body?: string | Buffer, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, agent: false, headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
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
    req.setTimeout(120000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}
let port = 0, base = "";
const call = (method: string, path: string, body?: string | Buffer, headers?: Record<string, string>) => http(port, method, path, body, headers);
const asJson = { "content-type": "application/json" };
const action = async (actionName: string, body: object, viewerPort = port): Promise<any> => (await http(viewerPort, "POST", `/workspace/${actionName}`, JSON.stringify(body), asJson)).json;
const register = (handbookName: string, body: object) => call("POST", `/agents/${handbookName}`, JSON.stringify(body), asJson);
const sendText = (agent: string, text: string) => call("POST", `/text/${name}/${agent}`, text);
const hookInput = (event: string, extra: object = {}) => ({ session_id: S1, transcript_path: join(macProject, `${S1}.jsonl`), cwd: macProject, permission_mode: "default", hook_event_name: event, ...extra });
const hook = (agent: string, input: object, status = false) => call("POST", `/hooks/${name}/${agent}${status ? "?status" : ""}`, JSON.stringify(input), asJson);
let mcpId = 0;
const MCP_HEADERS = { ...asJson, accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" };
const door = (path: string, method: string, params: object) => call("POST", path, JSON.stringify({ jsonrpc: "2.0", id: ++mcpId, method, params }), MCP_HEADERS);
const doorRead = (path: string) => door(path, "tools/call", { name: "read", arguments: { path: "index.md" } });
async function sendRecord(agent: string): Promise<Reply> {
  const form = new FormData();
  form.set("input", JSON.stringify(hookInput("Stop")));
  form.set("record", new Blob([record]), `${S1}.jsonl`);
  const encoded = new Response(form);
  return call("POST", `/records/${name}/${agent}`, Buffer.from(await encoded.arrayBuffer()), { "content-type": encoded.headers.get("content-type")! });
}
const seenOf = (agent: string, handbookName = name): any => { const file = join(data, handbookName, "seen", `${agent}.json`); return existsSync(file) ? json(file).calls : undefined; };
const view = (handbookName: string, viewerPort = port) => action("connection", { instance: handbookName }, viewerPort);
const blockOf = (value: any, blockKey: string) => value?.blocks?.find((block: any) => block.key === blockKey);
const callOf = (block: any, kind: string) => block?.calls?.find((item: any) => item.kind === kind);
// The log is written at most once in 5 seconds for each agent (src/gateway/agents/seen.ts): a wait of one period.
const FLUSH = 5600;

function cli(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 120000 });
  log.push({ command: ["gcontext", ...args], cwd, code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });
type Started = { child: ChildProcess; port: number; output: () => string };
async function start(command: "serve" | "viewer", env: NodeJS.ProcessEnv): Promise<Started> {
  const free = await freePort();
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), command, "--port", String(free)], { cwd: run, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext ${command} ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await http(free, "GET", "/")).status === 200) return { child, port: free, output: () => output }; } catch { await sleep(100); }
  }
  throw new Error(`gcontext ${command} did not answer: ${output.slice(0, 600)}`);
}
async function stop(started: Started | undefined) {
  if (!started || started.child.exitCode !== null) return;
  const ended = new Promise(done => started.child.once("exit", done));
  started.child.kill("SIGTERM");
  await Promise.race([ended, sleep(15000)]);
}

// The checks. Each one runs to its end or to its first failure.
type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "gtasks on the day of the deploy: an old-form Claude Code agent with records and no log gets its block, with the register time of the agent file and the send time of its newest record (way 4)",
  2: "The hooks of a Claude Code agent: the start hook, the read hook, and a record send show as start, read, and send from the log; the prompt hook and the status line are not logged, and six status calls do not write the log file (ways 1, 2)",
  3: "A curl agent: its register and its text send show, and its block has no read call (way 15)",
  4: "The door with the agent: a read through /mcp/<name>/<agent> is logged for that agent only; /mcp/<name> still answers and logs nothing; an agent that did not register is refused, and a read of an agent that sends only answers that reading is off and is not logged (ways 5, 14)",
  5: "A Claude Code agent through the door with its agent: the read tool counts once (at its hook), the list tool counts at the door (way 17)",
  6: "Calls at the same moment: 24 sends of two agents and 6 reads at once give whole log files and every count (way 3)",
  7: "A broken agent file: the Connection view still answers, with one plain line for it, and the other blocks (way 7)",
  8: "team-brain (the reader package, no agent) shows the package inbox, not registered, with the time of its newest package; a local Claude Code handbook shows Claude Code, local folder, with no call and the time of its newest record (way 6)",
  9: "The catalogue: the three client folders load (the two reader descriptions are not clients any more), Add an agent offers chat-copy, claude-code, and curl; a copy with a missing field or a file that is not JSON leaves that folder out with its reason, and the others load (ways 12, 36)",
  10: "Create from the coding project rules: the starter folders, no {{ in any file, the reader package with an empty inbox, the Sessions listing works, the viewer lists the handbook and may read its folder, and the Connection view shows the picked clients as waiting with their commands and the connect address (ways 10, 11, 20, 21)",
  11: "Create from the rules of another handbook: a copy of its rules.md and one index.md, no {{ in any file (way 10)",
  12: "Create refuses a taken name, bad names, a handbook folder with files, no client, and an unknown client, with plain messages, and writes nothing (way 8)",
  13: "Create writes only the state folder and the handbook folder of the new handbook: no project folder, nothing outside the data folder and the handbooks folder (way 9)",
  14: "Create on gcontext viewer works too; its Connection view says that the page has no agent addresses (way 19)",
  15: "gcontext connect writes the door with the agent; a second connect of a project with the old address /mcp/<name> replaces it; a third connect changes nothing (way 16)",
  16: "The counts that wait for the timer are written when gcontext serve stops (way 18)",
  17: "The proof stays in its temporary folders and makes no model call (way 13)",
  18: "The server side check passes its three checks for a Claude Code agent with records, a curl agent with texts, a Claude Code agent with no record yet, and a curl agent of a handbook with no text folder; it makes the missing folders, the Claude Code one in its records folder, and leaves no file in any folder of the sends (way 23)",
  19: "The server side check fails with a plain reason for a handbook folder that is missing, an agent file that does not read, and an agent with no file, and still answers 200 (way 22)",
  20: "A call after the start of the test shows in the Connection view within 2 seconds while the log file does not have it yet, with a time after the start; a call before the start has a time before it (ways 24, 25)",
  21: "?test=1 answers 200 {\"state\":\"test\"}, counts a send, writes nothing in the text folder, and adds no session to the listing; an agent that did not register, an agent that reads only, an empty text, only spaces, a handbook with evidence, and test=yes are refused as a normal send is, and are not counted (ways 26, 27)",
  22: "The test texts: claude-code and curl have a test and a help for each call but the register; in the Connection view every blank of the texts of a Claude Code agent and a curl agent is filled; a client file with no test texts still loads (ways 28, 29)",
  23: "The test command of the curl step, run with curl as a person copies it (with the address of this server), answers {\"state\":\"test\"}, and the send of the agent then has a time after the start of the test (way 30)",
  24: "The catalogue refuses a client with a core address as its prefix, a second client with a prefix that another owns, a folder with no client.json, and local with no prefix, each with its reason; the first owner of a prefix keeps it, and the other clients load (ways 31, 32, 33, 34)",
  25: "The loader of client routes leaves out a prefix with no server.ts, a server.ts that throws when it loads, a server.ts with no route, and a server.ts of a client with no prefix, each with its reason, and goes on; a loaded route answers under its prefix only, a route that throws answers its status and message, and the next request still answers (ways 31, 33, 34)",
  26: "The calls of gtasks as gcontext connect wrote them (the hooks with the hook input as the body, the status line, the record of the Stop hook) on an agent file of schema 1 give exactly the answers of the code before the move (tests/e2e/answers/hook-answers-before.json), and the record keeps its bytes (ways 37, 38, 39)",
  28: "An agent file of schema 2 with the old client ID claude-code-hooks reads as claude-code: its block has the client claude-code, and its start hook answers the start text (way 43)",
  29: "The read hook logs a read of the plugin read tool mcp__plugin_gcontext_gcontext__read as of mcp__gcontext__read, and logs nothing for a PostToolUse of another tool (way 44)",
  30: "The card of Claude Code: the view gives its two steps, the install line and the step with the list /hooks/waiting; rendered with no item, the steps fill <server>, keep no blank, have one Copy, no name field, and the waiting line; rendered with an item, only step 2 is done and step 1 keeps its install line and its Copy (the plugin goes in each project folder), and the item shows its folder, its machine, its time, Connect to gtasks, Ignore, and the name macbook-notes; the built page has the other way line, the list, the banner, and the line about the address of the page (ways 46, 48, 49, 50)",
  32: "The waiting list on the server: a folder with no agent shows on GET /hooks/waiting; Connect from another site gets 403; Connect from the page registers the agent with the folder, the agent block shows, and the folder leaves the list; Connect of a folder that gtasks has to another handbook gets 409; Ignore from another site gets 403, from the page it takes the folder off the list for good (ways 50, 51, 52)",
  31: "The steps field: a client with actions and steps loads with both; a step with no title, a step with an unknown field, and an empty steps list leave that client out with the reason, and the others load (way 47)",
  33: "Remove handbook: from another site 403; a wrong, missing, or not JSON confirm, a running capture, an unknown handbook, and .. are refused before any delete; Remove deletes the state folder and the handbook folder of New handbook, ends the door logins of its agents only, the handbook leaves the list, its agent gets 404 on a send and a read, and a log count that waits does not bring the folder back; a handbook folder outside GCONTEXT_HANDBOOKS_DIR, the handbooks folder itself, a link, and a folder of another handbook stay; gcontext viewer answers it; a client may not own /handbooks; the block and the dialog of the Connection tab say there is no way back, list the agents with their folders, and keep Remove off until the name matches (ways 53 to 62)",
  34: "The cards of a new handbook with one agent of each kind: one card for each agent, the where sentence of its client file with the blanks filled, a Read and a Write row with the texts of its client file mapped to the right call (the read of chat-copy is its start), never on each row before a call, then last <time> of exactly that call; no status word; a curl agent says that it does not read, and a curl agent that reads gets a Read row from its door call; the actions of chat-copy stay on its card (ways 63, 64, 65, 69, 71)",
  35: "The menu of a card: no menu before the click; open, it has How it was set up, Test the connection, and Remove agent; How it was set up shows the steps of the client, or its command, and the Details with the addresses (way 66)",
  36: "The Test in the card: a row waits for its call, a call from before the start does not count, the curl test send with ?test=1 turns its row to came <time>, writes nothing in the text folder, and the line says that the connection works; Add agent shows the kinds with their icons and lines, the rows of the picked kind, the name field or the steps, and agent-add gives a card with never on both rows (ways 67, 68)",
  40: "The switches Read and Write of a card: each row has its switch at the right; agent-flow writes does (read, send, both, none) and keeps the other switches of the agent file; a row that is off shows Off: with the texts of its client file (or the core line), and no time; Capture and accept by itself waits for Write, Change files directly and Copy in the project folder wait for Read, grey and disabled, with their saved values; both off shows Paused and the agent stays; a refused save puts the switch back with the error (ways 82 to 86)",
  39: "New handbook and the home page (viewer review, items 7 and 11): Empty makes the purpose and no folder, the purpose of each start is the one given, the purpose saves on rules with no keep line, a capture of an Empty handbook runs with the stub runner and gets the purpose and no keep line, the form has three labelled fields and check marks, the Rules page of a new handbook has its first line, a purpose with no verb reads Purpose:, Remove shows Undo, and the home line says what waits and the last change (ways 78 to 81)",
  38: "What you allow (viewer review, item 3, and its bugs): the switches sit under a hairline and the label You allow, with full names (Capture and accept by itself, Change files directly, Copy in the project folder), no arrow label, and only the automatic one speaks of model calls; Change files directly says where the Undo is; a chat copy agent has no Change files switch, a connector, a Claude Code agent, and a curl agent have one (grey for a curl agent that does not read); the title is the label with the ID as a quiet second name; the tab and New handbook say agents; the Rules flow names the agents and how each is captured; curl in Add agent has a name field and the ?test=1 send; How it was set up of an agent of gcontext connect shows the command and the rows of connect; the first agent card of a client can carry the line of where its setup went (ways 72 to 77)",
  37: "The texts of a kind come from its client file: the card files of the viewer name no client; a made-up client gets its own where, rows, and hue; a client file with a row of a call that it does not make, or a mark with markup, is left out with its reason; a client file without the card fields still loads, and its rows come from its calls (way 70)",
  27: "The catalogue refuses a second client with registerDefault, a command of gcontext, and a command that another client owns, each with its reason; the shipped catalogue has one registerDefault (claude-code), the prefix /hooks, and the command connect, and the Server heading lists connect and its help gives the options (ways 40, 41)",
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
const callLine = (item: any) => `${item.method} ${item.address} ${item.does}: ${item.seen ? `${item.seen.last} (${item.seen.from}${item.seen.count ? `, ${item.seen.count}` : ""})` : "waiting"}`;
const blockLines = (block: any) => [`${block.title} [${block.state}] ${block.client.name}${block.where ? ` · ${block.where}` : ""}${block.registered ? `, registered ${block.registered.last} (${block.registered.from})` : ""}${block.newest ? `, newest ${block.newest}` : ""}`,
  ...block.calls.map((item: any) => `  ${callLine(item)}`), ...(block.command ? [`  command: ${block.command}`] : [])].join("\n");

let serve: Started | undefined, viewer: Started | undefined;
try {
  serve = await start("serve", serverEnv);
  port = serve.port;
  base = `http://127.0.0.1:${port}`;

  await check(1, async note => {
    const value = await view(name);
    const block = blockOf(value, `agent:${macbook}`);
    ensure(block && block.title === "MacBook" && block.client.id === "claude-code" && block.where === macProject, `the block of ${macbook}: ${JSON.stringify(value).slice(0, 400)}`);
    ensure(isDeepStrictEqual(block.registered, { last: REGISTERED, from: "file" }), `the register: ${JSON.stringify(block.registered)}`);
    ensure(isDeepStrictEqual(callOf(block, "send")?.seen, { last: NEWEST, from: "file" }), `the send: ${JSON.stringify(callOf(block, "send"))}`);
    ensure(!callOf(block, "start")?.seen && !callOf(block, "read")?.seen, "a start or a read with no call");
    ensure(isDeepStrictEqual(block.calls.map((item: any) => `${item.method} ${item.address}`), [`POST /hooks/${name}/${macbook}`, `POST /mcp/${name}/${macbook}`, `POST /records/${name}/${macbook}`]), `the calls: ${JSON.stringify(block.calls)}`);
    ensure(!existsSync(seenDir), "a log before any call");
    note(`Before any logged call:\n${blockLines(block)}`);
  });

  await check(2, async note => {
    const startAnswer = await hook(macbook, hookInput("SessionStart", { source: "startup" }));
    ensure(startAnswer.status === 200, `the start hook: ${startAnswer.status} ${startAnswer.body.slice(0, 200)}`);
    const readAnswer = await doorRead(`/mcp/${name}`);
    const content = readAnswer.json?.result?.content;
    ensure(readAnswer.status === 200 && content?.[0]?.text?.startsWith("index.md: lines 1-3 of 3"), `the door read: ${readAnswer.status} ${readAnswer.body.slice(0, 200)}`);
    const readHook = await hook(macbook, hookInput("PostToolUse", { tool_name: "mcp__gcontext__read", tool_input: { path: "index.md" }, tool_response: content, tool_use_id: "t1" }));
    const prompt = await hook(macbook, hookInput("UserPromptSubmit", { prompt: "Add a due date." }));
    const sent = await sendRecord(macbook);
    ensure([readHook, prompt].every(item => item.status === 200) && sent.status === 200, `the hooks and the send: ${readHook.status}, ${prompt.status}, ${sent.status} ${sent.body}`);
    await sleep(FLUSH);
    const file = join(seenDir, `${macbook}.json`);
    const calls = seenOf(macbook);
    ensure(calls?.start?.count === 1 && calls?.read?.count === 1 && calls?.send?.count === 1 && Object.keys(calls).length === 3, `the log: ${read(file)}`);
    ensure(isDeepStrictEqual(files(agentsDir), [`${macbook}.json`]), `agents/ holds ${files(agentsDir).join(", ")}`);
    const before = { text: read(file), time: statSync(file).mtimeMs };
    const statuses: number[] = [];
    const statusInput = { session_id: S1, transcript_path: join(macProject, `${S1}.jsonl`), cwd: macProject, model: { id: "claude", display_name: "Claude" },
      workspace: { current_dir: macProject, project_dir: macProject }, version: "2.1" };
    for (let i = 0; i < 6; i++) { statuses.push((await hook(macbook, statusInput, true)).status); await sleep(1000); }
    ensure(statuses.every(code => code === 200), `the status line: ${statuses.join(", ")}`);
    await sleep(FLUSH - 5000);
    ensure(read(file) === before.text && statSync(file).mtimeMs === before.time, `six status calls wrote the log: ${read(file)}`);
    const again = await hook(macbook, hookInput("SessionStart", { source: "resume" }));
    ensure(again.status === 200 && typeof again.json === "object", `the start hook with the log there: ${again.status} ${again.body.slice(0, 200)}`);
    const block = blockOf(await view(name), `agent:${macbook}`);
    for (const kind of ["start", "read", "send"]) ensure(callOf(block, kind)?.seen?.from === "log", `the ${kind} call: ${JSON.stringify(callOf(block, kind))}`);
    note(`The log ${file.slice(run.length + 1)} after the start hook, the read hook, the prompt hook, and one record send:\n${before.text.trimEnd()}`);
    note(`agents/ holds ${files(agentsDir).join(", ")} only. Six status calls, one each second: 200 each, and the log file has the same text and time. The next start hook answers ${again.status}.`);
    note(`The block:\n${blockLines(block)}`);
  });

  await check(3, async note => {
    const made = await register(name, { id: "notes", label: "Notes script", client: "curl", does: "send" });
    const sent = await sendText("notes", "We keep the standup on Monday.");
    ensure(made.status === 200 && sent.status === 201, `the register and the send: ${made.status} ${made.body}; ${sent.status} ${sent.body}`);
    await sleep(FLUSH);
    const block = blockOf(await view(name), "agent:notes");
    ensure(block?.client.id === "curl" && block.title === "Notes script", `the block of notes: ${JSON.stringify(block)}`);
    ensure(callOf(block, "register")?.seen?.from === "log" && callOf(block, "send")?.seen?.from === "log", `the calls: ${JSON.stringify(block.calls)}`);
    ensure(!callOf(block, "read") && block.calls.length === 2, `a read call for a curl agent: ${JSON.stringify(block.calls)}`);
    note(`The block:\n${blockLines(block)}`);
  });

  await check(4, async note => {
    const made = await register(name, { id: "reader", label: "Reader", client: "curl", does: "both" });
    ensure(made.status === 200, `the register of reader: ${made.status} ${made.body}`);
    const macBefore = seenOf(macbook)?.read?.count;
    const listOnly = await door(`/mcp/${name}/reader`, "tools/list", {});
    const viaAgent = await doorRead(`/mcp/${name}/reader`);
    const viaOld = await doorRead(`/mcp/${name}`);
    for (const [what, answer] of [["tools/list through /mcp/gtasks/reader", listOnly], ["a read through /mcp/gtasks/reader", viaAgent], ["a read through /mcp/gtasks", viaOld]] as const) {
      ensure(answer.status === 200 && answer.json?.jsonrpc === "2.0" && !answer.json.error, `${what}: ${answer.status} ${answer.body.slice(0, 200)}`);
    }
    ensure(viaAgent.json.result.content[0].text.startsWith("index.md: lines 1-3 of 3"), `the read through the door with the agent: ${viaAgent.body.slice(0, 200)}`);
    const ghost = await doorRead(`/mcp/${name}/ghost`);
    const sendOnly = await doorRead(`/mcp/${name}/notes`);
    ensure(ghost.status === 404 && /Register it first/.test(ghost.json?.error?.message ?? ""), `an agent that did not register: ${ghost.status} ${ghost.body}`);
    // Since the switches Read and Write: the door starts for an agent that sends only, and the read answers that reading
    // is off, as a tool error, with no file text.
    const offText = sendOnly.json?.result?.content?.[0]?.text ?? "";
    ensure(sendOnly.status === 200 && sendOnly.json?.result?.isError === true && offText === "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab.",
      `an agent that sends only: ${sendOnly.status} ${sendOnly.body}`);
    await sleep(FLUSH);
    const calls = seenOf("reader");
    ensure(calls?.read?.count === 1 && calls?.register?.count === 1, `the log of reader: ${JSON.stringify(calls)}`);
    ensure(seenOf(macbook)?.read?.count === macBefore && !seenOf("notes")?.read && !existsSync(join(seenDir, "ghost.json")), `a read for another agent: ${JSON.stringify({ macbook: seenOf(macbook), notes: seenOf("notes") })}`);
    const block = blockOf(await view(name), "agent:reader");
    ensure(callOf(block, "read")?.seen?.from === "log" && callOf(block, "read").address === `/mcp/${name}/reader`, `the read row of reader: ${JSON.stringify(block?.calls)}`);
    note(`tools/list through /mcp/${name}/reader: ${listOnly.status}, not a read. A read through /mcp/${name}/reader: ${viaAgent.status}. A read through /mcp/${name}: ${viaOld.status}, no log.`);
    note(`An agent that did not register: ${ghost.status} ${ghost.json.error.message}`);
    note(`An agent that sends only: ${sendOnly.status}, the tool error "${offText}"`);
    note(`The log of reader: ${JSON.stringify(calls)}. The read count of ${macbook} stays ${macBefore}; notes has no read.`);
    note(`The block (a curl agent that reads gets the door read row):\n${blockLines(block)}`);
  });

  await check(5, async note => {
    const before = seenOf(macbook)?.read?.count ?? 0;
    const content = (await doorRead(`/mcp/${name}/${macbook}`)).json?.result?.content;
    const readHook = await hook(macbook, hookInput("PostToolUse", { tool_name: "mcp__gcontext__read", tool_input: { path: "index.md" }, tool_response: content, tool_use_id: "t2" }));
    const listed = await door(`/mcp/${name}/${macbook}`, "tools/call", { name: "list", arguments: {} });
    ensure(content?.[0]?.text && readHook.status === 200 && listed.status === 200 && !listed.json?.error, `the calls: ${readHook.status}, ${listed.status} ${listed.body.slice(0, 200)}`);
    await sleep(FLUSH);
    const after = seenOf(macbook)?.read?.count;
    ensure(after === before + 2, `the read count of ${macbook}: ${before} then ${after}, not ${before + 2}`);
    note(`One read with the read tool through /mcp/${name}/${macbook} and its PostToolUse hook, then one list: the read count goes from ${before} to ${after}.`);
  });

  await check(6, async note => {
    const made = await register(name, { id: "notes2", client: "curl", does: "send" });
    ensure(made.status === 200, `the register of notes2: ${made.status}`);
    const notesBefore = seenOf("notes")?.send?.count ?? 0, readerBefore = seenOf("reader")?.read?.count ?? 0;
    const answers = await Promise.all([
      ...Array.from({ length: 12 }, (_, i) => sendText("notes", `Note ${i} at once.`)),
      ...Array.from({ length: 12 }, (_, i) => sendText("notes2", `Other note ${i} at once.`)),
      ...Array.from({ length: 6 }, () => doorRead(`/mcp/${name}/reader`)),
    ]);
    ensure(answers.slice(0, 24).every(item => item.status === 201) && answers.slice(24).every(item => item.status === 200), `the answers: ${answers.map(item => item.status).join(",")}`);
    await sleep(FLUSH);
    const left = files(seenDir).filter(file => !file.endsWith(".json"));
    ensure(!left.length, `temporary files in seen/: ${left.join(", ")}`);
    for (const file of files(seenDir)) JSON.parse(read(join(seenDir, file)));
    ensure(seenOf("notes")?.send?.count === notesBefore + 12 && seenOf("notes2")?.send?.count === 12 && seenOf("reader")?.read?.count === readerBefore + 6,
      `the counts: ${JSON.stringify({ notes: seenOf("notes"), notes2: seenOf("notes2"), reader: seenOf("reader") })}`);
    note(`30 calls at once. seen/ holds ${files(seenDir).join(", ")}, each whole JSON, no temporary file. notes: send ${notesBefore} + 12, notes2: send 12, reader: read ${readerBefore} + 6.`);
  });

  await check(7, async note => {
    write(join(agentsDir, "broken.json"), "{ not json\n");
    const value = await view(name);
    ensure(Array.isArray(value?.blocks) && value.lines?.length === 1 && value.lines[0].text === "The agent file broken.json does not read. Register the agent again.", `the view: ${JSON.stringify(value).slice(0, 400)}`);
    ensure(["agent:macbook", "agent:notes", "agent:reader", "agent:notes2"].every(blockKey => blockOf(value, blockKey)), `the blocks: ${value.blocks.map((block: any) => block.key).join(", ")}`);
    const startAnswer = await hook(macbook, hookInput("SessionStart", { source: "startup" }));
    ensure(startAnswer.status === 200, `the start hook of ${macbook}: ${startAnswer.status}`);
    note(`With agents/broken.json not JSON, the view answers ${value.blocks.length} blocks (${value.blocks.map((block: any) => block.key).join(", ")}) and one line: ${value.lines[0].text}`);
  });

  await check(8, async note => {
    const brainView = await view(brain);
    ensure(brainView?.blocks?.length === 1 && !brainView.lines.length, `the view of team-brain: ${JSON.stringify(brainView).slice(0, 400)}`);
    const box = brainView.blocks[0];
    ensure(box.state === "unregistered" && box.client.id === "package-inbox" && box.calls.length === 1 && box.calls[0].address === `/packages/${brain}/<session>`
      && isDeepStrictEqual(box.calls[0].seen, { last: PACKAGE_NEW, from: "file" }), `the block of team-brain: ${JSON.stringify(box)}`);
    const localView = await view("local");
    ensure(localView?.blocks?.length === 1, `the view of local: ${JSON.stringify(localView).slice(0, 400)}`);
    const local = localView.blocks[0];
    ensure(local.state === "local" && local.client.id === "claude-code-local" && !local.calls.length && local.where === localProject && local.newest === LOCAL_NEWEST, `the block of local: ${JSON.stringify(local)}`);
    note(`team-brain:\n${blockLines(box)}`);
    note(`local:\n${blockLines(local)}`);
  });

  await check(9, async note => {
    const shipped = readClients();
    ensure(isDeepStrictEqual(shipped.clients.map(client => client.id), ["chat-copy", "claude-code", "connector", "curl"]) && !shipped.left.length, `the catalogue: ${JSON.stringify(shipped)}`);
    ensure(!existsSync(join(repo, "clients/claude-code-local")) && !existsSync(join(repo, "clients/package-inbox")) && !files(join(repo, "clients")).some(file => file.endsWith(".json")), `clients/ still has a reader description or a client file of the old form: ${files(join(repo, "clients")).join(", ")}`);
    const value = await view(name);
    ensure(isDeepStrictEqual(value.clients.map((client: any) => client.id), ["chat-copy", "claude-code", "connector", "curl"]) && !value.left.length, `Add an agent: ${JSON.stringify(value.clients.map((client: any) => client.id))}`);
    const cards = await action("clients", {});
    ensure(isDeepStrictEqual(cards.clients.map((client: any) => client.id), ["chat-copy", "claude-code", "connector", "curl"]), `the cards: ${JSON.stringify(cards)}`);
    const copy = join(run, "clients-copy");
    copyCatalogue(copy);
    const curl = json(join(copy, "curl/client.json"));
    delete curl.sentences;
    write(join(copy, "curl/client.json"), JSON.stringify(curl, null, 2));
    write(join(copy, "broken/client.json"), "{ not json");
    const bad = readClients(copy);
    ensure(isDeepStrictEqual(bad.clients.map(client => client.id), ["chat-copy", "claude-code", "connector"]), `the clients of the copy: ${bad.clients.map(client => client.id).join(", ")}`);
    const reasons = Object.fromEntries(bad.left.map(item => [item.file, item.reason]));
    ensure(reasons["curl/client.json"] === "sentences is missing" && /^not JSON/.test(reasons["broken/client.json"] ?? ""), `the reasons: ${JSON.stringify(bad.left)}`);
    note(`clients/: ${shipped.clients.map(client => `${client.id}/ (${client.pick ? "Add an agent and New handbook" : "not offered"}${client.prefix ? `, prefix ${client.prefix}${client.local ? ", local" : ""}` : ""}${client.pickFirst ? ", picked first" : ""})`).join(", ")}. Nothing left out. The reader blocks come from src/readers/claude-code/connection-block.ts and src/readers/package/connection-block.ts.`);
    note(`A copy with curl/client.json without sentences and a broken/client.json: the clients ${bad.clients.map(client => client.id).join(", ")}; left out: ${bad.left.map(item => `${item.file}: ${item.reason}`).join("; ")}.`);
  });

  let createdTree: { before: string[]; after: string[] } | undefined;
  await check(10, async note => {
    const runBefore = tree(run).filter(path => !path.startsWith("tmp/"));
    const reply = await action("handbook-create", { name: "fresh", start: "coding", clients: ["claude-code", "curl"] });
    createdTree = { before: runBefore, after: tree(run).filter(path => !path.startsWith("tmp/")) };
    const folder = join(newBooks, "fresh");
    ensure(reply?.name === "fresh" && reply.handbook === folder && reply.traces === join(data, "fresh", "traces"), `the answer: ${JSON.stringify(reply)}`);
    ensure(isDeepStrictEqual(tree(folder), ["architecture/", "architecture/index.md", "connections/", "connections/index.md", "index.md", "plans/", "plans/index.md", "product/", "product/index.md"]), `the handbook folder: ${tree(folder).join(", ")}`);
    const texts = [...allText(folder), ...allText(join(data, "fresh")).map(item => ({ ...item, path: `state/${item.path}` }))];
    const blank = texts.filter(item => item.text.includes("{{"));
    ensure(!blank.length, `a blank in ${blank.map(item => item.path).join(", ")}`);
    ensure(read(join(folder, "index.md")).startsWith("# fresh handbook\n\nThis handbook keeps what a coding agent needs to understand and develop fresh across sessions.\n"), `the root index.md: ${read(join(folder, "index.md"))}`);
    const settings = json(join(data, "fresh", "settings.json"));
    ensure(settings.handbook === folder && isDeepStrictEqual(settings.reader, { name: "package" }) && isDeepStrictEqual(settings.clients, ["claude-code", "curl"]) && Number.isFinite(Date.parse(settings.since)), `settings.json: ${JSON.stringify(settings)}`);
    ensure(read(join(data, "fresh", "rules.md")) === read(join(repo, "templates/rules.md")).replaceAll("{{name}}", "fresh"), "rules.md is not the coding rules with the name");
    ensure(isDeepStrictEqual(tree(join(data, "fresh")), ["inbox/", "rules.md", "settings.json"]), `the state folder: ${tree(join(data, "fresh")).join(", ")}`);
    const rows = await action("records", { instance: "fresh" });
    ensure(Array.isArray(rows) && rows.length === 0, `the Sessions listing: ${JSON.stringify(rows)}`);
    const listed = (await action("catalog", {})).instances?.find((item: any) => item.name === "fresh");
    ensure(listed && !listed.problem && listed.inputs.length === 1 && listed.inputs[0].adapter === "package/1", `the catalog: ${JSON.stringify(listed)}`);
    const fsList = await call("GET", `/fs/list?path=${encodeURIComponent(folder)}`);
    ensure(fsList.status === 200, `/fs/list of the handbook folder: ${fsList.status} ${fsList.body}`);
    const value = await view("fresh");
    ensure(value.address === CONNECT_ADDRESS && value.serve === true && !value.lines.length, `the view: ${JSON.stringify({ address: value.address, serve: value.serve, lines: value.lines })}`);
    ensure(isDeepStrictEqual(value.blocks.map((block: any) => `${block.key} ${block.state}`), ["waiting:claude-code waiting", "waiting:curl waiting"]), `the blocks: ${JSON.stringify(value.blocks)}`);
    const [hooks, curl] = value.blocks;
    ensure(hooks.command === "gcontext connect <server> fresh" && hooks.calls.every((item: any) => !item.seen) && hooks.calls[0].address === "/hooks/fresh/<agent>", `the waiting hooks block: ${JSON.stringify(hooks)}`);
    ensure(curl.command.includes("<server>/agents/fresh") && curl.command.includes("<server>/text/fresh/<agent>?test=1") && curl.calls.every((item: any) => !item.seen), `the waiting curl block: ${JSON.stringify(curl)}`);
    note(`handbook-create: ${JSON.stringify(reply)}`);
    note(`settings.json: ${JSON.stringify(settings)}`);
    note(`The root index.md:\n${read(join(folder, "index.md")).trimEnd()}`);
    note(`No {{ in the ${texts.length} files. The Sessions listing gives ${rows.length} rows and no error; the viewer lists fresh with the source ${listed.inputs[0].location}; /fs/list of its folder gives ${fsList.status}.`);
    note(`The Connection view (address ${value.address}, the page puts it in place of <server>):\n${value.blocks.map(blockLines).join("\n")}`);
  });

  await check(11, async note => {
    const reply = await action("handbook-create", { name: "copied", start: "copy", from: name, clients: ["curl"] });
    const folder = join(newBooks, "copied");
    ensure(reply?.name === "copied" && isDeepStrictEqual(reply.files, ["index.md"]), `the answer: ${JSON.stringify(reply)}`);
    ensure(read(join(data, "copied", "rules.md")) === read(join(data, name, "rules.md")), "rules.md is not a copy of the rules of gtasks");
    ensure(isDeepStrictEqual(tree(folder), ["index.md"]), `the handbook folder: ${tree(folder).join(", ")}`);
    const index = read(join(folder, "index.md"));
    ensure(!index.includes("{{") && index.startsWith("# copied handbook\n"), `index.md: ${index}`);
    note(`handbook-create: ${JSON.stringify(reply)}. rules.md is the rules.md of ${name}, byte for byte.`);
    note(`index.md:\n${index.trimEnd()}`);
  });

  await check(12, async note => {
    const before = { data: tree(data), books: tree(newBooks) };
    const cases: Array<[string, object, RegExp]> = [
      ["the taken name gtasks", { name, start: "coding", clients: ["curl"] }, /is taken/],
      ["the taken name fresh", { name: "fresh", start: "coding", clients: ["curl"] }, /is taken/],
      ["the name ../x", { name: "../x", start: "coding", clients: ["curl"] }, /letters, digits/],
      ["the name a b", { name: "a b", start: "coding", clients: ["curl"] }, /letters, digits/],
      ["the name -x", { name: "-x", start: "coding", clients: ["curl"] }, /letters, digits/],
      ["an empty name", { name: "", start: "coding", clients: ["curl"] }, /letters, digits/],
      ["a handbook folder with files", { name: "occupied", start: "coding", clients: ["curl"] }, /exists and holds files/],
      ["no client", { name: "noclient", start: "coding", clients: [] }, /one or more clients/],
      ["a client that a new handbook cannot pick", { name: "inbox", start: "coding", clients: ["package-inbox"] }, /not a client that a new handbook can pick/],
      ["the rules of a handbook that does not exist", { name: "nocopy", start: "copy", from: "nobody", clients: ["curl"] }, /No handbook nobody/],
    ];
    for (const [what, body, expected] of cases) {
      const answer = await http(port, "POST", "/workspace/handbook-create", JSON.stringify(body), asJson);
      ensure(answer.status === 400 && expected.test(answer.json?.error ?? "") && !/[{]|ZodError|at .*\.ts/.test(answer.json.error), `${what}: ${answer.status} ${answer.body.slice(0, 300)}`);
      note(`${what}: ${answer.status} ${answer.json.error}`);
    }
    ensure(isDeepStrictEqual(tree(data), before.data) && isDeepStrictEqual(tree(newBooks), before.books), `a refused Create wrote: ${[...tree(data).filter(path => !before.data.includes(path)), ...tree(newBooks).filter(path => !before.books.includes(path))].join(", ")}`);
    note("The data folder and the handbooks folder have the same files before and after.");
  });

  await check(13, async note => {
    ensure(createdTree, "needs check 10");
    const added = createdTree!.after.filter(path => !createdTree!.before.includes(path));
    const gone = createdTree!.before.filter(path => !createdTree!.after.includes(path));
    const outside = added.filter(path => !path.startsWith("data/fresh/") && !path.startsWith("handbooks-new/fresh/"));
    ensure(!gone.length && !outside.length && added.length > 0, `Create wrote outside: ${outside.join(", ")}; removed: ${gone.join(", ")}`);
    ensure(isDeepStrictEqual(tree(join(run, "projects")), ["local/"]), `the project folders: ${tree(join(run, "projects")).join(", ")}`);
    note(`Create of fresh added ${added.length} paths, all under data/fresh/ and handbooks-new/fresh/: ${added.join(", ")}. The project folder of local is still empty.`);
  });

  await check(14, async note => {
    viewer = await start("viewer", baseEnv);
    const reply = await action("handbook-create", { name: "viewer-made", start: "coding", clients: ["curl"] }, viewer.port);
    ensure(reply?.name === "viewer-made" && existsSync(join(newBooks, "viewer-made", "index.md")) && existsSync(join(data, "viewer-made", "settings.json")), `Create on gcontext viewer: ${JSON.stringify(reply)}`);
    const value = await view("viewer-made", viewer.port);
    ensure(value.serve === false && value.address === null && value.blocks[0]?.command?.includes("<server>/text/viewer-made/<agent>?test=1"), `the view on gcontext viewer: ${JSON.stringify(value).slice(0, 300)}`);
    const agents = await http(viewer.port, "POST", `/agents/${name}`, JSON.stringify({ id: "x", client: "curl", does: "send" }), asJson);
    ensure(!agents.json?.schema, `gcontext viewer took a register: ${agents.status} ${agents.body.slice(0, 200)}`);
    note(`gcontext viewer: handbook-create gives ${JSON.stringify(reply)}. Its Connection view has serve ${value.serve} and address ${value.address}, so the commands keep <server>: ${value.blocks[0].command.split("\n")[1]}`);
    await stop(viewer);
  });

  await check(15, async note => {
    const project = join(run, "projects/laptop-project");
    mkdirSync(project, { recursive: true });
    const macEnv: NodeJS.ProcessEnv = { ...baseEnv, GCONTEXT_DATA_DIR: macData, CLAUDE_CONFIG_DIR: join(run, "mac-claude") };
    const callsBefore = claudeArgs().length;
    const first = cli(macEnv, project, "connect", base, name, "--agent", "laptop", "--label", "Laptop");
    ensure(first.code === 0, `the first connect: ${first.stdout}${first.stderr}`);
    const wanted = ["mcp", "add", "--scope", "local", "--transport", "http", "gcontext", `${base}/mcp/${name}/laptop`];
    ensure(isDeepStrictEqual(claudeArgs().slice(callsBefore), [wanted]), `the claude calls of the first connect: ${JSON.stringify(claudeArgs().slice(callsBefore))}`);
    // An earlier gcontext connect wrote the door with no agent. The next connect must replace it.
    const stateFile = join(macData, name, "load/connect.json");
    const state = json(stateFile);
    ensure(state.mcp === `${base}/mcp/${name}/laptop`, `connect.json: ${JSON.stringify(state)}`);
    write(stateFile, `${JSON.stringify({ ...state, mcp: `${base}/mcp/${name}` }, null, 2)}\n`);
    const middle = claudeArgs().length;
    const second = cli(macEnv, project, "connect", base, name, "--agent", "laptop", "--label", "Laptop");
    ensure(second.code === 0 && !/No change/.test(second.stdout), `the second connect: ${second.stdout}${second.stderr}`);
    ensure(isDeepStrictEqual(claudeArgs().slice(middle), [["mcp", "remove", "--scope", "local", "gcontext"], wanted]), `the claude calls of the second connect: ${JSON.stringify(claudeArgs().slice(middle))}`);
    ensure(json(stateFile).mcp === `${base}/mcp/${name}/laptop`, "the second connect kept the old address");
    const last = claudeArgs().length;
    const third = cli(macEnv, project, "connect", base, name, "--agent", "laptop", "--label", "Laptop");
    ensure(third.code === 0 && /No change/.test(third.stdout) && claudeArgs().length === last, `the third connect: ${third.stdout}${third.stderr}`);
    const agent = json(join(agentsDir, "laptop.json"));
    ensure(agent.schema === 1 && agent.reader.project === realpathSync(project), `the agent file of laptop: ${JSON.stringify(agent)}`);
    await sleep(FLUSH);
    ensure(seenOf("laptop")?.register?.count === 3, `the log of laptop: ${JSON.stringify(seenOf("laptop"))}`);
    note(`The first connect runs: claude ${wanted.join(" ")}`);
    note(`With connect.json set to the old address ${base}/mcp/${name}, the second connect runs: ${claudeArgs().slice(middle, last).map(args => `claude ${args.join(" ")}`).join("; ")}`);
    note(`The third connect: ${third.stdout.trim()}`);
    note(`The log of laptop: ${JSON.stringify(seenOf("laptop"))}`);
  });

  // Phase 3: the Test of an agent. These checks run before check 16, which stops gcontext serve. They do not call the
  // agent notes, so the log file of notes is quiet for check 16.
  const ALL_OK = [{ check: "handbook", ok: true }, { check: "agent", ok: true }, { check: "sends", ok: true }];
  const checkAction = (handbookName: string, agent: string) => http(port, "POST", "/workspace/connection-check", JSON.stringify({ instance: handbookName, agent }), asJson);
  const plainReason = (text: unknown) => typeof text === "string" && !!text && !/[{}]|ZodError|\n\s+at /.test(text);

  await check(18, async note => {
    const laptopRecords = join(data, name, "records/projects", realpathSync(join(run, "projects/laptop-project")).replace(/[^a-zA-Z0-9]/g, "-"));
    const mailer = await register("copied", { id: "mailer", label: "Mailer", client: "curl", does: "send" });
    ensure(mailer.status === 200, `the register of mailer in copied: ${mailer.status} ${mailer.body}`);
    // shown: the folder as the artifact names it. The key of the laptop project holds the temporary folder.
    const cases = [
      { handbook: name, agent: macbook, folder: records, made: false, shown: records.slice(run.length + 1) },
      { handbook: name, agent: "notes", folder: join(data, name, "text"), made: false, shown: "data/gtasks/text" },
      { handbook: name, agent: "laptop", folder: laptopRecords, made: true, shown: "data/gtasks/records/projects/<key of the laptop project>" },
      { handbook: "copied", agent: "mailer", folder: join(data, "copied", "text"), made: true, shown: "data/copied/text" },
    ];
    for (const item of cases) {
      ensure(existsSync(item.folder) === !item.made, `${item.agent}: ${item.folder} ${existsSync(item.folder) ? "exists" : "is missing"} before the check`);
      const before = tree(item.folder);
      const t0 = Date.now();
      const answer = await checkAction(item.handbook, item.agent);
      const t1 = Date.now();
      ensure(answer.status === 200 && isDeepStrictEqual(answer.json?.checks, ALL_OK), `the check of ${item.agent}: ${answer.status} ${answer.body}`);
      const now = Date.parse(answer.json.now);
      ensure(now >= t0 - 1000 && now <= t1 + 1000, `the start of the test ${answer.json.now} is not the time of the check`);
      ensure(existsSync(item.folder) && statSync(item.folder).isDirectory(), `${item.folder} is not a folder after the check`);
      ensure(isDeepStrictEqual(tree(item.folder), before), `the check changed ${item.folder}: ${before.join(", ")} then ${tree(item.folder).join(", ")}`);
      note(`${item.handbook}/${item.agent}: ${answer.body}. ${item.shown} ${item.made ? "was missing; the check made it, empty" : `holds the same ${before.length} files before and after`}.`);
    }
  });

  await check(19, async note => {
    // gone: a handbook whose handbook folder is missing. broken.json: the agent file of check 7. ghost: no agent file.
    write(join(data, "gone", "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/gone"), reader: { name: "package" } }, null, 2));
    write(join(data, "gone", "rules.md"), rules);
    const made = await register("gone", { id: "mailer", client: "curl", does: "send" });
    ensure(made.status === 200, `the register of mailer in gone: ${made.status} ${made.body}`);
    const cases: Array<[string, string, string, Record<string, RegExp | true>]> = [
      ["a handbook folder that is missing", "gone", "mailer", { handbook: /^The handbook folder .*\/handbooks\/gone is missing\.$/, agent: true, sends: true }],
      ["an agent file that does not read", name, "broken", { handbook: true, agent: /^The agent file broken\.json does not read\. Register the agent again\.$/, sends: /agent file/ }],
      ["an agent with no file", name, "ghost", { handbook: true, agent: /^No agent file ghost\.json\. Register the agent again\.$/, sends: /agent file/ }],
    ];
    for (const [what, handbookName, agent, wanted] of cases) {
      const answer = await checkAction(handbookName, agent);
      ensure(answer.status === 200 && !answer.json?.error && Array.isArray(answer.json?.checks), `${what}: ${answer.status} ${answer.body}`);
      for (const item of answer.json.checks) {
        const expected = wanted[item.check];
        if (expected === true) ensure(item.ok === true && !item.reason, `${what}, ${item.check}: ${JSON.stringify(item)}`);
        else ensure(item.ok === false && plainReason(item.reason) && expected!.test(item.reason), `${what}, ${item.check}: ${JSON.stringify(item)}`);
      }
      note(`${what}: ${answer.json.checks.map((item: any) => `${item.check} ${item.ok ? "ok" : `failed: "${item.reason}"`}`).join("; ")}`);
    }
    ensure(!existsSync(join(data, name, "seen", "ghost.json")) && !existsSync(join(data, name, "seen", "broken.json")), "a check wrote a log");
  });

  await check(20, async note => {
    const made = await register(name, { id: "probe", label: "Probe", client: "curl", does: "both" });
    const readBefore = await doorRead(`/mcp/${name}/probe`);
    ensure(made.status === 200 && readBefore.status === 200, `the register and the read of probe: ${made.status}, ${readBefore.status}`);
    await sleep(50);
    const checked = (await checkAction(name, "probe")).json;
    ensure(isDeepStrictEqual(checked?.checks, ALL_OK), `the check of probe: ${JSON.stringify(checked)}`);
    const start = Date.parse(checked.now);
    // A call counts when its time is after the start. The times have milliseconds, and a person never acts in the same
    // millisecond as the check, so the proof waits a little too.
    await sleep(20);
    const t0 = Date.now();
    const sent = await call("POST", `/text/${name}/probe?test=1`, "A test send after the start.");
    ensure(sent.status === 200 && isDeepStrictEqual(sent.json, { state: "test" }), `the test send: ${sent.status} ${sent.body}`);
    const block = blockOf(await view(name), "agent:probe");
    const elapsed = Date.now() - t0;
    const fileNow = seenOf("probe");
    const sendSeen = callOf(block, "send")?.seen, readSeen = callOf(block, "read")?.seen;
    ensure(elapsed < 2000, `the view answered ${elapsed} ms after the send`);
    ensure(sendSeen?.from === "log" && sendSeen.count === 1 && Date.parse(sendSeen.last) > start, `the send in the view: ${JSON.stringify(sendSeen)}, start ${checked.now}`);
    ensure(!fileNow?.send, `the log file has the send already, so this does not prove the counts in memory: ${JSON.stringify(fileNow)}`);
    ensure(readSeen?.from === "log" && Date.parse(readSeen.last) < start, `the read before the start: ${JSON.stringify(readSeen)}, start ${checked.now}`);
    await sleep(FLUSH);
    const fileLater = seenOf("probe");
    ensure(fileLater?.send?.count === 1 && fileLater?.read?.count === 1 && fileLater?.send?.last === sendSeen.last, `the log file after the write: ${JSON.stringify(fileLater)}`);
    note(`The start of the test: ${checked.now}. A read of probe before it: ${readSeen.last}. A test send after it: the view shows ${sendSeen.last} (count ${sendSeen.count}) ${elapsed} ms after the send answer, while the log file holds ${JSON.stringify(Object.keys(fileNow ?? {}))}.`);
    note(`After the write of the log: ${JSON.stringify(fileLater)}`);
  });

  await check(21, async note => {
    const textFolder = join(data, name, "text");
    const listing = async () => ((await action("records", { instance: name })) as any[]).map(row => `${row.input} ${row.path}`).sort();
    const sendCount = async (agent: string) => callOf(blockOf(await view(name), `agent:${agent}`), "send")?.seen?.count ?? 0;
    const filesBefore = tree(textFolder), rowsBefore = await listing(), countBefore = await sendCount("notes2");
    const answer = await call("POST", `/text/${name}/notes2?test=1&title=A%20test`, "test");
    ensure(answer.status === 200 && isDeepStrictEqual(answer.json, { state: "test" }), `the test send: ${answer.status} ${answer.body}`);
    const countAfter = await sendCount("notes2");
    ensure(countAfter === countBefore + 1, `the send count of notes2: ${countBefore} then ${countAfter}`);
    ensure(isDeepStrictEqual(tree(textFolder), filesBefore), `the text folder changed: ${tree(textFolder).filter(path => !filesBefore.includes(path)).join(", ")}`);
    const rowsAfter = await listing();
    ensure(isDeepStrictEqual(rowsAfter, rowsBefore), `the listing changed: ${rowsAfter.filter(row => !rowsBefore.includes(row)).join(", ")}`);
    note(`POST /text/${name}/notes2?test=1&title=A%20test with "test": ${answer.status} ${answer.body}. The send count of notes2 goes from ${countBefore} to ${countAfter}. The text folder keeps its ${filesBefore.length} files, and the listing keeps its ${rowsBefore.length} rows.`);

    const strict = "strict";
    write(join(data, strict, "settings.json"), JSON.stringify({ handbook: join(run, "handbooks/strict"), reader: { name: "package" }, evidence: { decision: ["user"] } }, null, 2));
    write(join(data, strict, "rules.md"), rules);
    const madeStrict = await register(strict, { id: "mailer", client: "curl", does: "send" });
    const madeReadonly = await register(name, { id: "readonly", client: "curl", does: "read" });
    ensure(madeStrict.status === 200 && madeReadonly.status === 200, `the registers: ${madeStrict.status}, ${madeReadonly.status}`);
    const cases: Array<[string, string, string, number, RegExp]> = [
      ["an agent that did not register", `/text/${name}/ghost?test=1`, "test", 404, /Register it first/],
      ["an agent that reads only", `/text/${name}/readonly?test=1`, "test", 403, /read only/],
      ["an empty text", `/text/${name}/notes2?test=1`, "", 400, /empty/],
      ["only spaces", `/text/${name}/notes2?test=1`, "   \n  ", 400, /empty/],
      ["a handbook with evidence", `/text/${strict}/mailer?test=1`, "test", 409, /evidence/],
      ["test=yes", `/text/${name}/notes2?test=yes`, "test", 400, /\?test=1/],
    ];
    for (const [what, path, text, status, expected] of cases) {
      const refused = await call("POST", path, text);
      ensure(refused.status === status && expected.test(refused.json?.error ?? ""), `${what}: ${refused.status} ${refused.body}`);
      note(`${what}: ${refused.status} ${refused.json.error}`);
    }
    await sleep(FLUSH);
    ensure(await sendCount("notes2") === countAfter && !seenOf("readonly")?.send && !existsSync(join(data, name, "seen", "ghost.json")) && !seenOf("mailer", strict)?.send,
      `a refused test send was counted: ${JSON.stringify({ notes2: await sendCount("notes2"), readonly: seenOf("readonly"), strict: seenOf("mailer", strict) })}`);
    ensure(isDeepStrictEqual(tree(textFolder), filesBefore) && !existsSync(join(data, strict, "text")), "a refused test send wrote a text");
    note(`No refused send is counted: notes2 stays at ${countAfter}, readonly and the mailer of strict have no send. Nothing new in the text folder of ${name}; strict has no text folder.`);
  });

  await check(22, async note => {
    const shipped = readClients();
    for (const id of ["claude-code", "curl"]) {
      const client = shipped.clients.find(item => item.id === id);
      ensure(client, `no client ${id}`);
      for (const item of client!.calls.filter(item => item.kind !== "register")) ensure(item.test && item.help, `${id}, the call ${item.does}: test ${item.test}, help ${item.help}`);
    }
    const curlSend = shipped.clients.find(item => item.id === "curl")!.calls.find(item => item.kind === "send")!;
    ensure(curlSend.testCommand === 'curl --data-binary "test" "<server>/text/<name>/<agent>?test=1"', `the test command of curl: ${curlSend.testCommand}`);
    // A copy of the catalogue with no test texts at all: every client still loads.
    const copy = join(run, "clients-plain");
    copyCatalogue(copy);
    for (const id of files(copy)) {
      const value = json(join(copy, id, "client.json"));
      for (const item of value.calls) { delete item.test; delete item.help; delete item.testCommand; }
      write(join(copy, id, "client.json"), JSON.stringify(value, null, 2));
    }
    const plain = readClients(copy);
    ensure(plain.clients.length === shipped.clients.length && !plain.left.length && plain.clients.every(client => client.calls.every(item => !item.test && !item.help && !item.testCommand)),
      `the catalogue with no test texts: ${JSON.stringify(plain.left)}`);
    const value = await view(name);
    const blank = /<(server|name|agent|project)>/;
    const texts: string[] = [];
    for (const blockKey of [`agent:${macbook}`, "agent:notes"]) {
      const block = blockOf(value, blockKey);
      for (const item of block.calls.filter((entry: any) => entry.kind !== "register")) {
        ensure(item.test && item.help, `${blockKey}, the call ${item.does}: no test or help in the view`);
        for (const text of [item.test, item.testCommand, item.help].filter(Boolean)) {
          ensure(!blank.test(text), `a blank in ${blockKey}, the call ${item.does}: ${text}`);
          texts.push(`${blockKey} ${item.does}: ${text}`);
        }
      }
    }
    const mac = blockOf(value, `agent:${macbook}`), notes = blockOf(value, "agent:notes");
    ensure(callOf(mac, "start").test === "Open a new Claude Code conversation in the project folder, `~/Documents/projects/gtasks`.",`the start test of macbook: ${callOf(mac, "start").test}`);
    ensure(callOf(mac, "start").help.includes(`\`curl -s -o /dev/null -w "%{http_code}" ${CONNECT_ADDRESS}/\``) && callOf(mac, "start").help.includes(`\`gcontext connect ${CONNECT_ADDRESS} ${name}\``), `the start help of macbook: ${callOf(mac, "start").help}`);
    ensure(callOf(notes, "send").testCommand === `curl --data-binary "test" "${CONNECT_ADDRESS}/text/${name}/notes?test=1"`, `the test command of notes: ${callOf(notes, "send").testCommand}`);
    note(`clients/: claude-code and curl have a test and a help for each call but the register. A copy with no test texts loads all ${plain.clients.length} clients.`);
    note(`The filled texts in the Connection view of ${name} (GCONTEXT_CONNECT_ADDRESS ${CONNECT_ADDRESS}):\n${texts.join("\n")}`);
  });

  await check(23, async note => {
    const checked = (await checkAction(name, "notes2")).json;
    ensure(isDeepStrictEqual(checked?.checks, ALL_OK), `the check of notes2: ${JSON.stringify(checked)}`);
    await sleep(20);
    const command: string | undefined = callOf(blockOf(await view(name), "agent:notes2"), "send")?.testCommand;
    ensure(command?.startsWith(`curl --data-binary "test" "${CONNECT_ADDRESS}/text/${name}/notes2?test=1"`), `the test command of notes2: ${command}`);
    // The command as a person copies it, with the address of this server, split at its spaces and quotes as a shell
    // splits it. The proxy variables of this shell do not reach curl: the server is on 127.0.0.1.
    const local = command!.replace(CONNECT_ADDRESS, base);
    const [program, ...args] = [...local.matchAll(/"([^"]*)"|(\S+)/g)].map(match => match[1] ?? match[2]!);
    const curlEnv = Object.fromEntries(Object.entries(baseEnv).filter(([k]) => !/_proxy$/i.test(k)));
    const ran = spawnSync(program!, args, { env: curlEnv, encoding: "utf8", timeout: 30000 });
    log.push({ command: [program, ...args], code: ran.status, stdout: ran.stdout, stderr: (ran.stderr ?? "").slice(-300) });
    let answer: unknown = null;
    try { answer = JSON.parse(ran.stdout); } catch { answer = ran.stdout; }
    ensure(ran.status === 0 && isDeepStrictEqual(answer, { state: "test" }), `curl: ${ran.status} ${ran.stdout} ${(ran.stderr ?? "").slice(-200)}`);
    const seen = callOf(blockOf(await view(name), "agent:notes2"), "send")?.seen;
    ensure(seen && Date.parse(seen.last) > Date.parse(checked.now), `the send of notes2: ${JSON.stringify(seen)}, start ${checked.now}`);
    note(`The test command in the view: ${command}`);
    note(`Run with the address of this server: ${ran.stdout.trim()}. The send of notes2 is at ${seen.last}, after the start ${checked.now}.`);
  });

  await check(24, async note => {
    const copy = join(run, "clients-prefix");
    copyCatalogue(copy);
    const client = (id: string, extra: object) => write(join(copy, id, "client.json"), JSON.stringify({ ...json(join(copy, "curl/client.json")), id, name: id, ...extra }, null, 2));
    client("aa-text", { prefix: "/text" });
    client("ab-workspace", { prefix: "/workspace" });
    client("chat-second", { prefix: "/chat" });
    client("local-only", { local: true });
    client("own", { prefix: "/own", local: true });
    mkdirSync(join(copy, "empty"), { recursive: true });
    write(join(copy, "README.md"), "# Not a client\n");
    const value = readClients(copy);
    const reasons = Object.fromEntries(value.left.map(item => [item.file, item.reason]));
    ensure(isDeepStrictEqual(value.clients.map(item => item.id), ["chat-copy", "claude-code", "connector", "curl", "own"]), `the clients: ${value.clients.map(item => item.id).join(", ")}`);
    ensure(value.clients.find(item => item.id === "chat-copy")?.prefix === "/chat", "chat-copy lost its prefix");
    ensure(reasons["aa-text/client.json"] === "the prefix /text is an address of the core" && reasons["ab-workspace/client.json"] === "the prefix /workspace is an address of the core"
      && reasons["chat-second/client.json"] === "the prefix /chat belongs to the client chat-copy" && reasons["local-only/client.json"] === "local: local needs a prefix"
      && reasons["empty/client.json"] === "client.json is missing" && value.left.length === 5, `the reasons: ${JSON.stringify(value.left)}`);
    note(`A copy of clients/ with five more folders and a README.md: the clients ${value.clients.map(item => item.id).join(", ")}; left out: ${value.left.map(item => `${item.file}: ${item.reason}`).join("; ")}. README.md is not a folder, so it is not a client.`);
  });

  await check(25, async note => {
    const copy = join(run, "clients-loader");
    copyCatalogue(copy);
    const client = (id: string, extra: object) => write(join(copy, id, "client.json"), JSON.stringify({ ...json(join(copy, "curl/client.json")), id, name: id, ...extra }, null, 2));
    client("good", { prefix: "/good" });
    client("no-server", { prefix: "/none" });
    client("throws", { prefix: "/throws" });
    client("no-route", { prefix: "/noroute" });
    const answer = (res: ServerResponse, text: string) => { res.statusCode = 200; res.end(text); };
    const loaded = await loadClientRoutes(copy, {
      "chat-copy": () => import("../../clients/chat-copy/server.js"),
      "claude-code": () => import("../../clients/claude-code/server.js"),
      curl: async () => ({ route: () => undefined }),
      good: async () => ({ route: (req, res, tools) => { if (req.url?.endsWith("/boom")) throw tools.error(418, "The route of good fails here."); answer(res, `good ${req.url}`); } }),
      throws: async () => { throw new Error("a broken import"); },
      "no-route": async () => ({}) as unknown as ClientServer,
    });
    const reasons = Object.fromEntries(loaded.left.map(item => [item.file, item.reason]));
    ensure(isDeepStrictEqual(loaded.routes.map(item => `${item.id} ${item.prefix} ${item.local}`), ["chat-copy /chat true", "claude-code /hooks false", "good /good false"]), `the routes: ${JSON.stringify(loaded.routes.map(item => item.id))}`);
    ensure(reasons["no-server/server.ts"] === "the client declares the prefix /none, and clients/index.ts has no server.ts for it"
      && reasons["throws/server.ts"] === "server.ts throws when it loads: a broken import" && reasons["no-route/server.ts"] === "server.ts exports no function route"
      && reasons["curl/server.ts"] === "the client has a server.ts and declares no prefix in its client.json" && loaded.left.length === 4, `the reasons: ${JSON.stringify(loaded.left)}`);
    // The router of the loaded routes, on a plain HTTP server of this process.
    const route = clientRouter(loaded.routes);
    const server = httpServer((req, res) => { void route(req, res).then(done => { if (!done) { res.statusCode = 404; res.end("not a client address"); } }); });
    await new Promise<void>(done => server.listen(0, "127.0.0.1", () => done()));
    const local = (server.address() as { port: number }).port;
    try {
      const rows: string[] = [];
      for (const path of ["/good/a/b", "/goodness", "/good/boom", "/good", "/throws/x", "/none/x"]) {
        const reply = await http(local, "GET", path);
        rows.push(`GET ${path}: ${reply.status} ${reply.body}`);
      }
      ensure(isDeepStrictEqual(rows, ["GET /good/a/b: 200 good /good/a/b", "GET /goodness: 404 not a client address", 'GET /good/boom: 418 {"error":"The route of good fails here."}',
        "GET /good: 200 good /good", "GET /throws/x: 404 not a client address", "GET /none/x: 404 not a client address"]), `the answers:\n${rows.join("\n")}`);
      note(`Routes: ${loaded.routes.map(item => `${item.id} ${item.prefix}${item.local ? " (local)" : ""}`).join(", ")}. Left out: ${loaded.left.map(item => `${item.file}: ${item.reason}`).join("; ")}.`);
      note(rows.join("\n"));
    } finally { await new Promise(done => server.close(done)); }
  });

  await check(26, async note => {
    const out = join(run, "hook-answers-now.json");
    const ran = spawnSync(process.execPath, ["--import", "tsx", join(repo, "tests/e2e/hook-answers.ts"), repo, out], { cwd: repo, encoding: "utf8", timeout: 120000,
      env: { ...clean, TMPDIR: tmp } });
    ensure(ran.status === 0, `tests/e2e/hook-answers.ts ended with ${ran.status}: ${ran.stderr.slice(0, 400)}`);
    const before = json(join(repo, "tests/e2e/answers/hook-answers-before.json")) as Array<{ call: string; status: number; body: string }>;
    const now = json(out) as typeof before;
    const differ = before.filter((item, index) => !isDeepStrictEqual(item, now[index]));
    ensure(now.length === before.length && !differ.length, `answers that differ: ${differ.map(item => item.call).join(", ")}; ${JSON.stringify(now.filter((item, index) => !isDeepStrictEqual(item, before[index]))).slice(0, 600)}`);
    note(`${now.length} calls, each with the same status, type, and body as before the move: ${now.map(item => `${item.call} ${item.status || ""}`.trim()).join("; ")}.`);
  });

  await check(27, async note => {
    const shipped = readClients();
    const defaults = shipped.clients.filter(item => item.registerDefault).map(item => item.id);
    const hooks = shipped.clients.find(item => item.id === "claude-code");
    ensure(isDeepStrictEqual(defaults, ["claude-code"]) && hooks?.prefix === "/hooks" && hooks.sessionType === "claude-code-record" && hooks.commands?.map(item => item.name).join(",") === "connect",
      `the shipped catalogue: ${JSON.stringify({ defaults, prefix: hooks?.prefix, sessionType: hooks?.sessionType, commands: hooks?.commands })}`);
    const copy = join(run, "clients-default");
    copyCatalogue(copy);
    const client = (id: string, extra: object) => write(join(copy, id, "client.json"), JSON.stringify({ ...json(join(copy, "curl/client.json")), id, name: id, ...extra }, null, 2));
    const command = (commandName: string) => ({ name: commandName, words: 0, options: [], usage: commandName, about: ["A test command."] });
    client("second-default", { registerDefault: true });
    client("takes-serve", { commands: [command("serve")] });
    client("takes-connect", { commands: [command("connect")] });
    client("own-command", { commands: [command("hello")] });
    const value = readClients(copy);
    const reasons = Object.fromEntries(value.left.map(item => [item.file, item.reason]));
    ensure(isDeepStrictEqual(value.clients.map(item => item.id), ["chat-copy", "claude-code", "connector", "curl", "own-command"]), `the clients: ${value.clients.map(item => item.id).join(", ")}`);
    ensure(reasons["second-default/client.json"] === "registerDefault belongs to the client claude-code" && reasons["takes-serve/client.json"] === "the command serve is a command of gcontext"
      && reasons["takes-connect/client.json"] === "the command connect belongs to the client claude-code" && value.left.length === 3, `the reasons: ${JSON.stringify(value.left)}`);
    const helpText = cli(baseEnv, run, "--help");
    ensure(helpText.code === 0 && /Server:[\s\S]*\n  connect <server> <name>/.test(helpText.stdout) && cli(baseEnv, run, "connect", "--help").stdout.includes("--agent <id>"), `gcontext --help: ${helpText.stdout.slice(-900)}`);
    const unknown = cli(baseEnv, run, "connect", "http://127.0.0.1:1");
    ensure(unknown.code === 2 && /takes 2 words/.test(unknown.stderr), `connect with one word: ${unknown.code} ${unknown.stderr}`);
    note(`The shipped catalogue: registerDefault ${defaults.join(", ")}; claude-code has the prefix /hooks, the session type claude-code-record, and the command connect. A copy with four more clients: left out ${value.left.map(item => `${item.file}: ${item.reason}`).join("; ")}.`);
    note(`The Server heading lists connect and its command help includes the agent option; gcontext connect with one word ends with 2: ${unknown.stderr.trim()}`);
  });

  await check(28, async note => {
    const value = await view("renamed");
    const block = blockOf(value, "agent:testbox");
    ensure(block && block.client.id === "claude-code" && block.client.name === "Claude Code" && !value.lines.length, `the view of renamed: ${JSON.stringify(value).slice(0, 400)}`);
    const started = await call("POST", "/hooks/renamed/testbox", JSON.stringify({ ...hookInput("SessionStart", { source: "startup" }), cwd: renamedProject }), asJson);
    ensure(started.status === 200 && /This project has the gcontext handbook renamed/.test(started.json?.hookSpecificOutput?.additionalContext ?? ""), `the start hook of testbox: ${started.status} ${started.body.slice(0, 300)}`);
    note(`agents/testbox.json has schema 2 and "client": "claude-code-hooks". Its block: client ${block.client.id} (${block.client.name}). Its start hook answers ${started.status} with the start text.`);
  });

  await check(29, async note => {
    const reads = async () => callOf(blockOf(await view("renamed"), "agent:testbox"), "read")?.seen?.count ?? 0;
    const before = await reads();
    const answer = { path: "index.md" };
    const plugin = await call("POST", "/hooks/renamed/testbox", JSON.stringify(hookInput("PostToolUse", { tool_name: "mcp__plugin_gcontext_gcontext__read", tool_input: answer,
      tool_response: [{ type: "text", text: "index.md: lines 1-1 of 1\n\n# renamed" }] })), asJson);
    const afterPlugin = await reads();
    const other = await call("POST", "/hooks/renamed/testbox", JSON.stringify(hookInput("PostToolUse", { tool_name: "Read", tool_input: { file_path: "/tmp/notes.md" }, tool_response: "notes" })), asJson);
    const afterOther = await reads();
    const classic = await call("POST", "/hooks/renamed/testbox", JSON.stringify(hookInput("PostToolUse", { tool_name: "mcp__gcontext__read", tool_input: answer,
      tool_response: [{ type: "text", text: "index.md: lines 1-1 of 1\n\n# renamed" }] })), asJson);
    const afterClassic = await reads();
    ensure([plugin, other, classic].every(reply => reply.status === 200), `the hooks: ${[plugin, other, classic].map(reply => `${reply.status} ${reply.body.slice(0, 120)}`).join("; ")}`);
    ensure(afterPlugin === before + 1 && afterOther === afterPlugin && afterClassic === afterOther + 1, `the read counts: ${before}, after the plugin read ${afterPlugin}, after Read ${afterOther}, after the connect read ${afterClassic}`);
    note(`The read count of testbox: ${before}, then ${afterPlugin} after mcp__plugin_gcontext_gcontext__read, ${afterOther} after a PostToolUse of Read, ${afterClassic} after mcp__gcontext__read.`);
  });

  await check(30, async note => {
    const value = await view(name);
    const card = value.clients.find((client: any) => client.id === "claude-code");
    ensure(card?.steps?.length === 2 && card.command === "gcontext connect <server> gtasks", `the card of claude-code: ${JSON.stringify(card).slice(0, 400)}`);
    ensure(card.steps[0].command === "claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=<server>" && card.steps[1].list === "/hooks/waiting"
      && card.steps[1].ignore === "/hooks/ignore" && !JSON.stringify(card.steps).includes("GCONTEXT_"), `the steps: ${JSON.stringify(card.steps)}`);
    const agentsBefore = files(agentsDir);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let markup = "", local = "", listed = "";
    const item = { project: "/Users/me/Documents/projects/notes", machine: "macbook", first: new Date(Date.now() - 60_000).toISOString(), last: new Date(Date.now() - 8000).toISOString() };
    try {
      const steps = await vite.ssrLoadModule("/src/client-steps.tsx");
      const props = { client: card.id, name: card.name, steps: card.steps, handbook: name, records: true, taken: [macbook], again: () => undefined };
      const empty = { items: [], error: null, again: () => undefined };
      markup = renderToStaticMarkup(h(steps.StepsView, { ...props, server: CONNECT_ADDRESS, pageAddress: false, waiting: empty }));
      local = renderToStaticMarkup(h(steps.StepsView, { ...props, server: "http://127.0.0.1:4320", pageAddress: true, waiting: empty }));
      listed = renderToStaticMarkup(h(steps.StepsView, { ...props, server: CONNECT_ADDRESS, pageAddress: false, waiting: { items: [item], error: null, again: () => undefined } }));
      ensure(steps.ago(item.last, Date.parse(item.last) + 8000) === "8 seconds ago", "the waiting time with a fixed clock");
      ensure(steps.agentOf("MacBook Air") === "macbook-air" && steps.agentOf("  ") === "" && steps.proposedAgent(item) === "macbook-notes", `agentOf: ${steps.agentOf("MacBook Air")}`);
    } finally { await vite.close(); }
    const plainText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    ensure(!/&lt;(agent|server|name)&gt;/.test(markup + listed), `a blank stays: ${markup.slice(0, 600)}`);
    ensure(markup.includes(`--config server=${CONNECT_ADDRESS}`) && (markup.match(/data-step-number=/g) ?? []).length === 2 && (markup.match(/>Copy</g) ?? []).length === 1
      && !markup.includes("data-agent-name") && !markup.includes("<form") && plainText(markup).includes("Waiting for Claude Code in your project. Open a new conversation there.") && !/class="done"|✓/.test(markup), `the steps with no item: ${plainText(markup)}`);
    ensure(!markup.includes("data-page-address") && local.includes("This is the address of this page. Claude Code may reach the server at another address."), "the line about the page address");
    const shown = plainText(listed);
    ensure(!/class="done"|✓/.test(listed) && !shown.includes("Done on") && (listed.match(/>Copy</g) ?? []).length === 1 && shown.includes("~/Documents/projects/notes")
      && /Claude Code on macbook · opened \d+ (?:seconds?|minutes?) ago · not connected/.test(shown) && shown.includes("Connect to gtasks") && shown.includes("Ignore")
      && listed.includes("value=\"macbook-notes\"") && !shown.includes("Waiting for Claude Code"), `the steps with an item: ${shown}`);
    ensure(isDeepStrictEqual(files(agentsDir), agentsBefore), "the card wrote an agent file");
    const assets = join(repo, "viewer/dist/assets");
    const script = files(assets).filter(file => file.endsWith(".js")).map(file => read(join(assets, file))).join("\n");
    for (const part of ["Other way, with gcontext installed on this machine:", "data-steps", "data-found", "Connect to ", " in your project. Open a new conversation there.", "other folder has the plugin", "Connected. Open a new ", "This is the address of this page. "]) ensure(script.includes(part), `the built page has no ${part}`);
    note(`The steps of the card with no item, and GCONTEXT_CONNECT_ADDRESS:\n${[...markup.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(match => plainText(match[1]!).replace(/ Copy /g, " [Copy] ")).join("\n")}`);
    note(`With one item (the folder /Users/me/Documents/projects/notes on macbook, 8 seconds ago):\n${[...listed.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(match => plainText(match[1]!)).join("\n")}\nThe agent name field has macbook-notes.`);
    note(`With no GCONTEXT_CONNECT_ADDRESS the steps end with: "This is the address of this page. Claude Code may reach the server at another address." The built page has the other way line, the list, and the banner. No agent file changed.`);
  });

  await check(32, async note => {
    const notes = "/Users/me/Documents/projects/notes", scratch = "/Users/me/Documents/projects/scratch";
    const page = { ...asJson, origin: base }, foreign = { ...asJson, origin: "https://evil.example" };
    const where = (folder: string) => call("POST", "/hooks/where", JSON.stringify({ project: folder, machine: "macbook" }), asJson);
    const listed = async () => ((await call("GET", "/hooks/waiting")).json?.waiting ?? []).map((item: any) => item.project);
    const first = await where(notes);
    ensure(first.status === 404 && !first.json?.ignored && (await listed()).includes(notes), `the waiting list: ${first.status} ${JSON.stringify(await listed())}`);
    const body = JSON.stringify({ id: "macbook-notes", label: "macbook-notes", client: "claude-code", does: "both", project: notes });
    const refused = await call("POST", `/agents/${name}`, body, foreign);
    ensure(refused.status === 403 && !existsSync(join(agentsDir, "macbook-notes.json")), `Connect from another site: ${refused.status} ${refused.body}`);
    const made = await call("POST", `/agents/${name}`, body, page);
    ensure(made.status === 200 && json(join(agentsDir, "macbook-notes.json")).reader?.project === notes, `Connect: ${made.status} ${made.body}`);
    const block = blockOf(await view(name), "agent:macbook-notes");
    ensure(block?.where === notes && block.client.id === "claude-code" && !(await listed()).includes(notes), `after Connect: ${JSON.stringify(block)?.slice(0, 300)} ${JSON.stringify(await listed())}`);
    const found = await where(join(notes, "src"));
    ensure(found.status === 200 && isDeepStrictEqual(found.json, { name, agent: "macbook-notes" }), `where of a subfolder: ${found.status} ${found.body}`);
    const otherNotes = "/Users/me/Documents/archive/notes";
    await where(otherNotes);
    const waiting = (await call("GET", "/hooks/waiting")).json.waiting;
    const item = waiting.find((entry: any) => entry.project === otherNotes);
    ensure(item, "the second notes folder did not reach the waiting list");
    const before = await view(name);
    const taken = before.blocks.filter((entry: any) => entry.state === "agent").map((entry: any) => entry.key.slice("agent:".length));
    const client = before.clients.find((entry: any) => entry.id === "claude-code");
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    try {
      const { StepsView } = await vite.ssrLoadModule("/src/client-steps.tsx");
      const olderRow = (ids: string[]) => renderToStaticMarkup(h(StepsView, {
        client: client.id, name: client.name, steps: client.steps, handbook: name, server: base, records: true, taken: ids,
        waiting: { items: [item], opened: new Date(Date.parse(item.last) + 61_000).toISOString(), error: null, again: () => undefined },
      }));
      const markup = olderRow(taken);
      ensure(markup.includes("data-older-list") && markup.includes("data-connect") && markup.includes("data-found-agent") && markup.includes('value="macbook-notes"'), "the older folder with a taken name needs an editable Agent name beside Connect");
      ensure(!olderRow([]).includes("data-found-agent"), "the older folder with an available name should keep its quiet Connect");
    } finally { await vite.close(); }
    const renamed = await call("POST", `/agents/${name}`, JSON.stringify({ id: "archive-notes", label: "archive-notes", client: client.id, does: "both", project: otherNotes }), page);
    const after = await view(name);
    ensure(renamed.status === 200 && blockOf(after, "agent:archive-notes")?.where === otherNotes && blockOf(after, "agent:macbook-notes")?.where === notes && !(await listed()).includes(otherNotes), "renaming the older folder should connect it and preserve the original agent");
    note("The older notes folder offers its Agent name field when macbook-notes is taken. Registering archive-notes removes that folder from the waiting list and keeps both agents.");
    const renamedBefore = files(join(data, "renamed", "agents"));
    const twice = await call("POST", "/agents/renamed", JSON.stringify({ id: "second", client: "claude-code", does: "both", project: macProject }), page);
    ensure(twice.status === 409 && /connected to the handbook gtasks already \(agent macbook\)/.test(twice.json?.error ?? "") && isDeepStrictEqual(files(join(data, "renamed", "agents")), renamedBefore),
      `Connect of the folder of gtasks to renamed: ${twice.status} ${twice.body}`);
    await where(scratch);
    const ignoreRefused = await call("POST", "/hooks/ignore", JSON.stringify({ project: scratch }), foreign);
    ensure(ignoreRefused.status === 403 && (await listed()).includes(scratch), `Ignore from another site: ${ignoreRefused.status} ${ignoreRefused.body}`);
    const ignored = await call("POST", "/hooks/ignore", JSON.stringify({ project: scratch }), page);
    const again = await where(scratch);
    ensure(ignored.status === 200 && again.status === 404 && again.json?.ignored === true && !(await listed()).includes(scratch), `Ignore: ${ignored.status} ${again.body} ${JSON.stringify(await listed())}`);
    note(`POST /hooks/where of ${notes}: ${first.status} ${first.body}. It shows on GET /hooks/waiting.`);
    note(`Connect from https://evil.example: ${refused.status} ${refused.body}. From the page: ${made.status}; the block agent:macbook-notes shows at ${block.where}; the list no longer has the folder; a subfolder goes to ${found.body}.`);
    note(`Connect of ${macProject} (the folder of macbook in gtasks) to renamed: ${twice.status} ${twice.json?.error}`);
    note(`Ignore of ${scratch} from https://evil.example: ${ignoreRefused.status}; from the page: ${ignored.status} ${ignored.body}; the next where answers ${again.status} ${again.body}, and the list does not have it.`);
  });

  await check(31, async note => {
    const copy = join(run, "clients-steps");
    copyCatalogue(copy);
    const chat = json(join(copy, "chat-copy/client.json"));
    write(join(copy, "chat-copy/client.json"), JSON.stringify({ ...chat, steps: [{ title: "Open the chat app", note: "Any chat app." }, { title: "Paste", command: "<server>/<name>/<agent>" }] }, null, 2));
    const curl = json(join(copy, "curl/client.json"));
    write(join(copy, "curl/client.json"), JSON.stringify({ ...curl, steps: [{ command: "curl <server>" }] }, null, 2));
    for (const [id, steps] of [["no-title", [{ title: "A step", command: "x", button: "Copy" }]], ["empty", []]] as const) {
      write(join(copy, id, "client.json"), JSON.stringify({ ...curl, id, steps }, null, 2));
    }
    const loaded = readClients(copy);
    const both = loaded.clients.find(client => client.id === "chat-copy");
    ensure(both?.actions?.length === chat.actions.length && both?.steps?.length === 2, `chat-copy with steps: ${JSON.stringify(both).slice(0, 300)}`);
    ensure(isDeepStrictEqual(loaded.clients.map(client => client.id), ["chat-copy", "claude-code", "connector"]), `the clients: ${loaded.clients.map(client => client.id).join(", ")}`);
    const reasons = Object.fromEntries(loaded.left.map(item => [item.file, item.reason]));
    ensure(/steps\.0\.title/.test(reasons["curl/client.json"] ?? "") && /steps\.0/.test(reasons["no-title/client.json"] ?? "") && /button/.test(reasons["no-title/client.json"] ?? "")
      && /steps/.test(reasons["empty/client.json"] ?? ""), `the reasons: ${JSON.stringify(loaded.left)}`);
    note(`chat-copy with ${both!.actions!.length} actions and 2 steps loads with both. Left out: ${loaded.left.map(item => `${item.file}: ${item.reason}`).join("; ")}.`);
  });

  await check(33, async note => {
    const page = { ...asJson, origin: base }, foreign = { ...asJson, origin: "https://evil.example" };
    const remove = (handbookName: string, value: unknown, headers: Record<string, string> = asJson, at = port) =>
      http(at, "DELETE", `/handbooks/${handbookName}`, value === undefined ? undefined : JSON.stringify(value), headers);
    const listed = async (at = port): Promise<string[]> => ((await action("catalog", {}, at))?.instances ?? []).map((item: any) => item.name);
    const create = async (handbookName: string, at = port) => {
      const reply = await action("handbook-create", { name: handbookName, start: "coding", clients: ["curl"] }, at);
      ensure(reply?.name === handbookName, `Create of ${handbookName}: ${JSON.stringify(reply)}`);
    };
    const point = (handbookName: string, folder: string) => { const file = join(data, handbookName, "settings.json"); write(file, JSON.stringify({ ...json(file), handbook: folder }, null, 2)); };

    // A handbook of New handbook with a curl agent that sends and reads, and a login of the public door.
    await create("doomed");
    const registered = await call("POST", "/agents/doomed", JSON.stringify({ id: "notes", label: "Notes", client: "curl", does: "both" }), asJson);
    ensure(registered.status === 200, `the register: ${registered.status} ${registered.body}`);
    const sends = [await call("POST", "/text/doomed/notes", "A first note."), await call("POST", "/text/doomed/notes", "A second note, its count waits for the timer.")];
    ensure(sends.every(item => item.status === 201), `the sends: ${sends.map(item => `${item.status} ${item.body}`).join("; ")}`);
    const readBefore = await doorRead("/mcp/doomed/notes");
    ensure(readBefore.status === 200, `the read before: ${readBefore.status} ${readBefore.body.slice(0, 200)}`);
    const tokensFile = join(data, ".server", "oauth-tokens.json");
    const tokensBefore = existsSync(tokensFile) ? json(tokensFile) : {};
    const grant = (handbookName: string, agent: string) => ({ client: "c", resource: `${base}/mcp/${handbookName}/${agent}`, name: handbookName, agent, email: "me@example.com",
      created: Date.now(), access: [{ hash: "h", exp: Date.now() + 3_600_000 }], refresh: [] });
    write(tokensFile, JSON.stringify({ ...tokensBefore, "grant-doomed": grant("doomed", "notes"), "grant-gtasks": grant(name, macbook) }));
    const stateBefore = tree(join(data, "doomed")).filter(path => !path.startsWith("seen/")), bookBefore = tree(join(newBooks, "doomed"));

    // The refusals, before any delete (ways 53, 54, 55).
    const fromOther = await remove("doomed", { confirm: "doomed" }, foreign);
    const wrong = await remove("doomed", { confirm: "doome" });
    const none = await remove("doomed", undefined, {});
    const notJson = await http(port, "DELETE", "/handbooks/doomed", "{confirm", asJson);
    const unknown = await remove("nowhere", { confirm: "nowhere" });
    const dots = await http(port, "DELETE", "/handbooks/%2E%2E", JSON.stringify({ confirm: ".." }), asJson);
    const lock = join(data, "doomed", "lock");
    write(lock, "a capture runs\n");
    const locked = await remove("doomed", { confirm: "doomed" }, page);
    renameSync(lock, join(run, "doomed-lock"));
    const refusals = { fromOther, wrong, none, notJson, unknown, dots, locked };
    const statuses = Object.fromEntries(Object.entries(refusals).map(([key, item]) => [key, item.status]));
    ensure(isDeepStrictEqual(statuses, { fromOther: 403, wrong: 409, none: 409, notJson: 400, unknown: 404, dots: 404, locked: 409 }), `the refusals: ${JSON.stringify(statuses)}`);
    ensure(/capture runs/.test(locked.json?.error ?? "") && /confirm/.test(wrong.json?.error ?? ""), `the messages: ${locked.body} ${wrong.body}`);
    ensure(isDeepStrictEqual(tree(join(data, "doomed")).filter(path => !path.startsWith("seen/")), stateBefore) && isDeepStrictEqual(tree(join(newBooks, "doomed")), bookBefore)
      && (await listed()).includes("doomed"), "a refusal deleted something");

    // Remove (ways 56, 59, 60).
    const removed = await remove("doomed", { confirm: "doomed" }, page);
    ensure(removed.status === 200 && isDeepStrictEqual(removed.json, { removed: "doomed", handbook: "deleted", handbookPath: join(newBooks, "doomed"), agents: [{ id: "notes", label: "Notes" }] }),
      `Remove: ${removed.status} ${removed.body}`);
    ensure(!existsSync(join(data, "doomed")) && !existsSync(join(newBooks, "doomed")) && existsSync(join(newBooks, "fresh")) && existsSync(join(data, "fresh", "settings.json")),
      `the folders after Remove: ${files(data).join(", ")} | ${files(newBooks).join(", ")}`);
    ensure(!(await listed()).includes("doomed"), "doomed is still in the list");
    const sendAfter = await call("POST", "/text/doomed/notes", "After the remove.");
    const readAfter = await doorRead("/mcp/doomed/notes");
    const twice = await remove("doomed", { confirm: "doomed" });
    ensure(sendAfter.status === 404 && sendAfter.json?.error === "No handbook doomed on this server." && readAfter.status === 404 && twice.status === 404,
      `after Remove: send ${sendAfter.status} ${sendAfter.body}; read ${readAfter.status} ${readAfter.body.slice(0, 200)}; again ${twice.status}`);
    const tokensAfter = json(tokensFile);
    ensure(!tokensAfter["grant-doomed"] && tokensAfter["grant-gtasks"], `the logins: ${Object.keys(tokensAfter).join(", ")}`);
    write(tokensFile, JSON.stringify(tokensBefore));
    await sleep(FLUSH);
    ensure(!existsSync(join(data, "doomed")), `the state folder came back: ${tree(join(data, "doomed")).join(", ")}`);
    note(`Refused: another site ${fromOther.status}, confirm "doome" ${wrong.status}, no body ${none.status}, not JSON ${notJson.status}, unknown handbook ${unknown.status}, ".." ${dots.status}, lock file ${locked.status} (${locked.json?.error}). Nothing changed.`);
    note(`Remove: ${removed.status} ${removed.body}. data/doomed and handbooks-new/doomed are gone, handbooks-new/ and fresh stay. The list has no doomed. A send then gets ${sendAfter.status} ${sendAfter.body}; a read ${readAfter.status}; a second Remove ${twice.status}. The login of doomed/notes ended, the login of gtasks/macbook stays. ${FLUSH} ms later the state folder is still gone.`);

    // A handbook folder that stays (ways 57, 58).
    const repoFolder = join(run, "projects/kept-repo");
    write(join(repoFolder, "index.md"), "# Kept\n");
    write(join(repoFolder, "notes/a.md"), "A.\n");
    await create("kept");
    point("kept", repoFolder);
    const outside = join(run, "outside-book");
    write(join(outside, "index.md"), "# Outside\n");
    await create("linked");
    symlinkSync(outside, join(newBooks, "linked-link"));
    point("linked", join(newBooks, "linked-link"));
    await create("whole");
    point("whole", newBooks);
    await create("twin-a");
    await create("twin-b");
    point("twin-b", join(newBooks, "twin-a"));
    const booksBefore = files(newBooks);
    const left: Record<string, Reply> = {};
    for (const item of ["kept", "linked", "whole", "twin-a"]) left[item] = await remove(item, { confirm: item });
    ensure(Object.entries(left).every(([item, reply]) => reply.status === 200 && reply.json?.handbook === "left" && !existsSync(join(data, item))),
      `the folders that stay: ${Object.entries(left).map(([item, reply]) => `${item} ${reply.status} ${reply.body}`).join("; ")}`);
    ensure(isDeepStrictEqual(tree(repoFolder), ["index.md", "notes/", "notes/a.md"]) && isDeepStrictEqual(tree(outside), ["index.md"]) && existsSync(join(newBooks, "linked-link", "index.md"))
      && isDeepStrictEqual(files(newBooks), booksBefore) && existsSync(join(newBooks, "twin-a", "index.md")), `a folder that stays changed: ${files(newBooks).join(", ")}`);
    const lastTwin = await remove("twin-b", { confirm: "twin-b" });
    ensure(lastTwin.status === 200 && lastTwin.json?.handbook === "deleted" && !existsSync(join(newBooks, "twin-a")) && existsSync(join(newBooks, "twin-b")), `twin-b: ${lastTwin.body}`);
    note(`Left in place: ${Object.entries(left).map(([item, reply]) => `${item} (${reply.json.handbookPath})`).join(", ")}. The repository folder keeps index.md and notes/a.md; the link and its folder stay; handbooks-new/ keeps all its folders.`);
    note("twin-a stayed while twin-b used it. Then Remove of twin-b deleted handbooks-new/twin-a. handbooks-new/twin-b stays: no handbook names it.");

    // gcontext viewer, and the prefix (way 61).
    viewer = await start("viewer", baseEnv);
    await create("viewer-gone", viewer.port);
    const viewerOther = await remove("viewer-gone", { confirm: "viewer-gone" }, foreign, viewer.port);
    const viewerRemoved = await remove("viewer-gone", { confirm: "viewer-gone" }, { ...asJson, origin: `http://127.0.0.1:${viewer.port}` }, viewer.port);
    ensure(viewerOther.status === 403 && viewerRemoved.status === 200 && viewerRemoved.json?.handbook === "deleted" && !existsSync(join(data, "viewer-gone")) && !existsSync(join(newBooks, "viewer-gone"))
      && !(await listed(viewer.port)).includes("viewer-gone"), `gcontext viewer: ${viewerOther.status}, ${viewerRemoved.status} ${viewerRemoved.body}`);
    await stop(viewer);
    ensure(CORE_PREFIXES.includes("/handbooks"), `the core prefixes: ${CORE_PREFIXES.join(", ")}`);
    note(`gcontext viewer: another site ${viewerOther.status}; from its page ${viewerRemoved.status} ${viewerRemoved.body}. /handbooks is a core prefix, so no client may own it.`);

    // The block and the dialog of the Connection tab (way 62).
    const agents = (await view(name)).blocks.filter((block: any) => block.state === "agent");
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let block = "", dialog = "", lines: string[] = [];
    try {
      const pageModule = await vite.ssrLoadModule("/src/connection-page.tsx");
      block = renderToStaticMarkup(h(pageModule.RemoveHandbook, { instance: name, agents, removed: () => undefined }));
      dialog = renderToStaticMarkup(h(pageModule.RemoveHandbookForm, { instance: name, agents, removed: () => undefined, cancel: () => undefined }));
      lines = [pageModule.removedLine(removed.json), pageModule.removedLine(left.kept!.json)];
    } finally { await vite.close(); }
    const plainText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
    ensure(plainText(block).includes("Remove handbook The handbook leaves this server. Its agents stop working. Its files are deleted. There is no way back. Remove handbook…"), `the block: ${plainText(block)}`);
    const shownDialog = plainText(dialog);
    ensure(shownDialog.includes("There is no way back.") && shownDialog.includes(`Type ${name} to confirm`) && shownDialog.includes("MacBook Claude Code · ~/Documents/projects/gtasks")
      && /<button type="submit"[^>]*disabled=""[^>]*>Remove handbook<\/button>/.test(dialog), `the dialog: ${shownDialog}`);
    // Under each agent, the off line of its client, with the name of the handbook (the viewer review, 2026-11-15).
    ensure(shownDialog.includes(`After gcontext connect: gcontext load ${name} --off.`) && dialog.includes("data-agent-off"), `the off line of the agent: ${shownDialog}`);
    ensure(lines[0] === "The handbook doomed is removed. Its files are deleted." && lines[1] === `The handbook kept is removed. Its handbook folder stays in its place: ${repoFolder}`, `the lines: ${lines.join(" | ")}`);
    const assets = join(repo, "viewer/dist/assets");
    const script = files(assets).filter(file => file.endsWith(".js")).map(file => read(join(assets, file))).join("\n");
    for (const part of ["Remove handbook…", "There is no way back.", "/handbooks/", "data-removed-line"]) ensure(script.includes(part), `the built page has no ${part}`);
    note(`The block: ${plainText(block)}`);
    note(`The dialog, with the name field empty (Remove handbook is disabled): ${shownDialog}`);
    note(`The line on the list of handbooks: "${lines[0]}" / "${lines[1]}"`);
  });

  // The cards of the Connection tab. A new handbook "cards"
  // with one agent of each kind; the cards are rendered with the viewer components through Vite.
  const cardsName = "cards", cardsProject = "/Users/me/Documents/projects/cards";
  const shippedFile = (id: string) => json(join(repo, "clients", id, "client.json"));
  const fillText = (text: string, values: Record<string, string>) => text.replace(/<([a-z]+)>/g, (blank, k: string) => values[k] ?? blank);
  const plainOf = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const STATUS_WORDS = /\b(Working|Not used yet|Part working|Quiet)\b/;
  // Renders the components of the cards with Vite, as the page does in the browser.
  async function rendered<T>(use: (cards: any, page: any) => T): Promise<T> {
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    try { return use(await vite.ssrLoadModule("/src/agent-card.tsx"), await vite.ssrLoadModule("/src/connection-page.tsx")); } finally { await vite.close(); }
  }
  const cardOf = (cards: any, block: any, props: object = {}) => renderToStaticMarkup(h(cards.AgentCard, { instance: cardsName, block, server: CONNECT_ADDRESS, publicAddress: null,
    testing: false, test: () => undefined, endTest: () => undefined, changed: () => undefined, ...props }));
  const agentsOf = (value: any) => value.blocks.filter((block: any) => block.state === "agent");

  await check(34, async note => {
    const made = await action("handbook-create", { name: cardsName, start: "coding", clients: ["curl"] });
    ensure(made?.name === cardsName, `Create of ${cardsName}: ${JSON.stringify(made)}`);
    const page = { ...asJson, origin: base };
    const waitingFirst = blockOf(await view(cardsName), "waiting:curl");
    const replies = [
      await register(cardsName, { id: "script", label: "Notes script", client: "curl", does: "send" }),
      await register(cardsName, { id: "reader", label: "Reader", client: "curl", does: "both" }),
      await call("POST", `/agents/${cardsName}`, JSON.stringify({ id: "mac-cards", label: "mac-cards", client: "claude-code", does: "both", project: cardsProject }), page),
    ];
    ensure(replies.every(reply => reply.status === 200), `the registers: ${replies.map(reply => `${reply.status} ${reply.body}`).join("; ")}`);
    const chat = await action("agent-add", { instance: cardsName, client: "chat-copy", label: "ChatGPT" });
    const app = await action("agent-add", { instance: cardsName, client: "connector", label: "Claude app" });
    ensure(chat?.agent === "chatgpt" && app?.agent === "claude-app", `agent-add: ${JSON.stringify(chat)} ${JSON.stringify(app)}`);
    const before = await view(cardsName);
    const agents = agentsOf(before);
    const keys = agents.map((block: any) => block.key).sort();
    ensure(isDeepStrictEqual(keys, ["agent:chatgpt", "agent:claude-app", "agent:mac-cards", "agent:reader", "agent:script"]) && new Set(keys).size === keys.length
      && !blockOf(before, "waiting:curl") && waitingFirst, `the agent blocks: ${keys.join(", ")}; waiting before ${!!waitingFirst}`);
    // The where sentence and the rows of each kind, as its client file says them.
    const expectWhere: Record<string, string> = {
      "agent:mac-cards": fillText(shippedFile("claude-code").where, { project: "~/Documents/projects/cards" }),
      "agent:chatgpt": fillText(shippedFile("chat-copy").where, { label: "ChatGPT" }),
      "agent:claude-app": shippedFile("connector").where, "agent:script": shippedFile("curl").where, "agent:reader": shippedFile("curl").where };
    const kindOf: Record<string, string> = { "agent:mac-cards": "claude-code", "agent:chatgpt": "chat-copy", "agent:claude-app": "connector", "agent:script": "curl", "agent:reader": "curl" };
    for (const block of agents) {
      ensure(block.whereLine === expectWhere[block.key] && !/<[a-z]+>/.test(block.whereLine), `the where of ${block.key}: ${block.whereLine}`);
      const file = shippedFile(kindOf[block.key]!);
      for (const side of ["read", "write"] as const) {
        const row = block.rows?.[side], want = file[side];
        if (want && !(block.key === "agent:script" && side === "read")) ensure(row?.text === want.text && row.via === want.via && row.kind === want.call && !row.seen, `the ${side} row of ${block.key}: ${JSON.stringify(row)}`);
      }
      ensure(isDeepStrictEqual(block.client.mark, file.mark), `the mark of ${block.key}: ${JSON.stringify(block.client.mark)}`);
    }
    ensure(blockOf(before, "agent:chatgpt").rows.read.kind === "start", "the read of chat-copy is not its start call");
    ensure(!blockOf(before, "agent:script").rows.read, `a curl agent that sends has a read row: ${JSON.stringify(blockOf(before, "agent:script").rows)}`);
    const readerRead = blockOf(before, "agent:reader").rows.read;
    ensure(readerRead?.kind === "read" && readerRead.text === "Reads a file" && readerRead.via === `via POST /mcp/${cardsName}/reader`, `the read row of a curl agent that reads: ${JSON.stringify(readerRead)}`);
    // One call of each: the copy of the handbook of chatgpt, a text of script. Each turns only its own row.
    const copied = await call("GET", `/chat/${cardsName}/chatgpt/start`);
    const sent = await call("POST", `/text/${cardsName}/script`, "A note from the script.");
    ensure(copied.status === 200 && sent.status === 201, `the calls: ${copied.status}, ${sent.status} ${sent.body}`);
    const after = await view(cardsName);
    const chatgpt = blockOf(after, "agent:chatgpt"), script = blockOf(after, "agent:script");
    ensure(chatgpt.rows.read.seen?.from === "log" && isDeepStrictEqual(chatgpt.rows.read.seen, callOf(chatgpt, "start").seen) && !chatgpt.rows.write.seen, `the rows of chatgpt: ${JSON.stringify(chatgpt.rows)}`);
    ensure(script.rows.write.seen && isDeepStrictEqual(script.rows.write.seen, callOf(script, "send").seen), `the rows of script: ${JSON.stringify(script.rows)}`);
    const shown = await rendered((cards) => ({ when: cards.when as (iso: string) => string, html: agentsOf(after).map((block: any) => ({ key: block.key, html: cardOf(cards, block) })) }));
    const all = shown.html.map((item: { html: string }) => item.html).join("\n");
    ensure((all.match(/data-agent-card=/g) ?? []).length === agents.length, `the cards: ${(all.match(/data-agent-card=/g) ?? []).length} for ${agents.length} agents`);
    ensure(!STATUS_WORDS.test(plainOf(all)), `a status word: ${plainOf(all).match(STATUS_WORDS)?.[0]}`);
    const htmlOf = (blockKey: string) => shown.html.find((item: { key: string }) => item.key === blockKey)!.html;
    const chatText = plainOf(htmlOf("agent:chatgpt")), scriptText = plainOf(htmlOf("agent:script")), macText = plainOf(htmlOf("agent:mac-cards"));
    ensure(chatText.includes(`← Read ${chatgpt.rows.read.text} ${chatgpt.rows.read.via} last ${shown.when(chatgpt.rows.read.seen.last)}`)
      && chatText.includes(`→ Write ${chatgpt.rows.write.text} ${chatgpt.rows.write.via} never`), `the card of chatgpt: ${chatText}`);
    // Since the switches Read and Write: the Read row of a curl
    // agent that only sends is off, with the core line, and its switch Change files waits for Read.
    ensure(scriptText.includes("← Read Off: does not read the handbook →") && scriptText.includes(`last ${shown.when(script.rows.write.seen.last)}`) && !htmlOf("agent:script").includes("data-never")
      && scriptText.includes("Change files directly off Turn on Read to use this."), `the card of script: ${scriptText}`);
    ensure((htmlOf("agent:mac-cards").match(/data-never=""/g) ?? []).length === 2 && macText.includes(expectWhere["agent:mac-cards"]!), `the card of mac-cards: ${macText}`);
    ensure(chatText.includes("Copy the handbook") && chatText.includes("Send the report") && htmlOf("agent:chatgpt").includes("data-actions"), `the actions of chatgpt left its card: ${chatText}`);
    for (const item of shown.html) note(`${item.key}: ${plainOf(item.html).replace(/ ⋯/, "")}`);
  });

  await check(35, async note => {
    const value = await view(cardsName);
    const mac = blockOf(value, "agent:mac-cards"), script = blockOf(value, "agent:script"), chatgpt = blockOf(value, "agent:chatgpt");
    const clientOf = (block: any) => value.clients.find((client: any) => client.id === block.client.id);
    const out = await rendered((cards) => ({
      closed: cardOf(cards, mac),
      open: cardOf(cards, mac, { initial: { menu: true } }),
      macSetup: cardOf(cards, mac, { client: clientOf(mac), initial: { setup: true } }),
      scriptSetup: cardOf(cards, script, { client: clientOf(script), initial: { setup: true } }),
      chatSetup: cardOf(cards, chatgpt, { client: clientOf(chatgpt), initial: { setup: true } }),
    }));
    ensure(!out.closed.includes("role=\"menu\"") && out.closed.includes("aria-expanded=\"false\""), "the menu shows before the click");
    const items = [...out.open.matchAll(/role="menuitem"[^>]*>([^<]+)</g)].map(match => match[1]);
    ensure(isDeepStrictEqual(items, ["How it was set up", "Test the connection", "Remove agent"]), `the menu items: ${JSON.stringify(items)}`);
    const macText = plainOf(out.macSetup);
    ensure(macText.includes("How it was set up") && macText.includes(`--config server=${CONNECT_ADDRESS}`) && !out.macSetup.includes("data-waiting") && out.macSetup.includes("data-details")
      && macText.includes(`POST /records/${cardsName}/mac-cards`), `the setup of mac-cards: ${macText}`);
    ensure(plainOf(out.scriptSetup).includes(`curl -X POST ${CONNECT_ADDRESS}/agents/${cardsName}`), `the setup of script: ${plainOf(out.scriptSetup)}`);
    ensure(plainOf(out.chatSetup).includes("Nothing to install. The steps on this card are the setup."), `the setup of chatgpt: ${plainOf(out.chatSetup)}`);
    note(`Closed: no menu. Open: ${items.join(", ")}.`);
    note(`How it was set up, mac-cards: ${macText.slice(macText.indexOf("How it was set up")).replace(/ Copy /g, " [Copy] ")}`);
    note(`How it was set up, script: ${plainOf(out.scriptSetup).slice(plainOf(out.scriptSetup).indexOf("How it was set up"))}`);
  });

  await check(36, async note => {
    const started = (await checkAction(cardsName, "script")).json;
    const chatStarted = (await checkAction(cardsName, "chatgpt")).json;
    ensure(isDeepStrictEqual(started?.checks, ALL_OK) && isDeepStrictEqual(chatStarted?.checks, ALL_OK), `the checks: ${JSON.stringify(started)} ${JSON.stringify(chatStarted)}`);
    await sleep(20);
    const textFolder = join(data, cardsName, "text");
    const textsBefore = files(textFolder);
    const waitingView = await view(cardsName);
    const command: string = blockOf(waitingView, "agent:script").rows.write.testCommand;
    ensure(command === `curl --data-binary "test" "${CONNECT_ADDRESS}/text/${cardsName}/script?test=1"`, `the test command of the row: ${command}`);
    const testSend = await call("POST", `/text/${cardsName}/script?test=1`, "test");
    ensure(testSend.status === 200 && isDeepStrictEqual(testSend.json, { state: "test" }), `the test send: ${testSend.status} ${testSend.body}`);
    const cameView = await view(cardsName);
    ensure(isDeepStrictEqual(files(textFolder), textsBefore), `the test send wrote a text: ${files(textFolder).join(", ")}`);
    const out = await rendered((cards, page) => ({
      clock: cards.clock as (iso: string) => string,
      waiting: cardOf(cards, blockOf(waitingView, "agent:script"), { testing: true, initial: { check: started } }),
      unavailable: renderToStaticMarkup(h(cards.TestPanel, { block: blockOf(waitingView, "agent:script"), server: CONNECT_ADDRESS, close: () => undefined,
        test: { check: started, live: blockOf(waitingView, "agent:script"), failure: null, late: true, statusUnavailable: true } })),
      came: cardOf(cards, blockOf(cameView, "agent:script"), { testing: true, connected: join(run, "projects", "cards"), sessions: "#/sessions/cards", initial: { check: started } }),
      // The copy of chatgpt came in check 34, before the start of this test: it must wait.
      chat: cardOf(cards, blockOf(cameView, "agent:chatgpt"), { testing: true, initial: { check: chatStarted } }),
      addChat: renderToStaticMarkup(h(page.AddAgent, { instance: cardsName, view: cameView, server: CONNECT_ADDRESS, added: () => undefined, connect: () => undefined, cancel: () => undefined, picked: "chat-copy" })),
      addCode: renderToStaticMarkup(h(page.AddAgent, { instance: cardsName, view: cameView, server: CONNECT_ADDRESS, added: () => undefined, connect: () => undefined, cancel: () => undefined, picked: "claude-code" })),
      addNone: renderToStaticMarkup(h(page.AddAgent, { instance: cardsName, view: cameView, server: CONNECT_ADDRESS, added: () => undefined, connect: () => undefined, cancel: () => undefined })),
    }));
    const marks = (html: string) => [...html.matchAll(/data-test-row="([a-z]+)" data-mark="([a-z]+)"/g)].map(match => `${match[1]}:${match[2]}`);
    ensure(isDeepStrictEqual(marks(out.waiting), ["write:wait"]) && plainOf(out.waiting).includes("waiting") && plainOf(out.waiting).includes("Do each step. A line turns green when the server sees the call."), `the test before the send: ${plainOf(out.waiting)}`);
    ensure(isDeepStrictEqual(marks(out.unavailable), ["write:wait"]) && out.unavailable.includes("Could not read the latest calls. Retrying.")
      && !out.unavailable.includes("nothing after 1 min"), "an unreadable status should retry without blaming the agent");
    const seen = blockOf(cameView, "agent:script").rows.write.seen;
    ensure(Date.parse(seen.last) > Date.parse(started.now) && isDeepStrictEqual(marks(out.came), ["write:done"]) && plainOf(out.came).includes(`✓ came ${out.clock(seen.last)}`)
      && plainOf(out.came).includes("It came. The connection works now. The test text did not go into Sessions.") && !out.came.includes('href="#/sessions/cards"') && out.came.includes(">Close<"), `the test after the send: ${plainOf(out.came)}`);
    ensure(isDeepStrictEqual(marks(out.chat), ["read:wait", "write:wait"]) && plainOf(out.chat).includes("Click Copy the handbook.") && out.chat.includes(">Stop<"), `the test of chatgpt: ${plainOf(out.chat)}`);
    // Add agent.
    const kinds = [...out.addNone.matchAll(/data-card="([a-z-]+)"/g)].map(match => match[1]);
    ensure(isDeepStrictEqual(kinds, ["chat-copy", "claude-code", "connector", "curl"]) && (out.addNone.match(/class="conn-mark"/g) ?? []).length === 4 && !out.addNone.includes("data-client"), `the kinds: ${kinds.join(", ")}`);
    for (const id of kinds) ensure(plainOf(out.addNone).includes(shippedFile(id!).line), `the line of ${id}`);
    const chatFile = shippedFile("chat-copy"), addChat = plainOf(out.addChat), addCode = plainOf(out.addCode);
    ensure(addChat.includes(`2. How it works ← Read ${chatFile.read.text} ${chatFile.read.via} → Write ${chatFile.write.text} ${chatFile.write.via} 3. Name Name of the agent`) && !out.addChat.includes("data-last") && !out.addChat.includes("data-never"), `Add agent, chat-copy: ${addChat}`);
    ensure(addCode.includes("3. Set it up") && addCode.includes("Waiting for Claude Code in your project. Open a new conversation there.") && addCode.includes("No plugin? Use gcontext connect, with gcontext installed on this machine:") && !/class="done"|✓/.test(out.addCode), `Add agent, claude-code: ${addCode}`);
    const fresh = blockOf(cameView, "agent:claude-app");
    ensure(fresh.rows.read && fresh.rows.write && !fresh.rows.read.seen && !fresh.rows.write.seen, `the card of claude-app after agent-add: ${JSON.stringify(fresh.rows)}`);
    note(`The test of script, before the test send: ${plainOf(out.waiting).slice(plainOf(out.waiting).indexOf("Test"))}`);
    note(`After the test send POST /text/${cardsName}/script?test=1 (answer ${testSend.body}): ${plainOf(out.came).slice(plainOf(out.came).indexOf("Test"))}. The text folder did not change.`);
    note(`The test of chatgpt, whose copy came before the start: ${marks(out.chat).join(", ")}.`);
    note(`Add agent with chat-copy picked: ${addChat}`);
    note(`agent-add of the connector gave the card claude-app with never on both rows.`);
  });

  await check(37, async note => {
    const viewerFiles = ["viewer/src/agent-card.tsx", "viewer/src/connection-page.tsx", "viewer/src/client-steps.tsx"];
    for (const file of viewerFiles) {
      const text = read(join(repo, file)).replace(/^\s*\/\/.*$/gm, "");
      ensure(!/claude-code(?!-record)|Claude Code|\/hooks|chat-copy|["'`]connector["'`]|curl/.test(text), `${file} names a client or one of its addresses`);
    }
    const made = { key: "agent:bot", state: "agent", title: "Bot", client: { id: "notes-bot", name: "Notes bot", sentences: "", by: "me", mark: { paths: ["M4 4h16v16H4z"], hue: 120 } },
      whereLine: "The bot in the kitchen", calls: [], rows: { read: { text: "The bot reads the board", via: "via a camera", kind: "read" }, write: { text: "The bot writes the list", via: "via a pen", kind: "send" } } };
    const html = await rendered((cards) => cardOf(cards, made));
    ensure(plainOf(html).includes("Bot The bot in the kitchen") && plainOf(html).includes("← Read The bot reads the board via a camera never → Write The bot writes the list via a pen never")
      && html.includes("oklch(0.78 0.11 120)") && html.includes("d=\"M4 4h16v16H4z\""), `the card of a made-up client: ${plainOf(html)}`);
    const copy = join(run, "clients-cards");
    copyCatalogue(copy);
    const chatFile = json(join(copy, "chat-copy/client.json")); chatFile.write.call = "read"; write(join(copy, "chat-copy/client.json"), JSON.stringify(chatFile, null, 2));
    const curlFile = json(join(copy, "curl/client.json")); curlFile.mark.paths = ["<script>alert(1)</script>"]; write(join(copy, "curl/client.json"), JSON.stringify(curlFile, null, 2));
    const codeFile = json(join(copy, "claude-code/client.json")); for (const field of ["where", "line", "read", "write", "mark"]) delete codeFile[field]; write(join(copy, "claude-code/client.json"), JSON.stringify(codeFile, null, 2));
    const loaded = readClients(copy);
    const reasons = Object.fromEntries(loaded.left.map(item => [item.file, item.reason]));
    ensure(isDeepStrictEqual(loaded.clients.map(client => client.id), ["claude-code", "connector"]) && /^write\.call: the call of a row is the kind of one of the calls of the client$/.test(reasons["chat-copy/client.json"] ?? "")
      && /a path is SVG path data only/.test(reasons["curl/client.json"] ?? ""), `the copy: ${JSON.stringify(loaded.clients.map(client => client.id))} ${JSON.stringify(loaded.left)}`);
    // The plain claude-code file on a server: its rows come from its calls.
    const plainServe = await start("serve", { ...serverEnv, GCONTEXT_CLIENTS_DIR: copy });
    let plainRows: any;
    try { plainRows = blockOf(await view(cardsName, plainServe.port), "agent:mac-cards"); } finally { await stop(plainServe); }
    ensure(plainRows?.rows?.read?.text === "Reads a file" && plainRows.rows.read.via === `via POST /mcp/${cardsName}/mac-cards` && plainRows.rows.write?.text === "Sends the session"
      && !plainRows.whereLine && !plainRows.client.mark, `the rows of a client file without the card fields: ${JSON.stringify(plainRows)?.slice(0, 400)}`);
    note(`${viewerFiles.join(", ")} name no client outside comments.`);
    note(`A made-up client notes-bot: ${plainOf(html)}, with the hue 120 in its icon.`);
    note(`A copy with a write row on a call that chat-copy does not make, a curl mark with markup, and a claude-code file without the card fields: loaded ${loaded.clients.map(client => client.id).join(", ")}; left out: ${loaded.left.map(item => `${item.file}: ${item.reason}`).join("; ")}.`);
    note(`On a server with that copy, mac-cards gets the rows "${plainRows.rows.read.text}" (${plainRows.rows.read.via}) and "${plainRows.rows.write.text}" (${plainRows.rows.write.via}), and no where line.`);
  });

  await check(38, async note => {
    const turned = [await action("agent-automatic", { instance: cardsName, agent: "mac-cards", on: true }), await action("agent-change-files", { instance: cardsName, agent: "mac-cards", on: true })];
    ensure(turned.every((reply: any) => reply?.on === true), `the switches of mac-cards: ${JSON.stringify(turned)}`);
    const cli = await register(cardsName, { id: "cli-mac", label: "MacBook", project: "/Users/me/Documents/projects/cli" });
    ensure(cli.status === 200, `the register of gcontext connect: ${cli.status} ${cli.body}`);
    const value = await view(cardsName);
    const pick = (key: string) => blockOf(value, key);
    const doorOf = Object.fromEntries(agentsOf(value).map((block: any) => [block.key, !!block.changeFiles]));
    ensure(isDeepStrictEqual(doorOf, { "agent:chatgpt": false, "agent:claude-app": true, "agent:cli-mac": true, "agent:mac-cards": true, "agent:reader": true, "agent:script": true }), `the Change files switch by agent: ${JSON.stringify(doorOf)}`);
    ensure(pick("agent:script").title === "Notes script" && pick("agent:script").id === "script" && pick("agent:mac-cards").id === undefined, `the titles: ${JSON.stringify([pick("agent:script").title, pick("agent:script").id])}`);
    const code = shippedFile("claude-code");
    const cliBlock = pick("agent:cli-mac"), macBlock = pick("agent:mac-cards");
    ensure(cliBlock.byCommand === true && cliBlock.rows.read.via === code.read.commandVia && cliBlock.rows.write.via === code.write.commandVia && !macBlock.byCommand && macBlock.rows.read.via === code.read.via,
      `the rows of an agent of gcontext connect: ${JSON.stringify(cliBlock.rows)}`);
    const clientOf = (block: any) => value.clients.find((client: any) => client.id === block.client.id);
    const rules = await action("rules-view", { instance: cardsName });
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    const out: Record<string, string> = {};
    try {
      const cards = await vite.ssrLoadModule("/src/agent-card.tsx"), page = await vite.ssrLoadModule("/src/connection-page.tsx"), flow = await vite.ssrLoadModule("/src/rules-page.tsx");
      const top = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
      out.mac = cardOf(cards, macBlock); out.chat = cardOf(cards, pick("agent:chatgpt")); out.app = cardOf(cards, pick("agent:claude-app")); out.script = cardOf(cards, pick("agent:script"));
      out.scriptSetup = cardOf(cards, pick("agent:script"), { client: clientOf(pick("agent:script")), initial: { setup: true } });
      out.cliSetup = cardOf(cards, cliBlock, { client: clientOf(cliBlock), initial: { setup: true } });
      out.hinted = cardOf(cards, pick("agent:script"), { hint: page.setupHint("curl") });
      out.addCurl = renderToStaticMarkup(h(page.AddAgent, { instance: cardsName, view: value, server: CONNECT_ADDRESS, added: () => undefined, connect: () => undefined, cancel: () => undefined, picked: "curl" }));
      out.tab = renderToStaticMarkup(h(page.ConnectionPage, { instance: cardsName, version: 0, removed: () => undefined }));
      out.newBook = renderToStaticMarkup(h(page.StartHandbookPage, { created: () => undefined }));
      out.bar = renderToStaticMarkup(h(top.HandbookTopBar, { mode: "connection", collapsed: false, toggle: () => undefined, catalog: { instances: [{ name: cardsName, traces: "/t" }] }, instance: { name: cardsName, traces: "/t" },
        todo: 0, refresh: () => undefined, settings: { data: null, loading: false, error: null }, settingsOpen: false, setSettingsOpen: () => undefined }));
      out.session = flow.sessionLine(rules.agents); out.handbook = flow.handbookLine(rules.agents);
      out.manualHandbook = flow.handbookLine(rules.agents.map((agent: any) => ({ ...agent, automatic: false, changeFiles: false })));
    } finally { await vite.close(); }
    const mac = plainOf(out.mac!);
    const allow = mac.slice(mac.indexOf("You allow"));
    ensure(allow === "You allow Capture and accept by itself on gcontext reads new messages and uses the handbook rules to decide what to keep. It applies the changes without review. It starts when the conversation ends, after compaction, and after 100 new messages. Change files directly on The agent writes handbook files at once, with no proposal. Each change has an Undo in Handbook, Changes. Copy in the project folder off No copy of the handbook in the project folder."
      && (out.mac!.match(/role="switch"/g) ?? []).length === 5 && !/[↻✎⇣]|Auto |Handbook copy|Change files:/.test(mac) && /<div class="conn-allow" data-allow="">/.test(out.mac!), `the switches of mac-cards: ${allow}`);
    ensure(plainOf(out.app!).includes("You allow Change files directly off The agent only reads the handbook. Its changes come as proposals.") && !plainOf(out.app!).includes("Model calls")
      && !out.chat!.includes("data-allow") && !out.chat!.includes("change-files")
      && /class="conn-srow blocked" data-row="change-files"[^>]*data-blocked=""/.test(out.script!), `the switches of claude-app, chatgpt, and script: ${plainOf(out.app!)}`);
    ensure(/<h3>Notes script<span class="id" data-agent-id="">script<\/span><\/h3>/.test(out.script!), `the title of script: ${out.script!.match(/<h3>[\s\S]*?<\/h3>/)?.[0]}`);
    ensure(/<h1>Agents<\/h1>/.test(out.tab!) && !/>Connection</.test(out.tab!) && plainOf(out.newBook!).startsWith("Start a handbook") && !plainOf(out.newBook!).includes("clients") && !out.newBook!.includes("<select")
      && /aria-current="page"[^>]*>Agents<\/a>/.test(out.bar!) && !/>Connection<\/a>/.test(out.bar!), `the tab words: ${plainOf(out.tab!).slice(0, 80)} | ${plainOf(out.bar!)}`);
    ensure(out.session === "From mac-cards, automatic: no review. From ChatGPT, Claude app, MacBook, Reader, and Notes script, you review. gcontext reads each session and takes out pieces of information."
      && out.handbook === "Sessions of mac-cards change it with no review. mac-cards also writes files directly. Other changes wait for your Accept." && out.manualHandbook === "Changes wait for your Accept.", `the Rules flow: ${out.session} | ${out.handbook}`);
    const addCurl = plainOf(out.addCurl!);
    ensure(addCurl.includes("3. Set it up Name of the agent") && addCurl.includes(`curl -X POST ${CONNECT_ADDRESS}/agents/${cardsName} -H 'content-type: application/json' -d '{"id":"my-script","client":"curl","does":"send"}' curl --data-binary "test" "${CONNECT_ADDRESS}/text/${cardsName}/my-script?test=1"`)
      && !addCurl.includes("my-notes") && !addCurl.includes("A first note"), `Add agent, curl: ${addCurl}`);
    const scriptSetup = plainOf(out.scriptSetup!);
    ensure(scriptSetup.includes(`-d '{"id":"script","client":"curl","does":"send"}'`) && scriptSetup.includes(`/text/${cardsName}/script?test=1`), `How it was set up, script: ${scriptSetup}`);
    const cliSetup = plainOf(out.cliSetup!);
    ensure(cliSetup.includes(`How it was set up Set up with this command, in the project folder: gcontext connect ${CONNECT_ADDRESS} ${cardsName}`) && !cliSetup.includes("claude plugin install") && !cliSetup.includes("of the plugin"),
      `How it was set up, cli-mac: ${cliSetup}`);
    ensure(plainOf(out.hinted!).includes("The setup of curl is now in the menu of this card, How it was set up. Add agent sets up one more."), "the setup hint");
    const removed = await call("DELETE", `/agents/${cardsName}/cli-mac`);
    ensure(removed.status === 200, `the remove of cli-mac: ${removed.status} ${removed.body}`);
    note(`mac-cards: ${allow}`);
    note(`claude-app: ${plainOf(out.app!).slice(plainOf(out.app!).indexOf("You allow"))}. chatgpt: no You allow group. script (Read off): ${plainOf(out.script!).slice(plainOf(out.script!).indexOf("You allow"))}`);
    note("The title of script: Notes script, with the quiet ID script. The tab: Agents. New handbook: Which agents will connect?");
    note(`Rules flow: A session ends: ${out.session} The handbook: ${out.handbook}`);
    note(`Add agent, curl: ${addCurl.slice(addCurl.indexOf("3. Set it up"))}`);
    note(`How it was set up, cli-mac (a register with no client, as gcontext connect makes it): ${cliSetup.slice(cliSetup.indexOf("How it was set up"), cliSetup.indexOf("Details"))}Read via: ${cliBlock.rows.read.via}`);
  });


  await check(39, async note => {
    const purpose = "keep what a later session needs about tiny-greeter.";
    // Start a handbook makes the handbook with no rules; its agent saves rules with a purpose and no keep line (PUT /rules).
    const empty = await action("handbook-create", { name: "empty-one", start: "empty" });
    const folder = join(newBooks, "empty-one");
    ensure(empty?.name === "empty-one" && isDeepStrictEqual(tree(folder), ["index.md"]) && !existsSync(join(data, "empty-one", "rules.md")), `Empty: ${JSON.stringify(empty)} ${tree(folder).join(", ")}`);
    const purposeOnly = "# Rules of the handbook empty-one\n\nPurpose: keep what a later session needs about tiny-greeter\n\n## Keep\n\n## Drop\n\n## Writing\n";
    const put = await call("PUT", "/rules/empty-one", purposeOnly, { "content-type": "text/markdown; charset=utf-8" });
    const emptyRules = read(join(data, "empty-one", "rules.md"));
    ensure(put.status === 200 && emptyRules === purposeOnly, `the rules of Empty: ${put.status} ${emptyRules}`);
    const coding = await action("handbook-create", { name: "coding-purpose", purpose: "Record how the tide app works", start: "coding", clients: ["curl"] });
    const codingRules = read(join(data, "coding-purpose", "rules.md"));
    ensure(coding?.name === "coding-purpose" && codingRules.includes("\nPurpose: Record how the tide app works\n") && !codingRules.includes("Purpose: keep what a later development session") && codingRules.includes("- product-decision:"), `Coding with a purpose: ${codingRules.slice(0, 200)}`);
    // The purpose of the Empty handbook changes on the Rules page, with no keep line.
    const viewEmpty = await action("rules-view", { instance: "empty-one" });
    ensure(viewEmpty?.parts?.purpose === "keep what a later session needs about tiny-greeter" && viewEmpty.parts.keep.length === 0, `rules-view of Empty: ${JSON.stringify(viewEmpty?.parts)}`);
    const { setPurpose } = await import("../../src/gateway/state/rules-text.js");
    const nextText = setPurpose(viewEmpty.text, "a later session finds how tiny-greeter greets");
    const savedEmpty = await action("rules-save", { instance: "empty-one", text: nextText, base: viewEmpty.text });
    ensure(savedEmpty?.parts?.purpose === "a later session finds how tiny-greeter greets" && read(join(data, "empty-one", "rules.md")) === nextText, `the purpose save: ${JSON.stringify(savedEmpty?.error ?? savedEmpty?.parts)}`);
    // A capture of the Empty handbook (the maintainer, 2026-11-16: "Purpose is enough"): a curl agent sends one text, the stub
    // runner answers the extraction (one piece with no keep line) and the proposal (one line in index.md), and Accept
    // writes it. The fixed answers go into the stub folder of the server for this capture only, then move aside.
    const stub = join(run, "no-answers"), quote = "The greeter says hello in Catalan on Mondays.";
    mkdirSync(stub, { recursive: true });
    writeFileSync(join(stub, "extract.txt"), JSON.stringify({ pieces: [{ id: "monday-catalan", text: "The greeter says hello in Catalan on Mondays.", type: "fact", line: null, from: [quote] }], discards: [] }));
    writeFileSync(join(stub, "group.txt"), JSON.stringify({ operations: [{ op: "add", file: "index.md", text: "- The greeter says hello in Catalan on Mondays.", pieces: ["monday-catalan"] }], pieces: { "monday-catalan": "One line in the root guide." } }));
    const notesAgent = await register("empty-one", { id: "notes", client: "curl", does: "send" });
    const sent = await call("POST", "/text/empty-one/notes?title=Greeter%20days", `We changed the greeter today. ${quote}`);
    ensure(notesAgent.status === 200 && sent.status === 201, `the register and the send: ${notesAgent.status} ${sent.status} ${sent.body}`);
    const row = (await action("records", { instance: "empty-one" })).find((item: any) => item.title === "Greeter days");
    const preview = await action("preview", { instance: "empty-one", input: row?.input, path: row?.path });
    let job = await action("capture", { instance: "empty-one", input: row?.input, path: row?.path, revision: preview?.revision, confirmed: true });
    for (let n = 0; n < 600 && job?.state === "running"; n++) { await new Promise(done => setTimeout(done, 100)); job = (await call("GET", `/workspace/jobs/${job.id}`)).json; }
    const captureDir = job?.result?.dir;
    for (const file of ["extract.txt", "group.txt"]) renameSync(join(stub, file), join(stub, `${file}.used`));
    ensure(job?.state === "done" && captureDir && !job.result.error, `the capture of empty-one: ${JSON.stringify(job).slice(0, 300)}`);
    const units = json(join(captureDir, "units.json"));
    const extractCall = readdirSync(join(captureDir, "ai-calls"), { recursive: true }).map(String).map((file) => join(captureDir, "ai-calls", file))
      .filter((file) => statSync(file).isFile()).map(read).find((text) => /\\?"keep\\?": \[\]/.test(text)) ?? "";
    ensure(units.pieces?.length === 1 && units.pieces[0].line === null && isDeepStrictEqual(units.lines?.keep, []) && extractCall.includes("Purpose: a later session finds how tiny-greeter greets"),
      `the extraction: ${JSON.stringify({ pieces: units.pieces, keep: units.lines?.keep })}; the call has the purpose: ${extractCall.includes("Purpose:")}`);
    const acceptedEmpty = await action("addition-accept", { instance: "empty-one", dir: captureDir });
    ensure(acceptedEmpty?.status === "accepted" && read(join(folder, "index.md")).includes("- The greeter says hello in Catalan on Mondays."), `the Accept: ${JSON.stringify(acceptedEmpty)}`);
    // The catalog: the count and the last change of each handbook.
    const catalog = await action("catalog", {});
    const emptyItem = catalog.instances?.find((item: any) => item.name === "empty-one");
    ensure(emptyItem?.todo === 0 && emptyItem.last?.who === "you", `the catalog of empty-one: ${JSON.stringify(emptyItem)}`);
    // The viewer.
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    const out: Record<string, string> = {};
    const now = new Date();
    const at = new Date(now); at.setHours(21, 3, 0, 0);
    try {
      const page = await vite.ssrLoadModule("/src/connection-page.tsx"), flow = await vite.ssrLoadModule("/src/rules-page.tsx"), top = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
      const tip = await vite.ssrLoadModule("/src/components/ui/tooltip.tsx");
      const inTips = (element: any) => h(tip.TooltipProvider, null, element);
      const clients = (await action("clients", {})).clients;
      out.form = renderToStaticMarkup(h(page.StartHandbookPage, { created: () => undefined }));
      const none = () => undefined;
      const acts = { open: none, close: none, draft: none, save: none, remove: none, add: none, name: none, text: none, saveNew: none, examples: none, versions: none, edit: none, file: none, cancelFile: none, saveFile: none, reload: none };
      out.rules = renderToStaticMarkup(inTips(h(flow.RulesHandbook, { name: "empty-one", handbookHref: "#h", view: savedEmpty, examples: null, ui: flow.RULES_UI, act: acts, capturing: false, tabs: null, start: "#agents" })));
      out.verb = renderToStaticMarkup(inTips(h(flow.RulesHandbook, { name: "empty-one", handbookHref: "#h", view: viewEmpty, examples: null, ui: flow.RULES_UI, act: acts, capturing: false, tabs: null })));
      out.toast = renderToStaticMarkup(h(flow.RemovedToast, { name: "\"Architecture\"", onUndo: none }));
      out.home = renderToStaticMarkup(h(top.HomePage, { now, instances: [
        { name: "notes-handbook", traces: "/a", handbook: "/x", inputs: [], todo: 2, last: { time: at.toISOString(), who: "automatic" } },
        { name: "gymsite", traces: "/b", handbook: "/y", inputs: [], todo: 0, last: { time: `${now.getFullYear()}-11-14T12:00:00.000Z`, who: "you" } },
        { name: "fresh", traces: "/c", handbook: "/z", inputs: [], todo: 0 },
      ] }));
      out.emptyHome = renderToStaticMarkup(h(top.HomePage, { instances: [] }));
    } finally { await vite.close(); }
    const form = plainOf(out.form!);
    // Start a handbook asks only the name.
    ensure(form === "Start a handbook Create Makes an empty handbook on this server. No model call. Then you connect your first agent." && out.form!.includes('aria-label="Name"') && !out.form!.includes("data-card="), `Start a handbook: ${form.slice(0, 400)}`);
    const rules = plainOf(out.rules!).replace(/ ([.,])/g, "$1");
    ensure(rules.includes("These are the starting rules. Change them, then connect an agent. Go to Agents") && /href="#agents"/.test(out.rules!)
      && rules.includes("empty-one. Purpose: a later session finds how tiny-greeter greets.") && !rules.includes("keep line"), `the Rules page of a new handbook: ${rules.slice(0, 400)}`);
    const verb = plainOf(out.verb!).replace(/ ([.,])/g, "$1");
    ensure(verb.includes("empty-one exists to keep what a later session needs about tiny-greeter.") && !verb.includes("These are the starting rules"), `a purpose with a verb: ${verb.slice(0, 200)}`);
    ensure(plainOf(out.toast!) === "Removed \"Architecture\". Undo" && out.toast!.includes("data-removed-undo"), `the Remove toast: ${plainOf(out.toast!)}`);
    const home = plainOf(out.home!);
    ensure(home.includes("notes-handbook 2 to do. Last change today 21:03, automatic.") && home.includes("gymsite Nothing to do. Last change 14 Nov.") && home.includes("fresh Nothing to do. No change yet.")
      && /data-home-row="notes-handbook" data-opens="sessions"/.test(out.home!) && /data-home-row="gymsite" data-opens="handbook"/.test(out.home!) && !home.includes("/x"), `the home page: ${home}`);
    ensure(plainOf(out.emptyHome!).includes("A handbook is a folder of Markdown files with what your agents know and how they do things.") && plainOf(out.emptyHome!).includes("Start a handbook") && out.emptyHome!.includes('href="#/new"'), `the empty home: ${plainOf(out.emptyHome!)}`);
    note(`Empty: rules.md\n${emptyRules.trimEnd()}\nand the handbook folder: ${tree(folder).join(", ")}.`);
    note(`A capture of empty-one with the stub runner: ${units.pieces.length} piece with line null, keep [] in the extraction call with the purpose, accepted into index.md.`);
    note(`Coding with a purpose: ${codingRules.split("\n").find((line) => line.startsWith("Purpose:"))}`);
    note(`New handbook: ${form.slice(0, 260)}`);
    note(`Rules page of a new handbook: ${rules.slice(0, 200)}`);
    note(`Home: ${home}`);
  });

  await check(40, async note => {
    const agentPath = join(data, cardsName, "agents", "mac-cards.json");
    const before = json(agentPath);
    ensure(before.does === "both" && before.automatic === true && before.changeFiles === true, `mac-cards before: ${JSON.stringify(before)}`);
    const flow = (agent: string, which: "read" | "send", on: boolean) => action("agent-flow", { instance: cardsName, agent, flow: which, on });
    const code = shippedFile("claude-code");
    // Read off: does send; the other switches keep their values.
    const readOff = await flow("mac-cards", "read", false);
    const afterRead = json(agentPath);
    ensure(readOff?.does === "send" && afterRead.does === "send" && afterRead.automatic === true && afterRead.changeFiles === true && afterRead.project === undefined,
      `Read off: ${JSON.stringify(readOff)} ${JSON.stringify(afterRead)}`);
    const viewRead = blockOf(await view(cardsName), "agent:mac-cards");
    ensure(viewRead.flows.read.on === false && viewRead.flows.write.on === true && viewRead.flows.read.off.text === code.read.off.text && viewRead.flows.read.off.more === code.read.off.more
      && viewRead.flows.read.row?.text === code.read.text && !viewRead.rows.read && viewRead.rows.write && viewRead.changeFiles?.on === true && viewRead.automatic?.on === true && viewRead.copy?.on === false,
      `the view with Read off: ${JSON.stringify({ flows: viewRead.flows, rows: viewRead.rows })}`);
    // Write off too: does none, the agent stays.
    const writeOff = await flow("mac-cards", "send", false);
    const afterBoth = json(agentPath);
    const viewNone = await view(cardsName), none = blockOf(viewNone, "agent:mac-cards");
    ensure(writeOff?.does === "none" && afterBoth.does === "none" && afterBoth.automatic === true && afterBoth.changeFiles === true && none && !none.rows.read && !none.rows.write
      && none.flows.read.on === false && none.flows.write.on === false, `both off: ${JSON.stringify(writeOff)} ${JSON.stringify(afterBoth)}`);
    // The cards, rendered as the page renders them.
    const out: Record<string, string> = {};
    const script = blockOf(viewNone, "agent:script");
    await rendered((cards) => {
      out.readOff = cardOf(cards, viewRead); out.none = cardOf(cards, none); out.script = cardOf(cards, script);
    });
    const readOffText = plainOf(out.readOff!), noneText = plainOf(out.none!);
    const readRow = (html: string) => html.slice(html.indexOf('data-row="read"'), html.indexOf('data-row="write"'));
    ensure(readOffText.includes(`← Read Off: ${code.read.off.text} ${code.read.off.more} →`) && !/data-last|data-never/.test(readRow(out.readOff!)) && /data-read-switch="off"/.test(out.readOff!)
      && /data-write-switch="on"/.test(out.readOff!) && readOffText.includes(`→ Write ${code.write.text} ${code.write.via}`), `the card with Read off: ${readOffText}`);
    ensure(readOffText.includes("Change files directly on Turn on Read to use this.") && readOffText.includes("Copy in the project folder off Turn on Read to use this.")
      && readOffText.includes("Capture and accept by itself on gcontext reads new messages") && /data-change-files-switch="on" disabled=""|disabled=""[^>]*data-change-files-switch="on"/.test(out.readOff!)
      && !/data-row="automatic"[^>]*data-blocked/.test(out.readOff!) && !out.readOff!.includes("data-paused"), `the switches with Read off: ${readOffText.slice(readOffText.indexOf("You allow"))}`);
    ensure(noneText.includes(`mac-cards Paused`) && out.none!.includes('data-paused=""') && noneText.includes(`→ Write Off: ${code.write.off.text} ${code.write.off.more}`)
      && noneText.includes("Capture and accept by itself on Turn on Write to use this.") && (out.none!.match(/data-blocked=""/g) ?? []).length === 3, `the card with both off: ${noneText}`);
    // A client file with no off text: the core line, no client name.
    ensure(!script.flows.read.off && plainOf(out.script!).includes("← Read Off: does not read the handbook →"), `the core line: ${JSON.stringify(script.flows.read)}`);
    // A refused save: the server refuses the flip of an agent that is not there; the switch goes back with the error.
    const shows: Array<[boolean, string | null]> = [];
    let doneCalls = 0;
    const cards = await rendered((module) => module);
    await cards.flipFlow(true, async (on: boolean) => { const reply = await flow("nobody", "read", on); if (!reply || reply.error) throw new Error(reply?.error ?? "no answer"); return reply; },
      (on: boolean, error: string | null) => { shows.push([on, error]); }, () => { doneCalls += 1; });
    ensure(shows.length === 2 && shows[0]![0] === false && shows[0]![1] === null && shows[1]![0] === true && /^Not saved: .*nobody.*\. The switch is back in its old position\.$/.test(shows[1]![1] ?? "") && doneCalls === 0,
      `the refused save: ${JSON.stringify(shows)}`);
    // Back on: both again, and the switches of You allow are free.
    const back = [await flow("mac-cards", "read", true), await flow("mac-cards", "send", true)];
    const restored = json(agentPath);
    ensure(back[1]?.does === "both" && restored.does === "both" && restored.automatic === true && restored.changeFiles === true, `both on again: ${JSON.stringify(restored)}`);
    note(`Read off: the agent file has "does": "send", automatic and changeFiles stay true.`);
    note(`The card with Read off: ${readOffText.replace(/ ⋯/, "")}`);
    note(`The card with both off ("does": "none"): ${noneText.replace(/ ⋯/, "")}`);
    note(`A curl agent that sends only (no off text in its client file): ${plainOf(out.script!).match(/← Read [^→]*/)?.[0]}`);
    note(`A refused save: the switch shows off, then on again with "${shows[1]![1]}"`);
    note(`Both on again: "does": "${restored.does}".`);
  });

  await check(16, async note => {
    const before = seenOf("notes")?.send?.count ?? 0;
    const answers = [await sendText("notes", "A note before the stop."), await sendText("notes", "A second note before the stop.")];
    ensure(answers.every(item => item.status === 201), `the sends: ${answers.map(item => item.status).join(", ")}`);
    const between = seenOf("notes")?.send?.count;
    await stop(serve);
    ensure(serve!.child.exitCode !== null || serve!.child.signalCode !== null, "gcontext serve did not stop");
    const after = seenOf("notes")?.send?.count;
    ensure(between! < before + 2 && after === before + 2, `the send count of notes: ${before}, then ${between} before the stop, then ${after}`);
    note(`Two sends right after a write: the file says ${between} while the second waits for the timer. After SIGTERM to gcontext serve, it says ${after}.`);
  });

  await check(17, async note => {
    const calls = claudeArgs();
    ensure(calls.every(args => args[0] === "mcp" && ["add", "remove"].includes(args[1]!)), `the fake claude command got: ${JSON.stringify(calls)}`);
    const realAfter = realFolders.map(stamp);
    ensure(isDeepStrictEqual(realAfter, realBefore), `a real folder changed: ${JSON.stringify({ realBefore, realAfter })}`);
    // empty-one: the one capture of check 39, with the stub runner and its fixed answers, not a model.
    const outsideTraces = files(data).filter(item => item !== "empty-one" && existsSync(join(data, item, "traces")));
    ensure(!outsideTraces.length, `a capture ran: ${outsideTraces.join(", ")}`);
    note(`GCONTEXT_DATA_DIR, GCONTEXT_HANDBOOKS_DIR, HOME, and CLAUDE_CONFIG_DIR are folders of ${run}. The model runner is the stub with no answers. The fake claude command got ${calls.length} calls, all claude mcp add or remove. No handbook has a capture. ~/.gcontext and ~/gcontext-handbooks did not change.`);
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
// The artifact names the temporary folder <run> and the port <port>, so a new run changes only what changed.
const plainPaths = (text: string) => text.replaceAll(run, "<run>").replaceAll(`127.0.0.1:${port}`, "127.0.0.1:<port>");
const latest = [...results.entries()].sort(([a], [b]) => a - b).map(([n, result]) => [
  `- ${result.ok ? "PASS" : "FAIL"} ${n}. ${TITLES[n]}.${result.error ? ` ${plainPaths(result.error)}` : ""}`,
  ...result.notes.map(text => plainPaths(text).split("\n").map((row, i) => `${i ? "    " : "  - "}${row}`).join("\n")),
].join("\n"));
const artifact = [
  "# Connection proof",
  "",
  "Repeat: `npm run e2e:connection` (`tsx tests/e2e/connection.ts`). Exit 0 only when every check passes.",
  "",
  "Phases 2 and 3 of clients and conventions. Phase 2: the log of what the server saw, the door with the agent in its address, the catalogue of clients (clients/), the Connection tab, and New handbook with Create. Phase 3 (checks 18 to 23, run before check 16 stops the server): the Test of an agent, with the server side check, the calls in memory, `?test=1`, and the test texts of the client files. The real CLI runs `gcontext serve` (and, for check 14, `gcontext viewer`) on a free port of 127.0.0.1 with temporary folders for the data, the handbooks, HOME, and Claude. The agents are plain HTTP requests, as the hooks of connect and curl make them; `gcontext connect` runs with a fake claude command. The viewer actions are called over HTTP. No capture, no Preanalyse, no model call. The times of the files and of the log change at each run; `<run>` is the temporary folder and `<port>` the port of the server.",
  "",
  "Phase 1 of the client folders (checks 9, 24, and 25): each client in its own folder, clients/<id>/client.json, the two reader descriptions next to their readers, and the loader of client routes with its refusals, on temporary copies of the catalogue. Phase 3 (checks 26 and 27): the client claude-code in its folder; the calls of gtasks as gcontext connect wrote them give the answers of the code before the move (tests/e2e/hook-answers.ts, the run before the move in tests/e2e/answers/hook-answers-before.json); registerDefault, sessionType, and the command connect.",
  "",
  "The Claude Code plugin (checks 30 and 31): the steps field of a client file and the card of Claude Code, rendered with the viewer component through Vite. The plugin itself is `npm run e2e:plugin`.",
  "",
  "Remove handbook (handbook/server/handbooks/remove.md, check 33): `DELETE /handbooks/<name>` on `gcontext serve` and `gcontext viewer`, its refusals, what it deletes and what it leaves, and the block and the dialog of the Connection tab, rendered with the viewer component through Vite. Every delete is inside the temporary folder.",
  "",
  "The cards of the Connection tab (checks 34 to 37): a new handbook `cards` with one agent of each kind, the Read and Write rows of the Connection view, and the card, its menu, its Test, and Add agent, rendered with the viewer components (viewer/src/agent-card.tsx, viewer/src/connection-page.tsx) through Vite. The calls are real calls to the server: a copy of the handbook of chat-copy, a text send of curl, and a test send with `?test=1`.",
  "",
  "The ways phases 2 and 3, and phases 1 and 3 of the client folders, can fail are at the top of tests/e2e/connection.ts, written before the code. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  "Run files: `<run>/commands.json` holds each command, request, and answer.",
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/connection.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/connection.md. Run files: ${run}`);
process.exitCode = passed === TOTAL ? 0 : 1;
