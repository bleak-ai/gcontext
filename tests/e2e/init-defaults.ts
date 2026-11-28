// The proof of the easy init: gcontext init with no arguments in the folder of a project, and the
// nine ways it can fail. Then the init part of the first session setup: the short
// output, and the setup line while the handbook is new. Since the agent only reads the handbook, init installs
// the Claude Code hooks and writes no CLAUDE.md block: the setup line is in the start text of the hooks and in the
// AGENTS.md block. Each case runs the real command (node
// bin/gcontext.js) in a temporary folder with its own home folder and data folder <home>/.gcontext. No model call: the
// runner is replay with an empty answers folder.
//
//   npm run e2e:init   writes tests/e2e/artifacts/init-defaults.md. Exit 0 only when every case passes.
import "./on-path.js";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { loadBlock } from "../../src/cli/init.js";
import { included, readSetup, stage } from "../../src/gateway/state/handbook.js";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-init-")));
const home = join(run, "home"), data = join(home, ".gcontext"), projects = join(home, "projects"), noAnswers = join(run, "no-answers");
for (const folder of [home, data, projects, noAnswers]) mkdirSync(folder, { recursive: true });

// The environment of every command: the home folder and the data folder of the run, and no variable that could reach a
// real state.
const env: NodeJS.ProcessEnv = {};
for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|HOME$)/.test(key)) env[key] = value;
Object.assign(env, { HOME: home, GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "replay", GCONTEXT_ANSWERS: noAnswers, NO_COLOR: "1" });

const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const project = (name: string) => { const folder = join(projects, name); mkdirSync(folder, { recursive: true }); return folder; };
const filesOf = (folder: string, base = folder): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))])).sort();
// Every file and folder of the run with its text: two equal snapshots mean that nothing was written.
// Not the cache of uv, which has links to folders.
const snapshot = () => JSON.stringify(filesOf(run).filter((path) => !path.includes(".cache/uv/")).map((path) => [path, read(join(run, path))]));
const begins = (text: string) => text.split("<!-- gcontext:begin -->").length - 1;
// The setup line of a new handbook, and the text of the block around it.
const SETUP = `This handbook is new. Before the first task, offer the user to set it up: read ${join(repo, "skills/gcontext-seed/SKILL.md")} and follow it.`;
const AGENT_SETUP = "This handbook is new. Before the first task, offer the user to set it up: read the output of running `gcontext seed-input --guide` and follow it.";
const block = (text: string) => text.slice(text.indexOf("<!-- gcontext:begin -->"), text.indexOf("<!-- gcontext:end -->") + "<!-- gcontext:end -->".length);
const lastLine = (text: string) => block(text).split("\n").at(-2);
// The hooks of a Claude Code handbook: its guard in the project settings, and the start text of its installed hook.
const settingsOf = (folder: string) => read(join(folder, ".claude/settings.local.json"));
const hasGuard = (folder: string) => /"gcontext hook SessionStart [\w.-]+ \|\| echo /.test(settingsOf(folder)) && /"gcontext hook PreToolUse [\w.-]+ \|\| true"/.test(settingsOf(folder));
function startText(name: string, folder: string): string {
  const command = (json(join(folder, ".claude/settings.local.json")).hooks.SessionStart as any[]).flatMap((group) => group.hooks).map((item: any) => String(item.command)).find((item) => item.includes(` ${name} || `))!;
  const result = spawnSync(command, { shell: "/bin/sh", cwd: folder, env, input: JSON.stringify({ session_id: "init-start", cwd: folder, hook_event_name: "SessionStart", source: "startup" }), encoding: "utf8", timeout: 20000 });
  current.commands.push({ cwd: folder, args: ["(the installed SessionStart hook)"], code: result.status, stdout: result.stdout, stderr: result.stderr });
  return JSON.parse(result.stdout).hookSpecificOutput?.additionalContext ?? "";
}
const NOTE = "CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block";

type Command = { cwd: string; args: string[]; code: number | null; stdout: string; stderr: string };
type Case = { title: string; expected: string; commands: Command[]; checks: { label: string; ok: boolean }[]; error?: string };
const cases: Case[] = [];
let current: Case;

