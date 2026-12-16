# The parts of the session page

The page of one session has these parts:

- **Preanalyse** shows the description in full, then one line each for Research, Changes, and Topic. A click opens the rest.
- **The header** says which agent sent the session, with a link to its card. Source details has the file on the server and the messages of this part. A conversation of more captures shows "part 2 of 3".
- In **Source**, the pencil opens the current session source for editing. If the lookup fails, Source shows the error and **Try again**.
- **The proposal** is the largest pane: the list of the changed files with the added and removed lines, then the text, in Read or Diff. The AI notes are behind **Change summary**. Hover a change, and its quotes in the source light up. Hover a quote, and its change lights up.
- The Diff tab is a raw git diff, with the sign glued to the text, the form that people who read diffs expect. The change view of the Handbook page puts a space between the sign and the line text.
- **Marks.** One button on each file and each change opens the bar Good, Bad, Why at the cursor. A text selection inside one change does the same. Why shows its prompt in an editable field. An edit counts for that call only. What the marks and Accept do is in [capture/review/](../../../capture/review/index.md).
- **A rule change** opens under the answer of Why on an open proposal: what should change, the proposed rule, Save rule and rerun this capture. A rerun shows the rule that changed and Compare with previous.
- **Model calls** shows the prompt passed to the runner, separately saved system text, and the raw answer where available. For a CLI call it shows the command and recorded working folder on the machine that ran gcontext, plus the tools that were available or used when the record has them. API calls have no CLI working folder. Older records may contain only prompt parts or omit execution details. Open trace shows when the server has a trace address ([capture/models/](../../../capture/models/index.md)).
