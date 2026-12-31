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
/*
 * Estats del curs, en ordre:
 *   En preparació        només l'administrador i l'equip directiu el veuen i l'editen.
 *   Assignació de mòduls els caps assignen (i poden fer horaris); el professorat veu l'assignació del seu
 *                        departament si el cap la publica (xec «Assignació visible»). Cap horari visible.
 *   Horaris provisionals el professorat veu l'horari dels departaments on el cap ho ha marcat (amb la marca «Provisional!»).
 *   Horaris definitius   tot el professorat veu l'horari; el cap i l'equip directiu el poden ajustar per força major.
 *   Productiu            els caps ja no modifiquen els blocs: fan propostes que l'administrador valida.
 *   Tancat               només consulta.
 */
var ESTATS_CURS = ['En preparació', 'Assignació de mòduls', 'Horaris provisionals', 'Horaris definitius', 'Productiu', 'Tancat'];
var ESTATS_ANTICS = { 'Actiu': 'Productiu' };
var CAP_CURSOS = ['ID', 'Curs', 'Full', 'Estat', 'Per defecte', 'Visible al professorat', 'Curs d\'origen', 'Creat', 'Darrera modificació', 'Modificat per', 'Versió'];
/** Pestanyes que comencen buides en un curs nou. */
var BUIDES_CURS_NOU = ['Blocs', 'Altres sessions', 'Substitucions', 'Disponibilitat', 'Registre'];
/** Accions que no escriuen dades del curs (permeses als cursos tancats). */
var ACCIONS_LECTURA = ['sessio', 'dades', 'pestanya', 'registre', 'presencia', 'exportaDepartament', 'exportaEspais', 'cursos', 'nouCurs', 'esborraCurs', 'desaCurs', 'propostes'];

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
    o.Estat = ESTATS_ANTICS[o.Estat] || (ESTATS_CURS.indexOf(o.Estat) >= 0 ? o.Estat : 'Productiu');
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
  return cursos.filter(function (c) { return c['Per defecte']; })[0] || cursos.filter(function (c) { return c.Estat === 'Productiu'; })[0] || cursos[0] || null;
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
  if (te_(u, 'Administrador') || te_(u, 'Equip directiu')) return true;
  if (c.Estat === 'En preparació') return false;      // en preparació, ningú més no el veu
  if (esCursProves_(c)) { var a = accesProves_(c); return te_(u, 'Cap de departament') ? (a.veuCaps || a.veuProf) : a.veuProf; }
  return true;
}
/** Cursos de proves («2026-2027 (proves)»): per defecte, ni els caps ni el professorat no els veuen ni els editen,
 *  sigui quin sigui l'estat. L'administrador ho pot obrir a Cursos (columna «Accés proves»: veuCaps, editaCaps, veuProf, editaProf). */
var ACCES_PROVES = ['veuCaps', 'editaCaps', 'veuProf', 'editaProf'];
function esCursProves_(c) { return !!c && / \(proves\)$/.test(String(c.Curs || '')); }
function accesProves_(c) {
  var t = String((c && c['Accés proves']) || ''), o = {};
  ACCES_PROVES.forEach(function (k) { o[k] = t.split(/[,; ]+/).indexOf(k) >= 0; });
  return o;
}
/** En un curs de proves, qui no és administrador ni equip directiu només pot consultar si l'administrador no li ho ha obert. */
function potEditarProves_(u) {
  if (!esCursProves_(CURS_) || te_(u, 'Administrador') || te_(u, 'Equip directiu')) return true;
  var a = accesProves_(CURS_);
  return te_(u, 'Cap de departament') ? a.editaCaps : a.editaProf;
}

/**
 * Després d'autenticar: comprova l'accés al curs. Si el professorat no hi té accés i no l'ha triat ell,
 * passa al curs visible més recent. Retorna l'usuari (recalculat si s'ha canviat de curs).
 */
function comprovaCurs_(u, accio, token, suplanta) {
  if (!teMestre_()) return u;
  if (!potVeureCurs_(u, CURS_)) {
    var alt = CURS_._tots.filter(function (c) { return c.Estat === 'Productiu'; })[0] || CURS_._tots.filter(function (c) { return potVeureCurs_(u, c); })[0];
    // Si el curs demanat ja no és accessible (p. ex. ha tornat a «En preparació»), per consultar s'obre un altre curs;
    // per modificar, mai: el canvi aniria a un curs que no és el que l'usuari té a la pantalla.
    if (!alt || (CURS_._demanat && ACCIONS_LECTURA.indexOf(accio) < 0)) throw errorPublic_('No tens accés al curs ' + CURS_.Curs + '.', 'curs');
    var tots = CURS_._tots;
    CURS_ = alt; CURS_._tots = tots;
    var nom = u.nom, real = u.real, nomReal = u.nomReal, suplantat = u.suplantat;
    u = rolsDe_(suplantat || u.email);
    u.nom = nom; if (real) { u.real = real; u.nomReal = nomReal; u.suplantat = suplantat; }
    if (!u.rols.length) throw errorPublic_('El correu ' + u.email + ' no té accés a l\'aplicació en aquest curs.', 'sense_rol');
  }
  if (ACCIONS_LECTURA.indexOf(accio) < 0 && accio !== 'avisosLlegits' && !potEditarProves_(u))
    throw errorPublic_('El curs ' + CURS_.Curs + ' és de proves: només el pots consultar.', 'curs_tancat');
  if (ACCIONS_LECTURA.indexOf(accio) < 0 && CURS_.Estat === 'Tancat' && !te_(u, 'Administrador'))
    throw errorPublic_('El curs ' + CURS_.Curs + ' està tancat: només es pot consultar.', 'curs_tancat');
  return u;
}

/** Informació dels cursos per a l'app. */
function infoCursos_(u) {
  if (!teMestre_()) return { curs: { ID: '', Curs: String(configuracio_('curs_actiu', '') || ''), Estat: 'Productiu' }, cursos: [], mestre: false, estats: ESTATS_CURS };
  var pub = function (c) {
    var o = { ID: c.ID, Curs: c.Curs, Estat: c.Estat, 'Per defecte': c['Per defecte'], 'Visible al professorat': c['Visible al professorat'], "Curs d'origen": c["Curs d'origen"] || '' };
    if (esCursProves_(c)) { o.proves = true; o.accesProves = accesProves_(c); o.potEditar = c === CURS_ || c.ID === (CURS_ && CURS_.ID) ? potEditarProves_(u) : undefined; }
    if (te_(u, 'Administrador')) o.url = 'https://docs.google.com/spreadsheets/d/' + c.Full + '/edit';
    return o;
  };
  return { curs: pub(CURS_), cursos: CURS_._tots.filter(function (c) { return potVeureCurs_(u, c); }).map(pub), mestre: true, estats: ESTATS_CURS,
    propostesPendents: comptaPropostes_(u),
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
  var cursos = llegirCursos_();
  // Còpia de proves: una còpia exacta d'un curs (amb blocs, sessions i horaris) per provar-hi el motor; es diu «2026-2027 (proves)»
  var proves = p.proves === true;
  var origenP = proves ? (cursos.filter(function (c) { return c.ID === p.origen; })[0] || CURS_) : null;
  if (proves && (!origenP || / \(proves\)$/.test(origenP.Curs))) throw errorPublic_('Tria un curs que no sigui de proves.', 'valor');
  var nom = proves ? origenP.Curs + ' (proves)' : String(p.curs || '').trim();
  if (!proves && (!/^\d{4}-\d{4}$/.test(nom) || Number(nom.slice(5)) !== Number(nom.slice(0, 4)) + 1)) throw errorPublic_('El curs ha de tenir el format 2027-2028.', 'valor');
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
    if (proves) {                                               // es deixa tot igual; només es treuen els permisos (són al full mestre)
      var correus = ss.getSheetByName('Correus');
      if (correus && ss.getSheets().length > 1) ss.deleteSheet(correus);
    } else preparaFullCursNou_(ss, nom);
    copiaProteccions_(SpreadsheetApp.openById(origen.Full), ss);   // la còpia només deixa editar el propietari

    var sh = mestre_().getSheetByName('Cursos'), v = sh.getDataRange().getValues(), cap = capcalera_(v), existents = {};
    for (var i = 1; i < v.length; i++) existents[String(v[i][0])] = true;
    var n = 1; while (existents['CUR-' + ('000' + n).slice(-3)]) n++;
    id = 'CUR-' + ('000' + n).slice(-3);
    var fila = { 'ID': id, 'Curs': nom, 'Full': fitxer.getId(), 'Estat': 'En preparació', 'Per defecte': false, 'Visible al professorat': false,
      "Curs d'origen": origen.ID, 'Creat': new Date(), 'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 };
    sh.appendRow(cap.map(function (c) { return c in fila ? fila[c] : ''; }));
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registraMestre_(u, proves ? 'Curs de proves' : 'Curs nou', id, origen.Curs, nom + ' · ' + fitxer.getUrl());
  MESTRE_ = undefined;
  CURS_._tots = llegirCursos_();
  return infoCursos_(u);
}

/**
 * En copiar un full, les pestanyes protegides només les pot editar el propietari: s'hi tornen a posar els mateixos
 * editors que tenen al full d'origen (administradors de l'app), pestanya per pestanya. Torna quants s'han posat.
 */
function copiaProteccions_(origen, desti) {
  var editors = {}, n = 0;
  origen.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) {
    var sh = p.getRange().getSheet().getName();
    editors[sh] = p.getEditors().map(function (x) { return x.getEmail(); }).filter(Boolean);
  });
  desti.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) {
    var e = editors[p.getRange().getSheet().getName()];
    if (!e || !e.length) return;
    try { p.addEditors(e); n += e.length; } catch (err) { Logger.log('No s\'han pogut afegir editors a ' + p.getRange().getSheet().getName() + ': ' + err); }
  });
  return n;
}

