import { agentName, type Host } from "./install.js";
import { shared } from "./messages.js";

export type ProblemCode = "no-record" | "sign-in" | "no-answer" | "secret" | "other";

export class CaptureProblem extends Error {
  constructor(readonly code: ProblemCode, message: string) {
    super(message);
  }
}

export function problemText(code: ProblemCode = "other", host: Host, stoppedHandbook?: string) {
  if (code === "sign-in") {
    const cause = shared("problem-sign-in", { agent: agentName(host) });
    if (!stoppedHandbook) return cause;
    const login = shared(host === "codex" ? "sign-in-codex" : "sign-in-claude");
    return [cause, login, shared("retry-after-login", { name: stoppedHandbook })].join(" ");
  }
  if (code === "no-answer") return shared("problem-no-answer", { agent: agentName(host) });
  return shared("problem-" + code);
}
