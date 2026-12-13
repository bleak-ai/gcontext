# Calls on a handbook

The calls of this folder act on a whole handbook, not on one agent. Only the main server answers them, not the public listener.

In this folder:

- [rules.md](rules.md): read and save `rules.md` with `GET` and `PUT /rules/<name>`.
- [remove.md](remove.md): `DELETE /handbooks/<name>`, its refusals, and its answer.
