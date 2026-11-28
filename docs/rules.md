# Rules of the handbook gcontext

Agents: the coding agents that develop gcontext.
Purpose: keep what a later session needs to understand gcontext, why it is as it is, and how its maintainer wants it.

## Keep

- product-decision: A product decision, with its reason.
- technical-decision: A technical decision, with its reason.
- user-preference: How the maintainer wants gcontext to look, read, or behave, how he wants to work, and what he rejected.
- architecture: How the parts of gcontext work together.
- operation: How to run, check, measure, and deploy gcontext, and the traps that cost time.

## Drop

- code-path: A function name, a signature, or a code detail. The code is the source for it. The folder where the code of a topic starts is kept.
- run-number: A count, amount, or measure from one run.
- general-knowledge: What any coding agent already knows.
- task-steps: How one task was done, and when it was merged or deployed.
- future-plan: A future plan or an open item. Plans live outside this repo. A plan is not built behavior until the session shows that it is built.

## Writing

- A new subject gets its own file, with headings, lists, and tables.
- Put related lines together under a heading.
- Write each fact in the fewest words, in the form of the file.
- Write what is true now. When a fact changes, change its line. Do not add a second line.
- Never write a fact ID in the text.

## Folders

### product/

- keep: What gcontext is, who uses it, its words, its principles, and its limits.
- drop: The steps of a build, and how one part works inside.

### handbook/

- keep: What a handbook is made of, how a person starts one, its rules, its settings, its guides, and its fact index.
- drop: The content of one handbook.

### capture/

- keep: How a session becomes a change of the handbook: the ways to capture, their steps, their model calls, the checks, and Accept.
- drop: The result of one capture.

### agents/

- keep: How an agent connects to a handbook, reads it, and sends text: the clients, the hooks, the door, and the switches.
- drop: The setup of one project.

### server/

- keep: How to run gcontext on a server, with example names.
- drop: A real machine, a live handbook, an account, the date of one deploy. They live outside this repo.

### viewer/

- keep: The pages of the viewer, how they must look and read, and the designs that the maintainer rejected.
- drop: CSS and component details.

### development/

- keep: How to work on this repo: the checks, the proofs, and where a change goes.
- drop: The result of one check or one bench run. The benches and the trials live outside this repo.

