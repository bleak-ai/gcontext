// The proof of direct changes ("no edit mode, direct changes"): an agent
// with the switch Change files on changes the handbook files at once through the write tools of its MCP door, each
// change has a record with the files before and after, and Undo of one change puts it back.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. tools/list of the door of an agent lacks write, edit, move, or remove.
//  2. A write tool changes a file through the door with no agent, or its refusal does not say that it needs a connected
//     agent. A write tool changes a file for an agent with the switch off, or its refusal is not the line of the switch.
//     A refusal writes a record.
//  3. The card of an agent that reads has no switch Change files, or it is on by default, or an agent that only sends
//     has it. agent-change-files does not write changeFiles: true in the agent file, or a new register drops it.
//  4. write, edit, move (a file and a folder), or remove (a file and a folder) does not change the files as it says,
//     leaves an empty folder, or does not make exactly one record with the right kind (new, changed, moved, removed),
//     paths, from and to, folder files, and before and after copies.
//  5. A write tool changes or removes a protected line, writes an excluded path, a path outside the handbook (.., an
//     absolute path), or a hidden path, or an edit with an old text that is missing or there two times applies. A
//     refusal changes a file, gives no reason, or writes a record.
//  6. Undo of the newest change does not restore exactly, or does not mark the change undone with its time, or a second
//     Undo of the same change works.
//  7. Undo of an older change whose file changed later works, or its refusal is not "Changed again later. Undo the newer
//     change first.", or the history does not mark that row. After the Undo of the newer change it still refuses.
//  8. Undo of a moved file, of a moved folder, or of a removed folder does not restore exactly. After the Undo of every
//     change, the handbook is not exactly as at the start.
//  9. A move or a remove does not update the fact index by code while the lock is free: the facts of a moved file stay
//     at the old path, the facts of a removed file stay, or other facts change. With the lock busy, the tool call waits,
//     or the fact index changes, or the record does not say skipped.
// 10. The Handbook tab line counts the wrong files, the planned call count of the build is missing, or the dry run makes
//     a call or changes the fact index.
// 11. Accept is refused while an agent has the switch on.
// 12. The viewer misses a word of the mock: the switch row on and off, the two links of the Change dialog, Edit with an
//     agent in the Change dialog (the agents with their switch, the prompt with one on, none with all off, and no agent)
//     (item 8), the history rows (a day, an undone row, a row that a newer change
//     touched, the empty history), and the line of the Handbook tab.
// 13. The proof makes a model call, or writes outside its temporary folder.
// 14. The Changes list of the Handbook tab (item 2) misses the accepted
//     capture or a direct change, is not newest first, says the wrong who, gives an accepted capture an Undo or no
//     session link, or a direct change loses its Undo; the Change dialog keeps the link Direct changes.
//
// No model runner answers: the stub runner has no answer, and a fake claude command records any call. The door runs on
// a local server on 127.0.0.1, the viewer actions run in this process.
//
//   npm run e2e:edit   writes tests/e2e/artifacts/edit-mode.md. Exit 0 only when every check passes.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-direct-changes-")));
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "edits", folder = join(run, "handbooks", name), state = join(data, name);
const stubKeys = join(run, "model-calls.txt"), claudeCalls = join(run, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));

mkdirSync(bin, { recursive: true });
mkdirSync(replies, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
});

const { fileRecord, hash, load, save } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata, needsIndexUpdate } = await import("../../src/gateway/facts/preparation.js");
const { indexCost } = await import("../../src/gateway/facts/build.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { serverRoute } = await import("../../src/gateway/server/routes.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;
type Ledger = import("../../src/gateway/facts/ledger.js").Ledger;

// ---------- the test handbook ----------

const FILES: Record<string, string> = {
  "index.md": "# edits\n\n- [nomad](nomad/cafes.md): the cafes and the van.\n- [team](team/index.md): the team.\n",
  "nomad/cafes.md": "# Cafes\n\n- Cafe Uno in Lisbon has fast Wi-Fi.\n- Cafe Dos closes at 18:00.\n",
  "nomad/van.md": "# Van\n\n- The van needs new tires in March.\n- The van sleeps two.\n",
  "house/a.md": "# House A\n\n- House A has three rooms.\n",
  "house/b.md": "# House B\n\n- House B has a garden.\n",
  "house/c.md": "# House C\n\n- House C is near the sea.\n",
  "crisis/norway.md": "# Norway\n\n- The embassy phone is in the folder.\n",
  "team/index.md": "# Team\n\n- [notes.md](notes.md): the notes.\n",
  "team/verify.py": "print(1)\n",
  "team/notes.md": "# Notes\n\n- Ana takes the notes.\n- The standup is on Monday.\n",
  "keep.md": "# Keep\n\nOwner: Ana\n- The keep file has a protected line.\n- Dup line.\n- Dup line.\n",
  "secret/plan.md": "# Plan\n\n- An excluded file.\n",
};
for (const [path, text] of Object.entries(FILES)) write(join(folder, path), text);
mkdirSync(join(folder, "empty-folder"), { recursive: true });
// A hidden entry: the door never shows or changes it.
write(join(folder, ".git", "HEAD"), "ref: refs/heads/main\n");
// The Claude build of the fact index ("factIndex": "claude"): the Handbook tab line counts its planned calls (failure 10).
// The default build by code plans no call; tests/e2e/code-index.ts proves it.
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" }, exclude: ["secret/"], protect: ["^Owner: "], factIndex: "claude" }, null, 2) + "\n");
write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));

