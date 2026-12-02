const labels = {
  missed: 'Needed but not found',
  far: 'Needed but far',
  links: 'Broken or missing links',
  rules: 'Rules missing from files',
  unused: 'Start files never used'
};
const number = value => value.toLocaleString();
const dateLabel = value => new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export function fixPrompt(groups, failed) {
  const sections = [];
  if (failed.length) sections.push('## Failed benchmark questions\n\n' + failed.map(row =>
    '- Question: ' + row.question + '\n  Expected answer: ' + row.expected + '\n  Agent\'s answer: ' +
    (row.answer || 'No answer recorded') + (row.source ? '\n  Cited file: ' + row.source : '')).join('\n'));
  for (const { kind, items } of groups) sections.push('## ' + labels[kind] + '\n\n' + items.map(item =>
    '- ' + item.text + (item.files.length ? ' (Files: ' + item.files.join(', ') + ')' : '')).join('\n'));
  return [
    'Fix the context problems below in this project. Check the current files before editing. Add or correct the project guidance and the links that help an agent find it. Use the benchmark questions and answers as evidence of what the agent could find. Check that the project files support the expected answers. Keep the benchmark questions and expected answers as written. Keep the guidance easy to find and avoid duplicate instructions.',
    ...sections,
    'When you finish, list the files you changed and what you changed in each one.'
  ].join('\n\n');
}

export function workedScore(grades, penalty) {
  if (!grades?.total) return '';
  const full = grades.served ?? 0;
  const half = ((grades.slow ?? 0) + (grades.searched ?? 0)) / 2;
  const points = full + half;
  const percent = 100 * points / grades.total;
  const value = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(percent);
  return number(full) + ' + ' + number(half) + ' = ' + number(points) + ' points out of ' +
    number(grades.total) + ' (' + value + '%)' +
    (Number.isFinite(penalty) ? '. Subtract ' + number(penalty) + ' for unused startup context to get ' +
      number(Math.max(0, Math.round(percent - penalty))) + ' out of 100.' : '.');
}

