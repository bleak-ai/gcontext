# Cost and privacy

gcontext runs model calls through your own signed-in Claude Code or Codex. It has no gcontext server and no gcontext account.

A finished session usually uses about 5 model calls: about 2 for the handbook capture and about 3 for the Problems check. The calls receive the session transcript and the handbook text needed for the work. This text includes the rules, folder guides, and related handbook files.

The handbook is committed with your code. A capture can write a private fact into Git. Add a Drop line to `handbook/rules.md` for secrets, personal data, or other facts that must not enter the handbook. Read handbook changes before you share or push them.

The check after each session starts without a click when the project switch is on. It reads the new session to find what it needed and which rules the agent obeyed or broke. On Problems, Check now, Retry, and Read them make model calls after one confirmation. Each names the expected calls and model. Ask an agent for a fix and the buttons that run tests also make calls and say their cost.
