// The Expected column of the page of one test: the editor of the expected answer (by hand, the agent's answer, rewrite
// with AI) and the history of its changes. It draws nothing yet.
import type { ReactNode } from "react";
import type { Test } from "./types.ts";

export function ExpectedColumn({ test }: { test: Test }): ReactNode {
  void test;
  return null;
}
