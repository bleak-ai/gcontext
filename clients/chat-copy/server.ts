// The server.ts of the client chat-copy, "Chat app, copy and paste" (client.json).
// A person adds an agent of this client with a name, for example ChatGPT, as for any client. The person
// copies the handbook text into a chat. At the end of the chat, the person copies the report prompt into the chat, and
// pastes the report of the chat app back on the page. Nothing to download. No model call.
//   GET  /chat/<name>/<agent>/start   the handbook text: the purpose, how to read it, the guides, and the other files,
//                                     each after a line FILE: <path>, within a budget of characters (handbookText). The
//                                     files of the door: no exclude path, no hidden file, no link out (handbookFiles). Logged
//                                     as start for the agent: the handbook was copied.
//   GET  /chat/<name>/<agent>/report  the report prompt, from rules.md of the handbook. Not logged.
//   GET  /chat/<name>/<agent>/fit     one line: how many files fit in the handbook text (the info of the copy step).
//                                     Not logged.
// The report goes through the text send of the conventions, POST /text/<name>/<agent> of the core: the row shows in
// Sessions, ready to capture, and a handbook with evidence in its settings refuses it. The agent must be a registered
// agent of chat-copy that reads.
// The core reaches this file only through clients/index.ts and the prefix /chat of client.json.
// It uses only the tools of the contract (ClientTools) and its own files:
// the prompt texts in prompts/, with {{...}} blanks that this file fills. The core imports nothing from here.
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { ClientTools } from "../../src/gateway/agents/clients.js";

// One prompt file of prompts/, read one time when this file loads. A blank is {{name}}. The rules are the rules of the
// prompt files of gcontext (src/gateway/prompt.ts), so the texts stay the same: the one line end at the end of the file
// is not part of the text; each blank is filled in one pass, so a value that holds {{...}} stays as it is; a blank with
// no value throws, and so does a value with no blank.
const BLANK = /\{\{([A-Za-z0-9_-]+)\}\}/g;
function prompt(file: string): (values?: Record<string, string>) => string {
  const text = readFileSync(new URL(`prompts/${file}`, import.meta.url), "utf8").replace(/\n$/, "");
  const blanks = new Set([...text.matchAll(BLANK)].map((match) => match[1]!));
  return (values = {}) => {
    const missing = [...blanks].filter((blank) => !Object.hasOwn(values, blank));
    if (missing.length) throw new Error(`${file}: no value for ${missing.map((blank) => `{{${blank}}}`).join(", ")}.`);
    const extra = Object.keys(values).filter((key) => !blanks.has(key));
    if (extra.length) throw new Error(`${file} has no blank ${extra.map((blank) => `{{${blank}}}`).join(", ")}.`);
    return text.replace(BLANK, (_, blank: string) => values[blank]!);
  };
}

const START = prompt("handbook.md");
const LEFT = prompt("handbook-left.md");
const REPORT = prompt("report.md");
const REPORT_RULES = prompt("report-rules.md");
const REPORT_NO_RULES = prompt("report-no-rules.md");

// The purpose of the handbook: the line Purpose: of rules.md, else its top text without headings.
function purposeOf(name: string, tools: ClientTools): string {
  const rules = tools.rules(name);
  if (!rules) return "";
  return rules.purpose ? `Purpose: ${rules.purpose}` : rules.top;
}

// The budget of the handbook text, in characters: what one paste into a chat takes well. GCONTEXT_CHAT_BUDGET changes
// it for the proof only (tests/e2e/chat-copy.ts).
export const DEFAULT_BUDGET = 40_000;
const budgetOf = () => {
  const value = Number(process.env.GCONTEXT_CHAT_BUDGET);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_BUDGET;
};

// One file of the handbook text: its line FILE: <path>, then its text with a line end at its end.
const entry = (file: { path: string; text: string }) => `FILE: ${file.path}\n${file.text.replace(/\n?$/, "\n")}`;
const isGuide = (path: string) => path === "index.md" || path.endsWith("/index.md");

