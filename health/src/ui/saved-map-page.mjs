// A script-free reader for the exact documents available to a benchmark run.
import { fontFaces } from '../fonts.mjs';
const esc = value => String(value).replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch]);
const count = (n, word) => n + ' ' + (n === 1 ? word : word + 's');
const docIcon = '<svg aria-hidden="true" width="16" height="18" viewBox="0 0 16 18" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M3 1.5h6l4 4v11H3zM9 1.5v4h4M5.5 9h5M5.5 12h5"/></svg>';

const styles = `
  *{box-sizing:border-box}
  :root{color-scheme:dark;--background:#161719;--card:#1c1d20;--popover:#202125;--rail:#131416;--foreground:#eeefed;--muted-foreground:#b0b2b3;--faint:#969b9e;
    --secondary:#25272a;--line:#2c2e32;--line-strong:#34363a;--field:#18191b;--row-hover:#1e2023;--primary-line:rgba(197,216,180,.38);
    --bg:var(--background);--ink:var(--foreground);--muted:var(--muted-foreground);--paper:var(--card);
    --sans:"Geist Variable","Geist",ui-sans-serif,system-ui,sans-serif;--mono:"Geist Mono Variable","Geist Mono",ui-monospace,Menlo,monospace}
  body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.55 var(--sans);-webkit-font-smoothing:antialiased}
  ::selection{background:var(--primary-line);color:var(--foreground)}
  a{color:var(--foreground);text-decoration-color:var(--line-strong);text-underline-offset:.2em;overflow-wrap:anywhere}
  a:focus-visible,input:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--muted-foreground);outline-offset:2px}
  .frame{width:min(1080px,100%);margin:auto;padding:0 clamp(16px,4vw,48px)}
  header{background:var(--rail);border-bottom:1px solid var(--line)}
  nav{display:flex;min-height:62px;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;font-size:13.5px}
  nav a{text-decoration:none;color:var(--muted-foreground)}nav a:hover{color:var(--foreground)}nav span{color:var(--faint)}
  main{padding-block:clamp(22px,3vw,28px) 60px}
  h1,h2,p{margin:0}h1{font-size:24px;font-weight:600;letter-spacing:-.015em;line-height:1.3;overflow-wrap:anywhere}
  h2{font-size:14px;font-weight:600}.meta{margin-top:4px;color:var(--muted)}
  .columns{display:grid;grid-template-columns:minmax(210px,.8fr) minmax(0,1.5fr);gap:28px;align-items:start;margin-top:24px}
  .box,article{background:var(--paper);border:1px solid var(--line-strong);border-radius:12px;min-width:0}
  .box{padding:18px}.box>h2,.box>form{margin-bottom:12px}
  .box p,details summary,.notice{color:var(--muted)}
  ul{list-style:none;padding:0;margin:0}li{min-width:0}
  .files li+li,.starts>li+li,.folder+.folder{border-top:1px solid var(--line)}
  .file-link{display:flex;gap:9px;align-items:baseline;text-decoration:none;padding:8px 3px;font:13px/1.5 var(--mono);overflow-wrap:anywhere}
  .file-link svg{flex:none;align-self:flex-start;margin-top:2px;color:var(--faint)}
  .file-link:hover span{text-decoration:underline;text-decoration-color:var(--line-strong)}.file-link:hover{background:var(--row-hover)}
  summary{cursor:pointer;font-size:13px;overflow-wrap:anywhere;list-style:none}summary::-webkit-details-marker{display:none}
  summary::before{content:"";display:inline-block;width:5px;height:5px;margin:0 9px 3px 1px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);vertical-align:middle}
  details[open]>summary::before{margin-bottom:-1px;transform:rotate(-135deg)}
  .starts details{margin:0 0 10px 28px}.starts details ul,.linked ul{margin:6px 0 0 8px}
  .folder summary{padding:10px 2px;color:var(--ink);font-family:var(--mono)}
  .folder summary span{font:12.5px/1.5 var(--sans);color:var(--muted);margin-left:6px}
  .folder .files{margin:0 0 8px 18px}
  label{display:block;font-size:14px;font-weight:600;letter-spacing:0;margin-bottom:10px}
  .controls{display:flex;gap:8px}input,button{font:inherit;border-radius:8px;min-height:36px}
  input{min-width:0;flex:1;border:1px solid var(--line);padding:7px 10px;background:var(--field);color:var(--ink)}
  input:focus{border-color:var(--primary-line);outline:none}input::placeholder{color:var(--faint)}
  button{border:1px solid var(--foreground);color:var(--background);background:var(--foreground);font-weight:550;padding:6px 15px;cursor:pointer}
  button:hover{opacity:.88}.results{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:13px;padding-bottom:10px;color:var(--muted)}
  article{margin-top:24px;overflow:hidden}pre{margin:0;padding:clamp(16px,3vw,32px);font:13px/1.7 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
  .linked{border-top:1px solid var(--line);padding:12px clamp(16px,3vw,32px)}
  .linked summary{color:var(--muted-foreground);font-weight:400}.linked summary:hover{color:var(--foreground)}.notice{margin-top:10px}.back{display:inline-block;margin-bottom:14px}
  @media(max-width:650px){.columns{grid-template-columns:minmax(0,1fr);gap:12px}.box{padding:14px}input{font-size:16px}}
`;

