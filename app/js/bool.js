'use strict';
/* SyzDraw – Formoperationen (Vereinen, Abziehen, Schnittmenge, Radierer, Beschneiden)
   Verfahren: Formen werden fein gerastert, verknüpft und die Umrisse wieder als Vektorpfade nachgezeichnet. */
(function (SD) {
  const U = SD.U, M = SD.M;
  const B = SD.B = {};

  function scaleFor(box) {
    const dim = Math.max(box[2] - box[0], box[3] - box[1], 1);
    return Math.min(12, 3200 / dim);
  }
  function newCtx(box, s) {
    const W = Math.ceil((box[2] - box[0]) * s) + 2, H = Math.ceil((box[3] - box[1]) * s) + 2;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(s, 0, 0, s, -box[0] * s + 1, -box[1] * s + 1);
    return { c, ctx, W, H };
  }
  function drawObj(ctx, o, mode) {
    ctx.save();
    ctx.translate(o.cx, o.cy); ctx.rotate(U.rad(o.rot || 0)); ctx.scale(o.fx || 1, o.fy || 1); ctx.translate(-o.w / 2, -o.h / 2);
    if (o.type === 'text') {
      const L = SD.R.textLayout(o);
      ctx.font = SD.R.fontStr(o, L.size); ctx.textBaseline = 'alphabetic';
      ctx.textAlign = o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left';
      const x = o.align === 'center' ? o.w / 2 : o.align === 'right' ? o.w : 0;
      L.lines.forEach((ln, i) => ctx.fillText(ln, x, i * L.lh + L.size * 0.82));
    } else {
      const p = new Path2D(M.localD(o));
      if (mode === 'stroke') { ctx.lineWidth = o.stroke.w; ctx.lineJoin = 'round'; ctx.stroke(p); }
      else ctx.fill(p, 'evenodd');
    }
    ctx.restore();
  }
  function maskFrom(ctxo) {
    const d = ctxo.ctx.getImageData(0, 0, ctxo.W, ctxo.H).data, m = new Uint8Array(ctxo.W * ctxo.H);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    return m;
  }
  /* Umrisse aus Maske */
  B.trace = function (mask, W, H, s, box) {
    const edges = new Map(), key = (x, y) => y * (W + 1) + x;
    const add = (x0, y0, x1, y1) => { const k = key(x0, y0); let l = edges.get(k); if (!l) { l = []; edges.set(k, l); } l.push(key(x1, y1)); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      if (y === 0 || !mask[(y - 1) * W + x]) add(x, y, x + 1, y);
      if (x === W - 1 || !mask[y * W + x + 1]) add(x + 1, y, x + 1, y + 1);
      if (y === H - 1 || !mask[(y + 1) * W + x]) add(x + 1, y + 1, x, y + 1);
      if (x === 0 || !mask[y * W + x - 1]) add(x, y + 1, x, y);
    }
    const loops = [], vx = k => [k % (W + 1), Math.floor(k / (W + 1))];
    while (edges.size) {
      const start = edges.keys().next().value;
      let cur = start; const pts = [];
      for (let guard = 0; guard < 5e6; guard++) {
        pts.push(vx(cur));
        const l = edges.get(cur); if (!l) break;
        const nx = l.pop(); if (!l.length) edges.delete(cur);
        cur = nx;
        if (cur === start) break;
      }
      if (pts.length > 3) loops.push(pts);
    }
    const eps = 1.3;
    const out = [];
    for (let lp of loops) {
      lp = dropCollinear(lp);
      lp = rdpClosed(lp, eps);
      if (lp.length < 3) continue;
      // Fläche zu klein -> weglassen
      let a = 0; for (let i = 0; i < lp.length; i++) { const p = lp[i], q = lp[(i + 1) % lp.length]; a += p[0] * q[1] - q[0] * p[1]; }
      if (Math.abs(a) / 2 < 3) continue;
      out.push(lp.map(p => [(p[0] - 1) / s + box[0], (p[1] - 1) / s + box[1]]));
    }
    return out;
  };
  function dropCollinear(p) {
    const r = [], n = p.length;
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n];
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) r.push(b);
    }
    return r;
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0, mi = -1;
      const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0], by = pts[b][1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l;
        if (d > md) { md = d; mi = i; }
      }
      if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  function rdpClosed(p, eps) {
    if (p.length < 6) return p;
    let i0 = 0, i1 = 0, md = -1;
    for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > md) { md = d; i1 = i; } }
    const a = rdp(p.slice(0, i1 + 1), eps), b = rdp(p.slice(i1).concat([p[0]]), eps);
    return a.concat(b.slice(1, -1));
  }
  /* Schleifen -> Pfadobjekt (zusammengesetzt) */
  B.loopsToPath = function (loops, style) {
    if (!loops.length) return null;
    const subs = loops.map(lp => ({ nodes: lp.map(p => ({ x: p[0], y: p[1] })), closed: true }));
    const o = M.baseObj('path', { nodes: subs[0].nodes, closed: true, subs: subs.slice(1) });
    if (style) { o.fill = style.fill ? U.clone(style.fill) : null; o.stroke = U.clone(style.stroke); o.opacity = style.opacity; o.shadow = style.shadow ? U.clone(style.shadow) : null; }
    M.normalizePath(o, true);
    return o;
  };
  const bounds = list => {
    const b = M.unionBox(list);
    return [b[0] - 1, b[1] - 1, b[2] + 1, b[3] + 1];
  };

  /* op: 'union' | 'subtract' (hinten minus vorne) | 'intersect'.  objs: Reihenfolge von hinten nach vorn */
  B.combine = function (objs, op) {
    const box = bounds(objs), s = scaleFor(box);
    const mk = o => { const c = newCtx(box, s); drawObj(c.ctx, o); return maskFrom(c); };
    const base = objs[0], masks = objs.map(mk), n = masks[0].length, res = new Uint8Array(n);
    const { W, H } = newCtx(box, s);
    for (let i = 0; i < n; i++) {
      let v;
      if (op === 'union') { v = 0; for (const m of masks) if (m[i]) { v = 1; break; } }
      else if (op === 'subtract') { v = masks[0][i]; for (let k = 1; k < masks.length; k++) if (masks[k][i]) { v = 0; break; } }
      else { v = 1; for (const m of masks) if (!m[i]) { v = 0; break; } }
      res[i] = v;
    }
    return B.loopsToPath(B.trace(res, W, H, s, box), base);
  };
  /* Radierer: Objekt minus gezogener Strich */
  B.erase = function (o, pts, width) {
    const box = bounds([o]); const bb = M.aabb(o);
    const e = [Math.min(...pts.map(p => p[0])) - width, Math.min(...pts.map(p => p[1])) - width, Math.max(...pts.map(p => p[0])) + width, Math.max(...pts.map(p => p[1])) + width];
    if (e[2] < bb[0] || e[0] > bb[2] || e[3] < bb[1] || e[1] > bb[3]) return undefined; // unberührt
    const s = scaleFor(box), a = newCtx(box, s), b = newCtx(box, s);
    drawObj(a.ctx, o);
    b.ctx.lineWidth = width; b.ctx.lineCap = 'round'; b.ctx.lineJoin = 'round'; b.ctx.strokeStyle = '#000'; b.ctx.fillStyle = '#000';
    b.ctx.beginPath(); pts.forEach((p, i) => i ? b.ctx.lineTo(p[0], p[1]) : b.ctx.moveTo(p[0], p[1]));
    if (pts.length === 1) { b.ctx.arc(pts[0][0], pts[0][1], width / 2, 0, 7); b.ctx.fill(); } else b.ctx.stroke();
    const ma = maskFrom(a), mb = maskFrom(b), res = new Uint8Array(ma.length);
    let changed = false;
    for (let i = 0; i < res.length; i++) { res[i] = ma[i] && !mb[i] ? 1 : 0; if (ma[i] && mb[i]) changed = true; }
    if (!changed) return undefined;
    return B.loopsToPath(B.trace(res, a.W, a.H, s, box), o); // null = komplett gelöscht
  };
  /* Beschneiden auf Rechteck */
  /* Bild wirklich zuschneiden: nur der Ausschnitt bleibt als neues Bild erhalten (Größe/Position = Ausschnitt) */
  B.cropImage = function (o, r) {
    return new Promise(res => {
      const bb = M.aabb(o);
      if (bb[0] >= r[0] && bb[1] >= r[1] && bb[2] <= r[2] && bb[3] <= r[3]) return res('keep');
      if (bb[2] < r[0] || bb[0] > r[2] || bb[3] < r[1] || bb[1] > r[3]) return res('drop');
      if (o.rot || (o.fx || 1) !== 1 || (o.fy || 1) !== 1) { o.clip = [r[0], r[1], r[2] - r[0], r[3] - r[1]]; return res('keep'); }
      const url = SD.doc().assets[o.asset]; const im = new Image();
      im.onload = () => {
        const x0 = Math.max(bb[0], r[0]), y0 = Math.max(bb[1], r[1]), x1 = Math.min(bb[2], r[2]), y1 = Math.min(bb[3], r[3]);
        const kx = im.naturalWidth / o.w, ky = im.naturalHeight / o.h, lx = o.cx - o.w / 2, ly = o.cy - o.h / 2;
        const sx = Math.round((x0 - lx) * kx), sy = Math.round((y0 - ly) * ky), sw = Math.max(1, Math.round((x1 - x0) * kx)), sh = Math.max(1, Math.round((y1 - y0) * ky));
        const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh; cv.getContext('2d').drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
        const jpg = /^data:image\/jpe?g/i.test(url), id = 'a' + U.uid();
        SD.doc().assets[id] = jpg ? cv.toDataURL('image/jpeg', 0.95) : cv.toDataURL('image/png');
        o.asset = id; o.w = x1 - x0; o.h = y1 - y0; o.cx = (x0 + x1) / 2; o.cy = (y0 + y1) / 2; delete o.clip; res('keep');
      };
      im.onerror = () => { o.clip = [r[0], r[1], r[2] - r[0], r[3] - r[1]]; res('keep'); };
      im.src = url;
    });
  };
  B.cropTo = function (o, r) {
    const bb = M.aabb(o);
    if (bb[0] >= r[0] && bb[1] >= r[1] && bb[2] <= r[2] && bb[3] <= r[3]) return o;
    if (bb[2] < r[0] || bb[0] > r[2] || bb[3] < r[1] || bb[1] > r[3]) return null;
    if (o.type === 'shape' || o.type === 'path') {
      const box = [Math.min(bb[0], r[0]) - 1, Math.min(bb[1], r[1]) - 1, Math.max(bb[2], r[2]) + 1, Math.max(bb[3], r[3]) + 1];
      const s = scaleFor(box), a = newCtx(box, s), b = newCtx(box, s);
      drawObj(a.ctx, o);
      b.ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      const ma = maskFrom(a), mb = maskFrom(b), res = new Uint8Array(ma.length);
      for (let i = 0; i < res.length; i++) res[i] = ma[i] && mb[i] ? 1 : 0;
      return B.loopsToPath(B.trace(res, a.W, a.H, s, box), o);
    }
    o.clip = [r[0], r[1], r[2] - r[0], r[3] - r[1]];
    return o;
  };
  /* Text -> Kurven */
  B.textToCurves = function (o) {
    const box = bounds([o]), s = Math.min(14, 3200 / Math.max(box[2] - box[0], box[3] - box[1], 1));
    const c = newCtx(box, s);
    drawObj(c.ctx, o);
    const p = B.loopsToPath(B.trace(maskFrom(c), c.W, c.H, s, box), { fill: o.fill, stroke: o.stroke, opacity: o.opacity, shadow: o.shadow });
    return p;
  };

  /* Kontur: Versatz-Kopien (nach außen/innen) und Umriss in Objekt umwandeln */
  function drawLocal(ctx, o, fn) {
    ctx.save();
    ctx.translate(o.cx, o.cy); ctx.rotate(U.rad(o.rot || 0)); ctx.scale(o.fx || 1, o.fy || 1); ctx.translate(-o.w / 2, -o.h / 2);
    fn(new Path2D(M.localD(o))); ctx.restore();
  }
  B.offset = function (o, dist, steps) {
    const tot = Math.abs(dist) * steps, b0 = M.aabb(o), box = [b0[0] - tot - 2, b0[1] - tot - 2, b0[2] + tot + 2, b0[3] + tot + 2], s = scaleFor(box), out = [];
    for (let k = 1; k <= steps; k++) {
      const c = newCtx(box, s), d = Math.abs(dist) * k;
      drawLocal(c.ctx, o, p => {
        c.ctx.fillStyle = '#000'; c.ctx.strokeStyle = '#000'; c.ctx.lineJoin = 'round'; c.ctx.lineWidth = 2 * d;
        c.ctx.fill(p, 'evenodd');
        if (dist > 0) c.ctx.stroke(p); else { c.ctx.globalCompositeOperation = 'destination-out'; c.ctx.stroke(p); }
      });
      const r = B.loopsToPath(B.trace(maskFrom(c), c.W, c.H, s, box), o); if (r) out.push(r);
    }
    return out;
  };
  B.strokeToPath = function (o) {
    if (!o.stroke || !o.stroke.col || !(o.stroke.w > 0)) return null;
    const box = bounds([o]); const bb = M.aabb(o), pad = o.stroke.w + 2, bx = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad], s = scaleFor(bx), c = newCtx(bx, s);
    drawLocal(c.ctx, o, p => { c.ctx.strokeStyle = '#000'; c.ctx.lineWidth = o.stroke.w; c.ctx.lineJoin = o.stroke.join === 'round' ? 'round' : 'miter'; c.ctx.lineCap = o.stroke.cap || 'butt'; c.ctx.stroke(p); });
    return B.loopsToPath(B.trace(maskFrom(c), c.W, c.H, s, bx), { fill: { t: 'solid', col: U.clone(o.stroke.col) }, stroke: null, opacity: o.opacity, shadow: null });
  };
  B.maskPath = function (mask, W, H, s, box, style) {
    const m = new Uint8Array((W + 2) * (H + 2));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m[(y + 1) * (W + 2) + x + 1] = mask[y * W + x];
    return B.loopsToPath(B.trace(m, W + 2, H + 2, s, box), style);
  };
  /* Objekt -> Bild (Rasterisierung) */
  B.rasterize = function (doc, o, dpi, opt) {
    opt = opt || {};
    const bb = M.aabb(o), w = bb[2] - bb[0], h = bb[3] - bb[1], s = dpi / 25.4;
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * s)); cv.height = Math.max(1, Math.round(h * s));
    return new Promise(res => {
      const ctx = { defs: [], doc, hit: false, z: 1 };
      const body = SD.R.objMarkup(o, ctx);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg"${opt.aa === false ? ' shape-rendering="crispEdges"' : ''} width="${cv.width}" height="${cv.height}" viewBox="${bb[0]} ${bb[1]} ${w} ${h}"><defs>${ctx.defs.join('')}</defs>${body}</svg>`;
      const img = new Image();
      img.onload = () => { if (opt.transparent === false) { const c0 = cv.getContext('2d'); c0.fillStyle = '#fff'; c0.fillRect(0, 0, cv.width, cv.height); } cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); res({ url: cv.toDataURL('image/png'), box: bb }); };
      img.onerror = () => res(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  };
})(window.SD);
