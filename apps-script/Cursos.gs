/**
 * Cursos: un full mestre (on viu aquest Apps Script) amb la llista de cursos, els correus i permisos,
 * i un full de Google per a cada curs amb totes les dades d'aquell curs.
 *
 * Full mestre → pestanyes:
 *   Cursos   : ID, Curs, Full, Estat, Per defecte, Visible al professorat, Curs d'origen, Creat, Darrera modificació, Modificat per, Versió
 *   Correus  : els rols i permisos (abans era al full del curs)
 *   Registre : creació i esborrat de cursos
 *
 * Si el full on viu l'script NO té la pestanya "Cursos", l'app funciona com sempre amb un sol full (compatibilitat).
 */

var PESTANYES_MESTRE = ['Cursos', 'Correus'];
var ESTATS_CURS = ['En preparació', 'Actiu', 'Tancat'];
var CAP_CURSOS = ['ID', 'Curs', 'Full', 'Estat', 'Per defecte', 'Visible al professorat', 'Curs d\'origen', 'Creat', 'Darrera modificació', 'Modificat per', 'Versió'];
/** Pestanyes que comencen buides en un curs nou. */
var BUIDES_CURS_NOU = ['Blocs', 'Altres sessions', 'Substitucions', 'Disponibilitat', 'Registre'];
/** Accions que no escriuen dades del curs (permeses als cursos tancats). */
var ACCIONS_LECTURA = ['sessio', 'dades', 'pestanya', 'registre', 'presencia', 'exportaDepartament', 'cursos', 'nouCurs', 'esborraCurs', 'desaCurs'];

var CURS_ = null;       // curs d'aquesta petició: { ID, Curs, Full, Estat, ..., ss }
var MESTRE_ = undefined;

/* ---------------- On és cada pestanya ---------------- */

function mestre_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function teMestre_() {
  if (MESTRE_ === undefined) MESTRE_ = !!mestre_().getSheetByName('Cursos');
  return MESTRE_;
}
/** Full de Google del curs d'aquesta petició (sense full mestre, el mateix full de sempre). */
function llibre_() {
  if (!teMestre_()) return mestre_();
  if (!CURS_) throw errorPublic_('No hi ha cap curs triat.', 'curs');
  if (!CURS_.ss) {
    try { CURS_.ss = SpreadsheetApp.openById(CURS_.Full); }
    catch (e) { throw errorPublic_('No es pot obrir el full del curs ' + CURS_.Curs + '. Comprova a la pestanya Cursos del full mestre que l\'enllaç és correcte.', 'curs'); }
  }
  return CURS_.ss;
}
/** Correus i Cursos són al full mestre; la resta, al full del curs. */
function llibrePer_(nom) {
  if (teMestre_() && PESTANYES_MESTRE.indexOf(nom) >= 0 && mestre_().getSheetByName(nom)) return mestre_();
  return llibre_();
}

/* ---------------- Llista de cursos ---------------- */

function llegirCursos_() {
  if (!teMestre_()) return [];
  var sh = mestre_().getSheetByName('Cursos'), v = sh.getDataRange().getValues(), cap = capcalera_(v), out = [];
  for (var i = 1; i < v.length; i++) {
    var o = filaObjecte_(cap, v[i]);
    if (!o.ID || !o.Full) continue;
    o._fila = i + 1;
    o.Full = idDeFull_(o.Full);
    ['Per defecte', 'Visible al professorat'].forEach(function (k) { o[k] = o[k] === true || String(o[k]).toLowerCase() === 'true'; });
    o.Estat = ESTATS_CURS.indexOf(o.Estat) >= 0 ? o.Estat : 'Actiu';
    o.Curs = String(o.Curs);
    out.push(o);
  }
  return out.sort(function (a, b) { return String(b.Curs).localeCompare(String(a.Curs)); });
}
/** Accepta l'ID o l'enllaç sencer del full. */
function idDeFull_(x) {
  var m = String(x || '').match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  return m ? m[1] : String(x || '').trim();
}
function cursPerDefecte_(cursos) {
  return cursos.filter(function (c) { return c['Per defecte']; })[0] || cursos.filter(function (c) { return c.Estat === 'Actiu'; })[0] || cursos[0] || null;
}

