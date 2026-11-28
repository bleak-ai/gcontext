import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { captureRecord } from "../../gateway/extraction/capture.js";
import { existingInstance } from "../../gateway/state/paths.js";
import type { AdapterInput } from "../../gateway/contracts/connection.js";
import type { CaptureOptions } from "../contract.js";
import { checkPackageCapture } from "../capture-selection.js";
import { packageAdapter } from "./adapter.js";

// Freeze one complete file before capture. The same bytes produce source.json and the session copy.
// All files stay as evidence. No integration can replace this private snapshot through an inbox send.
export async function capturePackage(instance: string, path: string, options: CaptureOptions) {
  const file = resolve(path);
  const bytes = await readFile(file);
  const record: AdapterInput = {
    id: basename(file, ".json"), file, assets: [],
    records: [{ origin: basename(file), value: JSON.parse(bytes.toString("utf8")) }],
  };
  await checkPackageCapture(instance, record);
  const snapshots = resolve(existingInstance(instance).root, "record-snapshots");
  await mkdir(snapshots, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(resolve(snapshots, "package-"));
  const snapshot = resolve(folder, basename(file));
  await writeFile(snapshot, bytes, { flag: "wx", mode: 0o600 });
  return captureRecord(instance, packageAdapter, snapshot, {
    ...options,
    verify: async () => {
      // The core calls verify while it holds the instance lock, before it opens a trace or calls a provider.
      await checkPackageCapture(instance, { ...record, file: snapshot });
      if (!(await readFile(file)).equals(bytes)) throw new Error("The package changed before capture. Preview the final package again.");
      await options.verify?.();
    },
  });
}
