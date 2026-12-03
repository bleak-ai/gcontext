// The score belongs to the selected map. Every version answers the project's shared questions.
const lastSelection = new Map();
const CURRENT_FILES = 'current-project-files';
const seconds = ms => (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' s';
const changeLabels = { added: 'Added', edited: 'Edited', removed: 'Removed' };

function refactorPrompt(root) {
  return [
    'Help me redesign the project guidance in ' + root + '. Start with a read-only review. Keep the proposal in this chat and leave all files untouched until I approve the plan. The goal is for someone starting a common task to open one guide and understand what to do, when a rule applies, and why.',
    'Read the repository instructions and check work in progress. Survey the guidance across the project, including entry files, working guides, plans and decision records. Identify the jobs people actually do and where they have to piece an answer together from several files. Those jobs are where a new guide pays off. Plan a small number of guides for them, and map the relevant sections of the old files to their new homes. Leave the rest of the file tree in place: a file that people already find needs no new name and no new folder.',
    'Before editing, explain the plan to me in plain language. Show a short before-and-after tree of the affected files. For each main change, name what you would move, merge, split or rewrite and why. Use one real task to show how a reader would find the guidance afterward. End your reply by asking “Do you approve this plan, or would you like to change it?” Stop there and wait for my explicit approval of this plan in a later message. If I ask a question or request changes, answer or revise the plan and wait for approval.',
    'After I approve, apply the agreed changes in the repository. If you discover that a different structure or a wider set of changes is needed, bring the revised plan back to me before making those changes. Create a clearly named guide for each task that needs one. When one task is scattered across several files, bring its instructions together in one short guide, in the order the reader needs them. The guide must hold the instructions themselves, so that a reader can do the work from it without opening the old files. Move the text with its own words: keep the sentences, commands, numbers and names as they are written, and add only the few words that join the parts. When one file serves several unrelated tasks, split its material between the guides for those tasks. For example, if releasing a build means piecing together a rollout plan, a decision note and a README, write a release guide that brings the steps, checks and exceptions together.',
    'Give each rule one authoritative home. Carry over exact commands, important exceptions, decisions and their reasons. Check contradictions against project sources and flag decisions that require the owner. When a task needs a fact that no file holds, list it as missing content for the owner and do not write it from a guess. Keep active guidance separate from open plans and historical records. As you migrate each topic, clear out superseded instructions in the old location and leave a link to the new home. Where another tool or a published link relies on an old path, preserve the path and its required behavior. Respect existing edits, ownership rules and the scope of this documentation change.',
    'Every session reads the entry files in full, so keep them short. Give each new guide one line there, with the task in the words of someone who starts it and the path of the guide, and take out the lines that the guide now covers, so that the entry file does not grow. Keep only project-wide essentials and these starting points in the entry files, and put specialized references inside the relevant guides. Do not point from an entry file at a long file that covers many topics. Update the affected links and indexes, then walk through several real tasks from the entry file. Check that someone can carry out the work from the new guide, that important details survived, and that the old location no longer gives competing instructions. In your final reply, show a short before-and-after file tree, trace one task through the old files and its new guide, give the size of each entry file before and after, and list the missing content that you found.'
  ].join('\n\n');
}

// Use identical lines as anchors. A line that occurs once in the new file can
// resynchronize the two texts without allocating a matrix for a long handbook.
function changedHunks(before, after) {
  const oldLines = before.match(/[^\n]*\n|[^\n]+$/g) || [];
  const newLines = after.match(/[^\n]*\n|[^\n]+$/g) || [];
  const positions = new Map();
  newLines.forEach((line, i) => positions.set(line, positions.has(line) ? -1 : i));
  const rows = [];
  let oldAt = 0, newAt = 0;
  function record(sign, text) {
    rows.push({ sign, text, oldLine: oldAt + 1, newLine: newAt + 1 });
    if (sign !== '+') oldAt++;
    if (sign !== '-') newAt++;
  }
  while (oldAt < oldLines.length || newAt < newLines.length) {
    if (oldLines[oldAt] === newLines[newAt]) {
      record(' ', oldLines[oldAt]);
      continue;
    }
    let oldEnd = oldAt;
    let newEnd = newLines.length;
    while (oldEnd < oldLines.length) {
      const next = positions.get(oldLines[oldEnd]);
      if (next >= newAt) {
        newEnd = next;
        break;
      }
      oldEnd++;
    }
    while (oldEnd > oldAt && newEnd > newAt && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }
    while (oldAt < oldEnd) record('-', oldLines[oldAt]);
    while (newAt < newEnd) record('+', newLines[newAt]);
  }
  const ranges = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].sign === ' ') continue;
    const start = Math.max(0, i - 2);
    const end = Math.min(rows.length, i + 3);
    if (ranges.length && ranges.at(-1).end >= start) ranges.at(-1).end = end;
    else ranges.push({ start, end });
  }
  return ranges.map(({ start, end }) => rows.slice(start, end));
}

