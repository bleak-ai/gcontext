# Known gaps of the shortlist

- **Table rows and long user messages can be refused.** The quote check of the [extraction of `two-calls`](../two-calls/extraction.md) also runs on the passages that Jev kept. The text of a table row passage is its header and the row joined, with no separator row, so it is not one run of the session. A user message that the record splits in several parts is joined too. Such a passage can go to the discards as "Refused by the gateway rules: the quote ... is not in the session". Checked on the two functions with a small script, not in a capture.
- Question A separates less well than the old one-folder question did. Question B "none" does most of the work.
- An agent list line about a lasting setup step can score under 0.7 and get lost (the nvm line of the trial).
- A folder line of a subfolder does not reach a passage when pass 2 chooses its parent folder.
- Write cannot move a line, and a folder made by a capture gets no `index.md`.
- Some small items get a file of their own with one line.
