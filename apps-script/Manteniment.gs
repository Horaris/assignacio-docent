/**
 * Tasques de manteniment de l'estructura del full. Les executa el PROPIETARI del full
 * des de l'editor d'Apps Script (selecciona la funció i prem "Executar").
 */

/**
 * Mou les columnes "Darrera modificació", "Modificat per" i "Versió" al final de cada pestanya
 * (ID i Actiu es queden al principi). No esborra ni canvia cap dada: només canvia l'ordre de
 * les columnes. Les validacions i caselles es mouen amb la columna.
 * Es pot executar més d'un cop: si ja estan al final, no fa res.
 */
function moureColumnesControl() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var finals = COLS_FINAL.map(function (c) { return c.nom; });
    Object.keys(ESQUEMA).forEach(function (nom) {
      if (!ESQUEMA[nom].comunes) return;
      var sh = ss.getSheetByName(nom);
      if (!sh) { Logger.log('No hi ha la pestanya ' + nom + ' (s\'omet)'); return; }
      finals.forEach(function (col) {
        var cap = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (c) { return String(c).trim(); });
        var j = cap.indexOf(col);
        if (j < 0) { Logger.log(nom + ': no hi ha la columna "' + col + '"'); return; }
        sh.moveColumns(sh.getRange(1, j + 1, 1, 1), sh.getLastColumn() + 1);
      });
      Logger.log(nom + ': columnes de control al final');
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}
