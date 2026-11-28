import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { z } from "zod";
import { readInputs } from "../../src/readers/inputs.js";
import { preview } from "../../src/readers/capture-selection.js";
import { writePackage } from "../../src/readers/package/write.js";
import { instancePaths } from "../../src/gateway/state/paths.js";
import { SOURCE_LIMIT } from "../../src/gateway/extraction/contract.js";
import type { RequestReply } from "./contract.js";
import { requestOf } from "./displays.js";

// Ask on the Handbook tab: the words of the owner become a
// request, a session package with kind "request" in the text folder of the handbook (<state folder>/text/, as a text of
// POST /text). The row shows in Sessions at once. The answer names the row and its revision, so the page starts the
// capture of the request with the capture action: Ask is the yes of the person for that one model call. No model call
// here.
export const RequestCreate = z.object({
  instance: z.string().min(1),
  text: z.string().max(SOURCE_LIMIT, "The request is too long.").refine((text) => !!text.trim(), "Write the change that you want."),
});

// The name of the agent in the package: the viewer, where the owner typed the request.
const AGENT = "viewer";
// The title of the row: the first line of the request.
const titleOf = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).find(Boolean)!.slice(0, 140);

export async function createRequest(body: unknown): Promise<RequestReply> {
  const request = requestOf(RequestCreate, body);
  const at = new Date().toISOString();
  const session = `request-${at.replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
  const text = request.text.trim();
  await writePackage(instancePaths(request.instance).text, { schema: 1, handbook: request.instance, session, agent: { name: AGENT }, sentAt: at, startedAt: at,
    ended: true, kind: "request", title: titleOf(text), parts: [{ text, origin: "request" }] });
  // The text folder is a source from its first file on (src/readers/inputs.ts), so it is in the inputs now.
  const input = (await readInputs(request.instance)).find((item) => item.text);
  if (!input) throw new Error("The text folder of the handbook does not read.");
  const path = resolve(input.location, `${session}.json`);
  const { revision } = await preview({ instance: request.instance, input: input.id, path });
  return { session, input: input.id, path, revision };
}