/** Abans d'autenticar: tria el curs demanat o el per defecte. */
function preparaCurs_(demanat) {
  if (!teMestre_()) { CURS_ = null; return; }
  var cursos = llegirCursos_();
  if (!cursos.length) throw errorPublic_('El full mestre no té cap curs a la pestanya Cursos.', 'curs');
  CURS_ = (demanat && cursos.filter(function (c) { return c.ID === demanat || c.Curs === demanat; })[0]) || cursPerDefecte_(cursos);
  CURS_._demanat = !!demanat && (CURS_.ID === demanat || CURS_.Curs === demanat);
  CURS_._tots = cursos;
}

/** Qui pot entrar a cada curs. */
function potVeureCurs_(u, c) {
  if (te_(u, 'Administrador')) return true;
  if (te_(u, 'Equip directiu') || te_(u, 'Cap de departament') || te_(u, 'Coordinació')) return true;
  return c['Visible al professorat'] === true;   // professorat
}

/**
 * Després d'autenticar: comprova l'accés al curs. Si el professorat no hi té accés i no l'ha triat ell,
 * passa al curs visible més recent. Retorna l'usuari (recalculat si s'ha canviat de curs).
 */
function comprovaCurs_(u, accio, token, suplanta) {
  if (!teMestre_()) return u;
  if (!potVeureCurs_(u, CURS_)) {
    var alt = CURS_._tots.filter(function (c) { return c['Visible al professorat']; })[0];
    if (CURS_._demanat || !alt) throw errorPublic_('No tens accés al curs ' + CURS_.Curs + '.', 'curs');
    var tots = CURS_._tots;
    CURS_ = alt; CURS_._tots = tots;
    var nom = u.nom, real = u.real, nomReal = u.nomReal, suplantat = u.suplantat;
    u = rolsDe_(suplantat || u.email);
    u.nom = nom; if (real) { u.real = real; u.nomReal = nomReal; u.suplantat = suplantat; }
    if (!u.rols.length) throw errorPublic_('El correu ' + u.email + ' no té accés a l\'aplicació en aquest curs.', 'sense_rol');
  }
  if (ACCIONS_LECTURA.indexOf(accio) < 0 && CURS_.Estat === 'Tancat' && !te_(u, 'Administrador'))
    throw errorPublic_('El curs ' + CURS_.Curs + ' està tancat: només es pot consultar.', 'curs_tancat');
  return u;
}

/** Informació dels cursos per a l'app. */
function infoCursos_(u) {
  if (!teMestre_()) return { curs: { ID: '', Curs: String(configuracio_('curs_actiu', '') || ''), Estat: 'Actiu' }, cursos: [], mestre: false };
  var pub = function (c) {
    var o = { ID: c.ID, Curs: c.Curs, Estat: c.Estat, 'Per defecte': c['Per defecte'], 'Visible al professorat': c['Visible al professorat'], "Curs d'origen": c["Curs d'origen"] || '' };
    if (te_(u, 'Administrador')) o.url = 'https://docs.google.com/spreadsheets/d/' + c.Full + '/edit';
    return o;
  };
  return { curs: pub(CURS_), cursos: CURS_._tots.filter(function (c) { return potVeureCurs_(u, c); }).map(pub), mestre: true,
    urlMestre: te_(u, 'Administrador') ? mestre_().getUrl() : null };
}

/* ---------------- Gestió de cursos (administrador) ---------------- */

