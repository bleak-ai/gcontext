import path from 'node:path';
import { closeSync, constants, fstatSync, openSync, readSync } from 'node:fs';
import { classifyShellCommand } from './shell-kind.mjs';
import { buildStartLoad } from './start-load.mjs';

export const EXCLUDED_TOOLS = new Set([
  'Write', 'Edit', 'NotebookEdit', 'ToolSearch', 'AskUserQuestion', 'TaskOutput',
  'TaskStop', 'Agent', 'Task', 'ScheduleWakeup', 'Artifact'
]);

// MCP tool names (the part after the server) that start with one of these verbs change state.
export const MCP_WRITE_VERB = new RegExp(
  '^(write|edit|move|remove|delete|create|update|save|set|send|post|put|patch|apply|' +
    'bind|batch|merge|resolve|mark|share|unshare|retire|restore|submit)(_|$)',
  'i'
);

function textOf(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('\n');
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text;
    if (value.content != null) return textOf(value.content);
    return '';
  }
  return String(value);
}

function blocksOf(record) {
  const content = record.message?.content;
  if (Array.isArray(content)) return content;
  if (content == null) return [];
  return [{ type: 'text', text: textOf(content) }];
}

function conversationText(value) {
  if (typeof value === 'string') return value;
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(conversationText).filter(Boolean).join('\n');
  if (value.type === 'image' || value.source?.type === 'base64') return '[image]';
  if (typeof value.text === 'string') return value.text;
  if (value.content != null) return conversationText(value.content);
  return '';
}

function totalUsage(usage = {}) {
  if (![usage.input_tokens, usage.cache_read_input_tokens, usage.cache_creation_input_tokens]
    .some(value => typeof value === 'number' && Number.isFinite(value))) return null;
  return (Number(usage.input_tokens) || 0)
    + (Number(usage.cache_read_input_tokens) || 0)
    + (Number(usage.cache_creation_input_tokens) || 0);
}

function homePath(value, home) {
  if (!value) return '';
  const normalized = path.normalize(value);
  return normalized === home ? '~' : normalized.startsWith(`${home}${path.sep}`)
    ? `~${normalized.slice(home.length)}` : normalized;
}

