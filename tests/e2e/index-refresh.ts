// Gateway E2E: actual proposal, build, vectors, file writes, locks, and acceptance on temporary handbooks.
// Failures of the automatic fact index updates, listed before implementation. No unit tests or live AI calls.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { build, prepareIndex } from '../../src/gateway/facts/build.js';
import { propose, accept, reject } from '../../src/gateway/proposal/addition.js';
import { load, save, hash } from '../../src/gateway/facts/ledger.js';
import { takeLock } from '../../src/gateway/state/lock.js';
import { stage, readSetup } from '../../src/gateway/state/handbook.js';
const root = resolve('tests/e2e/runs', `index-refresh-${Date.now()}`), state = join(root,'data','proof'), handbook = join(root,'handbook'), stub = join(root,'stub');
for(const path of [state,handbook,stub]) mkdirSync(path,{recursive:true});
Object.assign(process.env,{GCONTEXT_DATA_DIR:join(root,'data'),GCONTEXT_MODEL_PROVIDER:'stub',GCONTEXT_STUB:stub,GCONTEXT_STUB_KEYS:join(root,'keys.txt'),UV_CACHE_DIR:resolve('tests/e2e/runs/cache/uv'),UV_PYTHON_INSTALL_DIR:resolve('tests/e2e/runs/cache/python'),FASTEMBED_CACHE_PATH:resolve('tests/e2e/runs/cache/fastembed')});
// The Claude build of the fact index ("factIndex": "claude", the off switch): its calls, spans, and retries. The default
// build by code has its own proof, tests/e2e/code-index.ts.
const settings = {handbook,reader:{name:'package',location:join(root,'inbox')},model:'sonnet',exclude:[] as string[],factIndex:'claude'};
writeFileSync(join(state,'settings.json'),JSON.stringify(settings));
writeFileSync(join(state,'rules.md'),readFileSync('templates/rules.md','utf8').replaceAll('{{name}}','proof'));
const write = (file:string,text:string) => { mkdirSync(resolve(handbook,file,'..'),{recursive:true}); writeFileSync(join(handbook,file),text); };
write('index.md','# Handbook\n'); write('a/index.md','# Product rules\n'); write('b/index.md','# System rules\n');
write('a/one.md','# One\n\nKeep the blue button.\n'); write('b/two.md','# Two\n\nKeep the green button.\n');
const fact = (file:string,text:string) => ({file,section:'',span:text,fact:text,words:['button']});
let answers = [fact('a/one.md','Keep the blue button.'),fact('b/two.md','Keep the green button.')];
const answer = () => writeFileSync(join(stub,'build.txt'),JSON.stringify({entries:answers})); answer();
const file = join(state,'fact-index/facts.json'), vectors = join(state,'fact-index/vectors.npz');
const checks: string[] = [], measurements: object[] = [];
const check = (name:string,ok:boolean) => { if(!ok) throw new Error(name); checks.push(name); };
const read = (path:string) => readFileSync(path,'utf8');
const count = () => existsSync(join(root,'keys.txt')) ? read(join(root,'keys.txt')).split('\n').filter(Boolean).length : 0;
let sequence=0;
const proposal = async (name:string) => {
  const dir=join(root,`${++sequence}-${name}`), at=performance.now(); await propose('proof',[],dir);
  measurements.push({case:name,totalProposalMs:performance.now()-at,...JSON.parse(read(join(dir,'index-preparation.json')))}); return dir;
};
const fail = async (name:string,run:()=>unknown|Promise<unknown>,match:RegExp) => { let error='';try {await run();}catch(problem){error=String(problem);} check(name,match.test(error)); };
let problem='';
try {
  // The first fact index is a step that the person starts.
  await fail('A capture before the first build stops before any call',()=>proposal('before-build'),/no fact index yet/);check('The refused capture made no call and no index',count()===0&&!existsSync(file));
  await build('proof');
  const initial = await proposal('first');
  check('The first build creates a complete index',load(file)!.entries.length===2&&load(file)!.firstBuild==='done');
  const initialIds=load(file)!.entries.map(e=>e.id), before=read(file), beforeVectors=hash(readFileSync(vectors).toString('base64')), calls=count();
  const warm=await proposal('warm');
  check('Warm proposal makes no index call, writes no index, and adds no vector',count()===calls && read(file)===before && hash(readFileSync(vectors).toString('base64'))===beforeVectors && JSON.parse(read(join(warm,'index-preparation.json'))).embedded===0);
  reject(initial);
  write('a/one.md','# One\n\nKeep the red button.\n'); answers[0]=fact('a/one.md','Keep the red button.'); answer();
  const changed=await proposal('one-line');
  check('One line edit refreshes only its file and keeps the other ID',JSON.stringify(JSON.parse(read(join(changed,'index-preparation.json'))).changed)===JSON.stringify(['a/one.md']) && load(file)!.entries.find(e=>e.file==='b/two.md')!.id===initialIds[1]);
  write('a/new.md','# New\n\nKeep the white button.\n'); answers.push(fact('a/new.md','Keep the white button.'));answer();
  await proposal('added'); const beforeRemoval=count(); renameSync(join(handbook,'a/new.md'),join(root,'removed.md'));
  const removed=await proposal('removed');
  check('A removed file needs no model call and loses its facts',count()===beforeRemoval && !load(file)!.entries.some(e=>e.file==='a/new.md'));
  settings.exclude=['b/two.md'];writeFileSync(join(state,'settings.json'),JSON.stringify(settings));
  const excluded=await proposal('excluded');check('An excluded file loses its facts without a call',count()===beforeRemoval && !load(file)!.files['b/two.md']);
  settings.exclude=[];writeFileSync(join(state,'settings.json'),JSON.stringify(settings));await proposal('included-again');
  const otherId=load(file)!.entries.find(e=>e.file==='b/two.md')!.id;
  write('a/index.md','# Product rules\nKeep product choices.\n');
  const guide=await proposal('guide');
  check('A guide edit refreshes only its group',JSON.stringify(JSON.parse(read(join(guide,'index-preparation.json'))).changed)===JSON.stringify(['a/one.md']) && load(file)!.entries.find(e=>e.file==='b/two.md')!.id===otherId);
  writeFileSync(join(state,'rules.md'),read(join(state,'rules.md'))+'\n');const rulesCalls=count();await proposal('rules-only');check('rules.md alone causes no index call',count()===rulesCalls);
  const legacy=load(file)!;delete legacy.preparation;save(file,legacy);const migration=await proposal('migration');check('An old index gets measured guide metadata',JSON.parse(read(join(migration,'index-preparation.json'))).changed.length===2 && !!load(file)!.preparation);
  const valid=read(file);writeFileSync(file,'{broken');const corruptCalls=count();await fail('A corrupt index stops without calls',()=>proposal('corrupt'),/corrupt/);check('Corrupt bytes stay available',read(file)==='{broken'&&count()===corruptCalls);writeFileSync(file,valid);
  write('a/one.md','# One\n\nKeep the black button.\n');writeFileSync(join(stub,'build.txt'),'{}');
  await fail('Malformed index answers stop before proposal work',()=>proposal('bad-answer'),/invalid entries/);check('Failed build preserves the active index',read(file)===valid);
  writeFileSync(join(stub,'build.txt'),JSON.stringify({entries:[fact('a/one.md','Invented source.')] }));await fail('A fabricated span cannot publish',()=>proposal('bad-span'),/source text/);check('Fabricated span preserves the active index',read(file)===valid);
  answers[0]=fact('a/one.md','Keep the black button.');answer();
  renameSync(vectors,join(root,'vectors-preserved.npz'));writeFileSync(vectors,'bad vectors');
  await fail('Invalid vectors stop publication',()=>proposal('bad-vectors'),/embed.py failed/);// Since 2026-11-14 each group that passes is saved at once: the new fact stays, and the vectors are marked as not made.
  check('Vector failure keeps the saved facts and marks the vectors as not made',load(file)!.entries.some(e=>e.span==='Keep the black button.')&&!load(file)!.preparation?.vectors);renameSync(join(root,'vectors-preserved.npz'),vectors);
  await proposal('recovered');
  const snapshot=join(root,'snapshot');stage(readSetup('proof'),snapshot);const current=read(file);write('b/two.md','# Two\n\nKeep the yellow button.\n');
  // Force an update against the old snapshot to exercise the final manifest check.
  const old=load(file)!;delete old.preparation;save(file,old);const oldBytes=read(file);
  await fail('An edit during preparation prevents publication',()=>prepareIndex('proof',snapshot),/handbook changed/);check('Snapshot failure preserves the prior revision',read(file)===oldBytes);
  writeFileSync(file,current);answers[1]=fact('b/two.md','Keep the yellow button.');answer();const review=await proposal('review');
  write('a/one.md',read(join(handbook,'a/one.md'))+'\n');await fail('Accept refuses an unrelated file edit',()=>accept('proof',review),/handbook changed/);
  const lock=await takeLock(join(state,'lock'),0);try {await fail('A concurrent build cannot pass the lock',()=>build('proof'),/busy/);} finally{await lock.release();}
  const final=await proposal('accept');accept('proof',final);const afterAccept=count();await proposal('after-accept');check('Accept leaves an index ready for the next capture',count()===afterAccept);
  const emptyState=join(root,'data','empty');mkdirSync(emptyState,{recursive:true});writeFileSync(join(emptyState,'settings.json'),JSON.stringify({...settings,exclude:['*.md']}));cpSync(join(state,'rules.md'),join(emptyState,'rules.md'));
  const emptyCalls=count();await propose('empty',[],join(root,'empty-proposal'));check('No included content produces a valid empty index without calls',load(join(emptyState,'fact-index/facts.json'))!.entries.length===0&&count()===emptyCalls);
  write('a/large.md',('# Section\n\nShared requirement.\n\n').repeat(1100));answers.push(fact('a/large.md','Shared requirement.'));answer();const large=await proposal('large-file');check('A large file uses more than one bounded build part',JSON.parse(read(join(large,'index-preparation.json'))).calls>1);
  // Live failure: a copied clause ends with a period instead of the source comma.
  // Keep exact source words. Reject changed words and more than one possible match.
  const cacheFile='b/cache.md', clause='City page data is cached for one hour';
  const cacheLines=[clause+', and the homepage uses a separate cache.','Keep the server cache.','Keep the browser cache.','Keep the image cache.','Keep the route cache.','Keep the page cache.'];
  write(cacheFile,'# Cache\n\n## Limits\n\n'+cacheLines.join('\n')+'\n');
  const cacheFacts=[fact(cacheFile,clause+'.'),...cacheLines.slice(1).map(text=>fact(cacheFile,text))];answers.push(...cacheFacts);answer();
  const punctuation=await proposal('clause-punctuation');
  check('A unique clause punctuation change uses the exact source text without another call',load(file)!.entries.some(e=>e.file===cacheFile&&e.span===clause) && JSON.parse(read(join(punctuation,'index-preparation.json'))).calls===1);
  const unchanged=read(file);
  write('b/ambiguous.md','# Repeated\n\n'+clause+', and this cache is local.\n'+clause+', and this cache is shared.\n');
  answers.push(fact('b/ambiguous.md',clause+'.'));answer();
  await fail('A punctuation repair with two source matches stops publication',()=>proposal('ambiguous-clause'),/source text|span outside/);check('An unclear clause keeps the prior index',read(file)===unchanged);
  renameSync(join(handbook,'b/ambiguous.md'),join(root,'ambiguous-preserved.md'));answers=answers.filter(e=>e.file!=='b/ambiguous.md');
  cacheLines[3]='Keep the new image cache.';write(cacheFile,'# Cache\n\n## Limits\n\n'+cacheLines.join('\n')+'\n');
  writeFileSync(join(stub,'build.txt'),JSON.stringify({entries:[{file:cacheFile,span:cacheLines[3],fact:cacheLines[3],words:['cache']}]}));
  const lines=await proposal('changed-line-no-section');
  check('A changed-line answer needs no model section because code supplies it',load(file)!.entries.some(e=>e.file===cacheFile&&e.span===cacheLines[3]&&e.section==='Limits') && read(join(lines,'index/calls.json')).includes('build lines of'));
} catch(error) {problem=String(error);process.exitCode=1;}
finally {
  writeFileSync('tests/e2e/artifacts/index-refresh.json',JSON.stringify({run:relative(process.cwd(),root),checks,problem:problem||null,measurements},null,2)+'\n');
  console.log(JSON.stringify({checks:checks.length,problem:problem||null,run:root}));
}
