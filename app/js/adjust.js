'use strict';
/* SyZDraw – Bitmap anpassen: Helligkeit, Kontrast, Sättigung usw. mit Live-Vorschau */
(function (SD) {
  const U = SD.U, h = U.h, A = SD.A;
  const DEF = { bri: 0, con: 0, sat: 0, vib: 0, warm: 0, tint: 0, hi: 0, sh: 0, sharp: 0, vig: 0 };
  const LAB = [['bri', 'Helligkeit'], ['con', 'Kontrast'], ['sat', 'Sättigung'], ['vib', 'Lebendigkeit'], ['warm', 'Wärme'], ['tint', 'Tönung'], ['hi', 'Lichter'], ['sh', 'Tiefen'], ['sharp', 'Schärfe'], ['vig', 'Vignette']];
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;
  function adjust(px, W, H, p) {
    const cf = 1 + p.con / 100, sf = 1 + p.sat / 100, cx = W / 2, cy = H / 2, rmax = Math.hypot(cx, cy);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; let r = px[i], g = px[i + 1], b = px[i + 2];
      r += p.bri * 1.28; g += p.bri * 1.28; b += p.bri * 1.28;
      if (p.con) { r = (r - 128) * cf + 128; g = (g - 128) * cf + 128; b = (b - 128) * cf + 128; }
      let Y = 0.299 * r + 0.587 * g + 0.114 * b;
      if (p.hi || p.sh) { const l = clamp(Y) / 255, d = p.sh * 0.6 * (1 - l) * (1 - l) + p.hi * 0.6 * l * l; r += d; g += d; b += d; }
      if (p.warm) { r += p.warm * 0.4; b -= p.warm * 0.4; }
      if (p.tint) { g -= p.tint * 0.3; r += p.tint * 0.12; b += p.tint * 0.12; }
      if (p.sat || p.vib) {
        Y = 0.299 * r + 0.587 * g + 0.114 * b;
        let f = sf;
        if (p.vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx > 0 ? (mx - mn) / Math.max(1, mx) : 0; f *= 1 + p.vib / 100 * (1 - Math.min(1, Math.max(0, s))); }
        if (f < 0) f = 0; r = Y + (r - Y) * f; g = Y + (g - Y) * f; b = Y + (b - Y) * f;
      }
      if (p.vig) { const d = Math.hypot(x - cx, y - cy) / rmax, k = 1 - p.vig / 100 * d * d * 1.2; if (p.vig > 0) { r *= k; g *= k; b *= k; } else { const t = -p.vig / 100 * d * d * 1.2; r += (255 - r) * t; g += (255 - g) * t; b += (255 - b) * t; } }
      px[i] = clamp(r); px[i + 1] = clamp(g); px[i + 2] = clamp(b);
    }
    if (p.sharp > 0) {
      const src = new Uint8ClampedArray(px), a = p.sharp / 100 * 1.6;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) { const bl = (src[i + c - 4] + src[i + c + 4] + src[i + c - W * 4] + src[i + c + W * 4] + src[i + c] * 4) / 8; px[i + c] = clamp(src[i + c] + a * (src[i + c] - bl)); } }
    } else if (p.sharp < 0) {
      const src = new Uint8ClampedArray(px), a = -p.sharp / 100;
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) { const bl = (src[i + c - 4] + src[i + c + 4] + src[i + c - W * 4] + src[i + c + W * 4] + src[i + c] * 4) / 8; px[i + c] = src[i + c] + a * (bl - src[i + c]); } }
    }
  }
  const loadImg = url => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = url; });
  A['bmp.adjust'] = async () => {
    const doc = SD.doc(), imgs = SD.selObjs().filter(x => x.type === 'image'); if (!imgs.length) { SD.toast('Bitte zuerst ein Bitmap auswählen.'); return; }
    const im0 = await loadImg(doc.assets[imgs[0].asset]); if (!im0) return;
    const k = Math.min(1, 420 / Math.max(im0.naturalWidth, im0.naturalHeight)), pw = Math.max(1, Math.round(im0.naturalWidth * k)), ph = Math.max(1, Math.round(im0.naturalHeight * k));
    const base = document.createElement('canvas'); base.width = pw; base.height = ph; const bc = base.getContext('2d', { willReadFrequently: true }); bc.drawImage(im0, 0, 0, pw, ph);
    const baseData = bc.getImageData(0, 0, pw, ph);
    const prev = document.createElement('canvas'); prev.width = pw; prev.height = ph; prev.style.cssText = 'max-width:100%;max-height:100%'; const pc = prev.getContext('2d');
    const ori = document.createElement('canvas'); ori.width = pw; ori.height = ph; ori.style.cssText = 'max-width:100%;max-height:100%'; ori.getContext('2d').putImageData(baseData, 0, 0);
    const box = 'flex:1;height:250px;border:1px solid #bbb;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/16px 16px;display:flex;align-items:center;justify-content:center;overflow:hidden';
    const P = Object.assign({}, DEF), rows = [], sliders = {};
    const render = () => { const d = new ImageData(new Uint8ClampedArray(baseData.data), pw, ph); adjust(d.data, pw, ph, P); pc.putImageData(d, 0, 0); };
    let raf = 0; const sched = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(render); };
    for (const [key, name] of LAB) {
      const rg = h('input', { type: 'range', min: -100, max: 100, value: 0, style: 'flex:1' }), val = h('span', { class: 'pu', style: 'width:34px;text-align:right' }, '0');
      rg.addEventListener('input', () => { P[key] = +rg.value; val.textContent = rg.value; sched(); });
      rg.addEventListener('dblclick', () => { rg.value = 0; P[key] = 0; val.textContent = '0'; sched(); });
      sliders[key] = [rg, val];
      rows.push(SD.row(name, h('span', { style: 'display:flex;align-items:center;gap:8px;flex:1' }, rg, val)));
    }
    const reset = h('button', { onclick: () => { for (const key in DEF) { P[key] = 0; sliders[key][0].value = 0; sliders[key][1].textContent = '0'; } sched(); } }, 'Zurücksetzen');
    const body = h('div', { style: 'display:flex;flex-direction:column;gap:6px' },
      h('div', { style: 'display:flex;gap:10px' }, h('div', { style: 'flex:1' }, h('div', { class: 'pu' }, 'Vorher'), h('div', { style: box }, ori)), h('div', { style: 'flex:1' }, h('div', { class: 'pu' }, 'Nachher'), h('div', { style: box }, prev))),
      ...rows, h('div', { class: 'pu' }, 'Doppelklick auf einen Regler setzt ihn zurück.'), reset);
    SD.dialog({
      title: 'Bitmap anpassen', width: 640, body,
      buttons: [{ label: 'Abbrechen' }, { label: 'OK', primary: true, onclick: async () => {
        if (!Object.keys(P).some(key => P[key])) return;
        let n = 0;
        for (const o of imgs) {
          const im = await loadImg(doc.assets[o.asset]); if (!im) continue;
          const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
          const d = c.getImageData(0, 0, cv.width, cv.height); adjust(d.data, cv.width, cv.height, P); c.putImageData(d, 0, 0);
          const id = 'a' + U.uid(); doc.assets[id] = cv.toDataURL('image/png'); o.asset = id; n++;
        }
        if (n) SD.commit('Bitmap anpassen');
      } }]
    });
    render();
  };
})(window.SD);