/**
 * MANTENIMENT (l'executa el propietari dels fulls des de l'editor d'Apps Script: tria la funció i «Executar»).
 * Arregla els cursos creats abans d'aquesta versió: a cada full de curs hi posa els editors de les pestanyes protegides
 * del curs per defecte. Sense això, en un curs nou surt «Estás intentando editar una celda o un objeto protegidos».
 */
function reparaProteccionsCursos() {
  var cursos = llegirCursos_(), base = cursos.filter(function (c) { return c['Per defecte']; })[0] || cursos[cursos.length - 1];
  if (!base) { Logger.log('No hi ha cursos.'); return; }
  var origen = SpreadsheetApp.openById(base.Full);
  cursos.forEach(function (c) {
    if (c.ID === base.ID) return;
    var n = copiaProteccions_(origen, SpreadsheetApp.openById(c.Full));
    Logger.log('Curs ' + c.Curs + ': ' + n + ' permisos d\'edició afegits (copiats del curs ' + base.Curs + ').');
  });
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
  marcaBruta_(ss, 'Professorat');
  var cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()), j = cap.indexOf('Continuïtat');
  if (j < 0) {
    var abans = cap.indexOf('Darrera modificació');
    if (abans >= 0) { sh.insertColumnBefore(abans + 1); j = abans; }
    else { j = cap.length; }
    sh.getRange(1, j + 1).setValue('Continuïtat').setFontWeight('bold');
    reinicia = true;
  }
  if (!reinicia) {                                   // la llista de valors pot haver crescut (p. ex. «Nou»)
    if (sh.getLastRow() >= 2) sh.getRange(2, j + 1, sh.getLastRow() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(LLISTES['Continuïtat'], true).setAllowInvalid(false).build());
    return;
  }
  if (sh.getLastRow() < 2) return;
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
    var celEstat = sh.getRange(r + 1, cap.indexOf('Estat') + 1);
    sh.getRange(2, cap.indexOf('Estat') + 1, Math.max(sh.getMaxRows() - 1, 1), 1)
      .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ESTATS_CURS, true).build());
    celEstat.setValue(p.Estat); canvis.push('Estat: ' + p.Estat);
  }
  if ('Accés proves' in p) {
    if (!esCursProves_(abans)) throw errorPublic_('Només els cursos de proves tenen aquests permisos.', 'valor');
    var vals = String(p['Accés proves'] || '').split(/[,; ]+/).filter(function (x) { return ACCES_PROVES.indexOf(x) >= 0; });
    if (vals.indexOf('editaCaps') >= 0 && vals.indexOf('veuCaps') < 0) vals.push('veuCaps');      // qui edita, també veu
    if (vals.indexOf('editaProf') >= 0 && vals.indexOf('veuProf') < 0) vals.push('veuProf');
    asseguraColumna_(sh, 'Accés proves', '@');
    v = sh.getDataRange().getValues(); cap = capcalera_(v);
    sh.getRange(r + 1, cap.indexOf('Accés proves') + 1).setValue(vals.join(', '));
    canvis.push('Accés proves: ' + (vals.join(', ') || 'cap'));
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
  var ESTATS = ['En preparació', 'Assignació de mòduls', 'Horaris provisionals', 'Horaris definitius', 'Productiu', 'Tancat'];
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
    sc.getRange(2, 1, 1, CAP.length).setValues([['CUR-001', '', actual.getId(), 'Productiu', true, true, '', new Date(), new Date(), Session.getActiveUser().getEmail(), 1]]);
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
  var totsVells = llegirDeCurs_(origen, 'Blocs');
  var vells = totsVells.filter(function (b) { return b.Actiu !== false && mpg[b.Grup + '|' + b['Mòdul']] === dep; });
  // ESO/BAT: paquets d'optatives a partir de l'horari del curs d'origen (calculats amb TOTS els blocs, perquè
  // els noms siguin els mateixos copiï qui copiï) i blocs de tarda (laboratoris, tecnologia) que es queden on són
  var paquets = paquetsOptatives_(totsVells);
  if (!vells.length) throw errorPublic_('Al curs ' + origen.Curs + ' no hi ha cap bloc del departament ' + dep + ' que encaixi amb els grups i mòduls d\'aquest curs.', 'valor');
  var n = 0, sense = 0, aulesFora = 0, id0, errors = [];
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    sh = full_('Blocs');
    // El full del curs nou pot ser d'abans d'algunes columnes i valors (p. ex. «Quadrimestral»): s'hi afegeixen
    asseguraLlista_('Modalitat');
    var usades = {};
    vells.forEach(function (b) { ['Número', 'Desdoblament quadrimestral', 'Va després de', 'Quadrimestre'].forEach(function (k) { if (b[k] !== undefined && b[k] !== '' && b[k] !== null) usades[k] = true; }); });
    if (vells.some(function (b) { return paquets[String(b.ID)]; })) usades.Paquet = true;
    Object.keys(usades).forEach(function (k) { asseguraColumna_(sh, k, k === 'Número' ? 'General' : '@'); });
    if (vells.some(function (b) { return /^\d(ESO|BAT)/i.test(String(b.Grup)) && b.Dia && hhmm_(b.Inici) >= '15:00'; })) asseguraColumna_(sh, 'Fix', 'General');
    valors = sh.getDataRange().getValues(); cap = capcalera_(valors);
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
      var esb = /^\d(ESO|BAT)/i.test(String(b.Grup)), tardaEsb = esb && b.Dia && hhmm_(b.Inici) >= '15:00';
      if (tardaEsb) nou.Fix = true;                                          // mateix dia i hora que el curs d'origen, amb el candau tancat
      else ['Dia', 'Inici', 'Final', 'Fix'].forEach(function (k) { if (k in nou) nou[k] = k === 'Fix' ? false : ''; });
      if (tardaEsb) { nou.Inici = hhmm_(b.Inici); nou.Final = hhmm_(b.Final); }
      if (paquets[String(b.ID)]) nou.Paquet = paquets[String(b.ID)];
      ['Docent 1', 'Docent 2'].forEach(function (k) { if (nou[k] && !docents[String(nou[k])]) { nou[k] = ''; sense++; } });
      ['Espais 1', 'Espais 2'].forEach(function (k) {
        if (!nou[k]) return;
        var ok = String(nou[k]).split(/[;,]/).map(function (x) { return x.trim(); }).filter(function (x) { return x && espais[x]; });
        if (ok.length !== String(nou[k]).split(/[;,]/).filter(function (x) { return x.trim(); }).length) aulesFora++;
        nou[k] = ok.join('; ');
      });
      nou['Darrera modificació'] = ara; nou['Modificat per'] = u.real || u.email; nou['Versió'] = 1;
      // Tipus nets (les validacions del full són estrictes): números com a números i caselles com a booleans
      var d = Number(String(nou.Durada == null ? '' : nou.Durada).replace(',', '.'));
      nou.Durada = d > 0 ? d : 1;
      ['Actiu', 'Fix', 'Franja compartida'].forEach(function (k) { if (k in nou) nou[k] = nou[k] === true || String(nou[k]).toLowerCase() === 'true'; });
      if ('Número' in nou && nou['Número'] !== '') { var nn = Number(nou['Número']); nou['Número'] = nn >= 0 ? nn : ''; }
      files.push({ id: id, fila: cap.map(function (c) { return c in nou ? nou[c] : ''; }) });
    });
    var primera = sh.getLastRow() + 1;
    ['Dia', 'Inici', 'Final', 'Espais 1', 'Espais 2'].forEach(function (k) { var j = cap.indexOf(k); if (j >= 0) sh.getRange(primera, j + 1, files.length, 1).setNumberFormat('@'); });
    // Fila a fila: si una no passa les validacions del full, es deixa buida i s'explica (les altres es copien igual)
    var r0 = primera;
    files.forEach(function (f) {
      try { sh.getRange(r0, 1, 1, cap.length).setValues([f.fila]); n++; if (!id0) id0 = f.id; r0++; }
      catch (e) { sh.getRange(r0, 1, 1, cap.length).clearContent(); errors.push(f.id + ': ' + e.message); }
    });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Assignació copiada del curs ' + origen.Curs, 'Blocs', dep, '', n + ' blocs (des de ' + id0 + ')' + (sense ? ' · ' + sense + ' docents que no continuen, sense docent' : '') + (errors.length ? ' · ' + errors.length + ' no copiats: ' + errors.slice(0, 5).join(' | ') : ''));
  return { copiats: n, senseDocent: sense, aulesTretes: aulesFora, origen: origen.Curs, errors: errors, pestanya: dadesPestanya_(u, 'Blocs', false) };
}

