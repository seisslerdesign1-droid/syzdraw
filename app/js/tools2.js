'use strict';
/* SyzDraw – Werkzeuge (Teil 2): Knoten, Text, Tabelle, Bemaßung, Eingabe */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, S = SD.S, T = SD.T;
  const px = n => n / SD.cur().view.z;

  /* =============== KNOTEN-WERKZEUG =============== */
  const N = SD.N = { sel: [], obj: null };
  const nkey = (s, i) => s + ':' + i;
  const isNSel = (s, i) => N.sel.some(k => k.s === s && k.i === i);

  const pathsIn = g => { const out = []; (function walk(l) { l.forEach(c => { if (c.type === 'group') walk(c.children); else if (c.type === 'path') out.push(c); }); })(g.children); return out; };
  function prepare() {
    const sel = SD.selObjs(), prevObj = N.obj;
    N.obj = null; N.grp = null;
    if (sel.length !== 1) return null;
    const o = sel[0];
    if (o.type === 'group') {                         // Gruppe: Knoten der enthaltenen Pfade bearbeiten
      const ps = pathsIn(o); if (!ps.length) return null;
      N.grp = o; if (prevObj && ps.includes(prevObj)) { N.obj = prevObj; return N.obj; }
      N.obj = ps.reduce((a, b) => (b.nodes.length + (b.subs || []).reduce((x, s) => x + s.nodes.length, 0)) > (a.nodes.length + (a.subs || []).reduce((x, s) => x + s.nodes.length, 0)) ? b : a);
      return N.obj;
    }
    if (o.type !== 'shape' && o.type !== 'path') return null;
    N.obj = o; return o;
  }
  function ensurePath() {
    const o = N.obj || prepare(); if (!o) return null;
    if (o.type === 'shape') M.toPath(o);
    bake(o); return o;
  }
  function bake(o) {
    if ((o.rot || 0) === 0 && (o.fx || 1) === 1 && (o.fy || 1) === 1) return;
    const w = p => M.toWorld(o, p[0], p[1]);
    M.subpaths(o).forEach(s => s.nodes.forEach(n => { const q = w([n.x, n.y]); n.x = q[0]; n.y = q[1]; if (n.i) n.i = w(n.i); if (n.o) n.o = w(n.o); }));
    M.normalizePath(o, true);
  }
  function renorm(o) {
    const dx = o.cx - o.w / 2, dy = o.cy - o.h / 2;
    M.subpaths(o).forEach(s => s.nodes.forEach(n => { n.x += dx; n.y += dy; if (n.i) n.i = [n.i[0] + dx, n.i[1] + dy]; if (n.o) n.o = [n.o[0] + dx, n.o[1] + dy]; }));
    M.normalizePath(o, true);
    if (N.grp) M.syncGroup(N.grp);
  }
  const W = (o, x, y) => R.m2s(...M.toWorld(o, x, y));
  const subOf = (o, s) => M.subpaths(o)[s];

  SD.nodeOverlay = function () {
    if (S.tool !== 'node' || !N.obj) return '';
    const o = N.obj; let pre = '';
    if (N.grp) pathsIn(N.grp).forEach(c => { if (c === o) return; M.subpaths(c).forEach(sp => sp.nodes.forEach(n => { const p = W(c, n.x, n.y); pre += `<rect x="${p[0] - 3}" y="${p[1] - 3}" width="6" height="6" fill="#fff" stroke="#888"/>`; })); });
    if (o.type !== 'path') {
      // Formen: Eckpunkte anzeigen
      const ns = M.nodesOf(o); let s = '';
      ns.forEach(n => { const p = W(o, n.x, n.y); s += `<rect x="${p[0] - 3.5}" y="${p[1] - 3.5}" width="7" height="7" fill="#fff" stroke="#222"/>`; });
      return s;
    }
    let s = '';
    M.subpaths(o).forEach((sp, si) => {
      const ns = sp.nodes;
      ns.forEach((n, i) => {
        const sel = isNSel(si, i), p = W(o, n.x, n.y);
        if (sel || isNSel(si, (i + 1) % ns.length) || isNSel(si, (i + ns.length - 1) % ns.length)) {
          [n.i, n.o].forEach(h => { if (h && sel) { const q = W(o, h[0], h[1]); s += `<path d="M${p[0]} ${p[1]}L${q[0]} ${q[1]}" stroke="#2a6df0"/><circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="#fff" stroke="#2a6df0"/>`; } });
        }
        s += `<rect x="${p[0] - 3.5}" y="${p[1] - 3.5}" width="7" height="7" fill="${sel ? '#2a6df0' : '#fff'}" stroke="#222"/>`;
      });
    });
    return pre + s;
  };

  function bez(a, b, t) {
    const p0 = [a.x, a.y], p1 = a.o || p0, p2 = b.i || [b.x, b.y], p3 = [b.x, b.y], u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
  }
  function segNear(o, P) {      // P in Welt; liefert {s,i,t,d}
    let best = null;
    const lp = M.toLocal(o, P[0], P[1]);
    M.subpaths(o).forEach((sp, si) => {
      const ns = sp.nodes, cnt = sp.closed ? ns.length : ns.length - 1;
      for (let i = 0; i < cnt; i++) {
        const a = ns[i], b = ns[(i + 1) % ns.length];
        for (let k = 0; k <= 30; k++) {
          const t = k / 30, q = (a.o || b.i) ? bez(a, b, t) : [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
          const d = Math.hypot(q[0] - lp[0], q[1] - lp[1]);
          if (!best || d < best.d) best = { s: si, i, t, d };
        }
      }
    });
    return best;
  }
  function split(a, b, t) {
    if (!(a.o || b.i)) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, t: 'c' };
    const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const p0 = [a.x, a.y], p1 = a.o || p0, p2 = b.i || [b.x, b.y], p3 = [b.x, b.y];
    const q0 = L(p0, p1), q1 = L(p1, p2), q2 = L(p2, p3), r0 = L(q0, q1), r1 = L(q1, q2), m = L(r0, r1);
    a.o = q0; b.i = q2;
    return { x: m[0], y: m[1], i: r0, o: r1, t: 's' };
  }

  T.node = {
    cursor: 'default', d: null,
    start() { prepare(); N.sel = []; },
    down(e, p, sc) {
      let o = N.obj;
      if (N.grp) {                                  // Knoten oder Kurve eines anderen Pfads der Gruppe getroffen? -> diesen bearbeiten
        let pick = null;
        for (const c of pathsIn(N.grp).reverse()) {
          if (c === o) continue; let hitN = false;
          M.subpaths(c).forEach(sp => sp.nodes.forEach(n => { const q = W(c, n.x, n.y); if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 8) hitN = true; }));
          if (hitN) { pick = c; break; }
        }
        const cur = o && o.type === 'path' ? (() => { let h = false; M.subpaths(o).forEach(sp => sp.nodes.forEach(n => { const q = W(o, n.x, n.y); if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 8) h = true; })); const sg = segNear(o, p); return h || (sg && sg.d < px(6)); })() : false;
        if (pick && !cur) { N.obj = pick; N.sel = []; o = pick; R.renderOverlay(); }
      }
      const hitId = SD.hitTop(e);
      const hitPrepared = (o && hitId === o.id) || (N.grp && hitId === N.grp.id);
      // Griffe / Knoten des aktuellen Objekts
      if (o && o.type === 'path') {
        // Handles
        for (const k of N.sel) {
          const n = subOf(o, k.s).nodes[k.i];
          for (const hk of ['i', 'o']) {
            if (!n[hk]) continue; const q = W(o, n[hk][0], n[hk][1]);
            if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 7) { this.d = { type: 'handle', k, hk, p0: p, moved: false, orig: U.clone(o) }; return; }
          }
        }
        // Knoten
        let hit = null;
        M.subpaths(o).forEach((sp, si) => sp.nodes.forEach((n, i) => { const q = W(o, n.x, n.y); if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 8) hit = { s: si, i }; }));
        if (hit) {
          if (e.shiftKey) { if (isNSel(hit.s, hit.i)) N.sel = N.sel.filter(k => !(k.s === hit.s && k.i === hit.i)); else N.sel.push(hit); }
          else if (!isNSel(hit.s, hit.i)) N.sel = [hit];
          this.d = { type: 'nodes', p0: p, orig: U.clone(o), moved: false }; SD.renderOverlay && R.renderOverlay(); SD.emit('propchange'); return;
        }
        // Segment
        const sg = segNear(o, p);
        if (sg && sg.d < px(6)) {
          const sp = subOf(o, sg.s), a = sp.nodes[sg.i], b = sp.nodes[(sg.i + 1) % sp.nodes.length];
          N.sel = [{ s: sg.s, i: sg.i }, { s: sg.s, i: (sg.i + 1) % sp.nodes.length }];
          this.d = { type: 'seg', sg, p0: p, orig: U.clone(o), moved: false }; R.renderOverlay(); SD.emit('propchange'); return;
        }
      } else if (o && o.type === 'shape') {
        // Eckpunkt einer Form ziehen -> in Pfad umwandeln
        const ns = M.nodesOf(o);
        for (let i = 0; i < ns.length; i++) {
          const q = W(o, ns[i].x, ns[i].y);
          if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 8) {
            if (o.shape === 'rect') { this.d = { type: 'round', o0: U.clone(o), p0: p, moved: false }; return; }
            M.toPath(o); bake(o); N.sel = [{ s: 0, i }]; this.d = { type: 'nodes', p0: p, orig: U.clone(o), moved: false }; R.renderOverlay(); SD.emit('propchange'); return;
          }
        }
      }
      // anderes Objekt anklicken
      if (hitId && !hitPrepared) { SD.setSel([hitId], true); prepare(); N.sel = []; SD.emit('propchange'); return; }
      // Auswahlrechteck für Knoten
      if (o) { if (!e.shiftKey) N.sel = []; this.d = { type: 'marquee', p0: p, base: N.sel.slice() }; R.renderOverlay(); }
      else { SD.setSel([]); }
    },
    move(e, p, sc) {
      const d = this.d, o = N.obj; if (!d) return;
      if (d.type === 'marquee') { SD.setTmp([], `<rect x="${Math.min(R.m2s(d.p0[0], d.p0[1])[0], sc[0])}" y="${Math.min(R.m2s(d.p0[0], d.p0[1])[1], sc[1])}" width="${Math.abs(R.m2s(d.p0[0], d.p0[1])[0] - sc[0])}" height="${Math.abs(R.m2s(d.p0[0], d.p0[1])[1] - sc[1])}" fill="rgba(80,140,255,.08)" stroke="#2a6df0" stroke-dasharray="4 3"/>`); d.cur = p; return; }
      if (d.type === 'round') {
        const o1 = o; const l = M.toLocal(o1, p[0], p[1]);
        const r = U.clamp(Math.max(0, Math.min(l[0], o1.w - l[0], l[1], o1.h - l[1]) * 0 + Math.hypot(Math.min(l[0], o1.w - l[0]) , Math.min(l[1], o1.h - l[1])) * 0.7), 0, Math.min(o1.w, o1.h) / 2);
        o1.rr = [r, r, r, r]; o1.rtype = o1.rtype || 'round'; d.moved = true; SD.refresh(); SD.emit('propchange'); return;
      }
      if (!d.moved && Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) < px(2)) return;
      d.moved = true;
      const f = M.findObj(SD.page(), o.id); if (!f) return;
      if (d.type === 'nodes') {
        SD.restoreObj(o, d.orig);
        let dx = p[0] - d.p0[0], dy = p[1] - d.p0[1];
        if (e.ctrlKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        else if (N.sel.length === 1) { const k = N.sel[0], n0 = subOf(d.orig, k.s).nodes[k.i], target = SD.snapPoint([n0.x + (o.cx - o.w / 2) + dx, n0.y + (o.cy - o.h / 2) + dy], [o.id]); dx = target[0] - (n0.x + (o.cx - o.w / 2)); dy = target[1] - (n0.y + (o.cy - o.h / 2)); }
        N.sel.forEach(k => {
          const n = subOf(o, k.s).nodes[k.i]; n.x += dx; n.y += dy;
          if (n.i) n.i = [n.i[0] + dx, n.i[1] + dy]; if (n.o) n.o = [n.o[0] + dx, n.o[1] + dy];
        });
      } else if (d.type === 'handle') {
        SD.restoreObj(o, d.orig);
        const n = subOf(o, d.k.s).nodes[d.k.i], lp = M.toLocal(o, p[0], p[1]);
        n[d.hk] = [lp[0], lp[1]];
        const other = d.hk === 'i' ? 'o' : 'i';
        if ((n.t === 's' || n.t === 'y') && n[other] && !e.altKey) {
          const vx = n.x - lp[0], vy = n.y - lp[1], l = Math.hypot(vx, vy) || 1e-6;
          const ol = n.t === 'y' ? l : Math.hypot(n[other][0] - n.x, n[other][1] - n.y);
          n[other] = [n.x + vx / l * ol, n.y + vy / l * ol];
        }
      } else if (d.type === 'seg') {
        SD.restoreObj(o, d.orig);
        const sp = subOf(o, d.sg.s), a = sp.nodes[d.sg.i], b = sp.nodes[(d.sg.i + 1) % sp.nodes.length];
        if (!(a.o || b.i)) { a.o = [a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3]; b.i = [b.x + (a.x - b.x) / 3, b.y + (a.y - b.y) / 3]; }
        const t = U.clamp(d.sg.t, 0.08, 0.92), w = 3 * t * (1 - t) * ((1 - t) * (1 - t) + t * t);
        const l0 = M.toLocal(o, d.p0[0], d.p0[1]), l1 = M.toLocal(o, p[0], p[1]), dx = l1[0] - l0[0], dy = l1[1] - l0[1];
        a.o = [a.o[0] + dx * (1 - t) / w, a.o[1] + dy * (1 - t) / w]; b.i = [b.i[0] + dx * t / w, b.i[1] + dy * t / w];
        if (a.t === 's' || a.t === 'y') a.t = 'c'; if (b.t === 's' || b.t === 'y') b.t = 'c';
      }
      SD.refresh(); SD.emit('propchange');
    },
    up(e, p) {
      const d = this.d; this.d = null; const o = N.obj; SD.snapMark = null;
      if (!d) return;
      if (d.type === 'marquee') {
        SD.setTmp([], '');
        const x0 = Math.min(d.p0[0], p[0]), x1 = Math.max(d.p0[0], p[0]), y0 = Math.min(d.p0[1], p[1]), y1 = Math.max(d.p0[1], p[1]);
        if (o && o.type === 'path' && (x1 - x0 > px(3) || y1 - y0 > px(3))) {
          M.subpaths(o).forEach((sp, si) => sp.nodes.forEach((n, i) => { const w = M.toWorld(o, n.x, n.y); if (w[0] >= x0 && w[0] <= x1 && w[1] >= y0 && w[1] <= y1 && !isNSel(si, i)) N.sel.push({ s: si, i }); }));
        }
        R.renderOverlay(); SD.emit('propchange'); return;
      }
      if (d.moved && o) { if (d.type !== 'round') renorm(o); SD.commit('Knoten bearbeiten'); }
      else R.renderOverlay();
    },
    dbl(e, p) {
      const o = N.obj; if (!o) return;
      if (o.type === 'shape') { return; }
      let hit = null; const sc = R.m2s(p[0], p[1]);
      M.subpaths(o).forEach((sp, si) => sp.nodes.forEach((n, i) => { const q = W(o, n.x, n.y); if (Math.hypot(q[0] - sc[0], q[1] - sc[1]) < 8) hit = { s: si, i }; }));
      if (hit) { N.sel = [hit]; SD.nodeOp('del'); return; }
      const sg = segNear(o, p);
      if (sg && sg.d < px(8)) {
        const sp = subOf(o, sg.s), a = sp.nodes[sg.i], b = sp.nodes[(sg.i + 1) % sp.nodes.length];
        const nn = split(a, b, sg.t); sp.nodes.splice(sg.i + 1, 0, nn); N.sel = [{ s: sg.s, i: sg.i + 1 }];
        renorm(o); SD.commit('Knoten hinzufügen'); SD.emit('propchange');
      }
    },
    key(e) {
      if (e.key === 'Delete' && N.sel.length && N.obj && N.obj.type === 'path') { SD.nodeOp('del'); return true; }
      if (e.ctrlKey && e.key.toLowerCase() === 'a' && N.obj && N.obj.type === 'path') { N.sel = []; M.subpaths(N.obj).forEach((sp, si) => sp.nodes.forEach((n, i) => N.sel.push({ s: si, i }))); R.renderOverlay(); SD.emit('propchange'); return true; }
      return false;
    },
    stop() { N.sel = []; SD.setTmp([], ''); }
  };
  SD.on('sel', () => { if (S.tool === 'node') { const prev = N.obj; prepare(); if (prev !== N.obj) N.sel = []; } });

  /* Knoten-Operationen (Eigenschaftsleiste) */
  function segPairs(o) {      // Liste {s,i} Segmentanfänge aus Auswahl
    const out = [];
    const bySub = {}; N.sel.forEach(k => (bySub[k.s] = bySub[k.s] || []).push(k.i));
    for (const s in bySub) {
      const sp = subOf(o, +s), n = sp.nodes.length, set = new Set(bySub[s]);
      for (const i of set) {
        const j = (i + 1) % n;
        if (set.has(j) && (sp.closed || i < n - 1)) out.push({ s: +s, i });
      }
      if (set.size === 1 && !out.some(q => q.s === +s)) { const i = [...set][0]; if (sp.closed || i < n - 1) out.push({ s: +s, i }); }
    }
    return out;
  }
  SD.nodeOp = function (op) {
    const o = ensurePath(); if (!o || o.type !== 'path') return;
    const subs = M.subpaths(o);
    if (op === 'add') {
      const pairs = segPairs(o).sort((a, b) => b.i - a.i);
      if (!pairs.length) return;
      N.sel = [];
      pairs.forEach(q => { const sp = subs[q.s], a = sp.nodes[q.i], b = sp.nodes[(q.i + 1) % sp.nodes.length]; const nn = split(a, b, 0.5); sp.nodes.splice(q.i + 1, 0, nn); });
    } else if (op === 'del') {
      const bySub = {}; N.sel.forEach(k => (bySub[k.s] = bySub[k.s] || []).push(k.i));
      for (const s in bySub) {
        const sp = subs[+s], del = new Set(bySub[s]), min = sp.closed ? 3 : 2;
        if (sp.nodes.length - del.size < min) { if (+s === 0 && subs.length === 1) { SD.removeIds([o.id]); SD.commit('Löschen'); N.obj = null; N.sel = []; return; } continue; }
        sp.nodes = sp.nodes.filter((_, i) => !del.has(i));
        if (+s === 0) o.nodes = sp.nodes; else o.subs[+s - 1].nodes = sp.nodes;
      }
      N.sel = [];
    } else if (op === 'tocurve' || op === 'toline') {
      segPairs(o).forEach(q => {
        const sp = subs[q.s], a = sp.nodes[q.i], b = sp.nodes[(q.i + 1) % sp.nodes.length];
        if (op === 'tocurve') { if (!(a.o || b.i)) { a.o = [a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3]; b.i = [b.x + (a.x - b.x) / 3, b.y + (a.y - b.y) / 3]; } }
        else { delete a.o; delete b.i; }
      });
    } else if (op === 'cusp' || op === 'smooth' || op === 'sym') {
      N.sel.forEach(k => {
        const n = subs[k.s].nodes[k.i]; n.t = op === 'cusp' ? 'c' : op === 'smooth' ? 's' : 'y';
        if (op !== 'cusp') {
          if (n.i && !n.o) { n.o = [2 * n.x - n.i[0], 2 * n.y - n.i[1]]; }
          else if (n.o && !n.i) { n.i = [2 * n.x - n.o[0], 2 * n.y - n.o[1]]; }
          else if (n.i && n.o) {
            const vx = n.o[0] - n.i[0], vy = n.o[1] - n.i[1], l = Math.hypot(vx, vy) || 1, li = Math.hypot(n.i[0] - n.x, n.i[1] - n.y), lo = Math.hypot(n.o[0] - n.x, n.o[1] - n.y);
            const ux = vx / l, uy = vy / l, a = op === 'sym' ? (li + lo) / 2 : li, b = op === 'sym' ? (li + lo) / 2 : lo;
            n.i = [n.x - ux * a, n.y - uy * a]; n.o = [n.x + ux * b, n.y + uy * b];
          } else {
            const sp = subs[k.s].nodes, pr = sp[(k.i + sp.length - 1) % sp.length], nx = sp[(k.i + 1) % sp.length];
            const vx = (nx.x - pr.x) / 6, vy = (nx.y - pr.y) / 6; n.i = [n.x - vx, n.y - vy]; n.o = [n.x + vx, n.y + vy];
          }
        }
      });
    } else if (op === 'close') {
      subs.forEach(sp => { if (!sp.closed && sp.nodes.length > 2) sp.closed = true; });
      o.closed = subs[0].closed; (o.subs || []).forEach((s, i) => s.closed = subs[i + 1].closed);
    } else if (op === 'break') {
      const k = N.sel[0]; if (!k) return; const sp = subs[k.s];
      if (sp.closed) {
        const rot = sp.nodes.slice(k.i).concat(sp.nodes.slice(0, k.i)), first = rot[0], dup = U.clone(first);
        delete first.i; delete dup.o; rot.push(dup); sp.nodes = rot; sp.closed = false;
        if (k.s === 0) { o.nodes = rot; o.closed = false; } else { o.subs[k.s - 1].nodes = rot; o.subs[k.s - 1].closed = false; }
        N.sel = [{ s: k.s, i: 0 }];
      } else if (k.i > 0 && k.i < sp.nodes.length - 1 && subs.length === 1) {
        const A = sp.nodes.slice(0, k.i + 1), Bn = sp.nodes.slice(k.i), a = A[A.length - 1];
        delete a.o; delete Bn[0].i;
        o.nodes = A; const o2 = U.clone(o); o2.id = U.uid(); o2.nodes = Bn;
        // Knoten in Weltkoordinaten bleiben gleich: beide separat normalisieren
        const dx = o.cx - o.w / 2, dy = o.cy - o.h / 2;
        [o, o2].forEach(q => { q.cx = o.cx; q.cy = o.cy; });
        const mk = (obj, nodes) => { obj.nodes = nodes; const sh = n => { n.x += dx; n.y += dy; if (n.i) n.i = [n.i[0] + dx, n.i[1] + dy]; if (n.o) n.o = [n.o[0] + dx, n.o[1] + dy]; }; nodes.forEach(sh); M.normalizePath(obj, true); };
        const f = M.findObj(SD.page(), o.id); const nodesA = A, nodesB = Bn;
        mk(o, nodesA); mk(o2, nodesB); f.list.splice(f.i + 1, 0, o2); N.sel = [];
        SD.commit('Pfad trennen'); SD.emit('propchange'); return;
      }
    } else if (op === 'reverse') {
      subs.forEach(sp => { sp.nodes.reverse(); sp.nodes.forEach(n => { const t = n.i; n.i = n.o; n.o = t; if (!n.i) delete n.i; if (!n.o) delete n.o; }); });
      N.sel = [];
    }
    renorm(o); SD.commit('Knoten bearbeiten'); SD.emit('propchange');
  };

  /* =============== TEXT =============== */
  SD.newText = function (x, y, w, h, mode) {
    const o = M.baseObj('text', {
      text: '', font: S.opts.font, size: S.opts.fontSize, bold: false, italic: false, underline: false, align: 'left', lh: 1.2, mode: mode || 'artistic',
      cx: x + (w || 1) / 2, cy: y + (h || 5) / 2, w: w || 1, h: h || 5
    });
    o.fill = { t: 'solid', col: U.clone(U.BLACK) }; o.stroke = { col: null, w: 0.2, dash: 'solid', cap: 'butt', join: 'miter' };
    return o;
  };
  SD.textEd = null;
  SD.editText = function (o, isNew) {
    if (SD.textEd) SD.textEd.commit();
    const host = document.getElementById('workwrap');
    const ta = U.h('textarea', { class: 'textedit', spellcheck: 'false' });
    ta.value = o.text || '';
    host.append(ta);
    o._edit = true;
    const place = () => {
      const D = SD.cur(), z = D.view.z, tl = M.toWorld(o, 0, 0), s = R.m2s(tl[0], tl[1]);
      const rect = R.svg.getBoundingClientRect(), hr = host.getBoundingClientRect();
      ta.style.left = (rect.left - hr.left + s[0]) + 'px'; ta.style.top = (rect.top - hr.top + s[1]) + 'px';
      const L = R.textLayout(o);
      ta.style.fontFamily = o.font; ta.style.fontSize = (L.size * z) + 'px'; ta.style.fontWeight = o.bold ? 700 : 400; ta.style.fontStyle = o.italic ? 'italic' : 'normal';
      ta.style.textDecoration = o.underline ? 'underline' : 'none'; ta.style.textAlign = o.align || 'left'; ta.style.lineHeight = (o.lh || 1.2);
      ta.style.color = U.css(o.fill && o.fill.col || U.BLACK);
      ta.style.width = Math.max(o.w * z + 8, 40) + 'px'; ta.style.height = Math.max(L.h * z + 4, L.size * z * 1.3) + 'px';
      ta.style.transform = `rotate(${o.rot || 0}deg)`;
    };
    const sync = () => {
      o.text = ta.value; const tl = M.toWorld(o, 0, 0);
      R.syncText(o);
      const c = U.rotPt(tl[0] + o.w / 2, tl[1] + o.h / 2, tl[0], tl[1], o.rot || 0); o.cx = c[0]; o.cy = c[1];
      SD.refresh(); place();
    };
    ta.addEventListener('input', sync);
    ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { commit(); } });
    const commit = () => {
      if (!SD.textEd || SD.textEd.ta !== ta) return;
      SD.textEd = null; delete o._edit; ta.remove();
      const pg = SD.page();
      if (!o.text.trim()) { const f = M.findObj(pg, o.id); if (f) { f.list.splice(f.i, 1); SD.cur().sel = SD.cur().sel.filter(i => i !== o.id); } SD.commit('Text'); }
      else { R.syncText(o); SD.commit('Text'); }
      SD.emit('sel');
    };
    ta.addEventListener('blur', () => setTimeout(commit, 0));
    SD.textEd = { ta, o, commit, place };
    place(); setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 0);
    SD.afterRender = () => { if (SD.textEd) SD.textEd.place(); };
  };
  T.text = {
    cursor: 'text', d: null,
    down(e, p) {
      const id = SD.hitTop(e);
      if (id) { const f = M.findObj(SD.page(), id); if (f && f.o.type === 'text') { SD.setSel([id], true); SD.editText(f.o); return; } }
      if (id) { const f = M.findObj(SD.page(), id); if (f && f.o.type === 'table') { SD.setSel([id], true); SD.editTableCell(f.o, p); return; } }
      this.d = { p0: p };
    },
    move(e, p) {
      if (!this.d) return; const a = this.d.p0, x = Math.min(a[0], p[0]), y = Math.min(a[1], p[1]), w = Math.abs(p[0] - a[0]), h = Math.abs(p[1] - a[1]);
      if (w > px(4) || h > px(4)) { const s1 = R.m2s(x, y), s2 = R.m2s(x + w, y + h); SD.setTmp([], `<rect x="${s1[0]}" y="${s1[1]}" width="${s2[0] - s1[0]}" height="${s2[1] - s1[1]}" fill="none" stroke="#2a6df0" stroke-dasharray="4 3"/>`); this.d.drag = true; }
    },
    up(e, p) {
      const d = this.d; this.d = null; if (!d) return; SD.setTmp([], '');
      let o;
      if (d.drag) { const x = Math.min(d.p0[0], p[0]), y = Math.min(d.p0[1], p[1]); o = SD.newText(x, y, Math.max(Math.abs(p[0] - d.p0[0]), 5), Math.max(Math.abs(p[1] - d.p0[1]), 5), 'paragraph'); }
      else { const q = SD.snapPoint(d.p0); o = SD.newText(q[0], q[1], 1, 1, 'artistic'); }
      SD.snapMark = null;
      SD.addObj(o); SD.editText(o, true);
    },
    stop() { SD.setTmp([], ''); }
  };

  /* =============== TABELLE =============== */
  SD.newTable = function (x, y, w, h, rows, cols) {
    const o = M.baseObj('table', { cx: x + w / 2, cy: y + h / 2, w, h, rows, cols });
    o.colW = Array(cols).fill(w / cols); o.rowH = Array(rows).fill(h / rows);
    o.cells = Array.from({ length: rows }, () => Array(cols).fill(''));
    o.font = S.opts.font; o.size = 12; o.bold = false; o.italic = false; o.textCol = U.BLACK;
    return o;
  };
  T.table = {
    cursor: 'crosshair', d: null,
    down(e, p) { this.d = { p0: SD.snapPoint(p) }; },
    move(e, p) {
      if (!this.d) return; const q = SD.snapPoint(p), a = this.d.p0;
      const x = Math.min(a[0], q[0]), y = Math.min(a[1], q[1]), w = Math.abs(q[0] - a[0]), h = Math.abs(q[1] - a[1]);
      if (w > px(4) && h > px(4)) SD.setTmp([SD.newTable(x, y, w, h, S.opts.tableRows, S.opts.tableCols)]);
    },
    up(e, p) {
      const d = this.d; this.d = null; SD.setTmp([]); SD.snapMark = null; if (!d) return;
      const q = SD.snapPoint(p), x = Math.min(d.p0[0], q[0]), y = Math.min(d.p0[1], q[1]), w = Math.abs(q[0] - d.p0[0]), h = Math.abs(q[1] - d.p0[1]);
      if (w < px(6) || h < px(6)) return;
      const o = SD.newTable(x, y, w, h, S.opts.tableRows, S.opts.tableCols);
      style(o); o.fill = null; SD.addObj(o); SD.commit('Tabelle');
    }
  };
  function style(o) { o.stroke = U.clone(S.opts.defaultStroke); }
  SD.editTableCell = function (o, p) {
    const l = M.toLocal(o, p[0], p[1]); let r = -1, c = -1, y = 0, x = 0;
    for (let i = 0; i < o.rowH.length; i++) { if (l[1] >= y && l[1] < y + o.rowH[i]) { r = i; break; } y += o.rowH[i]; }
    for (let j = 0; j < o.colW.length; j++) { if (l[0] >= x && l[0] < x + o.colW[j]) { c = j; break; } x += o.colW[j]; }
    if (r < 0 || c < 0) return;
    const host = document.getElementById('workwrap'), D = SD.cur(), z = D.view.z;
    const tl = M.toWorld(o, x, y), s = R.m2s(tl[0], tl[1]), rect = R.svg.getBoundingClientRect(), hr = host.getBoundingClientRect();
    const ta = U.h('textarea', { class: 'textedit', spellcheck: 'false' });
    ta.value = o.cells[r][c] || '';
    Object.assign(ta.style, { left: (rect.left - hr.left + s[0]) + 'px', top: (rect.top - hr.top + s[1]) + 'px', width: (o.colW[c] * z) + 'px', height: (o.rowH[r] * z) + 'px', fontFamily: o.font, fontSize: (o.size * U.PT_MM * z) + 'px', padding: (1 * z) + 'px', transform: `rotate(${o.rot || 0}deg)` });
    host.append(ta); ta.focus();
    const commit = () => {
      if (!ta.isConnected) return; o.cells[r][c] = ta.value; ta.remove();
      const size = o.size * U.PT_MM, lines = R.wrap({ font: o.font, size: o.size, bold: o.bold, italic: o.italic }, ta.value, Math.max(o.colW[c] - 2, 1)).length;
      const need = lines * size * 1.2 + 2; if (need > o.rowH[r]) { o.h += need - o.rowH[r]; o.rowH[r] = need; }
      SD.commit('Tabelle');
    };
    ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') commit(); });
    ta.addEventListener('blur', () => setTimeout(commit, 0));
  };
  SD.tableOp = function (op) {
    const o = SD.selObjs().find(x => x.type === 'table'); if (!o) { SD.toast('Zuerst eine Tabelle auswählen.'); return; }
    const rows = o.rowH.length, cols = o.colW.length;
    const rh = o.h / rows, cw = o.w / cols;
    if (op === 'rowAbove' || op === 'rowBelow') { const i = op === 'rowAbove' ? 0 : rows; o.rowH.splice(i, 0, rh); o.cells.splice(i, 0, Array(cols).fill('')); o.h += rh; }
    else if (op === 'colLeft' || op === 'colRight') { const j = op === 'colLeft' ? 0 : cols; o.colW.splice(j, 0, cw); o.cells.forEach(r => r.splice(j, 0, '')); o.w += cw; }
    else if (op === 'delRow' && rows > 1) { o.h -= o.rowH.pop(); o.cells.pop(); }
    else if (op === 'delCol' && cols > 1) { o.w -= o.colW.pop(); o.cells.forEach(r => r.pop()); }
    SD.commit('Tabelle');
  };

  /* Zeilen/Spalten ändern, Gesamtgröße der Tabelle bleibt erhalten */
  SD.tableResize = function (rows, cols) {
    const o = SD.selObjs().find(x => x.type === 'table'); if (!o) return;
    rows = Math.max(1, Math.min(50, Math.round(rows || 1))); cols = Math.max(1, Math.min(30, Math.round(cols || 1)));
    const fit = (arr, n, total) => { const avg = arr.reduce((a, b) => a + b, 0) / arr.length; let a = arr.slice(0, n); while (a.length < n) a.push(avg); const sum = a.reduce((x, y) => x + y, 0); return a.map(v => v * total / sum); };
    const oldR = o.rowH.length, oldC = o.colW.length, W = o.w, H = o.h;
    o.rowH = fit(o.rowH, rows, H); o.colW = fit(o.colW, cols, W);
    o.cells = o.cells.slice(0, rows); while (o.cells.length < rows) o.cells.push(Array(oldC).fill(''));
    o.cells.forEach(r => { r.length = Math.min(r.length, cols); while (r.length < cols) r.push(''); });
    o.w = W; o.h = H; SD.commit('Tabelle');
  };

  /* =============== BEMASSUNG =============== */
  function newDim(kind, pts, extra) {
    const o = M.baseObj('dim', Object.assign({ kind, pts, size: 10, arrow: 2.2 }, extra || {}));
    o.stroke = U.clone(S.opts.defaultStroke); o.stroke.w = Math.max(o.stroke.w, 0.2); o.fill = null;
    M.syncDim(o); return o;
  }
  function nearestSeg(P) {
    let best = null; const tol = px(10);
    SD.page().layers.forEach(l => { if (!l.visible || l.locked) return; l.objs.forEach(o => {
      if (o.type !== 'shape' && o.type !== 'path') return;
      const subs = o.type === 'path' ? M.subpaths(o) : [{ nodes: M.nodesOf(o), closed: true }];
      subs.forEach(sp => { const ns = sp.nodes, cnt = sp.closed ? ns.length : ns.length - 1;
        for (let i = 0; i < cnt; i++) {
          const a = M.toWorld(o, ns[i].x, ns[i].y), b = M.toWorld(o, ns[(i + 1) % ns.length].x, ns[(i + 1) % ns.length].y);
          const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = U.clamp(((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / l2, 0, 1);
          const d = Math.hypot(a[0] + dx * t - P[0], a[1] + dy * t - P[1]);
          if (d < tol && (!best || d < best.d)) best = { d, a, b };
        } });
    }); });
    return best;
  }
  function dimTool(kind) {
    return {
      cursor: 'crosshair', pts: [], st: 0, cur: null,
      down(e, p, sc) {
        const q = SD.snapPoint(p);
        if (kind === 'seg' && this.st === 0) { const s = nearestSeg(p); if (!s) { SD.toast('Zuerst auf eine Linie oder Kante klicken.'); return; } this.pts = [s.a, s.b]; this.st = 2; this.preview(q); return; }
        if (kind === 'callout') {
          this.pts.push(q); this.st++;
          if (this.st === 3) { const o = newDim('callout', this.pts.slice(0, 3), { text: '' }); this.reset(); SD.addObj(o); SD.editCallout(o); }
          return;
        }
        if (kind === 'angle') {
          this.pts.push(q); this.st++;
          if (this.st === 4) { const o = newDim('angle', this.pts.slice()); this.reset(); SD.addObj(o); SD.commit('Winkelbemaßung'); }
          return;
        }
        // par / hv
        if (this.st === 0) { this.pts = [q]; this.st = 1; this.sc0 = sc; this.dragged = false; }
        else if (this.st === 1) { this.pts.push(q); this.st = 2; }
        else if (this.st === 2) {
          const pts = this.pts.slice(0, 2).concat([q]);
          const orient = Math.abs(pts[1][0] - pts[0][0]) >= Math.abs(pts[1][1] - pts[0][1]) ? 'h' : 'v';
          const o = newDim(kind === 'seg' ? 'par' : kind, pts, { orient }); this.reset(); SD.addObj(o); SD.commit('Bemaßung');
        }
      },
      move(e, p) { if (this.st) this.preview(SD.snapPoint(p)); },
      up(e, p, sc) {
        if ((kind === 'par' || kind === 'hv') && this.st === 1 && this.sc0 && Math.hypot(sc[0] - this.sc0[0], sc[1] - this.sc0[1]) > 8) { this.pts.push(SD.snapPoint(p)); this.st = 2; }
      },
      preview(q) {
        let pts;
        if (kind === 'par' || kind === 'hv' || kind === 'seg') {
          if (this.st === 1) { pts = [this.pts[0], q, q]; }
          else if (this.st === 2) pts = [this.pts[0], this.pts[1], q];
          if (!pts) return;
          const orient = Math.abs(pts[1][0] - pts[0][0]) >= Math.abs(pts[1][1] - pts[0][1]) ? 'h' : 'v';
          SD.setTmp([newDim(kind === 'seg' ? 'par' : kind, pts, { orient })]);
        } else if (kind === 'angle') {
          const a = this.pts.concat([q]);
          if (a.length === 2) SD.setTmp([], `<path d="M${R.m2s(...a[0]).join(' ')}L${R.m2s(...a[1]).join(' ')}" stroke="#2a6df0"/>`);
          else if (a.length === 3) SD.setTmp([newDim('angle', [a[0], a[1], a[2], [a[0][0] + (a[2][0] - a[0][0]) * 0.5, a[0][1] + (a[2][1] - a[0][1]) * 0.5]])]);
          else if (a.length === 4) SD.setTmp([newDim('angle', a)]);
        } else if (kind === 'callout') {
          const a = this.pts.concat([q]); if (a.length === 2) SD.setTmp([], `<path d="M${R.m2s(...a[0]).join(' ')}L${R.m2s(...a[1]).join(' ')}" stroke="#2a6df0"/>`);
          else if (a.length >= 3) SD.setTmp([newDim('callout', a.slice(0, 3), { text: '' })]);
        }
      },
      reset() { this.pts = []; this.st = 0; SD.setTmp([]); SD.snapMark = null; },
      key(e) { if (e.key === 'Escape' && this.st) { this.reset(); return true; } return false; },
      stop() { this.reset(); }
    };
  }
  T.dim_par = dimTool('par'); T.dim_hv = dimTool('hv'); T.dim_angle = dimTool('angle'); T.dim_seg = dimTool('seg'); T.callout = dimTool('callout');
  SD.editCallout = function (o) {
    const host = document.getElementById('workwrap'), D = SD.cur(), z = D.view.z, P = o.pts[2], s = R.m2s(P[0], P[1]), rect = R.svg.getBoundingClientRect(), hr = host.getBoundingClientRect();
    const ta = U.h('textarea', { class: 'textedit', spellcheck: 'false' });
    Object.assign(ta.style, { left: (rect.left - hr.left + s[0] + 4) + 'px', top: (rect.top - hr.top + s[1] - 10) + 'px', width: '140px', height: '24px', fontSize: (o.size * U.PT_MM * z) + 'px' });
    host.append(ta); ta.focus(); o._edit = true;
    const commit = () => { if (!ta.isConnected) return; o.text = ta.value; delete o._edit; ta.remove(); if (!o.text.trim()) o.text = 'Text'; SD.commit('Beschriftung'); };
    ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); commit(); } });
    ta.addEventListener('blur', () => setTimeout(commit, 0));
  };

  /* =============== Werkzeugwahl & Eingabe =============== */
  SD.setTool = function (id) {
    if (!T[id]) return;
    const old = T[S.tool]; if (old && old.stop) old.stop();
    S.tool = id; const t = T[id];
    if (t.start) t.start();
    SD.setCursor(t.cursor || 'default');
    SD.emit('tool'); SD.refresh();
  };
  SD.cancelTool = () => { const t = T[S.tool]; if (t && t.stop) t.stop(); };

  const HOVER = ['line2', 'bezier', 'pen', 'freehand', 'polyline', 'bspline', 'curve3'];
  SD.initInput = function () {
    const svg = R.svg; let mid = null;
    const coordUpd = (sc, p) => { R.renderRulers(sc); SD.emit('cursor', p); };
    svg.addEventListener('contextmenu', e => { e.preventDefault(); if (S.tool === 'select') SD.emit('ctxmenu', e); });
    svg.addEventListener('pointerdown', e => {
      if (SD.textEd) SD.textEd.commit();
      const sc = R.evtScr(e), p = R.s2m(sc[0], sc[1]);
      if (e.button === 1) { const v = SD.cur().view; mid = { sc, ox: v.ox, oy: v.oy }; svg.setPointerCapture(e.pointerId); e.preventDefault(); return; }
      if (e.button === 2 && S.tool === 'select' && SD.rdragStart && SD.rdragStart(e, p, sc)) { svg.setPointerCapture(e.pointerId); return; }
      if (e.button === 2 && S.tool !== 'zoom') return;
      svg.setPointerCapture(e.pointerId);
      const t = T[S.tool]; if (t && t.down) t.down(e, p, sc);
    });
    svg.addEventListener('pointermove', e => {
      const sc = R.evtScr(e), p = R.s2m(sc[0], sc[1]);
      coordUpd(sc, p);
      if (mid) { const v = SD.cur().view; v.ox = mid.ox + sc[0] - mid.sc[0]; v.oy = mid.oy + sc[1] - mid.sc[1]; SD.refresh(); return; }
      if (SD.rdragMove && SD.rdragMove(e, p, sc)) return;
      const t = T[S.tool]; if (t && t.move) t.move(e, p, sc);
      if (HOVER.includes(S.tool) && !e.buttons) { const had = !!SD.snapMark; const q = SD.snapNode(p); const was = SD.snapMark; SD.snapMark = q ? { node: q } : null; if (q || had) SD.refresh(); }
    });
    svg.addEventListener('pointerup', e => {
      const sc = R.evtScr(e), p = R.s2m(sc[0], sc[1]);
      if (mid) { mid = null; return; }
      if (e.button === 2 && SD.rdragEnd && SD.rdragEnd(e, p, sc)) return;
      if (e.button === 2 && S.tool !== 'zoom') return;
      const t = T[S.tool]; if (t && t.up) t.up(e, p, sc);
      if (SD.snapMark) { SD.snapMark = null; SD.refresh(); }
    });
    svg.addEventListener('dblclick', e => { const sc = R.evtScr(e), p = R.s2m(sc[0], sc[1]); const t = T[S.tool]; if (t && t.dbl) t.dbl(e, p); });
    svg.addEventListener('wheel', e => {
      e.preventDefault(); const sc = R.evtScr(e), v = SD.cur().view;
      if (e.shiftKey) { v.ox -= e.deltaY; SD.refresh(); }
      else if (e.altKey) { v.oy -= e.deltaY; SD.refresh(); }
      else SD.zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, sc[0], sc[1]);
    }, { passive: false });
  };
})(window.SD);
