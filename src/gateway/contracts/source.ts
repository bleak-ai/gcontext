import { z } from "zod";

// The source: what a reader gives the extraction.
// The kind of a part is a word of the adapter ("message", "exec", "row"), or no word. The core does not read its
// meaning, sort by it, or check its value. The about of the adapter says what each kind means.
// The core says part for a paragraph, for every adapter (decisions/adapter.md, "The word for a part"). The field name
// paragraphs stays until the rename of the contracts. The source keeps the index of each part. The extraction does not
// work by parts: a piece points to the source with its quotes, and the extraction sends the parts to the model as one
// text with no index (extraction/extraction.ts, sourceText).

export const ParagraphKind = z.string().trim().min(1).max(40);
export type ParagraphKind = z.infer<typeof ParagraphKind>;

export const Paragraph = z.object({
  index: z.number().int().min(0),
  kind: ParagraphKind.optional(),
  text: z.string().min(1),
  at: z.string().optional(), // ISO time
  // Where in the session it comes from: "transcript.json#messages[3]".
  origin: z.string(),
});
export type Paragraph = z.infer<typeof Paragraph>;

// The excluded: what the adapter did not put in, grouped by rule. It points at the files and copies nothing.
export const Excluded = z.object({
  rule: z.string().min(1),
  origins: z.array(z.string()),
});
export type Excluded = z.infer<typeof Excluded>;

export const Source = z.object({
  id: z.string().min(1),
  // A reader can mark a session that a process made without a person. The core reads only this generic field.
  automated: z.boolean().optional(),
  // A reader can mark a source with no prompt of a person and no work of an agent, only lines of its client. The core
  // reads only this generic field.
  noPrompt: z.boolean().optional(),
  // Optional: a document has no session time.
  startedAt: z.string().optional(),
  endedAt: z.string().optional(),
  paragraphs: z.array(Paragraph).min(1),
  // Earlier messages can explain new messages. They are not candidates for extraction.
  context: z.array(Paragraph).optional(),
  excluded: z.array(Excluded).default([]),
});
export type Source = z.infer<typeof Source>;
