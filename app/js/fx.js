'use strict';
/* SyZDraw – interaktive Effekt-Werkzeuge: Farbverlauf-/Transparenzregler, Kanten-Schatten, Kontur */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, S = SD.S, T = SD.T;
  const px = n => n / SD.cur().view.z;
  const selOne = () => { const s = SD.selObjs(); return s.length === 1 ? s[0] : null; };
  function selectUnder(e) { const id = SD.hitTop(e); if (id && !SD.isSel(id)) SD.setSel([id], true); return selOne(); }
  const norm = (o, p) => { const l = M.toLocal(o, p[0], p[1]); return [l[0] / (o.w || 1), l[1] / (o.h || 1)]; };
  const wpt = (o, n) => M.toWorld(o, n[0] * o.w, n[1] * o.h);
  const gcoords = (f) => { if (f.g) return f.g; const a = U.rad(f.angle || 0), dx = Math.cos(a) / 2, dy = Math.sin(a) / 2; return [0.5 - dx, 0.5 - dy, 0.5 + dx, 0.5 + dy]; };

  /* ---------- Verlaufs-/Transparenzregler ---------- */
  function gradOf(o, kind) {
    if (!o || o.type === 'group' || o.type === 'dim') return null;
    const f = kind === 'fill' ? o.fill : o.trans;
    return f && f.t === 'linear' ? f : null;
  }
  function handles(o, kind) {
    const f = gradOf(o, kind); if (!f) return null;
    const c = gcoords(f), A = wpt(o, [c[0], c[1]]), B = wpt(o, [c[2], c[3]]), m = f.mid == null ? 0.5 : f.mid;
    return { f, A, B, Mp: [A[0] + (B[0] - A[0]) * m, A[1] + (B[1] - A[1]) * m] };
  }
  function ovFor(kind) {
    const o = selOne(), H = handles(o, kind); if (!H) return '';
    const a = R.m2s(H.A[0], H.A[1]), b = R.m2s(H.B[0], H.B[1]), m = R.m2s(H.Mp[0], H.Mp[1]);
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / (len || 1), uy = (b[1] - a[1]) / (len || 1);
    const tip = [b[0] - ux * 9, b[1] - uy * 9];
    const c1 = kind === 'fill' ? U.css(H.f.col) : `rgb(${Math.round(255 * (1 - H.f.a1 / 100))},${Math.round(255 * (1 - H.f.a1 / 100))},${Math.round(255 * (1 - H.f.a1 / 100))})`;
    const c2 = kind === 'fill' ? U.css(H.f.c2) : `rgb(${Math.round(255 * (1 - H.f.a2 / 100))},${Math.round(255 * (1 - H.f.a2 / 100))},${Math.round(255 * (1 - H.f.a2 / 100))})`;
    let s = `<path d="M${a[0]} ${a[1]}L${tip[0]} ${tip[1]}" stroke="#222" stroke-width="1"/>`;
    s += `<g transform="translate(${tip[0]} ${tip[1]}) rotate(${ang})"><path d="M0 -6L10 0L0 6z" fill="#111" stroke="#fff" stroke-width=".8"/></g>`;
    s += `<rect x="${a[0] - 7}" y="${a[1] - 7}" width="14" height="14" fill="${c1}" stroke="#111" stroke-width="1.5"/>`;
    s += `<rect x="${b[0] - 7}" y="${b[1] - 7}" width="14" height="14" fill="${c2}" stroke="#111" stroke-width="1.2"/>`;
    s += `<g transform="translate(${m[0]} ${m[1]}) rotate(${ang})"><rect x="-3.5" y="-9" width="7" height="18" fill="#dfe9f7" stroke="#2a6df0" stroke-width="1.2"/></g>`;
    if (kind === 'trans') s += `<text x="${a[0] + 8}" y="${a[1] + 22}" font-size="11" fill="#777">${Math.round(H.f.a1)}</text><text x="${b[0] - 6}" y="${b[1] + 22}" font-size="11" fill="#777">${Math.round(H.f.a2)}</text>`;
    return s;
  }
  function gradTool(kind, label, create) {
    return {
      cursor: 'crosshair', d: null,
      down(e, p) {
        const o0 = selOne(), H = handles(o0, kind), r = px(9);
        if (H) {
          const pick = Math.hypot(p[0] - H.A[0], p[1] - H.A[1]) < r ? 'A' : Math.hypot(p[0] - H.B[0], p[1] - H.B[1]) < r ? 'B' : Math.hypot(p[0] - H.Mp[0], p[1] - H.Mp[1]) < r ? 'M' : null;
          if (pick) { this.d = { o: o0, h: pick, hd: true }; return; }
        }
        const o = selectUnder(e); if (!o) { this.d = null; return; } this.d = { o, p0: p };
      },
      move(e, p) {
        const d = this.d; if (!d) return;
        if (d.hd) {
          const f = kind === 'fill' ? d.o.fill : d.o.trans, c = gcoords(f).slice(), n = norm(d.o, p);
          if (d.h === 'A') { c[0] = n[0]; c[1] = n[1]; f.g = c; }
          else if (d.h === 'B') { c[2] = n[0]; c[3] = n[1]; f.g = c; }
          else { const A = wpt(d.o, [c[0], c[1]]), B = wpt(d.o, [c[2], c[3]]), vx = B[0] - A[0], vy = B[1] - A[1], l2 = vx * vx + vy * vy || 1; f.mid = U.clamp(((p[0] - A[0]) * vx + (p[1] - A[1]) * vy) / l2, 0.03, 0.97); }
          d.moved = true; SD.refresh(); SD.emit('propchange'); return;
        }
        if (Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < px(4) || d.o.type === 'dim') return;
        create(d, norm(d.o, d.p0), norm(d.o, p)); d.moved = true; SD.refresh(); SD.emit('propchange');
      },
      up() {
        const d = this.d; this.d = null;
        if (d && d.moved) SD.commit(label);
        else if (d && !d.hd && kind === 'fill' && d.o && !d.o.fill && d.o.type !== 'dim') { d.o.fill = { t: 'solid', col: U.clone(S.fillCol) }; SD.commit('Füllung'); }
        else SD.refresh();
      }
    };
  }
  T.fill = gradTool('fill', 'Farbverlauf', (d, a, b) => {
    const f = d.o.fill, c1 = f ? f.col : S.fillCol, c2 = f && f.c2 ? f.c2 : U.WHITE;
    d.o.fill = { t: f && f.t === 'radial' ? 'radial' : 'linear', col: c1, c2, g: [a[0], a[1], b[0], b[1]], mid: f && f.mid };
  });
  T.trans = gradTool('trans', 'Transparenz', (d, a, b) => {
    const old = d.o.trans, lin = old && old.t === 'linear';
    d.o.trans = { t: 'linear', a1: lin ? old.a1 : 0, a2: lin ? old.a2 : 100, g: [a[0], a[1], b[0], b[1]], mid: lin ? old.mid : undefined };
  });

  /* ---------- Schatten: Versatz oder von einer Kante weg ---------- */
  function edgeAt(o, p) {
    const b = R.inkAabb(o), r = px(9);
    if (p[0] < b[0] - r || p[0] > b[2] + r || p[1] < b[1] - r || p[1] > b[3] + r) return null;
    const d = { l: Math.abs(p[0] - b[0]), r: Math.abs(p[0] - b[2]), t: Math.abs(p[1] - b[1]), b: Math.abs(p[1] - b[3]) };
    const k = Object.keys(d).sort((x, y) => d[x] - d[y])[0];
    return d[k] <= r ? k : null;
  }
  T.shadow = {
    cursor: 'crosshair', d: null,
    down(e, p) {
      let o = selOne(); let edge = o ? edgeAt(o, p) : null;
      if (!edge) { o = selectUnder(e); edge = null; }
      if (!o) { this.d = null; return; }
      this.d = { o, p0: p, orig: U.clone(o), edge };
    },
    move(e, p) {
      const d = this.d; if (!d) return;
      const dx = p[0] - d.p0[0], dy = p[1] - d.p0[1]; if (Math.hypot(dx, dy) < px(3)) return;
      const sh = d.orig.shadow || { on: true, dx: 0, dy: 0, blur: 3, col: U.BLACK, op: 0.6 };
      const base = Object.assign({}, sh, { on: true });
      if (d.edge) { delete base.dx; delete base.dy; d.o.shadow = Object.assign({ dx: 0, dy: 0 }, base, { edge: d.edge, vx: U.round(dx, 2), vy: U.round(dy, 2) }); }
      else { delete base.edge; delete base.vx; delete base.vy; d.o.shadow = Object.assign(base, { dx: U.round(dx, 2), dy: U.round(dy, 2) }); }
      d.moved = true; SD.refresh(); SD.emit('propchange');
    },
    up() { const d = this.d; this.d = null; if (d && d.moved) SD.commit('Schatten'); else SD.refresh(); }
  };

  /* ---------- Kontur (Umriss in Abstand) ---------- */
  function distToBox(b, p) { const dx = Math.max(b[0] - p[0], 0, p[0] - b[2]), dy = Math.max(b[1] - p[1], 0, p[1] - b[3]); return Math.hypot(dx, dy); }
  function contourHandles(o) {
    if (!o || !o.contour || !(o.contour.w > 0)) return null;
    const b = R.inkAabb(o), w = o.contour.w, x0 = b[0] - w, y0 = b[1] - w, x1 = b[2] + w, y1 = b[3] + w, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return { pts: { nw: [x0, y0], n: [mx, y0], ne: [x1, y0], w: [x0, my], e: [x1, my], sw: [x0, y1], s: [mx, y1], se: [x1, y1] } };
  }
  T.contour = {
    cursor: 'crosshair', d: null,
    down(e, p) {
      const hs = contourHandles(selOne());
      if (hs) {
        const r = px(8), k = Object.keys(hs.pts).find(k => Math.hypot(p[0] - hs.pts[k][0], p[1] - hs.pts[k][1]) < r);
        if (k) { const opp = { nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e' }[k]; this.d = { o: selOne(), sc: true, h: k, A: hs.pts[opp], H: hs.pts[k], orig: U.clone(selOne()) }; return; }
      }
      const cur = selOne(), cb = cur && R.inkAabb(cur), cw = cur && cur.contour ? cur.contour.w : 0, onCur = cb && p[0] >= cb[0] - cw - px(4) && p[0] <= cb[2] + cw + px(4) && p[1] >= cb[1] - cw - px(4) && p[1] <= cb[3] + cw + px(4);
      if (!SD.hitTop(e) && !onCur) { this.d = null; SD.setSel([]); SD.setTool('select'); return; }   // Klick ins Leere: zurück zum Auswahl-Werkzeug
      const o = selectUnder(e) || selOne(); if (!o || o.type === 'dim' || o.type === 'group') { this.d = null; return; } if (o.contour && o.contour.w > 0) { this.d = { o, p0: p, mv: true, orig: U.clone(o) }; return; }   // Kontur schon gesetzt: Ziehen verschiebt das Objekt
      this.d = { o, p0: p, c: null }; },
    move(e, p) {
      const d = this.d; if (!d) return;
      if (d.sc) {
        const h = d.h, dirX = h.includes('e') ? 1 : h.includes('w') ? -1 : 0, dirY = h.includes('s') ? 1 : h.includes('n') ? -1 : 0;
        let sx = dirX ? (p[0] - d.A[0]) / ((d.H[0] - d.A[0]) || 1e-6) : 1, sy = dirY ? (p[1] - d.A[1]) / ((d.H[1] - d.A[1]) || 1e-6) : 1;
        if (dirX && dirY && (e.ctrlKey || S.lock)) { const m = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = sy = m; }
        sx = Math.max(0.02, sx); sy = Math.max(0.02, sy);
        SD.restoreObj(d.o, d.orig); M.scaleWorld(d.o, d.A[0], d.A[1], sx, sy);
        if (d.orig.contour) d.o.contour = Object.assign({}, d.orig.contour, { w: U.round(d.orig.contour.w * (sx + sy) / 2, 3) });
        d.moved = true; SD.refresh(); SD.emit('sel'); SD.emit('propchange'); return;
      }
      if (d.mv) {
        const dx = p[0] - d.p0[0], dy = p[1] - d.p0[1]; if (!d.moved && Math.hypot(dx, dy) < px(3)) return;
        SD.restoreObj(d.o, d.orig); M.translate(d.o, dx, dy); d.moved = true; SD.refresh(); SD.emit('sel'); return;
      }
      const b = R.inkAabb(d.o); let w = distToBox(b, p);
      if (w < px(2)) return;
      w = U.round(w, 2);
      const c = d.c || { steps: 1, join: 'round', col: S.contourCol || { m: 'rgb', v: [200, 20, 20] } };
      d.o.contour = Object.assign({}, c, { w });
      d.moved = true; SD.refresh(); SD.emit('propchange');
    },
    up() { const d = this.d; this.d = null; if (d && d.sc) { if (d.moved) SD.commit('Größe ändern'); else SD.refresh(); return; } if (d && d.mv) { if (d.moved) SD.commit('Verschieben'); else SD.refresh(); return; } if (d && d.moved) { if (d.o.contour) S.contourCol = d.o.contour.col; SD.commit('Kontur'); } else SD.refresh(); }
  };

  SD.fxOverlay = () => {
    const t = S.tool;
    if (t === 'fill') return ovFor('fill');
    if (t === 'trans') return ovFor('trans');
    if (t === 'contour') {
      const o = selOne(); if (!o || !o.contour || !(o.contour.w > 0)) return '';
      const b = R.inkAabb(o), w = o.contour.w, x0 = b[0] - w, y0 = b[1] - w, x1 = b[2] + w, y1 = b[3] + w, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      return [[x0, y0], [mx, y0], [x1, y0], [x0, my], [x1, my], [x0, y1], [mx, y1], [x1, y1]].map(q => { const s = R.m2s(q[0], q[1]); return `<rect x="${s[0] - 4}" y="${s[1] - 4}" width="8" height="8" fill="#000"/>`; }).join('');
    }
    return '';
  };
  SD.on('sel', () => { if (['fill', 'trans', 'shadow', 'contour'].includes(S.tool)) R.renderOverlay(); });
  SD.on('tool', () => { if (['fill', 'trans', 'shadow', 'contour'].includes(S.tool)) R.renderOverlay(); });
})(window.SD);
