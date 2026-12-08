'use strict';
/* SyZDraw – Werkzeuge (Teil 1): Auswahl, Transformation, Zoom, Formen, Kurven, Pinsel, Beschneiden, Radierer, Effekte */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, S = SD.S;
  const T = SD.T = {};
  let tmp = [];                     // temporäre Vorschau-Objekte
  let ovx = '';                     // zusätzliches Overlay-Markup
  SD.tempObjs = () => tmp;
  SD.overlayExtra = () => ovx + (SD.snapMark ? snapOv() : '') + (SD.nodeOverlay ? SD.nodeOverlay() : '') + (SD.rdOverlay ? SD.rdOverlay() : '') + (SD.fxOverlay ? SD.fxOverlay() : '');
  SD.setTmp = (list, ov) => {
    const noObjs = !tmp.length && !(list && list.length);
    tmp = list || []; ovx = ov || '';
    if (noObjs) { R.renderOverlay(); return; }   /* nur Hilfsgrafik (z. B. Auswahlrahmen): Inhalt nicht neu aufbauen */
    SD.refresh();
  };
  function snapOv() {
    const m = SD.snapMark, D = SD.cur(), page = SD.page(); let s = '';
    const [W, H] = R.size();
    if (m.node) {
      const c = R.m2s(m.node[0], m.node[1]), x = c[0], y = c[1];
      s += `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="none" stroke="#1e5bd8" stroke-width="1.5"/><rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="none" stroke="#1e5bd8" stroke-width="1.5"/>`;
      s += `<rect x="${x + 12}" y="${y + 8}" width="54" height="20" fill="#e8f0ff" stroke="#1e5bd8"/><text x="${x + 39}" y="${y + 22}" text-anchor="middle" font-size="12" font-family="sans-serif" fill="#1e5bd8">Knoten</text>`;
      return s;
    }
    if (m.x != null) { const x = R.m2s(m.x, 0)[0]; s += `<path d="M${x} 0V${H}" stroke="#e91e63" stroke-width="1" stroke-dasharray="3 3"/>`; }
    if (m.y != null) { const y = R.m2s(0, m.y)[1]; s += `<path d="M0 ${y}H${W}" stroke="#e91e63" stroke-width="1" stroke-dasharray="3 3"/>`; }
    return s;
  }
  const px = n => n / SD.cur().view.z;     // Bildschirmpixel -> mm
  const style = (o, opts) => {
    o.fill = S.opts.defaultFill ? U.clone(S.opts.defaultFill) : null;
    o.stroke = U.clone(S.opts.defaultStroke);
    return o;
  };
  SD.restoreObj = function (o, snap) {
    for (const k of Object.keys(o)) delete o[k];
    Object.assign(o, U.clone(snap));
  };
  SD.hitTop = function (e) {
    const els = document.elementsFromPoint(e.clientX, e.clientY);
    for (const el of els) {
      if (!el.closest) continue;
      const t = el.closest('#content [data-layer] > g[data-id]');
      if (t) return t.getAttribute('data-id');
    }
    return null;
  };
  /* Treffer auch im Inneren von Objekten ohne Füllung (für den Farbeimer der Pipette) */
  SD.hitTopLoose = function (e) {
    const id = SD.hitTop(e); if (id) return id;
    const gs = Array.from(document.querySelectorAll('#content [data-layer] > g[data-id]')).reverse();
    for (const g of gs) {
      const els = g.querySelectorAll('path,rect,ellipse,circle,polygon');
      for (const el of els) {
        try {
          const m = el.getScreenCTM(); if (!m || !el.isPointInFill) continue;
          const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
          if (el.isPointInFill(pt)) return g.getAttribute('data-id');
        } catch (_) {}
      }
      const r = g.getBoundingClientRect();
      if (g.querySelector('text') && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return g.getAttribute('data-id');
    }
    return null;
  };
  function pointInPoly(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      if ((poly[i][1] > pt[1]) !== (poly[j][1] > pt[1]) && pt[0] < (poly[j][0] - poly[i][0]) * (pt[1] - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
    }
    return c;
  }
  const cursorFor = {};
  SD.setCursor = c => { SD.R.svg.style.cursor = c; };

  /* =============== AUSWAHL =============== */
  let drag = null;
  T.select = {
    cursor: 'default',
    down(e, p, sc) {
      const D = SD.cur();
      const hEl = e.target.closest && e.target.closest('[data-h]');
      const sel = SD.selObjs();
      if (hEl && sel.length) {
        const h = hEl.getAttribute('data-h');
        const hp = R.handlePoints(sel);
        const orig = sel.map(o => U.clone(o));
        if (h.startsWith('rot-')) {
          drag = { type: 'rot', c: hp.c, a0: Math.atan2(p[1] - hp.c[1], p[0] - hp.c[0]), orig, ids: sel.map(o => o.id) };
        } else {
          SD.setCursor(R.handleCursor(hp, h));
          const opp = { nw: 'se', n: 's', ne: 'sw', e: 'w', se: 'nw', s: 'n', sw: 'ne', w: 'e' }[h];
          drag = { type: 'scale', h, hp, anchor: e.shiftKey ? hp.c : hp[opp], handlePt: hp[h], orig, ids: sel.map(o => o.id), single: sel.length === 1 && sel[0].type !== 'group' && sel[0].type !== 'dim', alt: e.altKey, box: M.unionBox(sel) };
        }
        return;
      }
      if (!e.shiftKey) {   // Klick direkt auf eine Kontur: Kontur-Werkzeug mit diesem Objekt
        const els = document.elementsFromPoint(e.clientX, e.clientY), selq = '#content [data-layer] > g[data-id]';
        let cid = null;
        const pg0 = SD.page();
        for (let li = pg0.layers.length - 1; li >= 0 && !cid; li--) {
          const L0 = pg0.layers[li]; if (!L0.visible || L0.locked) continue;
          for (let k = L0.objs.length - 1; k >= 0; k--) {
            const o = L0.objs[k]; if (o.hidden || o.locked || !o.contour || !(o.contour.w > 0)) continue;
            if (o.type === 'text') { const h = R.textHit(o, p); if (h === 2) { cid = o.id; break; } if (h === 1) break; }
            else {
              const g = els.find(el => el.closest && el.closest(selq) && el.closest(selq).getAttribute('data-id') === o.id);
              if (g && g.closest('.ctr')) { const top = els.find(el => el.closest && el.closest(selq)); if (top && top.closest(selq).getAttribute('data-id') === o.id && top.closest('.ctr')) { cid = o.id; break; } }
            }
          }
        }
        if (cid) { SD.setSel([cid]); SD.setTool('contour'); return; }
      }
      let id = SD.topAt ? SD.topAt(e, p) : SD.hitTop(e);
      if (!id && sel.length && !e.shiftKey) {   // Klick in die Fläche eines markierten Objekts: verschieben
        const bb = M.unionBox(sel), t = 3 / D.view.z;
        if (bb && p[0] >= bb[0] - t && p[0] <= bb[2] + t && p[1] >= bb[1] - t && p[1] <= bb[3] + t) id = sel[sel.length - 1].id;
      }
      if (id) {
        const was = SD.isSel(id);
        if (e.shiftKey) { SD.setSel(was ? D.sel.filter(i => i !== id) : D.sel.concat(id), true); if (was) return; }
        else if (!was) SD.setSel([id]);
        const objs = SD.selObjs();
        drag = { type: 'move', start: p, sc, moved: false, wasSel: was && !e.shiftKey, orig: objs.map(o => U.clone(o)), ids: objs.map(o => o.id), box: M.unionBox(objs), lines: SD.snapLines(objs.map(o => o.id)) };
      } else {
        if (!e.shiftKey) SD.setSel([]);
        drag = { type: 'marquee', start: p, cur: p, add: e.shiftKey, base: D.sel.slice() };
      }
    },
    move(e, p, sc) {
      if (!drag) return;
      const pg = SD.page();
      if (drag.type === 'move') {
        let dx = p[0] - drag.start[0], dy = p[1] - drag.start[1];
        if (!drag.moved && Math.hypot(sc[0] - drag.sc[0], sc[1] - drag.sc[1]) < 3) return;
        if (!drag.moved) SD.setCursor('move');
        drag.moved = true;
        if (e.ctrlKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const b = drag.box, nb = [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy];
        if (!e.ctrlKey) { const d = SD.snapDelta(nb, drag.lines); dx += d[0]; dy += d[1]; } else SD.snapMark = null;
        drag.ids.forEach((id, i) => { const f = M.findObj(pg, id); if (!f) return; SD.restoreObj(f.o, drag.orig[i]); M.translate(f.o, dx, dy); });
        drag.dx = dx; drag.dy = dy;
        SD.refreshFast(drag.ids, 'translate(' + dx + ' ' + dy + ')'); SD.emit('sel');
      } else if (drag.type === 'marquee') {
        drag.cur = p; SD.setTmp([], marqueeOv(drag.start, p));
      } else if (drag.type === 'scale') doScale(e, p, pg);
      else if (drag.type === 'rot') {
        let da = U.deg(Math.atan2(p[1] - drag.c[1], p[0] - drag.c[0]) - drag.a0);
        if (e.ctrlKey) da = Math.round(da / 15) * 15;
        drag.ids.forEach((id, i) => { const f = M.findObj(pg, id); if (!f) return; SD.restoreObj(f.o, drag.orig[i]); M.rotateAbout(f.o, drag.c[0], drag.c[1], da); });
        drag.da = da; SD.refreshFast(drag.ids, 'rotate(' + da + ' ' + drag.c[0] + ' ' + drag.c[1] + ')'); SD.emit('sel');
      }
    },
    up(e, p, sc) {
      if (!drag) return;
      const d = drag; drag = null;
      SD.snapMark = null; SD.setCursor('default');
      if (d.type === 'move') {
        if (d.moved) SD.commit('Verschieben');
        else { if (d.wasSel) { const D = SD.cur(); D.selMode = D.selMode === 'rotate' ? 'scale' : 'rotate'; } SD.refresh(); SD.emit('sel'); }
      } else if (d.type === 'marquee') {
        SD.setTmp([], '');
        const x0 = Math.min(d.start[0], p[0]), x1 = Math.max(d.start[0], p[0]), y0 = Math.min(d.start[1], p[1]), y1 = Math.max(d.start[1], p[1]);
        if (x1 - x0 > px(3) || y1 - y0 > px(3)) {
          const ids = d.add ? d.base.slice() : [];
          SD.page().layers.forEach(l => { if (!l.visible || l.locked) return; l.objs.forEach(o => { if (o.locked || o.hidden) return; const b = M.aabb(o).slice(), cw = o.contour && o.contour.w > 0 ? o.contour.w : 0; if (cw) { b[0] -= cw; b[1] -= cw; b[2] += cw; b[3] += cw; } if (b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1 && !ids.includes(o.id)) ids.push(o.id); }); });
          SD.setSel(ids);
          const so = SD.selObjs();
          if (so.length === 1 && so[0].contour && so[0].contour.w > 0 && so[0].type !== 'group') { SD.refresh(); SD.setTool('contour'); return; }   // Rahmen um Objekt samt Kontur: Kontur-Werkzeug
        }
        SD.refresh();
      } else if (d.type === 'scale') { SD.commit('Größe ändern'); }
      else if (d.type === 'rot') { SD.commit('Drehen'); }
    },
    dbl(e, p) {
      const id = SD.hitTop(e);
      if (!id) return;
      const o = SD.selObjs()[0];
      if (o && o.type === 'text') SD.editText(o);
      else if (o && o.type === 'table') SD.editTableCell(o, p);
      else if (o && (o.type === 'shape' || o.type === 'path')) SD.setTool('node');
    },
    key(e) { return false; }
  };
  function marqueeOv(a, b) {
    const s1 = R.m2s(a[0], a[1]), s2 = R.m2s(b[0], b[1]);
    return `<rect x="${Math.min(s1[0], s2[0])}" y="${Math.min(s1[1], s2[1])}" width="${Math.abs(s1[0] - s2[0])}" height="${Math.abs(s1[1] - s2[1])}" fill="rgba(80,140,255,.08)" stroke="#2a6df0" stroke-dasharray="4 3"/>`;
  }
  function doScale(e, p, pg) {
    const d = drag, h = d.h;
    const dirX = h.includes('e') ? 1 : h.includes('w') ? -1 : 0, dirY = h.includes('s') ? 1 : h.includes('n') ? -1 : 0;
    const corner = dirX !== 0 && dirY !== 0;
    const prop = corner && (e.ctrlKey || SD.S.lock);   // Ecke: proportional bei gesperrtem Seitenverhältnis (Schloss) oder mit Strg, sonst frei
    const Pw = SD.snapMark === undefined ? p : p;
    if (d.single) {
      const o0 = d.orig[0];
      const pA = M.toLocal(o0, d.anchor[0], d.anchor[1]), pP = M.toLocal(o0, p[0], p[1]), pH = M.toLocal(o0, d.handlePt[0], d.handlePt[1]);
      let sx = dirX ? (pP[0] - pA[0]) / ((pH[0] - pA[0]) || 1e-6) : 1, sy = dirY ? (pP[1] - pA[1]) / ((pH[1] - pA[1]) || 1e-6) : 1;
      if (prop) { const m = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = sy = m; }
      if (e.shiftKey) { }
      const sgn = v => v < 0 ? -1 : 1, mn = 0.01;
      if (Math.abs(sx) < mn) sx = mn * sgn(sx); if (Math.abs(sy) < mn) sy = mn * sgn(sy);
      const f = M.findObj(pg, d.ids[0]); if (!f) return;
      const o = f.o; SD.restoreObj(o, o0);
      const nx0 = pA[0] + (0 - pA[0]) * sx, nx1 = pA[0] + (o0.w - pA[0]) * sx, ny0 = pA[1] + (0 - pA[1]) * sy, ny1 = pA[1] + (o0.h - pA[1]) * sy;
      const lc = [(nx0 + nx1) / 2, (ny0 + ny1) / 2];
      const wc = M.toWorld(o0, lc[0], lc[1]);
      M.scaleLocal(o, Math.abs(sx), Math.abs(sy));
      o.cx = wc[0]; o.cy = wc[1];
      if (sx < 0) o.fx = -(o.fx || 1); if (sy < 0) o.fy = -(o.fy || 1);
      if (o.type === 'text' && o.mode === 'paragraph') { SD.R.syncText(o); }
    } else {
      const A = d.anchor, H = d.handlePt;
      let sx = dirX ? (p[0] - A[0]) / ((H[0] - A[0]) || 1e-6) : 1, sy = dirY ? (p[1] - A[1]) / ((H[1] - A[1]) || 1e-6) : 1;
      if (prop) { const m = Math.abs(sx) > Math.abs(sy) ? sx : sy; sx = sy = m; }
      if (Math.abs(sx) < 0.01) sx = 0.01; if (Math.abs(sy) < 0.01) sy = 0.01;
      d.ids.forEach((id, i) => { const f = M.findObj(pg, id); if (!f) return; SD.restoreObj(f.o, d.orig[i]); M.scaleWorld(f.o, A[0], A[1], sx, sy); });
    }
    SD.refreshFast(d.ids); SD.emit('sel');
  }

  /* =============== Freihandauswahl =============== */
  T.freeselect = {
    cursor: 'crosshair', pts: null,
    down(e, p) { this.pts = [p]; },
    move(e, p) { if (!this.pts) return; this.pts.push(p); const d = this.pts.map((q, i) => (i ? 'L' : 'M') + R.m2s(q[0], q[1]).join(' ')).join('') + 'Z'; SD.setTmp([], `<path d="${d}" fill="rgba(80,140,255,.08)" stroke="#2a6df0" stroke-dasharray="4 3"/>`); },
    up(e) {
      if (!this.pts) return; const poly = this.pts; this.pts = null; SD.setTmp([], '');
      if (poly.length < 3) return;
      const ids = e.shiftKey ? SD.cur().sel.slice() : [];
      SD.page().layers.forEach(l => { if (!l.visible || l.locked) return; l.objs.forEach(o => { if (o.locked || o.hidden) return; const b = M.aabb(o); if ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].every(c => pointInPoly(c, poly)) && !ids.includes(o.id)) ids.push(o.id); }); });
      SD.setSel(ids); SD.refresh();
    },
    stop() { this.pts = null; SD.setTmp([], ''); }
  };

  /* =============== Freie Änderung =============== */
  T.freetransform = {
    cursor: 'crosshair', d: null,
    down(e, p) {
      const sel = SD.selObjs();
      if (!sel.length) { const id = SD.hitTop(e); if (id) SD.setSel([id], true); return; }
      const hEl = e.target.closest && e.target.closest('[data-h]');
      const hp = R.handlePoints(sel), c = hp.c;
      this.d = { mode: S.ftMode || 'rotate', c, p0: p, orig: sel.map(o => U.clone(o)), ids: sel.map(o => o.id) };
      if (this.d.mode === 'flipx') { SD.flipSel(true); this.d = null; }
      if (this.d && this.d.mode === 'flipy') { SD.flipSel(false); this.d = null; }
    },
    move(e, p) {
      const d = this.d; if (!d) return; const pg = SD.page();
      if (d.mode === 'rotate') {
        let da = U.deg(Math.atan2(p[1] - d.c[1], p[0] - d.c[0]) - Math.atan2(d.p0[1] - d.c[1], d.p0[0] - d.c[0]));
        if (e.ctrlKey) da = Math.round(da / 15) * 15;
        d.ids.forEach((id, i) => { const f = M.findObj(pg, id); SD.restoreObj(f.o, d.orig[i]); M.rotateAbout(f.o, d.c[0], d.c[1], da); });
      } else if (d.mode === 'scale') {
        const r0 = Math.hypot(d.p0[0] - d.c[0], d.p0[1] - d.c[1]) || 1, s = Math.max(0.02, Math.hypot(p[0] - d.c[0], p[1] - d.c[1]) / r0);
        d.ids.forEach((id, i) => { const f = M.findObj(pg, id); SD.restoreObj(f.o, d.orig[i]); M.scaleWorld(f.o, d.c[0], d.c[1], s, s); });
      }
      SD.refresh(); SD.emit('sel');
    },
    up() { if (!this.d) return; this.d = null; SD.commit('Freie Änderung'); }
  };

  /* =============== Zoom & Schwenken =============== */
  T.zoom = {
    cursor: 'zoom-in', d: null,
    down(e, p, sc) { this.d = { sc, p, btn: e.button, shift: e.shiftKey }; },
    move(e, p, sc) {
      if (!this.d || this.d.btn !== 0) return;
      if (Math.hypot(sc[0] - this.d.sc[0], sc[1] - this.d.sc[1]) > 4) {
        const a = R.m2s(this.d.p[0], this.d.p[1]);
        SD.setTmp([], `<rect x="${Math.min(a[0], sc[0])}" y="${Math.min(a[1], sc[1])}" width="${Math.abs(a[0] - sc[0])}" height="${Math.abs(a[1] - sc[1])}" fill="none" stroke="#000" stroke-dasharray="3 3"/>`);
      }
    },
    up(e, p, sc) {
      const d = this.d; this.d = null; if (!d) return; SD.setTmp([], '');
      if (d.btn === 2 || d.shift) { SD.zoomAt(0.5, sc[0], sc[1]); return; }
      if (Math.hypot(sc[0] - d.sc[0], sc[1] - d.sc[1]) > 4) SD.zoomBox([Math.min(d.p[0], p[0]), Math.min(d.p[1], p[1]), Math.max(d.p[0], p[0]), Math.max(d.p[1], p[1])], 0);
      else SD.zoomAt(2, sc[0], sc[1]);
    }
  };
  T.pan = {
    cursor: 'grab', d: null,
    down(e, p, sc) { this.d = { sc, ox: SD.cur().view.ox, oy: SD.cur().view.oy }; SD.setCursor('grabbing'); },
    move(e, p, sc) { if (!this.d) return; const v = SD.cur().view; v.ox = this.d.ox + sc[0] - this.d.sc[0]; v.oy = this.d.oy + sc[1] - this.d.sc[1]; SD.refresh(); },
    up() { this.d = null; SD.setCursor('grab'); }
  };

  /* =============== Formen =============== */
  function shapeTool(shape, cur) {
    return {
      cursor: 'crosshair', d: null,
      down(e, p) { const q = SD.snapPoint(p); this.d = { p0: q }; },
      move(e, p) {
        if (!this.d) return;
        const q = SD.snapPoint(p), o = mkShape(shape, this.d.p0, q, e);
        SD.setTmp(o ? [o] : []);
      },
      up(e, p) {
        if (!this.d) return; const d = this.d; this.d = null;
        const q = SD.snapPoint(p), o = mkShape(shape, d.p0, q, e); SD.snapMark = null; SD.setTmp([]);
        if (!o) { const id = SD.hitTop(e); if (id) SD.setSel([id]); return; }
        SD.addObj(o); SD.commit('Zeichnen');
      }
    };
  }
  function mkShape(shape, a, b, e) {
    let x0 = a[0], y0 = a[1], x1 = b[0], y1 = b[1];
    let w = x1 - x0, h = y1 - y0;
    if (e.ctrlKey) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
    if (e.shiftKey) { x0 = a[0] - w; y0 = a[1] - h; w *= 2; h *= 2; }
    const x = Math.min(x0, x0 + w), y = Math.min(y0, y0 + h), W = Math.abs(w), H = Math.abs(h);
    if (W < px(3) && H < px(3)) return null;
    const o = M.newShape(shape, x, y, Math.max(W, 0.1), Math.max(H, 0.1));
    style(o);
    if (shape === 'polygon') o.sides = S.opts.sides;
    if (shape === 'star') { o.sides = S.opts.starSides; o.sharp = S.opts.starSharp; }
    if (shape === 'heart' || shape === 'arrow' || shape === 'triangle') { }
    return o;
  }
  ['rect', 'ellipse', 'polygon', 'star', 'triangle', 'arrow', 'heart'].forEach(s => { T[s] = shapeTool(s); });

  /* =============== Kurven =============== */
  function rdp(pts, eps) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1;
      const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l; if (d > md) { md = d; mi = i; } }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  SD.fitCurve = function (pts, eps, closed) {
    let p = rdp(pts, eps);
    if (p.length < 2) return null;
    const n = p.length, ns = p.map(q => ({ x: q[0], y: q[1], t: 's' }));
    if (n >= 3) {
      for (let i = 0; i < n; i++) {
        if (!closed && (i === 0 || i === n - 1)) continue;
        const a = p[(i + n - 1) % n], b = p[(i + 1) % n], c = p[i];
        const vx = (b[0] - a[0]) / 6, vy = (b[1] - a[1]) / 6;
        const d1 = Math.hypot(c[0] - a[0], c[1] - a[1]), d2 = Math.hypot(b[0] - c[0], b[1] - c[1]);
        const k1 = Math.min(1, d1 * 0.5 / (Math.hypot(vx, vy) || 1)) , k2 = Math.min(1, d2 * 0.5 / (Math.hypot(vx, vy) || 1));
        ns[i].i = [c[0] - vx * Math.min(1, k1 * 2), c[1] - vy * Math.min(1, k1 * 2)];
        ns[i].o = [c[0] + vx * Math.min(1, k2 * 2), c[1] + vy * Math.min(1, k2 * 2)];
      }
      if (!closed) {
        // Endstücke leicht kurven: Handles zum Nachbarn
        const f = ns[0], f2 = p[1]; f.o = [f.x + (f2[0] - f.x) / 3, f.y + (f2[1] - f.y) / 3];
        const l = ns[n - 1], l2 = p[n - 2]; l.i = [l.x + (l2[0] - l.x) / 3, l.y + (l2[1] - l.y) / 3];
      }
    }
    return ns;
  };
  function lineStyle(o, fill) {
    o.fill = null; o.stroke = U.clone(S.opts.defaultStroke); return o;
  }
  function mkPath(nodes, closed, extra) {
    const o = M.newPath(U.clone(nodes), closed);
    lineStyle(o); if (extra) extra(o);
    if (!closed) o.fill = null; else if (S.opts.defaultFill) o.fill = U.clone(S.opts.defaultFill);
    return o;
  }
  SD.mkPath = mkPath;

  /* Freihand */
  T.freehand = {
    cursor: 'crosshair', d: null, poly: null,
    down(e, p, sc) {
      if (this.poly) { const q = SD.snapPoint(p); const first = this.poly[0]; if (Math.hypot(q[0] - first.x, q[1] - first.y) < px(8) && this.poly.length > 2) { this.finishPoly(true); return; } this.poly.push({ x: q[0], y: q[1] }); this.pv(q); return; }
      const sn = SD.snapNode(p); this.d = { pts: [sn || p], sc, moved: false };
    },
    move(e, p, sc) {
      if (this.d) {
        if (Math.hypot(sc[0] - this.d.sc[0], sc[1] - this.d.sc[1]) > 3) this.d.moved = true;
        if (this.d.moved) { this.d.pts.push(p); const pts = this.d.pts, f0 = pts[0]; let sn = SD.snapNode(p); if (!sn && pts.length > 8 && Math.hypot(p[0] - f0[0], p[1] - f0[1]) < px(10)) sn = f0; SD.snapMark = sn ? { node: sn } : null; this.draw(false); }
      } else if (this.poly) this.pv(SD.snapPoint(p));
    },
    up(e, p, sc) {
      const d = this.d; if (!d) return; this.d = null;
      if (!d.moved) { const q = SD.snapPoint(d.pts[0]); this.poly = [{ x: q[0], y: q[1] }]; this.pv(q); return; }
      this.draw(true, d);
    },
    draw(final, dd) {
      const pts = (dd || this.d).pts;
      if (final) { const l = pts[pts.length - 1]; let sn = SD.snapNode(l); if (!sn && pts.length > 8 && Math.hypot(l[0] - pts[0][0], l[1] - pts[0][1]) < px(10)) sn = pts[0]; if (sn) pts[pts.length - 1] = sn; }
      const eps = px(1 + (S.opts.smooth / 100) * 6);
      const first = pts[0], last = pts[pts.length - 1];
      const closed = final && pts.length > 8 && Math.hypot(first[0] - last[0], first[1] - last[1]) < px(10);
      const use = closed ? pts.slice(0, -1) : pts;
      const ns = SD.fitCurve(use, eps, closed); if (!ns) { SD.setTmp([]); return; }
      const o = mkPath(ns, closed);
      if (final) { SD.setTmp([]); SD.addLine(o); SD.commit('Freihand'); } else SD.setTmp([o]);
    },
    pv(q) { const ns = this.poly.map(n => ({ x: n.x, y: n.y })).concat([{ x: q[0], y: q[1] }]); SD.setTmp([mkPath(ns, false)]); },
    finishPoly(close) {
      if (!this.poly) return; const poly = this.poly; this.poly = null; SD.setTmp([]);
      if (poly.length < 2) return; SD.addLine(mkPath(poly.map(n => ({ x: n.x, y: n.y })), close)); SD.commit('Linie');
    },
    dbl() { if (this.poly) { this.poly.pop(); this.finishPoly(false); } },
    key(e) { if (!this.poly) return false; if (e.key === 'Enter') { this.finishPoly(false); return true; } if (e.key === 'Escape') { this.poly = null; SD.setTmp([]); return true; } return false; },
    stop() { this.poly = null; this.d = null; SD.setTmp([]); }
  };

  /* 2-Punkt-Linie */
  T.line2 = {
    cursor: 'crosshair', d: null,
    down(e, p) { this.d = { a: SD.snapPoint(p) }; },
    move(e, p) {
      if (!this.d) return; let q = SD.snapPoint(p), a = this.d.a;
      if (e.ctrlKey) { const ang = Math.round(Math.atan2(q[1] - a[1], q[0] - a[0]) / (Math.PI / 12)) * (Math.PI / 12), l = Math.hypot(q[0] - a[0], q[1] - a[1]); q = [a[0] + Math.cos(ang) * l, a[1] + Math.sin(ang) * l]; }
      else { const tol = px(6), dx = q[0] - a[0], dy = q[1] - a[1]; if (Math.abs(dy) < tol && Math.abs(dx) > tol * 2) q = [q[0], a[1]]; else if (Math.abs(dx) < tol && Math.abs(dy) > tol * 2) q = [a[0], q[1]]; }   // leichtes Einrasten waagerecht/senkrecht
      this.d.b = q; SD.setTmp([mkPath([{ x: a[0], y: a[1] }, { x: q[0], y: q[1] }], false)]);
    },
    up() {
      const d = this.d; this.d = null; SD.setTmp([]); SD.snapMark = null;
      if (!d || !d.b || U.dist(d.a, d.b) < px(3)) return;
      SD.addLine(mkPath([{ x: d.a[0], y: d.a[1] }, { x: d.b[0], y: d.b[1] }], false)); SD.commit('Linie');
    }
  };

  /* Bézier / Stift */
  function bezierTool(name, live) {
    return {
      cursor: 'crosshair', nodes: null, drag: null,
      down(e, p, sc) {
        const q = SD.snapPoint(p);
        if (!this.nodes) this.nodes = [];
        if (this.nodes.length > 2 && Math.hypot(q[0] - this.nodes[0].x, q[1] - this.nodes[0].y) < px(8)) { this.close = true; this.finish(true); return; }
        const n = { x: q[0], y: q[1], t: 'c' };
        this.nodes.push(n); this.drag = { n, sc };
      },
      move(e, p, sc) {
        if (this.drag && e.buttons) {
          const n = this.drag.n;
          if (Math.hypot(sc[0] - this.drag.sc[0], sc[1] - this.drag.sc[1]) > 3) { n.o = [p[0], p[1]]; n.i = [2 * n.x - p[0], 2 * n.y - p[1]]; n.t = 'y'; }
          this.preview(null);
        } else if (this.nodes && this.nodes.length) this.preview(SD.snapPoint(p));
      },
      up() { this.drag = null; },
      preview(q) {
        if (!this.nodes || !this.nodes.length) return;
        const ns = U.clone(this.nodes); if (q && !this.drag) ns.push({ x: q[0], y: q[1] });
        if (ns.length < 2) { SD.setTmp([]); return; }
        SD.setTmp([mkPath(ns, false)]);
      },
      finish(close) {
        const ns = this.nodes; this.nodes = null; this.drag = null; SD.setTmp([]); SD.snapMark = null;
        if (!ns || ns.length < 2) return;
        SD.addLine(mkPath(ns, !!close)); SD.commit('Kurve');
      },
      dbl() { if (this.nodes) { this.nodes.pop(); this.finish(false); } },
      key(e) {
        if (!this.nodes) return false;
        if (e.key === 'Enter' || e.key === ' ') { this.finish(false); return true; }
        if (e.key === 'Escape') { this.nodes = null; SD.setTmp([]); return true; }
        if (e.key === 'Backspace') { this.nodes.pop(); this.preview(null); return true; }
        return false;
      },
      stop() { this.nodes = null; SD.setTmp([]); }
    };
  }
  T.bezier = bezierTool('bezier'); T.pen = bezierTool('pen');

  /* B-Spline */
  function bsplineNodes(pts, closed) {
    const n = pts.length; if (n < 2) return null;
    let Q;
    if (closed) Q = pts.concat(pts.slice(0, 3)); else Q = [pts[0], pts[0]].concat(pts, [pts[n - 1], pts[n - 1]]);
    const segs = [];
    for (let i = 0; i + 3 < Q.length; i++) {
      const [P0, P1, P2, P3] = [Q[i], Q[i + 1], Q[i + 2], Q[i + 3]];
      const f = (a, b, c) => [(a[0] + 4 * b[0] + c[0]) / 6, (a[1] + 4 * b[1] + c[1]) / 6];
      segs.push([f(P0, P1, P2), [(2 * P1[0] + P2[0]) / 3, (2 * P1[1] + P2[1]) / 3], [(P1[0] + 2 * P2[0]) / 3, (P1[1] + 2 * P2[1]) / 3], f(P1, P2, P3)]);
    }
    const ns = [{ x: segs[0][0][0], y: segs[0][0][1], o: segs[0][1], t: 's' }];
    for (let k = 1; k < segs.length; k++) { const s = segs[k - 1]; ns.push({ x: s[3][0], y: s[3][1], i: s[2], o: segs[k][1], t: 's' }); }
    const last = segs[segs.length - 1];
    if (!closed) ns.push({ x: last[3][0], y: last[3][1], i: last[2], t: 's' }); else ns[0].i = last[2];
    if (closed) { ns.shift(); ns[0].i = ns[0].i; }
    return ns;
  }
  T.bspline = {
    cursor: 'crosshair', pts: null,
    down(e, p) {
      const q = SD.snapPoint(p);
      if (!this.pts) this.pts = [];
      if (this.pts.length > 2 && Math.hypot(q[0] - this.pts[0][0], q[1] - this.pts[0][1]) < px(8)) { this.finish(true); return; }
      this.pts.push(q);
    },
    move(e, p) { if (this.pts && this.pts.length) this.preview(SD.snapPoint(p)); },
    preview(q) {
      const pts = this.pts.concat(q ? [q] : []); if (pts.length < 2) { SD.setTmp([]); return; }
      const ns = bsplineNodes(pts, false);
      const ctl = pts.map((c, i) => (i ? 'L' : 'M') + R.m2s(c[0], c[1]).join(' ')).join('');
      SD.setTmp([mkPath(ns, false)], `<path d="${ctl}" stroke="#7a8bb0" stroke-dasharray="3 3" fill="none"/>` + pts.map(c => { const s = R.m2s(c[0], c[1]); return `<rect x="${s[0] - 3}" y="${s[1] - 3}" width="6" height="6" fill="#fff" stroke="#556"/>`; }).join(''));
    },
    finish(close) {
      const pts = this.pts; this.pts = null; SD.setTmp([]); SD.snapMark = null;
      if (!pts || pts.length < 2) return;
      const ns = bsplineNodes(pts, !!close); if (!ns) return;
      SD.addLine(mkPath(ns, !!close)); SD.commit('B-Spline');
    },
    dbl() { if (this.pts) { this.pts.pop(); this.finish(false); } },
    key(e) { if (!this.pts) return false; if (e.key === 'Enter' || e.key === ' ') { this.finish(false); return true; } if (e.key === 'Escape') { this.pts = null; SD.setTmp([]); return true; } return false; },
    stop() { this.pts = null; SD.setTmp([]); }
  };

  /* Polylinie */
  T.polyline = {
    cursor: 'crosshair', pts: null,
    down(e, p) {
      let q = SD.snapPoint(p);
      if (!this.pts) this.pts = [];
      if (e.ctrlKey && this.pts.length) { const a = this.pts[this.pts.length - 1], ang = Math.round(Math.atan2(q[1] - a[1], q[0] - a[0]) / (Math.PI / 12)) * (Math.PI / 12), l = Math.hypot(q[0] - a[0], q[1] - a[1]); q = [a[0] + Math.cos(ang) * l, a[1] + Math.sin(ang) * l]; }
      if (this.pts.length > 2 && Math.hypot(q[0] - this.pts[0][0], q[1] - this.pts[0][1]) < px(8)) { this.finish(true); return; }
      this.pts.push(q);
    },
    move(e, p) { if (this.pts && this.pts.length) { const q = SD.snapPoint(p); SD.setTmp([mkPath(this.pts.concat([q]).map(c => ({ x: c[0], y: c[1] })), false)]); } },
    finish(close) { const pts = this.pts; this.pts = null; SD.setTmp([]); SD.snapMark = null; if (!pts || pts.length < 2) return; SD.addLine(mkPath(pts.map(c => ({ x: c[0], y: c[1] })), !!close)); SD.commit('Polylinie'); },
    dbl() { if (this.pts) { this.pts.pop(); this.finish(false); } },
    key(e) { if (!this.pts) return false; if (e.key === 'Enter' || e.key === ' ') { this.finish(false); return true; } if (e.key === 'Escape') { this.pts = null; SD.setTmp([]); return true; } return false; },
    stop() { this.pts = null; SD.setTmp([]); }
  };

  /* 3-Punkt-Kurve */
  function curve3Nodes(A, B, apex) {
    const C = [(4 * apex[0] - A[0] - B[0]) / 2, (4 * apex[1] - A[1] - B[1]) / 2];
    return [{ x: A[0], y: A[1], o: [A[0] + 2 / 3 * (C[0] - A[0]), A[1] + 2 / 3 * (C[1] - A[1])], t: 's' }, { x: B[0], y: B[1], i: [B[0] + 2 / 3 * (C[0] - B[0]), B[1] + 2 / 3 * (C[1] - B[1])], t: 's' }];
  }
  T.curve3 = {
    cursor: 'crosshair', st: 0, A: null, B: null,
    down(e, p) {
      const q = SD.snapPoint(p);
      if (this.st === 0) { this.A = q; this.st = 1; this.dragging = true; }
      else if (this.st === 2) { this.apexPt(q); const ns = curve3Nodes(this.A, this.B, this.apex); this.reset(); SD.addLine(mkPath(ns, false)); SD.commit('3-Punkt-Kurve'); }
    },
    apexPt(q) { const A = this.A, B = this.B, mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, n = [-(B[1] - A[1]) / l, (B[0] - A[0]) / l]; const h = (q[0] - mid[0]) * n[0] + (q[1] - mid[1]) * n[1]; this.apex = [mid[0] + n[0] * h, mid[1] + n[1] * h]; },
    move(e, p) {
      const q = SD.snapPoint(p);
      if (this.st === 1 && this.dragging) { SD.setTmp([mkPath([{ x: this.A[0], y: this.A[1] }, { x: q[0], y: q[1] }], false)]); this.tmpB = q; }
      else if (this.st === 2) { this.apexPt(q); SD.setTmp([mkPath(curve3Nodes(this.A, this.B, this.apex), false)]); }
    },
    up(e, p) {
      if (this.st === 1) { const q = this.tmpB || SD.snapPoint(p); if (U.dist(q, this.A) < px(4)) { this.reset(); return; } this.B = q; this.st = 2; this.dragging = false; }
    },
    reset() { this.st = 0; this.A = this.B = this.tmpB = null; this.dragging = false; SD.setTmp([]); SD.snapMark = null; },
    key(e) { if (e.key === 'Escape' && this.st) { this.reset(); return true; } return false; },
    stop() { this.reset(); }
  };

  /* =============== Malpinsel =============== */
  T.brush = {
    cursor: 'crosshair', d: null,
    down(e, p) { this.d = { pts: [p] }; },
    move(e, p) { if (!this.d) return; this.d.pts.push(p); this.draw(false); },
    up() { if (!this.d) return; this.draw(true); this.d = null; },
    draw(final) {
      const pts = this.d.pts; if (pts.length < 2) { if (final) SD.setTmp([]); return; }
      const ns = SD.fitCurve(pts, px(0.8 + S.opts.smooth / 100 * 5), false); if (!ns) return;
      const o = mkPath(ns, false);
      o.stroke.w = S.opts.brushW; o.stroke.cap = 'round'; o.stroke.join = 'round';
      if (final) { SD.setTmp([]); SD.addObj(o); SD.commit('Malpinsel'); } else SD.setTmp([o]);
    }
  };

  /* =============== Beschneiden =============== */
  T.crop = {
    cursor: 'crosshair', d: null, box: null,
    hit(p) {                                   // Griff (0-7) unter dem Zeiger, 8 = innen
      const b = this.box; if (!b) return -1; const t = px(7), xs = [b[0], (b[0] + b[2]) / 2, b[2]], ys = [b[1], (b[1] + b[3]) / 2, b[3]];
      const hs = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
      for (let i = 0; i < 8; i++) if (Math.abs(p[0] - xs[hs[i][0]]) <= t && Math.abs(p[1] - ys[hs[i][1]]) <= t) return i;
      return p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] ? 8 : -1;
    },
    down(e, p) {
      // Doppelklick selbst erkennen (das Overlay wird beim Klicken neu gezeichnet, dadurch feuert der Browser kein dblclick)
      const now = performance.now(), L = this.last; this.last = { t: now, p };
      const hh = this.hit(p);
      if (L && now - L.t < 500 && Math.hypot(p[0] - L.p[0], p[1] - L.p[1]) < px(8) && hh === 8) { this.last = null; this.d = null; this.apply(); return; }
      if (hh >= 0) { this.d = { mode: 'edit', h: hh, a: p, b0: this.box.slice(), moved: false }; return; }
      this.d = { a: p, moved: false, keep: this.box ? this.box.slice() : null };
    },
    move(e, p) {
      if (!this.d) { const hh = this.hit(p); const cur = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize', 'move'][hh]; SD.setCursor && SD.setCursor(cur || 'crosshair'); return; }
      if (this.d.mode === 'edit') {
        const d = this.d, dx = p[0] - d.a[0], dy = p[1] - d.a[1]; if (!d.moved && Math.hypot(dx, dy) < px(2)) return; d.moved = true;
        const b = d.b0.slice(), h = d.h;
        if (h === 8) { b[0] += dx; b[2] += dx; b[1] += dy; b[3] += dy; }
        else { if ([0, 6, 7].includes(h)) b[0] += dx; if ([2, 3, 4].includes(h)) b[2] += dx; if ([0, 1, 2].includes(h)) b[1] += dy; if ([4, 5, 6].includes(h)) b[3] += dy; }
        this.box = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])]; SD.setTmp([], this.ov()); return;
      }
      if (!this.d.moved) { if (Math.hypot(p[0] - this.d.a[0], p[1] - this.d.a[1]) < px(4)) return; this.d.moved = true; this.d.keep = null; }
      this.box = [Math.min(this.d.a[0], p[0]), Math.min(this.d.a[1], p[1]), Math.max(this.d.a[0], p[0]), Math.max(this.d.a[1], p[1])]; SD.setTmp([], this.ov());
    },
    up() {
      const d = this.d; this.d = null; if (!d) return;
      if (d.mode === 'edit') { if (this.box && (this.box[2] - this.box[0] < px(5) || this.box[3] - this.box[1] < px(5))) this.box = d.b0; SD.setTmp([], this.ov()); SD.emit('propchange'); return; }
      if (!d.moved) { this.box = d.keep; SD.setTmp([], this.ov()); SD.emit('propchange'); return; }   // einfacher Klick: bestehenden Bereich behalten (für Doppelklick)
      if (this.box && (this.box[2] - this.box[0] < px(5) || this.box[3] - this.box[1] < px(5))) this.box = null; SD.setTmp([], this.ov()); SD.emit('propchange');
    },
    ov() {
      if (!this.box) return '';
      const a = R.m2s(this.box[0], this.box[1]), b = R.m2s(this.box[2], this.box[3]), [W, H] = R.size(), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const hs = [[a[0], a[1]], [mx, a[1]], [b[0], a[1]], [b[0], my], [b[0], b[1]], [mx, b[1]], [a[0], b[1]], [a[0], my]].map(q => `<rect x="${q[0] - 4}" y="${q[1] - 4}" width="8" height="8" fill="#000" stroke="#fff"/>`).join('');
      return `<path fill-rule="evenodd" d="M0 0H${W}V${H}H0Z M${a[0]} ${a[1]}H${b[0]}V${b[1]}H${a[0]}Z" fill="rgba(0,0,0,.28)"/><rect x="${a[0]}" y="${a[1]}" width="${b[0] - a[0]}" height="${b[1] - a[1]}" fill="none" stroke="#fff" stroke-dasharray="4 3"/><rect x="${a[0]}" y="${a[1]}" width="${b[0] - a[0]}" height="${b[1] - a[1]}" fill="none" stroke="#000" stroke-dasharray="4 3" stroke-dashoffset="3.5"/>` + hs;
    },
    async apply() {
      if (!this.box) return; const box = this.box, page = SD.page(); this.box = null;
      const sel = SD.selObjs(), targets = sel.length ? sel.map(o => o.id) : null;
      const imgRes = new Map(), imgs = [];
      const collect = o => { if (o.type === 'group') o.children.forEach(collect); else if (o.type === 'image') imgs.push(o); };
      page.layers.forEach(l => l.objs.forEach(o => { if (!targets || targets.includes(o.id)) collect(o); }));
      for (const im of imgs) imgRes.set(im.id, await SD.B.cropImage(im, box));
      const crop = o => {
        if (o.type === 'image' && imgRes.has(o.id)) return imgRes.get(o.id) === 'drop' ? null : o;
        if (o.type === 'group') { o.children = o.children.map(crop).filter(Boolean); if (!o.children.length) return null; M.syncGroup(o); return o; }
        if (o.type === 'dim') return o;
        return SD.B.cropTo(o, box);
      };
      page.layers.forEach(l => {
        const out = [];
        l.objs.forEach(o => { if (targets && !targets.includes(o.id)) { out.push(o); return; } const r = crop(o); if (r) out.push(r); });
        l.objs = out;
      });
      SD.setTmp([], ''); SD.setSel(targets ? targets.filter(id => M.findObj(page, id)) : []); SD.commit('Beschneiden'); SD.emit('propchange');
    },
    key(e) { if (e.key === 'Enter' && this.box) { this.apply(); return true; } if (e.key === 'Escape' && this.box) { this.box = null; SD.setTmp([], ''); SD.emit('propchange'); return true; } return false; },
    dbl(e, p) { if (this.box && p[0] >= this.box[0] && p[0] <= this.box[2] && p[1] >= this.box[1] && p[1] <= this.box[3]) this.apply(); },
    stop() { this.box = null; SD.setTmp([], ''); }
  };

  /* =============== Radierer =============== */
  T.eraser = {
    cursor: 'crosshair', d: null,
    down(e, p) { this.d = { pts: [p] }; this.draw(); },
    move(e, p) { if (!this.d) return; this.d.pts.push(p); this.draw(); },
    draw() {
      const w = S.opts.eraserW, pts = this.d.pts;
      const d = pts.map((q, i) => (i ? 'L' : 'M') + R.m2s(q[0], q[1]).join(' ')).join('');
      SD.setTmp([], `<path d="${d}" stroke="rgba(230,60,60,.35)" stroke-width="${w * SD.cur().view.z}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` + (pts.length === 1 ? `<circle cx="${R.m2s(pts[0][0], pts[0][1])[0]}" cy="${R.m2s(pts[0][0], pts[0][1])[1]}" r="${w * SD.cur().view.z / 2}" fill="rgba(230,60,60,.35)"/>` : ''));
    },
    up() {
      const d = this.d; this.d = null; if (!d) return; SD.setTmp([], '');
      const sel = SD.selObjs().filter(o => o.type === 'shape' || o.type === 'path');
      const page = SD.page(); let targets = sel;
      if (!targets.length) { targets = []; page.layers.forEach(l => { if (l.visible && !l.locked) l.objs.forEach(o => { if (o.type === 'shape' || o.type === 'path') targets.push(o); }); }); }
      let any = false; const newSel = [];
      targets.forEach(o => {
        const r = SD.B.erase(o, d.pts, S.opts.eraserW);
        if (r === undefined) return;
        any = true; const f = M.findObj(page, o.id);
        if (r) { r.id = o.id; f.list.splice(f.i, 1, r); newSel.push(r.id); } else f.list.splice(f.i, 1);
      });
      if (any) { const D = SD.cur(); D.sel = D.sel.filter(id => M.findObj(page, id)); SD.commit('Radieren'); }
    }
  };

  /* =============== Effekte & Pipette & Füllung =============== */
  function selectUnder(e) {
    const id = SD.hitTop(e);
    if (id && !SD.isSel(id)) SD.setSel([id], true);
    return SD.selObjs()[0] || null;
  }
  function norm(o, p) { const l = M.toLocal(o, p[0], p[1]); return [l[0] / (o.w || 1), l[1] / (o.h || 1)]; }

  T.shadow = {
    cursor: 'crosshair', d: null,
    down(e, p) { const o = selectUnder(e); if (!o) { this.d = null; return; } this.d = { o, p0: p, orig: U.clone(o) }; },
    move(e, p) {
      const d = this.d; if (!d) return;
      const dx = p[0] - d.p0[0], dy = p[1] - d.p0[1]; if (Math.hypot(dx, dy) < px(3)) return;
      const sh = d.orig.shadow || { on: true, dx: 0, dy: 0, blur: 3, col: U.BLACK, op: 0.6 };
      d.o.shadow = Object.assign({}, sh, { on: true, dx: U.round(dx, 2), dy: U.round(dy, 2) });
      d.moved = true; SD.refresh(); SD.emit('propchange');
    },
    up() { const d = this.d; this.d = null; if (d && d.moved) SD.commit('Schatten'); else SD.refresh(); }
  };
  T.trans = {
    cursor: 'crosshair', d: null,
    down(e, p) { const o = selectUnder(e); if (!o) { this.d = null; return; } this.d = { o, p0: p }; },
    move(e, p) {
      const d = this.d; if (!d || Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < px(4)) return;
      const a = norm(d.o, d.p0), b = norm(d.o, p);
      const old = d.o.trans;
      d.o.trans = { t: 'linear', a1: old && old.t === 'linear' ? old.a1 : 0, a2: old && old.t === 'linear' ? old.a2 : 100, g: [a[0], a[1], b[0], b[1]] };
      d.moved = true; SD.refresh(); SD.emit('propchange');
    },
    up() { const d = this.d; this.d = null; if (d && d.moved) SD.commit('Transparenz'); else SD.refresh(); }
  };
  T.fill = {
    cursor: 'crosshair', d: null,
    down(e, p) { const o = selectUnder(e); if (!o) { this.d = null; return; } this.d = { o, p0: p }; },
    move(e, p) {
      const d = this.d; if (!d || Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < px(4) || d.o.type === 'dim') return;
      const a = norm(d.o, d.p0), b = norm(d.o, p), f = d.o.fill;
      const c1 = f ? f.col : S.fillCol, c2 = f && f.c2 ? f.c2 : U.WHITE;
      d.o.fill = { t: f && f.t === 'radial' ? 'radial' : 'linear', col: c1, c2, g: [a[0], a[1], b[0], b[1]] };
      d.moved = true; SD.refresh(); SD.emit('propchange');
    },
    up() {
      const d = this.d; this.d = null;
      if (d && d.moved) SD.commit('Farbverlauf');
      else if (d && d.o && !d.o.fill && d.o.type !== 'dim') { d.o.fill = { t: 'solid', col: U.clone(S.fillCol) }; SD.commit('Füllung'); }
      else SD.refresh();
    }
  };
  /* ---------- Pipette: Farbe aus Objekten UND aus Bildpunkten von Bitmaps, mit Live-Anzeige (RGB, Hex, CMYK) ---------- */
  const pix = {};   // asset-id -> { w, h, ctx } | 'laden'
  function pixOf(id, doc) {
    const c = pix[id]; if (c && c !== 'laden') return c; if (c === 'laden') return null;
    const src = doc.assets[id]; if (!src) return null; pix[id] = 'laden';
    const im = new Image(); im.onload = () => { try { const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(im, 0, 0); pix[id] = { w: cv.width, h: cv.height, ctx: cx }; } catch (e) { pix[id] = { w: 0, h: 0, ctx: null }; } if (T.pipette.last) T.pipette.move(T.pipette.last.e, T.pipette.last.p); };
    im.onerror = () => { pix[id] = { w: 0, h: 0, ctx: null }; }; im.src = src; return null;
  }
  function inside(o, p) { const l = M.toLocal(o, p[0], p[1]); return l[0] >= 0 && l[1] >= 0 && l[0] <= o.w && l[1] <= o.h ? l : null; }
  function sampleAt(e, p) {
    const id = SD.hitTop(e), pg = SD.page(), doc = SD.doc();
    if (!id) return { col: U.WHITE, src: 'Seite' };
    const f = M.findObj(pg, id); let o = f && f.o; if (!o) return null;
    const find = (g) => { for (let i = g.children.length - 1; i >= 0; i--) { const c = g.children[i]; if (c.type === 'group') { const r = find(c); if (r) return r; } else if (inside(c, p)) return c; } return null; };
    if (o.type === 'group') o = find(o) || o.children[0];
    if (o.type === 'image') {
      const l = inside(o, p); if (!l) return null; const px = pixOf(o.asset, doc); if (!px) return { wait: true };
      if (!px.ctx) return null;
      const x = Math.min(px.w - 1, Math.max(0, Math.floor(l[0] / o.w * px.w))), y = Math.min(px.h - 1, Math.max(0, Math.floor(l[1] / o.h * px.h)));
      const d = px.ctx.getImageData(x, y, 1, 1).data; if (d[3] < 8) return { col: U.WHITE, src: 'Bild (transparent)' };
      return { col: U.rgb(d[0], d[1], d[2]), src: 'Bildpunkt' };
    }
    const col = o.fill && o.fill.col ? o.fill.col : null;
    return col ? { col: U.clone(col), src: 'Füllung' } : { col: null };
  }
  let tip = null;
  function showTip(e, r) {
    if (!r || r.wait || !r.col) { hideTip(); return; }
    if (!tip) { tip = document.createElement('div'); tip.style.cssText = 'position:fixed;z-index:99998;pointer-events:none;background:#fff;color:#111;border:1px solid #9aa;box-shadow:0 2px 8px rgba(0,0,0,.3);padding:6px 8px;font:12px/1.35 sans-serif;display:flex;gap:8px;align-items:flex-start;border-radius:2px'; document.body.append(tip); }
    const rgb = U.toRgb(r.col).map(Math.round), cm = r.col.m === 'cmyk' ? r.col.v : U.rgbToCmyk(...rgb), hex = U.hex(U.rgb(...rgb)).toUpperCase();
    tip.innerHTML = `<div style="width:34px;height:34px;border:1px solid #1e4f8a;background:rgb(${rgb.join(',')})"></div><div><div>R: ${rgb[0]}&nbsp; G: ${rgb[1]}&nbsp; B: ${rgb[2]}</div><div style="font-weight:600">${hex}</div><div>C ${cm[0]}&nbsp; M ${cm[1]}&nbsp; Y ${cm[2]}&nbsp; K ${cm[3]}</div></div>`;
    const x = e.clientX + 20, y = e.clientY + 22; tip.style.left = Math.min(x, innerWidth - 200) + 'px'; tip.style.top = Math.min(y, innerHeight - 80) + 'px'; tip.style.display = 'flex';
  }
  function hideTip() { if (tip) tip.style.display = 'none'; }
  /* Mauszeiger nach dem Aufnehmen: Farbeimer mit einem Farbfeld der aufgenommenen Farbe (wie CorelDRAW) */
  function bucketCursor(col) {
    const rgb = U.toRgb(col).map(Math.round), c = 'rgb(' + rgb.join(',') + ')';
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path d='M10 2 L18 10 L10 18 L2 10 Z' fill='#fff' stroke='#000' stroke-width='1.6' stroke-linejoin='round'/><path d='M4.2 10.2 L10 16 L15.8 10.2 Z' fill='#000'/><path d='M18 9 L21 6' stroke='#000' stroke-width='1.6'/><rect x='17' y='17' width='13' height='13' fill='${c}' stroke='#222' stroke-width='1'/><circle cx='23.5' cy='23.5' r='1.6' fill='#000'/></svg>`;
    return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 10 10, copy`;
  }
  const asDocMode = col => { const dm = SD.doc().colorMode === 'RGB' ? 'rgb' : 'cmyk'; return col && col.m !== dm ? U.toMode(col, dm) : col; };

  T.pipette = {
    cursor: 'crosshair', picked: null, last: null,
    move(e, p) {
      this.last = { e, p };
      if (e.target && e.target.closest && !e.target.closest('#svg')) { hideTip(); return; }
      showTip(e, sampleAt(e, p));
    },
    down(e, p) {
      const pg = SD.page();
      if (!this.picked) {
        const r = sampleAt(e, p), id = SD.hitTop(e); let col = r && r.col, stroke = null;
        if (r && r.src === 'Füllung' && e.shiftKey) { const f = M.findObj(pg, id); let o = f && f.o; if (o && o.type === 'group') o = o.children[0]; stroke = o && o.stroke && o.stroke.col; col = stroke; }
        if (col) {
          const wasStroke = !!stroke; this.picked = col; S.fillCol = col; SD.emit('propchange'); SD.setCursor(bucketCursor(col));
          SD.toast('Farbe aufgenommen: ' + U.colLabel(col) + ' – jetzt auf ein Objekt klicken (Umschalt: Umriss, Esc beendet)');
        }
        else if (r && r.wait) SD.toast('Bild wird geladen – gleich nochmal klicken.');
        else SD.toast('Dieses Objekt hat keine Farbe.');
      } else {
        const id = SD.hitTopLoose(e);
        if (id) {
          const f = M.findObj(pg, id);
          if (f && f.o && f.o.type === 'image' && !e.shiftKey) { SD.toast('Bitmaps haben keine Füllfarbe – auf ein Vektorobjekt klicken.'); return; }
          SD.setSel([id], true);
          if (e.shiftKey) SD.setStrokeColor(this.picked); else SD.setFillColor(this.picked);
        } else SD.toast('Kein Objekt getroffen – auf ein Objekt klicken (Esc beendet).');
      }
    },
    key(e) { if (e.key === 'Escape' && this.picked) { this.picked = null; SD.setCursor('crosshair'); return true; } return false; },
    stop() { this.picked = null; this.last = null; hideTip(); }
  };
})(window.SD);
