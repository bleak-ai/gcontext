# Write a proof

- Write the list of ways that the part can fail before the code, in the head comment of the proof file. Each way is one check.
- Use the real command or the real route. The stub runner is `GCONTEXT_MODEL_PROVIDER=stub` with `GCONTEXT_STUB`. The stub of Jev is `GCONTEXT_JEV_PROVIDER=stub` with `GCONTEXT_JEV_STUB`.
- Take every key out of the environment. Put a fake `claude` first on PATH when the flow could start it.
- End with an artifact that a person can read and that the next run repeats.
