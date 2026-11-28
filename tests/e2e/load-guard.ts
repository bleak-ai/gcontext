// The proof that the agent only reads the handbook: the start text, the guard of the handbook, the setup
// exception, init with hooks and no CLAUDE.md block, --on, --off, --check, and two handbooks in one project. Each case
// of "Failure cases before code" has its checks. The real CLI (node bin/gcontext.js) and the installed hook commands
// run in a temporary run folder with its own home and data folder. The hooks run as Claude Code runs them: through
// /bin/sh, with no gcontext variable and only gcontext and Node on PATH: they find the data folder in the home folder. No model call.
//
//   tsx tests/e2e/load-guard.ts   writes tests/e2e/artifacts/load-guard.md. Exit 0 only when every check passes.
import "./on-path.js";
import { hookLine } from "./hook-line.js";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-guard-")));
const home = join(run, "home"), data = join(home, ".gcontext"), bin = join(run, "bin"), project = join(run, "guard-app");
for (const folder of [home, data, bin, project]) mkdirSync(folder, { recursive: true });
// Doctor gets local test commands. These accept version and login checks only.
for (const name of ["uv", "claude"]) writeFileSync(join(bin, name), `#!${process.execPath}\nif (process.argv.includes('--version')) console.log('${name} test fixture'); else if (process.argv.slice(2).join(' ') === 'auth status') console.log('{"loggedIn":true}'); else process.exit(90);\n`, { mode: 0o755 });
const env: NodeJS.ProcessEnv = {};
for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$)/.test(key)) env[key] = value;
Object.assign(env, { HOME: home, GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "replay", GCONTEXT_ANSWERS: join(run, "no-answers"), NO_COLOR: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` });
mkdirSync(env.GCONTEXT_ANSWERS!, { recursive: true });

const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => existsSync(path) ? readFileSync(path, "utf8") : "";
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const settingsFile = join(project, ".claude/settings.local.json");
const configOf = (name: string) => join(data, name, "load/config.json");

type Row = { label: string; ok: boolean };
type Section = { title: string; rows: Row[] };
const sections: Section[] = [];
let section: Section;
const part = (title: string) => { section = { title, rows: [] }; sections.push(section); };
const check = (label: string, ok: unknown) => { section.rows.push({ label, ok: !!ok }); };
const transcript: string[] = [];
const clean = (text: string) => text.split(run).join("<run>").replaceAll(repo, "<repo>").replaceAll(process.execPath, "<node>");

function cli(cwd: string, ...args: string[]) {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  if (result.error) throw result.error;
  transcript.push(`$ gcontext ${args.join(" ")}  (exit ${result.status})`, ...(result.stdout.trim() ? [result.stdout.trimEnd()] : []), ...(result.stderr.trim() ? [`stderr: ${result.stderr.trimEnd()}`] : []), "");
  return result;
}
// The PATH of a hook: gcontext, as npm link puts it there, and Node.
const hookPath = join(run, "hook-path");
mkdirSync(hookPath); symlinkSync(join(repo, "bin/gcontext.js"), join(hookPath, "gcontext")); symlinkSync(process.execPath, join(hookPath, "node"));
// An installed hook command, as Claude Code runs it.
function installed(command: string, input: object | string) {
  const childEnv: NodeJS.ProcessEnv = { ...env, PATH: hookPath };
  for (const key of Object.keys(childEnv)) if (key.startsWith("GCONTEXT_")) delete childEnv[key];
  const result = spawnSync(command, { shell: "/bin/sh", cwd: project, env: childEnv, input: typeof input === "string" ? input : JSON.stringify(input), encoding: "utf8", timeout: 20000 });
  if (result.error) throw result.error;
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}
const commandOf = (name: string, event = "SessionStart") => hookLine(event, name);
const guardOf = (name: string) => commandOf(name, "PreToolUse");
// The command of an installation of before 2026-11-23, with the paths of Node, of bin/gcontext-load.js, and of the
// configuration.
const earlierOf = (name: string) => `'${process.execPath}' '${join(repo, "bin/gcontext-load.js")}' --config '${configOf(name)}'`;
const start = (name: string, source = "startup", session = `start-${source}`) => {
  const output = installed(commandOf(name), { session_id: session, cwd: project, hook_event_name: "SessionStart", source });
  return (JSON.parse(output.stdout).hookSpecificOutput?.additionalContext ?? "") as string;
};
// One guard call: the output of the installed guard command for a tool and a path.
function guard(name: string, tool: string, path: string, cwd = project, command = guardOf(name)) {
  const key = tool === "NotebookEdit" ? "notebook_path" : "file_path";
  return installed(command, { session_id: "guard", cwd, hook_event_name: "PreToolUse", tool_name: tool, tool_input: { [key]: path, content: "x" } });
}
const asks = (output: { code: number | null; stdout: string; stderr: string }) => {
  if (output.code !== 0 || !output.stdout.trim()) return false;
  const value = JSON.parse(output.stdout);
  const keys = Object.keys(value.hookSpecificOutput ?? {}).sort().join(",");
  return Object.keys(value).join(",") === "hookSpecificOutput" && keys === "hookEventName,permissionDecision,permissionDecisionReason"
    && value.hookSpecificOutput.hookEventName === "PreToolUse" && value.hookSpecificOutput.permissionDecision === "ask"
    && value.hookSpecificOutput.permissionDecisionReason.includes("gcontext proposals");
};
const silent = (output: { code: number | null; stdout: string; stderr: string }) => output.code === 0 && output.stdout === "" && output.stderr === "";
const handlers = (event: string) => (json(settingsFile).hooks?.[event] ?? []).flatMap((group: any) => group.hooks.map((handler: any) => ({ ...handler, matcher: group.matcher })));
const guardsOf = (name: string) => handlers("PreToolUse").filter((handler: any) => handler.command === guardOf(name));
const ownedOf = (name: string) => ["SessionStart", "UserPromptSubmit", "PostToolUse", "PreCompact"].flatMap((event) => handlers(event).filter((handler: any) => handler.command === commandOf(name, event)));
const RULES = ["Read the guide of a folder before you open its files.", "Do not write or change files in the handbook folder.",
  "gcontext reads this session when it ends and adds to the handbook what its rules ask for. The change is accepted by itself: the user sees it with `gcontext`"];
// The third rule of a handbook of before 2026-11-23, whose rules are in the state folder.
const OLD_RULE = "gcontext reads this session when it ends and proposes the changes to the handbook. The user accepts or rejects each change.";
const SETUP = `This handbook is new. Before the first task, offer the user to set it up: read ${join(repo, "skills/gcontext-seed/SKILL.md")} and follow it.`;
const AGENT_SETUP = "This handbook is new. Before the first task, offer the user to set it up: read the output of running `gcontext seed-input --guide` and follow it.";
const handbook = join(project, "handbook");
const samples: { title: string; text: string }[] = [];
let failure: string | undefined;

try {
  // The project before init: an AGENTS.md, and settings of the user with a status command and two hooks.
  write(join(project, "AGENTS.md"), "Use pnpm.\n");
  write(join(project, "src/app.ts"), "export const app = 1;\n");
  const userSettings = { permissions: { allow: ["Read"] }, statusLine: { type: "command", command: "echo mine" },
    hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "echo user-bash" }] }], SessionStart: [{ hooks: [{ type: "command", command: "echo user-start" }] }] } };
  write(settingsFile, JSON.stringify(userSettings));

  part("init installs the hooks and writes no CLAUDE.md block");
  const init = cli(project, "init", "--status-line");
  check("init ends with exit code 0 and its load row says Claude Code hooks (installed)", init.status === 0 && init.stdout.includes("  load       Claude Code hooks (installed)"));
  check("init creates no CLAUDE.md", !existsSync(join(project, "CLAUDE.md")));
  check("AGENTS.md keeps its text and gets the block for Codex, with the setup line", init.stdout.includes("AGENTS.md (block added)")
    && read(join(project, "AGENTS.md")).startsWith("Use pnpm.\n\n<!-- gcontext:begin -->") && read(join(project, "AGENTS.md")).includes(AGENT_SETUP));
  check("the next step is still to open Claude Code, because the first session offers the setup", init.stdout.includes("Next: open Claude Code in this folder. It sets up the handbook with you."));
  check("the install is the read status of --on, with one guard on the file tools", json(configOf("guard-app")).mode === "focus" && guardsOf("guard-app").length === 1
    && guardsOf("guard-app")[0].matcher === "Write|Edit|MultiEdit|NotebookEdit" && ownedOf("guard-app").length === 4);
  check("the hooks, the permissions, and the status command of the user stay", handlers("PreToolUse").some((handler: any) => handler.command === "echo user-bash")
    && handlers("SessionStart").some((handler: any) => handler.command === "echo user-start") && json(settingsFile).permissions.allow[0] === "Read"
    && json(configOf("guard-app")).previousStatusLine.command === "echo mine");

  part("The first session of a new handbook offers the setup, in the start text");
  const first = start("guard-app");
  samples.push({ title: "The start text of a new handbook (read status, startup)", text: first });
  check("the start text has the three rules of use", RULES.every((rule) => first.includes(rule)));
  check("the start text has the root guide of the handbook", first.includes("# guard-app handbook"));
  check("the start text has the setup line with the seed skill, and the exception to rule 2", first.includes(SETUP) && first.includes("the one exception to rule 2"));

  part("The guard lets the seed write while the handbook is new");
  check("a Write into the handbook gives no output while the root index.md holds its blank", silent(guard("guard-app", "Write", join(handbook, "product/overview.md"))));
  check("an Edit of a guide gives no output too", silent(guard("guard-app", "Edit", join(handbook, "product/index.md"))));
  // The seed: its files, then the blank of the root index.md as its last write.
  write(join(handbook, "product/overview.md"), "# Overview\nGuard app is a test project.\n");
  check("a later seed write still passes, before the last write", silent(guard("guard-app", "Write", join(handbook, "plans/first.md"))));
  write(join(handbook, "index.md"), read(join(handbook, "index.md")).replace("{{one sentence: what the project is}}", "Guard app is a test project."));

  part("The new state ends with the last write of the seed");
  check("after the blank is filled, a Write into the handbook asks", asks(guard("guard-app", "Write", join(handbook, "product/overview.md"))));
  const after = start("guard-app", "startup", "after-setup");
  check("the start text after the setup has the rules and no setup line", RULES.every((rule) => after.includes(rule)) && !after.includes("This handbook is new."));
  samples.push({ title: "The guard output for a Write into the handbook", text: guard("guard-app", "Write", join(handbook, "product/overview.md")).stdout.trimEnd() });

  part("The guard finds each path inside the handbook");
  mkdirSync(join(project, "links"), { recursive: true });
  symlinkSync(join(handbook, "product"), join(project, "links/product"));
  symlinkSync(join(handbook, "index.md"), join(project, "links/root.md"));
  symlinkSync(join(handbook, "plans/missing.md"), join(project, "links/dangling.md"));
  symlinkSync(project, join(run, "project-link"));
  const inside: [string, string, string?][] = [
    ["an absolute path", join(handbook, "product/overview.md")],
    ["a relative path from the project", "handbook/product/overview.md"],
    ["a relative path from a subfolder, with ..", "../handbook/plans/new.md", join(project, "src")],
    ["a path with .. in the middle", join(project, "src/../handbook/plans/new.md")],
    ["a new file in a new folder of the handbook", join(handbook, "seo/keywords.md")],
    ["a link to a folder of the handbook", join(project, "links/product/overview.md")],
    ["a link to a file of the handbook", join(project, "links/root.md")],
    ["a link to a missing file of the handbook", join(project, "links/dangling.md")],
    ["a path through a link to the project", join(run, "project-link/handbook/index.md")],
    ["a path with other letter case on a disk that ignores case", join(project, "HANDBOOK/index.md")],
  ];
  const caseBlind = existsSync(join(project, "HANDBOOK"));
  for (const [label, path, cwd] of inside) {
    if (label.includes("letter case") && !caseBlind) continue;
    check(`the guard asks for ${label}`, asks(guard("guard-app", "Write", path, cwd)));
  }
  check("the guard asks for Edit, MultiEdit, and NotebookEdit too", ["Edit", "MultiEdit", "NotebookEdit"].every((tool) => asks(guard("guard-app", tool, join(handbook, "product/overview.md")))));

  part("The guard passes each path outside the handbook");
  write(join(project, "README.md"), "# Guard app\n");
  symlinkSync(join(project, "README.md"), join(handbook, "readme-link.md"));
  const outside: [string, string][] = [
    ["a file next to the folder, handbook-notes.md", join(project, "handbook-notes.md")],
    ["a folder whose name starts with the handbook name, handbook2/", join(project, "handbook2/notes.md")],
    ["a file whose name starts with the handbook name, handbook.md", join(project, "handbook.md")],
    ["the code of the project", join(project, "src/app.ts")],
    ["a relative path out of the handbook with ..", "handbook/../src/app.ts"],
    ["a link in the handbook to a file outside it", join(handbook, "readme-link.md")],
    ["CLAUDE.md and AGENTS.md of the project", join(project, "AGENTS.md")],
  ];
  for (const [label, path] of outside) check(`the guard gives no output for ${label}`, silent(guard("guard-app", "Write", path)));
  check("the guard gives no output for the Bash tool: the Bash route stays open", silent(installed(guardOf("guard-app"),
    { session_id: "guard", cwd: project, hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: { command: "cat > handbook/x.md" } })));
  check("the guard gives no output for the Read tool", silent(guard("guard-app", "Read", join(handbook, "index.md"))));

  part("A hook failure lets the tool call through with no output");
  // The earlier form: it names its configuration by its path.
  const guardCommand = guardOf("guard-app"), earlierGuard = `${earlierOf("guard-app")} --guard`;
  const missingConfig = earlierGuard.replace(configOf("guard-app"), join(run, "no-config.json"));
  check("a missing config gives exit code 0 and no output", silent(guard("guard-app", "Write", join(handbook, "index.md"), project, missingConfig)));
  check("an unknown handbook gives exit code 0 and no output", silent(guard("guard-app", "Write", join(handbook, "index.md"), project, guardOf("no-handbook"))));
  check("the guard command of an earlier installation asks, as before", asks(guard("guard-app", "Write", join(handbook, "product/overview.md"), project, earlierGuard)));
  check("the installed command with input that is not JSON gives exit code 0 and no output", silent(installed(guardOf("guard-app"), "not JSON")));
  check("input that is not JSON gives exit code 0 and no output", silent(installed(earlierGuard, "not JSON")));
  check("an event with no path gives exit code 0 and no output", silent(installed(guardCommand, { session_id: "guard", cwd: project, hook_event_name: "PreToolUse", tool_name: "Write", tool_input: {} })));
  const brokenConfig = join(run, "broken-config.json");
  write(brokenConfig, JSON.stringify({ ...json(configOf("guard-app")), handbook: join(run, "missing-handbook") }));
  check("a config with a missing handbook folder gives exit code 0 and no output", silent(guard("guard-app", "Write", join(run, "missing-handbook/index.md"), project, earlierGuard.replace(configOf("guard-app"), brokenConfig))));
  write(brokenConfig, "{ not json");
  check("a config that is not JSON gives exit code 0 and no output", silent(guard("guard-app", "Write", join(handbook, "index.md"), project, earlierGuard.replace(configOf("guard-app"), brokenConfig))));
  // Node itself stops before gcontext code runs, so this case cannot be silent. Exit code 2 is the only code that blocks
  // a tool call in Claude Code. --check names the moved installation.
  const moved = guard("guard-app", "Write", join(handbook, "index.md"), project, earlierGuard.replace(join(repo, "bin/gcontext-load.js"), join(run, "moved/gcontext-load.js")));
  check("a guard of a moved installation does not block: no output on stdout and an exit code other than 2", moved.stdout === "" && moved.code !== 2 && moved.code !== 0);

  part("The start text has the three rules in every load mode, at every start");
  for (const [mode, args] of [["tree", ["--mode", "tree"]], ["status", ["--mode", "status"]], ["read status (focus)", ["--on"]]] as const) {
    cli(project, "load", "guard-app", ...args);
    for (const source of ["startup", "resume", "clear", "compact"]) {
      const text = start("guard-app", source, `${mode}-${source}`);
      check(`${mode}, ${source}: the three rules and the root guide`, RULES.every((rule) => text.includes(rule)) && text.includes("# guard-app handbook"));
    }
  }

  // An old handbook has no key rules: it keeps its start text.
  const settingsOfHandbook = join(data, "guard-app/settings.json"), newSettings = read(settingsOfHandbook);
  const { rules: _rules, ...oldSettings } = JSON.parse(newSettings);
  write(settingsOfHandbook, JSON.stringify(oldSettings));
  const oldText = start("guard-app", "startup", "old-style");
  check("the start text of a handbook with no key rules has the rule of Accept and Reject", oldText.includes(OLD_RULE) && !oldText.includes(RULES[2]!) && oldText.includes("# guard-app handbook"));
  write(settingsOfHandbook, newSettings);

  part("--on twice keeps one guard and the hooks of the user");
  const again = cli(project, "load", "guard-app", "--on");
  check("a second --on ends with exit code 0", again.status === 0 && again.stdout.includes("handbook guard asks you"));
  check("one guard, and one hook for each event", guardsOf("guard-app").length === 1 && ownedOf("guard-app").length === 4);
  check("the hooks of the user stay, once", handlers("PreToolUse").filter((handler: any) => handler.command === "echo user-bash").length === 1
    && handlers("SessionStart").filter((handler: any) => handler.command === "echo user-start").length === 1);
  check("the status command of the user stays saved for --off", json(configOf("guard-app")).previousStatusLine.command === "echo mine");
  const settingsBefore = read(settingsFile);
  check("init again finds the hooks unchanged and writes nothing", cli(project, "init").stdout.includes("Claude Code hooks (unchanged)") && read(settingsFile) === settingsBefore);

  part("--check and doctor report the guard: ok, missing, or changed");
  const ok = cli(project, "load", "guard-app", "--check");
  check("--check says handbook guard: ok", ok.status === 0 && ok.stdout.includes("handbook guard: ok"));
  check("doctor says handbook guard: ok", cli(project, "doctor").stdout.includes("handbook guard: ok"));
  const withoutGuard = json(settingsFile);
  withoutGuard.hooks.PreToolUse = withoutGuard.hooks.PreToolUse.filter((group: any) => !group.hooks.some((handler: any) => handler.command === guardCommand));
  write(settingsFile, JSON.stringify(withoutGuard));
  const missing = cli(project, "load", "guard-app", "--check");
  check("--check fails with handbook guard: missing when the guard is gone", missing.status !== 0 && missing.stderr.includes("handbook guard: missing"));
  check("doctor fails with handbook guard: missing", cli(project, "doctor").stdout.includes("FAIL  handbook guard: missing"));
  check("--on repairs the guard", cli(project, "load", "guard-app", "--on").status === 0 && cli(project, "load", "guard-app", "--check").status === 0 && guardsOf("guard-app").length === 1);
  const narrow = json(settingsFile);
  for (const group of narrow.hooks.PreToolUse) if (group.hooks.some((handler: any) => handler.command === guardCommand)) group.matcher = "Write";
  write(settingsFile, JSON.stringify(narrow));
  const changed = cli(project, "load", "guard-app", "--check");
  check("--check fails with handbook guard: changed when the matcher is changed", changed.status !== 0 && changed.stderr.includes("handbook guard: changed"));
  const doubled = json(settingsFile);
  doubled.hooks.PreToolUse.push({ matcher: "Write|Edit|MultiEdit|NotebookEdit", hooks: [{ type: "command", command: guardCommand, timeout: 15 }] });
  write(settingsFile, JSON.stringify(doubled));
  check("--check fails with handbook guard: changed when the guard is there two times", cli(project, "load", "guard-app", "--check").stderr.includes("handbook guard: changed"));
  check("--on repairs both", cli(project, "load", "guard-app", "--on").status === 0 && guardsOf("guard-app").length === 1 && guardsOf("guard-app")[0].matcher === "Write|Edit|MultiEdit|NotebookEdit"
    && cli(project, "load", "guard-app", "--check").stdout.includes("handbook guard: ok"));

  part("An old CLAUDE.md block gets one line, and stays");
  const oldBlock = "# App\n\n<!-- gcontext:begin -->\n## Handbook\n\nThis project has a handbook: @handbook/index.md\n<!-- gcontext:end -->\n";
  write(join(project, "CLAUDE.md"), oldBlock);
  const onNote = cli(project, "load", "guard-app", "--on"), checkNote = cli(project, "load", "guard-app", "--check");
  const NOTE = "CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block";
  check("--on prints the line once", onNote.stdout.split(NOTE).length === 2);
  check("--check prints the line once", checkNote.stdout.split(NOTE).length === 2);
  check("init prints the line too", cli(project, "init").stdout.includes(NOTE));
  check("CLAUDE.md is not changed", read(join(project, "CLAUDE.md")) === oldBlock);

  part("Two handbooks in one project");
  const second = cli(project, "init", "docs", "--handbook", "docs-handbook");
  check("a second init installs the hooks of the second handbook", second.status === 0 && second.stdout.includes("Claude Code hooks (installed)") && guardsOf("docs").length === 1);
  const docsStatus = cli(project, "load", "docs", "--on", "--status-line");
  check("--status-line of a second handbook leaves the status line to the first", docsStatus.stdout.includes("The status line of the project stays with the handbook guard-app."));
  check("the install of the first handbook stays: its guard, its hooks, and its status line", guardsOf("guard-app").length === 1 && ownedOf("guard-app").length === 4
    && json(settingsFile).statusLine.command === json(configOf("guard-app")).installedStatusLine.command && cli(project, "load", "guard-app", "--check").status === 0);
  const docs = join(project, "docs-handbook");
  write(join(docs, "index.md"), read(join(docs, "index.md")).replace("{{one sentence: what the project is}}", "The docs of the app."));
  check("the guard of the first handbook passes the files of the second", silent(guard("guard-app", "Write", join(docs, "product/overview.md"))));
  check("the guard of the second handbook passes the files of the first", silent(guard("docs", "Write", join(handbook, "product/overview.md"))));
  check("each guard asks for its own files", asks(guard("guard-app", "Write", join(handbook, "product/overview.md"))) && asks(guard("docs", "Write", join(docs, "product/overview.md"))));
  check("--check of the second handbook is ok, without the status line of the project", cli(project, "load", "docs", "--check").stdout.includes("without the status line of the project; handbook guard: ok"));

  part("--off removes the guard with the other hooks, and keeps the user settings");
  cli(project, "load", "docs", "--off");
  const firstGuard = guardCommand;
  const off = cli(project, "load", "guard-app", "--off");
  check("--off ends with exit code 0", off.status === 0);
  check("no hook and no guard of gcontext stays", !read(settingsFile).includes("gcontext hook"));
  check("the hooks of the user stay", handlers("PreToolUse").some((handler: any) => handler.command === "echo user-bash")
    && handlers("SessionStart").some((handler: any) => handler.command === "echo user-start") && json(settingsFile).permissions.allow[0] === "Read");
  check("the status command of the user is back", json(settingsFile).statusLine.command === "echo mine");
  check("a guard command that a session still runs gives no output", silent(guard("guard-app", "Write", join(handbook, "index.md"), project, firstGuard)));
  check("--check says off", cli(project, "load", "guard-app", "--check").stdout.includes("read status: off; handbook guard: off"));
  const afterOff = cli(project, "init");
  check("init after --off keeps the hooks off and names --on", afterOff.stdout.includes("Claude Code hooks (off. To switch them on: gcontext load guard-app --on)") && !read(settingsFile).includes("gcontext hook"));
} catch (error) { failure = error instanceof Error ? error.stack ?? error.message : String(error); process.exitCode = 1; }

const rows = sections.flatMap((item) => item.rows);
const failed = rows.filter((row) => !row.ok);
if (failed.length || failure) process.exitCode = 1;
const lines = [
  "# The agent reads the handbook: start text and guard", "",
  "`tsx tests/e2e/load-guard.ts` (in `npm run e2e:load`) writes this file. It proves the failure cases of an agent that only reads the handbook.",
  "The real CLI and the installed hook commands run in a temporary run folder `<run>` with its own home and data folder. The hooks run through /bin/sh with no gcontext variable and only gcontext and Node on PATH: they find the data folder in the home folder. Doctor uses local version and login fixtures. No model call.", "",
  `Result: ${failed.length || failure ? "FAIL" : "PASS"}. ${rows.length - failed.length} of ${rows.length} checks pass.`, "",
  ...sections.flatMap((item) => [`## ${item.title}`, "", ...item.rows.map((row) => `- ${row.ok ? "PASS" : "FAIL"}: ${row.label}`), ""]),
  ...(failure ? ["## The run stopped", "", "```text", clean(failure), "```", ""] : []),
  ...samples.flatMap((sample) => [`## ${sample.title}`, "", "```text", clean(sample.text), "```", ""]),
  "## The commands", "", "```text", clean(transcript.join("\n")).trimEnd(), "```", "",
];
const artifact = join(repo, "tests/e2e/artifacts/load-guard.md");
write(artifact, lines.join("\n"));
for (const row of failed) console.log(`FAIL: ${row.label}`);
if (failure) console.log(failure);
console.log(`${failed.length || failure ? "FAIL" : "PASS"}: ${rows.length - failed.length} of ${rows.length} checks. Artifact: ${artifact}\nRun files: ${run}`);
