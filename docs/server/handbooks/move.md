# Move a handbook to the server

These steps move a handbook from one machine to a server, with its captures and sessions.

1. Copy the state folder `~/.gcontext/<name>/` and the handbook folder to the server. Set the server path of the handbook in `settings.json`.
2. Copy the records of the project, `~/.claude/projects/<project key>/*.jsonl`, into `~/.gcontext/<name>/records/projects/<project key>/` on the server. The project key is the project folder with each character that is not a letter or a digit replaced by `-`. The captures from before the move stay in History, and the next capture takes only the new messages.
3. Start `gcontext serve` and `tailscale serve`.
4. On the machine of the agent: `gcontext load <name> --off`, then `gcontext connect` or the plugin ([agents/claude-code/](../../agents/claude-code/index.md)).
5. On the server, after the connect: `gcontext relocate <name> --dry`, then `gcontext relocate <name>`.

Until an agent file exists, the handbook reads with the reader of `settings.json`, so `gcontext inbox` and the viewer say that the project folder does not exist on the server. After the connect, they list the records of step 2.

A handbook with the reader `package` needs no connect. Copy its inbox to `~/.gcontext/<name>/inbox/` with the state folder, and remove `reader.location` from `settings.json`. Then run step 5.
