# The easy init: the 14 cases

`npm run e2e:init` (tests/e2e/init-defaults.ts) writes this file. Cases 1 to 9 prove the nine ways the easy init can fail. Cases 10 to 13 prove the init part of the first session setup: the short output and the setup line. Since the agent only reads the handbook, init installs the Claude Code hooks and writes no CLAUDE.md block (cases 1, 3, 4, 7, 10 to 12, and 14).
Each command is the real `gcontext` (node bin/gcontext.js) in a temporary run folder `<run>`, with its own home folder `<run>/home` (`~` in the output) and data folder `<run>/home/.gcontext`. No model call.

Result: 0 of 14 cases pass, 12 of 44 checks pass.

| Case | Result |
| --- | --- |
| 1. The folder name is not a valid handbook name | FAIL |
| 2. The name already belongs to the handbook of another project | FAIL |
| 3. The project already has a handbook folder with files, and no settings point to it | FAIL |
| 4. A second init in the same project, with no flags | FAIL |
| 5. A second init in a project of the old form, with an outside handbook | FAIL |
| 6. The current folder is the home folder or / | FAIL |
| 7. An old CLAUDE.md block and an old AGENTS.md block with an absolute path, after a second init | FAIL |
| 8. The read status with a handbook inside the project | FAIL |
| 9. The fact index and the capture with a handbook inside the project | FAIL |
| 10. The short output of init | FAIL |
| 11. A new handbook gets the setup line | FAIL |
| 12. After the setup, the setup line goes | FAIL |
| 13. The package reader | FAIL |
| 14. AGENTS.md is a link to CLAUDE.md | FAIL |

## 1. The folder name is not a valid handbook name

Expected: Init makes it valid, or stops with a message that asks for gcontext init <name> when nothing valid is left.

- FAIL: `My App` gives the name my-app, with exit code 0
- FAIL: the state folder is ~/.gcontext/my-app, and settings.json names the project and <project>/handbook
- FAIL: the starter handbook is in <project>/handbook
- FAIL: init installs the Claude Code hooks with the guard, and creates no CLAUDE.md
- FAIL: AGENTS.md names handbook/index.md
- FAIL: `.hidden` gives the name hidden
- FAIL: `___` stops with exit code 1 and asks for gcontext init <name>
- PASS: `___` writes nothing

`<run>/home/projects/My App$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`<run>/home/projects/.hidden$ gcontext init --no-load` (exit 2)

Standard error:

```
gcontext: --no-load needs a value.
```

`<run>/home/projects/___$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 2. The name already belongs to the handbook of another project

Expected: Init stops with no write, names the other project, and asks for gcontext init <other name>.

- FAIL: init stops with exit code 1
- FAIL: the message names the other project and asks for gcontext init <other name>
- PASS: nothing is written

`<run>/home/projects/other/my-app$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 3. The project already has a handbook folder with files, and no settings point to it

Expected: Init stops with no write. The message says: use --handbook handbook to use that folder, or --handbook <dir> for another one.

- FAIL: init stops with exit code 1
- FAIL: the message names --handbook handbook and --handbook <dir>
- PASS: nothing is written
- FAIL: init --handbook handbook uses the folder and keeps its file
- FAIL: the hooks are installed for a folder with no root index.md, and no CLAUDE.md is written

`<run>/home/projects/has-handbook$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`<run>/home/projects/has-handbook$ gcontext init --handbook handbook` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 4. A second init in the same project, with no flags

Expected: Init uses the saved handbook. It changes nothing else.

- FAIL: init ends with exit code 0 and says the handbook and the rules are kept, with no settings line
- PASS: settings.json and rules.md are the same, byte for byte
- PASS: CLAUDE.md, AGENTS.md, and the handbook files are the same
- FAIL: the hooks and the AGENTS.md block are already there, and the project settings are the same

`<run>/home/projects/My App$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 5. A second init in a project of the old form, with an outside handbook

Expected: Init keeps that handbook. It does not make a new handbook/ folder.

- FAIL: the old form with the three values still works
- FAIL: its AGENTS.md block keeps the absolute path
- FAIL: init in the project with no flags ends with exit code 0
- FAIL: the case stopped: ENOENT: no such file or directory, open '<run>/home/.gcontext/old-form/settings.json'

`<run>$ gcontext init old-form --project <run>/home/projects/old-form --handbook <run>/home/gcontext-handbooks/old-form` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`<run>/home/projects/old-form$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 6. The current folder is the home folder or /

