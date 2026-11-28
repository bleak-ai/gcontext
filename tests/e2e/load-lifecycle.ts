// CLI installation and native hook proof. Failure cases precede code in the load-trials decision.
import "./on-path.js";
import { hookLine } from "./hook-line.js";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repo = resolve(".");
const run = mkdtempSync(join(tmpdir(), "gcontext-load-'$-"));
const data = join(run, "data"), project = join(run, "project"), handbook = join(run, "handbook"), name = "trial";
for (const path of [join(data, name), join(project, ".claude"), join(handbook, "product")]) mkdirSync(path, { recursive: true });
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_DATA_DIR: data };
writeFileSync(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project } }));
writeFileSync(join(handbook, "index.md"), "# Trial\nRead product files for payment facts.\n");
writeFileSync(join(handbook, "product/a.md"), "# Payments\nKeep paid access.\n");
writeFileSync(join(handbook, "product/b.md"), "# Access\nUse the recorded expiry.\n");
const settingsFile = join(project, ".claude/settings.local.json");
const prior = { permissions: { allow: ["Read"] }, statusLine: { type: "command", command: "echo previous" },
  hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo keep" }] }], Stop: [{ hooks: [{ type: "command", command: "echo stop" }] }] } };
writeFileSync(settingsFile, JSON.stringify(prior));
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const cli = (...args: string[]) => spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "load", name, ...args], { env, encoding: "utf8" });
const configFile = join(data, name, "load/config.json");
const event = (extra: object = {}) => ({ session_id: "session/with spaces", cwd: project, hook_event_name: "SessionStart", source: "startup", ...extra });
const hook = (input: object, flags: string[] = []) => spawnSync(process.execPath, [join(repo, "bin/gcontext-load.js"), "--config", configFile, ...flags],
  { env, input: JSON.stringify(input), encoding: "utf8" });
