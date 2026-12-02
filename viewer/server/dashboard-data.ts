import type { HealthView } from "./contract.js";

export type ScoreMath = {
  needs: number; full: number; half: number; missed: number;
  halfPoints: number; points: number; percent: number; penalty: number; unusedStart: number;
};
export type DashboardEvidence = {
  sessionId: string; title: string; date: string | null; goal: string | null;
  message: number | null; thread: string | null; read: boolean; readId: string | null;
};
export type DashboardErrorGroup = {
  kind: "missed" | "far" | "links" | "rules" | "unused";
  items: Array<{ text: string; paths: string[]; count: number; evidence?: DashboardEvidence[] }>;
};
export type DashboardHealthView = HealthView & {
  scoreEstimate?: number;
  scoreReason: string | null;
  scoreMath: ScoreMath | null;
  errors: DashboardErrorGroup[];
  showContextAvailable?: boolean;
};

export type BenchResult = {
  verdict: "found" | "missed" | "waiting" | "not-run";
  answer: string | null; citedFile: string | null; seconds: number | null;
};
export type BenchQuestion = {
  id: string; question: string; expected: string; results: Record<string, BenchResult>;
};
export type BenchVersion = {
  id: string; name: string; createdAt: string; parentId: string | null; parentName: string | null; fileCount: number;
  revision?: string;
  results: { total: number; answered: number; found: number; missed: number; waiting: number; notRun: number };
};
export type BenchWorking = {
  versionId: string; name: string; filesChanged: boolean;
  changed: { added: string[]; edited: string[]; removed: string[] };
};
export type BenchState = {
  versions: BenchVersion[]; current: BenchWorking | null; working: BenchWorking | null;
  comparison: BenchVersion | null; questions: BenchQuestion[];
  generation?: BenchGeneration;
};
export type BenchEstimate = { questions: number; calls: number; model: string };
export type BenchRun = {
  state: "none" | "running" | "done" | "stopped" | "error";
  versionId?: string; completed?: number; questions?: number; error?: string;
};
export type BenchGeneratedCandidate = {
  id: string; question: string; answer: string; quote: string; source: string;
  otherSources: string[]; points: string[]; inContext: boolean; kind: string; part: string; work: string; need: string;
  check: { kept: boolean; quoteMatch: string | null; problems: string[] };
  selectable: boolean; status: "available" | "rejected" | "duplicate" | "saved" | "stale";
};
export type BenchGeneratedBatch = {
  id: string; versionId: string; revision: string; reportKey: string; createdAt: string; model: string; resolvedModel: string | null;
  costUsd: number | null; setProblems: string[]; candidates: BenchGeneratedCandidate[]; stale: boolean;
};
type BenchGenerationCost = { model: string; minCalls: number; maxCalls: number; maxBudgetUsd: number };
export type BenchGeneration = BenchGenerationCost & {
  reportAvailable: boolean; reason: string | null; reportKey: string | null;
  batches: Array<Pick<BenchGeneratedBatch, "id" | "versionId" | "revision" | "reportKey" | "createdAt">>;
};
export type BenchGenerateEstimate = BenchGenerationCost & {
  available: boolean; reason: string | null; versionId: string | null; revision: string | null; reportKey: string | null;
  batch: BenchGeneratedBatch | null; retryToken?: string;
};
export type BenchGenerateRun = Pick<BenchRun, "state" | "versionId" | "error"> & { revision?: string; reportKey?: string; batchId?: string };
export type BenchGeneratedReply = { batch: BenchGeneratedBatch };
export type BenchSaveGeneratedReply = BenchGeneratedReply & { imported: { added: number; skipped: number } };

export type BenchInspectOperation = "generate" | "benchmark" | "analysis";
export type BenchInspectStep = {
  label: string; prompt: string; input: string | null; cwd: string | null; location: string;
  tools: string[]; files?: string[]; note?: string; requestedAt?: string;
};
export type BenchInspectRun = { id: string; startedAt: string; versionId?: string; revision?: string; batchId?: string };
export type BenchInspectReply = {
  operation: BenchInspectOperation; projectRoot: string; versionId?: string;
  preview: { steps: BenchInspectStep[]; note?: string };
  runs: BenchInspectRun[];
  recorded?: { id: string; steps: BenchInspectStep[] };
};
