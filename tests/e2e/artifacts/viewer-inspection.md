# Viewer inspection proof

Repeat:

```text
npm run build -w viewer
npm run e2e -- --stub
node --import tsx tests/e2e/viewer-inspection.ts
```

The proof reads the real HTTP routes and renders the production React components. It uses an isolated quickstart run with fixed answers. Some states change the status of a saved capture in memory only. The text of each state says which.

Run: `tests/e2e/runs/2026-11-15T23-45-35-921Z-stub`.

## The states

| State | Main action | Dock buttons | Pane modes | Step track |
| --- | --- | --- | --- | --- |
| New | Capture | Discard, Capture | source focus, why hidden, proposal rail, calls rail | Session now, Capture next, Review next |
| Capturing (session page) | none | Stop | source side, why hidden, proposal focus, calls rail | Session done, Capture now, Review next |
| Capturing (capture page) | none | Stop | source side, why hidden, proposal focus, calls rail | Session done, Capture now, Review next |
| Review | Accept (off) | Previous change (off), Next change, Reject (off), Accept (off) | source side, why hidden, proposal focus, calls rail | Session done, Capture done, Review now |
| Locked, accepted | Next | Next | source side, why hidden, proposal focus, calls rail | Session done, Capture done, Accepted done |
| Locked, rejected | Next | Next | source side, why hidden, proposal focus, calls rail | Session done, Capture done, Rejected done |
| Locked, no change | none | none | source side, why hidden, proposal focus, calls rail | Session done, Capture done, No change done |
| Failed | Retry capture | Retry capture | source side, why hidden, proposal focus, calls rail | Session done, Capture failed, Review next |
| New, session still open | Capture (off) | Discard, Capture (off) | source focus, why hidden, proposal rail, calls rail | Session now, Capture next, Review next |
| Session page, accepted | Open capture | Discard, Open capture | source focus, why hidden, proposal rail, calls rail | Session now, Capture next, Review next |
| Rerun | Accept (off) | Previous change (off), Next change, Reject (off), Accept (off) | source side, why hidden, proposal focus, calls rail | Session done, Capture done, Review now |
| Review, a change not written | Accept (off) | Previous change (off), Next change, Reject (off), Accept (off) | source side, why hidden, proposal focus, calls rail | Session done, Capture done, Review now |
| Failed extraction, older capture | none | none | source side, why hidden, proposal focus, calls rail | Session done, Capture failed, Review next |
| Failed extraction, last capture | Retry capture | Retry capture | source side, why hidden, proposal focus, calls rail | Session done, Capture failed, Review next |
| Session page, failed | Retry capture | Discard, Retry capture | source side, why hidden, proposal focus, calls rail | Session done, Capture failed, Review next |
| Discarded | none | Restore | source focus, why hidden, proposal rail, calls rail | Session next, Capture next, Review next |

(off): the button is disabled in this render. Accept and Reject stay off until the page reads the review context and the queue state. A static render does not run these reads.

## Setup

- PASS: The isolated handbook loads through HTTP.
- PASS: The session of the run loads through the records route. (1 session)
- PASS: Capture history loads through the file routes. (7 captures)
- PASS: The run has a capture with changes, a capture with no change, a failed capture, and a capture of another session.

## Phase 1: the step track

- PASS: New: Session is the current step, Capture and Review are not started. (session:now capture:next review:next)
- PASS: Capturing: Session is done, Capture is the current step and runs.
- PASS: Review: Session and Capture are done, Review is the current step. (session:done capture:done review:now)
- PASS: Locked: every step is done, and the last step shows the outcome. (Accepted, Rejected, No change)
- PASS: The current step is marked for a screen reader.

## Phase 1: the pane modes

- PASS: New: the source leads, the proposal and the AI calls are strips. (source focus, why hidden, proposal rail, calls rail)
- PASS: Capturing: the proposal leads, the source is a side column, the AI calls are a strip.
- PASS: Review and Locked: the proposal leads, the source is a side column, the AI calls are a strip.
- PASS: The Why column opens next to the main pane and makes the source a strip.
- PASS: At half a screen one pane shows: the proposal during Review, the source during Session, the other panes as strips; the Why column stays (the viewer review, item 9).
- PASS: Capturing shows the two capture stages in the proposal pane.
- PASS: New: the empty proposal says only No proposal yet.
- PASS: Each side pane head has the expand icon; the main pane head has none.
- PASS: Each strip opens its pane with one button.
- PASS: A side column has a resize border with the range 300 to 640 px; the main pane and the strips have none.
- PASS: Edit source is a pencil icon in the source pane head, not a text button in the pane.
- PASS: A locked proposal shows the lock mark in its pane head.
- PASS: The production components render the four named panes and the action dock.
- PASS: The render includes saved messages, Preanalyse, calls, and proposed files.