const checkRows: string[] = [];
const check = (label: string, condition: unknown) => { if (!condition) throw new Error(label); checkRows.push(label); };
let failure: string | undefined;
try {
  const before = readFileSync(settingsFile, "utf8");
  check("Preview writes no settings", cli("--mode", "tree", "--preview").status === 0 && readFileSync(settingsFile, "utf8") === before);
  check("Tree enables through the CLI", cli("--mode", "tree").status === 0);
  const configured = json(settingsFile);
  check("Enable preserves hooks, permissions, and the existing status line", configured.hooks.Stop[0].hooks[0].command === "echo stop"
    && configured.hooks.SessionStart[0].hooks[0].command === "echo keep" && configured.permissions.allow[0] === "Read" && configured.statusLine.command === "echo previous");
  const installed = configured.hooks.SessionStart.at(-1).hooks[0].command;
  const native = spawnSync(installed, { shell: true, env, input: JSON.stringify(event()), encoding: "utf8" });
  check("Installed shell command works with spaces, quotes, and dollar signs in paths", native.status === 0 && JSON.parse(native.stdout).hookSpecificOutput.additionalContext.includes("# Trial"));
  check("Installed shell command holds no path of Node or of this checkout", installed === hookLine("SessionStart", name));
  // The command of an installation of before 2026-11-23: absolute paths, quoted.
  const word = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
  const older = `${word(process.execPath)} ${word(join(repo, "bin/gcontext-load.js"))} --config ${word(configFile)}`;
  const old = spawnSync(older, { shell: true, env: { ...env, GCONTEXT_DATA_DIR: "" }, input: JSON.stringify(event({ session_id: "older" })), encoding: "utf8" });
  check("The command of an earlier installation works with spaces, quotes, and dollar signs in paths", old.status === 0 && JSON.parse(old.stdout).hookSpecificOutput.additionalContext.includes("# Trial"));
  const asInstalled = json(settingsFile), config = json(configFile);
  for (const groups of Object.values(asInstalled.hooks) as any[]) for (const group of groups) for (const handler of group.hooks) if (String(handler.command).startsWith("gcontext hook")) handler.command = older + (handler.command.includes("PreToolUse") ? " --guard" : "");
  writeFileSync(settingsFile, JSON.stringify(asInstalled)); writeFileSync(configFile, JSON.stringify({ ...config, installedHookCommand: older }));
  check("--check passes for an earlier installation", cli("--check").status === 0);
  const updated = cli("--mode", "tree");
  check("Enabling over an earlier installation replaces each of its commands", updated.status === 0 && !readFileSync(settingsFile, "utf8").includes("gcontext-load.js")
    && json(settingsFile).hooks.SessionStart.length === 2 && json(configFile).installedHookCommand === "gcontext hook");
  check("Show finds a session with an encoded ID", cli("--show").stdout.includes("index.md [full]"));
  check("Enabling twice keeps one owned hook", cli("--mode", "tree").status === 0 && json(settingsFile).hooks.SessionStart.length === 2);
  check("Switch to status installs the status command", cli("--mode", "status").status === 0 && json(settingsFile).statusLine.command === `gcontext hook status ${name}`);
  check("Switch to focus keeps a status report and preserves the old command", cli("--mode", "focus").status === 0
    && json(settingsFile).statusLine.refreshInterval === 1 && json(configFile).previousStatusLine.command === "echo previous");
  check("Switch to tree restores the old status line", cli("--mode", "tree").status === 0 && json(settingsFile).statusLine.command === "echo previous");
  check("Mode switch keeps one owned hook", json(settingsFile).hooks.SessionStart.length === 2);
  cli("--mode", "status");
  const changed = json(settingsFile); changed.statusLine = { type: "command", command: "echo user-change" }; changed.permissions.deny = ["Write"];
  writeFileSync(settingsFile, JSON.stringify(changed));
  check("Disable keeps later user edits", cli("--off").status === 0 && json(settingsFile).statusLine.command === "echo user-change"
    && json(settingsFile).permissions.deny[0] === "Write");
  check("Disable removes only owned hooks", json(settingsFile).hooks.SessionStart.length === 1 && json(settingsFile).hooks.Stop.length === 1);
  check("Stale hook commands do nothing after disable", hook(event()).stdout.trim() === "{}");
  cli("--mode", "tree");
  const read = (path: string, content: string) => event({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: path },
    tool_response: { type: "text", file: { filePath: path, content, startLine: 1, numLines: 2, totalLines: 2 } } });
  const parallel = (input: object): Promise<string> => new Promise((done, reject) => {
    const child = spawn(process.execPath, [join(repo, "bin/gcontext-load.js"), "--config", configFile], { env, stdio: ["pipe", "pipe", "pipe"] });
    let output = ""; child.stdout.on("data", value => output += String(value)); child.on("error", reject); child.on("close", () => done(output));
    child.stdin.end(JSON.stringify(input));
  });
  await Promise.all([parallel(read(join(handbook, "product/a.md"), "# Payments\nKeep paid access.")),
    parallel(read(join(handbook, "product/b.md"), "# Access\nUse the recorded expiry."))]);
  const tree = cli("--show", "--session", "session/with spaces").stdout;
  check("Parallel reads keep both records", tree.includes("a.md [full]") && tree.includes("b.md [full]"));
  const outside = join(run, "outside.md"); writeFileSync(outside, "# Outside\nPrivate text.\n");
  symlinkSync(outside, join(handbook, "outside.md"));
  check("An outside file cannot enter the record", hook(read(outside, "# Outside\nPrivate text.")).stdout.trim() === "{}");
  check("A link outside the handbook cannot enter the record", hook(read(join(handbook, "outside.md"), "# Outside\nPrivate text.")).stdout.trim() === "{}");
  check("A different project gets no context", hook(event({ cwd: run })).stdout.trim() === "{}");
  const failed = read(join(handbook, "product/a.md"), "# Payments\nKeep paid access.") as any;
  failed.tool_response.is_error = true;
  check("Failed native reads add no evidence", hook(failed).stdout.trim() === "{}");
  check("Unknown read result formats add no evidence", hook(event({ hook_event_name: "PostToolUse", tool_name: "Read", tool_input: { file_path: join(handbook, "product/a.md") }, tool_response: "unknown" })).stdout.trim() === "{}");
  hook(event({ source: "resume" }));
  const resumed = cli("--show").stdout;
  check("Resume marks old reads earlier and supplies the index again", resumed.includes("a.md [earlier]") && resumed.includes("index.md [full]"));
  const invalid = spawnSync(process.execPath, [join(repo, "bin/gcontext-load.js"), "--config", configFile], { env, input: "bad JSON", encoding: "utf8" });
  check("Bad hook input reports a failure without blocking", invalid.status === 0 && typeof JSON.parse(invalid.stdout).systemMessage === "string");
  writeFileSync(settingsFile, "not JSON");
  check("Malformed settings are not overwritten", cli("--mode", "focus").status !== 0 && readFileSync(settingsFile, "utf8") === "not JSON");
  writeFileSync(settingsFile, JSON.stringify(prior));
  writeFileSync(join(data, name, "settings.json"), JSON.stringify({ handbook, reader: { name: "package", location: join(run, "inbox") } }));
  check("A reader without load support gives a clear error", cli("--mode", "tree").stderr.includes("does not support the read display"));
  check("No handbook file changed", readFileSync(join(handbook, "product/a.md"), "utf8") === "# Payments\nKeep paid access.\n");
} catch (error) { failure = String(error); process.exitCode = 1; }
const artifact = ["# Load lifecycle proof", "", "Run: `node --import tsx tests/e2e/load-lifecycle.ts`.", "", "Native CLI and hook processes. No model calls. No browser checks.", "",
  ...checkRows.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), "", `Temporary run: ${run}`, ""].join("\n");
writeFileSync(join(repo, "tests/e2e/artifacts/load-lifecycle.md"), artifact);
console.log(artifact);