function nomesAdmin_(u) { if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot gestionar els cursos.', 'permis'); }
function calMestre_() { if (!teMestre_()) throw errorPublic_('Primer cal posar l\'Apps Script al full mestre (amb la pestanya Cursos).', 'curs'); }
function registraMestre_(u, accio, id, abans, despres) {
  try {
    var sh = mestre_().getSheetByName('Registre'); if (!sh) return;
    sh.appendRow([new Date(), u.real || u.email || '', u.real ? (u.suplantat || u.email) : '', (u.rols || []).join(', '), accio, 'Cursos', id || '',
      abans == null ? '' : String(abans), despres == null ? '' : String(despres)]);
  } catch (e) { console.error(e); }
}

/**
 * Crea un curs nou copiant el full d'un altre curs.
 * params: { curs: '2027-2028', origen: ID del curs (per defecte, el que s'està mirant) }
 */
function nouCurs_(u, p) {
  nomesAdmin_(u); calMestre_();
  var nom = String(p.curs || '').trim();
  if (!/^\d{4}-\d{4}$/.test(nom) || Number(nom.slice(5)) !== Number(nom.slice(0, 4)) + 1) throw errorPublic_('El curs ha de tenir el format 2027-2028.', 'valor');
  var cursos = llegirCursos_();
  if (cursos.some(function (c) { return c.Curs === nom; })) throw errorPublic_('Ja existeix el curs ' + nom + '.', 'valor');
  var origen = cursos.filter(function (c) { return c.ID === p.origen; })[0] || CURS_;
  if (!origen) throw errorPublic_('Tria de quin curs es copia.', 'valor');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var id, fitxer;
  try {
    var carpeta = DriveApp.getFileById(mestre_().getId()).getParents();
    carpeta = carpeta.hasNext() ? carpeta.next() : DriveApp.getRootFolder();
    fitxer = DriveApp.getFileById(origen.Full).makeCopy('Gestió horaris ' + nom, carpeta);
    var ss = SpreadsheetApp.openById(fitxer.getId());
    preparaFullCursNou_(ss, nom);

    var sh = mestre_().getSheetByName('Cursos'), v = sh.getDataRange().getValues(), cap = capcalera_(v), existents = {};
    for (var i = 1; i < v.length; i++) existents[String(v[i][0])] = true;
    var n = 1; while (existents['CUR-' + ('000' + n).slice(-3)]) n++;
    id = 'CUR-' + ('000' + n).slice(-3);
    var fila = { 'ID': id, 'Curs': nom, 'Full': fitxer.getId(), 'Estat': 'En preparació', 'Per defecte': false, 'Visible al professorat': false,
      "Curs d'origen": origen.ID, 'Creat': new Date(), 'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 };
    sh.appendRow(cap.map(function (c) { return c in fila ? fila[c] : ''; }));
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registraMestre_(u, 'Curs nou', id, origen.Curs, nom + ' · ' + fitxer.getUrl());
  MESTRE_ = undefined;
  CURS_._tots = llegirCursos_();
  return infoCursos_(u);
}

/** Deixa el full copiat a punt per al curs nou. */
function preparaFullCursNou_(ss, nom) {
  BUIDES_CURS_NOU.forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).clearContent();
  });
  var correus = ss.getSheetByName('Correus');                 // els permisos són al full mestre
  if (correus && ss.getSheets().length > 1) ss.deleteSheet(correus);
  // Configuració: curs i data d'inici
  var cfg = ss.getSheetByName('Configuració');
  if (cfg) {
    var v = cfg.getDataRange().getValues(), cap = capcalera_(v), jV = cap.indexOf('Valor');
    for (var i = 1; i < v.length; i++) {
      if (v[i][0] === 'curs_actiu') cfg.getRange(i + 1, jV + 1).setNumberFormat('@').setValue(nom);
      if (v[i][0] === 'data_inici_curs') cfg.getRange(i + 1, jV + 1).setNumberFormat('@').setValue(nom.slice(0, 4) + '-09-01');
    }
  }
  // Departaments: ni publicats ni bloquejats
  var dep = ss.getSheetByName('Departaments');
  if (dep && dep.getLastRow() > 1) {
    var cd = capcalera_(dep.getRange(1, 1, 1, dep.getLastColumn()).getValues());
    ['Publicat al professorat', 'Edició bloquejada'].forEach(function (c) {
      var j = cd.indexOf(c); if (j >= 0) dep.getRange(2, j + 1, dep.getLastRow() - 1, 1).setValue(false);
    });
  }
  // Professorat: continuïtat per confirmar (els definitius continuen)
  posaContinuitat_(ss, true);
  SpreadsheetApp.flush();
}

