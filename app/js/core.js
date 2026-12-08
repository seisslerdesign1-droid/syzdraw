'use strict';
/* SyZDraw – Kern: Hilfsfunktionen, Farben, Dokumentmodell, Geometrie, Verlauf */
window.SD = window.SD || {};
(function (SD) {
  const U = SD.U = {};
  U.$ = (s, r = document) => r.querySelector(s);
  U.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  U.h = function (tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
    return e;
  };
  U.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  U.round = (v, n = 3) => { const f = Math.pow(10, n); return Math.round(v * f) / f; };
  U.f = v => (Math.round(v * 1000) / 1000).toString();
  let uidn = Date.now() % 1000000;
  U.uid = () => 'o' + (uidn++).toString(36);
  U.PX_MM = 96 / 25.4;
  U.PT_MM = 25.4 / 72;
  U.rad = d => d * Math.PI / 180;
  U.deg = r => r * 180 / Math.PI;
  U.rotPt = (x, y, cx, cy, deg) => {
    const a = U.rad(deg), c = Math.cos(a), s = Math.sin(a), dx = x - cx, dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  };
  U.clone = o => JSON.parse(JSON.stringify(o));
  U.dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /* ---------- Farben ---------- */
  U.cmykToRgb = (c, m, y, k) => {
    c /= 100; m /= 100; y /= 100; k /= 100;
    if (c === 0 && m === 0 && y === 0) return [Math.round(255 - 235 * k), Math.round(255 - 234 * k), Math.round(255 - 234 * k)];   // K100 = #141515, an CorelDRAW-Anzeige gemessen
    const r = 255 + c * (-4.387332384609988 * c + 54.48615194189176 * m + 18.82290502165302 * y + 212.25662451639585 * k - 285.2331026137004) + m * (1.7149763477362134 * m - 5.6096736904047315 * y - 17.873870861415444 * k - 5.497006427196366) + y * (-2.5217340131683033 * y - 21.248923337353073 * k + 17.5119270841813) + k * (-21.86122147463605 * k - 189.48180835922747);
    const g = 255 + c * (8.841041422036149 * c + 60.118027045597366 * m + 6.871425592049007 * y + 31.159100130055922 * k - 79.2970844816548) + m * (-15.310361306967817 * m + 17.575251261109482 * y + 131.35250912493976 * k - 190.9453302588951) + y * (4.444339102852739 * y + 9.8632861493405 * k - 24.86741582555878) + k * (-20.737325471181034 * k - 187.80453709719578);
    const b = 255 + c * (0.8842522430003296 * c + 8.078677503112928 * m + 30.89978309703729 * y - 0.23883238689178934 * k - 14.183576799673286) + m * (10.49593273432072 * m + 63.02378494754052 * y + 50.606957656360734 * k - 112.23884253719248) + y * (0.03296041114873217 * y + 115.60384449646641 * k - 193.58209356861505) + k * (-22.33816807309886 * k - 180.12613974708367);
    return [r, g, b].map(v => U.clamp(Math.round(v), 0, 255));
  };
  /* RGB -> CMYK als Umkehrung von cmykToRgb (damit eine gewählte Farbe auch genau so angezeigt wird) */
  const rgbToCmykNaive = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const k = 1 - Math.max(r, g, b);
    if (k >= 1) return [0, 0, 0, 100];
    return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k].map(v => v * 100);
  };
  const cmykRgbRaw = (c, m, y, k) => { const q = U.cmykToRgb(c, m, y, k); return q; };
  U.rgbToCmyk = (r, g, b) => {
    r = U.clamp(Math.round(r), 0, 255); g = U.clamp(Math.round(g), 0, 255); b = U.clamp(Math.round(b), 0, 255);
    const nv = rgbToCmykNaive(r, g, b);
    if (Math.max(r, g, b) - Math.min(r, g, b) <= 2) {      // Grau: nur K (Umkehrung der Graustufen-Formel)
      const gr = (r + g + b) / 3, k = U.clamp((255 - gr) / 2.3, 0, 100);
      return [0, 0, 0, Math.round(k)];
    }
    const solve = k0 => {
      let c = nv[0], m = nv[1], y = nv[2], err = 1e9;
      for (let it = 0; it < 8; it++) {
        const f0 = cmykRgbRaw(c, m, y, k0), e = [r - f0[0], g - f0[1], b - f0[2]];
        err = Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2]); if (err < 3) break;
        const J = [c, m, y].map((v, i) => { const a = [c, m, y]; a[i] = U.clamp(v + 3, 0, 100); const d = a[i] - v || -3; if (!(a[i] - v)) a[i] = v - 3; const f1 = cmykRgbRaw(a[0], a[1], a[2], k0); return [(f1[0] - f0[0]) / (a[i] - v || -3), (f1[1] - f0[1]) / (a[i] - v || -3), (f1[2] - f0[2]) / (a[i] - v || -3)]; });   // J[i] = Ableitung nach Kanal i
        // Gleichungssystem  sum_i J[i][ch] * d_i = e[ch]  (3x3, Cramer)
        const A = [[J[0][0], J[1][0], J[2][0]], [J[0][1], J[1][1], J[2][1]], [J[0][2], J[1][2], J[2][2]]];
        const det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
        if (Math.abs(det) < 1e-6) break;
        const inv = (a, b2) => { const M2 = A.map(r2 => r2.slice()); for (let q = 0; q < 3; q++) M2[q][a] = b2[q]; return (M2[0][0] * (M2[1][1] * M2[2][2] - M2[1][2] * M2[2][1]) - M2[0][1] * (M2[1][0] * M2[2][2] - M2[1][2] * M2[2][0]) + M2[0][2] * (M2[1][0] * M2[2][1] - M2[1][1] * M2[2][0])) / det; };
        c = U.clamp(c + inv(0, e), 0, 100); m = U.clamp(m + inv(1, e), 0, 100); y = U.clamp(y + inv(2, e), 0, 100);
      }
      const f = cmykRgbRaw(c, m, y, k0); err = Math.abs(r - f[0]) + Math.abs(g - f[1]) + Math.abs(b - f[2]);
      return { v: [c, m, y, k0], err };
    };
    let best = null;
    [0, nv[3] * 0.5, nv[3] * 0.85].forEach(k0 => { const q = solve(k0); if (!best || q.err < best.err - 4) best = q; });
    return best.v.map(v => Math.round(v));
  };
  U.cmyk = (c, m, y, k) => ({ m: 'cmyk', v: [c, m, y, k] });
  U.rgb = (r, g, b) => ({ m: 'rgb', v: [r, g, b] });
  U.toRgb = col => col.m === 'rgb' ? col.v : U.cmykToRgb(col.v[0], col.v[1], col.v[2], col.v[3]);
  U.css = col => col ? 'rgb(' + U.toRgb(col).join(',') + ')' : 'none';
  U.hex = col => '#' + U.toRgb(col).map(x => x.toString(16).padStart(2, '0')).join('');
  U.fromHex = hx => {
    hx = hx.replace('#', '').trim();
    if (hx.length === 3) hx = hx.split('').map(c => c + c).join('');
    if (!/^[0-9a-fA-F]{6}$/.test(hx)) return null;
    return U.rgb(parseInt(hx.slice(0, 2), 16), parseInt(hx.slice(2, 4), 16), parseInt(hx.slice(4, 6), 16));
  };
  U.toMode = (col, mode) => {
    if (!col) return col;
    if (mode === 'rgb' && col.m === 'cmyk') return U.rgb(...U.toRgb(col));
    if (mode === 'cmyk' && col.m === 'rgb') return U.cmyk(...U.rgbToCmyk(...col.v));
    return col;
  };
  U.colEq = (a, b) => !a && !b || (a && b && a.m === b.m && a.v.every((x, i) => x === b.v[i]));
  U.colLabel = col => !col ? 'Keine' : col.m === 'cmyk' ? `C:${col.v[0]} M:${col.v[1]} Y:${col.v[2]} K:${col.v[3]}` : `R:${col.v[0]} G:${col.v[1]} B:${col.v[2]}`;
  const BLACK = U.cmyk(0, 0, 0, 100), WHITE = U.cmyk(0, 0, 0, 0);
  U.BLACK = BLACK; U.WHITE = WHITE;

  /* ---------- Dokumentmodell ---------- */
  const M = SD.M = {};
  M.PAPERS = { 'A3': [297, 420], 'A4': [210, 297], 'A5': [148, 210], 'A6': [105, 148], 'B5': [176, 250], 'Letter': [215.9, 279.4], 'Legal': [215.9, 355.6], 'Etikett 4x6 Zoll': [101.6, 152.4], 'Visitenkarte': [85, 55] };
  M.newLayer = name => ({ id: U.uid(), name, visible: true, locked: false, printable: true, objs: [] });
  M.newPage = (name, w = 210, h = 297) => ({ id: U.uid(), name, w, h, layers: [M.newLayer('Ebene 1')], curLayer: 0 });
  M.newDoc = (name, mode = 'CMYK') => ({ id: U.uid(), name, colorMode: mode, pages: [M.newPage('Seite 1')], cur: 0, assets: {}, version: 1 });

  M.baseObj = function (type, props) {
    return Object.assign({
      id: U.uid(), type, cx: 0, cy: 0, w: 10, h: 10, rot: 0, fx: 1, fy: 1,
      fill: null, stroke: { col: BLACK, w: 0.2, dash: 'solid', cap: 'butt', join: 'miter' },
      opacity: 1, trans: null, shadow: null, clip: null, name: ''
    }, props || {});
  };
  M.newShape = function (shape, x, y, w, h, opts) {
    const o = M.baseObj('shape', { shape, cx: x + w / 2, cy: y + h / 2, w, h });
    if (shape === 'rect') { o.rr = [0, 0, 0, 0]; o.rtype = 'round'; }
    if (shape === 'polygon') o.sides = 5;
    if (shape === 'star') { o.sides = 5; o.sharp = 53; }
    return Object.assign(o, opts || {});
  };

  /* Knoten aus Formen */
  const K = 0.5522847498;
  function rectNodes(o) {
    const w = o.w, h = o.h, mr = Math.min(w, h) / 2;
    const r = (o.rr || [0, 0, 0, 0]).map(v => U.clamp(v, 0, mr));
    const t = o.rtype || 'round';
    if (!r.some(v => v > 0)) return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
    const ns = [];
    const corner = (C, E, X, rr) => {
      if (rr <= 0) { ns.push({ x: C[0], y: C[1] }); return; }
      const ne = { x: E[0], y: E[1] }, nx = { x: X[0], y: X[1] };
      if (t === 'round') { ne.o = [E[0] + K * (C[0] - E[0]), E[1] + K * (C[1] - E[1])]; nx.i = [X[0] + K * (C[0] - X[0]), X[1] + K * (C[1] - X[1])]; }
      else if (t === 'scallop') { ne.o = [E[0] + K * (X[0] - C[0]), E[1] + K * (X[1] - C[1])]; nx.i = [X[0] + K * (E[0] - C[0]), X[1] + K * (E[1] - C[1])]; }
      ns.push(ne, nx);
    };
    corner([0, 0], [0, r[0]], [r[0], 0], r[0]);
    corner([w, 0], [w - r[1], 0], [w, r[1]], r[1]);
    corner([w, h], [w, h - r[2]], [w - r[2], h], r[2]);
    corner([0, h], [r[3], h], [0, h - r[3]], r[3]);
    return ns;
  }
  function polyNodes(o, star) {
    const n = Math.max(3, Math.round(o.sides || 5)), rx = o.w / 2, ry = o.h / 2, ns = [];
    const ratio = star ? 1 - 0.95 * U.clamp(o.sharp == null ? 53 : o.sharp, 1, 99) / 100 : 1;
    const cnt = star ? n * 2 : n;
    for (let i = 0; i < cnt; i++) {
      const a = -Math.PI / 2 + i * 2 * Math.PI / cnt, rr = star && i % 2 ? ratio : 1;
      ns.push({ x: rx + Math.cos(a) * rx * rr, y: ry + Math.sin(a) * ry * rr });
    }
    return ns;
  }
  function ellNodes(o) {
    const w = o.w, h = o.h, a = w / 2, b = h / 2, kx = K * a, ky = K * b;
    return [
      { x: a, y: 0, i: [a - kx, 0], o: [a + kx, 0] },
      { x: w, y: b, i: [w, b - ky], o: [w, b + ky] },
      { x: a, y: h, i: [a + kx, h], o: [a - kx, h] },
      { x: 0, y: b, i: [0, b + ky], o: [0, b - ky] }];
  }
  function heartNodes(o) {
    const w = o.w, h = o.h, P = (x, y) => [x * w, y * h];
    return [
      { x: .5 * w, y: h },
      { x: 0, y: .32 * h, i: P(0, .62), o: P(0, .12) },
      { x: .3 * w, y: 0, i: P(.15, 0), o: P(.4, 0) },
      { x: .5 * w, y: .14 * h, i: P(.47, .06), o: P(.53, .06) },
      { x: .7 * w, y: 0, i: P(.6, 0), o: P(.85, 0) },
      { x: w, y: .32 * h, i: P(1, .12), o: P(1, .62) }];
  }
  M.nodesOf = function (o) {
    if (o.type === 'path') return o.nodes;
    const w = o.w, h = o.h;
    switch (o.shape) {
      case 'rect': return rectNodes(o);
      case 'ellipse': return ellNodes(o);
      case 'polygon': return polyNodes(o, false);
      case 'star': return polyNodes(o, true);
      case 'triangle': return [{ x: w / 2, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
      case 'arrow': return [[0, .3], [.6, .3], [.6, 0], [1, .5], [.6, 1], [.6, .7], [0, .7]].map(p => ({ x: p[0] * w, y: p[1] * h }));
      case 'heart': return heartNodes(o);
    }
    return [];
  };
  M.isClosed = o => o.type === 'path' ? !!o.closed : true;
  M.nodesToD = function (ns, closed) {
    if (!ns.length) return '';
    const f = U.f;
    const seg = (a, b) => (a.o || b.i)
      ? ` C${f((a.o || [a.x, a.y])[0])} ${f((a.o || [a.x, a.y])[1])} ${f((b.i || [b.x, b.y])[0])} ${f((b.i || [b.x, b.y])[1])} ${f(b.x)} ${f(b.y)}`
      : ` L${f(b.x)} ${f(b.y)}`;
    let d = `M${f(ns[0].x)} ${f(ns[0].y)}`;
    for (let i = 1; i < ns.length; i++) d += seg(ns[i - 1], ns[i]);
    if (closed && ns.length > 1) d += seg(ns[ns.length - 1], ns[0]) + 'Z';
    return d;
  };
  M.localD = function (o) {
    if (o.type === 'path') {
      /* Zwischenspeicher: der Pfad-String wird nur neu gebaut, wenn sich ein Knoten geändert hat (wichtig bei Vektorisierungen mit 100.000+ Knoten) */
      const sg = ns => { let a = ns.length * 7.31; for (let i = 0; i < ns.length; i++) { const n = ns[i]; a += n.x * 1.0001 + n.y * 1.0003 + (n.o ? n.o[0] * 1.1 + n.o[1] * 1.3 : 0) + (n.i ? n.i[0] * 1.7 + n.i[1] * 1.9 : 0); } return a; };
      let sig = sg(o.nodes) + (o.closed ? 0.5 : 0); const subs = o.subs || []; for (let k = 0; k < subs.length; k++) sig += sg(subs[k].nodes) * (k + 2) + (subs[k].closed ? 0.25 : 0);
      if (o._dc && o._dc.sig === sig && o._dc.nn === o.nodes.length && o._dc.ns === subs.length) return o._dc.d;
      let d = M.nodesToD(o.nodes, o.closed);
      subs.forEach(s => { d += M.nodesToD(s.nodes, s.closed); });
      Object.defineProperty(o, '_dc', { value: { sig, d, nn: o.nodes.length, ns: subs.length }, writable: true, enumerable: false, configurable: true });
      return d;
    }
    return M.nodesToD(M.nodesOf(o), M.isClosed(o));
  };
  M.subpaths = o => [{ nodes: o.nodes, closed: o.closed }].concat(o.subs || []);
  /* Knoten aus Punkten (Freihand-Glättung etc.) -> Pfadobjekt, normalisiert auf Bounding-Box */
  M.newPath = function (nodes, closed, props) {
    const o = M.baseObj('path', { nodes, closed: !!closed });
    Object.assign(o, props || {});
    M.normalizePath(o, true);
    return o;
  };
  /* Pfad-Knoten (lokal) so verschieben, dass Box bei (0,0) beginnt; cx/cy aktualisieren (nur wenn rot==0 oder absolute=true) */
  M.nodeBox = function (ns) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
    // Kurvenextrema grob über Abtastung
    for (let i = 0; i < ns.length; i++) {
      add([ns[i].x, ns[i].y]);
    }
    return [x0, y0, x1, y1];
  };
  function curveBox(ns, closed) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    const n = ns.length;
    ns.forEach(p => add(p.x, p.y));
    const segs = closed ? n : n - 1;
    for (let s = 0; s < segs; s++) {
      const a = ns[s], b = ns[(s + 1) % n];
      if (!(a.o || b.i)) continue;
      const p0 = [a.x, a.y], p1 = a.o || p0, p2 = b.i || [b.x, b.y], p3 = [b.x, b.y];
      for (let t = 0.05; t < 1; t += 0.05) {
        const u = 1 - t;
        add(u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]);
      }
    }
    return [x0, y0, x1, y1];
  }
  M.curveBox = curveBox;
  /* nodes sind in absoluten Koordinaten (abs=true) -> in lokale Box umrechnen, ohne Drehung */
  M.normalizePath = function (o, abs) {
    const subs = M.subpaths(o);
    let b = null;
    subs.forEach(s => { const q = curveBox(s.nodes, s.closed); b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; });
    const w = Math.max(b[2] - b[0], 0.0001), h = Math.max(b[3] - b[1], 0.0001);
    const sh = (p) => p && [p[0] - b[0], p[1] - b[1]];
    subs.forEach(s => s.nodes.forEach(p => { p.x -= b[0]; p.y -= b[1]; if (p.i) p.i = sh(p.i); if (p.o) p.o = sh(p.o); }));
    o.w = w; o.h = h;
    if (abs) { o.cx = b[0] + w / 2; o.cy = b[1] + h / 2; o.rot = 0; o.fx = o.fy = 1; }
    return o;
  };
  /* Form in Pfad umwandeln */
  M.toPath = function (o) {
    if (o.type === 'path') return o;
    if (o.type !== 'shape') return o;
    const ns = U.clone(M.nodesOf(o));
    o.type = 'path'; o.nodes = ns; o.closed = true;
    delete o.shape; delete o.rr; delete o.rtype; delete o.sides; delete o.sharp;
    return o;
  };

  /* Transformation: lokal -> Welt */
  M.xf = o => `translate(${U.f(o.cx)} ${U.f(o.cy)}) rotate(${U.f(o.rot || 0)}) scale(${o.fx || 1} ${o.fy || 1}) translate(${U.f(-o.w / 2)} ${U.f(-o.h / 2)})`;
  M.toWorld = (o, x, y) => {
    x = (x - o.w / 2) * (o.fx || 1); y = (y - o.h / 2) * (o.fy || 1);
    const r = U.rotPt(o.cx + x, o.cy + y, o.cx, o.cy, o.rot || 0);
    return r;
  };
  M.toLocal = (o, X, Y) => {
    const p = U.rotPt(X, Y, o.cx, o.cy, -(o.rot || 0));
    return [(p[0] - o.cx) / (o.fx || 1) + o.w / 2, (p[1] - o.cy) / (o.fy || 1) + o.h / 2];
  };
  M.corners = o => [[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]].map(p => M.toWorld(o, p[0], p[1]));
  M.aabb = function (o) {
    if (o.type === 'group' && o.pc && o.children.length) return M.aabb(o.children[0]);
    if (o.type === 'group') {
      let b = null;
      for (const c of o.children) { const q = M.aabb(c); b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }
      return b || [o.cx, o.cy, o.cx, o.cy];
    }
    const c = M.corners(o);
    const xs = c.map(p => p[0]), ys = c.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  M.unionBox = function (objs) {
    let b = null;
    for (const o of objs) { const q = M.aabb(o); b = b ? [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])] : q; }
    return b;
  };
  M.syncGroup = function (g) {
    const b = M.aabb(g);
    g.cx = (b[0] + b[2]) / 2; g.cy = (b[1] + b[3]) / 2; g.w = b[2] - b[0]; g.h = b[3] - b[1]; g.rot = 0;
  };

  /* Bewegen */
  M.translate = function (o, dx, dy) {
    o.cx += dx; o.cy += dy;
    if (o.type === 'group') o.children.forEach(c => M.translate(c, dx, dy));
    if (o.type === 'dim') { o.pts = o.pts.map(p => [p[0] + dx, p[1] + dy]); }
  };
  /* Skalieren im lokalen Rahmen: sx, sy > 0 (Flip separat) */
  M.scaleLocal = function (o, sx, sy) {
    if (o.type === 'path') {
      M.subpaths(o).forEach(s => s.nodes.forEach(p => { p.x *= sx; p.y *= sy; if (p.i) p.i = [p.i[0] * sx, p.i[1] * sy]; if (p.o) p.o = [p.o[0] * sx, p.o[1] * sy]; }));
    }
    if (o.type === 'shape' && o.shape === 'rect' && o.rr) { /* Eckenradien bleiben absolut */ }
    if (o.type === 'text' && o.mode === 'artistic' && Math.abs(sx - sy) > 1e-6 * Math.max(sx, sy)) {   // freies Dehnen: Schrift strecken, Größe bleibt
      o.fx = (o.fx || 1) * sx; o.fy = (o.fy || 1) * sy; return;
    }
    if (o.type === 'text') { if (o.mode === 'artistic') o.size *= (sx + sy) / 2; }
    if (o.type === 'table') { o.colW = o.colW.map(v => v * sx); o.rowH = o.rowH.map(v => v * sy); }
    o.w *= sx; o.h *= sy;
  };
  /* Skalieren in Weltachsen um Anker (für Gruppen / Mehrfachauswahl) */
  M.scaleWorld = function (o, ax, ay, sx, sy) {
    const asx = Math.abs(sx), asy = Math.abs(sy);
    if (o.type === 'group') {
      o.children.forEach(c => M.scaleWorld(c, ax, ay, sx, sy));
      M.syncGroup(o); return;
    }
    if (o.type === 'dim') {
      o.pts = o.pts.map(p => [ax + (p[0] - ax) * sx, ay + (p[1] - ay) * sy]);
      M.syncDim(o); return;
    }
    const q = ((o.rot || 0) % 180 + 180) % 180;
    let lx, ly;
    if (Math.abs(q) < 0.01) { lx = asx; ly = asy; }
    else if (Math.abs(q - 90) < 0.01) { lx = asy; ly = asx; }
    else { lx = ly = Math.sqrt(asx * asy); }
    M.scaleLocal(o, lx, ly);
    o.cx = ax + (o.cx - ax) * sx; o.cy = ay + (o.cy - ay) * sy;
    if (sx < 0) { o.fx = -(o.fx || 1); o.rot = -(o.rot || 0); }
    if (sy < 0) { o.fy = -(o.fy || 1); o.rot = -(o.rot || 0); }
  };
  M.rotateAbout = function (o, cx, cy, deg) {
    if (o.type === 'group') { o.children.forEach(c => M.rotateAbout(c, cx, cy, deg)); M.syncGroup(o); return; }
    if (o.type === 'dim') { o.pts = o.pts.map(p => U.rotPt(p[0], p[1], cx, cy, deg)); M.syncDim(o); return; }
    const p = U.rotPt(o.cx, o.cy, cx, cy, deg);
    o.cx = p[0]; o.cy = p[1]; o.rot = (((o.rot || 0) + deg) % 360 + 360) % 360;
  };
  M.flip = function (o, ax, ay, horiz) {
    M.scaleWorld(o, ax, ay, horiz ? -1 : 1, horiz ? 1 : -1);
  };
  M.syncDim = function (o) {
    const pts = o.pts.slice();
    if (o.kind === 'callout' || o.kind === 'angle') { /* Punkte reichen */ }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    pts.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    o.cx = (x0 + x1) / 2; o.cy = (y0 + y1) / 2; o.w = Math.max(x1 - x0, 0.1); o.h = Math.max(y1 - y0, 0.1); o.rot = 0;
  };

  /* ---------- Aufzählungen ---------- */
  M.allObjs = function (page) { const r = []; page.layers.forEach(l => l.objs.forEach(o => r.push(o))); return r; };
  M.findObj = function (page, id) {
    const walk = (list, parent) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === id) return { o: list[i], list, i, parent };
        if (list[i].type === 'group') { const r = walk(list[i].children, list[i]); if (r) return r; }
      }
      return null;
    };
    for (const l of page.layers) { const r = walk(l.objs, null); if (r) { r.layer = l; return r; } }
    return null;
  };

  /* ---------- Verlauf (Rückgängig/Wiederholen) ---------- */
  M.snapshot = d => JSON.stringify({ pages: d.pages, cur: d.cur, colorMode: d.colorMode });
  M.restore = (d, s) => { const o = JSON.parse(s); d.pages = o.pages; d.cur = Math.min(o.cur, o.pages.length - 1); d.colorMode = o.colorMode; };
})(window.SD);
