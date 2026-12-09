// Exercise the shipped UI and local HTTP server together, including the connection while an AI job is active.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const repo = path.resolve(import.meta.dirname, '..');
const gcontext = process.env.CONTEXT_HEALTH_TEST_GCONTEXT;

async function until(read, description) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const result = await read();
    if (result) return result;
    await delay(20);
  }
  assert.fail(description);
}

test(
  'Owners can follow and stop AI from another screen, reconnect and inspect a benchmark verdict',
  { timeout: 60000 },
  async t => {
    const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-interface-'));
    const root = path.join(work, 'handbook');
    const data = path.join(work, 'data');
    const claudeHome = path.join(work, 'claude');
    const control = path.join(work, 'fake-control.json');
    const callsFile = path.join(work, 'calls.jsonl');
    const generationCalls = () => existsSync(callsFile) ? readFileSync(callsFile, 'utf8').trim().split('\n')
      .map(line => JSON.parse(line)).filter(call => call.stdin.includes('"task":"context-health-map-questions-v3"')) : [];
    mkdirSync(path.join(root, 'docs'), { recursive: true });
    mkdirSync(claudeHome);
    writeFileSync(path.join(root, 'CLAUDE.md'), 'See [release instructions](docs/publishing.md).');
    writeFileSync(path.join(root, 'docs/publishing.md'), 'Publish from the stable branch.');
    const sessionId = '98000001-0000-0000-0000-000000000000';
    const sessionFolder = path.join(claudeHome, 'projects', root.replace(/[^A-Za-z0-9]/g, '-'));
    const readPath = path.join(root, 'docs/checklist.md');
    const content = 'Check the release checklist.';
    writeFileSync(readPath, content);
    mkdirSync(sessionFolder, { recursive: true });
    const records = [
      { type: 'user', message: { role: 'user', content: 'Review the checklist.' } },
      { type: 'assistant', message: { id: 'release-message', role: 'assistant', content: [
        { type: 'tool_use', id: 'release-read', name: 'Read', input: { file_path: readPath } }
      ] } },
      { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'release-read', content }] },
        toolUseResult: { type: 'text', file: { filePath: readPath, content, numLines: 1 } } }
    ];
    writeFileSync(path.join(sessionFolder, sessionId + '.jsonl'), records.map((record, i) => JSON.stringify({
      ...record, cwd: root, sessionId, entrypoint: 'cli', uuid: 'record-' + i, timestamp: '2026-11-01T10:00:0' + i + '.000Z'
    })).join('\n') + '\n');
    const companion = path.join(work, 'companion', 'bin');
    mkdirSync(companion, { recursive: true });
    writeFileSync(path.join(companion, 'show-context.mjs'), 'console.log("http://127.0.0.1:12345/session/");\n');
    symlinkSync('show-context.mjs', path.join(companion, 'show-context'));

    const server = spawn(
      process.execPath,
      ['bin/context-health.mjs', 'ui', '--port', '0', '--no-open', '--claude-settings-home', claudeHome],
      {
        cwd: repo,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PATH: companion + path.delimiter + process.env.PATH,
          CONTEXT_HEALTH_HOME: data,
          CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test/fake-claude.mjs'),
          CONTEXT_HEALTH_FAKE_CONTROL: control,
          CONTEXT_HEALTH_FAKE_LOG: callsFile
        }
      }
    );
    t.after(() => server.kill('SIGTERM'));
    let base;
    for await (const line of createInterface({ input: server.stdout })) {
      base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (base) break;
    }
    assert.ok(base, 'Local fixture server started');

    const [html, script, workspace, evidenceScript, viewerScript] = await Promise.all(
      ['/', '/app.js', '/map-versions.js', '/project-evidence.js', '/agent-trace-viewer.js'].map(async resource => (await fetch(base + resource)).text())
    );
    assert.match(html, /<script type="module" src="\/agent-trace-viewer.js"><\/script>/);
    const errors = [];
    const dom = new JSDOM(html, {
      url: base,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      virtualConsole: new VirtualConsole().on('jsdomError', error => errors.push(error.message))
    });
    const w = dom.window;
    // The trace viewer observes its size, and jsdom has no layout or ResizeObserver.
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    const d = w.document;
    const select = expression => d.querySelector(expression);
    const visibleButton = (label, parent = d) =>
      [...parent.querySelectorAll('button')].find(b => b.textContent.trim() === label && !b.disabled);
    const press = async (label, parent) =>
      (await until(() => visibleButton(label, parent), 'Missing enabled action: ' + label)).click();
    const headers = { 'x-context-health-token': select('meta[name=token]').content, 'content-type': 'application/json' };
    const api = async (method, route, body, status = 200) => {
      const response = await fetch(base + '/api' + route, { method, headers, body: body && JSON.stringify(body) });
      assert.equal(response.status, status);
      return response.json();
    };
    const { key } = await api('POST', '/projects', { root });
    const prefix = '/projects/' + key;
    await until(async () => (await api('GET', prefix)).activity?.status === 'done', 'First local report finished');
    const reportFile = path.join(data, key, 'report.json');
    const report = JSON.parse(readFileSync(reportFile, 'utf8'));
    report.groups.list = [{ id: 'g1', label: 'Ship a release', members: [{ sessionId: 'sample', intentId: 'i1' }] }];
    report.needs.sessions = [
      {
        sessionId: 'sample',
        intents: [{ intentId: 'i1', needs: [{ kind: 'file', scope: 'project', path: 'docs/publishing.md' }] }]
      }
    ];
    const read = report.sessions.list.find(session => session.sessionId === sessionId).events.find(event => event.kind === 'read');
    report.needs.sessions.push({ sessionId, intents: [{ intentId: 'i1', needs: [{
      id: 'n1', kind: 'file', path: read.path, firstEvent: read.i, firstMessage: read.message, thread: read.thread
    }] }] });
    report.routes.intents.push({ sessionId, intentId: 'i1', needs: [{ needId: 'n1', path: read.path }] });
    report.health.v1.questions.find(question => question.key === 'find').items.push({ kind: 'file', path: read.path, uses: 1 });
    Object.assign(report.health.v1, {
      shown: 'thin', score: 67, base: { ...report.health.v1.base, needs: 30 },
      grades: { served: 13, slow: 13, searched: 1, missed: 3, total: 30 },
      proof: { status: 'not-enough', checks: { enough: false, searchRate: null, typedFactRate: null },
        grades: { served: { needs: 0 }, other: { needs: 0 } } }
    });
    writeFileSync(reportFile, JSON.stringify(report));

    // jsdom lacks native dialogs, ES module loading and EventSource. Deliver events
    // from the real server stream and allow the test to interrupt the connection.
    let stream;
    w.EventSource = class {
      constructor(resource) {
        this.resource = resource;
        stream = this;
        this.connect();
      }
      connect() {
        this.controller = new AbortController();
        const xhr = new w.XMLHttpRequest();
        const start = this.controller;
        let offset = 0;
        xhr.open('GET', this.resource);
        xhr.onprogress = () => {
          if (start.signal.aborted) return;
          if (offset === 0) this.onopen?.();
          const data = xhr.responseText.slice(offset);
          const end = data.lastIndexOf('\n\n');
          if (end < 0) return;
          offset += end + 2;
          if (data.slice(0, end).includes('data:')) this.onmessage?.();
        };
        xhr.onerror = () => this.onerror?.();
        start.signal.addEventListener('abort', () => xhr.abort(), { once: true });
        xhr.send();
      }
      disconnect() {
        this.controller.abort();
        this.onerror?.();
      }
    };
    t.after(() => {
      stream?.controller.abort();
      w.close();
    });
    const inspectionCalls = [];
    w.fetch = (url, options = {}) => {
      if (url.endsWith('/inspect-requests')) inspectionCalls.push(JSON.parse(options.body));
      // The viewer passes an AbortSignal of jsdom. The fetch of Node needs its own.
      const { signal, ...rest } = options;
      const controller = new AbortController();
      if (signal?.aborted) controller.abort();
      else signal?.addEventListener('abort', () => controller.abort());
      return fetch(new URL(url, base), { ...rest, signal: controller.signal });
    };
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event('close'));
    };
    w.eval(
      workspace.replace('export async function openWorkspace', 'async function openWorkspace') +
        '\nwindow.workspaceModule={openWorkspace};'
    );
    // The viewer of agent-trace, as index.html loads it. jsdom runs no module script, so its export goes.
    w.eval(viewerScript.replace(/export\s*\{[^}]*\};?\s*$/, ''));
    w.eval(evidenceScript.replaceAll('export function ', 'function ') +
      '\nwindow.evidenceModule={createProjectEvidence,fixPrompt,workedScore};');
    w.eval(script.replace("await import('/map-versions.js')", 'window.workspaceModule')
      .replace("import('/project-evidence.js')", 'Promise.resolve(window.evidenceModule)'));

    const statuses = [];
    const expectStatus = async label => {
      await until(() => select('#activity-text').textContent === label, 'Expected global status: ' + label);
      statuses.push(label);
    };
    await expectStatus('No active tasks');
    (await until(() => select('.project-row'), 'Project list')).click();
    const evidence = await api('GET', prefix + '/evidence');
    const finding = evidence.findings.find(group => group.kind === 'links').items.find(item => item.occurrences.length);
    assert.equal(finding.occurrences[0].sessionId, sessionId);
    const target = await api('POST', prefix + '/session-link', { id: sessionId, readId: finding.occurrences[0].readId });
    assert.equal(JSON.parse(new URL(target.url).searchParams.get('read')).toolUseId, 'release-read');
    await api('POST', prefix + '/session-link', { id: sessionId, readId: 'a'.repeat(64) }, 400);
    const sessionRow = await until(() => select('[data-session="' + sessionId + '"]'), 'The saved session is listed');
    sessionRow.open = true;
    await until(() => sessionRow.textContent.includes(read.path), 'The session shows its saved file reads');
    const occurrence = select('[aria-labelledby="project-findings"] details');
    assert.ok(occurrence, select('[aria-labelledby="project-findings"]')?.textContent);
    assert.match(occurrence.textContent, /Message \d+.*Main agent.*File read/s);
    occurrence.open = true;
    assert.ok(visibleButton('Open file read in show-context', occurrence));
    const fixText = w.evidenceModule.fixPrompt(evidence.findings, [{
      question: 'Where should the checklist live?', expected: 'In docs', answer: 'At the root'
    }]);
    assert.match(fixText, /## Failed benchmark questions\n[\s\S]+## Broken or missing links/);
    await press('Save first version');
    select('dialog form input').value = 'Original map';
    select('dialog form').requestSubmit();
    const savedPicker = await until(() => select('select[aria-label="Map version"]'), 'Saved and current maps can be selected');
    const savedId = savedPicker.value;
    savedPicker.value = 'current-project-files';
    savedPicker.dispatchEvent(new w.Event('change'));
    const liveScore = await until(() => select('.work-score-help')?.textContent.includes('67 out of 100') &&
      select('.work-score-help').textContent, 'The legacy project report shows the current estimate and worked sum');
    assert.match(liveScore, /13 \+ 7 = 20 points out of 30/);
    assert.match(select('.work-readout').textContent, /67.*Estimate/);
    assert.equal(new URL(select('#map-explorer iframe').src).pathname, '/p/' + key + '/report.html');
    assert.equal(visibleButton('Generate from intents'), undefined);
    assert.equal(visibleButton('Run all questions'), undefined);
    const currentPicker = select('select[aria-label="Map version"]');
    currentPicker.value = savedId;
    currentPicker.dispatchEvent(new w.Event('change'));
    await press('Generate from intents');
    const intent = select('.work-picker input');
    assert.ok(intent);
    assert.match(select('.work-picker').textContent, /excerpts from Original map.*adds new questions to shared benchmarks/);
    intent.click();
    const state = await api('GET', prefix + '/map-versions');
    assert.equal(state.questions.length, 0);
    assert.equal(inspectionCalls.length, 0, 'Showing the picker and choosing an intent does not read prompt data');
    const intentInspector = select('.work-picker [data-request-inspector]');
    intentInspector.open = true;
    await until(() => {
      const error = intentInspector.querySelector('[role="alert"]');
      if (error?.textContent) assert.fail(error.textContent);
      return intentInspector.querySelector('[data-request-view="preview"] pre[aria-label="Input passed to the runner"]');
    }, 'The intent request preview appears');
    assert.equal(inspectionCalls.at(-1).operation, 'intents');
    assert.deepEqual(inspectionCalls.at(-1).intentIds, [state.intents[0].id]);
    assert.match(intentInspector.textContent, /Ship a release/);
    intentInspector.open = false;
    writeFileSync(control, JSON.stringify({ pauseIntent: state.intents[0].id }));
    await press('Generate for 1 intent');
    await expectStatus('Work in progress');
    // While the paused call works, its run is readable through the agent-trace API, with the call running.
    const liveRun = await until(async () => (await api('GET', prefix + '/agent-trace/runs'))
      .find(run => run.meta?.operation === 'intents' && run.status === 'running'), 'The running question generation is recorded');
    const [liveCall] = (await api('GET', prefix + '/agent-trace/runs/' + liveRun.id)).items;
    assert.deepEqual([liveCall.kind, liveCall.status, liveCall.label], ['call', 'running', 'Draft questions for Ship a release']);
    assert.equal(JSON.parse(liveCall.sent.input).task, 'context-health-map-questions-v1');
    select('#breadcrumb a').click();
    await until(() => select('.project-row'), 'Owner can leave the project');
    select('#activity-toggle').click();
    const details = select('#dialog');
    assert.match(details.textContent, /Drafting questions from selected intents/);
    assert.match(details.textContent, /Original map/);
    stream.disconnect();
    await expectStatus('Reconnecting');
    assert.match(details.textContent, /last known activity/);
    assert.equal(visibleButton('Stop', details), undefined);
    stream.connect();
    await expectStatus('Work in progress');
    await press('Stop', details);
    await expectStatus('No active tasks');
    assert.match(details.textContent, /Stopped/);
    await until(async () => (await api('GET', prefix + '/agent-trace/runs/' + liveRun.id)).items[0].status === 'cancelled',
      'Stop ends the recorded call as cancelled');
    details.close();
    select('.project-row').click();

    writeFileSync(control, '{}');
    await press('Generate from intents');
    select('.work-intent-list input').click();
    await press('Generate for 1 intent');
    await until(() => select('.work-table tbody tr'), 'Generated question is in the shared table');
    assert.match(select('.work-table').textContent, /stable branch/);
    await press('Run all questions');
    assert.match(details.textContent, /reads the saved project files.*saves the result and supporting evidence/);
    assert.equal((await api('GET', prefix + '/map-versions')).results.length, 0);
    const benchmarkInspector = details.querySelector('[data-request-inspector]');
    benchmarkInspector.open = true;
    await until(() => benchmarkInspector.querySelector('[data-request-view="preview"] pre[aria-label="Prompt"]'), 'Benchmark confirmation offers an exact preview');
    assert.equal(inspectionCalls.at(-1).operation, 'benchmark');
    assert.equal(inspectionCalls.at(-1).pairs.length, 1);
    assert.match(benchmarkInspector.textContent, /Working folder/);
    await press('Run 1 check', details);
    await press('Correct');
    assert.match(details.textContent, /Expected phrase/);
    assert.match(details.textContent, /Verified in the text read/);
    assert.match(details.textContent, /docs\/publishing.md/);
    const verdict = details.textContent;
    details.close();
    select('#activity-toggle').click();
    await press('Inspect requests', details);
    // The recorded run shows in the <agent-trace> viewer, which reads the agent-trace API of the project with the token.
    const viewer = await until(() => details.querySelector('[data-request-view="recorded"] agent-trace'), 'Activity opens the recorded benchmark run');
    assert.ok(inspectionCalls.at(-1).runId);
    assert.equal(inspectionCalls.at(-1).operation, 'benchmark');
    assert.equal(viewer.getAttribute('run'), inspectionCalls.at(-1).runId);
    assert.equal(viewer.getAttribute('src'), '/api' + prefix + '/agent-trace');
    assert.equal(viewer.headers['x-context-health-token'], headers['x-context-health-token']);
    const recording = await until(() => /INPUT/.test(viewer.shadowRoot?.textContent ?? '') && viewer.shadowRoot.textContent,
      'The viewer shows what the benchmark call sent');
    assert.match(recording, /Run benchmark questions/);
    assert.match(recording, /SYSTEM\nSubmit one JSON object using structured output|SYSTEM\nAnswer the question/);
    assert.match(recording, /context-health-map-benchmark-v1/);
    assert.match(recording, /done/);
    details.close();
    await press('Update project report');
    const projectInspector = details.querySelector('[data-request-inspector]');
    const beforeProjectInspect = inspectionCalls.length;
    projectInspector.open = true;
    await until(() => projectInspector.querySelector('[data-request-view="preview"]'), 'Report dialog offers analysis inspection');
    assert.equal(inspectionCalls.length, beforeProjectInspect + 1);
    assert.equal(inspectionCalls.at(-1).operation, 'analysis');
    const action = projectInspector.querySelector('.request-controls select');
    action.value = 'fix';
    action.dispatchEvent(new w.Event('change'));
    await until(() => projectInspector.textContent.includes('Open a finding to preview its edit request.'), 'The report dialog also offers edit request history');
    assert.equal(inspectionCalls.at(-1).operation, 'fix');
    await press('Refresh locally', details);
    await expectStatus('Working locally');
    assert.match(select('#activity-task').textContent, /Report refresh/);
    await expectStatus('No active tasks');
    await press('Refactor context');
    await press('Copy refactor prompt', details);
    // Clipboard access can be denied, including on local dashboards. The owner
    // can still copy the complete selected text or return later to copy again.
    await press('Done', details);
    (await until(() => visibleButton('Copy refactor prompt', select('.work-overview')), 'Copy again from the open refactor')).click();
    const prompt = details.querySelector('textarea').value;
    assert.ok(prompt.includes(root));
    assert.match(prompt, /read.only[\s\S]+wait for my explicit approval[\s\S]+after i approve/i);
    assert.doesNotMatch(prompt, /stable branch|which branch do we publish from/i);
    // Failure 43 of e2e-file-structure.test.mjs: the page text follows the analysis of the trials.
    assert.doesNotMatch(prompt, /rewrite them as one coherent explanation|file tree you would choose/i);
    assert.match(prompt, /move the text with its own words/i);
    assert.match(prompt, /missing content[\s\S]{0,80}do not write it from a guess/i);
    assert.match(prompt, /so that the entry file does not grow/i);
    let copied;
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async text => { copied = text; } } });
    await press('Copy refactor prompt', details);
    await until(() => !details.open, 'Copied the prompt and returned to the project');
    assert.equal(copied, prompt);
    await press('Review file changes');
    await until(() => details.textContent.includes('No file changes'), 'Empty review explains what to do next');
    assert.equal(visibleButton('Save new version', details), undefined);
    writeFileSync(path.join(root, 'CLAUDE.md'), 'Start with the [release guide](docs/publishing.md) when shipping.');
    await press('Check again', details);
    const field = await until(() => [...details.querySelectorAll('label')].find(l => l.textContent === 'New version name')?.querySelector('input'), 'Reviewed changes can be named');
    const file = [...details.querySelectorAll('summary')].find(el => el.textContent.includes('CLAUDE.md'));
    assert.ok(file);
    file.click();
    await until(() => details.textContent.includes('when shipping.'), 'The owner sees the changed text');
    field.value = 'Release handbook';
    field.dispatchEvent(new w.Event('input'));
    await press('Save new version', details);
    await until(() => select('.work-table.paired') && !details.open, 'Saving selected the child and opened the parent comparison');
    const headings = [...select('.work-table').querySelectorAll('thead th')].map(el => el.textContent);
    assert.ok(headings.includes('Agent answer · Original map'));
    assert.ok(headings.includes('Agent answer · Release handbook'));
    assert.ok(visibleButton('Correct', select('.work-table')));
    assert.ok(visibleButton('Run question', select('.work-table')));
    const beforeRemoval = await api('GET', prefix + '/map-versions');
    const [original, child] = beforeRemoval.versions;
    async function expectReport(version, mode) {
      const expected = '/p/' + key + '/maps/' + version.id + '/report.html';
      return until(() => {
        const frame = select('#map-explorer iframe');
        if (!frame) return;
        const url = new URL(frame.src);
        return url.pathname === expected && url.searchParams.get('revision') === version.revision && url.searchParams.get('view') === mode;
      }, 'Expected the ' + mode + ' report for ' + version.name);
    }
    await expectReport(child, 'explorer');
    const childFrame = select('#map-explorer iframe');
    await press('View full report');
    await expectReport(child, 'full');
    let mapScrolled = false;
    select('#map-explorer').scrollIntoView = () => { mapScrolled = true; };
    await press('View context map');
    await expectReport(child, 'explorer');
    assert.equal(mapScrolled, true);
    await press('View full report');
    await expectReport(child, 'full');
    const versionPicker = select('select[aria-label="Map version"]');
    versionPicker.value = original.id;
    versionPicker.dispatchEvent(new w.Event('change'));
    await expectReport(original, 'full');
    await press('Back to map');
    await expectReport(original, 'explorer');
    w.dispatchEvent(new w.MessageEvent('message', {
      origin: 'null', source: select('#map-explorer iframe').contentWindow,
      data: { type: 'context-health-action', action: 'old-path' }
    }));
    assert.equal(details.open, false, 'Reading a saved report cannot open settings for the current folder');
    assert.equal(childFrame.isConnected, false, 'The previous graph is gone after the version changes');
    const question = beforeRemoval.questions[0];
    assert.equal(beforeRemoval.results[0].questionId, question.id);
    await press('Remove', select('.work-table'));
    assert.ok(details.textContent.includes(question.question));
    assert.match(details.textContent, /results from every version/);
    await press('Cancel', details);
    assert.equal((await api('GET', prefix + '/map-versions')).results.length, 1);
    await press('Remove', select('.work-table'));
    await press('Remove question', details);
    await until(() => select('.work-empty')?.textContent.includes('No benchmark questions yet'), 'Removed the last question');
    const afterRemoval = await api('GET', prefix + '/map-versions');
    assert.deepEqual(afterRemoval.questions, []);
    assert.deepEqual(afterRemoval.results, []);
    assert.deepEqual(afterRemoval.versions, beforeRemoval.versions);

    // The full generator stays read-only until Start, only saves checked choices, and rejects stale report evidence.
    versionPicker.value = child.id;
    versionPicker.dispatchEvent(new w.Event('change'));
    const currentReport = JSON.parse(readFileSync(reportFile, 'utf8'));
    currentReport.groups = { list: [{ label: 'Ship a release', count: 3, members: [{ sessionId: 's1', intentId: 'i1' }] }] };
    currentReport.intents.sessions = [{ sessionId: 's1', status: 'ok', intents: [{ id: 'i1', goal: 'Ship it',
      corrections: [{ quote: 'give me the full path', text: 'Share prototypes as a file path' }] }] }];
    writeFileSync(reportFile, JSON.stringify(currentReport));
    const generation = prefix + '/map-questions/project-generation/';
    const plan = await api('POST', generation + 'estimate', { versionId: child.id });
    const scope = { versionId: child.id, revision: plan.revision, reportKey: plan.reportKey };
    await api('POST', generation + 'start', scope, 400);
    await press('Generate from project');
    const start = await until(() => visibleButton('Start', details), 'Project generator asks for confirmation');
    const generatorInspector = details.querySelector('[data-request-inspector]');
    generatorInspector.open = true;
    await until(() => generatorInspector.querySelector('[data-request-view="preview"] pre[aria-label="Input passed to the runner"]'), 'Project generation preview');
    assert.match(generatorInspector.textContent, /Ship a release/);
    assert.equal(generationCalls().length, 0);
    start.click();
    const reviewed = await until(() => details.querySelector('.work-generated-list'), 'Grounded questions can be reviewed');
    assert.match(reviewed.textContent, /Expected answerFrom the stable branch/);
    assert.match(reviewed.textContent, /docs\/publishing.md.*Publish from the stable branch/);
    assert.match(reviewed.textContent, /From your corrections.*give me the full path/);
    assert.doesNotMatch(reviewed.textContent, /Fridays/);
    assert.equal((await api('GET', prefix + '/map-versions')).questions.length, 0);
    const history = await api('POST', prefix + '/inspect-requests', { operation: 'generate', versionId: child.id });
    const recorded = await api('GET', prefix + '/agent-trace/runs/' + history.runs[0].id);
    const calls = generationCalls();
    assert.equal(calls.length, 2);
    assert.deepEqual(recorded.items.filter(item => item.kind === 'call').map(call => call.sent.input), calls.map(call => call.stdin));
    const draft = (await api('POST', generation + 'estimate', { versionId: child.id })).batch;
    assert.equal(draft.id, history.runs[0].batchId);
    reviewed.querySelector('input').click();
    await press('Save selected questions', details);
    await until(() => details.textContent.includes('Saved 1 question.'), 'The selected question was saved');
    const generated = (await api('GET', prefix + '/map-versions')).questions;
    assert.equal(generated.length, 1);
    const candidate = draft.candidates.find(q => q.selectable && q.question !== generated[0].question);
    currentReport.sessions.list.push({ title: 'One more analyzed session' });
    writeFileSync(reportFile, JSON.stringify(currentReport));
    const stale = await api('POST', generation + 'save', { ...scope, batchId: draft.id, candidateIds: [candidate.id] }, 409);
    assert.match(stale.error, /The project report changed/);
    details.close();
    await press('Generate from project');
    await until(() => details.textContent.includes('This draft uses an earlier report'), 'An older draft can still be reviewed');
    assert.ok([...details.querySelectorAll('.work-generated-list input')].every(input => input.disabled));
    assert.equal(visibleButton('Save selected questions', details), undefined);
    assert.ok(visibleButton('Generate a new draft', details));
    assert.equal(generationCalls().length, 2);

    assert.equal((await api('GET', prefix)).autoAnalysis, null);
    assert.deepEqual(errors, []);

    writeFileSync(reportFile, JSON.stringify(report));
    const parentOrigin = 'http://localhost:7788';
    const { ticket } = await api('POST', '/projects/register', { root, parent: parentOrigin });
    const embeddedUrl = new URL('/workspace', base);
    embeddedUrl.search = new URLSearchParams({ project: key, parent: parentOrigin, ticket });
    const embeddedResponse = await fetch(embeddedUrl);
    assert.equal(embeddedResponse.headers.get('content-security-policy').split('frame-ancestors ')[1], parentOrigin);
    const unauthorized = new URL(embeddedUrl);
    unauthorized.searchParams.set('parent', 'http://localhost:7799');
    assert.equal((await fetch(unauthorized)).status, 403);
    const embeddedDom = new JSDOM(await embeddedResponse.text(), {
      url: embeddedUrl.href, runScripts: 'outside-only', pretendToBeVisual: true
    });
    const ew = embeddedDom.window;
    t.after(() => ew.close());
    const messages = [];
    const host = { postMessage: (data, origin) => messages.push({ data, origin }) };
    ew.parent = host;
    ew.EventSource = class {};
    ew.fetch = (url, options) => fetch(new URL(url, base), options);
    let scroll = 0;
    Object.defineProperty(ew, 'scrollY', { get: () => scroll });
    ew.scrollTo = options => { scroll = options.top; };
    ew.eval(workspace.replace('export async function openWorkspace', 'async function openWorkspace') +
      '\nwindow.workspaceModule={openWorkspace};');
    ew.eval(evidenceScript.replaceAll('export function ', 'function ') +
      '\nwindow.evidenceModule={createProjectEvidence,fixPrompt,workedScore};');
    ew.eval(script.replace("await import('/map-versions.js')", 'window.workspaceModule')
      .replace("import('/project-evidence.js')", 'Promise.resolve(window.evidenceModule)'));
    const move = (view, scope = {}, origin = parentOrigin, source = host) => ew.dispatchEvent(new ew.MessageEvent('message', {
      origin, source, data: { type: 'gcontext-workspace-view', view, ...scope }
    }));
    move('dashboard', {}, 'http://localhost:7799');
    move('dashboard', {}, parentOrigin, ew);
    assert.equal(ew.document.body.dataset.workspaceView, 'hidden');
    move('dashboard');
    const ed = ew.document;
    const selected = await until(() => ed.querySelector('select[aria-label="Map version"]'), 'Embedded dashboard versions');
    selected.value = child.id;
    selected.dispatchEvent(new ew.Event('change'));
    const beforeOpen = await until(() => ed.querySelector('[aria-labelledby="project-findings"] details'), 'Embedded finding evidence');
    beforeOpen.open = true;
    await delay(50);
    scroll = 431;
    ew.dispatchEvent(new ew.Event('scroll'));
    (await until(() => visibleButton('View in session', beforeOpen), 'Embedded occurrence button')).click();
    const link = messages.find(({ data }) => data.type === 'context-health-session');
    assert.deepEqual({ ...link.data }, { type: 'context-health-session', session: sessionId, readId: finding.occurrences[0].readId });
    assert.equal(link.origin, parentOrigin);
    assert.equal(ed.querySelector('#project-tools #activity-toggle').id, 'activity-toggle');
    assert.equal(ed.querySelector('#map-explorer iframe'), null);
    move('hidden');
    scroll = 0;
    move('dashboard');
    await until(() => scroll === 431, 'Embedded scroll restored after closing transcript');
    assert.equal(ed.querySelector('select[aria-label="Map version"]').value, child.id);
    assert.equal(beforeOpen.open && beforeOpen.isConnected, true);
    move('map', { version: original.id, file: read.path, session: sessionId, files: true });
    const embeddedFrame = await until(() => ed.querySelector('#map-explorer iframe'), 'Embedded map report');
    const mapUrl = new URL(embeddedFrame.src);
    assert.ok(mapUrl.pathname.includes('/maps/' + original.id + '/'));
    assert.equal(mapUrl.searchParams.get('file'), read.path);
    assert.equal(mapUrl.searchParams.get('session'), sessionId);
    const mapResponse = await fetch(mapUrl);
    assert.equal(mapResponse.status, 200);
    assert.match(mapResponse.headers.get('content-security-policy'), /frame-ancestors 'self' http:\/\/localhost:7788/);
    assert.match(await mapResponse.text(), /This map has no evidence for the requested session/);
    const fileFrame = ed.querySelector('#workspace-saved-files iframe');
    assert.equal((await fetch(fileFrame.src)).status, 200);
    const embeddedToken = ed.querySelector('meta[name=token]').content;
    const scopedHeaders = { 'x-context-health-token': embeddedToken, 'x-context-health-project': key, 'x-context-health-parent': parentOrigin };
    assert.notEqual(embeddedToken, headers['x-context-health-token']);
    assert.equal((await fetch(base + '/api/projects', { headers: scopedHeaders })).status, 403);
    assert.equal((await fetch(base + '/api/projects/other-project', { headers: scopedHeaders })).status, 403);
    move('map', { version: 'current-project-files', fullReport: true });
    assert.ok(ed.querySelector('#map-explorer iframe').src.includes('/p/' + key + '/report.html?'));
    assert.equal(new URL(ed.querySelector('#map-explorer iframe').src).searchParams.get('view'), 'full');

    const artifact = path.join(repo, 'out', 'e2e-dashboard-workflow');
    mkdirSync(artifact, { recursive: true });
    writeFileSync(path.join(artifact, 'workspace-navigation.json'), JSON.stringify({
      session: sessionId, readId: link.data.readId, parentOrigin, dashboardVersion: child.id,
      expandedFindingRestored: beforeOpen.open, scrollRestored: 431,
      mapVersion: original.id, file: read.path, sessionScope: mapUrl.searchParams.get('session'),
      crossProjectAccessRefused: true, currentFullReport: true
    }, null, 2) + '\n');
    writeFileSync(path.join(artifact, 'finding-and-read.json'), JSON.stringify({
      finding, read: JSON.parse(new URL(target.url).searchParams.get('read')), fixText, liveScore
    }, null, 2) + '\n');
    writeFileSync(path.join(artifact, 'project-generation.json'), JSON.stringify({
      versionId: child.id, batchId: draft.id, saved: generated.map(q => q.question), recordedRequests: recorded.items.length,
      rejectedStaleSave: stale.error
    }, null, 2) + '\n');
    writeFileSync(
      path.join(artifact, 'activity-and-verdict.json'),
      JSON.stringify(
        { statuses, inspected: inspectionCalls.map(({ operation, runId }) => ({ operation, recorded: Boolean(runId) })), verdict, result: beforeRemoval.results[0], comparisonHeadings: headings, remainingQuestions: afterRemoval.questions.length, remainingResults: afterRemoval.results.length },
        null,
        2
      )
    );
  }
);