export function createProjectEvidence({ box, h, button, api, endpoint, toast, copyFallback, scoreChanged, openSession }) {
  let evidence, issue, request = 0, order = 'newest', limit = 8, failed = [], failedKey;
  const findings = h('section', { class: 'project-evidence', 'aria-labelledby': 'project-findings' });
  const sessions = h('section', { class: 'project-evidence', 'aria-labelledby': 'project-sessions' });
  box.replaceChildren(findings, sessions);
  const time = date => date && h('time', { datetime: date, class: 'muted' }, dateLabel(date));
  const alert = message => h('p', { class: 'error-text', role: 'alert' }, message);
  function openLink(label, id, readId, message) {
    if (!evidence.showContext || !/^[a-f0-9][a-f0-9-]{7,63}$/.test(id)) return null;
    if (openSession) return button(label, () => openSession(id, readId ? { readId } : message ? { message } : {}), { kind: 'quiet' });
    return button(label, async () => {
      const tab = window.open('about:blank', '_blank');
      if (!tab) return toast('Allow popups to open the saved chat.');
      tab.opener = null;
      try {
        const { url } = await api('POST', endpoint + '/session-link', { id, readId });
        const target = new URL(url);
        if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1') throw new Error('The saved chat address is invalid.');
        tab.location.replace(target.href);
      } catch (error) {
        tab.close();
        toast(error.message);
      }
    }, { kind: 'quiet' });
  }
  function finding(item) {
    if (!item.occurrences.length) return item.text;
    const groups = new Map();
    const rows = new Map(evidence.sessions.map(session => [session.id, session]));
    for (const occurrence of item.occurrences) {
      if (!groups.has(occurrence.sessionId)) groups.set(occurrence.sessionId, []);
      groups.get(occurrence.sessionId).push(occurrence);
    }
    return h('details', null,
      h('summary', null, item.text),
      h('div', { class: 'project-occurrences' },
        [...groups].map(([id, occasions]) => {
          const session = rows.get(id);
          return h('div', null, h('div', { class: 'evidence-row' }, h('strong', null, session?.title || 'Untitled session'), time(session?.date)),
            h('ul', null, occasions.map(row => h('li', null,
              row.goal && h('p', null, row.goal),
              h('p', { class: 'muted' }, ['Message ' + row.message, row.thread === 'main' ? 'Main agent' :
                row.thread?.startsWith('agent:') ? 'Subagent' : null, row.read ? 'File read' : null].filter(Boolean).join(' · ')),
              openSession
                ? (row.readId || row.thread === 'main' && row.message > 0) && openLink('View in session', id, row.readId, row.message)
                : row.readId && openLink('Open file read in show-context', id, row.readId)
            ))));
        }),
        item.occurrences.length < item.count && h('p', { class: 'muted' }, 'Session details for ' +
          number(item.occurrences.length) + ' of ' + number(item.count) + ' occasions.')
      )
    );
  }
  function drawFindings() {
    const groups = evidence?.findings ?? [];
    const copy = evidence && !issue && failedKey !== undefined && (groups.length || failed.length) && button('Copy the fix prompt', async () => {
      const prompt = fixPrompt(groups, failed);
      try {
        await navigator.clipboard.writeText(prompt);
        toast('Fix prompt copied.');
      } catch { copyFallback(prompt); }
    });
    findings.replaceChildren(
      h('div', { class: 'evidence-row' }, h('h2', { id: 'project-findings', class: 'section-title' }, 'What is wrong'), copy || null),
      ...(issue ? [alert(issue)] : !evidence ? [h('p', { role: 'status', class: 'muted' }, 'Reading findings…')] :
        !groups.length ? [h('p', { class: 'muted' }, failed.length ? 'See the failed checks in Benchmark questions.' :
          evidence.hasReport ? 'No findings in the project report.' : 'Analyze sessions to find context problems.')] :
          groups.map(group => {
            const all = h('ul', null, group.items.slice(0, 3).map(item => h('li', null, finding(item))));
            const more = group.items.length > 3 && button('Show ' + (group.items.length - 3) + ' more', event => {
              all.append(...group.items.slice(3).map(item => h('li', null, finding(item))));
              event.currentTarget.hidden = true;
              all.lastElementChild?.querySelector('summary')?.focus();
            }, { kind: 'quiet' });
            return h('div', null, h('h3', null, labels[group.kind]), all, more);
          }))
    );
  }
  function sessionRow(session) {
    const details = h('details', { 'data-session': session.id });
    let started = false;
    const help = openLink(openSession ? 'View full session' : 'Open full session in show-context', session.id);
    const files = h('div');
    const taking = session.open ? 'Open' : !session.analyzed ? 'Not analyzed' :
      session.reads ? number(session.tokens) + ' tokens read' : 'No file reads';
    details.append(h('summary', null, h('span', { class: 'evidence-row' }, h('strong', null, session.title), time(session.date),
      h('span', { class: 'muted' }, taking))), h('div', { class: 'project-occurrences' }, files, help));
    details.addEventListener('toggle', async () => {
      if (!details.open || started || !session.reads) return;
      started = true;
      files.replaceChildren(h('p', { role: 'status', class: 'muted' }, 'Reading file counts…'));
      try {
        const result = await api('POST', endpoint + '/session-reads', { id: session.id });
        const rows = result.files.map(file => h('li', { class: 'evidence-row' }, h('code', null, file.path),
          h('span', { class: 'muted' }, file.tokens == null ? 'Not measured' : number(file.tokens) + (file.partial ? ' tokens measured' : ' tokens'))));
        files.replaceChildren(h('ul', { 'aria-label': 'Files read' }, rows.slice(0, 5)),
          ...(rows.length > 5 ? [h('details', null, h('summary', null, 'Show ' + (rows.length - 5) + ' more files'), h('ul', null, rows.slice(5)))] : []));
      } catch (error) {
        started = false;
        files.replaceChildren(alert(error.message));
      }
    });
    if (session.reads === null) files.append(h('p', { class: 'muted' }, 'File counts are not in the project report.'));
    else if (!session.reads) files.append(h('p', { class: 'muted' }, 'No file reads.'));
    return h('li', null, details);
  }
  function drawSessions() {
    const rows = evidence?.sessions ?? [];
    const ordered = order === 'tokens' ? [...rows].sort((a, b) => (b.tokens ?? -1) - (a.tokens ?? -1)) : rows;
    const sort = value => { order = value; drawSessions(); sessions.querySelector('[aria-pressed="true"]')?.focus(); };
    sessions.replaceChildren(
      h('div', { class: 'evidence-row' }, h('h2', { id: 'project-sessions', class: 'section-title' }, 'Sessions'),
        rows.length > 1 && h('div', { role: 'group', 'aria-label': 'Sort sessions' },
          button('Newest', () => sort('newest'), { kind: 'quiet', 'aria-pressed': String(order === 'newest') }),
          button('Most tokens read', () => sort('tokens'), { kind: 'quiet', 'aria-pressed': String(order === 'tokens') }))),
      ...(rows.length ? [h('ul', null, ordered.slice(0, limit).map(sessionRow))] :
        evidence ? [h('p', { class: 'muted' }, 'No sessions yet.')] : []),
      ...(rows.length > limit ? [button('Show ' + Math.min(rows.length - limit, 16) + ' more sessions', () => {
        const list = sessions.querySelector('ul');
        list.append(...ordered.slice(limit, limit + 16).map(sessionRow));
        list.children[limit]?.querySelector('summary')?.focus();
        limit += 16;
        const more = sessions.lastElementChild;
        more.hidden = limit >= rows.length;
        more.textContent = 'Show ' + Math.min(rows.length - limit, 16) + ' more sessions';
      }, { kind: 'quiet' })] : [])
    );
  }
  return {
    async refresh() {
      const revision = ++request;
      if (!evidence) drawFindings();
      try {
        const next = await api('GET', endpoint + '/evidence');
        if (revision !== request || !box.isConnected) return;
        issue = null;
        evidence = next;
        scoreChanged(next.score);
      } catch (error) {
        if (revision !== request || !box.isConnected) return;
        issue = error.message;
      }
      drawFindings();
      drawSessions();
    },
    benchmarkFailures(rows) {
      const next = JSON.stringify(rows);
      if (next === failedKey) return;
      failedKey = next;
      failed = rows;
      drawFindings();
    }
  };
}
