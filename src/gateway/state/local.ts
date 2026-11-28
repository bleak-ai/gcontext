// The two questions of the public local version, from the
// settings of a handbook: raw (rawSettings of paths.ts) or checked (readSettings). No import here, so a hook reads it at
// once.
type LocalKeys = { rules?: unknown; review?: unknown };
// true: a handbook of the local version. Its hooks capture each session by themselves, each Accept keeps the files before
// it (gcontext undo), and the start line says what changed. A handbook with neither key works as before: no mark, no
// background process, no change record, no start line.
export const localCapture = (settings: LocalKeys | undefined): boolean => settings?.rules !== undefined || settings?.review !== undefined;
// true: a proposal waits for Accept. With no key review: a handbook with the key rules accepts by itself, an old
// handbook waits.
export const reviews = (settings: LocalKeys | undefined): boolean => typeof settings?.review === "boolean" ? settings.review : settings?.rules === undefined;
