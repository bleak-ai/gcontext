// Native hook and CLI proof. Failure cases are in docs/agents/claude-code/local/index.md.
import "./on-path.js";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-load-status-")));
const project = join(run, "project");
const handbook = join(run, "handbook");
const data = join(run, "data");
const name = "status-proof";
const state = join(data, name);
const config = join(state, "load", "config.json");
const session = "status-native-proof";
const checks: string[] = [];
const snapshots: Array<{ label: string; text: string }> = [];
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_DATA_DIR: data };
for (const path of [project, handbook, state, join(project, ".claude")]) mkdirSync(path, { recursive: true });
const priorStatus = { type: "command", command: "printf old-status" };
writeFileSync(join(project, ".claude", "settings.local.json"), JSON.stringify({ statusLine: priorStatus }));
writeFileSync(join(state, "settings.json"), JSON.stringify({
  handbook,
  reader: { name: "claude-code", project },
  since: "2026-01-01T00:00:00Z",
}));
writeFileSync(join(state, "rules.md"), "# Rules of the handbook status-proof\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: Project decisions.\n");

const writeHandbook = (path: string, lines: string[]) => {
  const file = join(handbook, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.join("\n"));
};
writeHandbook("index.md", Array.from({ length: 100 }, (_, line) => `Index line ${line + 1}.`));
writeHandbook("architecture/index.md", ["# Architecture", "Read guide.md for the system."]);
writeHandbook("architecture/guide.md", ["# Guide", "First fact.", "Second fact.", "Third fact."]);
writeHandbook("architecture/details.md", Array.from({ length: 10 }, (_, line) => `Detail ${line + 1}.`));
writeHandbook("plans/index.md", ["# Plans", "Future work."]);
writeHandbook("unsafe\u001b[31m\nname.md", ["# Safe display"]);

function check(label: string, result: unknown): void {
  if (!result) throw new Error(label);
  checks.push(label);
}

function command(path: string, args: string[], input?: object): string {
  const result = spawnSync(process.execPath, [join(repo, path), ...args], {
    cwd: project,
    env,
    input: input ? JSON.stringify(input) : undefined,
    encoding: "utf8",
    timeout: 20_000,
  });
  if (result.status !== 0 || result.error) {
    throw new Error(`${path}: ${result.error ?? result.stderr ?? result.status}`);
  }
  return result.stdout.trimEnd();
}

const cli = (...args: string[]) => command("bin/gcontext.js", ["load", name, ...args]);
const hook = (kind: string, fields: object = {}) => command("bin/gcontext-load.js", ["--config", config], {
  hook_event_name: kind, session_id: session, cwd: project, ...fields,
});
const status = (columns = 80, sessionId = session) => command("bin/gcontext-load.js", ["--config", config, "--status"], {
  session_id: sessionId, cwd: project, terminal_width: columns,
});
const read = (path: string, start = 1, count?: number) => {
  const filePath = join(handbook, path);
  const lines = readFileSync(filePath, "utf8").split("\n");
  const selected = lines.slice(start - 1, count === undefined ? undefined : start - 1 + count);
  return hook("PostToolUse", {
    tool_name: "Read",
    tool_input: { file_path: filePath, offset: start, ...(count === undefined ? {} : { limit: count }) },
    tool_response: { type: "text", file: { filePath, content: selected.join("\n"), startLine: start, numLines: selected.length, totalLines: lines.length } },
  });
};

