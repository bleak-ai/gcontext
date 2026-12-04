# The first build of the fact index

You start the first build. Run `gcontext build <name>` once before the first capture. A capture never builds the first index: it stops before any model call and says to build the fact index first. A handbook with no content file gets its empty index at once.

In the viewer, the Handbook tab has a **Fact index** button at the top right. The dot shows the state: yellow not built, blue building, red failed, no dot built. The panel shows how many handbook files the build reads, the estimated time, and **Build** before the first build, the progress during it, then the facts of each file, the last update, and the report. Before the first build, the Capture screen of a session shows only **Build the fact index first** and the same Build.

`gcontext build <name> --dry` makes no model call and changes nothing. It shows the files to read and the planned calls (0 by code). With the Claude build it also shows the prompt characters and a rough time: about 20 seconds for each call, plus one second for each 350 characters of its prompt, 5 calls at a time.

The cost by code: 0 model calls and 0 tokens. Time on a laptop: seconds for a small handbook, up to about half a minute for a large one. A small server takes longer. The Claude build (the off switch) took about 15 minutes and about 1M tokens for the same handbooks, so it is not the default.
