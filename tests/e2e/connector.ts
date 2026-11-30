import { makeTempRun } from "./tmp-run.mjs";
// The proof of phase A and phase B of the client "Chat app, connector": the public listener of gcontext
// serve, the declared fields public and doorSend, the tool report of the door, the client "Chat app, connector", and
// the login of the public listener (OAuth for the chat app, with an OpenID Connect provider).
//
// The ways phase A can fail, written before the code. Each one is a check below.
//  1. A viewer address, /agents, /text, /records, /packages, /workspace, /fs, or a client prefix (/chat, /hooks)
//     answers on the public port, or answers with another body than the 404 of an unknown address.
//  2. A public listener opens with no GCONTEXT_PUBLIC_PORT, or with GCONTEXT_PUBLIC_PORT and no
//     GCONTEXT_PUBLIC_NO_LOGIN=1.
//  3. An unknown handbook, an unknown agent, an agent of a client with no public (Claude Code, curl, chat-copy), an
//     agent name that breaks the name rules, or a GET to such an address answers differently from any other unknown
//     address: another status, another body, or another content type. The port then shows which names exist.
//  4. The door of an agent of the connector does not answer on the public port, or GET there gets something else than
//     405.
//  5. tools/list of the connector door lacks list, read, search, or report; or report has no text input, or says it only
//     reads (readOnlyHint true); or its description lacks the purpose and the keep and drop lines of rules.md.
//  6. An agent of the connector that only reads gets report.
//  7. The Claude Code door (on the tailnet listener, and the door by project) or a curl door gets report.
//  8. A handbook with evidence in settings.json gets report.
//  9. report makes no session, makes it in another handbook, makes it under another agent, or keeps another text or
//     title than the call.
// 10. report with test true writes a session, or does not count a send in the log of what the server saw.
// 11. Two report calls with the same id make two sessions; the same text answers anything but unchanged; another text
//     with the same id replaces the first.
// 12. report takes a text over the size limit of POST /text, or an empty text, and writes it.
// 13. A report call counts as a read in the log of the server, or not as a send.
// 14. The tailnet listener starts to ask for a token, or loses an address: the door with no agent, the register, the
//     text send, the viewer page.
// 15. The Connection tab has no public address for the card, or shows a wrong one; the agent block of the connector
//     does not fill <public>, <name>, and <agent> in its steps; or with no GCONTEXT_PUBLIC_ADDRESS the view does not
//     say that the server has no public address.
// 16. The page cannot add an agent of the connector by name (agent-add), or the client file of the connector is left
//     out of the catalogue.
// 17. The module of the public listener imports the routes of the tailnet listener (routes.ts) or the routes of the
//     clients (client-routes.ts, clients/index.ts), directly or through a module that it imports.
// 18. The proof writes outside its temporary data folder, or makes a model call.
//
// The ways phase B (the login, part 2 of the plan) can fail, written before its code. Each one is a check below. The
// numbers in brackets are the failure cases of part 6 of the plan.
// 19. The login mode does not open with its four values, opens with one of them missing, or still opens the door with
//     no token when GCONTEXT_PUBLIC_NO_LOGIN=1 is set too; the start line does not say that GCONTEXT_PUBLIC_NO_LOGIN is
//     ignored. The login addresses answer on a listener with no login.
// 20. The door answers with no token, a wrong token, an old (expired) token, or a token in the query, with anything but
//     401 and WWW-Authenticate: Bearer resource_metadata="<public>/.well-known/oauth-protected-resource/mcp/<name>/<agent>". [3]
// 21. An unknown handbook, an unknown agent, an agent of a client with no public, or a bad name answers differently from
//     the 401 of no token: another status, body, or header than the one of its own path; also with a valid token. [4]
// 22. The metadata of a door has a resource that is not its exact address, or names another server; the metadata of
//     the server lacks the endpoints, S256, the two grant types, or the client auth "none". [5]
// 23. The register takes a redirect outside the allow list; the authorize goes on for such a redirect, for a client ID
//     that gcontext did not sign, with no PKCE S256, with no state, or with a resource that is not a door of this
//     server. [6]
// 24. An email that is not allowed, an email that is not verified, an id_token with a wrong signature, another
//     audience, or another nonce, an unknown state, or a state used two times gets a code. [7]
// 25. A wrong PKCE verifier, a code used two times, a code older than 60 seconds, a code with another redirect, or a
//     code of another client gets a token. [8]
// 26. A token of handbook A opens handbook B, or another agent of A; a refresh token gives a token for another door. [9]
// 27. The flow of a chat app does not work end to end: 401, metadata, register, authorize, sign-in, callback, token,
//     tools/list and read and report with the token, refresh, refresh again. An allowed email in other capitals fails.
// 28. A used refresh token works again after the grace of 10 seconds, a refresh in the grace fails, or a dead refresh
//     token answers anything but 400 invalid_grant. [14]
// 29. After Remove agent, the token or the refresh token of its door still works. [15]
// 30. The tokens are lost after a restart of the server. [16]
// 31. A token, a code, the client secret, an Authorization header, or the query of /oauth/callback shows in the output
//     of the server, or a token or a code is kept as it is in the store files. [17]
//
// The real CLI starts gcontext serve on free ports of 127.0.0.1 with one temporary data folder: first with
// GCONTEXT_PUBLIC_NO_LOGIN=1 and no GCONTEXT_PUBLIC_PORT or GCONTEXT_PUBLIC_ADDRESS, then with GCONTEXT_PUBLIC_PORT and
// no GCONTEXT_PUBLIC_NO_LOGIN, then with all three, for the checks of phase A. Then the login: once with one login value
// missing, then with every login value and a stub OpenID Connect issuer that the proof runs on a local port (discovery,
// authorize, token with an id_token signed by RS256, and its keys), and once more after a restart. The calls are plain
// HTTP requests: the OAuth calls and the JSON-RPC of an MCP client, as a connector of claude.ai sends them, and the
// redirects of the browser by hand. No model call.
//
//   npm run e2e:connector   writes tests/e2e/artifacts/connector.md. Exit 0 only when every check passes.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { createHash, generateKeyPairSync, randomBytes, sign as rsaSign } from "node:crypto";
import { createServer as httpServer, request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { createServer as netServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as viteServer } from "vite";
import { readClients } from "../../src/gateway/agents/clients.js";

const repo = resolve(".");
const run = makeTempRun("gcontext-connector-");
const data = join(run, "data"), home = join(run, "home"), tmp = join(run, "tmp"), bin = join(run, "bin");
const log: object[] = [];
const PUBLIC_ADDRESS = "https://casa.example.org";

const write = (path: string, text: string | Buffer) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const tree = (folder: string, prefix = ""): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? [`${prefix}${entry.name}/`, ...tree(join(folder, entry.name), `${prefix}${entry.name}/`)] : [`${prefix}${entry.name}`]).sort();
const texts = (handbook: string) => tree(join(data, handbook, "text")).filter(file => file.endsWith(".json"));

for (const folder of [data, home, tmp, bin]) mkdirSync(folder, { recursive: true });
const realData = join(homedir(), ".gcontext");
const realStamp = () => existsSync(realData) ? `${statSync(realData).mtimeMs} ${readdirSync(realData).sort().join(",")}` : "absent";
const realBefore = realStamp();

// notes: a package handbook with rules. other: a second handbook with a connector agent. strict: a handbook with evidence.
const rules = "# Rules of the handbook\n\nPurpose: keep what the team learns about its customers.\n\n## Keep\n\n- decision: A decision, with its reason.\n- customer-fact: A fact about a customer need.\n\n## Drop\n\n- small-talk: Greetings and small talk.\n";
for (const handbook of ["notes", "other", "strict"]) {
  write(join(run, "handbooks", handbook, "index.md"), `# ${handbook}\n\nThe guide of the handbook ${handbook}.\n`);
  write(join(data, handbook, "settings.json"), JSON.stringify({ handbook: join(run, "handbooks", handbook), reader: { name: "package" },
    ...(handbook === "strict" && { evidence: { decision: ["user"] } }) }, null, 2));
  write(join(data, handbook, "rules.md"), rules);
}
write(join(run, "handbooks/notes/customers/acme.md"), "# Acme\n\nAcme needs an export to CSV every Monday.\n");

// A fake claude command: it records each call. The proof must never call it.
const claudeCalls = join(run, "claude-calls.jsonl");
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });

