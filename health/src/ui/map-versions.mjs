import { factualQuote } from './test-evidence.mjs';
import { GENERATOR_METHOD, generationKey } from './map-generator.mjs';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync, gunzipSync } from 'node:zlib';
import { collect, listFiles, START_WHAT } from '../collect.mjs';
import { isTextFile, readConfig } from '../context-files.mjs';
import { DEFAULT_IGNORE, ignoreStart } from '../ignore.mjs';
import { buildMap } from '../map.mjs';
import { explorationEvents } from '../sessions.mjs';
import { hasPhrase, normalized, sourceBaseline } from './map-benchmark.mjs';
import { evaluateVersion, freezeEvidence, readReportSource, savedNavigation, untestedVersionScore, versionFindings } from './version-review.mjs';
import { freezeReportEvidence } from './version-report.mjs';
import { scoreEvidence } from './project-evidence.mjs';

// Versions, questions and results share one transaction. A running benchmark holds
// a revision so an older result can never be attached to newly captured files.
const schema = `
  CREATE TABLE versions (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, nameKey TEXT UNIQUE NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL, revision TEXT NOT NULL,
    fileCount INTEGER NOT NULL, snapshot TEXT NOT NULL
  );
  CREATE TABLE questions (
    id TEXT PRIMARY KEY, question TEXT NOT NULL, questionKey TEXT UNIQUE NOT NULL, expected TEXT NOT NULL
  );
  CREATE TABLE results (
    versionId TEXT REFERENCES versions(id), questionId TEXT REFERENCES questions(id),
    data TEXT NOT NULL, PRIMARY KEY (versionId, questionId)
  );
  PRAGMA user_version = 1;
`;

const questionBatchSchema = `
  CREATE TABLE questionBatches (
    id TEXT PRIMARY KEY, projectRoot TEXT NOT NULL, versionId TEXT NOT NULL,
    revision TEXT NOT NULL, reportKey TEXT NOT NULL, data TEXT NOT NULL, accepted TEXT NOT NULL DEFAULT '[]',
    UNIQUE (projectRoot, versionId, revision, reportKey)
  );`;

// Version 7: the store only adds. questionChanges: each change of the expected answer of a test (src/test-edit.mjs).
// resultLog: every result, also the ones that a new run replaced in results. testWork: a rewrite or a fix started from a test.
// The step is safe on a store that already has the tables (a test that sets an older user_version by hand).
const testSchema = `
  CREATE TABLE IF NOT EXISTS questionChanges (
    id TEXT PRIMARY KEY, questionId TEXT NOT NULL, at TEXT NOT NULL, way TEXT NOT NULL,
    fromRev INTEGER NOT NULL, toRev INTEGER NOT NULL, before TEXT NOT NULL, after TEXT NOT NULL, note TEXT
  );
  CREATE TABLE IF NOT EXISTS resultLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT, versionId TEXT NOT NULL, questionId TEXT NOT NULL,
    questionRevision TEXT, measuredAt TEXT, data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS testWork (
    id TEXT PRIMARY KEY, questionId TEXT NOT NULL, kind TEXT NOT NULL, at TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL
  );`;
const copyResults = `
  INSERT INTO resultLog (versionId, questionId, questionRevision, measuredAt, data)
    SELECT versionId, questionId, json_extract(data, '$.questionRevision'), json_extract(data, '$.measuredAt'), data
    FROM results ORDER BY rowid;`;

// Before the first write of a newer schema, a copy of the store as it was: versions.v<old schema>.sqlite in the same
// folder, made once. The write lock is held, and the store has no write-ahead log, so the file is whole. The copy goes
// to a temporary name first, so a copy cut in half never takes the final name.
function backupOnce(file, version) {
  const backup = path.join(path.dirname(file), `versions.v${version}.sqlite`);
  if (existsSync(backup)) return;
  const part = `${backup}.part-${process.pid}`;
  copyFileSync(file, part, constants.COPYFILE_EXCL);
  renameSync(part, backup);
}

function store(dir, write, task) {
  const folder = path.join(dir, 'map-versions');
  const file = path.join(folder, 'versions.sqlite');
  if (!write && !existsSync(file)) return task(null);
  if (write) mkdirSync(folder, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { readOnly: !write });
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version === 0 && write) db.exec(schema);
    else if (version === 0) return task(null);
    else if (version > 7) throw new Error('This map was saved with a different version of Context Health.');
    if (write && version > 0 && version < 7) backupOnce(file, version);
    if (write && version < 2)
      db.exec(`
      ALTER TABLE versions ADD COLUMN metadata TEXT;
      ALTER TABLE versions ADD COLUMN basis TEXT;
      ALTER TABLE questions ADD COLUMN metadata TEXT;
      PRAGMA user_version = 2;`);
    if (write && version < 3)
      db.exec(`
      CREATE TABLE refactor (
        slot INTEGER PRIMARY KEY CHECK (slot = 1), id TEXT UNIQUE NOT NULL,
        versionId TEXT NOT NULL REFERENCES versions(id), revision TEXT NOT NULL,
        startedAt TEXT NOT NULL, startingFilesHash TEXT NOT NULL,
        existingPaths TEXT NOT NULL, reviewedRevision TEXT
      );
      PRAGMA user_version = 3;`);
    if (write && version < 4)
      db.exec(`
      CREATE TABLE reportEvidence (id TEXT PRIMARY KEY, contents BLOB NOT NULL);
      CREATE TABLE versionReports (
        versionId TEXT PRIMARY KEY REFERENCES versions(id), evidenceId TEXT REFERENCES reportEvidence(id),
        origin TEXT NOT NULL, reportKey TEXT NOT NULL
      );
      PRAGMA user_version = 4;`);
    if (write && version < 6) {
      if (version < 5) db.exec(questionBatchSchema);
      else if (!db.prepare("SELECT 1 FROM pragma_table_info('questionBatches') WHERE name = 'reportKey'").get()) {
        // The first preview allowed one draft per revision. Keep those drafts without assigning them session evidence.
        db.exec('ALTER TABLE questionBatches RENAME TO legacyQuestionBatches');
        db.exec(questionBatchSchema);
        db.exec(`INSERT INTO questionBatches (id, projectRoot, versionId, revision, reportKey, data, accepted)
          SELECT id, projectRoot, versionId, revision, '', data, accepted FROM legacyQuestionBatches ORDER BY rowid`);
      }
      db.exec('PRAGMA user_version = 6');
    }
    if (write && version < 7) {
      const logged = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'resultLog'").get();
      db.exec(testSchema);
      if (!logged) db.exec(copyResults);
      db.exec('PRAGMA user_version = 7');
    }
    const value = task(db);
    db.exec('COMMIT');
    return value;
  } finally {
    db.close();
  }
}

function pendingRefactor(db) {
  return db.prepare(`SELECT r.id, r.versionId, v.name AS versionName, r.revision, r.startedAt,
    json_array_length(r.existingPaths) AS existingChangeCount
    FROM refactor r JOIN versions v ON v.id = r.versionId WHERE r.slot = 1`).get() || null;
}

const versionColumns = 'id, name, createdAt, updatedAt, fileCount, revision';
function publicVersion({ metadata, sessionTotal, ...row }) {
  const saved = JSON.parse(metadata || '{}');
  return {
    ...row,
    parentId: null,
    parentRevision: null,
    appliedCount: 0,
    appliedFixes: [],
    score: null,
    shown: 'no-data',
    grades: null,
    scoreReason: 'Review this version to calculate its score.',
    ...saved,
    ...(((saved.parentId && !saved.recaptured) || sessionTotal === 0) && untestedVersionScore())
  };
}

// questions: the tests in the list. retired: the tests taken out of the list (metadata.retired), with their rows kept.
// results: only the results graded on the expected answer of the test now. When a newer run replaced that result in
// results, the newest one of resultLog on the same files counts (after an undo of the expected answer).
export const INFORMATION_METHOD = 'context-health-test-answer-v2';

function state(db, information = false) {
  if (!db) return { versions: [], questions: [], retired: [], results: [], refactor: null };
  const schemaVersion = db.prepare('PRAGMA user_version').get().user_version;
  const extra = schemaVersion >= 2 ? ', metadata' : '';
  const reportKey = schemaVersion >= 4
    ? ', (SELECT reportKey FROM versionReports WHERE versionId = versions.id) AS reportKey' : ', NULL AS reportKey';
  const all = db.prepare('SELECT id, question, expected' + extra + ' FROM questions ORDER BY rowid')
    .all().map(publicQuestion);
  const questions = all.filter(q => !q.retired), retired = all.filter(q => q.retired);
  const byQuestion = new Map(questions.map(q => [q.id, q]));
  const out = new Set(retired.map(q => q.id));
  const versions = db
    .prepare('SELECT ' + versionColumns + extra + (schemaVersion >= 2 ? ", json_extract(basis,'$.total') AS sessionTotal" : '') + reportKey + ' FROM versions ORDER BY rowid')
    .all()
    .map(publicVersion);
  const files = new Map(versions.map(v => [v.id, v.revision]));
  const matches = (q, r) => files.get(r.versionId) === r.revision &&
    (r.method === INFORMATION_METHOD) === (information && q?.grading === 'find');
  const kept = new Set();
  const results = db
    .prepare('SELECT data FROM results ORDER BY rowid')
    .all()
    .flatMap(row => {
      const { sourceBaseline, originalResult, ...result } = JSON.parse(row.data);
      if (out.has(result.questionId)) return [];
      const q = byQuestion.get(result.questionId);
      const key = result.versionId + ' ' + result.questionId;
      if (!matches(q, result)) return [];
      if (!q || q.grading !== 'source' && gradedOn(q, result)) return kept.add(key), [result];
      if (q.grading !== 'source') return [];
      if (result.questionRevision === q.revision) return kept.add(key), [result];
      if (sourceBaseline?.questionRevision === q.revision) return kept.add(key), [{ ...result, ...sourceBaseline, regraded: true }];
      return [];
    });
  if (schemaVersion >= 7) {
    for (const row of db.prepare('SELECT data FROM resultLog ORDER BY id DESC').all()) {
      const { sourceBaseline, originalResult, ...result } = JSON.parse(row.data);
      const key = result.versionId + ' ' + result.questionId;
      const q = byQuestion.get(result.questionId);
      if (kept.has(key) || !q || q.grading === 'source' || !gradedOn(q, result) || !matches(q, result)) continue;
      kept.add(key);
      results.push(result);
    }
  }
  return { refactor: schemaVersion >= 3 ? pendingRefactor(db) : null, versions, questions, retired, results };
}

// A result counts for the expected answer it was graded on. A result with no questionRevision is older than the
// history of the expected answer, so it was graded on the first one.
const gradedOn = (q, result) => (result.questionRevision ?? q.firstRevision) === q.revision;

function publicQuestion({ metadata, ...row }) {
  const question = { ...row, intentId: null, intentLabel: null, source: null, ...JSON.parse(metadata || '{}') };
  return { ...question, revision: questionRevision(question), firstRevision: questionRevision({ ...question, expectedRev: 1 }) };
}

