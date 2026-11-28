# The proposal call (step 4 of two-calls)

Claude turns each [group of pieces](groups.md) into operations on the handbook.

- **In:** the pieces of the group, the view, and the Writing rules.
- **Who:** Claude, 1 call. It can ask for the full text of files it needs, and then it runs once more. A check of each sentence of each piece, with a second call for the lost ones, is in the code and off by default.
- **Out:** operations: `update` (change a line, with empty text to remove a line that has no fact, such as a line of a guide), `supersede` (remove a line that is now false), `add` (a line, after a fact, a text, or at the end of a section), `new_file`, and `remove_file` (a whole file, also a guide other than the root one).

Code applies the operations to a copy of the handbook and updates the fact entries there. An operation that cannot apply (a span that is not there once, a protected line, an excluded path) is refused with its reason. The others still apply.

Prompts: `src/gateway/proposal/addition-*.md`.
