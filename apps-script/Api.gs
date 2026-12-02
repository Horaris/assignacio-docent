/**
 * API de l'aplicació d'assignació docent (fase 1: sessió, rols i lectura).
 *
 * La web (GitHub Pages) envia peticions POST amb Content-Type text/plain i un JSON al cos:
 *   { "accio": "sessio" | "dades", "token": "<ID token de Google>", "params": {...} }
 * Resposta: { "ok": true, "dades": ... }  o  { "ok": false, "error": "missatge en català", "codi": "..." }
 *
 * Configuració (Propietats de l'script):
 *   CLIENT_ID → l'ID de client OAuth de Google (acaba en .apps.googleusercontent.com)
 */

var DOMINI = 'biada.net';
var ROLS_GESTIONATS_AL_FULL = ['Administrador', 'Equip directiu'];

/* ---------------- Entrada ---------------- */

function doGet() {
  return json_({ ok: true, missatge: 'API d\'assignació docent de l\'INS Miquel Biada. Funciona correctament.' });
}

function doPost(e) {
  var req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var usuari = autenticar_(req.token);
    var accio = ACCIONS[req.accio];
    if (!accio) throw errorPublic_('Acció desconeguda: ' + req.accio, 'accio');
    return json_({ ok: true, dades: accio(usuari, req.params || {}) });
  } catch (err) {
    if (!err.publica) console.error(err && err.stack || err);
    return json_({ ok: false, error: err.publica ? err.message : 'Error intern del servidor: ' + (err && err.message), codi: err.codi || 'intern' });
  }
}

var ACCIONS = {
  /** Inici de sessió: queda al registre i retorna el perfil. */
  sessio: function (u) {
    registrar_(u, 'Inici de sessió', '', '', '', u.rols.join(', '));
    return perfilPublic_(u);
  },
  /** Totes les dades que l'usuari pot veure, segons el seu rol. */
  dades: function (u) {
    var out = {};
    pestanyesVisibles_(u).forEach(function (nom) {
      var t = llegirPestanya_(nom);
      var cols = t.columnes.filter(function (c) { return potVeureColumna_(u, nom, c); });
      var files = t.files;
      if (nom === 'Professorat' && nomesProfessorat_(u)) {
        files = files.filter(function (f) { return f['Correu biada'] === u.email; });
      }
      out[nom] = {
        columnes: cols,
        files: files.map(function (f) { var o = {}; cols.forEach(function (c) { o[c] = f[c]; }); return o; })
      };
    });
    return { perfil: perfilPublic_(u), pestanyes: out, llegitA: new Date().toISOString() };
  }
};

/* ---------------- Autenticació ---------------- */

function autenticar_(token) {
  if (!token) throw errorPublic_('Cal iniciar sessió amb el compte de Google del centre.', 'sense_sessio');
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) throw errorPublic_('L\'API no està configurada: falta la propietat CLIENT_ID.', 'config');

  var cache = CacheService.getScriptCache();
  var clau = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var p = null, enCache = cache.get(clau);
  if (enCache) p = JSON.parse(enCache);
  else {
    var resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) throw errorPublic_('La sessió no és vàlida o ha caducat. Torna a iniciar sessió.', 'token');
    p = JSON.parse(resp.getContentText());
  }
  var ara = Date.now() / 1000;
  var motiu = null;
  if (p.aud !== clientId) motiu = 'token emès per a una altra aplicació';
  else if (['accounts.google.com', 'https://accounts.google.com'].indexOf(p.iss) < 0) motiu = 'emissor no vàlid';
  else if (Number(p.exp) < ara) motiu = 'caducat';
  else if (String(p.email_verified) !== 'true') motiu = 'correu no verificat';
  else if (p.hd !== DOMINI || !/@biada\.net$/i.test(p.email || '')) motiu = 'domini no permès';
  if (motiu) {
    if (motiu === 'domini no permès') registrar_({ email: p.email || '?', rols: [] }, 'Accés denegat (' + motiu + ')', '', '', '', '');
    throw errorPublic_(motiu === 'caducat' ? 'La sessió ha caducat. Torna a iniciar sessió.'
      : motiu === 'domini no permès' ? 'Només es pot entrar amb un compte @' + DOMINI + '.'
      : 'No s\'ha pogut verificar la sessió (' + motiu + ').', 'token');
  }
  if (!enCache) cache.put(clau, JSON.stringify(p), Math.max(1, Math.min(21600, Math.floor(Number(p.exp) - ara - 30))));

  var u = rolsDe_(String(p.email).toLowerCase());
  u.nom = p.name || '';
  if (!u.rols.length) {
    registrar_(u, 'Accés denegat (sense rol)', '', '', '', '');
    throw errorPublic_('El correu ' + u.email + ' no té accés a l\'aplicació. Si creus que és un error, parla amb l\'administrador.', 'sense_rol');
  }
  return u;
}

