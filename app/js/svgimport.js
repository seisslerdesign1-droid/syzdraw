'use strict';
/* SyzDraw – SVG-Import als echte, bearbeitbare Vektoren (Formen, Pfade, Gruppen, Transformationen, Farben, Konturen) */
(function (SD) {
  const U = SD.U, M = SD.M, IO = SD.IO;
  const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const num = s => { const v = parseFloat(s); return isNaN(v) ? 0 : v; };
  const UN = { px: 25.4 / 96, pt: 25.4 / 72, mm: 1, cm: 10, in: 25.4, pc: 25.4 / 6 };
  const len = (s, ref) => { if (s == null) return null; s = String(s).trim(); if (s.endsWith('%')) return ref ? num(s) / 100 * ref : null; const m = /^([-+\d.eE]+)\s*([a-z]*)$/.exec(s); return m ? num(m[1]) * (m[2] && UN[m[2]] ? UN[m[2]] / UN.px : 1) : null; };

  function parseTransform(t) {
    let m = [1, 0, 0, 1, 0, 0]; if (!t) return m;
    const re = /(\w+)\s*\(([^)]*)\)/g; let r;
    while ((r = re.exec(t))) {
      const a = r[2].split(/[\s,]+/).filter(Boolean).map(Number); let n;
      switch (r[1]) {
        case 'translate': n = [1, 0, 0, 1, a[0] || 0, a[1] || 0]; break;
        case 'scale': n = [a[0], 0, 0, a[1] == null ? a[0] : a[1], 0, 0]; break;
        case 'rotate': { const c = Math.cos(a[0] * Math.PI / 180), s = Math.sin(a[0] * Math.PI / 180); n = [c, s, -s, c, 0, 0]; if (a.length > 2) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]); break; }
        case 'skewX': n = [1, 0, Math.tan(a[0] * Math.PI / 180), 1, 0, 0]; break;
        case 'skewY': n = [1, Math.tan(a[0] * Math.PI / 180), 0, 1, 0, 0]; break;
        case 'matrix': n = a; break; default: continue;
      }
      m = mul(m, n);
    }
    return m;
  }

  /* Pfad-d -> Teilpfade aus absoluten Kubikknoten {x,y,i,o} */
  function arcToCubics(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
    if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
    rx = Math.abs(rx); ry = Math.abs(ry); const ph = phi * Math.PI / 180, c = Math.cos(ph), s = Math.sin(ph);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
    const lam = x1p * x1p / (rx * rx) + y1p * y1p / (ry * ry); if (lam > 1) { const q = Math.sqrt(lam); rx *= q; ry *= q; }
    const sg = fa === fs ? -1 : 1, nu = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p, de = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const co = sg * Math.sqrt(Math.max(0, nu / (de || 1))), cxp = co * rx * y1p / ry, cyp = -co * ry * x1p / rx;
    const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
    const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry); let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
    const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), d = dt / n, k = 4 / 3 * Math.tan(d / 4), out = [];
    for (let i = 0; i < n; i++) {
      const a1 = t1 + i * d, a2 = a1 + d, p = (a, tx) => [rx * Math.cos(a), ry * Math.sin(a)];
      const e1 = [Math.cos(a1), Math.sin(a1)], e2 = [Math.cos(a2), Math.sin(a2)];
      const pts = [[e1[0] - k * e1[1], e1[1] + k * e1[0]], [e2[0] + k * e2[1], e2[1] - k * e2[0]], e2].map(q => { const X = rx * q[0], Y = ry * q[1]; return [c * X - s * Y + cx, s * X + c * Y + cy]; });
      out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1]]);
    }
    return out;
  }
  function parsePath(d) {
    const toks = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
    const subs = []; let cur = null, i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
    const nx = () => parseFloat(toks[i++]);
    const flag = () => { const t = toks[i]; if (t.length > 1 && /^[01]/.test(t)) { toks[i] = t.slice(1); return +t[0]; } i++; return +t; };
    const start = (px, py) => { cur = { nodes: [{ x: px, y: py }], closed: false }; subs.push(cur); };
    const cubic = (c1x, c1y, c2x, c2y, ex, ey) => { const last = cur.nodes[cur.nodes.length - 1]; last.o = [c1x, c1y]; cur.nodes.push({ x: ex, y: ey, i: [c2x, c2y] }); lc = [c2x, c2y]; lq = null; x = ex; y = ey; };
    while (i < toks.length) {
      if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++]; else if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l';
      const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
      if (C === 'Z') { if (cur) { cur.closed = true; x = sx; y = sy; const f = cur.nodes[0], l = cur.nodes[cur.nodes.length - 1]; if (cur.nodes.length > 1 && Math.hypot(f.x - l.x, f.y - l.y) < 1e-6) { if (l.i) f.i = l.i; cur.nodes.pop(); } cur = null; } lc = lq = null; continue; }
      if (C === 'M') { x = ox + nx(); y = oy + nx(); sx = x; sy = y; start(x, y); lc = lq = null; continue; }
      if (!cur) start(x, y);
      if (C === 'L') { x = ox + nx(); y = oy + nx(); cur.nodes.push({ x, y }); lc = lq = null; }
      else if (C === 'H') { x = ox + nx(); cur.nodes.push({ x, y }); lc = lq = null; }
      else if (C === 'V') { y = oy + nx(); cur.nodes.push({ x, y }); lc = lq = null; }
      else if (C === 'C') { const a = ox + nx(), b = oy + nx(), c = ox + nx(), e = oy + nx(), f = ox + nx(), g = oy + nx(); cubic(a, b, c, e, f, g); }
      else if (C === 'S') { const c1 = lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y]; const c = ox + nx(), e = oy + nx(), f = ox + nx(), g = oy + nx(); cubic(c1[0], c1[1], c, e, f, g); }
      else if (C === 'Q' || C === 'T') {
        let qx, qy; if (C === 'Q') { qx = ox + nx(); qy = oy + nx(); } else { qx = lq ? 2 * x - lq[0] : x; qy = lq ? 2 * y - lq[1] : y; }
        const ex = ox + nx(), ey = oy + nx();
        cubic(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey), ex, ey); lq = [qx, qy];
      }
      else if (C === 'A') {
        const rx = nx(), ry = nx(), rot = nx(), fa = flag(), fs = flag(), ex = ox + nx(), ey = oy + nx();
        const segs = arcToCubics(x, y, rx, ry, rot, fa, fs, ex, ey); segs.forEach(s => cubic(...s)); x = ex; y = ey; lc = lq = null;
      } else i++;
    }
    return subs.filter(s => s.nodes.length > 1);
  }
  function ellipseSubs(cx, cy, rx, ry) {
    const k = 0.5522847498, p = [[cx + rx, cy], [cx, cy + ry], [cx - rx, cy], [cx, cy - ry]];
    const nodes = [{ x: cx + rx, y: cy, i: [cx + rx, cy - k * ry], o: [cx + rx, cy + k * ry] }, { x: cx, y: cy + ry, i: [cx + k * rx, cy + ry], o: [cx - k * rx, cy + ry] }, { x: cx - rx, y: cy, i: [cx - rx, cy + k * ry], o: [cx - rx, cy - k * ry] }, { x: cx, y: cy - ry, i: [cx - k * rx, cy - ry], o: [cx + k * rx, cy - ry] }];
    return [{ nodes, closed: true }];
  }
  function shapeSubs(el) {
    const g = n => num(el.getAttribute(n)), tag = el.localName;
    if (tag === 'path') return parsePath(el.getAttribute('d') || '');
    if (tag === 'rect') {
      const x = g('x'), y = g('y'), w = g('width'), h = g('height'); let rx = el.getAttribute('rx') != null ? g('rx') : null, ry = el.getAttribute('ry') != null ? g('ry') : null;
      if (rx == null) rx = ry || 0; if (ry == null) ry = rx; rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (!rx && !ry) return [{ nodes: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], closed: true }];
      return parsePath(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`);
    }
    if (tag === 'circle') return ellipseSubs(g('cx'), g('cy'), g('r'), g('r'));
    if (tag === 'ellipse') return ellipseSubs(g('cx'), g('cy'), g('rx'), g('ry'));
    if (tag === 'line') return [{ nodes: [{ x: g('x1'), y: g('y1') }, { x: g('x2'), y: g('y2') }], closed: false }];
    if (tag === 'polyline' || tag === 'polygon') {
      const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number), nodes = [];
      for (let i = 0; i + 1 < v.length; i += 2) nodes.push({ x: v[i], y: v[i + 1] });
      return nodes.length > 1 ? [{ nodes, closed: tag === 'polygon' }] : [];
    }
    return [];
  }

  let cvs;
  function parseColor(s, mode) {
    if (!s || s === 'none' || s === 'transparent') return null;
    cvs = cvs || document.createElement('canvas').getContext('2d');
    cvs.fillStyle = '#000'; cvs.fillStyle = s; const v = cvs.fillStyle; let r, g, b;
    if (v[0] === '#') { r = parseInt(v.slice(1, 3), 16); g = parseInt(v.slice(3, 5), 16); b = parseInt(v.slice(5, 7), 16); }
    else { const m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(v); if (!m) return null; r = +m[1]; g = +m[2]; b = +m[3]; }
    const c = U.rgb(r, g, b); return mode === 'cmyk' ? U.toMode(c, 'cmyk') : c;
  }

  IO.importSvg = function (text, name) {
    const dom = new DOMParser().parseFromString(text, 'image/svg+xml'), root = dom.documentElement;
    if (!root || root.localName !== 'svg' || dom.querySelector('parsererror')) return false;
    const doc = SD.doc(), page = SD.page(), mode = doc.colorMode === 'RGB' ? 'rgb' : 'cmyk';
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const wpx = len(root.getAttribute('width')), hpx = len(root.getAttribute('height'));
    let vbx = 0, vby = 0, vw = wpx || 100, vh = hpx || 100;
    if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { [vbx, vby, vw, vh] = vb; }
    const W = wpx || vw, H = hpx || (wpx ? wpx * vh / vw : vh);
    let base = mul([W / vw * UN.px, 0, 0, H / vh * UN.px, 0, 0], [1, 0, 0, 1, -vbx, -vby]);
    const defs = {}; dom.querySelectorAll('[id]').forEach(e => { defs[e.getAttribute('id')] = e; });
    const out = []; let skipped = 0;
    const css = el => { const st = {}; (el.getAttribute('style') || '').split(';').forEach(p => { const i = p.indexOf(':'); if (i > 0) st[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }); return st; };
    const walk = (el, m, inh) => {
      const tag = el.localName;
      if (['defs', 'clipPath', 'mask', 'symbol', 'metadata', 'title', 'desc', 'style', 'linearGradient', 'radialGradient', 'pattern', 'filter', 'marker'].includes(tag)) return;
      const st = css(el), get = n => st[n] != null ? st[n] : el.getAttribute(n);
      const cur = Object.assign({}, inh);
      ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'fill-rule'].forEach(n => { const v = get(n); if (v != null && v !== '') cur[n] = v; });
      const op = get('opacity'); cur.opacity = (inh.opacity == null ? 1 : inh.opacity) * (op != null && op !== '' ? num(op) : 1);
      const fo = get('fill-opacity'); if (fo != null && fo !== '') cur.fo = num(fo);
      const so = get('stroke-opacity'); if (so != null && so !== '') cur.so = num(so);
      m = mul(m, parseTransform(el.getAttribute('transform')));
      if (tag === 'svg' || tag === 'g' || tag === 'a' || tag === 'switch') { [...el.children].forEach(c => walk(c, m, cur)); return; }
      if (tag === 'use') {
        const ref = (el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '').replace('#', ''), tgt = defs[ref];
        if (tgt) walk(tgt, mul(m, [1, 0, 0, 1, num(el.getAttribute('x')), num(el.getAttribute('y'))]), cur); return;
      }
      if (tag === 'text' || tag === 'image') { skipped++; return; }
      if (['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'].indexOf(tag) < 0) return;
      let subs = shapeSubs(el); if (!subs.length) return;
      subs = subs.map(s => ({ closed: s.closed, nodes: s.nodes.map(n => { const p = ap(m, n.x, n.y), q = { x: p[0], y: p[1] }; if (n.i) q.i = ap(m, n.i[0], n.i[1]); if (n.o) q.o = ap(m, n.o[0], n.o[1]); return q; }) }));
      let fillS = cur.fill == null ? '#000' : cur.fill, strokeS = cur.stroke == null ? 'none' : cur.stroke;
      const grad = s => { const mm = /url\(#([^)]+)\)/.exec(s || ''); if (!mm) return s; const gdef = defs[mm[1]]; if (!gdef) return 'none'; const stop = gdef.querySelector('stop'); if (!stop) return 'none'; const ss = css(stop); return ss['stop-color'] || stop.getAttribute('stop-color') || '#000'; };
      const fill = parseColor(grad(fillS), mode), stroke = parseColor(grad(strokeS), mode);
      const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * 1;
      const sw = cur['stroke-width'] != null ? len(cur['stroke-width']) : 1;
      const o = M.baseObj('path', { nodes: subs[0].nodes, closed: subs[0].closed, subs: subs.slice(1) });
      o.fill = fill ? { t: 'solid', col: fill } : null;
      o.stroke = stroke ? { col: stroke, w: Math.max(0, (sw || 0) * sc), dash: cur['stroke-dasharray'] && cur['stroke-dasharray'] !== 'none' ? 'dash' : 'solid', cap: cur['stroke-linecap'] || 'butt', join: cur['stroke-linejoin'] === 'bevel' ? 'bevel' : cur['stroke-linejoin'] === 'round' ? 'round' : 'miter' } : null;
      o.opacity = Math.max(0, Math.min(1, cur.opacity * (fill ? (cur.fo == null ? 1 : cur.fo) : (cur.so == null ? 1 : cur.so))));
      o.rule = cur['fill-rule'] === 'evenodd' ? 'evenodd' : 'nonzero';
      M.normalizePath(o, true); out.push(o);
    };
    walk(root, base, {});
    if (!out.length) return false;
    // zentrieren / ggf. verkleinern
    const bb = M.unionBox(out), w = bb[2] - bb[0], h = bb[3] - bb[1];
    const k = Math.min(1, page.w * 0.95 / (w || 1), page.h * 0.95 / (h || 1));
    const bx = (bb[0] + bb[2]) / 2, by = (bb[1] + bb[3]) / 2;
    out.forEach(o => { if (k !== 1) M.scaleWorld(o, bx, by, k, k); M.translate(o, page.w / 2 - bx, page.h / 2 - by); });
    out.forEach(o => SD.addObj(o, false));
    SD.setSel(out.map(o => o.id));
    if (out.length > 1) SD.group();
    SD.commit('SVG importieren'); SD.setTool('select');
    SD.toast(`SVG importiert (${out.length} Objekte)` + (skipped ? `, ${skipped} Text-/Bildelemente übersprungen` : ''));
    return true;
  };
  const orig = IO.importFile;
  IO.importFile = function (file) {
    if (!/\.svg$/i.test(file.name) && file.type !== 'image/svg+xml') return orig(file);
    return file.text().then(t => { let ok = false; try { ok = IO.importSvg(t, file.name); } catch (e) { console.error(e); } if (!ok) return orig(file); });
  };
})(window.SD);