/** Columna "Continuïtat" del professorat: la crea si cal i la torna a l'estat inicial. */
function posaContinuitat_(ss, reinicia) {
  var sh = ss.getSheetByName('Professorat'); if (!sh) return;
  var cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()), j = cap.indexOf('Continuïtat');
  if (j < 0) {
    var abans = cap.indexOf('Darrera modificació');
    if (abans >= 0) { sh.insertColumnBefore(abans + 1); j = abans; }
    else { j = cap.length; }
    sh.getRange(1, j + 1).setValue('Continuïtat').setFontWeight('bold');
    reinicia = true;
  }
  if (!reinicia || sh.getLastRow() < 2) return;
  var n = sh.getLastRow() - 1, jS = cap.indexOf('Situació');
  var sit = jS >= 0 ? sh.getRange(2, jS + 1, n, 1).getValues() : [];
  sh.getRange(2, j + 1, n, 1).setValues(sit.length ? sit.map(function (r) { return [String(r[0]).trim() === 'D' ? 'Continua' : 'Pendent de confirmar']; })
    : Array.apply(null, Array(n)).map(function () { return ['Pendent de confirmar']; }));
  sh.getRange(2, j + 1, n, 1).setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(LLISTES['Continuïtat'], true).setAllowInvalid(false).build());
}

/** Esborra un curs en preparació (el full va a la paperera) per poder-lo tornar a crear. params: { id } */
function esborraCurs_(u, p) {
  nomesAdmin_(u); calMestre_();
  var c = llegirCursos_().filter(function (x) { return x.ID === p.id; })[0];
  if (!c) throw errorPublic_('Aquest curs ja no existeix.', 'no_trobat');
  if (c.Estat !== 'En preparació') throw errorPublic_('Només es pot esborrar un curs en preparació. Passa\'l primer a «En preparació» si de debò el vols esborrar.', 'valor');
  if (c['Per defecte']) throw errorPublic_('No es pot esborrar el curs per defecte. Tria\'n un altre per defecte primer.', 'valor');
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    try { DriveApp.getFileById(c.Full).setTrashed(true); } catch (e) { /* ja no hi és o no es pot: només es treu de la llista */ }
    mestre_().getSheetByName('Cursos').deleteRow(c._fila);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registraMestre_(u, 'Curs esborrat', c.ID, c.Curs, 'Full a la paperera');
  var tots = llegirCursos_();
  if (CURS_ && CURS_.ID === c.ID) CURS_ = cursPerDefecte_(tots);
  CURS_._tots = tots;
  return infoCursos_(u);
}

