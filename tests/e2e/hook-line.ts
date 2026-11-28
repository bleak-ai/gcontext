// The command of one installed hook, as init and gcontext load --on write it: a gcontext that is missing, older, or another
// program ends with 0 too, and the start says that gcontext does not run.
export const NOT_RUNNING = "gcontext does not run in this session: the gcontext command on the PATH is missing, older, or another program. See which one: which gcontext";
export const hookLine = (event: string, name: string): string =>
  `gcontext hook ${event} ${name} || ${event === "SessionStart" ? `echo '{"systemMessage":"${NOT_RUNNING}"}'` : "true"}`;
