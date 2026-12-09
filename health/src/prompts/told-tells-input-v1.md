=== input ===
context-health told-tells {{version}} session {{session}}

# Session {{session}}: {{count}} user messages

The first message of the session (the opening request) is shown for context only. Do not answer it.

## Opening request

{{opening}}

## Messages to answer

Each block has the message id, its kind (typed, queued while the agent worked, or an answer to a question of the agent), the last reply of the agent before it (cut), and the full message.

{{messages}}
=== message ===
### {{id}} ({{kind}}, user message {{n}}, {{time}})

Agent's last reply before it:

{{reply}}

User message:

{{text}}
=== no reply ===
(none)
=== kind typed ===
typed
=== kind queued ===
queued
=== kind answer ===
answer to a question
