// The stand-ins of Claude Code, Codex and uv for the proofs: plain Node scripts, with no model call. setup-fixture.ts and
// package.ts write them into a folder of the proof. Each agent answers the setup test call and the calls of a capture,
// and refuses (exit 9) a call that does not come with the environment of the helper only (the receipt): the right HOME,
// USER and config folders, the runner folder as its working folder, and no key of a session.
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Expected = { CLAUDE_CONFIG_DIR?: string; CODEX_HOME?: string };

export const fakeUvSource = () => String.raw`const fs=require("fs"),rl=require("readline");function answer(line){const q=JSON.parse(line);fs.mkdirSync(q.cache,{recursive:true});console.log(JSON.stringify({embedded:q.facts.length,scores:q.queries.map(s=>q.facts.map(f=>s.includes("receipts expire")&&f.text.includes("receipts expire")||s.includes("deployment checklist")&&f.text.includes("deployment checklist")?0.95:0.1))}));}if(process.argv.includes("--serve"))rl.createInterface({input:process.stdin}).on("line",answer);else answer(fs.readFileSync(0,"utf8"));`;

export const fakeAgentSource = (host: "claude" | "codex", expected: Expected) => `
 const fs=require("node:fs"),args=process.argv.slice(2),host=${JSON.stringify(host)};
 const os=require("node:os");
 const status=args.join(" ")==="auth status" || args.join(" ")==="login status";
 if(args[0]==="app-server") {
   require("node:readline").createInterface({input:process.stdin}).on("line",line=>{
     const msg=JSON.parse(line);
     if(msg.id===1) console.log(JSON.stringify({id:1,result:{}}));
     if(msg.method==="hooks/list") {
       const path=process.env.CODEX_HOME+"/hooks.json";
       const hooks=Object.entries(JSON.parse(fs.readFileSync(path)).hooks).flatMap(([eventName,groups])=>groups.flatMap(g=>g.hooks.map(h=>({...h,eventName,sourcePath:path,enabled:true,trustStatus:"trusted"}))));
       console.log(JSON.stringify({id:2,result:{data:[{cwd:process.cwd(),hooks,errors:[]}]}}));
     }
   }); return;
 }
 if(!status && (!process.env.HOME || process.env.USER!==os.userInfo().username||process.env.LOGNAME!==process.env.USER||!/[\\\\/]\\.local[\\\\/]runner$/.test(process.cwd())||process.env.CODEX_THREAD_ID||process.env.ANTHROPIC_API_KEY||process.env.OPENAI_API_KEY||process.env.CMUX_SOCKET_PATH||process.env.CLAUDE_CONFIG_DIR!==${JSON.stringify(expected.CLAUDE_CONFIG_DIR)}||process.env.CODEX_HOME!==${JSON.stringify(expected.CODEX_HOME)}))process.exit(9);
 const mode=fs.existsSync(process.env.HOME+"/"+host+"-mode")?fs.readFileSync(process.env.HOME+"/"+host+"-mode","utf8"):"";
 if(status){console.log(host==="claude"?JSON.stringify({loggedIn:mode!=="out"}):mode==="out"?"Not logged in":"Logged in using ChatGPT");process.exit(mode==="out"?1:0);}
 if(args.includes("--version")){console.log(host==="claude"?"1.0.0 (Claude Code)":"codex-cli 1.0.0");process.exit(0);}
 if(host==="claude"?!args.includes("--safe-mode")||!args.includes("--tools"):!args.includes("--ephemeral")||!args.includes("read-only")||args.includes("sonnet"))process.exit(8);
 if(process.env.OPENAI_API_KEY||process.env.ANTHROPIC_API_KEY)process.exit(9);
 const prompt=fs.readFileSync(0,"utf8");
 const word=prompt.match(/^Reply with only this word: (ready-[a-f0-9-]+)$/)?.[1];
 function reply(answer){
   const usage={input_tokens:10,output_tokens:4};
   if(host==="claude")console.log(JSON.stringify({result:answer,usage}));
   else {console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:answer}}));console.log(JSON.stringify({type:"turn.completed",usage}));}
 }
 if(word){
   if(mode==="sleep"){setTimeout(()=>{},10000);return}
   if(mode==="out"||mode==="broken")process.exit(11);
   reply(word);return
 }
 fs.appendFileSync(process.env.HOME+"/calls",host+"\\n");
 if(fs.existsSync(process.env.HOME+"/record-prompts"))fs.appendFileSync(process.env.HOME+"/prompts.jsonl",JSON.stringify(prompt)+"\\n");
 const sample=fs.readFileSync(process.env.HOME+"/sentence","utf8"),sentence=sample,quote=sample;
 if(!sample||!prompt.includes(sample))process.exit(10);
 if(mode==="wait-for-setup" || mode==="wait-and-drop") {
   const setupExit=mode==="wait-and-drop";
   fs.writeFileSync(process.env.HOME+(setupExit?"/setup-capture-waiting":"/capture-waiting"),"");
   const until=Date.now()+20000;
   while(!fs.existsSync(process.env.HOME+(setupExit?"/release-setup-capture":"/setup-finished")) && Date.now()<until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,50);
 }
 if(mode==="broken"||mode==="out")process.exit(12);
 const file="product/decisions"+(sample.startsWith("The second campaign")?"-second":"")+".md";
 const drop=mode==="drop" || mode==="wait-and-drop";
 const operation=mode==="edit-line" ? JSON.parse(fs.readFileSync(process.env.HOME+"/edit-line.json","utf8"))
   : {op:"new_file",file,text:"# Decision\\n\\n"+sentence+"\\n",pieces:["decision"]};
 const answer=prompt.includes("discards")?(drop?{pieces:[],discards:[{what:sample,line:"one-task",reason:"One task only."}]}:{pieces:[{id:"decision",text:sample,type:"decision",line:"project-decision",from:[quote]}],discards:[]}):{operations:[operation],pieces:{decision:"Saved the decision."},summary:"Saved the decision."};
 if(host==="claude")console.log(JSON.stringify({result:JSON.stringify(answer),usage:{input_tokens:10,output_tokens:4}}));
 else {console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify(answer)}}));console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:10,output_tokens:4}}));}`;

// Write a Node script as a program of this folder. On Windows a .cmd file next to it starts it with this node.
export function writeProgram(folder: string, name: string, js: string) {
  const file = join(folder, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "#!" + process.execPath + "\n" + js);
  chmodSync(file, 0o755);
  if (process.platform === "win32") writeFileSync(file + ".cmd", "@\"" + process.execPath + "\" \"%~dp0" + name + "\" %*\r\n");
  return file;
}
