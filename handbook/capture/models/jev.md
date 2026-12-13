# Jev, the decision model

Jev answers questions with a fixed list of options and a probability. It selects, compares, and places, and it never writes. Its key is `JEV_API_KEY` or `TYPESAFE_API_KEY` in the environment.

- One question has 2 to 255 options, and one request of gcontext has at most 32 questions. A request over the limits is refused before the network. An answer that does not match its questions is refused.
- With the runner `stub` or `replay`, Jev counts as unavailable, so a test never pays for it, unless `GCONTEXT_JEV_PROVIDER` names a provider.
- The key is never printed, logged, or saved. Errors do not name it.
- A session that is too large fails with "max_tokens_exceeded" when its whole text is one state. So the modes that use Jev send passages or blocks, with small shared state.

Code: `src/models/jev.ts`, `src/gateway/steps/decisions.ts`.
