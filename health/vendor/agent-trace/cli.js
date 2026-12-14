#!/usr/bin/env node
import { createServer } from 'node:http';
import { fileStore } from './store/file.js';
import { traceHandler } from './server/handler.js';
import { worker } from './worker.js';
const help = `agent-trace

Usage:
  agent-trace serve [dir] [--port 4317] [--base-path /agent-trace] [--json]
  agent-trace worker
  agent-trace read DIR [RUN_ID ...]
  agent-trace --help

serve starts a viewer on 127.0.0.1. The trace API has no built-in authentication.
With --json, serve prints one JSON line with its port once it listens, for a host program.
worker reads JSON commands on stdin and prints JSON events on stdout. A host in another
language uses it to run calls and record a run. src/worker.ts lists the commands.
read prints each run as one JSON line, with the live text of calls that still run.`;
function page(base) {
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>agent-trace</title><script type="module" src="${base}/viewer.js"></script><style>
  :root{color-scheme:light dark;--page-bg:#f7f7f8;--panel-bg:#fff;--fg:#18181b;--muted:#71717a;--border:#e4e4e7;--selected:#eef4ff;--accent:#2563eb;--ok:#15803d;--warn:#b45309;--bad:#b91c1c;font:13px/1.45 ui-sans-serif,system-ui,sans-serif;color:var(--fg);background:var(--page-bg)}*{box-sizing:border-box}body{margin:0}.layout{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:100vh}.runs{padding:16px 12px;border-right:1px solid var(--border);background:var(--panel-bg)}.runs h1{font-size:15px;margin:0 6px 10px}.run{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;width:100%;border:0;border-radius:6px;background:transparent;padding:9px 8px;text-align:left;color:inherit;cursor:pointer}.run:hover{background:color-mix(in srgb,var(--fg) 4%,transparent)}.run.selected{background:var(--selected)}.run:focus-visible{outline:2px solid var(--accent);outline-offset:1px}.run strong{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.run-meta{grid-column:1/-1;color:var(--muted);font-size:12px;font-variant-numeric:tabular-nums}.run-status{display:flex;align-items:center}.dot{display:block;width:7px;height:7px;border-radius:50%;background:var(--muted)}.dot.done{background:var(--ok)}.dot.running{background:var(--warn)}.dot.failed{background:var(--bad)}.main{padding:24px;min-width:0}@media(max-width:650px){.layout{grid-template-columns:1fr;grid-template-rows:auto 1fr}.runs{border-right:0;border-bottom:1px solid var(--border)}.main{padding:12px}}@media(prefers-color-scheme:dark){:root{--page-bg:#09090b;--panel-bg:#111113;--fg:#f4f4f5;--muted:#a1a1aa;--border:#333338;--selected:#17213a;--accent:#60a5fa;--ok:#4ade80;--warn:#fbbf24;--bad:#f87171}}
  </style></head><body><div class="layout"><aside class="runs"><h1>Runs</h1><div id="runs"></div></aside><main class="main"><agent-trace id="trace" src="${base}"></agent-trace></main></div><script type="module">
  const list=document.querySelector('#runs'),trace=document.querySelector('#trace');let selected='';let refresh;
  function relative(iso){const seconds=Math.max(0,Math.floor((Date.now()-Date.parse(iso))/1000));if(seconds<60)return seconds+' sec ago';const minutes=Math.floor(seconds/60);if(minutes<60)return minutes+' min ago';const hours=Math.floor(minutes/60);if(hours<24)return hours+' hr ago';const days=Math.floor(hours/24);return days+' day'+(days===1?'':'s')+' ago'}
  async function load(){clearTimeout(refresh);const response=await fetch('${base}/runs',{cache:'no-store'});const runs=await response.json();if(!selected&&runs[0]){selected=runs[0].id;trace.run=selected}list.replaceChildren();for(const run of runs){const button=document.createElement('button');button.className='run'+(run.id===selected?' selected':'');const label=document.createElement('strong');label.textContent=run.label;const status=document.createElement('span');status.className='run-status';const dot=document.createElement('span');dot.className='dot '+run.status;dot.title=run.status;status.append(dot);const meta=document.createElement('span');meta.className='run-meta';meta.textContent=relative(run.startedAt)+' · '+run.callCount+' call'+(run.callCount===1?'':'s');meta.title=new Date(run.startedAt).toLocaleString();button.append(label,status,meta);button.addEventListener('click',()=>{selected=run.id;trace.run=run.id;for(const item of list.children)item.classList.toggle('selected',item===button)});list.append(button)}if(runs.some(run=>run.status==='running'))refresh=setTimeout(load,5000)}
  await load();
  </script></body></html>`;
}
// `agent-trace read DIR ID...` prints each run as one JSON line, in the order asked, for host programs.
// A missing run prints {"id": ..., "error": "Run not found"} so one missing run does not hide the others.
async function read(dir, ids) {
    const store = fileStore(dir);
    for (const id of ids) {
        try {
            process.stdout.write(`${JSON.stringify(await store.readRun(id))}\n`);
        }
        catch (error) {
            const message = error instanceof Error && error.message.startsWith('Run not found') ? 'Run not found' : String(error);
            process.stdout.write(`${JSON.stringify({ id, error: message })}\n`);
        }
    }
}
function parse(args) {
    if (args.includes('--help') || args.includes('-h') || args.length === 0)
        return undefined;
    if (args[0] === 'worker' && args.length === 1)
        return 'worker';
    if (args[0] === 'read') {
        if (args.length < 2)
            throw new Error('Usage: agent-trace read DIR [RUN_ID ...]');
        return { read: args[1], ids: args.slice(2) };
    }
    if (args[0] !== 'serve')
        throw new Error(`Unknown command: ${args.join(' ')}`);
    let dir = '.agent-trace';
    let port = 4317;
    let base = '/agent-trace';
    let json = false;
    for (let index = 1; index < args.length; index += 1) {
        if (args[index] === '--port') {
            port = Number(args[index + 1]);
            index += 1;
        }
        else if (args[index] === '--base-path') {
            base = '/' + (args[index + 1] ?? '').split('/').filter(Boolean).join('/');
            index += 1;
        }
        else if (args[index] === '--json')
            json = true;
        else
            dir = args[index];
    }
    if (!Number.isInteger(port) || port < 0 || port > 65_535)
        throw new Error('Port must be an integer from 0 to 65535');
    if (base === '/')
        throw new Error('--base-path needs a path, for example /agent-trace');
    return { dir, port, base, json };
}
try {
    const options = parse(process.argv.slice(2));
    if (!options) {
        console.log(help);
    }
    else if (options === 'worker') {
        await worker();
    }
    else if ('read' in options) {
        await read(options.read, options.ids);
    }
    else {
        const store = fileStore(options.dir);
        const handler = traceHandler({ store, basePath: options.base });
        const server = createServer((req, res) => {
            if (handler(req, res))
                return;
            if (req.method === 'GET' && new URL(req.url ?? '/', 'http://127.0.0.1').pathname === '/') {
                res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
                res.end(page(options.base));
                return;
            }
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('Not found');
        });
        const runs = await store.listRuns();
        const calls = runs.reduce((sum, run) => sum + run.callCount, 0);
        server.listen(options.port, '127.0.0.1', () => {
            const address = server.address();
            const port = typeof address === 'object' && address ? address.port : options.port;
            // A host program reads this one line to learn the port, so nothing else is printed.
            if (options.json) {
                console.log(JSON.stringify({ type: 'listening', port, basePath: options.base }));
                // The host keeps stdin open while it runs. When the host exits, stdin ends and the server stops with it.
                process.stdin.resume();
                process.stdin.on('end', () => process.exit(0));
                return;
            }
            console.log(`${runs.length} runs · ${calls} calls`);
            console.log(`Viewer on http://127.0.0.1:${port}`);
        });
    }
}
catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
}
