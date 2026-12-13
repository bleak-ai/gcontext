// The cli.ts of the client claude-code (client.json, "commands"). gcontext connect <server> <name>: the one setup
// on the machine of an agent for a handbook that lives on a server (gcontext serve, handbook/server/setup/). It asks the server to make the agent file of this machine, adds the MCP door as the
// local MCP server gcontext of the project, and writes the hooks of the project as curl calls to the server, with the
// same merge as gcontext load --on: the other hooks stay, and the prior status line is saved. After the setup no
// gcontext code runs on this machine: the hooks need sh, curl, and jq. gcontext load <name> --off gives the prior
// settings back (off below, through the loader of the core: src/cli/client-commands.ts). No guard: no handbook file is
// on this machine, and the door only reads. No model call. This file uses only the tools of the contract (CliTools).
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { delimiter, join, resolve } from "node:path";
import type { CliTools } from "../../src/gateway/agents/clients.js";

type Json = Record<string, unknown>;
type Agent = ReturnType<CliTools["claudeCode"]["agentFile"]>;

// <data folder>/<name>/load/connect.json on the machine of the agent: what connect wrote, for a second connect and for
// --off. owned: the commands of the hooks and of the status line. mcp: the address of the MCP server that connect added.
interface ConnectState {
  schema: 1; name: string; server: string; agent: string; project: string; enabled: boolean;
  owned: string[]; previousStatusLine?: unknown; installedStatusLine?: unknown; mcp?: string;
}

// One sh call: the script as one word, then its values as arguments, so no value is read as shell text.
const shOf = (quote: (value: string) => string) => (script: string, ...values: string[]) => `sh -c ${quote(script)} gcontext ${values.map(quote).join(" ")}`;

// Each script is one line of sh with no single quote, so the command in the settings reads as it runs. The hooks of the
// plugin (plugin/hooks/hooks.json) run the same three scripts with the values of their env: npm run e2e:plugin checks
// that they stay the same.
// The start hook. $1 the hook address, $2 the server name, $3 the handbook. The answer of the server is the start text.
// When the server does not answer within 4 seconds, or answers an error, the user gets one line and the session starts.
export const START = [
  'o=$(curl -sS -f -m 4 --data-binary @- "$1" 2>&1) && { printf "%s\\n" "$o"; exit 0; }',
  'r=$(printf "%s" "$o" | tail -n 1 | sed "s/^curl: ([0-9]*) //")',
  'r=$(printf "%s" "$r" | tr -d "\\042\\134" | tr -c "[:print:]" " ")',
  'printf "{\\"systemMessage\\":\\"gcontext: the handbook %s is not loaded from %s: %s\\"}\\n" "$3" "$2" "$r"',
].join("; ");
// The prompt, read, and compaction hooks. $1 the hook address. Only a full answer of the server is printed.
export const EVENT = 'o=$(curl -sf -m 4 --data-binary @- "$1") && printf "%s\\n" "$o"; exit 0';
// The count of new main messages after which the Stop send adds the ready mark count: a long conversation that never
// compacts and never ends is captured during the work. A main
// message is a line of the record that the reader takes as new work: a user or an assistant message, not of a
// subagent, not a compaction summary (mainMessage of src/readers/claude-code/conversation.ts). Each tool call and each
// tool result is one. The words of the reason count in client.json say the same number: npm run e2e:automatic checks it.
export const READY_COUNT = 100;
// The jq filter of a main message, in the double quotes of a script.
const MAIN = 'select((.type==\\"user\\" or .type==\\"assistant\\") and .isSidechain!=true and .isCompactSummary!=true and .isVisibleInTranscriptOnly!=true) | 1';
// The Stop, SessionEnd, and PreCompact sends, async: the raw record of the session, and the ready mark of automatic
// capture. $1 the record address, $2 the hook: stop, end, or compact. jq reads the record path and the session ID from
// the input. Claude Code writes the last answer of a turn after Stop starts, so the send waits 2 seconds first.
// SessionEnd sends the last turn of a session. A failure prints nothing: the next send holds the full record.
// The ready mark (?ready=<reason>): ended at SessionEnd (also after /clear), compacted at PreCompact, and count at a Stop
// when the record has READY_COUNT main messages more than at the last mark of the session. The count of the last mark
// is in the file <TMPDIR>/gcontext-ready/<session>.count of this machine.
// A lost end mark: SessionEnd has a short time, and Claude Code may end it during the 2 seconds. So the send first
// writes the file <TMPDIR>/gcontext-ready/<session>.end (the address, the record path, the hook input), and empties it
// when the send passes. Each later send of the same address (the next Stop, PreCompact, or SessionEnd of the agent, for
// example the first answer of the next conversation) sends the record of each such file again with ready=ended.
// No file is removed: an empty file is a mark that arrived.
export const SEND = [
  'i=$(cat)',
  'm=$2',
  't=$TMPDIR; [ -n "$t" ] || t=/tmp; d="$t/gcontext-ready"',
  'k=$(printf "%s" "$i" | jq -r ".session_id // empty" 2>/dev/null | tr -cd "A-Za-z0-9._-")',
  'p=$(printf "%s" "$i" | jq -r ".transcript_path // empty" 2>/dev/null)',
  '[ "$m" = end ] && [ -n "$k" ] && mkdir -p "$d" 2>/dev/null && printf "%s\\n%s\\n%s\\n" "$1" "$p" "$(printf "%s" "$i" | jq -c . 2>/dev/null)" > "$d/$k.end" 2>/dev/null',
  'sleep 2',
  `n=0; [ -f "$p" ] && n=$(jq -r "${MAIN}" "$p" 2>/dev/null | wc -l | tr -cd "0-9"); [ -n "$n" ] || n=0`,
  'l=0; [ -n "$k" ] && [ -f "$d/$k.count" ] && l=$(head -n 1 "$d/$k.count" | tr -cd "0-9"); [ -n "$l" ] || l=0',
  `r=""; [ "$m" = end ] && r=ended; [ "$m" = compact ] && r=compacted; [ -z "$r" ] && [ $((n - l)) -ge ${READY_COUNT} ] && r=count`,
  'q=""; [ -n "$r" ] && q="?ready=$r"',
  '[ -f "$p" ] && curl -sf -m 60 --form-string "input=$i" -F "record=@$p" "$1$q" >/dev/null 2>&1 && { [ -n "$r" ] && [ -n "$k" ] && mkdir -p "$d" 2>/dev/null && printf "%s\\n" "$n" > "$d/$k.count"; [ "$m" = end ] && [ -n "$k" ] && : > "$d/$k.end"; }',
  'for e in "$d"/*.end; do [ -s "$e" ] || continue; [ "$m" = end ] && [ "$e" = "$d/$k.end" ] && continue; [ "$(head -n 1 "$e")" = "$1" ] || continue; x=$(sed -n 2p "$e"); y=$(sed -n 3p "$e"); [ -f "$x" ] || { : > "$e"; continue; }; curl -sf -m 60 --form-string "input=$y" -F "record=@$x" "$1?ready=ended" >/dev/null 2>&1 && : > "$e"; done',
  'exit 0',
].join("; ");
// The hook of each send, and the word of the hook in $2 of SEND.
export const SENDS = [{ event: "Stop", hook: "stop" }, { event: "SessionEnd", hook: "end" }, { event: "PreCompact", hook: "compact" }] as const;

