// gcontext seed-input: what exists for the first files of a handbook, in Markdown that the agent of the seed skill reads
// (skills/gcontext-seed/SKILL.md): the paths of the rules, the handbook, and the documents of the project, each line of
// the Claude memory of the project with an ID, the last sessions, and the commands that capture them. No model call, no
// write, and it starts nothing. The text is in seed-input.md, seed-input-memory.md, and seed-input-offer.md.
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { switchedOff } from "../gateway/auto/marks.js";
import { firstIndexBlock } from "../gateway/facts/preparation.js";
import { safeLabel, within } from "../gateway/load/files.js";
import { promptFile } from "../gateway/prompt.js";
import { localCapture } from "../gateway/state/local.js";
import { existingInstance } from "../gateway/state/paths.js";
import { ignoreSince, readSettings } from "../gateway/state/settings.js";
import { callsOf, captureMode } from "../gateway/steps/mode.js";
import { claudeProjectRecords } from "../readers/claude-code/records.js";
import { recentSessions, type RecentSession } from "../readers/recent.js";

const TEXT = promptFile(new URL("seed-input.md", import.meta.url));
const MEMORY = promptFile(new URL("seed-input-memory.md", import.meta.url));
const OFFER = promptFile(new URL("seed-input-offer.md", import.meta.url));
const GUIDE = new URL("../../skills/gcontext-seed/SKILL.md", import.meta.url);
const DOCS = 40, SESSIONS = 5;
const real = (path: string) => { try { return realpathSync(path); } catch { return resolve(path); } };
const entries = (folder: string) => { try { return readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, "en")); } catch { return []; } };
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// README*, CLAUDE.md, and AGENTS.md at the top of the project, then the Markdown files of docs/, the top ones first. Not
// the handbook folder, a hidden file, a link, or node_modules.
function documents(project: string, handbook: string): string {
  const skip = (path: string) => within(handbook, path);
  const top = entries(project).filter((entry) => entry.isFile() && /^(readme([._-].*)?|claude\.md|agents\.md)$/i.test(entry.name) && !skip(join(project, entry.name))).map((entry) => entry.name);
  const docs: string[] = [];
  const walk = (folder: string, depth: number) => {
    if (depth > 30 || skip(folder)) return;
    for (const entry of entries(folder)) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const path = join(folder, entry.name);
      if (entry.isDirectory()) walk(path, depth + 1);
      else if (entry.isFile() && entry.name.endsWith(".md") && !skip(path)) docs.push(relative(project, path).split(sep).join("/"));
    }
  };
  walk(join(project, "docs"), 0);
  docs.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b, "en"));
  const list = [...top, ...docs.slice(0, DOCS)].map((path) => `- ${safeLabel(join(project, path))}`);
  if (docs.length > DOCS) list.push(`- and ${docs.length - DOCS} more .md files in ${safeLabel(join(project, "docs"))}`);
  return list.length ? list.join("\n") : "None.";
}

// The lines of a memory file with no front matter. Front matter is at the top, between two lines "---".
function withoutFrontMatter(lines: string[]): string[] {
  const end = lines[0]?.replace(/^\uFEFF/, "").trimEnd() === "---" ? lines.findIndex((line, i) => i > 0 && line.trimEnd() === "---") : -1;
  return end < 0 ? lines : lines.slice(end + 1);
}
// A line of MEMORY.md that only names a memory file which is read here: "- [Title](file.md): a few words".
function namesOther(line: string, names: string[]): boolean {
  const target = /^\s*[-*+]\s+\[[^\]]*\]\(([^)]+)\)/.exec(line)?.[1]!.replace(/#.*$/, "").replace(/^\.\//, "").trim();
  if (!target || target === "MEMORY.md") return false;
  let decoded = target;
  try { decoded = decodeURIComponent(target); } catch { /* The target as it is. */ }
  return names.includes(target) || names.includes(decoded);
}

