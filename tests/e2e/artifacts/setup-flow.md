# Setup flow proof

Repeat with `node tests/e2e/setup-sandbox.mjs run e2e:setup`.

Temporary home, fake agent executables, the real helper started on demand, model runner set to stub.

Fixture: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-WIhxPc

- Passed. An unreadable document at Start gives INTERNAL_START and writes no log

## Internal Start stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 1 of 5 · Start**

gcontext hit an error that it does not know. Nothing was installed and nothing changed.

**What to do:** Reply **retry** and I try again. If it stops here again, save this error in a file: `EACCES: permission denied, open '/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-WIhxPc/HOME/Documents/marketing-agent/README.md'` Open an issue at https://github.com/bleak-ai/gcontext/issues and attach this file.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. Start names the install only when the agent just made it
- Passed. Start says where it writes, where gcontext keeps its data, and how to remove it
- Passed. Start names the preset and its four folders
- Passed. The guide shows marked person text and answers questions without a secrecy rule

## gcontext setup

~~~~text
--- show this to the person, word for word ---
**gcontext setup · step 1 of 5 · Start**

I'll make a `handbook/` folder in this repo from your docs (16 documents, about 196 words). After that, each finished session adds what it learned, so the handbook stays current without work from you.

The handbook starts with the folders of the code repo preset: product, architecture, connections, plans. A folder is made only when it gets its first page. Your docs can add other folders.

- **In this repo:** I write in `handbook/`. If `CLAUDE.md` and `AGENTS.md` are the same file through a link, I also add one handbook load note to that file. Your other files don't change.
- **On this computer:** a small helper that runs after each session, settings in Claude Code and Codex that start it, and a status line in Claude Code with the score of your notes. gcontext keeps its data in `~/.gcontext`. `gcontext uninstall` removes all of it.
- **Cost:** one short test call now. Then a few model calls after each finished session, on your own Claude Code or Codex.

This takes about 5 minutes. You can leave it running. If Claude Code asks to allow `gcontext setup` commands or new files in `handbook/`, allow them for this session.

Reply **yes** to start.
--- end ---
--- for you ---
When the person replies yes, write this line in the chat, then run "gcontext setup yes" with a timeout of 3 minutes:
**Step 2 of 5 · Connect.** I'm installing the helper and testing it. This takes about 5 minutes. macOS may ask to let the app that runs your agent open your Documents folder: click Allow.
If the reply is not a clear yes or no, write this line and end your turn:
Nothing has changed. Reply **yes** when you want to start.
If the person says no, run "gcontext setup stop".
Then: end your turn.
~~~~

## gcontext setup stop

~~~~text
--- show this to the person, word for word ---
Setup did not start. Nothing was installed and nothing changed.
--- end ---
Then: end your turn.
~~~~
- Passed. The first command and declining leave the project and data folder untouched

## gcontext setup yes

~~~~text
--- show this to the person, word for word ---
**Step 2 of 5 · Connect: done.** The helper is installed. Test with Claude Code: passed. Test with Codex: passed.
**Step 3 of 5 · Read.** I'm reading 16 documents and 3 memory notes, about 223 words. Files that the app itself reads stay as they are.
--- end ---
--- for you ---
Setup is at step 3 of 5. Do steps 3, 4 and 5 now, in this turn. Do not wait for the person.

gcontext made the start of the handbook in handbook/: index.md, rules.md, and references/setup-report.md with one table row for each file below. index.md lists the folders of the code repo preset. None of them exists yet. Do not edit rules.md. Do not create anything in handbook/references/ except what you fill in setup-report.md: gcontext makes the copies there itself.

## The files

Memory notes are in: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-proof-WIhxPc/CLAUDE_CONFIG_DIR/projects/-private-var-folders-72-vmspb0xd0412b4p5f8q03m400000gn-T-gcontext-proof-WIhxPc-HOME-Documents-marketing-agent/memory
    8  AGENTS.md
   10  README.md
    6  docs/guide.md
    9  docs/index.md
    6  docs/research.md
    6  docs/v2.md
    7  docs/v3.md
  103  notes.txt
    2  old.html
    6  prompts/0.md   mentioned in app.mjs:1
    6  prompts/1.md   mentioned in app.mjs:1
    6  prompts/2.md   mentioned in app.mjs:1
    6  prompts/3.md   mentioned in app.mjs:1
    6  prompts/4.md   mentioned in app.mjs:1
    2  review.html
    7  src/index.md
    9  memory: 0.md
    9  memory: 1.md
    9  memory: 2.md

## Step 3: read

Read every file of the list, whole. Read the memory notes at the paths shown. Do not change them.
Read code only for two things: to see if the program reads a file of the list, and to check a statement that a document makes about how the product works today.

Then decide the kind of each file. Write it in the table of handbook/references/setup-report.md:

