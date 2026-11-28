import { z } from "zod";
import { Excluded, ParagraphKind } from "../../gateway/contracts/source.js";

const isoTime = z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)), "Use an ISO time.");
export const SessionId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use letters, digits, dots, dashes, and underscores. Start with a letter or a digit.");

export const PackagePart = z.object({
  text: z.string().refine((value) => value.trim().length > 0, "The part text must not be empty."),
  origin: z.string().trim().min(1),
  kind: ParagraphKind.optional(),
  at: isoTime.optional(),
});

export const SessionPackage = z.object({
  schema: z.literal(1),
  handbook: z.string().trim().min(1),
  session: SessionId,
  agent: z.object({ name: z.string().trim().min(1) }),
  sentAt: isoTime,
  parts: z.array(PackagePart).min(1),
  title: z.string().refine((value) => !/[\r\n]/.test(value) && value.trim().length > 0, "The title must be one non-empty line.").optional(),
  startedAt: isoTime.optional(),
  endedAt: isoTime.optional(),
  ended: z.boolean().default(false),
  quietMinutes: z.number().finite().nonnegative().default(30),
  loaded: z.array(z.string().trim().min(1)).optional(),
  excluded: z.array(Excluded).default([]),
  // A request: the owner of the handbook asks for a change in the words of the text (Ask on the Handbook tab of the
  // viewer). Its capture skips the Preanalyse and the extraction.
  kind: z.literal("request").optional(),
});
export type SessionPackage = z.infer<typeof SessionPackage>;
