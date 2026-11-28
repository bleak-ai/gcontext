# gcontext relocate, after a move

The Preanalyses, the discard and delete marks, and the source edits of the sessions are kept under an input ID: a hash of the reader, its location, and its layout. After a move the location is new, so the input ID is new, and the old data does not show. `gcontext relocate <name>` moves it to the current input ID:

- the Preanalyses, `maps/v2/<old ID>/` to `maps/v2/<new ID>/`, with the new session path in each saved file;
- the marks of the old ID in `capture-inputs.json`;
- each source edit whose session is in the session folder now, by its session ID, when its entries still fit the session.

It moves only when exactly one old ID has saved Preanalyses or marks, and the current ID has none. Else it changes nothing and says why. A second run says "Nothing to move". `--dry` prints what would move and changes nothing. No model call. Captures and History carry over by themselves.

```text
The reader of myproject reads /home/me/.gcontext/myproject/inbox (package/1). Its input ID is d8b2b01a8179cad3.
The old input ID with saved data: 00266cd4f1ae2d62.
Would move to d8b2b01a8179cad3:
  Preanalyses: 174 sessions (maps/v2/00266cd4f1ae2d62/ to maps/v2/d8b2b01a8179cad3/)
  Discard marks: 0. Delete marks: 0.
  Source edits: 0
Nothing changed (--dry).
```
