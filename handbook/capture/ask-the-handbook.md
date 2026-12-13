# Ask the handbook

The page Handbook of the viewer has the button **Change**. It opens a dialog with one text. Write the change you want, for example "Remove the line about the weekly laptop restart", and click **Propose changes** to start a proposal for review in Sessions.

1. **The request.** Ask keeps your words as a session in the text folder of the handbook, `<state folder>/text/<session>.json`, with `"kind": "request"`. The row in Sessions has the mark **Request**, and its capture starts at once.
2. **No Preanalyse and no extraction.** Your words are the one contribution. Your Keep and Drop lines do not apply: you decide.
3. **The related lines (code).** Code finds the facts that are close to the request, by meaning or by a word that few facts share. With none, the request ends with **Nothing to change** and no model call runs.
4. **The proposal (1 call).** Claude reads the request, the view of the handbook, and your Writing rules. The prompt tells it to do the change, and to change only what the request names. The operations are the same as in a capture, also `remove_file` with the line that links to the file.

The result is a normal proposal: the same review, marks, Accept, and Reject. A request always takes this path, also in a handbook with a Jev mode. A file that changed since the last build gets its build first, as in a capture.

Why a separate path: the owner asked for a change, and a keep rule must not drop it. Code: `request.json` in the capture folder, `src/gateway/proposal/addition-request.md`. Proof: `e2e:ask`.
