import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { capture } from "../../gateway/extraction/capture.js";
import { readRecord } from "../record.js";
import { existingInstance } from "../../gateway/state/paths.js";
import { checkSessionCapture } from "../capture-selection.js";
import type { CaptureOptions } from "../contract.js";
import { closeMarks, readClaudeCut } from "./cuts.js";
import { claudeCodeCutAdapter } from "./cut-adapter.js";
import { claudeConversationAdapter, conversationProgress, readConversation } from "./conversation.js";
import { step } from "../../gateway/timings.js";

export async function captureConversation(instance: string, path: string, options: CaptureOptions) {
  // The reader, as one step of the timings of the capture (gateway/timings.ts).
  const { live, progress, record } = await step("reader", async () => {
    const live = await readConversation(path);
    await checkSessionCapture(instance, "claude-code/3", live.record);
    const progress = await conversationProgress(instance, live.record);
    const snapshots = resolve(existingInstance(instance).root, "record-snapshots");
    await mkdir(snapshots, { recursive: true, mode: 0o700 });
    const folder = await mkdtemp(resolve(snapshots, "conversation-"));
    const file = resolve(folder, basename(live.record.file));
    await writeFile(file, live.bytes, { flag: "wx", mode: 0o600 });
    return { live, progress, record: await readRecord(file) };
  }, { reader: "claude-code/3" });
  return capture({ ...claudeConversationAdapter, toSource: () => progress.source }, record, instance, {
    ...options,
    verify: async () => {
      const current = await readConversation(path);
      if (!current.bytes.equals(live.bytes)) throw new Error("The conversation changed before capture. Open its preview again.");
      await checkSessionCapture(instance, "claude-code/3", current.record);
      if (JSON.stringify((await conversationProgress(instance, current.record)).source) !== JSON.stringify(progress.source)) {
        throw new Error("The captured messages changed. Open the preview again.");
      }
      await options.verify?.();
    },
  });
}

// The capture of one claude-code/2 session in place: the viewer reaches it through runtime.ts. path: <transcript>#<key>,
// or a transcript that holds one session. A session closed by hand ends at its close mark, in the transcript and in
// the copy.
export async function captureClaudeCut(instance: string, path: string, options: CaptureOptions) {
  const { live, record } = await step("reader", async () => {
    const live = await readClaudeCut(path, undefined, await closeMarks(instance));
    // Refuse an open, captured, or changed session before any copy: tool results can hold secrets that the agent read.
    await checkSessionCapture(instance, "claude-code/2", live.record);
    const snapshots = resolve(existingInstance(instance).root, "record-snapshots");
    await mkdir(snapshots, { recursive: true, mode: 0o700 });
    const folder = await mkdtemp(resolve(snapshots, "claude-"));
    // Only the bytes of the session. The capture copies them to session/, and the check compares them there.
    const file = resolve(folder, basename(live.file));
    await writeFile(file, live.bytes, { flag: "wx", mode: 0o600 });
    return { live, record: await readRecord(file) };
  }, { reader: "claude-code/2" });
  // The core calls verify under the instance lock, before it opens a trace or calls a provider.
  return capture(claudeCodeCutAdapter, record, instance, {
    ...options,
    verify: async () => {
      await checkSessionCapture(instance, "claude-code/2", record);
      if (!(await readClaudeCut(live.path, undefined, await closeMarks(instance))).bytes.equals(live.bytes)) throw new Error("The session changed before capture. Preview the final session again.");
      await options.verify?.();
    },
  });
}
