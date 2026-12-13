# Readers

| Reader | Reads | Used when |
| --- | --- | --- |
| `claude-code` | The transcripts that Claude Code saves for the project | The agent is Claude Code, on this machine or through `gcontext serve` |
| `package` | Session packages: JSON files with parts, from any agent | Another agent or a script sends text: see [agents/contract/send/text.md](../../agents/contract/send/text.md) |

The reader only translates: it finds the records, gives a stable session ID, a title, and a list of parts, and drops the noise of its agent. It knows nothing about captures and has no timer. The gateway only knows sessions and parts. The maintainer: "gcontext just cares about the session as they come to them, not how they are transformed".

The `claude-code` reader:

- User, agent, and tool parts. A tool part names the tool or its result status. Tool arguments, result bodies, thinking, media, sidechain messages, and compaction summaries are left out.
- Texts that Claude Code adds itself are left out by the flags of the record (`isMeta`, task notifications), never by their text. A text that the person pasted stays.
- The answers to AskUserQuestion are kept as a user part: each question, the chosen option, and its description. They can hold a decision.
- A session where every line with an entrypoint is from the SDK (`claude -p` runs) is marked automated. Only `shortlist` acts on it, and stops. The other modes still capture it. A session that a person continued through an SDK client is not automated.

A session package is done when it says `ended`, or 30 minutes (its `quietMinutes`) after its last part. A local Claude Code conversation is sent to capture after SessionEnd, or after its file stays unchanged for 30 minutes and no live Claude process says it is busy. This local quiet rule is outside the reader.

Code: `src/readers/`.