/** Rols d'un correu, llegits de Correus i de Professorat. */
function rolsDe_(email) {
  var u = { email: email, rols: [], departaments: [], acronims: [], avisos: [] };
  llegirPestanya_('Correus').files.forEach(function (f) {
    if (f.Actiu === false || String(f.Correu).toLowerCase() !== email) return;
    if (u.rols.indexOf(f.Rol) < 0) u.rols.push(f.Rol);
    if (f.Rol === 'Cap de departament' && f.Departament && u.departaments.indexOf(f.Departament) < 0) u.departaments.push(f.Departament);
  });
  var altres = u.rols.filter(function (r) { return ['Administrador', 'Equip directiu'].indexOf(r) < 0; });
  if (u.rols.length > 1 && !(u.rols.length === 2 && altres.length === 0))
    u.avisos.push('Aquest correu té més d\'un rol a Correus (' + u.rols.join(', ') + '): només es permet Administrador + Equip directiu.');
  llegirPestanya_('Professorat').files.forEach(function (f) {
    if (f.Actiu === false || String(f['Correu biada']).toLowerCase() !== email) return;
    if (u.rols.indexOf('Professorat') < 0) u.rols.push('Professorat');
    if (u.acronims.indexOf(f['Acrònim']) < 0) u.acronims.push(f['Acrònim']);
  });
  return u;
}

function te_(u, rol) { return u.rols.indexOf(rol) >= 0; }
function nomesProfessorat_(u) { return u.rols.length === 1 && u.rols[0] === 'Professorat'; }

function perfilPublic_(u) {
  return { email: u.email, nom: u.nom, rols: u.rols, departaments: u.departaments, acronims: u.acronims, avisos: u.avisos };
}

/* ---------------- Permisos de lectura ---------------- */

function pestanyesVisibles_(u) {
  var totes = Object.keys(ESQUEMA);
  if (te_(u, 'Administrador')) return totes;
  if (te_(u, 'Equip directiu')) return totes.filter(function (n) { return n !== 'Registre'; });
  if (te_(u, 'Coordinació') || te_(u, 'Cap de departament'))
    return totes.filter(function (n) { return ['Registre', 'Correus'].indexOf(n) < 0; });
  // Professorat: de moment, només les dades de referència i la seva fitxa
  return ['Configuració', 'Departaments', 'Especialitats', 'Ensenyaments', 'Cicles', 'Grups', 'Mòduls', 'Mòduls per grup', 'Espais', 'Professorat'];
}

function potVeureColumna_(u, nomPestanya, col) {
  var def = columnesDe(nomPestanya).filter(function (c) { return c.nom === col; })[0];
  if (def && def.sensible) return te_(u, 'Administrador') || te_(u, 'Equip directiu');
  return true;
}

/* ---------------- Lectura del full ---------------- */

/** Llegeix una pestanya pel nom de les capçaleres. Retorna { columnes, files:[{capçalera: valor}] }. */
function llegirPestanya_(nom) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(nom);
  if (!sh) throw errorPublic_('Al full no hi ha la pestanya "' + nom + '".', 'estructura');
  var valors = sh.getDataRange().getValues();
  if (!valors.length) return { columnes: [], files: [] };
  var cap = valors[0].map(function (c) { return String(c).trim(); });
  var tz = Session.getScriptTimeZone();
  var tipus = {};
  (ESQUEMA[nom] ? columnesDe(nom) : []).forEach(function (c) { tipus[c.nom] = c.tipus; });
  var files = [];
  for (var i = 1; i < valors.length; i++) {
    var fila = valors[i];
    if (fila.every(function (x) { return x === '' || x === null || x === false; })) continue;
    var o = { _fila: i + 1 };
    cap.forEach(function (c, j) {
      if (!c) return;
      var x = fila[j];
      if (x instanceof Date) x = Utilities.formatDate(x, tz, tipus[c] === 'data' ? 'yyyy-MM-dd' : "yyyy-MM-dd'T'HH:mm:ss");
      else if (tipus[c] === 'text' && x !== '' && x !== null) x = String(x);
      o[c] = x;
    });
    files.push(o);
  }
  return { columnes: cap.filter(function (c) { return c; }), files: files };
}

/* ---------------- Registre ---------------- */

function registrar_(u, accio, pestanya, idFila, abans, despres) {
  try {
    var lock = LockService.getDocumentLock();
    lock.waitLock(10000);
    try {
      var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Registre');
      if (!sh) return;
      sh.appendRow([new Date(), u.email || '', u.suplantat || '', (u.rols || []).join(', '), accio, pestanya || '', idFila || '',
        abans == null ? '' : String(abans), despres == null ? '' : String(despres)]);
    } finally { lock.releaseLock(); }
  } catch (err) { console.error('No s\'ha pogut escriure al registre: ' + err); }
}

/* ---------------- Utilitats ---------------- */

function errorPublic_(missatge, codi) { var e = new Error(missatge); e.publica = true; e.codi = codi; return e; }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function autoritzar() {
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=prova', { muteHttpExceptions: true });
  Logger.log('Connexió externa correcta (resposta ' + r.getResponseCode() + '). Compte: ' + Session.getEffectiveUser().getEmail());
  Logger.log('CLIENT_ID configurat: ' + (PropertiesService.getScriptProperties().getProperty('CLIENT_ID') ? 'sí' : 'NO'));
}