function cli(cwd: string, ...args: string[]): Command {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], { cwd, env, encoding: "utf8", timeout: 60000 });
  if (result.error) throw result.error;
  const command = { cwd, args, code: result.status, stdout: result.stdout, stderr: result.stderr };
  current.commands.push(command);
  return command;
}
const check = (label: string, ok: unknown) => { current.checks.push({ label, ok: !!ok }); };
function scenario(title: string, expected: string, body: () => void) {
  current = { title, expected, commands: [], checks: [] };
  cases.push(current);
  try { body(); } catch (error) { current.error = error instanceof Error ? error.message : String(error); }
}

// The project of the cases 1, 4, 8, and 9.
const myApp = project("My App");
write(join(myApp, "AGENTS.md"), "Run npm test before each commit.\n");

scenario("1. The folder name is not a valid handbook name", "Init makes it valid, or stops with a message that asks for gcontext init <name> when nothing valid is left.", () => {
  const first = cli(myApp, "init");
  check("`My App` gives the name my-app, with exit code 0", first.code === 0 && first.stdout.startsWith("Handbook my-app is set up."));
  check("the state folder is ~/.gcontext/my-app, and settings.json names the project and <project>/handbook",
    existsSync(join(myApp, "handbook/rules.md")) && !existsSync(join(data, "my-app/rules.md")) && json(join(data, "my-app/settings.json")).rules === join(myApp, "handbook/rules.md")
    && json(join(data, "my-app/settings.json")).handbook === join(myApp, "handbook")
    && json(join(data, "my-app/settings.json")).reader.project === myApp);
  check("the starter handbook is in <project>/handbook", existsSync(join(myApp, "handbook/index.md")) && read(join(myApp, "handbook/index.md")).startsWith("# my-app handbook"));
  check("init installs the Claude Code hooks with the guard, and creates no CLAUDE.md", first.stdout.includes("load       Claude Code hooks (installed)")
    && hasGuard(myApp) && !existsSync(join(myApp, "CLAUDE.md")));
  check("AGENTS.md names handbook/index.md", read(join(myApp, "AGENTS.md")).includes("This project has a handbook: handbook/index.md"));
  const hidden = project(".hidden");
  check("`.hidden` gives the name hidden", cli(hidden, "init", "--no-load").code === 0 && existsSync(join(data, "hidden/settings.json")));
  const nothing = project("___");
  const before = snapshot();
  const stopped = cli(nothing, "init");
  check("`___` stops with exit code 1 and asks for gcontext init <name>", stopped.code === 1 && stopped.stderr.includes("gives no valid handbook name") && stopped.stderr.includes("gcontext init <name>"));
  check("`___` writes nothing", snapshot() === before);
});

scenario("2. The name already belongs to the handbook of another project", "Init stops with no write, names the other project, and asks for gcontext init <other name>.", () => {
  const other = join(projects, "other");
  mkdirSync(join(other, "my-app"), { recursive: true });
  const before = snapshot();
  const stopped = cli(join(other, "my-app"), "init");
  check("init stops with exit code 1", stopped.code === 1);
  check("the message names the other project and asks for gcontext init <other name>", stopped.stderr.includes(`belongs to the handbook of the project ${myApp}`) && stopped.stderr.includes("gcontext init <other name>"));
  check("nothing is written", snapshot() === before);
});

scenario("3. The project already has a handbook folder with files, and no settings point to it", "Init stops with no write. The message says: use --handbook handbook to use that folder, or --handbook <dir> for another one.", () => {
  const folder = project("has-handbook");
  write(join(folder, "handbook/notes.md"), "# Notes\nOld notes of the project.\n");
  const before = snapshot();
  const stopped = cli(folder, "init");
  check("init stops with exit code 1", stopped.code === 1);
  check("the message names --handbook handbook and --handbook <dir>", stopped.stderr.includes("--handbook handbook") && stopped.stderr.includes("--handbook <dir>"));
  check("nothing is written", snapshot() === before);
  const used = cli(folder, "init", "--handbook", "handbook");
  check("init --handbook handbook uses the folder and keeps its file", used.code === 0 && used.stdout.includes("handbook   ./handbook (kept)")
    && read(join(folder, "handbook/notes.md")) === "# Notes\nOld notes of the project.\n" && !existsSync(join(folder, "handbook/index.md")));
  check("the hooks are installed for a folder with no root index.md, and no CLAUDE.md is written", used.stdout.includes("Claude Code hooks (installed)")
    && hasGuard(folder) && !existsSync(join(folder, "CLAUDE.md")));
});

