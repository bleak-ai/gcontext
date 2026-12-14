import { strict as assert } from "node:assert";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { agents, fixture, proof, repo, rootGuide } from "./setup-fixture.js";
import { marked, messages } from "../../src/local/messages.js";
import { freeRange, alive } from "./view-fixture.js";
const say = messages(new URL("../../src/cli/setup/texts.md", import.meta.url));
const shared = messages(new URL("../../src/local/messages.md", import.meta.url));
const read = (p: string) => readFileSync(p, "utf8");
await proof("connect", async (scope) => {
  const { check, project, root, env, bin, put, run } = scope;
  agents(scope);
  const shim = join(root, "cmux-cli-shims", "abc", "claude");
  put(shim, "#!" + process.execPath + "\nprocess.exit(99)");
  chmodSync(shim, 0o755);
  env.PATH = shim.slice(0, -7) + ":" + env.PATH;
  const stop = (out: string, code: string, fields: Record<string, string> = {}) => {
    const [what, action] = say(code, fields).split("\n");
    const n = code === "NO_UV" ? 1 : 2;
    let text = say("stop-frame", { n, step: n === 1 ? "Start" : "Connect", what, action, done: "Done so far: nothing." });
    if (n === 1) text = text.slice(0, text.lastIndexOf("\n\n"));
    assert.equal(out.trimEnd(), [marked(text), "--- for you ---", say("stop-next"), "Then: end your turn."].join("\n"));
    check(code + " printed its exact stop text", true);
  };
  const uv = join(root, "software/uv");
  renameSync(uv, uv + ".aside");
  stop(run("setup"), "NO_UV");
  renameSync(uv + ".aside", uv);
  const settings = join(env.CLAUDE_CONFIG_DIR!, "settings.json");
  put(settings, "{");
  stop(run("setup yes"), "SETTINGS_BROKEN", { path: settings });
  assert.equal(read(settings), "{");
  put(settings, JSON.stringify({ disableAllHooks: true }));
  stop(run("setup"), "EVENTS_OFF", { agent: "Claude Code", setting: "disableAllHooks", path: settings });
  put(settings, "{}");
  renameSync(join(bin, "claude"), join(bin, "claude.aside"));
  stop(run("setup"), "AGENT_PATH", { agent: "Claude Code", path: shim, install: "npm install -g @anthropic-ai/claude-code" });
  renameSync(join(bin, "claude.aside"), join(bin, "claude"));
  put(join(env.HOME!, "no-worker"), "");
  const helper = run("setup yes");
  stop(helper, "HELPER_START");
  scope.output("Helper start stop", helper);
  renameSync(join(env.HOME!, "no-worker"), join(env.HOME!, "allow-worker"));
  const book = join(project, "handbook");
  chmodSync(book, 0o500);
  try {
    const denied = run("setup");
    stop(denied, "FOLDER_BLOCKED", { folder: "Documents" });
    scope.output("Project folder stop", denied);
  } finally {
    chmodSync(book, 0o700);
  }
  const success = run("setup");
  check(
    "Retry from a read-only folder reaches Read with both background tests passed",
    success.includes("Test with Claude Code: passed.") && success.includes("Test with Codex: passed.") &&
      success.includes("README.md"),
  );
  const inst = JSON.parse(read(join(env.GCONTEXT_DATA_DIR!, ".local/install.json")));
  const plist = read(inst.plist);
  check(
    "The job ran using just the plist environment and the stable executable",
    !plist.includes("cmux-cli-shims") &&
      ["USER", "LOGNAME", "HOME", "PATH", "GCONTEXT_DATA_DIR", "CODEX_HOME", "CLAUDE_CONFIG_DIR"].every((k) =>
        plist.includes("<key>" + k + "</key>")
      ) && inst.agents.claude === join(bin, "claude"),
  );
  // The two Claude Code commands of setup. Then gcontext show through the very line of /gcontext-show, run by /bin/sh as
  // the Bash tool of Claude Code runs it, with a stand-in show-context in a folder of the fixture, named by
  // GCONTEXT_SHOW_CONTEXT_TOOL (the copy that ships with gcontext comes next, so the variable is always set here).
  const commands = join(env.CLAUDE_CONFIG_DIR!, "commands");
  const ownedBy = (receipt: { files: { path: string }[] }, file: string) => receipt.files.some((f) => f.path === file);
  const showLine = read(join(commands, "gcontext-show.md")).match(/`([^`]+)`/)?.[1] ?? "";
  check("Setup writes /gcontext and /gcontext-show with the command of this install, and its receipt owns both",
    read(join(commands, "gcontext.md")).includes(" 'captures'`") && showLine.startsWith("'" + inst.node + "' '" + inst.cli + "'") &&
      showLine.endsWith(" 'show'") && ownedBy(inst, join(commands, "gcontext.md")) && ownedBy(inst, join(commands, "gcontext-show.md")));
  const tools = join(root, "show-tools"), calls = join(root, "show-calls");
  const standIn = (body: string) => {
    put(join(tools, "bin", "show-context.mjs"), "import { appendFileSync } from 'node:fs';\nappendFileSync(" + JSON.stringify(calls) +
      ", process.argv.slice(2).join(' ') + '\\n');\n" + body + "\n");
  };
  const callCount = () => existsSync(calls) ? read(calls).trim().split("\n").length : 0;
  const show = (extra: Record<string, string | undefined>) => {
    const merged: Record<string, string | undefined> = { ...env, GCONTEXT_SHOW_CONTEXT_TOOL: tools, ...extra };
    const r = spawnSync("/bin/sh", ["-c", showLine], {
      cwd: project, encoding: "utf8", env: Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined)) as NodeJS.ProcessEnv,
    });
    const out = (r.stdout + r.stderr).trim();
    scope.output("/gcontext-show (" + Object.entries(extra).map(([k, v]) => k + "=" + (v === undefined ? "(none)" : k === "GCONTEXT_SHOW_CONTEXT_TOOL" ? "(no show-context)" : v)).join(", ") + ")", out);
    return { code: r.status, out };
  };
  standIn("console.log('show-context: 12 reads, 3400 tokens · ' + process.argv[2].slice(0, 8) + ' · http://127.0.0.1:4555/ · /tmp/report.html');");
  const named = show({ CLAUDE_CODE_SESSION_ID: "5e1d0c2a-named" });
  check("gcontext show takes the session from CLAUDE_CODE_SESSION_ID and answers with the address of show-context",
    named.code === 0 && named.out === shared("show-open", { url: "http://127.0.0.1:4555/" }) && read(calls) === "5e1d0c2a-named\n");
  const none = show({ CLAUDE_CODE_SESSION_ID: undefined });
  check("With no session, gcontext show says so in one line, ends with 1, and does not start show-context",
    none.code === 1 && none.out === shared("show-no-session") && callCount() === 1);
  // A session file of a process that ended, whose number the system gave to this process: its startedAt is days before
  // the start of this process. gcontext show must not take it.
  const started = Math.round(Date.now() - process.uptime() * 1000);
  const sessionFile = join(env.CLAUDE_CONFIG_DIR!, "sessions", process.pid + ".json");
  put(sessionFile, JSON.stringify({ pid: process.pid, sessionId: "9c4d-stale", startedAt: started - 3 * 86400000 }));
  const stale = show({ CLAUDE_CODE_SESSION_ID: undefined });
  check("A stale session file of a reused process number is skipped: gcontext show says that it found no session",
    stale.code === 1 && stale.out === shared("show-no-session") && !read(calls).includes("9c4d-stale"));
  put(sessionFile, JSON.stringify({ pid: process.pid, sessionId: "9c4d-nostart" }));
  const nostart = show({ CLAUDE_CODE_SESSION_ID: undefined });
  check("A session file with no start time is skipped too", nostart.code === 1 && !read(calls).includes("9c4d-nostart"));
  // Claude Code writes startedAt in the first seconds of its process.
  put(sessionFile, JSON.stringify({ pid: process.pid, sessionId: "7a2b-walked", startedAt: started + 2000 }));
  const walked = show({ CLAUDE_CODE_SESSION_ID: undefined });
  check("With no variable, gcontext show finds the session file of a Claude Code process above it, when its start time fits",
    walked.code === 0 && read(calls).endsWith("7a2b-walked\n"));
  standIn("console.log('show-context: 1 reads, 10 tokens · walked · http://127.0.0.1:4555/ · /tmp/report.html');\nconsole.log('show-context: no browser opened. Open this: http://127.0.0.1:4555/');");
  const closed = show({ CLAUDE_CODE_SESSION_ID: "5e1d0c2a-named" });
  check("When show-context opens no browser, gcontext show does not say that the page is open",
    closed.code === 0 && closed.out === shared("show-closed", { url: "http://127.0.0.1:4555/" }));
  standIn("console.log('show-context: session not found: ' + process.argv[2]); process.exitCode = 1;");
  const failed = show({ CLAUDE_CODE_SESSION_ID: "5e1d0c2a-named" });
  check("When the installed show-context fails, gcontext show gives its reason and does not ask if it is installed",
    failed.code === 1 && failed.out === shared("show-failed", { reason: "session not found: 5e1d0c2a-named" }) && !/installed/i.test(failed.out));
  const callsBefore = callCount();
  const missing = show({ CLAUDE_CODE_SESSION_ID: "5e1d0c2a-named", GCONTEXT_SHOW_CONTEXT_TOOL: join(root, "no-show-tool") });
  check("With no show-context in this install, gcontext show says so and how to install gcontext again",
    missing.code === 1 && missing.out === shared("show-missing") && callCount() === callsBefore);
  const projectKey = readdirSync(join(env.GCONTEXT_DATA_DIR!, ".local/projects"))[0]!;
  const p = JSON.parse(read(join(env.GCONTEXT_DATA_DIR!, ".local/projects", projectKey, "project.json")));
  const changes = join(env.GCONTEXT_DATA_DIR!, p.name, "changes");
  const recorded = readdirSync(changes).flatMap((k) => {
    const f = join(changes, k, "change.json");
    return existsSync(f) ? [JSON.parse(read(f))] : [];
  });
  check(
    "The test change was undone and its page is gone",
    recorded.length === 1 && !!recorded[0].undone && !existsSync(join(book, "capture-test.md")),
  );
  const viewerChanges = execFileSync(process.execPath, ["--input-type=module", "-e",
    'const {workspaceAction} = await import(process.argv[1]); const view = await workspaceAction("home", {instance:process.argv[2]}); console.log(JSON.stringify(view.changes));',
    join(repo, "dist/actions.js"), p.name], { cwd: project, env, encoding: "utf8" });
  check("The CLI log and the built viewer omit the helper's undone test change",
    JSON.parse(viewerChanges).length === 0 && run(["log", p.name, "--all"]).includes("No capture"));
  const other = fixture();
  agents(other);
  other.env.GCONTEXT_TEST_TIMEOUT_MS = "1000";
  const mode = join(other.env.HOME!, "claude-mode");
  // A /gcontext-show of the person: setup never writes over a command file that it did not write.
  const userShow = join(other.env.CLAUDE_CONFIG_DIR!, "commands/gcontext-show.md"), userText = "Open my own page of this session.\n";
  other.put(userShow, userText);
  other.put(mode, "out");
  stop(other.run("setup yes"), "SIGN_IN", { agent: "Claude Code", program: "claude", loginCommand: "/login" });
  other.put(mode, "sleep");
  const failedCall = other.run("setup");
  scope.output("Failed Claude Code test", failedCall);
  stop(failedCall, "NO_ANSWER", {
    agent: "Claude Code",
    reason: "no answer in 90 seconds",
    log: join(other.env.GCONTEXT_DATA_DIR!, ".local/setup-error.txt"),
  });
  other.put(mode, "");
  other.put(join(other.env.HOME!, "codex-mode"), "out");
  assert(other.run("setup").includes("Test with Codex: failed, see the end."));
  const otherBook = join(other.project, "handbook");
  other.put(join(otherBook, "index.md"), rootGuide(otherBook, "Campaign review"));
  other.put(
    join(otherBook, "references/setup-report.md"),
    read(join(otherBook, "references/setup-report.md")).replace(
      "| README.md | | | |",
      "| README.md | current | product/overview.md | Overview. |",
    ) + "None.",
  );
  other.put(join(otherBook, "product/overview.md"), read(join(other.project, "README.md")));
  other.put(join(otherBook, "product/index.md"), "[Overview](overview.md): Review.");
  const ready = other.run("setup check");
  check(
    "The other agent's failed sign-in reaches Ready with its own action",
    ready.includes("**Codex is not connected yet.** Codex is not signed in for the helper.") &&
      ready.includes("Run `codex` in a terminal"),
  );
  other.put(join(other.env.HOME!, "codex-mode"), "");
  const receipt = join(other.env.GCONTEXT_DATA_DIR!, ".local/install.json");
  check("Setup keeps the /gcontext-show file of the person as it is and does not own it",
    read(userShow) === userText && !ownedBy(JSON.parse(read(receipt)), userShow) && ownedBy(JSON.parse(read(receipt)), join(dirname(userShow), "gcontext.md")));
  // An install from before /gcontext-show: its receipt has no gcontext-show.md, and the file is not there. The next
  // setup in a project writes it.
  renameSync(userShow, join(other.root, "user-gcontext-show.md"));
  const refreshed = other.run("setup");
  const later = JSON.parse(read(receipt));
  check("An install from before gets /gcontext-show at the next setup, owned by its receipt",
    refreshed.includes("Test with Claude Code: passed.") && read(userShow).includes(" 'show'`") &&
      later.files.some((f: { path: string; before: string | null }) => f.path === userShow && f.before === null));
  renameSync(receipt, receipt + ".aside");
  const status = other.run("setup");
  const adopted = JSON.parse(read(receipt));
  check("Setup adopts its shortcuts, plist and hook commands after losing the receipt",
    status.includes("Test with Claude Code: passed. Test with Codex: passed.") && ownedBy(adopted, userShow) &&
    adopted.files.every((file: { path: string; before: string | null; commands?: Record<string, string> }) => {
      if (!file.commands) return file.before === null;
      const hooks = JSON.parse(read(file.path)).hooks;
      return Object.entries(file.commands).every(([event, command]) =>
        hooks[event].flatMap((group: { hooks: { command: string }[] }) => group.hooks).filter((entry: { command: string }) =>
          entry.command.endsWith(command.slice(command.indexOf("'local-event'")))).length === 1) &&
        !file.before?.includes("'local-event'");
    }));
  const home = other.env.HOME!, state = join(other.env.GCONTEXT_DATA_DIR!, ".local");
  const bookState = join(state, "projects", readdirSync(join(state, "projects"))[0]!);
  const id = randomUUID(), time = new Date().toISOString(), text = "Delivery receipts identify the publishing channel.";
  other.put(join(home, "no-worker"), "");
  other.put(join(home, "claude-mode"), "wait-for-setup");
  other.put(join(home, "sentence"), text);
  other.put(join(bookState, "queue", id + ".json"), JSON.stringify({
    id, time, start: time, session: id, host: "claude", parts: [{ text, origin: "line:1", kind: "user", at: time }],
  }));
  const concurrent = join(home, "Documents/another-project");
  other.put(join(concurrent, "README.md"), "Another campaign.");
  execFileSync("git", ["init", "-q"], { env: other.env, cwd: concurrent });
  const job = JSON.parse(execFileSync("/usr/bin/plutil", ["-convert", "json", "-o", "-", adopted.plist], { encoding: "utf8" }));
  const service = spawn(job.ProgramArguments[0], job.ProgramArguments.slice(1), { env: { ...job.EnvironmentVariables, GCONTEXT_DOOR_PORT: String(await freeRange()) }, stdio: ["ignore", "ignore", "pipe"] });
  let workerError = "";
  service.stderr!.on("data", (chunk) => { workerError += chunk; });
  const exited = new Promise((resolve) => service.once("exit", resolve));
  try {
    const deadline = Date.now() + 15000;
    while (!existsSync(join(home, "capture-waiting")) && service.exitCode === null && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(existsSync(join(home, "capture-waiting")), "The fixture capture must reach its waiting call. " + workerError);
    const during = other.run("setup yes", { cwd: concurrent, env: { GCONTEXT_TEST_START_MS: "8000" } });
    check("The live fixture helper tests a second project while a capture is waiting for its reply",
      during.includes("Test with Claude Code: passed. Test with Codex: passed.") && !existsSync(join(bookState, "results", id + ".json")));
  } finally {
    other.put(join(home, "setup-finished"), "");
    service.kill("SIGTERM");
    await exited;
    assert(!alive(service.pid!));
  }
  const elsewhere = fixture();
  agents(elsewhere);
  const outside = join(elsewhere.root, "marketing-agent");
  renameSync(elsewhere.project, outside);
  elsewhere.put(join(elsewhere.env.HOME!, "no-worker"), "");
  stop(elsewhere.run("setup yes", { cwd: outside }), "HELPER_START");
  renameSync(join(elsewhere.env.HOME!, "no-worker"), join(elsewhere.env.HOME!, "allow-worker"));
  const path = join(outside, "handbook");
  chmodSync(path, 0o500);
  try {
    const denied = elsewhere.run("setup", { cwd: outside });
    stop(denied, "FOLDER_BLOCKED_OTHER", { path });
    scope.output("Other project folder stop", denied);
  } finally { chmodSync(path, 0o700); }
});