// Each line of memory/*.md of the Claude folder of the project. MEMORY.md is first: it is the index of the others. Not the
// front matter, and not a line of MEMORY.md that names a file which is there.
function memory(folder: string): string {
  const names = entries(folder).filter((entry) => entry.isFile() && entry.name.endsWith(".md")).map((entry) => entry.name)
    .sort((a, b) => Number(b === "MEMORY.md") - Number(a === "MEMORY.md") || a.localeCompare(b, "en"));
  if (!names.length) return `None: no .md file in ${safeLabel(folder)}.`;
  let count = 0;
  const files = names.map((name) => {
    // Every line starts with its ID, so no line of a memory file can end the block or be a heading.
    const all = withoutFrontMatter(readFileSync(join(folder, name), "utf8").split(/\r\n|[\r\n]/)).filter((line) => line.trim());
    const lines = (name === "MEMORY.md" ? all.filter((line) => !namesOther(line, names)) : all).map((line) => `m${++count} ${safeLabel(line.replaceAll("\t", "  ").trimEnd())}`);
    return `### ${safeLabel(name)}\n\n\`\`\`\n${lines.length ? lines.join("\n") : all.length ? "(only the names of the files below)" : "(empty)"}\n\`\`\``;
  });
  return [MEMORY({ folder: safeLabel(folder), count: `${plural(names.length, "file")} and ${plural(count, "line")}` }), ...files].join("\n\n");
}

// Day and time of this machine, as gcontext inbox shows them.
const when = (iso?: string) => {
  const at = new Date(iso ?? ""), two = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(at.getTime()) ? "no time" : `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
};

export async function seedInput(name: string): Promise<string> {
  const state = existingInstance(name), settings = readSettings(name), since = settings.since;
  // A package handbook names no project: the folder of the command is the project.
  const project = real(settings.reader.name === "claude-code" ? settings.reader.project : process.cwd());
  if (!existsSync(project)) throw new Error(`The project folder ${project} does not exist. Fix reader.project in settings.json.`);
  const handbook = real(settings.handbook);
  const memoryFolder = join((await claudeProjectRecords(project)).location, "memory");
  ignoreSince();
  const { sessions, unread } = await recentSessions(name, SESSIONS, since, process.env.CLAUDE_CODE_SESSION_ID || undefined);
  // The hooks of a local handbook capture a session from after since at the next start: it needs no command.
  const byItself = localCapture(settings) && !switchedOff(state.root);
  const offered = sessions.filter((session) => session.label === "new" && (session.before || !byItself));
  const says = (session: RecentSession) => session.label === "captured" ? "captured already"
    : session.label === "problem" ? `cannot be captured: ${safeLabel((session.reason ?? "it does not read").replace(/\s+/g, " "))}`
    : session.before ? "from before the handbook: not captured by itself"
    : byItself ? "gcontext captures it by itself at the next start of Claude Code" : "not captured";
  const rows = sessions.map((session) => `- ${when(session.startedAt)}  ${safeLabel(session.title ?? "(no title)")}\n  ${safeLabel(session.session)}, ${says(session)}`);
  if (unread) rows.push(`- ${plural(unread, "newer record")} ${unread === 1 ? "does" : "do"} not read. See: gcontext inbox ${name} --before-since`);
  const mode = captureMode(settings, false).mode, calls = callsOf(mode);
  const block = offered.length ? firstIndexBlock(name) : undefined;
  return TEXT({
    name, handbook: safeLabel(settings.handbook), project: safeLabel(project),
    rules: `${safeLabel(state.rules)}${existsSync(state.rules) ? "" : " (not there yet)"}`,
    documents: documents(project, handbook),
    memory: memory(memoryFolder),
    sessions: rows.length ? rows.join("\n") : settings.reader.name === "claude-code" ? "None." : `None: this handbook reads session packages. See: gcontext inbox ${name}`,
    offer: offered.length ? OFFER({
      each: `about ${plural(calls.claude, "model call")}${calls.jev ? " and some Jev calls" : ""}`,
      total: `about ${plural(calls.claude * offered.length, "model call")} for ${plural(offered.length, "session")}`,
      commands: [...offered].reverse().map((session) => `gcontext capture ${name} ${session.session}${session.before ? " --before-since" : ""}`).join("\n"),
    }) + (block ? `\n\nBefore the first capture: ${block}` : "") : "No session to offer.",
  }).trimEnd();
}

export function seedGuide(name: string): string {
  const state = existingInstance(name), settings = readSettings(name);
  const project = real(settings.reader.name === "claude-code" ? settings.reader.project : process.cwd());
  return [`# Paths for this handbook`, "", `- Project: ${safeLabel(project)}`, `- Handbook: ${safeLabel(settings.handbook)}`, `- Rules: ${safeLabel(state.rules)}`, "", readFileSync(GUIDE, "utf8").trimEnd()].join("\n");
}
