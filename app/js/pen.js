/* SyZDraw – Umrissstift-Dialog (Farbe, Breite, Stil, Gehrungswinkel, Ecken, Linienenden) wie in CorelDRAW */
(function () {
  const SD = window.SD, U = SD.U, R = SD.R, S = SD.S, h = U.h;

  /* Strichstile: dashes = Vielfache der Linienbreite; k = Kurzschlüssel für die alten Stile */
  const DASHES = [
    { k: 'solid' },
    { k: 'dash' },
    { k: 'dot' },
    { k: 'dashdot' },
    { d: [8, 3] }, { d: [6, 6] }, { d: [4, 2] }, { d: [3, 3] }, { d: [2, 2] }, { d: [1, 1] }, { d: [12, 4] },
    { d: [8, 3, 1, 3] }, { d: [10, 3, 1, 3, 1, 3] }, { d: [6, 3, 2, 3] }, { d: [1, 3] }, { d: [2, 6] }, { d: [16, 6] }
  ];
  const LEGACY = { dash: [4 * 3.33, 3 * 3.33], dot: [0.1, 2 * 3.33], dashdot: [4 * 3.33, 2 * 3.33, 0.1, 2 * 3.33] };
  const arrOf = e => e.d || LEGACY[e.k] || null;
  function previewSvg(e, w, h2) {
    const a = arrOf(e), dd = a ? a.map(v => Math.max(0.1, v * 1.6)).join(' ') : '';
    return `<svg width="${w}" height="${h2 || 14}" viewBox="0 0 ${w} ${h2 || 14}"><line x1="4" y1="${(h2 || 14) / 2}" x2="${w - 4}" y2="${(h2 || 14) / 2}" stroke="#000" stroke-width="1.6" ${dd ? `stroke-dasharray="${dd}"` : ''} stroke-linecap="${e.k === 'dot' ? 'round' : 'butt'}"/></svg>`;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const keyOfStroke = st => st.dashes && st.dashes.length ? DASHES.findIndex(e => e.d && same(e.d, st.dashes)) : DASHES.findIndex(e => e.k === (st.dash || 'solid'));

  const PRE = [['Keine', 0], ['Haarlinie', 0.076], ['0.1 mm', 0.1], ['0.2 mm', 0.2], ['0.25 mm', 0.25], ['0.5 mm', 0.5], ['0.75 mm', 0.75], ['1.0 mm', 1], ['1.5 mm', 1.5], ['2.0 mm', 2], ['2.5 mm', 2.5], ['3.0 mm', 3], ['4.0 mm', 4], ['5.0 mm', 5], ['10.0 mm', 10]];

  /* Aufklapp-Liste unter einem Element */
  function popup(anchor, items, onPick, minW) {
    const old = document.getElementById('sd-pen-pop'); if (old) old.remove();
    const r = anchor.getBoundingClientRect();
    const pop = h('div', { id: 'sd-pen-pop', style: `position:fixed;left:${r.left}px;top:${r.bottom + 1}px;min-width:${Math.max(minW || 0, r.width)}px;max-height:${Math.max(120, innerHeight - r.bottom - 12)}px;overflow:auto;background:#fff;color:#111;border:1px solid #1e6fd6;box-shadow:0 4px 14px rgba(0,0,0,.3);z-index:100000;font:13px sans-serif` });
    const close = () => { pop.remove(); window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
    const away = ev => { if (!pop.contains(ev.target)) close(); }, esc = ev => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
    items.forEach((it, i) => {
      const el = h('div', { style: 'padding:3px 10px;cursor:pointer;white-space:nowrap' });
      if (it.html) el.innerHTML = it.html; else el.textContent = it.label;
      el.addEventListener('pointerenter', () => { el.style.background = '#cfe3fb'; }); el.addEventListener('pointerleave', () => { el.style.background = ''; });
      el.addEventListener('pointerdown', ev => { ev.preventDefault(); ev.stopPropagation(); close(); onPick(i); });
      pop.append(el);
    });
    document.body.append(pop); window.addEventListener('pointerdown', away, true); window.addEventListener('keydown', esc, true);
  }

  const CSS = `
  .pen-grid{display:grid;grid-template-columns:130px 1fr;gap:9px 10px;align-items:center;font-size:13px}
  .pen-grid>span.l{color:inherit}
  .pen-box{display:flex;align-items:center;height:26px;border:1px solid #8a8a8a;background:#fff;color:#111;box-sizing:border-box}
  .pen-box input{border:0;outline:0;height:22px;padding:0 6px;background:transparent;color:#111;font:13px sans-serif;flex:1 1 0;width:0;min-width:0}
  .pen-box .dd{flex:none;width:20px;height:100%;border:0;border-left:1px solid #b5b5b5;background:#f1f1f1;cursor:pointer;font-size:9px;padding:0;color:#222}
  .pen-box .dd:hover{background:#dbe9fb}
  .pen-box.focus{border-color:#1e6fd6}
  .pen-opts{display:flex;gap:6px}
  .pen-opts button{width:38px;height:34px;border:1px solid #b5b5b5;background:#fff;border-radius:2px;cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center}
  .pen-opts button.on{border-color:#1e6fd6;background:#dbe9fb;box-shadow:0 0 0 1px #1e6fd6 inset}
  .pen-opts button svg{pointer-events:none}`;
  if (!document.getElementById('sd-pen-css')) { const st = document.createElement('style'); st.id = 'sd-pen-css'; st.textContent = CSS; document.head.append(st); }

  const joinSvg = j => `<svg width="26" height="26" viewBox="0 0 26 26"><path d="M5 23V5h18" fill="none" stroke="#222" stroke-width="7" stroke-linejoin="${j}" stroke-linecap="butt"/><path d="M5 23V5h18" fill="none" stroke="#fff" stroke-width="1.2"/></svg>`;
  const capSvg = c => `<svg width="30" height="26" viewBox="0 0 30 26"><path d="M6 13h18" fill="none" stroke="#222" stroke-width="9" stroke-linecap="${c}"/><path d="M6 13h18" fill="none" stroke="#fff" stroke-width="1.2"/></svg>`;

  SD.penDialog = function () {
    const sels = SD.selObjs();
    const leaf = (() => { const w = o => o.type === 'group' ? (o.children.map(w).find(Boolean)) : (o.stroke ? o : null); for (const o of sels) { const r = w(o); if (r) return r; } return null; })();
    const base = { col: U.clone(U.BLACK), w: 0.2, dash: 'solid', cap: 'butt', join: 'miter', miterAngle: 5 };
    const st = Object.assign(base, U.clone(leaf ? leaf.stroke : S.opts.defaultStroke) || {});
    if (st.miterAngle == null) st.miterAngle = 5;
    const unit = R.UNITS[R.unit()].l;

    /* Farbe */
    const sw = h('div', { style: 'flex:1;height:100%;cursor:pointer;margin:2px;border:1px solid #666;box-sizing:border-box' });
    const colDD = h('button', { class: 'dd', type: 'button', title: 'Umrissfarbe' }, '▼');
    const colBox = h('div', { class: 'pen-box', style: 'width:122px;height:28px' }, sw, colDD);
    const pickCol = () => SD.pickColor(st.col, 'Umrissfarbe', c => { st.col = c; upd(); }, true);
    sw.addEventListener('click', pickCol); colDD.addEventListener('click', pickCol);

    /* Breite */
    const wIn = h('input', { type: 'text', title: 'Breite' }), wDD = h('button', { class: 'dd', type: 'button', title: 'Vorauswahl' }, '▼');
    const wBox = h('div', { class: 'pen-box', style: 'width:122px' }, wIn, wDD);
    const fmtW = mm => { const v = R.toU(mm); const t = String(U.round(v, 3)).replace('.', ','); return t + ' ' + unit; };
    const readW = () => { const v = parseFloat(String(wIn.value).replace(',', '.').replace(/[^\d.\-]/g, '')); if (!isNaN(v)) st.w = Math.max(0, R.fromU(v)); };
    wIn.addEventListener('change', () => { readW(); upd(); }); wIn.addEventListener('focus', () => { wIn.select(); wBox.classList.add('focus'); }); wIn.addEventListener('blur', () => wBox.classList.remove('focus'));
    wIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { readW(); upd(); } });
    wDD.addEventListener('click', () => popup(wBox, PRE.map(p => ({ label: p[0] })), i => { st.w = PRE[i][1]; upd(); }, 110));

    /* Stil */
    const stBox = h('div', { class: 'pen-box', style: 'width:230px;cursor:pointer' });
    const stView = h('div', { style: 'flex:1;display:flex;align-items:center;padding-left:4px' });
    const stDD = h('button', { class: 'dd', type: 'button', title: 'Stil' }, '▼');
    stBox.append(stView, stDD);
    const openStyles = () => popup(stBox, DASHES.map(e => ({ html: previewSvg(e, 210, 14) })), i => {
      const e = DASHES[i];
      if (e.d) { st.dash = 'dash'; st.dashes = e.d.slice(); } else { st.dash = e.k; delete st.dashes; }
      upd();
    }, 230);
    stBox.addEventListener('click', openStyles);

    /* Gehrungswinkel */
    const mIn = h('input', { type: 'text', title: 'Gehrungswinkel' });
    const mBox = h('div', { class: 'pen-box', style: 'width:84px' }, mIn);
    mIn.addEventListener('keydown', e => e.stopPropagation()); mIn.addEventListener('focus', () => mIn.select());
    mIn.addEventListener('change', () => { const v = parseFloat(String(mIn.value).replace(',', '.')); if (!isNaN(v)) st.miterAngle = Math.min(180, Math.max(1, v)); upd(); });

    /* Ecken / Enden */
    const joinBtns = [['miter', 'Spitze Ecken'], ['round', 'Runde Ecken'], ['bevel', 'Abgeschrägte Ecken']].map(([v, t]) => { const b = h('button', { type: 'button', title: t, html: joinSvg(v) }); b.addEventListener('click', () => { st.join = v; upd(); }); b.dataset.v = v; return b; });
    const capBtns = [['butt', 'Flache Enden'], ['round', 'Runde Enden'], ['square', 'Quadratische Enden']].map(([v, t]) => { const b = h('button', { type: 'button', title: t, html: capSvg(v) }); b.addEventListener('click', () => { st.cap = v; upd(); }); b.dataset.v = v; return b; });

    function upd() {
      sw.style.background = st.col ? U.css(st.col) : '#fff url(data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'30\' height=\'20\'><path d=\'M0 20L30 0\' stroke=\'red\'/></svg>)';
      if (document.activeElement !== wIn) wIn.value = st.w <= 0 ? 'Keine' : fmtW(st.w);
      const i = keyOfStroke(st);
      stView.innerHTML = i >= 0 ? previewSvg(DASHES[i], 190, 14) : previewSvg({ d: (st.dashes || [4, 3]) }, 190, 14);
      if (document.activeElement !== mIn) mIn.value = String(U.round(st.miterAngle, 1)).replace('.', ',');
      mIn.disabled = st.join !== 'miter'; mBox.style.opacity = st.join === 'miter' ? 1 : .5;
      joinBtns.forEach(b => b.classList.toggle('on', b.dataset.v === st.join));
      capBtns.forEach(b => b.classList.toggle('on', b.dataset.v === st.cap));
    }
    upd();

    const body = h('div', { class: 'pen-grid' },
      h('span', { class: 'l' }, 'Farbe:'), colBox,
      h('span', { class: 'l' }, 'Breite:'), wBox,
      h('span', { class: 'l' }, 'Stil:'), stBox,
      h('span', { class: 'l' }, 'Gehrungswinkel:'), h('div', { style: 'display:flex;align-items:center;gap:6px' }, mBox, h('span', {}, '°')),
      h('span', { class: 'l' }, 'Ecken:'), h('div', { class: 'pen-opts' }, joinBtns),
      h('span', { class: 'l' }, 'Linienenden:'), h('div', { class: 'pen-opts' }, capBtns));

    SD.dialog({
      title: 'Umrissstift', width: 420, body: [body],
      buttons: [{ label: 'Abbrechen' }, {
        label: 'OK', primary: true, onclick: () => {
          readW();
          const apply = s => {
            s.col = st.col ? U.clone(st.col) : null; s.w = st.w; s.cap = st.cap; s.join = st.join; s.miterAngle = st.miterAngle;
            s.dash = st.dash || 'solid'; if (st.dashes && st.dash === 'dash') s.dashes = st.dashes.slice(); else delete s.dashes;
            if (s.w > 0 && !s.col) s.col = U.clone(U.BLACK);
          };
          if (sels.length) SD.setStyle(x => { if (!x.stroke) x.stroke = { col: null, w: 0.2, dash: 'solid', cap: 'butt', join: 'miter' }; apply(x.stroke); }, 'Umrissstift');
          else { apply(S.opts.defaultStroke); SD.emit('propchange'); }
          SD.emit('sel');
        }
      }]
    });
  };
  SD.A['obj.pen'] = () => SD.penDialog();
})();
