# Setup connect proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-connect`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-d7cArq

- Passed. NO_UV printed its exact stop text
- Passed. SETTINGS_BROKEN printed its exact stop text
- Passed. EVENTS_OFF printed its exact stop text
- Passed. AGENT_PATH printed its exact stop text
- Passed. HELPER_START printed its exact stop text

## Helper start stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

The helper did not start. macOS did not run it.

**What to do:** Open System Settings, General, Login Items & Extensions. Under "Allow in the Background", turn on "node". Then reply **retry**.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. FOLDER_BLOCKED printed its exact stop text

## Project folder stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

macOS did not let the helper open this project folder.

**What to do:** Open System Settings, Privacy & Security, Files and Folders. Find "node" and turn on "Documents Folder". Then reply **retry**.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. Retry from a read-only folder reaches Read with both background tests passed
- Passed. The job ran using just the plist environment and the stable executable
- Passed. The test change was undone and its page is gone
- Passed. The CLI log and the built viewer omit the helper's undone test change
- Passed. SIGN_IN printed its exact stop text

## Failed Claude Code test

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

Claude Code did not answer the helper's test call (no answer in 90 seconds).

**What to do:** Wait a minute. Then reply **retry**. If it stops here again, the file is `/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-vQdx0N/GCONTEXT_DATA_DIR/.local/setup-error.txt`. Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. NO_ANSWER printed its exact stop text
- Passed. The other agent's failed sign-in reaches Ready with its own action
- Passed. Setup adopts its shortcuts, plist and hook commands after losing the receipt
- Passed. The live fixture helper tests a second project while a capture is waiting for its reply
- Passed. HELPER_START printed its exact stop text
- Passed. FOLDER_BLOCKED_OTHER printed its exact stop text

## Other project folder stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

macOS did not let the helper open this project folder.

**What to do:** Check that you can create a file in `/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-yiRqru/marketing-agent/handbook`. If the project is on an external or cloud drive, open System Settings, Privacy & Security, Full Disk Access, and turn on "node". Then reply **retry**.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~

Result: passed.
Fixture workers stopped: 51413, 51569.
Fixture workers stopped: 51948, 51961, 52244, 52955, 53156, 53178, 53183.
Fixture workers stopped: 54294.