const checkedLegacy = new Map();
export function mapState({ dir, root, information = false }) {
  const current = store(dir, false, db => state(db, information));
  if (!root) return current;
  const pending = current.versions.filter((version) => !version.scoreScope);
  if (!pending.length) return current;
  const report = statSync(path.join(dir, 'report.json'), { throwIfNoEntry: false, bigint: true });
  if (!report) return current;
  const stamp = [report.ino, report.size, report.ctimeNs, ...pending.map((v) => v.revision)].join(':');
  if (checkedLegacy.get(dir) === stamp) return current;
  // Initialize older records against their own files on first open. The report
  // supplies historical needs; its current score and map are never copied.
  const next = store(dir, true, (db) => {
    let source, attachment;
    for (const version of pending) {
      if (db.prepare('SELECT basis FROM versions WHERE id = ?').get(version.id)?.basis) continue;
      let basis, score;
      try {
        const snapshot = snapshotFrom(db, version.id);
        source ??= readReportSource({ dir, root });
        basis = freezeEvidence({ dir, root, snapshot, source });
        if (!source.report) continue;
        score = publicScore(evaluateVersion(snapshot, basis));
      } catch {
        continue;
      }
      db.prepare("UPDATE versions SET metadata=json_patch(COALESCE(metadata,'{}'),?),basis=? WHERE id=?").run(
        JSON.stringify(score),
        JSON.stringify(basis),
        version.id
      );
      attachment ??= storeReportEvidence(db, source, 'recovered');
      attachReport(db, version.id, version.revision, basis, attachment);
    }
    return state(db, information);
  });
  checkedLegacy.set(dir, stamp);
  return next;
}

const digest = (value) => createHash('sha256').update(value).digest('hex');
// A test whose expected answer changed (expectedRev above 1) hashes its number too, so a result of an older expected
// answer never counts for a newer one. A test never edited keeps its hash, so no saved result changes its meaning.
const questionRevision = ({ question, expected, grading, expectedFile, expectedRev }) =>
  digest(JSON.stringify(expectedRev > 1 ? [question, expected, 'rev', expectedRev]
    : grading === 'source' ? [question, grading, expectedFile] : [question, expected]));
const inside = (folder, file) => file === folder || file.startsWith(folder + path.sep);
const keyOf = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');

