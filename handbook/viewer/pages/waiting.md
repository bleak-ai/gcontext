# When viewer actions start or wait

Automatic actions start only when enabled. **Capture and accept by itself** reads new messages when the agent says a session is ready, then applies handbook changes without review. In [Context Health](dashboard.md), **Analyze when a Claude Code session ends** starts an analysis when a session ends. Manual actions such as Capture, Ask why, and Propose changes start when you choose them. The [model call reference](../../development/checks/model-calls.md) lists which actions use a model. On the project screen, only Check now, Retry and Read them (on Home), Ask the AI to rewrite it (in Edit of a problem), Ask an agent for a fix, Suggest tests, Rewrite with AI, Propose changes and the buttons that run tests call a model, and each says its calls and its model beside it, never a price. Opening Home or Problems, a row, its panel, Edit, a filter or How it is computed makes none, and Apply change, Not a problem, Undo and Put back write with no model call. One of them runs in a project at a time: the others say what runs and wait.

## An action that must wait

One job at a time runs in each handbook: a capture, a build, an Accept, a save of the rules, or an Undo. A job in one handbook never blocks another. An action that must wait names the job ("A capture of "..." runs. Accept waits for it."), shows Cancel, and runs by itself when the job ends. The person does not click again. Marks, switches, Why, Reject, and Discard do not wait.

The page sends the request again until the server runs it. The server holds no hidden queue, so a closed page leaves nothing that runs later.
