# Phoenix exporter proof

Command: `npm run e2e:otlp`. The proof of src/gateway/otlp.ts.
A fake OTLP server on 127.0.0.1 decodes each body with the protobufjs code of the official OTLP protos, and keeps the
JSON of each POST to /v1/trace_annotations. The captures are requests through the viewer actions, and one session
package of an agent, with the stub runner. No model call. No real network.

## Spans in Phoenix

- A request capture: 24 spans in timings.json, 7 sent; out: close mark check, preview, guard, extraction, lock, verify, source, rules check, stage copy, fact index check, select facts, apply, changed files, vectors, checks, write proposal, diff.
- A full capture of a session package: 33 spans in timings.json, 16 sent; out: close mark check, preview, guard, title, lock, verify, source, line check, evidence check, rules check, stage copy, fact index check, changed files, vectors, checks, write proposal, diff.

## Checks

- PASS [1]: With GCONTEXT_OTLP_URL not set, the capture ends with timings.json and no request goes out
- PASS [19]: With GCONTEXT_OTLP_URL not set, a Reject ends and no annotation goes out
- PASS [16]: With GCONTEXT_PHOENIX_URL not set, the capture-inspection answer has no trace link
- PASS [2]: The capture sends one POST to /v1/traces with Content-Type application/x-protobuf
- PASS [2]: The body decodes as an ExportTraceServiceRequest of the official OTLP protos
- PASS [3]: All spans of the capture have one trace id, of 16 bytes
- PASS [4, 14]: The spans sent are the kept spans of timings.json, in order, by name
- PASS [4, 14]: Each parent link of the spans sent is the nearest kept span above it in timings.json, and the top span has no parent
- PASS [14]: Each parent link of the spans sent points to a span that is sent
- PASS [4]: The span ids are distinct, of 8 bytes
- PASS [5]: The capture has model call spans: the request call
- PASS [5]: Each call span is an LLM span with llm.model_name, llm.provider, and the token counts of timings.json
- PASS [5]: The request span has input.value with the words of the request and output.value with the answer, both text/plain
- PASS [5]: Each step span sent is a CHAIN or a RETRIEVER span with its attributes of timings.json
- PASS [6]: The top span is the capture, a CHAIN span with session.id of trace.json, the handbook, the capture folder, and status ok
- PASS [6]: The resource has service.name gcontext and the handbook
- PASS [13]: The capture goes to the Phoenix project of its handbook: openinference.project.name is the handbook name
- PASS [15]: The top span of a request capture has the agent you, as on the session row
- PASS [14]: A short step with no attributes and no call below it is not sent
- PASS [14]: A step with attributes and a step with a call below it are sent, with every top span and call span
- PASS [7]: timings.json holds no prompt and no answer
- PASS [16]: With GCONTEXT_OTLP_URL set but GCONTEXT_PHOENIX_URL not set, the capture-inspection answer has no trace link
- PASS [16]: With GCONTEXT_PHOENIX_URL set, the capture-inspection answer has <GCONTEXT_PHOENIX_URL>/redirects/traces/<the trace id of the spans sent>
- PASS [8]: Accept sends one span named accept, in the trace of its capture, with session.id
- PASS [8]: timings.json has the accept span too, and the span ids sent do not repeat
- PASS [14]: timings.json keeps every span: the spans that Phoenix does not get stay in the file
- PASS [13]: The Accept goes to the Phoenix project of the handbook
- PASS [17]: A person Accept posts the annotation decision to /v1/trace_annotations?sync=false as JSON: label accepted, score 1, on the trace of the capture
- PASS [18]: A proposal with no marks gets no marks annotation
- PASS [3]: A second capture has its own trace id
- PASS [17]: A Reject with a reason posts decision: label rejected, score 0, the reason as explanation, on the trace of the capture
- PASS [15]: The top span of the capture of a session package has the agent that sent it, also in timings.json
- PASS [14]: The full capture sends only its kept spans, and each parent is a span that is sent
- PASS [17]: An automatic Accept posts decision: label accepted by gcontext, score 1, the automatic reason as explanation
- PASS [18]: The marks go as the annotation marks: label 3 good, 1 bad, score 0.75, the comments one for each line with Bad first
- PASS [9]: The Preanalyse sends its own trace: a top span preanalyse with session.id, and its call as an LLM span under it with its prompt
- PASS [9]: The Preanalyse writes no timings.json: only the four capture folders have one
- PASS [13]: The Preanalyse goes to the Phoenix project of the handbook
- PASS [15]: The top span of a Preanalyse has the agent of its session: you for a request, the agent name for a package
- PASS [5]: An API call span has llm.provider anthropic, the answered model, prompt 10 + 2 + 3 = 15, completion 5, total 20, cache read 3, cache write 2
- PASS [5]: A call with a system text apart has the system text first in input.value, and a JSON answer is application/json
- PASS [13]: A send with no handbook goes to the Phoenix project gcontext, and its top span has no agent
- PASS [11, 14]: exportTimingsFile sends the kept spans of timings.json with the same trace id, span ids, and parents as the live sends
- PASS [11]: The backfill takes the prompt and the answer of the request call from ai-calls/
- PASS [10]: With the server down, two captures end with their capture folder and timings.json
- PASS [10]: The failed sends print one short line on stderr, once for the process
- PASS [19]: With the server down, an Accept and a Reject end, and the failed annotations print one short line, once for the process
- PASS [12]: No claude -p call, and every call went to the stub runner
- PASS [12]: The data folder is in the temporary run folder

## Result

All 49 checks pass.
