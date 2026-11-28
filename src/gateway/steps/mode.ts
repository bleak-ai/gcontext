// Which capture runs for one session: the steps capture by
// default, or the two-call capture (one extraction call and one proposal call per group, with try A), or the filter
// capture: the Jev filter of the session, then the two-call capture (steps/filter.ts).
//
// The ways it can fail, written before the code:
//  1. A request of the owner goes through Select and loses words: a request always takes the two-call path.
//  2. The steps capture runs with no Jev key and fails at the first call: with no key it takes the two-call path, and
//     the note says why. The capture result shows the note.
//  3. The off switch is ignored: "capture": "two-calls" of settings.json always gives the two-call path.
//  4. The proposal reads a different mode than the extraction used: capture-mode.json of the capture folder records the
//     mode once, and the proposal reads it. A folder with no such file is a two-call capture of before 2026-11-17.
//  5. A filter capture stops at a Jev problem: with no Jev key, or a Jev provider value that does not read, it takes the
//     two-call path with a note. A Jev call that fails later falls back in the capture (extraction/capture.ts).
//  6. The proposal of a filter capture takes another path: "filter" is a two-call capture for the proposal; only the
//     source of the extract call changes.
//  7. A shortlist capture has no readable Jev provider: it takes the two-call path with a note. A Jev failure after the
//     path starts is an error. It never changes paths in silence.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { jevState } from "../../models/jev.js";
import type { Settings } from "../state/settings.js";

export type CaptureMode = { mode: "steps" | "two-calls" | "filter" | "shortlist"; note?: string };
export const MODE_FILE = "capture-mode.json";

export function captureMode(settings: Pick<Settings, "capture">, request: boolean): CaptureMode {
  if (request) return { mode: "two-calls" };
  if (settings.capture === "two-calls") return { mode: "two-calls" };
  if (settings.capture === "filter") {
    let jev: ReturnType<typeof jevState>;
    try { jev = jevState(); } catch (error) { return { mode: "two-calls", note: `${error instanceof Error ? error.message : String(error)} So this capture used the two-call capture with no Jev filter.` }; }
    return jev.ok ? { mode: "filter" } : { mode: "two-calls", note: jev.reason };
  }
  if (settings.capture === "shortlist") {
    let jev: ReturnType<typeof jevState>;
    try { jev = jevState(); } catch (error) { return { mode: "two-calls", note: `${error instanceof Error ? error.message : String(error)} So this capture used the two-call capture with no shortlist.` }; }
    return jev.ok ? { mode: "shortlist" } : { mode: "two-calls", note: jev.reason };
  }
  const jev = jevState();
  if (!jev.ok) return { mode: "two-calls", note: jev.reason };
  return { mode: "steps" };
}

// About how many Claude calls the capture of a normal session makes, and whether Jev calls come with them. two-calls and
// filter: one extraction call, and one proposal call for its group of pieces. steps and shortlist: one Write call. More
// with a long session (over 150,000 characters, more than 12 pieces, several folders), or after an answer that does not fit.
export const callsOf = (mode: CaptureMode["mode"]): { claude: number; jev: boolean } => ({ claude: mode === "steps" || mode === "shortlist" ? 1 : 2, jev: mode !== "two-calls" });

export function savedMode(captureDir: string): CaptureMode {
  const file = join(captureDir, MODE_FILE);
  if (!existsSync(file)) return { mode: "two-calls" };
  const value = JSON.parse(readFileSync(file, "utf8")) as CaptureMode;
  if (value.mode !== "steps" && value.mode !== "two-calls" && value.mode !== "filter" && value.mode !== "shortlist") throw new Error(`${file}: the mode is not steps, two-calls, filter, or shortlist.`);
  return value;
}