/** Hora com a text «HH:MM» (el full la pot tornar com a text o com a data). */
function hhmm_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm');
  var m = String(v == null ? '' : v).match(/(\d{1,2})[:.h](\d{2})/);
  return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : '';
}

/**
 * Paquets d'optatives d'ESO/Batxillerat a partir d'un horari: dins de cada curs i dia, els blocs que se solapen formen
 * una estona; si hi ha almenys un grup de matèria (optativa), és un paquet. Nom: «4ESO Dj 10:10» (curs, dia i hora
 * d'inici a l'horari d'origen); un bloc que començava N sessions més tard porta « +N». Retorna { idBloc: nom }.
 */
function paquetsOptatives_(blocs) {
  var DC = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
  var SES = ['08:00', '08:55', '10:10', '11:05', '12:50', '13:45', '15:00', '15:55', '16:50', '18:15', '19:10', '20:05'];   // sessions d'ESO/BAT (origen)
  var mins = function (h) { h = hhmm_(h); return h ? +h.slice(0, 2) * 60 + +h.slice(3) : null; };
  var materia = function (g) { g = String(g); return /^\d(ESO|BAT)/i.test(g) && !/^\dESO-[A-Z]$/i.test(g) && !/^\dBAT-[A-Z]{2}$/i.test(g); };
  var per = {}, out = {};
  blocs.forEach(function (b) {
    if (b.Actiu === false || !/^\d(ESO|BAT)/i.test(String(b.Grup)) || !DC[b.Dia] || mins(b.Inici) == null || mins(b.Final) == null) return;
    var k = String(b.Grup).match(/^\d(ESO|BAT)/i)[0].toUpperCase() + '|' + b.Dia;
    (per[k] = per[k] || []).push(b);
  });
  Object.keys(per).forEach(function (k) {
    var l = per[k].sort(function (a, b) { return mins(a.Inici) - mins(b.Inici); }), comps = [];
    l.forEach(function (b) {
      var c = comps[comps.length - 1];
      if (c && mins(b.Inici) < c.fi) { c.b.push(b); c.fi = Math.max(c.fi, mins(b.Final)); }
      else comps.push({ b: [b], fi: mins(b.Final) });
    });
    comps.forEach(function (c) {
      if (!c.b.some(function (b) { return materia(b.Grup); })) return;
      var ini = c.b.map(function (b) { return hhmm_(b.Inici); }).sort()[0], i0 = SES.indexOf(ini);
      var p = k.split('|'), nom = p[0] + ' ' + DC[p[1]] + ' ' + ini;
      c.b.forEach(function (b) {
        var d = i0 >= 0 && SES.indexOf(hhmm_(b.Inici)) >= 0 ? SES.indexOf(hhmm_(b.Inici)) - i0 : 0;
        out[String(b.ID)] = nom + (d > 0 ? ' +' + d : '');
      });
    });
  });
  return out;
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

/**
 * Curs nou (en preparació): crea les «Altres sessions» del professorat que continua.
 *  · Dedicacions: a partir de la pestanya Càrrecs del curs (1 sessió per hora, sense dia ni hora → a la safata).
 *    Els codis que no surten enlloc a Càrrecs (p. ex. D-CAPTL) es copien del curs d'origen, també a la safata.
 *  · Reunions i pla lector: es copien del curs d'origen amb el mateix dia i hora.
 *  · Tutories, guàrdies i la resta: es copien del curs d'origen sense dia ni hora (a la safata).
 * Només si la pestanya és buida. params: {}
 */
function preparaSessionsCursNou_(u, p) {
  nomesAdmin_(u); calMestre_();
  if (CURS_.Estat !== 'En preparació') throw errorPublic_('Només es pot fer en un curs en preparació.', 'valor');
  var origen = cursOrigen_();
  var sh = full_('Altres sessions'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
  if (valors.slice(1).some(function (r) { return r.some(function (x) { return x !== '' && x !== null; }); }))
    throw errorPublic_('Aquest curs ja té sessions. Només es poden preparar quan la pestanya «Altres sessions» és buida.', 'valor');
  var docents = {};
  llegirPestanya_('Professorat').files.forEach(function (f) { if (f.Actiu !== false && f['Acrònim'] && f['Continuïtat'] !== 'No continua') docents[String(f['Acrònim'])] = true; });
  var vells = llegirDeCurs_(origen, 'Altres sessions').filter(function (s) { return s.Actiu !== false; });
  // Si el curs nou no té franges pròpies d'ESO/BAT (des del 2027-28), no hi ha pla lector i les guàrdies de pati van a la safata
  var ambESO = llegirPestanya_('Franges horàries').files.some(function (f) {
    if (f.Actiu === false) return false;
    var i = hhmm_(f.Inici), fi = hhmm_(f.Final); if (!i || !fi) return false;
    var mi = +i.slice(0, 2) * 60 + +i.slice(3), mf = +fi.slice(0, 2) * 60 + +fi.slice(3);
    return mi < 900 && mf - mi >= 50 && (mi % 30 || mf % 30);
  });
  var tipusDeCodi = {};
  vells.forEach(function (s) { if (s.Codi && s.Tipus) tipusDeCodi[String(s.Codi)] = s.Tipus; });
  var nous = [], perCarrec = {}, n = { dedicacions: 0, dedicacionsCopiades: 0, reunions: 0, ambHora: 0, safata: 0, fora: 0 };
  var num = function (x) { var v = Number(String(x == null ? '' : x).replace(',', '.')); return v > 0 ? v : 0; };
  // 1) Dedicacions dels càrrecs (les reunions R- es copien del curs d'origen)
  llegirPestanya_('Càrrecs').files.forEach(function (c) {
    var codi = String(c['Acrònim horari'] || '').trim(), doc = String(c.Docent || '').trim();
    if (c.Actiu === false || !codi || /^R-/i.test(codi)) return;
    perCarrec[codi] = true;                                   // aquest codi el porta Càrrecs (encara que ara no tingui docent)
    if (!doc) return;
    if (!docents[doc]) { n.fora++; return; }
    var h = Math.round(num(c['Hores lectives']) + num(c['Hores dedicació']) + num(c['Hores centre']));
    for (var i = 0; i < h; i++) nous.push({ Tipus: tipusDeCodi[codi] || 'Càrrec o dedicació', Codi: codi, Nom: c['Nom a la llegenda'] || c['Càrrec'] || '', Docent: doc, Espai: '', Grup: '', Dia: '', Inici: '', Final: '' });
    n.dedicacions += h;
  });
  // 2) Sessions del curs d'origen
  vells.forEach(function (s) {
    var codi = String(s.Codi || ''), tipus = String(s.Tipus || '');
    if (tipus !== 'Reunió' && perCarrec[codi]) return;          // ja surt de Càrrecs
    if (tipus === 'Càrrec o dedicació' || /^(D|X|CR|GM)-/i.test(codi)) n.dedicacionsCopiades++;
    if (s.Docent && !docents[String(s.Docent)]) { n.fora++; return; }
    // Amb hora: reunions, pla lector i guàrdies de pati / de pla lector (lligades a una franja fixa)
    if (!ambESO && (tipus === 'Pla lector' || /^G-LEC/i.test(codi))) { n.senseLector = (n.senseLector || 0) + 1; return; }
    var ambHora = tipus === 'Reunió' || (ambESO && (tipus === 'Pla lector' || /^G-(P\d|LEC)/i.test(codi)));
    nous.push({ Tipus: tipus, Codi: codi, Nom: s.Nom || '', Docent: s.Docent || '', Espai: s.Espai || '', Grup: s.Grup || '',
      Dia: ambHora ? s.Dia : '', Inici: ambHora ? s.Inici : '', Final: ambHora ? s.Final : '' });
    if (ambHora) { n.ambHora++; if (tipus === 'Reunió') n.reunions++; } else n.safata++;
  });
  if (!nous.length) throw errorPublic_('No hi ha cap sessió per crear.', 'valor');
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  var errors = [];
  try {
    var ara = new Date(), primera = sh.getLastRow() + 1;
    var files = nous.map(function (o, i) {
      o.ID = 'SES-' + ('00000' + (i + 1)).slice(-5); o.Actiu = true;
      o['Darrera modificació'] = ara; o['Modificat per'] = u.real || u.email; o['Versió'] = 1;
      return cap.map(function (c) { return c in o ? o[c] : ''; });
    });
    ['Dia', 'Inici', 'Final', 'Codi', 'Docent', 'Grup', 'Espai'].forEach(function (k) { var j = cap.indexOf(k); if (j >= 0) sh.getRange(primera, j + 1, files.length, 1).setNumberFormat('@'); });
    try { sh.getRange(primera, 1, files.length, cap.length).setValues(files); }
    catch (e) {
      // alguna fila no passa les validacions del full: fila a fila
      sh.getRange(primera, 1, files.length, cap.length).clearContent();
      var r = primera;
      files.forEach(function (f) {
        try { sh.getRange(r, 1, 1, cap.length).setValues([f]); r++; }
        catch (e2) { sh.getRange(r, 1, 1, cap.length).clearContent(); errors.push(f[cap.indexOf('Codi')] + ' ' + f[cap.indexOf('Docent')] + ': ' + e2.message); }
      });
    }
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Sessions del curs nou preparades', 'Altres sessions', '', '',
    (nous.length - errors.length) + ' sessions · ' + n.dedicacions + ' h de dedicacions de Càrrecs · ' + n.dedicacionsCopiades + ' dedicacions copiades (codis que no són a Càrrecs) · ' + n.ambHora + ' amb hora (reunions i pla lector) · ' + n.safata + ' a la safata' + (n.fora ? ' · ' + n.fora + ' de docents que no continuen, no creades' : '') + (errors.length ? ' · ' + errors.length + ' amb error' : ''));
  return { creades: nous.length - errors.length, n: n, errors: errors };
}

/** Continuïtat del professorat al curs nou. params: { acronims: [...], valor: 'Continua' | 'Pendent de confirmar' | 'No continua' } */
function desaContinuitat_(u, p) {
  var valor = String(p.valor || '');
  if (LLISTES['Continuïtat'].indexOf(valor) < 0) throw errorPublic_('Valor no vàlid.', 'valor');
  if (!potArea_(u, 'Professorat')) throw errorPublic_('La continuïtat del professorat la decideix l\'equip directiu.', 'permis');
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

/* ---------------- Estats del curs: visibilitat i propostes ---------------- */

function estatCurs_() { return teMestre_() && CURS_ ? CURS_.Estat : 'Productiu'; }
function faseCurs_() { var i = ESTATS_CURS.indexOf(estatCurs_()); return i < 0 ? 4 : i; }
/** Qui veu i edita sempre tot el curs (també en preparació). */
function esDireccio_(u) { return te_(u, 'Administrador') || te_(u, 'Equip directiu'); }

/**
 * Blocs i sessions que veu qui no és administrador, equip directiu ni cap (professorat i coordinació):
 *   Assignació de mòduls → blocs dels departaments amb l'assignació publicada, sense dia ni hora; cap sessió.
 *   Horaris provisionals → a més, dia i hora dels departaments amb l'horari publicat, i les sessions del seu professorat.
 *   Horaris definitius, Productiu i Tancat → tot.
 */
function filtraPerEstat_(u, nom, files) {
  if (veuTotsHoraris_(u)) return files;
  if (['Blocs', 'Altres sessions', 'Disponibilitat', 'Substitucions'].indexOf(nom) < 0) return files;
  var vd = veuDocent_(u), fase = faseCurs_();
  if (!teMestre_()) fase = 4;
  // Per defecte (sense excepció): assignació i horari segons l'estat del curs i el que ha publicat el cap
  var pub = {}, hor = {};
  if (fase < 3) llegirPestanya_('Departaments').files.forEach(function (d) {
    if (d['Publicat al professorat'] === true && fase >= 1) pub[String(d.ID)] = true;
    if (d['Horari publicat'] === true && fase >= 2) { hor[String(d.ID)] = true; pub[String(d.ID)] = true; }
  });
  function veuAssig(dep) { return vd.assignacio === true ? true : vd.assignacio === false ? false : (fase >= 3 || !!pub[dep]); }
  function veuHora(dep) { return vd.horari === true ? true : vd.horari === false ? false : (fase >= 3 || !!hor[dep]); }
  if (nom === 'Blocs') {
    var depDe = {};
    llegirPestanya_('Mòduls per grup').files.forEach(function (m) { depDe[m.Grup + '|' + m['Mòdul']] = String(m.Departament || ''); });
    try { llegirPestanya_('Grups').files.forEach(function (g) { if (g['Per reptes'] === true) depDe[g.ID + '|' + CODI_REPTES] = departamentDelGrup_(g.ID); }); } catch (e) {}
    return files.filter(function (b) { var d = depDe[b.Grup + '|' + b['Mòdul']]; return veuAssig(d) || veuHora(d); }).map(function (b) {
      if (veuHora(depDe[b.Grup + '|' + b['Mòdul']])) return b;
      var c = {}; Object.keys(b).forEach(function (k) { c[k] = b[k]; });
      c.Dia = ''; c.Inici = ''; c.Final = '';
      return c;
    });
  }
  if (nom === 'Altres sessions') {
    var depDocent = {};
    llegirPestanya_('Professorat').files.forEach(function (f) { depDocent[String(f['Acrònim'])] = String(f.Departament || ''); });
    return files.filter(function (s) { return veuHora(depDocent[String(s.Docent)]); });
  }
  return vd.horari === false ? [] : files;
}

/** Productiu: els caps (ni administrador ni equip directiu) no canvien els blocs, en fan propostes. */
var ACCIONS_PROPOSTA = ['desaBloc', 'esborraBloc', 'desaHoraris', 'desaSessions'];
function calProposta_(u, accio) {
  return teMestre_() && estatCurs_() === 'Productiu' && ACCIONS_PROPOSTA.indexOf(accio) >= 0 && !esDireccio_(u);
}
/** Altres canvis que no es poden fer en un curs productiu si no ets de direcció. */
function comprovaEstatEdicio_(u, accio) {
  if (!teMestre_() || esDireccio_(u)) return;
  if (accio === 'copiaAssignacio' && faseCurs_() >= 4)
    throw errorPublic_('El curs ja és productiu: demana a l\'administrador que copiï l\'assignació.', 'curs_estat');
}

var CAP_PROPOSTES = ['ID', 'Estat', 'Acció', 'Departament', 'Resum', 'Paràmetres', 'Motiu', 'Proposat per', 'Data', 'Resolt per', 'Data resolució', 'Comentari'];
function fullPropostes_(crea) {
  var ss = llibre_(), sh = ss.getSheetByName('Propostes');
  if (!sh && crea) {
    sh = ss.insertSheet('Propostes');
    sh.getRange(1, 1, 1, CAP_PROPOSTES.length).setValues([CAP_PROPOSTES]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function llegirPropostes_() {
  var sh = fullPropostes_(false);
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), cap = capcalera_(v), out = [], tz = Session.getScriptTimeZone();
  for (var i = 1; i < v.length; i++) {
    var o = filaObjecte_(cap, v[i]);
    if (!o.ID) continue;
    o._fila = i + 1;
    ['Data', 'Data resolució'].forEach(function (k) { if (o[k] instanceof Date) o[k] = Utilities.formatDate(o[k], tz, 'dd/MM/yyyy HH:mm'); });
    out.push(o);
  }
  return out;
}
function comptaPropostes_(u) {
  try {
    if (!teMestre_() || !CURS_ || !CURS_.Full) return 0;
    var meu = String(u.real || u.email).toLowerCase();
    return llegirPropostes_().filter(function (p) {
      return p.Estat === 'Pendent' && (te_(u, 'Administrador') || String(p['Proposat per']).toLowerCase() === meu);
    }).length;
  } catch (e) { return 0; }
}

/** Resum llegible i departament d'una proposta. */
function resumProposta_(accio, p) {
  var blocs = {}, depDe = {}, dep = '', parts = [];
  try {
    llegirPestanya_('Blocs').files.forEach(function (b) { blocs[String(b.ID)] = b; });
    llegirPestanya_('Mòduls per grup').files.forEach(function (m) { depDe[m.Grup + '|' + m['Mòdul']] = String(m.Departament || ''); });
  } catch (e) {}
  function horaB(b) { return [b.Dia, mostra_(b.Inici) + (b.Final ? '–' + mostra_(b.Final) : '')].filter(function (x) { return x && x !== '–'; }).join(' '); }
  function depB(b) { return b ? depDe[b.Grup + '|' + b['Mòdul']] || '' : ''; }
  if (accio === 'desaHoraris') {
    (p.canvis || []).forEach(function (c) {
      var b = blocs[String(c.id)] || {};
      dep = dep || depB(b);
      var nou = { Dia: 'Dia' in c ? c.Dia : b.Dia, Inici: 'Inici' in c ? c.Inici : b.Inici, Final: 'Final' in c ? c.Final : b.Final };
      parts.push(c.id + ' ' + (b.Grup || '') + ' ' + (b['Mòdul'] || '') + ': ' + (horaB(b) || 'sense hora') + ' → ' + (horaB(nou) || 'sense hora'));
    });
    (p._sessions || []).forEach(function (c) { parts.push((c.id || 'Sessió nova') + ': ' + Object.keys(c).filter(function (k) { return k !== 'id' && k !== 'versio'; }).map(function (k) { return k + ' ' + mostra_(c[k]); }).join(', ')); });
  } else if (accio === 'desaBloc') {
    var f = p.bloc || {};
    var ant = p.id ? blocs[String(p.id)] : null;
    dep = depB(ant || f);
    if (!ant) parts.push('Bloc nou: ' + resumBloc_(f));
    else {
      var d = [];
      Object.keys(f).forEach(function (k) {
        if (['ID', 'Versió', 'Darrera modificació', 'Modificat per'].indexOf(k) >= 0) return;
        if (mostra_(ant[k]) !== mostra_(f[k])) d.push(k + ': ' + (mostra_(ant[k]) || '—') + ' → ' + (mostra_(f[k]) || '—'));
      });
      parts.push(p.id + ' ' + (ant.Grup || '') + ' ' + (ant['Mòdul'] || '') + ' · ' + (d.join(' · ') || 'sense canvis'));
    }
  } else if (accio === 'esborraBloc') {
    var be = blocs[String(p.id)];
    dep = depB(be);
    parts.push('Esborrar ' + p.id + (be ? ': ' + resumBloc_(be) : ''));
  } else if (accio === 'desaSessions') {
    (p.canvis || []).forEach(function (c) { parts.push((c.id || 'Sessió nova') + ': ' + Object.keys(c).filter(function (k) { return k !== 'id' && k !== 'versio'; }).map(function (k) { return k + ' ' + mostra_(c[k]); }).join(', ')); });
  }
  return { departament: dep, resum: parts.join('\n') || accio };
}

function creaProposta_(u, accio, p) {
  var motiu = String(p.motiu || '').trim();
  var r = resumProposta_(accio, p);
  var params = {}; Object.keys(p).forEach(function (k) { if (k !== 'motiu') params[k] = p[k]; });
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  var id;
  try {
    var sh = fullPropostes_(true), n = sh.getLastRow();
    var ids = n > 1 ? sh.getRange(2, 1, n - 1, 1).getValues().map(function (x) { return Number(String(x[0]).replace(/\D/g, '')) || 0; }) : [];
    id = 'PRO-' + ('0000' + (Math.max.apply(null, [0].concat(ids)) + 1)).slice(-4);
    sh.appendRow([id, 'Pendent', accio, r.departament, r.resum, JSON.stringify(params), motiu, u.real || u.email, new Date(), '', '', '']);
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  registrar_(u, 'Proposta de canvi', 'Propostes', id, '', r.resum);
  return { proposta: { id: id, resum: r.resum }, missatge: 'El curs és productiu: el canvi ha quedat com a proposta ' + id + ' i l\'administrador l\'ha de validar.' };
}

/** Llista de propostes: l'administrador i l'equip directiu les veuen totes; els caps, les seves. */
function propostes_(u) {
  var pm = permisos_(u);
  if (!pm.propostes) throw errorPublic_('No tens accés a les propostes.', 'permis');
  var meu = String(u.real || u.email).toLowerCase(), tots = te_(u, 'Administrador') || permis_(u, 'Equip directiu', 'propostes');
  return { propostes: llegirPropostes_().filter(function (p) { return tots || String(p['Proposat per']).toLowerCase() === meu; })
    .map(function (p) { delete p['Paràmetres']; return p; }).reverse(),
    potResoldre: pm.validaPropostes };
}

/** Accepta (aplica el canvi) o rebutja una proposta. Només l'administrador. params: { id, accepta, comentari } */
function resolProposta_(u, p) {
  if (!permisos_(u).validaPropostes) throw errorPublic_('No pots validar propostes.', 'permis');
  var pr = llegirPropostes_().filter(function (x) { return x.ID === p.id; })[0];
  if (!pr) throw errorPublic_('Aquesta proposta ja no existeix.', 'no_trobat');
  if (pr.Estat !== 'Pendent') throw errorPublic_('Aquesta proposta ja està ' + String(pr.Estat).toLowerCase() + '.', 'valor');
  var resultat = null;
  if (p.accepta === true) {
    var fn = ACCIONS[pr['Acció']];
    if (!fn) throw errorPublic_('Acció desconeguda a la proposta.', 'valor');
    var params = JSON.parse(pr['Paràmetres'] || '{}');
    var sessions = params._sessions; delete params._sessions;
    try {
      resultat = fn(u, params);
      if (sessions && sessions.length) resultat = { blocs: resultat, sessions: ACCIONS.desaSessions(u, { canvis: sessions, versioId: params.versioId, nomVersio: params.nomVersio }) };
    }
    catch (e) { throw errorPublic_('No s\'ha pogut aplicar la proposta ' + pr.ID + ': ' + (e.publica ? e.message : String(e.message || e)) + ' Potser el bloc ha canviat després: rebutja-la i demana al cap que la torni a fer.', 'proposta'); }
  }
  var sh = fullPropostes_(false), cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
  var estat = p.accepta === true ? 'Acceptada' : 'Rebutjada';
  sh.getRange(pr._fila, cap.indexOf('Estat') + 1).setValue(estat);
  sh.getRange(pr._fila, cap.indexOf('Resolt per') + 1).setValue(u.real || u.email);
  sh.getRange(pr._fila, cap.indexOf('Data resolució') + 1).setValue(new Date());
  sh.getRange(pr._fila, cap.indexOf('Comentari') + 1).setValue(String(p.comentari || ''));
  SpreadsheetApp.flush();
  registrar_(u, 'Proposta ' + estat.toLowerCase(), 'Propostes', pr.ID, pr['Proposat per'], pr.Resum + (p.comentari ? ' · ' + p.comentari : ''));
  return { estat: estat, resultat: resultat };
}

/** El cap retira una proposta seva encara pendent. params: { id } */
function retiraProposta_(u, p) {
  var pr = llegirPropostes_().filter(function (x) { return x.ID === p.id; })[0];
  if (!pr) throw errorPublic_('Aquesta proposta ja no existeix.', 'no_trobat');
  if (String(pr['Proposat per']).toLowerCase() !== String(u.real || u.email).toLowerCase() && !te_(u, 'Administrador'))
    throw errorPublic_('Només pots retirar les teves propostes.', 'permis');
  if (pr.Estat !== 'Pendent') throw errorPublic_('Aquesta proposta ja està ' + String(pr.Estat).toLowerCase() + '.', 'valor');
  var sh = fullPropostes_(false), cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
  sh.getRange(pr._fila, cap.indexOf('Estat') + 1).setValue('Retirada');
  sh.getRange(pr._fila, cap.indexOf('Data resolució') + 1).setValue(new Date());
  registrar_(u, 'Proposta retirada', 'Propostes', pr.ID, '', pr.Resum);
  return { estat: 'Retirada' };
}

/** Publica (o amaga) l'horari d'un departament al professorat: només en horaris provisionals. */
function publicaHorari_(u, p) {
  var dep = String(p.departament || '');
  if (!esDireccio_(u)) {
    if (!te_(u, 'Cap de departament') || u.departaments.indexOf(dep) < 0) throw errorPublic_('Només el cap del departament pot publicar-ne l\'horari.', 'permis');
    if (estatCurs_() !== 'Horaris provisionals') throw errorPublic_('Només es pot publicar l\'horari quan el curs és a «Horaris provisionals».', 'curs_estat');
  }
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  var registres = [];
  try {
    var sh = full_('Departaments'), cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()), j = cap.indexOf('Horari publicat');
    if (j < 0) {
      var k = cap.indexOf('Edició bloquejada');
      if (k >= 0) { sh.insertColumnBefore(k + 1); j = k; } else { j = cap.length; }
      sh.getRange(1, j + 1).setValue('Horari publicat').setFontWeight('bold');
      if (sh.getLastRow() > 1) sh.getRange(2, j + 1, sh.getLastRow() - 1, 1).insertCheckboxes().setValue(false);
      cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
    }
    var v = sh.getDataRange().getValues(), iId = cap.indexOf('ID'), jp = cap.indexOf('Publicat al professorat');
    for (var i = 1; i < v.length; i++) {
      if (String(v[i][iId]) !== dep) continue;
      var nou = p.publicat === true;
      if (v[i][j] !== nou) {
        sh.getRange(i + 1, j + 1).setValue(nou);
        registres.push([u, 'Modificació: Horari publicat', 'Departaments', dep, String(v[i][j] === true), String(nou)]);
      }
      if (nou && jp >= 0 && v[i][jp] !== true) {
        sh.getRange(i + 1, jp + 1).setValue(true);
        registres.push([u, 'Modificació: Publicat al professorat', 'Departaments', dep, 'false', 'true']);
      }
      marcaControl_(sh, cap, i + 1, u, (Number(v[i][cap.indexOf('Versió')]) || 0) + 1);
      SpreadsheetApp.flush();
      return { departament: llegirFilaPerId_('Departaments', dep) };
    }
    throw errorPublic_('Departament desconegut: ' + dep, 'no_trobat');
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
}

/* ---------------- Permisos per persona ----------------
 * Cada persona té dos botons generals (Visualització i Edició) i uns interruptors per àrea.
 * Per defecte, cada interruptor fa el que diu l'estat del curs. L'administrador hi pot posar una excepció
 * (columna «Excepcions»: «blocs:1; horaris:0»). Una excepció que dona un permís amb el botó general apagat
 * «se salta la norma» i la pantalla de Permisos ho marca amb ⚠.
 * Equip directiu, caps, coordinació i administradors de sucre: pestanya Correus (full mestre, per a tots els cursos).
 * Professorat: pestanya Professorat de cada curs.
 */
var AREES_PERSONA = {
  'Equip directiu': [['professorat', 'edita', 'Professorat'], ['carrecs', 'edita', 'Càrrecs'], ['blocs', 'edita', 'Assignació de blocs'],
    ['horaris', 'edita', 'Edició d\'horaris'], ['propostes', 'edita', 'Propostes'], ['tauler', 'veu', 'Tauler']],
  'Cap de departament': [['horaris', 'edita', 'Horaris (professor, grup i aula)'], ['blocs', 'edita', 'Assignació de mòduls'], ['propostes', 'veu', 'Menú Propostes']],
  'Coordinació': [['horaris', 'edita', 'Horaris (professor, grup i aula)'], ['blocs', 'edita', 'Assignació de mòduls'], ['propostes', 'veu', 'Menú Propostes']],
  'Professorat': [['horari', 'veu', 'Horari'], ['assignacio', 'veu', 'Assignació de mòduls'], ['desiderates', 'edita', 'Desiderates']]
};
/** Nivell de cada coordinació (ensenyaments dels seus grups) si la columna «Nivell» és buida. */
var NIVELLS_PER_CORREU = {
  'coordinacio.cicles.basics': ['CFGB'], 'coordinacio.ife': ['IFE'], 'coordinacio.pfi': ['PFI'],
  'coordinacio.cicles.mitjans': ['CFGM'], 'coordinacio.cicles.superiors': ['CFGS']
};
var MODES_SUCRE = ['Edita', 'Visualitza', 'No visualitza'];

function llegeixExcepcions_(t) {
  var o = {};
  String(t == null ? '' : t).split(/[;,]/).forEach(function (x) {
    var m = String(x).trim().match(/^([^:=]+?)\s*[:=]\s*(.+)$/);
    if (!m) return;
    var k = m[1].trim().toLowerCase(), v = m[2].trim();
    o[k] = /^(1|sí|si|true|on)$/i.test(v) ? true : /^(0|no|false|off)$/i.test(v) ? false : v;
  });
  return o;
}
function escriuExcepcions_(o) {
  return Object.keys(o).filter(function (k) { return o[k] !== undefined && o[k] !== null && o[k] !== ''; })
    .map(function (k) { return k + ':' + (o[k] === true ? '1' : o[k] === false ? '0' : o[k]); }).join('; ');
}
function nivellsDeFila_(f) {
  var t = String(f.Nivell || '').trim();
  if (t) return t.split(/[;,]/).map(net).filter(Boolean);
  return (NIVELLS_PER_CORREU[String(f.Correu || '').toLowerCase().split('@')[0]] || []).slice();
}

/** Llegeix els permisos d'una fila de Correus i els afegeix a l'usuari (u.perm[rol]). */
function permisosDeCorreu_(u, f) {
  u.perm = u.perm || {};
  var exc = llegeixExcepcions_(f.Excepcions);
  // Permisos antics («Permisos d'edició») → excepcions, només si encara no n'hi ha cap
  var antic = String(f['Permisos d\'edició'] == null ? '' : f['Permisos d\'edició']).trim();
  if (antic && !String(f.Excepcions || '').trim()) {
    var ll = antic.split(/[;,]/).map(net);
    if (f.Rol === 'Equip directiu') {
      [['Professorat', 'professorat'], ['Càrrecs', 'carrecs'], ['Blocs', 'blocs'], ['Horaris', 'horaris']].forEach(function (x) {
        if (antic === '-' || ll.indexOf(x[0]) < 0) exc[x[1]] = false;
      });
    } else if (ll.indexOf('Horaris') >= 0 && f.Rol === 'Coordinació') exc.horaris = true;
  }
  u.perm[f.Rol] = { id: f.ID, visual: f['Visualització'] !== false, edicio: f['Edició bloquejada'] !== true, exc: exc };
  if (f.Rol === 'Coordinació') u.nivells = (u.nivells || []).concat(nivellsDeFila_(f));
  if (f.Rol === 'Administrador de sucre') {
    var m = String(exc.mode || 'Edita');
    u.sucreMode = MODES_SUCRE.indexOf(m) >= 0 ? m : 'Edita';
  }
}
/** Permisos del docent (pestanya Professorat del curs). */
function permisosDeDocent_(u, f) {
  u.perm = u.perm || {};
  var exc = llegeixExcepcions_(f.Excepcions);
  if (f['Horari visible'] === false && exc.horari === undefined) exc.horari = false;   // permís antic
  u.perm.Professorat = { acronim: f['Acrònim'], visual: f['Visualització'] !== false, edicio: true, exc: exc };
}

function tipusArea_(rol, area) {
  var l = AREES_PERSONA[rol] || [];
  for (var i = 0; i < l.length; i++) if (l[i][0] === area) return l[i][1];
  return null;
}
/** El que diu l'estat del curs (sense excepcions). Professorat: null = depèn del departament (es calcula per bloc). */
function permisDefecte_(rol, area) {
  var fase = faseCurs_(), tancat = estatCurs_() === 'Tancat';
  if (rol === 'Equip directiu') return true;
  if (rol === 'Cap de departament') return area === 'propostes' ? true : (!tancat && fase >= 1);
  if (rol === 'Coordinació') return false;
  return null;
}
/** { valor, origen: 'estat' | 'excepcio' | 'general', salta } — salta: l'excepció dona un permís amb el botó general apagat. */
function permisDetall_(u, rol, area) {
  var p = (u.perm || {})[rol];
  if (!p) return { valor: false, origen: 'rol', salta: false };
  var tipus = tipusArea_(rol, area), general = tipus === 'veu' ? p.visual : (p.visual && p.edicio);
  if (typeof p.exc[area] === 'boolean') return { valor: p.exc[area], origen: 'excepcio', salta: p.exc[area] && !general };
  if (!general) return { valor: false, origen: 'general', salta: false };
  return { valor: permisDefecte_(rol, area), origen: 'estat', salta: false };
}
function permis_(u, rol, area) {
  if (te_(u, 'Administrador')) return true;
  if (!te_(u, rol)) return false;
  return permisDetall_(u, rol, area).valor === true;
}
/** Sense res per veure: botó Visualització apagat i cap excepció que doni un permís. */
function senseVisualitzacio_(u) {
  if (te_(u, 'Administrador') && !u.sucre) return false;
  if (u.sucre) return u.sucreMode === 'No visualitza';
  var rols = Object.keys(u.perm || {});
  if (!rols.length) return false;
  return rols.every(function (r) {
    var p = u.perm[r];
    return !p.visual && !Object.keys(p.exc).some(function (k) { return p.exc[k] === true; });
  });
}

/** Grups dels nivells (ensenyaments) d'un coordinador. */
function grupsNivell_(u) {
  if (u._grupsNivell) return u._grupsNivell;
  var nivells = u.nivells || [], ens = {};
  if (!nivells.length) return (u._grupsNivell = []);
  llegirPestanya_('Cicles').files.forEach(function (c) { ens[String(c.ID)] = String(c.Ensenyament || ''); });
  u._grupsNivell = llegirPestanya_('Grups').files.filter(function (g) { return g.Actiu !== false && nivells.indexOf(ens[String(g.Cicle)]) >= 0; })
    .map(function (g) { return String(g.ID); });
  return u._grupsNivell;
}
/** Departaments amb mòduls als grups del coordinador (per obrir-los a l'Assignació). */
function depsNivell_(u) {
  var grups = grupsNivell_(u), deps = [];
  llegirPestanya_('Mòduls per grup').files.forEach(function (m) {
    if (grups.indexOf(String(m.Grup)) >= 0 && m.Departament && deps.indexOf(String(m.Departament)) < 0) deps.push(String(m.Departament));
  });
  return deps;
}

/** Visibilitat del professorat (i de qui no veu tots els horaris) segons l'estat, el cap i les excepcions. */
function veuDocent_(u) {
  var p = (u.perm || {}).Professorat || { exc: {} };
  return { horari: p.exc.horari, assignacio: p.exc.assignacio };
}

/* ---------- Pantalla de Permisos ---------- */

function detallPersona_(u0, f, rol) {
  var u = { rols: [rol], perm: {} };
  if (rol === 'Professorat') permisosDeDocent_(u, f); else permisosDeCorreu_(u, f);
  var p = u.perm[rol] || { visual: true, edicio: true, exc: {} };
  var arees = (AREES_PERSONA[rol] || []).map(function (a) {
    var d = permisDetall_(u, rol, a[0]);
    var general = a[1] === 'veu' ? p.visual : (p.visual && p.edicio);
    // defecte: el que tindria sense excepció (per saber si un canvi és una excepció o torna a la norma)
    return { id: a[0], tipus: a[1], nom: a[2], valor: d.valor, origen: d.origen, salta: d.salta, general: general,
      defecte: general ? permisDefecte_(rol, a[0]) : false };
  });
  var o = { id: f.ID, rol: rol, visual: p.visual, edicio: p.edicio, arees: arees };
  if (rol === 'Professorat') { o.acronim = f['Acrònim']; o.nom = [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' '); o.departament = f.Departament || ''; }
  else { o.correu = f.Correu; o.carrec = f['Càrrec'] || ''; o.departament = f.Departament || ''; o.nivells = rol === 'Coordinació' ? nivellsDeFila_(f) : []; }
  if (rol === 'Administrador de sucre') o.mode = u.sucreMode || 'Edita';
  if (rol !== 'Professorat') { o.des = isoDe_(f['Actiu des de']); o.fins = isoDe_(f['Actiu fins a']); o.dinsPeriode = dinsPeriode_(f); }
  return o;
}
/** Totes les persones agrupades, amb el permís efectiu de cada interruptor (per a la pantalla de Permisos). */
function permisosPersones_(u) {
  if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot veure els permisos.', 'permis');
  DEPS_MEMO_ = null;
  var grups = { 'Administrador': [], 'Administrador de sucre': [], 'Equip directiu': [], 'Cap de departament': [], 'Coordinació': [], 'Professorat': [] };
  llegirPestanya_('Correus').files.forEach(function (f) {
    if (f.Actiu === false || !(f.Rol in grups)) return;
    if (f.Rol === 'Administrador') grups.Administrador.push({ id: f.ID, rol: f.Rol, correu: f.Correu, carrec: f['Càrrec'] || '' });
    else grups[f.Rol].push(detallPersona_(u, f, f.Rol));
  });
  llegirPestanya_('Professorat').files.forEach(function (f) {
    if (f.Actiu === false || !f['Acrònim']) return;
    var d = detallPersona_(u, f, 'Professorat');
    // Per defecte el professorat depèn de l'estat i del cap del seu departament: ho calculem per mostrar-ho
    d.arees.forEach(function (a) {
      if (a.general) a.defecte = defecteDocent_(a.id, d.departament);
      if (a.origen === 'estat') a.valor = a.defecte;
    });
    grups.Professorat.push(d);
  });
  var nivells = llegirPestanya_('Ensenyaments').files.filter(function (e) { return e.Actiu !== false; }).map(function (e) { return { id: e.ID, nom: e.Nom }; });
  return { grups: grups, estat: estatCurs_(), arees: AREES_PERSONA, nivells: nivells, modesSucre: MODES_SUCRE, jo: String(u.real || u.email).toLowerCase(),
    desiderates: configDesiderates_() };
}
var DEPS_MEMO_ = null;
function defecteDocent_(area, dep) {
  if (area === 'desiderates') return desideratesObertes_();
  var fase = faseCurs_();
  if (fase >= 3) return true;
  if (fase < 1) return false;
  if (!DEPS_MEMO_) { DEPS_MEMO_ = {}; llegirPestanya_('Departaments').files.forEach(function (x) { DEPS_MEMO_[String(x.ID)] = x; }); }
  var d = DEPS_MEMO_[String(dep)] || {};
  if (area === 'horari') return fase === 2 && d['Horari publicat'] === true;
  return d['Publicat al professorat'] === true || (fase === 2 && d['Horari publicat'] === true);
}

/**
 * Desa permisos. params: { pestanya: 'Correus' | 'Professorat', id | ids: [...], visual?, edicio?, excepcio?: { area, valor: true|false|null },
 *   nivells?: [...], mode?: 'Edita'|'Visualitza'|'No visualitza' }
 */
function desaPermisos_(u, p) {
  if (!te_(u, 'Administrador') || u.sucre) throw errorPublic_('Només l\'administrador pot canviar els permisos.', 'permis');
  var nom = p.pestanya === 'Professorat' ? 'Professorat' : 'Correus';
  var ids = (p.ids || [p.id]).map(String);
  var registres = [], fets = [];
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var sh = full_(nom);
    asseguraColumna_(sh, 'Visualització', 'General');
    asseguraColumna_(sh, 'Excepcions', '@');
    if (nom === 'Correus') asseguraColumna_(sh, 'Nivell', '@');
    if (nom === 'Correus' && p.periode) { asseguraColumna_(sh, 'Actiu des de', 'dd/MM/yyyy'); asseguraColumna_(sh, 'Actiu fins a', 'dd/MM/yyyy'); }
    var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
    for (var i = 1; i < valors.length; i++) {
      var id = String(valors[i][iId]);
      if (ids.indexOf(id) < 0) continue;
      var f = filaObjecte_(cap, valors[i]), canvis = [];
      if (nom === 'Correus' && ['Equip directiu', 'Cap de departament', 'Coordinació', 'Administrador de sucre'].indexOf(f.Rol) < 0)
        throw errorPublic_('Els permisos de ' + f.Rol + ' no es poden canviar.', 'valor');
      var posa = function (col, v, txt) {
        var j = cap.indexOf(col);
        if (j < 0) throw errorPublic_('Falta la columna ' + col + ' a ' + nom + '.', 'estructura');
        if (String(valors[i][j]) === String(v)) return;
        sh.getRange(i + 1, j + 1).setValue(v);
        canvis.push([u, 'Permís: ' + txt, nom, id, mostra_(valors[i][j]), mostra_(v)]);
      };
      if ('visual' in p) posa('Visualització', p.visual === true, 'visualització');
      if ('edicio' in p && nom === 'Correus') posa('Edició bloquejada', p.edicio !== true, 'edició');
      if (p.excepcio || 'mode' in p) {
        var exc = llegeixExcepcions_(f.Excepcions);
        if (!String(f.Excepcions || '').trim() && nom === 'Correus') {        // passa els permisos antics a excepcions
          var tmp = { perm: {} }; permisosDeCorreu_(tmp, f); exc = tmp.perm[f.Rol].exc;
        }
        if (nom === 'Professorat' && f['Horari visible'] === false && exc.horari === undefined) exc.horari = false;
        if (p.excepcio) {
          var a = String(p.excepcio.area || '');
          if (!tipusArea_(nom === 'Professorat' ? 'Professorat' : f.Rol, a)) throw errorPublic_('Àrea desconeguda: ' + a, 'valor');
          if (p.excepcio.valor === true || p.excepcio.valor === false) exc[a] = p.excepcio.valor; else delete exc[a];
        }
        if ('mode' in p) {
          if (f.Rol !== 'Administrador de sucre' || MODES_SUCRE.indexOf(p.mode) < 0) throw errorPublic_('Mode no vàlid.', 'valor');
          exc.mode = p.mode;
        }
        posa('Excepcions', escriuExcepcions_(exc), 'excepcions');
        if (nom === 'Professorat' && cap.indexOf('Horari visible') >= 0 && valors[i][cap.indexOf('Horari visible')] === false)
          posa('Horari visible', true, 'horari visible (passa a excepcions)');
      }
      if (p.periode && nom === 'Correus') {
        var dd = dataDe_(p.periode.des), df = dataDe_(p.periode.fins);
        if (p.periode.des && !dd || p.periode.fins && !df) throw errorPublic_('Data no vàlida.', 'valor');
        if (dd && df && df < dd) throw errorPublic_('La data final no pot ser anterior a la inicial.', 'valor');
        posa('Actiu des de', dd || '', 'actiu des de');
        posa('Actiu fins a', df || '', 'actiu fins a');
      }
      if ('nivells' in p && f.Rol === 'Coordinació') posa('Nivell', (p.nivells || []).map(net).filter(Boolean).join('; '), 'nivell');
      if (canvis.length) {
        marcaControl_(sh, cap, i + 1, u, (Number(f['Versió']) || 0) + 1);
        registres = registres.concat(canvis);
      }
      fets.push(id);
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
  if (!fets.length) throw errorPublic_('No he trobat cap persona per desar.', 'no_trobat');
  return permisosPersones_(u);
}

/* ---------- Període d'activitat d'un càrrec (columnes «Actiu des de» i «Actiu fins a» de Correus) ---------- */
function dataDe_(v) {
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  var m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/) || null;
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = String(v || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
}
/** Avui és dins del període del càrrec (sense dates: sempre). La data final és inclosa. */
function dinsPeriode_(f) {
  var des = dataDe_(f['Actiu des de']), fins = dataDe_(f['Actiu fins a']), ara = new Date();
  var avui = new Date(ara.getFullYear(), ara.getMonth(), ara.getDate());
  return !(des && avui < des) && !(fins && avui > fins);
}
function isoDe_(v) { var d = dataDe_(v); return d ? Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd') : ''; }


/* ---------- Desiderates del professorat ---------- */
/** Configuració general: { obertes, des, fins } (dates en format aaaa-mm-dd). */
function configDesiderates_() {
  var ob = configuracio_('desiderates_obertes', false);
  return { obertes: ob === true || String(ob).toUpperCase() === 'TRUE', des: isoDe_(configuracio_('desiderates_des', '')) || '', fins: isoDe_(configuracio_('desiderates_fins', '')) || '' };
}
/** El botó general està encès i avui és dins el període (si n'hi ha). */
function desideratesObertes_() {
  var c = configDesiderates_();
  if (!c.obertes) return false;
  var avui = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return (!c.des || avui >= c.des) && (!c.fins || avui <= c.fins);
}
/** Pot pintar les desiderates d'aquest docent? Administrador i equip directiu: de tothom.
 *  Docent: les seves, si té el xec individual (sempre) o, sense excepció, si el general és obert i dins el període. */
function potDesiderates_(u, acronim) {
  if (u.sucre) return false;
  if (te_(u, 'Administrador') || te_(u, 'Equip directiu')) return true;
  if (acronim && u.acronims.indexOf(String(acronim)) >= 0) {
    var p = (u.perm || {}).Professorat;
    if (!p) return false;
    if (typeof p.exc.desiderates === 'boolean') return p.exc.desiderates;
    return desideratesObertes_();
  }
  return false;
}
/** Desiderates que pot pintar: { tots: bool, propis: bool } (per a la interfície). */
function permisDesiderates_(u) {
  var tots = !u.sucre && (te_(u, 'Administrador') || te_(u, 'Equip directiu'));
  // Grups: qui pot editar horaris (caps de departament: només els grups amb mòduls del seu departament)
  var grups = !u.sucre && !tots && potHoraris_(u), grupsPermesos = null;
  if (grups) {
    var deps = horarisDeps_(u);
    if (deps) {
      var g = {};
      llegirPestanya_('Mòduls per grup').files.forEach(function (f) { if (deps.indexOf(String(f.Departament)) >= 0 && f.Grup) g[String(f.Grup)] = true; });
      horarisGrups_(u).forEach(function (x) { g[String(x)] = true; });
      grupsPermesos = Object.keys(g);
    }
  }
  return { tots: tots, propis: tots || u.acronims.some(function (a) { return potDesiderates_(u, a); }), grups: tots || grups, grupsPermesos: grupsPermesos };
}
/** Cap de personal: la persona amb el càrrec «Direcció» (i l'administrador). */
function esDirector_(u) {
  if (u.sucre) return false;
  if (te_(u, 'Administrador')) return true;
  var ok = false;
  llegirPestanya_('Càrrecs').files.forEach(function (f) {
    if (f.Actiu !== false && String(f['Càrrec']).trim() === 'Direcció' && u.acronims.indexOf(String(f.Docent)) >= 0) ok = true;
  });
  return ok;
}
/** Desa la configuració general de les desiderates (només l'administrador). params: { obertes, des, fins } */
function desaConfigDesiderates_(u, p) {
  if (!te_(u, 'Administrador') || u.sucre) throw errorPublic_('Només l\'administrador pot canviar els permisos.', 'permis');
  var dd = p.des ? dataDe_(p.des) : null, df = p.fins ? dataDe_(p.fins) : null;
  if (p.des && !dd || p.fins && !df) throw errorPublic_('Data no vàlida.', 'valor');
  if (dd && df && df < dd) throw errorPublic_('La data final no pot ser anterior a la inicial.', 'valor');
  var abans = configDesiderates_(), registres = [];
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var sh = full_('Configuració'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
    var iId = cap.indexOf('ID'), iV = cap.indexOf('Valor'), iD = cap.indexOf('Descripció');
    var posa = function (clau, v, desc) {
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === clau) {
        if (String(valors[i][iV]) !== String(v)) { sh.getRange(i + 1, iV + 1).setValue(v); marcaControl_(sh, cap, i + 1, u, (Number(valors[i][cap.indexOf('Versió')]) || 0) + 1); }
        return;
      }
      var fila = cap.map(function (col) {
        return ({ 'ID': clau, 'Actiu': true, 'Valor': v, 'Descripció': desc, 'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 })[col];
      });
      sh.appendRow(fila.map(function (x) { return x === undefined ? '' : x; }));
      valors = sh.getDataRange().getValues();
    };
    posa('desiderates_obertes', p.obertes === true, 'Desiderates: el professorat les pot entrar (botó general de Permisos)');
    posa('desiderates_des', dd ? Utilities.formatDate(dd, Session.getScriptTimeZone(), 'yyyy-MM-dd') : '', 'Desiderates: data d\'inici del període (opcional)');
    posa('desiderates_fins', df ? Utilities.formatDate(df, Session.getScriptTimeZone(), 'yyyy-MM-dd') : '', 'Desiderates: data final del període (opcional)');
    SpreadsheetApp.flush();
    registres.push([u, 'Permís: desiderates del professorat', 'Configuració', 'desiderates',
      (abans.obertes ? 'Obertes' : 'Tancades') + ' ' + abans.des + '→' + abans.fins, (p.obertes ? 'Obertes' : 'Tancades') + ' ' + (p.des || '') + '→' + (p.fins || '')]);
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
  return permisosPersones_(u);
}