// The handbook copy: a read-only copy of the handbook in the folder
// gcontext-handbook/ of the project, for the person to look at in the editor. The hook COPY runs async at the start of a
// session and after each answer, for every agent: the server knows the switch Handbook copy of the agent, so the switch
// works with no new connect. $1 the hook address, $2 the project folder. Only sh, curl, and jq (and the tools of the base
// system: mkdir, mv, find, cmp, grep, sed, and git when it is there).
// The names in the project folder, all fixed: gcontext-handbook/ (the copy), .gcontext-handbook.lock/ (the lock, an
// empty folder), .gcontext-handbook.new/ (the next copy while it is written), .gcontext-handbook.old/ (the copy before
// the last update). The version of the copy is gcontext-handbook/.version, and its list of paths gcontext-handbook/.files:
// both are hidden, and the swap moves them with the files, so the version never names other files than the copy holds.
// The steps:
//   1. The lock: mkdir of the lock folder. When it is there, the hook ends; a lock older than 10 minutes is stale (a hook
//      that was killed), so the hook takes it.
//   2. POST $1?copy=<version>. Any failure, "off", or "same": the lock goes and the copy stays as it is. The answer goes to
//      the fixed file <TMPDIR>/gcontext-handbook-<project key>.json, written again at each update.
//   3. A .new or .old folder of an earlier update moves to <TMPDIR>/gcontext-handbook-trash/, so the two names are free.
//      No file is removed: the system clears its temporary folder.
//   4. Each path is checked first: a path that is empty, starts with "/" or ".", has a hidden part, "..", a backslash,
//      or a line end refuses the whole update. A root CHANGES.md of the handbook is left out: the copy has its own.
//   5. Each file goes into .new/, then .version, .files, and CHANGES.md: the changed, new, and removed paths, compared
//      with the copy before. An update with no changed path keeps the copy and its CHANGES.md, and writes only the version.
//   6. The swap: the copy to .old/, .new/ to the copy. Then the lines gcontext-handbook/ and .gcontext-handbook.* go in
//      the exclude file of the repo (git rev-parse --git-path info/exclude, also in a worktree), when a line is missing.
//      A project with no git gets no line.
// The only removal is rmdir of the empty lock folder.
export const COPY = [
  'p=$2; c="$p/gcontext-handbook"; l="$p/.gcontext-handbook.lock"; w="$p/.gcontext-handbook.new"; o="$p/.gcontext-handbook.old"',
  'case "$p" in /*) ;; *) exit 0;; esac; [ -d "$p" ] || exit 0',
  'command -v jq >/dev/null 2>&1 || exit 0',
  'if ! mkdir "$l" 2>/dev/null; then [ -n "$(find "$l" -maxdepth 0 -type d -mmin +10 2>/dev/null)" ] || exit 0; rmdir "$l" 2>/dev/null; mkdir "$l" 2>/dev/null || exit 0; fi',
  'q() { rmdir "$l" 2>/dev/null; exit 0; }',
  't=$TMPDIR; [ -n "$t" ] || t=/tmp; k=$(printf "%s" "$p" | tr -c "A-Za-z0-9._-" "-"); a="$t/gcontext-handbook-$k"; g="$t/gcontext-handbook-trash"',
  'v=""; [ -f "$c/.version" ] && v=$(head -n 1 "$c/.version" | tr -cd "A-Za-z0-9")',
  'curl -sf -m 30 -X POST -o "$a.json" "$1?copy=$v" 2>/dev/null || q',
  '[ "$(jq -r ".copy // empty" "$a.json" 2>/dev/null)" = files ] || q',
  'n=$(jq -r ".version // empty" "$a.json" 2>/dev/null | tr -cd "A-Za-z0-9"); [ -n "$n" ] || q',
  'jq -e "(.files | type) == \\"array\\" and all(.files[]; (.path | type) == \\"string\\" and (.text | type) == \\"string\\" and (.path | contains(\\"\\n\\") | not))" "$a.json" >/dev/null 2>&1 || q',
  'for x in "$w" "$o"; do [ -e "$x" ] || [ -L "$x" ] || continue; mkdir -p "$g" 2>/dev/null; mv "$x" "$g/$k$(basename "$x").$$.$(date +%s)" 2>/dev/null; { [ -e "$x" ] || [ -L "$x" ]; } && q; done',
  'mkdir "$w" 2>/dev/null || q',
  'jq -r ".files[].path | select(. != \\"CHANGES.md\\")" "$a.json" > "$w/.files" 2>/dev/null || q',
  'b=0; while IFS= read -r f; do case "$f" in ""|/*|.*|*/.*|*..*|*\\\\*) b=1;; esac; done < "$w/.files"; [ "$b" = 0 ] || q',
  'while IFS= read -r f; do mkdir -p "$w/$(dirname "$f")" 2>/dev/null; jq -j --arg f "$f" "first(.files[] | select(.path == \\$f)) | .text" "$a.json" > "$w/$f" 2>/dev/null || b=1; done < "$w/.files"; [ "$b" = 0 ] || q',
  'printf "%s\\n" "$n" > "$w/.version"',
  ': > "$a.changed"; : > "$a.new"; : > "$a.removed"',
  'while IFS= read -r f; do if [ -f "$c/$f" ] && grep -qxF -- "$f" "$c/.files" 2>/dev/null; then cmp -s "$c/$f" "$w/$f" || printf "%s\\n" "$f" >> "$a.changed"; else printf "%s\\n" "$f" >> "$a.new"; fi; done < "$w/.files"',
  '[ -f "$c/.files" ] && while IFS= read -r f; do grep -qxF -- "$f" "$w/.files" || printf "%s\\n" "$f" >> "$a.removed"; done < "$c/.files"',
  'if [ -d "$c" ] && [ ! -s "$a.changed" ] && [ ! -s "$a.new" ] && [ ! -s "$a.removed" ]; then printf "%s\\n" "$n" > "$c/.version"; mkdir -p "$g" 2>/dev/null; mv "$w" "$g/$k.same.$$.$(date +%s)" 2>/dev/null; q; fi',
  '{ printf "# Changes in the handbook copy\\n\\nThe last update with a change: %s. This folder is a read-only copy of the handbook on the server. Change the handbook with the gcontext tools or in gcontext.\\n" "$(date "+%Y-%m-%d %H:%M")"; [ -s "$a.changed" ] && { printf "\\n## Changed\\n\\n"; sed "s/^/- /" "$a.changed"; }; [ -s "$a.new" ] && { printf "\\n## New\\n\\n"; sed "s/^/- /" "$a.new"; }; [ -s "$a.removed" ] && { printf "\\n## Removed\\n\\n"; sed "s/^/- /" "$a.removed"; }; } > "$w/CHANGES.md"',
  'if [ -e "$c" ] || [ -L "$c" ]; then mv "$c" "$o" 2>/dev/null || q; fi; mv "$w" "$c" 2>/dev/null || { mv "$o" "$c" 2>/dev/null; q; }',
  'e=""; command -v git >/dev/null 2>&1 && e=$(cd "$p" && git rev-parse --git-path info/exclude 2>/dev/null)',
  'if [ -n "$e" ]; then case "$e" in /*) ;; *) e="$p/$e";; esac; mkdir -p "$(dirname "$e")" 2>/dev/null; [ -s "$e" ] && [ -n "$(tail -c 1 "$e")" ] && printf "\\n" >> "$e"; for x in "gcontext-handbook/" ".gcontext-handbook.*"; do grep -qsxF -- "$x" "$e" || printf "%s\\n" "$x" >> "$e"; done; fi',
  'q',
].join("; ");
// The events of the hook COPY: the start of a session, and after each answer.
export const COPY_EVENTS = ["SessionStart", "Stop"] as const;
// The lines of the hook COPY in the exclude file of the repo. gcontext load <name> --off takes them out.
export const COPY_EXCLUDE = ["gcontext-handbook/", ".gcontext-handbook.*"] as const;