export async function openWorkspace({ panel, item, api, h, button, openDialog, dialog, plural, projectUrl, toast, showReport, jumpToExplorer, reviewSessions, checkFolders, requestInspector, reportScore, workedScore, benchmarkFailures, openSavedFiles }) {
  const endpoint = name => projectUrl(item) + '/' + name;
  const read = () => api('GET', endpoint('map-versions'));
  const mapUrl = id => '/p/' + encodeURIComponent(item.key) + '/maps/' + encodeURIComponent(id);
  const savedLink = (version, file, label) => openSavedFiles
    ? button(label, () => openSavedFiles(version, file), { kind: 'quiet' })
    : h('a', { href: mapUrl(version) + (file ? '?' + new URLSearchParams({ file }) : ''), target: '_blank', rel: 'noopener' }, label);
  let state = await read();
  if (!panel.isConnected) return;
  const previousSelection = history.state?.mapSelection;
  let activeId = (previousSelection?.project === item.key && previousSelection.versionId)
    || lastSelection.get(item.key) || state.refactor?.versionId;
  if (activeId !== CURRENT_FILES && !state.versions.some(version => version.id === activeId) && state.versions.length > 1) {
    try { activeId = (await api('GET', endpoint('working-version'))).working?.versionId; }
    catch { /* Saved versions are still usable while the live map is unavailable. */ }
    if (!panel.isConnected) return;
  }
  let compareId = null,
    comparing = false,
    picking = false;
  let working = '',
    message = '',
    problem = '',
    stopRequested = false;
  const selectedIntents = new Set();
  let stateRead = 0;
  const versionScores = new Map();
  const versionScoreKey = v => [v.id, v.revision, v.reportKey].join(':');
  function loadVersionScore(v) {
    const key = versionScoreKey(v);
    if (versionScores.has(key)) return;
    if (Number.isFinite(v.score) && Number.isFinite(v.scorePenalty) || v.shown === 'no-sessions') return;
    versionScores.set(key, null);
    api('POST', endpoint('version-score'), { versionId: v.id, revision: v.revision }).then(({ score }) => {
      if (!score) return;
      versionScores.set(key, score);
      if (active() && key === versionScoreKey(active())) refreshScorePanel();
    }).catch(() => { /* Keep the saved score if its details are unavailable. */ });
  }
  const activityKey = job => job && [job.id, job.status].join(':');
  let lastActivityId = activityKey(state.activity ?? item.activity);
  function scopeKey(node) {
    if (!node || !panel.contains(node)) return '';
    return (
      node.dataset.focus ||
      node.getAttribute('aria-label') ||
      node.id ||
      (node.tagName === 'BUTTON' || node.tagName === 'SUMMARY' ? node.textContent.trim() : '')
    );
  }
  function restoreFocus(key) {
    if (!key || dialog.open) return;
    const target = [...panel.querySelectorAll('button:not(:disabled),select:not(:disabled),summary,input:not(:disabled),a')].find(
      el => scopeKey(el) === key
    );
    target?.focus({ preventScroll: true });
  }
  let modalReturn = '';
  const active = () => state.versions.find(v => v.id === activeId);
  const intentList = () => state.intents || [];
  const shown = () => active() ? [comparing && state.versions.find(v => v.id === compareId), active()].filter(Boolean) : [];
  const resultOf = (v, q) => state.results.find(r => r.versionId === v.id && r.questionId === q.id);
  const activeJob = () => ['running', 'stopping'].includes(state.activity?.status) ? state.activity : null;
  const running = () => Boolean(working || state.running || activeJob());
  const note = value => h('p', { class: 'work-muted' }, value);
  const action = (label, fn, kind = '', props = {}) => button(label, fn, { kind, disabled: running(), ...props });
  const close = () => dialog.close();
  const cancel = () => button('Cancel', close);
  const foot = (...children) => h('div', { class: 'work-foot' }, children);
  const modal = (title, ...children) => {
    if (!dialog.open) {
      modalReturn = scopeKey(panel.ownerDocument.activeElement);
      dialog.addEventListener(
        'close',
        () => {
          if (panel.isConnected) restoreFocus(modalReturn);
          modalReturn = '';
        },
        { once: true }
      );
    }
    openDialog(title, h('div', { class: 'work-dialog' }, children));
  };
  const select = (label, options, value, onChange) => {
    const node = h(
      'select',
      { 'aria-label': label, disabled: running(), onchange: e => onChange(e.target.value) },
      options.map(o => h('option', { value: o.id }, o.name))
    );
    node.value = value || '';
    return node;
  };
  function accept(next) {
    stateRead++;
    if ('activity' in next) lastActivityId = activityKey(next.activity);
    state = { ...state, ...next, running: next.running ?? null };
  }
  function choose(id) {
    activeId = id;
    lastSelection.set(item.key, id);
    if (panel.isConnected) {
      history.replaceState({ ...history.state, mapSelection: { project: item.key, versionId: id } }, '');
    }
    compareId = active()?.parentId || state.versions.find(v => v.id !== id)?.id;
    comparing = comparing && Boolean(active() && compareId);
    picking = false;
    selectedIntents.clear();
  }
  function form(title, fields, submitLabel, submit, description) {
    const error = h('p', { class: 'work-error', role: 'alert' });
    const save = h('button', { type: 'submit', class: 'btn primary' }, submitLabel);
    const node = h(
      'form',
      { class: 'work-form' },
      description && note(description),
      fields.map(({ label, input, help }) => h('div', { class: 'work-field' }, h('label', null, label, input), help && note(help))),
      error,
      foot(cancel(), save)
    );
    node.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      save.textContent = 'Saving...';
      error.textContent = '';
      try {
        await submit(...fields.map(f => f.input.value.trim()));
        if (dialog.contains(node)) close();
        if (panel.isConnected) draw();
      } catch (e) {
        error.textContent = e.message;
      } finally {
        save.disabled = false;
        save.textContent = submitLabel;
      }
    };
    modal(title, node);
    fields[0].input.focus();
  }
  function textField(label, value, max, area = false, help) {
    const input = h(area ? 'textarea' : 'input', { required: true, maxlength: max, rows: area ? 2 : null });
    input.value = value || '';
    return { label, input, help };
  }

  function saveVersion() {
    const first = !state.versions.length;
    form(
      first ? 'Save your first version' : 'Save the current project as a version',
      [textField('Version name', first ? 'Original map' : '', 80)],
      'Save version',
      async name => {
        const next = await api('POST', endpoint('map-versions'), { name, matchWorking: true });
        const added = next.versions.find(v => v.name === name);
        accept(next);
        if (added) choose(added.id);
        message = 'Saved ' + name + '.';
      },
      'Save the project’s current context files and links under a name you choose.'
    );
  }

  function confirmAction({ title, detail, label, task, inspect, kind = 'primary' }) {
    const error = h('p', { class: 'work-error', role: 'alert' });
    const yes = button(
      label,
      async () => {
        yes.disabled = true;
        try {
          await task();
          if (dialog.contains(yes)) close();
        } catch (e) {
          error.textContent = e.message;
        } finally {
          yes.disabled = false;
        }
      },
      { kind }
    );
    modal(title, note(detail), inspect, error, foot(cancel(), yes));
  }
  function updateFiles(v) {
    confirmAction({
      title: 'Update ' + v.name + '?',
      detail: 'Replace this map’s saved files with the current project files. When the files change, its previous results are cleared.',
      label: 'Update saved files',
      task: async () => {
        accept(await api('PUT', endpoint('map-versions'), { versionId: v.id }));
        draw();
      }
    });
  }

  function refactorFiles(changes) {
    const files = changes.map(change => {
      const details = h('details', null,
        h('summary', null,
          h('code', null, change.path),
          h('span', null, changeLabels[change.kind], change.presentAtStart ? ' · Changed before start' : '')
        )
      );
      details.addEventListener('toggle', () => {
        if (!details.open || details.childElementCount > 1) return;
        const full = h('div', { class: 'work-file-versions' });
        for (const [label, text] of [['Saved version', change.before], ['Project folder', change.after]]) {
          if (text !== null) full.append(h('div', { class: 'work-file-text' },
            h('strong', null, label),
            text ? h('pre', { tabindex: 0, 'aria-label': label + ' text of ' + change.path }, text) : note('Empty file')
          ));
        }
        if (change.kind !== 'edited') {
          details.append(full);
          return;
        }
        const hunks = changedHunks(change.before, change.after);
        const diff = h('div', { class: 'work-file-diff', tabindex: 0, role: 'region', 'aria-label': 'Changed lines in ' + change.path });
        for (const lines of hunks) {
          diff.append(h('p', null, 'Saved line ' + lines[0].oldLine + ' · Project line ' + lines[0].newLine));
          const code = h('pre', null);
          let span;
          for (const row of lines) {
            if (!span || span.dataset.sign !== row.sign) {
              span = h('span', { 'data-sign': row.sign });
              code.append(span);
            }
            const atEnd = !row.text.endsWith('\n');
            span.append(row.sign + ' ' + row.text + (atEnd ? '\n' : ''));
            if (atEnd && row.sign !== ' ') span.append('  (No newline at end of file)\n');
          }
          diff.append(code);
        }
        details.append(diff, h('details', { class: 'work-full-files' }, h('summary', null, 'Read full files'), full));
      });
      return details;
    });
    const list = h('div', { class: 'work-refactor-files' }, files);
    if (files.length > 6) {
      const more = button('Show all ' + files.length + ' files', () => {
        for (const file of files.slice(6)) file.hidden = false;
        more.remove();
        files[6].querySelector('summary').focus();
      }, { kind: 'quiet' });
      for (const file of files.slice(6)) file.hidden = true;
      list.append(more);
    }
    return list;
  }

  function copyRefactor(pending) {
    let prompt = refactorPrompt(item.root);
    const field = h('textarea', { rows: 10, readonly: true, 'aria-label': 'Refactor prompt' });
    field.value = prompt;
    // The principles and the evidence of the failed and slow find questions (docs/file-structure-method.md).
    api('POST', endpoint('map-refactor/evidence'), { versionId: pending.versionId })
      .then(reply => {
        if (!reply?.evidence) return;
        prompt = refactorPrompt(item.root) + '\n\n' + reply.evidence;
        field.value = prompt;
      })
      .catch(() => {});
    const preview = h('details', { class: 'work-details work-prompt' }, h('summary', null, 'Read prompt'), field);
    const status = h('p', { class: 'work-muted', role: 'status' });
    const copy = button('Copy refactor prompt', async () => {
      try {
        await navigator.clipboard.writeText(prompt);
        if (dialog.open && dialog.contains(copy)) close();
        toast('Refactor prompt copied. Paste it into your project agent.');
      } catch {
        if (!dialog.open || !dialog.contains(copy)) return;
        preview.open = true;
        field.focus();
        field.select();
        status.textContent = 'Copy the selected text and paste it into your agent.';
        copy.replaceWith(button('Done', close, { kind: 'primary' }));
      }
    }, { kind: 'primary' });
    modal('Refactor from ' + pending.versionName,
      h('p', null, 'Paste this into your project agent. It will show you a plan and ask for approval in that chat before editing. Return here to review the changed files.'),
      h('code', { class: 'work-root' }, item.root),
      preview, status, foot(copy)
    );
    modalReturn = 'review-refactor';
    copy.focus();
  }

  function endRefactor(pending) {
    confirmAction({
      title: 'End this refactor?',
      detail: 'Close the refactor from ' + pending.versionName + '. The files in your project folder keep their current contents.',
      label: 'End refactor',
      task: async () => {
        const next = await api('POST', endpoint('map-refactor/cancel'), { refactorId: pending.id });
        ++stateRead;
        accept(next);
        modalReturn = 'start-refactor';
        draw();
        toast('Refactor closed.');
      }
    });
  }

  function reviewRefactor(v, pending = null) {
    const content = h('div', { class: 'work-refactor-review' });
    const visible = () => panel.isConnected && dialog.open && dialog.contains(content);
    let name = '';
    modal(pending ? 'Review file changes' : 'Refactor context', content);

    async function check(acceptRevision) {
      content.replaceChildren(h('p', { role: 'status' }, 'Comparing local context files with ' + v.name + '...'));
      try {
        const result = pending
          ? await api('POST', endpoint('map-refactor/review'), { refactorId: pending.id })
          : await api('POST', endpoint('map-refactor/start'), { versionId: v.id, revision: v.revision, acceptRevision });
        if (result.refactor) {
          ++stateRead;
          state.refactor = result.refactor;
          draw();
        }
        if (!visible()) return;
        if (pending) showReview(result);
        else if (result.refactor) copyRefactor(result.refactor);
        else {
          content.replaceChildren(
            h('h3', null, 'Your folder already differs from ' + v.name),
            note('These changes will be included when you save the new version. Review them before giving the prompt to your agent.'),
            refactorFiles(result.changes),
            foot(cancel(), button('Include these changes', () => check(result.workingRevision), { kind: 'primary' }))
          );
        }
      } catch (error) {
        if (!visible()) return;
        content.replaceChildren(h('p', { class: 'work-error', role: 'alert' }, error.message),
          foot(pending && button('End refactor', () => endRefactor(pending), { kind: 'quiet' }), button('Close', close), button('Check again', () => check())));
        // A second tab may have ended this refactor or updated the starting map.
        const latest = await read().catch(() => null);
        if (latest && panel.isConnected) {
          accept(latest);
          draw();
        }
      }
    }

    function showReview({ changes, canSave, workingRevision }) {
      const nameField = textField('New version name', name, 80);
      nameField.input.oninput = () => { name = nameField.input.value; };
      const error = h('p', { class: 'work-error', role: 'alert' });
      const save = h('button', { type: 'submit', class: 'btn primary' }, 'Save new version');
      const refresh = button('Check again', () => check());
      const recopy = button('Copy refactor prompt', () => copyRefactor(pending), { kind: 'quiet' });
      const end = button('End refactor', () => endRefactor(pending), { kind: 'quiet' });
      const form = h('form', { class: 'work-form' },
        canSave && h('label', { class: 'work-field' }, nameField.label, nameField.input),
        error, foot(refresh, canSave && save)
      );
      form.onsubmit = async event => {
        event.preventDefault();
        if (!canSave || save.disabled) return;
        for (const control of [save, refresh, recopy, end, nameField.input]) control.disabled = true;
        save.textContent = 'Saving version...';
        error.textContent = '';
        try {
          const next = await api('POST', endpoint('map-refactor/save'), { refactorId: pending.id, workingRevision, name: nameField.input.value.trim() });
          ++stateRead;
          accept(next);
          choose(next.createdVersionId);
          comparing = true;
          compareId = v.id;
          if (visible()) {
            modalReturn = 'Map version';
            close();
          }
          draw();
          toast('New version saved. You can now compare the shared benchmarks.');
        } catch (e) {
          error.textContent = e.message;
          for (const control of [save, refresh, recopy, end, nameField.input]) control.disabled = false;
          save.textContent = 'Save new version';
        }
      };
      const count = changes.length;
      const title = h('h3', { tabindex: -1 }, count ? plural(count, 'file') + (count === 1 ? ' differs' : ' differ') + ' from ' + v.name : 'No file changes from ' + v.name);
      content.replaceChildren(
        h('div', { class: 'work-refactor-summary' },
          title,
          !count && note('When your agent has saved the context files in the project folder, check again.'),
          count > 0 && !canSave && note('These differences were already here when you started. Make a change in the project folder, then check again.'),
          canSave && v.fileCount === changes.filter(c => c.kind === 'removed').length && changes.every(c => c.kind === 'removed')
            ? note('All saved context files were removed. The new version will be empty.') : null
        ),
        ...(count ? [refactorFiles(changes)] : []),
        form,
        h('div', { class: 'work-refactor-tools' }, recopy, end)
      );
      title.focus({ preventScroll: true });
    }

    check();
  }

  function editQuestion(q) {
    const intents = intentList().map(i => ({ id: i.id, name: i.label }));
    if (q?.intentId && !intents.some(i => i.id === q.intentId)) intents.push({ id: q.intentId, name: q.intentLabel || 'Previously recorded intent' });
    const field = { label: 'Intent (optional)', input: select('Intent', [{ id: '', name: 'No intent' }, ...intents], q?.intentId, () => {}) };
    const sourceGrade = q?.grading === 'source';
    const expected = textField(sourceGrade ? 'Expected file' : 'Expected answer', sourceGrade ? q.expectedFile : q?.expected, sourceGrade ? 1024 : 240);
    const expectedLabel = h('span', null, expected.label);
    expected.label = expectedLabel;
    const grading = { label: 'Grade by', input: select('Grade by', [
      { id: 'phrase', name: 'Expected phrase' }, { id: 'source', name: 'Expected file' }
    ], sourceGrade ? 'source' : 'phrase', value => {
      expectedLabel.textContent = value === 'source' ? 'Expected file' : 'Expected answer';
      expected.input.maxLength = value === 'source' ? 1024 : 240;
      expected.input.value = value === 'source' ? q?.expectedFile || '' : q?.expected || '';
    }) };
    form(
      q ? 'Edit benchmark question' : 'Add a benchmark question',
      [
        textField('Question', q?.question, 1000, true),
        ...(!q?.grading || sourceGrade ? [grading] : []),
        expected,
        field
      ],
      q ? 'Save question' : 'Add question',
      async (question, ...values) => {
        const [mode, reference, intentId] = values.length === 3 ? values : ['phrase', ...values];
        const expected = mode === 'source' ? { expectedFile: reference } : { expected: reference };
        accept(await api(q ? 'PUT' : 'POST', endpoint('map-questions'), { questionId: q?.id, question, ...expected, intentId: intentId || null }));
        message = q ? 'Question updated.' : 'Question added to every version.';
      }
    );
  }
  function generateFromProject() {
    const versionId = activeId;
    const route = 'map-questions/project-generation/';
    const send = (name, body) => api('POST', endpoint(route + name), body);
    const content = h('div', { class: 'work-generation' });
    const live = () => panel.isConnected && dialog.open && dialog.contains(content);
    let pending = false;
    let estimate;
    let batch;
    let ready = false;
    let showConfirmation = false;
    let saved = '';
    const chosen = new Set();
    const error = h('p', { class: 'work-error', role: 'alert' });
    const status = text => h('p', { role: 'status' }, text);
    const inspect = () => requestInspector({ operation: 'generate', versionId });
    const done = () => button('Done', close);
    const inputScope = () => ({ versionId, revision: estimate.revision, reportKey: estimate.reportKey });

    async function readDraft() {
      const current = await send('estimate', { versionId });
      const draft = current.batch ?? (current.recentBatchId
        ? (await send('batch', { batchId: current.recentBatchId })).batch : null);
      estimate = current;
      batch = draft;
      chosen.clear();
      ready = true;
    }

    async function run(label, task) {
      if (pending) return;
      pending = true;
      error.textContent = '';
      content.replaceChildren(status(label), foot(button('Close', close)));
      try {
        await task();
      } catch (failure) {
        ready = false;
        error.textContent = failure.message;
      } finally {
        pending = false;
        if (live()) render();
      }
    }

    function render() {
      if (!ready) {
        content.replaceChildren(error, foot(done(), button('Reload', () => run('Loading draft', readDraft))));
        return;
      }
      const canStart = estimate.available && !estimate.batch;
      if (batch && (!showConfirmation || !canStart)) {
        const stale = batch.stale || batch.versionId !== versionId || batch.revision !== estimate.revision
          || batch.reportKey !== estimate.reportKey;
        const candidates = batch.candidates.filter(q => q.selectable || (stale && q.status === 'stale' && q.check.kept));
        const save = button('Save selected questions', () => run('Saving questions', async () => {
          const next = await send('save', { ...inputScope(), batchId: batch.id, candidateIds: [...chosen] });
          chosen.clear();
          batch = next.batch;
          saved = next.imported.added ? 'Saved ' + plural(next.imported.added, 'question') + '.' : 'No new questions to save.';
          accept(next);
          if (panel.isConnected) draw();
        }), { kind: 'primary', disabled: !chosen.size });
        const rows = candidates.map(q => {
          const choice = h('input', { type: 'checkbox', disabled: stale, checked: chosen.has(q.id), onchange: event => {
            if (event.target.checked) chosen.add(q.id);
            else chosen.delete(q.id);
            save.disabled = !chosen.size;
          } });
          return h('li', null,
            h('label', null, choice, q.question),
            h('dl', null, h('dt', null, 'Expected answer'), h('dd', null, q.answer)),
            !q.inContext && note('The saved context files did not contain this answer.'),
            h('details', null,
              h('summary', null, q.inContext ? h('code', null, q.source) : 'From your corrections'),
              h('blockquote', null, q.quote)
            )
          );
        });
        content.replaceChildren(
          ...[
            saved && status(saved),
            stale && status('This draft uses an earlier report or a different saved version.'),
            stale && !estimate.available && estimate.reason && note(estimate.reason),
            rows.length ? h('ul', { class: 'work-generated-list' }, rows) :
              !saved && note(batch.candidates.some(q => q.status === 'saved') ?
                'All available questions from this draft are saved.' : 'This draft has no questions to save.'),
            batch.setProblems.length && h('details', null, h('summary', null, 'Gaps in the draft'),
              h('ul', null, batch.setProblems.map(problem => h('li', null, problem)))),
            inspect(),
            foot(done(), canStart && button('Generate a new draft', () => { showConfirmation = true; render(); }),
              !stale && candidates.length ? save : null)
          ].filter(Boolean)
        );
        return;
      }
      const start = () => run('Generating questions', async () => {
        await send('start', { ...inputScope(), confirmed: true });
        chosen.clear();
        showConfirmation = false;
        if (live()) await readDraft();
      });
      content.replaceChildren(
        note(canStart
          ? 'An agent reads the saved context files and a summary of your tasks and corrections, then drafts questions. Review the checked quotes and choose which questions to save.'
          : estimate.reason ?? 'Question generation is unavailable.'),
        inspect(),
        foot(batch ? button('Back to draft', () => { showConfirmation = false; render(); }) : cancel(),
          canStart && button('Start', start, { kind: 'primary' }))
      );
    }

    modal('Generate from project', content);
    run('Loading draft', readDraft);
  }

  // Load the questions of a question generator trial (docs/questions/run.md). They run in find mode.
  async function importTrials() {
    let trials;
    try {
      trials = (await api('GET', endpoint('map-question-trials'))).trials ?? [];
    } catch (error) {
      toast(error.message);
      return;
    }
    if (!trials.length) {
      modal('Import generated questions',
        note('No question trials are saved for this project yet. Run the question generator first (docs/questions/run.md).'),
        foot(button('Close', close)));
      return;
    }
    const status = h('p', { class: 'work-muted', role: 'status' });
    modal('Import generated questions',
      h('p', null, 'Each trial is one run of the question generator. Its questions run in find mode: the agent finds the file and a quote, and code grades it. Questions that are already here are skipped.'),
      h('ul', { class: 'work-trials' }, trials.map(trial => h('li', null,
        h('strong', null, trial.id),
        note([trial.version ? 'Made from ' + trial.version : '', plural(trial.usable, 'usable question')].filter(Boolean).join(' · ')),
        button('Import', async () => {
          try {
            const next = await api('POST', endpoint('map-questions/import'), { trial: trial.id });
            accept(next);
            close();
            message = 'Added ' + plural(next.imported.added, 'question') + (next.imported.skipped ? ', skipped ' + next.imported.skipped : '') + '.';
            draw();
          } catch (error) {
            status.textContent = error.message;
          }
        }, { kind: 'primary', disabled: !trial.usable })
      ))),
      status,
      foot(button('Close', close)));
  }
  function removeQuestion(q) {
    confirmAction({
      title: 'Remove this question?',
      detail: 'Removing “' + q.question + '” also removes its results from every version.',
      label: 'Remove question',
      kind: 'danger',
      task: async () => {
        const index = state.questions.findIndex(question => question.id === q.id);
        accept(await api('DELETE', endpoint('map-questions'), { questionId: q.id }));
        const next = state.questions[index] || state.questions.at(-1);
        modalReturn = next ? 'question-' + next.id : 'Add question';
        message = 'Question removed.';
        draw();
      }
    });
  }

  function scorePanel() {
    const v = active();
    const report = item.summary || {};
    const savedScore = v ? versionScores.get(versionScoreKey(v)) : reportScore?.();
    const estimate = savedScore?.estimate;
    const estimated = estimate != null;
    const score = v ? v.score ?? savedScore?.score ?? estimate : savedScore?.score ?? estimate ?? (report.shown === 'score' ? report.score : null);
    const grades = v ? v.grades ?? savedScore?.grades : savedScore?.grades ?? report.grades;
    const rating = score >= 80 ? 'Good' : score >= 50 ? 'Mixed' : 'Poor';
    const evidenceAt = v ? v.scoreEvidenceAt : report.at;
    const reason = savedScore?.reason || v?.scoreReason || (v ? 'This version has no recorded score.' :
      'Analyze project sessions to score the current map.');
    const metricNames = [
      ['served', 'Found directly'],
      ['slow', 'Found through extra links'],
      ['searched', 'Found by search'],
      ['missed', 'Missed']
    ];
    const parent = v?.parentId && state.versions.find(p => p.id === v.parentId);
    const pending = state.refactor;
    const startingVersion = pending && state.versions.find(saved => saved.id === pending.versionId);
    const lockedParent = v && (pending?.versionId === v.id || state.versions.some(saved => saved.source === 'refactor' && saved.parentId === v.id));
    const total = grades ? metricNames.reduce((sum, [id]) => sum + (grades[id] || 0), 0) : 0;
    const versionSelect =
      state.versions.length > 0 &&
      h(
        'label',
        { class: 'work-version' },
        'Map version',
        select('Map version', [{ id: CURRENT_FILES, name: 'Current project files' }, ...state.versions], v?.id || CURRENT_FILES, id => {
          choose(id);
          message = '';
          problem = '';
          draw();
        })
      );
    const metadata =
      v &&
      h(
        'details',
        { class: 'work-manage', 'data-disclosure': 'options-' + v.id },
        h('summary', null, 'Version options'),
        h(
          'div',
          { class: 'work-management' },
          savedLink(v.id, null, 'Explore saved files'),
          action('Save current project as a version', saveVersion, 'quiet'),
          !v.parentId && !lockedParent && action('Update saved files', () => updateFiles(v), 'quiet')
        )
      );
    const edits =
      parent &&
      h(
        'details',
        { class: 'work-details work-changes', 'data-disclosure': 'changes-' + v.id },
        h('summary', null, v.source === 'refactor' ? 'Refactored from ' + parent.name : plural(v.appliedCount || 0, 'edit') + ' from ' + parent.name),
        v.source === 'refactor'
          ? h('ul', { class: 'work-saved-files' }, v.changedFiles.map(f => h('li', null,
              h('code', null, f.path), h('span', null, changeLabels[f.kind], f.presentAtStart ? ' · Changed before start' : '')
            )))
          : (v.appliedFixes || []).map(p => h('article', { class: 'work-edit' }, h('strong', null, p.title), note(p.file), h('pre', null, p.after)))
      );
    const distribution = total
      ? h(
          'div',
          { class: 'work-route-data' },
          h('div', { class: 'work-ledger-head' }, h('h3', null, 'Routes to information'), h('span', null, plural(total, 'recorded need'))),
          h(
            'div',
            { class: 'work-grade-bar', 'aria-hidden': 'true' },
            metricNames.filter(([id]) => grades[id] > 0).map(([id]) => h('i', { class: 'grade-' + id, style: 'flex-grow:' + grades[id] }))
          ),
          h(
            'dl',
            { class: 'work-grades' },
            metricNames.map(([id, label]) =>
              h('div', null, h('dt', null, h('i', { class: 'grade-' + id, 'aria-hidden': 'true' }), label), h('dd', null, String(grades[id] || 0)))
            )
          )
        )
      : h('div', { class: 'work-no-grades' }, note(reason));
    const measured = Number.isFinite(score) && v?.shown !== 'no-sessions';
    const penalty = v?.scorePenalty ?? savedScore?.penalty;
    const math = workedScore?.(grades, penalty);
    const scoreInfo =
      (measured || total > 0) &&
      h(
        'details',
        { class: 'work-details work-score-help', 'data-disclosure': 'score-' + (v?.id || 'current') },
        h('summary', null, 'How this is scored'),
        note(
          'A direct route earns full credit. Extra links and searches earn half. Missed information earns none. Unused context loaded at startup can lower the score.'
        ),
        math && note(math),
        (estimated || !measured) && note(reason),
        evidenceAt &&
          note('Project report · ' + new Date(evidenceAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }))
      );
    return h(
      'section',
      { class: 'work-overview', 'aria-labelledby': 'work-health' },
      h(
        'div',
        { class: 'work-readout' },
        h('h2', { id: 'work-health' }, 'Context health'),
        Number.isFinite(score)
          ? h('div', { class: 'work-number' }, String(score), h('small', null, '/100'))
          : h('p', { class: 'work-unscored' }, 'Not scored yet'),
        measured && h('span', { class: 'work-rating ' + (estimated ? '' : rating.toLowerCase()) }, estimated ? 'Estimate' : rating),
        scoreInfo
      ),
      h(
        'div',
        { class: 'work-version-body' },
        h('div', { class: 'work-version-head' }, versionSelect || h('h3', null, 'Current project files'), metadata),
        distribution,
        startingVersion && h('div', { class: 'work-pending-refactor' },
          h('div', null, h('h3', null, 'Refactor from ' + pending.versionName), note('Review the changes here when your project agent finishes.')),
          h('div', { class: 'work-actions' },
            action('Review file changes', () => reviewRefactor(startingVersion, pending), 'primary', { 'data-focus': 'review-refactor' }),
            action('Copy refactor prompt', () => copyRefactor(pending), 'quiet')
          )
        ),
        h(
          'div',
          { class: 'work-next' },
          !v && action(state.versions.length ? 'Save current project as a version' : 'Save first version', saveVersion, 'primary'),
          v && !pending && action('Refactor context', () => reviewRefactor(v), 'primary', { 'data-focus': 'start-refactor' }),
          v && action('Review struggles', () => reviewStruggles(v), '', { 'data-focus': 'review-struggles' }),
          (v || item.hasReport) && button('View context map', jumpToExplorer, {kind:'quiet'}),
          edits
        )
      )
    );
  }

  const FIND = 'context-health-map-find-v1';
  const FIND_LABELS = { found: 'Found', 'found-elsewhere': 'Found in another file', 'found-judged': 'Found (judged)', 'needs-review': 'Needs review', missed: 'Missed',
    'no-reference': 'No reference text', 'not-in-context': 'Not in the docs', 'claims-found': 'Claims a find' };
  const passes = r => r?.status === 'correct' || r?.status === 'found' || r?.status === 'found-elsewhere' || r?.status === 'found-judged';
  const verdictLabel = r => (r?.method === FIND ? FIND_LABELS[r.status] ?? 'Missed' : r?.status === 'correct' ? 'Correct' : 'Incorrect');
  const routeLabel = r => ({ search: 'Found by search', link: 'Found by link', entry: 'Found in an entry file',
    guess: 'Opened without a recorded link or search' })[r?.evidence?.route];
  const tokensOf = r => ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens']
    .reduce((sum, key) => sum + (Number.isFinite(r?.run?.usage?.[key]) ? r.run.usage[key] : 0), 0);
  function findEvidence(v, r) {
    const steps = r.steps ?? [];
    return h(
      'section',
      { class: 'work-evidence' },
      h('h3', null, v.name),
      h('p', null, h('strong', null, 'Verdict'), ' · ', verdictLabel(r)),
      h('p', null, 'Right files · ', r.right?.length ? r.right.join(', ') : 'none in this version'),
      r.source
        ? h('p', null, 'Cited file · ', savedLink(v.id, r.source, r.source))
        : h('p', null, 'Cited file · none'),
      r.finding?.quote ? h('blockquote', null, r.finding.quote) : null,
      steps.length
        ? h('details', { class: 'work-details' }, h('summary', null, 'Path of the agent · ' + plural(steps.length, 'tool call')),
            h('ol', null, steps.map(step => h('li', null, step.tool + ' ' + (step.path ?? '') + (step.query ? ' "' + step.query + '"' : '')))))
        : null,
      note([Number.isFinite(r.elapsedMs) ? seconds(r.elapsedMs) : '', r.run?.turns ? plural(r.run.turns, 'turn') : '',
        tokensOf(r) ? tokensOf(r).toLocaleString() + ' tokens' : ''].filter(Boolean).join(' · '))
    );
  }
  function evidence(v, q) {
    const r = resultOf(v, q);
    if (r?.method === FIND && r.status !== 'error') return findEvidence(v, r);
    if (!r) return h('section', { class: 'work-evidence' }, h('h3', null, v.name), note('Run this question to see the answer and citation.'));
    if (r.status === 'error')
      return h('section', { class: 'work-evidence' }, h('h3', null, v.name), h('p', { class: 'work-error' }, r.error || 'The run failed.'));
    const proof = r.evidence;
    return h(
      'section',
      { class: 'work-evidence' },
      h('h3', null, v.name),
      h('p', null, h('strong', null, 'Agent answer'), ' · ', r.answer || 'No answer'),
      h('p', null, h('strong', null, 'Verdict'), ' · ', r.status === 'correct' ? 'Correct' : 'Incorrect'),
      proof
        ? h(
            'dl',
            null,
            q.grading === 'source'
              ? h('div', null, h('dt', null, 'Expected file'), h('dd', null, proof.sourceMatched ? 'Cited' : 'Missing from the citation'))
              : Object.hasOwn(proof, 'phraseMatched')
                ? h('div', null, h('dt', null, 'Expected phrase'), h('dd', null, proof.phraseMatched ? 'Found in the answer' : 'Missing from the answer'))
                : null,
            h(
              'div',
              null,
              h('dt', null, 'Citation'),
              h(
                'dd',
                null,
                proof.quoteMatched ? 'Verified in the text read' : proof.sourceRead ? 'Answer missing from cited text' : 'No supporting text read'
              )
            ),
            q.grading === 'source' && routeLabel(r) ? h('div', null, h('dt', null, 'Route'), h('dd', null, routeLabel(r))) : null
          )
        : note('Detailed grading evidence was not recorded for this run.'),
      r.source
        ? h(
            'p',
            null,
            'Cited file · ',
            r.status === 'correct' || proof?.sourceRead
              ? savedLink(v.id, r.source, r.source)
              : r.source
          )
        : null,
      proof?.excerpt?.text ? h('blockquote', null, proof.excerpt.text) : null,
      r.regraded ? note('Graded by file using the original run evidence.') : null,
      q.grading === 'source' && r.steps?.length
        ? h('details', { class: 'work-details' }, h('summary', null, 'Lookup history'),
          h('ol', null, r.steps.map(step => h('li', null, step.action === 'search' ? 'Search for ' + step.query : 'Read ' + step.path))))
        : null,
      note(
        [Number.isFinite(r.elapsedMs) ? seconds(r.elapsedMs) : '', Number.isFinite(r.lookups) ? plural(r.lookups, 'lookup') : '']
          .filter(Boolean)
          .join(' · ')
      )
    );
  }
  function inspect(q, versions) {
    modal(
      q.question,
      h('p', null, q.grading === 'source' ? 'Expected file · ' : 'Expected answer · ', h('strong', null, q.expectedFile ?? q.expected)),
      versions.map(v => evidence(v, q)),
      foot(
        action('Remove question', () => removeQuestion(q), 'quiet'),
        action('Edit question', () => editQuestion(q), 'quiet'),
        button('Close', close)
      )
    );
  }
  function compareNote(a, b) {
    if (!a || !b || a.status === 'error' || b.status === 'error') return '';
    if (passes(a) !== passes(b)) return passes(b) ? 'Now ' + verdictLabel(b).toLowerCase() : 'Previously ' + verdictLabel(a).toLowerCase();
    if (
      !passes(a) ||
      !a.model ||
      a.model !== b.model ||
      (a.resolvedModel || a.model) !== (b.resolvedModel || b.model) ||
      !a.method ||
      a.method !== b.method ||
      !Number.isFinite(a.elapsedMs) ||
      !Number.isFinite(b.elapsedMs)
    )
      return '';
    const diff = b.elapsedMs - a.elapsedMs;
    return Math.abs(diff) < 100 ? 'Same time' : seconds(Math.abs(diff)) + (diff < 0 ? ' faster' : ' slower');
  }
  function resultCell(q, v, before) {
    const r = resultOf(v, q);
    const label = h('span', { class: 'work-mobile-label' }, 'Agent answer · ' + v.name);
    if (state.running?.versionId === v.id && state.running?.questionId === q.id) return h('td', null, label, 'Running...');
    if (!r || r.status === 'error')
      return h(
        'td',
        null,
        label,
        r && action('Run failed', () => inspect(q, [v]), 'work-verdict mismatch'),
        action(r ? 'Retry' : 'Run question', () => confirmChecks([{ v, q }]), 'quiet')
      );
    return h(
      'td',
      null,
      label,
      h('span', { class: 'work-response' }, q.grading === 'source' ? r.source || 'No citation' : r.answer || 'No answer'),
      action(
        verdictLabel(r),
        () => inspect(q, [v]),
        'work-verdict ' + (passes(r) ? 'matched' : 'mismatch'),
        {
          'data-focus': 'answer-' + v.id + '-' + q.id,
          'aria-label': verdictLabel(r) + '. Inspect answer for ' + q.question + ' on ' + v.name
        }
      ),
      q.grading === 'source' && routeLabel(r) ? h('small', null, ' · ' + routeLabel(r)) : null,
      Number.isFinite(r.elapsedMs) ? h('small', null, ' · ' + seconds(r.elapsedMs)) : null,
      before ? h('small', { class: 'work-delta' }, compareNote(resultOf(before, q), r)) : null
    );
  }
  function table(versions) {
    if (!state.questions.length)
      return h(
        'div',
        { class: 'work-empty' },
        h('strong', null, 'No benchmark questions yet'),
        note('Start with something an agent should be able to answer from the project files.')
      );
    return h(
      'table',
      { class: 'work-table' + (versions.length === 2 ? ' paired' : ''), 'aria-label': 'Shared benchmark questions and results' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { scope: 'col' }, 'Question'),
          h('th', { scope: 'col' }, state.questions.some(q => q.grading === 'source') ? 'Expected answer or file' : 'Expected answer'),
          versions.map(v => h('th', { scope: 'col' }, 'Agent answer · ' + v.name)),
          h('th', { scope: 'col', class: 'work-question-actions' }, 'Actions')
        )
      ),
      h(
        'tbody',
        null,
        state.questions.map(q =>
          h(
            'tr',
            null,
            h(
              'th',
              { scope: 'row' },
              button(q.question, () => inspect(q, versions), { kind: 'work-question-name', 'data-focus': 'question-' + q.id }),
              q.intentLabel ? h('small', { class: 'work-intent' }, 'Intent · ' + q.intentLabel) : null
            ),
            h('td', { class: 'work-expected' }, h('span', { class: 'work-mobile-label' }, q.grading === 'source' ? 'Expected file' : 'Expected answer'),
              q.expectedFile ?? q.expected),
            versions.map((v, i) => resultCell(q, v, i ? versions[0] : null)),
            h('td', { class: 'work-question-actions' },
              action('Remove', () => removeQuestion(q), 'quiet', { 'aria-label': 'Remove question: ' + q.question })
            )
          )
        )
      )
    );
  }

  async function copyPrompt() {
    const prompt = [
      'Help me choose benchmark questions for ' + item.name + '. Read the project instructions and follow their links to the relevant guides.',
      'Recorded project intents\n' +
        JSON.stringify(
          intentList().map(i => i.label),
          null,
          2
        ),
      'Questions already in our shared benchmark\n' +
        JSON.stringify(
          state.questions.map(q => q.question),
          null,
          2
        ),
      'Suggest up to five questions about different decisions someone actually needs to make. Include routine work and an occasional high-impact decision. Keep the questions usable across map versions. Leave the answer and clues about its location out of the question.',
      'For each suggestion give the intent, the question, a short expected phrase you verified in a project file, and its relative path. List any question with no documented answer separately. Leave the project files as they are.'
    ].join('\n\n');
    try {
      await navigator.clipboard.writeText(prompt);
      toast('Prompt copied. Paste it into your agent.');
    } catch {
      const area = h('textarea', { rows: 9, readonly: true });
      area.value = prompt;
      modal(
        'Copy the question prompt',
        h('label', { class: 'work-field' }, 'Prompt for your agent', area),
        note('Copy the selected text and paste it into your agent.'),
        foot(button('Close', close))
      );
      area.focus();
      area.select();
    }
  }
  function picker() {
    const intents = intentList();
    const count = selectedIntents.size;
    const inspection = requestInspector(() => ({ operation: 'intents', versionId: activeId, intentIds: [...selectedIntents] }));
    const generate = h(
      'button',
      { type: 'button', class: 'btn ai', disabled: !count || running(), onclick: generateQuestions },
      count ? 'Generate for ' + plural(count, 'intent') : 'Generate questions'
    );
    const all = button(
      count === intents.length ? 'Clear selection' : 'Select all intents',
      () => {
        const selectAll = selectedIntents.size !== intents.length;
        selectedIntents.clear();
        if (selectAll) intents.forEach(i => selectedIntents.add(i.id));
        draw();
      },
      { kind: 'quiet', disabled: running() }
    );
    return h(
      'section',
      { id: 'work-picker', class: 'work-picker', 'aria-label': 'Generate benchmark questions from intents' },
      h('div', { class: 'work-row' }, h('h3', null, 'Choose intents'), all),
      h(
        'div',
        { class: 'work-intent-list' },
        intents.map(i =>
          h(
            'label',
            null,
            h('input', {
              type: 'checkbox',
              'data-focus': 'intent-' + i.id,
              disabled: running(),
              checked: selectedIntents.has(i.id),
              onchange: e => {
                if (e.target.checked) selectedIntents.add(i.id);
                else selectedIntents.delete(i.id);
                generate.disabled = !selectedIntents.size;
                generate.textContent = selectedIntents.size ? 'Generate for ' + plural(selectedIntents.size, 'intent') : 'Generate questions';
                all.textContent = selectedIntents.size === intents.length ? 'Clear selection' : 'Select all intents';
                inspection.dispatchEvent(new Event('requestscopechange'));
              }
            }),
            i.label
          )
        )
      ),
      note('AI uses the selected intents, excerpts from ' + active().name + ', and existing questions. It adds new questions to shared benchmarks when the excerpts support their answers.'),
      inspection,
      foot(
        action('Cancel', () => {
          picking = false;
          draw();
        }),
        generate
      )
    );
  }
  async function generateQuestions() {
    if (running() || !active() || !selectedIntents.size) return;
    working = 'Generating benchmark questions';
    problem = '';
    message = '';
    stopRequested = false;
    draw();
    try {
      const next = await api('POST', endpoint('map-questions/generate'), { versionId: activeId, intentIds: [...selectedIntents] });
      accept(next);
      selectedIntents.clear();
      picking = false;
      message = next.addedCount
        ? 'Added ' + plural(next.addedCount, 'shared question') + '.'
        : 'No new supported questions were found for those intents.';
    } catch (e) {
      problem = e.message;
    } finally {
      working = '';
      if (panel.isConnected) draw();
    }
  }

  function reviewStruggles(v) {
    let step = 0,
      report = null,
      pending = false,
      name = '';
    let showAllStruggles = false,
      showAllProposals = false;
    const selected = new Set();
    const content = h('div', { class: 'work-review' });
    const body = (...children) => content.replaceChildren(...children.flat(Infinity).filter(child => child != null));
    const open = () => dialog.open && dialog.contains(content) && panel.isConnected;
    function show(error = '') {
      if (!open()) return;
      const titles = ['Where agents struggled', 'Choose fixes', 'Create a new version'];
      const heading = dialog.querySelector('#dtitle');
      heading.textContent = titles[step];
      heading.tabIndex = -1;
      if (!pending) heading.focus({ preventScroll: true });
      const stepLine = h('div', { class: 'work-review-progress', style: '--step:' + (step + 1) }, h('span', null, 'Local review · ' + v.name), h('span', null, 'Step ' + (step + 1) + ' of 3'));
      const errorNode = h('p', { class: 'work-error', role: 'alert' }, error);
      const back = button(
        'Back',
        () => {
          step--;
          show();
        },
        { disabled: pending }
      );
      if (pending) {
        body(
          stepLine,
          h('p', { role: 'status' }, step === 1 ? 'Preparing proposed edits...' : step === 2 ? 'Creating version...' : 'Reading session evidence...')
        );
        return;
      }
      if (error && step < 2) {
        body(
          stepLine,
          errorNode,
          foot(
            cancel(),
            step ? back : null,
            button('Try again', () => investigate(step === 1))
          )
        );
        return;
      }
      if (step === 0) {
        const struggles = report?.struggles || [];
        const visible = showAllStruggles ? struggles : struggles.slice(0, 3);
        body(
          stepLine,
          visible.map(s => {
            const sessions = [...new Set(s.sessions || [])];
            return h(
              'article',
              { class: 'work-finding' },
              h('h3', null, s.title),
              h('p', null, s.detail),
              s.source && s.source !== s.title && !s.detail?.includes(s.source) ? h('small', null, s.source) : null,
              sessions.length
                ? h(
                    'details',
                    { class: 'work-details' },
                    h('summary', null, plural(sessions.length, 'session')),
                    h(
                      'ul',
                      null,
                      sessions.map(title => h('li', null, title))
                    )
                  )
                : null
            );
          }),
          struggles.length > 3
            ? button(
                showAllStruggles ? 'Show fewer' : 'Show ' + (struggles.length - 3) + ' more struggles',
                () => {
                  showAllStruggles = !showAllStruggles;
                  show();
                  content.querySelector('[data-toggle="struggles"]')?.focus({ preventScroll: true });
                },
                { kind: 'quiet', 'data-toggle': 'struggles', 'aria-expanded': String(showAllStruggles) }
              )
            : null,
          struggles.length ? null : note('No struggles were found in the available evidence for this version.'),
          foot(
            cancel(),
            struggles.length
              ? button(
                  'Propose fixes',
                  () => {
                    step = 1;
                    investigate(true);
                  },
                  { kind: 'primary' }
                )
              : null
          )
        );
      } else if (step === 1) {
        const proposals = report?.proposals || [];
        const next = button(
          'Set up new version',
          () => {
            step = 2;
            show();
          },
          { kind: 'primary', disabled: !selected.size }
        );
        body(
          stepLine,
          proposals.length ? note('Choose the edits you want to try together.') : note('No supported edits were found for these struggles.'),
          (showAllProposals ? proposals : proposals.slice(0, 3)).map(p =>
            h(
              'article',
              { class: 'work-finding' },
              h(
                'label',
                { class: 'work-choice' },
                h('input', {
                  type: 'checkbox',
                  checked: selected.has(p.id),
                  onchange: e => {
                    if (e.target.checked) selected.add(p.id);
                    else selected.delete(p.id);
                    next.disabled = !selected.size;
                  }
                }),
                h('span', null, h('strong', null, p.title), h('small', null, p.reason))
              ),
              h('details', { class: 'work-details' }, h('summary', null, 'Preview edit'), editPreview(p))
            )
          ),
          proposals.length > 3
            ? button(
                showAllProposals ? 'Show fewer' : 'Show ' + (proposals.length - 3) + ' more fixes',
                () => {
                  showAllProposals = !showAllProposals;
                  show();
                  content.querySelector('[data-toggle="proposals"]')?.focus({ preventScroll: true });
                },
                { kind: 'quiet', 'data-toggle': 'proposals', 'aria-expanded': String(showAllProposals) }
              )
            : null,
          foot(cancel(), back, proposals.length ? next : null)
        );
      } else {
        const nameField = textField('Version name', name, 80);
        const create = h('button', { type: 'submit', class: 'btn primary' }, 'Create version and apply fixes');
        const node = h(
          'form',
          { class: 'work-form' },
          h('label', { class: 'work-field' }, nameField.label, nameField.input),
          note('Apply these edits to a new saved map. Your project files stay as they are.'),
          report.proposals.filter(p => selected.has(p.id)).map(editPreview),
          errorNode,
          foot(cancel(), back, create)
        );
        nameField.input.oninput = () => {
          name = nameField.input.value;
        };
        node.onsubmit = async event => {
          event.preventDefault();
          name = nameField.input.value.trim();
          if (!name) {
            errorNode.textContent = 'Give this version a name.';
            nameField.input.focus();
            return;
          }
          pending = true;
          show();
          try {
            const next = await api('POST', endpoint('map-child'), { versionId: v.id, revision: report.revision, name, proposalIds: [...selected] });
            accept(next);
            choose(next.createdVersionId);
            compareId = v.id;
            comparing = true;
            message = 'Created ' + name + '. Run the shared questions to compare it with ' + v.name + '.';
            if (open()) close();
            if (panel.isConnected) draw();
          } catch (e) {
            pending = false;
            show(e.message);
          }
        };
        body(stepLine, node);
        nameField.input.focus();
      }
    }
    function editPreview(p) {
      return h(
        'div',
        { class: 'work-edit' },
        h('strong', null, p.file),
        p.before ? h('div', { class: 'work-before' }, h('small', null, 'Before'), h('pre', null, p.before)) : null,
        h('div', { class: 'work-after' }, h('small', null, 'After'), h('pre', null, p.after))
      );
    }
    async function investigate(withProposals) {
      pending = true;
      show();
      try {
        const next = await api('POST', endpoint('map-investigate'), { versionId: v.id, includeProposals: withProposals });
        if (!open()) return;
        if (withProposals && report?.revision && next.revision !== report.revision) {
          selected.clear();
          step = 0;
          report = null;
          await investigate(false);
          return;
        }
        report = next;
        pending = false;
        for (const key of ['score', 'scoreReason', 'grades', 'scoreEvidenceAt']) if (Object.hasOwn(next, key)) v[key] = next[key];
        draw();
        show();
      } catch (e) {
        pending = false;
        show(e.message);
      }
    }
    modal('Where agents struggled', content);
    investigate(false);
  }

  function confirmChecks(pairs, rerun = false) {
    if (!pairs.length || running()) return;
    const hasFind = pairs.some(({ q }) => q.grading === 'find');
    const hasAnswers = pairs.some(({ q }) => q.grading !== 'find');
    const task = hasFind && hasAnswers
      ? 'An agent reads the saved project files to answer questions or locate supporting quotes, depending on the check.'
      : hasFind
        ? 'An agent searches the saved project files for a supporting quote for each question.'
        : 'An agent reads the saved project files to answer each question and cite its source.';
    confirmAction({
      title: rerun ? 'Run these questions again?' : 'Run benchmark questions?',
      detail:
        task +
        ' The benchmark saves the result and supporting evidence for each version.' +
        (pairs.length > 1 ? ' Keep this project open to finish the whole set.' : '') +
        (rerun ? ' Successful reruns replace the previous results.' : ' Completed checks are skipped.'),
      label: (rerun ? 'Rerun ' : 'Run ') + plural(pairs.length, 'check'),
      kind: 'ai',
      inspect: requestInspector({
        operation: 'benchmark', versionId: activeId, pairs: pairs.map(({ v, q }) => ({ versionId: v.id, questionId: q.id }))
      }),
      task: () => {
        close();
        runChecks(pairs, rerun);
      }
    });
  }
  async function runChecks(pairs, rerun) {
    if (running()) return;
    stopRequested = false;
    problem = '';
    message = '';
    try {
      for (const [index, { v, q }] of pairs.entries()) {
        if (!panel.isConnected || stopRequested) break;
        working = 'Running check ' + (index + 1) + ' of ' + pairs.length;
        state.running = { versionId: v.id, questionId: q.id };
        draw();
        const result = await api('POST', endpoint('map-benchmark'), { versionId: v.id, questionId: q.id, rerun });
        state.results = state.results.filter(r => r.versionId !== v.id || r.questionId !== q.id);
        state.results.push(result);
        if (result.status === 'error') {
          problem = result.error || 'The check could not finish.';
          break;
        }
      }
      if (!problem) message = stopRequested ? 'Benchmark run stopped.' : 'Benchmark results are ready.';
    } catch (e) {
      problem = e.message;
    } finally {
      working = '';
      if (panel.isConnected) {
        try {
          accept(await read());
        } catch (e) {
          problem ||= e.message;
          state.running = null;
        }
        if (panel.isConnected) draw();
      }
    }
  }
  async function stopRun() {
    stopRequested = true;
    draw();
    try {
      const job = activeJob();
      await api('POST', endpoint('stop'), job ? { activityId: job.id } : {});
    } catch (e) {
      stopRequested = false;
      problem = e.message;
      if (panel.isConnected) draw();
    }
  }
  function runStatus() {
    if (!working && !state.running && activeJob()?.kind !== 'project-generate') return null;
    const q = state.questions.find(q => q.id === state.running?.questionId);
    const job = activeJob();
    const v = state.versions.find(v => v.id === (state.running?.versionId ?? job?.versionId));
    const stopping = stopRequested || job?.status === 'stopping';
    const projectGeneration = job?.kind === 'project-generate';
    const label = working || (state.running?.kind === 'generate' || projectGeneration ? 'Generating benchmark questions' : 'Running benchmark question');
    return h(
      'div',
      { class: 'work-notice', role: 'status' },
      h('div', null, h('strong', null, label), v ? h('p', null, q ? v.name + ' · ' + q.question : v.name) : null),
      !projectGeneration && button(stopping ? 'Stopping...' : 'Stop', stopRun, { disabled: stopping || job?.canStop === false })
    );
  }
  function benchmarks() {
    const versions = shown();
    const missing = state.questions
      .flatMap(q => versions.map(v => ({ v, q })))
      .filter(({ v, q }) => {
        const r = resultOf(v, q);
        return !r || r.status === 'error';
      });
    const all = state.questions.flatMap(q => versions.map(v => ({ v, q })));
    const compareSelect =
      comparing && state.versions.length > 2
        ? select(
            'Compare with',
            state.versions.filter(v => v.id !== activeId),
            compareId,
            id => {
              compareId = id;
              draw();
            }
          )
        : null;
    const completed = all.length - missing.length;
    const correct = all.filter(({ v, q }) => passes(resultOf(v, q))).length;
    const pair = versions.length === 2 ? (state.comparisons ?? []).find(c =>
      (c.fromId === versions[0].id && c.toId === versions[1].id) || (c.fromId === versions[1].id && c.toId === versions[0].id)) : null;
    const verdictText = pair
      ? ' · Verdict: ' + (pair.verdict === 'better' ? 'the new version is better' : 'the new version is not better')
        + ' (found ' + pair.passed.from + ' → ' + pair.passed.to + ' of ' + pair.passed.total
        + (pair.heldOut.total ? ', held out ' + pair.heldOut.from + ' → ' + pair.heldOut.to + ' of ' + pair.heldOut.total : '')
        + ', tokens ' + pair.tokens.from.toLocaleString() + ' → ' + pair.tokens.to.toLocaleString() + ')'
        + (pair.problems ? ' · missed or slow ' + pair.problems.from + ' → ' + pair.problems.to + ' of ' + pair.problems.total
          + (pair.heldOutProblems?.total ? ', held out ' + pair.heldOutProblems.from + ' → ' + pair.heldOutProblems.to + ' of ' + pair.heldOutProblems.total : '') : '')
        + (pair.regressions.length ? ' · worse on ' + plural(pair.regressions.length, 'question') : '')
        + (pair.ungraded.length ? ' · ' + plural(pair.ungraded.length, 'question') + ' not compared' : '')
        + (pair.review?.length ? ' (' + pair.review.length + ' need' + (pair.review.length === 1 ? 's' : '') + ' a review)' : '')
      : '';
    const summary = !all.length
      ? ''
      : completed === 0
        ? plural(all.length, 'check') + ' ready to run'
        : correct + ' passed of ' + completed + ' checked' + (missing.length ? ' · ' + missing.length + ' pending' : '') + verdictText;
    const runLabel = missing.length ? (missing.length === all.length ? 'Run all questions' : 'Run remaining checks') : 'Rerun all questions';
    const canGenerate = Boolean(active() && intentList().length);
    return h(
      'section',
      { class: 'work-bench', 'aria-labelledby': 'bench-title' },
      h(
        'div',
        { class: 'work-bench-head' },
        h('h2', { id: 'bench-title' }, 'Shared benchmarks'),
        h(
          'div',
          { class: 'work-actions' },
          action('Add question', () => editQuestion(), 'add-question'),
          action('Import generated questions', importTrials, 'quiet'),
          action('Generate from project', generateFromProject, 'ai', { disabled: running() || !active() }),
          action(
            'Generate from intents',
            () => {
              picking = !picking;
              draw();
              if (picking) panel.querySelector('.work-picker input')?.focus();
            },
            'ai',
            {
              'aria-expanded': String(picking),
              'aria-controls': 'work-picker',
              'aria-label': 'Generate benchmark questions from intents',
              disabled: running() || !canGenerate,
              title: !active()
                ? 'Save a map version first.'
                : !intentList().length
                  ? 'Analyze sessions to find intents.'
                  : 'Draft questions from selected intents and saved guides'
            }
          ),
          action('Copy prompt', copyPrompt, 'quiet')
        )
      ),
      picking ? picker() : active() && requestInspector({ operation: 'benchmark', versionId: activeId },
        { actions: ['benchmark', 'intents', 'generate'], versions: state.versions }),
      !canGenerate && !picking
        ? active()
          ? h('div', {class:'work-prerequisite'}, note(item.summary?.sessions ? 'Generate questions once the sessions have recorded intents.' : 'No session intents are available yet.'),
              item.summary?.sessions ? action('Review analysis', reviewSessions, 'quiet') : action('Check project folders', checkFolders, 'quiet'))
          : note('Save a map version to generate or run questions.')
        : null,
      summary || (active() && state.versions.length > 1)
        ? h(
            'div',
            { class: 'work-run-toolbar' },
            h(
              'div',
              { class: 'work-suite-info' },
              h('strong', null, summary),
              state.versions.length > 1
                ? h(
                    'label',
                    { class: 'work-check' },
                    h('input', {
                      type: 'checkbox',
                      'data-focus': 'compare',
                      checked: comparing,
                      disabled: running(),
                      onchange: e => {
                        comparing = e.target.checked;
                        draw();
                      }
                    }),
                    compareSelect ? 'Compare with' : 'Compare versions'
                  )
                : null,
              compareSelect
            ),
            all.length
              ? action(runLabel, () => confirmChecks(missing.length ? missing : all, !missing.length), missing.length ? 'ai' : 'quiet', {
                  'data-focus': 'run-suite'
                })
              : null
          )
        : null,
      runStatus(),
      problem ? h('p', { class: 'work-error', role: 'alert' }, problem) : null,
      table(versions),
      message ? h('p', { class: 'work-note', role: 'status' }, message) : null
    );
  }

  function draw() {
    if (!panel.isConnected) return;
    if (!running()) stopRequested = false;
    if (activeId !== CURRENT_FILES && !active() && state.versions.length) choose(state.versions.at(-1).id);
    showReport(item, active(), state.versions);
    const selected = active();
    if (selected) loadVersionScore(selected);
    benchmarkFailures?.(selected ? state.questions.flatMap(q => {
      const result = resultOf(selected, q);
      if (!result || !['missed', 'incorrect', 'claims-found'].includes(result.status)) return [];
      return [{ question: q.question, expected: q.expectedFile ?? q.expected, answer: result.answer || result.finding?.quote || null, source: result.source }];
    }) : []);
    if (!compareId || compareId === activeId || !state.versions.some(v => v.id === compareId)) {
      compareId = active()?.parentId || state.versions.find(v => v.id !== activeId)?.id;
      if (!compareId) comparing = false;
    }
    const key = scopeKey(panel.ownerDocument.activeElement);
    const disclosures = new Set([...panel.querySelectorAll('details[open][data-disclosure]')].map(el => el.dataset.disclosure));
    panel.replaceChildren(scorePanel(), benchmarks());
    panel.querySelectorAll('details[data-disclosure]').forEach(el => { el.open = disclosures.has(el.dataset.disclosure); });
    restoreFocus(key);
  }
  function refreshScorePanel() {
    const currentScore = panel.querySelector('.work-overview');
    if (!panel.isConnected || !currentScore) return;
    const focus = scopeKey(panel.ownerDocument.activeElement);
    const open = new Set([...currentScore.querySelectorAll('details[open][data-disclosure]')].map(el => el.dataset.disclosure));
    const next = scorePanel();
    next.querySelectorAll('details[data-disclosure]').forEach(el => { el.open = open.has(el.dataset.disclosure); });
    const restore = currentScore.contains(panel.ownerDocument.activeElement);
    currentScore.replaceWith(next);
    if (restore) restoreFocus(focus);
  }
  panel.addEventListener('workspace-report', event => {
    item = event.detail;
    if (panel.isConnected) draw();
  });
  panel.addEventListener('workspace-score', refreshScorePanel);
  panel.addEventListener('workspace-stop', () => {
    stopRequested = true;
    draw();
  });
  panel.addEventListener('workspace-activity', async event => {
    const job = event.detail;
    if (!panel.isConnected) return;
    state.activity = job;
    const signature = activityKey(job);
    if (signature === lastActivityId) return;
    lastActivityId = signature;
    if (working) return;
    const revision = ++stateRead;
    if (activeJob()) {
      state.running = ['benchmark', 'generate'].includes(job.kind) ? job : null;
      draw();
      return;
    }
    try {
      const next = await read();
      if (!panel.isConnected || revision !== stateRead || working) return;
      accept(next);
      draw();
    } catch (e) {
      if (panel.isConnected && revision === stateRead) {
        problem = e.message;
        draw();
      }
    }
  });
  if (active() || activeId === CURRENT_FILES) choose(activeId);
  draw();
}
