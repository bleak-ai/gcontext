# The example with two-calls

The session and the handbook of Lumen are in [index.md](index.md).

1. The reader gives four parts: p0 user, p1 agent, p2 user, p3 agent (a tool call part says only the tool name).
2. Code gives Claude the parts, the purpose, the Keep and Drop lines, the three lines of gcontext, and the guides of the folders that this session read. Claude answers with two pieces and one discard:
   - piece `csv-only-export`: "Lumen exports notes as CSV only. The PDF export was removed because it broke on long tables, and no user has asked for it since." Quotes: `Only as CSV`, `keep it that way`. Line: `product-decision`.
   - discard: the test count, with the Drop line `task-steps`.
3. Code checks that each quote is in the session, word for word (spaces and capitals are free). A piece with a quote that is not there is refused and goes to the discards.
4. Code makes a vector for the piece and finds the close lines: one in `product/export.md`, "Lumen exports notes as CSV and PDF."
5. Claude gets the piece, the guides, the file with the fact `f12` marked, and the Writing rules. It answers one operation: `update f12` with "Lumen exports notes as CSV only. The PDF export was removed because it broke on long tables."
6. Code applies it to a copy of the handbook and updates the fact entry there. The real file did not change yet.
7. You see `product/export.md` with one changed line, and Accept it. The copy becomes the file.
