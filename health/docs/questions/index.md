# Benchmark questions made by AI

This folder is about problem 1 of context-health: finding the questions that the context of a project must answer, and testing whether an agent finds the answers. [File structure method](../file-structure-method.md) is problem 2. It uses these questions to compare structures.

## The goal

The context of a project goes from less to more in depth: entry files, then overviews, then details. A good context lets an agent find everything it needs to continue the project, every time and quickly. So the questions test coverage, not one hard case. They cover every main part, every level from overview to detail, and the work that the owner really does.

## When you want to, read this

| When you want to | Read |
| --- | --- |
| know which parts exist and which file does what | [built.md](built.md) |
| know why a part works the way it does, before you change it | [decisions.md](decisions.md) |
| run the generator or a benchmark on a project | [run.md](run.md) |
| see what each trial gave, with its numbers and files | [trials.md](trials.md) |
| apply the lessons to a new project or a new design | [learnings.md](learnings.md) |
| pick the next piece of work | [open.md](open.md) |

## Rules for this folder

- A new decision goes in [decisions.md](decisions.md) with its date, the reason and the evidence. When it changes a part, the same change updates [built.md](built.md).
- Each new trial gets one section in [trials.md](trials.md), with the path of its output folder.
- A lesson that holds for any project goes in [learnings.md](learnings.md). A lesson about one project stays in its trial.
- A done item leaves [open.md](open.md).
