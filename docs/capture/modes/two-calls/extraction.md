# Extraction (step 1 of two-calls)

- **In:** the parts of the session, the top text of `rules.md`, the Keep and Drop lines, the lines of gcontext, and the guides of the folders that the session read, with the root guide. Not the whole handbook, which would cost too many tokens.
- **Who:** Claude, 1 call. An answer that is not valid gets one correction call that names the error. A session over 200,000 characters is cut in windows of about 150,000 characters, before a user message where it can, one call each, and the answers are joined.
- **Out:** pieces and discards.
  - A **piece** is a short text with one subject: its reason is in the text, it is true at the end of the session, and it has one or more quotes of 4 to 20 exact words. It names the Keep line that fits best, or none, and one kind: `fact`, `decision`, `rule`, `open`, or `outcome`.
  - A **discard** is something that looked like memory and that a Drop line sends away, or that no line fits. It is for the person, to see what the rules dropped.

Code then checks the answer:

- Every piece has a quote, an ID that does not repeat, and a Keep line that exists (or none). Every discard names a Drop line that exists, or gives a reason. Code repairs two small wrong forms with no call (a Keep line ID in the kind, a missing `Open:`).
- **A quote that is not in the session, word for word, refuses the piece.** Spaces and capitals are free. This check always runs. It is the guard against invented facts.
- With `evidence` in `settings.json`, a piece of a Keep line must also have a quote from a kind of part, for example `user`.
- A refused piece goes to the discards with the reason "Refused by the gateway rules".

Prompt: `src/gateway/extraction/prompt.md`.
