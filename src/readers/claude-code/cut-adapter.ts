import type { AdapterInput } from "../../gateway/contracts/connection.js";
import { Source } from "../../gateway/contracts/source.js";
import { defineAdapter } from "../define.js";
import { messagesSource } from "./adapter.js";
import { keyOf, spans, timeOf } from "./cuts.js";
import { titleOf } from "./title.js";
import { promptFile } from "../../gateway/prompt.js";
import { handbookReads } from "./reads.js";

// The description of a session for the model, in the extraction and in the Preanalyse (about.md).
const ABOUT = promptFile(new URL("./about.md", import.meta.url))();

// claude-code/2: one session of a transcript, cut at quiet gaps (cuts.ts). The source rules and exclusions are the
// rules of adapter.ts (messagesSource). The ID adds the time of the first timed line, so each session of a file has its own.
// A record with a gap of more than 30 minutes holds more than one session and is refused. Pure: no file, no model.
function toSource(input: AdapterInput): Source {
  const found = spans(input.records, record => timeOf(record.value));
  if (!found.length) throw new Error("The session has no valid time.");
  if (found.length > 1) throw new Error("This record holds more than one session: it has a quiet gap of more than 30 minutes. Select one session of the transcript.");
  const source = messagesSource(input);
  return Source.parse({ ...source, id: `${source.id}-${keyOf(found[0]!.first)}` });
}

export const claudeCodeCutAdapter = defineAdapter({
  name: "claude-code/2",
  about: ABOUT,
  toSource,
  handbookReads,
}, { guide: "src/readers/claude-code/", title: titleOf });
