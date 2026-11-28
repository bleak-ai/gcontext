import { resolve } from "node:path";
import { existingInstance } from "../../gateway/state/paths.js";
import { readSettings } from "../../gateway/state/settings.js";

// The inbox of a package handbook: reader.location of settings.json, else <state folder>/inbox. The package address of
// gcontext serve writes here, and the reader lists from here (src/readers/inputs.ts), so both use the same folder.
// A handbook with another reader has no inbox: it throws.
export function inboxFolder(name: string): string {
  const { reader } = readSettings(name);
  if (reader.name !== "package") throw new Error(`The handbook ${name} reads its sessions with the reader ${reader.name}, not package. It has no inbox.`);
  return reader.location ?? resolve(existingInstance(name).root, "inbox");
}
