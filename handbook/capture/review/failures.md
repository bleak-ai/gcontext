# When a proposal fails

| What | What happens |
| --- | --- |
| A refused operation in `two-calls` | Its reason shows in the proposal. The rest stands |
| A refused Write in `steps` or `shortlist` | The proposal fails with the reason, and the session stays new |
| The rules or a guide changed during the capture | The proposal fails ("The rules changed during the capture") and the session stays new. Capture it again |
| The handbook changed during the review | Accept writes the proposal anyway when the other change is in other files, else gcontext makes the proposal again and accepts it. "This should be done automatically by the AI, ignoring or resolving the conflicts with the things that have been changed." Details: [accept.md](accept.md) |
| The rules or the settings changed during the review | Accept stops ("The rules or settings changed during review"). Make a new capture |
| The index update failed | Retry: [handbook/fact-index/](../../handbook/fact-index/index.md) |
| A shortlist stop or a request with no related line | The state is "no change", with the reason, and the messages are captured |

## Open faults

- **The anchor of an addition in Write** (`steps` and `shortlist`): an addition anchored on a line that an earlier addition of the same answer adds is refused, and the whole Write fails. The anchor is checked only in the file before Write. An addition after an updated fact works. Details: [modes/steps/anchor-fault.md](../modes/steps/anchor-fault.md).
- **An old line can stay** next to a new one that makes it false. Read the proposal for this.
- **A capture of a session with a table** can lose its rows in `shortlist`: [modes/shortlist/gaps.md](../modes/shortlist/gaps.md).
- A proposal that puts one small item into its own file is correct in form and bad to read. Say so with a Bad mark or a Writing rule.

Code: `src/gateway/proposal/`. Proofs: `e2e:review-marks`, `e2e:remove-file`, `e2e:repair`, `e2e:ask`, `e2e:stale-accept`.
