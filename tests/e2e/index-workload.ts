// Repeatable local-cost benchmark with real fact vectors and fixed build answers.
// --baseline uses an archived HEAD in runs/index-baseline-code. Never use live model calls.
import { mkdirSync,readFileSync,writeFileSync,readdirSync,statSync,renameSync,existsSync } from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const baseline=process.argv.includes('--baseline'), code=baseline?resolve('tests/e2e/runs/index-baseline-code'):resolve('.');
const {build}=await import(pathToFileURL(join(code,'src/gateway/facts/build.ts')).href);
const {propose}=await import(pathToFileURL(join(code,'src/gateway/proposal/addition.ts')).href);
const root=resolve('tests/e2e/runs',`index-workload-${baseline?'baseline':'current'}-${Date.now()}`), stub=join(root,'stub');mkdirSync(stub,{recursive:true});
Object.assign(process.env,{GCONTEXT_DATA_DIR:join(root,'data'),GCONTEXT_MODEL_PROVIDER:'stub',GCONTEXT_STUB:stub,GCONTEXT_STUB_KEYS:join(root,'keys.txt'),UV_CACHE_DIR:resolve('tests/e2e/runs/cache/uv'),UV_PYTHON_INSTALL_DIR:resolve('tests/e2e/runs/cache/python'),FASTEMBED_CACHE_PATH:resolve('tests/e2e/runs/cache/fastembed')});
const read=(p:string)=>readFileSync(p,'utf8'), rows:any[]=[];
const log=console.log;console.log=()=>{};
for(const size of [10,100,1000]) {
  const name=`size-${size}`, state=join(root,'data',name), handbook=join(root,name);mkdirSync(state,{recursive:true});mkdirSync(handbook,{recursive:true});
  writeFileSync(join(state,'settings.json'),JSON.stringify({handbook,reader:{name:'package',location:join(root,'inbox')},model:'sonnet'}));
  writeFileSync(join(state,'rules.md'),read('templates/rules.md').replaceAll('{{name}}',name));
  writeFileSync(join(handbook,'index.md'),'# Handbook\n');
  let facts:any[]=[];for(let n=0;n<size;n++) {
    const group=n<size/2?'a':'b';mkdirSync(join(handbook,group),{recursive:true});writeFileSync(join(handbook,group,'index.md'),`# ${group}\n`);
    const file=`${group}/file-${n}.md`, span=`Keep requirement ${n}.`;
    writeFileSync(join(handbook,file),n===0?(`# Section\n\n${span}\n\n`).repeat(1100):`# Requirement\n\n${span}\n`);
    facts.push({file,section:'',span,fact:span,words:['requirement']});
  }
  const answer=()=>writeFileSync(join(stub,'build.txt'),JSON.stringify({entries:facts}));answer();
  const keys=()=>existsSync(join(root,'keys.txt'))?read(join(root,'keys.txt')).split('\n').filter(Boolean).length:0;
  let seq=0; const prepare=async(label:string,initial=false)=>{
    const at=performance.now(), before=keys(), dir=join(root,`${name}-${++seq}-${label}`);
    if(baseline&&initial) await build(name);
    await propose(name,[],dir);
    let reports:any[]=[];
    if(baseline) {
      const builds=join(state,'builds');reports=existsSync(builds)?readdirSync(builds).map(d=>join(builds,d,'build.json')).filter(existsSync).map(p=>JSON.parse(read(p))):[];
    } else if(existsSync(join(dir,'index/build.json'))) reports=[JSON.parse(read(join(dir,'index/build.json')))];
    const calls=keys()-before, last=reports.at(-1);
    const preparation = !baseline ? JSON.parse(read(join(dir,'index-preparation.json'))) : undefined;
    return {case:label,totalMs:performance.now()-at,indexCalls:calls,newVectors:preparation?.embedded ?? (calls ? last?.embedded ?? 0 : 0),...(preparation ? {preparation} : {})};
  };
  const initial=await prepare('first',true), warm=[];for(let n=0;n<6;n++){const result=await prepare('warm');if(n)warm.push(result);}
  const sorted=warm.map(x=>x.totalMs).sort((a,b)=>a-b);const cases:any[]=[initial];
  const target=`a/file-1.md`;writeFileSync(join(handbook,target),'# Requirement\n\nKeep the updated requirement.\n');facts[1]={...facts[1],span:'Keep the updated requirement.',fact:'Keep the updated requirement.'};answer();cases.push(await prepare('one-line'));
  const extra={file:'a/new.md',section:'',span:'Keep the new requirement.',fact:'Keep the new requirement.',words:['requirement']};facts.push(extra);writeFileSync(join(handbook,extra.file),'# New\n\n'+extra.span+'\n');answer();cases.push(await prepare('added'));
  renameSync(join(handbook,extra.file),join(root,name+'-removed.md'));facts=facts.filter(f=>f.file!==extra.file);answer();cases.push(await prepare('removed'));
  writeFileSync(join(handbook,'a/index.md'),'# Product requirements\nKeep the product choices.\n');cases.push(await prepare('guide'));
  const files=(dir:string):string[]=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
  rows.push({files:size,sourceBytes:files(handbook).reduce((n,p)=>n+statSync(p).size,0),firstEmbeddingStartupIncluded:true,warm:{medianMs:sorted[2],p95Ms:sorted[4],indexCalls:warm.reduce((n,x)=>n+x.indexCalls,0),newVectors:warm.reduce((n,x)=>n+x.newVectors,0)},cases});
}
console.log=log;
const output='tests/e2e/artifacts/index-workload.json',prior=existsSync(output)?JSON.parse(read(output)):{};
const report=baseline?{baseline:rows}:{...prior,current:rows,passed:rows.every((r,i)=>r.warm.indexCalls===0&&r.warm.newVectors===0&&r.warm.medianMs<=prior.baseline[i].warm.medianMs+Math.max(50,prior.baseline[i].warm.medianMs*.2))};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));if(!baseline&&!report.passed)process.exitCode=1;
