# How a control behaves

These rules hold for each screen of the viewer.

- No modes. A setting is a switch that stays, and safety comes from a history with Undo for each change. "Do we really need an edit mode ...? I am not a big fan of that."
- No Undo for an Accept in the viewer: "Never". A direct change has one.
- No key starts a model call. No key acts in a field.
- A connection is for one project and on purpose. Never offer folders or an install for the whole machine. "It should be per project just not globally".
- Before a step that touches the machine, show what else it touches.
- An error is never in a closed part. A waiting action names its job and runs by itself.
- The old text stays in view while new data loads. A spinner is in the center, with no loading text.
- One sign for each job. Dates read "14 Dec, 01:04" in 24 h form, with the year only on old dates. Every way back is a left arrow, "← Page", and a detail page such as Capture history or a handbook change has a visible back link. Every row that opens a page has a right chevron. Closed parts use one chevron style: right when closed, down when open.
- No sideways scroll on a 390 px phone (29 pages were checked). Under 1024 px the sidebar of a project is a drawer behind the menu button of the path bar; at 1024 px and wider it is fixed at 216 px. Map lanes stack. A long path is cut at its start, with the full path on hover. A wide tree that scrolls inside a box shows a soft fade at its right edge.
- On touch: no keyboard hints such as R and A, no action that shows only on hover, no stuck hover state. The Review dock sits at the bottom for a short session and is sticky for a long one.
