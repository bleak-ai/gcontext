# The switches of an agent

The card of each agent on the Agents tab has these switches:

| Switch | Default | On | Off | Needs |
| --- | --- | --- | --- | --- |
| Read | as registered | the agent gets the handbook | the start text and the tools are gone with no error: the hooks answer `{}`, and the door has no read tool | |
| Write | as registered | the server keeps its records and texts | `/records` and `/text` answer 403, and the server keeps nothing. The hooks print nothing | |
| Capture and accept by itself | off | each ready mark starts a capture, and gcontext accepts the proposal | a person captures and accepts | Write, and a client that declares `ready` |
| Change files directly | off | the write tools of the door work | they refuse | Read, and an agent that reaches the door |
| Copy in the project folder | off | [claude-code/copy/](../claude-code/copy/index.md) | the copy stays as it is | Read, and a client that declares `copy` |

- Read and Write write `does` in the agent file (`read`, `send`, `both`, `none`). With both off, the card says "Paused", and the agent stays registered. They exist so that a person can stop a flow without Remove agent.
- While its flow is off, a switch under You allow is grey with "Turn on Read to use this." or "Turn on Write to use this.", and its saved value stays. A refused save puts the switch back and shows the error.
- A row that is off shows "Off: <what stops>" and a grey line, and no time.
- With Read off, the copy and paste client answers 403 to its Copy button: a person clicks it, and the error says what to turn on.
- A chat app with a connector keeps its old tool list until it reconnects.
- Automatic capture is a switch of one agent, not of a handbook: [capture/sessions/](../../capture/sessions/index.md).
