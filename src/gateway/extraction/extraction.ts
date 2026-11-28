import { z } from "zod";
import type { ModelProvider } from "../contracts/connection.js";
import type { Source } from "../contracts/source.js";
import { PieceType, type ExtractionOutput, type Piece } from "../contracts/unit.js";
import { ModelAnswer, SOURCE_LIMIT, type ExtractionInput } from "./contract.js";
import { fill, promptFile } from "../prompt.js";
import { GCONTEXT_SENTENCES } from "./gcontext-rules.js";
import { retryNext, step, stepAttributes } from "../timings.js";

// The extraction: one model call with the system text of prompt.md and the about of the adapter, and one
// correction call when the answer does not fit. A call reads no file and calls no other function: capture.ts reads
// prompt.md and passes it. correction.md and gcontext-rules.md are read one time, when their modules load.

// The source as the prompt reads it: one text, one block for each part in order, and no number. A part with a kind
// starts with its kind as a prefix. A part with no kind is its text alone. The source keeps the index of each part
// in source.json. The prompt does not.
export function sourceText(source: Source): string {
  return source.paragraphs.map((part) => (part.kind ? `${part.kind}: ${part.text}` : part.text)).join("\n\n");
}

// The system text of a call: the prompt with its blank {{about}} filled with the about of the adapter (fill of
// src/gateway/prompt.ts). The Preanalyse uses it too. values: the other blanks of the prompt.
export function systemText(prompt: string, about: string, values: Record<string, string> = {}): string {
  return fill(prompt, { about, ...values });
}

// The prompt of the correction call: the request again, then the error of the answer (correction.md).
const CORRECTION = promptFile(new URL("./correction.md", import.meta.url));
const CONTEXT = promptFile(new URL("./context.md", import.meta.url));

// The size of a source: the characters of its part texts.
export const sourceSize = (source: Source): number => [...source.paragraphs, ...source.context ?? []].reduce((sum, part) => sum + part.text.length, 0);

// The answer of the model as pieces of the source. The field order is the order of PieceShape.
function toPieces(answer: ModelAnswer, sourceId: string): Piece[] {
  return answer.pieces.map(({ id, text, type, line, from, supersedes }) => ({ id, sourceId, text, type, line, from, ...(supersedes ? { supersedes } : {}) }));
}

// The checks of the answer. Each error goes back to the model in the correction call, so it names the valid IDs.
// The quotes are not searched here: a quote not found does not fail the answer. capture.ts counts them.
function check(answer: ModelAnswer, input: Pick<ExtractionInput, "keep" | "ban">): string[] {
  const errors: string[] = [];
  const ids = new Set(answer.pieces.map((piece) => piece.id));
  const keep = new Set(input.keep.map((line) => line.id));
  const ban = new Set(input.ban.map((line) => line.id));
  const keepIds = [...keep].join(", ");
  const banIds = [...ban].join(", ") || "none";
  if (ids.size !== answer.pieces.length) errors.push("two pieces have the same id");
  for (const piece of answer.pieces) {
    if (piece.type === "open" && !piece.text.startsWith("Open:")) errors.push(`piece ${piece.id} is of type open, so its text must start with "Open:"`);
    if (piece.line !== null && !keep.has(piece.line)) errors.push(`piece ${piece.id} has line "${piece.line}", which is not a keep line. The keep line IDs: ${keepIds}. If no keep line fits, give line null`);
  }
  for (const item of answer.discards) {
    if (item.line !== null && !ban.has(item.line)) errors.push(`the discard "${item.what}" has line "${item.line}", which is not a ban. The ban IDs: ${banIds}. If no ban fits, give line null and a reason`);
    if (item.line === null && !item.reason?.trim()) errors.push(`the discard "${item.what}" has line null and no reason. Give one sentence in reason`);
  }
  return errors;
}

// A type that is a keep line ID: the model mixed the two fields. The schema error alone names only the valid types,
// and a model gave the same answer again (a trial handbook, 2026-10-19 and 2026-10-20). This line says what goes where.
function typeHints(data: unknown, keep: ExtractionInput["keep"]): string[] {
  const ids = new Set(keep.map((line) => line.id));
  const pieces = (data as { pieces?: unknown } | null)?.pieces;
  if (!Array.isArray(pieces)) return [];
  return pieces.flatMap((piece, index) => {
    const type = (piece as { type?: unknown } | null)?.type;
    return typeof type === "string" && ids.has(type)
      ? [`pieces[${index}] has type "${type}", which is a keep line ID. Put the keep line ID in line. type says what the piece is: fact, decision, rule, open, or outcome. A failed action is usually a fact or an outcome`]
      : [];
  });
}