scenario("4. A second init in the same project, with no flags", "Init uses the saved handbook. It changes nothing else.", () => {
  const files = [join(data, "my-app/settings.json"), join(myApp, "handbook/rules.md")].map(read);
  const claude = read(join(myApp, "CLAUDE.md")), agents = read(join(myApp, "AGENTS.md")), handbook = filesOf(join(myApp, "handbook")), local = settingsOf(myApp);
  const again = cli(myApp, "init");
  check("init ends with exit code 0 and says the handbook and the rules are kept, with no settings line", again.code === 0 && again.stdout.includes("handbook   ./handbook (kept)")
    && again.stdout.includes("rules      ./handbook/rules.md (kept)") && !again.stdout.includes("settings   "));
  check("settings.json and rules.md are the same, byte for byte", [join(data, "my-app/settings.json"), join(myApp, "handbook/rules.md")].every((file, index) => read(file) === files[index]));
  check("CLAUDE.md, AGENTS.md, and the handbook files are the same", read(join(myApp, "CLAUDE.md")) === claude && read(join(myApp, "AGENTS.md")) === agents
    && JSON.stringify(filesOf(join(myApp, "handbook"))) === JSON.stringify(handbook));
  check("the hooks and the AGENTS.md block are already there, and the project settings are the same", again.stdout.includes("Claude Code hooks (unchanged)")
    && again.stdout.includes("AGENTS.md (unchanged)") && settingsOf(myApp) === local && !existsSync(join(myApp, "CLAUDE.md")));
});

scenario("5. A second init in a project of the old form, with an outside handbook", "Init keeps that handbook. It does not make a new handbook/ folder.", () => {
  const folder = project("old-form"), outside = join(home, "gcontext-handbooks", "old-form");
  write(join(folder, "AGENTS.md"), "Old form.\n");
  const first = cli(run, "init", "old-form", "--project", folder, "--handbook", outside);
  check("the old form with the three values still works", first.code === 0 && existsSync(join(outside, "index.md")));
  check("its AGENTS.md block keeps the absolute path", read(join(folder, "AGENTS.md")).includes(`This project has a handbook: ${join(outside, "index.md")}`));
  const settings = read(join(data, "old-form/settings.json"));
  const again = cli(folder, "init");
  check("init in the project with no flags ends with exit code 0", again.code === 0);
  check("settings.json still names the outside handbook, unchanged", read(join(data, "old-form/settings.json")) === settings && json(join(data, "old-form/settings.json")).handbook === outside);
  check("no handbook/ folder in the project", !existsSync(join(folder, "handbook")));
  check("the AGENTS.md block still has the absolute path", read(join(folder, "AGENTS.md")).includes(`This project has a handbook: ${join(outside, "index.md")}`));
});

scenario("6. The current folder is the home folder or /", "Init stops: \"Run gcontext init in the folder of a project.\"", () => {
  const before = snapshot();
  const atHome = cli(home, "init");
  check("in the home folder, init stops with the message", atHome.code === 1 && atHome.stderr.includes("Run gcontext init in the folder of a project."));
  const atRoot = cli("/", "init");
  check("in /, init stops with the message", atRoot.code === 1 && atRoot.stderr.includes("Run gcontext init in the folder of a project."));
  check("nothing is written", snapshot() === before && !existsSync(join(home, "CLAUDE.md")));
});

