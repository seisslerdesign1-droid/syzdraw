'use strict';
/* SyZDraw – Vektor-PDF-Export: Formen, Kurven und Text als echte Vektoren, Sonderfälle (Verläufe, Schatten, Transparenzverläufe, Bilder) als hochauflösende Bilder */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, IO = SD.IO;
  const K = 72 / 25.4;
  const fx = v => (Math.round(v * 1000) / 1000).toString();

  async function deflate(bytes) {
    const cs = new CompressionStream('deflate'), w = cs.writable.getWriter();
    w.write(bytes); w.close();
    return new Uint8Array(await new Response(cs.readable).arrayBuffer());
  }
  const enc = new TextEncoder();

  function colorOps(col, stroke) {
    if (!col) return '';
    if (col.m === 'cmyk') return col.v.map(x => fx(x / 100)).join(' ') + (stroke ? ' K\n' : ' k\n');
    return col.v.map(x => fx(x / 255)).join(' ') + (stroke ? ' RG\n' : ' rg\n');
  }
  function isVector(o) {
    if (o.type !== 'shape' && o.type !== 'path') return false;
    if (o.clip || (o.shadow && o.shadow.on) || o.trans) return false;
    if (o.fill && o.fill.t !== 'solid') return false;
    return true;
  }
  function pathOps(o) {
    const subs = o.type === 'path' ? M.subpaths(o) : [{ nodes: M.nodesOf(o), closed: M.isClosed(o) }];
    let s = '';
    const P = (x, y) => M.toWorld(o, x, y);
    for (const sp of subs) {
      const ns = sp.nodes; if (ns.length < 2) continue;
      const p0 = P(ns[0].x, ns[0].y); s += `${fx(p0[0])} ${fx(p0[1])} m\n`;
      const seg = (a, b) => {
        if (a.o || b.i) {
          const c1 = P(...(a.o || [a.x, a.y])), c2 = P(...(b.i || [b.x, b.y])), e = P(b.x, b.y);
          s += `${fx(c1[0])} ${fx(c1[1])} ${fx(c2[0])} ${fx(c2[1])} ${fx(e[0])} ${fx(e[1])} c\n`;
        } else { const e = P(b.x, b.y); s += `${fx(e[0])} ${fx(e[1])} l\n`; }
      };
      for (let i = 1; i < ns.length; i++) seg(ns[i - 1], ns[i]);
      if (sp.closed) { seg(ns[ns.length - 1], ns[0]); s += 'h\n'; }
    }
    return s;
  }
  function dashOps(st) {
    const u = Math.max(st.w, 0.3);
    const d = st.dashes && st.dashes.length && st.dash === 'dash' ? st.dashes.map(v => Math.max(v * st.w, 0.01)) : { dash: [u * 4, u * 3], dot: [0.01, u * 2], dashdot: [u * 4, u * 2, 0.01, u * 2] }[st.dash];
    return d ? `[${d.map(fx).join(' ')}] 0 d\n` : '[] 0 d\n';
  }

  /* Seite -> Inhaltsstrom + Ressourcen */
  async function pageContent(doc, page) {
    const res = { gs: [], img: [] };
    let cs = `q\n${fx(K)} 0 0 ${fx(-K)} 0 ${fx(page.h * K)} cm\n${page.bg ? colorOps(page.bg, false).trim() : '1 1 1 rg'}\n0 0 ${fx(page.w)} ${fx(page.h)} re f\n`;
    const gsId = a => { let i = res.gs.indexOf(a); if (i < 0) { i = res.gs.length; res.gs.push(a); } return 'G' + i; };
    async function emit(o) {
      if (o.type === 'group') {
        const fancy = o.pc || (o.shadow && o.shadow.on) || o.trans || o.clip || (o.opacity != null && o.opacity < 1);
        if (!fancy) { for (const c of o.children || []) await emit(c); return; }
      }
      let v = o;
      if (o.type === 'text' && !(o.shadow && o.shadow.on) && !o.trans && !o.clip && (!o.fill || o.fill.t === 'solid')) { try { v = SD.B.textToCurves(o) || o; } catch (e) { v = o; } }
      if (isVector(v)) {
        const op = v.opacity == null ? 1 : v.opacity, fill = v.fill && v.fill.col, st = v.stroke && v.stroke.col && v.stroke.w > 0 ? v.stroke : null;
        if (!fill && !st) return;
        cs += 'q\n';
        if (op < 1) cs += `/${gsId(op)} gs\n`;
        if (fill) cs += colorOps(fill, false);
        if (st) cs += colorOps(st.col, true) + `${fx(st.w)} w\n${{ butt: 0, round: 1, square: 2 }[st.cap] || 0} J\n${{ miter: 0, round: 1, bevel: 2 }[st.join] || 0} j\n` + (st.miterAngle > 0 ? `${fx(Math.min(100, Math.max(1, 1 / Math.sin(Math.min(179, st.miterAngle) * Math.PI / 360))))} M\n` : '') + dashOps(st);
        cs += pathOps(v) + (fill && st ? 'B*\n' : fill ? 'f*\n' : 'S\n') + 'Q\n';
        return;
      }
      const r = await SD.B.rasterize(doc, o, 300); if (!r) return;
      const im = await new Promise(rs => { const i = new Image(); i.onload = () => rs(i); i.onerror = () => rs(null); i.src = r.url; }); if (!im) return;
      const cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
      const c2 = cv.getContext('2d', { willReadFrequently: true }); c2.drawImage(im, 0, 0);
      const px = c2.getImageData(0, 0, cv.width, cv.height).data, n = cv.width * cv.height, rgb = new Uint8Array(n * 3), al = new Uint8Array(n);
      for (let i = 0; i < n; i++) { const a = px[i * 4 + 3]; al[i] = a; if (a) { rgb[i * 3] = px[i * 4]; rgb[i * 3 + 1] = px[i * 4 + 1]; rgb[i * 3 + 2] = px[i * 4 + 2]; } }
      const name = 'Im' + res.img.length;
      res.img.push({ name, w: cv.width, h: cv.height, rgb: await deflate(rgb), al: await deflate(al) });
      const b = r.box;
      cs += `q\n${fx(b[2] - b[0])} 0 0 ${fx(-(b[3] - b[1]))} ${fx(b[0])} ${fx(b[3])} cm\n/${name} Do\nQ\n`;
    }
    for (const l of page.layers) {
      if (!l.visible || !l.printable) continue;
      for (const o of l.objs) await emit(o);
    }
    cs += 'Q\n';
    return { cs, res };
  }

  IO.vectorPdf = async function (doc, pages) {
    const chunks = [], offs = []; let len = 0;
    const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length; };
    let next = 3; const alloc = () => next++;
    const begin = n => { offs[n] = len; push(`${n} 0 obj\n`); };
    const stream = (n, dict, data) => { begin(n); push(`<< ${dict} /Length ${data.length} >>\nstream\n`); push(data); push('\nendstream\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const kids = [];
    for (const p of pages) {
      const { cs, res } = await pageContent(doc, p);
      const pid = alloc(), cid = alloc(); kids.push(pid);
      const xo = [];
      for (const im of res.img) {
        const sm = alloc(), id = alloc();
        stream(sm, `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, im.al);
        stream(id, `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /SMask ${sm} 0 R`, im.rgb);
        xo.push(`/${im.name} ${id} 0 R`);
      }
      const gs = res.gs.map((a, i) => `/G${i} << /ca ${fx(a)} /CA ${fx(a)} >>`).join(' ');
      stream(cid, '/Filter /FlateDecode', await deflate(enc.encode(cs)));
      begin(pid); push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fx(p.w * K)} ${fx(p.h * K)}] /Resources << /XObject << ${xo.join(' ')} >> /ExtGState << ${gs} >> >> /Contents ${cid} 0 R >>\nendobj\n`);
    }
    begin(1); push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    begin(2); push(`<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>\nendobj\n`);
    const xref = len;
    push(`xref\n0 ${next}\n0000000000 65535 f \n`);
    for (let i = 1; i < next; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${next} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const out = new Uint8Array(len); let pos = 0; chunks.forEach(c => { out.set(c, pos); pos += c.length; });
    return out;
  };
})(window.SD);