function firstString(input, keys) {
  for (const key of keys) {
    const value = input?.[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (value != null && typeof value !== 'object') return String(value);
  }
  return '';
}

function mcpParts(name) {
  const marker = name.indexOf('__', 5);
  let server = marker < 0 ? name.slice(5) : name.slice(5, marker);
  const tool = marker < 0 ? name : name.slice(marker + 2);
  server = server.replace(/^plugin_/, '');
  const parts = server.split('_');
  if (parts.length % 2 === 0) {
    const half = parts.length / 2;
    if (parts.slice(0, half).join('_') === parts.slice(half).join('_')) server = parts.slice(0, half).join('_');
  }
  return { server, tool };
}

function webHost(value) {
  try { return new URL(value).host; } catch { return ''; }
}

function readInfo(tool, home) {
  const input = tool.input || {};
  if (tool.name === 'Read') {
    const file = firstString(input, ['file_path', 'path']);
    return {
      category: 'File', kind: 'file', name: path.basename(file),
      location: homePath(path.dirname(file), home)
    };
  }
  if (tool.name === 'Bash') {
    const command = firstString(input, ['command']);
    const shell = classifyShellCommand(command, {
      description: firstString(input, ['description']), home, cwd: tool.cwd
    });
    if (shell.kind === 'run') {
      return {
        category: 'Run', kind: 'run',
        name: firstString(input, ['description']) || command.split('\n')[0].trim().slice(0, 60),
        location: command.split('\n')[0].trim().slice(0, 120)
      };
    }
    return {
      category: shell.kind === 'file' ? 'File' : 'Explore', kind: shell.kind,
      name: shell.name, location: shell.location, items: shell.items, sourceFiles: shell.files
    };
  }
  if (tool.name.startsWith('mcp__')) {
    const { server, tool: method } = mcpParts(tool.name);
    // An MCP call that changes something is not a read; its size is the text Claude sent.
    if (MCP_WRITE_VERB.test(method)) return null;
    return {
      category: 'MCP', kind: 'mcp',
      name: firstString(input, ['path', 'folder', 'words', 'query', 'url', 'file_path']) || method,
      location: `${server} · ${method}`
    };
  }
  if (tool.name === 'Skill') {
    return {
      category: 'Skill', kind: 'skill', name: firstString(input, ['skill']) || 'Skill',
      location: ''
    };
  }
  if (tool.name === 'WebFetch' || tool.name === 'WebSearch') {
    const name = firstString(input, ['url', 'query']);
    return { category: 'Web', kind: 'web', name, location: webHost(name) };
  }
  return null;
}

function savedOutputPath(text) {
  if (!/(?:Output too large|<persisted-output>)/i.test(text)) return '';
  return text.match(/Full output saved to:\s*([^\s<]+)/i)?.[1] || '';
}

function readLines(text) {
  const rawText = String(text).replaceAll('\r', '').trim();
  const rawLines = rawText.split('\n');
  const nonEmpty = rawLines.filter(line => line.trim());
  const prefixed = nonEmpty.filter(line => /^\s*\d+(?:\t|→)/.test(line)).length;
  const hasToolNumbers = nonEmpty.length > 0 && prefixed > nonEmpty.length / 2;
  const lineNumbers = [];
  const lines = rawLines.map((line, index) => {
    const match = hasToolNumbers ? line.match(/^\s*(\d+)(?:\t|→)/) : null;
    lineNumbers.push(match ? Number(match[1]) : index + 1);
    return match ? line.slice(match[0].length) : line;
  });
  return { text: lines.join('\n'), rawText, lineNumbers };
}

function isImageRead(tool, inputPath) {
  return tool.name === 'Read' && /\.(?:png|jpe?g|gif|webp|pdf)$/i.test(inputPath);
}

function distribute(events, growth) {
  if (!events.length) return;
  const totalChars = events.reduce((sum, event) => sum + Math.max(1, event.charCount), 0);
  const amount = Math.max(0, Math.round(growth));
  const shares = events.map((event, index) => {
    const exact = amount * Math.max(1, event.charCount) / totalChars;
    return { event, index, size: Math.floor(exact), fraction: exact - Math.floor(exact) };
  });
  let remainder = amount - shares.reduce((sum, share) => sum + share.size, 0);
  for (const share of [...shares].sort((a, b) => b.fraction - a.fraction || a.index - b.index)) {
    if (remainder <= 0) break;
    share.size += 1;
    remainder -= 1;
  }
  for (const share of shares) {
    share.event.size = share.size;
    // Even for one result, input growth can include messages and tool descriptions.
    share.event.estimated = true;
  }
}

function mergeSavedOutputs(reads, home) {
  const sources = new Map();
  const removed = new Set();
  for (const read of reads) {
    if (read.savedPath) sources.set(path.normalize(read.savedPath), read);
    if (!read.loadedPath) continue;
    const source = sources.get(path.normalize(read.loadedPath));
    if (!source || source === read) continue;
    // A later fetch of saved output is another occurrence. Keep the earlier
    // preview intact so it can still be cited as it appeared at that point.
    if (source.recordIndex !== read.recordIndex) {
      Object.assign(read, { name: source.name, kind: source.kind, category: source.category,
        location: source.location, loadedPath: source.loadedPath, sourceFiles: source.sourceFiles,
        toolCwd: source.toolCwd });
      continue;
    }
    source.text = read.text;
    source.rawText = read.rawText;
    source.shellOutput = read.text;
    source.size += read.size;
    source.estimated ||= read.estimated;
    source.unmeasured ||= read.unmeasured;
    source.charCount += read.charCount;
    source.toolUseIds = [...new Set([...(source.toolUseIds || []), ...(read.toolUseIds || [])])];
    removed.add(read);
  }
  return reads.filter(read => !removed.has(read)).map(read => {
    const parsed = readLines(read.rawText ?? read.text);
    const identities = summaryParts(read, home).map(source => source.key);
    const sourceFile = read.sourceFiles?.length === 1 ? read.sourceFiles[0] : null;
    const file = {
      name: read.name,
      path: read.loadedPath || sourceFile?.sourcePath || sourceFile?.path || read.location || read.name,
      text: read.text,
      rawText: parsed.rawText,
      lineNumbers: parsed.lineNumbers,
      size: read.size,
      toolUseIds: read.toolUseIds || []
    };
    const files = splitShellOutput(read, file);
    const paths = read.kind === 'file' ? fileReadPaths(read, home) : [];
    for (const entry of files) {
      const targetPath = files.length > 1 ? paths.find(filePath => filePath === entry.path)
        : paths.length === 1 ? paths[0] : undefined;
      if (targetPath) entry.targetPath = targetPath;
      entry.sourceKey = files.length === 1 ? JSON.stringify(identities)
        : entry.path === 'other output' ? JSON.stringify([read.toolUseIds[0], entry.name])
        : JSON.stringify([`file\0${entry.path}\0`]);
      entry.recordIndex = read.recordIndex;
      entry.unmeasured = read.unmeasured;
      entry.estimated = !entry.unmeasured && (read.estimated || files.length > 1);
    }
    const { savedPath, loadedPath, charCount, sourceFiles, shellOutput, toolCwd, ...publicRead } = read;
    return { ...publicRead, files };
  });
}

const MAX_SPLIT_FILE_BYTES = 2 * 1024 * 1024;

function readSplitFile(filePath) {
  let descriptor;
  try {
    descriptor = openSync(filePath, constants.O_RDONLY | constants.O_NONBLOCK);
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.size > MAX_SPLIT_FILE_BYTES) return null;
    const buffer = Buffer.alloc(stat.size);
    let size = 0;
    while (size < buffer.length) {
      const count = readSync(descriptor, buffer, size, buffer.length - size, size);
      if (!count) return null;
      size += count;
    }
    if (fstatSync(descriptor).size !== size) return null;
    return buffer.toString('utf8');
  } catch {
    return null;
  } finally {
    if (descriptor != null) {
      try { closeSync(descriptor); } catch {}
    }
  }
}

