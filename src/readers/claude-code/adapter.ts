import type { AdapterInput } from "../../gateway/contracts/connection.js";
import { Source, type Paragraph } from "../../gateway/contracts/source.js";
import { Message, RecordEvent, Text, ToolUse, ToolResult } from "./contract.js";

// AskUserQuestion: the tool of Claude Code that asks the person to choose. Its answers become a user part.
// The ways it can fail, written before the code:
//  1. The answers stay in the tool result body, so a decision of the person is lost (trial context-health, fd39c1ab).
//  2. The chosen label alone has no meaning ("Share of needs"): the part also gives the question and the description
//     of the chosen option.
//  3. A record with no toolUseResult (an older Claude Code) loses the answers: the text of the result is the fallback.
//  4. A rejected or failed question (is_error) becomes an answer: no user part then.
const ASK_TOOL = "AskUserQuestion";
type AskedQuestion = { question: string; options: { label: string; description?: string }[] };
const text = (value: unknown) => typeof value === "string" ? value : "";
function askedQuestions(input: unknown): AskedQuestion[] {
  const list = (input as { questions?: unknown })?.questions;
  return Array.isArray(list) ? list.map((item) => ({ question: text(item?.question),
    options: Array.isArray(item?.options) ? item.options.map((option: unknown) => ({ label: text((option as { label?: unknown })?.label), description: text((option as { description?: unknown })?.description) })) : [] }))
    .filter((item) => item.question) : [];
}
function answerText(questions: AskedQuestion[], toolUseResult: unknown, block: unknown): string {
  const given = (toolUseResult as { answers?: unknown })?.answers;
  const answers = new Map<string, string>(given && typeof given === "object" ? Object.entries(given).map(([key, value]) => [key, text(value)]) : []);
  if (!answers.size) {
    // The fallback: the result text says "question"="answer" for each question.
    const content = (block as { content?: unknown }).content;
    const body = typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => text((part as { text?: unknown })?.text)).join("\n") : "";
    for (const item of questions) {
      const found = body.match(new RegExp(`"${item.question.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"="([^"]*)"`));
      if (found) answers.set(item.question, found[1]!);
    }
  }
  const lines = questions.flatMap((item) => {
    const answer = answers.get(item.question);
    if (!answer) return [];
    // A label can hold a comma ("5 counts, no number"): the whole answer first, then the labels of a multi-select.
    const whole = item.options.find((option) => option.label === answer);
    const chosen = whole ? [whole] : answer.split(", ").map((label) => item.options.find((option) => option.label === label)).filter((option) => !!option);
    const detail = chosen.map((option) => option.description).filter(Boolean).join(" ");
    return [`Question of the agent: ${item.question}\nMy answer: ${answer}${detail ? ` (${detail})` : ""}`];
  });
  return lines.join("\n\n");
}

// The source rules of a Claude Code transcript: the main messages in record order. User parts are user messages and
// agent parts are assistant text. Tool parts state the tool name or whether its result returned an error. Every other
// line is excluded, with its rule and its origin. claude-code/2 (cut-adapter.ts) applies them to one session. Pure: no
// file, no model.
export function messagesSource(input: AdapterInput): Source {
  const paragraphs: Paragraph[] = [];
  const excluded = new Map<string, string[]>();
  const tools = new Map<string, string>();
  const asked = new Map<string, AskedQuestion[]>();
  let session: string | undefined;
  let startedAt: string | undefined;
  let endedAt: string | undefined;
  // automated: every line with an entrypoint has "sdk-cli", as in a claude -p run. A session that a person continued through
  // an SDK client (Paseo, 2026-11-22) has "cli" lines too, and it is not automated.
  let sdkLines = 0, otherLines = 0;
  const omit = (rule: string, origin: string) => excluded.set(rule, [...(excluded.get(rule) ?? []), origin]);
  const add = (kind: Paragraph["kind"], text: string, at: string, origin: string) => {
    if (text.trim()) paragraphs.push({ index: paragraphs.length, kind, text, at, origin });
    else omit("Empty text has no source content.", origin);
  };
  for (const record of input.records) {
    const event = RecordEvent.parse(record.value);
    const entrypoint = (record.value as { entrypoint?: unknown }).entrypoint;
    if (entrypoint === "sdk-cli") sdkLines++;
    else if (entrypoint !== undefined) otherLines++;
    if (event.isSidechain) { omit("Sidechain messages are outside the main session.", record.origin); continue; }
    if (event.type !== "user" && event.type !== "assistant") {
      omit("Metadata and non-message events do not enter the source.", record.origin); continue;
    }
    const message = Message.parse(event);
    if (session && session !== message.sessionId) throw new Error("A Claude Code record must contain one session.");
    session = message.sessionId;
    startedAt ??= message.timestamp;
    endedAt = message.timestamp;
    const kind = message.type === "user" ? "user" : "agent";
    const content = message.message.content;
    const base = `${record.origin}.message.content`;
    if (typeof content === "string") { add(kind, content, message.timestamp, base); continue; }
    content.forEach((block, index) => {
      const origin = `${base}[${index}]`;
      if (block.type === "text") add(kind, Text.parse(block).text, message.timestamp, origin);
      else if (block.type === "tool_use") {
        const tool = ToolUse.parse(block);
        tools.set(tool.id, tool.name);
        if (tool.name === ASK_TOOL) asked.set(tool.id, askedQuestions((block as { input?: unknown }).input));
        add("tool", `Tool call: ${tool.name}`, message.timestamp, origin);
        omit("Tool arguments do not enter the source.", `${origin}.input`);
      } else if (block.type === "tool_result") {
        const result = ToolResult.parse(block);
        add("tool", `Tool result: ${tools.get(result.tool_use_id) ?? "unmatched tool"}; ${result.is_error ? "error" : "returned"}`, message.timestamp, origin);
        // The answers of the person to AskUserQuestion are words of the person: a user part with each question and the
        // chosen option (trial context-health: the final score method was only in such an answer).
        const questions = asked.get(result.tool_use_id);
        const answered = questions && !result.is_error ? answerText(questions, (record.value as { toolUseResult?: unknown }).toolUseResult, block) : "";
        if (answered) add("user", answered, message.timestamp, `${origin}.answers`);
        omit("Tool result bodies do not enter the source.", `${origin}.content`);
      } else omit("Thinking, media, and unsupported blocks do not enter the source.", origin);
    });
  }
  const automated = sdkLines > 0 && otherLines === 0;
  for (const asset of input.assets) omit("Asset contents do not enter the source.", asset);
  return Source.parse({ id: session ?? input.id, startedAt, endedAt, paragraphs, ...(automated && { automated }),
    excluded: [...excluded].map(([rule, origins]) => ({ rule, origins })) });
}
