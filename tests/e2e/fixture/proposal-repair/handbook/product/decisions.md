# Product decisions

## The agent starts or continues a task with /gtask, not a manual attach

The user does not copy session IDs by hand. One command in the session is enough to say what the task is.

## The agent writes the updates, at important points

The agent has the full context of the work, so its update is the most accurate. It writes when it does an action or when the user asks, not on each step. Too many updates hide the important ones.

There is no hook-based live activity feed for now. The agent decides when to update.

## gtasks does not own the steps of a task

The plan and its steps already live in the agent session, the repository, or a tool such as Linear. A second copy in gtasks becomes out of date. gtasks only records what is being done.

## Updates are structured data, drawn by the UI

Plain text from agents is long and hard to scan. A page drawn by the UI from fixed fields, phases, and checklists is clear, and every task looks the same.

## One user, one machine

The tool is for the author only. This keeps it simple: no accounts and no server to host.

## Minimal text and UI
The user wants minimal text and a minimal UI, so summaries stay short.
## Subagents for gtasks work use Opus 5.5, not Codex
The user's global codex-first rule overrides a prompt that does not say otherwise. So a subagent prompt must state explicitly that Codex must not be used.
