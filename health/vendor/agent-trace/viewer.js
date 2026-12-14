// src/viewer/events.ts
async function readEvents(body, receive) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let partial = "", event = "", skipLF = false;
  let data = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      const decoded = decoder.decode(value, { stream: true });
      if (!decoded) continue;
      const chunk = skipLF && decoded.startsWith("\n") ? decoded.slice(1) : decoded;
      skipLF = chunk.endsWith("\r");
      const lines = (partial + chunk).split(/\r\n|\r|\n/);
      partial = lines.pop();
      for (const line of lines) {
        if (!line) {
          if (data.length) receive(event, data.join("\n"));
          data = [];
          event = "";
          continue;
        }
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        const content = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
        if (field === "event") event = content;
        if (field === "data") data.push(content);
      }
    }
  } finally {
    await reader.cancel().catch(() => {
    });
    reader.releaseLock();
  }
}

// src/viewer/page-timeline.ts
function pageTimeline(run, selected, live, interrupted, select) {
  const element = document.createElement("div");
  element.className = "tl";
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Timeline. Use Left and Right to move between calls.");
  element.innerHTML = '<div class="ruler" aria-hidden="true"></div><div class="track"></div><div class="legend"><span><i class="hatch"></i>before the first text</span><span><i></i>answering</span><span><i class="diamond"></i>note from your app</span></div>';
  const ruler = element.querySelector(".ruler");
  const track = element.querySelector(".track");
  const ticks = Array.from({ length: 12 }, () => {
    const tick = document.createElement("span");
    tick.className = "tick";
    const grid = document.createElement("i");
    grid.className = "grid";
    ruler.append(tick);
    track.append(grid);
    return { tick, grid };
  });
  const origin = run ? Date.parse(run.startedAt) : 0;
  const calls = run?.items.filter((item) => item.kind === "call") ?? [];
  const bars = calls.map((call, index) => {
    const bar = document.createElement("button");
    bar.type = "button";
    bar.className = "seg " + call.status;
    bar.dataset.focus = "bar:" + call.id;
    bar.setAttribute("aria-pressed", String(call.id === selected));
    bar.setAttribute("aria-label", `Call ${index + 1}, ${call.label}`);
    bar.innerHTML = '<i class="lead"></i><span class="label"><span></span></span>';
    const label = bar.querySelector(".label > span");
    const lead = bar.querySelector(".lead");
    const number = String(index + 1);
    const full = number + ". " + call.label;
    bar.title = full;
    bar.onclick = () => select(call.id);
    bar.onkeydown = (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const target = calls[index + (event.key === "ArrowLeft" ? -1 : 1)];
      if (target) select(target.id);
    };
    track.append(bar);
    return { call, bar, label, lead, number, full, fullWidth: 0, numberWidth: 0, start: Date.parse(call.timing.startedAt) - origin };
  });
  const pins = (run?.items ?? []).flatMap((item) => {
    if (item.kind !== "note") return [];
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "note-pin";
    pin.title = item.title;
    pin.dataset.focus = "pin:" + item.id;
    pin.setAttribute("aria-label", "Note, " + item.title);
    pin.onclick = () => select(item.id);
    track.append(pin);
    return [{ pin, time: Date.parse(item.at) - origin }];
  });
  if (!run?.items.length) {
    const empty = document.createElement("span");
    empty.className = "track-empty";
    empty.textContent = "No calls yet. The first one appears here.";
    track.append(empty);
  }
  const marker = document.createElement("i");
  marker.className = interrupted ? "cut-line" : "now-line";
  if (interrupted || live || !run) track.append(marker);
  let lastSpan = 0;
  let lastWidth = 0;
  function update(elapsed) {
    const width = track.clientWidth;
    if (!width) return;
    const span = live || !run ? Math.max(2e4, elapsed / 0.955) : Math.max(1, interrupted ? elapsed / 0.9 : elapsed);
    const scaleChanged = width !== lastWidth || span !== lastSpan;
    if (scaleChanged) updateRuler(span, width);
    lastSpan = span;
    lastWidth = width;
    for (const entry of bars) {
      const { call, bar, label, lead, full, number, start } = entry;
      if (!scaleChanged && call.timing.totalMs !== void 0) continue;
      const duration = call.timing.totalMs ?? Math.max(0, elapsed - start);
      if (scaleChanged) bar.style.left = start / span * 100 + "%";
      bar.style.width = duration / span * 100 + "%";
      lead.style.width = Math.min(100, (call.timing.firstTextMs ?? duration) / Math.max(1, duration) * 100) + "%";
      if (!entry.fullWidth) {
        label.textContent = full;
        entry.fullWidth = label.getBoundingClientRect().width;
        label.textContent = number;
        entry.numberWidth = label.getBoundingClientRect().width;
      }
      const available = bar.getBoundingClientRect().width - 14;
      const text = available >= entry.fullWidth ? full : available >= entry.numberWidth ? number : "";
      if (label.textContent !== text) label.textContent = text;
    }
    if (scaleChanged) {
      for (const { pin, time } of pins) pin.style.left = time / span * 100 + "%";
    }
    marker.style.left = elapsed / span * 100 + "%";
  }
  function updateRuler(span, width) {
    const target = Math.min(10, Math.max(5, Math.floor(width / 90)));
    const magnitude = 10 ** Math.floor(Math.log10(span / target));
    const step = [1, 2, 2.5, 5, 10].map((n) => n * magnitude).filter((n) => Math.floor(span / n) >= 4 && Math.floor(span / n) < 12).sort((a, b) => Math.abs(span / a - target) - Math.abs(span / b - target))[0] ?? span / target;
    ticks.forEach(({ tick, grid }, i) => {
      const time = i * step;
      tick.hidden = grid.hidden = time > span;
      if (tick.hidden) return;
      const text = Number((time / 1e3).toPrecision(5)) + " s";
      if (tick.textContent !== text) tick.textContent = text;
      tick.style.left = grid.style.left = time / span * 100 + "%";
      tick.style.transform = i === 0 ? "none" : time / span > 0.95 ? "translateX(-100%)" : "";
    });
  }
  return { element, update };
}

