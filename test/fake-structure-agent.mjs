// A fake Claude Code agent for find mode in the file structure check. It makes no model call.
// It acts like a simple real agent, so its results depend on the structure of the files:
// - It reads the entry files of its input, and follows their Markdown links.
// - It prefers a link whose name or path has a word of its search. Else it takes the oldest link.
// - Read gives at most 2000 lines, with line numbers, as the real Read tool.
// - When no link is left, it searches one time with Grep, and reads the files that match.
// - It stops after 10 tool calls, or when it finds the text it looks for.
// - When it reads the old value first, it gives the old value.
// It knows what to look for from CONTEXT_HEALTH_FAKE_AGENT (a JSON file, keyed by question):
// { needle, stale, search }. Its input never holds them, as for the real agent.
// It prints the events of `claude -p --output-format stream-json --verbose`, with turns and tokens.
// With CONTEXT_HEALTH_FAKE_AGENT_LOG set, it appends one JSON line per run: { question, files, input }.
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const MAX_CALLS = 10;
const MAX_LINES = 2000;

function listFiles(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function links(file, text, files) {
  const found = [];
  for (const match of text.matchAll(/\[([^\]]*)\]\(([^)#\s]+)\)/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), match[2]));
    if (files.includes(target)) found.push({ label: match[1], path: target });
  }
  return found;
}

export function fakeAgentKnows(question) {
  if (!process.env.CONTEXT_HEALTH_FAKE_AGENT) return false;
  return Boolean(JSON.parse(readFileSync(process.env.CONTEXT_HEALTH_FAKE_AGENT, 'utf8'))[question]);
}

export async function runFakeAgent(input) {
  const cwd = process.cwd();
  const files = listFiles(cwd);
  const script = JSON.parse(readFileSync(process.env.CONTEXT_HEALTH_FAKE_AGENT, 'utf8'))[input.question];
  if (process.env.CONTEXT_HEALTH_FAKE_AGENT_LOG) {
    appendFileSync(process.env.CONTEXT_HEALTH_FAKE_AGENT_LOG, JSON.stringify({ question: input.question, files, input }) + '\n');
  }
  const words = script.search.toLowerCase().split(/\s+/).filter(word => word.length >= 4);
  const events = [{ type: 'system', subtype: 'init', cwd, tools: ['Read', 'Grep', 'Glob'] }];
  let calls = 0;
  let chars = 0;
  let hit = null;
  const lineOf = (text, needle) => text.split('\n').find(row => row.includes(needle))?.replace(/^\s*\d+\t/, '');
  const look = (file, shown) => {
    if (hit) return;
    const stale = script.stale && lineOf(shown, script.stale);
    const line = lineOf(shown, script.needle);
    if (stale) hit = { source: file, quote: stale };
    else if (line) hit = { source: file, quote: line };
  };
  const call = (name, toolInput, content) => {
    const id = 'toolu_' + String(calls).padStart(4, '0');
    calls++;
    chars += content.length;
    events.push({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input: toolInput }] } });
    events.push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] } });
  };
  const read = new Set();
  const readFile = file => {
    read.add(file);
    const text = readFileSync(path.join(cwd, file), 'utf8');
    const shown = text.split('\n').slice(0, MAX_LINES).map((line, i) => String(i + 1).padStart(6) + '\t' + line).join('\n');
    call('Read', { file_path: path.join(cwd, file) }, shown);
    look(file, shown);
    return links(file, text, files);
  };

  let queue = [];
  for (const entry of input.entryFiles) if (files.includes(entry)) queue.push(...readFile(entry));
  let searched = false;
  while (calls < MAX_CALLS && !hit) {
    queue = queue.filter(item => !read.has(item.path));
    if (queue.length) {
      const preferred = queue.find(item => words.some(word => (item.label + ' ' + item.path).toLowerCase().includes(word)));
      const next = preferred ?? queue[0];
      queue.splice(queue.indexOf(next), 1);
      queue.push(...readFile(next.path));
    } else if (!searched) {
      searched = true;
      const matches = files.filter(file => readFileSync(path.join(cwd, file), 'utf8').toLowerCase().includes(script.search.toLowerCase()));
      call('Grep', { pattern: script.search, '-i': true, output_mode: 'files_with_matches' },
        matches.length ? 'Found ' + matches.length + ' files\n' + matches.map(file => path.join(cwd, file)).join('\n') : 'No files found');
      queue.unshift(...matches.filter(file => !read.has(file)).map(file => ({ label: '', path: file })));
    } else break;
  }

  const finding = hit ?? { source: '', quote: '' };
  events.push({ type: 'result', subtype: 'success', is_error: false, result: JSON.stringify(finding), num_turns: calls + 1,
    total_cost_usd: Math.round(chars / 400) / 1000, duration_ms: 1000 + calls * 100,
    usage: { input_tokens: Math.round(chars / 4) + 500, output_tokens: 60 }, modelUsage: { 'fixture-sonnet': {} } });
  // Wait for the write: a large output to a pipe is lost when the process exits first.
  await new Promise(resolve => process.stdout.write(events.map(event => JSON.stringify(event)).join('\n') + '\n', resolve));
}
