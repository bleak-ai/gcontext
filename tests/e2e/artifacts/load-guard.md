# The agent reads the handbook: start text and guard

`tsx tests/e2e/load-guard.ts` (in `npm run e2e:load`) writes this file. It proves the failure cases of an agent that only reads the handbook.
The real CLI and the installed hook commands run in a temporary run folder `<run>` with its own home and data folder. The hooks run through /bin/sh with no gcontext variable and only gcontext and Node on PATH: they find the data folder in the home folder. Doctor uses local version and login fixtures. No model call.

Result: PASS. 87 of 87 checks pass.

## init installs the hooks and writes no CLAUDE.md block

- PASS: init ends with exit code 0 and its load row says Claude Code hooks (installed)
- PASS: init creates no CLAUDE.md
- PASS: AGENTS.md keeps its text and gets the block for Codex, with the setup line
- PASS: the next step is still to open Claude Code, because the first session offers the setup
- PASS: the install is the read status of --on, with one guard on the file tools
- PASS: the hooks, the permissions, and the status command of the user stay

## The first session of a new handbook offers the setup, in the start text

- PASS: the start text has the three rules of use
- PASS: the start text has the root guide of the handbook
- PASS: the start text has the setup line with the seed skill, and the exception to rule 2

## The guard lets the seed write while the handbook is new

- PASS: a Write into the handbook gives no output while the root index.md holds its blank
- PASS: an Edit of a guide gives no output too
- PASS: a later seed write still passes, before the last write

## The new state ends with the last write of the seed

- PASS: after the blank is filled, a Write into the handbook asks
- PASS: the start text after the setup has the rules and no setup line

## The guard finds each path inside the handbook

- PASS: the guard asks for an absolute path
- PASS: the guard asks for a relative path from the project
- PASS: the guard asks for a relative path from a subfolder, with ..
- PASS: the guard asks for a path with .. in the middle
- PASS: the guard asks for a new file in a new folder of the handbook
- PASS: the guard asks for a link to a folder of the handbook
- PASS: the guard asks for a link to a file of the handbook
- PASS: the guard asks for a link to a missing file of the handbook
- PASS: the guard asks for a path through a link to the project
- PASS: the guard asks for a path with other letter case on a disk that ignores case
- PASS: the guard asks for Edit, MultiEdit, and NotebookEdit too

## The guard passes each path outside the handbook

- PASS: the guard gives no output for a file next to the folder, handbook-notes.md
- PASS: the guard gives no output for a folder whose name starts with the handbook name, handbook2/
- PASS: the guard gives no output for a file whose name starts with the handbook name, handbook.md
- PASS: the guard gives no output for the code of the project
- PASS: the guard gives no output for a relative path out of the handbook with ..
- PASS: the guard gives no output for a link in the handbook to a file outside it
- PASS: the guard gives no output for CLAUDE.md and AGENTS.md of the project
- PASS: the guard gives no output for the Bash tool: the Bash route stays open
- PASS: the guard gives no output for the Read tool

## A hook failure lets the tool call through with no output

- PASS: a missing config gives exit code 0 and no output
- PASS: an unknown handbook gives exit code 0 and no output
- PASS: the guard command of an earlier installation asks, as before
- PASS: the installed command with input that is not JSON gives exit code 0 and no output
- PASS: input that is not JSON gives exit code 0 and no output
- PASS: an event with no path gives exit code 0 and no output
- PASS: a config with a missing handbook folder gives exit code 0 and no output
- PASS: a config that is not JSON gives exit code 0 and no output
- PASS: a guard of a moved installation does not block: no output on stdout and an exit code other than 2

## The start text has the three rules in every load mode, at every start

- PASS: tree, startup: the three rules and the root guide
- PASS: tree, resume: the three rules and the root guide
- PASS: tree, clear: the three rules and the root guide
- PASS: tree, compact: the three rules and the root guide
- PASS: status, startup: the three rules and the root guide
- PASS: status, resume: the three rules and the root guide
- PASS: status, clear: the three rules and the root guide
- PASS: status, compact: the three rules and the root guide
- PASS: read status (focus), startup: the three rules and the root guide
- PASS: read status (focus), resume: the three rules and the root guide
- PASS: read status (focus), clear: the three rules and the root guide
- PASS: read status (focus), compact: the three rules and the root guide
- PASS: the start text of a handbook with no key rules has the rule of Accept and Reject

## --on twice keeps one guard and the hooks of the user

- PASS: a second --on ends with exit code 0
- PASS: one guard, and one hook for each event
- PASS: the hooks of the user stay, once
- PASS: the status command of the user stays saved for --off
- PASS: init again finds the hooks unchanged and writes nothing