let failure: string | undefined;
try {
  cli("--mode", "status");
  const installed = JSON.parse(readFileSync(join(project, ".claude", "settings.local.json"), "utf8"));
  check("The CLI installs the native status command", installed.statusLine?.command === `gcontext hook status ${name}`);
  const startup = hook("SessionStart", { source: "startup" });
  check("Startup sends only the bounded root index", startup.includes("Index line 80.") && !startup.includes("Index line 81.") && !startup.includes("First fact."));
  let rendered = status();
  snapshots.push({ label: "Startup", text: rendered });
  check("The status shows the bounded index as partial", rendered.includes("[partial] index.md"));
  check("The tree includes unread folders when room remains", rendered.includes("plans/") && rendered.includes("[unread] index.md"));
  check("File names cannot add controls or extra rows", !rendered.includes("\u001b") && rendered.includes("unsafe?[31m?name.md"));

  hook("PostToolUse", {
    tool_name: "Read",
    tool_input: { file_path: join(handbook, "architecture/index.md") },
    tool_response: { is_error: true, type: "text", file: {
      filePath: join(handbook, "architecture/index.md"), content: "# Architecture\nRead guide.md for the system.",
      startLine: 1, numLines: 2, totalLines: 2,
    } },
  });
  check("A failed Read cannot create successful read evidence", !status().includes("[read] index.md"));

  const readOutput = read("architecture/guide.md");
  rendered = status();
  check("A successful native Read updates the file state", rendered.includes("[read] guide.md"));
  check("A read does not send a repeated notification", readOutput === "" || readOutput === "{}");
  read("architecture/details.md", 1, 3);
  rendered = status();
  check("A native line range stays partial", rendered.includes("[partial] details.md"));
  read("architecture/details.md", 4, 7);
  check("Ranges of the same file version can cover the file", status().includes("[read] details.md"));
  writeHandbook("architecture/details.md", Array.from({ length: 10 }, (_, line) => `New detail ${line + 1}.`));
  read("architecture/details.md", 5, 6);
  check("Ranges from different file versions do not imply a full read", status().includes("[partial] details.md"));
  const promptOutput = hook("UserPromptSubmit", { prompt: "Continue the task." });
  check("A prompt does not send the index again", !promptOutput.includes("Index line 1."));

  hook("PreCompact", { trigger: "manual" });
  rendered = status();
  snapshots.push({ label: "After compaction", text: rendered });
  check("Compaction marks prior reads as earlier", rendered.includes("[earlier] guide.md") && !rendered.includes("[read] guide.md"));
  writeHandbook("index.md", ["# Handbook", "Read the folder guides."]);
  hook("SessionStart", { source: "compact" });
  check("A fresh index after compaction has current evidence", status().includes("[sent] index.md"));
  read("index.md");
  check("A Read of previously sent text keeps its distinct evidence", status().includes("[read] index.md"));

  for (let file = 0; file < 30; file++) writeHandbook(`extra/file-${String(file).padStart(2, "0")}.md`, ["# Extra"]);
  rendered = status(44);
  snapshots.push({ label: "Bounded tree", text: rendered });
  // The prior project status command prints its own line above the reads. The limits apply to the read lines.
  const readLines = (text: string) => text.split("\n").slice(1);
  check("The prior project status command shows above the reads", rendered.startsWith("old-status\n"));
  check("A large tree has a row limit and a visible omission count", readLines(rendered).length <= 12 && /\.\.\. \d+ more rows/.test(rendered));
  check("The terminal width bounds each status row", readLines(rendered).every((line) => line.length <= 44));
  check("Very narrow output stays within its width", readLines(status(2)).every((line) => line.length <= 2));
  check("A different session does not inherit successful reads", !status(80, "another-session").includes("[read]"));
  cli("--off");
  const restored = JSON.parse(readFileSync(join(project, ".claude", "settings.local.json"), "utf8"));
  check("Disabling status restores the prior status command", JSON.stringify(restored.statusLine) === JSON.stringify(priorStatus));
} catch (error) {
  failure = String(error);
  process.exitCode = 1;
} finally {
  const artifact = [
    "# Handbook status proof", "",
    "Repeat: `node --import tsx tests/e2e/load-status.ts`.", "",
    "This proof runs the CLI and native hook command with fixed event input.",
    "It uses a temporary project and data folder. It makes no model calls.",
    "Live Claude Code rendering is not tested. Browser checks are not run.", "",
    ...checks.map((label) => `- PASS: ${label}.`),
    ...(failure ? ["", `FAIL: ${failure}`] : []), "",
    ...snapshots.flatMap(({ label, text }) => [`## ${label}`, "", "```text", text, "```", ""]),
    `Run files: ${run}`, "",
  ].join("\n");
  mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
  writeFileSync(join(repo, "tests/e2e/artifacts/load-status.md"), artifact);
  console.log(artifact);
}
