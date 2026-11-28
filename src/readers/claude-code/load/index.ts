import { treeMode } from "./tree.js";
import { statusMode } from "./status.js";
import { focusMode } from "./focus.js";
import type { LoadMode, LoadModeId } from "../../../gateway/load/contract.js";

// The file tools of Claude Code. The guard asks the user before one of them writes into the handbook. Bash stays open.
const tools = ["Write", "Edit", "MultiEdit", "NotebookEdit"] as const;

export const claudeLoad = {
  modes: { tree: treeMode, status: statusMode, focus: focusMode } satisfies Record<LoadModeId, LoadMode>,
  events: ["SessionStart", "UserPromptSubmit", "PostToolUse", "PreCompact"] as const,
  // The local automatic capture (hooks.ts): one more event, and a shorter time for the two events that only write a mark.
  local: { events: ["SessionEnd"] as const, timeouts: { SessionEnd: 10, PreCompact: 10 } as Record<string, number> },
  guard: { event: "PreToolUse", matcher: tools.join("|"), tools, flag: "--guard" },
};
