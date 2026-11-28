import { z } from "zod";

// The piece of information: one fact or decision. The extraction gives the pieces of a session, and the proposal
// puts them into the handbook.

export const PieceType = z.enum(["fact", "decision", "rule", "open", "outcome"]);
export type PieceType = z.infer<typeof PieceType>;

// One line of the rules (rules.md): its ID and its text. A keep line says what a piece is. A ban (a drop line of
// rules.md) says what never enters.
export const Line = z.object({ id: z.string(), text: z.string() });
export type Line = z.infer<typeof Line>;
export const Lines = z.object({ keep: z.array(Line), ban: z.array(Line) });
export type Lines = z.infer<typeof Lines>;

export const PieceShape = z.object({
  id: z.string(),
  // Set on an older piece whose ID was renamed. New pieces have none.
  requestedId: z.string().optional(),
  sourceId: z.string(),
  // Titles are kept only for historical records. New pieces have no title.
  title: z.string().optional(),
  text: z.string(),
  type: PieceType.optional(),
  // The ID of the keep line of the rules this piece serves, or null when none fits. The extraction always sets it.
  line: z.string().nullable().optional(),
  // Why a later session needs the piece. Only old units.json files have it: since 2026-11-15 the extraction asks for none.
  use: z.string().optional(),
  // The quotes: short passages of the source, 4 to 20 words each, the words as they are. They show where the piece
  // came from. The extraction always sets them.
  from: z.array(z.string()).min(1).optional(),
  // IDs of earlier pieces that this piece supersedes in whole. A wish of the extraction.
  supersedes: z.array(z.string()).optional(),
});

export const Piece = PieceShape;
export type Piece = z.infer<typeof PieceShape>;

// A discard: a thing in the session a reader could look for in the handbook, which the extraction did not keep.
// line is the ID of a ban of the rules, or null when no ban fits. With line null, reason is the sentence
// that says why this is not a piece. from: the exact words of the source that the discard drops, as the quotes of
// a piece. Optional, so the discards of older captures and older answers parse.
// The checks of the extraction and of capture.ts refuse a line that is not a ban, and a null line with no reason.
export const Discard = z.object({
  what: z.string().min(1),
  line: z.string().nullable(),
  reason: z.string().nullable(),
  from: z.array(z.string()).optional(),
});
export type Discard = z.infer<typeof Discard>;

// units.json, the extraction output: the pieces and one flat list of discards, in the order the model wrote them.
// No record for each part. lines: the parsed rules of this capture. The viewer reads it from units.json
// and never parses markdown.
export const ExtractionOutput = z.object({
  sourceId: z.string(),
  pieces: z.array(Piece),
  discards: z.array(Discard),
  lines: Lines,
});
export type ExtractionOutput = z.infer<typeof ExtractionOutput>;
