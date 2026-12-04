function size(value) {
  if (value < 1000) return String(value);
  return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
}

function lineText(summary) {
  let text;
  if (summary.sources === 0) {
    text = summary.partial ? 'Sources not counted' : 'Read nothing new';
  } else {
    const count = `${summary.sources}${summary.partial ? '+' : ''}`;
    const noun = summary.sources === 1 && !summary.partial ? 'source' : 'sources';
    text = `Read ${count} ${noun}`;
    if (summary.tokens != null) text += `, ~${size(summary.tokens)} tokens`;
  }
  return `${text} · view in /show-context`;
}

function storedLineMode(value) {
  if (value === true) return 'on';
  if (value === false) return 'off';
  return value === 'on' || value === 'off' || value === 'file' ? value : 'off';
}

function clear(state, $) {
  state.seq += 1;
  $.ui.status(undefined);
}

async function refresh($, state, event, turn) {
  const seq = ++state.seq;
  const epoch = state.epoch;
  const mode = state.line;
  if (mode === 'on') {
    let surfaces;
    try { surfaces = await $.session.surfaces(); } catch { return; }
    if (!surfaces.length || seq !== state.seq) return;
  }
  if (event.reason !== 'answer' || !event.answer.trim()
    || !turn || turn.turnId !== event.turnId || turn.epoch !== epoch) {
    if (mode === 'on') $.ui.status(undefined);
    return;
  }
  let sessionId;
  try { sessionId = await $.session.id(); } catch {
    if (mode === 'on') $.ui.status(undefined);
    return;
  }
  if (seq !== state.seq) return;
  const target = state.transcript?.sessionId === sessionId
    ? ['--transcript', state.transcript.path]
    : [sessionId];
  let result;
  try {
    result = await $.process.run(
      ['node', `${$.plugin.root}/bin/show-context.mjs`, '--last-turn', ...target],
      { stdin: JSON.stringify({ since: turn.since, answer: event.answer }), timeoutMs: 6000 }
    );
  } catch {
    if (mode === 'on' && seq === state.seq) $.ui.status(undefined);
    return;
  }
  let summary;
  try { summary = JSON.parse(result.stdout); } catch {}
  if (result.exitCode !== 0 || !summary?.complete) {
    if (mode === 'on' && seq === state.seq) $.ui.status(undefined);
    return;
  }
  let currentSession;
  try { currentSession = await $.session.id(); } catch { return; }
  if (seq !== state.seq || epoch !== state.epoch || sessionId !== currentSession || state.line !== mode) return;
  if (mode === 'on') {
    $.ui.status(lineText(summary));
    return;
  }
  let home;
  try { home = await $.env.get("HOME"); } catch { return; }
  if (!home || seq !== state.seq || epoch !== state.epoch || state.line !== mode) return;
  try { await $.fs.write(`${home}/.cache/show-context/line/${sessionId}.txt`, lineText(summary)); } catch {}
}

function oneLine(value) {
  return String(value || '').replaceAll(/\s+/g, ' ').trim();
}

async function openPage($, state) {
  let sessionId;
  try { sessionId = await $.session.id(); } catch (error) {
    $.ui.log(`Could not open the page: ${oneLine(error)}`);
    return;
  }
  const target = state.transcript?.sessionId === sessionId
    ? ['--transcript', state.transcript.path]
    : [sessionId];
  let result;
  try {
    result = await $.process.run(
      ['node', `${$.plugin.root}/bin/show-context.mjs`, '--json', '--no-file', '--latest', ...target],
      { timeoutMs: 20000 }
    );
  } catch (error) {
    if (/failed to start|ENOENT/.test(String(error))) $.ui.log('show-context needs Node.js 22 or later on PATH.');
    else $.ui.log(`Could not open the page: ${oneLine(error)}`);
    return;
  }
  const output = `${result.stdout}\n${result.stderr}`;
  if (output.includes('Node.js 22 or later is required')) {
    $.ui.log('show-context needs Node.js 22 or later on PATH.');
    return;
  }
  let value;
  try { value = JSON.parse(result.stdout); } catch {}
  if (result.exitCode === 0 && value?.opened === true) return;
  if (result.exitCode === 0 && value?.opened === false && typeof value.url === 'string') {
    $.ui.log(`No browser opened. Open this: ${value.url}`);
    return;
  }
  if (/session not found|cannot read transcript|transcript is empty/.test(output)) {
    $.ui.log('There is no conversation to show yet.');
    return;
  }
  $.ui.log(`Could not open the page: ${oneLine(output).replace(/^show-context:\s*/i, '')}`);
}

export const register = on => {
  const state = {
    epoch: 0,
    seq: 0,
    current: null,
    transcript: null,
    line: 'off',
    registered: false
  };

  on('session.start', async ($, event, next) => {
    try { state.line = storedLineMode(await $.store.get('line')); } catch { state.line = 'off'; }
    try {
      await $.command.register({
        name: 'show-context',
        description: 'Show the latest answer and its reads',
        argumentHint: '[line on|off|file]',
        immediate: true
      });
      state.registered = true;
    } catch { state.registered = false; }
    return next(event);
  });

  on('classic.SessionStart', async ($, event, next) => {
    if (!event.agent_id && event.transcript_path) {
      state.transcript = { sessionId: event.session_id, path: event.transcript_path };
    }
    return next(event);
  });

  on('classic.Stop', async ($, event, next) => {
    if (!event.agent_id && event.transcript_path) {
      state.transcript = { sessionId: event.session_id, path: event.transcript_path };
    }
    return next(event);
  });

  on('turn.start', async ($, event, next) => {
    if (event.agentId === undefined) {
      state.current = { turnId: event.turnId, epoch: state.epoch, since: Date.now() };
    }
    return next(event);
  });

  on('turn.complete', async ($, event, next) => {
    // A queued prompt can start the next turn while next() runs.
    const turn = state.current;
    const result = await next(event);
    if (event.agentId === undefined && state.line !== 'off') void refresh($, state, event, turn);
    return result;
  });

  on('session.end', async ($, event, next) => {
    state.epoch += 1;
    clear(state, $);
    state.transcript = null;
    state.current = null;
    return next(event);
  });

  on('command.run', { command: 'show-context' }, async ($, event, next) => {
    if (!state.registered) return next(event);
    const args = event.args.trim();
    if (args === 'line off') {
      state.line = 'off';
      clear(state, $);
      try { await $.store.set('line', 'off'); } catch {}
      $.ui.log('Line off.');
      return {};
    }
    if (args === 'line on') {
      state.line = 'on';
      state.seq += 1;
      try { await $.store.set('line', 'on'); } catch {}
      $.ui.log('Line on. It shows after the next answer.');
      return {};
    }
    if (args === 'line file') {
      state.line = 'file';
      clear(state, $);
      try { await $.store.set('line', 'file'); } catch {}
      $.ui.log('Line file. After each answer it goes to ~/.cache/show-context/line/<session id>.txt.');
      return {};
    }
    if (args) {
      $.ui.log('Use /show-context, /show-context line on|off|file.');
      return {};
    }
    await openPage($, state);
    return {};
  });
};
