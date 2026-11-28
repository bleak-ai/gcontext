// The block of the reader package on the Connection tab (viewer/server/connection.ts): a handbook with the reader
// package in settings.json and no agent. A tool on another machine sends each session as a session package; it does not
// register. The block shows once a package is there, with the time of the newest one. It was
// clients/package-inbox.json until 2026-11-13: a reader is not a client.
import type { ReaderBlock } from "../../gateway/agents/clients.js";

export const INBOX_BLOCK: ReaderBlock = {
  id: "package-inbox",
  name: "Package inbox",
  sentences: "A tool on another machine sends each session as a session package. It does not register.",
  by: "gcontext",
  calls: [
    { method: "PUT", address: "/packages/<name>/<session>", does: "sends a session", kind: "send" },
  ],
};
