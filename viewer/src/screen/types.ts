// The data of the project screen. health/src/screen.mjs writes it, viewer/server/screen.ts passes it on.
// The plan: one shared contract, so the engine and the views can be built at the same time.

export type Job = { kind: "check" | "prepare" | "questions"; id: string | null; state: "running" | "done" | "failed"; at: string; error: string | null; traceRunId?: string | null } | null;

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
export type TestResult = {
  verdict: "found" | "missed" | "waiting";
  seconds: number | null; files: Opened[]; tokens: number | null;
  citedFile: string | null; answer: string | null; at: string;
  trace: { runId: string; callId: string } | null; // the first model call of the result in its recorded run; null for older results
};
export type Test = {
  id: string; question: string; expectedFile: string | null; expected: string | null;
  intentId: string | null;
  from: { sessionId: string; startedAt: string | null } | null;
  results: Record<string, TestResult>; // by version id. No key = not run on that version
};
export type Suggestion = { key: string; question: string; expectedFile: string; intentId: string | null; sessionId: string; intentRef: string; startedAt: string | null; why: string };

export type Change = { path: string; kind: "added" | "edited" | "removed"; add: number; rm: number; movedFrom?: string };
export type Version = {
  id: string; name: string;            // the label to show: "Version of 4 Dec", or the name the user gave
  at: string; parentId: string | null; draft: boolean;
  changes: Change[];                   // against its parent
  fixes: Array<{ id: string; name: string }>;
};

export type MapFile = { path: string; steps: number | null; tokens: number };
export type ScreenMap = { entries: string[]; files: MapFile[]; links: Array<{ from: string; to: string; via: string }> };

export type ScorePart = { value: number | null; facts: Record<string, number> };
// found: { found, counted, searched, noLink }  cheap: { readTokens, neededTokens }  missing: { count }
export type Score = {
  value: number | null; checkedAt: string | null; goals: number;
  parts: { found: ScorePart; cheap: ScorePart; missing: ScorePart };
  sessions: Array<{ sessionId: string; startedAt: string | null; score: number; goals: number[] }>;
  recheck: { sessions: number | null }; // session files the last check did not read: a check reads them with the model. null: not known
};

export type SessionRow = { id: string; at: string | null; by: "you" | "agent"; first: string; messages: number; intents: string[] };

export type ScreenData = {
  name: string; root: string; key: string; path: string; handbook: string | null; auto: boolean; job: Job;
  project: string | null;              // the one line about the project
  intents: { status: "ok" | "not-analysed" | "failed" | "not-needed"; list: Intent[] };
  problems: { open: Problem[]; fixed: Settled[]; works: Settled[]; dismissed: Settled[] };
  tests: { list: Test[]; suggestions: Suggestion[]; problem: string | null };
  versions: { list: Version[]; inHandbook: string | null; changed: boolean }; // changed: the files differ from every saved version
  map: ScreenMap | null;               // the files as they are now
  score: Score;
  sessions: { list: SessionRow[]; you: number; agents: number };
};
