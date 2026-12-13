# Every day

The handbook is part of your repo. A capture changes its files in the same way that an editor changes any other tracked file.

## Example

1. Work in Claude Code or Codex. End the session, or leave a local Claude Code session quiet for 30 minutes.
2. The helper reads the session. It applies the Keep and Drop lines in `handbook/rules.md`.
3. The capture writes what matters directly into the right files under `handbook/`.
4. Open **Latest handbook change** on the project page, or choose the session under **Handbook** > **Changes**. Read the lines it added and removed beside the original quote and the rule that kept it. You can reopen this page after later edits.
5. If the session has a checked problem, follow its link to see where it happened. **Review fix** opens the suggested edit. You can edit the wording, apply it, or save it as a draft in Versions. If the handbook entry itself is wrong, use **Undo this change** on the change page.

To see what is ready to commit, check the working copy. Git lists new handbook files as `??`.

```sh
git status --short --untracked-files=all -- handbook/
git diff -- handbook/
```

If you want to keep the capture, stage the files you reviewed and commit them with the code they explain. For example, if the capture changed only the cache page:

```sh
git add -- handbook/architecture/cache.md
git commit -m "Document the cache decision"
```

To take back the latest capture, run this before staging:

```sh
gcontext undo
```

For an older capture, find it in `gcontext log --all` and use the undo command on its entry.

The next session starts with the handbook start page and a numbered list of new captures. When a session updates or removes an instruction, its entry names the file and quotes the line it updated or removed. Each item links to its page in the viewer when the viewer is available.

## When a session leaves no visible change

Open the link in your next session. If nothing was added, the page shows any saved reasons for leaving things out. A problem found in that session can still have a fix to review.

Run `gcontext log` in the project and look for the session by title and time. When it changed the handbook, use the detail command on its entry to read the saved text, its source, and the rule that kept it. “Nothing added” means the capture finished without adding anything. A capture waiting for another try shows the reason and when it can retry. Use `gcontext log --all` for older entries. Add `--diff` to the detail command to see the original lines even after Undo.

If capture stopped because your agent was signed out, follow the sign-in instructions on the log entry. Its `gcontext on` command checks the login and queues the saved session again.

## Undo and later edits

Undo uses a saved copy from before and after each capture. It changes no Git state. If you edit one of the same files after the capture, Undo refuses and changes nothing. Keep the later edit and use Git if you still want to remove part of the capture.

Run `gcontext off` to pause handbook capture and loading for this project in Claude Code and Codex. Run `gcontext on` to resume them. A finished session that was waiting before the pause can then be captured. To turn automatic Problems checks on or off, open **Problems** and use **Check each session when it ends**.