// The hooks of the plugin gcontext (plugin/hooks/hooks.json): the
// events of connect and the same three scripts. The plugin knows only the server, its option server
// ($CLAUDE_PLUGIN_OPTION_SERVER, from claude plugin install --config server=<address>). Each hook first asks the server
// where this project goes, POST <server>/hooks/where with the project folder (pwd -P of the folder of Claude Code, as
// the realpath of connect, so the records keep the project key of connect) and the machine (hostname -s). jq builds the
// body, so no value is read as JSON or as shell text. The answer names the handbook and the agent; then the hook runs
// its script with the addresses of connect: /hooks/<name>/<agent> and /records/<name>/<agent>, with the hook input on
// its stdin.
// Only the start hook asks the server, with 2 seconds, so a start takes 6 seconds at most. It writes the answer for the
// session to a cache file in the temporary folder, <TMPDIR>/gcontext-plugin-<session_id> (the session_id cut as the
// status line cuts it): "<name> <agent>", or "none" for a project with no agent, an ignored project, the hooks of
// connect, or no answer. The other hooks read only the cache: "none" ends the hook at once with no call, so a server
// that hangs never slows a prompt. With no cache file (the start did not run, or had no session_id), a hook asks the
// server once with 1 second, and writes the cache. A Connect during a session counts from the next start.
// Only the start hook prints a line, and only once a session: no server option; a project with no agent ("this project
// is not connected", the server keeps it on the waiting list); a server that does not answer. An ignored project
// prints nothing. A project with the hooks of gcontext connect (a /records/ address in .claude/settings.local.json)
// gets nothing from the plugin: no line, no call. No status line: a plugin cannot set one. Each command is one line of
// sh: no shell script file. The file is the output of this function: npm run plugin:hooks writes it, and npm run
// e2e:plugin checks that they are the same.
// events: the hook events of the load of the Claude Code reader; readTool: the read tool of the door in the plugin.
export function pluginHooks(events: readonly string[], readTool: string): { description: string; hooks: Json } {
  const message = (text: string) => `printf "{\\"systemMessage\\":\\"gcontext: ${text}\\"}\\n"`;
  // The script of connect, with the hook input i on its stdin.
  const run = (script: string, ...args: string[]) => `printf "%s" "$i" | sh -c '${script}' gcontext ${args.join(" ")}`;
  // No ${...} in a command: Claude Code fills ${...} forms of a plugin hook command itself.
  // s the server; i the hook input; f the cache file of the session, empty with no session_id.
  const head = (start: boolean) => [
    's=$(printf "%s" "$CLAUDE_PLUGIN_OPTION_SERVER" | sed "s#/*\\$##")',
    start ? `[ -n "$s" ] || { ${message("the plugin has no server address. Set it with claude plugin configure gcontext, then start Claude Code again.")}; exit 0; }` : '[ -n "$s" ] || exit 0',
    'i=$(cat)',
    'k=$(printf "%s" "$i" | jq -r ".session_id // empty" 2>/dev/null | tr -cd "A-Za-z0-9._-")',
    't=$TMPDIR; [ -n "$t" ] || t=/tmp; f=""; [ -n "$k" ] && f="$t/gcontext-plugin-$k"',
  ];
  // The where call with a limit in seconds: p the project folder, c the HTTP code (000 with no answer), o the body.
  const where = (limit: number) => [
    'm=$(hostname -s 2>/dev/null | tr -cd "A-Za-z0-9._-")',
    'b=$(jq -cn --arg p "$p" --arg m "$m" "{project: \\$p, machine: \\$m}" 2>/dev/null)',
    `o=$(printf "%s" "$b" | curl -s -m ${limit} -H "content-type: application/json" --data-binary @- -w "\\n%{http_code}" "$s/hooks/where" 2>/dev/null)`,
    'c=$(printf "%s" "$o" | tail -n 1 | tr -cd "0-9"); o=$(printf "%s" "$o" | sed "\\$d"); [ -n "$c" ] || c=000',
  ].join("; ");
  const project = 'p=$(cd "$CLAUDE_PROJECT_DIR" 2>/dev/null && pwd -P) || p=$(pwd -P)';
  const connected = 'grep -qsE "/records/[A-Za-z0-9._-]+/" "$p/.claude/settings.local.json"';
  // The answer of 200 as the cache holds it: "<name> <agent>", cut to the name rules.
  const pair = 'r="$(printf "%s" "$o" | jq -r ".name // empty" 2>/dev/null | tr -cd "A-Za-z0-9._-") $(printf "%s" "$o" | jq -r ".agent // empty" 2>/dev/null | tr -cd "A-Za-z0-9._-")"';
  const keep = '[ -z "$f" ] || printf "%s\\n" "$r" > "$f" 2>/dev/null';
  // The handbook n and the agent a of the cache line r.
  const split = [
    'n=$(printf "%s" "$r" | cut -d " " -f 1 | tr -cd "A-Za-z0-9._-"); a=$(printf "%s" "$r" | cut -s -d " " -f 2 | tr -cd "A-Za-z0-9._-")',
    '[ -n "$n" ] && [ -n "$a" ] || exit 0',
  ];
  const start = [
    ...head(true),
    project,
    `if ${connected}; then r=none; ${keep}; exit 0; fi`,
    `command -v jq >/dev/null 2>&1 || { ${message("jq is not installed on this machine. Install jq, then start Claude Code again.")}; exit 0; }`,
    where(2),
    `r=none; [ "$c" = 200 ] && ${pair}; ${keep}`,
    'h=$(printf "%s" "$s" | sed -e "s#^[a-zA-Z]*://##" -e "s#[:/].*##" | tr -cd "A-Za-z0-9._-")',
    'u=$(printf "%s" "$s" | tr -d "\\042\\134" | tr -c "[:print:]" " ")',
    `if [ "$c" = 404 ]; then printf "%s" "$o" | grep -q "ignored.:true" && exit 0; ${message("this project is not connected to a handbook. Connect it on the Agents tab of a handbook: %s")} "$u"; exit 0; fi`,
    `if [ "$c" != 200 ]; then ${message("no handbook is loaded: the server %s did not answer the plugin (HTTP %s).")} "$h" "$c"; exit 0; fi`,
    ...split,
    run(START, '"$s/hooks/$n/$a"', '"$h"', '"$n"'),
  ].join("; ");
  const quiet = (script: string, route: string, ...extra: string[]) => [
    ...head(false),
    `if [ -n "$f" ] && [ -f "$f" ]; then r=$(head -n 1 "$f"); else ${project}; r=none; if ! ${connected}; then ${where(1)}; [ "$c" = 200 ] && ${pair}; fi; ${keep}; fi`,
    '[ "$r" = none ] && exit 0',
    ...split,
    run(script, `"$s/${route}/$n/$a"`, ...extra),
  ].join("; ");
  const event = quiet(EVENT, "hooks");
  const hooks: Json = {};
  for (const hookEvent of events) {
    hooks[hookEvent] = [{ ...(hookEvent === "PostToolUse" ? { matcher: readTool } : {}), hooks: [{ type: "command", command: hookEvent === "SessionStart" ? start : event, timeout: 10 }] }];
  }
  // The sends, each a group of its own after the group of the load, as connect adds them.
  for (const { event: hookEvent, hook } of SENDS) {
    hooks[hookEvent] = [...((hooks[hookEvent] ?? []) as unknown[]), { hooks: [{ type: "command", command: quiet(SEND, "records", hook), async: true, timeout: 60 }] }];
  }
  // The handbook copy, a group of its own after the others, as connect adds it. It runs in the folder of Claude Code,
  // p. At the start it runs next to the start hook, so with no cache yet it asks where itself, with 1 second.
  const copy = [
    ...head(false),
    project,
    `if [ -n "$f" ] && [ -f "$f" ]; then r=$(head -n 1 "$f"); else r=none; if ! ${connected}; then ${where(1)}; [ "$c" = 200 ] && ${pair}; fi; ${keep}; fi`,
    '[ "$r" = none ] && exit 0',
    ...split,
    run(COPY, '"$s/hooks/$n/$a"', '"$p"'),
  ].join("; ");
  for (const hookEvent of COPY_EVENTS) {
    hooks[hookEvent] = [...((hooks[hookEvent] ?? []) as unknown[]), { hooks: [{ type: "command", command: copy, async: true, timeout: 60 }] }];
  }
  return { description: "gcontext: the handbook at the start, the reads of the gcontext tools, the session after each answer with the ready marks of automatic capture, and the handbook copy. The output of pluginHooks in clients/claude-code/cli.ts.", hooks };
}

