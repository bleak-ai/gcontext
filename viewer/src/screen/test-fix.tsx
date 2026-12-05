// The action card under the main card of the page of one test: the decision, then the fix of the context (copy a
// prompt, propose changes), the draft it saves and the run on it. It draws nothing yet.
import type { ReactNode } from "react";
import type { Test } from "./types.ts";

export function ActionCard({ test }: { test: Test }): ReactNode {
  void test;
  return null;
}
