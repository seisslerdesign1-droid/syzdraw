'use strict';
/* SyzDraw – Darstellung: SVG-Ausgabe der Objekte, Overlay, Lineale, Raster */
(function (SD) {
  const U = SD.U, M = SD.M;
  const NS = 'http://www.w3.org/2000/svg';
  const R = SD.R = {};

  /* ---------- Einheiten ---------- */
  R.UNITS = { mm: { f: 1, l: 'mm', d: 2, n: 'Millimeter' }, cm: { f: 0.1, l: 'cm', d: 3, n: 'Zentimeter' }, in: { f: 1 / 25.4, l: 'in', d: 3, n: 'Zoll' }, px: { f: 96 / 25.4, l: 'px', d: 1, n: 'Pixel' }, pt: { f: 72 / 25.4, l: 'pt', d: 2, n: 'Punkt' } };
  R.unit = () => (SD.cur() ? SD.cur().units : 'mm') || 'mm';
  R.toU = mm => mm * R.UNITS[R.unit()].f;
  R.fromU = v => v / R.UNITS[R.unit()].f;
  R.fmt = (mm, withUnit = true) => {
    const u = R.UNITS[R.unit()];
    const s = (mm * u.f).toFixed(u.d).replace('.', ',');
    return withUnit ? s + ' ' + u.l : s;
  };

  /* ---------- Textmessung ---------- */
  let mctx = null;
  R.fontStr = (o, sizePx) => `${o.italic ? 'italic ' : ''}${o.bold ? 'bold ' : ''}${sizePx}px ${o.font || 'Arial'}`;
  R.measure = function (o, text) {
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    mctx.font = R.fontStr(o, 100);
    return mctx.measureText(text).width / 100 * o.size * U.PT_MM;
  };
  R.wrap = function (o, text, maxW) {
    const out = [];
    for (const para of String(text).split('\n')) {
      if (maxW == null) { out.push(para); continue; }
      const words = para.split(' ');
      let line = '';
      for (const w of words) {
        const t = line ? line + ' ' + w : w;
        if (R.measure(o, t) <= maxW || !line) line = t; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  };
  R.textLayout = function (o) {
    const size = o.size * U.PT_MM, lh = size * (o.lh || 1.2);
    const lines = R.wrap(o, o.text || '', o.mode === 'paragraph' ? o.w : null);
    return { lines, size, lh, h: lines.length * lh, w: Math.max(...lines.map(l => R.measure(o, l)), 0.5) };
  };
  R.syncText = function (o) {
    const L = R.textLayout(o);
    if (o.mode === 'artistic') { o.w = Math.max(L.w, 1); o.h = Math.max(L.h, 1); }
    else o.h = Math.max(o.h, L.h);
  };

  /* Enge Umrandung (Schriftzug statt Zeilenkasten) in Weltkoordinaten */
  R.inkLocal = function (o) {
    if (o.type !== 'text' || !o.text) return null;
    if (!mctx) mctx = document.createElement('canvas').getContext('2d');
    const L = R.textLayout(o); mctx.font = R.fontStr(o, 100);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const k = L.size / 100;
    L.lines.forEach((ln, i) => {
      if (!ln) return; const m = mctx.measureText(ln), w = m.width * k, base = i * L.lh + L.size * 0.82;
      const sx = o.align === 'center' ? o.w / 2 - w / 2 : o.align === 'right' ? o.w - w : 0;
      x0 = Math.min(x0, sx - m.actualBoundingBoxLeft * k); x1 = Math.max(x1, sx + m.actualBoundingBoxRight * k);
      y0 = Math.min(y0, base - m.actualBoundingBoxAscent * k); y1 = Math.max(y1, base + m.actualBoundingBoxDescent * k);
    });
    return x0 > x1 ? null : [x0, y0, x1, y1];
  };
  /* Trifft der Punkt (Weltkoordinaten) den Schriftzug (fill) bzw. seine Kontur (Abstand w)? Gibt 0 = nichts, 1 = Schrift, 2 = nur Kontur */
  R.textHit = function (o, p) {
    if (!o.text) return 0;
    const l = M.toLocal(o, p[0], p[1]), s = 20, cv = R.textHit._cv || (R.textHit._cv = document.createElement('canvas'));
    cv.width = cv.height = 5; const c = cv.getContext('2d', { willReadFrequently: true }), L = R.textLayout(o);
    const draw = (stroke) => {
      c.clearRect(0, 0, 5, 5); c.setTransform(s, 0, 0, s, 2.5 - l[0] * s, 2.5 - l[1] * s);
      c.font = R.fontStr(o, L.size); c.textAlign = o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left'; c.textBaseline = 'alphabetic';
      const x = o.align === 'center' ? o.w / 2 : o.align === 'right' ? o.w : 0;
      if (stroke) { c.lineJoin = 'round'; c.lineWidth = 2 * stroke; c.strokeStyle = '#000'; }
      c.fillStyle = '#000';
      L.lines.forEach((ln, i) => { if (stroke) c.strokeText(ln, x, i * L.lh + L.size * 0.82); c.fillText(ln, x, i * L.lh + L.size * 0.82); });
      return c.getImageData(2, 2, 1, 1).data[3] > 60;
    };
    if (draw(0)) return 1;
    return o.contour && o.contour.w > 0 && draw(o.contour.w / Math.max(0.0001, Math.min(o.fx || 1, o.fy || 1))) ? 2 : 0;
  };
  R.inkAabb = function (o) {
    const q = R.inkLocal(o); if (!q) return M.aabb(o);
    const c = [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]]].map(p => M.toWorld(o, p[0], p[1]));
    return [Math.min(...c.map(p => p[0])), Math.min(...c.map(p => p[1])), Math.max(...c.map(p => p[0])), Math.max(...c.map(p => p[1]))];
  };

  /* ---------- Füllung / Kontur ---------- */
  function gradCoords(f) {
    const g = f.g;
    if (g) return g;
    const a = U.rad(f.angle || 0), dx = Math.cos(a) / 2, dy = Math.sin(a) / 2;
    return [0.5 - dx, 0.5 - dy, 0.5 + dx, 0.5 + dy];
  }
  function dashArr(s, w) {
    const u = Math.max(w, 0.3);
    switch (s) {
      case 'dash': return `${u * 4} ${u * 3}`;
      case 'dot': return `0.01 ${u * 2}`;
      case 'dashdot': return `${u * 4} ${u * 2} 0.01 ${u * 2}`;
    }
    return '';
  }
  R.fillAttr = function (o, defs) {
    const f = o.fill;
    if (!f) return 'none';
    if (f.t === 'solid') return U.css(f.col);
    const id = 'fg_' + o.id;
    const c = gradCoords(f);
    const midStop = f.mid != null && Math.abs(f.mid - 0.5) > 0.001 ? (() => { const a = U.toRgb(f.col), b = U.toRgb(f.c2); return `<stop offset="${U.clamp(f.mid, 0.01, 0.99)}" stop-color="rgb(${a.map((v, i) => Math.round((v + b[i]) / 2)).join(',')})"/>`; })() : '';
    if (f.t === 'linear') defs.push(`<linearGradient id="${id}" x1="${c[0]}" y1="${c[1]}" x2="${c[2]}" y2="${c[3]}"><stop offset="0" stop-color="${U.css(f.col)}"/>${midStop}<stop offset="1" stop-color="${U.css(f.c2)}"/></linearGradient>`);
    else defs.push(`<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${U.css(f.col)}"/><stop offset="1" stop-color="${U.css(f.c2)}"/></radialGradient>`);
    return `url(#${id})`;
  };
  R.strokeAttr = function (o) {
    const s = o.stroke;
    if (!s || !s.col || !(s.w > 0)) return 'stroke="none"';
    let a = `stroke="${U.css(s.col)}" stroke-width="${U.f(s.w)}" stroke-linecap="${s.dash === 'dot' ? 'round' : s.cap || 'butt'}" stroke-linejoin="${s.join || 'miter'}"${s.join !== 'round' && s.join !== 'bevel' && s.miterAngle > 0 ? ` stroke-miterlimit="${U.f(Math.min(100, Math.max(1, 1 / Math.sin(Math.min(179, s.miterAngle) * Math.PI / 360))))}"` : ''}`;
    const d = s.dashes && s.dashes.length ? s.dashes.map(v => U.f(Math.max(v * s.w, 0.01))).join(' ') : dashArr(s.dash, s.w);
    if (d) a += ` stroke-dasharray="${d}"`;
    return a;
  };
  R.arrowMarkers = function (o, defs) { return ''; };

  /* ---------- Objekt-Markup ---------- */
  function geomMarkup(o, defs, ctx) {
    const fill = R.fillAttr(o, defs), st = R.strokeAttr(o);
    switch (o.type) {
      case 'shape':
      case 'path': {
        const d = M.localD(o);
        const fr = o.type === 'path' && !o.closed && !(o.subs && o.subs.length) ? 'none' : fill;
        return `<path d="${d}" fill="${fr}" fill-rule="${o.rule || 'evenodd'}" ${st}/>`;
      }
      case 'text': {
        if (o._edit) return '';
        const L = R.textLayout(o), x = o.align === 'center' ? o.w / 2 : o.align === 'right' ? o.w : 0;
        const anchor = o.align === 'center' ? 'middle' : o.align === 'right' ? 'end' : 'start';
        const tsp = L.lines.map((ln, i) => `<tspan x="${U.f(x)}" y="${U.f(i * L.lh + L.size * 0.82)}">${U.esc(ln) || '&#8203;'}</tspan>`).join('');
        return `<text font-family="${U.esc(o.font || 'Arial')}" font-size="${U.f(L.size)}" font-weight="${o.bold ? 700 : 400}" font-style="${o.italic ? 'italic' : 'normal'}"${o.underline ? ' text-decoration="underline"' : ''} text-anchor="${anchor}" fill="${fill}" ${st} xml:space="preserve">${tsp}</text>` +
          (o.mode === 'paragraph' && ctx && ctx.frames ? `<rect width="${U.f(o.w)}" height="${U.f(o.h)}" fill="none" stroke="#7aa7ff" stroke-width="0.2" stroke-dasharray="1 1"/>` : '');
      }
      case 'image': {
        const src = ctx.hit ? R.imgSrc(ctx.doc.assets[o.asset] || '') : (ctx.doc.assets[o.asset] || '');
        return `<image href="${src}" width="${U.f(o.w)}" height="${U.f(o.h)}" preserveAspectRatio="none"/>`;
      }
      case 'table': {
        let s = '', y = 0;
        const bs = R.strokeAttr(o);
        for (let r = 0; r < o.rowH.length; r++) {
          let x = 0;
          for (let c = 0; c < o.colW.length; c++) {
            s += `<rect x="${U.f(x)}" y="${U.f(y)}" width="${U.f(o.colW[c])}" height="${U.f(o.rowH[r])}" fill="${fill}" ${bs}/>`;
            const t = (o.cells[r] && o.cells[r][c]) || '';
            if (t) {
              const fo = { font: o.font, size: o.size, bold: o.bold, italic: o.italic };
              const lines = R.wrap(fo, t, Math.max(o.colW[c] - 2, 1)), size = o.size * U.PT_MM;
              s += lines.map((ln, i) => `<text x="${U.f(x + 1)}" y="${U.f(y + 1 + i * size * 1.2 + size * 0.85)}" font-family="${U.esc(o.font || 'Arial')}" font-size="${U.f(size)}" font-weight="${o.bold ? 700 : 400}" font-style="${o.italic ? 'italic' : 'normal'}" fill="${U.css(o.textCol || U.BLACK)}" xml:space="preserve">${U.esc(ln)}</text>`).join('');
            }
            x += o.colW[c];
          }
          y += o.rowH[r];
        }
        return s;
      }
    }
    return '';
  }

  /* Bemaßungen */
  R.dimLabel = o => {
    const [a, b] = o.pts;
    if (o.kind === 'angle') { return U.round(R.dimAngle(o), 1).toString().replace('.', ',') + '°'; }
    if (o.kind === 'callout') return o.text || '';
    let len;
    if (o.kind === 'hv') len = o.orient === 'v' ? Math.abs(b[1] - a[1]) : Math.abs(b[0] - a[0]);
    else len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return R.fmt(len);
  };
  R.dimAngle = o => {
    const [v, p1, p2] = o.pts;
    let a = Math.atan2(p2[1] - v[1], p2[0] - v[0]) - Math.atan2(p1[1] - v[1], p1[0] - v[0]);
    a = Math.abs(U.deg(a)) % 360; if (a > 180) a = 360 - a; return a;
  };
  function arrowHead(tip, dirx, diry, size) {
    const l = Math.hypot(dirx, diry) || 1, ux = dirx / l, uy = diry / l;
    const bx = tip[0] - ux * size, by = tip[1] - uy * size, nx = -uy * size * 0.3, ny = ux * size * 0.3;
    return `M${U.f(tip[0])} ${U.f(tip[1])} L${U.f(bx + nx)} ${U.f(by + ny)} L${U.f(bx - nx)} ${U.f(by - ny)}Z`;
  }
  function dimMarkup(o) {
    const col = U.css(o.stroke.col || U.BLACK), sw = o.stroke.w || 0.2, ts = (o.size || 10) * U.PT_MM, as = o.arrow || 2.2;
    const lineAttr = `stroke="${col}" stroke-width="${sw}" fill="none"`;
    const txt = (x, y, ang, label, anchor) => `<text transform="translate(${U.f(x)} ${U.f(y)}) rotate(${U.f(ang)})" font-family="Arial" font-size="${U.f(ts)}" fill="${col}" text-anchor="${anchor || 'middle'}">${U.esc(label)}</text>`;
    let s = '';
    if (o.kind === 'par' || o.kind === 'hv') {
      const [A, B, P] = o.pts;
      let A2, B2, ang;
      if (o.kind === 'hv') {
        if (o.orient === 'v') { A2 = [P[0], A[1]]; B2 = [P[0], B[1]]; ang = 90; } else { A2 = [A[0], P[1]]; B2 = [B[0], P[1]]; ang = 0; }
      } else {
        const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
        const d = (P[0] - A[0]) * nx + (P[1] - A[1]) * ny;
        A2 = [A[0] + nx * d, A[1] + ny * d]; B2 = [B[0] + nx * d, B[1] + ny * d]; ang = U.deg(Math.atan2(dy, dx));
      }
      const ext = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; const ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l; return `M${U.f(p[0] + ux * 1)} ${U.f(p[1] + uy * 1)} L${U.f(q[0] + ux * 1.5)} ${U.f(q[1] + uy * 1.5)}`; };
      s += `<path d="${ext(A, A2)} ${ext(B, B2)} M${U.f(A2[0])} ${U.f(A2[1])} L${U.f(B2[0])} ${U.f(B2[1])}" ${lineAttr}/>`;
      const d1 = [B2[0] - A2[0], B2[1] - A2[1]];
      s += `<path d="${arrowHead(A2, -d1[0], -d1[1], as)} ${arrowHead(B2, d1[0], d1[1], as)}" fill="${col}"/>`;
      let a2 = ang; if (a2 > 90) a2 -= 180; if (a2 < -90) a2 += 180;
      const mx = (A2[0] + B2[0]) / 2, my = (A2[1] + B2[1]) / 2, r = U.rad(a2);
      s += txt(mx + Math.sin(r) * 1, my - Math.cos(r) * 1, a2, R.dimLabel(o));
    } else if (o.kind === 'angle') {
      const [V, P1, P2, P3] = o.pts, r = Math.max(Math.hypot(P3[0] - V[0], P3[1] - V[1]), 3);
      const a1 = Math.atan2(P1[1] - V[1], P1[0] - V[0]), a2 = Math.atan2(P2[1] - V[1], P2[0] - V[0]);
      let da = a2 - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      const S = [V[0] + Math.cos(a1) * r, V[1] + Math.sin(a1) * r], E = [V[0] + Math.cos(a2) * r, V[1] + Math.sin(a2) * r];
      s += `<path d="M${U.f(V[0])} ${U.f(V[1])} L${U.f(P1[0])} ${U.f(P1[1])} M${U.f(V[0])} ${U.f(V[1])} L${U.f(P2[0])} ${U.f(P2[1])} M${U.f(S[0])} ${U.f(S[1])} A${U.f(r)} ${U.f(r)} 0 0 ${da > 0 ? 1 : 0} ${U.f(E[0])} ${U.f(E[1])}" ${lineAttr}/>`;
      const tdx = -Math.sin(a1) * (da > 0 ? 1 : -1), tdy = Math.cos(a1) * (da > 0 ? 1 : -1);
      s += `<path d="${arrowHead(S, -tdx, -tdy, as)} ${arrowHead(E, Math.sin(a2) * (da > 0 ? -1 : 1) * -1, Math.cos(a2) * (da > 0 ? 1 : -1), as)}" fill="${col}"/>`;
      const am = a1 + da / 2;
      s += txt(V[0] + Math.cos(am) * (r + 2.5), V[1] + Math.sin(am) * (r + 2.5), 0, R.dimLabel(o));
    } else if (o.kind === 'callout') {
      const [P0, P1, P2] = o.pts;
      s += `<path d="M${U.f(P0[0])} ${U.f(P0[1])} L${U.f(P1[0])} ${U.f(P1[1])} L${U.f(P2[0])} ${U.f(P2[1])}" ${lineAttr}/>`;
      s += `<path d="${arrowHead(P0, P0[0] - P1[0], P0[1] - P1[1], as)}" fill="${col}"/>`;
      const anchor = P2[0] >= P1[0] ? 'start' : 'end';
      s += txt(P2[0] + (anchor === 'start' ? 1 : -1), P2[1] + ts * 0.35, 0, o.text || 'Text', anchor);
    }
    return s;
  }

  R.objMarkup = function (o, ctx) {
    if (o.hidden) return '';
    const defs = ctx.defs;
    if (o.type === 'group') {
      let inner;
      if (o.pc && o.children.length > 1) {   // In Form eingefügt: Inhalt wird an der Form beschnitten
        const c0 = o.children[0], cid = 'pc_' + o.id;
        defs.push(`<clipPath id="${cid}" clipPathUnits="userSpaceOnUse"><path transform="${M.xf(c0)}" d="${M.localD(c0)}" clip-rule="evenodd"/></clipPath>`);
        inner = R.objMarkup(c0, ctx) + `<g clip-path="url(#${cid})">` + o.children.slice(1).map(c => R.objMarkup(c, ctx)).join('') + '</g>';
      } else inner = o.children.map(c => R.objMarkup(c, ctx)).join('');
      const op = o.opacity < 1 ? ` opacity="${o.opacity}"` : '';
      return `<g data-id="${o.id}"${op}${o.locked ? ' data-lk="1"' : ''}>${inner}</g>`;
    }
    let geom;
    if (o.type === 'dim') geom = dimMarkup(o);
    else geom = geomMarkup(o, defs, ctx);
    let attrs = '';
    if (o.opacity < 1) attrs += ` opacity="${o.opacity}"`;
    if (o.trans && o.trans.t === 'linear') {
      const a = o.trans, id = 'mk_' + o.id, ang = U.rad(a.angle || 0), dx = Math.cos(ang) / 2, dy = Math.sin(ang) / 2;
      const g1 = Math.round(255 * (1 - a.a1 / 100)), g2 = Math.round(255 * (1 - a.a2 / 100));
      const c = a.g || [0.5 - dx, 0.5 - dy, 0.5 + dx, 0.5 + dy];
      defs.push(`<linearGradient id="mg_${o.id}" gradientUnits="userSpaceOnUse" x1="${c[0]}" y1="${c[1]}" x2="${c[2]}" y2="${c[3]}"><stop offset="0" stop-color="rgb(${g1},${g1},${g1})"/>${a.mid != null && Math.abs(a.mid - 0.5) > 0.001 ? `<stop offset="${U.clamp(a.mid, 0.01, 0.99)}" stop-color="rgb(${Math.round((g1 + g2) / 2)},${Math.round((g1 + g2) / 2)},${Math.round((g1 + g2) / 2)})"/>` : ''}<stop offset="1" stop-color="rgb(${g2},${g2},${g2})"/></linearGradient><mask id="${id}" maskUnits="objectBoundingBox" maskContentUnits="objectBoundingBox" x="-2" y="-2" width="5" height="5"><rect x="-2" y="-2" width="5" height="5" fill="url(#mg_${o.id})"/></mask>`);
      attrs += ` mask="url(#${id})"`;
    }
    const inner = o.type === 'dim' ? geom : `<g transform="${M.xf(o)}"${attrs}>${geom}</g>`;
    let outer = '';
    if (o.type === 'dim' && attrs) outer = attrs;
    // Treffer-Fläche für dünne Konturen
    let hit = '';
    if ((o.type === 'shape' || o.type === 'path') && ctx.hit) {
      hit = `<g transform="${M.xf(o)}"><path d="${M.localD(o)}" fill="none" stroke="#000" stroke-opacity="0" stroke-width="${U.f(Math.max((o.stroke && o.stroke.w) || 0, 3 / ctx.z))}" pointer-events="stroke"/></g>`;
    } else if (o.type === 'dim' && ctx.hit) {
      hit = `<rect x="${U.f(o.cx - o.w / 2 - 1)}" y="${U.f(o.cy - o.h / 2 - 1)}" width="${U.f(o.w + 2)}" height="${U.f(o.h + 2)}" fill="#000" fill-opacity="0"/>`;
    }
    let fattr = '', pre = '', idAttr = '';
    if (o.contour && o.contour.w > 0 && o.type !== 'dim') {
      const c = o.contour, n = Math.max(1, c.steps | 0), A = U.toRgb(c.col || U.BLACK), B = U.toRgb(c.col2 || c.col || U.BLACK);
      for (let i = n; i >= 1; i--) {
        const t = n > 1 ? (i - 1) / (n - 1) : 1, rgb = A.map((v, k) => Math.round(B[k] + (v - B[k]) * t));
        const cl = Object.assign({}, o, { fill: { t: 'solid', col: { m: 'rgb', v: rgb } }, shadow: null, trans: null, opacity: 1, clip: null, contour: null,
          stroke: { col: { m: 'rgb', v: rgb }, w: 2 * c.w * i / n / Math.max(0.0001, Math.min(o.fx || 1, o.fy || 1)), dash: 'solid', cap: c.join === 'miter' ? 'butt' : 'round', join: c.join === 'miter' ? 'miter' : 'round' } });
        pre += `<g class="ctr" transform="${M.xf(o)}"${o.opacity < 1 ? ` opacity="${o.opacity}"` : ''}>${geomMarkup(cl, defs, ctx)}</g>`;
      }
    }
    if (o.shadow && o.shadow.on !== false && o.shadow.edge && o.type !== 'dim') {
      const sh = o.shadow, b = R.inkAabb(o), w = Math.max(b[2] - b[0], 0.01), hh = Math.max(b[3] - b[1], 0.01), vx = sh.vx || 0, vy = sh.vy || 0;
      let m;
      if (sh.edge === 'r') m = [-vx / w, -vy / w, 0, 1, b[2] * (1 + vx / w), vy * b[2] / w];
      else if (sh.edge === 'l') m = [vx / w, vy / w, 0, 1, b[0] - vx * b[0] / w, -vy * b[0] / w];
      else if (sh.edge === 't') m = [1, 0, vx / hh, vy / hh, -vx * b[1] / hh, b[1] - vy * b[1] / hh];
      else m = [1, 0, -vx / hh, -vy / hh, vx * b[3] / hh, b[3] * (1 + vy / hh)];
      const rgb = U.toRgb(sh.col || U.BLACK);
      defs.push(`<filter id="sf_${o.id}" x="-60%" y="-60%" width="220%" height="220%"><feFlood flood-color="rgb(${rgb.join(',')})" flood-opacity="${sh.op == null ? 0.6 : sh.op}"/><feComposite in2="SourceAlpha" operator="in"/>${sh.blur > 0 ? `<feGaussianBlur stdDeviation="${U.f(sh.blur / 2)}"/>` : ''}</filter>`);
      pre += `<use href="#in_${o.id}" transform="matrix(${m.map(U.f).join(' ')})" filter="url(#sf_${o.id})"/>`;
      idAttr = ` id="in_${o.id}"`;
    } else if (o.shadow && o.shadow.on !== false) {
      const sh = o.shadow, b = M.aabb(o), pad = Math.abs(sh.dx) + Math.abs(sh.dy) + sh.blur * 3 + 5;
      const rgb = U.toRgb(sh.col || U.BLACK);
      defs.push(`<filter id="sh_${o.id}" filterUnits="userSpaceOnUse" x="${U.f(b[0] - pad)}" y="${U.f(b[1] - pad)}" width="${U.f(b[2] - b[0] + 2 * pad)}" height="${U.f(b[3] - b[1] + 2 * pad)}"><feDropShadow dx="${sh.dx}" dy="${sh.dy}" stdDeviation="${U.f(sh.blur / 2)}" flood-color="rgb(${rgb.join(',')})" flood-opacity="${sh.op == null ? 0.6 : sh.op}"/></filter>`);
      fattr += ` filter="url(#sh_${o.id})"`;
    }
    if (o.clip) {
      defs.push(`<clipPath id="cp_${o.id}" clipPathUnits="userSpaceOnUse"><rect x="${U.f(o.clip[0])}" y="${U.f(o.clip[1])}" width="${U.f(o.clip[2])}" height="${U.f(o.clip[3])}"/></clipPath>`);
      fattr += ` clip-path="url(#cp_${o.id})"`;
    }
    return `<g data-id="${o.id}"${fattr}${outer}${o.locked ? ' data-lk="1"' : ''}>${pre}${idAttr ? `<g${idAttr}>${inner}</g>` : inner}${hit}</g>`;
  };

  R.pageMarkup = function (doc, page, opts) {
    opts = opts || {};
    const defs = [], ctx = { defs, doc, hit: !!opts.hit, z: opts.z || 3.78, frames: opts.frames };
    let body = '';
    for (const l of page.layers) {
      if (!l.visible) continue;
      if (opts.print && !l.printable) continue;
      body += `<g data-layer="${l.id}"${l.locked ? ' class="locked"' : ''}>` + l.objs.map(o => R.objMarkup(o, ctx)).join('') + '</g>';
    }
    if (opts.temp) body += `<g class="temp">` + opts.temp.map(o => R.objMarkup(o, ctx)).join('') + '</g>';
    return { defs: defs.join(''), body };
  };

  /* Standalone-SVG für Export */
  R.svgDoc = function (doc, page, opts) {
    opts = opts || {};
    const m = R.pageMarkup(doc, page, { print: true });
    const bg = opts.bg === false ? '' : `<rect width="${page.w}" height="${page.h}" fill="${page.bg ? U.css(page.bg) : '#fff'}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${page.w}mm" height="${page.h}mm" viewBox="0 0 ${page.w} ${page.h}"><defs>${m.defs}</defs>${bg}${m.body}</svg>`;
  };

  /* ---------- Bildschirm-Aufbau ---------- */
  let svg, gWorld, gPage, gGrid, gContent, gGuides, gOverlay, defsEl;
  R.init = function () {
    svg = R.svg = document.getElementById('svg');
    svg.innerHTML = `<defs id="defs"></defs><g id="world"><rect id="pageShadow"/><rect id="pageRect"/><g id="grid"></g><g id="content"></g><g id="guides"></g></g><g id="overlay"></g>`;
    defsEl = svg.querySelector('#defs'); gWorld = svg.querySelector('#world'); gGrid = svg.querySelector('#grid');
    gContent = svg.querySelector('#content'); gGuides = svg.querySelector('#guides'); gOverlay = svg.querySelector('#overlay');
    R.rulerH = document.getElementById('rulerH'); R.rulerV = document.getElementById('rulerV');
  };
  R.size = () => { const r = svg.getBoundingClientRect(); return [r.width, r.height]; };
  R.s2m = (sx, sy) => { const v = SD.cur().view; return [(sx - v.ox) / v.z, (sy - v.oy) / v.z]; };
  R.m2s = (x, y) => { const v = SD.cur().view; return [x * v.z + v.ox, y * v.z + v.oy]; };
  R.evtPt = e => { const r = svg.getBoundingClientRect(); return R.s2m(e.clientX - r.left, e.clientY - r.top); };
  R.evtScr = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

  /* Auf dem Bildschirm: Bilder als kurze Blob-Adressen statt riesiger Data-URLs (sonst wird bei jedem Neuzeichnen Megabyte-Text verarbeitet) */
  const blobCache = new Map();
  R.imgSrc = function (src) {
    if (!src || src.slice(0, 5) !== 'data:') return src;
    let u = blobCache.get(src); if (u) return u;
    try {
      const i = src.indexOf(','), mime = src.slice(5, src.indexOf(';')), bin = atob(src.slice(i + 1)), a = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
      u = URL.createObjectURL(new Blob([a], { type: mime || 'image/png' })); blobCache.set(src, u); return u;
    } catch (e) { return src; }
  };
  /* Schnelles Neuzeichnen während des Ziehens: nur die bewegten Objekte ersetzen, Rest der Seite bleibt stehen */
  R.renderFast = function (ids, tf) {
    const D = SD.cur(); if (!D || !ids || !ids.length || !gContent.firstChild) return false;
    if (tf) {   /* Verschieben/Drehen: vorhandene Knoten nur transformieren – kein neues Markup */
      const els = [];
      for (const id of ids) { const el = gContent.querySelector('g[data-id="' + id + '"]'); if (!el) return false; els.push(el); }
      for (const el of els) { if (el._tf0 === undefined) el._tf0 = el.getAttribute('transform') || ''; el.setAttribute('transform', tf + (el._tf0 ? ' ' + el._tf0 : '')); }
      R._lastBody = null; R._lastDefs = null;
      R.renderOverlay(); R.renderRulers();
      return true;
    }
    const doc = D.doc, page = doc.pages[doc.cur], v = D.view, ctx = { defs: [], doc, hit: true, z: v.z, frames: true }, reps = [];
    for (const id of ids) {
      const f = M.findObj(page, id); if (!f || f.o.hidden) return false;
      const el = gContent.querySelector('g[data-id="' + id + '"]'); if (!el) return false;
      if (el.parentElement && el.parentElement.closest('g[data-id]')) return false;   /* Objekt in Gruppe/PowerClip: komplett neu */
      reps.push([el, R.objMarkup(f.o, ctx)]);
    }
    const defs = ctx.defs.join('');
    if (defs) {
      defs.replace(/ id="([^"]+)"/g, (m, i) => { const old = defsEl.querySelector('[id="' + i + '"]'); if (old) old.remove(); return m; });
      defsEl.insertAdjacentHTML('beforeend', defs);
    }
    for (const [el, mk] of reps) el.outerHTML = mk;
    R._lastBody = null; R._lastDefs = null;   /* nächster vollständiger Aufbau erzwingt frisches Zeichnen */
    R.renderOverlay(); R.renderRulers();
    if (SD.afterRender) SD.afterRender();
    return true;
  };
  R.render = function (opts) {
    const D = SD.cur(); if (!D) return;
    const doc = D.doc, page = doc.pages[doc.cur], v = D.view;
    gWorld.setAttribute('transform', `translate(${v.ox} ${v.oy}) scale(${v.z})`);
    const ps = svg.querySelector('#pageShadow'), pr = svg.querySelector('#pageRect'), sh = 2 / v.z * 1.6;
    ps.setAttribute('x', sh); ps.setAttribute('y', sh); ps.setAttribute('width', page.w); ps.setAttribute('height', page.h); ps.setAttribute('fill', '#b9bcc2');
    pr.setAttribute('width', page.w); pr.setAttribute('height', page.h); pr.setAttribute('fill', page.bg ? U.css(page.bg) : '#fff'); pr.setAttribute('stroke', '#c9ccd2'); pr.setAttribute('stroke-width', 1 / v.z);
    const tmp = SD.tempObjs ? SD.tempObjs() : null;
    const m = R.pageMarkup(doc, page, { hit: true, z: v.z, temp: tmp, frames: true });
    if (m.defs !== R._lastDefs) { defsEl.innerHTML = m.defs; R._lastDefs = m.defs; }
    if (m.body !== R._lastBody) { gContent.innerHTML = m.body; R._lastBody = m.body; }   /* unverändert = kein DOM-Neuaufbau (Auswahl, Verschieben der Ansicht) */
    R.renderGrid(D, page);
    if (R.renderGuides) R.renderGuides(D, page);
    svg.setAttribute('class', 'vm-' + (SD.S.viewMode || 'enhanced'));
    R.renderOverlay();
    R.renderRulers();
    if (SD.afterRender) SD.afterRender();
  };
  R.renderGrid = function (D, page) {
    const v = D.view;
    if (!SD.S.grid.on) { gGrid.innerHTML = ''; return; }
    let s = SD.S.grid.size; while (s * v.z < 8) s *= 2;
    let d = '';
    for (let x = 0; x <= page.w + 0.001; x += s) d += `M${U.f(x)} 0V${page.h}`;
    for (let y = 0; y <= page.h + 0.001; y += s) d += `M0 ${U.f(y)}H${page.w}`;
    gGrid.innerHTML = `<path d="${d}" stroke="#9fb4d6" stroke-width="${0.6 / v.z}" fill="none" opacity="0.6"/>`;
  };

  /* ---------- Overlay (Auswahl, Griffe, Hilfsgrafik) ---------- */
  const HS = 8;
  R.handlePoints = function (sel) {
    // gibt {pts:{nw:[x,y]...}, rotated, center}
    if (!sel.length) return null;
    let corners;
    if (sel.length === 1 && sel[0].type !== 'group' && sel[0].type !== 'dim') {
      const o = sel[0], c = M.corners(o);
      corners = [c[0], c[1], c[2], c[3]];
      if ((o.fx || 1) < 0) { corners = [c[1], c[0], c[3], c[2]]; }
      if ((o.fy || 1) < 0) { corners = [corners[3], corners[2], corners[1], corners[0]]; }
      // lokale Reihenfolge nw,ne,se,sw (ohne Flip-Verdrehung)
      const il = R.inkLocal(o) || [0, 0, o.w, o.h];
      const q = [[il[0], il[1]], [il[2], il[1]], [il[2], il[3]], [il[0], il[3]]].map(p => M.toWorld(o, (o.fx || 1) < 0 ? o.w - p[0] : p[0], (o.fy || 1) < 0 ? o.h - p[1] : p[1]));
      corners = q;
    } else {
      const b = M.unionBox(sel);
      corners = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
    }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const [nw, ne, se, sw] = corners;
    return { nw, ne, se, sw, n: mid(nw, ne), e: mid(ne, se), s: mid(se, sw), w: mid(sw, nw), c: mid(nw, se) };
  };
  /* Größenänderungs-Cursor passend zur Richtung des Griffs (auch bei gedrehten Objekten) */
  R.handleCursor = function (hp, k) {
    const base = { e: 0, w: 0, se: 45, nw: 45, s: 90, n: 90, sw: 135, ne: 135 }[k];
    if (base == null) return 'default';
    const a = R.m2s(hp.nw[0], hp.nw[1]), b = R.m2s(hp.ne[0], hp.ne[1]);
    const rot = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    const ang = (((base + rot) % 180) + 180) % 180, i = Math.round(ang / 45) % 4;
    return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][i];
  };
  R.renderOverlay = function () {
    const D = SD.cur(); if (!D) return;
    let s = '';
    const sel = SD.selObjs();
    const tool = SD.S.tool;
    if (sel.length) {
      const hp = R.handlePoints(sel);
      const P = k => R.m2s(hp[k][0], hp[k][1]);
      const poly = ['nw', 'ne', 'se', 'sw'].map(k => P(k).join(',')).join(' ');
      if (tool === 'select' || tool === 'freetransform') {
        const mode = D.selMode || 'scale';
        if (tool === 'freetransform' || mode === 'rotate') {
          const c = P('c');
          s += `<circle cx="${c[0]}" cy="${c[1]}" r="5" fill="#fff" stroke="#000"/><path d="M${c[0] - 7} ${c[1]}H${c[0] + 7}M${c[0]} ${c[1] - 7}V${c[1] + 7}" stroke="#000"/>`;
          for (const k of ['nw', 'ne', 'se', 'sw']) { const p = P(k); s += `<g data-h="rot-${k}" class="h-rot" transform="translate(${p[0]} ${p[1]})"><circle r="9" fill="#fff" fill-opacity=".01"/><path d="M-5 2 A5.5 5.5 0 1 1 3 5" fill="none" stroke="#000" stroke-width="1.6"/><path d="M-8 2 L-3 -1 L-3 5 Z" fill="#000" transform="translate(3 1)"/></g>`; }
          if (tool === 'freetransform' || true) for (const k of ['n', 'e', 's', 'w']) { }
        }
        if (tool === 'select' && mode !== 'rotate') {
          const c = P('c');
          s += `<path d="M${c[0] - 4} ${c[1] - 4}L${c[0] + 4} ${c[1] + 4}M${c[0] + 4} ${c[1] - 4}L${c[0] - 4} ${c[1] + 4}" stroke="#000" stroke-width="1"/>`;
          for (const k of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) {
            const p = P(k);
            s += `<rect data-h="${k}" class="h-sq" x="${p[0] - HS / 2}" y="${p[1] - HS / 2}" width="${HS}" height="${HS}" fill="#000" stroke="#fff" stroke-width="3" paint-order="stroke" style="cursor:${R.handleCursor(hp, k)}"/>`;
          }
        }
      }
    }
    if (SD.overlayExtra) s += SD.overlayExtra();
    gOverlay.innerHTML = s;
  };

  /* ---------- Lineale ---------- */
  function niceStep(zpx) {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
    for (const s of steps) if (s * zpx >= 55) return s;
    return 1000;
  }
  R.renderRulers = function (cursor) {
    const D = SD.cur(); if (!D) return;
    const v = D.view, page = D.doc.pages[D.doc.cur];
    const [W, H] = R.size();
    const rh = R.rulerH, rv = R.rulerV, dpr = window.devicePixelRatio || 1;
    const uf = R.UNITS[R.unit()].f;               // mm -> Einheit
    const stepU = niceStep(v.z / uf);              // Schritt in Einheit
    const stepMM = stepU / uf;
    rh.width = W * dpr; rh.height = 20 * dpr; rh.style.width = W + 'px'; rh.style.height = '20px';
    rv.width = 20 * dpr; rv.height = H * dpr; rv.style.width = '20px'; rv.style.height = H + 'px';
    const a = rh.getContext('2d'), b = rv.getContext('2d');
    a.setTransform(dpr, 0, 0, dpr, 0, 0); b.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const c of [a, b]) { c.fillStyle = '#f7f7f7'; c.fillRect(0, 0, 2000, 4000); c.strokeStyle = '#8a8a8a'; c.fillStyle = '#555'; c.font = '9px Segoe UI, Arial'; c.lineWidth = 1; }
    // Seitenbereich hervorheben
    a.fillStyle = '#e8eef8'; a.fillRect(v.ox, 0, page.w * v.z, 20);
    b.fillStyle = '#e8eef8'; b.fillRect(0, v.oy, 20, page.h * v.z);
    a.fillStyle = '#555'; b.fillStyle = '#555';
    const minor = 10;
    // horizontal: x in mm
    let x0 = Math.floor((-v.ox / v.z) / stepMM) * stepMM, x1 = (W - v.ox) / v.z;
    for (let x = x0; x <= x1; x += stepMM / minor) {
      const px = Math.round(x * v.z + v.ox) + 0.5, idx = Math.round(x / (stepMM / minor));
      const isMaj = idx % minor === 0, isMid = idx % (minor / 2) === 0;
      a.beginPath(); a.moveTo(px, 20); a.lineTo(px, isMaj ? 6 : isMid ? 13 : 16); a.stroke();
      if (isMaj) a.fillText(String(U.round(x * uf, 2)).replace('.', ','), px + 3, 11);
    }
    // vertikal: y nach oben vom Seitenrand unten
    const yb = v.oy + page.h * v.z; // Bildschirm-y der Seitenunterkante
    let ya0 = Math.floor(((yb - H) / v.z) / stepMM) * stepMM, ya1 = yb / v.z;
    for (let y = ya0; y <= ya1; y += stepMM / minor) {
      const py = Math.round(yb - y * v.z) + 0.5, idx = Math.round(y / (stepMM / minor));
      const isMaj = idx % minor === 0, isMid = idx % (minor / 2) === 0;
      b.beginPath(); b.moveTo(20, py); b.lineTo(isMaj ? 6 : isMid ? 13 : 16, py); b.stroke();
      if (isMaj) { b.save(); b.translate(9, py - 3); b.rotate(-Math.PI / 2); b.fillText(String(U.round(y * uf, 2)).replace('.', ','), 0, 0); b.restore(); }
    }
    if (cursor) {
      a.strokeStyle = '#1e88e5'; a.beginPath(); a.moveTo(cursor[0] + 0.5, 0); a.lineTo(cursor[0] + 0.5, 20); a.stroke();
      b.strokeStyle = '#1e88e5'; b.beginPath(); b.moveTo(0, cursor[1] + 0.5); b.lineTo(20, cursor[1] + 0.5); b.stroke();
    }
  };
})(window.SD);
