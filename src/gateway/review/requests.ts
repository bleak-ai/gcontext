import { resolve } from "node:path";
import { withModelRecords } from "../../models/records.js";
import { realpathSync } from "node:fs";
import { z } from "zod";
import { promptFile } from "../prompt.js";
import { selectProvider, parseJson, type LlmProvider } from "../../models/provider.js";
import { writeJson } from "../state/files.js";
import { existingInstance } from "../state/paths.js";
import { readSetup } from "../state/handbook.js";
import type { ReviewExplanation, ReviewPrompt, ReviewProposal } from "../review-contract.js";
import { Base, Selection, RequestId, assertOpen, directory, digest, optional, read, selectedEvidence, targets, validateEdit } from "./evidence.js";

// The prompt of a review call has two parts. The instructions: the default is the text of explain.md or propose.md,
// and the viewer lets the user edit them for one call. The fixed part: the answer format and the input blank, in
// explain-fixed.md and propose-fixed.md. The code fills the fixed part and puts it after the instructions, with one
// line end between them. An edit never goes to a file. Only the call record keeps the prompt that the model got.
const EXPLAIN = promptFile(new URL("./explain.md", import.meta.url));
const EXPLAIN_FIXED = promptFile(new URL("./explain-fixed.md", import.meta.url));
const PROPOSE = promptFile(new URL("./propose.md", import.meta.url));
const PROPOSE_FIXED = promptFile(new URL("./propose-fixed.md", import.meta.url));
export const MAX_INSTRUCTIONS = 8000;
const joined = (instructions: string, fixed: string) => `${instructions}\n${fixed}`;
// Edited instructions. No value gives the default text. An empty text or a text that is too long is refused before
// the request record and the model call.
function instructionsOf(value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  if (!value.trim()) throw new Error("The prompt is empty. Write the instructions, or reset the prompt to the default.");
  if (value.length > MAX_INSTRUCTIONS) throw new Error(`The prompt has more than ${MAX_INSTRUCTIONS} characters. Make it shorter.`);
  return value;
}