// The fact index, up to date: one fact for each line of each content file.
const setup = readSetup(name);
let next = 1;
const entries: Entry[] = [];
for (const path of included(setup).filter((file) => !file.endsWith("index.md"))) {
  for (const line of FILES[path]!.split("\n").filter((item) => item.startsWith("- "))) {
    const span = line.slice(2);
    entries.push({ id: `f${next++}`, file: path, section: "", fact: span, span, words: [], status: "current" });
  }
}
const ledgerFile = join(state, "fact-index", "facts.json");
const ledger: Ledger = { next, files: Object.fromEntries(included(setup).filter((file) => !file.endsWith("index.md")).map((path) => [path, fileRecord(FILES[path]!)])), entries, preparation: indexMetadata(folder, included(setup), "claude") };
save(ledgerFile, ledger);

// ---------- the helpers ----------

const lines: string[] = [];
const covered = new Set<number>();
let failed = 0;
const check = (ways: number[], title: string, ok: boolean, detail = "") => {
  if (!ok) failed++; else ways.forEach((way) => covered.add(way));
  lines.push(`- ${ok ? "PASS" : "FAIL"}${ways.length ? ` [${ways.join(", ")}]` : ""}: ${title}${detail ? ` (${detail})` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${title}${detail ? ` (${detail})` : ""}`);
};
const act = async (action: string, body: object): Promise<any> => {
  try { return await workspaceAction(action, body); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};
const calls = () => read(stubKeys).split("\n").filter(Boolean).length + read(claudeCalls).split("\n").filter(Boolean).length;
const changesFolder = join(state, "changes");
const records = (): any[] => (existsSync(changesFolder) ? readdirSync(changesFolder).sort().map((id) => json(join(changesFolder, id, "change.json"))) : []);

// Every file and folder of a folder, with the hash of each file, hidden entries too: the exact state of the handbook.
function manifest(root: string, at = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(join(root, at), { withFileTypes: true })) {
    const path = at ? `${at}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { out[`${path}/`] = "folder"; Object.assign(out, manifest(root, path)); }
    else out[path] = createHash("sha256").update(readFileSync(join(root, path))).digest("hex").slice(0, 12);
  }
  return out;
}
const sameManifest = (a: Record<string, string>, b: Record<string, string>) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const differences = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((key) => a[key] !== b[key]).sort();

// The local server: the routes of gcontext serve, with the MCP door.
const server = createServer((req, res) => { void serverRoute(req, res).then((done) => { if (!done) { res.statusCode = 404; res.end(); } }); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const port = (server.address() as AddressInfo).port;
const post = (path: string, body: string): Promise<{ status: number; text: string }> => new Promise((done, fail) => {
  const req = httpRequest({ host: "127.0.0.1", port, path, method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "content-length": String(Buffer.byteLength(body)) } }, (res) => {
    const chunks: Buffer[] = [];
    res.on("data", (part) => chunks.push(part));
    res.on("end", () => done({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
  });
  req.on("error", fail);
  req.end(body);
});
let rpcId = 0;
const AGENT = "claude-ai", SENDER = "notes-script";
async function rpc(door: string, method: string, params: object): Promise<any> {
  const reply = await post(door, JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }));
  try { return JSON.parse(reply.text); } catch { return { error: { message: `${reply.status} ${reply.text}` } }; }
}
const agentDoor = `/mcp/${name}/${AGENT}`, plainDoor = `/mcp/${name}`;
const tool = async (toolName: string, args: object, door = agentDoor): Promise<{ text: string; error: boolean }> => {
  const reply = await rpc(door, "tools/call", { name: toolName, arguments: args });
  return { text: String(reply.result?.content?.[0]?.text ?? reply.error?.message ?? ""), error: reply.result?.isError === true || !!reply.error };
};
const transcript: string[] = [];
const logged = async (toolName: string, args: object, door = agentDoor) => {
  const result = await tool(toolName, args, door);
  transcript.push(`${door} ${toolName} ${JSON.stringify(args)}\n  ${result.error ? "refused" : "done"}: ${result.text}`);
  return result;
};

// The two agents: claude.ai (a connector, it reads and sends) and a script that only sends.
const registered = [
  await post(`/agents/${name}`, JSON.stringify({ id: AGENT, label: "claude.ai", client: "connector", does: "both" })),
  await post(`/agents/${name}`, JSON.stringify({ id: SENDER, label: "notes script", client: "curl", does: "send" })),
];
check([], "The two agents register: claude.ai (reads and sends) and a script that only sends", registered.every((item) => item.status === 200), registered.map((item) => `${item.status}`).join(", "));

// ---------- 1. the tool list, and the refusals with no agent and with the switch off ----------

const original = manifest(folder);
const listed = await rpc(agentDoor, "tools/list", {});
const toolNames: string[] = (listed.result?.tools ?? []).map((item: { name: string }) => item.name);
check([1], "tools/list of the door of the agent has the three read tools and the four write tools", ["list", "read", "search", "write", "edit", "move", "remove"].every((item) => toolNames.includes(item)), toolNames.join(", "));
const writeDescription = String((listed.result?.tools ?? []).find((item: { name: string }) => item.name === "write")?.description ?? "");
check([1], "The descriptions of the write tools say: only for an agent with Change files on", writeDescription.endsWith("It works only for an agent with Change files on.") && !/edit mode/.test(JSON.stringify(listed.result?.tools ?? [])), writeDescription.slice(-60));

const NO_AGENT = `This door of the handbook ${name} names no agent, so it does not change files. Only a connected agent with Change files on can change them, through the door /mcp/${name}/<agent>.`;
const OFF = `Change files is off for this agent of the handbook ${name}, so the door does not change its files; turn it on in the viewer: Connection, the card of the agent, Change files.`;
const four = (door: string) => [
  logged("write", { path: "new.md", text: "# New\n" }, door),
  logged("edit", { path: "nomad/van.md", old: "two", new: "three" }, door),
  logged("move", { from: "nomad/van.md", to: "van.md" }, door),
  logged("remove", { path: "house" }, door),
];
const plainAnswers = [];
for (const item of four(plainDoor)) plainAnswers.push(await item);
check([2], "The door with no agent refuses each write tool with the line that it needs a connected agent", plainAnswers.every((item) => item.error && item.text === NO_AGENT), plainAnswers.map((item) => item.text.slice(0, 50)).join(" | "));
const offAnswers = [];
for (const item of four(agentDoor)) offAnswers.push(await item);
check([2], "The door of an agent with Change files off refuses each write tool with the line of the switch", offAnswers.every((item) => item.error && item.text === OFF), offAnswers.map((item) => item.text.slice(0, 50)).join(" | "));
const senderList = await post(`/mcp/${name}/${SENDER}`, JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name: "write", arguments: { path: "new.md", text: "x" } } }));
// Since the switches Read and Write: the door starts for an agent
// that only sends, and a write tool answers that reading is off.
const senderValue = (() => { try { return JSON.parse(senderList.text); } catch { return null; } })();
const senderText = senderValue?.result?.content?.[0]?.text ?? "";
check([2], "An agent that only sends reaches the door, and a write tool answers that reading is off", senderList.status === 200 && senderValue?.result?.isError === true
  && senderText === "Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab.", `${senderList.status} ${senderText}`);
check([2], "The handbook did not change, and no record was written", sameManifest(manifest(folder), original) && !records().length, differences(manifest(folder), original).join(", "));

// ---------- 2. the switch ----------

const view = await act("connection", { instance: name });
const blockOf = (value: any, id: string) => value.blocks?.find((item: any) => item.key === `agent:${id}`);
check([3], "The card of claude.ai has the switch Change files, off by default; the card of the script that only sends has it off, and its Read is off, so the card shows it grey",
  JSON.stringify(blockOf(view, AGENT)?.changeFiles) === JSON.stringify({ on: false }) && JSON.stringify(blockOf(view, SENDER)?.changeFiles) === JSON.stringify({ on: false })
  && blockOf(view, SENDER)?.flows?.read?.on === false, view.error ?? JSON.stringify(blockOf(view, AGENT)?.changeFiles));
const senderSwitch = await act("agent-change-files", { instance: name, agent: SENDER, on: true });
check([3], "agent-change-files refuses the agent that only sends: its Read is off", /Turn on Read to use this/.test(senderSwitch.error ?? "") && json(join(state, "agents", `${SENDER}.json`)).changeFiles === undefined, senderSwitch.error ?? "no error");
const on = await act("agent-change-files", { instance: name, agent: AGENT, on: true });
const agentFile = join(state, "agents", `${AGENT}.json`);
check([3], "agent-change-files turns it on: the agent file has changeFiles: true, and the card says on", on.on === true && json(agentFile).changeFiles === true && JSON.stringify(blockOf(await act("connection", { instance: name }), AGENT)?.changeFiles) === JSON.stringify({ on: true }), on.error ?? "");
await post(`/agents/${name}`, JSON.stringify({ id: AGENT, label: "claude.ai", client: "connector", does: "both" }));
check([3], "A new register of the agent keeps the switch on", json(agentFile).changeFiles === true);

// ---------- 3. the changes ----------

const NEW_INDEX = "# edits\n\n- [places](places/index.md): the places.\n- [people](people/index.md): the team.\n";
const PLACES_INDEX = "# Places\n\n- [cafes.md](cafes.md): the cafes.\n";
const done = [
  await logged("write", { path: "places/index.md", text: PLACES_INDEX }),
  await logged("write", { path: "index.md", text: NEW_INDEX }),
  await logged("edit", { path: "nomad/van.md", old: "new tires in March", new: "new tires in April" }),
  await logged("move", { from: "nomad/cafes.md", to: "places/cafes.md" }),
  await logged("move", { from: "team", to: "people" }),
  await logged("remove", { path: "crisis/norway.md" }),
  await logged("remove", { path: "house" }),
];
check([4], "The seven changes pass: two writes, one edit, two moves, two removes", done.every((item) => !item.error), done.filter((item) => item.error).map((item) => item.text).join(" | "));
const after = manifest(folder);
check([4], "write makes a new file in a new folder, and write gives a file its whole new text", read(join(folder, "places/index.md")) === PLACES_INDEX && read(join(folder, "index.md")) === NEW_INDEX);
check([4], "edit replaces the exact text", read(join(folder, "nomad/van.md")) === FILES["nomad/van.md"]!.replace("March", "April"));
check([4], "move takes a file to its new path with the same text", read(join(folder, "places/cafes.md")) === FILES["nomad/cafes.md"] && !existsSync(join(folder, "nomad/cafes.md")));
check([4], "move takes a folder with its files, and the old folder is gone", read(join(folder, "people/notes.md")) === FILES["team/notes.md"] && read(join(folder, "people/index.md")) === FILES["team/index.md"] && !existsSync(join(folder, "team")));
check([4], "remove takes a file, and its folder goes when it is empty", !existsSync(join(folder, "crisis/norway.md")) && !existsSync(join(folder, "crisis")));
check([4], "remove takes a folder with all its files", !existsSync(join(folder, "house")));
check([4], "The hidden entry and the excluded file did not change", after[".git/HEAD"] === original[".git/HEAD"] && after["secret/plan.md"] === original["secret/plan.md"]);

const made = records();
const shape = (item: any) => ({ kind: item.kind, ...(item.path && { path: item.path }), ...(item.from && { from: item.from, to: item.to }), ...(item.files && { files: item.files }), paths: item.paths });
const EXPECTED = [
  { kind: "new", path: "places/index.md", paths: ["places/index.md"] },
  { kind: "changed", path: "index.md", paths: ["index.md"] },
  { kind: "changed", path: "nomad/van.md", paths: ["nomad/van.md"] },
  { kind: "moved", from: "nomad/cafes.md", to: "places/cafes.md", paths: ["nomad/cafes.md", "places/cafes.md"] },
  { kind: "moved", from: "team/", to: "people/", files: ["team/index.md", "team/notes.md", "team/verify.py"], paths: ["team/index.md", "team/notes.md", "team/verify.py", "people/index.md", "people/notes.md", "people/verify.py"] },
  { kind: "removed", path: "crisis/norway.md", paths: ["crisis/norway.md"] },
  { kind: "removed", path: "house/", files: ["house/a.md", "house/b.md", "house/c.md"], paths: ["house/a.md", "house/b.md", "house/c.md"] },
];
check([4], "Each change made exactly one record in <state folder>/changes/, in time order, with its kind, paths, from and to, and folder files",
  JSON.stringify(made.map(shape)) === JSON.stringify(EXPECTED), JSON.stringify(made.map(shape)).slice(0, 300));
check([4], "Each record names the agent, has a time, and is done", made.every((item) => item.agent === AGENT && item.label === "claude.ai" && !!Date.parse(item.time) && !!Date.parse(item.done) && !item.undone));
const ids = readdirSync(changesFolder).sort();
const copy = (index: number, side: string, path: string) => read(join(changesFolder, ids[index]!, side, path));
check([4], "The before and after copies: the new file has only an after copy, the changed file both, the moved file both at their paths, the removed folder only its before copies",
  copy(0, "after", "places/index.md") === PLACES_INDEX && !existsSync(join(changesFolder, ids[0]!, "before"))
  && copy(2, "before", "nomad/van.md") === FILES["nomad/van.md"] && copy(2, "after", "nomad/van.md") === read(join(folder, "nomad/van.md"))
  && copy(3, "before", "nomad/cafes.md") === FILES["nomad/cafes.md"] && copy(3, "after", "places/cafes.md") === FILES["nomad/cafes.md"]
  && ["a", "b", "c"].every((letter) => copy(6, "before", `house/${letter}.md`) === FILES[`house/${letter}.md`]) && !existsSync(join(changesFolder, ids[6]!, "after")));

// The fact index by code, with the lock free.
const indexed = load(ledgerFile)!;
const factsOf = (index: Ledger, path: string) => index.entries.filter((item) => item.file === path).map((item) => item.id).sort();
check([9], "The records of the moves and the removes say the fact index took them (updated); a write or an edit leaves it to the build", made.slice(3).every((item) => item.index === "updated") && made.slice(0, 3).every((item) => item.index === undefined));
check([9], "The facts of a moved file go to its new path, with the same IDs: nomad/cafes.md to places/cafes.md, team/notes.md to people/notes.md",
  JSON.stringify(factsOf(indexed, "places/cafes.md")) === JSON.stringify(factsOf(ledger, "nomad/cafes.md")) && JSON.stringify(factsOf(indexed, "people/notes.md")) === JSON.stringify(factsOf(ledger, "team/notes.md"))
  && !factsOf(indexed, "nomad/cafes.md").length && indexed.files["places/cafes.md"]?.hash === ledger.files["nomad/cafes.md"]?.hash && !indexed.files["nomad/cafes.md"]);
const droppedFiles = ["crisis/norway.md", "house/a.md", "house/b.md", "house/c.md"];
const droppedCount = droppedFiles.reduce((total, path) => total + factsOf(ledger, path).length, 0);
check([9], "The facts and the records of the removed files go: crisis/norway.md and the three files of house/", droppedFiles.every((path) => !factsOf(indexed, path).length && !indexed.files[path]) && indexed.entries.length === ledger.entries.length - droppedCount);
const untouched = ledger.entries.filter((item) => !droppedFiles.includes(item.file) && item.file !== "nomad/cafes.md" && item.file !== "team/notes.md");
check([9], "Every other fact stays as it was, nomad/van.md too: the build reads its change", untouched.every((item) => JSON.stringify(indexed.entries.find((other) => other.id === item.id)) === JSON.stringify(item)));
check([9, 13], "The changes made no model call", calls() === 0);

// ---------- 4. the refusals ----------

const beforeRefusals = manifest(folder), recordsBefore = records().length;
const refusals: Array<[string, Record<string, unknown>, RegExp]> = [
  ["write", { path: "keep.md", text: "# Keep\n\n- The protected line is gone.\n" }, /protected line "Owner: Ana"/],
  ["edit", { path: "keep.md", old: "Owner: Ana", new: "Owner: Ben" }, /protected line "Owner: Ana"/],
  ["remove", { path: "keep.md" }, /protected line "Owner: Ana"/],
  ["write", { path: "secret/new.md", text: "# New\n" }, /excluded by the settings/],
  ["edit", { path: "secret/plan.md", old: "An excluded file.", new: "Changed." }, /excluded by the settings/],
  ["move", { from: "nomad/van.md", to: "secret/van.md" }, /excluded by the settings/],
  ["remove", { path: "secret" }, /excluded by the settings/],
  ["write", { path: "../outside.md", text: "# Out\n" }, /A path with \.\. is refused/],
  ["write", { path: join(run, "outside.md"), text: "# Out\n" }, /Give a path inside the handbook/],
  ["write", { path: ".hidden.md", text: "# Hidden\n" }, /hidden file or folder/],
  ["remove", { path: ".git" }, /hidden file or folder/],
  ["move", { from: "nomad/van.md", to: "../van.md" }, /A path with \.\. is refused/],
  ["remove", { path: "../handbooks" }, /A path with \.\. is refused/],
  ["edit", { path: "keep.md", old: "Dup line.", new: "One line." }, /2 times/],
  ["edit", { path: "nomad/van.md", old: "a text that is not there", new: "x" }, /is not in nomad\/van\.md/],
  ["move", { from: "nomad/van.md", to: "keep.md" }, /exists already/],
  ["move", { from: "people", to: "people/inner" }, /cannot move into itself/],
  ["remove", { path: "missing.md" }, /is not in the handbook/],
];
const refused: string[] = [];
let allRefused = true;
for (const [toolName, args, reason] of refusals) {
  const result = await logged(toolName, args);
  const ok = result.error && reason.test(result.text);
  if (!ok) allRefused = false;
  refused.push(`${ok ? "refused" : "NOT REFUSED"}: ${toolName} ${JSON.stringify(args).replace(run, "<run>")}: ${result.text.replace(run, "<run>")}`);
}
check([5], `Each of the ${refusals.length} bad calls is refused with its reason: protect, exclude, a path outside, a hidden path, an old text two times or missing, an existing target, a move into itself, a missing path`, allRefused, refused.filter((item) => item.startsWith("NOT")).join(" | "));
check([5], "The refusals changed no file and wrote no record", sameManifest(manifest(folder), beforeRefusals) && !existsSync(join(run, "outside.md")) && records().length === recordsBefore, differences(manifest(folder), beforeRefusals).join(", "));

// ---------- 5. the history and Undo ----------

const PROMPT = `This is an edit session for the gcontext handbook ${name}. I am the owner.\nUse the gcontext tools write, edit, move, and remove to change its files.\n\n- Read the files that matter before you propose a change.\n- Say each change before you make it. Make it only after my yes.\n- Change only what I agree to.`;
const history = await act("direct-changes", { instance: name });
check([4, 12], "direct-changes gives the edit prompt of the mock, the agents that reach the door with their switch (claude.ai on; not the agent that only sends), and the seven changes newest first, none blocked",
  history.prompt === PROMPT && JSON.stringify(history.agents) === JSON.stringify([{ id: AGENT, label: "claude.ai", client: "Chat app, connector", sends: true, changeFiles: true }]) && JSON.stringify(history.changes?.map(shape)) === JSON.stringify([...EXPECTED].reverse()) && history.changes.every((item: any) => !item.blocked), history.error ?? "");
const idOf = (index: number) => ids[index]!;
const vanTexts = await act("direct-change-texts", { instance: name, id: idOf(2) });
const houseTexts = await act("direct-change-texts", { instance: name, id: idOf(6) });
check([4], "The texts of a row: the changed file before and after, and the files of a removed folder", vanTexts.before === FILES["nomad/van.md"] && vanTexts.after === read(join(folder, "nomad/van.md"))
  && houseTexts.before === "house/a.md\nhouse/b.md\nhouse/c.md" && houseTexts.after === null);

const undoHouse = await act("direct-change-undo", { instance: name, id: idOf(6) });
check([6, 8], "Undo of the newest change, the removed folder house/, puts its three files back exactly", !undoHouse.error && ["a", "b", "c"].every((letter) => read(join(folder, `house/${letter}.md`)) === FILES[`house/${letter}.md`]), undoHouse.error ?? "");
check([6], "The change is marked undone with its time, and the history shows it undone", !!Date.parse(json(join(changesFolder, idOf(6), "change.json")).undone) && !!(await act("direct-changes", { instance: name })).changes?.[0]?.undone);
const twice = await act("direct-change-undo", { instance: name, id: idOf(6) });
check([6], "A second Undo of the same change is refused", twice.error === "This change is undone already.", twice.error ?? "no error");

// An older change whose file changed later.
const later = await logged("edit", { path: "nomad/van.md", old: "The van sleeps two.", new: "The van sleeps three." });
const vanNow = read(join(folder, "nomad/van.md"));
const blockedRow = (await act("direct-changes", { instance: name })).changes?.find((item: any) => item.id === idOf(2));
const tooEarly = await act("direct-change-undo", { instance: name, id: idOf(2) });
check([7], "Undo of the older edit of nomad/van.md is refused while a newer change touched the file, with the text of the mock, and the file stays",
  !later.error && blockedRow?.blocked === true && tooEarly.error === "Changed again later. Undo the newer change first." && read(join(folder, "nomad/van.md")) === vanNow, tooEarly.error ?? "no error");
const laterId = readdirSync(changesFolder).sort().at(-1)!;
const undoLater = await act("direct-change-undo", { instance: name, id: laterId });
const undoEarly = await act("direct-change-undo", { instance: name, id: idOf(2) });
check([6, 7], "After the Undo of the newer change, the Undo of the older one works, and the file has its first text", !undoLater.error && !undoEarly.error && read(join(folder, "nomad/van.md")) === FILES["nomad/van.md"], undoLater.error ?? undoEarly.error ?? "");

const undoTeam = await act("direct-change-undo", { instance: name, id: idOf(4) });
check([8], "Undo of the moved folder: team/ is back with its files, people/ is gone", !undoTeam.error && read(join(folder, "team/notes.md")) === FILES["team/notes.md"] && read(join(folder, "team/index.md")) === FILES["team/index.md"] && read(join(folder, "team/verify.py")) === FILES["team/verify.py"] && !existsSync(join(folder, "people")), undoTeam.error ?? "");
const undoCafes = await act("direct-change-undo", { instance: name, id: idOf(3) });
check([8], "Undo of the moved file: nomad/cafes.md is back, places/cafes.md is gone", !undoCafes.error && read(join(folder, "nomad/cafes.md")) === FILES["nomad/cafes.md"] && !existsSync(join(folder, "places/cafes.md")), undoCafes.error ?? "");
const back = load(ledgerFile)!;
check([9], "The Undo of a move moves the facts back by code: nomad/cafes.md and team/notes.md have their facts again", JSON.stringify(factsOf(back, "nomad/cafes.md")) === JSON.stringify(factsOf(ledger, "nomad/cafes.md")) && JSON.stringify(factsOf(back, "team/notes.md")) === JSON.stringify(factsOf(ledger, "team/notes.md")) && !factsOf(back, "places/cafes.md").length);
for (const index of [5, 1, 0]) await act("direct-change-undo", { instance: name, id: idOf(index) });
check([8], "After the Undo of every change, the handbook is exactly as at the start: every file, every folder, the empty folder, and the hidden entry", sameManifest(manifest(folder), original), differences(manifest(folder), original).join(", ") || `${Object.keys(original).length} entries compared`);

// ---------- 6. the Handbook tab line and the planned calls ----------

// The Undo of the removes brought back four files whose facts went: the fact index does not know them now.
const behind = await act("direct-changes", { instance: name });
check([10], "The fact index is behind, and the Handbook tab line counts the 4 files of the direct changes that it does not know: house/a.md, house/b.md, house/c.md, crisis/norway.md", needsIndexUpdate(name) && behind.behind === 4, `${behind.behind}`);
const ledgerText = read(ledgerFile);
const cost = await indexCost(name);
check([10], "The dry run of the build plans the calls: the number on the button", cost.calls > 0, `${cost.calls} calls for ${cost.files} files`);
check([10, 13], "The dry run makes no model call and does not change the fact index", calls() === 0 && read(ledgerFile) === ledgerText);
const viaViewer = await act("index-cost", { instance: name });
check([10], "The viewer action index-cost gives the same count", viaViewer.calls === cost.calls);
// A fact index that knows every file: no line.
const known = load(ledgerFile)!;
for (const path of droppedFiles) known.files[path] = fileRecord(FILES[path]!);
save(ledgerFile, known);
check([10], "With a fact index that knows every file again, the line goes (0 files)", (await act("direct-changes", { instance: name })).behind === 0);

// ---------- 7. the lock is busy ----------

const lock = join(state, "lock");
writeFileSync(lock, JSON.stringify({ pid: 1, time: "2026-11-15T00:00:00.000Z" }));
const busyLedger = read(ledgerFile);
const started = Date.now();
const busyMove = await logged("move", { from: "nomad/van.md", to: "van.md" });
const busyRemove = await logged("remove", { path: "crisis" });
const took = Date.now() - started;
const busyRecords = records().slice(-2);
check([9], "With the lock of the handbook busy, the move and the remove still change the files at once and do not wait", !busyMove.error && !busyRemove.error && existsSync(join(folder, "van.md")) && !existsSync(join(folder, "crisis")) && took < 2000, `${busyMove.text} | ${busyRemove.text}`);
check([9], "The fact index did not change, and the records say skipped", read(ledgerFile) === busyLedger && busyRecords.every((item) => item.index === "skipped"), busyRecords.map((item) => item.index).join(", "));
renameSync(lock, `${lock}.released`);
const busyBehind = await act("direct-changes", { instance: name });
check([10], "The skipped move and remove are behind: the line counts the moved file one time and the removed file", busyBehind.behind === 2, `${busyBehind.behind}`);
for (const item of busyRecords.reverse()) await act("direct-change-undo", { instance: name, id: item.id });
check([8], "Their Undo puts the files back", sameManifest(manifest(folder), original), differences(manifest(folder), original).join(", "));

// ---------- 8. Accept while the switch is on ----------

// A proposal made by hand, as a capture leaves it: one new file, with the fact index of the handbook.
const capture = join(state, "traces", "s1", "capture-1"), addition = join(capture, "addition");
write(join(addition, "after", "accepted.md"), "# Accepted\n\n- A line from a proposal.\n");
cpSync(ledgerFile, join(addition, "facts.json"));
write(join(addition, "status.json"), JSON.stringify({ status: "proposed", changed: ["accepted.md"], before: { "accepted.md": null }, ledger: hash(read(ledgerFile)) }, null, 2));
const accepted = await act("addition-accept", { instance: name, dir: capture });
check([11], "Accept works while claude.ai has Change files on: the proposal is accepted and its file is written", json(agentFile).changeFiles === true && !accepted.error && read(join(folder, "accepted.md")).startsWith("# Accepted"), accepted.error ?? JSON.stringify(accepted).slice(0, 120));

// ---------- 8b. the Changes list ----------

const changeList = await act("handbook-changes", { instance: name });
const listRows: any[] = changeList.rows ?? [];
const acceptRow = listRows.find((row) => row.key === `capture:${realpathSync(capture)}` || row.key === `capture:${capture}`);
const directRows = listRows.filter((row) => row.who === "direct");
const allDirect = (await act("direct-changes", { instance: name })).changes ?? [];
check([14], "Changes lists the accepted capture first, as you accepted, with accepted.md +3, its session, and no direct change of it",
  !changeList.error && listRows[0]?.key === acceptRow?.key && acceptRow?.who === "you" && JSON.stringify(acceptRow?.files) === JSON.stringify([{ path: "accepted.md", added: 3, removed: 0 }])
  && acceptRow?.session?.dir === realpathSync(capture) && acceptRow?.change === undefined, changeList.error ?? JSON.stringify(acceptRow ?? listRows[0]).slice(0, 220));
check([14], "Changes lists every direct change with its agent and its record, newest first",
  directRows.length === allDirect.length && directRows.every((row) => row.agent === "claude.ai" && row.change?.id) && listRows.every((row, i) => i === 0 || listRows[i - 1].time >= row.time),
  `${directRows.length} of ${allDirect.length}`);
const vanRow = directRows.find((row) => row.change?.kind === "changed" && row.files[0]?.path === "nomad/van.md");
check([14], "A changed file of a direct change has its added and removed lines", !!vanRow && vanRow.files[0].added + vanRow.files[0].removed > 0, JSON.stringify(vanRow?.files));

// ---------- 9. the viewer ----------

const markup: Record<string, string> = {};
const viewChanges = (await act("direct-changes", { instance: name })).changes ?? [];
const sample = [
  { ...made[2], undone: undefined, blocked: undefined },
  { ...made[6], undone: made[6].time },
  { ...made[3], blocked: true, undone: undefined },
];
const now = new Date(made[0].time);
const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
let dayWords: string[] = [];
const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const ask = await vite.ssrLoadModule("/src/handbook-mode.tsx");
  const views = await vite.ssrLoadModule("/src/direct-changes.tsx");
  const card = await vite.ssrLoadModule("/src/agent-card.tsx");
  const none = () => {};
  markup.ask = renderToStaticMarkup(h(ask.AskForm, { text: "", busy: false, problem: null, onText: none, onAsk: none, onClose: none, onEdit: none }));
  const agents = [{ id: AGENT, label: "claude.ai", client: "Chat app, connector", sends: true, changeFiles: true }, { id: "laptop-agent", label: "laptop-agent", client: "Claude Code", sends: true, automatic: false, changeFiles: false }];
  markup.prompt = renderToStaticMarkup(h(views.EditPromptForm, { instance: name, prompt: PROMPT, agents }));
  markup.allOff = renderToStaticMarkup(h(views.EditPromptForm, { instance: name, prompt: PROMPT, agents: agents.map((agent) => ({ ...agent, changeFiles: false })) }));
  markup.noWriter = renderToStaticMarkup(h(views.EditPromptForm, { instance: name, prompt: PROMPT, agents: [] }));
  markup.askEdit = renderToStaticMarkup(h(ask.AskForm, { text: "", busy: false, problem: null, onText: none, onAsk: none, onClose: none, onEdit: none, editing: true, editPanel: h("p", null, "the panel") }));
  // The Changes list: the accepted capture of this run, and one made row of each other who.
  const traces = join(state, "traces");
  markup.acceptRow = renderToStaticMarkup(h(views.HandbookChangeList, { rows: acceptRow ? [acceptRow] : [], traces, busy: false, now, onOpen: none, onUndo: none }));
  const sampleRows = [
    { key: "capture:a", time: made[0].time, who: "automatic", agent: "laptop-agent", files: [{ path: "modules/mac-disk-space/machine.md", added: 10, removed: 2 }], session: { dir: join(traces, "s2", "capture-a"), title: "Recurring almost full warning" } },
    { key: "capture:b", time: made[0].time, who: "asked", files: [{ path: "modules/index.md", added: 1, removed: 0 }], session: { dir: join(traces, "s3", "capture-b"), title: "add this information" } },
    { key: `direct:${made[2].id}`, time: made[0].time, who: "direct", agent: "claude.ai", files: [{ path: "nomad/van.md", added: 2, removed: 1 }], change: { ...made[2], undone: undefined, blocked: undefined } },
  ];
  markup.whoRows = renderToStaticMarkup(h(views.HandbookChangeList, { rows: sampleRows, traces, busy: false, now, onOpen: none, onUndo: none }));
  markup.whoDirect = renderToStaticMarkup(h(views.HandbookChangeList, { rows: sampleRows, traces, busy: false, now, filter: "direct", onOpen: none, onUndo: none }));
  markup.noChange = renderToStaticMarkup(h(views.HandbookChangeList, { rows: [], traces, busy: false, onOpen: none, onUndo: none }));
  markup.rows = renderToStaticMarkup(h(views.ChangeList, { changes: sample, busy: false, now, onOpen: none, onUndo: none }));
  markup.all = renderToStaticMarkup(h(views.ChangeList, { changes: viewChanges, busy: false, now, onOpen: none, onUndo: none }));
  markup.empty = renderToStaticMarkup(h(views.ChangeList, { changes: [], busy: false, onOpen: none, onUndo: none }));
  markup.line = renderToStaticMarkup(h(views.BehindText, { files: 3, calls: 3, building: false, onUpdate: none }));
  markup.switchOff = renderToStaticMarkup(h(card.AllowGroup, { instance: name, block: { key: `agent:${AGENT}`, changeFiles: { on: false } }, changed: none }));
  markup.switchOn = renderToStaticMarkup(h(card.AllowGroup, { instance: name, block: { key: `agent:${AGENT}`, changeFiles: { on: true } }, changed: none }));
  dayWords = [views.dayLabel(now.toISOString(), now), views.dayLabel(yesterday.toISOString(), now), views.dayLabel("2026-11-01T12:00:00.000Z", now)];
} catch (error) { markup.error = `error: ${error instanceof Error ? error.message : String(error)}`; }
finally { await vite.close(); }
const plain = (html = "") => html.replace(/<[^>]+>/g, " ").replace(/&rarr;/g, "→").replace(/\s+/g, " ").trim();
const at = (time: string) => { const date = new Date(time); return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`; };
check([12], "The switch row under You allow: Change files directly off, The agent only reads the handbook. Its changes come as proposals.", plain(markup.switchOff) === "You allow Change files directly off The agent only reads the handbook. Its changes come as proposals." && /aria-checked="false"/.test(markup.switchOff ?? "") && !/Write|✎/.test(markup.switchOff ?? ""), markup.error ?? plain(markup.switchOff));
check([12, 14], "The switch row on: it says where the Undo is now, Handbook, Changes", plain(markup.switchOn) === "You allow Change files directly on The agent writes handbook files at once, with no proposal. Each change has an Undo in Handbook, Changes." && /aria-checked="true"/.test(markup.switchOn ?? ""), plain(markup.switchOn));
const askText = plain(markup.ask);
check([12, 14], "The Change dialog: the text, then the link Edit with an agent, then Cancel and Ask. No link Direct changes", askText === "Change the handbook Edit with an agent Cancel Ask", askText);
check([12], "Edit with an agent opens inside the Change dialog, under its buttons", plain(markup.askEdit) === "Change the handbook Edit with an agent Cancel Ask the panel" && /aria-expanded="true"[^>]*data-edit-start|data-edit-start[^>]*aria-expanded="true"/.test(markup.askEdit ?? ""), plain(markup.askEdit));
check([14], "The Changes row of the accepted capture: the time, you accepted, the file with +3, the link to its session, and no Undo",
  plain(markup.acceptRow) === `Today ${at(acceptRow?.time ?? made[0].time)} you accepted accepted.md +3 ${acceptRow?.session?.title}` && !(markup.acceptRow ?? "").includes("data-change-undo") && (markup.acceptRow ?? "").includes("data-change-session"), plain(markup.acceptRow));
check([14], "The who of each row: gcontext, automatic; you asked; claude.ai, direct with its Undo. Only the direct row has an Undo",
  plain(markup.whoRows) === `Today HH gcontext, automatic modules/mac-disk-space/machine.md +10 -2 Recurring almost full warning HH you asked modules/index.md +1 add this information HH claude.ai, direct nomad/van.md +2 -1 Undo`.replaceAll("HH", at(made[0].time))
  && ((markup.whoRows ?? "").match(/data-change-undo/g) ?? []).length === 1, plain(markup.whoRows));
check([14], "The filter Direct shows only the direct row", plain(markup.whoDirect) === `Today ${at(made[0].time)} claude.ai, direct nomad/van.md +2 -1 Undo`, plain(markup.whoDirect));
check([14], "No change yet: one line", plain(markup.noChange) === "No change yet. An accepted proposal or a direct change of an agent shows here.", plain(markup.noChange));
check([12], "Edit with an agent: the agents that reach the door, each with its switch; with one on, the line that names it, the prompt, and Copy",
  plain(markup.prompt) === plain(`These agents can change the files. Turn one on, then paste the prompt into it. claude.ai Chat app, connector Change files directly laptop-agent Claude Code Change files directly Paste it into a conversation of claude.ai. ${PROMPT} Copy`)
  && (markup.prompt?.match(/role="switch"/g) ?? []).length === 2 && /aria-label="Change files directly for laptop-agent"/.test(markup.prompt ?? ""), plain(markup.prompt).slice(0, 200));
check([12], "With every switch off, no prompt shows", plain(markup.allOff) === "These agents can change the files. Turn one on, then paste the prompt into it. claude.ai Chat app, connector Change files directly laptop-agent Claude Code Change files directly" && !(markup.allOff ?? "").includes("data-edit-prompt-text"), plain(markup.allOff));
check([12], "With no agent that reaches the door, one line says so", plain(markup.noWriter) === "No agent reaches the gcontext tools of this handbook. Add an agent that reads it on the Agents tab.", plain(markup.noWriter));
const rowsText = plain(markup.rows);
check([12], "The history rows: the day, the time, the kind, the path with the agent under it, Undo; an undone row says when; a row that a newer change touched says so",
  rowsText === `Today ${at(made[2].time)} Changed nomad/van.md claude.ai Undo ${at(made[6].time)} Removed house/ (3 files) claude.ai, undone at ${at(made[6].time)} ${at(made[3].time)} Moved nomad/cafes.md → places/cafes.md Changed again later. Undo the newer change first. Undo`
  && /class="change removed undone"/.test(markup.rows ?? "") && /disabled=""[^>]*data-change-undo|data-change-undo[^>]*disabled=""/.test(markup.rows ?? ""), rowsText);
check([12], "The whole history renders every record, all undone now, with no Undo button", (markup.all ?? "").split('class="change ').length - 1 === viewChanges.length && !(markup.all ?? "").includes("data-change-undo"), `${viewChanges.length} records`);
check([12], "The days: Today, Yesterday, then the date", JSON.stringify(dayWords) === JSON.stringify(["Today", "Yesterday", "1 November 2026"]), dayWords.join(", "));
check([12], "The empty history: No direct change yet.", plain(markup.empty) === "No direct change yet.");
check([12], "The Handbook tab line: N files changed directly. Moves and removals are already in the fact index. Update the fact index: N calls", plain(markup.line) === "3 files changed directly. Moves and removals are already in the fact index. Update the fact index: 3 calls", plain(markup.line));

// ---------- 10. the proof stays in its folder ----------

check([13], "No model call in the whole run, and no claude -p call", calls() === 0 && !existsSync(claudeCalls));
check([13], "The handbook and the state folder are under the temporary folder", folder.startsWith(`${run}/`) && state.startsWith(`${run}/`) && realpathSync(process.env.GCONTEXT_DATA_DIR!) === data);
server.close();

// ---------- the artifact ----------

const notCovered = Array.from({ length: 14 }, (_, index) => index + 1).filter((way) => !covered.has(way));
const artifact = `# Direct changes proof

Run by \`npm run e2e:edit\`. One test handbook with an up-to-date fact index in a temporary data folder, and two agents:
claude.ai (a connector that reads and sends) and a script that only sends. The MCP door runs on a local server on
127.0.0.1; the viewer actions run in the proof process. No model call: the stub runner has no answer, and a fake claude
command records any call.

Result: ${failed ? `${failed} checks failed` : "all checks pass"}. Ways checked: ${[...covered].sort((a, b) => a - b).join(", ")}.${notCovered.length ? ` Not checked: ${notCovered.join(", ")}.` : ""}

## Checks

${lines.join("\n").replaceAll(run, "<run>").replace(/\d\d:\d\d/g, "HH:MM")}

## The handbook at the start

${Object.keys(original).sort().map((path) => `- ${path}`).join("\n")}

## The records of the seven changes

${EXPECTED.map((row) => `- ${row.kind}: ${"from" in row ? `${row.from} -> ${row.to}` : row.path}${row.files ? ` (${row.files.length} files)` : ""}`).join("\n")}

## The fact index

- Moved and removed by code with the lock free: ${made.slice(3).map((item) => item.index).join(", ")}. The facts dropped: ${droppedCount}.
- With the lock busy: ${busyRecords.map((item) => item.index).join(", ")}.
- After the Undo of every change: ${behind.behind} files behind, and the dry run plans ${cost.calls} calls: "Update the fact index: ${cost.calls} calls".

## The door calls

\`\`\`
${transcript.join("\n").replaceAll(run, "<run>")}
\`\`\`
`;
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/edit-mode.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/edit-mode.md`);
process.exit(failed ? 1 : 0);
