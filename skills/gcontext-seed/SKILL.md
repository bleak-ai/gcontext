---
name: gcontext-seed
description: Set up a new gcontext handbook, from the repository and the Claude memory of a project with code or from the answers of the user for a new project. Use after `gcontext init`, when the handbook has only its starter guides.
---

# Set up a new handbook

You write the first content of a gcontext handbook. For a project with code, you read the repository. For a new project, you ask the user what the project will be. The person reads your result. Any coding agent can follow this file.

## What you need

- The handbook folder. The start text of the session, or the gcontext block of `AGENTS.md`, names its root `index.md`. By default it is `handbook/` in the project.
- The rules of the handbook. The start text, or the setup line, names the rules file. By default it is `rules.md` in the handbook folder. An older handbook has it in `~/.gcontext/<name>/rules.md`. The title of the root `index.md` gives the name.
- The project: usually the current folder.

## If the user says "not now"

Do the task of the user. Do not write in the handbook. Do not change the gcontext block. The next session offers the setup again.

## Steps

1. Run `gcontext seed-input` in the folder of the project, before you read anything else. It prints the paths of the rules, the handbook, and the documents of the project, each line of the Claude memory of the project with an ID (`m1`, `m2`), the last sessions, and the commands that capture them. It makes no model call and changes nothing. Read all that it prints. If it says that it has no handbook for this folder, run it with the name: `gcontext seed-input <name>`. If `gcontext` has no such command, read the project files yourself and leave out the parts of the steps about the memory and the sessions.
2. Pick the way. Look at the files of the project, but not at the handbook folder.
   - A new project has only `CLAUDE.md`, `AGENTS.md`, the handbook folder, `.git`, and maybe a README with nothing in it. Follow "The way for a new project".
   - Any other project has code or documents. Follow "The way for a project with code".
   - If you are not sure, ask the user.
3. Read the rules. Do not change them, and do not put them in a guide. The Keep lines say what the handbook holds. The Drop lines say what it never holds. Follow both in every file that you write.
4. Read the root `index.md` of the handbook and the `index.md` of each folder. Each guide says what its folder holds and where new information goes.
5. Follow the way that you picked. The memory lines are a source in both ways: write each line that the rules keep into the file where it belongs, as a fact. Drop the others, and keep their IDs and your reason for step 11. Check a line against the project before you write it: memory can be old.
6. Complete each guide. Replace `(none yet)` with one line for each file: `- [file.md](file.md): what it holds.` Replace each `{{...}}` text with real text, but not the blank of the root `index.md`: step 8 fills it.
7. Check your result:
   - Each fact is in one place only. Link to the other file. Do not repeat.
   - Each file follows the rules of the handbook.
   - No secrets. A connection file names the env value, never its value.
   - No copy of data that lives in another system, such as a database or a dashboard. Say how to reach it.
   - A plan is in `plans/`, not in the files of built behavior.
8. Fill the `{{...}}` blank of the root `index.md` with one sentence about the project. Make this your last write in the handbook. While the root `index.md` holds the blank, gcontext lets your writes through. After this write, gcontext asks the user before each write into the handbook.
9. Remove the setup line from the gcontext block of `AGENTS.md` if the project has one, and of `CLAUDE.md` if it still has an old block. The line starts with `This handbook is new. Before the first task, offer the user to set it up`. Remove only that line. Keep the `<!-- gcontext:begin -->` and `<!-- gcontext:end -->` markers and every other line of the block.
10. Offer the last sessions, if `gcontext seed-input` names commands for them. Say how many sessions it offers, and the count of model calls that it prints. Show the commands. Do not run them, and do not start a capture in another way: the person runs them, or asks you to run them. gcontext starts none of them by itself. An older handbook, with its rules in `~/.gcontext/<name>/`, needs `gcontext build <name>` before them. If it names no command, leave this step out.
11. Print the result:
   - The tree of the handbook: each folder and each file, with a few words on what it holds.
   - The memory lines that you dropped, each with its ID, its text, and the reason in a few words. Group lines with the same reason. If you dropped none, say so.

   Run `gcontext` one time: it shows the handbook in the browser, or prints its address. Ask the person to read the files and change what is wrong. Tell them the next step:
   - The rules are in the handbook folder: no step. Each session is captured when it ends, and `gcontext` shows what it changed.
   - An older handbook, with its rules in `~/.gcontext/<name>/`: build the fact index once with `gcontext build <name>`, then `gcontext viewer`. A capture waits for the first build of the fact index.
12. If the user gave you a task before the setup, do it now.

## The way for a project with code

1. Read the project: the README, `CLAUDE.md` and `AGENTS.md`, the documents and decision files that `gcontext seed-input` lists, the package files, and the top folders of the code. Read the code only to understand the parts. Do not copy it.
2. Write the files that the guides name, with what you found. Write only what a later session needs to work on the project.
3. Fit the folders to the project. A large subject of the project can get its own folder, with its own `index.md` and one line in the root `index.md`. For example, a site that lives on search traffic can get `seo/`. If a starter folder has nothing for this project, keep its guide and tell the person.

## The way for a new project

1. Ask the user what the project will be. Ask one question at a time, and wait for the answer. Ask at most five questions. For example:
   - What is the project, and who is it for?
   - What are the first features, or the first goal?
   - Which choices are already made, for example the stack or the services?
   - What comes first?
   Do not ask a question that an earlier answer already gives.
2. Write the purpose into `product/`, as its guide says: what the project is, who uses it, and its direction in `overview.md`, and each choice with its reason in `decisions.md`. If the user gives no reason for a choice, ask for it one time.
3. Write the first plans into `plans/`.
4. Write into `architecture/` or `connections/` only what the user names, for example a stack or a service.
5. Write only what the user said, and what the memory lines say. Do not invent facts.

## Form

- Plain Markdown: headings, short paragraphs, lists, and tables.
- Start small. A person must be able to read the whole first handbook in a few minutes. Later sessions add to it.