- current: the document says how things are now, why, or what is planned. Its knowledge goes into handbook pages. "Now in" names those pages.
- old: an earlier version. A newer document, a later decision or the code replaced it. "Now in" names the page that holds the subject today. Still carry over the parts that are still true. A version number alone proves nothing: check the code or a later decision.
- raw: raw material, for example research notes, logs, transcripts. Its conclusions go into a page. "Now in" names that page.
- stays: the file is not brought in. Use it when the program reads the file (a prompt, a template, data), when it is not knowledge about this project, when agent rules tell agents to open exactly this file, or when you are not sure. Every .html file is "stays": describe a prototype in a page and link the file. "Now in" stays empty. The note says why.

When you are not sure what a file is, choose stays. Never ask the person.
README files and agent rule files (AGENTS.md, CLAUDE.md and the like) are current: write their knowledge into pages. They keep their job and nobody removes them.
A memory note is current or stays. Personal preferences that are not about this project are stays.

## Step 4: write

First write this line in the chat:
**Step 4 of 5 · Write.** I'm writing the handbook pages now. You can watch them appear in handbook/.

Write the pages in handbook/ with your file tools. The goal: a new person or agent reads handbook/index.md, follows one link, and finds what they need, in full. The old documents are then not needed any more.

- Organize by purpose, not by old document. One subject is one page. Several documents about one subject become one page. One document about three subjects becomes three pages.
- Move knowledge, do not summarize it. A page keeps every fact, number, name, limit and reason of its documents. Leave out only repetition and what is no longer true.
- Write what is true now. When documents disagree, the code and the latest explicit decision decide. Keep the reason of each decision, and its date when the document gives one.
- A plan is work that is not built. Check the code: when a "plan" is built, it is product or architecture, not a plan.
- For raw material, write the conclusions that the project uses, and link the copy for the detail: references/originals/<path of the document>.
- Never write a password, a key or a token. Say where it is stored.
- The folders of the code repo preset:
  - product/: what the project is for, who uses it, its features, and the product decisions with their reasons.
  - architecture/: the technical system: its parts, how they work together, and the technical decisions with their reasons.
  - connections/: one page for each third-party service or machine: what it does, how the project reaches it, and its rules. A page names the env value that holds a secret, never the secret.
  - plans/: future plans. A plan is not built behavior. When a plan is built, its facts move to the folder of their subject.
  Make a folder only when you write its first page. Do not make an empty folder. Add a folder with a plain name when the project has a body of knowledge that fits none of them, for example research/ or how-to/. No "and" in a name.
- Every folder that you make has an index.md: what the folder holds, one line for each page (what it holds and when to read it), and where new information goes. A page has at most about 1,500 words: split a longer one by subject.
- handbook/index.md: replace the placeholder in curly braces with one sentence that says what the project is. For each folder that you made, turn its line into a link and take out "(no pages yet)", like this: - [product/](product/index.md): what the project is for. Leave the line of a folder that you did not make as it is. Add one line for each folder outside the list.
- Links between pages are relative Markdown links. Do not link to a document that is current, old or raw: link to its copy in references/originals/ or to the page that replaced it.

Then fill the table in handbook/references/setup-report.md: for each row the kind, "Now in" (page paths from handbook/, separated by commas) and one sentence as the note. Under "## Open points", list what you could not settle, one line each: what a document says, what the code or another document says. Write "None." when there is nothing.

## Step 5: check

First write this line in the chat:
**Step 5 of 5 · Check.** I'm comparing the handbook with your documents, on this computer.

Run "gcontext setup check" with a timeout of 10 minutes. It tells you what to fix, or it finishes the setup and prints the last message for the person. Fix exactly what it lists, with your file tools, and run it again.
Then: keep working.
~~~~
- Passed. After yes the handbook holds only index.md, rules.md and references/. The brief lists the folders of the preset
- Passed. Handbook setup adds the status line of the check, owned by the receipt, makes the first report and turns the check on
- Passed. Allowing setup between Start and yes passes. Only code hints at documents in a document-only folder
- Passed. The memory folder appears once above the list
- Passed. Git excludes the ignored files. All five prompt paths carry a program hint
- Passed. An interrupted chat receives the brief and its existing pages
- Passed. Stopping leaves written pages in place and the setup sentence resumes the brief

## Structure findings

~~~~text
--- for you ---
references/setup-report.md: Add the missing row for README.md
AGENTS.md: Use current, old, raw or stays.
docs/research.md: product/overview.md has under 100 words. A page that replaces an old or raw document must hold its subject in full.
docs/v2.md: product/overview.md has under 100 words. A page that replaces an old or raw document must hold its subject in full.
index.md: The folder product/ exists now. Make its name in this line a link to product/index.md and take out "(no pages yet)".
product/index.md: The link to product/absent.md does not work. Link a handbook page, or the copy of an old document at references/originals/<its path>.
product/overview.md: Replace the placeholder.
product/overview.md: Remove the value and say where it is stored.
product: Add a line with a link to this page in index.md.
product/overview.md: Add a line with a link to this page in product/index.md.
product/retention.md: Add a line with a link to this page in product/index.md.
Fix these, then run "gcontext setup check" again.
Then: keep working.
~~~~
- Passed. A folder that exists while its root line keeps the mark (no pages yet) is a finding
- Passed. The structure response names each fix and restores the original rules automatically
- Passed. Marking everything old and pointing to a short page fails

