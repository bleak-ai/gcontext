# Setup capture proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-capture`.

Temporary home, fake agent executables, the real helper started on demand, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-fg40GB

- Passed. A daily decision that resembles the setup check stays in daily history
- Passed. Both signed-in runner formats produced a traceable change
- Passed. Restart after apply recovers the same evidence without a second change
- Passed. Named off stops capture and loading for Claude Code and Codex
- Passed. Named on resumes both agents
- Passed. Capture detail points to a comparison of the saved handbook files
- Passed. The claude log entry opens its saved line, source and reason

## gcontext log local-marketing-agent-a9dce0f16128 --capture 316f54a4-783b-47a2-a5aa-314726a5184d

~~~~text
Campaign releases require approval from a second reviewer.
14 Dec, 13:49
Added

product/decisions.md
Campaign releases require approval from a second reviewer.
From the session: "Campaign releases require approval from a second reviewer."
Saved because: A decision about the product or the system, with its reason.

Compare the saved lines with gcontext log local-marketing-agent-a9dce0f16128 --capture 316f54a4-783b-47a2-a5aa-314726a5184d --diff

Take it back: gcontext undo local-marketing-agent-a9dce0f16128 --change 2026-12-14T13-49-12-558-01
~~~~
- Passed. The codex log entry opens its saved line, source and reason
- Passed. The log and capture detail give the command to take back the older change
- Passed. Targeted Undo preserves the later disjoint file
- Passed. Comparing an undone capture still shows the file that session created
- Passed. A later edit survives refused Undo
- Passed. The next session and the log identify the instruction that was replaced

## Session start after the line was replaced

~~~~text
Handbook changes since your last session:
1. Record the release date.: updated in product/decisions-second.md: “Record the release date.”
See each capture and why: /gcontext
~~~~
- Passed. The saved comparison shows the text replaced in product/decisions-second.md
- Passed. The next session and the log identify the instruction that was removed

## Session start after the line was removed

~~~~text
Handbook changes since your last session:
1. Stop recording the release date.: removed from product/decisions-second.md: “Record the release date.”
See each capture and why: /gcontext
~~~~
- Passed. The saved comparison shows the text removed in product/decisions-second.md
- Passed. A later removal and a human edit leave the older comparison intact
- Passed. A secret in the earlier copy hides the comparison
- Passed. A missing copy reports the affected file without substituting current text
- Passed. The saved comparison works with no Git on PATH

## Saved comparison after a later edit

~~~~text
Edited product/decisions-second.md
@@ -1 +1 @@
-A later edit.
\ No newline at end of file
+Record the release date.
\ No newline at end of file
~~~~
- Passed. A comparison needs a capture ID

Result: passed.
