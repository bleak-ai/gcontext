import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { fileStore } from '../store/file.js';
import { subscribe, subscribeRun } from '../trace/bus.js';
import { isActive } from '../store/live.js';
function sendJson(res, status, value) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
}
function html(value) {
    return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
function runPage(basePath, tokenHeader) {
    const base = html(basePath);
    const header = html(tokenHeader ?? '');
    return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>agent-trace</title><script id="viewer" type="module" src="${base}/viewer.js" data-base-path="${base}" data-token-header="${header}"></script><style>
  :root{color-scheme:light dark}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}agent-trace{display:block;width:100%;height:100%}
  </style></head><body><script type="module">
  // The element is made after the viewer defines it, with its headers and attributes set before it connects,
  // so its first request already carries the token.
  const viewer=document.querySelector('#viewer');await customElements.whenDefined('agent-trace');
  const trace=document.createElement('agent-trace');
  const encoded=location.pathname.slice(location.pathname.lastIndexOf('/')+1);let id;try{id=decodeURIComponent(encoded)}catch{id=encoded}
  const fragment=new URLSearchParams(location.hash.slice(1)),token=fragment.get('token'),givenHeader=fragment.get('header'),configuredHeader=viewer.dataset.tokenHeader;
  if(token){const name=givenHeader||configuredHeader||'authorization';trace.headers={[name]:givenHeader||configuredHeader?token:'Bearer '+token}}
  trace.setAttribute('src',viewer.dataset.basePath);trace.setAttribute('run',id);trace.setAttribute('layout','page');
  const call=new URLSearchParams(location.search).get('call');if(call)trace.setAttribute('call',call);
  document.addEventListener('run-loaded',event=>{document.title=event.detail.label+' - agent-trace'});
  document.addEventListener('call-selected',event=>{const url=new URL(location.href);url.searchParams.set('call',event.detail.callId);history.replaceState(null,'',url.pathname+url.search+url.hash)});
  document.body.append(trace);
  </script></body></html>`;
}
function sendEvent(res, event, value) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`);
}
function missing(error) {
    return error instanceof Error && error.message.startsWith('Run not found:');
}
// The latest time the run data shows any work, so a reader that connects late to a crashed run does not wait a full idle limit.
function lastActivity(run) {
    let latest = Date.parse(run.startedAt) || 0;
    for (const item of run.items) {
        const at = item.kind === 'note'
            ? Date.parse(item.at)
            : Date.parse(item.timing.startedAt) + (item.timing.totalMs ?? 0);
        if (Number.isFinite(at) && at > latest)
            latest = at;
    }
    return latest;
}
async function streamRun(store, id, req, res, idleMs) {
    const seen = new Map();
    const active = new Set();
    const local = new Set();
    const buffered = new Map();
    let ready = false, closed = false;
    // ends: the run header promised a run.end line. Old traces do not have it and keep the old rule.
    let ends = false;
    let busEndedAt;
    let lastChange = Date.now();
    const interval = Math.min(500, Math.max(20, Math.floor(idleMs / 4)));
    let pollTimer, heartbeat;
    function remember(item, json) {
        seen.set(item.id, json);
        if (item.kind === 'call' && isActive(item))
            active.add(item.id);
        else
            active.delete(item.id);
    }
    function publish(item) {
        if (closed)
            return;
        // A terminal call or note is immutable. A late disk read cannot reopen it.
        if (seen.has(item.id) && !active.has(item.id))
            return;
        const json = JSON.stringify(item);
        if (seen.get(item.id) === json)
            return;
        remember(item, json);
        lastChange = Date.now();
        res.write(`event: ${item.kind}\ndata: ${json}\n\n`);
    }
    const unsubscribe = subscribe(id, item => {
        local.add(item.id);
        lastChange = Date.now();
        if (!ready)
            buffered.set(item.id, item);
        else {
            publish(item);
            if (!ends && !store.readLive && !active.size)
                finish();
        }
    });
    // The bus tells an in-process reader about the end, also for stores without readLive.
    const unsubscribeRun = subscribeRun(id, event => {
        if (!ready)
            busEndedAt = event.endedAt;
        else
            end({ endedAt: event.endedAt });
    });
    function close() {
        closed = true;
        clearTimeout(pollTimer);
        clearInterval(heartbeat);
        unsubscribe();
        unsubscribeRun();
    }
    function end(value) {
        if (closed)
            return;
        sendEvent(res, 'end', value);
        finish();
    }
    function finish() {
        close();
        res.end();
    }
    req.on('close', close);
    async function poll() {
        try {
            const run = await store.readRun(id);
            const live = store.readLive ? await store.readLive(id) : undefined;
            if (closed)
                return;
            const snapshots = new Map(live?.map(call => [call.id, call]));
            const ended = [];
            for (const item of run.items) {
                const snapshot = snapshots.get(item.id);
                snapshots.delete(item.id);
                if (item.kind === 'call' && !isActive(item))
                    ended.push(item);
                // Between call.end and the next poll, a folded call.start may have no snapshot.
                // Only use that start to introduce a call, never to replace live text.
                else if (!local.has(item.id) && (snapshot || !seen.has(item.id)))
                    publish(snapshot ?? item);
            }
            for (const call of snapshots.values())
                if (!local.has(call.id))
                    publish(call);
            // Announce any new calls and notes before a final event can close the viewer.
            for (const item of ended)
                publish(item);
            if (run.endedAt !== undefined) {
                end({ endedAt: run.endedAt });
                return;
            }
            const idle = !active.size && !live?.length;
            if (!ends && idle) {
                finish();
                return;
            }
            // The writer promised a run.end but went quiet: it most likely crashed.
            if (ends && idle && Date.now() - lastChange >= idleMs) {
                end({ interrupted: true });
                return;
            }
            pollTimer = setTimeout(() => void poll(), ends ? interval : 500);
        }
        catch {
            if (!closed)
                finish();
        }
    }
    try {
        const run = await store.readRun(id);
        if (closed)
            return;
        res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-store',
            connection: 'keep-alive',
        });
        sendEvent(res, 'run', run);
        ends = run.ends === true;
        lastChange = Math.min(Date.now(), Math.max(lastActivity(run), Date.now() - idleMs));
        for (const item of run.items)
            remember(item, JSON.stringify(item));
        for (const item of buffered.values())
            publish(item);
        buffered.clear();
        ready = true;
        const endedAt = run.endedAt ?? busEndedAt;
        if (endedAt !== undefined) {
            end({ endedAt });
            return;
        }
        if (ends)
            pollTimer = setTimeout(() => void poll(), interval);
        else if (store.readLive)
            pollTimer = setTimeout(() => void poll(), 500);
        else if (!active.size) {
            finish();
            return;
        }
        heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 15_000);
    }
    catch (error) {
        if (closed)
            return;
        close();
        sendJson(res, missing(error) ? 404 : 500, { error: missing(error) ? 'Run not found' : String(error) });
    }
}
export function traceHandler(options = {}) {
    const store = options.store ?? fileStore();
    const idleMs = Math.max(0, options.idleMs ?? 120_000);
    const basePath = `/${(options.basePath ?? '/agent-trace').split('/').filter(Boolean).join('/')}`;
    const viewerPath = fileURLToPath(new URL('../viewer.js', import.meta.url));
    return (req, res) => {
        let url;
        try {
            url = new URL(req.url ?? '/', 'http://127.0.0.1');
        }
        catch {
            return false;
        }
        if (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`))
            return false;
        if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method not allowed' });
            return true;
        }
        const relative = url.pathname.slice(basePath.length) || '/';
        if (relative === '/runs') {
            void store.listRuns({
                ...(url.searchParams.has('label') ? { label: url.searchParams.get('label') ?? '' } : {}),
                ...(url.searchParams.has('limit') ? { limit: Math.max(0, Number.parseInt(url.searchParams.get('limit') ?? '', 10) || 0) } : {}),
            }).then((runs) => sendJson(res, 200, runs), (error) => sendJson(res, 500, { error: String(error) }));
            return true;
        }
        if (relative === '/viewer.js') {
            void readFile(viewerPath).then((source) => {
                res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
                res.end(source);
            }, () => sendJson(res, 500, { error: 'Viewer bundle not found. Run the package build first.' }));
            return true;
        }
        if (/^\/view\/[^/]+$/.test(relative)) {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
            res.end(runPage(basePath, options.tokenHeader));
            return true;
        }
        const liveMatch = relative.match(/^\/runs\/([^/]+)\/live$/);
        if (liveMatch) {
            const id = decodeURIComponent(liveMatch[1]);
            void streamRun(store, id, req, res, idleMs);
            return true;
        }
        const runMatch = relative.match(/^\/runs\/([^/]+)$/);
        if (runMatch) {
            const id = decodeURIComponent(runMatch[1]);
            void store.readRun(id).then((run) => sendJson(res, 200, run), (error) => sendJson(res, missing(error) ? 404 : 500, { error: missing(error) ? 'Run not found' : String(error) }));
            return true;
        }
        sendJson(res, 404, { error: 'Not found' });
        return true;
    };
}
export function expressTraces(options = {}) {
    const handler = traceHandler(options);
    return (req, res, next) => {
        if (!handler(req, res))
            next();
    };
}
