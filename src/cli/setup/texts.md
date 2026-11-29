## start
**gcontext setup · step 1 of 5 · Start**

I installed gcontext with `npm install -g @bleak-ai/gcontext`.

gcontext keeps this project's knowledge in one place: a `handbook/` folder in this repo. I'll build it now from your existing docs. After that, gcontext adds what matters from each finished session, so you don't have to keep docs up to date by hand.

To do this I'll:

- **Read**: your docs, agent rules (AGENTS.md, CLAUDE.md) and this project's Claude memory. The code only to check that the docs are still true.
- **Write**: only in `handbook/`. None of your files change.
- **Install**: a helper and agent rules. gcontext writes `~/Library/LaunchAgents/ai.gcontext.capture.plist`, `~/.claude/settings.json`, `~/.claude/commands/gcontext.md`, `~/.codex/hooks.json`, `~/.agents/skills/gcontext/SKILL.md`, `~/.gcontext/.local/`, and `~/.gcontext/local-<project>-<id>/`. `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, or `GCONTEXT_DATA_DIR` can change those roots. `.local/` holds the helper receipt, saved originals, local comparison files, project records, pending sessions, locks, test results, logs, and viewer connection state. The project state folder holds settings, the fact index, session packages, traces, changes, and capture receipts. The helper works only in repos where you set up gcontext.
- **Capture**: after each finished session in this repo, the helper uses your signed-in Claude Code or Codex to add what matters to the handbook. Right after your yes, I test this once with a short call.

I found {{docCount}} documents here, about {{words}} words. {{duration}} You can leave it running. If {{agent}} asks you to allow `gcontext setup` commands or new files in `handbook/`, allow them for this session.

Reply **yes** to start.
## start-connect
**gcontext setup · Start**

I installed gcontext with `npm install -g @bleak-ai/gcontext`.

This repo already has a gcontext handbook in `handbook/`. I'll connect this Mac to it. I will not change the handbook.

- **Install**: a helper and agent rules. gcontext writes `~/Library/LaunchAgents/ai.gcontext.capture.plist`, `~/.claude/settings.json`, `~/.claude/commands/gcontext.md`, `~/.codex/hooks.json`, `~/.agents/skills/gcontext/SKILL.md`, `~/.gcontext/.local/`, and `~/.gcontext/local-<project>-<id>/`. `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, or `GCONTEXT_DATA_DIR` can change those roots. `.local/` holds the helper receipt, saved originals, local comparison files, project records, pending sessions, locks, test results, logs, and viewer connection state. The project state folder holds settings, the fact index, session packages, traces, changes, and capture receipts. The helper works only in repos where you set up gcontext.
- **Capture**: after each finished session in this repo, the helper uses your signed-in Claude Code or Codex to add what matters to the handbook. Right after your yes, I test this once with a short call.

This takes 5 to 20 minutes, depending on the size of the repo. If {{agent}} asks you to allow `gcontext setup` commands, allow them for this session.

Reply **yes** to start.
## read-open
**Step 2 of 5 · Connect: done.** The helper is installed. {{tests}}
**Step 3 of 5 · Read.** I'm reading {{docCount}} documents and {{noteCount}} memory notes, about {{words}} words. Files that the app itself reads stay as they are.
## ready
**gcontext setup · done. Your handbook is ready: `handbook/index.md`**

What happened:

- **Connect**: the helper is installed on this Mac. {{tests}}
- **Read**: {{docCount}} documents and {{noteCount}} memory notes, {{words}} words.
- **Write**: {{pageCount}} pages. {{folders}}
- **Check**: {{currentCount}} documents are now written into the handbook pages. {{referenceCount}} are kept as old or raw material in `handbook/references/`. {{staysCount}} files stay where they are, because the app reads them or they are not project knowledge.
- {{flagged}} passages have no clear match: look at them in `handbook/references/setup-report.md`.

{{untouched}} Setup took {{time}}. {{tokens}}

**What to do now:** include `handbook/` in your next commit. Nothing else.

**From now on:** when a session in this repo ends, gcontext adds what matters to the handbook. Your next session starts with a short list of what was added. `{{viewer}}` shows each capture and why, and you can undo it there.

**Your old docs** are still where they were. When you want to tidy up, give your agent one of these two messages.

Keep the old docs:

```text
Keep the old documents of this repo. Add this note to AGENTS.md and to CLAUDE.md, and keep their other rules. If only one of the two files exists, change only that one. The note: "Project knowledge lives in handbook/. Start at handbook/index.md. gcontext keeps the handbook up to date after each session. The documents listed under 'Old documents you can remove' in handbook/references/setup-report.md are no longer updated. Do not edit them and do not rely on them."
```

Remove the old docs:

```text
Remove the old documents listed under "Old documents you can remove" in handbook/references/setup-report.md. Each one has an exact copy in handbook/references/originals/. Before you remove a file, check that its copy is identical, and skip the file if it is not. Then fix the links in the files that remain: a link to a removed document must point to the handbook page that the report names for it. Keep every file listed under "Files to keep where they are". Do not commit.
```
{{otherAgent}}
## ready-connect
**gcontext setup · done. This Mac is connected to the handbook in `handbook/`.**

