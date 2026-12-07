'use strict';
/* SyzDraw – Eigenschaftsleiste, Docker, Farbdialog */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, S = SD.S, T = SD.T, h = U.h, $ = U.$, ic = SD.icon, row = SD.row;
  S.lock = true;

  /* ---------- Farbdialog ---------- */
  SD.pickColor = function (initial, title, cb, allowNone) {
    const mode0 = SD.doc().colorMode === 'RGB' ? 'rgb' : 'cmyk';
    let col = initial ? U.clone(initial) : U.cmyk(0, 0, 0, 100);
    let mode = col.m;
    const prev = h('div', { class: 'cprev' });
    const mk = (label, max, idx, isC) => {
      const rng = h('input', { type: 'range', min: 0, max, step: 1 }), num = h('input', { type: 'number', min: 0, max, step: 1 });
      return { rng, num, row: h('div', { class: 'crow' }, h('span', {}, label), rng, num), idx };
    };
    const cm = [mk('C', 100, 0), mk('M', 100, 1), mk('Y', 100, 2), mk('K', 100, 3)], rg = [mk('R', 255, 0), mk('G', 255, 1), mk('B', 255, 2)];
    const hex = h('input', { type: 'text', class: 'hex', maxlength: 7 });
    const cmBox = h('div', {}, cm.map(x => x.row)), rgBox = h('div', {}, rg.map(x => x.row));
    const tabC = h('button', { class: 'ctab', onclick: () => setMode('cmyk') }, 'CMYK'), tabR = h('button', { class: 'ctab', onclick: () => setMode('rgb') }, 'RGB');
    function sync() {
      prev.style.background = U.css(col);
      if (col.m === 'cmyk') cm.forEach((x, i) => { x.rng.value = x.num.value = col.v[i]; });
      else rg.forEach((x, i) => { x.rng.value = x.num.value = col.v[i]; });
      hex.value = U.hex(col);
      tabC.classList.toggle('on', mode === 'cmyk'); tabR.classList.toggle('on', mode === 'rgb');
      cmBox.style.display = mode === 'cmyk' ? '' : 'none'; rgBox.style.display = mode === 'rgb' ? '' : 'none';
    }
    function setMode(m) { mode = m; col = U.toMode(col, m); sync(); }
    cm.forEach(x => { const f = v => { v = U.clamp(+v || 0, 0, 100); col.v[x.idx] = v; sync(); }; x.rng.oninput = () => f(x.rng.value); x.num.onchange = () => f(x.num.value); });
    rg.forEach(x => { const f = v => { v = U.clamp(Math.round(+v || 0), 0, 255); col.v[x.idx] = v; sync(); }; x.rng.oninput = () => f(x.rng.value); x.num.onchange = () => f(x.num.value); });
    hex.onchange = () => { const c = U.fromHex(hex.value); if (c) { col = mode === 'cmyk' ? U.toMode(c, 'cmyk') : c; sync(); } };
    const swatches = h('div', { class: 'cswatches' }, S.recent.slice(0, 16).map(c => h('div', { class: 'sw sm', style: `background:${U.css(c)}`, onclick: () => { col = U.toMode(U.clone(c), mode); sync(); } })));
    setMode(mode || mode0);
    const buttons = [{ label: 'Abbrechen' }];
    if (allowNone) buttons.push({ label: 'Keine Farbe', onclick: () => cb(null) });
    buttons.push({ label: 'OK', primary: true, onclick: () => cb(col) });
    SD.dialog({ title, width: 380, body: [h('div', { class: 'ctabs' }, tabC, tabR), h('div', { class: 'cwrap' }, prev, h('div', { class: 'csl' }, cmBox, rgBox)), row('Hex', hex), swatches], buttons });
  };

  /* ---------- Hilfsfunktionen Eigenschaftsleiste ---------- */
  let updaters = [], lastSig = '';
  const parse = s => parseFloat(String(s).replace(',', '.').replace(/[^\d.\-+eE]/g, ''));
  const STROKE_PRE = [['Keine', 0], ['Haarlinie', 0.076], ['0.1 mm', 0.1], ['0.2 mm', 0.2], ['0.25 mm', 0.25], ['0.5 mm', 0.5], ['0.75 mm', 0.75], ['1.0 mm', 1], ['1.5 mm', 1.5], ['2.0 mm', 2], ['2.5 mm', 2.5], ['3.0 mm', 3], ['4.0 mm', 4], ['5.0 mm', 5], ['10.0 mm', 10]];
  function num(label, get, set, opt) {
    opt = opt || {};
    const inp = h('input', { type: 'text', class: 'num', title: label, style: opt.w ? `width:${opt.w}px` : '' });
    const upd = () => { if (document.activeElement !== inp) { const v = get(); inp.value = v == null || isNaN(v) ? '' : String(U.round(v, opt.d == null ? 3 : opt.d)).replace('.', ','); } };
    inp.addEventListener('change', () => { const v = parse(inp.value); if (!isNaN(v)) set(v); upd(); });
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { inp.dispatchEvent(new Event('change')); inp.blur(); } });
    inp.addEventListener('focus', () => inp.select());
    updaters.push(upd); upd();
    const stepBase = opt.step || (opt.d === 0 || opt.unit === '%' || opt.unit === '°' ? 1 : 0.1);
    const bump = (dir, e) => { const st = stepBase * (e && e.shiftKey ? 10 : e && e.ctrlKey ? 0.1 : 1); let v = parse(inp.value); if (isNaN(v)) v = get() || 0; v = U.round(v + dir * st, 4); set(v); const was = document.activeElement === inp; if (was) inp.blur(); upd(); if (was) inp.focus(); };
    const arrow = (dir, ch) => { const b = h('button', { class: 'arr', type: 'button', tabindex: -1, title: dir > 0 ? 'Erhöhen' : 'Verringern' }, ch); let t = null, iv = null, n = 0;
      const stop = () => { clearTimeout(t); clearInterval(iv); t = iv = null; window.removeEventListener('pointerup', stop, true); window.removeEventListener('pointercancel', stop, true); window.removeEventListener('mouseup', stop, true); window.removeEventListener('blur', stop); };
      b.addEventListener('pointerdown', e => { e.preventDefault(); stop(); n = 0; const sh = e.shiftKey, ct = e.ctrlKey; bump(dir, e);
        /* Loslassen immer abfangen – auch wenn die Leiste dabei neu aufgebaut wurde */
        window.addEventListener('pointerup', stop, true); window.addEventListener('pointercancel', stop, true); window.addEventListener('mouseup', stop, true); window.addEventListener('blur', stop);
        t = setTimeout(() => { iv = setInterval(() => { if (!b.isConnected || ++n > 400) { stop(); return; } bump(dir, { shiftKey: sh, ctrlKey: ct }); }, 80); }, 450); });
      b.addEventListener('pointerleave', stop); return b; };
    inp.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e.key === 'ArrowUp' ? 1 : -1, e); } });
    let slide = null;
    if (opt.slider) {
      slide = h('input', { type: 'range', class: 'pslide', min: opt.slider[0], max: opt.slider[1], step: 1, title: label });
      let first = true;
      slide.addEventListener('pointerdown', () => { first = true; });
      slide.addEventListener('input', () => { const v = parseFloat(slide.value); inp.value = String(v); SD._coal = !first; first = false; try { set(v); } finally { SD._coal = false; } });
      const u0 = upd; const upd2 = () => { u0(); if (document.activeElement !== slide) { const v = get(); if (!isNaN(v)) slide.value = v; } };
      updaters[updaters.length - 1] = upd2; upd2();
    }
    let pre = null;
    if (opt.presets) {      // Vorauswahl-Liste (wie CorelDRAW-Liniendicke)
      pre = h('button', { class: 'arr', type: 'button', tabindex: -1, title: 'Vorauswahl', style: 'width:18px;height:22px;margin-left:-1px;padding:0;border:1px solid #8a8a8a;border-left:0;background:#fff;cursor:pointer;font-size:10px;vertical-align:middle' }, '▼');
      pre.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const old = document.getElementById('sd-preset-pop'); if (old) { old.remove(); return; }
        const r = inp.getBoundingClientRect(), cur = parse(inp.value);
        const pop = h('div', { id: 'sd-preset-pop', style: `position:fixed;left:${r.left}px;top:${r.bottom + 1}px;min-width:${Math.max(110, r.width + 24)}px;max-height:${Math.max(120, innerHeight - r.bottom - 12)}px;overflow:auto;background:#fff;color:#111;border:1px solid #1e6fd6;box-shadow:0 4px 14px rgba(0,0,0,.3);z-index:99999;font:13px sans-serif` });
        const close = () => { pop.remove(); window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
        const away = ev => { if (!pop.contains(ev.target)) close(); }, esc = ev => { if (ev.key === 'Escape') close(); };
        opt.presets.forEach(([lab, mm]) => {
          const it = h('div', { style: 'padding:3px 10px;cursor:pointer;white-space:nowrap' }, lab);
          it.addEventListener('pointerenter', () => { it.style.background = '#1e6fd6'; it.style.color = '#fff'; }); it.addEventListener('pointerleave', () => { it.style.background = ''; it.style.color = ''; });
          it.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); close(); set(R.toU(mm)); upd(); });
          pop.append(it);
        });
        document.body.append(pop); window.addEventListener('pointerdown', away, true); window.addEventListener('keydown', esc, true);
      });
    }
    return h('span', { class: 'pf' }, opt.label ? h('span', { class: 'pl' }, opt.label) : null, h('span', { class: 'spin' }, inp, opt.presets ? null : h('span', { class: 'arrs' }, arrow(1, '▲'), arrow(-1, '▼'))), pre, opt.unit ? h('span', { class: 'pu' }, opt.unit) : null, slide);
  }
  function sel(label, options, get, set, opt) {
    opt = opt || {};
    const s = h('select', { title: label, style: opt.w ? `width:${opt.w}px` : '' }, options.map(o => h('option', { value: o[0] }, o[1])));
    const upd = () => { const v = get(); if (document.activeElement !== s) s.value = v; };
    s.addEventListener('change', () => set(s.value)); s.addEventListener('keydown', e => e.stopPropagation());
    updaters.push(upd); upd(); return h('span', { class: 'pf' }, opt.label ? h('span', { class: 'pl' }, opt.label) : null, s);
  }
  function btn(icon, title, f, on) { const b = h('button', { class: 'pbtn', title, onclick: f, html: typeof icon === 'string' && icon.startsWith('<') ? icon : ic(icon, 18) }); if (on) { const upd = () => b.classList.toggle('on', !!on()); updaters.push(upd); upd(); } return b; }
  const tbtn = (txt, title, f) => h('button', { class: 'pbtn txt', title, onclick: f }, txt);
  const sep = () => h('span', { class: 'psep' });
  function colorBtn(label, get, set, allowNone) {
    const b = h('button', { class: 'cbtn', title: label });
    const upd = () => { const c = get(); b.innerHTML = ''; b.append(h('i', { class: 'swatch', style: c ? `background:${U.css(c)}` : 'background:#fff url(data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'14\' height=\'14\'><path d=\'M1 13L13 1\' stroke=\'red\'/></svg>)' })); };
    b.addEventListener('click', () => SD.pickColor(get() || S.fillCol, label, c => { set(c); upd(); }, allowNone));
    updaters.push(upd); upd(); return b;
  }
  const selection = () => SD.selObjs();
  const first = () => SD.selObjs()[0];
  const ubox = () => { const s = selection(); return s.length ? M.unionBox(s) : null; };

  /* Geometrie setzen */
  function setPos(axis, v) {
    const b = ubox(); if (!b) return; const page = SD.page();
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    let dx = 0, dy = 0;
    if (axis === 'x') dx = R.fromU(v) - cx; else dy = (page.h - R.fromU(v)) - cy;
    selection().forEach(o => M.translate(o, dx, dy)); SD.commit('Position');
  }
  function setSize(axis, v) {
    const b = ubox(); if (!b) return; const w = b[2] - b[0], hh = b[3] - b[1], nv = Math.max(R.fromU(v), 0.01);
    let sx = axis === 'w' ? nv / (w || 1) : 1, sy = axis === 'h' ? nv / (hh || 1) : 1;
    if (S.lock) { if (axis === 'w') sy = sx; else sx = sy; }
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    selection().forEach(o => M.scaleWorld(o, cx, cy, sx, sy)); SD.commit('Größe');
  }
  function setScale(axis, pct) {
    const f = Math.max(pct / 100, 0.0001), b = ubox(); if (!b) return;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; let sx = axis === 'x' ? f : 1, sy = axis === 'y' ? f : 1;
    if (S.lock) { sx = sy = f; }
    selection().forEach(o => M.scaleWorld(o, cx, cy, sx, sy)); SD.commit('Skalieren');
  }
  function setRot(v) {
    const s = selection(), b = ubox(); if (!b) return; const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    if (s.length === 1 && s[0].type !== 'group' && s[0].type !== 'dim') { const o = s[0], target = (360 - v % 360) % 360; M.rotateAbout(o, cx, cy, target - (o.rot || 0)); }
    else s.forEach(o => M.rotateAbout(o, cx, cy, -v));
    SD.commit('Drehen');
  }
  const strokeOf = o => o.stroke || (o.stroke = { col: null, w: 0.2, dash: 'solid', cap: 'butt', join: 'miter' });

  /* ---------- Eigenschaftsleiste ---------- */
  function buildProp() {
    const bar = $('#propbar'); if (!SD.cur()) return;
    const sels = selection(), tool = S.tool;
    const sig = tool + '|' + sels.map(o => o.id + o.type + (o.shape || '')).join(',') + '|' + (tool === 'crop' && T.crop.box ? 'b' : '') + '|' + SD.cur().units + '|' + S.lock + '|' + (S.ftMode || '') + '|' + (SD.cur().selMode) + '|' + (tool === 'node' ? (SD.N.sel.length ? 'n' : '') : '');
    if (sig === lastSig) { updaters.forEach(f => f()); return; }
    lastSig = sig; updaters = []; bar.innerHTML = '';
    const add = (...els) => els.forEach(e => e && bar.append(e));
    const o = sels[0], u = R.UNITS[R.unit()].l;
    const unitSpan = u;

    if (tool === 'node') {
      add(h('span', { class: 'plab' }, 'Knoten:'), btn('nAdd', 'Knoten hinzufügen', () => SD.nodeOp('add')), btn('nDel', 'Knoten löschen', () => SD.nodeOp('del')), sep(),
        btn('nCurve', 'Gerade in Kurve umwandeln', () => SD.nodeOp('tocurve')), btn('nLine', 'Kurve in Gerade umwandeln', () => SD.nodeOp('toline')), sep(),
        btn('nCusp', 'Spitzer Knoten', () => SD.nodeOp('cusp')), btn('nSmooth', 'Glatter Knoten', () => SD.nodeOp('smooth')), btn('nSym', 'Symmetrischer Knoten', () => SD.nodeOp('sym')), sep(),
        btn('nClose', 'Pfad schließen', () => SD.nodeOp('close')), btn('nBreak', 'Pfad an Knoten trennen', () => SD.nodeOp('break')), btn('nRev', 'Richtung umkehren', () => SD.nodeOp('reverse')), sep(),
        o && o.type === 'shape' && o.shape === 'rect' ? [h('span', { class: 'plab' }, 'Ecken:'), num('Eckenradius', () => R.toU(o.rr[0]), v => { const r = R.fromU(v); o.rr = [r, r, r, r]; SD.commit('Eckenradius'); }, { unit: unitSpan, w: 56 })] : null,
        h('span', { class: 'phint' }, o ? '' : 'Objekt auswählen'));
      addStroke(add, sels); return;
    }
    if (tool === 'text' || (o && o.type === 'text' && tool === 'select')) { textBar(add, sels); return; }
    if (tool === 'polygon') { add(num('Seiten', () => S.opts.sides, v => { S.opts.sides = U.clamp(Math.round(v), 3, 100); const p = sels.filter(x => x.shape === 'polygon'); p.forEach(x => x.sides = S.opts.sides); if (p.length) SD.commit('Polygon'); }, { label: 'Seiten:', d: 0, w: 48 })); addStroke(add, sels); return; }
    if (tool === 'star') {
      add(num('Zacken', () => S.opts.starSides, v => { S.opts.starSides = U.clamp(Math.round(v), 3, 100); sels.filter(x => x.shape === 'star').forEach(x => x.sides = S.opts.starSides); SD.commit('Stern'); }, { label: 'Zacken:', d: 0, w: 48 }),
        num('Schärfe', () => S.opts.starSharp, v => { S.opts.starSharp = U.clamp(v, 1, 99); sels.filter(x => x.shape === 'star').forEach(x => x.sharp = S.opts.starSharp); SD.commit('Stern'); }, { label: 'Schärfe:', d: 0, w: 48 })); addStroke(add, sels); return;
    }
    if (tool === 'brush') { add(num('Breite', () => R.toU(S.opts.brushW), v => { S.opts.brushW = Math.max(0.05, R.fromU(v)); }, { label: 'Breite:', unit: unitSpan, w: 56 }), num('Glättung', () => S.opts.smooth, v => { S.opts.smooth = U.clamp(v, 0, 100); }, { label: 'Glättung:', unit: '%', d: 0, w: 48 })); add(h('span', { class: 'plab' }, 'Farbe:'), colorBtn('Pinselfarbe', () => S.opts.defaultStroke.col, c => { S.opts.defaultStroke.col = c; })); return; }
    if (tool === 'eraser') { add(num('Radiergröße', () => R.toU(S.opts.eraserW), v => { S.opts.eraserW = Math.max(0.1, R.fromU(v)); }, { label: 'Radiergröße:', unit: unitSpan, w: 56 })); return; }
    if (tool === 'crop') { add(tbtn('Beschneiden (Enter)', 'Auf den Rahmen beschneiden', () => T.crop.apply()), tbtn('Rahmen verwerfen', 'Esc', () => { T.crop.box = null; SD.setTmp([], ''); SD.emit('propchange'); }), h('span', { class: 'phint' }, T.crop.box ? 'Rahmen aufgezogen – Enter drücken' : 'Rahmen aufziehen')); return; }
    if (tool === 'table' || (o && o.type === 'table')) {
      if (o && o.type === 'table') add(tbtn('+ Zeile', 'Zeile unten einfügen', () => SD.tableOp('rowBelow')), tbtn('+ Spalte', 'Spalte rechts einfügen', () => SD.tableOp('colRight')), tbtn('− Zeile', 'Letzte Zeile löschen', () => SD.tableOp('delRow')), tbtn('− Spalte', 'Letzte Spalte löschen', () => SD.tableOp('delCol')), sep());
      const isT = o && o.type === 'table';
      add(num('Zeilen', () => isT ? o.rowH.length : S.opts.tableRows, v => { S.opts.tableRows = U.clamp(Math.round(v), 1, 50); if (isT) SD.tableResize(S.opts.tableRows, o.colW.length); }, { label: 'Zeilen:', d: 0, w: 44 }), num('Spalten', () => isT ? o.colW.length : S.opts.tableCols, v => { S.opts.tableCols = U.clamp(Math.round(v), 1, 30); if (isT) SD.tableResize(o.rowH.length, S.opts.tableCols); }, { label: 'Spalten:', d: 0, w: 44 }));
      if (o && o.type === 'table') add(sep(), num('Schriftgröße', () => o.size, v => { o.size = Math.max(4, v); SD.commit('Tabelle'); }, { label: 'Schrift:', unit: 'pt', d: 1, w: 48 }));
      addStroke(add, sels); return;
    }
    if (tool === 'shadow') { shadowBar(add, sels); return; }
    if (tool === 'contour') { contourBar(add, sels); return; }
    if (tool === 'trans') { transBar(add, sels); return; }
    if (tool === 'fill' || tool === 'pipette') { fillBar(add, sels); return; }
    if (tool === 'freetransform') {
      add(h('span', { class: 'plab' }, 'Modus:'), btn('freetransform', 'Drehen', () => { S.ftMode = 'rotate'; lastSig = ''; buildProp(); }, () => (S.ftMode || 'rotate') === 'rotate'), tbtn('Skalieren', 'Skalieren', () => { S.ftMode = 'scale'; lastSig = ''; buildProp(); }), btn('flipH', 'Horizontal spiegeln', () => SD.flipSel(true)), btn('flipV', 'Vertikal spiegeln', () => SD.flipSel(false)));
      return;
    }
    if (tool === 'zoom' || tool === 'pan') { add(btn('plus', 'Vergrößern', () => SD.zoomAt(1.4)), btn('minus', 'Verkleinern', () => SD.zoomAt(1 / 1.4)), btn('fit', 'Ganze Seite', () => { SD.fitPage(); SD.refresh(); }), tbtn('Alle Objekte', 'F4', () => SD.zoomAll()), tbtn('100 %', '', () => SD.setZoomPct(100))); return; }
    if (tool.startsWith('dim') || tool === 'callout') { add(num('Textgröße', () => (o && o.type === 'dim' ? o.size : 10), v => { sels.filter(x => x.type === 'dim').forEach(x => x.size = Math.max(3, v)); SD.commit('Bemaßung'); }, { label: 'Schrift:', unit: 'pt', d: 1, w: 48 })); addStroke(add, sels); return; }

    if (!sels.length) { pageBar(add); return; }
    objectBar(add, sels);
  }

  function pageBar(add) {
    const page = SD.page();
    const papers = [['', 'Benutzerdefiniert']].concat(Object.keys(M.PAPERS).map(k => [k, k]));
    const cur = () => Object.keys(M.PAPERS).find(k => { const [a, b] = M.PAPERS[k]; return (Math.abs(a - page.w) < .01 && Math.abs(b - page.h) < .01) || (Math.abs(a - page.h) < .01 && Math.abs(b - page.w) < .01); }) || '';
    add(sel('Seitenformat', papers, cur, v => { if (!v) return; let [a, b] = M.PAPERS[v]; if (page.w > page.h) [a, b] = [b, a]; page.w = a; page.h = b; SD.commit('Seitenformat'); SD.fitPage(); SD.refresh(); }, { w: 130 }), sep(),
      num('Breite', () => R.toU(page.w), v => { page.w = Math.max(1, R.fromU(v)); SD.commit('Seitengröße'); SD.fitPage(); SD.refresh(); }, { unit: u(), w: 62 }), num('Höhe', () => R.toU(page.h), v => { page.h = Math.max(1, R.fromU(v)); SD.commit('Seitengröße'); SD.fitPage(); SD.refresh(); }, { unit: u(), w: 62 }), sep(),
      btn('portrait', 'Hochformat', () => { if (page.w > page.h) { [page.w, page.h] = [page.h, page.w]; SD.commit('Hochformat'); SD.fitPage(); SD.refresh(); } }, () => page.w <= page.h), btn('landscape', 'Querformat', () => { if (page.w < page.h) { [page.w, page.h] = [page.h, page.w]; SD.commit('Querformat'); SD.fitPage(); SD.refresh(); } }, () => page.w > page.h), sep(),
      sel('Einheiten', Object.keys(R.UNITS).map(k => [k, R.UNITS[k].n]), () => SD.cur().units, v => { SD.cur().units = v; SD.refresh(); SD.emit('sel'); lastSig = ''; buildProp(); }, { label: 'Einheiten:', w: 100 }), sep(),
      num('Schrittweite', () => R.toU(S.nudge), v => { S.nudge = Math.max(0.001, R.fromU(v)); }, { unit: u(), w: 54 }),
      num('Duplizieren X', () => R.toU(S.dupOff[0]), v => { S.dupOff[0] = R.fromU(v); }, { unit: u(), w: 54 }), num('Duplizieren Y', () => R.toU(S.dupOff[1]), v => { S.dupOff[1] = R.fromU(v); }, { unit: u(), w: 54 }));
    function u() { return R.UNITS[R.unit()].l; }
  }

  function addStroke(add, sels) {
    const o = sels[0], u = R.UNITS[R.unit()].l;
    add(sep(), h('span', { class: 'plab' }, 'Umriss:'), colorBtn('Umrissfarbe', () => (sels[0] ? (sels[0].stroke && sels[0].stroke.col) : S.opts.defaultStroke.col), c => { if (sels.length) SD.setStrokeColor(c); else S.opts.defaultStroke.col = c; }, true),
      num('Umrissbreite', () => R.toU(sels[0] ? (sels[0].stroke ? sels[0].stroke.w : 0) : S.opts.defaultStroke.w), v => { const w = Math.max(0, R.fromU(v)); if (sels.length) SD.setStyle(x => { strokeOf(x).w = w; if (w > 0 && !x.stroke.col) x.stroke.col = U.clone(U.BLACK); }, 'Umrissbreite'); else S.opts.defaultStroke.w = w; }, { unit: u, w: 54, d: 3, presets: STROKE_PRE }),
      sel('Linienstil', [['solid', '────'], ['dash', '─ ─ ─'], ['dot', '· · · ·'], ['dashdot', '─ · ─']], () => (sels[0] && sels[0].stroke ? sels[0].stroke.dash : 'solid') || 'solid', v => { if (sels.length) SD.setStyle(x => { strokeOf(x).dash = v; }, 'Linienstil'); else S.opts.defaultStroke.dash = v; }, { w: 70 }), tbtn('Stift…', 'Umrissstift (F12)', () => SD.penDialog()));
  }

  const SQ = (f1, f2, extra) => `<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">${extra || ''}<rect x="2.5" y="2.5" width="9" height="9" fill="${f1}"/><rect x="8.5" y="8.5" width="9" height="9" fill="${f2}"/></svg>`;
  const WELD = '<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" fill="#555"><path d="M2.5 2.5h9v6h6v9h-9v-6h-6z"/></svg>';
  const TRIM = '<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" fill="none"><path d="M2.5 2.5h9v6h-3v3h-6z" fill="#555"/><path d="M8.5 11.5h9v6h-9z M8.5 8.5v3 M11.5 8.5h-3" stroke-dasharray="2 1.5"/></svg>';
  const INTER = '<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" fill="none"><rect x="2.5" y="2.5" width="9" height="9" stroke-dasharray="2 1.5"/><rect x="8.5" y="8.5" width="9" height="9" stroke-dasharray="2 1.5"/><rect x="8.5" y="8.5" width="3" height="3" fill="#555" stroke="currentColor" stroke-dasharray="none"/></svg>';
  const BACKFRONT = '<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" fill="none"><path d="M2.5 2.5h9v6h-3v3h-6z" fill="#555"/><rect x="8.5" y="8.5" width="9" height="9" stroke-dasharray="2 1.5"/></svg>';
  const FRONTBACK = '<svg viewBox="0 0 20 20" width="20" height="20" stroke="currentColor" stroke-width="1.2" fill="none"><rect x="2.5" y="2.5" width="9" height="9" stroke-dasharray="2 1.5"/><path d="M11.5 8.5h6v9h-9v-6h3z" fill="#555"/></svg>';
  function multiBar(add) {
    add(btn(WELD, 'Vereinen', () => SD.boolean('union')), btn(BACKFRONT, 'Hinteres Objekt minus vorderes (Abziehen)', () => SD.boolean('subtract')), btn(FRONTBACK, 'Vorderes Objekt minus hinteres', () => SD.boolean('subfront')), btn(INTER, 'Schnittmenge', () => SD.boolean('intersect')), sep());
  }
  function objectBar(add, sels) {
    const o = sels[0], u = R.UNITS[R.unit()].l, page = () => SD.page();
    const center = () => { const b = ubox(); return b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : [0, 0]; };
    add(num('X-Position (Mitte)', () => R.toU(center()[0]), v => setPos('x', v), { label: 'X:', w: 70, unit: u }), num('Y-Position (Mitte)', () => R.toU(page().h - center()[1]), v => setPos('y', v), { label: 'Y:', w: 70, unit: u }), sep(),
      num('Breite', () => { const b = ubox(); return b ? R.toU(b[2] - b[0]) : 0; }, v => setSize('w', v), { w: 70, unit: u }), num('Höhe', () => { const b = ubox(); return b ? R.toU(b[3] - b[1]) : 0; }, v => setSize('h', v), { w: 70, unit: u }),
      btn(S.lock ? 'lock' : 'unlock', 'Seitenverhältnis sperren', () => { S.lock = !S.lock; lastSig = ''; buildProp(); }, () => S.lock), sep(),
      num('Skalierung horizontal', () => 100, v => setScale('x', v), { w: 50, unit: '%', d: 1 }), num('Skalierung vertikal', () => 100, v => setScale('y', v), { w: 50, unit: '%', d: 1 }), sep(),
      num('Drehwinkel', () => { if (sels.length === 1 && sels[0].type !== 'group' && sels[0].type !== 'dim') return (360 - (sels[0].rot || 0)) % 360; return 0; }, v => setRot(v), { w: 56, unit: '°', d: 1 }),
      btn('flipH', 'Horizontal spiegeln', () => SD.flipSel(true)), btn('flipV', 'Vertikal spiegeln', () => SD.flipSel(false)), sep());
    if (sels.length >= 2) multiBar(add);
    const hasG = sels.some(x => x.type === 'group');
    const GI = (inner, x) => `<svg viewBox="0 0 22 22" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="2.5" width="13" height="13" stroke-dasharray="1.5 1.5" stroke="#777"/><rect x="5" y="7" width="7" height="7" fill="#fff"/>${inner}${x ? '<path d="M14.5 2.5l5 5m0-5l-5 5" stroke="#d11" stroke-width="1.8"/>' : ''}</svg>`;
    const GRP = GI('<rect x="11" y="11" width="7" height="7" fill="#fff"/>', false), UNG = GI('', true), UNGALL = GI('<rect x="11" y="11" width="6" height="6" fill="#fff"/>', true);
    if (sels.length >= 2 || hasG) add(btn(GRP, 'Gruppieren (Strg+G)', () => SD.group()), btn(UNG, 'Gruppierung aufheben (Strg+U)', () => SD.ungroup()), btn(UNGALL, 'Gruppierung aller Objekte aufheben', () => SD.run('obj.ungroupall')), sep());
    if (sels.length >= 2) add(tbtn('Kombinieren', 'Strg+L', () => SD.combine()), sep());
    if (sels.length === 1 && !hasG && o.subs && o.subs.length) add(tbtn('Auflösen', 'Strg+K', () => SD.breakApart()), sep());
    if (sels.length === 1 && o.type === 'shape' && o.shape === 'rect') {
      const rr = i => () => R.toU(o.rr[i]);
      const cornerIc = d => `<svg viewBox="0 0 20 20" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.5"><path d="${d}"/></svg>`;
      const setType = t => { o.rtype = t; if (!o.rr.some(v => v > 0)) o.rr = [3, 3, 3, 3]; SD.commit('Ecken'); };
      add(btn(cornerIc('M3 17V10A7 7 0 0 1 10 3H17'), 'Abgerundete Ecke', () => setType('round'), () => o.rtype === 'round'),
        btn(cornerIc('M3 17V10A7 7 0 0 0 10 3H17'), 'Gekerbte Ecke (nach innen gerundet)', () => setType('scallop'), () => o.rtype === 'scallop'),
        btn(cornerIc('M3 17V9L9 3H17'), 'Abgeschrägte Ecke', () => setType('chamfer'), () => o.rtype === 'chamfer'));
      const rrField = (i, name) => num('Eckenradius ' + name, rr(i), v => { const r = Math.max(0, R.fromU(v)); if (S.rrLink !== false) o.rr = [r, r, r, r]; else o.rr[i] = r; SD.commit('Eckenradius'); }, { w: 56, unit: u });
      add(h('div', { class: 'rr-grid' }, rrField(0, 'oben links'), rrField(1, 'oben rechts'), rrField(3, 'unten links'), rrField(2, 'unten rechts')),
        btn(S.rrLink !== false ? 'lock' : 'unlock', 'Alle Ecken gleich ändern', () => { S.rrLink = S.rrLink === false; lastSig = ''; buildProp(); }, () => S.rrLink !== false));
      add(sep());
    }
    if (sels.length === 1 && o.type === 'image') add(tbtn('Anpassen…', 'Helligkeit, Sättigung usw. anpassen', () => SD.run('bmp.adjust')), tbtn('Bitmap vektorisieren…', 'Bitmap in Vektoren umwandeln', () => SD.run('bmp.trace')), sep());
    if (sels.length === 1 && o.type === 'shape' && o.shape === 'polygon') add(num('Seiten', () => o.sides, v => { o.sides = U.clamp(Math.round(v), 3, 100); SD.commit('Polygon'); }, { label: 'Seiten:', d: 0, w: 44 }), sep());
    if (sels.length === 1 && o.type === 'shape' && o.shape === 'star') add(num('Zacken', () => o.sides, v => { o.sides = U.clamp(Math.round(v), 3, 100); SD.commit('Stern'); }, { label: 'Zacken:', d: 0, w: 44 }), num('Schärfe', () => o.sharp, v => { o.sharp = U.clamp(v, 1, 99); SD.commit('Stern'); }, { label: 'Schärfe:', d: 0, w: 44 }), sep());
    add(colorBtn('Füllfarbe', () => (o.fill ? o.fill.col : null), c => SD.setFillColor(c), true));
    addStroke(add, sels);
    add(sep(), num('Deckkraft', () => (o.opacity == null ? 1 : o.opacity) * 100, v => SD.setStyle(x => { x.opacity = U.clamp(v, 0, 100) / 100; }, 'Deckkraft'), { label: 'Deckkraft:', unit: '%', w: 44, d: 0 }));
  }

  const FONTS = ['Arial', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas', 'Courier New', 'Georgia', 'Impact', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'sans-serif', 'serif', 'monospace'];
  function textBar(add, sels) {
    const ts = sels.filter(o => o.type === 'text'), o = ts[0];
    const apply = (fn, l) => { if (ts.length) { ts.forEach(x => { fn(x); R.syncText(x); }); SD.commit(l || 'Text'); } };
    add(sel('Schriftart', FONTS.map(f => [f, f]), () => (o ? o.font : S.opts.font), v => { S.opts.font = v; apply(x => x.font = v); }, { w: 150 }),
      num('Schriftgröße', () => (o ? o.size : S.opts.fontSize), v => { S.opts.fontSize = Math.max(1, v); apply(x => x.size = Math.max(1, v)); }, { unit: 'pt', w: 52, d: 1 }), sep(),
      tbtn('F', 'Fett', () => apply(x => x.bold = !x.bold)), tbtn('K', 'Kursiv', () => apply(x => x.italic = !x.italic)), tbtn('U', 'Unterstrichen', () => apply(x => x.underline = !x.underline)), sep(),
      tbtn('⯇', 'Linksbündig', () => apply(x => x.align = 'left')), tbtn('≡', 'Zentriert', () => apply(x => x.align = 'center')), tbtn('⯈', 'Rechtsbündig', () => apply(x => x.align = 'right')), sep(),
      num('Zeilenabstand', () => (o ? o.lh * 100 : 120), v => apply(x => x.lh = Math.max(0.5, v / 100)), { label: 'Abstand:', unit: '%', w: 48, d: 0 }), sep(),
      colorBtn('Textfarbe', () => (o && o.fill ? o.fill.col : U.BLACK), c => { if (c) ts.forEach(x => { x.fill = { t: 'solid', col: c }; }); SD.commit('Textfarbe'); }), sep(),
      tbtn('In Kurven', 'Text in Kurven umwandeln (Strg+Q)', () => SD.toCurves()));
  }
  function shadowBar(add, sels) {
    const o = sels[0], sh = () => (o && o.shadow) || { on: false, dx: 2, dy: 2, blur: 3, col: U.BLACK, op: 0.6 };
    const set = (k, v) => SD.setStyle(x => { x.shadow = Object.assign({ on: true, dx: 2, dy: 2, blur: 3, col: U.BLACK, op: 0.6 }, x.shadow || {}, { [k]: v, on: true }); }, 'Schatten');
    if (!o) { add(h('span', { class: 'phint' }, 'Objekt auswählen, dann ziehen. Vom Rand aus ziehen: Schatten geht von dieser Kante weg.')); return; }
    const un = R.UNITS[R.unit()].l, edge = () => !!sh().edge;
    add(num('Versatz X', () => R.toU(edge() ? sh().vx || 0 : sh().dx), v => set(edge() ? 'vx' : 'dx', R.fromU(v)), { label: 'X:', w: 52, unit: un }), num('Versatz Y', () => R.toU(edge() ? sh().vy || 0 : sh().dy), v => set(edge() ? 'vy' : 'dy', R.fromU(v)), { label: 'Y:', w: 52, unit: un }),
      num('Weichzeichnen', () => R.toU(sh().blur), v => set('blur', Math.max(0, R.fromU(v))), { label: 'Weichzeichnen:', w: 52 }), num('Deckkraft', () => sh().op * 100, v => set('op', U.clamp(v, 0, 100) / 100), { label: 'Deckkraft:', unit: '%', w: 44, d: 0, slider: [0, 100] }),
      colorBtn('Schattenfarbe', () => sh().col, c => set('col', c)), sep(), tbtn('Schatten entfernen', '', () => SD.run('fx.shadowoff')));
  }
  function contourBar(add, sels) {
    const o = sels[0]; if (!o || o.type === 'group' || o.type === 'dim') { add(h('span', { class: 'phint' }, 'Objekt auswählen, dann nach außen ziehen, um eine Kontur zu erzeugen.')); return; }
    const c = () => o.contour || { w: 0, steps: 1, join: 'round', col: S.contourCol || { m: 'rgb', v: [200, 20, 20] } };
    const set = (k, v) => SD.setStyle(x => { x.contour = Object.assign({ w: 2, steps: 1, join: 'round', col: S.contourCol || { m: 'rgb', v: [200, 20, 20] } }, x.contour || {}, { [k]: v }); if (k === 'col') S.contourCol = v; }, 'Kontur');
    add(num('Konturbreite', () => R.toU(c().w), v => set('w', Math.max(0, R.fromU(v))), { label: 'Breite:', w: 62, unit: R.UNITS[R.unit()].l, d: 3 }),
      num('Schritte', () => c().steps, v => set('steps', U.clamp(Math.round(v), 1, 50)), { label: 'Schritte:', w: 40, d: 0 }), sep(),
      sel('Konturecken', [['round', 'Runde Ecken'], ['miter', 'Spitze Ecken']], () => c().join || 'round', v => set('join', v), { label: 'Ecken:', w: 110 }),
      colorBtn('Konturfarbe', () => c().col, col => set('col', col || U.BLACK)), colorBtn('Konturfarbe innen (bei mehreren Schritten)', () => c().col2 || c().col, col => set('col2', col || U.BLACK)), sep(),
      tbtn('Kontur entfernen', '', () => SD.setStyle(x => { x.contour = null; }, 'Kontur entfernen')));
  }
  function transBar(add, sels) {
    const o = sels[0]; if (!o) { add(h('span', { class: 'phint' }, 'Objekt auswählen, dann ziehen für einen Transparenzverlauf.')); return; }
    const type = () => (o.trans && o.trans.t === 'linear' ? 'linear' : o.opacity < 1 ? 'uniform' : 'none');
    add(sel('Transparenztyp', [['none', 'Keine'], ['uniform', 'Einheitlich'], ['linear', 'Linear']], type, v => { SD.setStyle(x => { if (v === 'none') { x.opacity = 1; x.trans = null; } else if (v === 'uniform') { x.trans = null; if (x.opacity >= 1) x.opacity = 0.5; } else { x.opacity = 1; x.trans = x.trans && x.trans.t === 'linear' ? x.trans : { t: 'linear', a1: 0, a2: 100, angle: 90 }; } }, 'Transparenz'); lastSig = ''; }, { w: 100 }),
      num('Transparenz', () => (1 - o.opacity) * 100, v => SD.setStyle(x => { x.opacity = 1 - U.clamp(v, 0, 100) / 100; }, 'Transparenz'), { label: 'Einheitlich:', unit: '%', w: 44, d: 0, slider: [0, 100] }),
      num('Anfang', () => (o.trans ? o.trans.a1 : 0), v => SD.setStyle(x => { if (x.trans) x.trans.a1 = U.clamp(v, 0, 100); }, 'Transparenz'), { label: 'Anfang:', unit: '%', w: 44, d: 0 }),
      num('Ende', () => (o.trans ? o.trans.a2 : 100), v => SD.setStyle(x => { if (x.trans) x.trans.a2 = U.clamp(v, 0, 100); }, 'Transparenz'), { label: 'Ende:', unit: '%', w: 44, d: 0 }));
  }
  function fillBar(add, sels) {
    const o = sels[0];
    if (!o) { add(h('span', { class: 'phint' }, 'Objekt auswählen. Ziehen im Objekt erzeugt einen Farbverlauf, Klick setzt die Füllung.'), colorBtn('Aktuelle Füllfarbe', () => S.fillCol, c => { if (c) S.fillCol = c; })); return; }
    add(sel('Füllungstyp', [['none', 'Keine'], ['solid', 'Einheitlich'], ['linear', 'Linearer Verlauf'], ['radial', 'Radialer Verlauf']], () => (o.fill ? o.fill.t : 'none'), v => {
      SD.setStyle(x => { if (x.type === 'dim') return; const c1 = x.fill && x.fill.col || S.fillCol, c2 = x.fill && x.fill.c2 || U.WHITE; x.fill = v === 'none' ? null : v === 'solid' ? { t: 'solid', col: c1 } : { t: v, col: c1, c2, angle: 90 }; }, 'Füllung'); lastSig = '';
    }, { w: 120 }),
      colorBtn('Farbe 1', () => (o.fill ? o.fill.col : null), c => SD.setFillColor(c), true),
      colorBtn('Farbe 2 (Verlauf)', () => (o.fill && o.fill.c2 ? o.fill.c2 : U.WHITE), c => SD.setStyle(x => { if (x.fill && x.fill.t !== 'solid') x.fill.c2 = c || U.WHITE; }, 'Verlauf')),
      num('Verlaufswinkel', () => (o.fill && o.fill.angle) || 0, v => SD.setStyle(x => { if (x.fill && x.fill.t === 'linear') { x.fill.angle = v; delete x.fill.g; } }, 'Verlauf'), { label: 'Winkel:', unit: '°', w: 48, d: 0 }));
  }

  /* ---------- Docker ---------- */
  const DOCKERS = [['align', 'alignL', 'Ausrichten und verteilen'], ['objects', 'layers', 'Objekte'], ['pages', 'new', 'Seiten'], ['transform', 'transform', 'Transformation'], ['shapes', 'shapes', 'Formen'], ['props', 'props', 'Eigenschaften']];
  S.docker = null; let tfTab = 'pos', tfVals = { x: 0, y: 0, rel: true, ang: 0, sx: 100, sy: 100, w: 0, hh: 0 };
  function buildDockerTabs() {
    const t = $('#dockertabs'); t.innerHTML = '';
    DOCKERS.forEach(d => t.append(h('button', { class: 'dtabb' + (S.docker === d[0] ? ' on' : ''), title: d[2], onclick: () => SD.openDocker(S.docker === d[0] ? null : d[0]), html: ic(d[1], 18) })));
  }
  SD.openDocker = function (id, sub) {
    S.docker = id; if (sub) tfTab = sub;
    document.body.classList.toggle('docker-open', !!id);
    buildDockerTabs(); buildDocker(); setTimeout(() => SD.refresh(), 10);
  };
  const A = SD.A;
  A['win.align'] = () => SD.openDocker('align'); A['win.objects'] = () => SD.openDocker('objects'); A['win.transform'] = () => SD.openDocker('transform');
  A['win.shapes'] = () => SD.openDocker('shapes'); A['win.props'] = () => SD.openDocker('props'); A['win.close'] = () => SD.openDocker(null);
  A['win.pos'] = () => SD.openDocker('transform', 'pos'); A['win.rot'] = () => SD.openDocker('transform', 'rot'); A['win.scale'] = () => SD.openDocker('transform', 'scale'); A['win.size'] = () => SD.openDocker('transform', 'size');

  function buildDocker() {
    const d = $('#docker'); d.innerHTML = ''; if (!S.docker) return;
    const def = DOCKERS.find(x => x[0] === S.docker);
    const head = h('div', { class: 'dk-head' }, def[2], h('button', { class: 'x', onclick: () => SD.openDocker(null), html: ic('x', 14) }));
    const body = h('div', { class: 'dk-body' }); d.append(head, body);
    ({ align: dkAlign, objects: dkObjects, pages: dkPages, transform: dkTransform, shapes: dkShapes, props: dkProps })[S.docker](body);
  }
  function sect(title) { return h('div', { class: 'dk-sec' }, title); }
  let alignRef = 'sel', alignPt = [0, 0], distRef = 'sel';
  function dkAlign(b) {
    const g = (icon, title, f, on) => { const x = h('button', { class: 'pbtn', title, onclick: f, html: ic(icon, 20) }); if (on) x.classList.toggle('on', on()); return x; };
    const ref = (id, icon, title) => g(icon, title, () => { alignRef = id; buildDocker(); }, () => alignRef === id);
    const A_ = k => () => { if (SD.selObjs().length) SD.align(k, alignRef, [alignPt[0], alignPt[1]]); };
    b.append(sect('Ausrichten'), h('div', { class: 'dk-icons' }, g('alignL', 'Links', A_('l')), g('alignCH', 'Horizontal zentrieren', A_('ch')), g('alignR', 'Rechts', A_('r')), g('alignT', 'Oben', A_('t')), g('alignCV', 'Vertikal zentrieren', A_('cv')), g('alignB', 'Unten', A_('b'))),
      h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Ausrichten an:'), ref('sel', 'refSel', 'Aktive Objekte'), ref('edge', 'refEdge', 'Seitenränder'), ref('center', 'refCenter', 'Seitenmitte'), ref('grid', 'refGrid', 'Raster'), ref('point', 'refPoint', 'Angegebener Punkt')));
    if (alignRef === 'point') b.append(h('div', { class: 'dk-icons' }, num('Punkt X', () => R.toU(alignPt[0]), v => { alignPt[0] = R.fromU(v); }, { label: 'X:', w: 70, unit: R.UNITS[R.unit()].l }), num('Punkt Y', () => R.toU(alignPt[1]), v => { alignPt[1] = R.fromU(v); }, { label: 'Y:', w: 70, unit: R.UNITS[R.unit()].l })));
    if (alignRef === 'center') b.append(h('div', { class: 'dk-icons' }, tbtn('Auf Seitenmitte zentrieren', 'Taste P', () => SD.centerOnPage())));
    const D = (axis, mode, icon, title) => g(icon, title, () => SD.distribute(axis, mode, distRef));
    b.append(sect('Verteilen'), h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Horizontal:'), D('h', 'min', 'alignL', 'Linke Kanten'), D('h', 'mid', 'alignCH', 'Mitten'), D('h', 'max', 'alignR', 'Rechte Kanten'), D('h', 'space', 'dS', 'Gleiche Abstände')),
      h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Vertikal:'), D('v', 'min', 'alignT', 'Obere Kanten'), D('v', 'mid', 'alignCV', 'Mitten'), D('v', 'max', 'alignB', 'Untere Kanten'), D('v', 'space', 'dS', 'Gleiche Abstände')),
      h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Verteilen auf:'), g('refSel', 'Auswahlbereich', () => { distRef = 'sel'; buildDocker(); }, () => distRef === 'sel'), g('refEdge', 'Seite', () => { distRef = 'page'; buildDocker(); }, () => distRef === 'page')),
      sect('Pixelgitter'), h('div', { class: 'dk-icons' }, tbtn('An Pixelgitter ausrichten', 'Rundet Positionen auf ganze Pixel', () => { const px = 25.4 / 96; SD.selObjs().forEach(o => { const b = M.aabb(o); M.translate(o, Math.round(b[0] / px) * px - b[0], Math.round(b[1] / px) * px - b[1]); }); SD.commit('Pixelgitter'); })));
  }
  function dkObjects(b) {
    const page = SD.page();
    b.append(h('div', { class: 'dk-icons' }, tbtn('+ Ebene', 'Neue Ebene', () => { page.layers.push(M.newLayer('Ebene ' + (page.layers.length + 1))); page.curLayer = page.layers.length - 1; SD.commit('Ebene'); buildDocker(); }),
      tbtn('Ebene löschen', '', () => { if (page.layers.length < 2) return; const l = SD.layer(); page.layers.splice(page.layers.indexOf(l), 1); page.curLayer = 0; SD.setSel([]); SD.commit('Ebene löschen'); buildDocker(); })));
    [...page.layers].reverse().forEach(l => {
      const idx = page.layers.indexOf(l);
      const head = h('div', { class: 'ly-head' + (idx === (page.curLayer || 0) ? ' cur' : ''), onclick: () => { page.curLayer = idx; buildDocker(); } },
        h('button', { class: 'pbtn sm' + (l.visible ? ' on' : ''), title: 'Sichtbar', onclick: e => { e.stopPropagation(); l.visible = !l.visible; SD.commit('Ebene'); buildDocker(); }, html: ic('eye', 14) }),
        h('button', { class: 'pbtn sm' + (l.locked ? ' on' : ''), title: 'Gesperrt', onclick: e => { e.stopPropagation(); l.locked = !l.locked; SD.commit('Ebene'); buildDocker(); }, html: ic(l.locked ? 'lock' : 'unlock', 14) }),
        h('button', { class: 'pbtn sm' + (l.printable ? ' on' : ''), title: 'Druckbar / exportierbar', onclick: e => { e.stopPropagation(); l.printable = !l.printable; SD.commit('Ebene'); buildDocker(); }, html: ic('print', 14) }),
        h('span', { class: 'ly-name', ondblclick: e => { const inp = h('input', { value: l.name }); e.target.replaceWith(inp); inp.focus(); inp.select(); const ok = () => { l.name = inp.value || l.name; SD.commit('Ebene'); buildDocker(); }; inp.onblur = ok; inp.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Enter') ok(); }; } }, l.name));
      b.append(head);
      [...l.objs].reverse().forEach(o => {
        const li = h('div', { class: 'ly-obj' + (SD.isSel(o.id) ? ' on' : ''), onclick: e => { if (l.locked) return; SD.setSel(e.shiftKey ? SD.cur().sel.concat(o.id) : [o.id]); } },
          h('i', { class: 'swatch', style: o.fill && o.fill.col ? `background:${U.css(o.fill.col)}` : 'background:#fff;border:1px dashed #aaa' }), SD.typeName(o) + (o.name ? ': ' + o.name : ''));
        b.append(li);
      });
    });
  }
  function dkPages(b) {
    const doc = SD.doc();
    b.append(h('div', { class: 'dk-icons' }, tbtn('+ Seite', 'Seite hinzufügen', () => { SD.run('page.add'); buildDocker(); }), tbtn('Duplizieren', '', () => SD.run('page.dup')), tbtn('Löschen', '', () => SD.run('page.del'))));
    doc.pages.forEach((p, i) => b.append(h('div', { class: 'ly-obj' + (i === doc.cur ? ' on' : ''), style: 'padding-left:8px', onclick: () => { SD.gotoPage(i); buildDocker(); }, ondblclick: () => SD.run('page.rename') }, `${i + 1}. ${p.name}`, h('span', { class: 'note', style: 'margin-left:auto' }, `${R.fmt(p.w, false)} × ${R.fmt(p.h, false)} ${R.UNITS[R.unit()].l}`))));
  }
  function dkTransform(b) {
    const tabs = [['pos', 'Position'], ['rot', 'Drehen'], ['scale', 'Skalieren'], ['size', 'Größe']];
    b.append(h('div', { class: 'tf-tabs' }, tabs.map(t => h('button', { class: tfTab === t[0] ? 'on' : '', onclick: () => { tfTab = t[0]; buildDocker(); } }, t[1]))));
    const sels = selection(), bb = ubox(); const u = R.UNITS[R.unit()].l, page = SD.page();
    const ctr = bb ? [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2] : [0, 0];
    const fields = [], f = (label, key, unit, d) => { const el = num(label, () => tfVals[key], v => { tfVals[key] = v; }, { label, unit, w: 80, d: d == null ? 3 : d }); return el; };
    if (tfTab === 'pos') {
      tfVals.x = tfVals.rel ? 0 : R.toU(ctr[0]); tfVals.y = tfVals.rel ? 0 : R.toU(page.h - ctr[1]);
      const rel = h('input', { type: 'checkbox', checked: tfVals.rel, onchange: e => { tfVals.rel = e.target.checked; buildDocker(); } });
      b.append(h('div', { class: 'dk-col' }, f('Horizontal:', 'x', u), f('Vertikal:', 'y', u), h('label', { class: 'frow' }, rel, ' Relative Position'), tbtn('Anwenden', '', () => {
        if (!bb) return; const x = R.fromU(tfVals.x), y = R.fromU(tfVals.y);
        const dx = tfVals.rel ? x : x - ctr[0], dy = tfVals.rel ? -y : (page.h - y) - ctr[1];
        sels.forEach(o => M.translate(o, dx, dy)); SD.commit('Position'); buildDocker();
      })));
    } else if (tfTab === 'rot') {
      b.append(h('div', { class: 'dk-col' }, f('Winkel:', 'ang', '°', 1), tbtn('Anwenden', 'Gegen den Uhrzeigersinn', () => { if (!bb) return; sels.forEach(o => M.rotateAbout(o, ctr[0], ctr[1], -tfVals.ang)); SD.commit('Drehen'); })));
    } else if (tfTab === 'scale') {
      tfVals.sx = tfVals.sy = 100;
      b.append(h('div', { class: 'dk-col' }, f('Horizontal:', 'sx', '%', 1), f('Vertikal:', 'sy', '%', 1), tbtn('Anwenden', '', () => { if (!bb) return; const sx = tfVals.sx / 100, sy = S.lock ? sx : tfVals.sy / 100; sels.forEach(o => M.scaleWorld(o, ctr[0], ctr[1], sx, sy)); SD.commit('Skalieren'); }), h('label', { class: 'frow' }, h('input', { type: 'checkbox', checked: S.lock, onchange: e => { S.lock = e.target.checked; } }), ' Proportional')));
    } else {
      tfVals.w = bb ? R.toU(bb[2] - bb[0]) : 0; tfVals.hh = bb ? R.toU(bb[3] - bb[1]) : 0;
      b.append(h('div', { class: 'dk-col' }, f('Breite:', 'w', u), f('Höhe:', 'hh', u), tbtn('Anwenden', '', () => { if (!bb) return; const w0 = bb[2] - bb[0], h0 = bb[3] - bb[1]; let sx = R.fromU(tfVals.w) / (w0 || 1), sy = R.fromU(tfVals.hh) / (h0 || 1); sels.forEach(o => M.scaleWorld(o, ctr[0], ctr[1], sx, sy)); SD.commit('Größe'); }), h('div', { class: 'note' }, 'Die Seitenverhältnisse werden nur beibehalten, wenn beide Werte entsprechend gesetzt sind.')));
    }
    if (!bb) b.append(h('div', { class: 'note' }, 'Zuerst ein Objekt auswählen.'));
  }
  function dkShapes(b) {
    const big = (icon, title, desc, f) => h('button', { class: 'bigbtn', onclick: f }, h('span', { html: ic(icon, 28) }), h('span', {}, h('b', {}, title), h('br'), h('small', {}, desc)));
    b.append(sect('Formoperationen'), big('shapes', 'Vereinen', 'Mehrere Formen zu einer verbinden', () => SD.boolean('union')), big('shapes', 'Abziehen', 'Vordere Formen von der hintersten abziehen', () => SD.boolean('subtract')), big('shapes', 'Schnittmenge', 'Nur der überlappende Bereich bleibt', () => SD.boolean('intersect')),
      h('div', { class: 'note' }, 'Mindestens zwei Formen oder Kurven auswählen. Die Ergebnisse werden fein nachgezeichnet und sind danach normale, bearbeitbare Kurven.'),
      sect('Weitere'), big('obj', 'Kombinieren', 'Zu einem Pfad mit Löchern zusammenfügen', () => SD.combine()), big('obj', 'Auflösen', 'Zusammengesetzten Pfad trennen', () => SD.breakApart()));
  }
  function dkProps(b) {
    const sels = selection(), o = sels[0];
    if (!o) { b.append(h('div', { class: 'note' }, 'Zuerst ein Objekt auswählen.')); return; }
    const mk = [];
    const fillType = sel('Füllung', [['none', 'Keine'], ['solid', 'Einheitlich'], ['linear', 'Linearer Verlauf'], ['radial', 'Radialer Verlauf']], () => (o.fill ? o.fill.t : 'none'), v => { SD.setStyle(x => { if (x.type === 'dim') return; const c1 = x.fill && x.fill.col || S.fillCol, c2 = x.fill && x.fill.c2 || U.WHITE; x.fill = v === 'none' ? null : v === 'solid' ? { t: 'solid', col: c1 } : { t: v, col: c1, c2, angle: 90 }; }, 'Füllung'); buildDocker(); });
    const col2 = o.fill && o.fill.t !== 'solid';
    const u = R.UNITS[R.unit()].l;
    b.append(sect('Füllung'), h('div', { class: 'dk-col' }, fillType, h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Farbe 1'), colorBtn('Farbe 1', () => (o.fill ? o.fill.col : null), c => SD.setFillColor(c), true), col2 ? [h('span', { class: 'pl' }, 'Farbe 2'), colorBtn('Farbe 2', () => o.fill.c2, c => SD.setStyle(x => { if (x.fill && x.fill.t !== 'solid') x.fill.c2 = c || U.WHITE; }, 'Verlauf'))] : null),
      o.fill && o.fill.t === 'linear' ? num('Winkel', () => o.fill.angle || 0, v => SD.setStyle(x => { if (x.fill && x.fill.t === 'linear') { x.fill.angle = v; delete x.fill.g; } }, 'Verlauf'), { label: 'Winkel:', unit: '°', w: 70, d: 0 }) : null),
      sect('Umriss'), h('div', { class: 'dk-col' }, h('div', { class: 'dk-icons' }, h('span', { class: 'pl' }, 'Farbe'), colorBtn('Umrissfarbe', () => (o.stroke && o.stroke.col), c => SD.setStrokeColor(c), true)),
        num('Breite', () => R.toU(o.stroke ? o.stroke.w : 0), v => SD.setStyle(x => { strokeOf(x).w = Math.max(0, R.fromU(v)); if (x.stroke.w > 0 && !x.stroke.col) x.stroke.col = U.clone(U.BLACK); }, 'Umrissbreite'), { label: 'Breite:', unit: u, w: 70 }),
        sel('Linienstil', [['solid', 'Durchgehend'], ['dash', 'Gestrichelt'], ['dot', 'Gepunktet'], ['dashdot', 'Strich-Punkt']], () => (o.stroke && o.stroke.dash) || 'solid', v => SD.setStyle(x => { strokeOf(x).dash = v; }, 'Linienstil'), { label: 'Stil:' }),
        sel('Ecken', [['miter', 'Spitz'], ['round', 'Rund'], ['bevel', 'Abgeschrägt']], () => (o.stroke && o.stroke.join) || 'miter', v => SD.setStyle(x => { strokeOf(x).join = v; }, 'Ecken'), { label: 'Ecken:' }),
        sel('Enden', [['butt', 'Flach'], ['round', 'Rund'], ['square', 'Quadratisch']], () => (o.stroke && o.stroke.cap) || 'butt', v => SD.setStyle(x => { strokeOf(x).cap = v; }, 'Enden'), { label: 'Enden:' })),
      sect('Deckkraft'), h('div', { class: 'dk-col' }, num('Deckkraft', () => o.opacity * 100, v => SD.setStyle(x => { x.opacity = U.clamp(v, 0, 100) / 100; }, 'Deckkraft'), { label: 'Deckkraft:', unit: '%', w: 70, d: 0 })),
      sect('Schatten'), h('div', { class: 'dk-icons' }, tbtn('Hinzufügen', '', () => { SD.run('fx.shadow'); buildDocker(); }), tbtn('Entfernen', '', () => { SD.run('fx.shadowoff'); buildDocker(); })));
  }

  /* ---------- Neuaufbau bei Ereignissen ---------- */
  let pt = null;
  const sched = () => { buildProp(); };
  SD.on('tool', () => { lastSig = ''; buildProp(); });
  SD.on('sel', () => { buildProp(); if (S.docker === 'objects' || S.docker === 'props' || S.docker === 'transform') { clearTimeout(pt); pt = setTimeout(buildDocker, 80); } });
  SD.on('propchange', () => { buildProp(); });
  SD.on('doc', () => { lastSig = ''; buildProp(); if (S.docker) buildDocker(); });
  SD.on('dirty', () => { if (S.docker === 'objects') buildDocker(); });
  SD.rebuildProp = () => { lastSig = ''; buildProp(); };
  SD.initUI2 = function () { buildDockerTabs(); };
})(window.SD);