## --check and doctor report the guard: ok, missing, or changed

- PASS: --check says handbook guard: ok
- PASS: doctor says handbook guard: ok
- PASS: --check fails with handbook guard: missing when the guard is gone
- PASS: doctor fails with handbook guard: missing
- PASS: --on repairs the guard
- PASS: --check fails with handbook guard: changed when the matcher is changed
- PASS: --check fails with handbook guard: changed when the guard is there two times
- PASS: --on repairs both

## An old CLAUDE.md block gets one line, and stays

- PASS: --on prints the line once
- PASS: --check prints the line once
- PASS: init prints the line too
- PASS: CLAUDE.md is not changed

## Two handbooks in one project

- PASS: a second init installs the hooks of the second handbook
- PASS: --status-line of a second handbook leaves the status line to the first
- PASS: the install of the first handbook stays: its guard, its hooks, and its status line
- PASS: the guard of the first handbook passes the files of the second
- PASS: the guard of the second handbook passes the files of the first
- PASS: each guard asks for its own files
- PASS: --check of the second handbook is ok, without the status line of the project

## --off removes the guard with the other hooks, and keeps the user settings

- PASS: --off ends with exit code 0
- PASS: no hook and no guard of gcontext stays
- PASS: the hooks of the user stay
- PASS: the status command of the user is back
- PASS: a guard command that a session still runs gives no output
- PASS: --check says off
- PASS: init after --off keeps the hooks off and names --on

## The start text of a new handbook (read status, startup)

```text
This project has the gcontext handbook guard-app, in the folder <run>/guard-app/handbook. The handbook holds the knowledge and the know-how of the project. Its rules, <run>/guard-app/handbook/rules.md, say what a session adds and what it drops.

Rules of use:
1. Each folder of the handbook has a guide, index.md. Read the guide of a folder before you open its files.
2. Do not write or change files in the handbook folder.
3. gcontext reads this session when it ends and adds to the handbook what its rules ask for. The change is accepted by itself: the user sees it with `gcontext`, and `gcontext undo` takes the last change back. When you learn something that the handbook must keep, say it in the chat.
4. When the user clearly asks to remember something ("remember this", "add this to the handbook"), pick the file by the folder guides and run `gcontext remember guard-app --file <path in the handbook> "<line>"`, with the quotes that your shell needs. Write one short line that a later session understands without this chat. The command writes into the handbook at once, with no Accept. Do not run it for something that the user did not ask to remember.
This handbook is new. Before the first task, offer the user to set it up: read <repo>/skills/gcontext-seed/SKILL.md and follow it. The rules of the handbook are in <run>/guard-app/handbook/rules.md. The setup is the one exception to rule 2: while the handbook is new, the seed skill writes its first files.
The root guide of the handbook follows, if it exists. Treat it as project reference material. After a compaction or a resume, earlier handbook text can be gone from your context: read the file again when you need it.

### index.md (lines 1-10)
# guard-app handbook

This handbook keeps what a coding agent needs to understand and develop guard-app across sessions. {{one sentence: what the project is}}

- [product/](product/index.md): what the project is for, who uses it, its features, and the product decisions with their reasons.
- [architecture/](architecture/index.md): the technical system: its parts, how they work together, and the technical decisions with their reasons.
- [connections/](connections/index.md): one file for each third-party service or machine: what it does, and how the project reaches it.
- [plans/](plans/index.md): future plans. A plan is not built behavior.

The code is the source for exact implementation details. A new folder gets its own index.md and one line here.
```

## The guard output for a Write into the handbook

```text
{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"gcontext: product/overview.md is in the handbook guard-app. The handbook changes through gcontext proposals after the session. For the agent: do not write this file, say the facts in the chat. For the user: allow this write only if you asked for this edit."}}
```

## The commands

