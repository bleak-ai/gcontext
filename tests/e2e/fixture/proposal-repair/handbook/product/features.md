# Features

## /gtask command

The user types `/gtask "<text>"` in a Claude Code or Codex session. The text says if this is a new task ("I want to start a task to do X and Y") or a continuation ("continue the task about X"). For a new task, gtasks creates the task and attaches the session to it. For a continuation, the agent finds the existing task and attaches the session to it.

To find the task, the agent matches by name and description. When more than one task matches, it asks the user.

## Task updates

The agent writes an update to the task when it does an action that changes the task, or when the user tells it to. Examples of such points:

- The agent understands the task, after the first discussion with the user and before the plan.
- The plan is done.
- The implementation is done.

Research and small reads do not need an update. Subagents write updates for their own work.

An update is structured data that the UI draws as a visual page. It explains what happened in a form that is fast to understand.

## Task view

The UI shows each task with its updates in order. New or recent changes have a highlight or a different color, so the user sees the sequence of events. The exact design is open: the user will try different views.

## Prompt on selected text

In the UI, the user selects a part of the text and writes a prompt about it to the AI.

The UI copies the prompt together with the selected text, and the user pastes it into the agent session. The UI makes no AI call of its own. The clipboard action is untested in headless Chrome.

## File path click
A click on a file path in the UI copies it. There is no open-in-app feature: the terminal app ID is not the editor, so an open command cannot work reliably. This also avoids an open-file endpoint in the UI.
