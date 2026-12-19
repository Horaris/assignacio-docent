/* Gestió d'Horaris · Còpia de les dades al navegador (IndexedDB) per obrir l'app a l'instant.
 * En entrar es mostren les dades de l'última vegada i, mentrestant, es demanen les de debò al servidor.
 * Mai s'hi guarden dades personals (DNI, mòbil, naixement…): es treuen les columnes marcades com a sensibles.
 * Cada persona i curs té la seva còpia; en tancar la sessió s'esborren totes. */
(function () {
  'use strict';
  var BD = 'gho-memoria', MAGATZEM = 'dades', VERSIO_FORMAT = 1;

  function obre() {
    return new Promise(function (ok, ko) {
      if (!window.indexedDB) { ko(new Error('sense IndexedDB')); return; }
      var r = indexedDB.open(BD, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(MAGATZEM); };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { ko(r.error); };
    });
  }
  function op(mode, fn) {
    return obre().then(function (db) {
      return new Promise(function (ok, ko) {
        var tx = db.transaction(MAGATZEM, mode), st = tx.objectStore(MAGATZEM), res = fn(st);
        tx.oncomplete = function () { ok(res && res.result); db.close(); };
        tx.onerror = function () { ko(tx.error); db.close(); };
      });
    });
  }
  /** Treu les columnes sensibles de totes les pestanyes. */
  function senseSensibles(d) {
    var c = JSON.parse(JSON.stringify(d)), esq = c.esquema || {};
    Object.keys(c.pestanyes || {}).forEach(function (nom) {
      var sens = (esq[nom] || []).filter(function (x) { return x.sensible; }).map(function (x) { return x.nom; });
      if (!sens.length) return;
      var t = c.pestanyes[nom];
      t.columnes = t.columnes.filter(function (k) { return sens.indexOf(k) < 0; });
      t.files.forEach(function (f) { sens.forEach(function (k) { delete f[k]; }); });
    });
    return c;
  }
  window.MemoriaLocal = {
    desa: function (clau, d) {
      try { return op('readwrite', function (st) { return st.put({ v: VERSIO_FORMAT, desat: Date.now(), d: senseSensibles(d) }, clau); }).catch(function () {}); }
      catch (e) { return Promise.resolve(); }
    },
    llegeix: function (clau) {
      try {
        return op('readonly', function (st) { return st.get(clau); }).then(function (x) { return x && x.v === VERSIO_FORMAT ? x : null; }).catch(function () { return null; });
      } catch (e) { return Promise.resolve(null); }
    },
    esborraTot: function () { try { return op('readwrite', function (st) { return st.clear(); }).catch(function () {}); } catch (e) { return Promise.resolve(); } }
  };
})();