export function savedMapPage({ item, version, snapshot, searchParams, embedded }) {
  const byPath = new Map(snapshot.files.map(file => [file.path, file]));
  const selected = searchParams.get('file');
  const file = byPath.get(selected);
  const query = (searchParams.get('q') || '').trim();
  const base = `/p/${encodeURIComponent(item.key)}/maps/${encodeURIComponent(version.id)}`;
  const dashboard = `/#/p/${encodeURIComponent(item.key)}/versions`;
  const scope = embedded ? Object.fromEntries(['project', 'parent', 'ticket'].map(key => [key, searchParams.get(key)])) : {};
  const address = params => {
    const query = new URLSearchParams({ ...scope, ...params });
    return base + (query.size ? '?' + query : '');
  };
  const index = address(query ? { q: query } : {});
  const href = path => address(query ? { file: path, q: query } : { file: path });
  const fileLink = (path, label = path) => `<a class="file-link" href="${esc(href(path))}">${docIcon}<span>${esc(label)}</span></a>`;
  const linkList = paths => '<ul class="files">' + paths.map(path => '<li>' + fileLink(path) + '</li>').join('') + '</ul>';
  const links = new Map();
  for (const { from, to } of snapshot.links) {
    if (!byPath.has(to)) continue;
    if (!links.has(from)) links.set(from, new Set());
    links.get(from).add(to);
  }
  const linked = path => {
    const targets = links.get(path);
    return targets?.size ? `<details class="linked"><summary>${count(targets.size, 'linked file')}</summary>${linkList([...targets])}</details>` : '';
  };
  let body;
  if (file) {
    body = `<a class="back" href="${esc(index)}">${query ? 'Back to search results' : 'Back to saved files'}</a>
      <h1>${esc(file.path)}</h1><article aria-label="Saved file contents"><pre>${esc(file.text)}</pre>${linked(file.path)}</article>`;
  } else {
    const paths = [...byPath.keys()].sort();
    const entries = snapshot.entries.filter(entry => byPath.has(entry));
    const matches = paths.filter(path => path.toLowerCase().includes(query.toLowerCase()));
    const folders = new Map();
    if (!query) for (const path of paths) {
      const folder = path.slice(0, path.lastIndexOf('/') + 1);
      if (!folders.has(folder)) folders.set(folder, []);
      folders.get(folder).push(path);
    }
    const groups = [...folders].map(([folder, files]) =>
      `<details class="folder"${paths.length <= 12 ? ' open' : ''}><summary>${esc(folder || 'Project root')} <span>${count(files.length, 'file')}</span></summary>
       <ul class="files">${files.map(path => '<li>' + fileLink(path, path.slice(folder.length)) + '</li>').join('')}</ul></details>`).join('');
    body = `<h1>${esc(version.name)}</h1><p class="meta">${count(paths.length, 'saved file')}</p>
      ${selected ? '<p class="notice" role="status">This version has no file at that path.</p>' : ''}
      <div class="columns"><section class="box"><h2>Starting files</h2>
      ${entries.length ? '<ul class="starts">' + entries.map(entry => '<li>' + fileLink(entry) + linked(entry) + '</li>').join('') + '</ul>' : '<p>The agent starts by searching the saved files.</p>'}</section>
      <section class="box"><form role="search" action="${esc(base)}"><label for="q">Find a saved file</label>
      <div class="controls"><input id="q" name="q" type="search" placeholder="File name or path" value="${esc(query)}"><button>Search</button></div></form>
      ${query ? `<div class="results"><span role="status">${matches.length ? count(matches.length, 'matching file') : 'No matching files'}</span><a href="${esc(address({}))}">Clear search</a></div>${linkList(matches)}` : groups}</section></div>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${esc(file ? file.path + ' | ' : '')}${esc(version.name)} | ${esc(item.name)}</title><style>${fontFaces()}${styles}</style></head><body>
    ${embedded ? '' : `<header><div class="frame"><nav aria-label="Breadcrumb"><a href="/#/">Projects</a><span aria-hidden="true">/</span>
    <a href="${esc(dashboard)}">${esc(item.name)}</a><span aria-hidden="true">/</span>
    ${file ? '<a href="' + esc(base) + '">' + esc(version.name) + '</a>' : '<span>Saved files</span>'}</nav></div></header>`}
    <div class="frame"><main>${body}</main></div>
    ${embedded ? `<script>
      document.addEventListener('click', event => {
        const link = event.target.closest('a');
        if (link) { event.preventDefault(); location.replace(link.href); }
      });
      document.addEventListener('submit', event => {
        event.preventDefault();
        const url = new URL(location.href);
        url.searchParams.delete('file');
        url.searchParams.set('q', new FormData(event.target).get('q'));
        location.replace(url.href);
      });
    </script>` : ''}</body></html>`;
}
