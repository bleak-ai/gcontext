# Folder guides

Each folder of a handbook has an `index.md`, its guide. It says what the folder holds, one line for each file, and where new information goes. A folder has a purpose, and a file gets its purpose from its folder. A folder of a preset that has no page yet does not exist. The root guide names it in a line with no link.

Three readers use a guide:

- **The agent** reads the root guide at the start of a session, and opens the others when it needs them.
- **The extraction** reads the root guide and the guides of the folders that the session worked in, to know what the handbook holds.
- **The proposal** follows them when it places information.

To change where information goes, change the guide. For example, this line of a `product/index.md` made the proposal write a new file for a new feature:

```
A feature with many facts gets its own file in this folder, and one line in this guide.
```

A guide gives no facts to the [fact index](../fact-index/index.md). A change of a guide needs no build.

In this folder:

- [form.md](form.md): what a guide and a `_template.md` hold, and what Write never makes
- [good-handbook.md](good-handbook.md): the handbook that the maintainer approved, and what he rejected. Read it before you write or judge a handbook
- [new-handbook.md](new-handbook.md): the starter guides of `gcontext init`, and the seed skill