// The handbook text: the purpose, how to read it, the guides (the root guide first), then the other files in path order,
// each one whole, while the whole text stays within the budget. The first file that does not fit and every file after
// it are left out, and the text ends with their paths. The guides always go in: a set of guides larger than the budget
// gives a text over the budget, with every other file left out. An empty line separates two files.
export function handbookText(name: string, tools: ClientTools): { text: string; files: number; included: number; left: string[]; budget: number } {
  const all = tools.handbookFiles(name);
  const guides = all.filter((file) => isGuide(file.path)).sort((a, b) => (a.path === "index.md" ? -1 : b.path === "index.md" ? 1 : a.path < b.path ? -1 : 1));
  const others = all.filter((file) => !isGuide(file.path));
  const budget = budgetOf();
  const purpose = purposeOf(name, tools);
  const text = (files: string, left: string) => START({
    name, purpose: purpose ? `\n${purpose}` : "", files, left,
    example: guides[0]?.path ?? all[0]?.path ?? "index.md",
  });
  const leftOf = (paths: string[]) => paths.length ? `\n${LEFT({ paths: paths.map((path) => `- ${path}`).join("\n") })}` : "";
  // fill puts each value in its blank as it is, so the length of the text is the length with no files plus the parts.
  const base = text("", "").length;
  const entries = [...guides, ...others].map(entry);
  const join = (count: number) => entries.slice(0, count).join("\n");
  let count = guides.length;
  while (count < entries.length) {
    const size = base + join(count + 1).length + leftOf(others.slice(count + 1 - guides.length).map((file) => file.path)).length;
    if (size > budget) break;
    count += 1;
  }
  const left = others.slice(count - guides.length).map((file) => file.path);
  return { text: text(join(count), leftOf(left)), files: all.length, included: count, left, budget };
}

export function reportPrompt(name: string, tools: ClientTools): string {
  const rules = tools.rules(name);
  const list = (lines: string[]) => lines.length ? lines.map((line) => `- ${line}`).join("\n") : "- (none)";
  const text = rules && (rules.keep.length || rules.drop.length)
    ? REPORT_RULES({
      purpose: purposeOf(name, tools),
      keep: list(rules.keep.map((line) => `${line.id}: ${line.text}`)),
      drop: list(rules.drop.map((line) => `${line.id}: ${line.text}`)),
      writing: list(rules.writing),
    }).trim()
    : REPORT_NO_RULES({ name });
  return REPORT({ name, rules: text });
}

// The line under the copy step: how many files of the handbook fit in the handbook text.
export function fitLine(fit: { included: number; files: number }): string {
  return fit.included >= fit.files ? `All ${fit.files} ${fit.files === 1 ? "file fits" : "files fit"}.`
    : `${fit.included} of ${fit.files} files fit in one paste. The chat does not see the other ${fit.files - fit.included}. When it needs one, it asks you, and you paste it from the Handbook tab.`;
}

const answer = (res: ServerResponse, text: string) => {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(text);
};
const partsOf = (url: URL) => url.pathname.split("/").map((part) => { try { return decodeURIComponent(part); } catch { return "\0"; } });

// The route of the client: every address under /chat. An error goes back to the core, which answers it.
export async function route(req: IncomingMessage, res: ServerResponse, tools: ClientTools): Promise<void> {
  const [, , name = "", agent = "", what = "", ...rest] = partsOf(new URL(req.url ?? "/", "http://localhost"));
  if (rest.length || !name || !agent || !["start", "report", "fit"].includes(what)) throw tools.error(404, "Unknown address.");
  if (req.method !== "GET") throw tools.error(405, "GET only.");
  tools.agent(name, agent, "read");
  if (what === "start") { answer(res, handbookText(name, tools).text); tools.seen(name, agent, "start"); }
  else if (what === "fit") answer(res, fitLine(handbookText(name, tools)));
  else answer(res, reportPrompt(name, tools));
}