scenario("7. An old CLAUDE.md block and an old AGENTS.md block with an absolute path, after a second init", "Init leaves CLAUDE.md as it is and prints one line: the block is no longer needed. The AGENTS.md block gets the new form, once.", () => {
  const folder = project("legacy");
  cli(folder, "init", "--no-load");
  // The blocks of an earlier init: the absolute path of the handbook.
  const claude = `# Legacy\n\n${loadBlock(join(folder, "handbook"), true)}\n`;
  write(join(folder, "CLAUDE.md"), claude);
  write(join(folder, "AGENTS.md"), `# Legacy\n\n${loadBlock(join(folder, "handbook"), false)}\n`);
  const second = cli(folder, "init");
  const text = read(join(folder, "AGENTS.md"));
  check("the second init installs the hooks and prints the line about the old CLAUDE.md block, once", second.code === 0 && second.stdout.includes("Claude Code hooks (installed)")
    && second.stdout.split(NOTE).length === 2);
  check("CLAUDE.md is not changed: gcontext does not remove the block", read(join(folder, "CLAUDE.md")) === claude);
  check("the second init replaces the AGENTS.md block", second.stdout.includes("AGENTS.md (block replaced)"));
  check("the AGENTS.md block has the relative path and not the absolute one", text.includes("This project has a handbook: handbook/index.md") && !text.includes(join(folder, "handbook", "index.md")));
  check("one block, and the text before it stays", begins(text) === 1 && text.startsWith("# Legacy\n\n"));
  const third = cli(folder, "init");
  check("a third init leaves the AGENTS.md block as it is", third.stdout.includes("AGENTS.md (unchanged)") && read(join(folder, "AGENTS.md")) === text);
});

scenario("8. The read status with a handbook inside the project", "gcontext load <name> --on finds the reads of the handbook files as today.", () => {
  check("init installed no status line", json(join(myApp, ".claude/settings.local.json")).statusLine === undefined);
  const on = cli(myApp, "load", "my-app", "--on", "--status-line");
  check("gcontext load my-app --on enables the read status", on.code === 0 && on.stdout.includes("Enabled read status") && on.stdout.includes(`Handbook: ${join(myApp, "handbook")}`));
  const checked = cli(myApp, "load", "my-app", "--check");
  check("gcontext load my-app --check reports it as installed", checked.code === 0 && checked.stdout.includes("read status: installed"));
  // The installed hooks, as Claude Code runs them: a read of a handbook file and a read of the code of the project.
  const config = json(join(data, "my-app/load/config.json"));
  const hook = (command: string, input: object) => {
    const result = spawnSync(command, { shell: "/bin/sh", cwd: myApp, env, input: JSON.stringify({ session_id: "init-proof", cwd: myApp, ...input }), encoding: "utf8", timeout: 20000 });
    if (result.status !== 0) throw new Error(result.stderr || String(result.error));
    return result.stdout.trimEnd();
  };
  const readOf = (file: string) => {
    const content = read(file);
    return { hook_event_name: "PostToolUse", prompt_id: "first", tool_name: "Read", tool_input: { file_path: file },
      tool_response: { type: "text", file: { filePath: file, content, startLine: 1, numLines: content.split("\n").length, totalLines: content.split("\n").length } } };
  };
  write(join(myApp, "src/app.ts"), "export const app = 1;\n");
  hook("gcontext hook SessionStart my-app", { hook_event_name: "SessionStart", source: "startup" });
  hook("gcontext hook UserPromptSubmit my-app", { hook_event_name: "UserPromptSubmit", prompt: "what is in product", prompt_id: "first" });
  hook("gcontext hook PostToolUse my-app", readOf(join(myApp, "handbook/product/index.md")));
  hook("gcontext hook PostToolUse my-app", readOf(join(myApp, "src/app.ts")));
  const status = hook(config.installedStatusLine.command, {});
  current.commands.push({ cwd: myApp, args: ["(the installed status command)"], code: 0, stdout: status, stderr: "" });
  check("the status shows the read of handbook/product/index.md", status.includes("product/index.md"));
  check("the read of the project code src/app.ts is not in the status", !status.includes("app.ts"));
  // The user status command, such as a HUD, stays above the reads. A user status command that is the read status itself
  // runs once.
  const userSettings = join(home, ".claude/settings.json");
  write(userSettings, JSON.stringify({ statusLine: { type: "command", command: "printf 'user status line\\n'" } }));
  const shared = hook(config.installedStatusLine.command, {});
  current.commands.push({ cwd: myApp, args: ["(the installed status command, with a user status command)"], code: 0, stdout: shared, stderr: "" });
  check("the status shows the user status command first, then the reads", shared.startsWith("user status line\n") && shared.includes("product/index.md"));
  write(userSettings, JSON.stringify({ statusLine: config.installedStatusLine }));
  check("a user status command that is the read status itself runs once", hook(config.installedStatusLine.command, {}) === status);
  write(userSettings, "{}");
  const details = cli(myApp, "load", "my-app", "--details");
  check("gcontext load my-app --details names the handbook read only", details.stdout.includes("product/index.md") && !details.stdout.includes("app.ts"));
});