/** Estat, curs per defecte i visibilitat per al professorat. params: { id, Estat?, 'Per defecte'?, 'Visible al professorat'? } */
function desaCurs_(u, p) {
  nomesAdmin_(u); calMestre_();
  var sh = mestre_().getSheetByName('Cursos'), v = sh.getDataRange().getValues(), cap = capcalera_(v);
  var r = -1; for (var i = 1; i < v.length; i++) if (String(v[i][0]) === String(p.id)) r = i;
  if (r < 0) throw errorPublic_('Aquest curs ja no existeix.', 'no_trobat');
  var abans = filaObjecte_(cap, v[r]), canvis = [];
  if ('Estat' in p) {
    if (ESTATS_CURS.indexOf(p.Estat) < 0) throw errorPublic_('Estat no vàlid.', 'valor');
    sh.getRange(r + 1, cap.indexOf('Estat') + 1).setValue(p.Estat); canvis.push('Estat: ' + p.Estat);
  }
  ['Per defecte', 'Visible al professorat'].forEach(function (k) {
    if (!(k in p)) return;
    var j = cap.indexOf(k); if (j < 0) return;
    if (k === 'Per defecte' && p[k] === true) for (var x = 1; x < v.length; x++) sh.getRange(x + 1, j + 1).setValue(false);
    sh.getRange(r + 1, j + 1).setValue(p[k] === true); canvis.push(k + ': ' + (p[k] === true ? 'sí' : 'no'));
  });
  ['Darrera modificació', 'Modificat per', 'Versió'].forEach(function (k, n) {
    var j = cap.indexOf(k); if (j < 0) return;
    sh.getRange(r + 1, j + 1).setValue(n === 0 ? new Date() : n === 1 ? (u.real || u.email) : (Number(abans['Versió']) || 0) + 1);
  });
  SpreadsheetApp.flush();
  registraMestre_(u, 'Curs modificat', p.id, abans.Curs, canvis.join(' · '));
  var tots = llegirCursos_();
  CURS_ = tots.filter(function (c) { return c.ID === (CURS_ && CURS_.ID); })[0] || cursPerDefecte_(tots);
  CURS_._tots = tots;
  return infoCursos_(u);
}

/* ---------------- Creació del full mestre (s'executa UNA vegada) ---------------- */

/**
 * Executa-la des de l'Apps Script del full actual ("Gestio horaris"). Crea (o completa, si ja n'hi ha) el full
 * "Gestió d'Horaris · Mestre" a la mateixa carpeta, amb les pestanyes Cursos, Correus i Registre.
 * Si n'hi ha més d'un amb aquest nom (d'execucions anteriors que van fallar), en deixa un i la resta van a la paperera.
 * Es pot executar tantes vegades com calgui: no duplica res.
 */
