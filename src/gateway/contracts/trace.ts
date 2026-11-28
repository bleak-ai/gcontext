import { z } from "zod";

// The capture trace: the folder every capture writes.
//   traces/<session>/capture-<time>/  trace.json, before/rules.md, session/, source.json, units.json, calls/NN-<step>.json,
//                                     and addition/ with the proposal (src/gateway/proposal/addition.ts)
//   a source-only capture writes trace.json, session/, and source.json only: no before/, no calls/

// trace.json has two stages: the extraction and the classification. A capture ends after the extraction, and the
// proposal follows in addition/, so the classification stage is always "not reached". It stays, so the traces of
// earlier captures keep their shape. The source is the input of the extraction stage, not a stage.
export const StageName = z.enum(["extraction", "classification"]);
export type StageName = z.infer<typeof StageName>;

// durationMs: the extraction runs from the source check to units.json. calls: the model calls of the stage.
// summary: the stage summary, one line.
export const Stage = z.object({
  name: StageName,
  // stopped: the capture stopped after this stage, or the user stopped it, or a source-only capture stopped after the
  // source (extraction stopped, 0 calls).
  status: z.enum(["done", "failed", "not reached", "stopped"]),
  durationMs: z.number().int().min(0),
  calls: z.number().int().min(0),
  summary: z.string(),
});
export type Stage = z.infer<typeof Stage>;

// trace.json, the capture summary. Two stages, fixed, in order.
export const Trace = z.object({
  provider: z.string().optional(),
  providerMetadata: z.object({ mode: z.string() }).optional(),
  id: z.string(),
  instance: z.string(),
  adapter: z.string(),
  session: z.string(),
  // The title of the saved Preanalyse, else the reader title, else the first line of the source.
  title: z.string().optional(),
  // A stopped capture only: "extract" after the extraction, "user" when the user stopped it, "source" for a
  // source-only capture.
  stoppedAfter: z.string().optional(),
  startedAt: z.string(),
  durationMs: z.number().int().min(0),
  status: z.enum(["done", "failed", "stopped"]),
  error: z.string().nullable(),
  stages: z.array(Stage).length(2),
});
export type Trace = z.infer<typeof Trace>;

// One file for each model call of a capture: calls/NN-<step>.json. pieceIds: the pieces in the prompt.
// system: the full system prompt the model saw, and systemBytes its size.
export type CallRecord = {
  requestId?: string; schema?: unknown; provider?: string;
  call: number; step: string; pieceIds: string[]; startedAt: string; durationMs: number;
  systemBytes: number; promptBytes: number; system: string | null; prompt: string; answer: unknown; text: string | null;
  model: string | null; usage: Record<string, unknown> | null; error: string | null;
};
