# What a text of load, agents, or the door reaches

Scope: **g** is gcontext (each handbook), **c** one client. A `.md` file here is a text that a model or an agent reads.

| Text | What it tells | A change reaches |
| --- | --- | --- |
| `src/local/start.md` | g. The start text of a handbook made by `gcontext setup`: read the handbook, never write in it during a session and never offer to. When the user asks to save something, say it back in the chat, and the capture saves it when the session ends | The next session of each such handbook, after the new package is installed |
| `src/readers/claude-code/load/context.md` | g. The local start text | The next session of each local handbook with the hooks |
| `src/readers/claude-code/load/setup.md`, `src/cli/load-setup.md` | g. The setup line of a new handbook | The next session, or the next `init` |
| `src/cli/setup/guide.md`, `src/cli/setup/texts.md`, `src/cli/setup/brief.md` | g. The setup guide that the setup sentence points to, the step messages, and the organizing instructions | The next setup with this package, in Claude Code or Codex |
| `src/readers/claude-code/load/context-local.md`, with `context-local-auto.md` or `context-local-review.md`, and `src/cli/load-setup-local.md` | g. The start text and the setup line of a handbook with the key `rules` or `review` in settings.json: the path of its rules, who accepts a change, and that a save ask is said back in the chat for the capture (no write, no `gcontext remember`) | The next session of these handbooks only. The handbooks of the maintainer do not change |
| `README.md`, `manual/` | g. What a new user reads. `npm run e2e:public` runs each command of the README | The readers only. No handbook reads it |
| `src/readers/claude-code/load/guard.md`, `focus.md` | g. The reason in the permission prompt, the heading of the read status | The next guard prompt or status |
| `src/cli/load-block.md` | g. The block in `AGENTS.md`, or in the one file shared by `AGENTS.md` and `CLAUDE.md` | The next `init`, or the end of `setup` when one root instruction file links directly to the other |
| `clients/claude-code/prompts/index-at-start.md`, `kickoff-at-start.md` | c. The start text of a server agent, and the text while the handbook is new | The next session of each connected Claude Code agent |
| `clients/claude-code/prompts/copy-at-start.md`, `start.md` | c. The text of the handbook copy, and the prompt of Start a handbook | The next session, the next start |
| `clients/chat-copy/prompts/*.md` | c. The handbook copy text and the report prompt | The next copy of a chat-copy agent |
| `src/gateway/server/mcp-list.md`, `mcp-read.md`, `mcp-search.md`, `mcp-write.md`, `mcp-edit.md`, `mcp-move.md`, `mcp-remove.md`, `mcp-report*.md` | g. The descriptions of the tools of the door | The next MCP request of each connected agent |
| `src/gateway/server/mcp-instructions.md`, `mcp-no-project.md`, `mcp-read-off.md` | g. The instructions of the door, and the answers without a project or with Read off | The next connection of each agent |
| `src/gateway/server/oauth-error.md`, `oauth-refused.md` | g. The login pages of the public listener | The next login of a chat app |
| `src/gateway/edit/edit-prompt.md`, `change-off.md`, `change-no-agent.md` | g. The prompt that a person copies for an edit session, and the refusals of a direct change | The next copy, the next refused change |
| `skills/gcontext-seed/SKILL.md` | g. How an agent fills a new handbook | The next seed |
| `viewer/src/dashboard-fix.md` | g. The prompt that copies every context error and failed benchmark question from the Dashboard | The next Dashboard fix prompt copy |
| `viewer/server/visual-base.md`, `visual-addition.md`, `visual-catalogue.ts` | g. The Jev questions and the parts of Generate visual representation | Every handbook, at its next Generate. Saved visuals keep their parts |
