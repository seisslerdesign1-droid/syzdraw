'use strict';
/* SyZDraw – Dateien: .sdr, Export, Import, Drucken */
(function (SD) {
  const U = SD.U, M = SD.M, R = SD.R, S = SD.S;
  const IO = SD.IO = {};
  const MAGIC = 'SYZDRAW1';

  /* ---------- .sdr-Container ---------- */
  IO.pack = async function (obj) {
    const json = new TextEncoder().encode(JSON.stringify(obj));
    let flag = 0, data = json;
    if (typeof CompressionStream !== 'undefined') {
      const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      data = new Uint8Array(await new Response(cs).arrayBuffer()); flag = 1;
    }
    const head = new TextEncoder().encode(MAGIC), out = new Uint8Array(head.length + 1 + data.length);
    out.set(head); out[head.length] = flag; out.set(data, head.length + 1);
    return out;
  };
  IO.unpack = async function (buf) {
    const u = new Uint8Array(buf), head = new TextDecoder().decode(u.slice(0, MAGIC.length));
    if (head !== MAGIC) throw new Error('Das ist keine gültige SyZDraw-Datei (.sdr).');
    const flag = u[MAGIC.length], data = u.slice(MAGIC.length + 1);
    let json;
    if (flag === 1) {
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      json = new TextDecoder().decode(await new Response(ds).arrayBuffer());
    } else json = new TextDecoder().decode(data);
    return JSON.parse(json);
  };
  IO.serialize = D => ({ format: 'sdr', v: 1, name: D.doc.name, colorMode: D.doc.colorMode, pages: D.doc.pages, cur: D.doc.cur, assets: D.doc.assets, fonts: D.doc.fonts || null, units: D.units });

  /* ---------- Speichern (Browser / Vorschau / Desktop) ---------- */
  async function claudeDownloads() {
    try { if (window.claude && window.claude.use) return await window.claude.use('downloads'); } catch (e) { }
    return null;
  }
  IO.saveBlob = async function (filename, blob, opts) {
    opts = opts || {};
    if (SD.native && SD.native.save) return SD.native.save(filename, blob, opts);
    const dl = await claudeDownloads();
    if (dl) {
      try { await dl.save({ filename, data: blob }); return { ok: true }; }
      catch (e) {
        if (e && e.code === 'rejected_extension') {
          try { await dl.save({ filename: filename + '.txt', data: blob }); SD.toast('Gespeichert als "' + filename + '.txt" – bitte ".txt" am Ende entfernen.'); return { ok: true }; } catch (e2) { return { ok: false, err: e2 }; }
        }
        return { ok: false, err: e };
      }
    }
    if (window.showSaveFilePicker && opts.picker !== false) {
      try {
        const ext = '.' + filename.split('.').pop();
        const h = opts.handle || await window.showSaveFilePicker({ suggestedName: filename, types: [{ description: opts.desc || 'Datei', accept: { [blob.type || 'application/octet-stream']: [ext] } }] });
        const w = await h.createWritable(); await w.write(blob); await w.close();
        return { ok: true, handle: h, name: h.name };
      } catch (e) { if (e && e.name === 'AbortError') return { ok: false, cancelled: true }; /* sonst Fallback */ }
    }
    const a = U.h('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return { ok: true };
  };

  IO.save = async function (asNew) {
    const D = SD.cur();
    const data = await IO.pack(IO.serialize(D));
    const blob = new Blob([data], { type: 'application/x-syzdraw' });
    const fname = (D.file || D.doc.name).replace(/\.sdr(\.txt)?$/i, '') + '.sdr';
    let r;
    if (D.handle && !asNew) { try { const w = await D.handle.createWritable(); await w.write(blob); await w.close(); r = { ok: true, handle: D.handle, name: D.handle.name }; } catch (e) { r = await IO.saveBlob(fname, blob, { desc: 'SyZDraw-Datei' }); } }
    else r = await IO.saveBlob(fname, blob, { desc: 'SyZDraw-Datei' });
    if (r.ok) {
      D.dirty = false; D.savedSnap = D.snap; if (r.name) { D.file = r.name; D.doc.name = r.name.replace(/\.sdr$/i, ''); } if (r.handle) D.handle = r.handle;
      SD.emit('docs'); SD.toast('Gespeichert');
    } else if (!r.cancelled) SD.toast('Speichern nicht möglich: ' + ((r.err && r.err.message) || 'abgebrochen'));
  };
  IO.openFile = async function (file) {
    const name = file.name;
    try {
      if (/\.sdr(\.txt)?$/i.test(name)) {
        const obj = await IO.unpack(await file.arrayBuffer());
        const doc = { id: U.uid(), name: obj.name || name.replace(/\.sdr(\.txt)?$/i, ''), colorMode: obj.colorMode || 'CMYK', pages: obj.pages, cur: obj.cur || 0, assets: obj.assets || {}, fonts: obj.fonts || null, version: 1 };
        if (doc.fonts && SD.registerFonts) await SD.registerFonts(doc);
        const D = SD.addDoc(doc, { file: name.replace(/\.txt$/i, '') }); if (obj.units) D.units = obj.units;
        SD.fitPage(); SD.refresh(); SD.emit('doc');
      } else await IO.importFile(file);
    } catch (e) { console.error(e); SD.toast('Datei konnte nicht geöffnet werden: ' + e.message); }
  };
  IO.pickFiles = function (accept, multiple, cb) {
    const inp = U.h('input', { type: 'file', accept, multiple: !!multiple, style: 'display:none' });
    inp.addEventListener('change', () => { [...inp.files].forEach(cb); inp.remove(); });
    document.body.append(inp); inp.click();
  };
  IO.open = () => IO.pickFiles('.sdr,.txt,.png,.jpg,.jpeg,.webp,.gif,.svg', true, f => IO.openFile(f));
  IO.import = () => IO.pickFiles('.png,.jpg,.jpeg,.webp,.gif,.svg', true, f => IO.importFile(f));

  /* ---------- Import ---------- */
  IO.importFile = function (file) {
    return new Promise((res, rej) => {
      if (!/^image\//.test(file.type) && !/\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)) { SD.toast('Dieses Format wird noch nicht unterstützt: ' + file.name); return res(); }
      const fr = new FileReader();
      fr.onload = () => {
        const url = fr.result, img = new Image();
        img.onload = () => { IO.addImage(url, img.naturalWidth || 100, img.naturalHeight || 100, file.name); res(); };
        img.onerror = () => { SD.toast('Bild konnte nicht gelesen werden.'); res(); };
        img.src = url;
      };
      fr.onerror = () => rej(fr.error); fr.readAsDataURL(file);
    });
  };
  IO.addImage = function (url, pw, ph, name) {
    const doc = SD.doc(), page = SD.page(), id = 'a' + U.uid();
    doc.assets[id] = url;
    let w = pw / U.PX_MM, h = ph / U.PX_MM;
    const k = Math.min(1, page.w * 0.9 / w, page.h * 0.9 / h); w *= k; h *= k;
    const o = M.baseObj('image', { asset: id, w, h, cx: page.w / 2, cy: page.h / 2, name });
    o.stroke = null; o.info = { mode: 'RGB', dpi: [72, 72], px: [pw, ph] };
    SD.addObj(o); SD.commit('Importieren'); SD.setTool('select');
  };

  /* ---------- Export ---------- */
  IO.renderCanvas = function (doc, page, dpi, bg) {
    return new Promise((res, rej) => {
      const s = dpi / 25.4; let w = Math.round(page.w * s), h = Math.round(page.h * s);
      const k = Math.min(1, 12000 / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
      const svg = R.svgDoc(doc, page, { bg: false }).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${w}" height="${h}"`);
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
        if (bg) { c.fillStyle = page.bg ? U.css(page.bg) : '#fff'; c.fillRect(0, 0, w, h); }
        c.drawImage(img, 0, 0, w, h); res(cv);
      };
      img.onerror = () => rej(new Error('Seite konnte nicht gerendert werden.'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  };
  const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
  function pdfBuild(pages) {
    const enc = new TextEncoder(), chunks = []; let len = 0; const offs = [];
    const push = b => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length; };
    const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); push(body); push('\nendobj\n'); };
    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const nPages = pages.length; let n = 3; const kids = [];
    const ids = pages.map(() => { const id = { page: n, cont: n + 1, img: n + 2 }; n += 3; kids.push(`${id.page} 0 R`); return id; });
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${nPages} >>`);
    pages.forEach((p, i) => {
      const id = ids[i], pw = (p.pw * 72 / 25.4).toFixed(2), ph = (p.ph * 72 / 25.4).toFixed(2);
      obj(id.page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${id.img} 0 R >> >> /Contents ${id.cont} 0 R >>`);
      const cs = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      obj(id.cont, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`);
      offs[id.img] = len; push(`${id.img} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push('\nendstream\nendobj\n');
    });
    const xref = len, total = n;
    push(`xref\n0 ${total}\n0000000000 65535 f \n`);
    for (let i = 1; i < total; i++) push(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
    push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    const out = new Uint8Array(len); let pos = 0; chunks.forEach(c => { out.set(c, pos); pos += c.length; });
    return out;
  }
  IO.exportDoc = async function (fmt, opts) {
    const D = SD.cur(), doc = D.doc; let base = opts.name || (D.file || doc.name).replace(/\.(sdr|txt)$/gi, '');
    let pages = opts.all ? doc.pages : [doc.pages[doc.cur]];
    let base2 = base;
    if (opts.sel) { /* nur die markierten Objekte, zugeschnitten auf ihren Umfang */
      const sel = SD.selObjs();
      if (sel.length) {
        const bb = M.unionBox(sel), L = M.newLayer('Auswahl');
        L.objs = sel.map(o => { const c = U.clone(o); M.translate(c, -bb[0], -bb[1]); return c; });
        const pg = M.newPage('Auswahl', Math.max(bb[2] - bb[0], 0.1), Math.max(bb[3] - bb[1], 0.1)); pg.layers = [L]; pg.curLayer = 0;
        pages = [pg]; base2 = base + '-Auswahl';
      }
    }
    base = base2;
    const multi = pages.length > 1;
    try {
      if (fmt === 'svg') {
        for (let i = 0; i < pages.length; i++) await IO.saveBlob(base + (multi ? '-' + (i + 1) : '') + '.svg', new Blob([R.svgDoc(doc, pages[i], { bg: opts.bg })], { type: 'image/svg+xml' }), { desc: 'SVG', handle: !multi ? opts.handle : null });
      } else if (fmt === 'png' || fmt === 'jpg' || fmt === 'webp') {
        const type = fmt === 'png' ? 'image/png' : fmt === 'jpg' ? 'image/jpeg' : 'image/webp';
        for (let i = 0; i < pages.length; i++) {
          const cv = await IO.renderCanvas(doc, pages[i], opts.dpi, fmt === 'jpg' ? true : opts.bg);
          const blob = await toBlob(cv, type, 0.93);
          await IO.saveBlob(base + (multi ? '-' + (i + 1) : '') + '.' + fmt, blob, { desc: fmt.toUpperCase(), handle: !multi ? opts.handle : null });
        }
      } else if (fmt === 'pdf') {
        await IO.saveBlob(base + '.pdf', new Blob([await IO.vectorPdf(doc, pages)], { type: 'application/pdf' }), { desc: 'PDF', handle: opts.handle || null });
      }
    } catch (e) { console.error(e); SD.toast('Export fehlgeschlagen: ' + e.message); }
  };

  /* ---------- Drucken ---------- */
  IO.print = function (opts) {
    opts = opts || {};
    const D = SD.cur(), doc = D.doc, pages = opts.all === false ? [doc.pages[doc.cur]] : doc.pages;
    let root = document.getElementById('printroot'); if (root) root.remove();
    root = U.h('div', { id: 'printroot' });
    let css = '';
    pages.forEach((p, i) => {
      const svg = R.svgDoc(doc, p, { bg: true });
      const name = 'p' + i;
      if (opts.paper === 'auto') {
        const fit = opts.fit ? 'width:100%;height:100vh' : `width:${p.w}mm;height:${p.h}mm`;
        root.append(U.h('div', { class: 'printpage', style: `page-break-after:${i < pages.length - 1 ? 'always' : 'auto'};${opts.fit ? 'height:100vh' : ''}`, html: svg.replace(/width="[\d.]+mm" height="[\d.]+mm"/, opts.fit ? 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"' : `width="${p.w}mm" height="${p.h}mm"`) }));
      } else {
        css += `@page ${name}{size:${p.w}mm ${p.h}mm;margin:0}`;
        root.append(U.h('div', { class: 'printpage', style: `page:${name};width:${p.w}mm;height:${p.h}mm;page-break-after:${i < pages.length - 1 ? 'always' : 'auto'}`, html: svg }));
      }
    });
    if (opts.paper === 'auto') css += '@page{size:auto;margin:0}';
    const st = U.h('style', { id: 'printstyle' }); st.textContent = css;
    document.head.append(st); document.body.append(root);
    const done = () => { root.remove(); st.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    try { window.print(); setTimeout(() => { if (document.getElementById('printroot')) { /* falls afterprint nie kommt */ } }, 100); }
    catch (e) { done(); SD.toast('Drucken ist in dieser Umgebung nicht möglich.'); }
  };
})(window.SD);