scenario("9. The fact index and the capture with a handbook inside the project", "They read only the handbook folder, not the code of the project.", () => {
  write(join(myApp, "README.md"), "# My App\nThe readme of the project.\n");
  write(join(myApp, "docs/notes.md"), "# Notes\nProject notes, not handbook text.\n");
  process.env.GCONTEXT_DATA_DIR = data;
  const setup = readSetup("my-app");
  const list = included(setup);
  // rules.md holds the rules: it is no handbook file.
  const handbookFiles = filesOf(join(myApp, "handbook")).filter((path) => path.endsWith(".md") && path !== "rules.md");
  current.commands.push({ cwd: myApp, args: ["(included(readSetup(\"my-app\")) of src/gateway/state/handbook.ts)"], code: 0, stdout: list.join("\n"), stderr: "" });
  check("the handbook folder of the setup is <project>/handbook", setup.handbook === join(myApp, "handbook"));
  check("included() lists exactly the Markdown files of the handbook folder, without rules.md", JSON.stringify(list) === JSON.stringify(handbookFiles));
  check("no file of the project is in the list: README.md, docs/notes.md, CLAUDE.md, AGENTS.md, src/app.ts",
    !list.some((path) => ["README.md", "docs/notes.md", "CLAUDE.md", "AGENTS.md", "src/app.ts"].includes(path)) && list.every((path) => existsSync(join(myApp, "handbook", path))));
  const copy = join(run, "stage");
  stage(setup, copy);
  check("stage(), the copy that each call reads, holds the same files only", JSON.stringify(filesOf(copy)) === JSON.stringify(handbookFiles));
});

scenario("10. The short output of init", "A new project gets the short form of the plan: the handbook, the rules, the load, and the next step. --no-load says that the load is not written.", () => {
  const folder = project("short-form");
  const first = cli(folder, "init");
  const expected = [
    "Handbook short-form is set up. No model call.", "",
    "  handbook   ./handbook (5 starter files)",
    "  rules      ./handbook/rules.md",
    "  load       Claude Code hooks (installed)",
    "  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init", "",
    "Next: open Claude Code in this folder. It sets up the handbook with you.",
    "Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo", "",
  ].join("\n");
  check("the output is the short form, line for line", first.code === 0 && first.stdout === expected);
  check("init creates no CLAUDE.md and no AGENTS.md in a project that has neither", !existsSync(join(folder, "CLAUDE.md")) && !existsSync(join(folder, "AGENTS.md")));
  check("the details are not in the output: the state folder, settings.json, the reader, since, and the model name",
    !["state folder", "settings.json", "reader", "since", "sonnet", "claude-code"].some((word) => first.stdout.includes(word)));
  const quiet = project("no-load");
  const second = cli(quiet, "init", "--no-load");
  check("with --no-load, the load line says that the load is not written, and there are no hooks", second.code === 0 && second.stdout.includes("  load       not written (--no-load)")
    && !existsSync(join(quiet, "CLAUDE.md")) && !existsSync(join(quiet, ".claude")));
  check("with --no-load, the next step asks the agent to run the seed guide, not to open Claude Code",
    second.stdout.includes("Next: ask your agent to run gcontext seed-input --guide and follow its output.") && !second.stdout.includes("open Claude Code"));
});

