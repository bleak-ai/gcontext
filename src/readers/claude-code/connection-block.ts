// The block of the reader claude-code on the Connection tab (viewer/server/connection.ts): a handbook of gcontext init
// with the reader claude-code in settings.json and no agent file. Claude Code runs on this machine, so there is no call;
// the block shows the time of the newest record. It was clients/claude-code-local.json until 2026-11-13: a reader is not
// a client.
import type { ReaderBlock } from "../../gateway/agents/clients.js";

export const LOCAL_BLOCK: ReaderBlock = {
  id: "claude-code-local",
  name: "Claude Code, local folder",
  sentences: "Claude Code reads the handbook folder on this machine. gcontext reads the session records of Claude Code on the same machine.",
  by: "gcontext",
  calls: [],
};
