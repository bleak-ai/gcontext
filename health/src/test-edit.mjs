// The expected answer of one test: the commands test-quote-check, test-expected-set, test-expected-undo,
// test-accept-file, test-decide and test-rewrite (dispatched by screen-tests.mjs). Each handler gets
// { root, outDir, toolRoot, home, values, log } and returns the JSON object that the command prints.
const notBuilt = () => { throw new Error('Not built yet.'); };

// { found, line, match }: are the exact words (--words) in that file (--file) of that version (--version).
export const testQuoteCheck = notBuilt;
// Checks and saves a new expected answer (--way, --rev, --json). Refuses when the quote is not in the file, or when the
// number moved.
export const testExpectedSet = notBuilt;
// Puts the expected answer of before back (--change).
export const testExpectedUndo = notBuilt;
// Adds a file to the accepted files of the test and grades the kept findings again by code (--file).
export const testAcceptFile = notBuilt;
// Saves the decision of the owner (--pick).
export const testDecide = notBuilt;
// One agent run (1 model call, Sonnet) that proposes answer, points, quote and source from the owner's sentence.
export const testRewrite = notBuilt;
