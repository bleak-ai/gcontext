// The claude-code reader leaves out the texts that Claude Code adds itself, and keeps the words of the person.
// Failure cases, written before the code (src/readers/claude-code/conversation.ts, mainMessage):
//  1. A paste of the person is removed.  2. A typed message is removed.  3. The agent answer after a notification is
//  removed.  4. A removed line still counts as a message, so the session never completes.
// Optional: GCONTEXT_READER_SAMPLE=<a .jsonl transcript> adds the sizes of that real session, as numbers only.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import type { AdapterInput } from "../../src/gateway/contracts/connection.js";
import { conversationSource, mainMessage, readConversation } from "../../src/readers/claude-code/conversation.js";

const at = (n: number) => `2026-11-17T10:${String(n).padStart(2, "0")}:00Z`;
const user = (uuid: string, text: string, n: number, extra: Record<string, unknown> = {}) => ({ uuid, sessionId: "s", type: "user", timestamp: at(n), message: { role: "user", content: text }, ...extra });
const agent = (uuid: string, text: string, n: number) => ({ uuid, sessionId: "s", type: "assistant", timestamp: at(n), message: { role: "assistant", content: [{ type: "text", text }] } });
const events = [
  user("typed", "Use the tracker repo for owner needs.", 1, { origin: { kind: "human" }, promptSource: "typed" }),
  user("skill", "Base directory for this skill: /x/skills/demo\n\nLong skill text.", 2, { isMeta: true, sourceToolUseID: "t1" }),
  user("caveat", "<local-command-caveat>The command below was run directly.</local-command-caveat>", 3, { isMeta: true }),
  user("note", "<task-notification><task-id>b1</task-id></task-notification>", 4, { origin: { kind: "task-notification" }, promptSource: "system" }),
  agent("answer", "The build finished. Run `uv run needs check` to verify.", 5),
  user("paste", "I don't like this:\n<pasted_content>2. Ask the agent in plain words.</pasted_content>", 6, { origin: { kind: "human" }, promptSource: "typed" }),
];
const record: AdapterInput = { id: "s", file: "s.jsonl", assets: [], records: events.map((value, index) => ({ origin: `s.jsonl#${index + 1}`, value })) };
const source = conversationSource(record);
const texts = source.paragraphs.map(part => part.text);
const checks: string[] = [];
const check = (text: string, ok: boolean) => { assert.ok(ok, text); checks.push(text); };
check("1. The paste of the person stays", texts.some(text => text.includes("<pasted_content>")));
check("2. The typed message stays", texts.some(text => text.includes("tracker repo")));
check("3. The agent answer after the notification stays", texts.some(text => text.includes("uv run needs check")));
check("The skill text leaves", !texts.some(text => text.includes("Base directory for this skill")));
check("The command caveat leaves", !texts.some(text => text.includes("local-command-caveat")));
check("The task notification leaves", !texts.some(text => text.includes("task-notification")));
const main = record.records.filter(mainMessage).map(line => (line.value as { uuid: string }).uuid);
check("4. A removed line is not a main message, so progress does not wait for it", JSON.stringify(main) === JSON.stringify(["typed", "answer", "paste"]));

// AskUserQuestion (src/readers/claude-code/adapter.ts, failures 1 to 4): the answer of the person is a user part with the
// question and the description of the chosen option; the fallback reads the result text; a failed question adds nothing.
const askUse = (uuid: string, id: string, n: number) => ({ uuid, sessionId: "s", type: "assistant", timestamp: at(n), message: { role: "assistant", content: [{ type: "tool_use", id, name: "AskUserQuestion",
  input: { questions: [{ question: "How should the new score be computed?", options: [{ label: "Share of needs (Recommended)", description: "Score = (Served + half Slow) / all needs, minus a start load penalty." }, { label: "Weighted parts", description: "Keep Found, Close, One source with weights." }] }] } }] } });
const askResult = (uuid: string, id: string, n: number, extra: Record<string, unknown>, error = false) => ({ uuid, sessionId: "s", type: "user", timestamp: at(n), ...extra,
  message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, ...(error && { is_error: true }), content: "Your questions have been answered: \"How should the new score be computed?\"=\"Share of needs (Recommended)\". You can now continue with these answers in mind." }] } });
const asking: AdapterInput = { id: "s", file: "s.jsonl", assets: [], records: [
  askUse("ask1", "t1", 10), askResult("res1", "t1", 11, { toolUseResult: { answers: { "How should the new score be computed?": "Share of needs (Recommended)" } } }),
  askUse("ask2", "t2", 12), askResult("res2", "t2", 13, {}),
  askUse("ask3", "t3", 14), askResult("res3", "t3", 15, {}, true),
].map((value, index) => ({ origin: `s.jsonl#${index + 1}`, value })) };
const askParts = conversationSource(asking).paragraphs;
const answerParts = askParts.filter(part => part.kind === "user");
check("5. An AskUserQuestion answer is a user part with the question, the chosen option, and its description", !!answerParts[0]
  && ["How should the new score be computed?", "Share of needs (Recommended)", "(Served + half Slow)"].every(part => answerParts[0]!.text.includes(part)) && !answerParts[0].text.includes("Weighted parts"));
check("6. With no toolUseResult, the answer comes from the result text", answerParts.length === 2 && answerParts[1]!.text.includes("Share of needs") && answerParts[1]!.origin.startsWith("s.jsonl#4"));
check("7. A failed question adds no answer, and the tool parts stay", !answerParts.some(part => part.origin.startsWith("s.jsonl#6")) && askParts.filter(part => part.kind === "tool").length === 6);

const lines = [`# Reader: texts that Claude Code adds`, "", `Run: ${new Date().toISOString()}. No model call.`, "", ...checks.map(text => `- pass: ${text}`)];
const sample = process.env.GCONTEXT_READER_SAMPLE;
if (sample) {
  const { record: real } = await readConversation(sample);
  const size = (input: AdapterInput) => { const parts = conversationSource(input).paragraphs; const by: Record<string, number> = {}; for (const part of parts) by[part.kind ?? "?"] = (by[part.kind ?? "?"] ?? 0) + part.text.length; return { parts: parts.length, characters: parts.reduce((sum, part) => sum + part.text.length, 0), by }; };
  const after = size(real);
  // The same record with the old filter: every user and assistant line that is not sidechain, summary, or transcript only.
  const old = { ...real, records: real.records.map(line => { const value = line.value as Record<string, unknown>; return { ...line, value: { ...value, isMeta: undefined, origin: undefined } }; }) };
  const before = size(old);
  lines.push("", "## One real session (sizes only)", "", "| | Parts | Characters | User | Agent | Tool |", "| --- | --- | --- | --- | --- | --- |",
    `| Before | ${before.parts} | ${before.characters} | ${before.by.user ?? 0} | ${before.by.agent ?? 0} | ${before.by.tool ?? 0} |`,
    `| After | ${after.parts} | ${after.characters} | ${after.by.user ?? 0} | ${after.by.agent ?? 0} | ${after.by.tool ?? 0} |`);
  check("The real session keeps all agent text", after.by.agent === before.by.agent);
}
writeFileSync("tests/e2e/artifacts/reader-meta.md", lines.join("\n") + "\n");
console.log(`${checks.length} of ${checks.length} checks pass. Artifact: tests/e2e/artifacts/reader-meta.md`);
