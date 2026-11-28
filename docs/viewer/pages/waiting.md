# Model calls and waits in the viewer

Only a click starts a model call. These clicks do: Preanalyse, Capture, Retry capture, Save rule and rerun, Why (Ask), Propose rule change, Ask of Change, and Generate and Generate all of the folder visuals (Jev). A build of the fact index makes calls only with the Claude build. One switch starts calls with no click: Capture and accept by itself.

## An action that must wait

One job at a time runs in each handbook: a capture, a build, an Accept, a save of the rules, or an Undo. A job in one handbook never blocks another. An action that must wait names the job ("A capture of "..." runs. Accept waits for it."), shows Cancel, and runs by itself when the job ends. The person does not click again. Marks, switches, Why, Reject, and Discard do not wait.

The page sends the request again until the server runs it. The server holds no hidden queue, so a closed page leaves nothing that runs later.
