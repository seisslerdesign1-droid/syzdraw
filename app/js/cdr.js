'use strict';
/* SyzDraw – CorelDRAW-Import (.cdr ab CorelDRAW 2019/2020 und neuer, "ZCF"-Container).
   Liest Seiten, Ebenen, Gruppen, Rechtecke, Ellipsen, Kurven/Polygone, Bilder, Text und eingebettete Schriften.
   Einheiten in der Datei: 1/10000 mm, Ursprung = Seitenmitte, y nach oben. */
(function (SD) {
  const U = SD.U, M = SD.M, IO = SD.IO, R = SD.R;
  const CU = 10000;

  /* ---------- ZIP ---------- */
  async function inflateRaw(u8) {
    const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  function zipIndex(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Keine gültige CorelDRAW-Datei (ZIP-Container fehlt).');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      files[name] = { method, csize, lho };
      p += 46 + nl + el + cl;
    }
    const cache = {};
    return {
      names: Object.keys(files),
      async get(name) {
        if (cache[name]) return cache[name];
        const f = files[name]; if (!f) return null;
        const nl = dv.getUint16(f.lho + 26, true), el = dv.getUint16(f.lho + 28, true), st = f.lho + 30 + nl + el;
        const raw = u8.subarray(st, st + f.csize);
        return (cache[name] = f.method === 0 ? raw : await inflateRaw(raw));
      }
    };
  }

  /* ---------- RIFF-Wurzel ---------- */
  const u32 = (b, o) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
  const i32 = (b, o) => b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24;
  const f64 = (b, o) => new DataView(b.buffer, b.byteOffset + o, 8).getFloat64(0, true);
  function riff(d, o, e) {
    const out = [];
    while (o + 8 <= e) {
      const t = String.fromCharCode(d[o], d[o + 1], d[o + 2], d[o + 3]), sz = u32(d, o + 4);
      if (t === 'RIFF' || t === 'LIST') {
        const ty = String.fromCharCode(d[o + 8], d[o + 9], d[o + 10], d[o + 11]).trim();
        out.push({ t: ty, kids: riff(d, o + 12, Math.min(e, o + 8 + sz)) });
      } else {
        const f = u32(d, o + 8);
        out.push({ t, f, n: u32(d, o + 12), off: u32(d, o + 16), inl: f === 0xffffffff ? u32(d, o + 16) : null });
      }
      o += 8 + sz + (sz & 1);
    }
    return out;
  }
  const child = (n, t) => n.kids.find(k => k.t === t);
  function findKid(n, t) {
    for (const k of n.kids) {
      if (k.t === t) return k;
      if (k.kids && (k.t === 'lgob' || k.t === 'trfl')) { const r = findKid(k, t); if (r) return r; }
    }
    return null;
  }

  /* ---------- Farben ---------- */
  function parseCol(s) {
    if (!s) return null;
    const p = String(s).split(','), m = /^(CMYK|RGB|GRAY|GREY)(\d*)$/.exec(p[0]); if (!m) return null;
    const sc = m[2] ? +m[2] : 100, v = p.slice(2).map(Number);
    if (m[1] === 'CMYK') {
      const t = v[4] == null || isNaN(v[4]) ? 100 : v[4], k = x => (x / sc * 100) * t / 100;
      return U.cmyk(k(v[0]), k(v[1]), k(v[2]), k(v[3]));
    }
    if (m[1] === 'RGB') {
      const t = v[3] == null || isNaN(v[3]) ? 100 : v[3] / 100, k = x => Math.round(255 - (255 - x / sc * 255) * t);
      return U.rgb(k(v[0]), k(v[1]), k(v[2]));
    }
    const g = (v[0] / sc) * 100; return U.cmyk(0, 0, 0, 100 - g);
  }

  /* ---------- loda ---------- */
  function parseLoda(b) {
    const n = u32(b, 4), sa = u32(b, 8), st = u32(b, 12), ct = u32(b, 16);
    const offs = [], types = [];
    for (let i = 0; i <= n; i++) offs.push(u32(b, sa + 4 * i));
    for (let i = 0; i < n; i++) types.push(u32(b, st + 4 * i));
    const args = {};
    for (let i = 0; i < n; i++) (args[types[i]] = args[types[i]] || []).push(b.subarray(offs[i], offs[i + 1]));
    return { ct, args };
  }
  function balancedJson(b, from) {
    let i = from; while (i < b.length && b[i] !== 0x7b) i++;
    if (i >= b.length) return null;
    let depth = 0, inS = false, esc = false, j = i;
    for (; j < b.length; j++) {
      const c = b[j];
      if (inS) { if (esc) esc = false; else if (c === 0x5c) esc = true; else if (c === 0x22) inS = false; continue; }
      if (c === 0x22) inS = true; else if (c === 0x7b) depth++; else if (c === 0x7d) { depth--; if (!depth) { j++; break; } }
    }
    try { return { json: JSON.parse(new TextDecoder().decode(b.subarray(i, j))), end: j }; } catch (e) { return null; }
  }
  function classify(args) {
    let js = null; const nodes = []; const other = {};
    for (const k in args) for (const x of args[k]) {
      if (x.length > 10 && x[8] === 0x7b) { const r = balancedJson(x, 8); if (r) { js = js || r.json; continue; } }
      if (x.length >= 13) {
        const n = u32(x, 0);
        if (n > 0 && n < 200000 && x.length === 4 + 9 * n) { nodes.push(x); continue; }
      }
      other[k] = x;
    }
    return { js, nodes, other };
  }

  /* ---------- Knoten ---------- */
  function nodesToSubs(x, T) {
    const n = u32(x, 0), subs = []; let cur = null, ctrl = [];
    const pt = i => T(i32(x, 4 + 8 * i), i32(x, 8 + 8 * i));
    for (let i = 0; i < n; i++) {
      const t = x[4 + 8 * n + i], k = t & 0xC0, p = pt(i);
      if (k === 0) { cur = { nodes: [{ x: p[0], y: p[1] }], closed: false }; subs.push(cur); ctrl = []; }
      else if (!cur) continue;
      else if (k === 0xC0) ctrl.push(p);
      else if (k === 0x80) {
        const last = cur.nodes[cur.nodes.length - 1];
        if (ctrl.length >= 2) { last.o = ctrl[0]; cur.nodes.push({ x: p[0], y: p[1], i: ctrl[1] }); }
        else cur.nodes.push({ x: p[0], y: p[1] });
        ctrl = [];
      } else { cur.nodes.push({ x: p[0], y: p[1] }); ctrl = []; }
      if (cur && (t & 0x08) && k !== 0 && k !== 0xC0) cur.closed = true;
    }
    subs.forEach(s => {
      if (s.closed && s.nodes.length > 2) {
        const f = s.nodes[0], l = s.nodes[s.nodes.length - 1];
        if (Math.hypot(f.x - l.x, f.y - l.y) < 1e-4) { if (l.i) f.i = l.i; s.nodes.pop(); }
      }
    });
    return subs.filter(s => s.nodes.length > 1);
  }
  const KAP = 0.5522847498;
  function ellipseSubs(w, h, T) {
    const rx = w / 2, ry = h / 2, cx = rx, cy = ry, P = (x, y) => T(x, y);
    const mk = (x, y, ix, iy, ox, oy) => ({ x: P(x, y)[0], y: P(x, y)[1], i: P(ix, iy), o: P(ox, oy) });
    const n = [
      mk(cx + rx, cy, cx + rx, cy - KAP * ry, cx + rx, cy + KAP * ry),
      mk(cx, cy + ry, cx + KAP * rx, cy + ry, cx - KAP * rx, cy + ry),
      mk(cx - rx, cy, cx - rx, cy + KAP * ry, cx - rx, cy - KAP * ry),
      mk(cx, cy - ry, cx - KAP * rx, cy - ry, cx + KAP * rx, cy - ry)];
    return [{ nodes: n, closed: true }];
  }

  /* ---------- Bitmaps ---------- */
  function bitmapToUrl(b) {
    const hs = u32(b, 0x32), W = u32(b, 0x3e), H = u32(b, 0x42), bpp = u32(b, 0x4a), stride = u32(b, 0x4e) || Math.ceil(W * bpp / 32) * 4;
    const px = 0x28 + hs, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), id = ctx.createImageData(W, H), o = id.data;
    let pal = null;
    const gray = bpp === 8 && hs <= 100; /* 8 Bit ohne Palette = Graustufen */
    if (bpp <= 8 && !gray) { const nc = 1 << bpp; pal = b.subarray(px - nc * 3, px); }
    for (let y = 0; y < H; y++) {
      const row = px + (H - 1 - y) * stride; /* wie BMP: unterste Zeile zuerst */
      for (let x = 0; x < W; x++) {
        const q = (y * W + x) * 4; let r, g, bl, a = 255;
        if (gray) { r = g = bl = b[row + x]; }
        else if (bpp === 8) { const v = b[row + x]; bl = pal[v * 3]; g = pal[v * 3 + 1]; r = pal[v * 3 + 2]; }
        else if (bpp === 4) { const v = (b[row + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15; bl = pal[v * 3]; g = pal[v * 3 + 1]; r = pal[v * 3 + 2]; }
        else if (bpp === 1) { const v = (b[row + (x >> 3)] >> (7 - (x & 7))) & 1; bl = pal[v * 3]; g = pal[v * 3 + 1]; r = pal[v * 3 + 2]; }
        else if (bpp === 24) { bl = b[row + x * 3]; g = b[row + x * 3 + 1]; r = b[row + x * 3 + 2]; }
        else if (bpp === 32) { bl = b[row + x * 4]; g = b[row + x * 4 + 1]; r = b[row + x * 4 + 2]; a = b[row + x * 4 + 3]; }
        else { r = g = bl = 128; }
        o[q] = r; o[q + 1] = g; o[q + 2] = bl; o[q + 3] = a;
      }
    }
    ctx.putImageData(id, 0, 0);
    const dx = u32(b, 0x5a) / 39370.08, dy = u32(b, 0x5e) / 39370.08, okd = v => v >= 1 && v <= 10000;
    const mode = gray ? 'Graustufen' : bpp === 24 || bpp === 32 ? 'RGB' : bpp === 1 ? 'Schwarzweiß' : 'Palette';
    return { url: cv.toDataURL('image/png'), w: W, h: H, bpp, mode, dpi: [okd(dx) ? Math.round(dx * 100) / 100 : 72, okd(dy) ? Math.round(dy * 100) / 100 : 72] };
  }

  /* ---------- Schriften ---------- */
  function ttfFamily(b) {
    try {
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), nt = dv.getUint16(4);
      for (let i = 0; i < nt; i++) {
        const o = 12 + 16 * i;
        if (String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]) !== 'name') continue;
        const to = dv.getUint32(o + 8), cnt = dv.getUint16(to + 2), so = to + dv.getUint16(to + 4); let best = null;
        for (let k = 0; k < cnt; k++) {
          const r = to + 6 + 12 * k, pl = dv.getUint16(r), id = dv.getUint16(r + 6), len = dv.getUint16(r + 8), off = dv.getUint16(r + 10);
          if (id !== 1 && id !== 16) continue;
          let s = ''; const p = so + off;
          if (pl === 3 || pl === 0) for (let j = 0; j < len; j += 2) s += String.fromCharCode(dv.getUint16(p + j));
          else for (let j = 0; j < len; j++) s += String.fromCharCode(b[p + j]);
          if (!best || id === 16 || pl === 3) best = s;
        }
        return best;
      }
    } catch (e) { }
    return null;
  }
  function toDataUrl(u8, mime) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return `data:${mime};base64,` + btoa(s); }
  SD.registerFonts = async function (doc) {
    if (!doc || !doc.fonts) return;
    for (const fam in doc.fonts) {
      try {
        if ([...document.fonts].some(f => f.family.replace(/["']/g, '') === fam)) continue;
        const ff = new FontFace(fam, `url(${doc.fonts[fam]})`); await ff.load(); document.fonts.add(ff);
      } catch (e) { console.warn('Schrift konnte nicht geladen werden', fam, e); }
    }
  };

  /* ---------- Text aus txsm ---------- */
  function textFrom(tx) {
    const r = balancedJson(tx, 0); const st = r ? r.json : null;
    let last = tx.length - 1; while (last >= 0 && tx[last] !== 0x7d) last--;
    let str = null;
    for (let p = last + 1; p + 5 <= tx.length && str == null; p++) {
      const L = u32(tx, p); if (L < 1 || L > 2000 || p + 4 + L > tx.length) continue;
      let ok = true; for (let j = 0; j < L; j++) { const c = tx[p + 4 + j]; if (c < 0x20 && c !== 10 && c !== 13 && c !== 11 && c !== 9) { ok = false; break; } }
      if (ok && (p + 4 + L >= tx.length || tx[p + 4 + L] === 0)) str = new TextDecoder('windows-1252').decode(tx.subarray(p + 4, p + 4 + L));
    }
    return { style: st, text: str };
  }

  /* ---------- Hauptparser ---------- */
  async function parse(buf, fname) {
    const zip = await zipIndex(buf);
    const rootB = await zip.get('content/root.dat'); if (!rootB) throw new Error('Das ist keine unterstützte CorelDRAW-Datei (zu alt oder anderes Format).');
    const names = new TextDecoder().decode((await zip.get('content/dataFileList.dat')) || new Uint8Array()).split(/\r?\n/).filter(Boolean);
    const files = {};
    const dataOf = async f => { const nm = names[f]; if (!nm) return null; if (!files[nm]) files[nm] = await zip.get('content/data/' + nm); return files[nm]; };
    const tree = riff(rootB, 0, rootB.length);
    const blob = async n => { if (n.f === 0xffffffff) return rootB.subarray(0, 0); const d = await dataOf(n.f); return d ? d.subarray(n.off, n.off + n.n) : new Uint8Array(); };

    const data1 = await dataOf(names.indexOf('data1.dat') >= 0 ? names.indexOf('data1.dat') : 1);
    let PW = 21000000 / 10, PH = 29700000 / 10;
    PW = data1 ? i32(data1, 0xc) : 2100000; PH = data1 ? i32(data1, 0x10) : 2970000;
    if (!(PW > 1000 && PH > 1000)) { PW = 2100000; PH = 2970000; }
    let colorMode = 'CMYK';
    try { const cx = new TextDecoder().decode(await zip.get('color/color.xml')); if (/<ColorModel>Rgb/i.test(cx)) colorMode = 'RGB'; } catch (e) { }
    let layerNames = [], pageNames = [], textRuns = [];
    try {
      const xd = new DOMParser().parseFromString(new TextDecoder().decode(await zip.get('META-INF/textinfo.xml')), 'application/xml');
      layerNames = [...xd.querySelectorAll('LayerNames li')].map(e => e.textContent);
      pageNames = [...xd.querySelectorAll('PageNames li')].map(e => e.textContent);
      textRuns = [...xd.querySelectorAll('TextRun')].map(e => e.textContent);
    } catch (e) { }

    /* Schriften */
    const fonts = {};
    for (const nm of zip.names.filter(n => /^embed\/embedding\d+$/.test(n))) {
      try {
        const b = await zip.get(nm); let p = -1;
        for (let i = 0; i < Math.min(b.length - 5, 1024); i++) if ((b[i] === 0 && b[i + 1] === 1 && b[i + 2] === 0 && b[i + 3] === 0 && b[i + 4] === 0) || (b[i] === 0x4f && b[i + 1] === 0x54 && b[i + 2] === 0x54 && b[i + 3] === 0x4f)) { p = i; break; }
        if (p < 0) continue;
        const ttf = b.subarray(p), fam = ttfFamily(ttf); if (!fam) continue;
        fonts[fam] = toDataUrl(ttf, 'font/ttf');
      } catch (e) { console.warn(e); }
    }

    /* Bitmaps */
    const bmpList = [];
    const bmpt = (function f(ns) { for (const n of ns) { if (n.kids) { if (n.t === 'bmpt') return n; const r = f(n.kids); if (r) return r; } } return null; })(tree);
    if (bmpt) for (const k of bmpt.kids) if (k.t.trim() === 'bmp') bmpList.push(k);
    const assets = {}, bmpCache = {}, dimsCache = [], usage = {};
    const bmpDims = async i => { if (dimsCache[i]) return dimsCache[i]; const k = bmpList[i], bd = await dataOf(k.f); return (dimsCache[i] = bd ? [u32(bd, k.off + 0x3e), u32(bd, k.off + 0x42)] : [0, 0]); };
    /* Bitmap zum Bildobjekt: Seitenverhältnis des Bildkastens + Nummer; bei Gleichstand das erste noch nicht benutzte */
    const pickBitmap = async (id, asp) => {
      const n = bmpList.length; if (!n) return -1; if (n === 1) return 0;
      const ds = []; for (let i = 0; i < n; i++) ds.push(await bmpDims(i));
      const cand = []; ds.forEach((d, i) => { if (d[1] && Math.abs(d[0] / d[1] / asp - 1) < 0.015) cand.push(i); });
      if (!cand.length) return id >= 0 ? Math.min(Math.max(id - 12, 0), n - 1) : (imgNoId++) % n;
      if (cand.length === 1) return cand[0];
      if (id >= 0 && cand.includes(id - 12)) return id - 12;
      const free = cand.filter(i => !usage[i]), pick = (free.length ? free : cand)[0]; usage[pick] = 1; return pick;
    };
    const bmpAsset = async idx => {
      if (idx < 0 || idx >= bmpList.length) return null;
      if (bmpCache[idx]) return bmpCache[idx];
      const k = bmpList[idx], bd = await dataOf(k.f); if (!bd) return null;
      const info = bitmapToUrl(bd.subarray(k.off, k.off + k.n)), id = 'a' + U.uid();
      assets[id] = info.url; return (bmpCache[idx] = { id, w: info.w, h: info.h, bpp: info.bpp, mode: info.mode, dpi: info.dpi });
    };

    /* Seiten */
    const pageNodes = []; (function f(ns) { for (const n of ns) if (n.kids) { if (n.t === 'page') pageNodes.push(n); else f(n.kids); } })(tree);
    const masterIdx = names.indexOf('masterPage.dat');
    const pages = []; let textCount = 0, imgNoId = 0;
    const T0 = [PW / 2, PH / 2];
    const mkT = m => (x, y) => [(m[0] * x + m[1] * y + m[2] + T0[0]) / CU, (T0[1] - (m[3] * x + m[4] * y + m[5])) / CU];

    async function buildObj(n) {
      const lod = findKid(n, 'loda'); if (!lod) return null;
      const lb = await blob(lod); if (lb.length < 20) return null;
      const { ct, args } = parseLoda(lb);
      const trn = findKid(n, 'trfd'); let m = [1, 0, 0, 0, 1, 0];
      if (trn) { const tb = await blob(trn); if (tb.length >= 88) m = [f64(tb, 40), f64(tb, 48), f64(tb, 56), f64(tb, 64), f64(tb, 72), f64(tb, 80)]; }
      const T = mkT(m);
      const { js, nodes, other } = classify(args);
      const st = js || {}, fl = st.fill || {}, ou = st.outline || {};
      const fill = (fl.type && fl.type !== '0') ? parseCol(fl.primaryColor) : null;
      const wd = +ou.width || 0, scol = parseCol(ou.color);
      const style = o => {
        o.fill = fill ? { t: 'solid', col: fill } : null;
        const ds = String(ou.dashDotSpec || '').split(',').map(Number), dashes = ds.length > 2 && ds[0] > 0 && ds.slice(1).every(v => v >= 0 && isFinite(v)) ? ds.slice(1) : null;
        o.stroke = wd > 0 && scol ? { col: scol, w: wd / CU, dash: 'solid', cap: ou.endCaps === '1' ? 'round' : ou.endCaps === '2' ? 'square' : 'butt', join: ou.joinType === '1' ? 'round' : ou.joinType === '2' ? 'bevel' : 'miter' } : null;
        if (o.stroke && dashes) { o.stroke.dash = 'dash'; o.stroke.dashes = dashes.length % 2 ? dashes.concat(dashes) : dashes; }
        return o;
      };
      const axis = Math.abs(m[1]) < 1e-9 && Math.abs(m[3]) < 1e-9;
      const asPath = subs => { if (!subs.length) return null; const o = M.baseObj('path', { nodes: subs[0].nodes, closed: subs[0].closed, subs: subs.slice(1) }); style(o); o.rule = 'evenodd'; M.normalizePath(o, true); return o; };

      if (ct === 1) { /* Rechteck */
        let dd = null; for (const k in other) if (other[k].length === 128) dd = other[k];
        if (!dd) { const a = args[0x64] && args[0x64][0]; if (a && a.length >= 16) dd = a; }
        if (dd) {
          const w = f64(dd, 0), h = f64(dd, 8);
          if (isFinite(w) && isFinite(h) && w && h) {
            const c = [T(0, 0), T(w, 0), T(w, h), T(0, h)];
            if (axis) {
              const x0 = Math.min(c[0][0], c[2][0]), x1 = Math.max(c[0][0], c[2][0]), y0 = Math.min(c[0][1], c[2][1]), y1 = Math.max(c[0][1], c[2][1]);
              const o = M.newShape('rect', x0, y0, x1 - x0, y1 - y0); return style(o);
            }
            return asPath([{ nodes: c.map(p => ({ x: p[0], y: p[1] })), closed: true }]);
          }
        }
      }
      if (ct === 2) { /* Ellipse */
        let e = null; for (const k in other) if (other[k].length === 20) e = other[k];
        if (!e) for (const k in args) for (const x of args[k]) if (x.length === 20) e = x;
        if (e) {
          const w = i32(e, 0), h = i32(e, 4), a1 = i32(e, 8), a2 = i32(e, 12);
          if (a1 === a2) {
            if (axis) {
              const p0 = T(0, 0), p1 = T(w, h), x0 = Math.min(p0[0], p1[0]), x1 = Math.max(p0[0], p1[0]), y0 = Math.min(p0[1], p1[1]), y1 = Math.max(p0[1], p1[1]);
              return style(M.newShape('ellipse', x0, y0, x1 - x0, y1 - y0));
            }
            return asPath(ellipseSubs(w, h, T));
          }
          /* Bogen: von a1 nach a2 gegen den Uhrzeigersinn */
          const rx = Math.abs(w) / 2, ry = Math.abs(h) / 2; let s = a1 / 1e6 * Math.PI / 180, en = a2 / 1e6 * Math.PI / 180; if (en <= s) en += 2 * Math.PI;
          const cnt = Math.max(1, Math.ceil((en - s) / (Math.PI / 2))), d = (en - s) / cnt, k = 4 / 3 * Math.tan(d / 4), ns = [];
          const P = a => T(rx + rx * Math.cos(a), (h < 0 ? -1 : 1) * (ry + ry * Math.sin(a)));
          for (let i = 0; i <= cnt; i++) {
            const a = s + i * d, p = P(a), q = { x: p[0], y: p[1] };
            const tg = (aa, sg) => P(aa).map((v, j) => v); void tg;
            const dx = -Math.sin(a) * rx, dy = Math.cos(a) * ry;
            const lp = T(rx + rx * Math.cos(a) - k * dx, (h < 0 ? -1 : 1) * (ry + ry * Math.sin(a) - k * dy)), rp = T(rx + rx * Math.cos(a) + k * dx, (h < 0 ? -1 : 1) * (ry + ry * Math.sin(a) + k * dy));
            if (i > 0) q.i = lp; if (i < cnt) q.o = rp; ns.push(q);
          }
          const o = asPath([{ nodes: ns, closed: false }]); if (o) o.fill = null; return o;
        }
      }
      if (ct === 5) { /* Bild */
        const idArg = args[0x9c68] && args[0x9c68][0].length === 4 ? args[0x9c68][0] : (args[0x14] && args[0x14][0].length === 4 ? args[0x14][0] : null);
        let q = null; for (const k in args) for (const x of args[k]) if (x.length >= 16 && x.length < 400 && !q && u32(x, 0) === 0 && i32(x, 4) > 0 && i32(x, 8) > 0 && u32(x, 12) === 0) q = x;
        if (q) {
          const id = idArg ? u32(idArg, 0) : -1;
          const idx = await pickBitmap(id, i32(q, 8) / (i32(q, 4) || 1));
          const bm = await bmpAsset(idx);
          if (bm) {
            const A = i32(q, 4), B = i32(q, 8), TL = T(0, A), TR = T(B, A), BL = T(0, 0);
            const w = Math.hypot(TR[0] - TL[0], TR[1] - TL[1]), h = Math.hypot(BL[0] - TL[0], BL[1] - TL[1]);
            const o = M.baseObj('image', { asset: bm.id, w, h, cx: (TR[0] + BL[0]) / 2, cy: (TR[1] + BL[1]) / 2, rot: Math.atan2(TR[1] - TL[1], TR[0] - TL[0]) * 180 / Math.PI });
            o.stroke = null; o.info = { mode: bm.mode, dpi: bm.dpi, px: [bm.w, bm.h], bpp: bm.bpp }; return o;
          }
        }
      }
      if (ct === 4) { /* Text */
        const tb = findKid(n, 'txsm');
        if (tb) {
          const tx = await blob(tb), { style: cs, text } = textFrom(tx);
          let str = text != null ? text : textRuns[textCount] || '';
          textCount++;
          const ch = cs && cs.character ? cs.character : (st.character || {}), lat = ch.latin || ch.RTL || {};
          const size = (+lat.size || 216000) / CU / U.PT_MM, fam = lat.font || 'Arial';
          const tfill = parseCol((cs && cs.character && cs.character.fill && cs.character.fill.primaryColor) || (cs && cs.fill && cs.fill.primaryColor) || fl.primaryColor) || U.cmyk(0, 0, 0, 100);
          const o = M.baseObj('text', { text: str.replace(/[\r\v\u2028]/g, '\n'), font: fam, size, bold: /bold/i.test(fam), italic: lat.italic === '1', underline: lat.underline && lat.underline !== '0', align: 'left', lh: 1.2, mode: 'artistic' });
          o.fill = { t: 'solid', col: tfill }; o.stroke = { col: null, w: 0.2, dash: 'solid', cap: 'butt', join: 'miter' };
          R.syncText(o);
          const p = T(0, 0), sz = size * U.PT_MM;
          const ang = Math.atan2(-m[3], m[0]) * 180 / Math.PI, dx = o.w / 2, dy = -sz * 0.82 + o.h / 2;
          if (Math.abs(ang) > 0.01) { o.rot = ang; const a = ang * Math.PI / 180; o.cx = p[0] + dx * Math.cos(a) - dy * Math.sin(a); o.cy = p[1] + dx * Math.sin(a) + dy * Math.cos(a); }   // Mittelpunkt um den Textanfang mitdrehen
          else { o.cx = p[0] + dx; o.cy = p[1] + dy; }
          return o;
        }
      }
      if (nodes.length) { /* Kurven / Polygone */
        const subs = []; nodes.forEach(x => subs.push(...nodesToSubs(x, T)));
        return asPath(subs);
      }
      return null;
    }
    async function buildList(kids) {
      const out = [];
      for (const n of kids) {
        if (!n.kids || (n.t !== 'obj' && n.t !== 'grp')) continue;
        try {
          if (n.t === 'grp') {
            let ch = await buildList(n.kids); if (!ch.length) continue;
            /* Animierte GIFs: alle Einzelbilder liegen deckungsgleich übereinander – nur das oberste behalten */
            if (ch.length > 2 && ch.every(o => o.type === 'image' && Math.abs(o.cx - ch[0].cx) < 0.01 && Math.abs(o.cy - ch[0].cy) < 0.01 && Math.abs(o.w - ch[0].w) < 0.01)) { out.push(ch[ch.length - 1]); continue; }
            const g = M.baseObj('group', { children: ch }); M.syncGroup(g); g.opacity = 1; g.stroke = null; out.push(g);
          } else { const o = await buildObj(n); if (o) out.push(o); }
        } catch (e) { console.warn('CDR-Objekt übersprungen', e); }
      }
      return out.reverse(); /* in der Datei steht oben zuerst */
    }
    const pageFiles = names.filter(n => /^page\d+\.dat$/i.test(n)).length;
    let realNodes = pageNodes.filter(pn => { const sp = child(pn, 'spid'); return !(sp && sp.f === masterIdx && masterIdx >= 0); });
    while (pageFiles && realNodes.length > pageFiles) { /* Hauptseite ohne Kennung: Knoten mit lgob zuerst entfernen */
      const k = realNodes.findIndex(pn => pn.kids.some(x => x.t === 'lgob')); realNodes.splice(k >= 0 ? k : 0, 1);
    }
    for (const pn of realNodes) {
      const gobj = child(pn, 'gobj'); if (!gobj) continue;
      const page = M.newPage(pageNames[pages.length] || 'Seite ' + (pages.length + 1), PW / CU, PH / CU); page.layers = [];
      const layrs = gobj.kids.filter(k => k.t === 'layr');
      let li = 0;
      for (const ly of layrs) {
        const objs = await buildList(ly.kids);
        if (!objs.length) continue;
        const L = M.newLayer(layerNames[li] || 'Ebene ' + (li + 1)); li++; L.objs = objs; page.layers.push(L);
      }
      if (!page.layers.length) page.layers.push(M.newLayer('Ebene 1'));
      pages.push(page);
    }
    if (!pages.length) throw new Error('Keine Seiten in der Datei gefunden.');
    const used = new Set(); (function w(l) { l.forEach(o => { if (o.asset) used.add(o.asset); if (o.children) w(o.children); }); })([].concat(...pages.map(p => [].concat(...p.layers.map(l => l.objs)))));
    Object.keys(assets).forEach(k => { if (!used.has(k)) delete assets[k]; });
    return { pages, assets, fonts, colorMode, name: (fname || 'CorelDRAW').replace(/\.cdr$/i, ''), PW: PW / CU, PH: PH / CU };
  }
  IO.parseCdr = parse;

  IO.openCdr = async function (file, asImport) {
    SD.toast('CorelDRAW-Datei wird gelesen …', 8000);
    try {
      const r = await parse(await file.arrayBuffer(), file.name);
      if (asImport) {
        const doc = SD.doc(), page = SD.page(); Object.assign(doc.assets, r.assets);
        doc.fonts = Object.assign(doc.fonts || {}, r.fonts); await SD.registerFonts(doc);
        const src = r.pages[0], dx = page.w / 2 - src.w / 2, dy = page.h / 2 - src.h / 2, out = [];
        src.layers.forEach(l => l.objs.forEach(o => { M.translate(o, dx, dy); out.push(o); }));
        out.forEach(o => SD.addObj(o, false)); SD.setSel(out.map(o => o.id)); SD.commit('CorelDRAW importieren'); SD.setTool('select');
        SD.toast(`CorelDRAW-Datei importiert (${out.length} Objekte)`);
      } else {
        const doc = { id: U.uid(), name: r.name, colorMode: r.colorMode, pages: r.pages, cur: 0, assets: r.assets, fonts: r.fonts, version: 1 };
        await SD.registerFonts(doc);
        SD.addDoc(doc, { file: null, dirty: true });
        SD.fitPage(); SD.refresh(); SD.emit('doc'); SD.emit('docs');
        const n = r.pages.reduce((s, p) => s + p.layers.reduce((a, l) => a + l.objs.length, 0), 0);
        SD.toast(`„${file.name}“ geöffnet (${r.pages.length} Seite${r.pages.length > 1 ? 'n' : ''}, ${n} Objekte). Als .sdr speichern, um weiterzuarbeiten.`, 6000);
      }
    } catch (e) { console.error(e); SD.toast('CorelDRAW-Datei konnte nicht gelesen werden: ' + e.message, 6000); }
  };

  const oOpen = IO.openFile, oImp = IO.importFile;
  IO.openFile = function (file) { return /\.cdr$/i.test(file.name) ? IO.openCdr(file, false) : oOpen(file); };
  IO.importFile = function (file) { return /\.cdr$/i.test(file.name) ? IO.openCdr(file, true) : oImp(file); };
  IO.open = () => IO.pickFiles('.sdr,.txt,.cdr,.png,.jpg,.jpeg,.webp,.gif,.svg', true, f => IO.openFile(f));
  IO.import = () => IO.pickFiles('.cdr,.png,.jpg,.jpeg,.webp,.gif,.svg', true, f => IO.importFile(f));
})(window.SD);
