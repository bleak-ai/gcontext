// The stub runner: a test aid of the quickstart proof (npm run e2e -- --stub). It makes no model call and no network
// call. Only the test sets it: GCONTEXT_MODEL_PROVIDER=stub.
// For each call, it adds one line to the file GCONTEXT_STUB_KEYS: the key of the call (answers.ts) and its label, so two
// runs in two folders can show that their keys are the same. Then it answers with the text of a fixed answer from the
// folder GCONTEXT_STUB, by the first word of the label: build.txt, preanalyse.txt, extract.txt, and group.txt.
// A file <word>-<n>.txt answers only the call number n of that word (write-2.txt: the second Write; it needs
// GCONTEXT_STUB_KEYS, which counts the calls), before <word>.txt.
// An optional file <word>.delay.txt makes each call of that word wait its milliseconds, so a proof can look at a capture
// while it runs. A call with no such file gets a fixed failure. An optional file <word>.tokens.json gives the tokens of the reply, so a
// proof can show tokens; with none, the tokens are 0. The fixed answers only let the flow reach each kind of call; they are
// not answers of a model.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { answerKey } from "./answers.js";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";

const NO_TOKENS = { input: 0, cache_write: 0, cache_read: 0, output: 0, thinking: 0 };

export function stubRunner(folder: string | undefined, keys: string | undefined): ModelRunner {
  const answer = (request: ModelRequest): ModelReply => {
    if (keys) appendFileSync(keys, `${answerKey(request)}\t${request.label}\n`);
    // The number of this call among the calls of its word: the lines of the keys file (a runner is made for each call).
    const word = request.label.split(" ")[0]!;
    const count = keys && existsSync(keys) ? readFileSync(keys, "utf8").split("\n").filter((line) => line.split("\t")[1]?.split(" ")[0] === word).length : 1;
    const numbered = folder ? join(folder, `${word}-${count}.txt`) : "";
    const file = folder ? (existsSync(numbered) ? numbered : join(folder, `${word}.txt`)) : "";
    const text = file && existsSync(file) ? readFileSync(file, "utf8").trim() : null;
    const tokensFile = file.replace(/\.txt$/, ".tokens.json");
    const tokens = file && existsSync(tokensFile) ? { ...NO_TOKENS, ...JSON.parse(readFileSync(tokensFile, "utf8")) } : NO_TOKENS;
    return {
      answer: text, error: text === null ? `stub: no fixed answer for the call "${request.label}"` : null, model: request.model,
      seconds: 0, turns: 0, tools: [], tokens, usage: null, events: [],
    };
  };
  const delay = (request: ModelRequest): number => {
    const file = folder ? join(folder, `${request.label.split(" ")[0]!}.delay.txt`) : "";
    return file && existsSync(file) ? Number(readFileSync(file, "utf8")) || 0 : 0;
  };
  return {
    name: "stub",
    run: async (request) => { const ms = delay(request); if (ms) await new Promise((done) => setTimeout(done, ms)); return answer(request); },
    runSync: (request) => { const ms = delay(request); if (ms) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); return answer(request); },
  };
}
