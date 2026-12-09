// The context that tests/e2e/project-screen.ts gives to each part of this folder. A part is a file `<name>.ts` with
//   export default async function (ctx: Ctx): Promise<void>
// It runs after sections 1 to 7, on the same project and store, and proves one package with ctx.check.
// Run one part alone: npm run e2e:project-screen -- --only=<name> (the setup, sections 1 to 7, that part, no artifact).

export type Reply = { status: number; body: any };
export type Page = { status: number; type: string; text: string };
export type Command = { status: number | null; value: any; stderr: string };
export type Call = { argv: string[]; cwd: string; stdin: string };
// One answer of the fake model (health/test/fake-claude.mjs, fileAnswer). steps become tool calls in the stream.
export type FakeStep = { tool: "Read"; path: string; text?: string } | { tool: "Grep"; query: string; path?: string; text?: string }
  | { tool: string; input: Record<string, unknown>; text?: string; error?: boolean };
export type FakeEdit = { path: string; text: string } | { path: string; old: string; new: string };
export type FakeAnswer = { result?: unknown; total_cost_usd?: number; num_turns?: number; duration_ms?: number;
  usage?: Record<string, number>; modelUsage?: Record<string, object>; steps?: FakeStep[]; edits?: FakeEdit[] } | { exit: number; stderr?: string };

export type Ctx = {
  repo: string;                       // the repository
  run: string;                        // the temporary folder of this run
  project: string;                    // the "tides" project with its own git repository
  key: string;                        // its project key
  health: string;                     // CONTEXT_HEALTH_HOME: the store of the project is <health>/<key>/map-versions
  cli: string;                        // health/bin/context-health.mjs
  answers: string;                    // CONTEXT_HEALTH_FAKE_ANSWERS
  post: (action: string, body: unknown) => Promise<Reply>;            // an action through the real route
  get: (path: string, host?: string) => Promise<Page>;                 // a GET through the real route
  cmd: (...args: string[]) => Command;                                 // context-health, the last JSON line of its output
  draw: (data: unknown, place?: Record<string, string>) => string;     // ProjectScreenView as static HTML
  load: (path: string) => Promise<Record<string, any>>;                // a module of viewer/, as vite loads it
  text: (html: string) => string;                                      // the text of an HTML page
  rendered: Array<{ name: string; html: string }>;                     // pages for the dash check at the end
  check: (name: string, ok: boolean, detail?: string) => void;
  section: (title: string) => void;
  note: (text: string) => void;       // a line of Markdown in the artifact, for a table of what a part saw
  snapshot: () => string;             // every file of the project with its text, and the git status
  calls: () => Call[];                // every call of the fake model so far
  waitJob: (projectKey?: string) => Promise<any>;        // waits until the job of the project is no longer running
  // Writes <answers>/<task>.json: a question text, or "*", to one answer or a list used in order.
  fake: (task: string, table: Record<string, FakeAnswer | FakeAnswer[]>) => void;
  // A new copy of the tides project with the version 6 store of tests/e2e/fixtures/project-screen/versions-v6.sqlite:
  // 2 tests, 3 results on 2 versions, 1 draft. The store is copied as it is; only its project path is set.
  v6Store: () => { root: string; key: string; dir: string; file: string };
};

export type Part = (ctx: Ctx) => Promise<void>;
