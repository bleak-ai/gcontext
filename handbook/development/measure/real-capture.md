# Run one real capture on a copy

To test a live behavior with no change to a live handbook (needs a yes for the calls of the capture):

1. Copy the handbook folder and the state folder to a scratch folder. Use a new `GCONTEXT_DATA_DIR`. Change the handbook path in the copied `settings.json`.
2. To read frozen session records, set `HOME` to a folder with a `.claude/projects/<project folder>` link to the copied records.
3. Set `GCONTEXT_CLAUDE_HOME` to your real home, so that `claude -p` keeps its login. Set `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR` to the real folders. Give the Jev key in the environment when the mode needs it.
4. Check with `gcontext inbox <name>` and `gcontext doctor` first. They make no call.
5. Run `gcontext capture`, then look at the proposal in the viewer with the same environment: `npx tsx src/cli/gcontext.ts viewer --port <n>`.

A live viewer of another server does not show the copy. Start one with the environment of steps 1 to 3.

## Prove a change of the start text or a capture prompt

No test covers such a text, so the proof is a real run. It needs a yes for the calls.

- Use a temporary project and a temporary data folder, so no real handbook is touched.
- Put the test hook only in `.claude/settings.json` of the temporary project.
- Run an Opus session over several turns. After each turn, check that the handbook files did not change.
- Then run one real capture. The shortlist mode stops a session that started with `claude -p` as an automated run, so capture a renamed copy of the transcript.
