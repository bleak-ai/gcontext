# Cost and privacy

gcontext runs model calls through your own signed-in Claude Code or Codex. It has no gcontext server and no gcontext account.

A finished session usually uses about 2 model calls. The calls receive the session transcript and the handbook text needed for the capture. This text includes the rules, folder guides, and related handbook files.

The handbook is committed with your code. A capture can write a private fact into Git. Add a Drop line to `handbook/rules.md` for secrets, personal data, or other facts that must not enter the handbook. Read handbook changes before you share or push them.

The check after each session also makes model calls: it reads the new session to find what it needed and which rules the agent obeyed or broke. On the project screen, three buttons make model calls, and each one says its cost beside it: Check again, Ask an agent for a fix, and the buttons that run tests.
