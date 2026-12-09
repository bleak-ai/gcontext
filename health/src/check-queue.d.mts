export function withQueueLock<T>(outDir: string, work: () => T): T;
export function waitingNotes(outDir: string): Array<{ sessionId: string; size: number }>;
