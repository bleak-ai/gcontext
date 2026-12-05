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
| `health/src/prompts/expected-rewrite-v1.md` | g. How the agent of "Rewrite with AI" proposes a new expected answer of one test (answer, points, quote, file) from the owner's sentence. Its blanks `{{maxPoints}}` and `{{quoteChars}}` come from `health/src/test-edit.mjs` | Every project at its next Rewrite with AI. A saved proposal does not change. A change for one project goes in its handbook, not here |
