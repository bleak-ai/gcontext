import { readFileSync } from 'node:fs';

// Geist and Geist Mono (SIL Open Font License, src/fonts/LICENSE) go into the page, so it looks the same offline.
// Without the font files the page uses the system fonts of the font stack.
function font(family, file) {
  try {
    const data = readFileSync(new URL(`./fonts/${file}`, import.meta.url)).toString('base64');
    return `@font-face { font-family: '${family}'; font-style: normal; font-display: swap; font-weight: 100 900; ` +
      `src: url(data:font/woff2;base64,${data}) format('woff2'); }\n`;
  } catch {
    return '';
  }
}
const css =
  font('Geist', 'geist.woff2') +
  font('Geist Mono', 'geist-mono.woff2') +
  readFileSync(new URL('./show-context.css', import.meta.url), 'utf8');
const client = readFileSync(new URL('./show-context.client.js', import.meta.url), 'utf8');

function safeJson(value) {
  return JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026');
}

export function renderShowContextPage(model, options = {}) {
  const data = { ...model, live: options.live === true, revision: options.revision, workspaceParent: options.workspaceParent };
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>What Claude read</title>
<style>
${css}</style>
</head>
<body class="mode-context${data.workspaceParent ? ' workspace-transcript' : ''}">
<header>
  <h1>What Claude read<span id="total"></span></h1>
  <div class="modes" role="group" aria-label="View">
    <button id="m-conv" type="button" aria-pressed="false">Conversation</button>
    <button id="m-context" type="button" aria-pressed="true">Show context</button>
  </div>
  <div class="legend" id="legend"></div>
  <button id="refresh" class="action" type="button" hidden>New answer available</button>
  <span id="refresh-error" role="status" hidden></span>
  <button class="theme" id="theme" type="button">Dark theme</button>
</header>
<div class="app">
  <section class="pane" id="conv-pane" aria-label="Conversation"><div class="inner">
    <button type="button" class="action" id="whole-session" hidden>Whole session</button>
    <p id="read-link-status" role="status" hidden>This ${data.workspaceParent && Object.hasOwn(data, 'messageFocus') ? 'message' : 'read'} could not be found in the saved transcript.</p>
    <div id="conv"></div>
    <div id="turn-reads" hidden></div>
    <p class="hint">${data.live ? 'Select text in an answer or tool call to ask Claude about it.' : 'To ask Claude about a passage, open this session with show-context without --static.'}</p>
  </div></section>
  <section class="pane" id="reads-pane" aria-label="Session context"><div class="inner">
    <div class="read-toolbar">
      <span id="read-count" role="status"></span>
      <button type="button" class="text-action" id="show-all" hidden>Show all</button>
      <select id="sort" aria-label="Sort reads">
        <option value="time">Timeline</option><option value="largest">Largest first</option>
      </select>
      <button class="action" id="filter" type="button" aria-expanded="false" aria-controls="filter-panel">Filter</button>
    </div>
    <div id="filter-panel" hidden>
      <label class="amount">Minimum tokens <input id="amount" inputmode="numeric" value="0"></label>
      <div class="range">
        <span>0</span>
        <input class="slider" id="min" type="range" min="0" max="1000" step="1" value="0" aria-label="Minimum tokens">
        <span id="max-end"></span>
      </div>
    </div>
    <div class="stack" id="stack"></div>
  </div></section>
</div>
<div class="ask" id="ask">
  <span class="ask-info">${data.live ? 'Ask Claude · uses tokens' : 'Asking needs the live page. Run show-context without --static.'}</span>
  <button class="why" id="ask-why" type="button"${data.live ? '' : ' disabled'}>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
      <circle cx="7" cy="7" r="4.6"/>
      <path d="m10.4 10.4 3.4 3.4"/>
    </svg>
    <span id="ask-label">Where did this come from?</span>
  </button>
  <span class="sep"></span>
  <button class="chat" id="ask-chat" type="button" aria-label="Ask your own question" title="Ask your own question"${data.live ? '' : ' disabled'}>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
      <path d="M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z"/>
    </svg>
  </button>
  <span class="field">
    <input id="ask-input" placeholder="Ask about this..." aria-label="Your question">
    <button class="send" id="ask-send" type="button" aria-label="Send">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/>
      </svg>
    </button>
  </span>
</div>
<svg id="wires"></svg>
<div class="answer" id="answer" role="dialog" aria-label="Answer"></div>
<script id="show-context-data" type="application/json">${safeJson(data)}</script>
<script>
${client}</script>
</body>
</html>
`;
}
