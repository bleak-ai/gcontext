# The shortlist mode

The mode of the handbooks of the maintainer. Code makes a short list of passages with no model call, Jev keeps the lasting ones and chooses their folder, and Claude only writes what is left. A session with nothing for the handbook costs no Claude call in most cases. An automated run, or a session with nothing over the score line, costs no call at all.

It ignores tool parts. It needs the Jev key and the [fact index](../../../handbook/fact-index/index.md). `## Folders` in `rules.md` gives each folder its own keep and drop line ([handbook/rules/](../../../handbook/rules/index.md)).

In this folder:

- [steps.md](steps.md): each step in order, its threshold, and where it stops. Read it first
- [score.md](score.md): how code scores a passage against a folder
- [thresholds.md](thresholds.md): the reason of each rule. Read it before you change one
- [gaps.md](gaps.md): what it loses or does badly. Read it when a fact is missing
- [records.md](records.md): the files of a run, the prompts, and the proofs
