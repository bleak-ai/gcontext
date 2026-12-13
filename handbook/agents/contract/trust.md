# Trust: who can call which address

- **The tailnet listener**, the port of `gcontext serve` on `127.0.0.1`, has every [address of the server](addresses.md) and the viewer. It has no sign-in: the tailnet is the gate, and any device on it can register, read, and send.
- **The public listener** opens only when its values are set. It answers only the door of the agents of a client that declares `public`, and the addresses of its login. [server/public/trust.md](../../server/public/trust.md) says what it protects.
- On both, a send cannot change the handbook. A send and the tool `report` write only a session in Sessions, and a person accepts each proposal, or turned on the switch Capture and accept by itself for that agent. The guards are a size limit on the send and the name rules of the agent and the `id`.
- A write tool of the door changes files only for an agent with Change files directly, on the tailnet listener and on the public one.
