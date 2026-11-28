import { z } from "zod";
import type { Source } from "../contracts/source.js";
import { Discard, PieceType, type Line } from "../contracts/unit.js";

// The extraction: the first stage of a capture, one function of the gateway for every reader.
// capture.ts builds the input, reads prompt.md once, and calls extract (extraction.ts).

// What the extraction knows: the about of the adapter, the brief, and the source.
export type ExtractionInput = {
  // The about of the adapter that made the source: three to five sentences, as they are. It goes into the system text.
  about: string;
  // The text of rules.md without its Writing section, the brief.
  brief: string;
  // The lines of the brief, parsed by capture.ts. ban starts with the lines of gcontext (gcontext-rules.ts). Every piece
  // cites one keep line. Every discard cites one ban, or none with a reason.
  keep: Line[];
  ban: Line[];
  // What the handbook holds where the session works: the top index.md and the index.md of each folder on the path of a
  // file that the session read (capture.ts). Not the whole handbook (C6, about 80k tokens a call on a personal handbook).
  index: string;
  // The session reads: the pieces this session read. Only these IDs may go in supersedes. The capture gives none.
  sessionReads: Array<{ id: string; text: string }>;
  source: Source;
};

// The size limit of a source, in characters of the part texts. A source over it is refused before the call.
// 200,000 characters is about 50,000 tokens, well under the context window of the model, with room for the
// rules, the index, and the answer. A capture with split reads a larger source in windows (capture.ts).
export const SOURCE_LIMIT = 200_000;

// What the model gives back: the pieces without sourceId, and one flat list of discards.
// The keys are the keys of prompt.md, the names of the legend.
export const ModelPiece = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  text: z.string().min(1),
  type: PieceType,
  line: z.string().min(1).nullable(),
  from: z.array(z.string().min(1)).min(1),
  supersedes: z.array(z.string()).optional(),
});
export type ModelPiece = z.infer<typeof ModelPiece>;
export const ModelAnswer = z.object({ pieces: z.array(ModelPiece), discards: z.array(Discard) });
export type ModelAnswer = z.infer<typeof ModelAnswer>;
