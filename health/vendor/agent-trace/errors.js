export class AgentError extends Error {
    kind;
    stderrTail;
    callId;
    // The run that holds the failed call, or an empty string when the call never started.
    runId;
    final;
    costUsd;
    usage;
    exitCode;
    constructor(kind, message, options = {}) {
        super(message, { cause: options.cause });
        this.name = 'AgentError';
        this.kind = kind;
        this.stderrTail = options.stderrTail;
        this.callId = options.callId ?? '';
        this.runId = options.runId ?? '';
        this.final = options.final;
        this.costUsd = options.costUsd;
        this.usage = options.usage;
        this.exitCode = options.exitCode;
    }
}
