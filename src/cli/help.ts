// The help of the gcontext command: gcontext --help (the list, the everyday commands first), and the text of one command
// (gcontext <command> --help, gcontext help <command>): what it does, its options, and whether it makes model calls.
// gcontext with no word is no command: open.ts.
import { messages } from "../local/messages.js";
import { dataDirectory } from "../gateway/state/paths.js";
import { clientCommands } from "./client-commands.js";
import { loadHelp } from "./load.js";

const NO_CALL = "No model call.";
const HERE = "With no name: the handbook of this folder.";
const SESSION = "<session>: a session ID or path from gcontext inbox.";
const PROPOSAL = "<proposal>: the ID that gcontext capture prints, or a session ID.";

type Command = { group: "every day" | "review" | "advanced"; usage: string; short: string; text: string[] };
const COMMANDS: Record<string, Command> = {
  init: { group: "every day", usage: "init [<name>]", short: "Set up a handbook in the folder of the project.", text: [
    "Set up a handbook in the folder of the project: handbook/ with its rules.md, the Claude Code hooks, and the fact index.",
    "By default the project is this folder, and its name is the name of the handbook. A second init keeps the handbook, the",
    "rules, and the settings.",
    "",
    "  --handbook <dir>              Another handbook folder. The default is <project>/handbook/.",
    "  --project <dir>               Another project folder.",
    "  --rules <file>                The rules of a new handbook are a copy of this file.",
    "  --since <date>                Sessions before this time are not captured. The default is now.",
    "  --status-line                 Show the handbook reads in the status line of Claude Code.",
    "  --no-load                     Install no hooks.",
    "  --reader claude-code|package  Where the sessions come from. The default is claude-code.",
    "",
    `${NO_CALL} After it, each session is captured when it ends: the capture makes model calls. gcontext off stops this.`] },
  log: { group: "every day", usage: "log [<name>]", short: "Show what the captures changed.", text: [
    "Show the last 10 captures: the title, the lines of each file, what was dropped, and the tokens.", HERE, "",
    "  --all   Show every capture.", "", NO_CALL] },
  remember: { group: "every day", usage: "remember --file <path> <line>", short: "Add one line to a file of the handbook.", text: [
    "Add one line to the end of one Markdown file of the handbook, for example:",
    '  gcontext remember --file product/decisions.md "The tide cache keeps the data for 6 hours."',
    "After a list item or a heading, and in an empty file, the line is a list item, else it is a paragraph. A new file starts",
    "with a title, in a folder that is there. It refuses a path out of the handbook, the rules, an excluded path, a new",
    "index.md, and a line that the file has already. It does not look for secrets. gcontext undo takes the line back.", `${HERE} Else: gcontext remember <name> --file <path> <line>`, "",
    "  --file <path>   The path in the handbook.", "",
    "Put -- before a line that starts with --. While a capture runs, it waits 5 seconds and then refuses.", "", NO_CALL] },
  undo: { group: "every day", usage: "undo [<name>]", short: "Take the last change of the handbook back.", text: [
    "Take the newest change of the handbook back, then the one before. The files are as they were before the change. The",
    "session stays captured. It refuses when a file changed later.", HERE, "", NO_CALL] },
  doctor: { group: "every day", usage: "doctor", short: "Check this machine and each handbook.", text: [
    "Check Node, uv, claude, gcontext on the PATH, the data folder, and for each handbook its settings, rules, folder, hooks,",
    "sessions, and fact index. Each failed check has a fix line.", "", NO_CALL] },
  on: { group: "every day", usage: "on [<name>]", short: "Switch gcontext on in the project.", text: [
    "Install the Claude Code hooks of the project again. Each session is captured when it ends.", HERE, "",
    "  --status-line   Show the handbook reads in the status line of Claude Code.", "",
    `${NO_CALL} The captures that follow make model calls.`] },
  off: { group: "every day", usage: "off [<name>]", short: "Switch gcontext off in the project.", text: [
    "Take the Claude Code hooks out of the project. No session is captured by itself. The sessions that wait stay, and the",
    "handbook does not change.", HERE, "", NO_CALL] },
  remove: { group: "every day", usage: "remove [<name>]", short: "Take gcontext out of the project.", text: [
    "Take the Claude Code hooks and the gcontext blocks of AGENTS.md and CLAUDE.md out of the project, and move the state of",
    "the handbook to .removed/ in the data folder. It deletes nothing and does not touch the handbook folder. It refuses",
    "while a capture runs.", HERE, "", NO_CALL] },
  inbox: { group: "review", usage: "inbox [<name>]", short: "List the sessions with their state.", text: [
    "List the sessions of a handbook with their state: open, new, captured, discarded.", HERE, "",
    "  --before-since   Also the sessions from before since of settings.json.", "", NO_CALL] },
  capture: { group: "review", usage: "capture [<name>] <session>", short: "Capture one session now.", text: [
    "Read one session and make a proposal. A handbook that does not review accepts it at once.", HERE, SESSION, "",
    "  --before-since   Take a session from before since of settings.json, with all its messages. settings.json does not change.", "",
    "It makes model calls: about 2, more for a long session. Ctrl-C stops it before the proposal."] },
  accept: { group: "review", usage: "accept [<name>] <proposal>", short: "Write a proposal into the handbook.", text: [
    "Write the files of a proposal into the handbook, without the parts marked Bad in the viewer, and print those parts.",
    HERE, PROPOSAL, "", NO_CALL] },
  reject: { group: "review", usage: "reject [<name>] <proposal>", short: "Reject a proposal.", text: [
    "Reject a proposal. The handbook does not change, and the session stays captured.", HERE, PROPOSAL, "",
    "  --reason <text>   Keep why.", "", NO_CALL] },
  viewer: { group: "review", usage: "viewer", short: "Start the local web app.", text: [
    "Start the viewer on 127.0.0.1: the sessions, the proposals, the handbook, and its rules. Ctrl-C stops it.", "",
    "  --port <n>   The default is 4320.", "", `${NO_CALL} A button of the viewer that makes model calls says so.`] },
  "seed-input": { group: "advanced", usage: "seed-input [<name>] [--guide]", short: "Show what a new handbook can start from.", text: [
    "Show what exists for the first files of a handbook: the documents of the project, each line of its Claude memory, its last",
    "5 sessions, and the commands that capture them. The seed skill reads it. It writes nothing and starts nothing.", HERE, "", NO_CALL] },
  list: { group: "advanced", usage: "list", short: "List the handbooks of this machine.", text: [
    "List the handbooks of the data folder, with their folder, reader, model, and fact index.", "", NO_CALL] },
  load: { group: "advanced", usage: "load [<name>]", short: "The Claude Code hooks: on, off, check, reads.", text: [] },
  build: { group: "advanced", usage: "build [<name>]", short: "Make or update the fact index.", text: [
    "Make or update the fact index: one entry for each line of the handbook. gcontext init makes the first one, and each",
    "capture updates it.", HERE, "",
    "  --dry   Show the files, the calls, and a time estimate. Change nothing.", "",
    'No model call. With "factIndex": "claude" in settings.json: one model call for each changed part.'] },
  preanalyse: { group: "advanced", usage: "preanalyse [<name>] [<session>]", short: "Say what happened in each session.", text: [
    "Run the Preanalyse of each session with none or an older one, or of one session again: what happened, its topic, its",
    "changes. It reads no rules and no handbook.", `${HERE} One word is a name when a handbook has that name, else a session.`, SESSION, "",
    "It makes model calls: one for each session."] },
  retry: { group: "advanced", usage: "retry [<name>] <proposal>", short: "Run a failed index update again.", text: [
    "Run the failed index update of a proposal again, with the saved session.", HERE, PROPOSAL, "", "It makes model calls."] },
  relocate: { group: "advanced", usage: "relocate [<name>]", short: "Keep the session data after a move.", text: [
    "After a move of the project: the Preanalyses, discard marks, and source edits of the old session folder follow to the",
    "current one.", HERE, "", "  --dry   Show what moves. Move nothing.", "", NO_CALL] },
  serve: { group: "advanced", usage: "serve", short: "Serve handbooks to other machines.", text: [
    "On a server: the viewer, the register and the text send of any agent, and the hooks, records, and MCP door of the",
    "connected agents, on one port of 127.0.0.1. GCONTEXT_HOSTS names the host names to accept.", "",
    "  --port <n>   The default is 4320.", "", "It makes model calls only for the captures that a person or an agent asks for."] },
};

