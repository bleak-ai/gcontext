Setup is at step 3 of 5. Do steps 3, 4 and 5 now, in this turn. Do not wait for the person.

gcontext made the start of the handbook in handbook/: index.md, rules.md, and references/setup-report.md with one table row for each file below. index.md lists the folders of the {{preset}} preset. None of them exists yet. Do not edit rules.md. Do not create anything in handbook/references/ except what you fill in setup-report.md: gcontext makes the copies there itself.

## The files

{{fileList}}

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
- The folders of the {{preset}} preset:
{{folders}}
  Make a folder only when you write its first page. Do not make an empty folder. Add a folder with a plain name when the project has a body of knowledge that fits none of them, for example research/ or how-to/. No "and" in a name.
- Every folder that you make has an index.md: what the folder holds, one line for each page (what it holds and when to read it), and where new information goes. A page has at most about 1,500 words: split a longer one by subject.
- handbook/index.md: replace the placeholder in curly braces with one sentence that says what the project is. For each folder that you made, turn its line into a link and take out "(no pages yet)", like this: - [product/](product/index.md): what the project is for. Leave the line of a folder that you did not make as it is. Add one line for each folder outside the list.
- Links between pages are relative Markdown links. Do not link to a document that is current, old or raw: link to its copy in references/originals/ or to the page that replaced it.

Then fill the table in handbook/references/setup-report.md: for each row the kind, "Now in" (page paths from handbook/, separated by commas) and one sentence as the note. Under "## Open points", list what you could not settle, one line each: what a document says, what the code or another document says. Write "None." when there is nothing.

## Step 5: check

First write this line in the chat:
**Step 5 of 5 · Check.** I'm comparing the handbook with your documents, on this computer.

Run "gcontext setup check" with a timeout of 10 minutes. It tells you what to fix, or it finishes the setup and prints the last message for the person. Fix exactly what it lists, with your file tools, and run it again.
