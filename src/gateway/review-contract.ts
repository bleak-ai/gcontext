// One Markdown block of a proposal, by its place (changes.ts): Ask why on a selection, a change, or a file sends a list.
export type BlockRef = { file: string; side: "after" | "before"; first: number; last: number; hashes: string[] };
// A selection of Ask why: a list of blocks of one file, or, in a capture before 2026-11-11, a part of one saved passage.
export type ReviewSelection = { blocks: BlockRef[] } | { passageId: string; start: number; end: number };
export type ReviewPassage = { id: string; file: string; text: string; pieceIds: string[] };
export type ReviewRule = { id: string; title: string; path: string; text: string; missing?: boolean };
export type RuleTarget = { id: string; title: string; path: string };
export type ReviewExplanation = { id: string; selection: ReviewSelection; answer: string; rules: ReviewRule[]; evidenceIds: string[] };
export type ReviewProposal = { id: string; question?: string; target?: RuleTarget; before?: string; after?: string; beforeHash?: string; proposalHash?: string };
export type RuleChange = { id: string; target: RuleTarget; before: string; after: string; date: string; sourceCapture: string; rerun?: string; status: "pending" | "running" | "done" | "failed"; error?: string };
export type ReviewContext = { passages: ReviewPassage[]; rules: ReviewRule[]; changes: RuleChange[]; previous?: string; superseded: boolean; pending?: RuleChange };
export type ReviewComparison = { previous: string; files: { path: string; before: string; after: string }[] };
// The prompt of a review call, before the call. instructions: the default text, from explain.md or propose.md. The
// viewer shows it in an editable field. fixed: the answer format and the input of this call, filled. The code adds it
// after the instructions, and the viewer shows it read only. max: the most characters that edited instructions can have.
export type ReviewPrompt = { instructions: string; fixed: string; max: number };
