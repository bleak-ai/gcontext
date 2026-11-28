// The waiting list of the Claude Code plugin: the
// project folders where the plugin started and that no agent has, for the whole server, not for one handbook. The
// Connection tab of any handbook lists them, with Connect and Ignore (the step with list in client.json). One file
// through the tool file of the contract: <data folder>/.server/claude-code-waiting.json.
//   waiting  up to 50 entries, the newest first: the folder, the machine, the first and the last time the plugin asked.
//            An entry older than 30 days drops. The oldest goes out when a 51st comes.
//   ignored  the folders that a person ignored, up to 500, the newest first. The plugin stays quiet there.
// Connect takes an entry out: the list leaves out each folder that has an agent now. No model call.
import type { ClientTools } from "../../src/gateway/agents/clients.js";

export type Waiting = { project: string; machine: string; first: string; last: string };
type State = { schema: 1; waiting: Waiting[]; ignored: Array<{ project: string; at: string }> };

export const MAX_WAITING = 50, MAX_IGNORED = 500;
export const KEEP_DAYS = 30;
// The last time of an entry is written again only after this long, so a prompt of a waiting project does not write the
// file each time.
const TOUCH_AFTER = 60_000;

const isText = (value: unknown, max: number): value is string => typeof value === "string" && value.length > 0 && value.length <= max;
function stateOf(tools: ClientTools): State {
  const raw = tools.file("waiting").read() as Partial<State> | undefined;
  const waiting = Array.isArray(raw?.waiting) ? raw.waiting.filter((item): item is Waiting => !!item && isText(item.project, 4096) && typeof item.machine === "string"
    && isText(item.first, 40) && isText(item.last, 40)) : [];
  const ignored = Array.isArray(raw?.ignored) ? raw.ignored.filter((item) => !!item && isText(item.project, 4096) && isText(item.at, 40)) : [];
  return { schema: 1, waiting, ignored };
}
const fresh = (item: Waiting, now: number) => now - Date.parse(item.last) <= KEEP_DAYS * 24 * 3600 * 1000;

// true: a person ignored the folder.
export const ignored = (tools: ClientTools, project: string) => stateOf(tools).ignored.some((item) => item.project === project);

// The plugin asked for a folder that has no agent: the folder goes on the list, or its last time changes.
export function keepWaiting(tools: ClientTools, project: string, machine: string): void {
  const state = stateOf(tools), now = Date.now(), at = new Date(now).toISOString();
  const current = state.waiting.find((item) => item.project === project);
  if (current && current.machine === machine && now - Date.parse(current.last) < TOUCH_AFTER) return;
  const entry: Waiting = { project, machine, first: current?.first ?? at, last: at };
  const waiting = [entry, ...state.waiting.filter((item) => item.project !== project && fresh(item, now))].slice(0, MAX_WAITING);
  tools.file("waiting").write({ ...state, waiting });
}

// The list for the page: no entry older than 30 days, and no folder with an agent now (Connect). The file is written
// again only when an entry drops.
export function waitingList(tools: ClientTools): Waiting[] {
  const state = stateOf(tools), now = Date.now();
  const waiting = state.waiting.filter((item) => fresh(item, now) && !tools.projectAgent(item.project));
  if (waiting.length !== state.waiting.length) tools.file("waiting").write({ ...state, waiting });
  return waiting;
}

// true: the plugin asked from a folder with no agent at since or later, and the folder is on the list now. A read only,
// for the check "Plugin in the project folder" of the Start box (server.ts, start).
export function waitingSince(tools: ClientTools, since: string): boolean {
  const from = Date.parse(since), now = Date.now();
  return stateOf(tools).waiting.some((item) => fresh(item, now) && !(Date.parse(item.last) < from) && !tools.projectAgent(item.project));
}

// Ignore: the folder leaves the list and goes on the ignore list.
export function ignore(tools: ClientTools, project: string): void {
  const state = stateOf(tools);
  const ignoredNow = [{ project, at: new Date().toISOString() }, ...state.ignored.filter((item) => item.project !== project)].slice(0, MAX_IGNORED);
  tools.file("waiting").write({ ...state, waiting: state.waiting.filter((item) => item.project !== project), ignored: ignoredNow });
}