The helper is installed on this Mac. {{tests}} The handbook did not change. Setup took {{time}}.

**From now on:** when a session in this repo ends, gcontext adds what matters to the handbook. Your next session starts with a short list of what was added. `{{viewer}}` shows each capture and why, and you can undo it there.
{{otherAgent}}
## stopped
**Setup stopped.** None of your existing files changed.{{handbookLine}} The helper stays installed, and it does nothing in this repo.

To continue later, send the setup sentence again. To take gcontext off this Mac, run `gcontext uninstall` in a terminal.
## status
**gcontext is set up in this repo.** The handbook is `handbook/index.md`. {{tests}} Capture is {{onOff}}.

`{{viewer}}` shows each capture and why.
{{otherAgent}}
## stop-frame
**gcontext setup stopped at step {{n}} of 5 · {{step}}**

{{what}}

**What to do:** {{action}}

{{done}} Nothing in your repo changed outside `handbook/`.
## report-tail
## Check result

Written by gcontext on {{date}}.

- Read: {{docCount}} documents and {{noteCount}} memory notes, {{words}} words.
- Written into the handbook pages: {{currentCount}} documents and {{currentNotes}} memory notes.
- Kept as old or raw material: {{referenceCount}} documents.
- Left where they are: {{staysCount}} files.
- {{flagged}} passages have no clear match: look at them.

## Passages to look at

These sentences come from documents whose knowledge was written into the pages. A check on this Mac found no sentence in the pages that says the same. Nothing is lost: the exact copy of each document is in originals/.

{{flaggedList}}

## Old documents you can remove

Each one has an exact copy in handbook/references/originals/.

{{removable}}

## Files to keep where they are

{{keep}}
## references-index
# References

Open this folder only for history, for the exact words of an old document, or for raw material. What is true now is in the other folders.

- [setup-report.md](setup-report.md): where each old document went when this handbook was made, and the sentences to look at.

## Old versions and raw material

{{referenceLines}}

## Exact copies of documents that are now written into the pages

{{currentLines}}
## NOT_MAC
gcontext setup works only on macOS for now. Nothing was installed.
There is nothing to do on this computer.
## NOT_GIT
This folder is not a git repository. gcontext uses git to find your documents.
Open the project folder, or run `git init` here. Then send the setup sentence again.
## HANDBOOK_EXISTS
This repo already has a `handbook/` folder that gcontext did not make. Setup never changes existing files.
Rename that folder. Then reply **retry**.
## OLD_SETUP
This repo is connected to an earlier version of gcontext (`{{path}}` mentions it).
Run `gcontext reset --project .` in a terminal. Then reply **retry**.
## NO_UV
gcontext compares texts on this Mac with a small local model. It needs the tool `uv`, and `uv` is not installed.
Run `brew install uv` in a terminal. Then reply **retry**.
## SETTINGS_BROKEN
I can't add gcontext to `{{path}}`: the file is not valid JSON. I did not change it.
Fix that file. Then reply **retry**.
## EVENTS_OFF
{{agent}} is set to tell no program when a session ends (`{{setting}}` in `{{path}}`). gcontext needs that signal.
Remove that line from the file. Then reply **retry**.
## AGENT_PATH
I found {{agent}} only at a temporary path (`{{path}}`). The helper cannot use it after a restart.
Install {{agent}} the normal way (`{{install}}`). Then reply **retry**.
## HELPER_START
The helper did not start. macOS did not run it.
Open System Settings, General, Login Items & Extensions. Under "Allow in the Background", turn on "node". Then reply **retry**.
## FOLDER_BLOCKED
macOS did not let the helper open this project folder.
Open System Settings, Privacy & Security, Files and Folders. Find "node" and turn on "{{folder}} Folder". Then reply **retry**.
## SIGN_IN
{{agent}} is not signed in for the helper.
Run `{{program}}` in a terminal and sign in with `{{loginCommand}}`. Then reply **retry**.
## NO_ANSWER
{{agent}} did not answer the helper's test call ({{reason}}).
Wait a minute. Then reply **retry**. If it stops here again, the file is `{{log}}`. Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.
## COMPARE
I could not compare the texts on this Mac. The first run downloads a small model and needs the internet.
Check the connection. Then reply **retry**.
## CHECK_STUCK
The pages are written, but I could not get the handbook through its check after {{tries}} tries. Capture is not on yet.
Reply **retry** and I try again. If it stops here again, the file is `{{log}}`. Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.
## INTERNAL
gcontext hit an error that it does not know.
Reply **retry** and I do this step again. If it stops here again, the file is `{{log}}`. Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.
## start-next
When the person replies yes, write this line in the chat, then run "gcontext setup yes" with a timeout of 3 minutes:
**Step 2 of 5 · Connect.** I'm installing the helper and testing it. Setup takes 5 to 20 minutes, depending on the size of the repo.{{folderHint}}
If the reply is not a clear yes or no, write this line and end your turn:
Nothing has changed. Reply **yes** when you want to start.
If the person says no, run "gcontext setup stop".
## stop-next
Show the text. End your turn. When the person replies, run "gcontext setup".
## declined
Setup did not start. Nothing was installed and nothing changed.
## folderHint
macOS may ask to let "node" open your {{folder}} folder: click Allow.
## duration
This takes 5 to 20 minutes, depending on the size of the repo.
This takes 5 to 20 minutes, depending on the size of the repo.
This takes 5 to 20 minutes, depending on the size of the repo.
## test
Test with {{name}}: {{result}}.
## absent
{{name}} is not installed.
## changed
These files changed while setup ran: {{paths}}. gcontext did not write them. Look at them with git diff.
## untouched
None of your existing files changed.
## folders
In {{list}}.
## tokens
It used {{input}} input and {{output}} output tokens.
## unmeasured
Token use could not be measured.
## other
**{{name}} is not connected yet.** {{reason}} {{action}} Then send the setup sentence again in this repo.
## trust
Codex has not approved the gcontext session entries yet.
Open /hooks in Codex and approve the two gcontext entries.
## pages
 The pages written so far are in handbook/. You can delete that folder.