// The status line. $1 the prior status command, $2 the name of the cache file, $3 the status address. The prior command
// prints its lines first, as with the local read status. The server has 1.5 seconds; else the last known text shows,
// from a file in the temporary folder. It never prints an error. inner: the variable of the inner status command.
const statusScript = (inner: string) => [
  'i=$(cat)',
  `if [ -n "$1" ] && [ -z "$${inner}" ]; then b=$(printf "%s" "$i" | ${inner}=1 sh -c "$1" 2>/dev/null); [ -n "$b" ] && printf "%s\\n" "$b"; fi`,
  's=$(printf "%s" "$i" | jq -r ".session_id // empty" 2>/dev/null | tr -cd "A-Za-z0-9._-")',
  'f="${TMPDIR:-/tmp}/gcontext-status-$2-$s"',
  'if o=$(printf "%s" "$i" | curl -sf -m 1.5 --data-binary @- "$3"); then printf "%s\\n" "$o" > "$f"; fi',
  'cat "$f" 2>/dev/null',
  'exit 0',
].join("; ");

// The install ID of the plugin of this client: the plugin gcontext of the marketplace gcontext (.claude-plugin/ at the
// root of the repo).
const PLUGIN = "gcontext@gcontext";

const stateFile = (tools: CliTools, name: string) => join(tools.stateFolder(name), "load", "connect.json");
function readState(tools: CliTools, name: string): ConnectState | undefined {
  const file = stateFile(tools, name);
  if (!existsSync(file)) return undefined;
  try { return JSON.parse(readFileSync(file, "utf8")) as ConnectState; } catch { throw new Error(`${file} is not JSON. Fix it, or move it away, then run the command again.`); }
}