function creaFullMestre() {
  var NOM = 'Gestió d\'Horaris · Mestre';
  var CAP = ['ID', 'Curs', 'Full', 'Estat', 'Per defecte', 'Visible al professorat', 'Curs d\'origen', 'Creat', 'Darrera modificació', 'Modificat per', 'Versió'];
  var ESTATS = ['En preparació', 'Actiu', 'Tancat'];
  var actual = SpreadsheetApp.getActiveSpreadsheet();
  if (actual.getSheetByName('Cursos')) throw new Error('Aquest full ja és un full mestre: executa-la des del full del curs (Gestio horaris).');
  var pares = DriveApp.getFileById(actual.getId()).getParents();
  var carpeta = pares.hasNext() ? pares.next() : DriveApp.getRootFolder();

  // 1. Un sol full mestre: reaprofita el que hi hagi i llença els repetits
  var trobats = [], it = carpeta.getFilesByName(NOM);
  while (it.hasNext()) { var f = it.next(); if (!f.isTrashed()) trobats.push(f); }
  trobats.sort(function (a, b) { return a.getDateCreated() - b.getDateCreated(); });
  var m;
  if (trobats.length) {
    m = SpreadsheetApp.openById(trobats[0].getId());
    trobats.slice(1).forEach(function (f) { f.setTrashed(true); Logger.log('Repetit a la paperera: ' + f.getUrl()); });
    Logger.log('Reaprofito el full mestre que ja hi havia.');
  } else {
    m = SpreadsheetApp.create(NOM);
    DriveApp.getFileById(m.getId()).moveTo(carpeta);
    Logger.log('Full mestre nou creat.');
  }

  // 2. Cursos
  var curs = '2026-2027', cfg = actual.getSheetByName('Configuració');
  if (cfg) cfg.getDataRange().getValues().forEach(function (r) { if (r[0] === 'curs_actiu' && r[2]) curs = String(r[2]); });
  var sc = m.getSheetByName('Cursos');
  if (!sc) sc = m.insertSheet('Cursos', 0);
  if (sc.getLastRow() < 2) {
    sc.getRange(1, 1, 1, CAP.length).setValues([CAP]).setFontWeight('bold');
    sc.getRange(2, 1, 1, CAP.length).setValues([['CUR-001', '', actual.getId(), 'Actiu', true, true, '', new Date(), new Date(), Session.getActiveUser().getEmail(), 1]]);
    sc.getRange(2, 2).setNumberFormat('@').setValue(curs);
    try {
      sc.getRange(2, 4, 100, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ESTATS, true).build());
      sc.getRange(2, 5, 100, 2).insertCheckboxes();
      sc.getRange(2, 5, 1, 2).setValues([[true, true]]);
    } catch (e) { Logger.log('Avís (format de Cursos): ' + e.message); }
    sc.setFrozenRows(1);
  }
  Logger.log('Pestanya Cursos a punt (curs ' + curs + ').');

  // 3. Correus (rols i permisos)
  var co = actual.getSheetByName('Correus');
  if (!co) Logger.log('ATENCIÓ: el full actual no té cap pestanya "Correus".');
  else if (!m.getSheetByName('Correus')) {
    var nova;
    try { nova = co.copyTo(m); nova.setName('Correus'); }
    catch (e) {
      Logger.log('No s\'ha pogut copiar amb format (' + e.message + '): copio només els valors.');
      if (nova) { try { m.deleteSheet(nova); } catch (e2) { /* res */ } }
      nova = m.insertSheet('Correus');
      var v = co.getDataRange().getValues();
      if (v.length) nova.getRange(1, 1, v.length, v[0].length).setValues(v);
      nova.getRange(1, 1, 1, v[0].length).setFontWeight('bold');
      nova.setFrozenRows(1);
    }
  }
  Logger.log('Pestanya Correus a punt.');

  // 4. Registre
  if (!m.getSheetByName('Registre')) {
    var reg = actual.getSheetByName('Registre'), sr = m.insertSheet('Registre');
    if (reg && reg.getLastColumn()) sr.getRange(1, 1, 1, reg.getLastColumn()).setValues(reg.getRange(1, 1, 1, reg.getLastColumn()).getValues()).setFontWeight('bold');
    else sr.getRange(1, 1, 1, 9).setValues([['Data', 'Usuari', 'Suplantat', 'Rols', 'Acció', 'Pestanya', 'ID', 'Abans', 'Després']]).setFontWeight('bold');
    sr.setFrozenRows(1);
  }
  Logger.log('Pestanya Registre a punt.');

  // 5. Treu les pestanyes buides que no calen ("Full 1"…)
  m.getSheets().forEach(function (sh) {
    if (['Cursos', 'Correus', 'Registre'].indexOf(sh.getName()) < 0 && sh.getLastRow() === 0 && m.getSheets().length > 1) m.deleteSheet(sh);
  });

  Logger.log('FET. Full mestre: ' + m.getUrl());
  Logger.log('CLIENT_ID (copia\'l a les propietats de l\'script del full mestre): ' + PropertiesService.getScriptProperties().getProperty('CLIENT_ID'));
}

/* ---------------- Fase 3: heretar del curs anterior ---------------- */

/** Pot editar l'assignació d'aquest departament? (mateixes regles que els blocs) */
function comprovaEdicioDep_(u, dep) {
  if (potArea_(u, 'Blocs')) return;
  if (!te_(u, 'Cap de departament') || u.departaments.indexOf(dep) < 0)
    throw errorPublic_('Només pots copiar l\'assignació del teu departament.', 'permis');
  if (depBloquejatPerPersona_(u, dep)) throw errorPublic_('L\'administrador t\'ha bloquejat l\'edició del departament ' + dep + '.', 'bloquejat');
  var d = llegirPestanya_('Departaments').files.filter(function (f) { return f.ID === dep; })[0];
  if (d && d['Edició bloquejada'] === true) throw errorPublic_('L\'administrador ha bloquejat l\'edició del departament ' + dep + '.', 'bloquejat');
}
function cursOrigen_() {
  calMestre_();
  var id = CURS_ && CURS_["Curs d'origen"];
  var o = id ? llegirCursos_().filter(function (c) { return c.ID === id; })[0] : null;
  if (!o) throw errorPublic_('Aquest curs no té cap curs anterior d\'on copiar.', 'curs');
  return o;
}
/** Llegeix una pestanya d'un altre full de curs (sense canviar el curs de la petició). */
function llegirDeCurs_(c, nom) {
  var desat = CURS_;
  CURS_ = c; c.ss = c.ss || SpreadsheetApp.openById(c.Full);
  try { return llegirPestanya_(nom).files; } finally { CURS_ = desat; }
}

