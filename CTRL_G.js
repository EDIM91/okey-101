(function() {
    let active = false, inspectMode = false, layer = null, toolbar = null, startPt = null, currentBox = null, editAction = null, hoverBox = null, regions = [];
    const COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7', '#06b6d4'];
    const snap = (v, arr) => arr.find(t => Math.abs(v - t) <= 8) ?? v;

    function getElSelector(el) {
        if (!el || el === document.body) return 'body';
        if (el.id) return '#' + el.id;
        const cls = Array.from(el.classList || []).filter(c => !c.startsWith('mabed-')).slice(0, 2).join('.');
        return el.tagName.toLowerCase() + (cls ? '.' + cls : '');
    }

    function getEdges(skip = null) {
        const xs = [0, window.innerWidth], ys = [0, window.innerHeight];
        regions.forEach(r => { if (r !== skip) { xs.push(r.x, r.x + r.w); ys.push(r.y, r.y + r.h); } });
        return { xs, ys };
    }

    function updateMetrics(r) {
        r.lPct = ((r.x / window.innerWidth) * 100).toFixed(2);
        r.tPct = ((r.y / window.innerHeight) * 100).toFixed(2);
        r.wPct = ((r.w / window.innerWidth) * 100).toFixed(2);
        r.hPct = ((r.h / window.innerHeight) * 100).toFixed(2);
        Object.assign(r.el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
        r.labelEl.textContent = `B${r.index}`;
    }

    function refreshAll() {
        regions.forEach((r, i) => {
            r.index = i + 1;
            const c = COLORS[i % COLORS.length];
            r.el.style.borderColor = c;
            r.el.style.background = c + '33';
            r.labelEl.style.background = c;
            updateMetrics(r);
        });
    }

    function copyAll(st) {
        if (!regions.length) { st.textContent = 'Bölge yok'; return; }
        const txt = regions.map(r => `/* Bölge ${r.index} */\nleft: ${r.lPct}%; top: ${r.tPct}%; width: ${r.wPct}vw; height: ${r.hPct}vh; /* (${Math.round(r.w)}px x ${Math.round(r.h)}px) */`).join('\n\n');
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
        st.textContent = `✓ ${regions.length} kopyalandı`;
    }

    function addRegion(x, y, w, h, st) {
        const el = document.createElement('div');
        el.style.cssText = 'position:fixed;border:1.5px solid #ef4444;box-sizing:border-box;pointer-events:auto;cursor:move;touch-action:none;';
        const labelEl = document.createElement('span');
        labelEl.style.cssText = 'position:absolute;top:1px;left:1px;color:#fff;font:bold 9px sans-serif;padding:0 3px;border-radius:2px;pointer-events:none;line-height:1.3;';
        const delBtn = document.createElement('button');
        delBtn.textContent = '✕';
        delBtn.style.cssText = 'position:absolute;top:1px;right:1px;background:#0f172a;color:#fff;border:none;border-radius:2px;font:bold 8px sans-serif;padding:0 3px;cursor:pointer;z-index:3;line-height:1.3;';
        el.append(labelEl, delBtn);

        const item = { index: 1, x, y, w, h, el, labelEl };
        regions.push(item);

        const dirs = [
            ['n','top:-4px;left:50%;transform:translateX(-50%);cursor:ns-resize;'], ['s','bottom:-4px;left:50%;transform:translateX(-50%);cursor:ns-resize;'],
            ['w','left:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize;'], ['e','right:-4px;top:50%;transform:translateY(-50%);cursor:ew-resize;'],
            ['nw','top:-4px;left:-4px;cursor:nwse-resize;'], ['ne','top:-4px;right:-4px;cursor:nesw-resize;'],
            ['sw','bottom:-4px;left:-4px;cursor:nesw-resize;'], ['se','bottom:-4px;right:-4px;cursor:nwse-resize;']
        ];
        dirs.forEach(([dir, css]) => {
            const hEl = document.createElement('div');
            hEl.style.cssText = `position:absolute;width:8px;height:8px;background:#fff;border:1.5px solid #0f172a;border-radius:50%;z-index:4;${css}`;
            hEl.onpointerdown = (ev) => { ev.stopPropagation(); ev.preventDefault(); editAction = { type: 'resize', dir, item, sx: ev.clientX, sy: ev.clientY, orig: { x: item.x, y: item.y, w: item.w, h: item.h } }; };
            el.appendChild(hEl);
        });

        el.onpointerdown = (ev) => {
            if (ev.target === delBtn) return;
            ev.stopPropagation(); ev.preventDefault();
            editAction = { type: 'move', item, sx: ev.clientX, sy: ev.clientY, orig: { x: item.x, y: item.y, w: item.w, h: item.h } };
        };
        delBtn.onpointerdown = (ev) => ev.stopPropagation();
        delBtn.onclick = (ev) => { ev.stopPropagation(); el.remove(); regions = regions.filter(r => r !== item); refreshAll(); st.textContent = `Kalan: ${regions.length}`; };

        layer.appendChild(el);
        refreshAll();
        copyAll(st);
    }
    function toggleBoxDrawer() {
        active = !active;
        if (active) {
            if (!layer) {
                layer = document.createElement('div');
                layer.style.cssText = 'position:fixed;inset:0;z-index:200000;cursor:crosshair;background:rgba(0,0,0,0.08);touch-action:none;';

                hoverBox = document.createElement('div');
                hoverBox.style.cssText = 'display:none;position:fixed;border:2px solid #38bdf8;background:rgba(56,189,248,0.18);pointer-events:none;z-index:200003;box-sizing:border-box;';

                toolbar = document.createElement('div');
                toolbar.style.cssText = 'position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:200005;background:rgba(15,23,42,0.94);color:#fff;border:1px solid #38bdf8;border-radius:6px;padding:3px 6px;font:600 9.5px sans-serif;display:flex;flex-wrap:nowrap;gap:4px;align-items:center;white-space:nowrap;';

                const st = document.createElement('span');
                st.style.cssText = 'color:#38bdf8;max-width:175px;overflow:hidden;text-overflow:ellipsis;';
                st.textContent = 'Kolaj Çiz';

                const mkBtn = (txt, bg, fn) => {
                    const b = document.createElement('button');
                    b.textContent = txt;
                    b.style.cssText = `background:${bg};color:#fff;border:none;border-radius:4px;padding:2px 5px;font:700 9px sans-serif;cursor:pointer;line-height:1.2;`;
                    b.onclick = fn;
                    return b;
                };

                const btnInspect = mkBtn('🔍 İncele', '#0284c7', () => {
                    inspectMode = !inspectMode;
                    btnInspect.style.background = inspectMode ? '#16a34a' : '#0284c7';
                    layer.style.pointerEvents = inspectMode ? 'none' : 'auto';
                    layer.style.background = inspectMode ? 'transparent' : 'rgba(0,0,0,0.08)';
                    hoverBox.style.display = 'none';
                    st.textContent = inspectMode ? 'Objeye dokun/üzerine gel' : 'Kolaj Çiz';
                });

                toolbar.append(
                    st,
                    btnInspect,
                    mkBtn('📋', '#16a34a', () => copyAll(st)),
                    mkBtn('↩', '#ca8a04', () => { const l = regions.pop(); if (l) { l.el.remove(); refreshAll(); st.textContent = `Kalan: ${regions.length}`; } }),
                    mkBtn('🗑️', '#dc2626', () => { regions.forEach(r => r.el.remove()); regions = []; st.textContent = 'Temiz'; }),
                    mkBtn('✕', '#475569', () => toggleBoxDrawer())
                );
                document.body.append(layer, hoverBox, toolbar);

                layer.onpointerdown = (e) => {
                    if (e.target !== layer || inspectMode) return;
                    e.preventDefault();
                    const ed = getEdges();
                    startPt = { x: snap(e.clientX, ed.xs), y: snap(e.clientY, ed.ys) };
                    currentBox = document.createElement('div');
                    currentBox.style.cssText = `position:fixed;border:1.5px dashed #fff;background:rgba(255,255,255,0.18);pointer-events:none;left:${startPt.x}px;top:${startPt.y}px;`;
                    layer.appendChild(currentBox);
                };

                window.addEventListener('pointermove', (e) => {
                    if (!active) return;

                    if (inspectMode) {
                        const target = document.elementFromPoint(e.clientX, e.clientY);
                        if (!target || toolbar.contains(target) || target === document.body || target === document.documentElement) {
                            hoverBox.style.display = 'none';
                            return;
                        }
                        const r = target.getBoundingClientRect();
                        Object.assign(hoverBox.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
                        st.textContent = `${getElSelector(target)} → ${Math.round(r.width)}×${Math.round(r.height)}px`;
                        return;
                    }

                    if (editAction) {
                        const { type, dir, item, sx, sy, orig } = editAction, ed = getEdges(item), dx = e.clientX - sx, dy = e.clientY - sy;
                        if (type === 'move') {
                            let nx = snap(orig.x + dx, ed.xs), ny = snap(orig.y + dy, ed.ys);
                            if (nx === orig.x + dx) nx = snap(orig.x + orig.w + dx, ed.xs) - orig.w;
                            if (ny === orig.y + dy) ny = snap(orig.y + orig.h + dy, ed.ys) - orig.h;
                            item.x = Math.max(0, Math.min(window.innerWidth - orig.w, nx));
                            item.y = Math.max(0, Math.min(window.innerHeight - orig.h, ny));
                        } else {
                            let l = orig.x, t = orig.y, r = orig.x + orig.w, b = orig.y + orig.h;
                            if (dir.includes('w')) l = Math.min(r - 10, snap(orig.x + dx, ed.xs));
                            if (dir.includes('e')) r = Math.max(l + 10, snap(orig.x + orig.w + dx, ed.xs));
                            if (dir.includes('n')) t = Math.min(b - 10, snap(orig.y + dy, ed.ys));
                            if (dir.includes('s')) b = Math.max(t + 10, snap(orig.y + orig.h + dy, ed.ys));
                            item.x = l; item.y = t; item.w = r - l; item.h = b - t;
                        }
                        updateMetrics(item);
                        st.textContent = `B${item.index}: ${item.wPct}×${item.hPct}`;
                        return;
                    }

                    if (!startPt || !currentBox) return;
                    const ed = getEdges(), cx = snap(e.clientX, ed.xs), cy = snap(e.clientY, ed.ys);
                    const x = Math.min(startPt.x, cx), y = Math.min(startPt.y, cy), w = Math.abs(cx - startPt.x), h = Math.abs(cy - startPt.y);
                    Object.assign(currentBox.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
                });

                window.addEventListener('pointerdown', (e) => {
                    if (!active || !inspectMode) return;
                    if (toolbar.contains(e.target)) return;
                    const target = document.elementFromPoint(e.clientX, e.clientY);
                    if (!target || target === document.body || target === document.documentElement) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const r = target.getBoundingClientRect();
                    const lPct = ((r.left / window.innerWidth) * 100).toFixed(2);
                    const tPct = ((r.top / window.innerHeight) * 100).toFixed(2);
                    const info = `${getElSelector(target)} { width: ${Math.round(r.width)}px; height: ${Math.round(r.height)}px; left: ${lPct}%; top: ${tPct}%; }`;
                    if (navigator.clipboard) navigator.clipboard.writeText(info).catch(() => {});
                    st.textContent = `✓ ${Math.round(r.width)}×${Math.round(r.height)}px kopyalandı`;
                }, true);

                window.addEventListener('pointerup', (e) => {
                    if (!active || inspectMode) return;
                    if (editAction) { editAction = null; copyAll(st); return; }
                    if (!startPt || !currentBox) return;
                    const ed = getEdges(), cx = snap(e.clientX, ed.xs), cy = snap(e.clientY, ed.ys);
                    const x = Math.min(startPt.x, cx), y = Math.min(startPt.y, cy), w = Math.abs(cx - startPt.x), h = Math.abs(cy - startPt.y);
                    currentBox.remove(); currentBox = null; startPt = null;
                    if (w >= 10 && h >= 10) addRegion(x, y, w, h, st);
                });
            }
            layer.style.display = inspectMode ? 'none' : 'block';
            toolbar.style.display = 'flex';
        } else if (layer) {
            layer.style.display = 'none';
            hoverBox.style.display = 'none';
            toolbar.style.display = 'none';
        }
    }

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
            e.preventDefault();
            toggleBoxDrawer();
        }
    });
})();
