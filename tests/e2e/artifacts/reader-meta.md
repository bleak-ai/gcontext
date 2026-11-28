# Reader: texts that Claude Code adds

Run: 2026-11-23T01:37:29.164Z. No model call.

- pass: 1. The paste of the person stays
- pass: 2. The typed message stays
- pass: 3. The agent answer after the notification stays
- pass: The skill text leaves
- pass: The command caveat leaves
- pass: The task notification leaves
- pass: 4. A removed line is not a main message, so progress does not wait for it
- pass: 5. An AskUserQuestion answer is a user part with the question, the chosen option, and its description
- pass: 6. With no toolUseResult, the answer comes from the result text
- pass: 7. A failed question adds no answer, and the tool parts stay