function textMatch(output, text, start) {
  const variants = [text];
  if (text.endsWith('\n')) variants.push(text.slice(0, -1));
  else variants.push(`${text}\n`);
  let found = null;
  for (const value of variants) {
    const index = output.indexOf(value, start);
    if (index >= 0 && (!found || index < found.index)) found = { index, value };
  }
  return found;
}

function exactShellParts(output, diskFiles) {
  let position = 0;
  let other = '';
  for (const file of diskFiles) {
    const match = textMatch(output, file.text, position);
    if (!match) return null;
    other += output.slice(position, match.index);
    position = match.index + match.value.length;
  }
  return { files: diskFiles, other: other + output.slice(position) };
}

function anchoredShellParts(output, diskFiles) {
  const lines = output.match(/[^\n]*\n|[^\n]+$/g) || [];
  const lineText = line => line.replace(/\r?\n$/, '');
  const diskLines = diskFiles.map(file => file.text.split(/\r?\n/).filter(line => line.trim()));
  const starts = [];
  let cursor = 0;
  for (const [anchor] of diskLines) {
    while (cursor < lines.length && lineText(lines[cursor]) !== anchor) cursor += 1;
    if (cursor === lines.length) return null;
    starts.push(cursor++);
  }
  cursor = starts.at(-1);
  let tailFound = true;
  for (const tail of diskLines.at(-1).slice(-3)) {
    while (cursor < lines.length && lineText(lines[cursor]) !== tail) cursor += 1;
    if (cursor === lines.length) {
      tailFound = false;
      break;
    }
    cursor += 1;
  }
  const files = diskFiles.map((file, index) => ({
    path: file.path,
    text: lines.slice(starts[index], starts[index + 1] ?? cursor).join('')
  }));
  const other = tailFound ? lines.slice(0, starts[0]).concat(lines.slice(cursor)).join('') : '';
  return { files, other };
}

