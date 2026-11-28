# Who answers each model call

| Model | Does | Set with |
| --- | --- | --- |
| Claude, through a **model runner** | Extraction, the proposal and Write, Preanalyse, requests, the optional Claude build of the fact index | `model` in `settings.json` (default `sonnet`) |
| **Jev**, a decision model | Answers questions with a fixed list of options and a probability. It selects, compares, and places. It never writes | The key `JEV_API_KEY`, or `TYPESAFE_API_KEY`, in the environment |
| A small local embedding model | Vectors for the fact index and the scores. It runs with `uv`, with no call over the network | Nothing |

**No model call runs without the yes of the person** for that call: a capture, a Preanalyse, a build with Claude, an Ask, a test run. Viewer buttons that make a call say so.
