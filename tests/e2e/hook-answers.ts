import { exitTempRun, makeTempRun, markFailed } from "./tmp-run.mjs";
// The answers of the addresses of a Claude Code agent of gcontext connect, as the live projects gtasks and gymsite call
// them every day ("a hook call with the old body of gtasks gives the
// same answer as before the move"). The calls are the curl lines that gcontext connect writes into
// .claude/settings.local.json: each hook posts the hook input of Claude Code as its body, the status line posts it to
// ?status, and the Stop hook posts the record as a form. The agent file has the old form (schema 1), as on gtasks.
//
//   tsx tests/e2e/hook-answers.ts <code root> <answers file>
//
// <code root> is a checkout of gcontext: its src/gateway/server/routes.ts answers the calls, in this process, on a free
// port of 127.0.0.1, with a temporary data folder. The answers file gets every answer, with the temporary folder as
// <run>. tests/e2e/answers/hook-answers-before.json is the run on the code before phase 3 (main at a27bf93c, with phases
// 1 and 2 not in it); the check 26 of tests/e2e/connection.ts runs this file on the code of today, and compares. No model
// call, no write outside the temporary folder.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [root, out] = process.argv.slice(2);
if (!root || !out) { console.error("Usage: tsx tests/e2e/hook-answers.ts <code root> <answers file>"); process.exit(2); }
const run = makeTempRun("gcontext-hook-answers-");
const data = join(run, "data"), home = join(run, "home");
process.env.GCONTEXT_DATA_DIR = data;
process.env.HOME = home;
process.env.CLAUDE_CONFIG_DIR = join(run, "claude");
process.env.GCONTEXT_MODEL_PROVIDER = "stub";
process.env.GCONTEXT_STUB = join(run, "no-answers");
delete process.env.GCONTEXT_CLIENTS_DIR;

const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const name = "gtasks", agent = "macbook", project = "/Users/me/Documents/projects/gtasks";
const S1 = "11111111-aaaa-4aaa-8aaa-111111111111";
const handbook = join(run, "handbooks/gtasks");
write(join(handbook, "index.md"), "# gtasks\n\nThe gtask command keeps tasks in one JSON file.\n\n- [cli.md](cli.md): the commands.\n");
write(join(handbook, "cli.md"), "# The commands\n\ngtask add, gtask list, gtask done.\n");
write(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project } }, null, 2));
write(join(data, name, "rules.md"), "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: A decision, with its reason.\n");
write(join(data, name, "agents", `${agent}.json`), `${JSON.stringify({ schema: 1, id: agent, label: "MacBook", reader: { name: "claude-code", project, records: join(data, name, "records") }, load: "index-at-start", add: "whole-session" }, null, 2)}\n`);

const { serverRoute } = await import(pathToFileURL(resolve(root, "src/gateway/server/routes.ts")).href) as { serverRoute: (req: IncomingMessage, res: ServerResponse) => Promise<boolean> };
const server = createServer((req, res) => { void serverRoute(req, res).then((done) => { if (!done) { res.statusCode = 404; res.end("not a route"); } }); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", () => done()));
const port = (server.address() as { port: number }).port;

type Answer = { call: string; status: number; type: string; body: string };
const answers: Answer[] = [];
const plain = (text: string) => text.replaceAll(run, "<run>").replaceAll(`127.0.0.1:${port}`, "127.0.0.1:<port>");
function call(label: string, method: string, path: string, body: string | Buffer, headers: Record<string, string> = {}): Promise<void> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, agent: false, headers: { "content-length": String(Buffer.byteLength(body)), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (part) => chunks.push(part));
      res.on("end", () => { answers.push({ call: label, status: res.statusCode ?? 0, type: String(res.headers["content-type"] ?? ""), body: plain(Buffer.concat(chunks).toString("utf8")) }); done(); });
    });
    req.on("error", fail);
    req.end(body);
  });
}
// The hook input of Claude Code, as curl --data-binary @- posts it.
const input = (event: string, extra: object = {}) => JSON.stringify({ session_id: S1, transcript_path: join(project, `${S1}.jsonl`), cwd: project, permission_mode: "default", hook_event_name: event, ...extra });
const hook = `/hooks/${name}/${agent}`;
const json = { "content-type": "application/x-www-form-urlencoded" };

await call("SessionStart", "POST", hook, input("SessionStart", { source: "startup" }), json);
await call("UserPromptSubmit", "POST", hook, input("UserPromptSubmit", { prompt: "Add a due date to gtask list." }), json);
await call("PostToolUse read", "POST", hook, input("PostToolUse", { tool_name: "mcp__gcontext__read", tool_input: { path: "cli.md" },
  tool_response: [{ type: "text", text: "cli.md: lines 1-3 of 3\n\n# The commands\n\ngtask add, gtask list, gtask done." }] }), json);
await call("status after the read", "POST", `${hook}?status`, input("Status"), json);
await call("status", "POST", `${hook}?status`, input("Status"), json);
await call("PreCompact", "POST", hook, input("PreCompact", { trigger: "auto" }), json);
await call("SessionStart compact", "POST", hook, input("SessionStart", { source: "compact" }), json);
await call("not JSON", "POST", hook, "not json", json);
await call("GET", "GET", hook, "", {});
await call("unknown agent", "POST", `/hooks/${name}/ghost`, input("SessionStart", { source: "startup" }), json);
await call("unknown handbook", "POST", `/hooks/nobody/${agent}`, input("SessionStart", { source: "startup" }), json);
// The Stop hook: the input and the record as a form, as curl --form-string input=... -F record=@<path> sends them.
const record = `${JSON.stringify({ uuid: "m1", sessionId: S1, type: "user", cwd: project, timestamp: "2026-11-11T12:40:00.000Z", message: { role: "user", content: "Add a due date." } })}\n`;
const form = new FormData();
form.set("input", input("Stop"));
form.set("record", new Blob([record]), `${S1}.jsonl`);
const encoded = new Response(form);
await call("Stop record", "POST", `/records/${name}/${agent}`, Buffer.from(await encoded.arrayBuffer()), { "content-type": encoded.headers.get("content-type")! });
const kept = readFileSync(join(data, name, "records/projects", project.replace(/[^a-zA-Z0-9]/g, "-"), `${S1}.jsonl`), "utf8");
if (kept !== record) markFailed();
answers.push({ call: "the record on the server", status: 0, type: "", body: kept === record ? "the same bytes as the record" : `other bytes: ${kept.slice(0, 200)}` });

server.close();
write(out, `${JSON.stringify(answers, null, 2)}\n`);
console.log(`${answers.length} answers in ${out}. Run files: ${run}`);
// The seen log keeps a timer; the process ends here.
await exitTempRun(0);
