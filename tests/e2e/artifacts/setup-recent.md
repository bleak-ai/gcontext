# Setup recent proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-recent`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-2fGJXZ/TMPDIR/gcontext-proof-0I9ckl

- Passed. Visible and private results share the exact sentence and footer
- Passed. Resume retains the receipt without repeating the visible message
- Passed. Two simultaneous starts show or reserve the released Codex receipt just once
- Passed. The production component renders the stored quote and Undo
- Passed. Undo from the viewer restores the page
- Passed. The event connection keeps the page available until it closes
- Passed. Log lookup gives the verified source sentence

Result: passed.
