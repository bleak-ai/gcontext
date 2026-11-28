# One capture, step by step

gcontext sits between the sessions of an agent and a handbook: a folder of Markdown files with what the agent needs. A capture turns one finished part of a session into a change of those files. The other direction, how the agent reads the handbook, is in [../agents/](../../agents/index.md).

```
session of an agent -> reader -> choose what to keep -> find the place -> write on a copy -> review -> handbook
```

In this folder:

- [stages.md](stages.md): what goes in and out of each stage, who answers, and what each mode changes. Read it first
- [example/](example/index.md): one small session through `two-calls` and through `shortlist`
- [influences.md](influences.md): which file changes which stage. Read it when a result is wrong
- [failure.md](failure.md): the files of a capture, and what a stopped or failed one leaves