/**
 * Copia els blocs d'un departament del curs anterior al curs actual, com a punt de partida.
 * Només si el departament encara no té cap bloc. Sense dia ni hora. Els docents que no continuen queden sense docent.
 * params: { departament }
 */
function copiaAssignacio_(u, p) {
  var dep = String(p.departament || '');
  if (!dep) throw errorPublic_('Tria el departament.', 'valor');
  comprovaEdicioDep_(u, dep);
  var origen = cursOrigen_();
  var mpg = {}, sh, valors, cap;
  llegirPestanya_('Mòduls per grup').files.forEach(function (f) { if (f.Actiu !== false) mpg[f.Grup + '|' + f['Mòdul']] = f.Departament; });
  var docents = {}, espais = {};
  llegirPestanya_('Professorat').files.forEach(function (f) { if (f.Actiu !== false && f['Acrònim'] && f['Continuïtat'] !== 'No continua') docents[String(f['Acrònim'])] = true; });
  llegirPestanya_('Espais').files.forEach(function (f) { if (f.Actiu !== false) espais[String(f.ID)] = true; });
  var vells = llegirDeCurs_(origen, 'Blocs').filter(function (b) { return b.Actiu !== false && mpg[b.Grup + '|' + b['Mòdul']] === dep; });
  if (!vells.length) throw errorPublic_('Al curs ' + origen.Curs + ' no hi ha cap bloc del departament ' + dep + ' que encaixi amb els grups i mòduls d\'aquest curs.', 'valor');
  var n = 0, sense = 0, aulesFora = 0, id0;
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    sh = full_('Blocs'); valors = sh.getDataRange().getValues(); cap = capcalera_(valors);
    var iId = cap.indexOf('ID'), existents = {}, jaHiHa = false;
    for (var i = 1; i < valors.length; i++) {
      existents[String(valors[i][iId])] = true;
      var o = filaObjecte_(cap, valors[i]);
      if (o.ID && o.Actiu !== false && mpg[o.Grup + '|' + o['Mòdul']] === dep) jaHiHa = true;
    }
    if (jaHiHa) throw errorPublic_('El departament ' + dep + ' ja té blocs en aquest curs. Només es pot copiar quan està buit.', 'valor');
    var ara = new Date(), files = [];
    vells.forEach(function (b) {
      var nou = {};
      cap.forEach(function (c) { nou[c] = b[c] === undefined ? '' : b[c]; });
      var id = idAutomatic_('Blocs', {}, existents); existents[id] = true; if (!id0) id0 = id;
      nou.ID = id; nou.Actiu = true;
      ['Dia', 'Inici', 'Final', 'Fix'].forEach(function (k) { if (k in nou) nou[k] = k === 'Fix' ? false : ''; });
      ['Docent 1', 'Docent 2'].forEach(function (k) { if (nou[k] && !docents[String(nou[k])]) { nou[k] = ''; sense++; } });
      ['Espais 1', 'Espais 2'].forEach(function (k) {
        if (!nou[k]) return;
        var ok = String(nou[k]).split(/[;,]/).map(function (x) { return x.trim(); }).filter(function (x) { return x && espais[x]; });
        if (ok.length !== String(nou[k]).split(/[;,]/).filter(function (x) { return x.trim(); }).length) aulesFora++;
        nou[k] = ok.join('; ');
      });
      nou['Darrera modificació'] = ara; nou['Modificat per'] = u.real || u.email; nou['Versió'] = 1;
      files.push(cap.map(function (c) { return c in nou ? nou[c] : ''; }));
      n++;
    });
    var primera = sh.getLastRow() + 1;
    ['Dia', 'Inici', 'Final', 'Espais 1', 'Espais 2'].forEach(function (k) { var j = cap.indexOf(k); if (j >= 0) sh.getRange(primera, j + 1, files.length, 1).setNumberFormat('@'); });
    sh.getRange(primera, 1, files.length, cap.length).setValues(files);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Assignació copiada del curs ' + origen.Curs, 'Blocs', dep, '', n + ' blocs (des de ' + id0 + ')' + (sense ? ' · ' + sense + ' docents que no continuen, sense docent' : ''));
  return { copiats: n, senseDocent: sense, aulesTretes: aulesFora, origen: origen.Curs, pestanya: dadesPestanya_(u, 'Blocs', false) };
}