// The code repair of two known slips of an answer, so they need no correction call (C3: 3 of 10
// extract calls on the server were these retries).
// A type that is a keep line ID: the ID goes to line when line is empty, and the type becomes fact. The type only
// feeds the count of the capture summary. A piece of type open whose text does not start with "Open:" gets it.
// Each repair is one line in repairs, for the timings. Any other error still gets the correction call.
function repair(data: unknown, keep: ExtractionInput["keep"]): string[] {
  const ids = new Set(keep.map((line) => line.id));
  const types = new Set<string>(PieceType.options);
  const pieces = (data as { pieces?: unknown } | null)?.pieces;
  if (!Array.isArray(pieces)) return [];
  const repairs: string[] = [];
  for (const piece of pieces) {
    if (!piece || typeof piece !== "object") continue;
    const item = piece as { id?: unknown; type?: unknown; line?: unknown; text?: unknown };
    if (typeof item.type === "string" && !types.has(item.type) && ids.has(item.type)) {
      repairs.push(`piece ${String(item.id)}: type "${item.type}" is a keep line ID, so it became line${item.line == null ? "" : " (line kept)"} and type fact`);
      if (item.line == null) item.line = item.type;
      item.type = "fact";
    }
    if (item.type === "open" && typeof item.text === "string" && !item.text.startsWith("Open:")) {
      repairs.push(`piece ${String(item.id)}: type open, so its text got "Open:" at the start`);
      item.text = `Open: ${item.text.trimStart()}`;
    }
  }
  return repairs;
}

// A source over SOURCE_LIMIT is refused before the call. Then one model call, and one correction call on a bad answer.
export async function extract(input: ExtractionInput, deps: { llm: ModelProvider; prompt: string }): Promise<ExtractionOutput> {
  const size = sourceSize(input.source);
  if (size > SOURCE_LIMIT) {
    throw new Error(`extract: the source has ${size.toLocaleString("en-US")} characters of part text, over the limit of ${SOURCE_LIMIT.toLocaleString("en-US")}. Nothing was sent to the model.`);
  }
  const schema = z.toJSONSchema(ModelAnswer, { target: "draft-7" });
  // The blank {{gcontext-rules}}: the sentences of gcontext. Its lines come in input.ban, from the caller (capture.ts).
  const system = systemText(deps.prompt, input.about, { "gcontext-rules": GCONTEXT_SENTENCES }) + (input.source.context?.length ? `\n\n${CONTEXT()}` : "");
  const request = {
    brief: input.brief,
    keep: input.keep,
    ban: input.ban,
    index: input.index,
    sessionReads: input.sessionReads,
    ...(input.source.context?.length && { earlierContext: sourceText({ ...input.source, paragraphs: input.source.context }) }),
    source: sourceText(input.source),
  };
  const base = JSON.stringify(request, null, 2);
  let lastError = "the answer is not valid";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = attempt ? CORRECTION({ request: base, error: lastError }) : base;
    // The timings (gateway/timings.ts): the call and the retry are steps, and the retry names the error that caused it.
    if (attempt) retryNext(lastError);
    const response = await step(attempt ? "extract retry" : "extract call", () => deps.llm.generate({ system, prompt, response_format: { type: "json_schema", schema } }), attempt ? { reason: lastError } : {});
    const outcome = step("extract check", () => {
      const data = (response as { data?: unknown } | null)?.data;
      const repairs = repair(data, input.keep);
      if (repairs.length) stepAttributes({ repairs });
      const parsed = ModelAnswer.safeParse(data);
      if (!parsed.success) { lastError = [z.prettifyError(parsed.error), ...typeHints(data, input.keep)].join("\n"); stepAttributes({ valid: false, errors: lastError }); return null; }
      const errors = check(parsed.data, input);
      if (input.source.context?.length) for (const piece of parsed.data.pieces) {
        const fold = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
        if (!piece.from?.some(quote => fold(quote) && input.source.paragraphs.some(part => fold(part.text).includes(fold(quote))))) {
          errors.push(`piece ${piece.id} has no quote from the new messages in source. Remove it or cite its new evidence`);
        }
      }
      if (errors.length) { lastError = errors.join("; "); stepAttributes({ valid: false, errors: lastError }); return null; }
      return parsed.data;
    });
    if (!outcome) continue;
    return { sourceId: input.source.id, pieces: toPieces(outcome, input.source.id), discards: outcome.discards, lines: { keep: input.keep, ban: input.ban } };
  }
  throw new Error(`extract: the answer is not valid after one correction: ${lastError}`);
}
