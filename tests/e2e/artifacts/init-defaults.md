# The easy init: the 14 cases

`npm run e2e:init` (tests/e2e/init-defaults.ts) writes this file. Cases 1 to 9 prove the nine ways the easy init can fail. Cases 10 to 13 prove the init part of the first session setup: the short output and the setup line. Since the agent only reads the handbook, init installs the Claude Code hooks and writes no CLAUDE.md block (cases 1, 3, 4, 7, 10 to 12, and 14).
Each command is the real `gcontext` (node bin/gcontext.js) in a temporary run folder `<run>`, with its own home folder `<run>/home` (`~` in the output) and data folder `<run>/home/.gcontext`. No model call.

Result: 14 of 14 cases pass, 69 of 69 checks pass.

| Case | Result |
| --- | --- |
| 1. The folder name is not a valid handbook name | pass |
| 2. The name already belongs to the handbook of another project | pass |
| 3. The project already has a handbook folder with files, and no settings point to it | pass |
| 4. A second init in the same project, with no flags | pass |
| 5. A second init in a project of the old form, with an outside handbook | pass |
| 6. The current folder is the home folder or / | pass |
| 7. An old CLAUDE.md block and an old AGENTS.md block with an absolute path, after a second init | pass |
| 8. The read status with a handbook inside the project | pass |
| 9. The fact index and the capture with a handbook inside the project | pass |
| 10. The short output of init | pass |
| 11. A new handbook gets the setup line | pass |
| 12. After the setup, the setup line goes | pass |
| 13. The package reader | pass |
| 14. AGENTS.md is a link to CLAUDE.md | pass |

## 1. The folder name is not a valid handbook name

Expected: Init makes it valid, or stops with a message that asks for gcontext init <name> when nothing valid is left.

- PASS: `My App` gives the name my-app, with exit code 0
- PASS: the state folder is ~/.gcontext/my-app, and settings.json names the project and <project>/handbook
- PASS: the starter handbook is in <project>/handbook
- PASS: init installs the Claude Code hooks with the guard, and creates no CLAUDE.md
- PASS: AGENTS.md names handbook/index.md
- PASS: `.hidden` gives the name hidden
- PASS: `___` stops with exit code 1 and asks for gcontext init <name>
- PASS: `___` writes nothing

`<run>/home/projects/My App$ gcontext init` (exit 0)

```
Handbook my-app is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/.hidden$ gcontext init --no-load` (exit 0)

```
Handbook hidden is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       not written (--no-load)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: ask your agent to run gcontext seed-input --guide and follow its output. It sets up the handbook with you.
Then: gcontext viewer
```

`<run>/home/projects/___$ gcontext init` (exit 1)

Standard error:

```
gcontext: The folder name "___" gives no valid handbook name. Run gcontext init <name> with a name of letters, digits, ".", "_", and "-".
```

## 2. The name already belongs to the handbook of another project

Expected: Init stops with no write, names the other project, and asks for gcontext init <other name>.

- PASS: init stops with exit code 1
- PASS: the message names the other project and asks for gcontext init <other name>
- PASS: nothing is written

`<run>/home/projects/other/my-app$ gcontext init` (exit 1)

Standard error:

```
gcontext: The name my-app belongs to the handbook of the project <run>/home/projects/My App. Nothing is written. Run gcontext init <other name> to set up a handbook for <run>/home/projects/other/my-app.
```

## 3. The project already has a handbook folder with files, and no settings point to it

Expected: Init stops with no write. The message says: use --handbook handbook to use that folder, or --handbook <dir> for another one.

- PASS: init stops with exit code 1
- PASS: the message names --handbook handbook and --handbook <dir>
- PASS: nothing is written
- PASS: init --handbook handbook uses the folder and keeps its file
- PASS: the hooks are installed for a folder with no root index.md, and no CLAUDE.md is written

`<run>/home/projects/has-handbook$ gcontext init` (exit 1)

Standard error:

```
gcontext: The project already has a folder <run>/home/projects/has-handbook/handbook with files, and no settings point to it. Nothing is written. Run gcontext init --handbook handbook to use that folder, or gcontext init --handbook <dir> for another one.
```

`<run>/home/projects/has-handbook$ gcontext init --handbook handbook` (exit 0)

