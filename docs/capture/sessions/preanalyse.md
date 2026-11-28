# Preanalyse

One model call for each session says what happened, its topic, its main changes, and its findings (at most three each). It reads only the session: not the rules and not the handbook. It describes, it does not decide, so it does not say whether a capture is worth it. A person uses it to choose.

Run it in the viewer, or with `gcontext preanalyse <name>`: each session with none, or with an older one (for example, the session changed after it). `gcontext preanalyse <name> <session>` runs one again. A session over the size limit is refused with no call. A failed one does not run again by itself. What happened also gives the title of the capture. It gives no status line: an end state such as "Waiting" read like the state of a job, and the maintainer dropped it.

Code: `src/gateway/preanalyse/`.
