// Keep the interactive bars and tick nodes in place when only time or width changes.
export function pageTimeline(run, selected, live, interrupted, select) {
    const element = document.createElement('div');
    element.className = 'tl';
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', 'Timeline. Use Left and Right to move between calls.');
    element.innerHTML = '<div class="ruler" aria-hidden="true"></div><div class="track"></div><div class="legend"><span><i class="hatch"></i>before the first text</span><span><i></i>answering</span><span><i class="diamond"></i>note from your app</span></div>';
    const ruler = element.querySelector('.ruler');
    const track = element.querySelector('.track');
    const ticks = Array.from({ length: 12 }, () => {
        const tick = document.createElement('span');
        tick.className = 'tick';
        const grid = document.createElement('i');
        grid.className = 'grid';
        ruler.append(tick);
        track.append(grid);
        return { tick, grid };
    });
    const origin = run ? Date.parse(run.startedAt) : 0;
    const calls = run?.items.filter(item => item.kind === 'call') ?? [];
    const bars = calls.map((call, index) => {
        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'seg ' + call.status;
        bar.dataset.focus = 'bar:' + call.id;
        bar.setAttribute('aria-pressed', String(call.id === selected));
        bar.setAttribute('aria-label', `Call ${index + 1}, ${call.label}`);
        bar.innerHTML = '<i class="lead"></i><span class="label"><span></span></span>';
        const label = bar.querySelector('.label > span');
        const lead = bar.querySelector('.lead');
        const number = String(index + 1);
        const full = number + '. ' + call.label;
        bar.title = full;
        bar.onclick = () => select(call.id);
        bar.onkeydown = event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
                return;
            event.preventDefault();
            const target = calls[index + (event.key === 'ArrowLeft' ? -1 : 1)];
            if (target)
                select(target.id);
        };
        track.append(bar);
        return { call, bar, label, lead, number, full, fullWidth: 0, numberWidth: 0, start: Date.parse(call.timing.startedAt) - origin };
    });
    const pins = (run?.items ?? []).flatMap(item => {
        if (item.kind !== 'note')
            return [];
        const pin = document.createElement('button');
        pin.type = 'button';
        pin.className = 'note-pin';
        pin.title = item.title;
        pin.dataset.focus = 'pin:' + item.id;
        pin.setAttribute('aria-label', 'Note, ' + item.title);
        pin.onclick = () => select(item.id);
        track.append(pin);
        return [{ pin, time: Date.parse(item.at) - origin }];
    });
    if (!run?.items.length) {
        const empty = document.createElement('span');
        empty.className = 'track-empty';
        empty.textContent = 'No calls yet. The first one appears here.';
        track.append(empty);
    }
    const marker = document.createElement('i');
    marker.className = interrupted ? 'cut-line' : 'now-line';
    if (interrupted || live || !run)
        track.append(marker);
    let lastSpan = 0;
    let lastWidth = 0;
    function update(elapsed) {
        const width = track.clientWidth;
        if (!width)
            return;
        const span = live || !run ? Math.max(20_000, elapsed / 0.955) : Math.max(1, interrupted ? elapsed / 0.9 : elapsed);
        const scaleChanged = width !== lastWidth || span !== lastSpan;
        if (scaleChanged)
            updateRuler(span, width);
        lastSpan = span;
        lastWidth = width;
        for (const entry of bars) {
            const { call, bar, label, lead, full, number, start } = entry;
            if (!scaleChanged && call.timing.totalMs !== undefined)
                continue;
            const duration = call.timing.totalMs ?? Math.max(0, elapsed - start);
            if (scaleChanged)
                bar.style.left = (start / span * 100) + '%';
            bar.style.width = (duration / span * 100) + '%';
            lead.style.width = Math.min(100, (call.timing.firstTextMs ?? duration) / Math.max(1, duration) * 100) + '%';
            // Measure the actual system font once the bar is in the document.
            if (!entry.fullWidth) {
                label.textContent = full;
                entry.fullWidth = label.getBoundingClientRect().width;
                label.textContent = number;
                entry.numberWidth = label.getBoundingClientRect().width;
            }
            const available = bar.getBoundingClientRect().width - 14;
            const text = available >= entry.fullWidth ? full : available >= entry.numberWidth ? number : '';
            if (label.textContent !== text)
                label.textContent = text;
        }
        if (scaleChanged) {
            for (const { pin, time } of pins)
                pin.style.left = (time / span * 100) + '%';
        }
        marker.style.left = (elapsed / span * 100) + '%';
    }
    function updateRuler(span, width) {
        const target = Math.min(10, Math.max(5, Math.floor(width / 90)));
        const magnitude = 10 ** Math.floor(Math.log10(span / target));
        const step = [1, 2, 2.5, 5, 10].map(n => n * magnitude)
            .filter(n => Math.floor(span / n) >= 4 && Math.floor(span / n) < 12)
            .sort((a, b) => Math.abs(span / a - target) - Math.abs(span / b - target))[0] ?? span / target;
        ticks.forEach(({ tick, grid }, i) => {
            const time = i * step;
            tick.hidden = grid.hidden = time > span;
            if (tick.hidden)
                return;
            const text = Number((time / 1000).toPrecision(5)) + ' s';
            if (tick.textContent !== text)
                tick.textContent = text;
            tick.style.left = grid.style.left = (time / span * 100) + '%';
            tick.style.transform = i === 0 ? 'none' : time / span > 0.95 ? 'translateX(-100%)' : '';
        });
    }
    return { element, update };
}
