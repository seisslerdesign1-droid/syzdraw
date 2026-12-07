'use strict';
/* SyzDraw – Hilfslinien: aus den Linealen ziehen, verschieben, zurück ins Lineal ziehen zum Löschen */
(function (SD) {
  const U = SD.U, R = SD.R, S = SD.S;
  S.showGuides = true; S.snap.guides = true;
  R.renderGuides = function (D, page) {
    const g = R.svg.querySelector('#guides'); if (!g) return;
    if (!S.showGuides || !(page.guides || []).length) { g.innerHTML = ''; return; }
    const z = D.view.z;
    g.innerHTML = page.guides.map(q => q.o === 'v'
      ? `<line x1="${q.pos}" y1="-100000" x2="${q.pos}" y2="100000" stroke="#18b5d8" stroke-width="${1 / z}" stroke-dasharray="${4 / z} ${3 / z}"/>`
      : `<line x1="-100000" y1="${q.pos}" x2="100000" y2="${q.pos}" stroke="#18b5d8" stroke-width="${1 / z}" stroke-dasharray="${4 / z} ${3 / z}"/>`).join('');
  };
  function drag(guide, page, fromRuler) {
    const rect = () => R.svg.getBoundingClientRect();
    const move = e => {
      const r = rect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const p = R.evtPt(e); let pos = guide.o === 'v' ? p[0] : p[1];
      if (S.snap.grid) pos = Math.round(pos / S.grid.size) * S.grid.size;
      guide.pos = pos; guide._out = !inside; SD.refresh();
    };
    const up = () => {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up);
      if (guide._out) { const i = page.guides.indexOf(guide); if (i >= 0) page.guides.splice(i, 1); }
      delete guide._out; SD.commit(fromRuler ? 'Hilfslinie' : 'Hilfslinie verschieben');
    };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up);
  }
  SD.initGuides = function () {
    const mk = (id, kind) => {
      const el = document.getElementById(id);
      el.addEventListener('pointerdown', e => {
        if (!SD.cur()) return; e.preventDefault();
        const page = SD.page(); page.guides = page.guides || [];
        const p = R.evtPt(e), g = { o: kind, pos: kind === 'v' ? p[0] : p[1] }; page.guides.push(g); S.showGuides = true; drag(g, page, true);
      });
    };
    mk('rulerH', 'h'); mk('rulerV', 'v');
    R.svg.addEventListener('pointerdown', e => {
      if (!S.showGuides || !SD.cur() || e.button !== 0 || (e.target.closest && e.target.closest('[data-h]'))) return;
      const page = SD.page(), v = SD.cur().view, r = R.svg.getBoundingClientRect(); let best = null;
      (page.guides || []).forEach(g => { const d = Math.abs((g.o === 'v' ? g.pos * v.z + v.ox + r.left - e.clientX : g.pos * v.z + v.oy + r.top - e.clientY)); if (d < 4 && (!best || d < best[0])) best = [d, g]; });
      if (best && !SD.hitTop(e) && (S.tool === 'select' || S.tool === 'zoom' || S.tool === 'pan')) { e.stopImmediatePropagation(); e.preventDefault(); drag(best[1], page, false); }
    }, true);
  };
  /* Hilfslinien im Dokument speichern (page.guides gehört zur Seite) */
})(window.SD);
