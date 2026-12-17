// The command lines that gcontext writes into the settings of an agent (hooks, status line, the /gcontext commands), and
// the way it starts an agent program. One place, so macOS, Linux and Windows get the same rules.
//
// POSIX: each word in single quotes, with the absolute node, as before (byte-identical, so an install of before is found).
// Windows: Claude Code runs a hook and the status line in Git Bash, or in PowerShell when Git Bash is missing. Git Bash
// eats a backslash outside quotes, and PowerShell cannot start a quoted program path without "&". So the line is
// `node "C:/Users/x/.../gcontext.js" local-event claude SessionEnd`: node from PATH, forward slashes, double quotes. It
// is valid in Git Bash, PowerShell and cmd. The cost: node is not pinned on Windows.
import { resolve } from "node:path";
import { Fault } from "./messages.js";

export const windows = process.platform === "win32";
export const posixQuote = (word: string) => "'" + word.replaceAll("'", "'\\''") + "'";
// A path with forward slashes, the form that every Windows shell reads.
export const slash = (path: string) => windows ? path.replaceAll("\\", "/") : path;
function windowsWord(word: string) {
  if (/["$`%]/.test(word)) throw new Fault("INTERNAL_START", { error: "`" + word + "`" });
  return /^[A-Za-z0-9._:/@=+-]+$/.test(word) ? word : '"' + word + '"';
}
// The line that runs a script of gcontext with node and words. node: the absolute node (POSIX only).
export function commandLine(node: string, script: string, ...words: string[]) {
  if (!windows) return [node, script, ...words].map(posixQuote).join(" ");
  return ["node", windowsWord(slash(script)), ...words.map(windowsWord)].join(" ");
}
// The end of a line of commandLine, to find an entry that gcontext wrote with another node or program.
export function commandEnd(...words: string[]) {
  return windows ? " " + words.map(windowsWord).join(" ") : words.map(posixQuote).join(" ");
}
// The canonical form of a project folder, so one project has one key on Windows ("C:/a" from git and "c:\a" from a cwd).
export function canonical(path: string) {
  const full = resolve(path);
  return windows && /^[a-z]:/.test(full) ? full[0]!.toUpperCase() + full.slice(1) : full;
}

// How to start an agent program. A .cmd or .bat file (an npm shim on Windows) needs cmd.exe, so it runs through the
// shell with each word in double quotes. The words are flags and names, never the prompt (it goes on stdin).
export function agentSpawn(file: string, args: string[]): { command: string; args: string[]; shell: boolean } {
  if (windows && /\.(cmd|bat)$/i.test(file)) {
    const quoted = [file, ...args].map((word) => '"' + word.replaceAll('"', '""') + '"');
    return { command: quoted.join(" "), args: [], shell: true };
  }
  return { command: file, args, shell: false };
}
