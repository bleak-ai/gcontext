import type { CaptureView, Discard, Stage, StepView } from "./loader.ts";

// The names the page shows, in sentence case. The loader names stay as they are.
export const STAGE_LABEL: Record<string, string> = { extraction: "Extraction", addition: "Proposal" };
// The short name of a stage in the rail, where the time and the copy icon take the rest of the row.
const RAIL_LABEL: Record<string, string> = { extraction: "Extraction", addition: "Proposal" };
export const railLabel = (stage: Stage) => RAIL_LABEL[stage.id] ?? stage.title;
const STEP_LABEL: Record<string, string> = { source: "The source", kept: "What was kept", addition: "The change to the handbook" };
export const stepLabel = (step: StepView) => STEP_LABEL[step.id] ?? step.name;
export const stageLabel = (stage: Stage) => STAGE_LABEL[stage.id] ?? stage.title;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The tone of a check line: ok (green), warn (amber), bad (red), or muted (a plain fact, no judgment).
export type Tone = "ok" | "warn" | "bad" | "muted";
export type Check = { tone: Tone; text: string };
// The result of a step and its check: one short line with the main count, and one line on what to look at. The step page
// does not show them: the rail row and the overview steps list do.
export type StepLines = { result: string; check: Check | null; tone: Tone };

// The result and the check of a step, from the result of the loader. A step with no result gives its out line. A
// failed step gives its error and the files present.
export function stepLines(step: StepView, capture: CaptureView): StepLines {
  if (step.status === "failed") {
    return { result: step.error ?? "The step failed", check: { tone: "muted", text: `files present: ${capture.files.join(", ") || "none"}` }, tone: "bad" };
  }
  if (step.status === "not reached") return { result: "Not reached", check: null, tone: "muted" };
  if (step.status === "running" || step.status === "waiting") return { result: liveLine(step, capture), check: null, tone: "muted" };
  const r = step.result;
  const ok = (text: string): Check => ({ tone: "ok", text });
  const warn = (text: string): Check => ({ tone: "warn", text });
  const muted = (text: string): Check => ({ tone: "muted", text });
  const lines = (result: string, check: Check | null): StepLines => ({ result, check, tone: check?.tone === "warn" ? "warn" : "ok" });
  switch (r.kind) {
    case "source": {
      const left = r.excluded.reduce((sum, group) => sum + group.origins.length, 0);
      return lines(`${r.paragraphs.length} read`, muted(left ? `${plural(left, "file", "files")} left out by the reader` : "No files left out by the reader"));
    }
    case "kept": {
      // The check: the discards and the refused pieces, then the quotes. "28 discards, 2 refused by the gateway rules. All 120 quotes found in the source."
      const quotes = r.pieces.flatMap((piece) => piece.quotes);
      const notFound = quotes.filter((quote) => quote.part === null).length;
      const discards = capture.discards?.length ?? 0;
      const refused = capture.discards?.filter((item) => item.refused).length ?? 0;
      const text = [
        (discards ? plural(discards, "discard", "discards") : "No discards") + (refused ? `, ${refused} refused by the rules` : ""),
        notFound ? `${plural(notFound, "quote", "quotes")} not found in the source`
          : quotes.length ? (quotes.length === 1 ? "The quote is found in the source" : `All ${quotes.length} quotes found in the source`) : "No quotes",
      ].join(". ") + ".";
      return lines(plural(r.pieces.length, "piece", "pieces"), notFound ? warn(text) : quotes.length ? ok(text) : muted(text));
    }
    case "addition": {
      // "8 files changed", then "29 pieces changed a file. 30 changed nothing. 4 operations did not apply."
      const changed = r.addition.pieces.filter((piece) => piece.operations.length).length;
      const none = r.addition.pieces.length - changed;
      const text = `${plural(changed, "piece", "pieces")} changed a file. ${none} changed nothing.${r.addition.errors.length ? ` ${plural(r.addition.errors.length, "operation", "operations")} did not apply.` : ""}`;
      return lines(`${r.addition.status}, ${plural(r.addition.changed.length, "file", "files")} changed`, r.addition.errors.length ? warn(text) : ok(text));
    }
    case "none":
      return { result: step.out || "No result", check: null, tone: step.outAmber ? "warn" : "muted" };
  }
}

// The words of a step of a capture that runs (plans/sessions-any-rows.md, D36): "done, 41 pieces", "running",
// "running, 3 calls so far", "running, 12 of 59 pieces", or "waiting".
export function liveLine(step: StepView, capture: CaptureView): string {
  if (step.status === "waiting") return "waiting";
  if (step.status === "running") return step.id === "addition" && step.out ? `running, ${step.out}` : step.calls.length ? `running, ${plural(step.calls.length, "call", "calls")} so far` : "running";
  if (step.status === "failed") return "failed";
  return `done, ${stepLines(step, capture).result}`;
}

// One line of the rail row and the overview steps list for a step: "59 pieces. 28 discards, 2 refused by the gateway rules. ..."
export const stepSummary = (step: StepView, capture: CaptureView): string => {
  if (step.status === "failed") return `Failed: ${step.error ?? "the step failed"}`;
  const { result, check } = stepLines(step, capture);
  return [result, check?.text].filter(Boolean).join(". ").replace(/\.\./g, ".");
};

// ---------- the rules in words ----------

// In the chrome a keep line or a ban is always its sentence, never its ID. null when the rules of the capture do not
// hold the line, or the line has no text.
export const banSentence = (capture: CaptureView, id: string): string | null => capture.lines?.ban.find((line) => line.id === id)?.text || null;

// "a decision", "an outcome", "an open point" (the type open): a word with its article. A piece with no type is "a piece".
export const withArticle = (word: string | null) => {
  const said = word === "open" ? "open point" : word ?? "piece";
  return `${/^[aeiou]/i.test(said) ? "an" : "a"} ${said}`;
};

// Why 1.2 dropped a discard: "Refused by the rules: <the rule>.", "Dropped. The rules say: <the drop line>." or
// "Dropped, no rule names it. The call says: <the reason>." The reason of a refusal in units.json starts with
// "Refused by the gateway rules" (src/gateway/extraction/capture.ts); the page says "the rules".
export function discardWhy(capture: CaptureView, item: Discard): string {
  if (item.refused) return item.reason?.replace(/^Refused by the gateway rules/, "Refused by the rules") ?? "Refused by the rules.";
  // A passage of a steps capture that Select could not decide (src/gateway/steps/select.ts): not dropped, held back.
  if (item.reason?.startsWith("Pending:")) return `${item.reason} It was not added to the handbook.`;
  if (item.reason?.startsWith("Select:")) return `Dropped. ${item.reason}.`;
  const reason = item.reason ? ` The call says: ${item.reason}` : "";
  if (!item.line) return `Dropped, no rule names it.${reason || " The call gives no reason."}`;
  const sentence = banSentence(capture, item.line);
  return sentence ? `Dropped. The rules say: ${sentence}` : `Dropped under a drop line that is not in the rules of this capture.${reason}`;
}