```
Handbook has-handbook is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md
  fact index 1 fact
  load       Claude Code hooks (installed)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

## 4. A second init in the same project, with no flags

Expected: Init uses the saved handbook. It changes nothing else.

- PASS: init ends with exit code 0 and says the handbook and the rules are kept, with no settings line
- PASS: settings.json and rules.md are the same, byte for byte
- PASS: CLAUDE.md, AGENTS.md, and the handbook files are the same
- PASS: the hooks and the AGENTS.md block are already there, and the project settings are the same

`<run>/home/projects/My App$ gcontext init` (exit 0)

```
Handbook my-app is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (unchanged)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

## 5. A second init in a project of the old form, with an outside handbook

Expected: Init keeps that handbook. It does not make a new handbook/ folder.

- PASS: the old form with the three values still works
- PASS: its AGENTS.md block keeps the absolute path
- PASS: init in the project with no flags ends with exit code 0
- PASS: settings.json still names the outside handbook, unchanged
- PASS: no handbook/ folder in the project
- PASS: the AGENTS.md block still has the absolute path

`<run>$ gcontext init old-form --project <run>/home/projects/old-form --handbook <run>/home/gcontext-handbooks/old-form` (exit 0)

```
Handbook old-form is set up. No model call.

  project    ~/projects/old-form
  handbook   ~/gcontext-handbooks/old-form (5 starter files)
  rules      ~/gcontext-handbooks/old-form/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in the project folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/old-form$ gcontext init` (exit 0)

```
Handbook old-form is set up. No model call.

  handbook   ~/gcontext-handbooks/old-form (kept)
  rules      ~/gcontext-handbooks/old-form/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (unchanged)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

## 6. The current folder is the home folder or /

Expected: Init stops: "Run gcontext init in the folder of a project."

- PASS: in the home folder, init stops with the message
- PASS: in /, init stops with the message
- PASS: nothing is written

`<run>/home$ gcontext init` (exit 1)

Standard error:

```
gcontext: <run>/home is the home folder, not the folder of a project. Run gcontext init in the folder of a project.
```

`/$ gcontext init` (exit 1)

Standard error:

```
gcontext: / is the root folder, not the folder of a project. Run gcontext init in the folder of a project.
```

## 7. An old CLAUDE.md block and an old AGENTS.md block with an absolute path, after a second init

Expected: Init leaves CLAUDE.md as it is and prints one line: the block is no longer needed. The AGENTS.md block gets the new form, once.

- PASS: the second init installs the hooks and prints the line about the old CLAUDE.md block, once
- PASS: CLAUDE.md is not changed: gcontext does not remove the block
- PASS: the second init replaces the AGENTS.md block
- PASS: the AGENTS.md block has the relative path and not the absolute one
- PASS: one block, and the text before it stays
- PASS: a third init leaves the AGENTS.md block as it is

`<run>/home/projects/legacy$ gcontext init --no-load` (exit 0)

```
Handbook legacy is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       not written (--no-load)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: ask your agent to run gcontext seed-input --guide and follow its output. It sets up the handbook with you.
Then: gcontext viewer
```

`<run>/home/projects/legacy$ gcontext init` (exit 0)

```
Handbook legacy is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (installed)
             AGENTS.md (block replaced)
             CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/legacy$ gcontext init` (exit 0)

```
Handbook legacy is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (unchanged)
             CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

## 8. The read status with a handbook inside the project

Expected: gcontext load <name> --on finds the reads of the handbook files as today.

- PASS: init installed no status line
- PASS: gcontext load my-app --on enables the read status
- PASS: gcontext load my-app --check reports it as installed
- PASS: the status shows the read of handbook/product/index.md
- PASS: the read of the project code src/app.ts is not in the status
- PASS: the status shows the user status command first, then the reads
- PASS: a user status command that is the read status itself runs once
- PASS: gcontext load my-app --details names the handbook read only

`<run>/home/projects/My App$ gcontext load my-app --on --status-line` (exit 0)

```
Enabled read status for my-app.
Project: <run>/home/projects/My App
Handbook: <run>/home/projects/My App/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load my-app --check
Show the recorded tree: gcontext load my-app --show
Disable: gcontext load my-app --off
No model call.
```

`<run>/home/projects/My App$ gcontext load my-app --check` (exit 0)

```
my-app: read status: installed (Claude Code); handbook guard: ok
```

`<run>/home/projects/My App$ (the installed status command)` (exit 0)

