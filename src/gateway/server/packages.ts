// PUT /packages/<name>/<session>: one session package of a package handbook, sent by a tool on another machine, for
// example a support intake. One package, one answer. No batch, and no rule of one source: the rules of a source stay in
// its tool. The rule of the address: a package of a session is written one time. A changed package is a conflict, and
// the sender decides. No model call.
//   201 new          no file for the session in the inbox. The server writes it (writePackage).
//   200 unchanged    the file has the same content, except sentAt. Nothing changes.
//   409 would change the file has other content, or it is not a valid package. Nothing changes.
//   400              the body is not a valid package, its handbook is not <name>, or its session is not <session>.
//   404              no handbook <name>, or its reader is not package.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { SessionPackage } from "../../readers/package/contract.js";
import { inboxFolder } from "../../readers/package/inbox.js";
import { writePackage } from "../../readers/package/write.js";
import { body, handbookOf, HttpError, send } from "./http.js";
import { oneAtATime } from "./records.js";

const LIMIT = 50 * 1024 * 1024;

// The content of a package: the package without sentAt, the time of the send.
const content = ({ sentAt: _sentAt, ...rest }: SessionPackage) => rest;
export const reasons = (error: unknown) => error instanceof Error && "issues" in error && Array.isArray(error.issues)
  ? error.issues.map((issue: { path?: unknown[]; message?: string }) => `${issue.path?.length ? `${issue.path.join(".")}: ` : ""}${issue.message}`).join("; ")
  : error instanceof Error ? error.message : String(error);

export async function packageRoute(req: IncomingMessage, res: ServerResponse, name: string, session: string): Promise<void> {
  if (req.method !== "PUT") throw new HttpError(405, "PUT only.");
  const settings = handbookOf(name);
  if (settings.reader.name !== "package") throw new HttpError(404, `The handbook ${name} reads its sessions with the reader ${settings.reader.name}. It takes no session package.`);
  let raw: unknown;
  try { raw = JSON.parse((await body(req, LIMIT)).toString("utf8")); } catch (error) { if (error instanceof HttpError) throw error; throw new HttpError(400, "The body must be the JSON of one session package."); }
  const parsed = SessionPackage.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, `The body is not a valid session package: ${reasons(parsed.error)}`);
  const value = parsed.data;
  if (value.handbook !== name) throw new HttpError(400, `The package is for the handbook ${value.handbook}, not ${name}.`);
  if (value.session !== session) throw new HttpError(400, `The package session ${value.session} is not the session ${session} of the address.`);
  const inbox = inboxFolder(name);
  const file = resolve(inbox, `${session}.json`);
  const result = await oneAtATime(file, async (): Promise<{ status: number; body: object }> => {
    if (!existsSync(file)) {
      await writePackage(inbox, value);
      return { status: 201, body: { session, state: "new" } };
    }
    let there: SessionPackage;
    try { there = SessionPackage.parse(JSON.parse(await readFile(file, "utf8"))); }
    catch (error) {
      const reason = `The file of the session in the inbox is not a valid session package: ${reasons(error)}`;
      return { status: 409, body: { session, state: "would change", error: reason } };
    }
    if (isDeepStrictEqual(content(there), content(value))) return { status: 200, body: { session, state: "unchanged" } };
    const reason = "The session package would change. A package of a session is written one time. Send the later work as a new session.";
    return { status: 409, body: { session, state: "would change", error: reason } };
  });
  send(res, result.status, result.body);
}
