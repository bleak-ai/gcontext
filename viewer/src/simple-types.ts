// The data of the project screen, as `context-health screen` (health/src/screen.mjs) sends it.
import type { ScreenMap } from "./simple-map.tsx";
import type { Questions } from "./simple-questions.tsx";

export type Evidence = { sessionId?: string; startedAt?: string | null; times?: number; quotes?: string[]; why?: string; kind?: string; text?: string };
export type Fix = { how: "diff" | "rerun" | "agent" | "prompt"; file?: string; diff?: string; text?: string; prompt: string; questionId?: string; files?: string[] };
export type Item = { id: string; kind: "rule" | "stale" | "report"; reportId?: string; title: string; sentence: string; where?: string; files?: string[]; evidence: Evidence[]; fix?: Fix };
export type Effect = { before: { found: number; answered: number }; after: { found: number; answered: number }; left?: number } | null;
export type Watch = { id: string; kind: string; title: string; appliedAt: string; status: "held" | "came-back" | "waiting"; text: string; sessionId?: string; files?: string[]; effect?: Effect };
export type Job = { kind: "check" | "prepare" | "questions"; id: string | null; state: "running" | "done" | "failed"; at: string; error: string | null } | null;
export type Next = { kind: "add-questions" | "run-questions" | "fix" | "wait" | "check" | "problem"; text: string; id?: string };
export type Screen = {
  name: string; root: string; key: string; path: string; edition: "basic" | "handbook"; handbook: string | null; auto: boolean; job: Job;
  header: {
    score: number | null; label: string | null; sample: { early: boolean; text: string; why: string | null }; tokens: number; checkedAt: string | null;
    sessions: { checked: number; total?: number }; trend?: { previous: number; at: string; delta: number } | null;
    counts?: { failing: number; working: number; watching: number }; next?: Next;
  };
  failing: Item[]; working: Item[]; watching: Watch[]; dismissed: Array<{ id: string; title: string; at: string }>;
  questions?: Questions; map?: ScreenMap | null;
};

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
export const day = (at?: string | null) => at ? new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
export const time = (at?: string | null) => at ? new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "never";
export const tokens = (n: number) => n >= 1000 ? `${Math.round(n / 1000).toLocaleString("en-US")}k tokens` : `${n} tokens`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