## Phase 1: the action dock (failure 1)

- PASS: Every state has the dock in the same place: one footer after the panes.
- PASS: New: Discard and Capture, and no Accept, Reject, Stop, or Next. (Capture)
- PASS: The Capture button shows no key hint.
- PASS: Capturing: the time and Stop, and no Capture, Accept, or Reject.
- PASS: Review: Reject and Accept with the keys R and A, and no Capture or Next. (Accept (off))
- PASS: Locked: the outcome, who accepted it and when, and Next with the title of the next session to do.
- PASS: Locked, rejected: the reason of the rejection shows under the outcome.
- PASS: Locked: no Accept, Reject, or Capture on a locked review.
- PASS: Locked with no session to do: no Next button, and the dock says so.
- PASS: Failed capture: Failed, and no Accept or Capture. (Retry capture)
- PASS: Session page of an accepted session: no Capture, the main action opens the capture. (Open capture)
- PASS: The phase of a capture comes from its saved status.

## Failure 2: Capture on an open session

- PASS: A session that is still open has Capture off, and the dock says why.

## Failures 3 and 4: keys (decision logic, without a browser)

- PASS: No key starts a capture or a Preanalyse: C and Enter outside a field do nothing in every state, and P only steps to the previous change. (66816 key presses tried)
- PASS: The keys give only the actions of the plan. (accept, close-why, next-change, next-session, previous-change, previous-session, reject, send-prompt, toggle-sessions)
- PASS: No key acts while the focus is in a field, except Cmd+Enter or Ctrl+Enter in a field of the Why column.
- PASS: No key acts while a dialog is open.
- PASS: In the Why column, only Esc acts outside a field: no letter decides the proposal or switches the session.
- PASS: A and R act only on a proposal to review.
- PASS: J, K, [, and Esc do what the plan says.
- PASS: N and P walk the changes of an open review only: not on a locked review, not in a field, not in the Why column, not on a key repeat.
- PASS: Cmd+Enter or Ctrl+Enter sends the prompt only from a field of the Why column, and never on a key repeat.
- PASS: Cmd+R and Ctrl+R stay with the browser.

## Failure 5: one decision at a time

- PASS: A second Accept or Reject while the first runs does nothing, and the lock stays after a success.
- PASS: A failed decision opens the lock again and shows its error.
- PASS: A key repeat of A, R, or any other key does nothing.

## Failure 6: a session switch

- PASS: Each session and each capture gets its own screen key, so a switch starts the panes, the Why column, and the dock from zero.
- PASS: The screen of another session shows none of the messages, proposal files, or calls of the first session.
- PASS: The screen of another capture of the same session shows only its own proposal.

## Failure 15: pane widths

- PASS: Every saved pane width reads back between 300 and 640 px, also a broken or extreme value. (380/440/380/380; 380/440/380/380; 380/440/380/380; 380/440/380/380; 300/440/380/380; 640/300/380/640; 453/300/380/640)
- PASS: A missing value gives the default width, and a valid value stays.
- PASS: The built CSS lets a side column shrink, and gives the main pane and the side columns a minimum share. (flex:110;min-width:min(360px,31%) | flex:01var(--pane-width,380px);min-width:min(240px,23%) | flex:0052px)
- PASS: At every pane area width from 480 px up, the minimum widths of all panes fit, so no pane goes off the screen. (108 mode sets, widths 480, 600, 848, 1100, 1188, 1440, 1920 px)

## Phase 1: the session sidebar (failure 16)

- PASS: Each state has its glyph, and the title and the state word are in the tooltip and in the accessible name. (Glyph Ready, Ready (ready); Glyph Open, Open (open); Glyph Capturing, Capturing (run); Glyph To review, To review (review); Glyph Failed, Failed (failed); Glyph Accepted, Accepted (accepted); Glyph Rejected, Rejected (rejected); Glyph No change, No change (nochange); Glyph Discarded, Discarded (discarded))
- PASS: The To do filter has a count, and the same count is on Sessions in the top bar. (filter 2, top bar ", 2 to do")
- PASS: The top bar button collapses the sessions, names the key [, and controls the sidebar.
- PASS: The To do filter and a search keep the current session, also when it is not to do.
- PASS: The strip of glyphs shows the to do count and the current session.
- PASS: The built CSS of the strip hides only texts, never the count, the glyphs, or a row. (.sidebar-collapsed.rail-text .sidebar-collapsed.session-search .sidebar-collapsed.session-item-title .sidebar-collapsed.session-itemtime .sidebar-collapsed.session-item-note .sidebar-collapsed.session-listsection:first-of-typeh2)

## Phase 2: the change stepper (failure 17)

- PASS: Review: the stepper shows 1 / N in the dock, and N is the count of the changes that the proposal holds. (1 / 4; 4 changes in 4 files)
- PASS: The stepper has the previous and the next change, with the keys P and N; at the first change, Previous is off.
- PASS: No stepper on a locked review: accepted, rejected, no change, or a previous proposal.
- PASS: No stepper when the proposal holds no change.
- PASS: The first change is the current change: it has the ring and the faint check of a seen change.
- PASS: Each change has the source quotes of its pieces, for the scroll and the marks in the source. (4 of 4 changes have quotes)
- PASS: The source pane marks the quotes of the current change.

## Phase 2: the selection hint

- PASS: Review: the proposal pane head says Select text to mark it or ask why.
- PASS: Locked: no selection hint; the lock says where the text went (the viewer review, item 1).
- PASS: New and Capturing: no selection hint.
- PASS: After the first ask, only the icon shows; the text stays as the tooltip and for a screen reader.

## Phase 2: the Why column (failures 11, 12, 13)

- PASS: The default prompt of Ask why comes from the server route: the text of explain.md, and the fixed part of explain-fixed.md.
- PASS: Before Ask: the selection, the prompt in an editable field with the reset icon, the Fixed part read only, and Ask.
- PASS: Failure 11: the answer format is only in the Fixed part, never in the editable field.
- PASS: Failure 12: an empty prompt turns Ask off and says why; a prompt over 8000 characters too.
- PASS: After the answer: the prompt folds to Prompt, default; then the answer, the rule, and What should change? with its own prompt form. (Prompt, default)
- PASS: After an edited prompt, the fold says Prompt, edited.
- PASS: After a rule proposal: the comment, the folded prompt, the rule diff, and Save rule and rerun this capture.
- PASS: The question of the model: The model asks, the question, Your answer, and Send.
- PASS: Failure 13: a locked review shows the answer and offers no rule change.
- PASS: Failure 13: only an open proposal allows a rule change; every locked review allows Ask why.
- PASS: The send keys show on Ask, Propose rule change, and Send, and are not read twice.

## Phase 2: the selection offsets (failure 9)

- PASS: Every rendered text part of every change holds the exact offset of its text in the saved Markdown. (15 text parts in 4 changes)

## Phase 3: the data of the cases

- PASS: The run has a rerun with changes after a rule change, and a capture whose extraction failed. (home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-15T23-45-45, home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-15T23-45-43)
- PASS: A failed extraction with its proposal still at waiting shows as failed, and as running only while the lock names it.

## Phase 3: the Preanalyse block (failure 18)

- PASS: The description shows in full, first in the block.
- PASS: The lines are Research, Changes, and Topic, with the labels in one column. (Research, Changes, Topic)
- PASS: Research and Changes: the first item, and "and N more" when the list has more. (Changes Switch the tide data from NOAA to Harborline. and 2 more)
- PASS: A click opens only the item texts: the popover lists each text once, with no kind, state, or entry, and is closed at the start.
- PASS: Topic: the topic.
- PASS: The block shows no Status line and no end state word, also for an answer saved with an end state. (Research, Changes, Topic | Preanalyse   Research     Changes   and 2 more       Topic  )
- PASS: The block shows no reason, kind, state, entry, or note: the full answer stays in the AI call.
- PASS: The head has Inspect AI call, and on the session page Run Preanalyse again.
- PASS: Failure 18: a list with no item has no line, and a list with only an empty item has none.
- PASS: An out of date Preanalyse shows its lines as they are, with no older word, no out of date note, and no dot on the row. (Research, Changes, Topic)
- PASS: No Preanalyse: one quiet Run Preanalyse button in its place, and no block.
- PASS: A capture with no Preanalyse snapshot says so, and offers no Preanalyse.

## Phase 3: a failed capture (failure 19)

- PASS: The error is in the proposal pane, open, not in a closed part. (The fact index build failed for 4 of 4 files: architecture/system.md (the answer is not valid JSON); connections/noaa.md)
- PASS: The Capture step has an x.
- PASS: Retry capture is in the dock of a failed fact index, of the last failed capture, and of a failed session. (Retry capture, Retry capture, Retry capture)
- PASS: A failed extraction shows its error, with the stage that stopped.
- PASS: An older failed capture with a newer capture after it offers no Retry capture, and still shows its error.
- PASS: A failed session: the error of its last capture in the proposal pane, Retry capture and Discard in the dock, and no Capture. (Discard, Retry capture)
- PASS: No Accept, Reject, or Next stepper on a failed capture.

## Phase 3: a session that is still open

- PASS: The open session has its glyph in the sidebar.
- PASS: Capture is off, and the reason is next to it, with when the capture opens in its tooltip.

## Phase 3: a rerun (failure 14)

- PASS: Failure 14: Compare reads the previous capture of the lineage, in the same session, and not the same capture. (home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-15T23-45-39, 1 changed files)
- PASS: Failure 14: each file of the comparison holds the previous proposal and this proposal, from their own capture folders.
- PASS: Failure 14: a capture that is not a rerun has nothing to compare. (ENOENT: no such file or directory, open '~/Documents/bleak-dev/gco)
- PASS: A rerun has one row under the proposal pane head: Rerun after a rule change, the rule that changed, and Compare with previous. (Rerun after a rule change rules.md changed Compare with previous)
- PASS: Compare with previous shows the changed lines of the open file, or says that the file is the same. (- Previous proposal + This proposal connections/harborline.md + Use the saved service limits for lat)
- PASS: The rule that changed opens its diff and its saved time.

## Phase 3: replaced and removed text

- PASS: A replaced text folds its previous wording under the change. (2 replacements)
- FAIL: A removed text is its own change, red, with the label Removed content. (0 removals)
- PASS: The built CSS strikes through the previous wording and the removed text, and marks a removal with a minus.

## Phase 3: changes not written (failure 20)

- PASS: The warning is one closed line above the document: the count, Show why, and each reason inside. (4 changes could not be written. 1 piece is not in this proposal.)
- PASS: The same count is next to Accept in the dock.
- PASS: A locked review keeps the warning above the document, with no dock warning.

## Phase 3: All done

- PASS: All done shows a check, Nothing to do, and Show all sessions.
- PASS: All done: the top bar has no to do count, and the filter says 0.
- PASS: With a session to do, the empty main area says Select a session, and keeps the alert of a session that is not in the list.

## Phase 3: a discarded session

- PASS: The faint glyph in the sidebar.
- PASS: Restore in the dock, with the word Discarded, and no Capture or Discard. (Restore)
- PASS: Faint steps, none started, and the source leads.

## Phase 3: the hover link between a change and its quotes

- PASS: Each change holds its place in the list, and each quote in the source holds the places of its changes. (3 marks for 4 of 4 changes)
- PASS: Only the quotes of the current change are lit at the start.
- PASS: The built CSS lights up a quote and a change under the pointer.

## Rules page: the copies of the handbook

- PASS: The copy of tides has captures of two rules versions with units.json: one without the line run-progress, one with it. (6 captures)

## Rules page: rules-view

- PASS: rules-view gives the text and the path of rules.md.
- PASS: rules-view gives the parsed parts: the Purpose and Agents lines, keep, ban, and Writing as lines, and nothing of the old form. (purpose, agents, keep, ban, writing: 5 keep, 5 drop, 4 writing)
- PASS: rules-view gives the lines of gcontext, as gcontext-rules.md has them. (in-handbook, secret, data-elsewhere)
- PASS: rules-view counts the folders of the root guide. (4 folders)
- PASS: Failure 12: one version for each rules text of the captures, each capture counted once, the current version first. (4 current, 2)
- PASS: A version says what changed since the version before; the oldest says The first rules. (2026-11-15T23:45:43.000Z: Added the Drop line Run progress. | 2026-11-15T23:45:38.000Z: The first rules.)
- PASS: An old rules.md: rules-view gives the message of the parser for its first problem, the text, and no parsed parts. (in-handbook is a line of gcontext. Remove it from rules.md.)
- PASS: Failure 12: rules that no capture used are a version with no capture, dated by the file. (0 current, 4, 2)
- PASS: Old captures that saved an old form: their version shows its date, its captures, and "An older form of the rules.". (2026-11-15T23:46:01.128Z 0: gcontext could not read these rules: in-handbook is a line of gcontext. Remove it from rules.md. | 2026-11-15T23:45:43.000Z 4: Changed the form of the rules. | 2026-11-15T23:45:38.000Z 2: An older form of the rules.)
- PASS: The version after an old form that does not read says "Changed the form of the rules.". (Changed the form of the rules.)
- PASS: The current rules that do not read say so in their version, with the message of the parser. (gcontext could not read these rules: in-handbook is a line of gcontext. Remove it from rules.md.)
- PASS: rules.md that the parser refuses: the error, and no parsed parts. (rules.md: the line ID architecture is there twice. Each keep line and each drop line needs its own ID.)

## Rules page: rules-examples (failures 13 and 14)

- PASS: rules-examples reads every capture with units.json. (5 captures)
- PASS: Failure 13: a line counts only in the captures whose rules had it. (run-progress 1)
- PASS: Failure 14: an item that code refused is an example of no line. (code-path 4)
- PASS: Each count is the count of its items, and each line keeps its last 3 items at most. (product-decision 4, technical-decision 0, architecture 0, connection 4, future-plan 4, in-handbook 0, secret 4, data-elsewhere 0, run-progress 1, code-path 4, run-number 4, general-knowledge 0, task-steps 0)
- PASS: The lines of gcontext count from the saved drop lines of the captures. (secret 4)

## Rules page: the line edits (failures 10 and 11)

- PASS: Failure 10: a change of the line run changes that line only, not run-number.
- PASS: Failure 10: a change of run-number takes its continuation line too, and keeps run and run-numbers.
- PASS: Failure 10: Remove of run removes run only; Remove of run-number removes its continuation line too.
- PASS: Add puts the new line at the end of its section, after the continuation lines, and keeps every other byte.
- PASS: Failure 11: a name with capitals, spaces, or other marks is refused, before any save. (A name is small words with hyphens, for example task-steps.)
- PASS: A new name that is there already, or that is a line of gcontext, is refused.
- PASS: A change of a Writing rule changes its list line only, and keeps the text around it.
- PASS: A Writing list: a change, an Add, and a Remove change one line each.
- PASS: Every edit gives rules that the parser reads, with the edited line in place.

## Rules page: rules-save (failures 6 to 9)

- PASS: A save of one line writes rules.md with that line changed and every other line as it was.
- PASS: Failure 9: the save writes a new file and renames it over rules.md: no file of the save stays next to it. (rules.md)
- PASS: Failure 12: after the save, the current rules are a version with no capture yet, and the captures are still counted once.
- PASS: Failure 10 through rules-save: a change of run changes the line run only, and the line run-number of the Drop section stays.
- PASS: Failure 6: a save while the lock of the handbook is held is refused, and rules.md stays as it was. (A capture is running. Save after it ends.)
- PASS: Failure 7: a save on a text that changed in another place is refused, and the other change stays. (The rules changed in another place. Reload.)
- PASS: Failure 8: a text that the parser refuses is not saved, with the message of the parser, and rules.md stays byte for byte. (rules.md: the line ID architecture is there twice. Each keep line and each drop line needs its own ID.)
- PASS: Failure 8: a text with no keep line is not saved: the next capture would stop. (rules.md has no keep line. Add one under ## Keep.)
- PASS: Failure 11: a text with a list line in Keep or Drop that is not read as a line is not saved. (Line 18 is not read as a line: "- Task Steps: How one task was done.". A line is "- name: text", and a name is small words with hyphens.)
- PASS: A line that no capture had has no count: the page shows new.

## Rules page: the page in the Flow layout

- PASS: The Flow: A session ends, Keep or drop, How it writes, and The handbook, top to bottom, each with its line. (session: A session ends: gcontext reads each session and takes out pieces of information. | filter: Keep or drop: Each piece is kept or dropped by these lines. | writing: How it writes: The kept pieces are written into the files like this. | handbook: The handbook: 4 folders. Changes wait for your Accept.)
- PASS: The Flow names the agents and how each is captured, and says Changes wait for your Accept only when no agent is automatic (viewer review, item 3). (From laptop-agent, automatic: no review. From claude-app, you review. gcontext reads each session and takes out pieces of information. | 4 folders. Sessions of laptop-agent change it with no review. laptop-agent also writes files directly. Other changes wait for your Accept. | From laptop-agent and claude-app, you review. gcontext reads each session and takes out pieces of information. | 4 folders. Changes wait for your Accept.)
- PASS: The handbook stop links to the Handbook mode.
- PASS: The purpose as a sentence: the name of the handbook exists to the Purpose line, then For the agents. (tides exists to keep what a later development session needs to understand the product and the system, and why they are as they are. For the coding agents that develop tides.)
- PASS: Failure 15: a Purpose line that starts with a noun shows as written, under the name. (tides The brain keeps the know-how of Acme. For the Acme team members.)
- PASS: Keep or drop: What it keeps and What it drops side by side, each with its line.
- PASS: Each line shows its name and its text, with the ID in the title. (Product decision A product decision, with its reason.; Technical decision A technical decision, with its reason.)
- PASS: The lines of gcontext come first in What it drops, with a lock that has a tooltip, and no edit. (gcontext:in-handbook lock, gcontext:secret lock, gcontext:data-elsewhere lock, ban:run-progress, ban:code-path, ban:run-number, ban:general-knowledge, ban:task-steps)
- PASS: An old rules.md shows the alert of a file that the parser refuses: its message and one primary Edit button, and no flow. (gcontext cannot read rules.md in-handbook is a line of gcontext. Remove it from rules.md. The next capture stops until you fix it. Edit)
- PASS: No page shows the parts of the old form: no Other rules box and no copy of a line of gcontext with Remove my copy.
- PASS: The versions of an old rules.md: the old form shows its date, its captures, and "An older form of the rules."; the version after it, "Changed the form of the rules.". (Current Nov 16 no capture yet gcontext could not read these rules: in-handbook is a line of gcontext. Remove it from rules.md. | Nov 16 4 captures Changed the form of the rules. | Nov 16 2 captures An older form of the rules.)
- PASS: How it writes is always open: its lines, each a button with no name, and Add.
- PASS: Add at the end of each list.
- PASS: The page head: Rules, the two tabs, Examples, Since the date of the current rules, and Edit the file. (Rules This handbook How it works Examples Since Nov 16 Current Nov 16 4 captures Added the Drop line Run progress. Nov 16 2 captures The first rules. Edit the file)

## Rules page: a line in place, Add, and Edit the file

- PASS: A click on a line opens its text as a field in place: Save is off until the text changes, Close, Remove.
- PASS: A changed text turns Save on.
- PASS: Add opens a name field and a text field, and says why a name is refused.
- PASS: A Writing line opens the same way, with no name.
- PASS: Edit the file: the whole file on the left, and what gcontext reads of it on the right. (Purpose keep what a later development session needs to understand the product and the system, and why they are as they are. What it keeps, 5 Product decision Te)
- PASS: What gcontext reads names a skipped line, an ID there twice, a line of gcontext, a ## Rules section, and Writing text that is not a list item. (skipped: Line 16 is not read as a line: "- Task Steps: How one task was done.". A line is "- name: text", and a name is small words with hyphens. | twice: Line 17: architecture is there twice. Save waits until each ID is new. | gcontext: Line 25: secret is a line of gcontext. Remove it from rules.md. | section: Line 27: rules.md has a ## Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing. | writing: Line 38: ## Writing has text that is not a list item. Write each rule as - <text>.)
- PASS: The dock of Edit the file: Cancel with Esc, Save with Cmd or Ctrl+S, and Save off while an ID is there twice.
- PASS: A capture that runs turns Save off, and says so.
- PASS: rules.md that does not read: an alert with the message and one primary Edit button, and no flow. (gcontext cannot read rules.md rules.md: the line ID architecture is there twice. Each keep line and each drop line needs its own ID. The next capture stops until you fix it. Edit)

## Rules page: the versions and Examples

- PASS: Since the date opens the versions: Current first with no capture yet, then each version with its captures and what changed. (Current Nov 16 no capture yet Changed the text of Product decision. Added the Keep line Run. Added the Keep line Release note. | Nov 16 4 captures Added the Drop line Run progress. | Nov 16 2 captures The first rules.)
- PASS: Examples is off at the start: no count on any line.
- PASS: Examples on: each line shows its count, and a line with no capture under rules that had it shows new. (keep:architecture 0, keep:release-note new, gcontext:secret 4)
- PASS: Examples on: an open line shows its last 3 items. (The NOAA client file and its function. | The NOAA client file and its function. | The NOAA client file and its function.)
- PASS: A handbook with no capture has no Examples switch.

## Rules page: an edit that is not saved (failure 20)

- PASS: An edit counts as not saved only when its text changed.
- PASS: A switch of tab or page with an edit that is not saved asks first, and No keeps the page. (Drop the changes?)

## Markdown: a file of the handbook (failures 16 and 17)

- PASS: The file reads through the handbook-file route of its copy.
- PASS: Failure 16: a script tag and an HTML tag of the file show as text, never as HTML.
- PASS: The headings, the table, and the code of the file render as a page.
- PASS: Failure 17: a relative link opens its file in the Handbook mode, and the route reads that file. (#/instance?instance=%2Fpath%2Fto%2Frepo%2F.claude%2Fworktrees%2Fagent-acdf4ef799081d530%2Ftests%2Fe2e%2Fruns%2F2026-11-15T23-45-35-921Z-stub%2Fhome%2F.gcontext%2Ftides%2Ftraces&mode=handbook&file=product%2Findex.md, https://tidesandcurrents.noaa.gov/)
- PASS: Failure 17: a link outside the handbook, an absolute path, and a script link open no file. (gcontext does not read this file of the handbook.)
- PASS: A link to the web opens in a new tab, with no opener and no referrer.
- PASS: Read and Raw: Raw shows the exact text of the file.

## Markdown: the rule texts of the Rules page

- PASS: A line text, the purpose, and a Writing line show their Markdown inline, and a tag shows as text.

## How it works: the loop

- PASS: rules-view names the newest capture that read rules, for Last call. (rules-page/1794786360899/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-15T23-45-46)
- PASS: The loop: Setup apart, then Load, Session, Preanalyse, Extraction, Proposal, Review, and Fact index. (setup,load,session,preanalyse,extraction,proposal,review,index)
- PASS: Extraction and Proposal are under one bracket, Capture, and a return line under the steps says the next session.
- PASS: A dot marks the steps that read your rules, Load, Extraction, and Proposal, and Preanalyse is optional.
- PASS: Extraction is the first open step.

## How it works: the steps

- PASS: Each step shows its name, what it does, Reads, Result, the calls, and its prompt, as Read and as the exact text in Raw. (8 steps for 2 readers)
- PASS: Last call shows only for the steps with a model call, and opens the newest capture of the handbook. (#/capture?instance=%2Fpath%2Fto%2Frepo%2F.claude%2Fworktrees%2Fagent-acdf4ef799081d530%2Ftests%2Fe2e%2Fruns%2F2026-11-15T23-45-35-921Z-stub%2Fhome%2F.gcontext%2Ftides%2Ftraces&dir=%2Fpath%2Fto%2Frepo%2F.claude%2Fworktrees%2Fagent-acdf4ef799081d530%2Ftests%2Fe2e%2Fruns%2F2026-11-15T23-45-35-921Z-stub%2Frules-page%2F1794786360899%2F.gcontext%2Ftides%2Ftraces%2F7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35%2Fcapture-2026-11-15T23-45-46)
- PASS: The Session step says only No model call.. (No model call.)
- PASS: Review has two prompts, Ask why and Rule change, each with its fixed part under a lock, and the line You edit this part before each call.. (src/gateway/review/explain.md,src/gateway/review/explain-fixed.md | src/gateway/review/propose.md,src/gateway/review/propose-fixed.md)
- PASS: The reader decides Load and Session: the start text and the record for claude-code, the load block and the package for package.

## How it works: your rules in the prompts

- PASS: The Extraction shows the Keep lines of the rules in place, open, in their order. (product-decision, technical-decision, architecture, connection, future-plan, run, release-note)
- PASS: The ban field: the lines of gcontext first, each with a lock, then the Drop lines. (in-handbook, secret, data-elsewhere, run-progress, code-path, run-number, general-knowledge, task-steps)
- PASS: The brief field shows your rules without Writing.
- PASS: Your rules show open in place, and a part of gcontext shows closed.
- PASS: Each Reads line of your rules is a button that points at its blank in the prompt.
- PASS: The blank {{gcontext-rules}} shows the sentences of gcontext-rules.md, from their file.
- PASS: The Load step shows your root guide open, and its links open the files in the Handbook mode.

## How it works: blanks and files (failures 18 and 19)

- PASS: Failure 18: with every part and every Also row open, no blank shows as raw {{…}} outside Raw, and each shows as a mark or its value. (109 marks)
- PASS: Failure 18: a blank that the viewer does not know shows as a mark with its raw name.
- PASS: Failure 19: for the reader claude-code, How it works shows each file that a call reads, and no other. (missing none, extra none)
- PASS: Failure 19: for the reader package, How it works shows each file that a call reads, and no other. (missing none, extra none)
- FAIL: Failure 19: each prompt file that the code of src/ loads shows for a reader, or is one of the files that no call reads. (src/gateway/edit/edit-prompt.md, src/gateway/edit/change-off.md, src/gateway/edit/change-no-agent.md, src/gateway/proposal/addition-request.md, src/gateway/server/mcp-instructions.md, src/gateway/server/mcp-report.md, src/gateway/server/mcp-report-rules.md, src/gateway/server/mcp-report-no-rules.md, src/gateway/server/mcp-no-project.md, src/gateway/server/mcp-write.md, src/gateway/server/mcp-edit.md, src/gateway/server/mcp-move.md, src/gateway/server/mcp-remove.md, src/gateway/server/oauth-refused.md, src/gateway/server/oauth-error.md)
- FAIL: The files that no call reads: each call passes the intro of facts/addition-intro.md, no capture turns on the sentences check, and focus.md is the status heading for the user. (3 prompt builders called, 1 calls of groupAddition)
- PASS: Each text of How it works comes from its file, through gcontext-texts.

## How it works: the Rules page

- PASS: The tab How it works takes the place of Shared prompts.

## Failure 21: keyboard access and labels

- PASS: Every button, link, field, and resize border in every rendered state has a name and keyboard access. (1851 controls in 68 renders)
- PASS: The keys of the dock are announced, and the key hints are not read twice.

## Failure 7: reads make no model call

- PASS: Reading the pages, the session, the captures, and the calls, and rendering every state, writes no file in the run home. (356 files, none changed)
- PASS: The call keys of the run did not change.

Result: 230 of 233 checks pass.

## Not proven without a browser

- The key events themselves: the proof checks the key decision function, not a real key press, the focus detection of a field, or the order of the key listeners.
- A double click on Accept or Reject: the proof checks the lock function, not two real clicks.
- A session switch while a read is still in flight: the proof checks the screen keys and the separate renders. The guard of `useInspectionData` needs a running page.
- The real layout: pane widths on screen, the drag and the double click on a resize border, the saved choices in local storage, and the hidden texts of the strip. The proof checks the CSS rules and the arithmetic of the minimum widths.
- Screen reader output: the proof checks names and keyboard access in the markup.
- Failure 8, a selection across two changes or outside the proposal: the Ask why button and the hint Select text inside one change come from a real text selection in the page. The proof checks that each change is its own element with its own ID, and the rule of what a review allows. The server refuses a selection outside a saved passage (tests/e2e/review-loop.ts).
- Failure 9 in the page: the proof checks that each rendered text part holds the exact offset of its text in the saved Markdown. The conversion of a real selection range into these offsets needs a browser.
- The scroll of the proposal and of the source after a step or a click on a change, the ring that moves, the open source strip after a click, and the hide of the popover on scroll or Esc.
- A real Cmd+Enter or Ctrl+Enter in a field of the Why column, the fold and the unfold of a prompt, and the reload of the fixed part of the rule change after the comment changes.
- Phase 3, the hover link: a real pointer over a change or a quote. The proof checks that each change and each quote holds the places of its changes, that only the current quotes are lit at the start, and the CSS of a lit quote and a lit change. The handler that sets data-hot needs a browser.
- Phase 3, the popover of Research and Changes: the open on click, the place under its line, and the close on a second click, Esc, or a click outside. The proof checks the closed popover and its texts.
- Phase 3, the rerun row: the switch of Compare with previous, its read of review-compare, and the rule change in the Why column with the head Rule change. The proof checks the row, the server answer of review-compare, and the production views of the comparison and the rule change.
- Phase 3, Retry capture and Run Preanalyse: the proof checks that the buttons are there and that no render calls them. A click is a model call, so the proof never clicks.
- Phase 3, Show all sessions on All done: the switch of the filter to All needs a running page.
- The Rules page: a real click on a line, the focus of the field, the keys Esc and Cmd or Ctrl+S, the close of the versions on a click outside, and the read of rules-examples when the switch goes on. The proof renders each state of the production view, and calls the three actions of the server on copies of the handbook.
- The Rules page, failure 20: the question of the browser itself at a switch of tab, a change of the address, or a reload. The proof checks the two functions that decide it, unsavedRules and mayLeave.
- The Rules page, failure 6: the refusal of the route while a capture of the same viewer runs. The proof holds the lock of the handbook, as a capture of any process does, and checks the refusal of the action.
- Phase 3 of the Rules plan, a click on a link of a handbook file: the switch of the file in the panel, and the Handbook mode after a link of How it works. The proof checks the address of each link and that the route reads its file.
- Phase 3, How it works: a real click on a step, a blank, an Also row, Read and Raw, and a Reads line with its scroll to the blank. The proof renders each state of the production view, also with every blank and every Also row open.
- Phase 3, Last call: the capture page opens the capture. It reads no step from the address today, so the link cannot point at the call itself.
- Phase 3, the layout of the loop and of the Markdown: the proof checks the markup and the classes, not the look on screen.

[Saved render](viewer-render.html): static HTML of every state above, from the production components and the E2E captures.
