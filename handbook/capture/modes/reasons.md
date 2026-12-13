# Why these capture modes

- `two-calls` reads the whole session with Claude, so it works for any handbook, needs no second service, and can follow a long argument. It costs the most Claude tokens.
- `shortlist` came from a week of real automatic capture: most sessions had nothing to keep and still went through the full, costly process, and most of what was saved was noise. The maintainer: "if I have to always act manually the project is a failure." Jev tokens are much cheaper than Claude tokens, so the sort of passages is for Jev and the writing is for Claude. No shadow run next to the old path: "this is very confusing".
- `steps` sends the whole session to Jev as one state. A large session was refused by Jev ("max_tokens_exceeded"), and one live Write was refused because of its anchor check. So the default went back to `two-calls`, so that a new handbook never falls into `steps`. `shortlist` is not the default because it needs a Jev key, and it works by folder only with `## Folders` rules.
- `filter` only cuts the Claude tokens of the extraction. It missed the same facts as the full read in the one test, and shortlist replaced it.
