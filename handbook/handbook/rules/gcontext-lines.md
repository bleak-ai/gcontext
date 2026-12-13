# The lines of gcontext

Every capture that extracts also reads the lines of gcontext in [gcontext-rules.md](../../../src/gateway/extraction/gcontext-rules.md). They are the same for every handbook, and `rules.md` cannot remove them. Do not copy them.

- Three Drop lines, before the Drop lines of `rules.md`:
  - `in-handbook`: knowledge that the handbook already holds.
  - `secret`: a key, a password, or a value of an env file.
  - `data-elsewhere`: data that lives in another system, such as a database, Notion, or Stripe. The handbook keeps how to reach it, not the data.
- Two sentences for the extraction: "Keep the lesson of the session, in the fewest pieces. A drop line wins over a keep line."
