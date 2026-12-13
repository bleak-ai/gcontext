import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { markFailed, onTempCleanup, stopProcessGroups } from "./tmp-run.mjs";
// @ts-expect-error The shared launcher is plain Node and also runs before TypeScript.
import { sandbox } from "./setup-sandbox.mjs";
export const repo = fileURLToPath(new URL("../../", import.meta.url));
type Options = { fail?: boolean; cwd?: string; input?: string; env?: NodeJS.ProcessEnv };
const watchers: string[] = [];
// Install state from an earlier local release for compatibility proofs.
export function legacyProject(project: string, env: NodeJS.ProcessEnv, options: { name?: string; handbook?: string; reader?: string; load?: boolean; statusLine?: boolean } = {}, resources = repo) {
  const source = 'import {initHandbook} from ' + JSON.stringify(join(repo, "src/cli/init.ts")) +
    '; await initHandbook(JSON.parse(process.argv[1]), process.argv[2]);';
  const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), "--input-type=module", "-e", source,
    JSON.stringify({ project, load: true, ...options }), resources], { cwd: project, env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}
const watcherPids = (file: string) => existsSync(file)
  ? readFileSync(file, "utf8").trim().split("\n").map(Number).filter(pid => Number.isSafeInteger(pid) && pid > 1)
  : [];
