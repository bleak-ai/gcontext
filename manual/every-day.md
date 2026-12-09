# Every day

The handbook is part of your repo. A capture changes its files in the same way that an editor changes any other tracked file.

## Example

1. Work in Claude Code or Codex. End the session, or leave a local Claude Code session quiet for 30 minutes.
2. The helper reads the session. It applies the Keep and Drop lines in `handbook/rules.md`.
3. The capture writes what matters directly into the right files under `handbook/`.
4. Git sees normal file changes. gcontext does not stage or commit them.

```sh
git status --short
git diff -- handbook/
```

5. Read the change. Commit it with the code that it explains.

```sh
git add handbook/
git commit -m "Document the cache decision"
```

6. If you do not want the capture, take it back before you commit it.

```sh
gcontext undo
```

The next session starts with the handbook start page and a numbered list of new captures. Each item links to its page in the viewer when the viewer is available.

## Undo and later edits

Undo uses a saved copy from before and after each capture. It changes no Git state. If you edit one of the same files after the capture, Undo refuses and changes nothing. Keep the later edit and use Git if you still want to remove part of the capture.

Run `gcontext off` to stop gcontext for this project in Claude Code and Codex. Run `gcontext on` to start it again.