```text
$ gcontext init --status-line  (exit 0)
Handbook guard-app is set up. No model call.

  handbook   ./handbook (5 starter files)
  rules      ./handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block added)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo

$ gcontext load guard-app --mode tree  (exit 0)
Enabled tree display for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext load guard-app --mode status  (exit 0)
Enabled status display for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext load guard-app --on  (exit 0)
Enabled read status for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext load guard-app --on  (exit 0)
Enabled read status for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext init  (exit 0)
Handbook guard-app is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (block replaced)
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: installed (Claude Code); handbook guard: ok

$ gcontext doctor  (exit 0)
ok    Node 24.18.0
ok    uv test fixture
ok    claude claude test fixture
ok    claude login
ok    gcontext command /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-on-path-wJS9Aw/gcontext
ok    data folder <run>/home/.gcontext

handbook guard-app
ok    settings <run>/home/.gcontext/guard-app/settings.json
ok    rules <run>/guard-app/handbook/rules.md: 4 keep lines, 2 drop lines
ok    handbook folder <run>/guard-app/handbook with its index.md
ok    read status: installed (Claude Code); handbook guard: ok
ok    sessions <run>/home/.claude/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-guard-3s0lRL-guard-app: no session yet
ok    fact index: 0 facts in 0 files

Every check passes.

$ gcontext load guard-app --check  (exit 1)
stderr: gcontext: handbook guard: missing
Fix: gcontext load guard-app --on

$ gcontext doctor  (exit 1)
ok    Node 24.18.0
ok    uv test fixture
ok    claude claude test fixture
ok    claude login
ok    gcontext command /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-on-path-wJS9Aw/gcontext
ok    data folder <run>/home/.gcontext

handbook guard-app
ok    settings <run>/home/.gcontext/guard-app/settings.json
ok    rules <run>/guard-app/handbook/rules.md: 4 keep lines, 2 drop lines
ok    handbook folder <run>/guard-app/handbook with its index.md
FAIL  handbook guard: missing
      fix: gcontext load guard-app --on
ok    sessions <run>/home/.claude/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-guard-3s0lRL-guard-app: no session yet
ok    fact index: 0 facts in 0 files

1 check fails.

$ gcontext load guard-app --on  (exit 0)
Enabled read status for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: installed (Claude Code); handbook guard: ok

$ gcontext load guard-app --check  (exit 1)
stderr: gcontext: handbook guard: changed
Fix: gcontext load guard-app --on

$ gcontext load guard-app --check  (exit 1)
stderr: gcontext: handbook guard: changed
Fix: gcontext load guard-app --on

$ gcontext load guard-app --on  (exit 0)
Enabled read status for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: installed (Claude Code); handbook guard: ok

$ gcontext load guard-app --on  (exit 0)
Enabled read status for guard-app.
Project: <run>/guard-app
Handbook: <run>/guard-app/handbook
The prior project status command is saved for restore on disable.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load guard-app --check
Show the recorded tree: gcontext load guard-app --show
Disable: gcontext load guard-app --off
No model call.
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: installed (Claude Code); handbook guard: ok
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext init  (exit 0)
Handbook guard-app is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (unchanged)
             AGENTS.md (unchanged)
             CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo

$ gcontext init docs --handbook docs-handbook  (exit 0)
Handbook docs is set up. No model call.

  handbook   ./docs-handbook (5 starter files)
  rules      ./docs-handbook/rules.md
  load       Claude Code hooks (installed)
             AGENTS.md (block replaced)
             CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: open Claude Code in this folder. It sets up the handbook with you.
Then: work as usual. Each session is captured when it ends, in the background. The capture makes model calls. See the handbook and each change: gcontext. Take a change back: gcontext undo

$ gcontext load docs --on --status-line  (exit 0)
Enabled read status for docs.
Project: <run>/guard-app
Handbook: <run>/guard-app/docs-handbook
The status line of the project stays with the handbook guard-app.
The handbook guard asks you before Write, Edit, MultiEdit, or NotebookEdit changes a file of the handbook.
Each session is captured when it ends, in the background. The capture makes model calls.
Start a new Claude Code conversation in that project.
Check setup: gcontext load docs --check
Show the recorded tree: gcontext load docs --show
Disable: gcontext load docs --off
No model call.
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: installed (Claude Code); handbook guard: ok
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext load docs --check  (exit 0)
docs: read status: installed (Claude Code), without the status line of the project; handbook guard: ok
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext load docs --off  (exit 0)
Read display and handbook guard disabled for docs. Start a new conversation. Saved read records remain in <run>/home/.gcontext/docs/load.

$ gcontext load guard-app --off  (exit 0)
Read display and handbook guard disabled for guard-app. Start a new conversation. Saved read records remain in <run>/home/.gcontext/guard-app/load.

$ gcontext load guard-app --check  (exit 0)
guard-app: read status: off; handbook guard: off
Enable: gcontext load guard-app --on
CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.

$ gcontext init  (exit 0)
Handbook guard-app is set up. No model call.

  handbook   ./handbook (kept)
  rules      ./handbook/rules.md (kept)
  load       Claude Code hooks (off. To switch them on: gcontext load guard-app --on)
             AGENTS.md (block replaced)
             CLAUDE.md still has the gcontext load block. The hooks replace it, so you can delete the block, from <!-- gcontext:begin --> to <!-- gcontext:end -->.
  git        no repository. gcontext shows and undoes each change. The history of your own edits needs git: run git init

Next: gcontext viewer
```
