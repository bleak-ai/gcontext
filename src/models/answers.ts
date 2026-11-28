// The folder of recorded answers: one JSON file for each model call, <label>-<hash>.json. A live run with
// GCONTEXT_RECORD=<folder> writes it (recording); the replay runner reads it (replay.ts). The key of a call is its label
// and the hash of its label, its format, and its prompt. The working folder of a call changes from run to run (a new copy
// of the handbook each time), so it is <cwd> in the prompt before the hash. The home folder changes from machine to
// machine (and the quickstart proof has one for each run), so it is <home>: a path under it in a session gives the same
// key everywhere, and an answer file keeps no home path. The prompt that the model gets does not change. The model is not
// in the key: a replay answers the same prompt with any model.
import { createHash } from "node:crypto";
import { mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";

// What one answer file holds: the request without its working folder and its home folder, and the reply.
export type RecordedAnswer = { key: string; label: string; format: ModelRequest["format"]; model: string; tools: string[]; prompt: string; reply: ModelReply };

// The prompt with the working folder as <cwd> and the home folder as <home>, each by its path and by its real path. The
// longer path goes first, so a working folder under the home folder stays <cwd>.
function promptOf(request: ModelRequest): string {
  const roots = new Map<string, string>();
  for (const [path, name] of [[request.cwd, "<cwd>"], [homedir(), "<home>"]] as const) {
    for (const root of [path, (() => { try { return realpathSync(path); } catch { return path; /* A missing folder: its path only. */ } })()]) {
      if (root.length > 1 && !roots.has(root)) roots.set(root, name);
    }
  }
  return [...roots].sort(([a], [b]) => b.length - a.length).reduce((prompt, [root, name]) => prompt.split(root).join(name), request.prompt);
}

// The events of a stream-json call name the working folder and folders of the machine (the plugins of the login). The
// saved copy names them as <cwd> and <home>, also for the home folder of the login (GCONTEXT_CLAUDE_HOME). The answer
// text, the key, and the reply that the caller gets do not change.
function savedEvents(request: ModelRequest, events: unknown[]): unknown[] {
  if (!events.length) return events;
  const roots = new Map<string, string>();
  const homes = [homedir(), process.env.GCONTEXT_CLAUDE_HOME].filter((path): path is string => !!path);
  for (const [path, name] of [[request.cwd, "<cwd>"], ...homes.map((home) => [home, "<home>"])]) {
    for (const root of [path!, (() => { try { return realpathSync(path!); } catch { return path!; } })()]) {
      if (root.length > 1 && !roots.has(root)) roots.set(root, name!);
    }
  }
  const text = [...roots].sort(([a], [b]) => b.length - a.length).reduce((value, [root, name]) => value.split(root).join(name), JSON.stringify(events));
  return JSON.parse(text) as unknown[];
}

const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "call";

export function answerKey(request: ModelRequest): string {
  const hash = createHash("sha256").update(JSON.stringify([request.label, request.format, promptOf(request)])).digest("hex").slice(0, 16);
  return `${slug(request.label)}-${hash}`;
}

export const answerFile = (folder: string, request: ModelRequest) => join(folder, `${answerKey(request)}.json`);

// The runner with each answer also saved in folder. A failed call is saved too, so a replay fails in the same way.
export function recording(runner: ModelRunner, folder: string): ModelRunner {
  const save = (request: ModelRequest, reply: ModelReply): ModelReply => {
    mkdirSync(folder, { recursive: true });
    const file = answerFile(folder, request);
    const value: RecordedAnswer = { key: answerKey(request), label: request.label, format: request.format, model: request.model, tools: request.tools, prompt: promptOf(request), reply: { ...reply, events: savedEvents(request, reply.events) } };
    writeFileSync(`${file}.${process.pid}.next`, `${JSON.stringify(value, null, 2)}\n`);
    renameSync(`${file}.${process.pid}.next`, file);
    return reply;
  };
  return {
    name: runner.name,
    ...(runner.systemApart && { systemApart: true }),
    run: async (request) => save(request, await runner.run(request)),
    runSync: (request) => save(request, runner.runSync(request)),
  };
}