function splitShellOutput(read, fallback) {
  const candidates = (read.sourceFiles || []).map(file => ({
    ...file, path: path.resolve(read.toolCwd || '/', file.path)
  }));
  if (candidates.length < 2 || candidates.some(file => file.revision || /[$*?\[\]{}]/.test(file.path))) return [fallback];
  const diskFiles = candidates.map(file => ({ path: file.path, text: readSplitFile(file.path) }));
  if (diskFiles.some(file => !file.text?.trim())) return [fallback];

  const output = read.shellOutput ?? fallback.rawText;
  const split = exactShellParts(output.replace(/\r?\n$/, ''), diskFiles) || anchoredShellParts(output, diskFiles);
  if (!split) return [fallback];
  const part = (name, filePath, text) => ({
    name,
    path: filePath,
    text,
    rawText: text,
    lineNumbers: text.split('\n').map((_, index) => index + 1),
    toolUseIds: fallback.toolUseIds
  });
  const parts = split.files.map(file => part(path.basename(file.path), file.path, file.text));
  if (split.other) parts.push(part('other output', 'other output', split.other));
  const total = parts.reduce((sum, part) => sum + Math.max(1, part.text.length), 0);
  let assigned = 0;
  parts.forEach((part, index) => {
    part.size = index === parts.length - 1
      ? fallback.size - assigned
      : Math.floor(fallback.size * Math.max(1, part.text.length) / total);
    assigned += part.size;
  });
  return parts;
}

function groupFiles(reads) {
  const result = [];
  for (let index = 0; index < reads.length;) {
    const first = reads[index];
    if (first.category !== 'File' || !first.location) {
      result.push(first);
      index += 1;
      continue;
    }
    let end = index + 1;
    while (end < reads.length && reads[end].category === 'File' && reads[end].location === first.location
      && reads[end].readGroup === first.readGroup && reads[end].turnIndex === first.turnIndex) end += 1;
    const group = reads.slice(index, end);
    if (group.length === 1) {
      result.push(first);
    } else {
      const items = group.flatMap(read => read.items || [read.name]);
      result.push({
        ...first,
        name: `${items.length} files in ${first.location}`,
        items,
        size: group.reduce((sum, read) => sum + read.size, 0),
        text: group.map(read => read.text).join('\n\n'),
        files: group.flatMap(read => read.files),
        toolUseIds: group.flatMap(read => read.toolUseIds || []),
        estimated: group.some(read => read.estimated),
        unmeasured: group.some(read => read.unmeasured)
      });
    }
    index = end;
  }
  return result;
}

function toolPresentation(tool, result, source, home) {
  const info = readInfo(tool, home);
  const read = source?.read;
  const file = source?.file;
  const input = tool.input || {};
  const verb = tool.name.startsWith('mcp__') ? mcpParts(tool.name).tool.replaceAll('_', '.') : tool.name;
  const argument = firstString(input, ['file_path', 'path', 'command', 'query', 'url', 'description', 'skill'])
    || JSON.stringify(input);
  return {
    id: tool.id,
    ref: file?.ref || read?.ref || '',
    rowRef: read?.ref || '',
    kind: read?.kind || info?.kind || (tool.name.startsWith('mcp__') ? 'mcp' : 'run'),
    verb,
    argument: argument.slice(0, 240),
    input,
    result: result ? conversationText(result.content) : '',
    size: file?.size ?? read?.size ?? 0,
    estimated: file?.estimated ?? read?.estimated ?? false,
    unmeasured: file?.unmeasured ?? read?.unmeasured ?? false,
    isRead: Boolean(read)
  };
}

function isCompaction(record) {
  return record.type === 'compact_boundary' || (record.type === 'system' && record.subtype === 'compact_boundary')
    || (record.type === 'attachment' && record.attachment?.type === 'compact_boundary');
}

function isSyntheticReply(record) {
  return record.isApiErrorMessage || record.message?.model === '<synthetic>';
}

function userPromptText(record) {
  if (record.isMeta || record.isCompactSummary) return '';
  return blocksOf(record).filter(block => block?.type !== 'tool_result')
    .map(conversationText).map(value => value.trim()).filter(value => value
      && !/^<system-reminder>[\s\S]*<\/system-reminder>$/i.test(value)
      && !/^<(?:command-|local-command-)/i.test(value) && !/<command-(?:name|message|args)>/i.test(value)
      && !/^\[Request interrupted by user(?: for tool use)?\]$/i.test(value)
      && !/(?:^|\n)Base directory for this skill:/.test(value)).join('\n\n');
}

