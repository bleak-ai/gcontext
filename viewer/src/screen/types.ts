// The data of the project screen. health/src/screen.mjs writes it, viewer/server/screen.ts passes it on.
// The plan: one shared contract, so the engine and the views can be built at the same time.

// suggest: Suggest tests (the generator). rewrite: Rewrite with AI of one test. test-fix: Propose changes for one test (id: the test).
// traceRunId: the recorded run of the model calls while a questions, suggest, rewrite or test-fix job runs.
export const ITEM_ID_LIMIT = 2000;

export type Job = { kind: "check" | "prepare" | "questions" | "suggest" | "rewrite" | "test-fix"; id: string | null; state: "running" | "done" | "failed"; at: string; error: string | null; traceRunId?: string | null } | null;

export type Moment = {
  kind: "asked" | "explained" | "read";
  sessionId: string | null;            // null for a read moment
  at: string | null;                   // start of the session, or of the newest session that read the file
  message?: number;                    // the message to open in the session
  quote?: string;                      // the user's words
  path?: string; sessions?: number;    // read: the file, and how many sessions read it
};
export type Home = { path: string; steps: number | null; tokens: number | null; missing?: true };
export type Intent = {
  id: string; name: string; meaning: string; group: "knowledge" | "know-how";
  status: "new" | "same" | "changed";
  sessions: number;                    // "asked in N sessions"
  moments: Moment[];                   // oldest first
  homes: Home[];
  verdict: string;                     // the sentence about the handbook, written by code
  verdictFile?: string | null;         // the home that the verdict names
  problems: string[]; tests: string[]; // ids
};

export type ProblemType = "not-followed" | "hard-to-find" | "out-of-date" | "contradicts" | "missing";
export type Evidence = { sessionId?: string; startedAt?: string | null; quotes?: string[]; why?: string; text?: string };
export type Fix =
  | { how: "diff"; file: string; diff: string; same: boolean; prompt: string }     // a rule: the diff is known
  | { how: "agent"; target: string | null; files: string[]; reportId: string; prompt: string; text?: string }  // an agent prepares it; text: what the change does
  | { how: "rerun"; questionId: string; text: string; prompt: string }
  | { how: "prompt"; text: string; prompt: string };
export type Problem = {
  id: string; type: ProblemType; title: string; what: string;
  where: string;                       // "handbook/index.md, line 14"
  files: string[];                     // the files to mark on the map
  rule: string | null; newestAt: string | null;
  evidence: Evidence[]; intents: string[]; fix: Fix;
  fixName: string;                     // the name of the fix in a version
};
export type Settled = { id: string; title: string; where: string; text: string; at?: string | null }; // rows of the three folds; at: written or dismissed

