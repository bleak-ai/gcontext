// Part "problems-facts" (slice 1 of the Problems view): the facts of a session and the notes at that minute
// (health/src/problem-facts.mjs, health/src/notes-at.mjs), through the debug command `problem-facts`. No model call.
//
// The ways it can fail, written before the code. Each one is a check.
//   1. The later messages of the user come out with the wrong kind: a queued message as typed, an answer to a question
//      of the agent as nothing, the opening message missing, or a tool result counted as a message of the user.
//   2. A message has no time, or the reply of the agent before it is another reply (a later one, or none).
//   3. The notes at a minute hold a line that a session wrote later (the line of session A at 10:05 is in the notes at
//      10:04), or miss it after the write (not in the notes at 10:06), or the replay changes another file.
//   4. A file the agent read before a message does not count as seen, or a file it read after counts.
//   5. The start load lines lose their source or their line number, or a file that was not loaded is in them.
//   6. The command makes a model call.
import { FILES, A, B, NEW_LINE, toldProject } from "./problems-fixture.js";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx): Promise<void> {
  ctx.section("Problems: the facts of a session and the notes at that minute");
  const p = toldProject(ctx, "told-facts");
  const callsBefore = ctx.calls().length;
  const facts = ctx.cmd("problem-facts", p.root, `--session=${B}`);
  const messages: any[] = facts.value?.messages ?? [];
  const kinds = messages.map((m) => `${m.n} ${m.kind}`).join(", ");
  ctx.check("Session B gives its 10 messages of the user in order, with the opening first", facts.status === 0 && messages.length === 10
    && messages[0]?.text === "Run the pipeline for Madrid.", facts.value?.error ?? kinds);
  ctx.check("Each message has its kind: an answer to a question, a queued message, the others typed",
    messages[2]?.kind === "answer" && /Which output folder\? out\/ as always/.test(messages[2]?.text ?? "")
    && messages[3]?.kind === "queued" && messages[3]?.text === "Python always runs with uv run here."
    && messages.filter((m) => m.kind === "typed").length === 8, kinds);
  ctx.check("Each message has its time, and the last reply of the agent before it", messages.every((m) => /^2026-12-01T10:/.test(m.at ?? ""))
    && messages[0]?.agentBefore === null && messages[1]?.agentBefore?.text === "I will run python pipeline.py madrid."
    && messages[3]?.agentBefore?.text === "Running it now.", messages.map((m) => `${m.n}: ${m.agentBefore?.text ?? "none"}`).join(" | "));
  const seen = (n: number) => new Map((messages[n - 1]?.seen ?? []).map((s: { path: string; how: string }) => [s.path, s.how]));
  ctx.check("A file read before a message counts as seen, and not before the read", seen(2).get("docs/run.md") === "read before"
    && !seen(1).has("docs/run.md") && seen(2).get("CLAUDE.md") === "start load" && !seen(2).has("docs/testing.md"),
    [...seen(2)].map(([path, how]) => `${path}: ${how}`).join(", "));
  const start = facts.value?.start ?? [];
  ctx.check("The start load lines carry their source and their line number, and only the loaded file", start.length === 3
    && start.every((line: { source: string }) => line.source === "CLAUDE.md")
    && start.some((line: { line: number; text: string }) => line.line === 3 && line.text === "- Run Python with uv run."), JSON.stringify(start.map((l: any) => `${l.source}:${l.line}`)));
  const at = (time: string, file: string) => ctx.cmd("problem-facts", p.root, `--at=2026-12-01T${time}.000Z`, `--file=${file}`).value;
  const before = at("10:04:00", "docs/run.md"), after = at("10:06:00", "docs/run.md"), other = at("10:06:00", "docs/testing.md");
  ctx.check("The line of session A is not in the notes at 10:04, and is at 10:06 on line 4", typeof before?.text === "string" && !before.text.includes(NEW_LINE)
    && after?.text?.split("\n")[3] === NEW_LINE, `${before?.text?.split("\n").length ?? "no"} lines at 10:04, line 4 at 10:06: ${after?.text?.split("\n")[3] ?? "none"}`);
  ctx.check("The replay changes no other file", other?.text === FILES["docs/testing.md"] && before?.text === FILES["docs/run.md"]);
  const factsA = ctx.cmd("problem-facts", p.root, `--session=${A.slice(0, 8)}`);
  ctx.check("A session id by its first 8 letters works, and a tool result is no message of the user", factsA.value?.messages?.length === 1, String(factsA.value?.messages?.length));
  ctx.check("No model call", ctx.calls().length === callsBefore, `${ctx.calls().length - callsBefore} calls`);

  ctx.note("");
  ctx.note("The facts of session B:");
  ctx.note("");
  ctx.note("| Message | Kind | Time | The agent before | Seen before |");
  ctx.note("| --- | --- | --- | --- | --- |");
  for (const m of messages) ctx.note(`| ${m.n}: ${m.text.replace(/\|/g, "/")} | ${m.kind} | ${m.at.slice(11, 19)} | ${m.agentBefore?.text ?? "none"} | ${(m.seen ?? []).map((s: any) => `${s.path} (${s.how})`).join(", ")} |`);
}