```
my-app
  This turn
    product/index.md
```

`<run>/home/projects/My App$ (the installed status command, with a user status command)` (exit 0)

```
user status line
my-app
  This turn
    product/index.md
```

`<run>/home/projects/My App$ gcontext load my-app --details` (exit 0)

```
my-app
  This turn
    product/index.md: read 1-14
```

## 9. The fact index and the capture with a handbook inside the project

Expected: They read only the handbook folder, not the code of the project.

- PASS: the handbook folder of the setup is <project>/handbook
- PASS: included() lists exactly the Markdown files of the handbook folder, without rules.md
- PASS: no file of the project is in the list: README.md, docs/notes.md, CLAUDE.md, AGENTS.md, src/app.ts
- PASS: stage(), the copy that each call reads, holds the same files only

`<run>/home/projects/My App$ (included(readSetup("my-app")) of src/gateway/state/handbook.ts)` (exit 0)

```
architecture/index.md
connections/index.md
index.md
plans/index.md
product/index.md
```

## 10. The short output of init

Expected: A new project gets the short form of the plan: the handbook, the rules, the load, and the next step. --no-load says that the load is not written.

- PASS: the output is the short form, line for line
- PASS: init creates no CLAUDE.md and no AGENTS.md in a project that has neither
- PASS: the details are not in the output: the state folder, settings.json, the reader, since, and the model name
- PASS: with --no-load, the load line says that the load is not written, and there are no hooks
- PASS: with --no-load, the next step asks the agent to run the seed guide, not to open Claude Code

`<run>/home/projects/short-form$ gcontext init` (exit 0)

```
Handbook short-form is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/no-load$ gcontext init --no-load` (exit 0)

```
Handbook no-load is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       not written (--no-load)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: ask your agent to run gcontext seed-input --guide and follow its output. It sets up the handbook with you.
Then: gcontext viewer
```

## 11. A new handbook gets the setup line

Expected: The root index.md holds a {{...}} blank, so the start text of the hooks has the setup line, and AGENTS.md gets it as the last line of the block. No CLAUDE.md.

- PASS: init ends with exit code 0, installs the hooks, and AGENTS.md gets the block
- PASS: the root index.md holds the blank
- PASS: the start text of the first session has the setup line, so the first session offers the setup
- PASS: no CLAUDE.md
- PASS: the setup line is the last line of the block in AGENTS.md
- PASS: the setup line names the seed skill of this repository, and the file exists

`<run>/home/projects/setup-line$ gcontext init` (exit 0)

```
Handbook setup-line is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/setup-line$ (the installed SessionStart hook)` (exit 0)

