import type { AdapterInput, SourceAdapter } from "../gateway/contracts/connection.js";
import type { captureRecord } from "../gateway/extraction/capture.js";
import type { LoadMode, LoadModeId } from "../gateway/load/contract.js";

export type CaptureOptions = Parameters<typeof captureRecord>[3];

// The title of one session: one short line that tells what the session worked on, or null when the record has none.
// It reads the raw records of the reader, not the source. It reads no file and calls no model. The gateway does not
// see it, and the source does not change: the title is data of the viewer only.
// defineAdapter folds its whitespace, trims it, and cuts it to 140 characters. An empty line gives null.
export type Title = (input: AdapterInput) => string | null;

// A reader: the source converter, its guide, and its optional title. title is optional: a reader without it gives no
// title, and the viewer shows the first line of part 0. A reader can also expose native load modes, and a guard: the
// native event and tool matcher of the hook that asks the user before a write into the handbook.
export type Adapter = SourceAdapter & {
  guide: string;
  title?: Title;
  load?: {
    modes: Partial<Record<LoadModeId, LoadMode>>; events: readonly string[];
    // The local automatic capture: its own events, and the timeouts of the events that only write a mark.
    local: { events: readonly string[]; timeouts: Record<string, number> };
    guard: { event: string; matcher: string; tools: readonly string[]; flag: string };
  };
};
