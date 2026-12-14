# Setup connect proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup-connect`.

Temporary home, fake login service and agent executables, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-oqZmWu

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
- Passed. Setup writes /gcontext and /gcontext-show with the command of this install, and its receipt owns both

## /gcontext-show (CLAUDE_CODE_SESSION_ID=5e1d0c2a-named)

~~~~text
The context of this session is open in your browser: http://127.0.0.1:4555/
~~~~
- Passed. gcontext show takes the session from CLAUDE_CODE_SESSION_ID and answers with the address of show-context

## /gcontext-show (CLAUDE_CODE_SESSION_ID=(none))

~~~~text
gcontext found no Claude Code session here. Run /gcontext-show in a Claude Code session.
~~~~
- Passed. With no session, gcontext show says so in one line, ends with 1, and does not start show-context

## /gcontext-show (CLAUDE_CODE_SESSION_ID=(none))

~~~~text
gcontext found no Claude Code session here. Run /gcontext-show in a Claude Code session.
~~~~
- Passed. A stale session file of a reused process number is skipped: gcontext show says that it found no session

## /gcontext-show (CLAUDE_CODE_SESSION_ID=(none))

~~~~text
gcontext found no Claude Code session here. Run /gcontext-show in a Claude Code session.
~~~~
- Passed. A session file with no start time is skipped too

## /gcontext-show (CLAUDE_CODE_SESSION_ID=(none))

~~~~text
The context of this session is open in your browser: http://127.0.0.1:4555/
~~~~
- Passed. With no variable, gcontext show finds the session file of a Claude Code process above it, when its start time fits

## /gcontext-show (CLAUDE_CODE_SESSION_ID=5e1d0c2a-named)

~~~~text
No browser opened. Open the context of this session here: http://127.0.0.1:4555/
~~~~
- Passed. When show-context opens no browser, gcontext show does not say that the page is open

## /gcontext-show (CLAUDE_CODE_SESSION_ID=5e1d0c2a-named)

~~~~text
show-context could not open this session: session not found: 5e1d0c2a-named
~~~~
- Passed. When the installed show-context fails, gcontext show gives its reason and does not ask if it is installed

## /gcontext-show (CLAUDE_CODE_SESSION_ID=5e1d0c2a-named, GCONTEXT_SHOW_CONTEXT_TOOL=(no show-context))

~~~~text
show-context is missing from this install of gcontext. Install gcontext again with npm install -g @bleak-ai/gcontext, then run /gcontext-show again.
~~~~
- Passed. With no show-context in this install, gcontext show says so and how to install gcontext again
- Passed. The test change was undone and its page is gone
- Passed. The CLI log and the built viewer omit the helper's undone test change
- Passed. SIGN_IN printed its exact stop text

## Failed Claude Code test

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

Claude Code did not answer the helper's test call (no answer in 90 seconds).

**What to do:** Wait a minute. Then reply **retry**. If it stops here again, the file is `/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-2XF2vX/GCONTEXT_DATA_DIR/.local/setup-error.txt`. Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. NO_ANSWER printed its exact stop text
- Passed. The other agent's failed sign-in reaches Ready with its own action
- Passed. Setup keeps the /gcontext-show file of the person as it is and does not own it
- Passed. An install from before gets /gcontext-show at the next setup, owned by its receipt
- Passed. Setup adopts its shortcuts, plist and hook commands after losing the receipt
- Passed. The live fixture helper tests a second project while a capture is waiting for its reply
- Passed. HELPER_START printed its exact stop text
- Passed. FOLDER_BLOCKED_OTHER printed its exact stop text

## Other project folder stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 2 of 5 · Connect**

macOS did not let the helper open this project folder.

**What to do:** Check that you can create a file in `/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-vAPbNa/marketing-agent/handbook`. If the project is on an external or cloud drive, open System Settings, Privacy & Security, Full Disk Access, and turn on "node". Then reply **retry**.

Done so far: nothing. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~

Result: passed.
Fixture workers stopped: 72632, 72678.
Fixture workers stopped: 72803, 72807, 72898, 72935, 72987, 73051, 73068, 73072.
Fixture workers stopped: 73379.