function buildConversation(records, reads, home, timeline) {
  const readByTool = new Map();
  for (const read of reads) {
    for (const file of read.files || []) {
      for (const id of file.toolUseIds || []) {
        const previous = readByTool.get(id);
        readByTool.set(id, previous && previous.file !== file ? { read } : { read, file });
      }
    }
  }
  const results = new Map();
  for (const record of records) {
    if (record.isSidechain === true || record.type !== 'user') continue;
    for (const block of blocksOf(record)) if (block?.type === 'tool_result') results.set(block.tool_use_id, block);
  }
  const items = [];
  let messageIndex = 0;
  const readsByTurn = Map.groupBy(reads, read => read.turnIndex);
  const responses = new Map();
  const stopReasons = new Map();
  for (const [recordIndex, record] of records.entries()) {
    if (record.isSidechain === true) continue;
    const { turnIndex, scopeIndex } = timeline[recordIndex];
    if (isCompaction(record)) {
      items.push({ type: 'compact', recordIndex, turnIndex });
      continue;
    }
    if (record.type === 'user') {
      const text = userPromptText(record);
      if (text) items.push({ type: 'message', role: 'user', text, messageIndex: messageIndex++, recordIndex, turnIndex });
      continue;
    }
    if (record.type !== 'assistant') continue;
    const blocks = blocksOf(record);
    const text = blocks.filter(block => block?.type === 'text').map(conversationText).filter(Boolean).join('\n\n');
    const calls = blocks.filter(block => block?.type === 'tool_use' && block.id).map(block => {
      const tool = { id: block.id, name: block.name || '', input: block.input || {} };
      return toolPresentation(tool, results.get(block.id), readByTool.get(block.id), home);
    });
    const responseId = record.message?.id || record.uuid || recordIndex;
    if (Object.hasOwn(record.message || {}, 'stop_reason')) stopReasons.set(responseId, record.message.stop_reason);
    let item = responses.get(responseId);
    if (!item) {
      if (!text && !calls.length) continue;
      item = { type: 'message', role: 'assistant', text: '', tools: [], messageIndex: messageIndex++,
        recordIndex, scopeIndex, turnIndex };
      responses.set(responseId, item);
      items.push(item);
    }
    if (text) item.text = text.startsWith(item.text) ? text : `${item.text}\n\n${text}`;
    for (const call of calls) if (!item.tools.some(tool => tool.id === call.id)) item.tools.push(call);
    item.isAnswer = Boolean(item.text && !item.tools.length && !isSyntheticReply(record)
      && (!stopReasons.has(responseId) || ['end_turn', 'stop_sequence'].includes(stopReasons.get(responseId))));
    if (text && !item.readRefs) item.readRefs = (readsByTurn.get(turnIndex) || [])
      .filter(row => row.files.every(file => file.recordIndex < scopeIndex)).map(row => row.ref);
  }
  return items;
}

function parseRecords(source, { allowUnfinishedRow = false } = {}) {
  if (!source.trim()) throw new Error('transcript is empty');
  const records = [];
  const lines = source.split('\n');
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); }
    catch {
      if (allowUnfinishedRow && index === lines.length - 1) break;
      throw new Error(`cannot read transcript line ${index + 1}`);
    }
  }
  if (!records.length) throw new Error('transcript is empty');
  return records;
}

