// Shared load data. Reader code translates native session events into this form.
export type LoadModeId = "tree" | "status" | "focus";

export interface LoadSnippet {
  path: string;
  text: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  hash: string;
}

export interface LoadRecord extends LoadSnippet {
  kind: "injected" | "read";
  epoch: number;
  turn: string;
  at: string;
}

export interface LoadView {
  name: string;
  session: string;
  epoch: number;
  turn: string;
  files: string[];
  records: LoadRecord[];
  uncertain: boolean;
  boundary?: "compaction" | "resume" | "restart";
}

export interface LoadEvent {
  kind: "start" | "prompt" | "read" | "compact" | "status";
  source?: string;
  turn?: string;
  prompt?: string;
  changed: boolean;
  columns?: number;
  color?: boolean;
}

export interface ModeContext {
  view: LoadView;
  event: LoadEvent;
  // Read a bounded Markdown excerpt. Paths must stay inside the handbook.
  read(path: string, startLine?: number, maxLines?: number): LoadSnippet | undefined;
}

export interface LoadMode {
  id: LoadModeId;
  select(context: ModeContext): LoadSnippet[];
  // Called after selected snippets have been added to the load record.
  message?(view: LoadView, event: LoadEvent): string | undefined;
  status?(view: LoadView, event: LoadEvent): string;
  details?(view: LoadView): string;
  history?(view: LoadView): string;
}