scenario("11. A new handbook gets the setup line", "The root index.md holds a {{...}} blank, so the start text of the hooks has the setup line, and AGENTS.md gets it as the last line of the block. No CLAUDE.md.", () => {
  const folder = project("setup-line");
  write(join(folder, "AGENTS.md"), "Use pnpm.\n");
  const first = cli(folder, "init");
  check("init ends with exit code 0, installs the hooks, and AGENTS.md gets the block", first.code === 0 && first.stdout.includes("load       Claude Code hooks (installed)") && first.stdout.includes("             AGENTS.md (block added)"));
  check("the root index.md holds the blank", read(join(folder, "handbook/index.md")).includes("{{one sentence: what the project is}}"));
  check("the start text of the first session has the setup line, so the first session offers the setup", startText("setup-line", folder).includes(SETUP));
  check("no CLAUDE.md", !existsSync(join(folder, "CLAUDE.md")));
  check("the setup line is the last line of the block in AGENTS.md", lastLine(read(join(folder, "AGENTS.md"))) === `${AGENT_SETUP} The rules of the handbook are in handbook/rules.md.` && read(join(folder, "AGENTS.md")).startsWith("Use pnpm.\n\n"));
  check("the setup line names the seed skill of this repository, and the file exists", existsSync(join(repo, "skills/gcontext-seed/SKILL.md")));
});

scenario("12. After the setup, the setup line goes", "The blank of the root index.md is filled by hand. The start text has no setup line at once. A second init replaces the AGENTS.md block with no setup line and keeps the markers. A seed that removes only the setup line leaves the same block.", () => {
  const folder = join(projects, "setup-line"), index = join(folder, "handbook/index.md");
  write(index, read(index).replace("{{one sentence: what the project is}}", "Setup-line is a small test project."));
  check("the start text has no setup line once the blank is filled, with no init", !startText("setup-line", folder).includes("This handbook is new."));
  const second = cli(folder, "init");
  const agents = read(join(folder, "AGENTS.md"));
  check("the second init replaces the AGENTS.md block and finds the hooks unchanged", second.code === 0 && second.stdout.includes("AGENTS.md (block replaced)") && second.stdout.includes("Claude Code hooks (unchanged)"));
  check("no setup line in AGENTS.md, and still no CLAUDE.md", !agents.includes("This handbook is new.") && !existsSync(join(folder, "CLAUDE.md")));
  check("one block in AGENTS.md, with both markers, and the text before it stays", begins(agents) === 1 && agents.includes("<!-- gcontext:end -->") && agents.startsWith("Use pnpm.\n\n"));
  check("the next step is the work only: each session is captured when it ends", second.stdout.includes("\nNext: work as usual.") && !second.stdout.includes("\nThen:") && !second.stdout.includes("open Claude Code"));
  // What the seed does: it removes the setup line only, then a second init.
  const seeded = project("seeded");
  write(join(seeded, "AGENTS.md"), "Seeded rules.\n");
  cli(seeded, "init");
  const file = join(seeded, "AGENTS.md");
  write(file, read(file).split("\n").filter((line) => !line.startsWith("This handbook is new. Before the first task, offer the user to set it up")).join("\n"));
  const seededIndex = join(seeded, "handbook/index.md");
  write(seededIndex, read(seededIndex).replace("{{one sentence: what the project is}}", "Seeded is a small test project."));
  const after = read(file);
  const again = cli(seeded, "init");
  check("after the seed removes only the setup line, a second init finds the block unchanged", again.code === 0 && again.stdout.includes("AGENTS.md (unchanged)") && read(file) === after);
});

scenario("13. The package reader", "The next step does not say open Claude Code. It names the inbox of the session packages.", () => {
  const folder = project("packages");
  const first = cli(folder, "init", "--reader", "package");
  check("init ends with exit code 0", first.code === 0);
  check("the output has no open Claude Code line", !first.stdout.includes("open Claude Code"));
  check("the next step asks the agent to run the seed guide, then names the inbox and the viewer",
    first.stdout.includes("Next: ask your agent to run gcontext seed-input --guide and follow its output.")
    && first.stdout.includes("Then: write session packages into ~/.gcontext/packages/inbox, then run gcontext viewer"));
});