function collectReads(records, { home }) {
  const tools = new Map();
  const toolUseSeen = new Set();
  const usageSeen = new Set();
  const reads = [];
  let pending = [];
  let previousTotal = null;
  let startLoadTokens = null;
  let firstResponseId;
  let promptIndex = -1;
  const waitingSkills = [];
  const unmeasured = new Set();
  const timeline = [];
  const compactions = [];
  const responseStarts = new Map();
  let compactVersion = 0;
  let previousCompactVersion = 0;
  let readGroup = 0;
  let recordIndex = 0;
  let cwd = '';

  const addRead = (tool, rawText, result = {}) => {
    const info = readInfo(tool, home);
    if (!info || EXCLUDED_TOOLS.has(tool.name)) return;
    const inputPath = tool.name === 'Read' ? firstString(tool.input, ['file_path', 'path']) : '';
    const image = isImageRead(tool, inputPath);
    const parsed = readLines(rawText);
    const text = image ? `[image: ${inputPath}]` : tool.name === 'Read' ? parsed.text : rawText.trim();
    const savedPath = savedOutputPath(rawText);
    const resultChars = rawText.length || JSON.stringify(result.content ?? '').length;
    const event = {
      ...info, tool: tool.name, size: 0, estimated: false, text, rawText: image ? text : parsed.rawText,
      promptIndex: tool.promptIndex, turnIndex: tool.promptIndex, recordIndex, readGroup, compactVersion: tool.compactVersion,
      charCount: Math.max(1, resultChars),
      savedPath, loadedPath: inputPath, toolCwd: tool.cwd, toolUseIds: [tool.id],
      ...(info.sourceFiles?.length > 1 ? { shellOutput: rawText } : {}),
      ...(info.kind === 'run' ? { discard: true } : {})
    };
    if (result.isError && !event.discard) return;
    reads.push(event);
    pending.push(event);
  };

  for (const [index, record] of records.entries()) {
    recordIndex = index;
    if (record.isSidechain === true) continue;
    cwd = record.cwd || record.attachment?.snapshot?.workingDirectory || cwd;
    if (record.type === 'user' && userPromptText(record)) {
      promptIndex += 1;
      readGroup += 1;
    }
    if (record.type === 'assistant') promptIndex = Math.max(0, promptIndex);
    timeline[index] = { turnIndex: promptIndex, scopeIndex: index };
    if (isCompaction(record)) {
      compactVersion += 1;
      readGroup += 1;
      compactions.push({ recordIndex: index });
      continue;
    }
    if (record.type === 'assistant') {
      const messageId = record.message?.id || record.uuid || index;
      if (!isSyntheticReply(record)) firstResponseId ??= messageId;
      if (!responseStarts.has(messageId)) responseStarts.set(messageId, index);
      timeline[index].scopeIndex = responseStarts.get(messageId);
      const content = blocksOf(record);
      if (content.some(block => block?.type === 'text' && block.text?.trim())) readGroup += 1;
      const currentTotal = isSyntheticReply(record) ? null : totalUsage(record.message?.usage ?? {});
      if (currentTotal !== null && !usageSeen.has(messageId)) {
        usageSeen.add(messageId);
        if (previousTotal == null) {
          if (messageId === firstResponseId) startLoadTokens = currentTotal;
          for (const read of pending) unmeasured.add(read);
        } else {
          const growth = currentTotal - previousTotal;
          if (growth <= 0 || pending.some(read => read.compactVersion !== compactVersion)
            || previousCompactVersion !== compactVersion) {
            for (const read of pending) unmeasured.add(read);
          } else distribute(pending, growth);
        }
        pending = [];
        previousTotal = currentTotal;
        previousCompactVersion = compactVersion;
      }
      for (const block of content) {
        if (block?.type !== 'tool_use' || !block.id || toolUseSeen.has(block.id)) continue;
        toolUseSeen.add(block.id);
        const tool = {
          id: block.id, name: block.name || '', input: block.input || {}, promptIndex,
          cwd, compactVersion
        };
        tools.set(block.id, tool);
        if (tool.name === 'Skill') waitingSkills.push(tool);
      }
      continue;
    }
    if (record.type !== 'user') continue;
    const blocks = blocksOf(record);
    const plainText = blocks.filter(block => block?.type !== 'tool_result').map(textOf).filter(Boolean).join('\n');
    const skillBody = plainText.match(/(?:^|\n)(Base directory for this skill:[\s\S]*)/)?.[1];
    if (skillBody && waitingSkills.length) addRead(waitingSkills.shift(), skillBody);
    for (const block of blocks) {
      if (block?.type !== 'tool_result') continue;
      const tool = tools.get(block.tool_use_id);
      if (!tool || tool.name === 'Skill') continue;
      addRead(record.cwd ? { ...tool, cwd: record.cwd } : tool, textOf(block.content),
        { content: block.content, isError: block.is_error === true });
    }
  }

  for (const read of pending) unmeasured.add(read);
  for (const read of reads) read.unmeasured = unmeasured.has(read);
  return { reads, unmeasured, startLoadTokens, latestInputTokens: previousTotal, compactions, timeline };
}

