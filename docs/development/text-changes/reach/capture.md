# What a text of a capture reaches

Scope: **g** is gcontext (each handbook), **c** one client. A `.md` file here is a text that a model or an agent reads.

| Text | What it tells | A change reaches |
| --- | --- | --- |
| `src/gateway/extraction/prompt.md`, `context.md`, `correction.md` | g. How the model takes pieces from a session, how earlier messages explain new ones, the second try after a bad answer | Every capture with an extraction call (two-calls, filter). A request of the owner has none |
| `src/gateway/extraction/gcontext-rules.md` | g. [The lines of gcontext](../gcontext-lines.md) | Every capture that extracts, not a request of the owner. In the shortlist mode only from Compare on |
| `src/gateway/proposal/addition-*.md`, `src/gateway/facts/addition-intro.md` | g. How the model writes the changes to the files | Every proposal of two-calls and filter. `addition-request.md` and `addition-ask*.md` are the request prompts |
| `src/gateway/steps/select.md`, `select-deferred.md` | g. Keep, drop, or defer each passage | Every `steps` capture |
| `src/gateway/steps/compare-overall.md`, `compare-file.md`, `place-file.md`, `place-new.md`, `write.md` | g. What changes in the handbook, where it goes, and the text | Every `steps` **and** `shortlist` capture. They are shared |
| `src/gateway/shortlist/lasting-question.md`, `folder-question.md` | g. Question A (is it lasting) and question B (which folder) | Every `shortlist` capture with `## Folders` |
| `src/gateway/shortlist/jev-question.md`, `second-question.md`, `agent-context.md` | g. The first question without `## Folders`, the second pass, and the context of agent text | Every `shortlist` capture |
| `src/gateway/steps/filter.md`, `filter-about.md` | g. Keep, drop, or defer blocks of the session, and the note to the extraction call | Every `filter` capture |
| `src/gateway/preanalyse/prompt.md`, `context.md` | g. What happened in a session | Every Preanalyse |
| `src/models/json-schema.md`, `json-retry.md` | g. The answer format and the second try | Every Claude call with JSON |
| `src/readers/claude-code/conversation-about.md`, `src/readers/package/about.md` | g. What a session of that reader is | Every capture and Preanalyse with that reader. `src/readers/claude-code/about.md` is only for retries of old captures |
| `src/gateway/review/explain.md`, `propose.md`, `explain-fixed.md`, `propose-fixed.md` | g. Ask why and the rule proposal. The `-fixed` files hold the answer format | Every handbook. An edit in the viewer changes that one call, not the file |
| `src/gateway/facts/build.md`, `build-lines.md` | g. How Claude makes the fact index | Only handbooks with `"factIndex": "claude"`. The default index is by code |
