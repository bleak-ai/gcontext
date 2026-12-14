# Words

- **handbook:** The `handbook/` folder of Markdown files in your repo.
- **rules:** The Keep, Drop, and Writing lines in `handbook/rules.md`.
- **session:** One period of work in Claude Code or Codex.
- **capture:** The work that keeps useful session information in the handbook.
- **helper:** The background process that captures finished sessions. A session starts it, and it stops when it has nothing to do.
- **viewer:** The local page that shows the project screen, and the handbook, sessions, changes, and Undo.
- **undo:** The action that takes back the latest capture when its files did not change later.
- **start list:** The numbered list of new captures shown at the start of the next session.
- **project:** A folder of code where an agent works. Its first page in the viewer is the project screen.
- **score:** How well the agent finds what it needs in a project, from 0 to 100.
- **intent:** One piece of understanding of the project that comes back in many sessions, and that the agent has to learn again and again.
- **problem:** A place where your context files did not help the agent, with its fix. The types are Not followed, Out of date, Contradicts, Missing, and Hard to find.
- **test:** A question that a fresh agent answers from one version of your context files, with the file we expect. The result is Passed or Missed.
- **version:** A saved copy of your context files. Its name is its day, for example "Version of 4 Dec", or the name you gave it.
