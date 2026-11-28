// End-to-end recovery through the real HTTP route and workers. No browser or live model.
// Failures: retry without confirmation, retry after success, lost source, or queue advance before review.
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { workspaceRoute } from '../../viewer/server/route.js';
import type { Job } from '../../viewer/server/contract.js';
let input = ''; for await (const part of process.stdin) input += part;
const config = JSON.parse(input);
if (process.env.GCONTEXT_MODEL_PROVIDER !== 'stub' || !process.env.GCONTEXT_DATA_DIR?.startsWith(config.run)) throw new Error('Temporary stub state required.');
const state = join(process.env.GCONTEXT_DATA_DIR, config.instance), original = config.dir;
const read = (file: string) => readFileSync(file, 'utf8');
const calls = () => read(process.env.GCONTEXT_STUB_KEYS!).split('\n').filter(Boolean).length;
const checks: string[] = [];
const check = (name: string, ok: boolean) => { if (!ok) throw new Error(name); checks.push(name); };
const route = workspaceRoute(resolve('.'));
const server = createServer((req,res) => { void route(req,res); });
await new Promise<void>(done => server.listen(0,'127.0.0.1',done));
const base = `http://127.0.0.1:${(server.address() as {port:number}).port}/workspace/`;
const post = async (action: string, body: object = {}) => (await fetch(base+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({instance:config.instance,dir:original,...body})})).json();
let result: { dir?: string; error?: string } = {};
try {
  // The quickstart switches the handbook to the Claude build of the fact index, so the capture builds every file again
  // and fails. config.facts: the fact index before the failure, which must not change.
  check('Failed preparation publishes no index update or proposal calls', (config.facts !== undefined ? read(join(state,'fact-index/facts.json')) === config.facts : !JSON.parse(read(join(state,'fact-index/facts.json'))).preparation) && !existsSync(join(original,'addition/calls.json')) && JSON.parse(read(join(original,'addition/status.json'))).phase === 'index');
  const before = calls();
  check('Retry requires a click before model work', !!(await post('index-retry')).error && calls() === before);
  writeFileSync(join(state,'guided-queue.json'),JSON.stringify({id:'index-retry-proof',state:'running',guided:{schema:1,instance:config.instance,revision:1,cursor:0,phase:'blocked',paused:false},queue:[{input:'saved-input',path:'saved-session',state:'failed',outcome:'failed',dir:original},{input:'next-input',path:'next-session',state:'waiting'}]}));
  let queue = await post('queue-current') as Job;
  const started = await post('queue-control',{id:queue.id,revision:queue.guided!.revision,input:'saved-input',path:'saved-session',control:'retry',confirmed:true});
  if (started.error) throw new Error(started.error);
  for (let n=0;n<600;n++) {
    queue = await post('queue-current') as Job;
    if (queue.guided?.phase !== 'running') break;
    await new Promise(done=>setTimeout(done,100));
  }
  const next = queue.queue?.[0]?.dir;
  check('Explicit retry produces a proposal without advancing the queue',queue.guided?.phase === 'review' && queue.guided.cursor === 0 && !!next && next !== original && queue.queue?.[1]?.state === 'waiting');
  check('Retry preserves the exact saved session',read(join(next!,'source.json')) === read(join(original,'source.json')));
  check('Retry updates the fact index',(({entries,preparation}) => entries.length > 0 && !!preparation)(JSON.parse(read(join(state,'fact-index/facts.json')))));
  const beforeDuplicate = calls();
  const duplicate = await post('index-retry',{confirmed:true});
  let job = duplicate as Job;
  for(let n=0;n<300 && job.state === 'running';n++) { await new Promise(done=>setTimeout(done,100)); job = await (await fetch(base+'jobs/'+job.id)).json() as Job; }
  check('Repeated retry returns its proposal without a model call',job.state === 'done' && job.result?.dir === next && calls() === beforeDuplicate);
  // This helper leaves queue ownership to the existing review-loop proof.
  queue.guided!.phase = 'done'; queue.state = 'done'; writeFileSync(join(state,'guided-queue.json'),JSON.stringify(queue));
  result = {dir:relative(join(state,'traces'),next!)};
} catch(error) { result = {error:String(error)}; process.exitCode=1; }
finally {
  server.close();
  writeFileSync('tests/e2e/artifacts/index-retry.md',['# Index retry proof','','Run: `npm run e2e -- --stub`.','',...checks.map(name=>`- PASS: ${name}.`),...(result.error?['',`FAIL: ${result.error}`]:[]),''].join('\n'));
  process.stdout.write(JSON.stringify(result),()=>process.exit(process.exitCode ?? 0));
}