// src/viewer/viewer.ts
var css = `
:host{display:block;color-scheme:light;--band:oklch(0.285 0.052 220);--band-2:oklch(0.345 0.054 220);--band-line:oklch(0.43 0.05 220);--band-fg:oklch(0.97 0.008 215);--band-muted:oklch(0.82 0.03 215);--band-ink:oklch(0.22 0.05 215);--t-ok:oklch(0.80 0.11 168);--t-run:oklch(0.86 0.15 86);--t-bad:oklch(0.77 0.15 25);--t-idle:oklch(0.72 0.035 220);--t-cut:oklch(0.78 0.13 55);--bg:oklch(0.993 0.003 220);--side:oklch(0.966 0.008 220);--side-hover:oklch(0.94 0.012 220);--sunk:oklch(0.958 0.009 220);--line:oklch(0.895 0.012 220);--line-strong:oklch(0.80 0.018 220);--fg:oklch(0.25 0.03 225);--muted:oklch(0.46 0.03 225);--accent:oklch(0.46 0.085 220);--accent-soft:oklch(0.915 0.035 218);--ok:oklch(0.47 0.11 165);--run:oklch(0.48 0.115 66);--bad:oklch(0.49 0.185 27);--bad-soft:oklch(0.955 0.028 27);--cut:oklch(0.54 0.15 48);--cut-soft:oklch(0.955 0.035 62);--on-status:oklch(0.993 0.003 220);--j-key:oklch(0.44 0.12 240);--j-str:oklch(0.43 0.10 165);--j-num:oklch(0.50 0.13 60);--shadow:0 1px 2px oklch(0.25 0.03 225/.08),0 8px 24px -8px oklch(0.25 0.03 225/.22);--f-ui:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;--f-din:"DIN Alternate","Bahnschrift","DIN Next","Roboto Condensed","Arial Narrow",system-ui,sans-serif;--f-mono:ui-monospace,"SF Mono",SFMono-Regular,Menlo,"Cascadia Mono",Consolas,"Liberation Mono",monospace;--agent-trace-bg:var(--bg);--agent-trace-fg:var(--fg);--agent-trace-muted:var(--muted);--agent-trace-border:var(--line);--agent-trace-accent:var(--accent);--agent-trace-ok:var(--ok);--agent-trace-warn:var(--run);--agent-trace-bad:var(--bad);--agent-trace-code-bg:var(--sunk);--agent-trace-key:var(--j-key);--agent-trace-string:var(--j-str);--agent-trace-number:var(--j-num);--agent-trace-font:var(--f-ui);--agent-trace-mono:var(--f-mono);font:13px/1.45 var(--agent-trace-font);color:var(--agent-trace-fg);font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
:host([theme=dark]){color-scheme:dark;--band:oklch(0.262 0.046 220);--band-2:oklch(0.325 0.05 220);--band-line:oklch(0.41 0.048 220);--bg:oklch(0.192 0.02 225);--side:oklch(0.168 0.02 225);--side-hover:oklch(0.225 0.026 225);--sunk:oklch(0.235 0.024 225);--line:oklch(0.30 0.026 225);--line-strong:oklch(0.40 0.03 225);--fg:oklch(0.94 0.008 220);--muted:oklch(0.74 0.025 220);--accent:oklch(0.82 0.085 218);--accent-soft:oklch(0.31 0.05 220);--ok:oklch(0.80 0.12 168);--run:oklch(0.85 0.14 86);--bad:oklch(0.74 0.16 25);--bad-soft:oklch(0.27 0.06 27);--cut:oklch(0.80 0.13 58);--cut-soft:oklch(0.29 0.055 55);--j-key:oklch(0.80 0.09 235);--j-str:oklch(0.82 0.11 165);--j-num:oklch(0.85 0.12 80);--shadow:0 1px 2px oklch(0 0 0/.4),0 10px 28px -8px oklch(0 0 0/.6)}
@media(prefers-color-scheme:dark){:host(:not([theme=light])){color-scheme:dark;--band:oklch(0.262 0.046 220);--band-2:oklch(0.325 0.05 220);--band-line:oklch(0.41 0.048 220);--bg:oklch(0.192 0.02 225);--side:oklch(0.168 0.02 225);--side-hover:oklch(0.225 0.026 225);--sunk:oklch(0.235 0.024 225);--line:oklch(0.30 0.026 225);--line-strong:oklch(0.40 0.03 225);--fg:oklch(0.94 0.008 220);--muted:oklch(0.74 0.025 220);--accent:oklch(0.82 0.085 218);--accent-soft:oklch(0.31 0.05 220);--ok:oklch(0.80 0.12 168);--run:oklch(0.85 0.14 86);--bad:oklch(0.74 0.16 25);--bad-soft:oklch(0.27 0.06 27);--cut:oklch(0.80 0.13 58);--cut-soft:oklch(0.29 0.055 55);--j-key:oklch(0.80 0.09 235);--j-str:oklch(0.82 0.11 165);--j-num:oklch(0.85 0.12 80)}}
*{box-sizing:border-box}button,summary{font:inherit}.shell{background:var(--agent-trace-bg);border:1px solid var(--agent-trace-border);border-radius:8px;overflow:hidden;box-shadow:0 1px 2px color-mix(in srgb,var(--agent-trace-fg) 6%,transparent)}
.header{width:100%;border:0;background:transparent;color:inherit;padding:12px 14px 10px;display:flex;gap:8px;align-items:baseline;text-align:left;cursor:pointer}.header:hover,.call-row:hover,.note-summary:hover{background:color-mix(in srgb,var(--agent-trace-fg) 4%,transparent)}.header strong{font-size:14px}.run-state{align-self:center}.status.interrupted{color:var(--agent-trace-bad)}.summary,.meta,.why,.empty,.quiet{color:var(--agent-trace-muted)}.summary{font-size:12px}.strip{height:14px;display:flex;gap:1px;padding:0 14px 10px}.strip-button{min-width:3px;height:4px;border:0;border-radius:2px;background:var(--agent-trace-muted);padding:0;cursor:pointer}.strip-button.done{background:var(--agent-trace-ok)}.strip-button.running{background:var(--agent-trace-warn)}.strip-button.failed,.strip-button.too-large{background:var(--agent-trace-bad)}.strip-button.cancelled,.strip-button.starting{background:var(--agent-trace-muted)}
.timeline{border-top:1px solid var(--agent-trace-border);container-type:inline-size}.call{border-bottom:1px solid var(--agent-trace-border);scroll-margin-top:8px}.call-row{display:grid;grid-template-columns:24px minmax(0,1fr) auto;grid-template-areas:'number identity meta' '. why meta';gap:2px 8px;padding:10px 14px;width:100%;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer}.number{grid-area:number;font:12px/1.5 var(--agent-trace-mono);color:var(--agent-trace-muted)}.identity{grid-area:identity;min-width:0;display:flex;align-items:center;gap:8px}.title{font-weight:600;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.status{display:inline-flex;align-items:center;gap:5px;color:var(--agent-trace-muted);font-size:12px;white-space:nowrap}.dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}.status.done{color:var(--agent-trace-ok)}.status.running{color:var(--agent-trace-warn)}.status.failed,.status.too-large{color:var(--agent-trace-bad)}.status.running .dot{animation:pulse 1.4s ease-in-out infinite}.why{grid-area:why;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.call.open .why{white-space:normal}.meta{grid-area:meta;align-self:start;display:flex;gap:12px;font-size:12px;white-space:nowrap}.chevron{color:var(--agent-trace-muted);width:10px;text-align:center}
.panel{padding:0 14px 14px;container-type:inline-size}.columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);border:1px solid var(--agent-trace-border);border-radius:6px;overflow:hidden}.column{min-width:0;background:var(--agent-trace-bg)}.column+.column{border-left:1px solid var(--agent-trace-border)}.column-caption{height:32px;padding:8px 10px;color:var(--agent-trace-muted);font-size:11px;line-height:16px;letter-spacing:.04em;border-bottom:1px solid var(--agent-trace-border)}.answer-head{display:flex;justify-content:space-between;align-items:center}.answer-body{padding:10px;min-height:120px}.sent-section{border-bottom:1px solid var(--agent-trace-border)}.sent-section:last-child{border-bottom:0}.fold-summary,.technical>summary,.tool>summary,.nested>summary{list-style:none;cursor:pointer}.fold-summary::-webkit-details-marker,.technical>summary::-webkit-details-marker,.tool>summary::-webkit-details-marker,.nested>summary::-webkit-details-marker{display:none}.fold-summary{display:flex;align-items:center;gap:7px;padding:7px 10px;color:var(--agent-trace-muted);font-size:12px}.fold-summary:before,.technical>summary:before,.tool>summary:before,.nested>summary:before{content:'\u25B8';width:9px;color:var(--agent-trace-muted);flex:none}.sent-section[open]>.fold-summary:before,.technical[open]>summary:before,.tool[open]>summary:before,.nested[open]>summary:before{content:'\u25BE'}.fold-name{color:var(--agent-trace-fg);font-weight:600}.hint{font-size:11px}.copy{margin-left:auto;border:1px solid var(--agent-trace-border);border-radius:5px;background:transparent;color:inherit;padding:2px 7px;font-size:11px;cursor:pointer}.copy:hover,.show-all:hover{border-color:var(--agent-trace-accent);color:var(--agent-trace-accent)}.section-content{padding:0 10px 10px}.code{margin:0;padding:8px 9px;border:0;border-radius:5px;background:var(--agent-trace-code-bg);white-space:pre-wrap;overflow-wrap:anywhere;overflow-x:auto;font:12.5px/1.5 var(--agent-trace-mono);tab-size:2}.json-key{color:var(--agent-trace-key)}.json-string{color:var(--agent-trace-string)}.json-number{color:var(--agent-trace-number)}.json-punctuation{color:var(--agent-trace-muted)}.show-all{margin-top:6px;border:0;background:transparent;color:var(--agent-trace-accent);padding:0;font-size:12px;cursor:pointer}.caret{display:inline-block;width:7px;height:1.1em;background:var(--agent-trace-accent);vertical-align:-2px;margin-left:2px;animation:blink 1s steps(1) infinite}
.tools{padding:0 10px 9px}.tool{border-top:1px solid var(--agent-trace-border)}.tool:first-child{border-top:0}.tool>summary{display:flex;align-items:center;gap:6px;padding:6px 0;font-size:12px}.tool-state{margin-left:auto;color:var(--agent-trace-ok)}.tool-state.error{color:var(--agent-trace-bad)}.tool-content{display:grid;gap:7px;padding:0 0 8px}.tool-label{font-size:11px;color:var(--agent-trace-muted);margin-bottom:-4px}.error-answer{display:grid;gap:8px}.error-kind{color:var(--agent-trace-bad);font-size:12px;font-weight:600}.error-message{font-weight:600}.stderr{color:var(--agent-trace-muted)}
.technical{margin-top:8px;border-top:1px solid var(--agent-trace-border)}.technical>summary{display:flex;align-items:center;gap:6px;padding:9px 2px;color:var(--agent-trace-muted);font-size:12px}.technical-body{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 16px;padding:0 2px 4px}.detail{min-width:0}.detail-name{display:block;color:var(--agent-trace-muted);font-size:11px;margin-bottom:3px}.detail-value{overflow-wrap:anywhere}.detail-wide{grid-column:1/-1}.detail-head{display:flex;align-items:center}.detail-head .copy{margin-left:6px}.nested{grid-column:1/-1}.nested>summary{display:flex;gap:6px;align-items:center;color:var(--agent-trace-muted);font-size:12px;padding:4px 0}.nested .code{margin-top:4px}
.note{border-bottom:1px solid var(--agent-trace-border);background:color-mix(in srgb,var(--agent-trace-muted) 3%,transparent)}.note-summary{display:grid;grid-template-columns:24px fit-content(50%) minmax(0,1fr);gap:8px;padding:8px 14px;cursor:pointer;list-style:none}.note-summary::-webkit-details-marker{display:none}.note-dot{color:var(--agent-trace-muted)}.note-title{font-weight:500}.note-why{color:var(--agent-trace-muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.note-body{padding:0 14px 10px 46px}.loading,.empty{padding:18px}.error-box{margin:10px;padding:10px;border:1px solid color-mix(in srgb,var(--agent-trace-bad) 45%,var(--agent-trace-border));border-radius:6px;color:var(--agent-trace-bad)}
button:focus-visible,summary:focus-visible{outline:2px solid var(--agent-trace-accent);outline-offset:2px}@keyframes blink{50%{opacity:0}}@keyframes pulse{50%{opacity:.35;transform:scale(.75)}}
@container(max-width:639px){.call-row{grid-template-columns:24px minmax(0,1fr);grid-template-areas:'number identity' '. meta' '. why'}.meta{flex-wrap:wrap;gap:4px 12px}}@container(max-width:719px){.columns{grid-template-columns:1fr}.column+.column{border-left:0;border-top:1px solid var(--agent-trace-border)}.technical-body{grid-template-columns:1fr}.detail-wide{grid-column:auto}}
@media(max-width:560px){.header{display:block}.summary{display:block;margin-top:2px}.strip{padding-left:10px;padding-right:10px}.call-row{grid-template-columns:20px minmax(0,1fr);grid-template-areas:'number identity' '. why' '. meta';padding:9px 10px}.meta{white-space:normal;flex-wrap:wrap;gap:4px 10px;margin-top:3px}.panel{padding:0 10px 12px}.note-summary{grid-template-columns:20px minmax(0,1fr);padding:8px 10px}.note-why{grid-column:2}.note-body{padding:0 10px 9px 38px}}

:host([layout=page]){height:100dvh;overflow:hidden;background:var(--bg);font-size:14px;line-height:1.5}.page-shell{height:100%;display:flex;flex-direction:column;background:var(--bg);color:var(--fg)}.band{flex:none;background:var(--band);color:var(--band-fg);padding:8px 16px 10px}.band-top{display:flex;align-items:center;gap:18px;flex-wrap:wrap}.run-title{min-width:0;display:flex;align-items:center;gap:12px;flex:1}.mark{width:22px;height:18px;display:grid;gap:3px;flex:none}.mark i{display:block;height:4px;border-radius:2px;background:var(--t-ok)}.mark i:nth-child(2){width:75%;margin-left:25%;opacity:.7}.mark i:nth-child(3){width:45%;margin-left:50%;opacity:.45}.run-title h1{margin:0;font:700 20px/1.2 var(--f-din);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.run-meta{flex-basis:100%;margin:-10px 0 0 34px;color:var(--band-muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.run-meta b{color:var(--band-fg);font-weight:500}.run-pill,.call-pill{display:inline-flex;align-items:center;gap:7px;border-radius:999px;font:700 13px/1 var(--f-din);white-space:nowrap}.run-pill{height:26px;padding:0 10px;color:var(--t-idle);background:color-mix(in oklch,currentColor 16%,transparent);box-shadow:inset 0 0 0 1px color-mix(in oklch,currentColor 50%,transparent)}.run-pill.live{color:var(--t-run)}.run-pill.finished{color:var(--t-ok)}.run-pill.failed{color:var(--t-bad)}.run-pill.interrupted{color:var(--t-cut)}.pulse{position:relative;width:8px;height:8px;border-radius:50%;background:currentColor;flex:none}.live .pulse:after{content:"";position:absolute;inset:0;border-radius:50%;background:currentColor;animation:ping 1.6s ease-out infinite}.clock{font:700 22px/1 var(--f-din);white-space:nowrap}.clock small{font:400 12px var(--f-ui);color:var(--band-muted);margin-left:7px}.totals{display:flex;gap:24px;margin-left:auto}.totals div{display:flex;flex-direction:column}.totals span{font-size:11.5px;color:var(--band-muted)}.totals b{font:700 18px/1.2 var(--f-din)}.theme-btn{width:32px;height:32px;border:1px solid var(--band-line);border-radius:8px;background:transparent;color:inherit;cursor:pointer}.theme-btn:hover{background:var(--band-2)}.tl{margin-top:7px}.ruler{position:relative;height:18px}.tick{position:absolute;transform:translateX(-50%);font-size:11px;color:var(--band-muted)}.track{position:relative;height:32px;border-radius:7px;background:var(--band-2)}.grid{position:absolute;inset:0 auto 0 0;width:1px;background:var(--band-line);opacity:.55}.seg{position:absolute;top:3px;bottom:3px;min-width:6px;border:0;border-radius:4px;overflow:hidden;padding:0;cursor:pointer;background:var(--t-ok);color:var(--band-ink)}.seg.running,.seg.starting{background:var(--t-run)}.seg.failed{background:var(--t-bad)}.seg.cancelled{background:var(--t-idle)}.seg.interrupted{background:var(--t-cut)}.seg .lead{position:absolute;inset:0 auto 0 0;background:repeating-linear-gradient(135deg,color-mix(in oklch,currentColor 85%,transparent) 0 2px,color-mix(in oklch,currentColor 26%,transparent) 2px 6px)}.seg .label{position:relative;display:flex;align-items:center;gap:6px;height:100%;padding:0 7px;font-size:12px;font-weight:650;white-space:nowrap;overflow:hidden}.seg[aria-pressed=true]{box-shadow:0 0 0 2px var(--band),0 0 0 4px var(--band-fg);z-index:3}.note-pin{position:absolute;top:-5px;width:9px;height:9px;margin-left:-4px;transform:rotate(45deg);border:0;border-radius:1px;background:var(--band-fg);z-index:4;cursor:pointer}.now-line{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--t-run);z-index:3}.cut-line{position:absolute;top:-5px;bottom:-5px;border-left:2px dashed var(--t-cut);z-index:3}.legend{display:flex;justify-content:flex-end;gap:18px;margin-top:8px;color:var(--band-muted);font-size:11.5px}.legend i{display:inline-block;width:16px;height:9px;border-radius:2px;background:var(--t-ok);margin-right:5px}.legend .hatch{background:repeating-linear-gradient(135deg,var(--t-ok) 0 2px,transparent 2px 6px)}.legend .diamond{width:7px;height:7px;transform:rotate(45deg);background:var(--band-fg)}.failure-banner{flex:none;padding:9px 16px;border-bottom:1px solid var(--line);background:var(--bad-soft);display:flex;gap:9px;align-items:center}.failure-banner b{font-weight:650}.work{flex:1;min-height:0;display:grid;grid-template-columns:304px minmax(0,1fr)}.step-side{min-height:0;display:flex;flex-direction:column;background:var(--side);border-right:1px solid var(--line)}.step-head{padding:14px 18px 6px;font:700 15px var(--f-din)}.step-head small{font:400 12px var(--f-ui);color:var(--muted);margin-left:7px}.steps{flex:1;min-height:0;overflow:auto;padding:2px 8px 8px}.step{width:100%;display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:8px;align-items:center;padding:8px;border:0;border-radius:8px;background:transparent;color:inherit;text-align:left;cursor:pointer}.step:hover{background:var(--side-hover)}.step[aria-current=true]{background:var(--accent-soft)}.step-icon{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;color:var(--ok);font-weight:800}.step.running .step-icon,.step.starting .step-icon{color:var(--run)}.step.failed .step-icon{color:var(--bad)}.step.note .step-icon{color:var(--muted)}.step-copy{min-width:0}.step-title,.step-sub{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.step-title{font-size:13.5px;font-weight:650}.step-sub{font-size:12px;color:var(--muted)}.step-dur{font:700 13.5px var(--f-din);white-space:nowrap}.step.failed .step-dur{color:var(--bad)}.step-foot{padding:10px 18px 14px;border-top:1px solid var(--line);color:var(--muted);font-size:12px}.step-foot kbd,.jump kbd{padding:1px 5px;border:1px solid var(--line-strong);border-radius:4px;background:transparent;font:600 11px var(--f-ui)}.picker{display:none}.main{position:relative;min-width:0;min-height:0}.pane{height:100%;overflow:auto;padding:22px 28px 110px}.detail-top{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.badge{display:grid;place-items:center;min-width:28px;height:28px;padding:0 6px;border-radius:7px;background:var(--fg);color:var(--bg);font:700 16px var(--f-din)}.detail-title{margin:0;font:700 22px/1.2 var(--f-din)}.call-pill{height:24px;padding:0 9px;color:var(--muted);background:color-mix(in oklch,currentColor 13%,transparent)}.call-pill.done{color:var(--ok)}.call-pill.running,.call-pill.starting{color:var(--run)}.call-pill.failed{color:var(--bad)}.why-page{margin:6px 0 0;color:var(--muted);max-width:72ch}.ident{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin-top:12px}.tag{padding:3px 8px;border:1px solid var(--line-strong);border-radius:5px;font:600 12px var(--f-mono)}.dim{color:var(--muted)}.stats{display:flex;flex-wrap:wrap;gap:12px 30px;margin-top:16px;padding:14px 0 16px;border-block:1px solid var(--line)}.stats div{display:flex;flex-direction:column}.stats span{font-size:12px;color:var(--muted)}.stats b{font:700 17px var(--f-din)}.stats .quiet{font:400 13px var(--f-ui)}.split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);margin-top:18px}.split.stacked{grid-template-columns:1fr}.page-col{min-width:0;padding-right:28px}.page-col+.page-col{padding:0 0 0 28px;border-left:1px solid var(--line)}.stacked .page-col{padding:0}.stacked .page-col+.page-col{border-left:0;border-top:1px solid var(--line);padding:18px 0 0;margin-top:22px}.col-title{display:flex;align-items:center;gap:8px;margin-bottom:12px}.col-title h3{margin:0;font:700 16px var(--f-din)}.col-title small{color:var(--muted)}.page-block{margin-top:18px}.block-head{display:flex;align-items:center;margin-bottom:6px}.block-head h4{margin:0;font-size:13px}.block-head .copy{margin-left:auto}.page-answer{font-size:14.5px;line-height:1.62;white-space:pre-wrap;overflow-wrap:anywhere;max-width:70ch}.error-card{padding:14px;border-radius:10px;background:var(--bad-soft)}.error-card strong{color:var(--bad)}.error-card .error-message{margin-top:10px;font-size:15px}.technical.page-tech{margin-top:26px}.note-view{max-width:900px}.waiting-page{max-width:60ch;padding-top:28px}.waiting-page h2{margin:0;font:700 26px var(--f-din)}.waiting-page p{color:var(--muted);font-size:15px}.listen{display:inline-flex;align-items:center;gap:10px;margin-top:18px;padding:8px 14px;border-radius:999px;background:var(--sunk)}.jump{position:absolute;left:50%;bottom:40px;transform:translateX(-50%);height:38px;padding:0 14px;border:0;border-radius:999px;background:var(--band);color:var(--band-fg);font-weight:650;box-shadow:var(--shadow);cursor:pointer;z-index:20}.jump[hidden]{display:none}.page-loading{height:100%;display:grid;place-items:center;background:var(--bg);color:var(--muted)}
@keyframes ping{80%,100%{transform:scale(2.8);opacity:0}}
.band-timing{display:flex;align-items:center;gap:10px}
.run-title{flex:0 1 auto}
.band-top{row-gap:5px}
.run-meta{min-width:0;margin:0 0 0 34px}
.seg .label>span{flex:none;padding:1px 2px;border-radius:2px;background:inherit}
.seg{min-width:1px;--bar:var(--t-ok);background:var(--bar)}
.seg.running,.seg.starting{--bar:var(--t-run)}
.seg.failed{--bar:var(--t-bad)}.seg.cancelled{--bar:var(--t-idle)}
.seg .label>span:not(:empty){background:var(--bar)}
.seg .lead{background:repeating-linear-gradient(135deg,var(--bar) 0 2px,color-mix(in oklch,var(--bar) 28%,var(--band-2)) 2px 6px)}
.step-foot{margin:0}
.step-icon .status-icon{width:18px;height:18px}
.status-icon{width:15px;height:15px;display:inline-grid;place-items:center;flex:none;border-radius:50%;font:700 13px/1 var(--f-ui);font-style:normal}
.status-icon.done,.status-icon.failed{color:var(--bg);background:var(--ok)}
.status-icon.failed{background:var(--bad)}
.run-pill .status-icon{background:transparent;color:currentColor}
.status-icon.running{border:2px solid color-mix(in oklch,var(--run) 30%,transparent);border-top-color:var(--run);border-right-color:var(--run);animation:trace-spin .9s linear infinite}
.status-icon.starting{border:2px dotted var(--run)}
@keyframes trace-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.status-icon.running,.live .pulse:after{animation:none}}
.step.note .step-dur{font:400 12px var(--f-ui);color:var(--muted)}
.empty-steps{padding:4px 18px 12px;color:var(--muted);font-size:13px}
.track-empty{position:absolute;left:8px;top:6px;padding:0 5px;background:var(--band-2);color:var(--band-muted);font-size:12px}
.tick{white-space:nowrap}
.waiting-page p{margin:8px 0 0}
.live-dot{height:7px;width:7px;border-radius:50%;background:var(--run)}
.timeline-guide{margin-top:30px;padding-top:18px;border-top:1px solid var(--line);display:grid;gap:12px}
.timeline-guide h3{margin:0;font-size:13px}
.timeline-guide>div{display:grid;grid-template-columns:52px 1fr;gap:14px;align-items:center;font-size:13.5px;color:var(--muted)}
.timeline-guide b{font-weight:600;color:var(--fg)}
.sample{height:28px;display:grid;place-items:center;background:var(--band);border-radius:6px}
.sample::before{content:"";display:block}
.sample.bar::before{width:38px;height:14px;border-radius:3px;background:linear-gradient(to right,transparent 50%,var(--t-ok) 50%),repeating-linear-gradient(135deg,var(--t-ok) 0 2px,var(--band-2) 2px 6px)}
.sample.diamond::before{width:8px;height:8px;background:var(--band-fg);transform:rotate(45deg)}
.sample.now::before{width:2px;height:20px;background:var(--t-run)}
@media(max-width:820px){
  .band{padding-inline:12px}
  .band-top{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"title theme" "timing timing" "totals totals" "meta meta";gap:6px 12px}
  .run-title{grid-area:title}
  .run-title .mark{display:none}
  .theme-btn{grid-area:theme}
  .band-timing{grid-area:timing;justify-self:start}
  .run-meta{grid-area:meta;margin:0}
  .totals{grid-area:totals;margin:0;gap:22px}
  .totals b{font-size:16px}
  .clock{font-size:19px}
  .empty-steps{padding:10px 16px}
  .legend{display:none}.work{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}.step-side{position:relative;display:block;border-right:0;border-bottom:1px solid var(--line)}.step-head,.step-foot{display:none}.picker{display:grid;grid-template-columns:40px minmax(0,1fr) 40px;gap:4px;padding:6px 8px}.picker button{height:40px;border:0;border-radius:8px;background:transparent;color:inherit}.picker .pick-current{border:1px solid var(--line-strong);background:var(--bg);font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.steps{display:none;position:absolute;left:8px;right:8px;top:100%;z-index:30;max-height:60dvh;border:1px solid var(--line-strong);border-radius:10px;background:var(--side);box-shadow:var(--shadow)}.step-side.open .steps{display:block}.pane{padding:16px 16px 120px}.split{grid-template-columns:1fr}.page-col{padding:0}.page-col+.page-col{padding:18px 0 0;border-left:0;border-top:1px solid var(--line);margin-top:22px}.clock small{display:none}.run-title h1{font-size:19px}.jump{bottom:22px}}
`;
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== void 0) node.textContent = text;
  return node;
}
function pretty(value) {
  if (typeof value !== "string") return JSON.stringify(value, null, 2) ?? String(value);
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}
function parseJson(value) {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return void 0;
  }
}
function seconds(call, now = Date.now()) {
  const ms = call.timing.totalMs ?? Math.max(0, now - Date.parse(call.timing.startedAt));
  return `${(ms / 1e3).toFixed(1)} s`;
}
function callMs(call, now = Date.now()) {
  return call.timing.totalMs ?? Math.max(0, now - Date.parse(call.timing.startedAt));
}
function formatDuration(ms) {
  return ms < 100 ? Math.round(ms) + " ms" : (ms / 1e3).toFixed(1) + " s";
}
function formatClock(ms) {
  const tenths = Math.floor(ms / 100);
  return Math.floor(tenths / 600) + ":" + (tenths % 600 / 10).toFixed(1).padStart(4, "0");
}
function statusIcon(status) {
  const glyph = { done: "\u2713", failed: "\xD7", starting: "", running: "", cancelled: "\u2298", note: "\u25C7" };
  const icon = el("i", "status-icon " + status, glyph[status]);
  icon.setAttribute("aria-hidden", "true");
  return icon;
}
function active(call) {
  return call.status === "starting" || call.status === "running";
}
function formatTime(iso) {
  const value = new Date(iso);
  return Number.isNaN(value.valueOf()) ? "unknown" : value.toLocaleTimeString([], { hour12: false });
}
function eventName(value, index) {
  if (value && typeof value === "object" && "type" in value && typeof value.type === "string") return value.type;
  return `event ${index + 1}`;
}
function statusName(call) {
  return call.status === "failed" && call.error?.kind === "too-large" ? "too-large" : call.status;
}
function short(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return (text ?? "").replace(/\s+/g, " ").slice(0, 72) || "no input";
}
function copyButton(value, label = "Copy") {
  const button = el("button", "copy", label);
  button.type = "button";
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    await navigator.clipboard.writeText(value());
    button.textContent = "Copied";
    window.setTimeout(() => {
      button.textContent = label;
    }, 1200);
  });
  return button;
}
function highlightedJson(value) {
  const pre = el("pre", "code json");
  const text = pretty(value);
  const token = /"(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false|null)\b|[{}\[\],:]/g;
  let end = 0;
  for (const match of text.matchAll(token)) {
    const index = match.index ?? 0;
    pre.append(document.createTextNode(text.slice(end, index)));
    const raw = match[0];
    const className = raw.startsWith('"') ? /^\s*:/.test(text.slice(index + raw.length)) ? "json-key" : "json-string" : /^[{}\[\],:]$/.test(raw) ? "json-punctuation" : "json-number";
    pre.append(el("span", className, raw));
    end = index + raw.length;
  }
  pre.append(document.createTextNode(text.slice(end)));
  return pre;
}
function limitedCode(value, json = false, expansion) {
  const text = pretty(value);
  const lines = text.split("\n");
  const wrap = el("div");
  const render = (all) => {
    const shown = all ? text : lines.slice(0, 18).join("\n");
    const code = json ? highlightedJson(shown) : el("pre", "code", shown);
    wrap.replaceChildren(code);
    if (lines.length > 18) {
      const button = el("button", "show-all", all ? "Show first 18 lines" : `Show all (${lines.length} lines)`);
      button.type = "button";
      button.setAttribute("aria-expanded", String(all));
      button.addEventListener("click", () => {
        if (expansion) {
          if (all) expansion.expanded.delete(expansion.key);
          else expansion.expanded.add(expansion.key);
        }
        render(!all);
        wrap.querySelector("button")?.focus({ preventScroll: true });
      });
      if (expansion) button.dataset.focus = expansion.key + ":more";
      wrap.append(button);
    }
  };
  render(expansion?.expanded.has(expansion.key) ?? false);
  return wrap;
}
var AgentTraceElement = class extends HTMLElement {
  static observedAttributes = ["src", "run", "call", "theme", "collapsed", "layout"];
  #root = this.attachShadow({ mode: "open" });
  #data;
  #loadError = "";
  #openCalls = /* @__PURE__ */ new Set();
  #defaultedCalls = /* @__PURE__ */ new Set();
  #openInitialized = false;
  #selectedCall;
  #headers = {};
  #controller;
  #retry;
  #timer;
  #waiting = false;
  #selectedItem;
  #followLive = true;
  #pausedByScroll = false;
  #splitStacked = false;
  #expanded = /* @__PURE__ */ new Set();
  #disclosures = /* @__PURE__ */ new Map();
  #updateTimeline;
  #watchSize = new ResizeObserver(() => this.#tick());
  #waitingSince = Date.now();
  #scrollTop = 0;
  #lastActivity = 0;
  // Set when the live route says the writer stopped without a run.end line.
  #interrupted = false;
  get headers() {
    return { ...this.#headers };
  }
  set headers(value) {
    this.#headers = { ...value };
    if (this.isConnected) void this.#load();
  }
  get src() {
    return this.getAttribute("src") ?? "/agent-trace";
  }
  set src(value) {
    this.setAttribute("src", value);
  }
  get run() {
    return this.getAttribute("run") ?? "";
  }
  set run(value) {
    value ? this.setAttribute("run", value) : this.removeAttribute("run");
  }
  get call() {
    return this.getAttribute("call") ?? "";
  }
  set call(value) {
    value ? this.setAttribute("call", value) : this.removeAttribute("call");
  }
  get theme() {
    return this.getAttribute("theme") ?? "auto";
  }
  set theme(value) {
    this.setAttribute("theme", value);
  }
  get collapsed() {
    return this.hasAttribute("collapsed");
  }
  set collapsed(value) {
    value ? this.setAttribute("collapsed", "") : this.removeAttribute("collapsed");
  }
  get layout() {
    return this.getAttribute("layout") ?? "stack";
  }
  set layout(value) {
    this.setAttribute("layout", value);
  }
  constructor() {
    super();
    this.addEventListener("keydown", (event) => {
      if (event.key.toLowerCase() !== "l" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.layout !== "page" || !this.#following() || this.#followLive) return;
      event.preventDefault();
      this.#jumpLive();
    });
  }
  connectedCallback() {
    if (Object.hasOwn(this, "headers")) {
      this.#headers = { ...this.headers };
      Reflect.deleteProperty(this, "headers");
    }
    this.#watchSize.observe(this);
    void this.#load();
  }
  disconnectedCallback() {
    this.#watchSize.disconnect();
    this.#stopLive();
  }
  attributeChangedCallback(name, oldValue, value) {
    if (!this.isConnected || oldValue === value) return;
    if (name === "src" || name === "run") void this.#load();
    else if (name === "call") {
      const call = this.#chooseSelectedCall();
      if (call) {
        this.#selectedItem = call;
        this.#followLive = false;
        this.#pausedByScroll = false;
        this.#render();
        this.#scrollToCall(call);
      }
    } else this.#render();
  }
  // Reloads the current run, for example after the host learns that new work was written.
  refresh() {
    return this.#load(true);
  }
  async #load(keep = false) {
    this.#stopLive();
    this.#loadError = "";
    this.#interrupted = false;
    if (!keep) {
      this.#waiting = false;
      this.#waitingSince = Date.now();
      this.#expanded.clear();
      this.#disclosures.clear();
      this.#data = void 0;
      this.#openCalls.clear();
      this.#defaultedCalls.clear();
      this.#openInitialized = false;
      this.#selectedCall = void 0;
      this.#selectedItem = void 0;
      this.#followLive = !this.call;
      this.#pausedByScroll = false;
    }
    if (!this.#waiting) this.#render();
    this.#controller = new AbortController();
    const options = { headers: this.#headers, signal: this.#controller.signal, cache: "no-store" };
    try {
      let id = this.run;
      if (!id) {
        const response2 = await fetch(`${this.src}/runs?limit=1`, options);
        if (!response2.ok) throw new Error(`Could not load runs (${response2.status})`);
        const runs = await response2.json();
        if (options.signal.aborted) return;
        id = runs[0]?.id ?? "";
      }
      if (!id) {
        this.#data = { v: 1, id: "", label: "No runs", startedAt: "", items: [] };
        this.#render();
        return;
      }
      const url = `${this.src}/runs/${encodeURIComponent(id)}`;
      const response = await fetch(url, options);
      if (options.signal.aborted) return;
      if (response.status === 404 && this.run) {
        const alreadyWaiting = this.#waiting;
        this.#waiting = true;
        this.#data = void 0;
        if (alreadyWaiting) this.#tick();
        else this.#render();
        this.#retry = window.setTimeout(() => void this.#load(true), 1e3);
        return;
      }
      if (!response.ok) throw new Error(`Could not load run (${response.status})`);
      const run = await response.json();
      if (options.signal.aborted) return;
      this.#data = run;
      this.#waiting = false;
      this.#chooseOpenCalls();
      const selectedCall = this.#chooseSelectedCall();
      if (selectedCall) this.#selectedItem = selectedCall;
      else if (this.layout === "page" && (this.#followLive || !this.#selectedItem)) this.#selectedItem = this.#liveTarget()?.id ?? run.items.at(-1)?.id;
      this.#render();
      if (selectedCall) this.#scrollToCall(selectedCall);
      this.dispatchEvent(new CustomEvent("run-loaded", {
        bubbles: true,
        composed: true,
        detail: { runId: run.id, label: run.label }
      }));
      if (this.#following()) {
        this.#timer = window.setInterval(() => this.#tick(), 1e3);
        void this.#stream(url + "/live", options.signal, true);
      }
    } catch (error) {
      if (options.signal.aborted) return;
      this.#loadError = error instanceof Error ? error.message : String(error);
      this.#render();
    }
  }
  #chooseOpenCalls() {
    const calls = this.#data?.items.filter((item) => item.kind === "call") ?? [];
    for (const call of calls) {
      if (!this.#defaultedCalls.has(call.id)) {
        if (call.status === "failed" || call.status === "running" || call.status === "starting") this.#openCalls.add(call.id);
        this.#defaultedCalls.add(call.id);
      }
    }
    if (!this.#openInitialized) {
      const last = calls.at(-1);
      if (last) this.#openCalls.add(last.id);
      this.#openInitialized = true;
    }
  }
  #chooseSelectedCall() {
    const id = this.call;
    if (!id) {
      this.#selectedCall = void 0;
      return;
    }
    if (!this.#data || id === this.#selectedCall) return;
    this.#selectedCall = id;
    if (!this.#data.items.some((item) => item.kind === "call" && item.id === id)) return;
    this.#openCalls.add(id);
    return id;
  }
  #scrollToCall(id) {
    queueMicrotask(() => this.#root.getElementById(`call-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }
  #hasActiveCall() {
    return this.#data?.items.some((item) => item.kind === "call" && (item.status === "starting" || item.status === "running")) ?? false;
  }
  // A run is followed while a call is active, or while it promised a run.end that has not arrived.
  #following() {
    if (this.#interrupted || this.#data?.endedAt) return false;
    if (this.#hasActiveCall()) return true;
    return Boolean(this.#data?.ends && this.#data.endedAt === void 0 && !this.#interrupted);
  }
  #ended(end) {
    if (!this.#data) return;
    if (end.endedAt !== void 0) this.#data.endedAt = end.endedAt;
    if (end.interrupted) this.#interrupted = true;
    this.#stopLive();
    this.#render();
    this.dispatchEvent(new CustomEvent("run-ended", {
      bubbles: true,
      composed: true,
      detail: { runId: this.#data.id, ...end.endedAt === void 0 ? {} : { endedAt: end.endedAt }, ...end.interrupted ? { interrupted: true } : {} }
    }));
  }
  async #stream(url, signal, retry) {
    let received = false;
    try {
      const response = await fetch(url, { headers: this.#headers, signal, cache: "no-store" });
      if (!response.ok || !response.body) throw new Error("Could not open live stream");
      await readEvents(response.body, (event, data) => {
        if (signal.aborted || !this.#data) return;
        received = true;
        if (event === "end") {
          this.#ended(JSON.parse(data));
          return;
        }
        if (event === "run") this.#data = JSON.parse(data);
        else if (event === "call" || event === "note") {
          const item = JSON.parse(data);
          const index = this.#data.items.findIndex((existing) => existing.id === item.id);
          if (index < 0) this.#data.items.push(item);
          else this.#data.items[index] = item;
        } else return;
        this.#chooseOpenCalls();
        if (this.layout === "page" && this.#followLive) {
          this.#selectedItem = this.#liveTarget()?.id ?? this.#data.items.at(-1)?.id;
        }
        this.#render();
        if (!this.#following()) this.#stopLive();
      });
    } catch {
    }
    if (signal.aborted) return;
    if ((retry || received) && this.#following()) this.#retry = window.setTimeout(() => void this.#stream(url, signal, false), 2e3);
    else this.#stopLive();
  }
  #stopLive() {
    this.#controller?.abort();
    this.#controller = void 0;
    window.clearTimeout(this.#retry);
    if (this.#timer !== void 0) window.clearInterval(this.#timer);
    this.#timer = void 0;
  }
  #render() {
    const style = el("style");
    style.textContent = css;
    if (this.layout === "page") {
      this.#renderPage(style);
      return;
    }
    if (this.#waiting) {
      const shell2 = el("div", "shell");
      shell2.append(el("div", "loading", `Waiting for run ${this.run}`));
      this.#root.replaceChildren(style, shell2);
      return;
    }
    if (this.#loadError) {
      const shell2 = el("div", "shell");
      shell2.append(el("div", "loading", "Could not load traces"), el("div", "error-box", this.#loadError));
      this.#root.replaceChildren(style, shell2);
      return;
    }
    if (!this.#data) {
      const shell2 = el("div", "shell");
      shell2.append(el("div", "loading", "Loading traces"));
      this.#root.replaceChildren(style, shell2);
      return;
    }
    const run = this.#data;
    const calls = run.items.filter((item) => item.kind === "call");
    const notes = run.items.filter((item) => item.kind === "note");
    const totalMs = calls.reduce((sum, call) => sum + callMs(call), 0);
    const costs = calls.map((call) => call.costUsd).filter((value) => value !== void 0);
    const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const summary = el("span", "summary", [count(calls.length, "call"), count(notes.length, "note")].join(" \xB7 ") + " \xB7 ");
    summary.append(el("span", "stack-elapsed", `${(totalMs / 1e3).toFixed(1)} s`));
    if (costs.length) summary.append(` \xB7 $${costs.reduce((sum, value) => sum + value, 0).toFixed(4)}`);
    const header = el("button", "header");
    header.type = "button";
    header.setAttribute("aria-expanded", String(!this.collapsed));
    header.append(el("strong", "", run.label));
    const runState = this.#controller && this.#following() ? "running" : this.#interrupted ? "interrupted" : "";
    if (runState) {
      const state = el("span", `status run-state ${runState}`);
      state.append(el("span", "dot"), document.createTextNode(runState));
      header.append(state);
    }
    header.append(summary);
    header.addEventListener("click", () => {
      this.collapsed = !this.collapsed;
    });
    const shell = el("section", "shell");
    shell.append(header);
    if (this.collapsed) {
      this.#root.replaceChildren(style, shell);
      return;
    }
    if (calls.length) {
      const strip = el("div", "strip");
      strip.setAttribute("aria-label", "Call durations");
      for (const call of calls) {
        const segment = el("button", `strip-button ${statusName(call)}`);
        segment.type = "button";
        segment.dataset.id = call.id;
        segment.style.flexGrow = String(Math.max(callMs(call), 1));
        segment.title = `${call.label}: ${seconds(call)}`;
        segment.setAttribute("aria-label", `Open ${call.label}`);
        segment.addEventListener("click", () => {
          this.#openCalls.add(call.id);
          this.#render();
          queueMicrotask(() => this.#root.getElementById(`call-${call.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
        });
        strip.append(segment);
      }
      shell.append(strip);
    }
    const timeline = el("div", "timeline");
    if (!run.items.length) timeline.append(el("div", "empty", "No calls or notes in this run."));
    let callNumber = 0;
    for (const item of run.items) {
      if (item.kind === "note") timeline.append(this.#noteRow(item));
      else {
        callNumber += 1;
        timeline.append(this.#callBlock(item, callNumber));
      }
    }
    shell.append(timeline);
    this.#root.replaceChildren(style, shell);
  }
  #elapsed(now) {
    if (!this.#data) return Math.max(0, now - this.#waitingSince);
    const start = Date.parse(this.#data.startedAt);
    if (!Number.isFinite(start)) return 0;
    const end = this.#data.endedAt ? Date.parse(this.#data.endedAt) : this.#following() ? now : this.#lastActivity;
    return Math.max(0, end - start);
  }
  #tick() {
    const now = Date.now();
    const elapsed = this.#elapsed(now);
    if (this.layout === "page") {
      this.#updateTimeline?.(elapsed);
      const liveClock = this.#following() || this.#waiting;
      for (const node of this.#root.querySelectorAll(".clock-value,.listen-time")) {
        const value = liveClock ? formatClock(elapsed) : formatDuration(elapsed);
        if (node.textContent !== value) node.textContent = value;
      }
    }
    const calls = this.#data?.items.filter((item) => item.kind === "call") ?? [];
    for (const call of calls.filter(active)) {
      const ms = callMs(call, now);
      const id = CSS.escape(call.id);
      for (const node of this.#root.querySelectorAll(`[data-duration="${id}"]`)) {
        node.textContent = this.layout === "page" ? formatDuration(ms) : seconds(call, now);
      }
      const strip = this.#root.querySelector(`.strip-button[data-id="${id}"]`);
      if (strip) {
        strip.style.flexGrow = String(Math.max(ms, 1));
        strip.title = call.label + ": " + seconds(call, now);
      }
    }
    const total = this.#root.querySelector(".stack-elapsed");
    if (total) total.textContent = (calls.reduce((sum, call) => sum + callMs(call, now), 0) / 1e3).toFixed(1) + " s";
  }
  #renderPage(style) {
    const root = this.#root;
    const oldPane = root.querySelector(".pane");
    const oldSteps = root.querySelector(".steps");
    const sameRun = oldPane?.dataset.run === (this.#data?.id ?? this.run);
    const sameItem = sameRun && oldPane?.dataset.item === (this.#selectedItem ?? "");
    const top = sameItem ? oldPane.scrollTop : 0;
    const stepsTop = sameRun ? oldSteps?.scrollTop ?? 0 : 0;
    const pickerOpen = sameItem && root.querySelector(".step-side.open");
    const focus = root.activeElement?.dataset.focus;
    if (sameRun) {
      for (const section of root.querySelectorAll("details[data-section]")) {
        this.#disclosures.set(section.dataset.section, section.open);
      }
    }
    this.#updateTimeline = void 0;
    if (this.#loadError) {
      const shell2 = el("div", "page-loading");
      shell2.append(el("div", "error-box", this.#loadError));
      root.replaceChildren(style, shell2);
      return;
    }
    const run = this.#data;
    const shell = el("div", "page-shell");
    this.#lastActivity = (run?.items ?? []).reduce((last, item2) => {
      const t = item2.kind === "note" ? Date.parse(item2.at) : Date.parse(item2.timing.startedAt) + (item2.timing.totalMs ?? item2.timing.firstTextMs ?? 0);
      return Math.max(last, t);
    }, Date.parse(run?.startedAt ?? "") || 0);
    shell.append(this.#pageBand(run));
    const failed = run?.items.filter((item2) => item2.kind === "call" && item2.status === "failed").at(-1);
    if (run && failed?.kind === "call") {
      const banner = el("div", "failure-banner");
      const later = run.items.some((item2) => item2.kind === "call" && Date.parse(item2.timing.startedAt) > Date.parse(failed.timing.startedAt));
      const message = failed.error?.message ?? "The agent call failed.";
      const explanation = this.#following() ? "" : later ? "Later calls still ran." : "No call ran after it.";
      const body = el("span");
      body.append(el("strong", "", `Call ${this.#callNumber(failed.id)} failed: `), message);
      if (explanation) body.append((/[.!?]$/.test(message) ? " " : ". ") + explanation);
      banner.append(statusIcon("failed"), body);
      shell.append(banner);
    }
    const item = run?.items.find((entry) => entry.id === this.#selectedItem) ?? run?.items.at(-1);
    this.#selectedItem = item?.id;
    const detail = item ? item.kind === "call" ? this.#pageCall(item) : this.#pageNote(item) : this.#emptyRun();
    shell.append(this.#work(detail));
    const nextPane = shell.querySelector(".pane");
    const pane = oldPane ?? nextPane;
    if (oldPane) {
      oldPane.replaceChildren(...nextPane.childNodes);
      nextPane.replaceWith(oldPane);
    } else {
      pane.addEventListener("scroll", () => this.#paneScrolled(pane), { passive: true });
    }
    pane.dataset.run = run?.id ?? this.run;
    pane.dataset.item = item?.id ?? "";
    pane.dataset.focus = "pane";
    if (pickerOpen) shell.querySelector(".step-side")?.classList.add("open");
    for (const section of shell.querySelectorAll("details[data-region]")) {
      const key = JSON.stringify([item?.id, section.dataset.region]);
      section.dataset.section = key;
      if (this.#disclosures.has(key)) section.open = this.#disclosures.get(key);
    }
    for (const node of shell.querySelectorAll("button,summary")) {
      if (node.dataset.focus) continue;
      const region = node.closest("[data-region]")?.dataset.region;
      node.dataset.focus = JSON.stringify([
        pane.contains(node) ? item?.id : "",
        region,
        node.tagName,
        node.dataset.id ?? node.className,
        node.className ? "" : node.getAttribute("aria-label")
      ]);
    }
    root.replaceChildren(style, shell);
    this.#tick();
    if (sameRun && focus) root.querySelector(`[data-focus="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    shell.querySelector(".steps").scrollTop = stepsTop;
    pane.scrollTop = top;
    if (this.#followLive && this.#following()) {
      const caret = pane.querySelector(".caret");
      if (caret) {
        const delta = caret.getBoundingClientRect().bottom - pane.getBoundingClientRect().bottom + 24;
        if (delta > 0) pane.scrollTop += delta;
      }
    }
    this.#scrollTop = pane.scrollTop;
  }
  #paneScrolled(pane) {
    const top = pane.scrollTop;
    const previous = this.#scrollTop;
    this.#scrollTop = top;
    if (previous === top || !this.#following()) return;
    const bottom = pane.scrollHeight - pane.clientHeight - top <= 2;
    if (!bottom && top < previous && this.#followLive) {
      this.#pausedByScroll = true;
      this.#followLive = false;
    } else if (bottom && this.#pausedByScroll) {
      this.#pausedByScroll = false;
      this.#followLive = true;
      const latest = this.#liveTarget();
      if (latest && latest.id !== this.#selectedItem) {
        this.#selectedItem = latest.id;
        this.#render();
        return;
      }
    } else return;
    const jump = this.#root.querySelector(".jump");
    if (jump) jump.hidden = this.#followLive;
  }
  #pageBand(run) {
    const band = el("header", "band");
    const top = el("div", "band-top");
    const title = el("div", "run-title");
    const mark = el("span", "mark");
    mark.append(el("i"), el("i"), el("i"));
    title.append(mark, el("h1", "", run?.label ?? (this.#waiting ? `Run ${this.run}` : "agent-trace")));
    const waiting = !run || !run.items.length && this.#following();
    const statusName2 = waiting ? "waiting" : this.#following() ? "live" : this.#interrupted ? "interrupted" : run.items.some((item) => item.kind === "call" && item.status === "failed") ? "failed" : "finished";
    const status = el("span", `run-pill ${statusName2}`);
    if (statusName2 === "live" || statusName2 === "waiting") status.append(el("i", "pulse"));
    else status.append(statusIcon(statusName2 === "finished" ? "done" : "failed"));
    status.append(document.createTextNode(statusName2[0].toUpperCase() + statusName2.slice(1)));
    const clock = el("div", "clock");
    clock.append(el("span", "clock-value"));
    if (run?.endedAt) clock.append(el("small", "", `ended ${formatTime(run.endedAt)}`));
    const calls = run?.items.filter((item) => item.kind === "call") ?? [];
    const totals = el("div", "totals");
    const running = calls.filter((call) => call.status === "running" || call.status === "starting").length;
    const failed = calls.filter((call) => call.status === "failed").length;
    const usage = calls.reduce((sum, call) => sum + (call.usage?.input ?? 0) + (call.usage?.output ?? 0), 0);
    const cost = calls.reduce((sum, call) => sum + (call.costUsd ?? 0), 0);
    const total = (label, value) => {
      const box = el("div");
      box.append(el("span", "", label), el("b", "", value));
      return box;
    };
    totals.append(total("Calls", `${calls.length}${running ? `, ${running} running` : failed ? `, ${failed} failed` : ""}`));
    if (!waiting) {
      const missing = this.#following() ? "pending" : "not reported";
      totals.append(total("Tokens", calls.some((call) => call.usage) ? usage.toLocaleString() : missing));
      totals.append(total("Cost", calls.some((call) => call.costUsd != null) ? "$" + cost.toFixed(4) : missing));
    }
    const theme = el("button", "theme-btn", this.#effectiveTheme() === "dark" ? "\u2600" : "\u263E");
    theme.type = "button";
    theme.setAttribute("aria-label", this.#effectiveTheme() === "dark" ? "Switch to the light theme" : "Switch to the dark theme");
    theme.addEventListener("click", () => {
      this.theme = this.#effectiveTheme() === "dark" ? "light" : "dark";
    });
    const timing = el("div", "band-timing");
    timing.append(status, clock);
    top.append(title, timing, totals, theme);
    const meta = el("p", "run-meta");
    if (run) {
      meta.append(document.createTextNode("run "), el("b", "", run.id), document.createTextNode(`   started ${formatTime(run.startedAt)}`));
      for (const [key, value] of Object.entries(run.meta ?? {})) meta.append(document.createTextNode(`   ${key} `), el("b", "", value));
    } else meta.textContent = "Waiting for trace data";
    top.append(meta);
    band.append(top);
    band.append(this.#timeline(run));
    return band;
  }
  #effectiveTheme() {
    if (this.theme === "light" || this.theme === "dark") return this.theme;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  #timeline(run) {
    const timeline = pageTimeline(run, this.#selectedItem, this.#following(), this.#interrupted, (id) => {
      this.#select(id, false);
      const key = (this.#data?.items.find((item) => item.id === id)?.kind === "note" ? "pin:" : "bar:") + id;
      this.#root.querySelector(`[data-focus="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    });
    this.#updateTimeline = timeline.update;
    return timeline.element;
  }
  #work(detail) {
    const work = el("div", "work");
    const side = el("nav", "step-side");
    side.setAttribute("aria-label", "Steps of this run");
    const items = this.#data?.items ?? [];
    const head = el("div", "step-head", "Steps");
    if (items.length) head.append(el("small", "", `${items.length} total`));
    const picker = el("div", "picker");
    const prev = el("button", "", "\u2039");
    prev.type = "button";
    prev.disabled = this.#selectedIndex() <= 0;
    prev.setAttribute("aria-label", "Previous step");
    prev.addEventListener("click", () => this.#selectRelative(-1, false));
    const current = el("button", "pick-current", items.find((item) => item.id === this.#selectedItem)?.kind === "call" ? `${this.#callNumber(this.#selectedItem ?? "")}. ${items.find((item) => item.id === this.#selectedItem)?.label ?? ""}` : items.find((item) => item.id === this.#selectedItem)?.kind === "note" ? items.find((item) => item.id === this.#selectedItem).title : "Waiting for a step");
    current.type = "button";
    current.addEventListener("click", () => side.classList.toggle("open"));
    const next = el("button", "", "\u203A");
    next.type = "button";
    next.disabled = this.#selectedIndex() >= items.length - 1;
    next.setAttribute("aria-label", "Next step");
    next.addEventListener("click", () => this.#selectRelative(1, false));
    picker.append(prev, current, next);
    const steps = el("div", "steps");
    let number = 0;
    for (const item of items) {
      if (item.kind === "call") number += 1;
      const button = el("button", `step ${item.kind === "note" ? "note" : item.status}`);
      button.type = "button";
      button.dataset.id = item.id;
      button.setAttribute("aria-current", String(item.id === this.#selectedItem));
      const icon = el("span", "step-icon");
      icon.append(statusIcon(item.kind === "note" ? "note" : item.status));
      const copy = el("span", "step-copy");
      copy.append(el("span", "step-title", item.kind === "note" ? item.title : `${number}. ${item.label}`), el("span", "step-sub", item.kind === "note" ? item.why ?? "note from your app" : item.status === "failed" ? `failed, ${item.error?.kind ?? "error"}` : `${item.cli}, ${item.model.used ?? item.model.asked ?? "model unknown"}`));
      const duration = el("span", "step-dur", item.kind === "note" ? "note" : formatDuration(callMs(item)));
      if (item.kind === "call" && active(item)) duration.dataset.duration = item.id;
      button.append(icon, copy, duration);
      button.addEventListener("click", () => this.#select(item.id, true));
      button.addEventListener("keydown", (event) => this.#stepKeys(event));
      steps.append(button);
    }
    const foot = el("p", "step-foot");
    foot.append(document.createTextNode("Move with "), el("kbd", "", "Up"), document.createTextNode(" "), el("kbd", "", "Down"));
    side.append(head);
    if (items.length) side.append(picker, steps, foot);
    else {
      side.append(el("div", "empty-steps", "Steps appear here as your app runs them"));
      side.append(steps);
    }
    const main = el("main", "main");
    const pane = el("div", "pane");
    pane.tabIndex = -1;
    pane.append(detail);
    main.append(pane);
    const jump = el("button", "jump", "Jump to live  L");
    jump.type = "button";
    jump.hidden = !this.#following() || !this.#liveTarget() || this.#followLive;
    jump.addEventListener("click", () => this.#jumpLive());
    main.append(jump);
    work.append(side, main);
    return work;
  }
  #emptyRun() {
    const box = el("div", "waiting-page");
    if (!this.#waiting && !this.#data) {
      box.append(el("h2", "", "Loading this run"));
      return box;
    }
    if (this.#data && !this.#following()) {
      box.append(el("h2", "", "No steps recorded"));
      return box;
    }
    const intro = this.#waiting ? `Listening for run "${this.run}" to start.` : `The run "${this.#data?.label}" has started, but your app has not called an agent yet.`;
    box.append(
      el("h2", "", this.#waiting ? "Waiting for this run" : "Waiting for the first call"),
      el("p", "", intro + " The first call opens here the moment it starts, and this page follows it while it answers.")
    );
    const listen = el("div", "listen");
    listen.append(el("i", "live-dot"), "Listening for ", el("b", "listen-time"));
    const guide = el("div", "timeline-guide");
    guide.append(el("h3", "", "How to read the timeline above"));
    for (const [sample, title, explanation] of [
      ["bar", "One bar per call, ", "as wide as the call was long. The hatched part is the wait before the first text."],
      ["diamond", "A diamond is a note: ", "a step your own app recorded between calls."],
      ["now", "The yellow line is now. ", "It moves until the run ends."]
    ]) {
      const row = el("div");
      const tile = el("span", "sample " + sample);
      tile.setAttribute("aria-hidden", "true");
      const description = el("span");
      description.append(el("b", "", title), explanation);
      row.append(tile, description);
      guide.append(row);
    }
    box.append(listen, guide);
    return box;
  }
  #pageCall(call) {
    const view = el("article");
    const top = el("div", "detail-top");
    top.dataset.region = "heading";
    const pill = el("span", "call-pill " + call.status);
    pill.append(statusIcon(call.status), call.status[0].toUpperCase() + call.status.slice(1));
    top.append(el("span", "badge", String(this.#callNumber(call.id))), el("h2", "detail-title", call.label), pill);
    const toggle = el("button", "copy", this.#splitStacked ? "Side by side" : "Stack");
    toggle.type = "button";
    toggle.style.marginLeft = "auto";
    toggle.addEventListener("click", () => {
      this.#splitStacked = !this.#splitStacked;
      this.#render();
    });
    top.append(toggle);
    view.append(top);
    if (call.why) view.append(el("p", "why-page", call.why));
    const ident = el("div", "ident");
    ident.append(el("span", "tag", call.cli), el("code", "", call.model.used ?? call.model.asked ?? "model unknown"));
    if (call.model.asked && call.model.asked !== call.model.used) ident.append(el("span", "dim", `asked for ${call.model.asked}`));
    ident.append(el("span", "dim", `started ${formatTime(call.timing.startedAt)}`));
    view.append(ident, this.#stats(call));
    const split = el("div", `split${this.#splitStacked ? " stacked" : ""}`);
    split.append(this.#sentColumn(call), this.#answerColumn(call));
    view.append(split);
    const tech = this.#technical(call);
    tech.classList.add("page-tech");
    view.append(tech);
    return view;
  }
  #stats(call) {
    const stats = el("div", "stats");
    const entry = (name, value, quiet = false) => {
      const box = el("div");
      box.append(el("span", "", name), el("b", quiet ? "quiet" : "", value));
      return box;
    };
    const running = active(call) && !this.#interrupted;
    const missing = running ? "pending" : "not reported";
    const duration = entry(running ? "running for" : "duration", formatDuration(callMs(call)));
    if (running) duration.querySelector("b").dataset.duration = call.id;
    stats.append(duration, entry("first text", call.timing.firstTextMs == null ? missing : formatDuration(call.timing.firstTextMs), call.timing.firstTextMs == null));
    for (const [label, value] of [
      ["tokens in", call.usage?.input],
      [running ? "tokens out so far" : "tokens out", call.usage?.output],
      ["cache read", call.usage?.cacheRead]
    ]) stats.append(entry(label, value?.toLocaleString() ?? missing, value == null));
    stats.append(entry("cost", call.costUsd == null ? running ? "when the call ends" : missing : "$" + call.costUsd.toFixed(4), call.costUsd == null));
    return stats;
  }
  #sentColumn(call) {
    const col = el("section", "page-col sent");
    const title = el("div", "col-title");
    title.append(el("h3", "", "Sent"), el("small", "", [call.sent.system ? "system" : "", "input", call.tools.length ? `${call.tools.length} tools` : ""].filter(Boolean).join(", ")));
    col.append(title);
    if (call.sent.system) col.append(this.#pageBlock("System", call.sent.system, false));
    col.append(this.#pageBlock("Input", call.sent.input, parseJson(call.sent.input) !== void 0));
    if (call.tools.length) col.append(this.#tools(call.tools));
    return col;
  }
  #expansion(section) {
    return { key: JSON.stringify([this.#selectedItem, section]), expanded: this.#expanded };
  }
  #pageBlock(name, value, json) {
    const block = el("section", "page-block");
    block.dataset.region = name;
    const head = el("div", "block-head");
    head.append(el("h4", "", name), copyButton(() => typeof value === "string" ? value : pretty(value)));
    block.append(head, limitedCode(value, json, this.#expansion(name)));
    return block;
  }
  #answerColumn(call) {
    const col = el("section", "page-col answer");
    const title = el("div", "col-title");
    title.append(el("h3", "", "Answer"));
    col.dataset.region = "answer";
    const answerText = call.error ? [call.error.kind, call.error.message, call.error.stderrTail].filter(Boolean).join("\n\n") : pretty(call.structured === void 0 ? call.text : call.structured);
    title.append(el("small", "", call.status === "running" || call.status === "starting" ? "streaming" : `${answerText.length.toLocaleString()} chars`), copyButton(() => answerText));
    col.append(title);
    if (call.error) {
      const card = el("div", "error-card");
      const top = el("div");
      top.append(el("strong", "", call.error.kind), el("span", "dim", call.exitCode == null ? "" : `   exit code ${call.exitCode}`));
      card.append(top, el("div", "error-message", call.error.message));
      if (call.error.stderrTail) card.append(this.#pageBlock("Stderr tail", call.error.stderrTail, false));
      col.append(card);
    } else {
      const value = call.structured === void 0 ? call.text : call.structured;
      const answer = call.structured !== void 0 || parseJson(value) !== void 0 ? highlightedJson(value) : el("div", "page-answer", String(value));
      if (call.status === "running" || call.status === "starting") answer.append(el("span", "caret"));
      col.append(answer);
    }
    return col;
  }
  #pageNote(note) {
    const view = el("article", "note-view");
    const top = el("div", "detail-top");
    top.append(el("span", "badge", "\u25C7"), el("h2", "detail-title", note.title), el("span", "call-pill", "Note from your app"));
    view.append(top);
    if (note.why) view.append(el("p", "why-page", note.why));
    view.append(el("p", "ident dim", `written at ${formatTime(note.at)}`));
    if (note.data !== void 0) view.append(this.#pageBlock("Data", note.data, true));
    return view;
  }
  #selectedIndex() {
    return this.#data?.items.findIndex((item) => item.id === this.#selectedItem) ?? -1;
  }
  #liveTarget() {
    return this.#data?.items.filter((item) => item.kind === "call").at(-1);
  }
  #callNumber(id) {
    let number = 0;
    for (const item of this.#data?.items ?? []) {
      if (item.kind === "call") number += 1;
      if (item.id === id) return number;
    }
    return number;
  }
  #select(id, focus) {
    const item = this.#data?.items.find((candidate) => candidate.id === id);
    if (!item) return;
    this.#selectedItem = id;
    this.#pausedByScroll = false;
    this.#followLive = this.#following() && id === this.#liveTarget()?.id;
    this.#render();
    if (item.kind === "call") this.dispatchEvent(new CustomEvent("call-selected", { bubbles: true, composed: true, detail: { runId: this.#data.id, callId: item.id } }));
    if (focus) queueMicrotask(() => this.#root.querySelector(`.step[data-id="${CSS.escape(id)}"]`)?.focus());
  }
  #selectRelative(delta, focus) {
    const items = this.#data?.items ?? [];
    const index = Math.max(0, Math.min(items.length - 1, this.#selectedIndex() + delta));
    const item = items[index];
    if (item) this.#select(item.id, focus);
  }
  #stepKeys(event) {
    const keys = { ArrowUp: -1, ArrowDown: 1, Home: -Infinity, End: Infinity };
    if (!(event.key in keys)) return;
    event.preventDefault();
    if (event.key === "Home") {
      const first = this.#data?.items[0];
      if (first) this.#select(first.id, true);
    } else if (event.key === "End") {
      const last = this.#data?.items.at(-1);
      if (last) this.#select(last.id, true);
    } else this.#selectRelative(keys[event.key], true);
  }
  #jumpLive() {
    const latest = this.#liveTarget();
    if (latest) this.#select(latest.id, false);
  }
  #noteRow(note) {
    const details = el("details", "note");
    const summary = el("summary", "note-summary");
    summary.append(el("span", "note-dot", "\xB7"), el("span", "note-title", note.title));
    if (note.why) {
      const why = el("span", "note-why", note.why);
      why.title = note.why;
      summary.append(why);
    }
    const body = el("div", "note-body");
    if (note.data !== void 0) body.append(highlightedJson(note.data));
    details.append(summary, body);
    return details;
  }
  #callBlock(call, number) {
    const open = this.#openCalls.has(call.id);
    const block = el("article", `call${open ? " open" : ""}`);
    block.id = `call-${call.id}`;
    const row = el("button", "call-row");
    row.type = "button";
    row.setAttribute("aria-expanded", String(open));
    const identity = el("span", "identity");
    const title = el("span", "title", call.label);
    if (call.why) title.title = call.why;
    const status = statusName(call);
    const state = el("span", `status ${status}`);
    state.append(el("span", "dot"), document.createTextNode(status));
    identity.append(title, state);
    const meta = el("span", "meta");
    const duration = el("span", "", seconds(call));
    if (active(call)) duration.dataset.duration = call.id;
    meta.append(
      el("span", "", call.model.used ?? call.model.asked ?? "model unknown"),
      duration,
      el("span", "", call.usage ? `${call.usage.input.toLocaleString()} \u2192 ${call.usage.output.toLocaleString()}` : "")
    );
    if (call.costUsd !== void 0) meta.append(el("span", "", `$${call.costUsd.toFixed(4)}`));
    meta.append(el("span", "chevron", open ? "\u25BE" : "\u25B8"));
    row.append(el("span", "number", String(number)), identity, meta);
    if (call.why) {
      const why = el("span", "why", call.why);
      why.title = call.why;
      row.append(why);
    }
    row.addEventListener("click", () => {
      if (open) this.#openCalls.delete(call.id);
      else this.#openCalls.add(call.id);
      this.#render();
    });
    block.append(row);
    if (open) block.append(this.#callPanel(call));
    return block;
  }
  #sentSection(name, value, options) {
    const details = el("details", "sent-section");
    details.open = options.open;
    const summary = el("summary", "fold-summary");
    summary.append(el("span", "fold-name", name), el("span", "", `\xB7 ${value.length.toLocaleString()} chars`));
    if (options.hint) summary.append(el("span", "hint", options.hint));
    summary.append(copyButton(() => value));
    const content = el("div", "section-content");
    content.append(limitedCode(value, options.json ?? false));
    details.append(summary, content);
    return details;
  }
  #callPanel(call) {
    const panel = el("div", "panel");
    const columns = el("div", "columns");
    const sent = el("section", "column sent");
    sent.append(el("div", "column-caption", "SENT"));
    if (call.sent.system !== void 0) {
      const hint = call.sent.systemMode === "config" ? "sent through config" : call.sent.systemMode === "prepend" ? "put before the input" : void 0;
      sent.append(this.#sentSection("System", call.sent.system, { open: call.sent.system.length <= 600, ...hint ? { hint } : {} }));
    }
    sent.append(this.#sentSection("Input", call.sent.input, { open: true, json: parseJson(call.sent.input) !== void 0 }));
    if (call.tools.length) sent.append(this.#tools(call.tools));
    const answer = el("section", "column answer");
    const answerHead = el("div", "column-caption answer-head");
    answerHead.append(el("span", "", "ANSWER"));
    const answerText = call.error ? [call.error.kind, call.error.message, call.error.stderrTail].filter(Boolean).join("\n\n") : pretty(call.structured === void 0 ? call.text : call.structured);
    answerHead.append(copyButton(() => answerText));
    const answerBody = el("div", "answer-body");
    if (call.error) {
      const error = el("div", "error-answer");
      error.append(el("span", "error-kind", call.error.kind), el("div", "error-message", call.error.message));
      if (call.error.stderrTail) error.append(el("pre", "code stderr", call.error.stderrTail));
      if (call.exitCode !== void 0 && call.exitCode !== null) error.append(el("span", "quiet", `Exit code ${call.exitCode}`));
      answerBody.append(error);
    } else {
      const value = call.structured === void 0 ? call.text : call.structured;
      const json = call.structured !== void 0 || parseJson(value) !== void 0;
      answerBody.append(json ? highlightedJson(value) : el("pre", "code", String(value)));
      if (call.status === "starting" || call.status === "running") answerBody.querySelector("pre")?.append(el("span", "caret"));
    }
    answer.append(answerHead, answerBody);
    columns.append(sent, answer);
    panel.append(columns, this.#technical(call));
    return panel;
  }
  #tools(tools) {
    const section = el("details", "sent-section");
    section.open = true;
    section.dataset.region = "tools";
    const counts = /* @__PURE__ */ new Map();
    for (const tool of tools) counts.set(tool.name, (counts.get(tool.name) ?? 0) + 1);
    const labels = [...counts].map(([name, count]) => `${name} \xD7${count}`).join(", ");
    const summary = el("summary", "fold-summary");
    summary.append(el("span", "fold-name", "Tools"), el("span", "", `\xB7 ${labels}`));
    const list = el("div", "tools");
    tools.forEach((tool, index) => {
      const details = el("details", "tool");
      const region = "tool:" + index;
      details.dataset.region = region;
      const head = el("summary");
      head.append(el("span", "", tool.name), el("span", "quiet", `\xB7 ${short(tool.input)}`), el("span", `tool-state${tool.isError ? " error" : ""}`, tool.isError ? "error" : "ok"));
      const content = el("div", "tool-content");
      const expansion = (field) => this.layout === "page" ? this.#expansion(region + ":" + field) : void 0;
      content.append(el("span", "tool-label", "Input"), limitedCode(tool.input, true, expansion("input")));
      if (tool.output !== void 0) content.append(el("span", "tool-label", "Output"), limitedCode(tool.output, parseJson(tool.output) !== void 0, expansion("output")));
      details.append(head, content);
      list.append(details);
    });
    section.append(summary, list);
    return section;
  }
  #detail(name, value, wide = false) {
    const detail = el("div", `detail${wide ? " detail-wide" : ""}`);
    detail.append(el("span", "detail-name", name), el("span", "detail-value", value));
    return detail;
  }
  #technical(call) {
    const details = el("details", "technical");
    details.dataset.region = "technical";
    const summary = el("summary", "", "Technical details");
    const body = el("div", "technical-body");
    const args = el("div", "detail detail-wide");
    const argsHead = el("div", "detail-head");
    argsHead.append(el("span", "detail-name", "Args"), copyButton(() => call.sent.args.join("\n")));
    args.append(argsHead, el("pre", "code", call.sent.args.join("\n") || "No args"));
    body.append(
      args,
      this.#detail("Working folder", call.sent.cwd),
      this.#detail("System mode", call.sent.systemMode),
      this.#detail("Exit code", call.exitCode === void 0 || call.exitCode === null ? "unknown" : String(call.exitCode)),
      this.#detail("Turns", call.turns === void 0 ? "unknown" : String(call.turns)),
      this.#detail("CLI duration", call.timing.cliMs === void 0 ? "unknown" : `${(call.timing.cliMs / 1e3).toFixed(1)} s`),
      this.#detail("Usage", call.usage ? [
        `${call.usage.input.toLocaleString()} input`,
        `${call.usage.output.toLocaleString()} output`,
        call.usage.cacheRead === void 0 ? void 0 : `${call.usage.cacheRead.toLocaleString()} cache read`,
        call.usage.cacheWrite === void 0 ? void 0 : `${call.usage.cacheWrite.toLocaleString()} cache write`,
        call.usage.reasoning === void 0 ? void 0 : `${call.usage.reasoning.toLocaleString()} reasoning`
      ].filter(Boolean).join(" \xB7 ") : "unknown", true)
    );
    if (call.final !== void 0) {
      const final = el("details", "nested");
      const finalHead = el("summary", "", "Final event");
      final.dataset.region = "final";
      finalHead.append(copyButton(() => pretty(call.final)));
      final.append(finalHead, highlightedJson(call.final));
      body.append(final);
    }
    const events = el("details", "nested");
    const eventsHead = el("summary", "", `Raw events \xB7 ${call.raw.length}`);
    events.dataset.region = "raw";
    eventsHead.append(copyButton(() => call.raw.map((value) => JSON.stringify(value)).join("\n")));
    const eventCode = el("pre", "code", call.raw.map((value, index) => `${eventName(value, index)}  ${JSON.stringify(value)}`).join("\n") || "No events recorded");
    events.append(eventsHead, eventCode);
    body.append(events);
    details.append(summary, body);
    return details;
  }
};
if (!customElements.get("agent-trace")) customElements.define("agent-trace", AgentTraceElement);
export {
  AgentTraceElement
};
