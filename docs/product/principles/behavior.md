# How gcontext behaves

| Rule | Why |
| --- | --- |
| Automatic, in a controlled way | "If I have to always act manually the project is a failure." "The objective of this is that it's completely autonomous, but in a controlled way." A person turns on a switch, and then no click is needed |
| A switch and a history, not a mode | No state that a person must start and end, and that blocks other work. He rejected the edit mode: "Do we really need an edit mode". A mode adds steps, and he forgets that it is off. Safety comes from a history with an Undo for each change |
| Each mechanism has an off switch that costs nothing | A new way keeps the old way as a setting, for example `"factIndex": "claude"`. He must be able to stop a live mechanism at once |
| One way is live | No shadow run beside the real one: "then we will have two systems in prod?? this is very confusing". Two modes can exist in the code. A handbook uses one |
| No model call by accident | Opening a page, saving a file, or connecting makes no call. A call needs a click, a command, or a switch that the person turned on |
| Cheaper in this order: code, local embedding, Jev, Claude | The goal is fewer Claude tokens first. A Jev call costs much less, but it is a model call too. Code makes the fact index since it is cheaper, faster, and as good as the Claude build |
| Connect on purpose, per project | "Always but project, never globally." A client never installs for the whole machine, and gcontext never suggests folders. Show each side effect on the machine before the person approves |
| No time decides that a session is ready | "The 30 minutes it's just wrong ... It should be completely removed." The client says when a session is ready, and the person can capture at any time |
| Nothing blocks for long | One job at a time in each handbook. A small write never waits, and a waiting action runs by itself |
