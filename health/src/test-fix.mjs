// The fix from one test: the commands test-prompt, test-fix and test-work-close (dispatched by screen-tests.mjs). Each
// handler gets { root, outDir, toolRoot, home, values, log } and returns the JSON object that the command prints.
const notBuilt = () => { throw new Error('Not built yet.'); };

// { prompt }: the text to copy for the owner's own agent.
export const testPrompt = notBuilt;
// One agent run (Opus) that changes a copy of the saved files. Saves a draft version and a testWork row. No file of
// the project changes.
export const testFix = notBuilt;
// Marks a rewrite or a fix as discarded. For a fix, it also marks the draft version as discarded.
export const testWorkClose = notBuilt;
