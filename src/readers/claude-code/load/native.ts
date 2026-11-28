import { readFileSync, realpathSync, statSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { LoadEvent, LoadSnippet } from "../../../gateway/load/contract.js";
import { digest, handbookIsNew, handbookPath, inventory, readSnippet, safeLabel, within } from "../../../gateway/load/files.js";
import { addSnippets, alreadySupplied, applyEvent, saveEvent, viewOf, type LoadConfig } from "../../../gateway/load/state.js";
import { promptFile } from "../../../gateway/prompt.js";
import { localCapture, reviews } from "../../../gateway/state/local.js";
import { rawSettings, rulesInside } from "../../../gateway/state/paths.js";
import { DOOR_READ_TOOLS, parseReadAnswer, toolAnswerText } from "../../../gateway/server/read-answer.js";
import { claudeLoad } from "./index.js";

// The start text, and the setup line of a new handbook: the same line as the AGENTS.md block, with the exception to the
// rule of no writes.
const START = promptFile(new URL("context.md", import.meta.url));
const SETUP = promptFile(new URL("setup.md", import.meta.url));
const SETUP_LINE = promptFile(new URL("../../../cli/load-setup.md", import.meta.url));
// The same for a handbook of the local version (state/local.ts): who accepts a change, and the path of the rules.
const LOCAL_START = promptFile(new URL("context-local.md", import.meta.url));
const LOCAL_AUTO = promptFile(new URL("context-local-auto.md", import.meta.url));
const LOCAL_REVIEW = promptFile(new URL("context-local-review.md", import.meta.url));
const LOCAL_SETUP_LINE = promptFile(new URL("../../../cli/load-setup-local.md", import.meta.url));
const SKILL = fileURLToPath(new URL("../../../../skills/gcontext-seed/SKILL.md", import.meta.url));

type NativeInput = Record<string, unknown>;
const stateRoot = (config: LoadConfig) => resolve(config.stateDir, "..");
// The path of the rules file in the handbook folder: it is not in the tree, and a read of it is no handbook read.
const rulesPath = (config: LoadConfig) => rulesInside(config.handbook, rawSettings(stateRoot(config))?.rules);
// The start text of a local handbook. A handbook of before the local version keeps its text (context.md).
function startText(config: LoadConfig, snippets: string): string {
  const raw = rawSettings(stateRoot(config)), isNew = handbookIsNew(config.handbook);
  const base = { name: safeLabel(config.name), handbook: config.handbook, snippets };
  if (!localCapture(raw)) return START({ ...base, setup: isNew ? SETUP({ line: SETUP_LINE({ skill: SKILL }) }) : "" });
  const rules = typeof raw?.rules === "string" ? raw.rules : resolve(stateRoot(config), "rules.md");
  return LOCAL_START({ ...base, rules, changes: reviews(raw) ? LOCAL_REVIEW() : LOCAL_AUTO(), setup: isNew ? SETUP({ line: LOCAL_SETUP_LINE({ skill: SKILL, rules }) }) : "" });
}
const object = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

// The load of a server (gcontext serve, the tool claudeCodeLoad of src/gateway/server/client-routes.ts): the project folder is on the machine of the agent,
// so its path is a name only and the project check compares the path text. start: the start text of the load preset
// of the agent. A read counts when it comes through the read tool of the MCP door.
export interface RemoteLoad { start: (values: Record<string, string>) => string }

// Use returned text, not a later disk read, as evidence of a native Read result.
function nativeRead(config: LoadConfig, input: NativeInput): LoadSnippet | undefined {
  if (input.tool_name !== "Read") return undefined;
  const args = object(input.tool_input), response = object(input.tool_response);
  if (!args || !response || response.is_error === true || response.type !== "text") return undefined;
  const file = object(response.file);
  if (!file || typeof args.file_path !== "string" || typeof file.content !== "string") return undefined;
  const target = handbookPath(config.handbook, args.file_path);
  if (!target) return undefined;
  if (typeof file.filePath === "string" && handbookPath(config.handbook, file.filePath) !== target) return undefined;
  return returnedSnippet(config, target, file.content, file.startLine, file.numLines, file.totalLines);
}

// The answer of the read tool of the MCP door, as Claude Code gives it to the PostToolUse hook. Its first line names the
// file and the lines (src/gateway/server/read-answer.ts). The path of the tool input must name the same file.
function doorRead(config: LoadConfig, input: NativeInput): LoadSnippet | undefined {
  if (typeof input.tool_name !== "string" || !DOOR_READ_TOOLS.includes(input.tool_name)) return undefined;
  const args = object(input.tool_input);
  const answer = parseReadAnswer(toolAnswerText(input.tool_response) ?? "");
  if (!args || typeof args.path !== "string" || !answer) return undefined;
  const target = handbookPath(config.handbook, answer.path);
  if (!target || handbookPath(config.handbook, args.path) !== target) return undefined;
  return returnedSnippet(config, target, answer.text, answer.startLine, answer.endLine - answer.startLine + 1, answer.totalLines);
}

function returnedSnippet(config: LoadConfig, target: string, content: string, startLine: unknown, count: unknown, total: unknown): LoadSnippet | undefined {
  if (![startLine, count, total].every(n => typeof n === "number" && Number.isInteger(n) && n > 0)) return undefined;
  const endLine = (startLine as number) + (count as number) - 1;
  if (endLine > (total as number) || content.length > 250000) return undefined;
  const returnedLines = content.replace(/\r\n/g, "\n").split("\n");
  // Claude can count a final empty line as part of the result. Remove a transport
  // terminator only when the reported count explicitly excludes that extra line.
  if (returnedLines.length === (count as number) + 1 && returnedLines.at(-1) === "") returnedLines.pop();
  if (returnedLines.length !== count) return undefined;
  const text = returnedLines.join("\n");
  // A matching disk snapshot permits joining separate reads of the same file version.
  // If the file changed, keep an isolated hash for this exact returned excerpt.
  const raw = statSync(target).size <= 2_000_000 ? readFileSync(target, "utf8") : undefined;
  const lines = raw?.replace(/\r\n/g, "\n").split("\n") ?? [];
  const variants = [lines, ...(lines.at(-1) === "" ? [lines.slice(0, -1)] : [])];
  const matches = variants.some(candidate => candidate.length === total && candidate.slice((startLine as number) - 1, endLine).join("\n") === text);
  return { path: relative(realpathSync(config.handbook), target).split(sep).join("/"), text,
    startLine: startLine as number, endLine, totalLines: total as number,
    hash: matches && raw !== undefined ? digest(raw) : digest(`${startLine}:${total}:${text}`) };
}

export function nativeLoad(config: LoadConfig, input: NativeInput, status = false, remote?: RemoteLoad): object | string {
  if (!config.enabled) return status ? "" : {};
  if (typeof input.session_id !== "string" || !input.session_id.trim()) throw new Error("The load event has no session ID.");
  // On a server the project folder does not exist: compare the path text, and never open it.
  const inProject = (cwd: string) => remote ? isAbsolute(cwd) && within(resolve(config.project), resolve(cwd)) : within(realpathSync(config.project), realpathSync(cwd));
  if (typeof input.cwd !== "string" || !inProject(input.cwd)) return status ? "" : {};
  const session = input.session_id;
  const rules = rulesPath(config), files = inventory(config.handbook, rules);
  const view = viewOf(config, session, files);
  const mode = claudeLoad.modes[config.mode];
  const event: LoadEvent = { kind: "status", changed: false };
  const width = input.columns ?? input.terminal_width ?? Number(process.env.COLUMNS);
  if (typeof width === "number" && Number.isInteger(width) && width > 0) event.columns = width;
  if (status) {
    event.color = process.env.NO_COLOR === undefined && process.env.TERM !== "dumb";
    return mode.status?.(view, event) ?? mode.message?.(view, event) ?? "";
  }
  switch (input.hook_event_name) {
    case "SessionStart": event.kind = "start"; event.source = typeof input.source === "string" ? input.source : "startup"; break;
    case "UserPromptSubmit": event.kind = "prompt"; event.prompt = typeof input.prompt === "string" ? input.prompt : ""; break;
    case "PostToolUse": event.kind = "read"; break;
    case "PreCompact": event.kind = "compact"; break;
    default: return {};
  }
  const returned = event.kind === "read" ? (remote ? doorRead(config, input) : nativeRead(config, input)) : undefined;
  const observed = returned?.path === rules ? undefined : returned;
  if (event.kind === "read" && !observed) return {};
  const promptTurn = typeof input.prompt_id === "string" && input.prompt_id.trim() ? `prompt:${input.prompt_id}` : undefined;
  event.turn = event.kind === "prompt" ? promptTurn ?? `prompt:${randomUUID()}`
    : event.kind === "start" && event.source !== "compact" ? `start:${randomUUID()}`
    : event.kind === "read" ? promptTurn ?? view.turn : view.turn;
  applyEvent(view, event, []);
  // Save even an empty prompt boundary before selection, so stale rows cannot survive a failed selection.
  if (event.kind === "prompt") saveEvent(config, session, event, []);
  const readView = { ...view, records: view.records.filter(record => record.kind === "read" && record.turn === event.turn) };
  const observedRecords = observed && !alreadySupplied(readView, observed) ? [{ ...observed, kind: "read" as const }] : [];
  for (const record of observedRecords) view.records.push({ ...record, epoch: view.epoch, turn: event.turn, at: new Date().toISOString() });
  const selected = mode.select({ view, event, read: (path, startLine, maxLines) => readSnippet(config.handbook, path, startLine, maxLines) });
  // Every mode gives the root guide in the start text, at a startup, a resume, a clear, and after a compaction.
  if (event.kind === "start" && !selected.some(snippet => snippet.path === "index.md" && snippet.startLine === 1)) {
    const index = readSnippet(config.handbook, "index.md", 1, 120);
    if (index) selected.unshift(index);
  }
  const snippets: LoadSnippet[] = [];
  let size = 0;
  for (const snippet of selected) {
    if (size + snippet.text.length > 16000 || snippets.length >= 4 || alreadySupplied(view, snippet)) continue;
    // Confirm that a mode returned a permitted, unchanged excerpt.
    const source = readSnippet(config.handbook, snippet.path, snippet.startLine, snippet.endLine - snippet.startLine + 1);
    if (!source || source.text !== snippet.text || source.hash !== snippet.hash) continue;
    snippets.push(snippet);
    size += snippet.text.length;
    addSnippets(view, [snippet]);
  }
  event.changed = observedRecords.length > 0 || snippets.length > 0 || event.kind === "compact";
  if (event.changed || event.kind === "start") saveEvent(config, session, event, [...observedRecords, ...snippets.map(snippet => ({ ...snippet, kind: "injected" as const }))]);
  const result: { systemMessage?: string; hookSpecificOutput?: { hookEventName: string; additionalContext: string } } = {};
  const message = mode.message?.(view, event);
  if (message) result.systemMessage = message;
  // The start text: the rules of use, the setup line while the handbook is new, and the supplied handbook text. A start
  // gives it even when the root guide is missing, so the rules always come back.
  if (snippets.length || event.kind === "start") {
    const text = snippets.map(snippet => `### ${safeLabel(snippet.path)} (lines ${snippet.startLine}-${snippet.endLine})\n${snippet.text}`).join("\n\n");
    // The start text of a server comes from the load preset of the agent. The local start text has the setup line.
    const additionalContext = remote ? remote.start({ name: safeLabel(config.name), snippets: text }) : startText(config, text);
    result.hookSpecificOutput = { hookEventName: String(input.hook_event_name), additionalContext };
  }
  return result;
}