/** Proves: esborra tots els blocs d'un departament del curs actual (només administrador, curs en preparació). params: { departament } */
function buidaDepartament_(u, p) {
  nomesAdmin_(u); calMestre_();
  if (CURS_.Estat !== 'En preparació') throw errorPublic_('Només es pot buidar un departament en un curs en preparació.', 'valor');
  var dep = String(p.departament || ''), mpg = {}, n = 0;
  llegirPestanya_('Mòduls per grup').files.forEach(function (f) { mpg[f.Grup + '|' + f['Mòdul']] = f.Departament; });
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var sh = full_('Blocs'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
    for (var i = valors.length - 1; i >= 1; i--) {
      var o = filaObjecte_(cap, valors[i]);
      if (o.ID && mpg[o.Grup + '|' + o['Mòdul']] === dep) { sh.deleteRow(i + 1); n++; }
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Departament buidat (proves)', 'Blocs', dep, n + ' blocs', '');
  return { esborrats: n, pestanya: dadesPestanya_(u, 'Blocs', false) };
}

/** Continuïtat del professorat al curs nou. params: { acronims: [...], valor: 'Continua' | 'Pendent de confirmar' | 'No continua' } */
function desaContinuitat_(u, p) {
  var valor = String(p.valor || '');
  if (LLISTES['Continuïtat'].indexOf(valor) < 0) throw errorPublic_('Valor no vàlid.', 'valor');
  var acr = {}; (p.acronims || []).forEach(function (a) { acr[String(a)] = true; });
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  var n = 0;
  try {
    posaContinuitat_(llibre_(), false);
    var sh = full_('Professorat'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
    var jC = cap.indexOf('Continuïtat'), jA = cap.indexOf('Acrònim'), jD = cap.indexOf('Departament');
    for (var i = 1; i < valors.length; i++) {
      var a = String(valors[i][jA]);
      if (!acr[a]) continue;
      if (!potArea_(u, 'Professorat')) comprovaEdicioDep_(u, String(valors[i][jD]));
      if (valors[i][jC] === valor) continue;
      sh.getRange(i + 1, jC + 1).setValue(valor);
      marcaControl_(sh, cap, i + 1, u, (Number(filaObjecte_(cap, valors[i])['Versió']) || 0) + 1);
      n++;
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Continuïtat: ' + valor, 'Professorat', '', '', n + ' docents: ' + Object.keys(acr).join(', ').slice(0, 300));
  return { canviats: n, pestanya: dadesPestanya_(u, 'Professorat', false) };
}

/** Proves: torna la continuïtat a l'estat inicial (definitius «Continua», la resta «Pendent»). Només administrador. */
function reiniciaContinuitat_(u) {
  nomesAdmin_(u); calMestre_();
  if (CURS_.Estat !== 'En preparació') throw errorPublic_('Només es pot reiniciar en un curs en preparació.', 'valor');
  posaContinuitat_(llibre_(), true);
  SpreadsheetApp.flush();
  registrar_(u, 'Continuïtat reiniciada (proves)', 'Professorat', '', '', '');
  return { pestanya: dadesPestanya_(u, 'Professorat', false) };
}