## done
Done so far: nothing.
Done so far: the helper is installed and tested. {{docCount}} documents are read. {{pageCount}} pages are written.
## help
gcontext setup
gcontext setup yes
gcontext setup check
gcontext setup stop
## repair
For each sentence: if it is still true and the pages do not say it, add it to the page where it belongs. If it is outdated, repeated, or not knowledge, leave it. Do not paste sentences only to pass the check. Then run "gcontext setup check" again. Round {{n}} of 2.
## fix
Fix these, then run "gcontext setup check" again.
## report
# Setup report

## Where each document went

| Document | Kind | Now in | Note |
| --- | --- | --- | --- |
{{rows}}

## Open points
## keep-large
Larger than 1 MB, not read.
## keep-secret
Not copied: it may hold a key or a password.
## keep-used
Still in use.
## passed
passed
## failed
failed, see the end
## timeout
no answer in 90 seconds
## busy
the service is busy
## error-reason
an error
## setup-fix-columns
The table needs this header row and nothing else above its rows: | Document | Kind | Now in | Note |
## setup-fix-cells
This row needs exactly four cells, Document, Kind, Now in, Note: {{row}}
## setup-fix-extra-row
Remove the extra row for
## setup-fix-missing-row
Add the missing row for
## setup-fix-kind
Use current, old, raw or stays.
## setup-fix-html
Use stays for this file.
## setup-fix-memory
Use current or stays for a memory note.
## setup-fix-note
Write a note.
## setup-fix-empty
Leave Now in empty.
## setup-fix-target
Name the handbook page in Now in.
## setup-fix-existing
"Now in" names {{page}}, which is not a page in handbook/. Write the page, or name the right one. Paths start at handbook/, for example product/overview.md.
## setup-fix-length
{{page}} has under 100 words. A page that replaces an old or raw document must hold its subject in full.
## setup-fix-current
Write current knowledge into at least one page and mark its row current.
## setup-fix-references
Only gcontext writes in references/. Move this file to the folder whose purpose fits.
## setup-fix-placeholder
Replace the placeholder.
## setup-fix-none
Take out the empty folder line.
## setup-fix-secret
Remove the value and say where it is stored.
## setup-fix-link
The link to {{target}} does not work. Link a handbook page, or the copy of an old document at references/originals/<its path>.
## setup-fix-index
This folder needs an index.md with one line for each of its pages.
## setup-fix-parent
Add a line with a link to this page in {{index}}.
## long-list
This repository has {{count}} files to look at. The list is too long to print. It is the table in handbook/references/setup-report.md: one row for each file. Read the rows there. Word counts and hints are not shown for a list this long: before you choose the kind of a file, check in the code whether the program reads it.
## memory-folder
Memory notes are in: {{folder}}
## more-findings
And {{n}} more of the same kinds. Fix these first, then run "gcontext setup check" again.
## INTERNAL_START
gcontext hit an error that it does not know. Nothing was installed and nothing changed.
Reply **retry** and I try again. If it stops here again, save this error in a file: {{error}} Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.
## flag-hidden
- Line {{line}}: (not shown: this sentence holds a key or a password)
## keep-gone
Deleted while setup ran. Not copied.
## FOLDER_BLOCKED_OTHER
macOS did not let the helper open this project folder.
Check that you can create a file in `{{path}}`. If the project is on an external or cloud drive, open System Settings, Privacy & Security, Full Disk Access, and turn on "node". Then reply **retry**.
## resume
You are continuing a setup that was interrupted. Do not start again. First read handbook/references/setup-report.md: a row with a kind is done. Read only the files whose rows are empty, write their pages, fill their rows. If every row is filled, go to step 5.
