import { claudeCodeCutAdapter } from "./claude-code/cut-adapter.js";
import { claudeConversationAdapter } from "./claude-code/conversation.js";
import { readerName } from "../gateway/state/settings.js";
import type { Adapter } from "./contract.js";
import { packageAdapter } from "./package/adapter.js";

// The reader list: the readers by name. The commands and the viewer pick a reader here. No reader is guessed from the
// shape of a record. A new reader is one folder in src/readers/ and one line here.
export const adapters: Record<string, Adapter> = {
  "claude-code/2": claudeCodeCutAdapter,
  "claude-code/3": claudeConversationAdapter,
  "package/1": packageAdapter,
};

export function adapterByName(name: string): Adapter {
  const adapter = Object.hasOwn(adapters, name) ? adapters[name] : undefined;
  if (!adapter) throw new Error(`Unknown reader "${readerName(name)}". The readers: ${Object.keys(adapters).map(readerName).join(", ")}.`);
  return adapter;
}
