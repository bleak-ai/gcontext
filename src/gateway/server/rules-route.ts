// /rules/<name>: the rules of a handbook for its agent (the rules change at
// any time).
//   GET  the current text and its version: 200 {"text": "<rules.md>", "version": "<12 hex>"}, or {"text": null,
//        "version": null} while the handbook has no rules.
//   PUT  the whole text of rules.md as the body. The header if-match names the version that the agent read: none (or no
//        header) for the first save of a handbook with no rules. ?agent=<id> names who saved. The answer is JSON:
//          200 {"saved": "<name>", "keep": [ids], "drop": [ids], "version"}   rules.md has this text now.
//          400 {"error"}   the text is empty, too large, or does not read the way the Rules page saves it (saveProblem,
//                          with the IDs of the lines of gcontext), or the agent ID is not a name.
//          409 {"error"}   the version does not match the current rules (RULES_CHANGED), or a capture runs (CAPTURE_RUNNING).
//          428 {"error"}   no if-match, and the handbook has rules (NO_VERSION).
// A save that replaces rules with another text keeps a record of the direct changes (src/gateway/edit/changes.ts, the
// kind rules): the text before and after, shown in the Changes list of the Handbook tab, with an Undo. The first save
// keeps no record: it loses no text. The same lock as the save of the Rules page: a capture reads the rules.
// The route is of the main server only, not of the public listener. A request with the Origin of another site gets 403.
// The first save goes into a file next to rules.md, and a link puts it in place: the link fails when rules.md exists, so
// two first saves at the same moment write one text. A later save renames its file onto rules.md. A crash never leaves
// half a file. No model call.
import { createHash } from "node:crypto";
import { existsSync, linkSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { recordChange } from "../edit/changes.js";
import { GCONTEXT_IDS } from "../extraction/gcontext-rules.js";
import { lockHeld, takeLock } from "../state/lock.js";
import { instancePaths, NAME } from "../state/paths.js";
import { CAPTURE_RUNNING, readRules, saveProblem } from "../state/rules-text.js";
import { body, handbookOf, HttpError, sameOrigin, send } from "./http.js";

const LIMIT = 200_000;
// The version of a rules text: 12 hex characters of its sha256.
export const rulesVersion = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const RULES_CHANGED = (name: string) => `The rules changed since you read them. Read them again (GET /rules/${name}), then save the whole text with the header if-match: <version>.`;
const NO_VERSION = (name: string) => `The handbook has rules. Read them first (GET /rules/${name}), then save the whole text with the header if-match: <version>.`;

// The version that the request names: the header if-match, with no quotes and no W/. "none": the agent read no rules.
// undefined: no header.
function versionOf(req: IncomingMessage): string | undefined {
  const raw = req.headers["if-match"];
  if (raw === undefined) return undefined;
  return (Array.isArray(raw) ? raw[0]! : raw).trim().replace(/^W\//, "").replace(/^"(.*)"$/, "$1").trim().toLowerCase();
}

const current = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : null;

export async function rulesRoute(req: IncomingMessage, res: ServerResponse, name: string): Promise<void> {
  if (req.method !== "PUT" && req.method !== "GET") throw new HttpError(405, "GET to read the rules, or PUT with the whole text of rules.md as the body.");
  if (!sameOrigin(req)) throw new HttpError(403, "Save the rules from the agent of the handbook or from the gcontext page of this server.");
  handbookOf(name);
  const paths = instancePaths(name), file = paths.rules;
  if (req.method === "GET") {
    const text = current(file);
    send(res, 200, { text, version: text === null ? null : rulesVersion(text) });
    return;
  }
  const agent = new URL(req.url ?? "/", "http://localhost").searchParams.get("agent") ?? "";
  if (agent && !NAME.test(agent)) throw new HttpError(400, "The agent ID must use letters, digits, \".\", \"_\", and \"-\".");
  const version = versionOf(req);
  const sent = (await body(req, LIMIT)).toString("utf8");
  if (!sent.trim()) throw new HttpError(400, "The body is empty. Send the whole text of rules.md.");
  const problem = saveProblem(sent, GCONTEXT_IDS);
  if (problem) throw new HttpError(400, problem);
  const text = sent.endsWith("\n") ? sent : `${sent}\n`;
  let lock: Awaited<ReturnType<typeof takeLock>>;
  try { lock = await takeLock(paths.lock, 0); }
  catch (error) { if (lockHeld(paths.lock)) throw new HttpError(409, CAPTURE_RUNNING); throw error; }
  try {
    const was = current(file);
    if (was === null) {
      if (version !== undefined && version !== "none") throw new HttpError(409, RULES_CHANGED(name));
      const next = `${file}.put-${process.pid}-${Date.now()}.next`;
      writeFileSync(next, text);
      try { linkSync(next, file); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new HttpError(409, RULES_CHANGED(name));
        throw error;
      } finally { unlinkSync(next); }
    } else {
      if (version === undefined) throw new HttpError(428, NO_VERSION(name));
      if (version !== rulesVersion(was)) throw new HttpError(409, RULES_CHANGED(name));
      if (text !== was) {
        await recordChange(name, agent, { kind: "rules", path: "rules.md" }, () => {
          const next = `${file}.put-${process.pid}-${Date.now()}.next`;
          writeFileSync(next, text);
          renameSync(next, file);
        });
      }
    }
  } finally { await lock.release(); }
  const rules = readRules(text, GCONTEXT_IDS);
  send(res, 200, { saved: name, keep: rules.keep.map((line) => line.id), drop: rules.ban.map((line) => line.id), version: rulesVersion(text) });
}