Expected: Init stops: "Run gcontext init in the folder of a project."

- FAIL: in the home folder, init stops with the message
- FAIL: in /, init stops with the message
- PASS: nothing is written

`<run>/home$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`/$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 7. An old CLAUDE.md block and an old AGENTS.md block with an absolute path, after a second init

Expected: Init leaves CLAUDE.md as it is and prints one line: the block is no longer needed. The AGENTS.md block gets the new form, once.

- FAIL: the second init installs the hooks and prints the line about the old CLAUDE.md block, once
- PASS: CLAUDE.md is not changed: gcontext does not remove the block
- FAIL: the second init replaces the AGENTS.md block
- FAIL: the AGENTS.md block has the relative path and not the absolute one
- PASS: one block, and the text before it stays
- FAIL: a third init leaves the AGENTS.md block as it is

`<run>/home/projects/legacy$ gcontext init --no-load` (exit 2)

Standard error:

```
gcontext: --no-load needs a value.
```

`<run>/home/projects/legacy$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`<run>/home/projects/legacy$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 8. The read status with a handbook inside the project

Expected: gcontext load <name> --on finds the reads of the handbook files as today.

- FAIL: the case stopped: ENOENT: no such file or directory, open '<run>/home/projects/My App/.claude/settings.local.json'

## 9. The fact index and the capture with a handbook inside the project

Expected: They read only the handbook folder, not the code of the project.

- FAIL: the case stopped: The handbook my-app has no settings.json (<run>/home/.gcontext/my-app/settings.json). Run gcontext setup in the project folder.

## 10. The short output of init

Expected: A new project gets the short form of the plan: the handbook, the rules, the load, and the next step. --no-load says that the load is not written.

- FAIL: the output is the short form, line for line
- PASS: init creates no CLAUDE.md and no AGENTS.md in a project that has neither
- PASS: the details are not in the output: the state folder, settings.json, the reader, since, and the model name
- FAIL: with --no-load, the load line says that the load is not written, and there are no hooks
- FAIL: with --no-load, the next step asks the agent to run the seed guide, not to open Claude Code

`<run>/home/projects/short-form$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

`<run>/home/projects/no-load$ gcontext init --no-load` (exit 2)

Standard error:

```
gcontext: --no-load needs a value.
```

## 11. A new handbook gets the setup line

Expected: The root index.md holds a {{...}} blank, so the start text of the hooks has the setup line, and AGENTS.md gets it as the last line of the block. No CLAUDE.md.

- FAIL: init ends with exit code 0, installs the hooks, and AGENTS.md gets the block
- FAIL: the root index.md holds the blank
- FAIL: the case stopped: ENOENT: no such file or directory, open '<run>/home/projects/setup-line/.claude/settings.local.json'

`<run>/home/projects/setup-line$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 12. After the setup, the setup line goes

Expected: The blank of the root index.md is filled by hand. The start text has no setup line at once. A second init replaces the AGENTS.md block with no setup line and keeps the markers. A seed that removes only the setup line leaves the same block.

- FAIL: the case stopped: ENOENT: no such file or directory, open '<run>/home/projects/setup-line/.claude/settings.local.json'

## 13. The package reader

Expected: The next step does not say open Claude Code. It names the inbox of the session packages.

- FAIL: init ends with exit code 0
- PASS: the output has no open Claude Code line
- FAIL: the next step asks the agent to run the seed guide, then names the inbox and the viewer

`<run>/home/projects/packages$ gcontext init --reader package` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```

## 14. AGENTS.md is a link to CLAUDE.md

Expected: Init writes no block into the linked file, because that file is CLAUDE.md. The hooks carry the load.

- FAIL: init installs the hooks and says that AGENTS.md is a link with no block
- PASS: CLAUDE.md is not changed

`<run>/home/projects/linked$ gcontext init` (exit 2)

Standard error:

```
gcontext: gcontext has no command init. See gcontext --help.
```