// Use the companion's actual session-end analysis and a paused fake model call to exercise both orders of the race.
test('gcontext automatic analysis shares its preference and run with Context Health', { skip: !gcontext, timeout: 60000 }, async t => {
  const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-auto-')));
  const root = path.join(work, 'indoeuromap');
  const data = path.join(work, 'health');
  const registration = path.join(work, 'gcontext', '.local', 'projects', createHash('sha256').update(root).digest('hex').slice(0, 24));
  const claudeHome = path.join(work, 'claude');
  const control = path.join(work, 'control.json');
  const log = path.join(work, 'calls.jsonl');
  const keyOf = value => value.replace(/[^A-Za-z0-9]/g, '-');
  const former = '/Users/example/projects/indoeuromap';
  const session = '22222222-0000-0000-0000-000000000000.jsonl';
  const sessions = path.join(claudeHome, 'projects', keyOf(root));
  mkdirSync(root);
  mkdirSync(registration, { recursive: true });
  mkdirSync(sessions, { recursive: true });
  execFileSync('git', ['-C', root, 'init', '-q']);
  writeFileSync(path.join(root, 'CLAUDE.md'), 'Use the release guides.');
  writeFileSync(path.join(registration, 'project.json'), JSON.stringify({ project: root, phase: 'active' }));
  const command = [process.execPath, path.join(gcontext, 'bin/gcontext.js'), 'local-event', 'claude', 'SessionEnd']
    .map(value => JSON.stringify(value)).join(' ');
  writeFileSync(path.join(claudeHome, 'settings.json'), JSON.stringify({ hooks: { SessionEnd: [{ hooks: [{ type: 'command', command }] }] } }));
  const records = readFileSync(path.join(repo, 'fixtures/claude-settings-home/projects', keyOf(former), session), 'utf8');
  writeFileSync(path.join(sessions, session), records.replaceAll(former, root));
  writeFileSync(control, JSON.stringify({ pauseAnalysis: true }));
  const env = {
    ...process.env, GCONTEXT_DATA_DIR: path.join(work, 'gcontext'), GCONTEXT_HEALTH_TOOL: repo,
    CONTEXT_HEALTH_HOME: data, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test/fake-claude.mjs'),
    CONTEXT_HEALTH_FAKE_CONTROL: control, CONTEXT_HEALTH_FAKE_LOG: log
  };
  const server = spawn(process.execPath, ['bin/context-health.mjs', 'ui', '--port', '0', '--no-open', '--claude-settings-home', claudeHome],
    { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => server.kill('SIGTERM'));
  let base;
  for await (const line of createInterface({ input: server.stdout })) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert.ok(base);
  const html = await (await fetch(base)).text();
  const headers = { 'x-context-health-token': html.match(/<meta name="token" content="([^"]+)"/)[1], 'content-type': 'application/json' };
  const request = async (method, route, body, status = 200) => {
    const response = await fetch(base + '/api' + route, { method, headers, body: body && JSON.stringify(body) });
    const answer = await response.json();
    assert.equal(response.status, status, answer.error);
    return answer;
  };
  const { key } = await request('POST', '/projects', { root });
  const prefix = '/projects/' + key;
  const get = () => request('GET', prefix);
  const changed = status => until(async () => {
    const current = (await get()).activity;
    return current?.status === status && current;
  }, 'Expected activity ' + status);
  const hook = () => execFileSync(process.execPath, ['--input-type=module', '-e',
    'const { load } = await import(process.argv[1]); await (await load("health-tools")).requestCheck(process.argv[2]);',
    pathToFileURL(path.join(gcontext, 'bin/dev.js')).href, root], { env, timeout: 10000 });
  const mark = path.join(data, '.runs', key + '.json');
  const readMark = () => JSON.parse(readFileSync(mark, 'utf8'));
  const calls = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  t.after(() => {
    try { if (readMark().auto) process.kill(-readMark().pid, 'SIGTERM'); } catch { /* The fixture already stopped. */ }
  });
  await changed('done');
  assert.deepEqual((await get()).autoAnalysis, { on: null, last: null });
  hook();
  assert.equal(calls().length, 0);

  await request('PUT', prefix + '/automatic-analysis', { on: true });
  hook();
  const automatic = await changed('running');
  assert.match(automatic.id, /^gcontext-/);
  assert.equal(automatic.canStop, true);
  const backgroundPid = readMark().pid;
  assert.equal(readMark().auto, true);
  hook();
  assert.equal(readMark().pid, backgroundPid);
  const rejected = await request('POST', prefix + '/run', { calls: true }, 409);
  await until(() => calls().length === 1, 'The paused automatic model request started');
  const inspection = await request('POST', prefix + '/inspect-requests', { operation: 'analysis' });
  // The child CLI runs the call. The server reads the live snapshot that agent-trace writes beside the trace.
  const recorded = await request('GET', prefix + '/agent-trace/runs/' + inspection.runs[0].id);
  const [live] = recorded.items.filter(item => item.kind === 'call');
  assert.equal(live.sent.input, calls()[0].stdin);
  assert.equal(live.status, 'running');
  await request('POST', prefix + '/stop', { activityId: automatic.id });
  await changed('stopped');

  const { run } = await request('POST', prefix + '/run', { calls: true });
  const manualPid = readMark().pid;
  hook();
  assert.equal(readMark().pid, manualPid);
  assert.equal(readMark().auto, undefined);
  await until(() => calls().length === 2, 'The manual request made one model call');
  await request('POST', prefix + '/stop', { activityId: run.id });
  await changed('stopped');
  const disabled = await request('PUT', prefix + '/automatic-analysis', { on: false });
  assert.equal(disabled.on, false);
  assert.ok(Date.parse(disabled.last));
  hook();
  assert.equal(calls().length, 2);
  const artifact = path.join(repo, 'out', 'e2e-dashboard-workflow');
  mkdirSync(artifact, { recursive: true });
  writeFileSync(path.join(artifact, 'automatic-analysis.json'), JSON.stringify({
    automatic: automatic.id, backgroundPid, manualPid, rejectedManualStart: rejected.error,
    inspections: recorded.items.length, preference: disabled, modelCalls: calls().length
  }, null, 2) + '\n');
});
