// A local look at the viewer with sample data (the viewer review, batch D). Not a proof: it seeds a temporary data folder
// and starts the viewer on it, for a person to look.
//
//   npx tsx tests/e2e/viewer-look.ts      then open http://127.0.0.1:4320
//
// Two handbooks in a new temporary folder (the path is printed):
//   tides  a manual capture that you accepted, an automatic capture that gcontext accepted, a direct change of the
//          agent claude-app, a proposal to review, and a session that is still open (with a Claude Code command line).
//   calm   a new Empty handbook with nothing to do.
// The captures run with the stub runner and its fixed answers: no model call. The viewer runs with the stub runner too,
// so a click on Capture in the look makes no model call either. Nothing is written in ~/.gcontext, ~/gcontext-handbooks,
// or a project folder.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-look-")));
const data = join(run, "data"), books = join(run, "handbooks"), replies = join(run, "replies");
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
const env = {
  GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: books, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: join(run, "model-calls.txt"),
  UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
};
Object.assign(process.env, env);
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

const { createHandbook } = await import("../../viewer/server/create.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { writePackage } = await import("../../src/readers/package/write.js");
const { instancePaths } = await import("../../src/gateway/state/paths.js");
const { readSetup } = await import("../../src/gateway/state/handbook.js");
const { recordChange } = await import("../../src/gateway/edit/changes.js");
const act = async <T>(action: string, body: object): Promise<T> => workspaceAction(action, body) as Promise<T>;

// The two handbooks, as New handbook makes them.
createHandbook({ name: "tides", purpose: "keep what a later session needs to build the tides app", start: "coding", clients: ["curl", "connector"] });
createHandbook({ name: "calm", purpose: "a later session finds what the garden needs each season", start: "empty", clients: ["curl"] });
// Sessions after: a day ago, so the sample sessions of the last hours show.
for (const name of ["tides", "calm"]) {
  const file = join(instancePaths(name).root, "settings.json");
  write(file, `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), since: new Date(Date.now() - 86_400_000).toISOString() }, null, 2)}\n`);
}
const agent = (name: string, file: object) => write(join(instancePaths(name).root, "agents", `${(file as { id: string }).id}.json`), `${JSON.stringify(file, null, 2)}\n`);
agent("tides", { schema: 2, id: "notes", label: "notes-script", client: "curl", does: "send" });
agent("tides", { schema: 2, id: "claude-app", label: "Claude app", client: "connector", does: "both", changeFiles: true });

// The fixed answers of the stub runner, set before each capture: one piece with a quote of its session, and one line
// added to a guide.
cpSync(join(repo, "tests/e2e/stub"), replies, { recursive: true });
const answers = (quote: string, piece: string, file: string, line: string) => {
  write(join(replies, "extract.txt"), JSON.stringify({ pieces: [{ id: "piece", text: piece, type: "technical-decision", line: "technical-decision", from: [quote] }], discards: [] }));
  write(join(replies, "group.txt"), JSON.stringify({ operations: [{ op: "add", file, text: line, pieces: ["piece"] }], pieces: { piece } }));
};

// A session of the agent notes-script. open: it still gets sends.
const minutes = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
let count = 0;
async function session(title: string, parts: string[], options: { ago: number; open?: boolean }) {
  const session = `look-${++count}`;
  await writePackage(instancePaths("tides").text, { schema: 1, handbook: "tides", session, agent: { name: "notes-script" }, sentAt: minutes(options.ago), startedAt: minutes(options.ago + 20), title,
    ended: !options.open, quietMinutes: options.open ? 600 : 30, parts: parts.map((text, i) => ({ text, origin: "text", at: minutes(options.ago + 20 - i * 5) })) });
  return session;
}
async function capture(id: string): Promise<string> {
  const row = (await act<Array<{ name: string; input: string; path: string }>>("records", { instance: "tides" })).find((item) => item.name === id)!;
  const view = await act<{ revision: string }>("preview", { instance: "tides", input: row.input, path: row.path });
  const reply = await act<{ dir?: string; error?: string }>("capture", { instance: "tides", input: row.input, path: row.path, revision: view.revision, confirmed: true });
  if (!reply.dir || reply.error) throw new Error(`The capture of ${id} failed: ${reply.error ?? "no folder"}`);
  return reply.dir;
}

// 1. A capture that you accepted.
const cacheQuote = "We keep the tide cache for 6 hours, because the starter plan allows 500 requests a day.";
const first = await session("Tide cache for the starter plan", ["How long do we keep the tides of a harbor?", cacheQuote], { ago: 300 });
answers(cacheQuote, "The server keeps the tides of each harbor in a cache for 6 hours: the starter plan allows 500 requests a day.", "architecture/index.md", "- The server keeps the tides of each harbor in a cache for 6 hours (the starter plan allows 500 requests a day).");
await act("addition-accept", { instance: "tides", dir: await capture(first) });

// 2. A capture that gcontext accepted by itself: the mark of an automatic capture, then its Accept.
const europeQuote = "We launch in Europe first, because most people on the waitlist sail there.";
const second = await session("Launch region", ["Where do we launch first?", europeQuote], { ago: 120 });
answers(europeQuote, "Tides launches in Europe first, because most people on the waitlist sail there.", "product/index.md", "- Tides launches in Europe first: most people on the waitlist sail there.");
const auto = await capture(second);
write(join(auto, "automatic.json"), `${JSON.stringify({ reason: "ended", agent: "notes", mark: "look", at: new Date().toISOString() })}\n`);
await act("addition-accept", { instance: "tides", dir: auto });

// 3. A direct change of the agent Claude app.
const handbook = readSetup("tides").handbook;
await recordChange("tides", "claude-app", { kind: "changed", path: "connections/index.md" }, () =>
  writeFileSync(join(handbook, "connections/index.md"), `${readFileSync(join(handbook, "connections/index.md"), "utf8").trimEnd()}\n- Harborline gives the tide predictions. The key is in the env value HARBORLINE_API_KEY.\n`));

// 4. A proposal to review.
const unitsQuote = "Show the heights in meters by default, and in feet for the United States.";
const third = await session("Height units", ["Which units do we show?", unitsQuote], { ago: 40 });
answers(unitsQuote, "The app shows the heights in meters, and in feet for the United States.", "product/index.md", "- The app shows heights in meters, and in feet for the United States.");
await capture(third);

// 5. A session that is still open, with a Claude Code command line in it.
await session("Harbor list for Portugal", [
  "<local-command-caveat>The command below was run directly in Claude Code, not sent to you as a request.</local-command-caveat>\n<command-name>/effort</command-name>\n<local-command-stdout>Set effort level to high</local-command-stdout>",
  "Add the harbors of Portugal to the list.", "I add Lisbon, Porto, and Faro.",
], { ago: 2, open: true });

console.log(`\nSample data in ${run}\n  tides: 1 accepted by you, 1 accepted by gcontext, 1 direct change, 1 to review, 1 open session\n  calm: nothing to do\nThe viewer starts at http://127.0.0.1:4320 (Ctrl+C stops it). No model call: the stub runner answers.\n`);
// --seed: only the sample data, no viewer (to check the seed).
if (process.argv.includes("--seed")) process.exit(0);
const viewer = spawn("npm", ["run", "viewer"], { cwd: repo, env: { ...process.env, ...env }, stdio: "inherit" });
viewer.on("exit", (code) => process.exit(code ?? 0));