export function parseTranscript(source, options = {}) {
  const records = transcriptRecords(source, options);
  const home = options.home || process.env.HOME || '';
  const { reads, startLoadTokens, latestInputTokens, compactions, timeline } = collectReads(records, { home });
  const readTargets = options.includeReadTargets ? transcriptReadTargets(records, reads, home) : null;
  const merged = groupFiles(mergeSavedOutputs(reads.filter(read => !read.discard), home));
  merged.forEach((read, index) => {
    read.ref = `r${index}`;
    read.files.forEach((file, fileIndex) => {
      file.ref = read.files.length === 1 ? read.ref : `${read.ref}.${fileIndex + 1}`;
    });
    delete read.readGroup;
    delete read.compactVersion;
  });
  const startLoad = buildStartLoad(records, startLoadTokens, { home });
  const cwd = records.find(record => record.cwd)?.cwd
    || records.find(record => record.type === 'attachment' && record.attachment?.type === 'environment')
      ?.attachment?.snapshot?.workingDirectory
    || '';
  return {
    sessionId: options.sessionId || '',
    cwd,
    startLoadTokens,
    startLoad,
    latestInputTokens,
    compactions,
    totalReadTokens: merged.reduce((sum, read) => sum + read.size, 0),
    reads: merged,
    conversation: buildConversation(records, merged, home, timeline),
    ...(readTargets ? { readTargets } : {})
  };
}

function transcriptRecords(source, options) {
  const records = parseRecords(source, options);
  return options.agentId
    ? records.map(record => ({ ...record, isSidechain: false }))
    : records;
}

function fileReadPaths(read, home) {
  const sources = read.sourceFiles?.length ? read.sourceFiles : [{ path: read.loadedPath }];
  return [...new Set(sources.filter(file => file.path && !file.revision)
    .map(file => absoluteFilePath(file.sourcePath || file.path, read.toolCwd, home)))];
}

function transcriptReadTargets(records, reads, home) {
  return reads.filter(read => read.kind === 'file').flatMap(read => {
    const record = records[read.recordIndex];
    return fileReadPaths(read, home).map(filePath => ({
      path: filePath,
      toolUseId: read.toolUseIds[0],
      at: record.timestamp,
      recordId: record.uuid,
      resultIndex: read.recordIndex
    }));
  });
}

export function resolveReadTarget(model, candidates, target) {
  const wanted = path.normalize(target.path);
  const time = target.at != null ? recordTimestamp({ timestamp: target.at }) : null;
  const matches = candidates.filter(candidate => candidate.path === wanted
    && (!target.toolUseId || candidate.toolUseId === target.toolUseId)
    && (!target.recordId || candidate.recordId === target.recordId)
    && (target.at == null || (time != null && recordTimestamp({ timestamp: candidate.at }) === time)));
  if (matches.length !== 1) return null;
  const match = matches[0];
  const messages = model.conversation.filter(item => item.tools?.some(tool => tool.id === match.toolUseId));
  if (messages.length !== 1) return null;
  const message = messages[0];
  const ids = new Set(message.tools.map(tool => tool.id));
  const reads = model.reads.filter(read => read.toolUseIds.some(id => ids.has(id)));
  const files = reads.flatMap(read => read.files).filter(file => file.targetPath === wanted
    && file.recordIndex === match.resultIndex && file.toolUseIds.includes(match.toolUseId));
  if (files.length !== 1 && candidates.some(candidate =>
    candidate.toolUseId === match.toolUseId && candidate.resultIndex !== match.resultIndex)) return null;
  return {
    messageIndex: message.messageIndex,
    toolUseId: match.toolUseId,
    readRefs: reads.map(read => read.ref),
    fileRef: files.length === 1 ? files[0].ref : null,
    ...(files.length === 1 ? {} : { combinedPath: wanted })
  };
}

const PARTIAL_TOOLS = new Set([
  'Grep', 'Glob', 'LS', 'NotebookRead', 'Agent', 'Task', 'PowerShell',
  'ReadMcpResourceTool', 'ReadMcpResourceDirTool'
]);
const PARTIAL_ATTACHMENTS = new Set([
  'file', 'directory', 'pdf_reference', 'mcp_resource', 'compact_file_reference',
  'selected_lines_in_ide'
]);

