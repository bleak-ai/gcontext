# Plan for one project workspace

Someone investigating a Faithmap finding should be able to read the conversation that explains it and return to the same spot. The project name and navigation should stay visible throughout.

| Place | What belongs here |
| --- | --- |
| Dashboard | The selected version's score, benchmark questions, findings and session evidence. A link opens its context map. |
| Context map | The full map. A link from elsewhere in the project carries the relevant version, file or session. |
| Session | The transcript. Following an occurrence opens the recorded read or message. Opening a session from the list shows the whole conversation. |
| Handbook, History, Review, Rules and Agents | The existing project pages, reachable from the same header. |

## Implementation order

1. Make gcontext own project navigation. Keep both existing Dashboard bookmarks working. Use the existing Context Health dashboard inside the project and keep its controls available.
2. Give the full map one home under Context map. Keep the saved snapshot distinct from the current project files.
3. Use the show-context transcript inside the project. Carry a project, session and evidence identifier in the navigation. Resolve it against the saved evidence. If the read is missing or ambiguous, explain that at the point where it was requested.
4. Preserve the selected version, expanded finding and scroll position when the user comes back. Keep the standalone commands working for people who launch them directly.

## Acceptance check

On the Faithmap copy, open a finding about `README.md`, pick one occurrence, and confirm the transcript opens at that read under the Faithmap header. Go back and confirm the same finding and version are still selected. Open the map for that version and confirm the map matches the selection. Exercise project isolation, unavailable evidence and direct bookmarks in the automated checks.
