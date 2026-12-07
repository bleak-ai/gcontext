// Judge evidence comes from the same saved files that the agent could read.
const plain = text => text.normalize('NFC').replace(/[*_`]/g, '').replace(/\s+/gu, ' ').trim().toLowerCase();
const has = (text, quote) => typeof quote === 'string' && plain(quote) && plain(text).includes(plain(quote));

function locate(block, quote) {
  if (!has(block.text, quote)) return null;
  const lines = block.text.split('\n');
  const words = [];
  const lineOf = [];
  for (const [i,line] of lines.entries()) {
    const value = plain(line);
    if (!value) continue;
    if (words.length) { words.push(' '); lineOf.push(block.from + i); }
    words.push(value);
    for (let j = 0; j < value.length; j++) lineOf.push(block.from + i);
  }
  const normalized = words.join('');
  const needle = plain(quote);
  let fallback = null;
  for (let at = normalized.indexOf(needle); at >= 0; at = normalized.indexOf(needle, at + 1)) {
    const from = lineOf[at], to = lineOf[at + needle.length - 1];
    const seen = lines.slice(from - block.from,to - block.from + 1).every((line,i) => !line.trim() || block.seen.includes(from+i));
    const evidence = { path:block.path, from,to,quote,seen };
    if (seen) return evidence;
    fallback ??= evidence;
  }
  return fallback;
}

export function evidenceInput(question, snapshot, given, calls, steps) {
  const sources = snapshot.files.map(f => ({ ...f, lines: f.text.split(/\r?\n/), seen: new Set(), anchors: new Set() }));
  const files = new Map(sources.map(f => [f.path, f]));
  function observed(file, n, text) {
    if (file && file.lines[n - 1]?.trim() === text.trim() && text.trim()) file.seen.add(n);
  }
  calls.forEach((call, i) => {
    if (call.error) return;
    const file = files.get(steps[i].path);
    for (const [j,line] of call.text.split(/\r?\n/).entries()) {
      if (call.name === 'Read') {
        const numbered = /^\s*(\d+)(?:\t|→)(.*)$/.exec(line);
        const first = Math.max(1, Number(call.input.offset) || 1);
        if (numbered && +numbered[1] >= first) observed(file, +numbered[1], numbered[2]);
        else observed(file, first + j, line);
      } else if (call.name === 'Grep' && call.input.output_mode === 'content') {
        const hit = /^(.+?):(\d+):(.*)$/.exec(line);
        if (hit) observed(files.get(hit[1].replace(/^\.\//,'')), +hit[2], hit[3]);
      }
    }
  });
  const split = typeof question.conflict === 'string' ? question.conflict.indexOf(': ') : -1;
  const conflict = split < 0 ? null : { file:question.conflict.slice(0,split), text:question.conflict.slice(split+2) };
  const hints = { source:question.source, conflict, otherSources:question.otherSources };
  const words = new Set(plain([question.question,...question.points].join(' ')).match(/[\p{L}\p{N}]{4,}/gu) ?? []);
  const candidates = [];
  for (const file of sources) {
    const quotes = given.citations.filter(c => c.path === file.path).map(c => c.quote);
    if (file.path === question.source && question.quote) quotes.push(question.quote);
    for (const [i,line] of file.lines.entries()) {
      const n = i + 1;
      const score = (plain(line).match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter(w => words.has(w)).length;
      const priority = quotes.some(q => has(line,q)) ? 10000 : file.seen.has(n) ? 9000 :
        conflict?.file === file.path && has(line,conflict.text) ? 8500 : Math.min(score,100);
      if (priority) candidates.push({ file, n, priority });
    }
  }
  candidates.sort((a,b) => b.priority-a.priority || a.file.path.localeCompare(b.file.path) || a.n-b.n);
  const passages = [], used = new Map();
  let total = 0;
  for (const {file,n} of candidates) {
    if (file.anchors.has(n)) continue;
    const whole = !used.has(file.path) && file.text.length < 11900 && total + file.text.length < 39800;
    let first = whole ? 1 : Math.max(1,n-2), last = whole ? file.lines.length : Math.min(file.lines.length,n+2);
    while (first < n && file.anchors.has(first)) first++;
    while (last > n && file.anchors.has(last)) last--;
    if (file.lines.slice(first-1,last).some((_,i) => file.anchors.has(first+i))) first = last = n;
    const text = file.lines.slice(first-1,last).join('\n');
    const seen = [...file.seen].filter(v => v >= first && v <= last);
    const block = { id: file.path+':'+first, path:file.path, from:first, text, seen };
    const size = JSON.stringify(block).length;
    if (total + size > 40000 || (used.get(file.path) ?? 0) + size > 12000) continue;
    total += size;
    used.set(file.path,(used.get(file.path) ?? 0) + size);
    for (let j=first;j<=last;j++) file.anchors.add(j);
    passages.push(block);
  }
  const omitted = sources.filter(f => f.anchors.size < f.lines.length).map(f => f.path);
  const reference = { rev: question.expectedRev ?? 1, answer: question.answer, points: question.points,
    source: question.source ?? null, quote: question.quote ?? null, mine: question.inContext === false,
    line: question.line ?? null, accepted: question.accepted ?? [], outdated: question.outdated ?? null };
  const checked = given.citations.map(c => {
    const file = files.get(c.path);
    return file && locate({path:file.path,text:file.text,from:1,seen:[...file.seen]},c.quote);
  });
  return { question:question.question, reference, given:{ answer:given.answer, citations:checked.filter(Boolean),
    invalidCitations:given.citations.filter((_,i) => !checked[i]) }, hints, passages, coverage:{ complete:!omitted.length, omitted } };
}

export function gradeInformation(input, verdict) {
  const {reference,given,passages,hints} = input;
  const valid = verdict && Array.isArray(verdict.marks) && verdict.marks.length === reference.points.length &&
    verdict.marks.every((m,i) => m?.point === i && typeof m.stated === 'boolean' && typeof m.answerSpan === 'string' && Array.isArray(m.support)) &&
    typeof verdict.answerContradicts === 'boolean' && typeof verdict.usesOldAnswer === 'boolean' && Array.isArray(verdict.conflicts);
  if (!valid) throw new Error('The point check returned an unexpected answer shape.');
  const resolve = item => {
    const block = passages.find(p => p.id === item?.block);
    return block ? locate(block,item.quote) : null;
  };
  const marks = verdict.marks.map(m => ({ point:m.point, stated:m.stated && !!given.answer.trim(),
    answerSpan:has(given.answer,m.answerSpan) ? m.answerSpan : '', support:m.support.map(resolve).filter(Boolean) }));
  const claim = verdict.unsupportedClaim;
  const flags = { answerContradicts:verdict.answerContradicts, usesOldAnswer:verdict.usesOldAnswer,
    unsupportedClaim:has(given.answer,claim?.answerSpan) ? claim : null,
    conflicts:verdict.conflicts.flatMap(c => {
      const opposing = resolve(c?.opposing), other = resolve(c?.other);
      return marks[c?.point] && opposing && (!c.other || other) ? [{point:c.point,opposing,other}] : [];
    }) };
  const wrong = flags.answerContradicts || flags.usesOldAnswer || Number.isInteger(flags.unsupportedClaim?.point) && !!marks[flags.unsupportedClaim.point];
  const unmet = marks.filter(m => !m.stated || !m.support.some(s => s.seen));
  const pass = !wrong && !unmet.length;
  const conflict = flags.conflicts.some(c => !pass || c.opposing.seen || c.other?.seen ||
    hints.conflict?.file === c.opposing.path && has(c.opposing.quote,hints.conflict.text));
  let grade, status, reasonCode;
  if (conflict) { grade='decision'; status='decision'; reasonCode='conflict'; }
  else if (pass) {
    grade='pass'; status='found';
    const sources = [...new Set(marks[0].support.map(s => s.path))].filter(p => marks.every(m => m.support.some(s => s.path === p)));
    const refPresent = passages.some(p => p.path === reference.source && has(p.text,reference.quote));
    const pointer = /^\s*[-*]\s+\[[^\]]+\]\([^)]+\)(?:\s*[:.-].*)?\s*$/.test(reference.quote ?? '');
    reasonCode = !refPresent || pointer || reference.mine ? 'update-source' :
      sources.filter(p => !reference.accepted.includes(p)).length > 1 ? 'duplicate' : 'complete';
  } else {
    grade='miss'; status='missed';
    reasonCode = wrong ? 'answer-missed' : unmet.some(m => !m.support.length) ? 'missing-content' :
      unmet.some(m => !m.support.some(s => s.seen)) ? 'hard-to-find' : 'answer-missed';
  }
  return { grade,status,reasonCode,marks,flags };
}

// A quote inside a list of links can look like a sentence by itself. Check its full source lines.
export function factualQuote(text, quote) {
  if (typeof text !== 'string' || typeof quote !== 'string' || !plain(quote)) return false;
  const paragraphs = text.split('\n').map(line => {
    const link = /\[[^\]]+\](?:\([^)]*\)|\[[^\]]*\])|<[^>]+\.md(?:#[^>]*)?>/i;
    const bare = /^\s*(?:[-*+]\s+|\|\s*)?(?:\x60?[^\s]+\/)?[^\s]+\.md\b/i;
    const navigation = /^\s*(?:[-*+]\s+|\|\s*)?(?:\[[^\]]+\]|<[^>]+\.md)/i.test(line);
    return navigation && link.test(line) || bare.test(line) ? '\u0000' : line;
  });
  return plain(paragraphs.join('\n')).includes(plain(quote));
}