onTempCleanup(() => watchers.flatMap(watcherPids));
export function fixture() {
  const { root, env, bin } = sandbox() as { root: string; env: Record<string, string>; bin: string };
  watchers.push(join(env.HOME!, "proof-watchers"));
  const put = (file: string, body: string) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, body);
  };
  const project = join(env.HOME!, "Documents", "marketing-agent");
  put(join(project, "README.md"), "# Test project\n\nDelivery requires approval from the project owner.\n");
  for (const args of [["init", "-q"], ["add", "README.md"]]) {
    assert.equal(spawnSync("git", args, { cwd: project, env }).status, 0);
  }
  env.PATH = join(root, "software") + ":" + env.PATH;
  const compare = join(root, "software/uv");
  put(
    compare,
    "#!" + process.execPath + "\n" +
      String.raw
        `const fs=require("fs"),rl=require("readline");function answer(line){const q=JSON.parse(line);fs.mkdirSync(q.cache,{recursive:true});console.log(JSON.stringify({embedded:q.facts.length,scores:q.queries.map(s=>q.facts.map(f=>s.includes("receipts expire")&&f.text.includes("receipts expire")||s.includes("deployment checklist")&&f.text.includes("deployment checklist")?0.95:0.1))}));}if(process.argv.includes("--serve"))rl.createInterface({input:process.stdin}).on("line",answer);else answer(fs.readFileSync(0,"utf8"));`,
  );
  chmodSync(compare, 0o755);
  env.GCONTEXT_PROOF_CLI = join(repo, existsSync(join(repo, "dist/cli.js")) ? "dist/cli.js" : "bin/gcontext.js");
  put(
    join(bin, "launchctl"),
    "#!" + process.execPath +
      "\n" + String.raw`const fs=require("node:fs"),cp=require("node:child_process"),home=process.env.HOME;
const [cmd,target,plist]=process.argv.slice(2);
if(cmd==="bootstrap"){fs.writeFileSync(home+"/job",plist);return}
if(cmd==="bootout"){fs.writeFileSync(home+"/job","");return}
if(cmd!=="print"||!fs.existsSync(home+"/job")||!fs.readFileSync(home+"/job","utf8"))process.exit(1);
if(fs.existsSync(home+"/no-worker"))return;
const job=JSON.parse(cp.execFileSync("/usr/bin/plutil",["-convert","json","-o","-",fs.readFileSync(home+"/job","utf8")]));
const vars=Object.entries(job.EnvironmentVariables).map(([k,v])=>k+"="+v);
const arm=cp.spawn(process.execPath,[home+"/worker.cjs",JSON.stringify(vars),JSON.stringify(job.ProgramArguments)],{stdio:"ignore",detached:true});fs.appendFileSync(home+"/proof-watchers",arm.pid+"\n");arm.unref();`,
  );
  env.GCONTEXT_TEST_START_MS = "3000";
  const run = (args: string | string[], opts: Options = {}) => {
    const words = typeof args === "string" ? args.split(" ") : args;
    const r = spawnSync(process.execPath, [env.GCONTEXT_PROOF_CLI || join(repo, "bin/gcontext.js"), ...words], {
      cwd: opts.cwd ?? project,
      env: { ...env, ...opts.env },
      input: opts.input ?? "",
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      timeout: 90000,
    });
    if (r.error) throw r.error;
    assert.equal(r.status === 0, !opts.fail, words.join(" ") + "\n" + r.stdout + r.stderr);
    return r.stdout + r.stderr;
  };
  put(
    join(env.HOME!, "worker.cjs"),
    `const fs=require("node:fs"),cp=require("node:child_process");
const vars=JSON.parse(process.argv[2]),args=JSON.parse(process.argv[3]),dir=process.env.GCONTEXT_DATA_DIR+"/.local/tests";
const timer=setInterval(()=>{if(!fs.existsSync(dir))return;
const pending=fs.readdirSync(dir).some(n=>/^[a-f0-9-]+[.]json$/.test(n)&&!fs.existsSync(dir+"/"+n.replace(".json",".result.json")));
if(!pending)return;
clearInterval(timer);clearTimeout(stop);
const r=cp.spawnSync("/usr/bin/env",["-i",...vars,...args,"--once"],{encoding:"utf8"});
if(r.status!==0)fs.writeFileSync(process.env.HOME+"/worker-error",r.stderr);},30);
const stop=setTimeout(()=>clearInterval(timer),6000);`,
  );
  return { root, env, project, bin, put, run };
}
export async function proof(
  name: string,
  work: (
    scope: ReturnType<typeof fixture> & {
      output: (command: string, text: string) => void;
      check: (label: string, value: boolean) => void;
    },
  ) => unknown,
) {
  const standalone = name.startsWith("view") || name === "sessions";
  const command = standalone ? "e2e:" + name : "e2e:setup" + (name === "flow" ? "" : "-" + name);
  const rows = [
    "# Setup " + name + " proof",
    "",
    "Repeat with `" + (name === "sessions" ? "npm run " : "node tests/e2e/setup-sandbox.mjs run ") + command + "`.",
    "",
    "Temporary home, fake login service and agent executables, model runner set to stub.",
    "",
  ];
  try {
    const scope = fixture();
    rows.push("Fixture: " + scope.root, "");
    await work({
      ...scope,
      output: (command: string, text: string) => rows.push("", "## " + command, "", "~~~~text", text.trimEnd(), "~~~~"),
      check: (label, value) => {
        assert(value, label);
        rows.push("- Passed. " + label);
      },
    });
    rows.push("", "Result: passed.");
  } catch (e) {
    markFailed();
    rows.push("", "Result: failed. " + String(e).split("\n")[0]);
    throw e;
  } finally {
    for (const file of watchers) {
      if (!existsSync(file)) continue;
      const pids = watcherPids(file);
      const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      await stopProcessGroups(pids);
      assert(!pids.some(alive), "A fixture worker is still running");
      rows.push("Fixture workers stopped: " + pids.join(", ") + ".");
    }
    watchers.length = 0;
    writeFileSync(join(repo, "tests/e2e/artifacts/" + (standalone ? "" : "setup-") + name + ".md"), rows.join("\n") + "\n");
  }
}
export function agents(scope: ReturnType<typeof fixture>, absent: string[] = []) {
  const { env, bin, put } = scope;
  const executable = (file: string, js: string) => {
    put(file, "#!" + process.execPath + "\n" + js);
    chmodSync(file, 0o755);
  };
  for (const host of ["claude", "codex"]) {
    executable(
      join(bin, host),
      `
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
 if(!status && (!process.env.HOME || process.env.USER!==os.userInfo().username||process.env.LOGNAME!==process.env.USER||!process.cwd().endsWith("/.local/runner")||process.env.CODEX_THREAD_ID||process.env.ANTHROPIC_API_KEY||process.env.OPENAI_API_KEY||process.env.CMUX_SOCKET_PATH||process.env.CLAUDE_CONFIG_DIR!==${
        JSON.stringify(env.CLAUDE_CONFIG_DIR)
      }||process.env.CODEX_HOME!==${JSON.stringify(env.CODEX_HOME)}))process.exit(9);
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
 else {console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:JSON.stringify(answer)}}));console.log(JSON.stringify({type:"turn.completed",usage:{input_tokens:10,output_tokens:4}}));}`,
    );
  }
  for (const host of absent) renameSync(join(bin, host), join(bin, host + "-absent"));
  env.ANTHROPIC_API_KEY = "fixture-only";
  env.CMUX_SOCKET_PATH = "fixture-only";
  if (!env.CODEX_THREAD_ID) env.CLAUDE_CODE_SESSION_ID ??= "organizer";
}

