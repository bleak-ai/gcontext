import { USER_STOP } from "../../src/gateway/extraction/trace.js";
import { workspaceAction } from "./actions.js";
import { failureText } from "./contract.js";

// A capture worker has a channel to the server (plans/sessions-any-rows.md, D37, D38). The server sends { stop: true }
// for the stop of the user. This process reports with { storage: true } the point after which it does not stop: the
// extraction ended, and the proposal is being made, one call for each piece.
const controller = new AbortController();
let storing = false;
const control = process.send ? {
  signal: controller.signal,
  onStorage: () => { storing = true; process.send?.({ storage: true }); },
} : undefined;
process.on("message", (message: { stop?: unknown } | null) => { if (message?.stop === true && !storing) controller.abort(USER_STOP); });

try {
  console.log = (...values) => { process.stderr.write(values.join(" ") + "\n"); };
  let text = "";
  for await (const part of process.stdin) text += part;
  // The output of a long action goes to stderr as it comes.
  const result = await workspaceAction(process.argv[2] ?? "", JSON.parse(text || "{}"), (output) => process.stderr.write(output), control);
  process.stdout.write(JSON.stringify(result));
} catch (error) {
  process.stdout.write(JSON.stringify({ error: failureText(error) }));
  process.exitCode = 1;
} finally {
  // The channel must not keep this process alive after its one action.
  if (process.connected) process.disconnect?.();
  // The embedding server of an addition (embed.py --serve) keeps its pipes open, so the process ends here, after its output.
  process.stdout.write("", () => process.exit());
}