function recordTimestamp(record) {
  if (typeof record.timestamp === 'number') return record.timestamp;
  const value = Date.parse(record.timestamp || '');
  return Number.isFinite(value) ? value : null;
}

function safeSourceName(value) {
  const clean = String(value || '')
    .replaceAll(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))/g, '')
    .replaceAll(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
    .replaceAll(/\s+/g, ' ').trim();
  if (!clean) return 'source';
  const points = [...clean];
  return points.length <= 32 ? clean : `${points.slice(0, 29).join('')}...`;
}

function absoluteFilePath(filePath, cwd, home) {
  if (home && filePath === '~') return path.resolve(home);
  if (home && /^~[\\/]/.test(filePath)) return path.resolve(home, filePath.slice(2));
  return path.resolve(cwd || '/', filePath);
}

function summaryParts(read, home) {
  if (read.kind !== 'file') {
    const name = read.kind === 'web' ? (webHost(read.name) || read.location || read.name) : read.name;
    return [{ key: `${read.kind}\0${read.name}\0${read.location}`, name }];
  }
  const files = read.sourceFiles?.length ? read.sourceFiles : [{ path: read.loadedPath }];
  const parts = new Map();
  for (const file of files) {
    const cwd = file.repoCwd ? absoluteFilePath(file.repoCwd, read.toolCwd, home) : read.toolCwd;
    const filePath = absoluteFilePath(file.sourcePath || file.path, cwd, home);
    const key = `file\0${filePath}\0${file.revision || ''}`;
    parts.set(key, { key, name: file.path ? path.basename(filePath) : read.name });
  }
  return [...parts.values()];
}

function summarySources(reads, unmeasured, home) {
  const sources = new Set();
  const groups = new Map();
  const savedOutputs = new Map();
  let hasUnmeasured = false;
  for (const read of reads) {
    if (read.discard) continue;
    const measured = !unmeasured.has(read);
    if (!measured) hasUnmeasured = true;
    const loaded = read.loadedPath && absoluteFilePath(read.loadedPath, read.toolCwd, home);
    const parts = savedOutputs.get(loaded) || summaryParts(read, home);
    if (read.savedPath) savedOutputs.set(absoluteFilePath(read.savedPath, read.toolCwd, home), parts);
    const amount = measured ? read.size : 0;
    for (const part of parts) sources.add(part.key);
    // One read of several files has one measured size, so the files stay together.
    const key = parts.map(part => part.key).join('\0\0');
    const group = groups.get(key) || { name: parts.length > 1 ? `${parts.length} files` : parts[0].name, tokens: 0 };
    group.tokens += amount;
    groups.set(key, group);
  }
  return { count: sources.size, groups: [...groups.values()], hasUnmeasured };
}

export function summarizeLastTurn(source, { since, home = process.env.HOME || '' } = {}) {
  const records = parseRecords(source, { allowUnfinishedRow: true });
  let boundary = -1;
  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const timestamp = recordTimestamp(record);
    if (record.isSidechain !== true && record.type === 'assistant' && timestamp != null && timestamp < since) {
      boundary = index;
    }
  }
  const turn = records.slice(boundary + 1);
  const { reads, unmeasured } = collectReads(turn, { home });
  const { count, groups, hasUnmeasured } = summarySources(reads, unmeasured, home);
  let partial = false;
  for (const record of turn) {
    if (record.isSidechain === true) continue;
    // A finished background agent starts a turn of its own.
    if (record.type === 'user' && record.origin?.kind === 'task-notification') partial = true;
    if (record.type === 'attachment' && PARTIAL_ATTACHMENTS.has(record.attachment?.type)) partial = true;
    if (record.type === 'assistant') {
      for (const block of blocksOf(record)) {
        if (block?.type === 'tool_use' && PARTIAL_TOOLS.has(block.name)) partial = true;
      }
    }
  }
  const tokens = hasUnmeasured ? null : groups.reduce((sum, group) => sum + group.tokens, 0);
  const biggestSource = tokens == null || !count ? null : groups.sort((a, b) => b.tokens - a.tokens)[0];
  return {
    complete: true,
    sources: count,
    partial,
    tokens,
    biggest: biggestSource ? { name: safeSourceName(biggestSource.name), tokens: biggestSource.tokens } : null
  };
}