// The root guide of a setup handbook with its placeholder filled and the product line made a link, as the agent does
// when it writes the first page of product/.
export function rootGuide(book: string, sentence: string) {
  return readFileSync(join(book, "index.md"), "utf8").replace(/\{\{.*?\}\}/g, sentence)
    .replace("- product/ (no pages yet):", "- [product/](product/index.md):");
}
export function dailyProject(scope: ReturnType<typeof fixture>, active = true) {
  const { root, env, project, put, run } = scope;
  const book = join(project, "handbook");
  agents(scope);
  const requestAt = new Date().toISOString();
  const read = run("setup yes");
  assert(read.includes("Step 3 of 5"), read);
  const base = join(env.GCONTEXT_DATA_DIR!, ".local/projects"), dir = join(base, readdirSync(base)[0]!);
  const report = join(book, "references/setup-report.md");
  put(
    report,
    readFileSync(report, "utf8").replace(
      "| README.md | | | |",
      "| README.md | current | product/overview.md | Project overview. |",
    ) + "None.\n",
  );
  put(join(book, "index.md"), rootGuide(book, "Delivery"));
  put(join(book, "product/index.md"), "[Overview](overview.md): The delivery rules.");
  put(join(book, "product/overview.md"), readFileSync(join(project, "README.md"), "utf8"));
  if (active) {
    const ready = run("setup check");
    assert(ready.includes("Your handbook is ready"), ready);
  }
  const p = JSON.parse(readFileSync(join(dir, "project.json"), "utf8"));
  function end(host: "claude" | "codex", session: string, text: string) {
    const at = new Date().toISOString(),
      file = host === "claude"
        ? join(env.CLAUDE_CONFIG_DIR!, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), session + ".jsonl")
        : join(env.CODEX_HOME!, "sessions", "rollout-" + session + ".jsonl");
    const rows = host === "claude"
      ? [{
        type: "user",
        uuid: session,
        cwd: project,
        sessionId: session,
        timestamp: at,
        message: { role: "user", content: text },
      }]
      : [{ type: "session_meta", payload: { id: session, cwd: project, source: "cli" } }, {
        type: "response_item",
        timestamp: at,
        payload: { role: "user", type: "message", content: [{ type: "input_text", text }] },
      }];
    put(file, rows.map((r) => JSON.stringify(r)).join("\n"));
    put(join(env.HOME!, "sentence"), text);
    for (const type of ["SessionStart", "SessionEnd", "SessionEnd"]) {
      run(["local-event", host, type], {
        input: JSON.stringify({ cwd: project, session_id: session, transcript_path: file, hook_event_name: type }),
      });
    }
    run("local-worker --once");
    const results = join(dir, "results");
    const result = existsSync(results) &&
      readdirSync(results).map((n) => JSON.parse(readFileSync(join(results, n), "utf8"))).find((r) => r.session === session);
    if (!result) throw Error("No receipt for " + session + " in " + dir);
    return result;
  }
  return { book, dir, p, end, requestAt };
}
