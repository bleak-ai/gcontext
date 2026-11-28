# Write a client

A client of the catalogue is one folder in `clients/` of the gcontext repo. This folder says how it is made: the client file, the code, and the rules. The calls that a client makes are in [contract/](../contract/index.md).

A client that only sends text, as `curl`, is a folder with a `client.json` and a `README.md`: the core does not change. A client that answers addresses of its own, or adds a command to `gcontext`, adds its code to the folder and one line to `clients/index.ts`.

```text
clients/<id>/
  client.json   the description: the card, the calls, the steps, and the declared fields
  README.md     what it is, and how to use it, for a person
  server.ts     optional: the addresses under the prefix of the client
  cli.ts        optional: the commands that the client adds to gcontext
  prompts/      optional: its prompt texts, with {{...}} blanks that its code fills
```

Why one folder for each client, and why the core never checks a client by its name: "the different solutions are community based" (the maintainer). A client is its own thing inside gcontext, and a person can add one without a change of the core.

Code: `clients/`, and the contract in `src/gateway/agents/clients.ts`.

In this folder:

- [client-file/](client-file/index.md): the fields of `client.json`: the card, the steps, the actions, the Test, and the declared fields
- [code/](code/index.md): `server.ts` for own addresses, `cli.ts` for own commands
- [rules.md](rules.md): what a client must and must not do, and its proof
