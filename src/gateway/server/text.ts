// POST /text/<name>/<agent>: the base send of the conventions (handbook/agents/contract/). The body is the text of one session,
// in UTF-8, from any agent that registered to send. ?title= and ?id= are optional. The server keeps the text as a session
// package with one part, ended at once, in <state folder>/text/<session>.json. The package reader lists that folder for
// every handbook (src/readers/inputs.ts), so the session shows as new next to the other sessions. No model call.
// ?test=1: the Test of an agent (the Connection tab). Every check of a send runs, the log counts a send, and nothing is
// written: the test text never shows in Sessions.
// The tool report of the door (mcp.ts) sends through keepText below, with the same checks and the same answers.
// ?ready=<reason>: the ready mark of automatic capture (src/gateway/ready/marks.ts). The answer adds "ready": "queued"
// for an agent with the switch Automatic capture on, else "off".
//   201 new          no file for the session. The server writes it (writePackage).
//   200 test         ?test=1, and the send passed every check. Nothing is written.
//   200 unchanged    the file of the session has the same text and title. Nothing changes.
//   409              the file of the session has another text or title, or it is not a valid package. Nothing changes.
//                    Also: the handbook has evidence in settings.json, so a capture would drop every piece of a text.
//   400              the text is empty, only spaces, or not UTF-8; the id or the title does not fit; test is not 1.
//   403              the agent registered to read only.
//   404              no handbook <name>, or no agent <agent> for it.
//   413              the text is longer than SOURCE_LIMIT characters: a longer text fails at the capture.
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { SOURCE_LIMIT } from "../extraction/contract.js";
import { markSeen } from "../agents/seen.js";
import { keepReady, readyOf } from "../ready/marks.js";
import { instancePaths } from "../state/paths.js";
import { SessionId, SessionPackage } from "../../readers/package/contract.js";
import { writePackage } from "../../readers/package/write.js";
import type { Settings } from "../state/settings.js";
import type { Agent } from "../agents/presets.js";
import { agentAt, body, HttpError, send } from "./http.js";
import { reasons } from "./packages.js";
import { oneAtATime } from "./records.js";

// The longest session ID of a text: an ID up to 128 characters keeps its own name as the folder of its captures
// (sessionKey of src/gateway/state/paths.ts).
const ID_LIMIT = 128;
// The body limit in bytes: a UTF-8 text of SOURCE_LIMIT characters has at most 3 bytes for each character.
const BYTES = 3 * SOURCE_LIMIT + 3;
const TOO_LONG = `The text is longer than ${SOURCE_LIMIT.toLocaleString("en-US")} characters, the size of one extraction call. Split it into more sends.`;

// true: the handbook has evidence in its settings, so it takes no text: a keep line needs a quote from a part of a kind,
// and a text has no kind of part.
export const takesNoText = (settings: Settings) => Object.values(settings.evidence ?? {}).some((kinds) => kinds.length);

// A new session ID: the time of the receive and a random part, for example 2026-11-12T10-15-00-123Z-3f9c2a7b1e04.
const newId = (at: string) => `${at.replace(/[:.]/g, "-")}-${randomBytes(6).toString("hex")}`;

export async function textRoute(req: IncomingMessage, res: ServerResponse, name: string, id: string, query: URLSearchParams): Promise<void> {
  if (req.method !== "POST") throw new HttpError(405, "POST only.");
  const { settings, agent } = agentAt(name, id, "send");
  checkHandbook(name, settings);
  const title = query.get("title") ?? undefined;
  const wanted = query.get("id") ?? undefined;
  checkFields(title, wanted);
  const test = query.get("test");
  if (test !== null && test !== "1") throw new HttpError(400, "A test send has ?test=1. Without test, the send keeps the text.");
  let ready: string | undefined;
  try { ready = readyOf(query); } catch (error) { throw new HttpError(400, (error as Error).message); }
  let bytes: Buffer;
  try { bytes = await body(req, BYTES); } catch (error) { if (error instanceof HttpError && error.status === 413) throw new HttpError(413, TOO_LONG); throw error; }
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new HttpError(400, "The text is not valid UTF-8."); }
  const result = await keepText(name, settings, agent, { text, title, id: wanted, test: test === "1", ...(ready && { ready }) });
  send(res, result.status, result.body);
}

