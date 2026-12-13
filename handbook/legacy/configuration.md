# Configuration: the full reference

The current user page is [Configuration](../../manual/configuration.md).

Each handbook has a state folder: `~/.gcontext/<name>/`, or `$GCONTEXT_DATA_DIR/<name>/`. You edit `settings.json` in it. gcontext owns the other files. The rules are in the handbook folder, `handbook/rules.md`, so git brings them to each clone. A handbook of before 2026-11-23, or one that the viewer made, has `rules.md` in the state folder.

| File | What it decides | Who reads it |
| --- | --- | --- |
| `rules.md` | What a session adds to the handbook, what it drops, and how the proposal writes. | the extraction, the proposal |
| `settings.json` | The handbook folder, the reader, the start time, and the model. | every command and the viewer |
| The `index.md` guide of each handbook folder | What the folder holds and where new information goes. | the extraction, the proposal, and the agent |

The next run reads a change. You do not need a restart or a build. `gcontext init` makes the fact index of a new handbook. After the first index, a capture updates the fact index when handbook files change. A folder guide change updates its group. A `rules.md` change alone needs no index update.

The page **Rules** of the viewer shows `rules.md`, and you can change it there: see [Change the rules in the viewer](#change-the-rules-in-the-viewer). The Settings dialog of the viewer shows `settings.json`, and the page **Handbook** shows the folder guides with the other files. Change these in your editor, then press Refresh.

## rules.md

`gcontext init` writes it from [templates/rules-project.md](../../templates/rules-project.md), or copies the file of `--rules`. It is in the handbook folder, but it is no handbook file: the fact index, the load, and the proposals leave it out. Run `gcontext init` in the folder of the project: the name is the name of the folder, and the handbook is `<project>/handbook/`. `gcontext init <name>` and `--handbook <dir>` change them.

```markdown
# Rules of the handbook myproject

Agents: the coding agents that develop myproject.
Purpose: keep what a later development session needs to understand the product and the system.

## Keep

- product-decision: A product decision, with its reason.
- connection: A third-party service: what it does and how the project reaches it.

## Drop

- code-path: An exact file path, function name, or code detail.
- task-steps: How one task was done.

## Writing

- A new subject gets its own file, with headings, lists, and tables.
- Never write a fact ID in the text.

## Folders

### product/

- keep: Product decisions, their reasons, and confirmed product behavior.
- drop: Work status and implementation investigation.
```

- **The text at the top:** the purpose and the agents of the handbook. The model reads it with the session.
- **`## Keep`:** one line for each kind of information to keep: `- <id>: <one sentence>`. Each piece that the extraction keeps names its Keep line.
- **`## Drop`:** one line for each kind to drop, in the same form. Each dropped item names its Drop line. A Drop line wins over a Keep line.
- **`## Writing`:** how the proposal writes into the handbook files: one list item for each rule. The proposal reads the rules as sentences, one after the other.
- **`## Folders`:** optional rules for shortlist capture. Add one `### <folder path>/` heading for each folder. Add `- keep: <text>`, `- drop: <text>`, or both under it. Other capture modes ignore this section.
- An ID must not repeat. Do not use an ID that looks like a piece type (`fact`, `decision`, `rule`, `open`, `outcome`, or `plan`): the model can confuse the two. Use `future-plan`, not `plan`.
- Do not use the ID of a line of gcontext: `in-handbook`, `secret`, or `data-elsewhere`.
- gcontext reads only this form. When it cannot read `rules.md`, for example for a line with the ID of a line of gcontext or for text under `## Writing` that is not a list item, it gives a message with the problem and its fix. Until you fix the file, a capture stops before any model call, and `gcontext doctor` shows the message as a FAIL line.

### The lines of gcontext

Every capture of every handbook also reads [src/gateway/extraction/gcontext-rules.md](../../src/gateway/extraction/gcontext-rules.md). It is the same for every handbook. Do not copy it into `rules.md`. A `rules.md` cannot remove it.

- Three Drop lines: `in-handbook` (knowledge that the handbook already holds), `secret` (a key, a password, or a value of an env file), and `data-elsewhere` (data that lives in another system, such as a database, Notion, or Stripe: the handbook keeps how to reach it, not the data). They come first in the Drop lines of the extraction, before the Drop lines of `rules.md`. A dropped item can name them.
- Two sentences for the extraction: "Keep the lesson of the session, in the fewest pieces. A drop line wins over a keep line."

### Change the rules in the viewer

The page **Rules**, tab **This handbook**, shows what `rules.md` says. First the purpose, as a sentence. Then the steps of a capture, from top to bottom: A session ends, Keep or drop (What it keeps and What it drops), How it writes, and The handbook. Each line shows its name and its text. The name is the ID with spaces.

- Click a line to change its text in place. Save writes `rules.md`. Close drops the change. Remove takes the line out with its text. A Writing line works the same, with no name.
- **Add**, at the end of each list, makes a new line. A name is small words with hyphens, for example `task-steps`. The page refuses a name that is there already, or the name of a line of gcontext.
- **Edit the file** opens the whole `rules.md`. On the right, the page shows what gcontext reads of it as you type: the purpose, the lines, Writing, a line that it skips, and each problem that it refuses, with its fix. Save (Cmd+S or Ctrl+S) writes the file. Cancel (Esc) drops the changes.
- The lines of gcontext show first in What it drops, with a lock. You cannot change them here.
- When gcontext cannot read `rules.md`, the page shows its message and one button, **Edit**, in place of the steps.
- The page asks before a switch of tab or page drops a change that is not saved.
- A save writes a new file and renames it over `rules.md`, so a crash never leaves half a file. The save is refused, and the file stays as it was, in these cases: a capture runs; `rules.md` changed in another place since the page read it (press Reload); or gcontext cannot read the new text, because it refuses the form, an ID is there twice, there is no Keep line, or a list line of Keep or Drop is not a line.
- The next capture reads the saved rules. No build is needed.

**Since <date>**, in the head of the page, opens the versions of `rules.md`. A version is a text that captures read, with the date of its first capture, the number of its captures, and what changed since the version before. The current rules come first. Rules that no capture read yet say "no capture yet". A capture keeps the rules that it read. An older version that gcontext cannot read says "An older form of the rules.", and the version after it says "Changed the form of the rules."

**Examples**, in the head of the page, is off at the start. It shows only when the handbook has captures. On, each line shows how many items it took. A line counts only in the captures whose saved lines had that line. A line that no such capture had says "new". An open line shows its last 3 items. An item that the code of gcontext refused, for example a quote that is not in the session, counts for no line.

## settings.json

```json
{
  "handbook": "/Users/me/code/myproject/handbook",
  "reader": { "name": "claude-code", "project": "/Users/me/code/myproject" },
  "since": "2026-10-31T10:00:00.000Z",
  "model": "sonnet",
  "grouped": true,
  "exclude": ["rules.md"],
  "protect": [],
  "rules": "/Users/me/code/myproject/handbook/rules.md"
}
```

| Key | Meaning | Default |
| --- | --- | --- |
| `handbook` | The absolute path of the handbook folder. | `<project>/handbook`, or `--handbook` of init |
| `reader` | `{ "name": "claude-code", "project": <project folder> }`, or `{ "name": "package", "location": <inbox folder> }`. See [agents.md](agents.md). | `claude-code` |
| `since` | Claude Code: capture messages at or after this time. Older messages can supply context. Packages: hide sessions that start before this time. `gcontext capture <session> --before-since` takes an older session, and `gcontext inbox --before-since` lists them. | the time of init |
| `rules` | The absolute path of the rules file, for example `handbook/rules.md` in the project. A rules file in the handbook folder is always excluded. `init` writes the key for a new handbook. | `rules.md` of the state folder |
| `review` | `true`: each proposal waits for Accept. `false`: gcontext accepts each capture by itself. With this key or the key `rules`, the hooks of the project capture each session when it ends, in the background, and the next session starts with one line that says what changed. Run `gcontext load <name> --on` after you add the first of these keys. `gcontext log <name>` shows the captures, and `gcontext undo <name>` takes the newest change back. | no key: accept by itself with the key `rules`, else review |
| `model` | The model of every call of this handbook: Preanalyse, extraction, proposal, and the Claude build of the fact index. | `sonnet` |
| `grouped` | `true`: one proposal call sees all the pieces of a session, so it can write one organized file. `false`: one call for each piece. | `true` |
| `exclude` | Handbook paths that gcontext does not read or change: a file, a folder that ends with `/`, or `*.<ext>`. | `[]` |
| `protect` | Regular expressions. A proposal cannot change or remove a line that matches one. It can only add next to it. | `[]` |
| `capture` | `"steps"`: the decision model Jev chooses what to keep (Select), compares it with the handbook (Compare), and chooses where it goes (Place). Then one Claude call writes the change (Write). `"two-calls"`: one Claude call for the extraction and one for each group of the proposal. `"shortlist"`: code scores the passages of the session against the folders, two Jev passes choose the lasting items and one folder, then the Compare and Write of `"steps"` make the proposal in that folder. `"filter"`: Jev first removes the blocks of the session that a later session does not need, then the two-call capture runs on what is left. A request of the owner (Ask the handbook) keeps its own path. | `"two-calls"` |
| `factIndex` | How the fact index gets its entries. `"code"`: one entry for each line of information of a file, with no model call. `"claude"`: one Claude call for each changed part, as before 2026-11-18. A change makes the next build or capture build the whole index again: by code in seconds, or with Claude calls. | `"code"` |

Two advanced keys exist. `init` does not write them. `evidence` sets the kinds of session part that a Keep line needs. `effort` sets the effort level of the proposal calls.

### The filter capture

The filter capture splits the session into blocks: paragraphs, list items, table rows, and code blocks. Jev answers keep, drop, or defer for each block, and a block stays when its keep probability is 0.3 or more. The messages that the person typed stay whole. The extraction call gets the rest. The proposal is the same as in the two-call capture. If Jev fails, for example with no key or an HTTP error, the extraction call gets the full session, and the capture says why. The capture folder holds `filter/blocks.json` (each block with its choice) and `filter/source.json` (what the extraction call got).

### The steps capture

The steps capture needs the Jev key in the environment of gcontext: `JEV_API_KEY` (or `TYPESAFE_API_KEY`). Keep it in an env file outside the repository. With no key, a capture uses the two-call capture and says so in its result. gcontext never prints or saves the key.

A passage that Jev cannot decide stays pending: a low-confidence choice, a mixed passage of one sentence, a Compare or Place answer that needs more context, or no destination. A pending passage is not written. The capture shows it with its text and why: in the discards of the capture, in the proposal, and in the output of `gcontext capture`. Each capture writes `measures.md` in its capture folder: the Claude tokens, the Jev tokens, the time, and the fact index check (`code` or `claude`, with its Claude tokens and calls), one line each. To switch a handbook back, set `"capture": "two-calls"` in its `settings.json`.

### The shortlist capture

The shortlist capture ignores tool parts. It stops automated Claude Code runs before any call. It scores the other passages against the stored fact vectors of folders at depth 1 and 2. It also uses the optional folder keep and drop rules. Jev checks the best passages, then chooses the lasting items and their folder. Compare and Write can change only files in that folder, or add a file in it.

The capture stops with no Claude call when nothing scores high enough, Jev keeps nothing, or no folder fits. A Jev failure stops with an error. With no Jev key, the capture uses the two-call path and says why. The capture folder holds its records in `shortlist/`.

## Folder guides

Each folder of the handbook has an `index.md`. It says what the folder holds, one line for each file, and where new information goes. The proposal follows it. For example, this line of a `product/index.md` made the proposal write a new file for a new feature:

```
A feature with many facts gets its own file in this folder, and one line in this guide.
```

To change where information goes, change the guide. A guide gives no facts to the fact index.

The guides of a new handbook come from [templates/handbook/](../../templates/handbook/). The root `index.md` starts with the blank `{{one sentence: what the project is}}`, and each guide lists `(none yet)`. While the root `index.md` holds a `{{...}}` blank, the handbook is new. Then the start text of the Claude Code hooks and the `AGENTS.md` block have a setup line, and the guard lets writes into the handbook through. The agent offers to set up the handbook with the seed skill ([skills/gcontext-seed/SKILL.md](../../skills/gcontext-seed/SKILL.md)). The seed fills the file lists, then fills the blank of the root `index.md` as its last write. After that write, the start text has no setup line, and the guard asks before each write into the handbook. The seed also removes the setup line from the `AGENTS.md` block. If you fill the blank by hand, run `gcontext init` again in the project: it writes the `AGENTS.md` block without the setup line.

## Displays of the Handbook page

The page **Handbook** of the viewer shows the files of the handbook in one display. The **Display** button next to the title opens the menu. The built-in displays are Branches (the default: the whole handbook as a tree from left to right, with a settings row for the files, the levels, the names, and the order; a click on a folder opens or closes it and puts its branch in the light; see [Folder visuals](#folder-visuals)), Map (one tile for each file, sized by its size), Tree (the folders as an outline), Columns (one column for each folder level), Recent (by the day of the last change), and Folders (a card for each folder). **Find a file** filters every display. A click on a file opens it in the file panel. The address holds the display, so a link opens the same display. **Change** opens a dialog. Write what you want to change and use **Propose changes** to start a proposal for review in Sessions. See [Ask the handbook](how-it-works.md#ask-the-handbook).

You can add your own display. Click **New display** in the menu. Copy the instructions, and give them to an AI with your idea, or write the code yourself. The code is one React component named `Display`, in JSX, with no imports. Give it a name, paste the code, and click **Add this display**. The viewer compiles the code in the browser. An error shows under the button, and nothing is saved. A display only shows the handbook. It does not change it.

Your displays are saved in the state folder, in `displays/<id>.json`, one file for each display. They are not in the handbook, because a display is for you, not for the agent. Each handbook has its own displays. The × on a tile removes the display.

### Folder visuals

Branches can show a small picture for each folder of the first three levels. Click a folder to open it and put its branch in the light: the panel on the right shows its picture, a short caption, and its subfolders. Click **Generate visual representation**. gcontext reads the titles, headings, and first lines of the files in the folder and its subfolders (about 8,000 characters), and asks the decision model Jev one question. Jev picks one part from a fixed list of drawn parts. No model draws or writes anything.

- A top folder gets a base, for example a ticket or a connector. Its caption is the topic of the base.
- A subfolder gets an addition on the face of the base of its parent. A sub-subfolder gets a second addition as a corner badge. The caption is the prefix of the newest addition and the topic of the base, for example "Setting up service connections".
- A deeper folder shows the plain folder sign.
- A subfolder needs the picture of its parent first. Generate makes the picture of the selected folder only.
- A weak pick gives the fallback: a box for a base below 0.4, no addition below 0.3.

Generate needs the Jev key in the environment of the viewer server (`JEV_API_KEY` or `TYPESAFE_API_KEY`). Without it, the panel shows an error. Opening the handbook makes no call. **Generate again** makes a new picture with the current contents. The pictures are saved in the state folder, in `folder-visuals.json`, not in the handbook. The setting **Visuals** of Branches shows or hides them.

## Environment

| Variable | Meaning |
| --- | --- |
| `GCONTEXT_DATA_DIR` | The data folder. Default `~/.gcontext`. |
| `GCONTEXT_MODEL_PROVIDER` | `claude` (default), `anthropic` or `openrouter` (the API with the key `ANTHROPIC_API_KEY` or `OPENROUTER_API_KEY`), or `replay`. The E2E test also uses `stub`. With `stub` or `replay`, the steps capture makes no Jev call: it uses the two-call capture. |
| `JEV_API_KEY`, `TYPESAFE_API_KEY` | The key of the decision model Jev, for the steps capture, shortlist capture, and folder visuals. Only from the environment. |
| `GCONTEXT_JEV_PROVIDER` | `jev` (default) or `stub`, a test aid of the E2E proof with the fixed answers of `GCONTEXT_JEV_STUB`. |
| `GCONTEXT_ANSWERS` | For `replay`: the folder of the recorded answers. |
| `GCONTEXT_RECORD` | Saves each answer of a live run in this folder, in the form that `replay` reads. |
| `GCONTEXT_CLAUDE_HOME` | The home folder that holds the Claude Code login, when `HOME` is another folder. The E2E test uses it. |
| `GCONTEXT_ROW_CACHE` | `off` reads every Claude Code record again at each session list, with no use of `<state folder>/cache/`. Default: on. The cache holds the parts of a session row that come from the record file only, and a changed file is read again. |
| `GCONTEXT_NO_OPEN` | `1`: `gcontext` with no word prints the address of the page and opens no browser. |
| `GCONTEXT_HOSTS` | For `gcontext serve`: the host names that the viewer accepts besides localhost, separated by commas, for example the tailnet name of the server. Default: none. See [server.md](server.md). |

## What you cannot change yet

The prompts of the Preanalyse, the extraction, the build, and the proposal, and the lines of gcontext, are `.md` files of gcontext, next to its code, and are the same for every handbook. They fix the answer format, the five piece types, and the quotes. They also hold some judgment, for example what the extraction counts as one piece. See [limits.md](limits.md).

The tab **How it works** of the page **Rules** shows the loop: Setup, Load, Session, Preanalyse, Extraction, Proposal, Review, and Fact index. A dot marks the steps that read your rules. A click on a step shows what it does, what it reads, its result, its calls, and each file that it reads, with its path: the prompts, the reader texts, the templates, the seed skill, the start text, the guard text, and the `AGENTS.md` block. Read shows a file as a page. Each blank is a mark, and your rules show in place. Raw shows the exact text of the file. On Extraction, **Last call** opens the newest capture with a saved Extraction prompt. **Model calls** opens with **Extract changes** selected and its saved prompt visible. The link appears when a prompt is available. On Proposal, **Last call** opens the most recent saved proposal input, including a retry that read the full files. On Preanalyse, the link opens the saved input of the latest available attempt. On Fact index, the link opens the saved build input for the files being indexed.

## Remove gcontext from a project

Run `gcontext remove` in the project. It takes out the hooks and the gcontext blocks of `AGENTS.md` and `CLAUDE.md`, and moves the state folder to `~/.gcontext/.removed/`. It deletes nothing and does not touch the handbook folder. `gcontext off` takes out the hooks only, and `gcontext on` puts them back.

`remove` works for a Claude Code handbook. For a package handbook, delete the block between `<!-- gcontext:begin -->` and `<!-- gcontext:end -->` in `AGENTS.md` and `CLAUDE.md` of the project, and move the state folder away.