const clean: NodeJS.ProcessEnv = {};
for (const [k, v] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$|TMPDIR$|NO_COLOR$)/.test(k)) clean[k] = v;
const baseEnv: NodeJS.ProcessEnv = { ...clean, HOME: home, TMPDIR: tmp, GCONTEXT_DATA_DIR: data, NO_COLOR: "1", PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`,
  GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "no-replies") };

function cli(...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd: run, env: baseEnv, encoding: "utf8", timeout: 120000 });
  log.push({ command: ["gcontext", ...args], code: result.status, stdout: result.stdout, stderr: result.stderr });
  return { code: result.status, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

type Reply = { status: number; body: string; json: any; type: string; headers: IncomingHttpHeaders };
function http(port: number, method: string, path: string, body?: string, headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, headers: { ...(body !== undefined && { "content-length": String(Buffer.byteLength(body)) }), ...headers } }, res => {
      const chunks: Buffer[] = [];
      res.on("data", part => chunks.push(part));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let value: any = null;
        try { value = JSON.parse(text); } catch { value = null; }
        log.push({ port, request: `${method} ${path}`, body: body?.slice(0, 300), status: res.statusCode, answer: text.slice(0, 600) });
        done({ status: res.statusCode ?? 0, body: text, json: value, type: String(res.headers["content-type"] ?? ""), headers: res.headers });
      });
    });
    req.on("error", fail);
    req.setTimeout(60000, () => req.destroy(new Error(`${method} ${path} timed out`)));
    req.end(body);
  });
}
const MCP_HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
let rpcId = 0;
const rpc = (port: number, path: string, method: string, params: object, headers: Record<string, string> = {}) =>
  http(port, "POST", path, JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }), { ...MCP_HEADERS, ...headers });
const toolsOf = async (port: number, path: string, headers: Record<string, string> = {}) => {
  const reply = await rpc(port, path, "tools/list", {}, headers);
  if (reply.status !== 200 || !Array.isArray(reply.json?.result?.tools)) throw new Error(`tools/list of ${path}: ${reply.status} ${reply.body.slice(0, 300)}`);
  return reply.json.result.tools as Array<{ name: string; description: string; inputSchema: any; annotations?: any }>;
};
const names = (tools: Array<{ name: string }>) => tools.map(tool => tool.name).sort();
const call = async (port: number, path: string, name: string, args: object, headers: Record<string, string> = {}) => {
  const reply = await rpc(port, path, "tools/call", { name, arguments: args }, headers);
  if (reply.status !== 200 || !reply.json?.result) throw new Error(`tools/call ${name} of ${path}: ${reply.status} ${reply.body.slice(0, 300)}`);
  return { text: String(reply.json.result.content?.[0]?.text ?? ""), error: reply.json.result.isError === true };
};
const register = (port: number, handbook: string, body: object) => http(port, "POST", `/agents/${handbook}`, JSON.stringify(body), { "content-type": "application/json" });
const workspace = async (port: number, action: string, body: object): Promise<any> => {
  const reply = await http(port, "POST", `/workspace/${action}`, JSON.stringify(body), { "content-type": "application/json" });
  return reply.json;
};
const blockOf = (view: any, agent: string) => view.blocks.find((block: any) => block.key === `agent:${agent}`);
const seenCount = async (port: number, handbook: string, agent: string, kind: string): Promise<number> =>
  blockOf(await workspace(port, "connection", { instance: handbook }), agent)?.calls.find((item: any) => item.kind === kind)?.seen?.count ?? 0;

const freePort = () => new Promise<number>(done => { const server = netServer(); server.listen(0, "127.0.0.1", () => { const free = (server.address() as { port: number }).port; server.close(() => done(free)); }); });
const children = new Set<ChildProcess>();
process.on("exit", () => { for (const child of children) child.kill("SIGKILL"); });

type Serve = { child: ChildProcess; port: number; output: () => string };
async function startServe(env: NodeJS.ProcessEnv): Promise<Serve> {
  const port = await freePort();
  const child = spawn(process.execPath, [join(repo, "bin/gcontext.js"), "serve", "--port", String(port)], { cwd: run, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", part => { output += part; });
  child.stderr!.on("data", part => { output += part; });
  children.add(child);
  for (let i = 0; i < 1200; i++) {
    if (child.exitCode !== null) throw new Error(`gcontext serve ended with code ${child.exitCode}: ${output.slice(0, 600)}`);
    try { if ((await http(port, "GET", "/")).status === 200) return { child, port, output: () => output }; } catch { await sleep(100); }
  }
  throw new Error(`gcontext serve did not answer: ${output.slice(0, 600)}`);
}
async function stopServe(serve: Serve | undefined) {
  if (!serve || serve.child.exitCode !== null) return;
  const ended = new Promise(done => serve.child.once("exit", done));
  serve.child.kill("SIGTERM");
  await Promise.race([ended, sleep(10000)]);
}
// The TCP ports that a process and its children listen on, from lsof.
function listening(pid: number): number[] {
  const kids = spawnSync("pgrep", ["-P", String(pid)], { encoding: "utf8" }).stdout.split("\n").filter(Boolean);
  const out = spawnSync("lsof", ["-nP", "-a", "-iTCP", "-sTCP:LISTEN", "-p", [String(pid), ...kids].join(",")], { encoding: "utf8" }).stdout;
  return [...new Set([...out.matchAll(/:(\d+) \(LISTEN\)/g)].map(match => Number(match[1])))].sort((a, b) => a - b);
}
// true: something answers on the port.
const answers = (port: number) => new Promise<boolean>(done => {
  const req = httpRequest({ host: "127.0.0.1", port, path: "/", method: "GET" }, res => { res.resume(); done(true); });
  req.on("error", () => done(false));
  req.end();
});

type Result = { ok: boolean; notes: string[]; error?: string };
const TITLES: Record<number, string> = {
  1: "The public port answers the same 404 for the viewer, /agents, /text, /records, /packages, /workspace, /fs, the client prefixes, and the door with no agent (way 1)",
  2: "No public listener with GCONTEXT_PUBLIC_NO_LOGIN=1 and no GCONTEXT_PUBLIC_PORT, or with GCONTEXT_PUBLIC_PORT and no GCONTEXT_PUBLIC_NO_LOGIN (way 2)",
  3: "An unknown handbook, an unknown agent, an agent of Claude Code, curl, or chat-copy, a bad agent name, and a GET to them: the same 404 as any unknown address (way 3)",
  4: "The door of a connector agent answers on the public port: it reads a file, and GET gets 405 (way 4)",
  5: "tools/list of the connector door: list, read, search, report, and the four write tools of direct changes; report takes text, is not read only, and its description has the purpose, the keep lines, and the drop lines (way 5)",
  6: "A connector agent that only reads has no report (way 6)",
  7: "The Claude Code door, the door by project, the curl door, and the chat-copy door have no report (way 7)",
  8: "A handbook with evidence has no report (way 8)",
  9: "report makes one session in Sessions of its handbook, under its agent, with its text and title (way 9)",
  10: "report with test true writes nothing and counts a send (way 10)",
  11: "The same id: the same text answers unchanged; another text is refused; one session (way 11)",
  12: "A text over 200,000 characters, an empty text, and a title of two lines: refused, nothing written (way 12)",
  13: "A report counts as a send, not a read; list, read, and search count as reads (way 13)",
  14: "The tailnet listener answers as before with no token: the page, the register, the door with and with no agent, the text send (way 14)",
  15: "The Connection view fills <public>, <name>, and <agent> in the steps of the connector block, and with no public address the page says so (way 15)",
  16: "The connector is in the catalogue, and the page adds its agent by name (way 16)",
  17: "The module of the public listener does not reach routes.ts, client-routes.ts, or clients/index.ts (way 17)",
  18: "The proof stays in its temporary folder and makes no model call (way 18)",
  19: "The login mode: it opens with its four values and ignores GCONTEXT_PUBLIC_NO_LOGIN, stays closed with one value missing, and its addresses get 404 with no login (way 19)",
  20: "The door with no token, a wrong token, an old token, and a token in the query: 401 with the resource_metadata line of its address (way 20, plan case 3)",
  21: "An unknown handbook, an unknown agent, an agent of another client, and a bad name: the same 401 as no token, also with a valid token (way 21, plan case 4)",
  22: "The metadata of a door has its exact address as resource; the metadata of the server has the endpoints, S256, the grant types, and the client auth none (way 22, plan case 5)",
  23: "A redirect outside the allow list, an unsigned client, no PKCE S256, no state, and a foreign resource are refused (way 23, plan case 6)",
  24: "An email that is not allowed or not verified, a bad id_token, an unknown state, and a state used two times get no code (way 24, plan case 7)",
  25: "A wrong PKCE verifier, a code used two times, an old code, another redirect, and another client get no token (way 25, plan case 8)",
  26: "A token of handbook A does not open handbook B or another agent of A (way 26, plan case 9)",
  27: "The flow of a chat app end to end: 401, metadata, register, authorize, sign-in, callback, token, door calls, refresh, refresh again (way 27)",
  28: "A refresh token turns at each use: a crossed refresh in 10 seconds works, after them the used token answers invalid_grant (way 28, plan case 14)",
  29: "Remove agent ends the tokens of its door (way 29, plan case 15)",
  30: "The tokens work after a restart of the server (way 30, plan case 16)",
  31: "No token, code, client secret, Authorization header, or callback query in the output of the server or as it is in the store files (way 31, plan case 17)",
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

// The agents. conn: the secret name of 32 characters, as the page proposes it.
const conn = "k3v9q2m7x1c8b4n6z0p5w2r7t9y3h1j8", connRead = "reader-only", cc = "macbook", curlAgent = "notes-script", chat = "chatgpt";
const strictConn = "s7d2f9g4h1j6k3l8z5x0c7v2b9n4m1q6", otherConn = "o1i2u3y4t5r6e7w8q9a0s1d2f3g4h5j6";
const door = (handbook: string, agent: string) => `/mcp/${handbook}/${agent}`;
const plainText = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

let serveA: Serve | undefined, serveC: Serve | undefined, serveB: Serve | undefined, serveD: Serve | undefined, serveE: Serve | undefined, serveD2: Serve | undefined;
let stubServer: ReturnType<typeof httpServer> | undefined;
let publicPort = 0;
try {
  // Start A: GCONTEXT_PUBLIC_NO_LOGIN=1, no port, no public address. The agents register here, on the tailnet listener.
  serveA = await startServe({ ...baseEnv, GCONTEXT_PUBLIC_NO_LOGIN: "1" });
  const registers = [
    register(serveA.port, "notes", { id: conn, label: conn, client: "connector", does: "both" }),
    register(serveA.port, "notes", { id: connRead, client: "connector", does: "read" }),
    register(serveA.port, "notes", { id: cc, client: "claude-code", does: "both", project: join(run, "projects/notes") }),
    register(serveA.port, "notes", { id: curlAgent, client: "curl", does: "both" }),
    register(serveA.port, "notes", { id: chat, client: "chat-copy", does: "both" }),
    register(serveA.port, "strict", { id: strictConn, client: "connector", does: "both" }),
    register(serveA.port, "other", { id: otherConn, client: "connector", does: "both" }),
  ];
  const made = await Promise.all(registers);
  if (made.some(reply => reply.status !== 200)) throw new Error(`the registers: ${made.map(reply => `${reply.status} ${reply.body.slice(0, 120)}`).join("; ")}`);
  mkdirSync(join(run, "projects/notes"), { recursive: true });
  const portsA = listening(serveA.child.pid!);
  const viewA = await workspace(serveA.port, "connection", { instance: "notes" });
  await stopServe(serveA);

  // Start C: a port and no GCONTEXT_PUBLIC_NO_LOGIN.
  const closedPort = await freePort();
  serveC = await startServe({ ...baseEnv, GCONTEXT_PUBLIC_PORT: String(closedPort), GCONTEXT_PUBLIC_ADDRESS: PUBLIC_ADDRESS });
  await sleep(500);
  const portsC = listening(serveC.child.pid!), closedAnswers = await answers(closedPort);
  await stopServe(serveC);

  await check(2, async note => {
    ensure(isDeepStrictEqual(portsA, [serveA!.port]) && !/public listener/.test(serveA!.output()), `start A listens on ${portsA.join(", ")}; output: ${serveA!.output().slice(0, 400)}`);
    ensure(isDeepStrictEqual(portsC, [serveC!.port]) && !closedAnswers, `start C listens on ${portsC.join(", ")}; the public port ${closedPort} answers: ${closedAnswers}`);
    ensure(/the public listener stays closed: it has no login\. Set GCONTEXT_OIDC_CLIENT_ID, .* or GCONTEXT_PUBLIC_NO_LOGIN=1 to open it/.test(serveC!.output()), `the output of start C: ${serveC!.output().slice(0, 600)}`);
    note(`Start A (GCONTEXT_PUBLIC_NO_LOGIN=1, no port): the process tree listens on ${portsA.join(", ")} only (lsof), the tailnet port. No line about a public listener.`);
    note(`Start C (GCONTEXT_PUBLIC_PORT=${closedPort}, no GCONTEXT_PUBLIC_NO_LOGIN): the process tree listens on ${portsC.join(", ")} only, and ${closedPort} refuses the connection. Its output says: "${serveC!.output().split("\n").find(line => line.includes("stays closed"))?.trim()}"`);
  });

  // Start B: the public listener open.
  publicPort = await freePort();
  serveB = await startServe({ ...baseEnv, GCONTEXT_PUBLIC_PORT: String(publicPort), GCONTEXT_PUBLIC_NO_LOGIN: "1", GCONTEXT_PUBLIC_ADDRESS: `${PUBLIC_ADDRESS}/` });
  for (let i = 0; i < 100 && !(await answers(publicPort)); i++) await sleep(100);
  const tail = serveB.port, pub = publicPort;
  const portsB = listening(serveB.child.pid!);
  const reference = await http(pub, "GET", "/no-such-address");

  const same404 = async (method: string, path: string, body?: string, headers: Record<string, string> = {}) => {
    const reply = await http(pub, method, path, body, headers);
    ensure(reply.status === 404 && reply.body === reference.body && reply.type === reference.type, `${method} ${path} gives ${reply.status} ${reply.type} ${reply.body.slice(0, 200)}`);
    return `${method} ${path}`;
  };

  await check(1, async note => {
    ensure(reference.status === 404 && reference.body === JSON.stringify({ error: "Unknown address." }), `the reference 404: ${reference.status} ${reference.body}`);
    ensure(isDeepStrictEqual(portsB, [tail, pub].sort((a, b) => a - b)), `start B listens on ${portsB.join(", ")}`);
    const tried = [
      await same404("GET", "/"), await same404("GET", "/index.html"), await same404("GET", "/assets/index.js"),
      await same404("POST", "/workspace/catalog", "{}", { "content-type": "application/json" }), await same404("GET", `/fs/list?path=${encodeURIComponent(data)}`),
      await same404("POST", "/agents/notes", JSON.stringify({ id: "intruder", client: "connector", does: "both" }), { "content-type": "application/json" }),
      await same404("DELETE", `/agents/notes/${conn}`),
      await same404("POST", `/text/notes/${conn}`, "a text"), await same404("POST", `/records/notes/${cc}`, "x"), await same404("PUT", "/packages/notes/s1", "{}"),
      await same404("GET", `/chat/notes/${chat}/start`), await same404("POST", `/hooks/notes/${cc}`, "{}"), await same404("GET", "/hooks/waiting"),
      await same404("POST", "/mcp/notes", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }), MCP_HEADERS),
      await same404("POST", "/mcp/project", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }), { ...MCP_HEADERS, "x-gcontext-project": join(run, "projects/notes") }),
      await same404("POST", `/mcp/notes/${conn}/more`, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }), MCP_HEADERS),
    ];
    ensure(!existsSync(join(data, "notes/agents/intruder.json")) && existsSync(join(data, "notes/agents", `${conn}.json`)) && !texts("notes").length, "a request on the public port wrote a file");
    note(`Start B listens on ${portsB.join(" and ")}: the tailnet port ${tail} and the public port ${pub}.`);
    note(`The same answer, 404 ${reference.type} ${reference.body}, for: ${tried.join(", ")}. No file written.`);
  });

  await check(3, async note => {
    const list = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const tried = [
      await same404("POST", door("nope", conn), list, MCP_HEADERS), await same404("POST", door("notes", "nobody"), list, MCP_HEADERS),
      await same404("POST", door("notes", cc), list, MCP_HEADERS), await same404("POST", door("notes", curlAgent), list, MCP_HEADERS),
      await same404("POST", door("notes", chat), list, MCP_HEADERS), await same404("POST", "/mcp/notes/a%20b", list, MCP_HEADERS),
      await same404("POST", "/mcp/notes/..%2Fother", list, MCP_HEADERS), await same404("POST", "/mcp/..%2Fnotes/x", list, MCP_HEADERS),
      await same404("GET", door("nope", conn)), await same404("GET", door("notes", cc)), await same404("GET", door("notes", "nobody")),
    ];
    // The same addresses on the tailnet listener answer as before, with their own words.
    const tailCc = await rpc(tail, door("notes", "nobody"), "tools/list", {});
    ensure(tailCc.status === 404 && /Register it first/.test(tailCc.body), `the tailnet door of an unknown agent: ${tailCc.status} ${tailCc.body.slice(0, 200)}`);
    note(`The same 404 for: ${tried.join(", ")}.`);
    note(`On the tailnet listener, the door of an unknown agent still gives the register line: ${tailCc.json?.error?.message?.slice(0, 120)}...`);
  });

  await check(4, async note => {
    const reply = await call(pub, door("notes", conn), "read", { path: "customers/acme.md" });
    ensure(!reply.error && reply.text.includes("Acme needs an export to CSV every Monday."), `the read: ${reply.text.slice(0, 300)}`);
    const get = await http(pub, "GET", door("notes", conn));
    ensure(get.status === 405, `GET of the door: ${get.status} ${get.body}`);
    const readOnly = await call(pub, door("notes", connRead), "read", { path: "index.md" });
    ensure(!readOnly.error && readOnly.text.includes("The guide of the handbook notes."), `the read of the read-only agent: ${readOnly.text.slice(0, 200)}`);
    note(`POST ${door("notes", conn)} read customers/acme.md:\n${reply.text}`);
    note(`GET ${door("notes", conn)}: ${get.status} ${get.body}. The read-only connector agent reads too.`);
  });

  await check(5, async note => {
    const tools = await toolsOf(pub, door("notes", conn));
    ensure(isDeepStrictEqual(tools.map(tool => tool.name), ["list", "read", "search", "report", "write", "edit", "move", "remove"]), `the tools: ${tools.map(tool => tool.name).join(", ")}`);
    const report = tools.find(tool => tool.name === "report")!;
    ensure(isDeepStrictEqual(report.inputSchema?.required, ["text"]) && isDeepStrictEqual(Object.keys(report.inputSchema?.properties ?? {}).sort(), ["id", "test", "text", "title"])
      && report.inputSchema.properties.test.type === "boolean", `the input of report: ${JSON.stringify(report.inputSchema)}`);
    ensure(report.annotations?.readOnlyHint === false && tools.every(tool => tool.annotations?.readOnlyHint === ["list", "read", "search"].includes(tool.name)), `the annotations: ${JSON.stringify(tools.map(tool => [tool.name, tool.annotations]))}`);
    for (const part of ["Purpose: keep what the team learns about its customers.", "- decision: A decision, with its reason.", "- customer-fact: A fact about a customer need.", "- small-talk: Greetings and small talk.", "handbook notes"]) {
      ensure(report.description.includes(part), `the description lacks "${part}": ${report.description}`);
    }
    ensure(!/\{\{|\}\}/.test(report.description), `a blank stays in the description: ${report.description}`);
    note(`The tools: ${tools.map(tool => `${tool.name} (readOnlyHint ${tool.annotations?.readOnlyHint})`).join(", ")}. The input of report: text (required), title, id, test (boolean).`);
    note(`The description of report:\n${report.description}`);
  });

  await check(6, async note => {
    const tools = await toolsOf(pub, door("notes", connRead));
    ensure(isDeepStrictEqual(names(tools), ["edit", "list", "move", "read", "remove", "search", "write"]), `the tools of the read-only agent: ${names(tools).join(", ")}`);
    const reply = await call(pub, door("notes", connRead), "report", { text: "A text." });
    ensure(reply.error && !texts("notes").length, `report of the read-only agent: ${reply.text}`);
    note(`The connector agent with "does": "read": ${names(tools).join(", ")}. A direct report call: a tool error (${reply.text.slice(0, 100)}), nothing written.`);
  });

  await check(7, async note => {
    const ccTools = await toolsOf(tail, door("notes", cc));
    const projectTools = await toolsOf(tail, "/mcp/project", { "x-gcontext-project": join(run, "projects/notes") });
    const curlTools = await toolsOf(tail, door("notes", curlAgent));
    const chatTools = await toolsOf(tail, door("notes", chat));
    const plain = await toolsOf(tail, "/mcp/notes");
    // The door of the connector agent on the tailnet listener has report too: the same door.
    const connTail = await toolsOf(tail, door("notes", conn));
    for (const [label, tools] of [["Claude Code", ccTools], ["the door by project", projectTools], ["curl", curlTools], ["chat-copy", chatTools], ["/mcp/notes", plain]] as const) {
      ensure(isDeepStrictEqual(names(tools), ["edit", "list", "move", "read", "remove", "search", "write"]), `the tools of ${label}: ${names(tools).join(", ")}`);
    }
    ensure(names(connTail).includes("report"), `the connector door on the tailnet: ${names(connTail).join(", ")}`);
    const ccReport = await call(tail, door("notes", cc), "report", { text: "A text." });
    ensure(ccReport.error && !texts("notes").length, `report through the Claude Code door: ${ccReport.text}`);
    note(`On the tailnet listener: the Claude Code door, the door by project (${join(run, "projects/notes")}), the curl door, the chat-copy door, and /mcp/notes have list, read, search. A report call through the Claude Code door is a tool error, nothing written. The connector door has report on both listeners.`);
  });

  await check(8, async note => {
    const tools = await toolsOf(pub, door("strict", strictConn));
    ensure(isDeepStrictEqual(names(tools), ["edit", "list", "move", "read", "remove", "search", "write"]), `the tools of strict: ${names(tools).join(", ")}`);
    const block = blockOf(await workspace(tail, "connection", { instance: "strict" }), strictConn);
    ensure(block?.evidence === true, `the block of strict: ${JSON.stringify(block)?.slice(0, 300)}`);
    note(`strict has evidence in settings.json: its connector door has ${names(tools).join(", ")}, and its block has evidence: true, so the page says the chat gets no report tool.`);
  });

  let sessionId = "";
  await check(13, async note => {
    const readsBefore = await seenCount(tail, "notes", conn, "read"), sendsBefore = await seenCount(tail, "notes", conn, "send");
    await call(pub, door("notes", conn), "list", {});
    await call(pub, door("notes", conn), "search", { words: "export" });
    const readsMid = await seenCount(tail, "notes", conn, "read");
    const reply = await call(pub, door("notes", conn), "report", { text: "Acme needs an export to CSV every Monday.\n- decision: we build the export first.", title: "Acme export" });
    ensure(!reply.error, `the report: ${reply.text}`);
    sessionId = /session (\S+) in Sessions/.exec(reply.text)?.[1] ?? "";
    const readsAfter = await seenCount(tail, "notes", conn, "read"), sendsAfter = await seenCount(tail, "notes", conn, "send");
    ensure(readsMid === readsBefore + 2 && readsAfter === readsMid && sendsAfter === sendsBefore + 1, `the counts: read ${readsBefore}, ${readsMid}, ${readsAfter}; send ${sendsBefore}, ${sendsAfter}`);
    note(`The read count of ${conn}: ${readsBefore} before, ${readsMid} after list and search, ${readsAfter} after report. The send count: ${sendsBefore}, then ${sendsAfter}.`);
    note(`The answer of report: ${reply.text}`);
  });

  await check(9, async note => {
    ensure(sessionId, "check 13 made no session");
    const files = texts("notes");
    ensure(isDeepStrictEqual(files, [`${sessionId}.json`]) && !texts("other").length && !texts("strict").length, `the text folders: notes ${files.join(", ")}; other ${texts("other").join(", ")}`);
    const kept = json(join(data, "notes/text", `${sessionId}.json`));
    ensure(kept.handbook === "notes" && kept.agent?.name === conn && kept.title === "Acme export" && kept.ended === true && kept.parts?.length === 1
      && kept.parts[0].text === "Acme needs an export to CSV every Monday.\n- decision: we build the export first." && kept.parts[0].origin === "text", `the session: ${JSON.stringify(kept)}`);
    const inbox = cli("inbox", "notes");
    ensure(inbox.code === 0 && inbox.stdout.includes(sessionId), `gcontext inbox notes: ${inbox.stdout}${inbox.stderr}`);
    const otherReply = await call(pub, door("other", otherConn), "report", { text: "A note for other.", title: "Other note" });
    ensure(!otherReply.error && texts("other").length === 1 && texts("notes").length === 1, `the report of other: ${otherReply.text}; ${texts("other").join(", ")}`);
    note(`notes/text/${sessionId}.json: handbook notes, agent ${kept.agent.name}, title "${kept.title}", one part of origin text, ended. gcontext inbox notes lists it.`);
    note(`A report through the door of other lands in other/text only: ${texts("other").join(", ")}.`);
  });

  await check(10, async note => {
    const before = tree(join(data, "notes")).filter(file => !file.startsWith("seen/"));
    const sends = await seenCount(tail, "notes", conn, "send");
    const reply = await call(pub, door("notes", conn), "report", { text: "A test.", test: true, id: "test-id" });
    const after = tree(join(data, "notes")).filter(file => !file.startsWith("seen/"));
    ensure(!reply.error && /Test passed/.test(reply.text), `the test report: ${reply.text}`);
    ensure(isDeepStrictEqual(before, after), `the test wrote: ${after.filter(file => !before.includes(file)).join(", ")}`);
    ensure(await seenCount(tail, "notes", conn, "send") === sends + 1, "the test did not count a send");
    note(`report with test true: "${reply.text}" No file of notes changed. The send count went from ${sends} to ${sends + 1}.`);
  });

  await check(11, async note => {
    const value = { text: "Acme wants the export on Monday at 8:00.", title: "Acme time", id: "acme-time" };
    const first = await call(pub, door("notes", conn), "report", value);
    const again = await call(pub, door("notes", conn), "report", value);
    const changed = await call(pub, door("notes", conn), "report", { ...value, text: "Acme wants the export on Tuesday." });
    const kept = json(join(data, "notes/text/acme-time.json"));
    ensure(!first.error && /session acme-time/.test(first.text), `the first: ${first.text}`);
    ensure(!again.error && /sent already/.test(again.text), `the repeat: ${again.text}`);
    ensure(changed.error && /another text or title already/.test(changed.text), `another text: ${changed.text}`);
    ensure(kept.parts[0].text === value.text && texts("notes").filter(file => file.startsWith("acme-time")).length === 1, `the session acme-time: ${JSON.stringify(kept)}`);
    note(`id acme-time: the first call "${first.text.slice(0, 60)}...", the same call again "${again.text}", another text "${changed.text}". One file, with the first text.`);
  });

  await check(12, async note => {
    const before = texts("notes");
    const long = await call(pub, door("notes", conn), "report", { text: "a".repeat(200_001) });
    const empty = await call(pub, door("notes", conn), "report", { text: "   \n " });
    const title = await call(pub, door("notes", conn), "report", { text: "A text.", title: "two\nlines" });
    const badId = await call(pub, door("notes", conn), "report", { text: "A text.", id: "../x" });
    ensure(long.error && /longer than 200,000 characters/.test(long.text), `the long text: ${long.text}`);
    ensure(empty.error && /The text is empty/.test(empty.text), `the empty text: ${empty.text}`);
    ensure(title.error && /one line/.test(title.text) && badId.error && /The id must use/.test(badId.text), `the title and the id: ${title.text}; ${badId.text}`);
    ensure(isDeepStrictEqual(texts("notes"), before), `a refused report wrote: ${texts("notes").join(", ")}`);
    note(`200,001 characters: "${long.text}"`);
    note(`Only spaces: "${empty.text}" A title of two lines: "${title.text}" The id ../x: "${badId.text.slice(0, 80)}..." Nothing written.`);
  });

  await check(14, async note => {
    const page = await http(tail, "GET", "/");
    const plain = await call(tail, "/mcp/notes", "read", { path: "index.md" });
    const reg = await register(tail, "notes", { id: "late-script", client: "curl", does: "send" });
    const sent = await http(tail, "POST", "/text/notes/late-script?title=Late", "A late note.");
    ensure(page.status === 200 && page.type.startsWith("text/html"), `GET /: ${page.status} ${page.type}`);
    ensure(!plain.error && plain.text.includes("The guide of the handbook notes."), `the door with no agent: ${plain.text.slice(0, 200)}`);
    ensure(reg.status === 200 && sent.status === 201 && sent.json?.state === "new", `the register and the send: ${reg.status} ${sent.status} ${sent.body}`);
    note(`Tailnet port ${tail}, no Authorization header: GET / ${page.status}; /mcp/notes read index.md works; POST /agents/notes ${reg.status}; POST /text/notes/late-script ${sent.status} ${sent.body}.`);
  });

  await check(15, async note => {
    const view = await workspace(tail, "connection", { instance: "notes" });
    const block = blockOf(view, conn);
    ensure(view.public === PUBLIC_ADDRESS, `view.public: ${view.public}`);
    ensure(block?.steps?.length === 3 && block.steps[0].command === `${PUBLIC_ADDRESS}/mcp/notes/${conn}`, `the steps of the block: ${JSON.stringify(block?.steps)}`);
    ensure(isDeepStrictEqual(block.calls.map((item: any) => `${item.kind} ${item.method} ${item.address}`), ["register POST /agents/notes", `read POST /mcp/notes/${conn}`, `send POST /mcp/notes/${conn}`]), `the calls: ${JSON.stringify(block.calls)}`);
    ensure(!blockOf(view, cc)?.steps && !blockOf(view, chat)?.steps, "a block of another client has steps");
    const blockA = blockOf(viewA, conn);
    ensure(viewA.public === null && blockA?.steps?.[0]?.command === `<public>/mcp/notes/${conn}`, `start A: ${viewA.public} ${JSON.stringify(blockA?.steps?.[0])}`);
    const vite = await viteServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    let withAddress = "", without = "";
    try {
      const steps = await vite.ssrLoadModule("/src/client-steps.tsx");
      const props = { client: "connector", name: "Chat app, connector", handbook: "notes", server: "http://127.0.0.1:4330", pageAddress: false, waiting: { items: [], error: null, again: () => undefined } };
      withAddress = renderToStaticMarkup(h(steps.StepsView, { ...props, steps: block.steps, publicAddress: view.public }));
      without = renderToStaticMarkup(h(steps.StepsView, { ...props, steps: blockA.steps, publicAddress: null }));
    } finally { await vite.close(); }
    ensure(withAddress.includes(`${PUBLIC_ADDRESS}/mcp/notes/${conn}`) && !/&lt;(public|agent|name)&gt;/.test(withAddress) && !withAddress.includes("data-agent-name"), `the steps with the address: ${withAddress.slice(0, 600)}`);
    ensure(without.includes("This server has no public address.") && !without.includes("&lt;public&gt;"), `the steps with no address: ${without.slice(0, 600)}`);
    note(`GCONTEXT_PUBLIC_ADDRESS ${PUBLIC_ADDRESS}/ gives view.public ${view.public}. The steps of the block of ${conn}, as the page draws them:\n${[...withAddress.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map(match => plainText(match[1]!)).join("\n")}`);
    note(`With no GCONTEXT_PUBLIC_ADDRESS (start A), step 1 says: ${plainText([...without.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)][0]![1]!)}`);
  });

  await check(16, async note => {
    const shipped = readClients();
    const card = shipped.clients.find(client => client.id === "connector");
    ensure(card && card.public === true && card.doorSend === true && card.name === "Chat app, connector" && !card.prefix && !shipped.left.length, `the catalogue: ${JSON.stringify(shipped.left)} ${JSON.stringify(card)?.slice(0, 200)}`);
    const label = "a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6";
    const reply = await workspace(tail, "agent-add", { instance: "notes", client: "connector", label });
    const file = json(join(data, "notes/agents", `${label}.json`));
    ensure(reply.agent === label && file.client === "connector" && file.does === "both", `agent-add: ${JSON.stringify(reply)} ${JSON.stringify(file)}`);
    const tools = await toolsOf(pub, door("notes", label));
    ensure(names(tools).includes("report"), `the door of the new agent: ${names(tools).join(", ")}`);
    const curlAdd = await workspace(tail, "agent-add", { instance: "notes", client: "curl", label: "x" });
    ensure(typeof curlAdd.error === "string" && /connects with its command/.test(curlAdd.error), `agent-add of curl: ${JSON.stringify(curlAdd)}`);
    note(`clients/connector/client.json loads: public ${card!.public}, doorSend ${card!.doorSend}, no prefix, no server.ts. agent-add with the name ${label} writes ${label}.json (client connector, does both), and its door answers on the public port. agent-add of curl is still refused: "${curlAdd.error}"`);
  });

  await check(17, async note => {
    // The modules that public.ts reaches through its static and dynamic imports of the repo.
    const seen = new Set<string>();
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const match of read(file).matchAll(/(?:from|import)\s*\(?\s*"(\.{1,2}\/[^"]+)"/g)) {
        const target = resolve(dirname(file), match[1]!.replace(/\.js$/, ".ts"));
        if (existsSync(target)) walk(target);
      }
    };
    walk(join(repo, "src/gateway/server/public.ts"));
    const reached = [...seen].map(file => file.slice(repo.length + 1));
    const banned = reached.filter(file => /^src\/gateway\/server\/(routes|client-routes|viewer-routes)\.ts$/.test(file) || file.startsWith("clients/") || file.startsWith("viewer/"));
    ensure(!banned.length && reached.includes("src/gateway/server/mcp.ts") && reached.includes("src/gateway/server/text.ts"), `public.ts reaches: ${banned.join(", ")}`);
    note(`public.ts reaches ${reached.length} modules of the repo, among them mcp.ts and text.ts. None of routes.ts, client-routes.ts, viewer-routes.ts, clients/, or viewer/.`);
  });

  // ---- Phase B: the login ----
  // The login addresses on the listener of start B, which has no login: the same 404 as any unknown address.
  const noLoginAnswers = await Promise.all(["/.well-known/oauth-authorization-server", `/.well-known/oauth-protected-resource/mcp/notes/${conn}`, "/oauth/authorize", "/oauth/callback"]
    .map(path => http(pub, "GET", path)).concat([http(pub, "POST", "/oauth/register", "{}", { "content-type": "application/json" }), http(pub, "POST", "/oauth/token", "grant_type=refresh_token", { "content-type": "application/x-www-form-urlencoded" })]));
  await stopServe(serveB);

  // The stub OpenID Connect issuer. nextUser: the account of the next sign-in, and how its id_token goes wrong.
  const stubKey = generateKeyPairSync("rsa", { modulusLength: 2048 }), wrongKey = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const stubJwk = { ...stubKey.publicKey.export({ format: "jwk" }), kid: "stub-1", alg: "RS256", use: "sig" };
  const OIDC_CLIENT = "gcontext-proof.apps.example", OIDC_SECRET = `stub-secret-${randomBytes(12).toString("hex")}`;
  type StubUser = { email: string; verified: boolean; tweak?: "signature" | "aud" | "nonce" };
  let nextUser: StubUser = { email: "owner@example.com", verified: true };
  const stubCodes = new Map<string, { user: StubUser; nonce: string; redirect: string }>();
  const stubSeen: string[] = [];
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const stubPort = await freePort(), STUB = `http://127.0.0.1:${stubPort}`;
  const stub = httpServer((req, res) => {
    const url = new URL(req.url ?? "/", STUB);
    stubSeen.push(`${req.method} ${url.pathname}`);
    const answer = (status: number, value: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };
    if (url.pathname === "/.well-known/openid-configuration") { answer(200, { issuer: STUB, authorization_endpoint: `${STUB}/authorize`, token_endpoint: `${STUB}/token`, jwks_uri: `${STUB}/jwks` }); return; }
    if (url.pathname === "/jwks") { answer(200, { keys: [stubJwk] }); return; }
    if (url.pathname === "/authorize") {
      const q = url.searchParams;
      if (q.get("client_id") !== OIDC_CLIENT || q.get("scope") !== "openid email" || q.get("response_type") !== "code" || !q.get("nonce") || !q.get("state")) { answer(400, { error: "invalid_request" }); return; }
      const code = `stub-code-${randomBytes(12).toString("hex")}`;
      stubCodes.set(code, { user: nextUser, nonce: q.get("nonce")!, redirect: q.get("redirect_uri")! });
      res.writeHead(302, { location: `${q.get("redirect_uri")}?code=${code}&state=${encodeURIComponent(q.get("state")!)}` });
      res.end();
      return;
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const chunks: Buffer[] = [];
      req.on("data", part => chunks.push(part));
      req.on("end", () => {
        const form = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
        const kept = stubCodes.get(form.get("code") ?? "");
        stubCodes.delete(form.get("code") ?? "");
        if (form.get("client_id") !== OIDC_CLIENT || form.get("client_secret") !== OIDC_SECRET || !kept || kept.redirect !== form.get("redirect_uri")) { answer(400, { error: "invalid_grant" }); return; }
        const now = Math.floor(Date.now() / 1000), { user } = kept;
        const head = b64({ alg: "RS256", kid: "stub-1", typ: "JWT" });
        const claims = b64({ iss: STUB, sub: `sub-${user.email}`, aud: user.tweak === "aud" ? "another-client" : OIDC_CLIENT, iat: now, exp: now + 300,
          nonce: user.tweak === "nonce" ? "another-nonce" : kept.nonce, email: user.email, email_verified: user.verified });
        const signature = rsaSign("RSA-SHA256", Buffer.from(`${head}.${claims}`), (user.tweak === "signature" ? wrongKey : stubKey).privateKey).toString("base64url");
        answer(200, { access_token: "stub-access", token_type: "Bearer", expires_in: 300, id_token: `${head}.${claims}.${signature}` });
      });
      return;
    }
    answer(404, { error: "unknown" });
  });
  await new Promise<void>(done => stub.listen(stubPort, "127.0.0.1", done));
  stubServer = stub;

  const loginEnv: NodeJS.ProcessEnv = { ...baseEnv, GCONTEXT_PUBLIC_ADDRESS: PUBLIC_ADDRESS, GCONTEXT_OIDC_ISSUER: STUB, GCONTEXT_OIDC_CLIENT_ID: OIDC_CLIENT,
    GCONTEXT_OIDC_CLIENT_SECRET: OIDC_SECRET, GCONTEXT_ALLOWED_EMAILS: "owner@example.com, Second@Example.org", GCONTEXT_PUBLIC_NO_LOGIN: "1" };
  // Start E: every login value but the client secret.
  const portE = await freePort();
  serveE = await startServe({ ...loginEnv, GCONTEXT_PUBLIC_PORT: String(portE), GCONTEXT_OIDC_CLIENT_SECRET: "" });
  await sleep(500);
  const answersE = await answers(portE), outputE = serveE.output();
  await stopServe(serveE);
  // Start D: the login on, with GCONTEXT_PUBLIC_NO_LOGIN=1 too.
  const portD = await freePort();
  serveD = await startServe({ ...loginEnv, GCONTEXT_PUBLIC_PORT: String(portD) });
  for (let i = 0; i < 100 && !(await answers(portD)); i++) await sleep(100);
  const tailD = serveD.port, lp = portD;

  // The secrets that the server must never write: each token, each code, and the client secret.
  const secrets = new Set<string>([OIDC_SECRET]);
  const CLAUDE = "https://claude.ai/api/mcp/auth_callback";
  const local = (address: string) => { const url = new URL(address); return `${url.pathname}${url.search}`; };
  const form = (values: Record<string, string>) => http(lp, "POST", "/oauth/token", new URLSearchParams(values).toString(), { "content-type": "application/x-www-form-urlencoded" });
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
  const pkce = () => { const verifier = randomBytes(32).toString("base64url"); return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") }; };
  const registerClient = async (redirects = [CLAUDE]) => {
    const reply = await http(lp, "POST", "/oauth/register", JSON.stringify({ client_name: "Claude", redirect_uris: redirects, grant_types: ["authorization_code", "refresh_token"], token_endpoint_auth_method: "none" }), { "content-type": "application/json" });
    ensure(reply.status === 201 && typeof reply.json?.client_id === "string", `the register: ${reply.status} ${reply.body}`);
    return reply.json.client_id as string;
  };
  const authorizeQuery = (values: Record<string, string>) => `/oauth/authorize?${new URLSearchParams(values)}`;
  // A sign-in as the browser does it: the authorize of gcontext, the stub issuer, the callback of gcontext. code: the code
  // of gcontext for the chat app, when the last answer sends the browser to the chat app with one.
  async function signIn(user: StubUser, client: string, resource: string, challenge: string, state = randomBytes(8).toString("hex")) {
    nextUser = user;
    const first = await http(lp, "GET", authorizeQuery({ response_type: "code", client_id: client, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: "S256", state, resource }));
    ensure(first.status === 302 && String(first.headers.location).startsWith(`${STUB}/authorize?`), `the authorize: ${first.status} ${first.headers.location} ${first.body.slice(0, 200)}`);
    const provider = new URL(String(first.headers.location));
    ensure(provider.searchParams.get("redirect_uri") === `${PUBLIC_ADDRESS}/oauth/callback`, `the redirect to the issuer: ${provider}`);
    const second = await http(stubPort, "GET", local(provider.toString()));
    ensure(second.status === 302 && String(second.headers.location).startsWith(`${PUBLIC_ADDRESS}/oauth/callback?`), `the stub authorize: ${second.status} ${second.body}`);
    const callbackPath = local(String(second.headers.location));
    secrets.add(new URL(String(second.headers.location)).searchParams.get("code")!);
    const last = await http(lp, "GET", callbackPath);
    const back = last.status === 302 ? new URL(String(last.headers.location)) : undefined;
    const code = back?.searchParams.get("code") ?? undefined;
    if (code) secrets.add(code);
    return { last, back, code, state, callbackPath };
  }
  const exchange = async (client: string, code: string, verifier: string, extra: Record<string, string> = {}) => {
    const reply = await form({ grant_type: "authorization_code", client_id: client, code, redirect_uri: CLAUDE, code_verifier: verifier, ...extra });
    if (reply.json?.access_token) { secrets.add(reply.json.access_token); secrets.add(reply.json.refresh_token); }
    return reply;
  };
  const refresh = async (client: string, token: string, extra: Record<string, string> = {}) => {
    const reply = await form({ grant_type: "refresh_token", client_id: client, refresh_token: token, ...extra });
    if (reply.json?.access_token) { secrets.add(reply.json.access_token); secrets.add(reply.json.refresh_token); }
    return reply;
  };
  // A full connect for one door: the tokens.
  const connect = async (handbook: string, agent: string, email = "owner@example.com") => {
    const client = await registerClient(), { verifier, challenge } = pkce();
    const done = await signIn({ email, verified: true }, client, `${PUBLIC_ADDRESS}/mcp/${handbook}/${agent}`, challenge);
    ensure(done.code, `the sign-in for ${handbook}/${agent}: ${done.last.status} ${done.last.headers.location ?? done.last.body.slice(0, 200)}`);
    const reply = await exchange(client, done.code!, verifier);
    ensure(reply.status === 200 && reply.json?.access_token, `the token for ${handbook}/${agent}: ${reply.status} ${reply.body}`);
    return { client, access: reply.json.access_token as string, refreshToken: reply.json.refresh_token as string };
  };
  const metaOf = (path: string) => `Bearer resource_metadata="${PUBLIC_ADDRESS}/.well-known/oauth-protected-resource${path}"`;
  const LIST = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  const noToken = await http(lp, "POST", door("notes", conn), LIST, MCP_HEADERS);
  // The 401 of the door: the same status, body, and type as no token, and the resource_metadata line of the path.
  const same401 = async (method: string, path: string, headers: Record<string, string> = {}) => {
    const reply = await http(lp, method, path, method === "POST" ? LIST : undefined, { ...MCP_HEADERS, ...headers });
    ensure(reply.status === 401 && reply.body === noToken.body && reply.type === noToken.type && reply.headers["www-authenticate"] === metaOf(path.split("?")[0]!),
      `${method} ${path}: ${reply.status} ${reply.headers["www-authenticate"]} ${reply.body.slice(0, 200)}`);
    return `${method} ${path}`;
  };
  const storeFile = (key: string) => join(data, ".server", `oauth-${key}.json`);
  const sha = (text: string) => createHash("sha256").update(text).digest("base64url");
  const firstP = (html: string) => plainText(/<p>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "");

  await check(19, async note => {
    ensure(!answersE && /the public listener stays closed: the login lacks GCONTEXT_OIDC_CLIENT_SECRET\./.test(outputE), `start E: answers ${answersE}; ${outputE.slice(0, 500)}`);
    const line = serveD!.output().split("\n").find(row => row.includes("the public listener:")) ?? "";
    ensure(/With login: the door needs a token\..*GCONTEXT_PUBLIC_NO_LOGIN is ignored: the login is on\./.test(line), `the start line of D: ${serveD!.output().slice(0, 600)}`);
    ensure(noToken.status === 401, `the door with no token on D: ${noToken.status} ${noToken.body}`);
    ensure(noLoginAnswers.every(reply => reply.status === 404 && reply.body === JSON.stringify({ error: "Unknown address." })), `the login addresses with no login: ${noLoginAnswers.map(reply => reply.status).join(", ")}`);
    note(`Start E (no GCONTEXT_OIDC_CLIENT_SECRET): ${outputE.split("\n").find(row => row.includes("stays closed"))?.trim()} The public port refuses the connection.`);
    note(`Start D (the four values and GCONTEXT_PUBLIC_NO_LOGIN=1): ${line.trim()}`);
    note("On start B (no login), GET /.well-known/oauth-authorization-server, the metadata of a door, /oauth/authorize, /oauth/callback, POST /oauth/register, and POST /oauth/token all get the 404 of an unknown address.");
  });

  await check(22, async note => {
    const header = String(noToken.headers["www-authenticate"]);
    const address = /resource_metadata="([^"]+)"/.exec(header)?.[1] ?? "";
    ensure(address === `${PUBLIC_ADDRESS}/.well-known/oauth-protected-resource/mcp/notes/${conn}`, `the header: ${header}`);
    const meta = await http(lp, "GET", local(address));
    ensure(meta.status === 200 && meta.json?.resource === `${PUBLIC_ADDRESS}/mcp/notes/${conn}` && isDeepStrictEqual(meta.json?.authorization_servers, [PUBLIC_ADDRESS]), `the metadata of the door: ${meta.body}`);
    const unknownMeta = await http(lp, "GET", "/.well-known/oauth-protected-resource/mcp/nope/nobody");
    ensure(unknownMeta.status === 200 && unknownMeta.json?.resource === `${PUBLIC_ADDRESS}/mcp/nope/nobody`, `the metadata of an unknown door: ${unknownMeta.body}`);
    const server = await http(lp, "GET", "/.well-known/oauth-authorization-server");
    const s = server.json ?? {};
    ensure(server.status === 200 && s.issuer === PUBLIC_ADDRESS && s.authorization_endpoint === `${PUBLIC_ADDRESS}/oauth/authorize` && s.token_endpoint === `${PUBLIC_ADDRESS}/oauth/token`
      && s.registration_endpoint === `${PUBLIC_ADDRESS}/oauth/register` && isDeepStrictEqual(s.code_challenge_methods_supported, ["S256"])
      && isDeepStrictEqual(s.grant_types_supported, ["authorization_code", "refresh_token"]) && isDeepStrictEqual(s.response_types_supported, ["code"])
      && isDeepStrictEqual(s.token_endpoint_auth_methods_supported, ["none"]), `the metadata of the server: ${server.body}`);
    note(`The 401 of the door says: WWW-Authenticate: ${header}`);
    note(`GET ${local(address)}: ${meta.body}`);
    note(`An unknown door gets the same form of metadata, with its own path as resource: ${unknownMeta.json.resource}`);
    note(`GET /.well-known/oauth-authorization-server: ${server.body}`);
  });

  let flow: { client: string; access: string; refreshToken: string } | undefined;
  await check(27, async note => {
    // As claude.ai: the 401, the metadata, the register, the authorize, the sign-in, the callback, the token.
    ensure(noToken.status === 401, `the first call: ${noToken.status}`);
    const client = await registerClient([CLAUDE, "https://claude.com/api/mcp/auth_callback"]);
    const { verifier, challenge } = pkce();
    const done = await signIn({ email: "Second@EXAMPLE.org", verified: true }, client, `${PUBLIC_ADDRESS}/mcp/notes/${conn}`, challenge, "claude-state-1");
    ensure(done.back && `${done.back.origin}${done.back.pathname}` === CLAUDE && done.back.searchParams.get("state") === "claude-state-1" && done.code, `the callback: ${done.last.status} ${done.last.headers.location} ${done.last.body.slice(0, 300)}`);
    const tokens = await exchange(client, done.code!, verifier, { resource: `${PUBLIC_ADDRESS}/mcp/notes/${conn}` });
    ensure(tokens.status === 200 && tokens.json.token_type === "Bearer" && tokens.json.expires_in === 3600 && tokens.json.refresh_token, `the token: ${tokens.status} ${tokens.body}`);
    const access = tokens.json.access_token as string;
    const tools = await toolsOf(lp, door("notes", conn), bearer(access));
    ensure(isDeepStrictEqual(names(tools), ["edit", "list", "move", "read", "remove", "report", "search", "write"]), `tools/list with the token: ${names(tools).join(", ")}`);
    const read = await call(lp, door("notes", conn), "read", { path: "customers/acme.md" }, bearer(access));
    ensure(!read.error && read.text.includes("Acme needs an export"), `the read: ${read.text.slice(0, 200)}`);
    const before = texts("notes").length;
    const report = await call(lp, door("notes", conn), "report", { text: "A report through the login.", title: "Login report" }, bearer(access));
    ensure(!report.error && texts("notes").length === before + 1, `the report: ${report.text}`);
    const first = await refresh(client, tokens.json.refresh_token);
    ensure(first.status === 200 && first.json.refresh_token !== tokens.json.refresh_token && first.json.access_token !== access, `the first refresh: ${first.status} ${first.body}`);
    const second = await refresh(client, first.json.refresh_token, { resource: `${PUBLIC_ADDRESS}/mcp/notes/${conn}` });
    ensure(second.status === 200 && second.json.refresh_token !== first.json.refresh_token, `the second refresh: ${second.status} ${second.body}`);
    const after = await toolsOf(lp, door("notes", conn), bearer(second.json.access_token));
    ensure(names(after).includes("report"), "the door with the token of the second refresh");
    flow = { client, access: second.json.access_token, refreshToken: second.json.refresh_token };
    note(`POST ${door("notes", conn)} with no token: 401. The register of both Claude redirects: 201, a signed client ID of ${client.length} characters.`);
    note(`The authorize sends the browser to the stub issuer with scope "openid email", a nonce, and the redirect ${PUBLIC_ADDRESS}/oauth/callback. The stub signs in Second@EXAMPLE.org (allowed as Second@Example.org). The callback sends the browser to ${CLAUDE} with a code and the state claude-state-1.`);
    note(`The token: 200, Bearer, expires_in 3600, a refresh token. With it: tools/list has ${names(tools).join(", ")}; read customers/acme.md works; report makes one session in Sessions.`);
    note("The first refresh gives a new access token and a new refresh token. The second refresh, with the new refresh token and the resource, works too, and its access token opens the door.");
  });

  await check(20, async note => {
    ensure(flow, "check 27 gave no token");
    const tried = [
      await same401("POST", door("notes", conn)),
      `${await same401("POST", door("notes", conn), { authorization: "Bearer not-a-token" })} with a wrong token`,
      `${await same401("POST", door("notes", conn), { authorization: `Basic ${Buffer.from("a:b").toString("base64")}` })} with Basic`,
      `${await same401("POST", `${door("notes", conn)}?access_token=${flow!.access}`)} (a valid token in the query)`,
      await same401("GET", door("notes", conn)),
    ];
    // An old token: the store says that its access token ended.
    const old = await connect("notes", conn);
    const store = json(storeFile("tokens"));
    let ended = 0;
    for (const grant of Object.values<any>(store)) for (const item of grant.access) if (item.hash === sha(old.access)) { item.exp = Date.now() - 1000; ended++; }
    writeFileSync(storeFile("tokens"), JSON.stringify(store, null, 2));
    ensure(ended === 1, `the old token is ${ended} times in the store`);
    tried.push(`${await same401("POST", door("notes", conn), bearer(old.access))} with an old token`);
    const renewed = await refresh(old.client, old.refreshToken);
    ensure(renewed.status === 200 && names(await toolsOf(lp, door("notes", conn), bearer(renewed.json.access_token))).includes("read"), `the refresh after the old token: ${renewed.status} ${renewed.body}`);
    const withToken = await http(lp, "GET", door("notes", conn), undefined, bearer(flow!.access));
    ensure(withToken.status === 405, `GET with a token: ${withToken.status}`);
    note(`The same 401, ${noToken.body}, with WWW-Authenticate: ${metaOf(door("notes", conn))}, for: ${tried.join("; ")}.`);
    note("The old token is a real token whose time in oauth-tokens.json is set 1 second in the past. It gets the 401; a refresh then gives a token that opens the door, as claude.ai does on a 401. GET with a valid token gets 405, as on the tailnet.");
  });

  await check(21, async note => {
    ensure(flow, "check 27 gave no token");
    const paths = [door("nope", conn), door("notes", "nobody"), door("notes", cc), door("notes", curlAgent), door("notes", chat), "/mcp/notes/a%20b", "/mcp/..%2Fnotes/x"];
    const tried: string[] = [];
    for (const path of paths) {
      tried.push(await same401("POST", path));
      tried.push(`${await same401("POST", path, bearer(flow!.access))} with a token of notes/${conn}`);
    }
    tried.push(await same401("GET", door("nope", conn)));
    note(`The same status, body, and type as no token, and the resource_metadata line of the asked path, for: ${tried.join(", ")}.`);
    note(`For example ${door("notes", cc)} says: WWW-Authenticate: ${metaOf(door("notes", cc))}`);
  });

  await check(23, async note => {
    const evil = "https://evil.example/callback";
    const regEvil = await http(lp, "POST", "/oauth/register", JSON.stringify({ redirect_uris: [evil] }), { "content-type": "application/json" });
    const regMixed = await http(lp, "POST", "/oauth/register", JSON.stringify({ redirect_uris: [CLAUDE, evil] }), { "content-type": "application/json" });
    const regNone = await http(lp, "POST", "/oauth/register", JSON.stringify({ client_name: "x" }), { "content-type": "application/json" });
    ensure([regEvil, regMixed, regNone].every(reply => reply.status === 400 && reply.json?.error === "invalid_redirect_uri"), `the registers: ${[regEvil, regMixed, regNone].map(reply => `${reply.status} ${reply.body}`).join("; ")}`);
    const client = await registerClient(), { challenge } = pkce();
    const base = { response_type: "code", client_id: client, redirect_uri: CLAUDE, code_challenge: challenge, code_challenge_method: "S256", state: "s1", resource: `${PUBLIC_ADDRESS}/mcp/notes/${conn}` };
    const forged = `${client.split(".")[0]}.${"A".repeat(43)}`;
    const otherPayload = `${Buffer.from(JSON.stringify({ r: [evil], t: 1 })).toString("base64url")}.${client.split(".")[1]}`;
    const pages = [
      ["a redirect outside the list", await http(lp, "GET", authorizeQuery({ ...base, redirect_uri: evil }))],
      ["a client ID with a forged signature", await http(lp, "GET", authorizeQuery({ ...base, client_id: forged }))],
      ["a client ID with another redirect list and the signature of another client ID", await http(lp, "GET", authorizeQuery({ ...base, client_id: otherPayload, redirect_uri: evil }))],
    ] as const;
    for (const [label, reply] of pages) ensure(reply.status === 400 && !reply.headers.location && reply.type.startsWith("text/html"), `${label}: ${reply.status} ${reply.headers.location}`);
    const backs = [
      ["no code_challenge", { ...base, code_challenge: "" }, "invalid_request"],
      ["code_challenge_method plain", { ...base, code_challenge_method: "plain" }, "invalid_request"],
      ["no state", { ...base, state: "" }, "invalid_request"],
      ["a resource of another server", { ...base, resource: `https://evil.example/mcp/notes/${conn}` }, "invalid_target"],
      ["no resource", { ...base, resource: "" }, "invalid_target"],
      ["a resource that is not a door", { ...base, resource: `${PUBLIC_ADDRESS}/agents/notes` }, "invalid_target"],
    ] as const;
    const seenBefore = stubSeen.filter(item => item.endsWith("/authorize")).length;
    for (const [label, values, error] of backs) {
      const reply = await http(lp, "GET", authorizeQuery(values));
      const to = reply.headers.location ? new URL(String(reply.headers.location)) : undefined;
      ensure(reply.status === 302 && to && `${to.origin}${to.pathname}` === CLAUDE && to.searchParams.get("error") === error && !to.searchParams.get("code"), `${label}: ${reply.status} ${reply.headers.location}`);
    }
    ensure(stubSeen.filter(item => item.endsWith("/authorize")).length === seenBefore, "a refused authorize reached the issuer");
    note(`POST /oauth/register with ${evil}, with ${CLAUDE} and ${evil}, and with no redirect: 400 invalid_redirect_uri.`);
    note(`GET /oauth/authorize with ${pages.map(([label]) => label).join(", ")}: 400, a plain page, no redirect.`);
    note(`With ${backs.map(([label, , error]) => `${label} (${error})`).join(", ")}: the browser goes back to ${CLAUDE} with the error and no code, and never to the issuer.`);
  });

  const liveCodes = () => existsSync(storeFile("codes")) ? Object.values<any>(json(storeFile("codes"))).filter(item => item.exp > Date.now()).length : 0;
  await check(24, async note => {
    const client = await registerClient(), { challenge } = pkce(), resource = `${PUBLIC_ADDRESS}/mcp/notes/${conn}`;
    const codesBefore = liveCodes();
    const stranger = await signIn({ email: "stranger@example.com", verified: true }, client, resource, challenge);
    ensure(stranger.last.status === 403 && !stranger.code && /stranger@example\.com is not allowed/.test(stranger.last.body), `a stranger: ${stranger.last.status} ${stranger.last.body.slice(0, 300)}`);
    const unverified = await signIn({ email: "owner@example.com", verified: false }, client, resource, challenge);
    ensure(unverified.last.status === 403 && !unverified.code && /not verified/.test(unverified.last.body), `not verified: ${unverified.last.status}`);
    const bad: string[] = [];
    for (const tweak of ["signature", "aud", "nonce"] as const) {
      const reply = await signIn({ email: "owner@example.com", verified: true, tweak }, client, resource, challenge);
      ensure(reply.last.status === 400 && !reply.code, `the tweak ${tweak}: ${reply.last.status} ${reply.last.body.slice(0, 300)}`);
      bad.push(`${tweak}: "${firstP(reply.last.body)}"`);
    }
    const unknownState = await http(lp, "GET", "/oauth/callback?code=x&state=not-a-state");
    ensure(unknownState.status === 400 && !unknownState.headers.location, `an unknown state: ${unknownState.status}`);
    const good = await signIn({ email: "owner@example.com", verified: true }, client, resource, challenge);
    ensure(good.code, "the good sign-in got no code");
    const replay = await http(lp, "GET", good.callbackPath);
    ensure(replay.status === 400 && !replay.headers.location, `the same callback two times: ${replay.status} ${replay.headers.location}`);
    const codesAfter = liveCodes();
    ensure(codesAfter === codesBefore + 1, `the live codes: ${codesBefore} before, ${codesAfter} after`);
    note(`stranger@example.com: 403, the page says "${firstP(stranger.last.body)}"`);
    note(`owner@example.com with email_verified false: 403, "${firstP(unverified.last.body)}"`);
    note(`An id_token with a wrong ${bad.join("; ")}. All 400, no code.`);
    note("A callback with an unknown state: 400. The same callback a second time: 400. Only the one good sign-in made a code.");
  });

  await check(25, async note => {
    const resource = `${PUBLIC_ADDRESS}/mcp/notes/${conn}`;
    const codeFor = async (client: string) => {
      const keys = pkce(), done = await signIn({ email: "owner@example.com", verified: true }, client, resource, keys.challenge);
      ensure(done.code, "no code");
      return { code: done.code!, verifier: keys.verifier };
    };
    const client = await registerClient(), otherClient = await registerClient();
    const results: string[] = [];
    const refused = (label: string, reply: Reply, error = "invalid_grant") => {
      ensure(reply.status === (error === "invalid_client" ? 401 : 400) && reply.json?.error === error && !reply.json?.access_token, `${label}: ${reply.status} ${reply.body}`);
      results.push(`${label}: ${reply.status} ${reply.json.error}`);
    };
    const a = await codeFor(client);
    refused("a wrong verifier", await exchange(client, a.code, pkce().verifier));
    refused("the same code after the wrong verifier", await exchange(client, a.code, a.verifier));
    const b = await codeFor(client);
    const okB = await exchange(client, b.code, b.verifier);
    ensure(okB.status === 200, `the first use: ${okB.status} ${okB.body}`);
    refused("a code used two times", await exchange(client, b.code, b.verifier));
    const c = await codeFor(client);
    const codes = json(storeFile("codes"));
    ensure(codes[sha(c.code)], "the code is not in the store by its hash");
    codes[sha(c.code)].exp = Date.now() - 1000;
    writeFileSync(storeFile("codes"), JSON.stringify(codes, null, 2));
    refused("a code older than 60 seconds", await exchange(client, c.code, c.verifier));
    const d = await codeFor(client);
    refused("another redirect_uri", await exchange(client, d.code, d.verifier, { redirect_uri: "https://claude.com/api/mcp/auth_callback" }));
    const e = await codeFor(client);
    refused("another client", await exchange(otherClient, e.code, e.verifier));
    const f = await codeFor(client);
    refused("another resource", await exchange(client, f.code, f.verifier, { resource: `${PUBLIC_ADDRESS}/mcp/other/${otherConn}` }));
    const g = await codeFor(client);
    refused("a client that gcontext did not sign", await exchange("not-a-client", g.code, g.verifier), "invalid_client");
    note(`${results.join("; ")}. The first use of a good code: 200.`);
    note("The old code is a real code whose time in oauth-codes.json is set 1 second in the past: the store keeps it by its SHA-256 hash.");
  });

  await check(26, async note => {
    const a = await connect("notes", conn), b = await connect("other", otherConn);
    const tried = [
      `${await same401("POST", door("other", otherConn), bearer(a.access))} with a token of notes`,
      `${await same401("POST", door("notes", connRead), bearer(a.access))} with a token of notes/${conn}`,
      `${await same401("POST", door("notes", conn), bearer(b.access))} with a token of other`,
    ];
    ensure(names(await toolsOf(lp, door("other", otherConn), bearer(b.access))).includes("report"), "the token of other does not open other");
    const cross = await refresh(a.client, a.refreshToken, { resource: `${PUBLIC_ADDRESS}/mcp/other/${otherConn}` });
    ensure(cross.status === 400 && cross.json?.error === "invalid_grant", `a refresh for another door: ${cross.status} ${cross.body}`);
    const stolen = await refresh(b.client, a.refreshToken);
    ensure(stolen.status === 400 && stolen.json?.error === "invalid_grant", `a refresh with another client: ${stolen.status} ${stolen.body}`);
    note(`The same 401 for: ${tried.join("; ")}. The token of other opens other.`);
    note("A refresh of the token of notes with the resource of other, or by the client of other: 400 invalid_grant.");
  });

  await check(28, async note => {
    const start = await connect("notes", conn);
    const first = await refresh(start.client, start.refreshToken);
    const crossed = await refresh(start.client, start.refreshToken);
    ensure(first.status === 200 && crossed.status === 200, `the refresh and the crossed refresh: ${first.status} ${crossed.status} ${crossed.body}`);
    note("A refresh, then the same refresh token again at once (two refreshes that cross): both 200, each with new tokens.");
    await sleep(10_500);
    const late = await refresh(start.client, start.refreshToken);
    ensure(late.status === 400 && late.json?.error === "invalid_grant", `the used token after 10.5 seconds: ${late.status} ${late.body}`);
    const dead = await refresh(start.client, "not-a-refresh-token");
    ensure(dead.status === 400 && dead.json?.error === "invalid_grant", `an unknown refresh token: ${dead.status} ${dead.body}`);
    const next = await refresh(start.client, crossed.json.refresh_token);
    ensure(next.status === 200, `the refresh token of the crossed refresh: ${next.status} ${next.body}`);
    note(`The used refresh token 10.5 seconds later: ${late.status} ${late.json.error}. An unknown refresh token: ${dead.status} ${dead.json.error}. The new refresh token still works.`);
  });

  let kept: { client: string; access: string; refreshToken: string } | undefined;
  await check(29, async note => {
    const doomed = "d4o5o6m7e8d9a0b1c2d3e4f5g6h7i8j9";
    const reg = await register(tailD, "notes", { id: doomed, client: "connector", does: "both" });
    ensure(reg.status === 200, `the register: ${reg.status} ${reg.body}`);
    const tokens = await connect("notes", doomed);
    ensure(names(await toolsOf(lp, door("notes", doomed), bearer(tokens.access))).includes("read"), "the new door does not open");
    const removed = await http(tailD, "DELETE", `/agents/notes/${doomed}`);
    ensure(removed.status === 200, `the remove: ${removed.status} ${removed.body}`);
    const grants = Object.values<any>(json(storeFile("tokens"))).filter(grant => grant.agent === doomed);
    await same401("POST", door("notes", doomed), bearer(tokens.access));
    const again = await refresh(tokens.client, tokens.refreshToken);
    ensure(!grants.length && again.status === 400 && again.json?.error === "invalid_grant", `after the remove: ${grants.length} grants; refresh ${again.status} ${again.body}`);
    // The same name registered again does not bring the old tokens back.
    await register(tailD, "notes", { id: doomed, client: "connector", does: "both" });
    await same401("POST", door("notes", doomed), bearer(tokens.access));
    kept = await connect("notes", conn);
    note(`DELETE /agents/notes/${doomed} on the tailnet port: ${removed.status}. Then its access token gets the 401, its refresh token gets 400 invalid_grant, and oauth-tokens.json has no grant of it. After a new register of the same name, the old token still gets the 401.`);
  });

  await stopServe(serveD);
  serveD2 = await startServe({ ...loginEnv, GCONTEXT_PUBLIC_PORT: String(portD) });
  for (let i = 0; i < 100 && !(await answers(portD)); i++) await sleep(100);

  await check(30, async note => {
    ensure(kept, "check 29 gave no token");
    const tools = await toolsOf(lp, door("notes", conn), bearer(kept!.access));
    ensure(names(tools).includes("report"), `the token after the restart: ${names(tools).join(", ")}`);
    const renewed = await refresh(kept!.client, kept!.refreshToken);
    ensure(renewed.status === 200, `the refresh after the restart: ${renewed.status} ${renewed.body}`);
    const again = await http(lp, "GET", authorizeQuery({ response_type: "code", client_id: kept!.client, redirect_uri: CLAUDE, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "s", resource: `${PUBLIC_ADDRESS}/mcp/notes/${conn}` }));
    ensure(again.status === 302 && String(again.headers.location).startsWith(`${STUB}/authorize?`), `the client ID of before the restart: ${again.status} ${again.headers.location}`);
    note(`After a restart of gcontext serve on the same data folder: the access token of before opens the door (${names(tools).join(", ")}), its refresh token gives new tokens, and the client ID of before still passes the authorize.`);
  });

  await check(31, async note => {
    const output = `${serveD!.output()}\n${serveD2!.output()}\n${outputE}`;
    const found = [...secrets].filter(value => value && output.includes(value));
    ensure(!found.length, `the output holds ${found.length} secrets`);
    ensure(!/Bearer |authorization|\/oauth\/callback\?|code=|state=/i.test(output), `the output: ${output.slice(0, 800)}`);
    const stores = ["key", "codes", "tokens"].map(key => read(storeFile(key))).join("\n");
    const raw = [...secrets].filter(value => value && stores.includes(value));
    ensure(!raw.length, `the store holds ${raw.length} tokens, codes, or secrets as they are`);
    const mode = (statSync(storeFile("tokens")).mode & 0o777).toString(8);
    ensure(mode === "600", `the mode of oauth-tokens.json: ${mode}`);
    note(`${secrets.size} secrets of this run (each access token, refresh token, code of gcontext, code of the stub, and the client secret): none in the output of the three login starts, and no line with Bearer, Authorization, code=, state=, or a callback query.`);
    note(`The output of the login starts:\n${output.split("\n").filter(line => line.includes("public listener")).map(line => line.trim()).join("\n")}`);
    note(`.server/oauth-codes.json and oauth-tokens.json hold only SHA-256 hashes: no token and no code of the run as it is. oauth-tokens.json has the mode ${mode}.`);
  });

  await check(18, async note => {
    ensure(!existsSync(claudeCalls), `the fake claude command got calls: ${read(claudeCalls)}`);
    ensure(realStamp() === realBefore, `the data folder of the developer changed: ${realBefore} then ${realStamp()}`);
    note(`GCONTEXT_DATA_DIR=${data}, HOME=${home}, GCONTEXT_MODEL_PROVIDER=stub with no answers. The fake claude command got no call. ~/.gcontext did not change.`);
  });
} catch (error) {
  log.push({ stopped: message(error) });
  for (let n = 1; n <= TOTAL; n++) if (!results.has(n)) results.set(n, { ok: false, notes: [], error: `the proof stopped: ${message(error)}` });
} finally {
  for (const serve of [serveA, serveC, serveB, serveE, serveD, serveD2]) await stopServe(serve);
  stubServer?.close();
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
  "# Connector proof",
  "",
  "Repeat: `npm run e2e:connector` (`tsx tests/e2e/connector.ts`). Exit 0 only when every check passes.",
  "",
  "Phase A and phase B of the client \"Chat app, connector\": the public listener of `gcontext serve` with no login (checks 1 to 18), the declared fields `public` and `doorSend`, the tool `report` of the door, the client folder `clients/connector/`, and the login of the public listener (checks 19 to 31: OAuth for the chat app, with a stub OpenID Connect issuer that the proof runs on a local port). The real CLI runs `gcontext serve` six times on free ports of 127.0.0.1 with one temporary data folder. The calls are plain HTTP requests, with the JSON-RPC of an MCP client. A fake claude command records any call. No model call. No network call outside 127.0.0.1.",
  "",
  "The ways phase A and phase B can fail are at the top of tests/e2e/connector.ts, written before the code. Each check names the ways that it covers.",
  "",
  `## Latest run: ${passed} of ${TOTAL} checks pass`,
  "",
  ...latest,
  "",
  `Run files: ${run}. commands.json holds each command, request, and answer.`,
  "",
].join("\n");
write(join(repo, "tests/e2e/artifacts/connector.md"), artifact);
console.log(`\n${passed} of ${TOTAL} checks pass. Artifact: tests/e2e/artifacts/connector.md`);
process.exitCode = passed === TOTAL ? 0 : 1;