const checkHandbook = (name: string, settings: Settings) => {
  if (takesNoText(settings)) {
    throw new HttpError(409, `The handbook ${name} has evidence in settings.json: a keep line needs a quote from a part of a kind. A text has no kind of part, so a capture would drop every piece. This handbook takes no text.`);
  }
};
const checkFields = (title: string | undefined, wanted: string | undefined) => {
  if (title !== undefined && (!title.trim() || /[\r\n]/.test(title))) throw new HttpError(400, "The title must be one line of text.");
  if (wanted !== undefined && (!SessionId.safeParse(wanted).success || wanted.length > ID_LIMIT)) {
    throw new HttpError(400, `The id must use letters, digits, ".", "_", and "-", start with a letter or a digit, and have at most ${ID_LIMIT} characters.`);
  }
};

// The answer of one text send: the status and the JSON body of POST /text/<name>/<agent>.
export type TextResult = { status: number; body: { session?: string; state: "new" | "test" | "unchanged"; ready?: "queued" | "off" } };

// One text send after the check of the agent: the checks of the handbook, the title, the id, and the text, then the
// write of the session, or nothing for a test. The send of the conventions (textRoute) and the tool report of the door
// (mcp.ts) both come here, so they have the same limits, the same session, and the same log of a send. A refusal
// throws an HttpError with the status of POST /text.
// ready: the reason of a ready mark (src/gateway/ready/marks.ts). A send that keeps or finds its session keeps the mark
// of its file; a test send keeps none.
export async function keepText(name: string, settings: Settings, agent: Agent, value: { text: string; title?: string; id?: string; test?: boolean; ready?: string }): Promise<TextResult> {
  checkHandbook(name, settings);
  const { text, title, id: wanted, test, ready } = value;
  checkFields(title, wanted);
  if (!text.trim()) throw new HttpError(400, "The text is empty. Send the text of the session as the body.");
  if (text.length > SOURCE_LIMIT) throw new HttpError(413, TOO_LONG);

  const at = new Date().toISOString();
  const folder = instancePaths(name).text;
  const packageOf = (session: string) => ({ schema: 1, handbook: name, session, agent: { name: agent.label }, sentAt: at, startedAt: at,
    ended: true, parts: [{ text, origin: "text" }], ...(title !== undefined && { title }) });
  if (test) {
    const parsed = SessionPackage.safeParse(packageOf(wanted ?? newId(at)));
    if (!parsed.success) throw new HttpError(400, `The text is not a valid session: ${reasons(parsed.error)}`);
    markSeen(name, agent.id, "send");
    return { status: 200, body: { state: "test" } };
  }
  // A generated ID that exists already (never in practice) gets a new random part.
  for (let attempt = 0; attempt < 5; attempt++) {
    const session = wanted ?? newId(at);
    const parsed = SessionPackage.safeParse(packageOf(session));
    if (!parsed.success) throw new HttpError(400, `The text is not a valid session: ${reasons(parsed.error)}`);
    const value = parsed.data;
    const file = resolve(folder, `${session}.json`);
    const result = await oneAtATime(file, async (): Promise<TextResult | undefined> => {
      if (!existsSync(file)) {
        await writePackage(folder, value);
        return { status: 201, body: { session, state: "new" } };
      }
      if (!wanted) return undefined;
      let there: SessionPackage;
      try { there = SessionPackage.parse(JSON.parse(await readFile(file, "utf8"))); }
      catch (error) { throw new HttpError(409, `The file of the session ${session} is not a valid session package: ${reasons(error)}`); }
      if (isDeepStrictEqual({ parts: there.parts, title: there.title }, { parts: value.parts, title: value.title })) return { status: 200, body: { session, state: "unchanged" } };
      throw new HttpError(409, `The session ${session} has another text or title already. A session is written one time. Send the new text with a new id.`);
    });
    if (result) {
      markSeen(name, agent.id, "send");
      return ready ? { ...result, body: { ...result.body, ready: keepReady(name, agent, file, ready) } } : result;
    }
  }
  throw new HttpError(500, "No free session ID. Send the text again.");
}
