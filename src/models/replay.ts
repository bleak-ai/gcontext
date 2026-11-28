// The replay runner: it answers each call from a folder of recorded answers, with no model call and no network call.
// A live run with GCONTEXT_RECORD=<folder> writes that folder (answers.ts): one file for each call, found by the key of
// the call. Every call of the runner replays: the extraction, the preanalysis, the build, and the proposal.
// A call with no recorded answer fails, and the error names the file it looked for.
import { existsSync, readFileSync } from "node:fs";
import { answerFile, type RecordedAnswer } from "./answers.js";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";

export class ReplayMissingError extends Error {
  constructor(message: string) { super(message); this.name = "ReplayMissingError"; }
}

export function replayRunner(folder: string): ModelRunner {
  const answer = (request: ModelRequest): ModelReply => {
    const file = answerFile(folder, request);
    if (!existsSync(file)) throw new ReplayMissingError(`Replay: no recorded answer for the call "${request.label}" (${file}).`);
    return (JSON.parse(readFileSync(file, "utf8")) as RecordedAnswer).reply;
  };
  return { name: "replay", run: async (request) => answer(request), runSync: answer };
}