// The claude command of Claude Code, for the MCP server of the project. quiet: a failure gives false.
function claude(tools: CliTools, project: string, args: string[], quiet = false): boolean {
  const run = spawnSync("claude", args, { cwd: project, encoding: "utf8", timeout: 60000 });
  if (run.error) {
    if ((run.error as NodeJS.ErrnoException).code === "ENOENT") throw new Error("The claude command is not on PATH. Install Claude Code, then run the command again.");
    throw run.error;
  }
  if (run.status === 0) return true;
  if (quiet) return false;
  throw new Error(`claude ${args.join(" ")} failed: ${(run.stderr || run.stdout).trim()}\nIf a local MCP server ${tools.door.server} of your own is in this project, remove it with claude mcp remove --scope local ${tools.door.server}, then connect again.`);
}

// true: a file with this name that may run is in a folder of PATH. No command runs.
function onPath(command: string): boolean {
  return (process.env.PATH ?? "").split(delimiter).filter(Boolean).some((folder) => {
    try { const file = join(folder, command); accessSync(file, constants.X_OK); return statSync(file).isFile(); } catch { return false; }
  });
}

// The agent ID of this machine: the first part of its host name, for example macbook.
const defaultAgent = () => hostname().split(".")[0]!.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "agent";

// The server makes or updates the agent file of this machine and answers it.
async function agentOnServer(tools: CliTools, server: string, name: string, value: { id: string; label: string; project: string }): Promise<Agent> {
  let response: Response;
  try {
    response = await fetch(`${server}/agents/${encodeURIComponent(name)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value), signal: AbortSignal.timeout(15000) });
  } catch (error) {
    const cause = (error as { cause?: { message?: string } }).cause?.message ?? (error as Error).message;
    throw new Error(`The server ${server} did not answer: ${cause}. Start gcontext serve there, and check the address.`);
  }
  const text = await response.text();
  let body: { error?: string } | undefined;
  try { body = JSON.parse(text); } catch { body = undefined; }
  if (!response.ok) throw new Error(`The server ${server} refused the connection of ${name}: ${body?.error ?? text.slice(0, 200)}`);
  // The body of connect has no client, so the server answers the agent file of schema 1: the client with
  // registerDefault, this one.
  try { return tools.claudeCode.agentFile(body); }
  catch (error) { throw new Error(`The server ${server} answered no Claude Code agent: ${error instanceof Error ? error.message : String(error)}`); }
}

export async function connect(tools: CliTools, options: { server: string; name: string; agent?: string; label?: string; project?: string }): Promise<string> {
  const { name } = options;
  const { read: settingsAt, hooksOff: disabledHooks, withoutCommands, same, plain, quote } = tools.settings;
  const sh = shOf(quote);
  if (!tools.isName(name)) throw new Error(`"${name}" is not a handbook name. Use letters, digits, ".", "_", and "-".`);
  let url: URL;
  try { url = new URL(options.server); } catch { throw new Error(`${options.server} is not an address. Give the address of gcontext serve, for example https://example-host.example.ts.net.`); }
  if (!["http:", "https:"].includes(url.protocol) || url.search || url.hash || url.username || url.password) throw new Error(`${options.server} is not an address of gcontext serve. Give http:// or https://, a host, and no query.`);
  const server = `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  const agent = options.agent ?? defaultAgent();
  if (!tools.isName(agent)) throw new Error(`"${agent}" is not an agent ID. Use letters, digits, ".", "_", and "-".`);
  const label = (options.label ?? hostname().split(".")[0]!).trim().slice(0, 80) || agent;
  const project = realpathSync(options.project ?? process.cwd());
  const stateDir = join(tools.stateFolder(name), "load"), localConfig = join(stateDir, "config.json");
  // The local hooks of the same handbook give the agent a handbook folder on this machine. One way at a time.
  if (existsSync(localConfig)) {
    const local = JSON.parse(readFileSync(localConfig, "utf8")) as { enabled?: boolean; project?: string };
    if (local.enabled && local.project === project) throw new Error(`The local hooks of ${name} are on in this project. Run gcontext load ${name} --off first, then connect.`);
  }
  const current = readState(tools, name);
  if (current?.enabled && current.project !== project) throw new Error(`${name} is connected in ${current.project}. Run gcontext load ${name} --off first.`);
  const claudeDir = join(project, ".claude"), settingsFile = join(claudeDir, "settings.local.json");
  if (existsSync(claudeDir) && lstatSync(claudeDir).isSymbolicLink()) throw new Error(`Refuse to write through the linked folder: ${claudeDir}`);
  const original = settingsAt(settingsFile);
  if (disabledHooks(project, original)) throw new Error("Project hooks are disabled. Set disableAllHooks to false in the Claude Code project settings, then connect again.");
  // The plugin and connect in one project send each call two times. One way at a time.
  let shared: Json = {};
  try { shared = settingsAt(join(claudeDir, "settings.json")); } catch { shared = {}; }
  const pluginOn = [original, shared].some((settings) => (settings.enabledPlugins as Json | undefined)?.[PLUGIN] === true);
  if (pluginOn) throw new Error(`The plugin ${PLUGIN} is on in this project. Turn it off in Claude Code first (/plugin disable ${PLUGIN}), or use only the plugin.`);
  // The MCP door needs the claude command. The check comes before the register, so a connect that cannot finish leaves
  // no agent on the server.
  if (!onPath("claude")) throw new Error("The claude command is not on PATH. Install Claude Code, then run gcontext connect again. No agent was registered.");
  const made = await agentOnServer(tools, server, name, { id: agent, label, project });

  // The settings: the hooks of an earlier connect go, and the status line that it replaced comes back first.
  const next = withoutCommands(original, new Set(current?.enabled ? current.owned : []));
  if (current?.enabled && current.installedStatusLine !== undefined && same(next.statusLine, current.installedStatusLine)) {
    if (current.previousStatusLine === undefined) delete next.statusLine;
    else next.statusLine = current.previousStatusLine;
  }
  // The door with the agent in its address, so the server knows who reads (src/gateway/agents/seen.ts). A connect of an
  // earlier version wrote /mcp/<name>: the next connect replaces the MCP server with this address.
  const hookAddress = `${server}/hooks/${name}/${agent}`, door = `${server}/mcp/${name}/${agent}`;
  const start = sh(START, hookAddress, url.hostname, name), event = sh(EVENT, hookAddress);
  const sends = SENDS.map(({ event: hookEvent, hook }) => ({ hookEvent, command: sh(SEND, `${server}/records/${name}/${agent}`, hook) }));
  const status = sh(statusScript(tools.claudeCode.statusInner), tools.claudeCode.priorStatusCommand(next.statusLine, project) ?? "", `${name}-${agent}`, `${hookAddress}?status`);
  const hooks = (next.hooks ?? {}) as Json;
  const add = (hookEvent: string, group: Json) => { hooks[hookEvent] = [...((hooks[hookEvent] ?? []) as unknown[]), group]; };
  for (const hookEvent of tools.claudeCode.events) {
    add(hookEvent, { ...(hookEvent === "PostToolUse" ? { matcher: tools.door.readTool } : {}), hooks: [{ type: "command", command: hookEvent === "SessionStart" ? start : event, timeout: 10 }] });
  }
  if (made.records) for (const { hookEvent, command } of sends) add(hookEvent, { hooks: [{ type: "command", command, async: true, timeout: 60 }] });
  // The handbook copy, for every agent: the server answers "off" while the switch Handbook copy of the agent is off.
  const copy = sh(COPY, hookAddress, project);
  for (const hookEvent of COPY_EVENTS) add(hookEvent, { hooks: [{ type: "command", command: copy, async: true, timeout: 60 }] });
  next.hooks = hooks;
  const installedStatusLine = { type: "command", command: status, padding: 0, refreshInterval: 1 };
  const state: ConnectState = { schema: 1, name, server, agent, project, enabled: true, owned: [start, event, ...sends.map((item) => item.command), copy, status],
    previousStatusLine: next.statusLine, installedStatusLine, mcp: door };
  next.statusLine = installedStatusLine;
  if (current !== undefined && same(plain(next), plain(original)) && same(plain(state), plain(current))) {
    return `${name} is connected to ${url.hostname} already. No change. No model call.`;
  }
  // The MCP door first: if claude refuses it, no setting changes.
  if (current?.enabled && current.mcp) claude(tools, project, ["mcp", "remove", "--scope", "local", tools.door.server], true);
  claude(tools, project, ["mcp", "add", "--scope", "local", "--transport", "http", tools.door.server, door]);
  mkdirSync(claudeDir, { recursive: true });
  mkdirSync(stateDir, { recursive: true, mode: 0o700 });
  // An exact snapshot of the settings before, for inspection. An earlier one stays.
  tools.writeJson(join(stateDir, `settings-before-connect-${Date.now()}.json`), original);
  tools.writeJson(stateFile(tools, name), state);
  tools.writeJson(settingsFile, next);
  return [
    `Connected ${name} to ${url.hostname}. No model call.`,
    "",
    `  agent   ${made.id} (${made.reader.name})`,
    `  load    ${made.load}`,
    `  add     ${made.add}`,
    "  hooks   curl calls in .claude/settings.local.json",
    `  door    MCP server ${tools.door.server}, local to this project`,
    "  copy    gcontext-handbook/ in this folder, when the switch Copy in the project folder of the agent is on (the Agents tab)",
    "",
    "The prior status line is saved, and its lines show above the handbook reads.",
    `Off: gcontext load ${name} --off`,
    "Next: open Claude Code in this folder.",
  ].join("\n");
}

// --off of a connected project (gcontext load <name> --off): the hooks and the status line of connect go, the prior
// status line comes back if connect still owns the status line, and the MCP server gcontext goes. undefined: no connect
// is on for this handbook.
export function disconnect(tools: CliTools, name: string): string | undefined {
  const { read: settingsAt, withoutCommands, same } = tools.settings;
  const state = readState(tools, name);
  if (!state?.enabled) return undefined;
  const notes: string[] = [];
  const claudeDir = join(state.project, ".claude"), settingsFile = join(claudeDir, "settings.local.json");
  if (!existsSync(state.project)) notes.push(`The project folder ${state.project} does not exist. Its settings did not change.`);
  else {
    if (existsSync(claudeDir) && lstatSync(claudeDir).isSymbolicLink()) throw new Error(`Refuse to write through the linked folder: ${claudeDir}`);
    const next = withoutCommands(settingsAt(settingsFile), new Set(state.owned));
    if (state.installedStatusLine !== undefined && same(next.statusLine, state.installedStatusLine)) {
      if (state.previousStatusLine === undefined) delete next.statusLine;
      else next.statusLine = state.previousStatusLine;
    }
    if (existsSync(settingsFile)) tools.writeJson(settingsFile, next);
    let removed = false;
    try { removed = !state.mcp || claude(tools, state.project, ["mcp", "remove", "--scope", "local", tools.door.server], true); } catch { removed = false; }
    if (!removed) notes.push(`Remove the MCP server by hand: claude mcp remove --scope local ${tools.door.server}, in ${state.project}.`);
    const exclude = excludeOff(state.project);
    if (exclude) notes.push(`The lines of the handbook copy are out of ${exclude}.`);
    if (existsSync(join(state.project, "gcontext-handbook"))) notes.push(`The folder gcontext-handbook/ stays in ${state.project}, with its last copy. Remove it by hand when you do not need it.`);
  }
  tools.writeJson(stateFile(tools, name), { ...state, enabled: false });
  return [`Disconnected ${name} from ${new URL(state.server).hostname}. The hooks and the MCP server ${tools.door.server} of the project are off, and the prior status line is back. Start a new Claude Code conversation.`, ...notes].join("\n");
}

// The lines of the handbook copy (COPY_EXCLUDE) out of the exclude file of the repo of the project, also for a project in
// a worktree. Gives the file when a line went, else undefined: no git, no repo, or no line.
function excludeOff(project: string): string | undefined {
  const found = spawnSync("git", ["rev-parse", "--git-path", "info/exclude"], { cwd: project, encoding: "utf8", timeout: 15000 });
  if (found.error || found.status !== 0 || !found.stdout.trim()) return undefined;
  const file = resolve(project, found.stdout.trim());
  if (!existsSync(file)) return undefined;
  const lines = readFileSync(file, "utf8").split("\n");
  const kept = lines.filter((line) => !(COPY_EXCLUDE as readonly string[]).includes(line));
  if (kept.length === lines.length) return undefined;
  writeFileSync(file, kept.join("\n"));
  return file;
}

// The contract of a cli.ts (ClientCli): the one command of client.json, and the part of gcontext load <name> --off.
export async function run(command: string, words: string[], options: Record<string, string>, tools: CliTools): Promise<string> {
  if (command !== "connect") throw new Error(`The client claude-code has no command ${command}.`);
  return connect(tools, { server: words[0]!, name: words[1]!, agent: options.agent, label: options.label, project: options.project });
}
export const off = (name: string, tools: CliTools) => disconnect(tools, name);