export type Opened = { path: string; tokens: number };
export type TestKind = "overview" | "system" | "how" | "process" | "why" | "rule" | "state";
// The status of a result on the owner's screen (testsOf in health/src/screen-questions.mjs), not the verdict of bench.mjs.
// found-now: the agent cites a file and the point check has every point. opposite: the point check says it contradicts.
// needs-decision: the agent cites a file and code cannot say if it is right.
export type TestStatus = "found" | "found-elsewhere" | "found-now" | "missed" | "not-in-context" | "opposite" | "needs-decision";
// The expected answer. rev: its number (1 for a test never edited). line: the line of the quote in the file of the version.
// mine: the quote is the owner's words (a gap test, no source). accepted: files the owner accepted as a right place too.
export type Expected = {
  rev: number; answer: string | null; points: string[]; quote: string | null;
  source: string | null; line: number | null; mine: boolean; accepted: string[];
};
export type PointPassage = { path: string; from: number; to: number; quote: string; seen: boolean };
export type InformationGrade = "pass" | "miss" | "decision" | "unchecked";
export type InformationReason = "complete" | "duplicate" | "update-source" | "source-updated" | "missing-content" | "hard-to-find" | "answer-missed" | "conflict" | "incomplete-test" | "check-failed";
export type TestResult = {
  legacyGrading?:string; revision?: string; fileCheck?: boolean; pick?: TestPick; sourceTarget?: string; sourceId?: string;
  previousSource?: string | null; duplicateFiles?: string[]; effectiveReference?: Expected;
  chosenExpectation?:PointPassage | null; checkedWrong?: boolean; missedPoint?: number;
  method?: string; grade?: InformationGrade; reasonCode?: InformationReason; logId?: number;
  citations?: Array<{ path: string; quote: string }>;
  marks?: Array<{ point: number; stated: boolean; answerSpan: string; support: PointPassage[] }>;
  flags?: { answerContradicts: boolean; usesOldAnswer: boolean; unsupportedClaim: { point: number | null; answerSpan: string } | null;
    conflicts: Array<{ point: number; opposing: PointPassage; other: PointPassage | null }> };
  coverage?: { complete: boolean; omitted: string[] }; judgeModel?: string | null;
  judgeTrace?: TestCall; sessionMs?: number | null; reference?: Expected;
  verdict: "found" | "missed" | "waiting";
  seconds: number | null; files: Opened[]; tokens: number | null;
  citedFile: string | null; answer: string | null; at: string;
  trace: { runId: string; callId: string } | null; // the first model call of the result in its recorded run; null for older results
  status: TestStatus | null;           // null: an old result with a verdict only
  reason: string;                      // one sentence, written by code
  fine: boolean;                       // found in another file, but the expected line is only a link to it
  steps: number | null; reads: number | null; searches: number | null;
  readTokens: number | null;           // the tokens of the text read. tokens: of the whole session, for a find result
  heavy: number | null;                // "N times the tokens of the other tests", set at 2.5 times the median or more
  model: string | null;
  citedLine: number | null;
  points: Array<boolean | null> | null; // the point check: one mark for each expected point, in order
  rev: number;                         // the number of the expected answer it was graded on
};
export type TestPick = "owner" | "context" | "both" | "clean" | "other" | "first-file" | "second-file";
export type TestCall = { runId: string; callId: string | null } | null; // the recorded model call of a work row
// A row of testWork (kind rewrite): the result of "Rewrite with AI". Nothing changes on the test before the owner saves it.
export type RewriteWork = {
  id: string; at: string; status: "ready" | "failed" | "saved" | "discarded";
  versionId: string; sentence: string;
  proposal: { answer: string; points: string[]; inContext: boolean; quote: string | null; source: string | null; searched: string[] } | null;
  quoteCheck: { found: boolean; line: number | null } | null; // code checks the quote in the file of the version
  reason: string | null;               // why it failed
  trace: TestCall;
};
// A row of testWork (kind fix): the result of "Propose changes", saved as a draft version. No file of the project changes.
export type FixWork = {
  id: string; at: string; status: "ready" | "empty" | "failed" | "used" | "discarded";
  parentId: string;                    // the version of the result
  draftId: string | null; draftName: string | null;
  files: Array<{ path: string; status: "added" | "edited" | "removed"; patch: string }>;
  quotesGone: Array<{ testId: string; n: number; file: string }>; // other tests whose quote is no longer in a file
  decision: TestPick | null;           // the decision the agent got
  reason: string | null;               // why it failed or is empty
  trace: TestCall;
};
export type TestChange = { id: string; at: string; way: string; before: Expected; after: Expected; canUndo: boolean };
export type Test = {
  sourceHistory?: Array<{id:string; at:string; before:{path:string|null}; after:{path:string|null}; undoOf?:string;rev:number}>;
  sourceEvent?: { id: string; rev: number; path: string; quote: string } | null;
  decisions?: Array<{ pick: TestPick; at: string; logId: number; revision: string; rev: number; passages: Array<{point:number;opposing:PointPassage;other:PointPassage|null}> }>;
  callRange?: { min: number; max: number };
  id: string; question: string; expectedFile: string | null; expected: string | null;
  intentId: string | null;
  from: { sessionId: string; startedAt: string | null } | null;
  results: Record<string, TestResult>; // by version id, graded on the expected answer now. No key = not run on that version
  n: number;                           // the position among all saved tests, retired ones too: it never moves
  kind: TestKind | null; part: string | null; work: string | null; workTimes: number | null; need: string | null;
  reference: Expected;
  corrections: Array<{ said: string; at: string | null; sessionId: string | null; message: number | null }>;
  conflict: { file: string; line: number | null; text: string; readAtStep: number | null; otherTest: string | null } | null;
  decision: { pick: TestPick; at: string } | null;
  changes: TestChange[];               // the history of the expected answer, oldest first
  older: Array<TestResult & { versionId: string }>; // results graded on an older expected answer
  rewrite: RewriteWork | null; fix: FixWork | null; // the open rows of testWork
};
// suggest: Suggest tests. draft: the newest draft of the generator; open: candidates to review; kept: saved as tests;
// stale: the files changed since the draft.
export type TestsPart = {
  list: Test[]; problem: string | null;
  suggest: { ready: boolean; reason: string | null; draft: { batchId: string; at: string; open: number; kept: number; stale: boolean } | null };
};

