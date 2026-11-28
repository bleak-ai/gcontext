# curl

Any program sends text to a handbook with one HTTP call. It does not read the handbook. This client has no code: it is the conventions of the server ([manual/advanced/conventions.md](../../manual/advanced/conventions.md)), used with `curl`.

## Use it

1. Register the agent one time. Give it an ID and `"does": "send"`:

   ```
   curl -X POST <server>/agents/<name> -H 'content-type: application/json' -d '{"id":"my-notes","client":"curl","does":"send"}'
   ```

2. Send the text of one session as the body:

   ```
   curl --data-binary 'A first note for the handbook.' <server>/text/<name>/my-notes
   ```

The text shows in Sessions of the viewer, ready to capture. Nothing changes in the handbook before you accept a proposal.

`<server>` is the address of `gcontext serve`, and `<name>` is the name of the handbook.

## Test it

The Agents tab has a Test for each agent. For a curl agent, run the test send where the script runs. `?test=1` checks the send and writes nothing:

```
curl --data-binary "test" "<server>/text/<name>/my-notes?test=1"
```

## Files

- [client.json](client.json): the card, the calls, and the command that the Agents tab shows.

curl has no code and no declared field: it is the smallest client. A client of your own that sends text starts as a copy of this folder. See [Write a client](../../manual/advanced/conventions.md#write-a-client).
