# Related lines and groups (steps 2 and 3 of two-calls)

## Step 2: related lines

A piece is a short text that [the extraction](extraction.md) took from the session. Code embeds each piece, and takes the facts of the [fact index](../../../handbook/fact-index/index.md) that are close in meaning, plus the facts that share a rare word or a code span with it. A word picks a fact only when few facts have it: a common word such as "good" once picked most of the handbook.

## Step 3: groups

Code puts the pieces into groups: at most 12 pieces and 150,000 characters of view for one group. Pieces that share a new name (a word the handbook does not have) stay together. With `grouped` false, each piece is its own call. The order is fixed, and a later group runs on the copy that the earlier one changed.

Each group gets a view: the root guide and the guides of the folders that the shown files or the session's reads are in, in full, one line for each other folder, the headings of the files, and the related facts under their headings with their IDs.