export type Change = { path: string; kind: "added" | "edited" | "removed"; add: number; rm: number; movedFrom?: string };
export type Version = {
  id: string; name: string;            // the label to show: "Version of 4 Dec", or the name the user gave
  at: string; parentId: string | null; draft: boolean;
  changes: Change[];                   // against its parent
  fixes: Array<{ id: string; name: string }>;
  test: string | null;                 // the id of the test when the version is a draft of Propose changes, else null
};

export type MapFile = { path: string; steps: number | null; tokens: number };
export type ScreenMap = { entries: string[]; files: MapFile[]; links: Array<{ from: string; to: string; via: string }> };

export type ScoreNeed = { kind: string; path?: string; state?: string; knownFrom?: {kind: string; path?: string} | null;
  text?: string; quote?: string; savedPath?: string; savedQuote?: string };
export type Goal = { id: string; name: string; from: number; to: number; score: number | null; reason: string | null;
  found: {score: number | null; found: number; counted: number; gone: number};
  cheap: {score: number | null; readTokens: number; neededTokens: number};
  missing: {score: number | null; count: number}; needs: ScoreNeed[] };
export type ScorePart = { got?: number; possible?: number; value: number | null; facts: Record<string, number> };
// found: { found, counted, searched, noLink }  cheap: { readTokens, neededTokens }  missing: { count }
export type Score = {
  value: number | null; label?: string | null; checkedAt: string | null; goals: number;
  actions?: Array<{ id: string; points: number | null; uses: Array<{session:string; goal:string; name:string; files:string[]}> }>;
  parts: { found: ScorePart; cheap: ScorePart; missing: ScorePart };
  sessions: Array<{ sessionId: string; startedAt: string | null; score: number | null; goals: number[]; title?: string; details?: Goal[]; trace?: {runId:string; callId:string} | null }>;
  change?: { at: string; points: number; sameSessions: boolean } | null;
  recheck: { sessions: number | null; model?: string }; // session files the last check did not read: a check reads them with the model. null: not known
};

export type SessionRow = { id: string; at: string | null; by: "you" | "agent"; first: string; messages: number; intents: string[] };

export type ScreenData = {
  name: string; root: string; key: string; path: string; handbook: string | null; auto: boolean; job: Job;
  project: string | null;              // the one line about the project
  intents: { status: "ok" | "not-analysed" | "failed" | "not-needed"; list: Intent[] };
  problems: { open: Problem[]; fixed: Settled[]; works: Settled[]; dismissed: Settled[] };
  tests: TestsPart;
  versions: { list: Version[]; inHandbook: string | null; changed: boolean }; // changed: the files differ from every saved version
  map: ScreenMap | null;               // the files as they are now
  score: Score;
  sessions: { list: SessionRow[]; you: number; agents: number };
};
