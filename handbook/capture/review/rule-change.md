# Ask why, and change a rule from a result

1. Select a passage of the result, and click **Ask why**. Nothing runs before the click. The AI shows the exact rule that matched and explains the passage.
2. Say in the same place what is wrong. The AI proposes a change of the rules of the handbook, or of a folder guide, whichever your comment is about. You see the old and the new text next to the passage.
3. Save. The same capture input runs again, with extraction and proposal (no Preanalyse). The old proposal stays for comparison. Only the new one can be accepted.

It serves "how people change and adjust their rules later". Model calls: one for the explanation, one for the proposed rule, then the calls of the capture. A change from here is in the version list of the rules ([handbook/rules/](../../handbook/rules/index.md)). Retry after a change uses the changed rules. Code: `src/gateway/review/`.
