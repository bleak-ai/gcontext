# What each text reaches

Scope: **g** is gcontext, **h** one handbook, **t** a template, **c** one client. A `.md` file of these tables is a prompt or text that a model or an agent reads.

In this folder:

- [capture.md](capture.md): the prompts of the modes, Preanalyse, Ask why, the readers, and the fact index
- [load.md](load.md): what an agent reads: start texts, the door, chat prompts, the seed skill, visuals
- [templates.md](templates.md): starter files, the rules, the guides, and the settings of one handbook

## The prompts of context-health

| Text | What it tells | A change reaches |
| --- | --- | --- |
| `health/src/prompts/recurring-intents-v1.md` | g. How the model groups the moments of the sessions into the recurring intents of a project | Every project at its next analysis with calls: the cache key changes, so the step runs again once. A change for one project goes in its handbook, not here |
| `health/src/prompts/rule-check-v5.md` | g. How the model judges each loaded rule of a session as obeyed or broken, with the evidence, the reason, a short title, and a sharper rule | Every project at its next rule check with calls, for a session with no saved answer. A saved answer stays while `RULE_PROMPT_VERSION` is the same, so a change of the verdicts needs a new version (and checks each session again once). A change for one project goes in its rules, not here |
| `health/src/prompts/told-tells-v1.md`, with its input frame `told-tells-input-v1.md` | g. The told check: for each later message of the user in a session, should the project notes have told the agent this before the user said it (yes or no, when unsure no), with the fact and search words | Every project at its next told check with calls (Check again): the saved answer of a session stays while `TELLS_VERSION` and the messages are the same. A change of the question needs a new version. A change for one project goes in its rules, not here |
| `health/src/prompts/told-notes-v1.md`, with its input frame `told-notes-input-v1.md` | g. The told check: for each told fact, does a candidate line of its own list say the same, something different, or nothing, with the path, line and quote | Every project at its next told check with calls, for a session whose facts or candidate lines changed (`NOTES_VERSION`). A change for one project goes in its rules, not here |
| `health/src/prompts/problem-rewrite-v1.md` (parts `system` and `input`) | g. "Ask the AI to rewrite it" of a problem of the Problems view: the AI writes the one new line that the user asks for, in the same file and place as the change of code, from the need, the proof, the line of the notes and the user's words | Every project, the next time its owner asks the AI on a problem. A saved rewrite (`problem-fixes/<key>.json`) does not change. A change for one project goes in its rules, not here |
| `health/src/prompts/expected-rewrite-v1.md` | g. How the agent of "Rewrite with AI" proposes a new expected answer of one test (answer, points, quote, file) from the owner's sentence. Its blanks `{{maxPoints}}` and `{{quoteChars}}` come from `health/src/test-edit.mjs` | Every project at its next Rewrite with AI. A saved proposal does not change. A change for one project goes in its handbook, not here |
| `health/src/prompts/test-fix-v1.md` | g. How the agent of Propose changes (a test of the project screen) edits a temporary copy of the saved context files so that the expected answer of one test is true and easy to find | Every project at its next Propose changes. Nothing is cached: each run reads it. A change for one project goes in its rules or its files, not here |
| `health/src/prompts/test-fix-copy-v1.md` | g. The frame of "Copy a prompt" of a test: the same facts as Propose changes, in plain text for the owner's own agent, with `{{...}}` blanks | Every project, the next time the owner copies a prompt. No model reads it in gcontext. It must name no price |
| [`map-find-v1.md`](../../../../health/src/prompts/map-find-v1.md) | g. Finds a file and quote | Every project at its next run of this method. Recorded calls keep their original text. |
| [`map-judge-v1.md`](../../../../health/src/prompts/map-judge-v1.md) | g. Checks an open answer or a file finding | Every project at its next run of this method. Recorded calls keep their original text. |
| [`test-answer-v2.md`](../../../../health/src/prompts/test-answer-v2.md) | g. Answers a saved project question | Every project at its next run of this method. Recorded calls keep their original text. |
| [`test-points-v2.md`](../../../../health/src/prompts/test-points-v2.md) | g. Checks answer points against seen and available passages | Every project at its next run of this method. Recorded calls keep their original text. |
| [Generator](../../../../health/src/prompts/test-generator-v3.md) | g. Drafts questions with a passage for each point | Every project at its next new batch. |
| [Repair](../../../../health/src/prompts/test-generator-repair-v3.md) | g. Repairs coverage and bad sources | Every project when its new batch needs repair. |
| [Information fix](../../../../health/src/prompts/test-fix-v2.md) | g. Fixes a verified content, navigation or duplicate problem in a saved copy | Every project at its next information-test fix. |
| [Copy an information fix](../../../../health/src/prompts/test-fix-copy-v2.md) | g. Gives the owner the same evidence and decision | Every project when its owner copies the prompt. |
