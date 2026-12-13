# Cost and privacy

gcontext runs model calls through your own signed-in Claude Code or Codex. It has no gcontext server and no gcontext account.

A typical handbook capture uses about 2 model calls. If the automatic Problems check is on, it uses about 3 more calls per session. When both run, expect about 5 calls in total. A larger capture or a retry can use more. The calls receive the session transcript and the handbook text needed for the work, including rules, folder guides, and related handbook files.

The handbook is committed with your code. A capture can write a private fact into Git. Add a Drop line to `handbook/rules.md` for secrets, personal data, or other facts that must not enter the handbook. Read handbook changes before you share or push them.

The check after each session starts without a click when the project switch is on. It reads the new session to find what it needed and which rules the agent obeyed or broke. On Problems, Check now, Retry, and Read them make model calls after one confirmation. Each names the expected calls and model. Ask an agent for a fix and the buttons that run tests also make calls and say their cost.
