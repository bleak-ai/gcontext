// The measures of a set of gateway calls (a build or an addition), from its calls and its wall time.
// The time includes the code around the calls, not only the calls.
import type { Call, Measures, Tokens } from "./types.js";

// All tokens of one call: input, cache write, cache read, and output.
export const total = (tokens: Tokens) => tokens.input + tokens.cache_write + tokens.cache_read + tokens.output;

const sum = (calls: Call[], value: (call: Call) => number) => calls.reduce((all, call) => all + value(call), 0);

export function measure(calls: Call[], seconds: number): Measures {
  return {
    seconds,
    calls: calls.length,
    tool_calls: sum(calls, (call) => call.tools.length),
    tokens: sum(calls, (call) => total(call.tokens)),
    turns: sum(calls, (call) => call.turns),
    files_read: [...new Set(calls.flatMap((call) => call.files_read))],
    models: [...new Set(calls.map((call) => call.model))].sort(),
  };
}