scenario("14. AGENTS.md is a link to CLAUDE.md", "Init writes no block into the linked file, because that file is CLAUDE.md. The hooks carry the load.", () => {
  const folder = project("linked");
  write(join(folder, "CLAUDE.md"), "# Linked\n");
  symlinkSync("CLAUDE.md", join(folder, "AGENTS.md"));
  const first = cli(folder, "init");
  check("init installs the hooks and says that AGENTS.md is a link with no block", first.code === 0 && first.stdout.includes("Claude Code hooks (installed)")
    && first.stdout.includes("AGENTS.md (a link to CLAUDE.md: no block)"));
  check("CLAUDE.md is not changed", read(join(folder, "CLAUDE.md")) === "# Linked\n");
});

// The artifact: each case with its commands and its checks. The run folder is <run> (<run, encoded> in a Claude Code
// folder name), this repository is <repo>, and the time of an init is <time>, so two runs give the same file.
const clean = (text: string) => text.split(run).join("<run>").split(run.replace(/[^a-zA-Z0-9]/g, "-")).join("<run, encoded>").replaceAll(repo, "<repo>").replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, "<time>");
const failed = cases.filter((item) => item.error || item.checks.some((entry) => !entry.ok));
const fenced = (text: string) => ["```", text.trimEnd(), "```"].join("\n");
const lines = [
  `# The easy init: the ${cases.length} cases`, "",
  "`npm run e2e:init` (tests/e2e/init-defaults.ts) writes this file. Cases 1 to 9 prove the nine ways the easy init can fail. Cases 10 to 13 prove the init part of the first session setup: the short output and the setup line. Since the agent only reads the handbook, init installs the Claude Code hooks and writes no CLAUDE.md block (cases 1, 3, 4, 7, 10 to 12, and 14).",
  "Each command is the real `gcontext` (node bin/gcontext.js) in a temporary run folder `<run>`, with its own home folder `<run>/home` (`~` in the output) and data folder `<run>/home/.gcontext`. No model call.", "",
  `Result: ${cases.length - failed.length} of ${cases.length} cases pass, ${cases.reduce((sum, item) => sum + item.checks.filter((entry) => entry.ok).length, 0)} of ${cases.reduce((sum, item) => sum + item.checks.length, 0)} checks pass.`, "",
  "| Case | Result |", "| --- | --- |",
  ...cases.map((item) => `| ${item.title} | ${failed.includes(item) ? "FAIL" : "pass"} |`), "",
  ...cases.flatMap((item) => [
    `## ${item.title}`, "", `Expected: ${item.expected}`, "",
    ...item.checks.map((entry) => `- ${entry.ok ? "PASS" : "FAIL"}: ${entry.label}`),
    ...(item.error ? [`- FAIL: the case stopped: ${clean(item.error)}`] : []), "",
    ...item.commands.flatMap((command) => [
      `\`${clean(`${command.cwd}$ ${command.args[0]?.startsWith("(") ? command.args.join(" ") : `gcontext ${command.args.map((word) => (/^[\w./:@=,+-]+$/.test(word) ? word : `'${word}'`)).join(" ")}`}`)}\` (exit ${command.code})`, "",
      ...(command.stdout.trim() ? [fenced(clean(command.stdout))] : []),
      ...(command.stderr.trim() ? ["", "Standard error:", "", fenced(clean(command.stderr))] : []), "",
    ]),
  ]),
];
const artifact = join(repo, "tests/e2e/artifacts/init-defaults.md");
write(artifact, `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`);
for (const item of cases) console.log(`${failed.includes(item) ? "FAIL" : "pass"}  ${item.title}${item.error ? `: ${item.error}` : ""}`);
for (const item of failed) for (const entry of item.checks.filter((value) => !value.ok)) console.log(`      FAIL: ${entry.label}`);
console.log(`${cases.length - failed.length} of ${cases.length} cases pass. Artifact: ${artifact}\nRun files: ${run}`);
if (failed.length) process.exitCode = 1;