function input(value, field, limit) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Enter ${field}.`);
  const text = value.trim();
  if (text.length > limit) throw new Error(`Use ${limit} characters or fewer for ${field}.`);
  return text;
}

function checkFolder(dir, root) {
  if (inside(realpathSync(root), realpathSync(dir))) throw new Error('Choose a report folder outside the project.');
}

function settingsFor(dir, root) {
  const file = path.join(dir, 'settings.json');
  if (!existsSync(file)) return {};
  const settings = JSON.parse(readFileSync(file, 'utf8'));
  if (settings.root && realpathSync(settings.root) !== root) throw new Error('The report belongs to a different project.');
  return settings;
}

// Exclude session storage even when a Markdown link or an include glob points to it.
const privateFolder =
  /(?:^|\/)(?:\.git|\.worktrees|\.claude\/(?:projects|worktrees|sessions)|\.codex\/(?:sessions|archived_sessions))(?:\/|$)/;
const fileStamp = (stat) => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
function projectDocument(root, rel) {
  if (!isTextFile(rel) || path.isAbsolute(rel) || rel.startsWith('~/') || privateFolder.test(rel)) return null;
  const file = path.resolve(root, rel);
  if (!inside(root, file) || path.relative(root, file) !== rel) return null;
  let real;
  try {
    real = realpathSync(file);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  // An alias under the project may point into a private folder or outside the repository.
  return real === file && statSync(file).isFile() ? file : null;
}

function readProjectMap({ dir, root }) {
  root = realpathSync(root);
  checkFolder(dir, root);
  const settings = settingsFor(dir, root);
  const home = os.homedir();
  const claudeSettingsHome = settings.claudeSettingsHome || path.join(home, '.claude');
  const config = settings.config ? readConfig(settings.config, root) : null;
  const listing = listFiles(root);
  const stamps = new Map();
  const remember = (rel) => {
    const file = projectDocument(root, rel);
    if (!file) return false;
    if (!stamps.has(rel)) stamps.set(rel, fileStamp(statSync(file, { bigint: true })));
    return true;
  };
  listing.files = listing.files.filter(remember);
  const collected = collect({ root, home, claudeSettingsHome, config, listing });
  const ignore = [...new Set(['user', ...(settings.ignore ?? DEFAULT_IGNORE)])];
  const model = ignoreStart(collected, { ignore, root, home });
  // The remote runner sees only project guides. Exclude the user's own context,
  // session transcripts, JSON settings and imports that point outside the project.
  const projectItem = (item) => item.scope === 'project' && remember(item.path);
  model.startLoad = model.startLoad.filter(projectItem);
  model.later = model.later.filter(projectItem);

  const { map } = buildMap({ root, model, files: listing.files, config });
  const files = [];
  for (const node of map.files) {
    if (!node.context) continue;
    const file = projectDocument(root, node.path);
    if (!file && stamps.has(node.path)) throw new Error('A context file changed while saving. Try again.');
    if (!file) continue;
    const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const stat = fstatSync(fd, { bigint: true });
      const stamp = fileStamp(stat);
      if (
        realpathSync(file) !== file ||
        !stat.isFile() ||
        fileStamp(statSync(file, { bigint: true })) !== stamp ||
        (stamps.has(node.path) && stamps.get(node.path) !== stamp)
      ) {
        throw new Error('A context file changed while saving. Try again.');
      }
      const text = readFileSync(fd, 'utf8');
      if (fileStamp(fstatSync(fd, { bigint: true })) !== stamp)
        throw new Error('A context file changed while saving. Try again.');
      stamps.set(node.path, stamp);
      files.push({ path: node.path, text });
    } finally {
      closeSync(fd);
    }
  }
  // An editor may replace an earlier file while later guides are still being
  // read. Reject that mixed snapshot before it can be reviewed or saved.
  for (const file of files) {
    const name = projectDocument(root, file.path);
    if (!name || fileStamp(statSync(name, { bigint: true })) !== stamps.get(file.path))
      throw new Error('A context file changed while reading the project. Try again.');
  }
  const paths = new Set(files.map((file) => file.path));
  const entries = [
    ...new Set(model.startLoad.filter((item) => START_WHAT.has(item.what) && paths.has(item.path)).map((item) => item.path))
  ];
  const links = [];
  for (const file of map.files) {
    if (!paths.has(file.path)) continue;
    for (const source of file.linkedFrom) {
      if (paths.has(source.path)) links.push({ from: source.path, to: file.path, via: source.via, line: source.line });
    }
  }
  return { root, contents: { files, entries, links }, navigation: model };
}

function capture(options, project = readProjectMap(options)) {
  const { root, contents, navigation } = project;
  if (!contents.files.length) throw new Error('Add a project context file such as README.md before saving a version.');
  const snapshot = JSON.stringify(contents);
  const source = readReportSource({ dir: options.dir, root });
  const basis = freezeEvidence({ dir: options.dir, root, snapshot: contents, navigation, source });
  return {
    snapshot,
    revision: digest(snapshot),
    fileCount: contents.files.length,
    basis,
    source,
    metadata: publicScore(evaluateVersion(contents, basis))
  };
}

function publicScore({ score, scoreReason, shown, grades, scoreScope, scoreEvidenceAt, scorecard }) {
  return { score, scoreReason, shown, grades, scoreScope, scoreEvidenceAt, scorePenalty: scorecard?.penalty?.points };
}

function insertVersion(db, name, saved) {
  const nameKey = keyOf(name);
  if (db.prepare('SELECT 1 FROM versions WHERE nameKey = ?').get(nameKey)) {
    throw new Error('A version already has that name. Choose a different name.');
  }
  const at = new Date().toISOString(),
    id = randomUUID();
  db.prepare(
    'INSERT INTO versions(id,name,nameKey,createdAt,updatedAt,revision,fileCount,snapshot,basis,metadata) VALUES(?,?,?,?,?,?,?,?,?,?)'
  ).run(
    id,
    name,
    nameKey,
    at,
    at,
    saved.revision,
    saved.fileCount,
    saved.snapshot,
    JSON.stringify(saved.basis),
    JSON.stringify(saved.metadata)
  );
  const attachment = saved.attachment || storeReportEvidence(db, saved.source, 'saved');
  attachReport(db, id, saved.revision, saved.basis, attachment);
  return id;
}

// metadata: more fields to keep with the version (the project screen keeps the fixes that made it).
export function createVersion({ dir, root, name, parentId = null, matchWorking = false, metadata = null }) {
  name = input(name, 'a version name', 80);
  const project = readProjectMap({ dir, root });
  return store(dir, true, (db) => {
    if (matchWorking) {
      const { working } = compareWorking(db, project.contents);
      if (working && !working.filesChanged)
        throw new Error(`The context files are the same as in the version "${working.name}". Change a file first.`);
      parentId = working?.versionId ?? null;
    }
    const parent = parentId && db.prepare('SELECT revision FROM versions WHERE id = ?').get(parentId);
    if (parentId && !parent) throw new Error('Choose an existing map version.');
    const saved = capture({ dir, root }, project);
    if (parent) saved.metadata = { ...saved.metadata, parentId, parentRevision: parent.revision };
    if (metadata) saved.metadata = { ...saved.metadata, ...metadata };
    const createdVersionId = insertVersion(db, name, saved);
    return { ...state(db), createdVersionId };
  });
}

function compareWorking(db, contents) {
  const versions = db.prepare('SELECT id, name FROM versions ORDER BY createdAt DESC, rowid DESC').all();
  let current = null, working = null, bestCount = Infinity;
  for (const { id, name } of versions) {
    const changes = changedFiles(snapshotFrom(db, id), contents);
    if (changes.length >= bestCount) continue;
    const changed = { added: [], edited: [], removed: [] };
    for (const change of changes) changed[change.kind].push(change.path);
    working = { versionId: id, name, filesChanged: changes.length > 0, changed };
    current ??= working;
    bestCount = changes.length;
    if (bestCount === 0) break;
  }
  return { current, working };
}

// A version of the files of the project now, changed in memory by edit(contents), saved only in the store. The files
// of the project do not change. The project screen makes its drafts with it (src/screen-versions.mjs).
export function createEditedVersion({ dir, root, name, edit, metadata = {} }) {
  name = input(name, 'a version name', 80);
  const project = readProjectMap({ dir, root });
  return store(dir, true, (db) => {
    const saved = capture({ dir, root }, project);
    const contents = edit(structuredClone(project.contents));
    contents.links = evaluateVersion(contents, saved.basis).links;
    const text = JSON.stringify(contents);
    const createdVersionId = insertVersion(db, name, { ...saved, snapshot: text, revision: digest(text), fileCount: contents.files.length,
      metadata: { ...untestedVersionScore(), scoreScope: saved.basis.scope, ...metadata } });
    return { ...state(db), createdVersionId };
  });
}

// Merge fields into the metadata of one version.
export function patchVersionMetadata({ dir, versionId, patch }) {
  return store(dir, true, (db) => {
    const row = db.prepare('SELECT metadata FROM versions WHERE id = ?').get(versionId);
    if (!row) throw new Error('Choose an existing map version.');
    db.prepare('UPDATE versions SET metadata = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(row.metadata || '{}'), ...patch }), versionId);
    return state(db);
  });
}

// The context files, start files and links of the project as they are now, in the form of a saved map. Free.
export const projectContents = ({ dir, root }) => readProjectMap({ dir, root }).contents;

export function mapWorkingState({ dir, root, information = false, allowUnavailable = false }) {
  return store(dir, false, (db) => {
    const saved = state(db, information);
    if (!saved.versions.length) return { saved, current: null, working: null };
    try { return { saved, ...compareWorking(db, readProjectMap({ dir, root }).contents) }; }
    catch (error) {
      if (!allowUnavailable) throw error;
      return { saved, current: null, working: null, comparisonUnavailable: true };
    }
  });
}

export function updateVersion({ dir, root, versionId }) {
  return store(dir, true, (db) => {
    const previous = db.prepare('SELECT revision,metadata FROM versions WHERE id = ?').get(versionId);
    if (!previous) throw new Error('Choose an existing map version.');
    if (pendingRefactor(db)?.versionId === versionId)
      throw new Error('This version is the starting point of an open refactor. Save or cancel the refactor first.');
    if (db.prepare(`SELECT 1 FROM versions WHERE json_extract(metadata, '$.source') = 'refactor'
        AND (id = ? OR json_extract(metadata, '$.parentId') = ?) LIMIT 1`).get(versionId, versionId))
      throw new Error('This version is saved for a refactor comparison. Save your changes as another version.');
    const saved = capture({ dir, root });
    const metadata = JSON.parse(previous.metadata || '{}');
    if (previous.revision !== saved.revision) {
      db.prepare('UPDATE versions SET updatedAt = ?, revision = ?, fileCount = ?, snapshot = ? WHERE id = ?').run(
        new Date().toISOString(),
        saved.revision,
        saved.fileCount,
        saved.snapshot,
        versionId
      );
      db.prepare('DELETE FROM results WHERE versionId = ?').run(versionId);
      if (metadata.appliedFixes) {
        const contents = JSON.parse(saved.snapshot);
        const files = new Map(contents.files.map((f) => [f.path, f.text]));
        metadata.appliedFixes = metadata.appliedFixes.filter((f) => files.get(f.file)?.split(/\r?\n/).includes(f.after));
        metadata.appliedCount = metadata.appliedFixes.length;
      }
    }
    db.prepare('UPDATE versions SET metadata = ?, basis = ? WHERE id = ?').run(
      JSON.stringify({ ...metadata, ...saved.metadata, ...(metadata.parentId && { recaptured: true }) }),
      JSON.stringify(saved.basis),
      versionId
    );
    attachReport(db, versionId, saved.revision, saved.basis, storeReportEvidence(db, saved.source, 'saved'));
    return state(db);
  });
}

const optional = (value, field, limit) => (value == null || value === '' ? '' : input(value, field, limit));
const textList = (value, field, limit, most) => {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > most) throw new Error(`Enter at most ${most} ${field}s.`);
  return value.map((item) => input(item, field, limit));
};

// A question of the generator (docs/questions/) is graded in find mode: its reference is a quote and the
// files that hold it. The quote is kept in the expected column too, so a change of the quote clears the results.
function referenceOf(values) {
  if (values.quote === undefined) return null;
  return {
    grading: 'find',
    quote: input(values.quote, 'the reference quote', 2000),
    source: optional(values.source, 'the source file', 1024),
    otherSources: textList(values.otherSources, 'source file', 1024, 20),
    points: textList(values.points, 'point', 500, 8),
    answer: optional(values.answer, 'the reference answer', 4000),
    outdated: optional(values.outdated, 'the outdated version', 2000),
    kind: optional(values.kind, 'the kind of question', 40)
  };
}

function checkQuestion(db, { question, expected, ...values }, id = null) {
  question = input(question, 'a benchmark question', 1000);
  let reference = referenceOf(values);
  if (values.expectedFile != null) {
    if (reference) throw new Error('Choose a reference quote or an expected file.');
    const expectedFile = input(values.expectedFile, 'the expected file', 1024);
    if (/[\\:\p{Cc}]/u.test(expectedFile) || expectedFile.split('/').some(part => !part || part === '.' || part === '..')) {
      throw new Error('Enter a file path relative to the project root.');
    }
    reference = { grading: 'source', expectedFile };
  }
  expected = reference?.grading === 'source' ? '' : reference ? reference.quote : input(expected, 'the expected answer', 240);
  const questionKey = keyOf(question);
  const match = db.prepare('SELECT id FROM questions WHERE questionKey = ?').get(questionKey);
  if (match && match.id !== id) throw new Error('This question is already in the project.');
  return { question, expected, questionKey, reference };
}

function insertQuestion(db, { question, expected, questionKey, reference }, intent) {
  // Every third find question stays out of the refactor prompt.
  const finds = reference?.grading === 'find'
    ? db.prepare("SELECT COUNT(*) AS n FROM questions WHERE json_extract(metadata, '$.grading') = 'find'").get().n
    : 0;
  db.prepare('INSERT INTO questions (id, question, questionKey, expected, metadata) VALUES (?, ?, ?, ?, ?)').run(
    randomUUID(), question, questionKey, expected,
    JSON.stringify({ ...intent, ...reference, ...(reference?.grading === 'find' && { heldOut: finds % 3 === 2 }),
      createdAt: new Date().toISOString() })
  );
}

export function addQuestion({ dir, root, ...values }) {
  if (root) checkFolder(dir, root);
  return store(dir, true, (db) => {
    // recurringId: the recurring intent that the question tests (the project screen).
    const recurring = typeof values.recurringId === 'string' && /^r\d{1,6}$/.test(values.recurringId) ? { recurringId: values.recurringId } : {};
    insertQuestion(db, checkQuestion(db, values), { ...intentOf(values), ...recurring });
    return state(db);
  });
}

// Add the kept questions of a generator trial (docs/questions/) as find questions. A gap question
// (inContext false), a question that failed its checks, and a question already in the project are skipped.
export function importQuestions({ dir, root, questions }) {
  if (root) checkFolder(dir, root);
  if (!Array.isArray(questions)) throw new Error('Choose a trial with questions.');
  return store(dir, true, (db) => {
    let added = 0;
    let skipped = 0;
    for (const q of questions) {
      if (!q || q.inContext === false || q.check?.kept === false || !q.quote) { skipped++; continue; }
      const values = { question: q.question, quote: q.quote, source: q.source, otherSources: q.otherSources,
        points: q.points, answer: q.answer, outdated: q.outdated, kind: q.kind };
      let checked;
      try { checked = checkQuestion(db, values); } catch { skipped++; continue; }
      insertQuestion(db, checked, { intentId: null, intentLabel: null });
      added++;
    }
    return { ...state(db), imported: { added, skipped } };
  });
}

function storedBatches(db, projectRoot, id = null) {
  if (!db || db.prepare('PRAGMA user_version').get().user_version < 5) return [];
  return id
    ? db.prepare('SELECT * FROM questionBatches WHERE projectRoot = ? AND id = ?').all(projectRoot, id)
    : db.prepare('SELECT * FROM questionBatches WHERE projectRoot = ? ORDER BY rowid DESC').all(projectRoot);
}

const generatedKey = question => keyOf(question.trim()).replace(/[?.!]+$/u, '');

function batchView(db, row, working, key = row.reportKey) {
  const saved = JSON.parse(row.data);
  const accepted = new Set(JSON.parse(row.accepted));
  const version = db.prepare('SELECT revision FROM versions WHERE id = ?').get(row.versionId);
  const stale = saved.method !== GENERATOR_METHOD || !key || row.reportKey !== key || working?.versionId !== row.versionId || version?.revision !== row.revision;
  const keys = new Set(db.prepare('SELECT question FROM questions').all().map(q => generatedKey(q.question)));
  const candidates = saved.candidates.map(q => {
    let status = 'available';
    if (!q.check.kept) status = 'rejected';
    else if (accepted.has(q.id)) status = 'saved';
    else if (stale) status = 'stale';
    else if (keys.has(generatedKey(q.question))) status = 'duplicate';
    return { ...q, status, selectable: status === 'available' };
  });
  return { ...saved, id: row.id, versionId: row.versionId, revision: row.revision, reportKey: row.reportKey || null, stale, candidates };
}

function workingFor(db, dir, root) {
  return compareWorking(db, readProjectMap({ dir, root }).contents).working;
}

export function generatedBatches({ dir, root, working, batchId }) {
  return store(dir, false, db => {
    const rows = storedBatches(db, realpathSync(root), batchId);
    if (!rows.length) return [];
    const current = working === undefined ? workingFor(db, dir, root) : working;
    const { report } = readReportSource({dir,root});
    const key = report ? generationKey(report) : null;
    return rows.map(row => batchView(db,row,current,key));
  });
}

function proposalOf(value, index, sources, corrections) {
  const text = field => typeof value[field] === 'string' ? value[field] : '';
  const list = field => Array.isArray(value[field]) ? value[field].filter(item => typeof item === 'string') : [];
  const candidate = {
    id: String(index + 1), question: text('question'), answer: text('answer'), quote: text('quote'),
    source: text('source'), evidence:value.evidence ?? [], points: list('points'), otherSources: list('otherSources').filter(file => sources.has(file)),
    inContext: value.inContext !== false, outdated: text('outdated'), kind: text('kind'), part: text('part'),
    work: text('work'), need: text('need'), searched: list('searched'), conflict: text('conflict'),
    check: { ...value.check, problems: [...value.check.problems] }
  };
  if (!candidate.check.kept) return candidate;
  try {
    input(candidate.question, 'a benchmark question', 1000);
    input(candidate.answer, 'the reference answer', 4000);
    referenceOf(candidate);
    if (!candidate.points.length || candidate.points.length !== value.points.length) throw new Error('The points must be text.');
    if (!candidate.inContext && (candidate.source || !corrections.some(c => normalized(c.said).includes(normalized(candidate.quote)))))
      throw new Error("A question about missing context must quote the owner's original correction and leave the source blank.");
  } catch (error) {
    candidate.check.kept = false;
    candidate.check.problems.push(error.message);
  }
  return candidate;
}

// The correction links of the generator (map-generator.mjs, correctionLinks): one for each correction, with its outcome,
// the final position of its question (question, from 0), and the session it came from. Missing in an older draft.
const correctionOf = link => ({ n: Number.isInteger(link.n) ? link.n : null, said: String(link.said ?? ''),
  meaning: String(link.meaning ?? ''), outcome: String(link.outcome ?? ''), sessionId: link.sessionId ?? null,
  message: Number.isInteger(link.message) ? link.message : null, at: link.at ?? null });
function linksOf(result) {
  const links = Array.isArray(result.correctionLinks) ? result.correctionLinks.filter(link => link && typeof link === 'object') : null;
  const groups = Array.isArray(result.groups) ? result.groups : result.input?.sessions?.groups;
  return {
    links,
    groups: Array.isArray(groups) ? groups.filter(g => typeof g?.work === 'string').map(g => ({ work: g.work, times: Number.isFinite(g.times) ? g.times : null })) : null
  };
}

export function recordGeneratedBatch({ dir, root, versionId, revision, reportKey, model, snapshot, result }) {
  checkFolder(dir, root);
  const sources = new Set(snapshot.files.map(file => file.path));
  const { links, groups } = linksOf(result);
  const candidates = result.questions.map((q, index) => {
    const candidate = proposalOf(q, index, sources, result.input.sessions.corrections);
    if (q.addedBy === 'repair') candidate.addedBy = 'repair';
    if (links) candidate.corrections = links.filter(link => link.question === index && ['question', 'covered'].includes(link.outcome)).map(correctionOf);
    return candidate;
  });
  const prices = result.runs.map(run => run.costUsd);
  const data = {
    method:GENERATOR_METHOD, createdAt: new Date().toISOString(), model, resolvedModel: result.resolvedModel,
    costUsd: prices.every(Number.isFinite) ? prices.reduce((sum, cost) => sum + cost, 0) : null,
    passes: result.runs.length, setProblems: result.setProblems, candidates,
    ...(links && { corrections: links.map(link => ({ ...correctionOf(link), question: Number.isInteger(link.question) ? link.question : null })) }),
    ...(groups && { groups })
  };
  const projectRoot = realpathSync(root);
  const batchId = store(dir, true, db => {
    const id = randomUUID();
    db.prepare(`INSERT INTO questionBatches (id, projectRoot, versionId, revision, reportKey, data) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (projectRoot, versionId, revision, reportKey) DO NOTHING`).run(id, projectRoot, versionId, revision, reportKey, JSON.stringify(data));
    return db.prepare('SELECT id FROM questionBatches WHERE projectRoot = ? AND versionId = ? AND revision = ? AND reportKey = ?')
      .get(projectRoot, versionId, revision, reportKey).id;
  });
  return generatedBatches({ dir, root, batchId })[0];
}

export function saveGeneratedQuestions({ dir, root, batchId, versionId, revision, candidates }) {
  if (!batchId || !versionId || !revision || !candidates?.length)
    throw new Error('Choose a batch, its version and revision, and at least one candidate.');
  if (new Set(candidates).size !== candidates.length) throw new Error('Each candidate can be selected once.');
  return store(dir, true, db => {
    const [row] = storedBatches(db, realpathSync(root), batchId);
    if (!row) throw new Error('Choose a generated batch from this project.');
    const working = workingFor(db, dir, root);
    const before = batchView(db, row, working);
    if (before.stale || versionId !== row.versionId || revision !== row.revision)
      throw new Error('This generated batch is for a different version or revision.');
    const {report} = readReportSource({dir,root});
    if (!report || generationKey(report) !== row.reportKey || before.method !== GENERATOR_METHOD)
      throw new Error('The project report changed. Suggest tests again.');
    checkFolder(dir, root);
    const byId = new Map(before.candidates.map(q => [q.id, q]));
    const selected = candidates.map(id => byId.get(id));
    if (selected.some(q => !q?.check.kept)) throw new Error('Choose only candidates that passed the generator checks.');
    const accepted = new Set(JSON.parse(row.accepted));
    const keys = new Set(db.prepare('SELECT question FROM questions').all().map(q => generatedKey(q.question)));
    let added = 0;
    for (const q of selected) {
      const key = generatedKey(q.question);
      if (accepted.has(q.id) || keys.has(key)) continue;
      const checked = checkQuestion(db, q);
      Object.assign(checked.reference, { inContext: q.inContext, searched: q.searched, conflict: q.conflict,
        part: q.part, work: q.work, need: q.need, evidence:q.evidence,
        origin: { batchId, candidateId: q.id, addedBy: q.addedBy ?? 'generator' },
        workTimes: before.groups?.find(g => g.work === q.work)?.times ?? null,
        ...(Array.isArray(q.corrections) && { corrections: q.corrections }) });
      insertQuestion(db, checked, { intentId: null, intentLabel: null });
      accepted.add(q.id);
      keys.add(key);
      added++;
    }
    row.accepted = JSON.stringify([...accepted]);
    db.prepare('UPDATE questionBatches SET accepted = ? WHERE id = ?').run(row.accepted, batchId);
    return { batch: batchView(db, row, working), imported: { added, skipped: selected.length - added } };
  });
}

export function updateQuestion({ dir, questionId, ...values }) {
  return store(dir, true, (db) => {
    const old = db.prepare('SELECT question, expected,metadata FROM questions WHERE id = ?').get(questionId);
    if (!old) throw new Error('Choose a saved benchmark question.');
    const { question, expected, questionKey, reference } = checkQuestion(db, values, questionId);
    const metadata = JSON.parse(old.metadata || '{}');
    const wasSource = metadata.grading === 'source';
    const isSource = reference?.grading === 'source';
    if (isSource && metadata.grading && !wasSource) throw new Error('Only manual phrase questions can switch to grading by file.');
    const changed = question !== old.question || expected !== old.expected || (isSource && reference.expectedFile !== metadata.expectedFile);
    if (changed) {
      db.prepare('UPDATE questions SET question = ?, questionKey = ?, expected = ? WHERE id = ?').run(
        question,
        questionKey,
        expected,
        questionId
      );
      if (!isSource) db.prepare('DELETE FROM results WHERE questionId = ?').run(questionId);
      delete metadata.source;
    }
    if (wasSource && !isSource) {
      delete metadata.grading;
      delete metadata.expectedFile;
    }
    if (isSource && !wasSource && !metadata.grading && question === old.question) {
      const revision = questionRevision({ question, ...reference });
      const rows = db.prepare('SELECT r.versionId, r.data, v.revision FROM results r JOIN versions v ON v.id = r.versionId WHERE r.questionId = ?')
        .all(questionId);
      const save = db.prepare('UPDATE results SET data = ? WHERE versionId = ? AND questionId = ?');
      for (const row of rows) {
        const result = JSON.parse(row.data);
        if (result.revision !== row.revision || (result.questionRevision && result.questionRevision !== questionRevision(old))) continue;
        const grade = sourceBaseline(snapshotFrom(db, row.versionId), result, reference.expectedFile);
        if (grade) save.run(JSON.stringify({ ...result, sourceBaseline: { ...grade, questionRevision: revision } }), row.versionId, questionId);
      }
    }
    if (reference) Object.assign(metadata, reference);
    if (Object.hasOwn(values, 'intentId') || Object.hasOwn(values, 'intentLabel'))
      Object.assign(metadata, intentOf(values));
    db.prepare('UPDATE questions SET metadata = ? WHERE id = ?').run(JSON.stringify(metadata), questionId);
    return state(db);
  });
}

function snapshotFrom(db, versionId) {
  const row = db?.prepare('SELECT snapshot, revision FROM versions WHERE id = ?').get(versionId);
  if (!row) throw new Error('Choose an existing map version.');
  if (digest(row.snapshot) !== row.revision)
    throw new Error('The saved map could not be verified. Update this version from the project.');
  return { ...JSON.parse(row.snapshot), revision: row.revision };
}

export function readSnapshot({ dir, versionId }) {
  return store(dir, false, (db) => snapshotFrom(db, versionId));
}

function storeReportEvidence(db, source, origin) {
  const evidence = freezeReportEvidence(source.report);
  if (!evidence) return { evidenceId: null, origin: 'unavailable' };
  return storeFrozenEvidence(db, evidence, origin);
}

function storeFrozenEvidence(db, evidence, origin) {
  const contents = JSON.stringify(evidence);
  const evidenceId = digest(contents);
  if (!db.prepare('SELECT 1 FROM reportEvidence WHERE id=?').get(evidenceId))
    db.prepare('INSERT INTO reportEvidence(id,contents) VALUES(?,?)').run(evidenceId, gzipSync(contents));
  return { evidenceId, origin };
}

function reportAttachment(db, versionId) {
  return db.prepare('SELECT evidenceId, origin, reportKey FROM versionReports WHERE versionId=?').get(versionId);
}

function attachReport(db, versionId, revision, basis, { evidenceId, origin }) {
  // A recapture with identical files can still change the sessions or the score.
  const reportKey = digest(JSON.stringify([revision, basis, evidenceId, origin]));
  const previous = reportAttachment(db, versionId);
  if (previous?.reportKey !== reportKey) {
    db.prepare(`INSERT INTO versionReports(versionId,evidenceId,origin,reportKey) VALUES(?,?,?,?)
      ON CONFLICT(versionId) DO UPDATE SET evidenceId=excluded.evidenceId, origin=excluded.origin, reportKey=excluded.reportKey`)
      .run(versionId, evidenceId, origin, reportKey);
    if (previous?.evidenceId && previous.evidenceId !== evidenceId)
      db.prepare('DELETE FROM reportEvidence WHERE id=? AND NOT EXISTS (SELECT 1 FROM versionReports WHERE evidenceId=?)')
        .run(previous.evidenceId, previous.evidenceId);
  }
  return { evidenceId, origin, reportKey };
}

function matchesScoredReport(db, { root, versionId }, snapshot, basis, source) {
  if (basis.evidenceAt !== source.evidenceAt) return false;
  // A child inherits the parent's scoring evidence even if it moved the file
  // that verified a fact. Check the exact recorded ancestor in that case.
  const ancestor = db.prepare(`SELECT p.id FROM versions c JOIN versions p
    ON p.id=json_extract(c.metadata,'$.parentId') AND p.revision=json_extract(c.metadata,'$.parentRevision')
    WHERE c.id=? AND json_extract(p.basis,'$.scope')=? AND json_extract(p.basis,'$.evidenceAt')=?`);
  const seen = new Set();
  while (!seen.has(versionId)) {
    if (freezeEvidence({ root, snapshot, source }).scope === basis.scope) return true;
    seen.add(versionId);
    const parent = ancestor.get(versionId, basis.scope, basis.evidenceAt);
    if (!parent) return false;
    versionId = parent.id;
    snapshot = snapshotFrom(db, versionId);
  }
  return false;
}

// Older versions have scored inputs and saved files. Only recover the detailed
// sessions when the project's report still matches the evidence used to score
// that version. Pin the outcome so a later refresh cannot rewrite its history.
function ensureReport(db, { dir, root, versionId }, snapshot) {
  const attached = reportAttachment(db, versionId);
  if (attached) return attached;
  snapshot ??= snapshotFrom(db, versionId);
  const row = db.prepare('SELECT basis FROM versions WHERE id=?').get(versionId);
  let basis = JSON.parse(row.basis);
  if (basis?.evidenceAt) {
    const compatible = db.prepare(`SELECT r.evidenceId FROM versionReports r JOIN versions v ON v.id=r.versionId
      WHERE r.evidenceId IS NOT NULL AND json_extract(v.basis,'$.evidenceAt')=?
      AND json_extract(v.basis,'$.scope')=? LIMIT 1`).get(basis.evidenceAt, basis.scope);
    if (compatible) return attachReport(db, versionId, snapshot.revision, basis, { ...compatible, origin: 'recovered' });
  }
  root ||= basis?.root || JSON.parse(readFileSync(path.join(dir, 'settings.json'), 'utf8')).root;
  let source;
  try {
    source = readReportSource({ dir, root });
  } catch {
    source = { report: null, evidenceAt: null };
  }
  const hadBasis = Boolean(basis);
  basis ??= evidenceFor(db, { dir, root, versionId }, snapshot, source);
  let attachment = { evidenceId: null, origin: 'unavailable' };
  if (source.report && (!hadBasis || matchesScoredReport(db, { root, versionId }, snapshot, basis, source)))
    attachment = storeReportEvidence(db, source, 'recovered');
  return attachReport(db, versionId, snapshot.revision, basis, attachment);
}

export function readVersionReportKey({ dir, versionId }) {
  return store(dir, false, db => {
    if (!db) return null;
    if (db.prepare('PRAGMA user_version').get().user_version < 4)
      return db.prepare('SELECT revision,NULL AS key FROM versions WHERE id=?').get(versionId) || null;
    return db.prepare('SELECT revision,reportKey AS key FROM versions LEFT JOIN versionReports ON id=versionId WHERE id=?')
      .get(versionId) || null;
  });
}

export function readVersionScore({ dir, versionId, revision }) {
  return store(dir, false, db => {
    if (!db || db.prepare('PRAGMA user_version').get().user_version < 2) return null;
    const row = db.prepare('SELECT revision, basis, metadata FROM versions WHERE id=?').get(versionId);
    if (!row?.basis || row.revision !== revision) return null;
    const saved = JSON.parse(row.metadata || '{}');
    const basis = JSON.parse(row.basis);
    if (publicVersion({ metadata: row.metadata, sessionTotal: basis.total }).shown === 'no-sessions') return null;
    const { scorecard } = evaluateVersion(snapshotFrom(db, versionId), basis);
    let proof;
    if (db.prepare('PRAGMA user_version').get().user_version >= 4) {
      const attachment = reportAttachment(db, versionId);
      if (attachment?.evidenceId) {
        const content = db.prepare('SELECT contents FROM reportEvidence WHERE id=?').get(attachment.evidenceId)?.contents;
        const decoded = content && gunzipSync(content);
        if (decoded && digest(decoded) === attachment.evidenceId) proof = JSON.parse(decoded.toString('utf8')).proof;
      }
    }
    return scoreEvidence({ ...scorecard,
      shown: saved.shown === 'score' && basis.proven ? 'score' : scorecard.shown,
      proof });
  });
}

export function readVersionReport({ dir, root, versionId, revision }) {
  function read(db, allowMigration) {
    const saved = db?.prepare('SELECT revision FROM versions WHERE id=?').get(versionId);
    if (!saved) throw new Error('Choose an existing map version.');
    if (revision != null && saved.revision !== revision)
      throw new Error('This version has changed. Open its latest report.');
    if (!allowMigration && (db.prepare('PRAGMA user_version').get().user_version < 4 || !reportAttachment(db, versionId))) return null;

    const snapshot = snapshotFrom(db, versionId);
    let attachment = ensureReport(db, { dir, root, versionId }, snapshot);
    const { basis, ...version } = db.prepare('SELECT ' + versionColumns + ', metadata, basis FROM versions WHERE id=?').get(versionId);
    let evidence = null;
    if (attachment.evidenceId) {
      const row = db.prepare('SELECT contents FROM reportEvidence WHERE id=?').get(attachment.evidenceId);
      const contents = row && gunzipSync(row.contents);
      if (!contents || digest(contents) !== attachment.evidenceId) throw new Error('The saved report evidence could not be verified.');
      evidence = JSON.parse(contents.toString('utf8'));
      if (evidence.explorationVersion === 1) {
        if (!allowMigration) return null;
        for (const session of evidence.sessions.list) {
          const searchEvents = explorationEvents(session).filter(event => event.kind === 'search');
          session.events = [...session.events.filter(event => event.kind !== 'search'), ...searchEvents].sort((a, b) => a.i - b.i);
        }
        evidence.explorationVersion = 2;
        attachment = attachReport(db, versionId, snapshot.revision, JSON.parse(basis), storeFrozenEvidence(db, evidence, attachment.origin));
      } else if (!evidence.explorationVersion) {
        if (!allowMigration) return null;
        const scored = JSON.parse(basis);
        let source;
        try { source = readReportSource({ dir, root: root || scored.root }); } catch { /* The original report is unavailable. */ }
        if (source?.report && scored.evidenceAt && source.evidenceAt === scored.evidenceAt) {
          const candidate = freezeReportEvidence(source.report);
          // Compare every field the original serializer kept, including event indexes.
          const legacy = structuredClone(candidate);
          delete legacy.explorationVersion;
          for (const session of legacy.sessions.list) {
            delete session.explorationCoverage;
            session.events = session.events.filter(e => e.kind !== 'search');
            for (const event of session.events) delete event.message;
          }
          if (digest(JSON.stringify(legacy)) === attachment.evidenceId) evidence = candidate;
        }
        evidence.explorationVersion = 2;
        attachment = attachReport(db, versionId, snapshot.revision, scored, storeFrozenEvidence(db, evidence, attachment.origin));
      }
    }
    return {
      version: publicVersion({ ...version, sessionTotal: JSON.parse(basis).total, reportKey: attachment.reportKey }), snapshot, basis: JSON.parse(basis),
      evidence, evidenceOrigin: attachment.origin, cacheKey: attachment.reportKey
    };
  }
  return store(dir, false, db => read(db, false)) || store(dir, true, db => read(db, true));
}

function intentOf({ intentId, intentLabel }) {
  if (intentId == null && intentLabel == null) return { intentId: null, intentLabel: null };
  return { intentId: input(intentId, 'an intent', 160), intentLabel: input(intentLabel, 'an intent name', 500) };
}

export function addQuestions({ dir, root, versionId, revision, questions }) {
  if (root) checkFolder(dir, root);
  if (!Array.isArray(questions)) throw new Error('Choose the drafted questions to save.');
  return store(dir, true, (db) => {
    const snapshot = snapshotFrom(db, versionId);
    if (revision !== snapshot.revision) throw new Error('The version changed. Generate the questions again.');
    const docs = new Map(snapshot.files.map((f) => [f.path, normalized(f.text)]));
    const wording = (text) =>
      keyOf(text)
        .replace(/[?.!]+$/u, '')
        .trim();
    const fact = (q) => JSON.stringify([q.intentId, q.source, normalized(q.expected)]);
    const existing = state(db).questions;
    const known = new Set(existing.map((q) => wording(q.question)));
    const covered = new Set(existing.filter((q) => q.intentId && q.source).map(fact));
    const add = db.prepare('INSERT INTO questions(id,question,questionKey,expected,metadata) VALUES(?,?,?,?,?)');
    let addedCount = 0;
    for (const q of questions) {
      const question = input(q?.question, 'a benchmark question', 1000),
        questionKey = keyOf(question);
      if (known.has(wording(question))) continue;
      const expected = input(q?.expected, 'the expected answer', 240);
      if (covered.has(fact(q))) continue;
      if (!docs.has(q.source) || !hasPhrase(docs.get(q.source), normalized(expected)))
        throw new Error('The expected answer must appear in the saved source document.');
      add.run(randomUUID(), question, questionKey, expected,
        JSON.stringify({ ...intentOf(q), source: q.source, createdAt: new Date().toISOString() }));
      known.add(wording(question));
      covered.add(fact(q));
      addedCount++;
    }
    return { ...state(db), addedCount };
  });
}

// Remove a question of the old versions page (ui/server.mjs): it is retired, as Remove a test in the Tests view, so its
// results, its history and its work stay, and the number of every test stays. It leaves the list and the counts.
export function removeQuestion({ dir, questionId }) {
  return retireQuestion({ dir, questionId });
}

function evidenceFor(db, { dir, root, versionId }, snapshot, source) {
  const row = db.prepare('SELECT metadata,basis FROM versions WHERE id = ?').get(versionId);
  if (row.basis) return JSON.parse(row.basis);
  // Initialize legacy maps from their own saved documents the first time
  // someone reviews them or chooses one as the basis for a comparison.
  root ||= JSON.parse(readFileSync(path.join(dir, 'settings.json'), 'utf8')).root;
  const basis = freezeEvidence({ dir, root, snapshot, source });
  db.prepare('UPDATE versions SET basis=?, metadata=? WHERE id=?').run(
    JSON.stringify(basis),
    JSON.stringify({ ...JSON.parse(row.metadata || '{}'), ...publicScore(evaluateVersion(snapshot, basis)) }),
    versionId
  );
  return basis;
}

function review(db, { dir, root, versionId, includeProposals }) {
  const snapshot = snapshotFrom(db, versionId);
  const basis = evidenceFor(db, { dir, root, versionId }, snapshot);
  const evaluated = evaluateVersion(snapshot, basis);
  const current = state(db);
  const version = current.versions.find(v => v.id === versionId);
  const score = version.shown === 'no-sessions' ? { ...untestedVersionScore(), scoreScope: basis.scope } : publicScore(evaluated);
  const findings = versionFindings({
    snapshot,
    basis,
    evaluated,
    questions: current.questions,
    results: current.results.filter((r) => r.versionId === versionId && r.revision === snapshot.revision),
    includeProposals
  });
  return { snapshot, basis, report: { versionId, revision: snapshot.revision, ...score, ...findings } };
}

export function inspectVersion(options) {
  return store(options.dir, true, (db) => review(db, options).report);
}

function scanForRefactor(options) {
  const { contents, navigation } = readProjectMap(options);
  contents.navigation = savedNavigation(contents, navigation);
  const text = JSON.stringify(contents);
  return { contents, text, workingRevision: digest(text), filesHash: digest(JSON.stringify(contents.files)) };
}

export function changedFiles(parent, current) {
  const before = new Map(parent.files.map((file) => [file.path, file.text]));
  const after = new Map(current.files.map((file) => [file.path, file.text]));
  const paths = [...new Set([...before.keys(), ...after.keys()])].sort();
  return paths.filter((path) => before.get(path) !== after.get(path)).map((path) => ({
    path,
    kind: !before.has(path) ? 'added' : !after.has(path) ? 'removed' : 'edited',
    before: before.get(path) ?? null,
    after: after.get(path) ?? null
  }));
}

function requireRefactor(db, refactorId) {
  const row = db.prepare('SELECT * FROM refactor WHERE slot = 1').get();
  if (!row || row.id !== refactorId) throw new Error('This refactor is no longer open. Refresh the versions.');
  return row;
}

function refactorComparison(db, draft, working) {
  const parent = snapshotFrom(db, draft.versionId);
  if (parent.revision !== draft.revision)
    throw new Error('The starting version has changed. Cancel this refactor and start again from the saved version.');
  const existingPaths = new Set(JSON.parse(draft.existingPaths));
  const changes = changedFiles(parent, working.contents).map((change) => ({
    ...change,
    presentAtStart: existingPaths.has(change.path)
  }));
  return {
    refactor: pendingRefactor(db),
    changes,
    workingRevision: working.workingRevision,
    canSave: changes.length > 0 && working.filesHash !== draft.startingFilesHash
  };
}

export function startRefactor({ dir, root, versionId, revision, acceptRevision }) {
  const working = scanForRefactor({ dir, root });
  return store(dir, true, (db) => {
    const pending = pendingRefactor(db);
    if (pending) {
      if (pending.versionId !== versionId || pending.revision !== revision)
        throw new Error('A refactor is already open for this project. Save or cancel it before starting another.');
      return refactorComparison(db, requireRefactor(db, pending.id), working);
    }
    const parent = snapshotFrom(db, versionId);
    if (parent.revision !== revision) throw new Error('The starting version has changed. Refresh the versions and try again.');
    const changes = changedFiles(parent, working.contents);
    if (changes.length && acceptRevision !== working.workingRevision)
      return { refactor: null, changes, workingRevision: working.workingRevision, canSave: false };

    ensureReport(db, { dir, root, versionId }, parent);
    db.prepare(`INSERT INTO refactor(slot,id,versionId,revision,startedAt,startingFilesHash,existingPaths)
      VALUES(1,?,?,?,?,?,?)`).run(
      randomUUID(), versionId, revision, new Date().toISOString(), working.filesHash,
      JSON.stringify(changes.map((change) => change.path))
    );
    return { refactor: pendingRefactor(db), changes, workingRevision: working.workingRevision, canSave: false };
  });
}

export function reviewRefactor({ dir, root, refactorId }) {
  const working = scanForRefactor({ dir, root });
  return store(dir, true, (db) => {
    const draft = requireRefactor(db, refactorId);
    const result = refactorComparison(db, draft, working);
    db.prepare('UPDATE refactor SET reviewedRevision = ? WHERE id = ?').run(
      result.canSave ? result.workingRevision : null, refactorId
    );
    return result;
  });
}

export function saveRefactor({ dir, root, refactorId, workingRevision, name }) {
  name = input(name, 'a version name', 80);
  const working = scanForRefactor({ dir, root });
  return store(dir, true, (db) => {
    // A lost HTTP response can be retried without creating a second version.
    const saved = db.prepare(`SELECT id FROM versions WHERE revision = ? AND name = ?
      AND json_extract(metadata, '$.refactorId') = ?`).get(workingRevision ?? null, name, refactorId ?? null);
    if (saved) return { ...state(db), createdVersionId: saved.id };
    const draft = requireRefactor(db, refactorId);
    const result = refactorComparison(db, draft, working);
    if (!workingRevision || draft.reviewedRevision !== workingRevision || working.workingRevision !== workingRevision)
      throw new Error('Review the current file changes before saving this version.');
    if (!result.canSave) throw new Error('Make a change to the project context, then review the files again.');
    const attachment = ensureReport(db, { dir, root, versionId: draft.versionId });
    const { basis } = db.prepare('SELECT basis FROM versions WHERE id = ?').get(draft.versionId);
    const evidence = JSON.parse(basis);
    const id = insertVersion(db, name, {
      snapshot: working.text,
      revision: workingRevision,
      fileCount: working.contents.files.length,
      basis: evidence,
      attachment,
      metadata: {
        ...untestedVersionScore(),
        scoreScope: evidence.scope,
        source: 'refactor',
        refactorId,
        parentId: draft.versionId,
        parentRevision: draft.revision,
        changedFiles: result.changes.map(({ path, kind, presentAtStart }) => ({ path, kind, presentAtStart }))
      }
    });
    db.prepare('DELETE FROM refactor WHERE id = ?').run(refactorId);
    return { ...state(db), createdVersionId: id };
  });
}

export function cancelRefactor({ dir, refactorId }) {
  return store(dir, true, (db) => {
    requireRefactor(db, refactorId);
    db.prepare('DELETE FROM refactor WHERE id = ?').run(refactorId);
    return state(db);
  });
}

export function createChildVersion({ dir, root, versionId, revision, name, proposalIds }) {
  name = input(name, 'a version name', 80);
  if (!Array.isArray(proposalIds) || !proposalIds.length || new Set(proposalIds).size !== proposalIds.length)
    throw new Error('Choose one or more different proposals.');
  return store(dir, true, (db) => {
    const { snapshot, basis, report } = review(db, { dir, root, versionId, includeProposals: true });
    if (snapshot.revision !== revision) throw new Error('The parent version changed. Review its proposals again.');
    const selected = proposalIds.map((id) => report.proposals.find((p) => p.id === id));
    if (selected.some((p) => !p)) throw new Error('A proposal changed. Open the proposals again.');
    const files = new Map(snapshot.files.map((f) => [f.path, { ...f }]));
    const entries = [...snapshot.entries];
    for (const proposal of selected) {
      let file = files.get(proposal.file);
      if (!file) {
        file = { path: proposal.file, text: '' };
        files.set(file.path, file);
        entries.push(file.path);
      }
      file.text += (file.text && !file.text.endsWith('\n') ? '\n' : '') + proposal.after + '\n';
    }
    const contents = { files: [...files.values()], entries, links: [], ...(snapshot.navigation && { navigation: snapshot.navigation }) };
    const assessed = evaluateVersion(contents, basis);
    contents.links = assessed.links;
    if (selected.some((p) => !assessed.links.some((l) => l.from === p.file && l.to === p.target && l.via === 'link'))) {
      throw new Error('A proposed link could not be verified in the saved map. Choose another edit.');
    }
    const text = JSON.stringify(contents);
    const id = insertVersion(db, name, {
      snapshot: text,
      revision: digest(text),
      fileCount: files.size,
      basis,
      attachment: ensureReport(db, { dir, root, versionId }, snapshot),
      metadata: {
        ...untestedVersionScore(),
        scoreScope: basis.scope,
        parentId: versionId,
        parentRevision: revision,
        appliedCount: selected.length,
        appliedFixes: selected.map(({ id, title, file, before, after }) => ({ id, title, file, before, after }))
      }
    });
    return { ...state(db), createdVersionId: id };
  });
}

function appendEvent(db, questionId, kind, data) {
  const id = randomUUID();
  const at = new Date().toISOString();
  db.prepare("INSERT INTO testWork (id,questionId,kind,at,status,data) VALUES (?,?,?,?,'saved',?)")
    .run(id, questionId, kind, at, JSON.stringify(data));
  return { ...data, id, at };
}

function latestInformation(db, questionId, versionId, logId) {
  const { row, metadata } = questionRow(db, questionId);
  const test = publicQuestion({ ...row, metadata: JSON.stringify(metadata) });
  const latest = db.prepare(`SELECT l.id,l.data FROM resultLog l JOIN versions v ON v.id=l.versionId
    WHERE l.questionId=? AND l.versionId=? AND l.questionRevision=? AND json_extract(l.data,'$.revision')=v.revision
    AND json_extract(l.data,'$.method')=? ORDER BY l.id DESC LIMIT 1`).get(questionId,versionId,test.revision,INFORMATION_METHOD);
  if (metadata.retired || !latest || latest.id !== Number(logId)) throw new Error('This result changed. Reload the test.');
  return { test, result: JSON.parse(latest.data), logId: latest.id };
}

// A chosen file that does not support the expected point belongs in the expectation editor.
export function chosenExpectation(result, pick) {
  const conflict = result.flags?.conflicts?.[0];
  if (!conflict || !pick || pick === 'owner') return null;
  if (pick === 'context') return conflict.opposing;
  const chosen = pick === 'first-file' ? conflict.other : conflict.opposing;
  const agrees = result.marks?.[conflict.point]?.support.some(p =>
    p.path === chosen?.path && p.from <= chosen.to && p.to >= chosen.from);
  return agrees ? null : chosen;
}

export function evidenceSources(result) {
  const marks = result.marks ?? [];
  const support = marks.flatMap(m => m.support);
  const paths = [...new Set(support.map(s => s.path))];
  const complete = paths.filter(path => marks.every(m => m.support.some(s => s.path === path)));
  return { support, complete };
}

function sourceEvents(db, questionId, rev) {
  return db.prepare("SELECT * FROM testWork WHERE questionId=? AND kind='source' AND json_extract(data,'$.rev')=? ORDER BY rowid DESC")
    .all(questionId,rev).map(workView);
}

export function effectiveSource(events, snapshot) {
  const undone = new Set(events.map(e => e.undoOf).filter(Boolean));
  const event = events.find(e => !e.undoOf && !undone.has(e.id));
  if (!event) return null;
  const text = snapshot.files.find(f => f.path === event.after.path)?.text;
  if (!text) return null;
  const line = text.split(/\r?\n/).findIndex((_,i,lines) => normalized(lines.slice(i,i+event.after.quote.split(/\r?\n/).length).join('\n')).includes(normalized(event.after.quote)));
  return line < 0 ? null : { ...event, path:event.after.path, quote:event.after.quote, line:line+1 };
}

export function informationQuestion({ dir, question, snapshot }) {
  const events = readTestWork({dir,questionId:question.id,kind:'source'}).filter(e => e.rev === (question.expectedRev ?? 1));
  const source = effectiveSource(events,snapshot);
  return source ? {...question,source:source.path,quote:source.quote,line:source.line,inContext:true} : question;
}

function sourceTarget(result, snapshot, file) {
  const { complete, support } = evidenceSources(result);
  const chosen = file || complete[0] || support.find(s => s.seen)?.path;
  const passage = support.find(s => s.path === chosen && s.seen) ?? support.find(s => s.path === chosen);
  const text = snapshot.files.find(f => f.path === chosen)?.text;
  if (!text || !passage || !factualQuote(text,passage.quote)) return null;
  return {path:chosen,quote:passage.quote,line:passage.from};
}

function storeSource(db, {questionId,versionId,logId,rev,file,undoOf,previous,automatic=false}) {
  const {test,result} = latestInformation(db,questionId,versionId,logId);
  if (Number(rev) !== (test.expectedRev ?? 1) || result.grade !== 'pass') throw new Error('Reload the passing result first.');
  const events = sourceEvents(db,questionId,Number(rev));
  const last = events[0];
  const snapshot = snapshotFrom(db,versionId);
  const active = effectiveSource(events,snapshot);
  const base = {versionId,revision:snapshot.revision,questionRevision:test.revision,rev:Number(rev),logId:Number(logId)};
  if (undoOf) {
    if (last?.undoOf === undoOf && last.logId === Number(logId)) return last;
    if (active?.id !== undoOf) throw new Error('The source changed. Reload the test.');
    return appendEvent(db,questionId,'source',{...base,undoOf,before:active.after,after:active.before,origin:'owner'});
  }
  const after = sourceTarget(result,snapshot,file);
  if (!after || result.reasonCode !== 'update-source') throw new Error('This result has no source to update.');
  if (active?.after.path === after.path && active.after.quote === after.quote) return active;
  if (previous !== (last?.id ?? null)) throw new Error('The source changed. Reload the test.');
  return appendEvent(db,questionId,'source',{...base,origin:automatic ? 'automatic':'owner',
    before:active?.after ?? {path:test.source,quote:test.quote,line:result.reference.line},after});
}

export const setTestSource = ({dir,...values}) => store(dir,true,db => storeSource(db,values));

function automaticSource(db,dir,root,result,logId,rev) {
  if (!root || result.reasonCode !== 'update-source' || sourceEvents(db,result.questionId,rev).length) return;
  const snapshot = snapshotFrom(db,result.versionId);
  const row = db.prepare('SELECT metadata FROM versions WHERE id=?').get(result.versionId);
  if (JSON.parse(row.metadata || '{}').draft) return;
  const {complete,support} = evidenceSources(result);
  if (complete.length !== 1 || support.some(s => s.path !== complete[0]) || result.flags.conflicts.length) return;
  const ref = result.reference;
  const lines = snapshot.files.find(f => f.path === ref.source)?.text.split(/\r?\n/) ?? [];
  const line = lines.find(l => ref.quote && normalized(l).includes(normalized(ref.quote)));
  const match = /^\s*[-*+]\s+\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)(?:\s*[:.-]\s*[^\[\]]*)?\s*$/.exec(line ?? '');
  if (!match || path.posix.join(path.posix.dirname(ref.source),match[1]) !== complete[0]) return;
  const working = workingFor(db,dir,root);
  if (working?.versionId !== result.versionId || working.filesChanged) return;
  storeSource(db,{...result,rev,logId,previous:null,automatic:true});
}

export function informationChoice({dir,questionId,versionId,logId,pick}) {
  return store(dir,true,db => {
    const {test,result} = latestInformation(db,questionId,versionId,logId);
    if (pick === 'both' && result.reasonCode === 'duplicate') {
      const {metadata} = questionRow(db,questionId);
      metadata.accepted = [...new Set([...(metadata.accepted ?? []), ...evidenceSources(result).complete.filter(p => p !== result.reference.source)])];
      saveMetadata(db,questionId,metadata);
    } else {
      const conflict = result.flags?.conflicts?.[0];
      const choices = conflict?.other ? ['first-file','second-file'] : ['owner','context'];
      if (result.grade !== 'decision' || !choices.includes(pick)) throw new Error('Choose a side of the current conflict.');
    }
    return appendEvent(db,questionId,'decision',{versionId,revision:result.revision,rev:test.expectedRev ?? 1,
      questionRevision:test.revision,logId:Number(logId),pick,passages:result.flags?.conflicts ?? []});
  });
}

export function recordResult({ dir, root, result, revision, questionRevision: testedQuestionRevision }) {
  return store(dir, true, (db) => {
    const { versionId, questionId } = result;
    const saved = db.prepare('SELECT revision FROM versions WHERE id = ?').get(versionId);
    if (!saved || saved.revision !== revision)
      throw new Error('The version changed while the benchmark ran. Run it again.');
    const question = db.prepare('SELECT question, expected, metadata FROM questions WHERE id = ?').get(questionId);
    if (!question) throw new Error('Choose a saved benchmark question.');
    const active = publicQuestion(question);
    if (active.retired) throw new Error('This test was removed. Put it back first.');
    if (testedQuestionRevision && active.revision !== testedQuestionRevision) {
      throw new Error('The question changed while the benchmark ran. Run it again.');
    }
    const prior = db.prepare('SELECT data FROM results WHERE versionId = ? AND questionId = ?').get(versionId, questionId);
    // Only the newest result stays in results; resultLog keeps every result.
    const previous = prior && JSON.parse(prior.data);
    const originalResult = previous?.originalResult ?? (active.grading === 'source' &&
      previous && previous.questionRevision !== testedQuestionRevision ? previous : null);
    const data = JSON.stringify({ ...result, revision, questionRevision: testedQuestionRevision, ...(originalResult && { originalResult }) });
    db.prepare(
      `INSERT INTO results (versionId, questionId, data) VALUES (?, ?, ?)
      ON CONFLICT(versionId, questionId) DO UPDATE SET data = excluded.data`
    ).run(versionId, questionId, data);
    const inserted = db.prepare('INSERT INTO resultLog (versionId, questionId, questionRevision, measuredAt, data) VALUES (?, ?, ?, ?, ?)')
      .run(versionId, questionId, testedQuestionRevision ?? null, result.measuredAt ?? null, data);
    if (result.method === INFORMATION_METHOD) automaticSource(db,dir,root,result,Number(inserted.lastInsertRowid),active.expectedRev ?? 1);
    return state(db);
  });
}

// ---------- the history, the decisions and the work of a test (version 7) ----------

function questionRow(db, questionId) {
  const row = typeof questionId === 'string' && db.prepare('SELECT id, question, expected, metadata FROM questions WHERE id = ?').get(questionId);
  if (!row) throw new Error('Choose a saved test.');
  return { row, metadata: JSON.parse(row.metadata || '{}') };
}
const saveMetadata = (db, questionId, metadata) =>
  db.prepare('UPDATE questions SET metadata = ? WHERE id = ?').run(JSON.stringify(metadata), questionId);

// The expected answer of a test, as a change row keeps it. grading, expectedFile and expected let an undo give back an
// old test (a phrase or a file test) exactly as it was.
const EXPECTED_FIELDS = ['answer', 'points', 'quote', 'source', 'inContext', 'accepted', 'grading', 'expectedFile'];
function expectedOf(row, metadata) {
  return { answer: metadata.answer ?? null, points: metadata.points ?? [], quote: metadata.quote ?? null,
    source: metadata.source ?? null, inContext: metadata.inContext !== false, accepted: metadata.accepted ?? [],
    grading: metadata.grading ?? null, expectedFile: metadata.expectedFile ?? null, expected: row.expected };
}
function applyExpected(db, questionId, metadata, value, rev) {
  for (const field of EXPECTED_FIELDS) {
    if (value[field] == null) delete metadata[field];
    else metadata[field] = value[field];
  }
  if (rev > 1) metadata.expectedRev = rev;
  else delete metadata.expectedRev;
  saveMetadata(db, questionId, metadata);
  db.prepare('UPDATE questions SET expected = ? WHERE id = ?').run(value.expected, questionId);
}
const filePath = (value, field) => {
  const file = input(value, field, 1024);
  if (/[\\:\p{Cc}]/u.test(file) || file.split('/').some(part => !part || part === '.' || part === '..'))
    throw new Error('Enter a file path relative to the project root.');
  return file;
};
// A new expected answer is a find reference: a quote, the file that holds it (none for a gap test, where the quote is
// the owner's words), the answer and its points. mine: true is the same as inContext: false.
function checkedExpected(reference, before) {
  if (!reference || typeof reference !== 'object') throw new Error('Enter the expected answer.');
  const inContext = typeof reference.mine === 'boolean' ? !reference.mine : reference.inContext !== false;
  const source = reference.source == null || reference.source === '' ? '' : filePath(reference.source, 'the source file');
  if (inContext && !source) throw new Error('Choose the file that holds the quote.');
  if (!inContext && source) throw new Error('Leave the file empty when the context does not hold the answer yet.');
  const accepted = reference.accepted === undefined ? before.accepted
    : textList(reference.accepted, 'accepted file', 1024, 20).map(file => filePath(file, 'an accepted file'));
  const quote = input(reference.quote, 'the quote', 2000);
  return { answer: optional(reference.answer, 'the answer', 4000) || null, points: textList(reference.points, 'point', 500, 8),
    quote, source: source || null, inContext, accepted: [...new Set(accepted)], grading: 'find', expectedFile: null, expected: quote };
}
const sameExpected = (a, b) => JSON.stringify(['expected', ...EXPECTED_FIELDS].map(f => a[f] ?? null))
  === JSON.stringify(['expected', ...EXPECTED_FIELDS].map(f => b[f] ?? null));

const SET_WAYS = new Set(['by-hand', 'agent-answer', 'ai', 'context-line', 'accept-file']);
// The one write path of the expected answer. In one transaction: it checks the new values and the number the page showed
// (rev), writes the change row, then the metadata and the expected column, and the new number. It deletes no result:
// a result of an older expected answer stays, and resultHistory gives it with current: false.
// note: the sentence and the recorded call (ai), the version of the result (agent-answer).
export function setExpected({ dir, questionId, way, rev, reference, note = null }) {
  if (!SET_WAYS.has(way)) throw new Error('Choose how the expected answer changes.');
  return store(dir, true, db => {
    const { row, metadata } = questionRow(db, questionId);
    if (metadata.retired) throw new Error('This test was removed. Put it back first.');
    const now = metadata.expectedRev ?? 1;
    if (rev !== now) throw new Error('The expected answer changed since the page showed it. Reload the page.');
    const before = expectedOf(row, metadata);
    const after = checkedExpected(reference, before);
    if (sameExpected(before, after)) throw new Error('The expected answer is the same. Change it first.');
    const top = db.prepare('SELECT MAX(toRev) AS top FROM questionChanges WHERE questionId = ?').get(questionId).top ?? 1;
    const toRev = Math.max(top, now) + 1, changeId = randomUUID();
    db.prepare('INSERT INTO questionChanges (id, questionId, at, way, fromRev, toRev, before, after, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(changeId, questionId, new Date().toISOString(), way, now, toRev, JSON.stringify(before), JSON.stringify(after),
        note == null ? null : JSON.stringify(note));
    applyExpected(db, questionId, metadata, after, toRev);
    return { ...state(db), changeId, rev: toRev };
  });
}

// Puts the expected answer of before back, with a new change row (way undo). Only the newest change can be undone: the
// one that made the expected answer of now. The number goes back to fromRev, so the results of that answer count again.
export function undoExpected({ dir, questionId, changeId }) {
  return store(dir, true, db => {
    const { row, metadata } = questionRow(db, questionId);
    if (metadata.retired) throw new Error('This test was removed. Put it back first.');
    const change = db.prepare('SELECT * FROM questionChanges WHERE id = ? AND questionId = ?').get(changeId, questionId);
    if (!change) throw new Error('Choose a change of this test.');
    if (change.way === 'undo') throw new Error('An undo cannot be undone. Edit the expected answer again.');
    const now = metadata.expectedRev ?? 1;
    if (change.toRev !== now) throw new Error('Only the newest change can be undone.');
    const before = expectedOf(row, metadata), after = JSON.parse(change.before), id = randomUUID();
    db.prepare('INSERT INTO questionChanges (id, questionId, at, way, fromRev, toRev, before, after, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, questionId, new Date().toISOString(), 'undo', now, change.fromRev, JSON.stringify(before), JSON.stringify(after),
        JSON.stringify({ undid: change.id }));
    applyExpected(db, questionId, metadata, after, change.fromRev);
    return { ...state(db), changeId: id, rev: change.fromRev };
  });
}

// The changes of the expected answer of one test, oldest first. canUndo: the newest change that undoExpected takes.
export function questionChangesOf({ dir, questionId }) {
  return store(dir, false, db => {
    if (!db || db.prepare('PRAGMA user_version').get().user_version < 7) return [];
    const row = db.prepare('SELECT metadata FROM questions WHERE id = ?').get(questionId);
    const now = JSON.parse(row?.metadata || '{}').expectedRev ?? 1;
    return db.prepare('SELECT * FROM questionChanges WHERE questionId = ? ORDER BY rowid').all(questionId).map(change => ({
      id: change.id, questionId: change.questionId, at: change.at, way: change.way, fromRev: change.fromRev, toRev: change.toRev,
      before: JSON.parse(change.before), after: JSON.parse(change.after), note: change.note ? JSON.parse(change.note) : null,
      canUndo: Boolean(row) && change.way !== 'undo' && change.toRev === now
    }));
  });
}

// Every saved result of one test (or of all tests, with no questionId), oldest first, from resultLog. current: graded
// on the expected answer of now. rev: the number of the expected answer it was graded on, when the history knows it.
// sameFiles: the files of the version did not change since. A version 6 store gives [].
export function resultHistory({ dir, questionId = null }) {
  return store(dir, false, db => {
    if (!db || db.prepare('PRAGMA user_version').get().user_version < 7) return [];
    const questions = new Map(db.prepare('SELECT id, question, expected, metadata FROM questions').all()
      .map(row => [row.id, { row, test: publicQuestion(row) }]));
    const revs = new Map();
    const revsOf = id => {
      if (revs.has(id)) return revs.get(id);
      const known = new Map(), entry = questions.get(id);
      if (entry) {
        const hash = (value, n) => questionRevision({ question: entry.row.question, ...value, expectedRev: n });
        const changes = db.prepare('SELECT toRev, before, after FROM questionChanges WHERE questionId = ? ORDER BY rowid').all(id);
        known.set(changes.length ? hash(JSON.parse(changes[0].before), 1) : entry.test.firstRevision, 1);
        for (const change of changes) if (change.toRev > 1) known.set(hash(JSON.parse(change.after), change.toRev), change.toRev);
      }
      revs.set(id, known);
      return known;
    };
    const files = new Map(db.prepare('SELECT id, revision FROM versions').all().map(v => [v.id, v.revision]));
    const rows = questionId
      ? db.prepare('SELECT * FROM resultLog WHERE questionId = ? ORDER BY id').all(questionId)
      : db.prepare('SELECT * FROM resultLog ORDER BY id').all();
    return rows.map(row => {
      const { sourceBaseline, originalResult, ...result } = JSON.parse(row.data);
      const test = questions.get(row.questionId)?.test;
      const graded = row.questionRevision ?? test?.firstRevision ?? null;
      return { ...result, logId: row.id, versionId: row.versionId, questionId: row.questionId, questionRevision: row.questionRevision,
        measuredAt: row.measuredAt, current: Boolean(test) && graded === test.revision, rev: revsOf(row.questionId).get(graded) ?? null,
        sameFiles: files.get(row.versionId) === result.revision };
    });
  });
}

// Takes a test out of the list and the runs. Its row, its results and its history stay, and its question still
// blocks a new test with the same question.
export function retireQuestion({ dir, questionId, why = '' }) {
  return store(dir, true, db => {
    const { metadata } = questionRow(db, questionId);
    if (metadata.retired) throw new Error('This test is already removed.');
    metadata.retired = { at: new Date().toISOString(), why: optional(why, 'the reason', 500) };
    saveMetadata(db, questionId, metadata);
    return state(db);
  });
}

export function restoreQuestion({ dir, questionId }) {
  return store(dir, true, db => {
    const { metadata } = questionRow(db, questionId);
    if (!metadata.retired) throw new Error('This test is in the list.');
    delete metadata.retired;
    saveMetadata(db, questionId, metadata);
    return state(db);
  });
}

const PICKS = new Set(['owner', 'context', 'both', 'clean', 'other']);
// The decision of the owner on a test, with the number of the expected answer it was made on.
export function setDecision({ dir, questionId, pick }) {
  if (!PICKS.has(pick)) throw new Error('Choose what is true.');
  return store(dir, true, db => {
    const { metadata } = questionRow(db, questionId);
    metadata.decision = { pick, at: new Date().toISOString(), rev: metadata.expectedRev ?? 1 };
    saveMetadata(db, questionId, metadata);
    return state(db);
  });
}

// ---------- work started from a test (testWork) ----------

const WORK_STATUS = { source:new Set(['saved']), decision:new Set(['saved']), rewrite: new Set(['ready', 'failed', 'saved', 'discarded']), fix: new Set(['ready', 'empty', 'failed', 'used', 'discarded']) };
const CLOSED = new Set(['saved', 'used', 'discarded']);
const workView = row => ({ ...JSON.parse(row.data), id: row.id, questionId: row.questionId, kind: row.kind, at: row.at, status: row.status });

// Saves a rewrite (Rewrite with AI) or a fix (Propose changes) of a test. With an id, it changes the status of that
// row, and its data when data is given. data is the RewriteWork or FixWork of viewer/src/screen/types.ts with no id,
// at and status.
export function saveTestWork({ dir, id = null, questionId, kind, status, data }) {
  return store(dir, true, db => {
    if (id) {
      const row = db.prepare('SELECT * FROM testWork WHERE id = ?').get(id);
      if (!row) throw new Error('This work is not saved any more. Reload the page.');
      if (!WORK_STATUS[row.kind].has(status)) throw new Error('Choose a known status.');
      db.prepare('UPDATE testWork SET status = ?, data = ? WHERE id = ?').run(status, data === undefined ? row.data : JSON.stringify(data), id);
      return workView(db.prepare('SELECT * FROM testWork WHERE id = ?').get(id));
    }
    questionRow(db, questionId);
    if (!WORK_STATUS[kind]) throw new Error('Choose a rewrite or a fix.');
    if (!WORK_STATUS[kind].has(status)) throw new Error('Choose a known status.');
    if (!data || typeof data !== 'object') throw new Error('Give the data of the work.');
    const workId = randomUUID();
    db.prepare('INSERT INTO testWork (id, questionId, kind, at, status, data) VALUES (?, ?, ?, ?, ?, ?)')
      .run(workId, questionId, kind, new Date().toISOString(), status, JSON.stringify(data));
    return workView(db.prepare('SELECT * FROM testWork WHERE id = ?').get(workId));
  });
}

// The work rows, newest first. open: only the rows not saved, used or discarded.
export function readTestWork({ dir, id = null, questionId = null, kind = null, open = false }) {
  return store(dir, false, db => {
    if (!db || db.prepare('PRAGMA user_version').get().user_version < 7) return [];
    return db.prepare('SELECT * FROM testWork ORDER BY rowid DESC').all()
      .filter(row => (!id || row.id === id) && (!questionId || row.questionId === questionId) && (!kind || row.kind === kind)
        && (!open || !CLOSED.has(row.status)))
      .map(workView);
  });
}

// Marks a rewrite or a fix as discarded. For a fix, its draft version gets discarded: true in its metadata too. The
// rows stay.
export function closeTestWork({ dir, id }) {
  return store(dir, true, db => {
    const row = db.prepare('SELECT * FROM testWork WHERE id = ?').get(id);
    if (!row) throw new Error('This work is not saved any more. Reload the page.');
    if (CLOSED.has(row.status)) throw new Error('This work is already closed.');
    db.prepare("UPDATE testWork SET status = 'discarded' WHERE id = ?").run(id);
    const draftId = row.kind === 'fix' ? JSON.parse(row.data).draftId : null;
    const draft = draftId && db.prepare('SELECT metadata FROM versions WHERE id = ?').get(draftId);
    if (draft) db.prepare('UPDATE versions SET metadata = ? WHERE id = ?')
      .run(JSON.stringify({ ...JSON.parse(draft.metadata || '{}'), discarded: true, discardedAt: new Date().toISOString() }), draftId);
    return workView(db.prepare('SELECT * FROM testWork WHERE id = ?').get(id));
  });
}

// A child version made from whole texts: it starts from the saved files of the parent, and files is [{ path, text }]
// (text null removes the file). The links are counted again, and it keeps the evidence of the parent. It is saved only
// in the store: no file of the project changes. metadata: more fields to keep with the version (a draft of a fix).
export function createChildFromFiles({ dir, root, versionId, revision, name, files, metadata = {}, fixWork }) {
  name = input(name, 'a version name', 80);
  if (!Array.isArray(files) || !files.length) throw new Error('Give at least one changed file.');
  const changes = files.map(file => {
    if (!file || (file.text !== null && typeof file.text !== 'string')) throw new Error('Give the text of each file, or null to remove it.');
    if (typeof file.text === 'string' && file.text.length > 2_000_000) throw new Error('A changed file is too large.');
    return { path: filePath(file.path, 'a file path'), text: file.text };
  });
  if (new Set(changes.map(c => c.path)).size !== changes.length) throw new Error('Give each file once.');
  return store(dir, true, db => {
    const snapshot = snapshotFrom(db, versionId);
    if (snapshot.revision !== revision) throw new Error('The parent version changed. Start again from the version of now.');
    if (fixWork) {
      const {questionId,logId} = fixWork;
      const test = publicQuestion(questionRow(db,questionId).row);
      if (test.retired || test.revision !== fixWork.questionRevision) throw new Error('This test changed. Reload the page.');
      if (db.prepare("SELECT 1 FROM testWork WHERE questionId=? AND kind='fix' AND status='ready'").get(questionId))
        throw new Error('A proposal for this test is open.');
      if (logId) {
        latestInformation(db,questionId,versionId,logId);
        const decision = db.prepare("SELECT id FROM testWork WHERE questionId=? AND kind='decision' AND json_extract(data,'$.logId')=? ORDER BY rowid DESC LIMIT 1").get(questionId,Number(logId));
        if (decision?.id !== fixWork.decisionId) throw new Error('The decision changed. Reload the page.');
      }
    }
    const basis = evidenceFor(db, { dir, root, versionId }, snapshot);
    const byPath = new Map(snapshot.files.map(f => [f.path, { ...f }]));
    let entries = [...snapshot.entries];
    for (const change of changes) {
      if (change.text === null) {
        if (!byPath.delete(change.path)) throw new Error(`${change.path} is not a saved file of this version.`);
        entries = entries.filter(entry => entry !== change.path);
      } else byPath.set(change.path, { ...(byPath.get(change.path) ?? { path: change.path }), text: change.text });
    }
    if (!byPath.size) throw new Error('A version needs at least one file.');
    const contents = { files: [...byPath.values()], entries, links: [], ...(snapshot.navigation && { navigation: snapshot.navigation }) };
    contents.links = evaluateVersion(contents, basis).links;
    const text = JSON.stringify(contents);
    const id = insertVersion(db, name, {
      snapshot: text, revision: digest(text), fileCount: contents.files.length, basis,
      attachment: ensureReport(db, { dir, root, versionId }, snapshot),
      metadata: { ...untestedVersionScore(), scoreScope: basis.scope, parentId: versionId, parentRevision: revision, ...metadata }
    });
    let work;
    if (fixWork) {
      const workId = randomUUID();
      db.prepare("INSERT INTO testWork (id,questionId,kind,at,status,data) VALUES (?,?,'fix',?,'ready',?)")
        .run(workId,fixWork.questionId,new Date().toISOString(),JSON.stringify({...fixWork.data,draftId:id}));
      work = workView(db.prepare('SELECT * FROM testWork WHERE id=?').get(workId));
    }
    return { ...state(db), createdVersionId: id,work };
  });
}