## Comparison stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 5 of 5 · Check**

I could not compare the texts on this computer. The first run downloads a small model and needs the internet.

**What to do:** Check the connection. Then reply **retry**.

Done so far: the helper is installed and tested. 16 documents are read. 2 pages are written. Nothing in your repo changed outside `handbook/`.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~

## gcontext setup after comparison retry

~~~~text
--- show this to the person, word for word ---
**gcontext setup · done. Your handbook is ready: `handbook/index.md`**

What happened:

- **Connect**: the helper is installed on this computer. Test with Claude Code: passed. Test with Codex: passed.
- **Read**: 16 documents and 3 memory notes, 223 words.
- **Write**: 2 pages. In product/ (2).
- **Check**: 7 documents are now written into the handbook pages. 2 are kept as old or raw material in `handbook/references/`. 7 files stay where they are, because the app reads them or they are not project knowledge.
- 0 passages have no clear match: look at them in `handbook/references/setup-report.md`.

None of your existing files changed. Setup took 7s. It used 10,120 input and 131 output tokens.

**What to do now:** include `handbook/` in your next commit. Nothing else.

**From now on:** when a session in this repo ends, gcontext adds what matters to the handbook. Your next session starts with a short list of what was added.

**Your score:** after each finished session, gcontext also checks where your notes failed the agent. The status line of Claude Code shows the score. Click view and fix, or type `/gcontext`.

**See your sessions:** type `/gcontext` in any session. It opens the page with every session of this repo and what each one added to the handbook. You can undo an addition there. The page is also at http://127.0.0.1:47800.

**Your old docs** are still where they were. When you want to tidy up, give your agent one of these two messages.

Keep the old docs:

```text
Keep the old documents of this repo. Add this note to AGENTS.md and to CLAUDE.md, and keep their other rules. If only one of the two files exists, change only that one. The note: "Project knowledge lives in handbook/. Start at handbook/index.md. gcontext keeps the handbook up to date after each session. The documents listed under 'Old documents you can remove' in handbook/references/setup-report.md are no longer updated. Do not edit them and do not rely on them."
```

Remove the old docs:

```text
Remove the old documents listed under "Old documents you can remove" in handbook/references/setup-report.md. Each one has an exact copy in handbook/references/originals/. Before you remove a file, check that its copy is identical, and skip the file if it is not. Then fix the links in the files that remain: a link to a removed document must point to the handbook page that the report names for it. Keep every file listed under "Files to keep where they are". Do not commit.
```
--- end ---
Then: end your turn.
~~~~
- Passed. Retry after COMPARE runs the check and prints Ready
- Passed. Ready gives the four steps, zero flags, measured tokens, elapsed time and both old-document messages
- Passed. Every expected document has an exact copy and all files outside the handbook have their original bytes
- Passed. After Ready the folders without pages do not exist and the root guide keeps their plain lines
- Passed. Checking after the finish tests again and shows status
- Passed. Stopping after Ready keeps capture on

## Repair round

~~~~text
--- for you ---
### docs/guide.md

- Line 1: (not shown: this sentence holds a key or a password)

### docs/v3.md

- Line 1: "- Delivery receipts expire after 12 hours." Closest: product/overview.md, "Open the review desk before publishing a campaign."

For each sentence: if it is still true and the pages do not say it, add it to the page where it belongs. If it is outdated, repeated, or not knowledge, leave it. Do not paste sentences only to pass the check. Then run "gcontext setup check" again. Round 1 of 2.
Then: keep working.
~~~~
- Passed. An empty page and a changed number stay flagged despite an exact reference copy. Two rounds end with the honest count
- Passed. Changed bytes are checked, vanished documents are listed, and gone notes and hidden credentials stay out

## Foreign handbook stop

~~~~text
--- show this to the person, word for word ---
**gcontext setup stopped at step 1 of 5 · Start**

This repo already has a `handbook/` folder that gcontext did not make. Setup never changes existing files.

**What to do:** Rename that folder. Then reply **retry**.
--- end ---
--- for you ---
Show the text. End your turn. When the person replies, run "gcontext setup".
Then: end your turn.
~~~~
- Passed. A foreign handbook stops setup. An existing gcontext handbook connects without changing its bytes
- Passed. A shared instruction file reaches Ready with one Claude Code block, keeps its text and link, and leaves no temporary file
- Passed. Reset removes the shared setup block and keeps CLAUDE.md as the same link
- Passed. A CLAUDE.md link outside the project still gives the move-the-link-aside refusal
- Passed. Long lists use the report table, and the check shows 40 findings and the count left
- Passed. Fixed texts use the approved words. Person messages ask for no file choices

Result: passed.
Fixture helpers stopped: 73124, 73812, 74319, 74711, 75026.
