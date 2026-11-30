export function makeTempRun(prefix: string): string;
export function onTempCleanup(stop: () => void): void;
export function childRunEnv(parent: string): NodeJS.ProcessEnv;