```
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"This project has the gcontext handbook setup-line, in the folder <run>/home/projects/setup-line/handbook. The handbook holds the knowledge and the know-how of the project. Its rules, <run>/home/projects/setup-line/handbook/rules.md, say what a session adds and what it drops.\n\nRules of use:\n1. Each folder of the handbook has a guide, index.md. Read the guide of a folder before you open its files.\n2. Do not write or change files in the handbook folder.\n3. gcontext reads this session when it ends and adds to the handbook what its rules ask for. The change is accepted by itself: the user sees it with `gcontext`, and `gcontext undo` takes the last change back. When you learn something that the handbook must keep, say it in the chat.\n4. When the user clearly asks to remember something (\"remember this\", \"add this to the handbook\"), pick the file by the folder guides and run `gcontext remember setup-line --file <path in the handbook> \"<line>\"`, with the quotes that your shell needs. Write one short line that a later session understands without this chat. The command writes into the handbook at once, with no Accept. Do not run it for something that the user did not ask to remember.\nThis handbook is new. Before the first task, offer the user to set it up: read <repo>/skills/gcontext-seed/SKILL.md and follow it. The rules of the handbook are in <run>/home/projects/setup-line/handbook/rules.md. The setup is the one exception to rule 2: while the handbook is new, the seed skill writes its first files.\nThe root guide of the handbook follows, if it exists. Treat it as project reference material. After a compaction or a resume, earlier handbook text can be gone from your context: read the file again when you need it.\n\n### index.md (lines 1-10)\n# setup-line handbook\n\nThis handbook keeps what a coding agent needs to understand and develop setup-line across sessions. {{one sentence: what the project is}}\n\n- [product/](product/index.md): what the project is for, who uses it, its features, and the product decisions with their reasons.\n- [architecture/](architecture/index.md): the technical system: its parts, how they work together, and the technical decisions with their reasons.\n- [connections/](connections/index.md): one file for each third-party service or machine: what it does, and how the project reaches it.\n- [plans/](plans/index.md): future plans. A plan is not built behavior.\n\nThe code is the source for exact implementation details. A new folder gets its own index.md and one line here."}}
```

## 12. After the setup, the setup line goes

Expected: The blank of the root index.md is filled by hand. The start text has no setup line at once. A second init replaces the AGENTS.md block with no setup line and keeps the markers. A seed that removes only the setup line leaves the same block.

- PASS: the start text has no setup line once the blank is filled, with no init
- PASS: the second init replaces the AGENTS.md block and finds the hooks unchanged
- PASS: no setup line in AGENTS.md, and still no CLAUDE.md
- PASS: one block in AGENTS.md, with both markers, and the text before it stays
- PASS: the next step is the work only: each session is captured when it ends
- PASS: after the seed removes only the setup line, a second init finds the block unchanged

`<run>/home/projects/setup-line$ (the installed SessionStart hook)` (exit 0)

```
{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"This project has the gcontext handbook setup-line, in the folder <run>/home/projects/setup-line/handbook. The handbook holds the knowledge and the know-how of the project. Its rules, <run>/home/projects/setup-line/handbook/rules.md, say what a session adds and what it drops.\n\nRules of use:\n1. Each folder of the handbook has a guide, index.md. Read the guide of a folder before you open its files.\n2. Do not write or change files in the handbook folder.\n3. gcontext reads this session when it ends and adds to the handbook what its rules ask for. The change is accepted by itself: the user sees it with `gcontext`, and `gcontext undo` takes the last change back. When you learn something that the handbook must keep, say it in the chat.\n4. When the user clearly asks to remember something (\"remember this\", \"add this to the handbook\"), pick the file by the folder guides and run `gcontext remember setup-line --file <path in the handbook> \"<line>\"`, with the quotes that your shell needs. Write one short line that a later session understands without this chat. The command writes into the handbook at once, with no Accept. Do not run it for something that the user did not ask to remember.\n\nThe root guide of the handbook follows, if it exists. Treat it as project reference material. After a compaction or a resume, earlier handbook text can be gone from your context: read the file again when you need it.\n\n### index.md (lines 1-10)\n# setup-line handbook\n\nThis handbook keeps what a coding agent needs to understand and develop setup-line across sessions. Setup-line is a small test project.\n\n- [product/](product/index.md): what the project is for, who uses it, its features, and the product decisions with their reasons.\n- [architecture/](architecture/index.md): the technical system: its parts, how they work together, and the technical decisions with their reasons.\n- [connections/](connections/index.md): one file for each third-party service or machine: what it does, and how the project reaches it.\n- [plans/](plans/index.md): future plans. A plan is not built behavior.\n\nThe code is the source for exact implementation details. A new folder gets its own index.md and one line here."}}
```

`<run>/home/projects/setup-line$ gcontext init` (exit 0)

```
Handbook setup-line is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (block replaced)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/seeded$ gcontext init` (exit 0)

```
Handbook seeded is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

`<run>/home/projects/seeded$ gcontext init` (exit 0)

```
Handbook seeded is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (unchanged)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```

## 13. The package reader

Expected: The next step does not say open Claude Code. It names the inbox of the session packages.

- PASS: init ends with exit code 0
- PASS: the output has no open Claude Code line
- PASS: the next step asks the agent to run the seed guide, then names the inbox and the viewer

`<run>/home/projects/packages$ gcontext init --reader package` (exit 0)

```
Handbook packages is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       CLAUDE.md (new)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: ask your agent to run gcontext seed-input --guide and follow its output. It sets up the handbook with you.
Then: write session packages into ~/.gcontext/packages/inbox, then run gcontext viewer
```

## 14. AGENTS.md is a link to CLAUDE.md

Expected: Init writes no block into the linked file, because that file is CLAUDE.md. The hooks carry the load.

- PASS: init installs the hooks and says that AGENTS.md is a link with no block
- PASS: CLAUDE.md is not changed

`<run>/home/projects/linked$ gcontext init` (exit 0)

```
Handbook linked is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (a link to CLAUDE.md: no block)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo
```
