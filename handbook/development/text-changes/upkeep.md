# Keep the list of the texts true

When you add, move, or remove a text that a model or an agent reads, change its row in [reach/](reach/index.md) in the same change. The viewer pages "This handbook" and "gcontext" show the texts live from a list in `viewer/server/texts.ts`. That list does not hold each prompt yet (the steps, shortlist, filter, visuals, most door, and client prompts are not in it), so [reach/](reach/index.md) is the full list.

The global `gcontext` command and the setup proofs run from the built `dist/`. After a change of a text, run `npm run build:package` to see it.
