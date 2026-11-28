// The shapes of one model call of the gateway, as the model runner answers it (runner.ts): Call, CallOptions, and the
// measures of a set of calls.

export type Tokens = { input: number; cache_write: number; cache_read: number; output: number; thinking: number };
export type ToolCall = { tool: string; target: string };

// One call of the gateway, as the runner recorded it.
export type Call = {
  label: string; // the name that the caller gives this call, for the log: "operations", "build product"
  model: string;
  prompt: string;
  answer: string;
  seconds: number;
  turns: number;
  tools: ToolCall[]; // each tool call of the agent, in order; paths relative to the working folder
  files_read: string[];
  tokens: Tokens;
  events: unknown[]; // every event of the call: the full log
};

// tools: the tools of the agent, Read, Grep, Glob, Edit, and Write if none are given; [] gives a call with no tools.
// model: the model of this call, the model of the handbook if none is given.
// effort: the effort level of claude -p (--effort: low, medium, high, xhigh, max); none gives the default of claude.
export type CallOptions = { label?: string; tools?: string[]; model?: string; effort?: string };

// One model call in a working folder that is already chosen: the form that the proposal code gets.
export type CallFunction = (prompt: string, options?: CallOptions) => Call;

// The measures of one addition, from its calls and its wall time.
// tokens: all tokens of all calls (input, cache write, cache read, output).
export type Measures = { seconds: number; calls: number; tool_calls: number; tokens: number; turns: number; files_read: string[]; models: string[] };
