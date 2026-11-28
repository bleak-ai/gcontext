# Traces of a capture

Each capture writes `timings.json`: a step span for each part of the flow and a call span for each model call (with tokens), the same for a Jev call. With `GCONTEXT_OTLP_URL` set, for example `http://127.0.0.1:6006/v1/traces`, gcontext sends the spans to a trace tool such as Phoenix (OTLP over HTTP), in the background. A failed send never fails a capture. With `GCONTEXT_PHOENIX_URL`, the address that a browser opens, the viewer shows **Open trace**. The decision on a proposal (Accept, automatic Accept, Reject with its reason) and the marks go to the trace as annotations.

Each handbook is one project in Phoenix. Code: `src/gateway/otlp.ts`, `src/gateway/phoenix.ts`, `src/gateway/timings.ts`. Proof: `e2e:otlp`, `e2e:providers`.
