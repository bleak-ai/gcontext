import { agentName, type Host } from "./install.js";
import { shared } from "./messages.js";

export type ProblemCode = "no-record" | "sign-in" | "no-answer" | "secret" | "other";

export class CaptureProblem extends Error {
  constructor(readonly code: ProblemCode, message: string) {
    super(message);
  }
}

export function problemText(code: ProblemCode = "other", host: Host) {
  if (code === "sign-in") return shared("problem-sign-in", { agent: agentName(host) });
  if (code === "no-answer") return shared("problem-no-answer", { agent: agentName(host) });
  return shared("problem-" + code);
}
