// The code check of the pieces that the extraction gives from a session, by the rules of the handbook. The prompt asks
// for the rules; this check refuses what code can see: a quote that is not in the session, and a piece whose quotes do
// not come from the kinds of part that its keep line needs (settings.json "evidence"). A refused piece goes to the
// discards with its reason, so the person sees it.
import type { Piece } from "../contracts/unit.js";
import type { Source } from "../contracts/source.js";
import { quotePart } from "./capture.js";
import type { Setup } from "../state/handbook.js";

export function refusal(setup: Setup): (piece: Piece, source: Source) => string | null {
  return (piece, source) => {
    const quotes = piece.from ?? [];
    const parts = quotes.map((quote) => quotePart(source, quote));
    const missing = quotes.filter((_, position) => parts[position] === null);
    if (missing.length) return `the quote "${missing[0]!.slice(0, 80)}" is not in the session.`;
    const needed = setup.evidence?.[piece.line ?? ""] ?? setup.evidence?.["*"];
    if (!needed?.length) return null;
    const kinds = parts.map((index) => source.paragraphs[index!]?.kind ?? "");
    const named = piece.line ? `a ${piece.line} piece` : "a piece with no keep line";
    return kinds.some((kind) => needed.includes(kind)) ? null
      : `${named} needs a quote from a part of kind ${needed.join(" or ")}; its quotes come from ${[...new Set(kinds)].join(", ") || "no kind"}.`;
  };
}
