export function makeTempRun(prefix: string, options?: { keep?: boolean }): string;
export function markFailed(): void;
export function stopProcessGroups(pids: number[]): Promise<void>;
export function exitTempRun(code: number): Promise<never>;
export function onTempCleanup(pids: () => number[]): void;
export function childRunEnv(parent: string): NodeJS.ProcessEnv;
