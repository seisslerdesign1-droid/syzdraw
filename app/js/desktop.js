/* Nur in der installierten Desktop-Version aktiv (Electron): Dateien per Doppelklick / "Öffnen mit" laden */
(function () {
  const d = window.syzDesktop; if (!d) return;
  const st = document.createElement('style');
  st.textContent = '#titlebar{display:none!important}#app{grid-template-rows:auto auto auto auto 1fr auto auto auto!important}';
  document.head.appendChild(st);
  window.addEventListener('beforeunload', e => e.stopImmediatePropagation(), true); /* sonst blockiert die Browser-Abfrage das Schließen */
  d.onCloseRequest(() => SD.confirmAppClose(() => d.closeNow()));
  d.onOpenFile(async f => {
    try { await SD.IO.openFile(new File([f.data], f.name)); }
    catch (e) { console.error(e); SD.toast && SD.toast('Datei konnte nicht geöffnet werden: ' + e.message); }
  });
})();
/* Bau mit Release */