const Instructions = z.string().optional();
// reply: the answer of the user to the question of an earlier rule proposal of this capture.
const Reply = z.object({ proposalId: RequestId, answer: z.string().trim().min(1).max(2000) }).strict();
const Explain = Base.extend({ selection: Selection, requestId: RequestId, confirmed: z.literal(true), instructions: Instructions });
const Propose = Base.extend({ explanationId: RequestId, comment: z.string().trim().min(1).max(10000), reply: Reply.optional(), requestId: RequestId, confirmed: z.literal(true), instructions: Instructions });
const PromptRequest = z.discriminatedUnion("kind", [
  Base.extend({ kind: z.literal("explain"), selection: Selection }),
  Base.extend({ kind: z.literal("propose"), explanationId: RequestId, comment: z.string().max(10000), reply: Reply.optional() }),
]);
const ExplanationAnswer = z.object({ answer: z.string().trim().min(1).max(3000), evidenceIds: z.array(z.string()).min(1).max(40) }).strict();
const ProposalAnswer = z.union([z.object({ targetId: z.string(), after: z.string() }).strict(), z.object({ question: z.string().min(1).max(500) }).strict()]);
export function queueGuard(instance: string, dir: string) {
  const queue = optional<{ guided?: { phase: string; cursor: number }; queue?: Array<{dir?: string}> }>(resolve(existingInstance(instance).root, "guided-queue.json"));
  if (queue?.guided && queue.guided.phase !== "done") {
    const current = queue.queue?.[queue.guided.cursor];
    const same = (left?: string, right?: string) => !!left && !!right && realpathSync(left) === realpathSync(right);
    const next = optional<{ rerun?: string }>(resolve(dir, "review/change.json"))?.rerun;
    if (queue.guided.phase === "running" || (!same(current?.dir, dir) && !same(current?.dir, next))) throw new Error("Finish the current queue proposal before changing these rules.");
  }
}
async function generate(llm: LlmProvider, label: string, prompt: string, schema: z.ZodType) {
  const result = await llm.generate({ prompt, metadata: { step: label }, response_format: { type: "json_schema", schema: z.toJSONSchema(schema) } }) as { data?: unknown; text?: string };
  const parsed = parseJson(result.text ?? "");
  return schema.parse(result.data ?? (parsed.ok ? parsed.value : null));
}
// Persist request identity before the call. An interrupted call never repeats itself after refresh.
async function once<T>(dir: string, id: string, input: unknown, run: () => Promise<T>): Promise<T> {
  const file = resolve(dir, "review/requests", `${id}.json`);
  const fingerprint = digest(JSON.stringify(input));
  const prior = optional<{ fingerprint: string; result?: T; error?: string }>(file);
  if (prior) {
    if (prior.fingerprint !== fingerprint) throw new Error("This request ID was used for a different action.");
    if (prior.result) return prior.result;
    throw new Error(prior.error ?? "This AI request was interrupted. Click again to make a new request.");
  }
  await writeJson(file, { fingerprint });
  try {
    const result = await withModelRecords({ folder: resolve(dir, "ai-calls") }, run);
    await writeJson(file, { fingerprint, result });
    return result;
  } catch (error) {
    await writeJson(file, { fingerprint, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}
// The input of a rule proposal: the comment, the answer to an earlier question when there is one, the explanation, the
// evidence, and the files that the proposal can change. The same code fills the call and the preview of the viewer.
function proposeInput(instance: string, dir: string, comment: string, explanationId: string, reply?: z.infer<typeof Reply>) {
  const asked = reply && read<ReviewProposal>(resolve(dir, "review/proposals", `${reply.proposalId}.json`));
  if (reply && !asked?.question) throw new Error("This rule proposal asked no question. Propose the rule change again.");
  const explanation = read<ReviewExplanation>(resolve(dir, "review/explanations", `${explanationId}.json`));
  const evidence = selectedEvidence(instance, dir, explanation.selection);
  const editable = targets(instance);
  return { editable, input: { comment, ...(reply && { question: asked!.question, answer: reply.answer }), explanation, evidence, editableTargets: editable.map(({ absolute: _, ...item }) => item) } };
}
// The prompt of the next Ask why or rule proposal, with no model call and no write. A locked review gets no rule
// proposal prompt.
export function reviewPrompt(body: unknown): ReviewPrompt {
  const request = PromptRequest.parse(body);
  const dir = directory(request.instance, request.dir);
  if (request.kind === "explain") {
    const evidence = selectedEvidence(request.instance, dir, request.selection);
    return { instructions: EXPLAIN(), fixed: EXPLAIN_FIXED({ evidence: JSON.stringify(evidence) }), max: MAX_INSTRUCTIONS };
  }
  assertOpen(dir);
  const { input } = proposeInput(request.instance, dir, request.comment, request.explanationId, request.reply);
  return { instructions: PROPOSE(), fixed: PROPOSE_FIXED({ input: JSON.stringify(input) }), max: MAX_INSTRUCTIONS };
}
// Ask why. A locked review also allows it: it changes no rule and no proposal. It writes only its request record,
// its call record, and its answer into the capture folder, each a new file of its own request ID. So it takes no lock
// of the handbook: a capture or an Accept does not stop it (the viewer review, item 5).
export async function explain(body: unknown, llm?: LlmProvider): Promise<ReviewExplanation> {
  const request = Explain.parse(body);
  const instructions = instructionsOf(request.instructions, EXPLAIN());
  const dir = directory(request.instance, request.dir);
  return await once(dir, request.requestId, request, async () => {
    const evidence = selectedEvidence(request.instance, dir, request.selection);
    const prompt = joined(instructions, EXPLAIN_FIXED({ evidence: JSON.stringify(evidence) }));
    const result = await generate(llm ?? selectProvider("review-explain", readSetup(request.instance).model), "review-explain", prompt, ExplanationAnswer) as z.infer<typeof ExplanationAnswer>;
    const valid = new Set(evidence.evidence.map((item) => item.id));
    if (result.evidenceIds.some((id) => !valid.has(id))) throw new Error("The AI answer cited evidence that was not saved. No rule was changed.");
    const answer = { id: request.requestId, selection: request.selection, answer: result.answer, rules: evidence.rules, evidenceIds: result.evidenceIds };
    await writeJson(resolve(dir, "review/explanations", `${answer.id}.json`), answer);
    return answer;
  });
}
// A rule proposal. Only an open proposal can get one: a locked review (accepted, rejected, no change, or a previous
// proposal) is refused before the call. It writes only its own files in the capture folder and changes no rule, so it
// takes no lock of the handbook: the save of the rule (lifecycle.ts) takes the lock and checks beforeHash against the
// rule file as it is then.
export async function proposeRule(body: unknown, llm?: LlmProvider): Promise<ReviewProposal> {
  const request = Propose.parse(body);
  const instructions = instructionsOf(request.instructions, PROPOSE());
  const dir = directory(request.instance, request.dir);
  queueGuard(request.instance, dir); assertOpen(dir);
  return await once(dir, request.requestId, request, async () => {
    const { editable, input } = proposeInput(request.instance, dir, request.comment, request.explanationId, request.reply);
    const prompt = joined(instructions, PROPOSE_FIXED({ input: JSON.stringify(input) }));
    const answer = await generate(llm ?? selectProvider("review-propose", readSetup(request.instance).model), "review-propose", prompt, ProposalAnswer) as z.infer<typeof ProposalAnswer>;
    let result: ReviewProposal;
    if ("question" in answer) result = { id: request.requestId, question: answer.question };
    else {
      const target = editable.find((item) => item.id === answer.targetId);
      if (!target) throw new Error("The AI proposed a rule file outside the allowed targets.");
      validateEdit(target, target.text, answer.after);
      const { absolute: _, text: before, ...named } = target;
      result = { id: request.requestId, target: named, before, after: answer.after, beforeHash: digest(before), proposalHash: digest(JSON.stringify([named.id, before, answer.after])) };
    }
    await writeJson(resolve(dir, "review/proposals", `${result.id}.json`), result);
    return result;
  });
}
