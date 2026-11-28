// The sentence split of gcontext, with no file access. The group prompt numbers the sentences of each piece with it.
// proposal/operations.ts re-exports it.

// The words before a point that do not end a sentence.
const ABBREVIATIONS = /(?:^|[\s(])(?:e\.g|i\.e|etc|vs|cf|approx|incl|Mr|Mrs|Ms|Dr|No|Nr|St)\.$/i;

// The sentences of a text (overnight-task iteration 7): a split after ".", "!", or "?" (also before a closing quote or
// bracket) and white space, and at each line break. A point inside a word (alpenwerk.example, 2026-10-25, v2.1) does not
// split. A part that ends with an abbreviation (e.g., etc.), a part that is only a list number or one letter ("1.", "A."),
// a part before a word in lower case, and a part with an open bold, code, or bracket ("**Option 1. Capture ...**") join
// the next part.
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/).map((part) => part.trim()).filter(Boolean)) {
    const parts = line.split(/(?<=[.!?]["'\u201d\u2019)\]*_`]*)\s+/).filter(Boolean);
    let current = "";
    for (const [index, part] of parts.entries()) {
      current = current ? `${current} ${part}` : part;
      const next = parts[index + 1];
      const open = (mark: string) => current.split(mark).length % 2 === 0;
      const joins = ABBREVIATIONS.test(current) || /^(?:\d+|[A-Za-z])\.$/.test(current) || (next !== undefined && /^[a-z]/.test(next))
        || open("**") || open("`") || (current.match(/\(/g) ?? []).length > (current.match(/\)/g) ?? []).length;
      if (!joins || next === undefined) { out.push(current); current = ""; }
    }
    if (current) out.push(current);
  }
  return out;
}
