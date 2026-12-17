import { existsSync } from "node:fs";
import { join } from "node:path";
import { embed } from "../gateway/facts/embeddings.js";
import { diagnostics } from "./events.js";
import { agentName, authStatus, binary, hosts, type Install, receipt, verify } from "./install.js";
import { runningWorker } from "./worker-start.js";
import { json, local, type Project, registration } from "./registry.js";
import { messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
export async function localDoctor(p: Project) {
  const inst = json<Install>(receipt());
  verify(inst);
  const { respondingDoor, address } = await import("./door-address.js");
  const port = await respondingDoor(), first = Number(process.env.GCONTEXT_DOOR_PORT || 47800);
  const worker = runningWorker();
  const rows = [
    port ? say("door-address", { url: address(port) }) : say("door-unavailable", { first, last: first + 9 }),
    "Project: " + p.project,
    "Setup: " + p.phase,
    worker ? say("worker-running", { pid: worker.pid }) : say("worker-idle"),
    "Worker log: " + join(local(), "worker.log"),
  ];
  if (!existsSync(inst.node)) throw Error(say("setup-program-moved", { file: inst.node }));
  for (const host of hosts) {
    const file = inst.agents[host];
    if (!file) {
      rows.push(say("agent-absent", { agent: agentName(host) }));
      continue;
    }
    if (binary(host) !== file) throw Error(say("setup-program-moved", { file }));
    rows.push(agentName(host) + ": " + file);
    const signedIn = authStatus(host, inst);
    rows.push(say(signedIn === true ? "agent-signed-in" : signedIn === false ? "agent-signed-out" : "agent-login-unknown", { agent: agentName(host) }));
  }
  const test = embed(
    [{
      id: "check",
      file: "check",
      section: "",
      fact: "A local handbook.",
      span: "A local handbook.",
      words: [],
      status: "current",
    }],
    ["A local handbook."],
    false,
    join(registration(p.project), "doctor"),
  );
  if (!Number.isFinite(test.scores[0]?.[0])) {
    throw Error(say("local-text-comparison-failed-check-uv-and-the-model-cache"));
  }
  return [...rows, "Local text comparison passed.", ...diagnostics(p)].join("\n");
}
