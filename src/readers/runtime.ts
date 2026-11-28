import type { CaptureOptions } from "./contract.js";
import { capturePackage } from "./package/capture.js";
import { captureClaudeCut, captureConversation } from "./claude-code/intake.js";
import { adapterByName } from "./index.js";

// The capture of one record through its reader: the command and the viewer reach every reader here. Each reader has its
// final-session guard before any copy of the record.
export const captureRecord = (instance: string, name: string, path: string, options: CaptureOptions) => {
  adapterByName(name);
  return name === "package/1" ? capturePackage(instance, path, options) : name === "claude-code/3" ? captureConversation(instance, path, options) : captureClaudeCut(instance, path, options);
};
