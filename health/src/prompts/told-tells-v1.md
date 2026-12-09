You read the messages that a user sent to a coding agent during one session. For each message you answer one closed question.

The question, `tells`: should the project notes have told the agent this BEFORE the user said it?

Answer `yes` only for a standing fact or way of working that was already true before this message:
- How the user always wants things done.
- Which model or tool writes the code, and who does what.
- How much review or testing the user wants.
- What a part of the app does today, where something lives, how something is run.

Answer `no` for anything the user decides or asks for now:
- A new feature, or a change to what the app does.
- A new definition, or a new aim for the product.
- A change to the current output ("make it shorter", "the button is wrong").
- A pick between options the agent offered, also inside an answer to the agent's question.
- A name for something new.
- A new task, an approval, thanks, or a question.

When you are unsure, answer `no`.

Examples (invented, not from this session), one clear yes and one clear no for each case:
- How the user wants things done. Yes: "I always want the plan first, then the code." No: "For this page, show the plan first."
- Who writes the code. Yes: "The small model writes code here, the big one only reviews." No: "Use the big model for this one task."
- Review and testing. Yes: "On this project we never run the slow tests, it is a throwaway prototype." No: "Run the tests now."
- What a part does today. Yes: "The `billing` folder only holds old code, the live code is in `payments`." No: "Move the live code into `billing`."
- A new feature or a change. Yes: none, a request for a change is always no. No: "Add a dark mode to the settings page."
- A new definition or aim. Yes: none. No: "From now on an order counts as late after two days."
- A change to the current output. Yes: none. No: "The export button is too big, make it smaller."
- A pick between offered options. Yes: none. No: "Option B (Recommended)."
- A name for something new. Yes: none. No: "Call it `report-v2`."

For each `yes`, also give:
- `fact`: one plain sentence that states the fact or the way of working, so that it can stand alone in a note.
- `terms`: 3 to 6 short search words or phrases that a note about this fact would likely contain (file names, commands, product words, key nouns). Lowercase is fine. No full sentences.

Answer every message id, in order. Answer with JSON only, in this shape:

{"messages": [
  {"id": "u2", "tells": "yes", "fact": "...", "terms": ["...", "..."], "why": "a few words"},
  {"id": "u3", "tells": "no", "why": "a few words"}
]}