const clientCommand = (name: string) => clientCommands().find((item) => item.command.name === name)?.command;

// The help of one command, or undefined for a word that is no command.
export function commandHelp(name: string): string | undefined {
  if (name === "setup") return messages(new URL("./setup/texts.md",import.meta.url))("help");
  if (name === "load") return loadHelp;
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name]! : undefined;
  if (command) return `Usage: gcontext ${command.usage}${!command.usage.includes("--") && command.text.some((line) => line.startsWith("  --")) ? " [options]" : ""}\n\n${command.text.join("\n")}`;
  const client = clientCommand(name);
  return client && [`Usage: gcontext ${client.usage}`, "", ...client.about, ...(client.optionsHelp ? ["", client.optionsHelp] : [])].join("\n");
}

export function mainHelp(): string {
  const rows = (group: Command["group"]) => Object.values(COMMANDS).filter((command) => command.group === group).map((command) => `  ${command.usage.padEnd(33)}${command.short}`).join("\n");
  const clients = clientCommands().map(({ command }) => `  ${command.usage.padEnd(33)}${command.about[0] ?? ""}`).join("\n");
  const options = clientCommands().flatMap(({ command }) => command.optionsHelp ? [command.optionsHelp] : []).join("\n");
  return `Usage: gcontext <command> [options]

Set up a project: gcontext guide\n\nEvery day:
  ${"(no word)".padEnd(33)}Open the handbook of this folder and its changes in the browser.
${rows("every day")}

Review:
${rows("review")}

Advanced:
${rows("advanced")}${clients ? `\n${clients}` : ""}

${options ? `${options}\n\n` : ""}gcontext <command> --help shows one command. gcontext --version (-v) shows the version.
Model calls: capture, preanalyse, retry, and the capture of each session when it ends (gcontext off stops it).
With no <name>, a command takes the handbook of this folder.
The state of a handbook is in ${dataDirectory()}/<name>/ (GCONTEXT_DATA_DIR sets the data folder).`;
}
