// The state of a handbook of Start a handbook: it was made with
// no rules (start "empty" of settings.json), its agent saves the rules, connects the project, and its kickoff session
// gives the first content. Read only, no model call.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { directChanges } from "../edit/changes.js";
import { GCONTEXT_IDS } from "../extraction/gcontext-rules.js";
import { PieceType } from "../contracts/unit.js";
import { hasRules, instancePaths } from "./paths.js";
import { readSettings } from "./settings.js";

// The IDs that a line of rules.md must not use: the lines of gcontext, which the parser refuses, and the words that
// handbook/handbook/start/index.md asks an agent to avoid: the kinds of a piece, and plan.
export const RESERVED_IDS: readonly string[] = [...GCONTEXT_IDS, ...PieceType.options, "plan"];

// true: the handbook was made by Start a handbook.
export function madeEmpty(name: string): boolean {
  try { return readSettings(name).start === "empty"; } catch { return false; }
}

// true: a capture of the handbook was accepted: addition/status.json of a capture folder,
// <traces>/<session>/<capture-* or rerun-*>/, says accepted.
export function acceptedCapture(name: string): boolean {
  const traces = instancePaths(name).traces;
  if (!existsSync(traces)) return false;
  for (const session of readdirSync(traces, { withFileTypes: true })) {
    if (!session.isDirectory()) continue;
    let folders: string[];
    try { folders = readdirSync(resolve(traces, session.name)).filter((folder) => /^(capture|rerun)-/.test(folder)); } catch { continue; }
    for (const folder of folders) {
      try { if ((JSON.parse(readFileSync(resolve(traces, session.name, folder, "addition", "status.json"), "utf8")) as { status?: unknown }).status === "accepted") return true; }
      catch { /* no proposal */ }
    }
  }
  return false;
}

// true: the handbook has its first content: an accepted capture, or a direct change of an agent with Change files on
// to a handbook file that is not undone; a rules save is no content (the kickoff asks the person which way, 2026-11-18
// note of the start decision).
export function firstContent(name: string): boolean {
  if (acceptedCapture(name)) return true;
  try { return directChanges(name).some((change) => change.kind !== "rules" && !change.undone); } catch { return false; }
}

// The rules text for the kickoff text at the start of a session: only while the handbook was made by Start a handbook,
// has rules, and has no first content. Else undefined, and the agent gets the normal start text.
export function kickoffRules(name: string): string | undefined {
  if (!madeEmpty(name) || !hasRules(name) || firstContent(name)) return undefined;
  try { return readFileSync(instancePaths(name).rules, "utf8").replace(/\s+$/, ""); } catch { return undefined; }
}
