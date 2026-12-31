/**
 * API de l'aplicació d'assignació docent (fase 1: sessió, rols, lectura i edició de dades per l'administrador).
 *
 * La web (GitHub Pages) envia peticions POST amb Content-Type text/plain i un JSON al cos:
 *   { "accio": "sessio" | "dades" | "desa" | "afegeix" | "desaBloc" | "esborraBloc" | "estatDepartament",
 *     "token": "<ID token de Google>", "params": {...} }
 * Resposta: { "ok": true, "dades": ... }  o  { "ok": false, "error": "missatge en català", "codi": "..." }
 *
 * Configuració (Propietats de l'script):
 *   CLIENT_ID → l'ID de client OAuth de Google (acaba en .apps.googleusercontent.com)
 */

var DOMINI = 'biada.net';
/** Úniques accions que pot fer l'administrador de sucre: només lectura. */
var ACCIONS_SUCRE = ['sessio', 'dades', 'pestanya', 'registre', 'presencia', 'cursos', 'propostes', 'versionsHorari', 'estatVersioHorari'];
var ROLS_GESTIONATS_AL_FULL = ['Administrador', 'Equip directiu'];

/* ---------------- Entrada ---------------- */

function doGet() {
  return json_({ ok: true, missatge: 'API d\'assignació docent de l\'INS Miquel Biada. Funciona correctament.' });
}

function doPost(e) {
  var req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    EN_PETICIO_ = true; REGISTRE_PENDENT_ = [];
    preparaCurs_(req.curs);                                  // curs demanat (o el per defecte), abans de llegir rols
    var usuari = autenticar_(req.token);
    var sucre = usuari.sucre === true;                       // es decideix amb l'usuari real, abans de cap suplantació
    var modeSucre = usuari.sucreMode || 'Edita';
    if (req.suplanta) usuari = suplanta_(usuari, req.suplanta);
    usuari = comprovaCurs_(usuari, req.accio);
    if (sucre) {
      usuari.sucre = true;
      // Suplantant algú de l'equip directiu, l'administrador de sucre només pot consultar
      usuari.sucreMode = modeSucre === 'No visualitza' ? modeSucre : (req.suplanta && te_(usuari, 'Equip directiu') ? 'Visualitza' : modeSucre);
      if (ACCIONS_SUCRE.indexOf(req.accio) < 0) throw errorPublic_('🍬 Administrador de sucre: els canvis no es desen mai al full.', 'sucre');
    }
    var accio = ACCIONS[req.accio];
    if (!accio) throw errorPublic_('Acció desconeguda: ' + req.accio, 'accio');
    mantenDespert_();
    if (calProposta_(usuari, req.accio)) { var prop = creaProposta_(usuari, req.accio, req.params || {}); tancaPeticio_(); return json_({ ok: true, dades: prop }); }
    comprovaEstatEdicio_(usuari, req.accio);
    var res = accio(usuari, req.params || {});
    tancaPeticio_();
    return json_({ ok: true, dades: res });
  } catch (err) {
    try { tancaPeticio_(); } catch (e2) {}
    if (!err.publica) console.error(err && err.stack || err);
    return json_({ ok: false, error: err.publica ? err.message : 'Error intern del servidor: ' + (err && err.message), codi: err.codi || 'intern' });
  }
}

var ACCIONS = {
  /** Inici de sessió: queda al registre i retorna el perfil. */
  sessio: function (u) {
    registrar_(u, u.real ? 'Inici de suplantació' : 'Inici de sessió', '', '', '', u.rols.join(', '));
    return Object.assign(perfilPublic_(u), infoCursos_(u));
  },
  /** Cursos: llista, curs nou, esborrar un curs en preparació i canviar-ne l'estat (administrador). */
  cursos: function (u) { return infoCursos_(u); },
  nouCurs: function (u, p) { return nouCurs_(u, p); },
  esborraCurs: function (u, p) { return esborraCurs_(u, p); },
  desaCurs: function (u, p) { return desaCurs_(u, p); },
  /** Curs nou: copiar l'assignació del curs anterior, continuïtat del professorat i desfer per proves. */
  copiaAssignacio: function (u, p) { return copiaAssignacio_(u, p); },
  preparaSessionsCursNou: function (u, p) { return preparaSessionsCursNou_(u, p); },
  buidaDepartament: function (u, p) { return buidaDepartament_(u, p); },
  desaContinuitat: function (u, p) { return desaContinuitat_(u, p); },
  reiniciaContinuitat: function (u) { return reiniciaContinuitat_(u); },
  /** Permisos per persona (pantalla Permisos, només administrador). */
  permisosPersones: function (u) { return permisosPersones_(u); },
  desaPermisos: function (u, p) { return desaPermisos_(u, p); },
  /** Estats del curs: horari publicat per departament i propostes de canvi (curs productiu). */
  publicaHorari: function (u, p) { return publicaHorari_(u, p); },
  propostes: function (u) { return propostes_(u); },
  resolProposta: function (u, p) { return resolProposta_(u, p); },
  retiraProposta: function (u, p) { return retiraProposta_(u, p); },
  /** Totes les dades que l'usuari pot veure, segons el seu rol. */
  /**
   * params (opcionals, per carregar en paral·lel): { nomes: [pestanyes], excepte: [pestanyes], meta: true|false }
   * Sense params retorna-ho tot (com sempre). Amb meta = false només retorna { pestanyes }.
   */
  dades: function (u, p) {
    p = p || {};
    var out = {}, aDemanda = [], ordre = [];
    pestanyesVisibles_(u).forEach(function (nom) {
      if (nom === 'Registre') return;                       // es consulta amb l'acció "registre"
      if (!llibrePer_(nom).getSheetByName(nom)) return;     // pestanya encara no creada
      if (PESTANYES_A_DEMANDA.indexOf(nom) >= 0) { aDemanda.push(nom); return; }   // es carrega en obrir-la (acció "pestanya")
      ordre.push(nom);
      if (p.nomes && p.nomes.indexOf(nom) < 0) return;
      if (p.excepte && p.excepte.indexOf(nom) >= 0) return;
      out[nom] = dadesPestanya_(u, nom, true);              // compacte i sense columnes de control
    });
    if (p.meta === false) return { pestanyes: out, parcial: true, versions: versionsDe_(Object.keys(out)) };
    return {
      perfil: perfilPublic_(u), pestanyes: out, versions: versionsDe_(ordre), llegitA: new Date().toISOString(), pestanyesADemanda: aDemanda, ordre: ordre,
      esquema: esquemaPublic_(ordre.concat(aDemanda)), llistes: LLISTES, potEditar: te_(u, 'Administrador'),
      rolsProtegits: ROLS_GESTIONATS_AL_FULL,
      departamentsEditables: departamentsEditables_(u),
      potGestionar: potGestionar_(u),
      directori: null,                                      // el professorat ja rep el nom dels companys a Professorat
      permisos: permisos_(u),
      cursos: infoCursos_(u),
      versioApi: VERSIO_API
    };
  },

  /**
   * Una pestanya que no es carrega en obrir l'app (p. ex. RAs): es demana quan s'obre a "Dades del full".
   * params: { nom }
   */
  pestanya: function (u, p) {
    var nom = String(p.nom || '');
    if (pestanyesVisibles_(u).indexOf(nom) < 0 || nom === 'Registre') throw errorPublic_('No pots veure la pestanya ' + nom + '.', 'permis');
    if (!llibrePer_(nom).getSheetByName(nom)) throw errorPublic_('La pestanya ' + nom + ' no existeix.', 'no_trobat');
    return { nom: nom, pestanya: dadesPestanya_(u, nom, false), llegitA: new Date().toISOString() };
  },

  /**
   * Fase 3 · Esborra una fila (professorat o plaça de càrrec; l'administrador, qualsevol pestanya editable).
   * params: { pestanya, id, versio }
   */
  esborraFila: function (u, p) {
    comprovaEscriptura_(u, p.pestanya);
    var nom = p.pestanya, registres = [], resultat;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_(nom), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
      var iId = cap.indexOf('ID'), r = -1;
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(p.id)) { r = i; break; }
      if (r < 0) throw errorPublic_('No trobo la fila ' + p.id + ' a ' + nom + '. Torna a carregar les dades.', 'no_trobat');
      var actual = filaObjecte_(cap, valors[r]);
      if (filaProtegida_(nom, actual)) throw errorPublic_('Les files amb rol Administrador o Equip directiu només es poden esborrar directament al full.', 'protegida');
      if (nom === 'Correus' && String(actual.Correu || '').toLowerCase() === String(u.real || u.email).toLowerCase())
        throw errorPublic_('No et pots treure a tu mateix.', 'protegida');
      if (p.versio !== undefined && p.versio !== null && p.versio !== '' && Number(p.versio) !== (Number(actual['Versió']) || 0))
        throw conflicte_(actual, 'aquesta fila');
      if (nom === 'Càrrecs') {
        var jMare = cap.indexOf('Plaça mare'), fills = [];
        for (var k = 1; k < valors.length; k++) if (String(valors[k][jMare]) === String(p.id)) fills.push(valors[k][iId]);
        if (fills.length) throw errorPublic_('No es pot esborrar: hi ha places que en depenen (' + fills.join(', ') + '). Esborra-les o canvia\'n la plaça mare primer.', 'valor');
      }
      sh.deleteRow(r + 1);
      registres.push([u, 'Fila esborrada', nom, p.id, JSON.stringify(actual, sensiblesFora_(nom)), '', desferFila_(nom, p.id, actual)]);
      resultat = { esborrat: String(p.id) };
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  },

  /**
   * Fase 4 · Crea un full de Google nou amb el resum del departament i el comparteix amb qui l'ha demanat.
   * params: { departament, nom, fulls: [{ nom, files: [[...]] }] }
   */
  exportaDepartament: function (u, p) {
    var dep = String(p.departament || '');
    var pot = te_(u, 'Administrador') || te_(u, 'Equip directiu') || te_(u, 'Coordinació')
      || (te_(u, 'Cap de departament') && u.departaments.indexOf(dep) >= 0);
    if (!pot) throw errorPublic_('No pots exportar el departament ' + dep + '.', 'permis');
    if (!p.fulls || !p.fulls.length || p.fulls.length > 6) throw errorPublic_('Dades d\'exportació incorrectes.', 'valor');
    var curs = String(configuracio_('curs_actiu', '') || '');
    var titol = 'Assignació ' + dep + (curs ? ' · ' + curs : '') + ' · ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy HH.mm');
    var ss = SpreadsheetApp.create(titol);
    p.fulls.forEach(function (f, i) {
      var files = (f.files || []).slice(0, 5000);
      var amplada = files.reduce(function (m, r) { return Math.max(m, r.length); }, 1);
      var dades = files.map(function (r) {
        var o = r.slice(0, amplada).map(function (v) { return v === null || v === undefined ? '' : (typeof v === 'number' || typeof v === 'boolean' ? v : String(v)); });
        while (o.length < amplada) o.push('');
        return o;
      });
      var sh = i === 0 ? ss.getSheets()[0] : ss.insertSheet();
      sh.setName(String(f.nom || ('Full ' + (i + 1))).slice(0, 90));
      if (!dades.length) return;
      sh.getRange(1, 1, dades.length, amplada).setValues(dades);
      sh.getRange(1, 1, 1, amplada).setFontWeight('bold').setBackground('#e8eef7');
      sh.setFrozenRows(1);
      dades.forEach(function (r, k) { if (k > 0 && r.length > 1 && r.slice(1).every(function (x) { return x === ''; })) sh.getRange(k + 1, 1, 1, amplada).setFontWeight('bold').setBackground('#f3f3f3'); });
      var regla = SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0).setFontColor('#c62828').setBold(true)
        .setRanges([sh.getRange(2, 1, Math.max(dades.length - 1, 1), amplada)]).build();
      sh.setConditionalFormatRules([regla]);
      sh.autoResizeColumns(1, amplada);
    });
    var compartit = true;
    try { ss.addEditor(u.real || u.email); } catch (e) { compartit = false; }
    registrar_(u, 'Exportació a Google Sheets', 'Departaments', dep, '', ss.getUrl());
    return { url: ss.getUrl(), nom: titol, compartit: compartit };
  },

  /**
   * Tauler › Espais: exporta les tres taules (Distribució d'espai, Grups i aules de teoria, Aules de cada grup) a un full de Google nou,
   * amb els colors de les pastilles. params: { fulls: [{ nom, files: [[valor]], fons: [[#color|null]], lletra: [[#color|null]], negreta: [fila], centra }] }
   */
  exportaEspais: function (u, p) {
    if (u.sucre || !(te_(u, 'Administrador') || te_(u, 'Equip directiu'))) throw errorPublic_('Només l\'administrador i l\'equip directiu poden exportar els espais.', 'permis');
    if (!p.fulls || !p.fulls.length || p.fulls.length > 3) throw errorPublic_('Dades d\'exportació incorrectes.', 'valor');
    var curs = String(configuracio_('curs_actiu', '') || '');
    var titol = 'Espais' + (curs ? ' · ' + curs : '') + ' · ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MM-yyyy HH.mm');
    var ss = SpreadsheetApp.create(titol);
    var esColor = function (c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : null; };
    p.fulls.forEach(function (f, i) {
      var files = (f.files || []).slice(0, 3000);
      var ample = Math.min(60, files.reduce(function (m, r) { return Math.max(m, (r || []).length); }, 1));
      var quadra = function (mat, net) {
        return files.map(function (r, k) {
          var o = ((mat || [])[k] || []).slice(0, ample).map(net);
          while (o.length < ample) o.push(net(null));
          return o;
        });
      };
      var valors = quadra(files, function (v) { return v === null || v === undefined ? '' : (typeof v === 'number' || typeof v === 'boolean' ? v : String(v).slice(0, 500)); });
      var fons = quadra(f.fons, esColor), lletra = quadra(f.lletra, function (c) { return esColor(c) || '#000000'; });
      (f.negreta || []).forEach(function (n) {             // les files de títol, amb el color de fons d'una punta a l'altra
        var r = fons[n - 1]; if (!r) return;
        var c = r[0];
        for (var k = 0; k < r.length; k++) { if (r[k]) c = r[k]; else r[k] = c; }
      });
      var sh = i === 0 ? ss.getSheets()[0] : ss.insertSheet();
      sh.setName(String(f.nom || ('Full ' + (i + 1))).slice(0, 90));
      if (!valors.length) return;
      var rg = sh.getRange(1, 1, valors.length, ample);
      rg.setNumberFormat('@').setValues(valors).setBackgrounds(fons).setFontColors(lletra).setVerticalAlignment('middle')
        .setFontFamily('Roboto Mono').setFontSize(9);
      if (f.centra) rg.setHorizontalAlignment('center');
      (f.negreta || []).forEach(function (n) { if (n >= 1 && n <= valors.length) sh.getRange(n, 1, 1, ample).setFontWeight('bold'); });
      sh.setFrozenRows(1);
      sh.autoResizeColumns(1, ample);
    });
    var compartit = true;
    try { ss.addEditor(u.real || u.email); } catch (e) { compartit = false; }
    registrar_(u, 'Exportació a Google Sheets', 'Ocupació espais', '', '', ss.getUrl());
    return { url: ss.getUrl(), nom: titol, compartit: compartit };
  },

  /**
   * Fase 5 · Registre d'accions (només administrador). params: { des, fins (yyyy-mm-dd), limit }
   * Retorna les files més recents primer.
   */
  registre: function (u, p) {
    if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot consultar el registre.', 'permis');
    var sh = full_('Registre'), n = sh.getLastRow();
    if (n < 2) return { columnes: capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()), files: [], total: 0 };
    var limit = Math.min(Number(p.limit) || 3000, 10000);
    var ncol = sh.getLastColumn(), cap = capcalera_(sh.getRange(1, 1, 1, ncol).getValues());
    var des = p.des ? new Date(p.des + 'T00:00:00') : null, fins = p.fins ? new Date(p.fins + 'T23:59:59') : null;
    var tz = Session.getScriptTimeZone(), out = [], fila = n, bloc = 2000;
    while (fila >= 2 && out.length < limit) {
      var ini = Math.max(2, fila - bloc + 1);
      var valors = sh.getRange(ini, 1, fila - ini + 1, ncol).getValues();
      for (var i = valors.length - 1; i >= 0 && out.length < limit; i--) {
        var d = valors[i][0];
        if (d instanceof Date) {
          if (fins && d > fins) continue;
          if (des && d < des) { fila = 0; break; }
        }
        var o = {};
        cap.forEach(function (c, j) { o[c] = valors[i][j] instanceof Date ? Utilities.formatDate(valors[i][j], tz, 'yyyy-MM-dd HH:mm:ss') : valors[i][j]; });
        o._fila = ini + i;
        if (!potVeureColumna_(u, String(o['Pestanya'] || ''), String(o['Acció'] || '').replace(/^.*?: /, ''))) { o['Valor anterior'] = '•••'; o['Valor nou'] = '•••'; }
        o._desfet = String(o['Desfet'] || '');
        o._desfer = !o._desfet && esDesfeible_(o);
        delete o['Desfer']; delete o['Desfet'];
        out.push(o);
      }
      if (fila === 0) break;
      fila = ini - 1;
    }
    return { columnes: cap.filter(function (c) { return c !== 'Desfer' && c !== 'Desfet'; }), files: out, total: n - 1 };
  },

  /** Desfà canvis marcats al registre (només administrador). params: { files: [número de fila del registre] } */
  desfes: function (u, p) { return desfes_(u, p); },

  /**
   * Fase 5 · Presència: cada usuari envia un senyal periòdic amb on és; retorna qui més hi ha connectat.
   * params: { lloc }
   */
  /** Marca com a llegits els avisos fins a l'instant t. */
  avisosLlegits: function (u, p) {
    PropertiesService.getScriptProperties().setProperty(clauAvisos_() + '|vist|' + String(u.real || u.email).toLowerCase(), String(Number(p.t) || Date.now()));
    return { ok: true };
  },

  presencia: function (u, p) {
    var cache = CacheService.getScriptCache(), lock = LockService.getScriptLock(), ara = Date.now(), llista = {};
    var real = u.real || u.email;
    lock.waitLock(5000);
    try {
      try { llista = JSON.parse(cache.get('presencia') || '{}'); } catch (e) { llista = {}; }
      Object.keys(llista).forEach(function (k) { if (ara - llista[k].t > 150000) delete llista[k]; });
      llista[real] = { nom: u.nomReal || u.nom || real, lloc: String(p.lloc || ''), t: ara };
      cache.put('presencia', JSON.stringify(llista), 600);
    } finally { lock.releaseLock(); }
    var noms = [];
    if (p.versions) pestanyesVisibles_(u).forEach(function (n) { if (n !== 'Registre' && PESTANYES_A_DEMANDA.indexOf(n) < 0) noms.push(n); });
    return { altres: Object.keys(llista).filter(function (k) { return k !== real; }).map(function (k) {
      return { email: k, nom: llista[k].nom, lloc: llista[k].lloc };
    }), versions: p.versions ? versionsDe_(noms) : null, avisos: avisosPer_(u) };
  },

  /** Fase 3 · Marca un docent com a no actiu: la fila passa a "Professorat no actiu". params: { id, motiu } */
  baixaDocent: function (u, p) {
    comprovaEscriptura_(u, 'Professorat');
    return mouFila_(u, 'Professorat', 'Professorat no actiu', p.id, { 'Data de baixa': new Date(), 'Motiu': net(p.motiu) }, 'Baixa (no actiu)');
  },

  /** Fase 3 · Recupera un docent de "Professorat no actiu". params: { id } */
  recuperaDocent: function (u, p) {
    comprovaEscriptura_(u, 'Professorat no actiu');
    return mouFila_(u, 'Professorat no actiu', 'Professorat', p.id, {}, 'Recuperat (actiu)');
  },

  /**
   * Fase 2 · Crea o modifica un bloc d'hores d'un mòdul.
   * params: { id (buit si és nou), versio, bloc: { Grup, Mòdul, Durada, Modalitat, Docent 1, Espais 1, Docent 2, Mòdul 2, Espais 2 } }
   */
  desaBloc: function (u, p) {
    var registres = [], resultat;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Blocs');
      if (p.bloc && 'Número' in p.bloc) asseguraColumna_(sh, 'Número', 'General');
      if (p.bloc && p.bloc['Desdoblament quadrimestral']) asseguraColumna_(sh, 'Desdoblament quadrimestral', '@');
      if (p.bloc && p.bloc['Va després de']) asseguraColumna_(sh, 'Va després de', '@');
      if (p.bloc && p.bloc.Quadrimestre) asseguraColumna_(sh, 'Quadrimestre', '@');
      if (p.bloc && p.bloc.Paquet) asseguraColumna_(sh, 'Paquet', '@');
      if (p.bloc && p.bloc.Modalitat === 'Quadrimestral') asseguraLlista_('Modalitat');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var r = -1, actual = null;
      if (p.id) {
        for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(p.id)) { r = i; break; }
        if (r < 0) throw errorPublic_('Aquest bloc ja no existeix. Torna a carregar les dades.', 'no_trobat');
        actual = filaObjecte_(cap, valors[r]);
        comprovaEdicioBloc_(u, actual.Grup, actual['Mòdul']);
        var versio = Number(actual['Versió']) || 0;
        if (p.versio !== undefined && p.versio !== null && p.versio !== '' && Number(p.versio) !== versio)
          throw conflicte_(actual, 'aquest bloc');
      }
      var b = validaBloc_(p.bloc || {});
      if (b['Va després de']) comprovaSeguit_(valors, cap, p.id || '', b);
      comprovaEdicioBloc_(u, b.Grup, b['Mòdul']);
      var fila = {};
      Object.keys(b).forEach(function (k) { fila[k] = b[k]; });
      fila['Mòdul 1'] = b['Mòdul'];
      fila['Darrera modificació'] = new Date(); fila['Modificat per'] = u.real || u.email;
      if (r < 0) {
        var existents = {};
        for (var q = 1; q < valors.length; q++) existents[String(valors[q][iId])] = true;
        fila.ID = idAutomatic_('Blocs', fila, existents); fila.Actiu = true; fila['Versió'] = 1;
        var n = valors.length + 1;
        sh.getRange(n, 1, 1, cap.length).setValues([cap.map(function (c) { return c in fila ? fila[c] : ''; })]);
        var ja = cap.indexOf('Actiu');
        if (ja >= 0) sh.getRange(n, ja + 1).insertCheckboxes().setValue(true);
        registres.push([u, 'Bloc nou', 'Blocs', fila.ID, '', resumBloc_(fila), desferNova_('Blocs', fila.ID, 1)]);
      } else {
        fila.ID = actual.ID; fila.Actiu = actual.Actiu; fila['Versió'] = (Number(actual['Versió']) || 0) + 1;
        var nouValors = cap.map(function (c) { return c in fila ? fila[c] : valors[r][cap.indexOf(c)]; });
        sh.getRange(r + 1, 1, 1, cap.length).setValues([nouValors]);
        var dif = {};
        cap.forEach(function (c, j) { if (c && COLUMNES_CONTROL_DESFER.indexOf(c) < 0 && !iguals_(valors[r][j], nouValors[j])) dif[c] = [valors[r][j], nouValors[j]]; });
        registres.push([u, 'Bloc modificat', 'Blocs', fila.ID, resumBloc_(actual), resumBloc_(fila), desferCel_('Blocs', fila.ID, dif)]);
      }
      SpreadsheetApp.flush();
      resultat = { bloc: llegirFilaPerId_('Blocs', fila.ID) };
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  },

  /** Fase 2 · Esborra un bloc. params: { id } */
  esborraBloc: function (u, p) {
    var registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Blocs'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      for (var i = 1; i < valors.length; i++) {
        if (String(valors[i][iId]) !== String(p.id)) continue;
        var actual = filaObjecte_(cap, valors[i]);
        comprovaEdicioBloc_(u, actual.Grup, actual['Mòdul']);
        sh.deleteRow(i + 1);
        registres.push([u, 'Bloc esborrat', 'Blocs', p.id, resumBloc_(actual), '', desferFila_('Blocs', p.id, actual)]);
        return { esborrat: p.id };
      }
      throw errorPublic_('Aquest bloc ja no existeix. Torna a carregar les dades.', 'no_trobat');
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
  },

  /**
   * Grup per reptes (CEFA…): els blocs del grup no van per mòduls (codi REPTES), només dia, docents i aules.
   * params: { grup, valor: true | false }
   */
  desaReptes: function (u, p) {
    if (teMestre_() && estatCurs_() === 'Productiu' && !esDireccio_(u))
      throw errorPublic_('En un curs productiu només direcció pot canviar la metodologia d\'un grup.', 'curs_estat');
    var grup = net(p.grup), valor = p.valor === true;
    var dep = departamentDelGrup_(grup);
    if (!dep) throw errorPublic_('El grup ' + grup + ' no té mòduls.', 'valor');
    var primer = llegirPestanya_('Mòduls per grup').files.filter(function (f) { return String(f.Grup) === grup && f.Actiu !== false && f.Departament === dep; })[0];
    comprovaEdicioBloc_(u, grup, primer['Mòdul']);
    var registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Grups');
      asseguraColumna_(sh, 'Per reptes', 'General');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), j = cap.indexOf('Per reptes'), r = -1;
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === grup) { r = i; break; }
      if (r < 0) throw errorPublic_('El grup ' + grup + ' no existeix.', 'valor');
      if (valors[r][j] !== valor) {
        sh.getRange(r + 1, j + 1).insertCheckboxes().setValue(valor);
        var obj = filaObjecte_(cap, valors[r]);
        marcaControl_(sh, cap, r + 1, u, (Number(obj['Versió']) || 0) + 1);
        registres.push([u, 'Grup per reptes', 'Grups', grup, String(valors[r][j] === true), String(valor), desferCel_('Grups', grup, { 'Per reptes': [valors[r][j], valor] })]);
      }
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { pestanya: dadesPestanya_(u, 'Grups', false) };
  },

  /**
   * Mòdul quadrimestral: marca el quadrimestre (1r / 2n) d'un mòdul d'un grup i el mòdul amb què va lligat
   * (que fa l'altre quadrimestre a la mateixa franja). La parella es manté sempre simètrica.
   * params: { grup, modul, quadrimestre: '1r' | '2n' | '' (anual), lligat: codi del mòdul | '' }
   */
  desaQuadrimestral: function (u, p) {
    if (teMestre_() && estatCurs_() === 'Productiu' && !esDireccio_(u))
      throw errorPublic_('En un curs productiu només direcció pot canviar si un mòdul és quadrimestral.', 'curs_estat');
    var grup = net(p.grup), modul = net(p.modul), q = net(p.quadrimestre), lligat = net(p.lligat);
    // Període (CEFA i semblants): mòduls que es fan un darrere l'altre a les mateixes franges (P1, P2…). Exclou el quadrimestral.
    var periode = p.periode === undefined ? null : net(p.periode);
    if (periode && LLISTES['Període'].indexOf(periode) < 0) throw errorPublic_('Període no vàlid: ' + periode, 'valor');
    if (periode) { q = ''; lligat = ''; }
    if (q && LLISTES['Quadrimestre'].indexOf(q) < 0) throw errorPublic_('Quadrimestre no vàlid: ' + q, 'valor');
    if (!q) lligat = '';
    if (q && !lligat) throw errorPublic_('Tria amb quin mòdul va lligat (el que fa l\'altre quadrimestre).', 'valor');
    if (lligat && lligat === modul) throw errorPublic_('Un mòdul no pot anar lligat amb ell mateix.', 'valor');
    comprovaEdicioBloc_(u, grup, modul);
    var registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Mòduls per grup');
      var cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
      ['Quadrimestre', 'Lligat amb'].concat(periode !== null ? ['Període'] : []).forEach(function (nom) {
        if (cap.indexOf(nom) >= 0) return;
        var abans = cap.indexOf('Darrera modificació'), j;
        if (abans >= 0) { sh.insertColumnBefore(abans + 1); j = abans; } else j = cap.length;
        sh.getRange(1, j + 1).setValue(nom).setFontWeight('bold');
        if (sh.getMaxRows() > 1) sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@').clearDataValidations();
        cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
      });
      var valors = sh.getDataRange().getValues(), jG = cap.indexOf('Grup'), jM = cap.indexOf('Mòdul'), jA = cap.indexOf('Actiu');
      var jQ = cap.indexOf('Quadrimestre'), jL = cap.indexOf('Lligat amb'), jP = cap.indexOf('Període'), fila = {};
      for (var i = 1; i < valors.length; i++) {
        if (String(valors[i][jG]) !== grup || valors[i][jA] === false) continue;
        fila[String(valors[i][jM])] = i;
      }
      if (fila[modul] === undefined) throw errorPublic_('El mòdul ' + modul + ' no és del grup ' + grup + '.', 'valor');
      if (lligat && fila[lligat] === undefined) throw errorPublic_('El mòdul ' + lligat + ' no és del grup ' + grup + '.', 'valor');
      var canvis = {};                                              // mòdul → [quadrimestre, lligat]
      function posa(m, qq, ll) { canvis[m] = [qq, ll]; }
      function vellLligat(m) { var r = fila[m]; return r === undefined ? '' : String(valors[r][jL] || ''); }
      // Desfer els lligams antics que ja no valen
      var antic = vellLligat(modul);
      if (antic && antic !== lligat && fila[antic] !== undefined && vellLligat(antic) === modul) posa(antic, '', '');
      if (lligat) {
        var anticParella = vellLligat(lligat);
        if (anticParella && anticParella !== modul && fila[anticParella] !== undefined && vellLligat(anticParella) === lligat) posa(anticParella, '', '');
        posa(lligat, q === '1r' ? '2n' : '1r', modul);
      }
      posa(modul, q, lligat);
      Object.keys(canvis).forEach(function (m) {
        var r = fila[m], c = canvis[m], dif = {};
        if (String(valors[r][jQ] || '') !== c[0]) { sh.getRange(r + 1, jQ + 1).setValue(c[0]); dif['Quadrimestre'] = [valors[r][jQ], c[0]]; }
        if (String(valors[r][jL] || '') !== c[1]) { sh.getRange(r + 1, jL + 1).setValue(c[1]); dif['Lligat amb'] = [valors[r][jL], c[1]]; }
        if (m === modul && periode !== null && jP >= 0 && String(valors[r][jP] || '') !== periode) { sh.getRange(r + 1, jP + 1).setValue(periode); dif['Període'] = [valors[r][jP], periode]; }
        if (!Object.keys(dif).length) return;
        var obj = filaObjecte_(cap, valors[r]);
        marcaControl_(sh, cap, r + 1, u, (Number(obj['Versió']) || 0) + 1);
        var pAbans = jP >= 0 && valors[r][jP] ? ' · ' + valors[r][jP] : '', pDespres = m === modul && periode ? ' · ' + periode : (m === modul && periode !== null ? '' : pAbans);
        registres.push([u, 'Organització del mòdul', 'Mòduls per grup', obj.ID, grup + ' ' + m + ': ' + (valors[r][jQ] || 'anual') + (valors[r][jL] ? ' amb ' + valors[r][jL] : '') + pAbans,
          grup + ' ' + m + ': ' + (c[0] || 'anual') + (c[1] ? ' amb ' + c[1] : '') + pDespres, desferCel_('Mòduls per grup', obj.ID, dif)]);
      });
      var canviBlocs = blocsQuadrimestrals_(u, grup, modul, q, lligat, antic, registres);
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    var res = { pestanya: dadesPestanya_(u, 'Mòduls per grup', false) };
    if (canviBlocs) res.blocs = dadesPestanya_(u, 'Blocs', false);
    return res;
  },

  /**
   * Fusiona blocs seguits del mateix dia (mateix grup, mòdul, modalitat i docents, encara que en ordre invers).
   * Es queda el primer bloc (el que comença abans): durada = suma, Final = el del darrer, aules de cada docent unides;
   * els altres s'esborren. Tot queda al registre i es pot desfer.
   * params: { grups: [[id, id, ...], ...] }
   */
  fusionaBlocs: function (u, p) {
    if (teMestre_() && estatCurs_() === 'Productiu' && !esDireccio_(u))
      throw errorPublic_('En un curs productiu només direcció pot fusionar blocs.', 'curs_estat');
    var grups = (p.grups || []).filter(function (g) { return g && g.length > 1; });
    if (!grups.length) return { blocs: [], esborrats: [] };
    var registres = [], resultat = { blocs: [], esborrats: [] };
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Blocs'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var fila = {};
      for (var i = 1; i < valors.length; i++) fila[String(valors[i][iId])] = i;
      function hm(x) {
        if (x instanceof Date) return x.getHours() * 60 + x.getMinutes();
        var m = String(x == null ? '' : x).trim().match(/^(\d{1,2})[:.h](\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null;
      }
      function txtHora(x) { var v = typeof x === 'number' ? x : hm(x); return v == null ? '' : ('0' + Math.floor(v / 60)).slice(-2) + ':' + ('0' + v % 60).slice(-2); }
      function espais(x) { return String(x == null ? '' : x).split(/[;,]/).map(net).filter(Boolean); }
      var plans = [], esborrar = [];
      // 1. Validar-ho tot abans d'escriure
      grups.forEach(function (ids) {
        var bl = ids.map(function (id) {
          var r = fila[String(id)];
          if (r === undefined) throw errorPublic_('El bloc ' + id + ' ja no existeix. Torna a carregar les dades.', 'no_trobat');
          var o = filaObjecte_(cap, valors[r]); o._r = r; return o;
        });
        bl.sort(function (a, b) { return hm(a.Inici) - hm(b.Inici); });
        var b0 = bl[0];
        comprovaEdicioBloc_(u, b0.Grup, b0['Mòdul']);
        var clau = function (b) { return [b.Grup, b['Mòdul'], b.Modalitat || 'Sol', b.Dia, b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral' ? (b['Mòdul 2'] || b['Mòdul']) : '',
          [String(b['Docent 1'] || ''), String(b['Docent 2'] || '')].sort().join('+'), b['Franja compartida'] === true, String(b['Desdoblament quadrimestral'] || '')].join('|'); };
        var durada = 0, ini = hm(b0.Inici), fi = null, perDocent = {};
        bl.forEach(function (b, k) {
          if (clau(b) !== clau(b0)) throw errorPublic_('Els blocs ' + ids.join(', ') + ' no són iguals (grup, mòdul, modalitat, dia o docents): no es poden fusionar.', 'valor');
          if (hm(b.Inici) == null || hm(b.Final) == null) throw errorPublic_('El bloc ' + b.ID + ' no té hora: no es pot fusionar.', 'valor');
          if (k > 0) {
            var buit = hm(b.Inici) - fi;
            if (buit !== 0) throw errorPublic_('Els blocs ' + ids.join(', ') + ' no són seguits (amb el pati entremig no s\'uneixen).', 'valor');
          }
          fi = hm(b.Final);
          durada += Number(String(b.Durada).replace(',', '.')) || 0;
          [['Docent 1', 'Espais 1'], ['Docent 2', 'Espais 2']].forEach(function (x) {
            var d = String(b[x[0]] || '') + (b.Modalitat === 'Quadrimestral' ? '|' + x[0] : ''), l = perDocent[d] = perDocent[d] || [];
            espais(b[x[1]]).forEach(function (e) { if (l.indexOf(e) < 0) l.push(e); });
          });
        });
        var sufix = function (k) { return b0.Modalitat === 'Quadrimestral' ? '|' + k : ''; };
        var nou = { Durada: durada, Final: txtHora(fi), 'Espais 1': (perDocent[String(b0['Docent 1'] || '') + sufix('Docent 1')] || []).join('; ') };
        if (b0.Modalitat === 'Desdoblament' || b0.Modalitat === 'Quadrimestral') nou['Espais 2'] = (perDocent[String(b0['Docent 2'] || '') + sufix('Docent 2')] || []).join('; ');
        if (bl.some(function (b) { return valorFix_(b.Fix) === 'ADMIN'; })) nou.Fix = 'ADMIN'; else if (bl.some(function (b) { return valorFix_(b.Fix) === true; })) nou.Fix = true;
        plans.push({ b0: b0, nou: nou, resta: bl.slice(1) });
        bl.slice(1).forEach(function (b) { esborrar.push(b); });
      });
      // 2. Escriure el bloc que queda
      plans.forEach(function (pl) {
        var r = pl.b0._r, dif = {};
        Object.keys(pl.nou).forEach(function (k) {
          var j = cap.indexOf(k); if (j < 0) return;
          var v = pl.nou[k];
          if (iguals_(valors[r][j], v)) return;
          var rg = sh.getRange(r + 1, j + 1);
          if (k === 'Final' || k === 'Espais 1' || k === 'Espais 2') rg.setNumberFormat('@');
          rg.setValue(v);
          dif[k] = [valors[r][j], v];
        });
        marcaControl_(sh, cap, r + 1, u, (Number(pl.b0['Versió']) || 0) + 1);
        registres.push([u, 'Blocs fusionats', 'Blocs', pl.b0.ID, resumBloc_(pl.b0) + ' · ' + pl.b0.Dia + ' ' + txtHora(pl.b0.Inici),
          'Fusionat amb ' + pl.resta.map(function (b) { return b.ID; }).join(', ') + ' · ' + pl.nou.Durada + 'h fins a ' + pl.nou.Final, desferCel_('Blocs', pl.b0.ID, dif)]);
      });
      // 3. Esborrar la resta (de baix a dalt perquè no es moguin les files)
      esborrar.sort(function (a, b) { return b._r - a._r; }).forEach(function (b) {
        sh.deleteRow(b._r + 1);
        var copia = {}; Object.keys(b).forEach(function (k) { if (k !== '_r') copia[k] = b[k]; });
        registres.push([u, 'Bloc esborrat (fusionat)', 'Blocs', b.ID, resumBloc_(b), '', desferFila_('Blocs', b.ID, copia)]);
        resultat.esborrats.push(String(b.ID));
      });
      SpreadsheetApp.flush();
      plans.forEach(function (pl) { resultat.blocs.push(llegirFilaPerId_('Blocs', pl.b0.ID)); });
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  },

  /**
   * Fase 2 · Publicar al professorat (cap del departament, equip directiu, administrador)
   * i bloquejar l'edició (només administrador).
   * params: { departament, publicat?: bool, bloquejat?: bool }
   */
  /**
   * Versions de l'horari d'un departament (cada «Desa els canvis» de l'editor n'és una), de la més nova a la més antiga.
   * params: { dep }
   */
  versionsHorari: function (u, p) {
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per veure els horaris.', 'permis');
    var dep = net(p.dep), deps = horarisDeps_(u);
    if (deps && deps.indexOf(dep) < 0) throw errorPublic_('No és del teu departament.', 'permis');
    var per = {}, ordre = [];
    filesVersions_().forEach(function (v) {
      var items = v.items.filter(function (x) { return x[1] === dep; });
      if (!items.length) return;
      if (!per[v.id]) { per[v.id] = { id: v.id, data: v.data, usuari: v.usuari, nom: v.nom, blocs: 0, sessions: 0 }; ordre.push(v.id); }
      items.forEach(function (x) { if (x[0] === 'B') per[v.id].blocs++; else per[v.id].sessions++; });
    });
    return { versions: ordre.reverse().slice(0, 300).map(function (id) { return per[id]; }) };
  },
  /** Canvia el nom d'una versió desada. params: { id, nom, dep } */
  reanomenaVersio: function (u, p) {
    if (u.sucre || !potHoraris_(u)) throw errorPublic_('No tens permís per canviar les versions.', 'permis');
    var id = net(p.id), nom = net(p.nom).slice(0, 80), dep = net(p.dep), deps = horarisDeps_(u);
    if (deps && deps.indexOf(dep) < 0) throw errorPublic_('No és del teu departament.', 'permis');
    var sh = llibre_().getSheetByName(PESTANYA_VERSIONS);
    if (!sh || sh.getLastRow() < 2) throw errorPublic_('No trobo aquesta versió.', 'no_trobat');
    var ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues(), n = 0, abans = '';
    ids.forEach(function (r, i) {
      if (String(r[0]) !== id) return;
      var c = sh.getRange(i + 2, 4); if (!n) abans = String(c.getValue() || '');
      c.setNumberFormat('@').setValue(nom); n++;
    });
    if (!n) throw errorPublic_('No trobo aquesta versió.', 'no_trobat');
    registrar_(u, 'Versió de l\'horari: nom canviat', PESTANYA_VERSIONS, id, abans, nom, '');
    return { ok: true };
  },
  /**
   * Com estaven els blocs i les sessions d'un departament just després d'una versió (id = '' → abans del primer desat).
   * Només torna els que s'han mogut després; el client els carrega a l'editor com a esborrany.
   */
  estatVersioHorari: function (u, p) {
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per veure els horaris.', 'permis');
    var dep = net(p.dep), id = net(p.id), deps = horarisDeps_(u);
    if (deps && deps.indexOf(dep) < 0) throw errorPublic_('No és del teu departament.', 'permis');
    var totes = filesVersions_(), darrera = -1;
    if (id) { totes.forEach(function (v, i) { if (v.id === id) darrera = i; }); if (darrera < 0) throw errorPublic_('No trobo aquesta versió.', 'no_trobat'); }
    var blocs = {}, sessions = {};
    totes.slice(darrera + 1).forEach(function (v) {
      if (v.id === id) return;
      v.items.forEach(function (x) {
        if (x[1] !== dep) return;
        var m = x[0] === 'B' ? blocs : sessions;
        if (!m[x[2]]) m[x[2]] = x[3];                 // el primer «abans» després de la versió = com estava en aquella versió
        else Object.keys(x[3]).forEach(function (k) { if (!(k in m[x[2]])) m[x[2]][k] = x[3][k]; });
      });
    });
    return { blocs: blocs, sessions: sessions };
  },

  /**
   * Motor d'horaris (Cloud Run, CP-SAT): calcula una proposta per als grups triats. No escriu res a l'horari:
   * el client la carrega a l'editor com a esborrany i es desa (o es descarta) com qualsevol altre canvi.
   * params: { grups: [...], segons, canviMinim }
   * Propietats de l'script: MOTOR_URL i MOTOR_CLAU. Límit: 20 càlculs al dia per persona (direcció, sense límit).
   */
  /**
   * Permís per cridar el motor directament des del navegador (càlculs llargs, fins a 5 minuts): l'Apps Script comprova
   * qui és, quins grups i el límit diari, i torna un permís signat amb la clau (la clau no surt mai del servidor).
   * params: { grups: [...] }
   */
  permisMotor: function (u, p) {
    var c = comprovaMotor_(u, p.grups);
    // El permís porta el temps màxim (administrador: 15 min; la resta: 4 min) i el nombre de grups: el motor ho comprova
    var maxSegons = c.admin ? 900 : 240;
    var cos = Utilities.base64EncodeWebSafe(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 600, u: String(u.real || u.email), n: Utilities.getUuid().slice(0, 8),
      seg: maxSegons, ng: c.grups.length })).replace(/=+$/, '');
    var sig = Utilities.computeHmacSha256Signature(cos, c.clau).map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
    registrar_(u, 'Motor d\'horaris: permís de càlcul', 'Blocs', c.grups.join(', '), '', c.grups.length + ' grups', '');
    return { url: c.url.replace(/\/+$/, ''), permis: cos + '.' + sig, usos: c.usos, limit: c.limit, maxSegons: maxSegons };
  },

  /** Temps que ha tardat un càlcul del motor (l'app l'envia quan rep la proposta). params: { segons } */
  registraTempsMotor: function (u, p) {
    if (u.sucre || !potHoraris_(u)) return { ok: true };
    var s = Math.max(0, Math.min(1200, Number(p.segons) || 0));
    var o = usMotor_(u.real || u.email);
    o.segons = Math.round(((Number(o.segons) || 0) + s) * 10) / 10;
    desaUsMotor_(u.real || u.email, o);
    return { ok: true, segons: o.segons };
  },

  /** Administrador: ús del motor de cada persona (vegades, segons de càlcul, segons de CPU, límit diari). */
  usosMotor: function (u) {
    if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot veure l\'ús del motor.', 'permis');
    return { persones: llistaUsMotor_(), vcpu: MOTOR_VCPU };
  },

  /** Administrador: canvia el comptador o el límit diari d'una persona. params: { correu, n?, segons?, limitDia? ('' = per defecte) } */
  desaUsMotor: function (u, p) {
    if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot canviar l\'ús del motor.', 'permis');
    var c = net(p.correu).toLowerCase();
    if (!/@biada\.net$/.test(c)) throw errorPublic_('Correu no vàlid.', 'valor');
    var o = usMotor_(c), abans = JSON.stringify(o);
    if ('n' in p) { var n = Number(p.n); if (!(n >= 0)) throw errorPublic_('Les vegades han de ser un número ≥ 0.', 'valor'); o.n = Math.round(n); }
    if ('segons' in p) { var sg = Number(p.segons); if (!(sg >= 0)) throw errorPublic_('Els segons han de ser un número ≥ 0.', 'valor'); o.segons = sg; }
    if ('limitDia' in p) {
      if (p.limitDia === '' || p.limitDia == null) delete o.limitDia;
      else { var l = Number(p.limitDia); if (!(l >= 0)) throw errorPublic_('El límit ha de ser un número ≥ 0.', 'valor'); o.limitDia = Math.round(l); }
    }
    desaUsMotor_(c, o);
    registrar_(u, 'Motor d\'horaris: ús modificat', 'Configuració', c, abans, JSON.stringify(o), '');
    return { persones: llistaUsMotor_(), vcpu: MOTOR_VCPU };
  },

  generaHorari: function (u, p) {
    if (u.sucre) throw errorPublic_('L\'administrador de sucre no pot fer servir el motor.', 'permis');
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per editar horaris.', 'permis');
    var grups = (p.grups || []).map(net).filter(Boolean);
    if (!grups.length) throw errorPublic_('Tria almenys un grup.', 'valor');
    if (grups.length > 12) throw errorPublic_('Com a màxim 12 grups alhora.', 'valor');
    var lim = limitHoraris_(u);
    if (lim) grups.forEach(function (g) { lim.grup(g); });
    var props = PropertiesService.getScriptProperties();
    var url = net(props.getProperty('MOTOR_URL')), clau = net(props.getProperty('MOTOR_CLAU'));
    if (!url || !clau) throw errorPublic_('El motor encara no està configurat (falten MOTOR_URL i MOTOR_CLAU a les propietats de l\'script).', 'config');
    // Límit diari per persona (fre de cost)
    var direccio = te_(u, 'Administrador') || te_(u, 'Equip directiu');
    var avui = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
    var clauUs = 'motor|' + avui + '|' + String(u.real || u.email).toLowerCase(), usos = Number(props.getProperty(clauUs) || 0);
    if (!direccio && usos >= 20) throw errorPublic_('Avui ja has fet servir el motor 20 vegades. Torna-hi demà.', 'limit');
    props.getKeys().forEach(function (k) { if (/^motor\|/.test(k) && k.split('|')[1] !== avui) props.deleteProperty(k); });
    props.setProperty(clauUs, String(usos + 1));

    // Dades per al motor: només el que necessita (cap dada personal)
    var hm = function (v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'HH:mm') : (v == null ? '' : v); };
    var tria = function (files, cols) {
      return files.map(function (f) { var o = {}; cols.forEach(function (c) { o[c] = (c === 'Inici' || c === 'Final') ? hm(f[c]) : (f[c] instanceof Date ? String(f[c]) : f[c]); }); return o; });
    };
    var dades = {
      grups: grups,
      blocs: tria(llegirPestanya_('Blocs').files, ['ID', 'Actiu', 'Grup', 'Mòdul', 'Durada', 'Modalitat', 'Docent 1', 'Docent 2', 'Espais 1', 'Espais 2', 'Dia', 'Inici', 'Final', 'Fix', 'Franja compartida']),
      sessions: tria(llegirPestanya_('Altres sessions').files, ['ID', 'Actiu', 'Tipus', 'Docent', 'Grup', 'Espai', 'Dia', 'Inici', 'Final']),
      espais: tria(llegirPestanya_('Espais').files, ['ID', 'Tipus', 'També és']),
      moduls: tria(llegirPestanya_('Mòduls').files, ['Cicle', 'Mòdul', 'Nom']),
      grupsInfo: tria(llegirPestanya_('Grups').files, ['ID', 'Torn', 'Cicle']),
      disponibilitat: (function () { try { return tria(llegirPestanya_('Disponibilitat').files.filter(function (f) { return f.Actiu !== false; }), ['Tipus', 'Element', 'Dia', 'Inici', 'Final', 'Nivell', 'Validació']); } catch (e) { return []; } })(),
      opcions: { segons: Math.max(10, Math.min(45, Number(p.segons) || 30)), canviMinim: p.canviMinim === true, ambSafata: true }
    };
    var resp;
    try {
      resp = UrlFetchApp.fetch(url.replace(/\/+$/, '') + '/resol', {
        method: 'post', contentType: 'application/json', headers: { 'X-Clau-Motor': clau },
        payload: JSON.stringify(dades), muteHttpExceptions: true
      });
    } catch (e) { throw errorPublic_('No s\'ha pogut connectar amb el motor: ' + e.message, 'motor'); }
    var codi = resp.getResponseCode(), j = null;
    try { j = JSON.parse(resp.getContentText()); } catch (e) { j = null; }
    if (codi === 401) throw errorPublic_('El motor no accepta la clau (revisa MOTOR_CLAU a les propietats de l\'script).', 'motor');
    if (codi !== 200 || !j || !j.ok) throw errorPublic_('El motor ha respost amb un error' + (j && j.error ? ': ' + j.error : ' (' + codi + ')'), 'motor');
    var r = j.resultat || {};
    registrar_(u, 'Horari calculat amb el motor (proposta, no desada)', 'Blocs', grups.join(', '), '',
      (r.estat || '') + ' · ' + (r.canvis == null ? '?' : r.canvis) + ' canvis proposats · ' + (r.temps || '?') + ' s', '');
    return { resultat: r, usos: usos + 1, limit: direccio ? null : 20 };
  },

  /**
   * Editor d'horaris · desa d'un cop els canvis d'hora (i, si cal, d'aula o de franja compartida) de diversos blocs.
   * params: { canvis: [{ id, versio, Dia, Inici, Final, 'Espais 1'?, 'Espais 2'?, 'Franja compartida'? }] }
   * Dia/Inici/Final buits = el bloc torna a la safata (sense hora).
   */
  desaHoraris: function (u, p) {
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per modificar els horaris.', 'permis');
    var canvis = p.canvis || [];
    if (!canvis.length) return { blocs: [] };
    var registres = [], resultat = [], itemsV = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Blocs'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var fila = {};
      for (var i = 1; i < valors.length; i++) fila[String(valors[i][iId])] = i;
      var espais = {}, limit = limitHoraris_(u);
      llegirPestanya_('Espais').files.forEach(function (f) { if (f.Actiu !== false) espais[String(f.ID)] = true; });
      // 1. Validar-ho tot abans d'escriure
      canvis.forEach(function (c) {
        var r = fila[String(c.id)];
        if (r === undefined) throw errorPublic_('El bloc ' + c.id + ' ja no existeix. Torna a carregar les dades.', 'no_trobat');
        var actual = filaObjecte_(cap, valors[r]);
        if (c.desallotja === true) comprovaDesallotja_(u, actual, c);   // aula de teoria de referència: es pot canviar l'aula d'un bloc d'un altre departament
        else if (limit) limit.bloc(actual);
        comprovaFixAdmin_(u, actual, c, 'El bloc ' + (actual['Mòdul'] || c.id) + ' de ' + (actual.Grup || ''));
        if (c.versio !== undefined && c.versio !== null && c.versio !== '' && Number(c.versio) !== (Number(actual['Versió']) || 0)) {
          if (jaAplicat_(actual, c)) { c._jaFet = true; return; }   // un intent anterior (p. ex. després d'un temps d'espera) ja ho va desar
          throw conflicte_(actual, 'el bloc ' + c.id);
        }
        if (c.Dia && LLISTES['Dia'].indexOf(c.Dia) < 0) throw errorPublic_('Dia no vàlid: ' + c.Dia, 'valor');
        ['Inici', 'Final'].forEach(function (k) {
          if (c[k] && !/^\d{1,2}:\d{2}$/.test(String(c[k]))) throw errorPublic_(k + ' no vàlid: ' + c[k], 'valor');
        });
        ['Espais 1', 'Espais 2'].forEach(function (k) {
          if (!(k in c)) return;
          String(c[k] || '').split(/[;,]/).map(net).filter(Boolean).forEach(function (e) {
            if (!espais[e]) throw errorPublic_(k + ': l\'espai ' + e + ' no existeix.', 'valor');
          });
        });
        if ('Durada' in c) { var dd = Number(String(c.Durada).replace(',', '.')); if (!(dd > 0 && dd <= 12)) throw errorPublic_('Durada no vàlida: ' + c.Durada, 'valor'); }
      });
      // 2. Escriure (en bloc)
      var eb = new EscripturaBloc_(sh, cap, valors);
      canvis.forEach(function (c) {
        if (c._jaFet) return;
        var r = fila[String(c.id)], actual = filaObjecte_(cap, valors[r]), abans = [], despres = [], dif = {};
        // Durada i Actiu: per unir sessions seguides en un sol bloc (l'editor), i per tornar-les a separar des de Versions
        ['Dia', 'Inici', 'Final', 'Espais 1', 'Espais 2', 'Franja compartida', 'Fix', 'Durada', 'Actiu'].forEach(function (k) {
          if (!(k in c)) return;
          var j = cap.indexOf(k); if (j < 0) return;
          var esBool = k === 'Franja compartida' || k === 'Fix' || k === 'Actiu';
          var v = k === 'Actiu' ? !(c[k] === false || String(c[k]).toLowerCase() === 'false') : k === 'Fix' ? valorFix_(c[k]) : esBool ? c[k] === true
            : k === 'Durada' ? Number(String(c[k]).replace(',', '.')) : String(c[k] == null ? '' : c[k]);
          if (k === 'Durada' ? Number(String(valors[r][j]).replace(',', '.')) === v : iguals_(valors[r][j], v)) return;
          var vell = valors[r][j];
          if (k === 'Fix' && valorFix_(vell) === v) return;
          eb.posa(r, j, v, !esBool && k !== 'Durada' ? '@' : 'General');
          abans.push(k + ': ' + mostra_(vell)); despres.push(k + ': ' + mostra_(v)); dif[k] = [vell, v];
        });
        if (!abans.length) return;
        eb.control(r, u, (Number(actual['Versió']) || 0) + 1);
        registres.push([u, c.desallotja === true ? 'Aula canviada (aula de teoria de referència d\'un altre grup)' : 'Horari modificat', 'Blocs', c.id, abans.join(' · '), despres.join(' · '), desferCel_('Blocs', c.id, dif)]);
        if (c._avisDep) afegeixAvis_(c._avisDep, (u.nomReal || u.nom || u.real || u.email) + ' ha canviat l\'aula del bloc ' + actual['Mòdul'] + ' de ' + actual.Grup + ' (' + (actual.Dia || '') + ' ' + (actual.Inici || '') + '): ' + mostra_(actual['Espais 1']) + ' → ' + mostra_(c['Espais 1'] != null ? c['Espais 1'] : actual['Espais 1']) + '. ' + c._avisAula + ' és l\'aula de teoria de referència de ' + c._avisGrups + ' i hi tenen prioritat.', u);
        itemsV.push({ t: 'B', id: String(c.id), fila: actual, dif: dif });
      });
      eb.escriu();
      SpreadsheetApp.flush();
      guardaVersio_(u, p, itemsV);
      var perId = {}; llegirPestanya_('Blocs').files.forEach(function (f) { perId[String(f.ID)] = f; });
      canvis.forEach(function (c) { if (perId[String(c.id)]) resultat.push(perId[String(c.id)]); });
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { blocs: resultat };
  },

  /**
   * Substitució per baixa: el substitut passa a fer el que es marqui del titular (classes, guàrdies/reunions/dedicacions,
   * càrrecs, tutoria). Es canvia l'acrònim a les cel·les i es guarda quines eren per tornar-les al titular en tancar-la.
   * params: { titular, substitut?, nouDocent? {Acrònim, Nom, Cognom 1, Cognom 2, Departament, Jornada, Situació, Correu biada},
   *           inici, finalPrevist?, motiu?, quines: { classes, sessions, carrecs, tutoria } }
   */
  substitueix: function (u, p) {
    comprovaEscriptura_(u, 'Professorat');
    if (p.hereta) return substitucioHereta_(u, p);
    var tit = net(p.titular), q = p.quines || {};
    if (!tit) throw errorPublic_('Tria qui està de baixa.', 'valor');
    if (!q.classes && !q.sessions && !q.carrecs && !q.tutoria) throw errorPublic_('Marca què passa al substitut.', 'valor');
    var actius = {};
    llegirPestanya_('Professorat').files.forEach(function (f) { if (f.Actiu !== false && f['Acrònim']) actius[String(f['Acrònim'])] = f; });
    if (!actius[tit]) throw errorPublic_('No trobo ' + tit + ' al professorat actiu.', 'valor');
    var sub = net(p.substitut);
    if (p.nouDocent) {
      var nd = p.nouDocent, ac = net(nd['Acrònim']).toUpperCase();
      if (!ac) throw errorPublic_('Cal l\'acrònim del substitut.', 'valor');
      if (actius[ac]) throw errorPublic_('Ja hi ha un docent amb l\'acrònim ' + ac + '.', 'valor');
      nd['Acrònim'] = ac;
      ACCIONS.afegeix(u, { pestanya: 'Professorat', valors: nd });
      sub = ac;
    } else if (!actius[sub]) throw errorPublic_('Tria el substitut.', 'valor');
    if (sub === tit) throw errorPublic_('El substitut ha de ser una altra persona.', 'valor');
    var inici = p.inici ? dataDe_(p.inici) : new Date();
    var finalP = p.finalPrevist ? dataDe_(p.finalPrevist) : '';

    var registres = [], traspassos = [], compte = {};
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      function esTutoria(o, codiCol) { return String(o.Tipus || '') === 'Tutoria' || /^T(UT|\d)/i.test(String(o[codiCol] || '')); }
      function traspassa(nom, cols, filtre, clau) {
        var sh = full_(nom), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), iAct = cap.indexOf('Actiu');
        for (var r = 1; r < valors.length; r++) {
          if (iAct >= 0 && (valors[r][iAct] === false || String(valors[r][iAct]).toLowerCase() === 'false')) continue;
          var o = filaObjecte_(cap, valors[r]);
          if (!filtre(o)) continue;
          var canviada = false;
          cols.forEach(function (c) {
            var j = cap.indexOf(c);
            if (j < 0 || String(valors[r][j]).trim() !== tit) return;
            sh.getRange(r + 1, j + 1).setValue(sub);
            traspassos.push([nom, String(valors[r][iId]), c]);
            canviada = true;
          });
          if (canviada) { marcaControl_(sh, cap, r + 1, u, (Number(o['Versió']) || 0) + 1); compte[clau] = (compte[clau] || 0) + 1; }
        }
      }
      if (q.classes) traspassa('Blocs', ['Docent 1', 'Docent 2'], function () { return true; }, 'classes');
      if (q.sessions || q.tutoria) traspassa('Altres sessions', ['Docent'], function (o) { return esTutoria(o, 'Codi') ? !!q.tutoria : !!q.sessions; }, 'sessions');
      if (q.carrecs || q.tutoria) traspassa('Càrrecs', ['Docent'], function (o) { return esTutoria(o, 'Acrònim horari') ? !!q.tutoria : !!q.carrecs; }, 'carrecs');
      if (!traspassos.length) throw errorPublic_(tit + ' no té res del que has marcat per traspassar.', 'valor');

      var sh = full_('Substitucions'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var existents = {};
      for (var i = 1; i < valors.length; i++) existents[String(valors[i][iId])] = true;
      var id = idAutomatic_('Substitucions', {}, existents);
      var fila = { 'ID': id, 'Actiu': true, 'Titular': tit, 'Substitut': sub, 'Inici': inici, 'Final previst': finalP, 'Data de retorn': '',
        'Estat': 'Activa', 'Classes': !!q.classes, 'Sessions': !!q.sessions, 'Càrrecs': !!q.carrecs, 'Tutoria': !!q.tutoria,
        'Motiu': net(p.motiu || ''), 'Traspassos': JSON.stringify(traspassos), 'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 };
      var n = sh.getLastRow() + 1;
      sh.getRange(n, 1, 1, cap.length).setValues([cap.map(function (c) { return c in fila ? fila[c] : ''; })]);
      SpreadsheetApp.flush();
      registres.push([u, 'Substitució', 'Substitucions', id, tit, sub + ' · ' + traspassos.length + ' cel·les (' +
        Object.keys(compte).map(function (k) { return k + ' ' + compte[k]; }).join(', ') + ')']);
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return pestanyesSubstitucio_(u);
  },

  /** Tanca una substitució: torna al titular les cel·les que encara són del substitut. params: { id, retorn? } */
  tancaSubstitucio: function (u, p) {
    comprovaEscriptura_(u, 'Professorat');
    var registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Substitucions'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), r = -1;
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(p.id)) { r = i; break; }
      if (r < 0) throw errorPublic_('Aquesta substitució ja no existeix.', 'no_trobat');
      var s = filaObjecte_(cap, valors[r]);
      if (s.Estat === 'Tancada') throw errorPublic_('Aquesta substitució ja està tancada.', 'valor');
      var tr = []; try { tr = JSON.parse(s.Traspassos || '[]'); } catch (e) { tr = []; }
      var perFull = {}, tornades = 0, nomes = 0;
      tr.forEach(function (x) { (perFull[x[0]] = perFull[x[0]] || []).push(x); });
      Object.keys(perFull).forEach(function (nom) {
        var f = full_(nom), v = f.getDataRange().getValues(), c = capcalera_(v), jId = c.indexOf('ID'), fila = {};
        for (var k = 1; k < v.length; k++) fila[String(v[k][jId])] = k;
        var tocades = {};
        perFull[nom].forEach(function (x) {
          var rr = fila[x[1]], j = c.indexOf(x[2]);
          if (rr === undefined || j < 0) return;
          if (String(v[rr][j]).trim() !== String(s.Substitut)) { nomes++; return; }   // ja s'ha canviat a mà: no es toca
          f.getRange(rr + 1, j + 1).setValue(s.Titular); tornades++; tocades[rr] = true;
        });
        Object.keys(tocades).forEach(function (rr) { var o = filaObjecte_(c, v[rr]); marcaControl_(f, c, Number(rr) + 1, u, (Number(o['Versió']) || 0) + 1); });
      });
      var retorn = p.retorn ? dataDe_(p.retorn) : new Date();
      sh.getRange(r + 1, cap.indexOf('Estat') + 1).setValue('Tancada');
      sh.getRange(r + 1, cap.indexOf('Data de retorn') + 1).setValue(retorn);
      marcaControl_(sh, cap, r + 1, u, (Number(s['Versió']) || 0) + 1);
      SpreadsheetApp.flush();
      registres.push([u, 'Substitució tancada', 'Substitucions', s.ID, s.Substitut, s.Titular + ' · ' + tornades + ' cel·les tornades' + (nomes ? ', ' + nomes + ' ja canviades a mà' : '')]);
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return pestanyesSubstitucio_(u);
  },

  /**
   * Desiderates (pestanya Disponibilitat) des de l'editor d'horaris.
   * params: { canvis: [{ id?, Tipus, Element, Dia, Inici, Final, Nivell, Motiu? } | { id, esborra: true }] }
   * Sense id = fila nova. Esborrar = treure la fila (és una preferència, no cal guardar-la).
   * Retorna { pestanya } amb totes les files, per substituir-la a l'app.
   */
  /** Desiderates d'un docent pintades a la graella (Horari › Desiderates). Clau: docent + dia + franja.
   *  params: { docent, cel·les: [{ Dia, Inici, Final, Nivell }] } — Nivell «Es podria» (o buit) = esborrar (és el blau per defecte). */
  /**
   * Desiderates (Horari › Desiderates). params: { docent, cel·les } o { tipus: 'Grup'|'Aula', element, cel·les }.
   * Professorat: el propi docent (si el període és obert), direcció o el cap del seu departament; el «No» l'ha de validar el director.
   * Grups: direcció o el cap del departament del grup. Aules: direcció. El «No» d'un grup o d'una aula no cal validar-lo.
   */
  desaDesiderates: function (u, p) {
    var tipus = p.tipus === 'Grup' || p.tipus === 'Aula' ? p.tipus : 'Docent', esDoc = tipus === 'Docent';
    var docent = net(esDoc ? p.docent : p.element);
    if (!docent) throw errorPublic_(esDoc ? 'Falta el docent.' : 'Falta el ' + tipus.toLowerCase() + '.', 'valor');
    var direccioU = !u.sucre && (te_(u, 'Administrador') || te_(u, 'Equip directiu')), permes = false;
    if (esDoc) {
      permes = potDesiderates_(u, docent);
      if (!permes && potHoraris_(u)) { var lim = limitHoraris_(u); if (lim) { lim.docent(docent); permes = true; } else permes = true; }
    } else if (tipus === 'Grup') {
      permes = direccioU;
      if (!permes && potHoraris_(u)) { var limG = limitHoraris_(u); if (limG) limG.grup(docent); permes = true; }
    } else permes = direccioU;
    if (!permes) throw errorPublic_(esDoc ? 'Ara no pots entrar desiderates. Si creus que és un error, parla amb l\'equip directiu.' : 'No tens permís per canviar la disponibilitat d\'aquest ' + tipus.toLowerCase() + '.', 'permis');
    var cel = p['cel·les'] || p.celles || [];
    if (cel.length > 200) throw errorPublic_('Massa canvis alhora.', 'valor');
    var direccio = te_(u, 'Administrador') || te_(u, 'Equip directiu'), registres = [];
    cel.forEach(function (c) {
      if (LLISTES['Dia'].indexOf(c.Dia) < 0) throw errorPublic_('Dia no vàlid: ' + c.Dia, 'valor');
      ['Inici', 'Final'].forEach(function (k) { if (!/^\d{1,2}:\d{2}$/.test(String(c[k] || ''))) throw errorPublic_(k + ' no vàlid: ' + c[k], 'valor'); });
      if (c.Nivell && LLISTES['Nivell de disponibilitat'].indexOf(c.Nivell) < 0) throw errorPublic_('Nivell no vàlid: ' + c.Nivell, 'valor');
    });
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Disponibilitat');
      asseguraColumna_(sh, 'Validació', '@'); asseguraColumna_(sh, 'Validat per', '@');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var hh = function (v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'H:mm') : String(v).replace(/^0(\d):/, '$1:'); };
      var clau = function (dia, ini, fi) { return [dia, hh(ini), hh(fi)].join('|'); };
      var fila = {}, existents = {};
      for (var i = 1; i < valors.length; i++) {
        existents[String(valors[i][iId])] = true;
        var o = filaObjecte_(cap, valors[i]);
        if ((o.Tipus || 'Docent') === tipus && String(o.Element) === docent) fila[clau(o.Dia, o.Inici, o.Final)] = i;
      }
      var esborrar = [];
      cel.forEach(function (c) {
        var k = clau(c.Dia, c.Inici, c.Final), r = fila[k], niv = c.Nivell && c.Nivell !== 'Es podria' ? c.Nivell : '';
        var val = niv === 'No' && esDoc ? (direccio ? 'Validada' : 'Pendent') : '', valPer = niv === 'No' && esDoc && direccio ? (u.real || u.email) : '';
        if (r !== undefined) {
          var act = filaObjecte_(cap, valors[r]);
          if (!niv) { esborrar.push(r); registres.push([u, 'Desiderata esborrada', 'Disponibilitat', act.ID, [docent, act.Dia, hh(act.Inici) + '–' + hh(act.Final), act.Nivell].join(' · '), '']); return; }
          if (act.Nivell === niv) return;
          sh.getRange(r + 1, cap.indexOf('Nivell') + 1).setValue(niv);
          sh.getRange(r + 1, cap.indexOf('Validació') + 1).setValue(val);
          sh.getRange(r + 1, cap.indexOf('Validat per') + 1).setValue(valPer);
          marcaControl_(sh, cap, r + 1, u, (Number(act['Versió']) || 0) + 1);
          registres.push([u, 'Desiderata modificada', 'Disponibilitat', act.ID, act.Nivell, niv]);
          return;
        }
        if (!niv) return;
        var id = idAutomatic_('Disponibilitat', {}, existents); existents[id] = true;
        var nova = cap.map(function (col) {
          return ({ 'ID': id, 'Actiu': true, 'Tipus': tipus, 'Element': docent, 'Dia': c.Dia, 'Inici': String(c.Inici), 'Final': String(c.Final), 'Nivell': niv,
            'Motiu': '', 'Validació': val, 'Validat per': valPer, 'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 })[col];
        });
        var n = sh.getLastRow() + 1;
        sh.getRange(n, cap.indexOf('Inici') + 1, 1, 2).setNumberFormat('@');
        sh.getRange(n, 1, 1, nova.length).setValues([nova.map(function (v) { return v === undefined ? '' : v; })]);
        registres.push([u, 'Desiderata nova', 'Disponibilitat', id, '', [docent, c.Dia, c.Inici + '–' + c.Final, niv].join(' · ')]);
      });
      esborrar.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r + 1); });
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { pestanya: dadesPestanya_(u, 'Disponibilitat', false) };
  },

  /** El director valida o rebutja franges vermelles. params: { ids: [...], estat: 'Validada' | 'Rebutjada' | 'Pendent' } */
  validaDesiderates: function (u, p) {
    if (!esDirector_(u)) throw errorPublic_('Només el director (cap de personal) pot validar les desiderates.', 'permis');
    if (LLISTES['Validació de desiderata'].indexOf(p.estat) < 0) throw errorPublic_('Estat no vàlid.', 'valor');
    var ids = (p.ids || []).map(String), registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Disponibilitat');
      asseguraColumna_(sh, 'Validació', '@'); asseguraColumna_(sh, 'Validat per', '@');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      for (var i = 1; i < valors.length; i++) {
        if (ids.indexOf(String(valors[i][iId])) < 0) continue;
        var o = filaObjecte_(cap, valors[i]);
        if (o.Nivell !== 'No') continue;
        sh.getRange(i + 1, cap.indexOf('Validació') + 1).setValue(p.estat);
        sh.getRange(i + 1, cap.indexOf('Validat per') + 1).setValue(p.estat === 'Pendent' ? '' : (u.real || u.email));
        marcaControl_(sh, cap, i + 1, u, (Number(o['Versió']) || 0) + 1);
        registres.push([u, 'Desiderata: validació', 'Disponibilitat', o.ID, o['Validació'] || 'Pendent', p.estat]);
      }
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { pestanya: dadesPestanya_(u, 'Disponibilitat', false) };
  },

  desaConfigDesiderates: function (u, p) { return desaConfigDesiderates_(u, p); },

  desaDisponibilitat: function (u, p) {
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per modificar els horaris.', 'permis');
    var canvis = p.canvis || [], registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Disponibilitat'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var fila = {}, existents = {};
      for (var i = 1; i < valors.length; i++) { fila[String(valors[i][iId])] = i; existents[String(valors[i][iId])] = true; }
      var limitD = limitHoraris_(u), perId = {};
      if (limitD) llegirPestanya_('Disponibilitat').files.forEach(function (d) { perId[String(d.ID)] = d; });
      canvis.forEach(function (c) {
        if (limitD) {
          var dd = c.esborra ? perId[String(c.id)] : c;
          if (dd && dd.Tipus === 'Aula') throw errorPublic_('Les desiderates de les aules les marca l\'equip directiu.', 'permis');
          if (dd && dd.Tipus === 'Docent') limitD.docent(dd.Element);
          if (dd && dd.Tipus === 'Grup') limitD.grup(dd.Element);
        }
        if (c.esborra) return;
        if (LLISTES['Tipus de disponibilitat'].indexOf(c.Tipus) < 0) throw errorPublic_('Tipus no vàlid: ' + c.Tipus, 'valor');
        if (LLISTES['Nivell de disponibilitat'].indexOf(c.Nivell) < 0) throw errorPublic_('Nivell no vàlid: ' + c.Nivell, 'valor');
        if (LLISTES['Dia'].indexOf(c.Dia) < 0) throw errorPublic_('Dia no vàlid: ' + c.Dia, 'valor');
        ['Inici', 'Final'].forEach(function (k) { if (!/^\d{1,2}:\d{2}$/.test(String(c[k] || ''))) throw errorPublic_(k + ' no vàlid: ' + c[k], 'valor'); });
        if (!net(c.Element)) throw errorPublic_('Falta l\'element (docent, grup o aula).', 'valor');
      });
      // Esborrats: de baix a dalt perquè no es moguin les files
      var aEsborrar = canvis.filter(function (c) { return c.esborra && fila[String(c.id)] !== undefined; })
        .map(function (c) { return fila[String(c.id)]; }).sort(function (a, b) { return b - a; });
      aEsborrar.forEach(function (r) {
        var o = filaObjecte_(cap, valors[r]);
        sh.deleteRow(r + 1);
        registres.push([u, 'Disponibilitat esborrada', 'Disponibilitat', o.ID, [o.Tipus, o.Element, o.Dia, mostra_(o.Inici) + '–' + mostra_(o.Final), o.Nivell].join(' · '), '']);
      });
      if (aEsborrar.length) { valors = sh.getDataRange().getValues(); fila = {}; for (var j = 1; j < valors.length; j++) fila[String(valors[j][iId])] = j; }
      canvis.forEach(function (c) {
        if (c.esborra) return;
        var r = c.id ? fila[String(c.id)] : undefined;
        if (r !== undefined) {
          var jN = cap.indexOf('Nivell'), jM = cap.indexOf('Motiu');
          sh.getRange(r + 1, jN + 1).setValue(c.Nivell);
          if (jM >= 0 && 'Motiu' in c) sh.getRange(r + 1, jM + 1).setValue(net(c.Motiu));
          var act = filaObjecte_(cap, valors[r]);
          marcaControl_(sh, cap, r + 1, u, (Number(act['Versió']) || 0) + 1);
          registres.push([u, 'Disponibilitat modificada', 'Disponibilitat', c.id, act.Nivell, c.Nivell]);
          return;
        }
        var id = idAutomatic_('Disponibilitat', {}, existents); existents[id] = true;
        var nova = cap.map(function (col) {
          return ({ 'ID': id, 'Actiu': true, 'Tipus': c.Tipus, 'Element': net(c.Element), 'Dia': c.Dia, 'Inici': String(c.Inici), 'Final': String(c.Final),
            'Nivell': c.Nivell, 'Motiu': net(c.Motiu || ''), 'Validació': c.Tipus === 'Docent' && c.Nivell === 'No' ? ((te_(u, 'Administrador') || te_(u, 'Equip directiu')) ? 'Validada' : 'Pendent') : '',
            'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 })[col];
        });
        var n = sh.getLastRow() + 1;
        sh.getRange(n, cap.indexOf('Inici') + 1, 1, 2).setNumberFormat('@');
        sh.getRange(n, 1, 1, nova.length).setValues([nova.map(function (v) { return v === undefined ? '' : v; })]);
        registres.push([u, 'Disponibilitat nova', 'Disponibilitat', id, '', [c.Tipus, c.Element, c.Dia, c.Inici + '–' + c.Final, c.Nivell].join(' · ')]);
      });
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { pestanya: dadesPestanya_(u, 'Disponibilitat', false) };
  },

  /**
   * Edició d'"Altres sessions" (guàrdies, dedicacions, reunions, tutoria…) des de l'editor d'horaris.
   * params: { canvis: [{ id, versio, Dia?, Inici?, Final?, esborra?: true }] }
   * Esborrar = posar Actiu a FALSE (la fila queda al full i es pot recuperar).
   */
  desaSessions: function (u, p) {
    if (!potHoraris_(u)) throw errorPublic_('No tens permís per modificar els horaris.', 'permis');
    var canvis = p.canvis || [];
    if (!canvis.length) return { sessions: [] };
    var registres = [], resultat = [], itemsV = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Altres sessions');
      // Sessions fixades (🔒: el motor no les mou): la columna «Fix» es crea la primera vegada que cal
      if (canvis.some(function (c) { return 'Fix' in c; })) asseguraColumna_(sh, 'Fix', 'General');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      var fila = {};
      for (var i = 1; i < valors.length; i++) fila[String(valors[i][iId])] = i;
      var limitS = limitHoraris_(u);
      canvis.forEach(function (c) {
        var r = fila[String(c.id)];
        if (r === undefined) throw errorPublic_('La sessió ' + c.id + ' ja no existeix. Torna a carregar les dades.', 'no_trobat');
        var actual = filaObjecte_(cap, valors[r]);
        if (limitS) { if (actual.Docent) limitS.docent(actual.Docent); else limitS.grup(actual.Grup); }
        comprovaFixAdmin_(u, actual, c, 'La sessió ' + (actual.Codi || c.id));
        if (c.versio !== undefined && c.versio !== null && c.versio !== '' && Number(c.versio) !== (Number(actual['Versió']) || 0)) {
          if (jaAplicat_(actual, c)) { c._jaFet = true; return; }
          throw conflicte_(actual, 'la sessió ' + c.id);
        }
        if (c.Dia && LLISTES['Dia'].indexOf(c.Dia) < 0) throw errorPublic_('Dia no vàlid: ' + c.Dia, 'valor');
        ['Inici', 'Final'].forEach(function (k) {
          if (c[k] && !/^\d{1,2}:\d{2}$/.test(String(c[k]))) throw errorPublic_(k + ' no vàlid: ' + c[k], 'valor');
        });
      });
      var eb = new EscripturaBloc_(sh, cap, valors);
      canvis.forEach(function (c) {
        if (c._jaFet) return;
        var r = fila[String(c.id)], actual = filaObjecte_(cap, valors[r]), abans = [], despres = [], dif = {};
        var ref = (actual.Codi || '') + ' · ' + (actual.Docent || actual.Grup || '') + ' · ' + mostra_(actual.Dia) + ' ' + mostra_(actual.Inici) + '–' + mostra_(actual.Final);
        if (c.esborra === true) {
          var jA = cap.indexOf('Actiu');
          if (jA < 0) throw errorPublic_('A "Altres sessions" hi falta la columna Actiu.', 'estructura');
          var vA = valors[r][jA];
          eb.posa(r, jA, false, 'General');
          abans.push(ref); despres.push('Esborrada (Actiu = FALSE)'); dif.Actiu = [vA, false];
        } else {
          ['Dia', 'Inici', 'Final'].forEach(function (k) {
            if (!(k in c)) return;
            var j = cap.indexOf(k); if (j < 0) return;
            var v = String(c[k] == null ? '' : c[k]);
            if (iguals_(valors[r][j], v)) return;
            var vell = valors[r][j];
            eb.posa(r, j, v, '@');
            abans.push(k + ': ' + mostra_(vell)); despres.push(k + ': ' + mostra_(v)); dif[k] = [vell, v];
          });
          if ('Fix' in c) {
            var jF = cap.indexOf('Fix'), vF = valorFix_(c.Fix);
            if (jF >= 0 && valorFix_(valors[r][jF]) !== vF) {
              var vFv = valors[r][jF];
              eb.posa(r, jF, vF, 'General');
              abans.push('Fix: ' + mostra_(vFv)); despres.push('Fix: ' + (vF === 'ADMIN' ? 'ADMIN' : vF ? 'TRUE' : 'FALSE')); dif.Fix = [vFv, vF];
            }
          }
        }
        if (!abans.length) return;
        eb.control(r, u, (Number(actual['Versió']) || 0) + 1);
        registres.push([u, c.esborra === true ? 'Sessió esborrada' : 'Sessió modificada', 'Altres sessions', c.id, abans.join(' · '), despres.join(' · '), desferCel_('Altres sessions', c.id, dif)]);
        itemsV.push({ t: 'S', id: String(c.id), fila: actual, dif: dif });
      });
      eb.escriu();
      SpreadsheetApp.flush();
      guardaVersio_(u, p, itemsV);
      var perIdS = {}; llegirPestanya_('Altres sessions').files.forEach(function (f) { perIdS[String(f.ID)] = f; });
      canvis.forEach(function (c) { if (perIdS[String(c.id)]) resultat.push(perIdS[String(c.id)]); });
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { sessions: resultat };
  },

  /**
   * Edita d'un cop un grup de sessions (les hores d'una dedicació, guàrdia o càrrec d'un docent):
   * params: { ids: [...], docent?, espai?, hores? (quantes n'hi ha d'haver), esborra? }
   * Si cal treure'n, primer es treuen les de la safata; si cal afegir-ne, es copien de la primera (a la safata, sense candau).
   */
  editaSessions: function (u, p) {
    // Només l'administrador: les hores de dedicacions, guàrdies i càrrecs surten de la pestanya Càrrecs
    if (!te_(u, 'Administrador') || u.sucre) throw errorPublic_('Només l\'administrador pot editar les dedicacions, guàrdies i càrrecs.', 'permis');
    var ids = (p.ids || []).map(String);
    if (!ids.length) throw errorPublic_('No hi ha cap sessió per editar.', 'valor');
    var registres = [], resultat = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(30000);
    try {
      var sh = full_('Altres sessions');
      var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), jA = cap.indexOf('Actiu');
      var files = [], maxN = 0;
      for (var i = 1; i < valors.length; i++) {
        var id = String(valors[i][iId]);
        var m = id.match(/^SES-(\d+)$/); if (m && Number(m[1]) > maxN) maxN = Number(m[1]);
        if (ids.indexOf(id) >= 0 && valors[i][jA] !== false) files.push(i);
      }
      if (!files.length) throw errorPublic_('Aquestes sessions ja no existeixen. Torna a carregar les dades.', 'no_trobat');
      var limitS = limitHoraris_(u), primera = filaObjecte_(cap, valors[files[0]]);
      if (limitS) { if (primera.Docent) limitS.docent(primera.Docent); else limitS.grup(primera.Grup); }
      var nouDocent = p.docent != null ? net(p.docent) : null, nouEspai = p.espai != null ? net(p.espai) : null;
      if (nouDocent) {
        var acrs = llegirPestanya_('Professorat').files.map(function (f) { return String(f['Acrònim'] || ''); });
        if (acrs.indexOf(nouDocent) < 0) throw errorPublic_('No trobo el docent ' + nouDocent + '.', 'valor');
        if (limitS) limitS.docent(nouDocent);
      }
      var eb = new EscripturaBloc_(sh, cap, valors), ref = (primera.Codi || '') + ' · ' + (primera.Docent || primera.Grup || '');
      var toca = function (r, k, v, format) {
        var j = cap.indexOf(k); if (j < 0 || iguals_(valors[r][j], v)) return false;
        eb.posa(r, j, v, format); return true;
      };
      var treure = [];
      if (p.esborra === true) treure = files.slice();
      else if (p.hores != null) {
        var n = Math.max(0, Math.min(40, Math.round(Number(p.hores) || 0)));
        if (n < files.length) {
          var iDia = cap.indexOf('Dia');
          var ordre = files.slice().sort(function (a, b) { return (valors[a][iDia] ? 1 : 0) - (valors[b][iDia] ? 1 : 0) || b - a; });
          treure = ordre.slice(0, files.length - n);
        } else if (n > files.length) {
          var noves = [], vers = cap.indexOf('Versió');
          for (var k = files.length; k < n; k++) {
            var fila = valors[files[0]].slice();
            maxN++;
            cap.forEach(function (c, j) {
              if (c === 'ID') fila[j] = 'SES-' + ('00000' + maxN).slice(-5);
              else if (c === 'Dia' || c === 'Inici' || c === 'Final' || c === 'Fix') fila[j] = '';
              else if (c === 'Actiu') fila[j] = true;
              else if (c === 'Darrera modificació') fila[j] = new Date();
              else if (c === 'Modificat per') fila[j] = u.real || u.email;
              else if (c === 'Versió') fila[j] = 1;
              else if (c === 'Docent' && nouDocent) fila[j] = nouDocent;
              else if (c === 'Espai' && nouEspai != null) fila[j] = nouEspai;
            });
            noves.push(fila);
          }
          var r0 = sh.getLastRow() + 1;
          ['Dia', 'Inici', 'Final', 'ID', 'Codi', 'Docent', 'Espai', 'Grup'].forEach(function (c) { var j = cap.indexOf(c); if (j >= 0) sh.getRange(r0, j + 1, noves.length, 1).setNumberFormat('@'); });
          sh.getRange(r0, 1, noves.length, cap.length).setValues(noves);
          noves.forEach(function (f) { resultat.push(String(f[iId])); });
          registres.push([u, 'Sessions afegides', 'Altres sessions', noves.map(function (f) { return f[iId]; }).join(', '), ref + ' · ' + files.length + ' h', ref + ' · ' + n + ' h (les noves, a la safata)', '']);
        }
      }
      files.forEach(function (r) {
        var canvis = [];
        if (treure.indexOf(r) >= 0) { eb.posa(r, jA, false, 'General'); canvis.push('Esborrada (Actiu = FALSE)'); }
        else {
          if (nouDocent && toca(r, 'Docent', nouDocent, '@')) canvis.push('Docent: ' + nouDocent);
          if (nouEspai != null && toca(r, 'Espai', nouEspai, '@')) canvis.push('Espai: ' + (nouEspai || '—'));
        }
        if (!canvis.length) return;
        var act = filaObjecte_(cap, valors[r]);
        eb.control(r, u, (Number(act['Versió']) || 0) + 1);
        registres.push([u, treure.indexOf(r) >= 0 ? 'Sessió esborrada' : 'Sessió modificada', 'Altres sessions', act.ID, ref, canvis.join(' · '), '']);
        resultat.push(String(act.ID));
      });
      eb.escriu();
      SpreadsheetApp.flush();
      var perId = {}; llegirPestanya_('Altres sessions').files.forEach(function (f) { perId[String(f.ID)] = f; });
      resultat = resultat.map(function (id) { return perId[id]; }).filter(Boolean);
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return { sessions: resultat };
  },

  /**
   * Permisos d'edició per persona (només l'administrador). Només toca les columnes "Edició bloquejada" i
   * "Permisos d'edició" d'una fila de Correus d'Equip directiu o de Cap de departament (el rol i el correu no es poden canviar).
   * params: { id, versio, bloquejat (bool), arees (llista d'AREES_EDICIO; buida o absent = totes) }
   */
  /**
   * Qui del professorat pot veure el seu horari (Permisos). params: { acronims: [...], visible: true|false }
   * Si la columna "Horari visible" no existeix al Professorat, es crea.
   */
  desaHorariVisible: function (u, p) {
    if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot canviar qui veu el seu horari.', 'permis');
    var acr = {}, n = 0;
    (p.acronims || []).forEach(function (a) { acr[String(a)] = true; });
    var visible = p.visible === true;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Professorat'), cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()), j = cap.indexOf('Horari visible');
      if (j < 0) {
        var abans = cap.indexOf('Darrera modificació');
        if (abans >= 0) { sh.insertColumnBefore(abans + 1); j = abans; } else j = cap.length;
        sh.getRange(1, j + 1).setValue('Horari visible').setFontWeight('bold');
        if (sh.getLastRow() > 1) sh.getRange(2, j + 1, sh.getLastRow() - 1, 1).insertCheckboxes().setValue(true);
        cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
      }
      var files = sh.getLastRow() - 1;
      if (files > 0) {
        var iA = cap.indexOf('Acrònim');
        var acrs = sh.getRange(2, iA + 1, files, 1).getValues(), col = sh.getRange(2, j + 1, files, 1), v = col.getValues();
        for (var i = 0; i < files; i++) {
          if (!acr[String(acrs[i][0])]) { if (v[i][0] === '' || v[i][0] === null) v[i][0] = true; continue; }
          if (v[i][0] !== visible) { v[i][0] = visible; n++; }
        }
        col.setValues(v);
      }
      SpreadsheetApp.flush();
    } finally { lock.releaseLock(); }
    registrar_(u, 'Horari ' + (visible ? 'visible' : 'ocult') + ' per al professorat', 'Professorat', '', '', n + ' docents: ' + Object.keys(acr).join(', ').slice(0, 400));
    return { acronims: Object.keys(acr), visible: visible, canviats: n };
  },

  desaPermis: function (u, p) {
    if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot canviar els permisos d\'edició.', 'permis');
    var registres = [], resultat;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Correus'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), r = -1;
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(p.id)) { r = i; break; }
      if (r < 0) throw errorPublic_('No trobo la fila ' + p.id + ' a Correus.', 'no_trobat');
      var actual = filaObjecte_(cap, valors[r]);
      if (['Equip directiu', 'Cap de departament', 'Coordinació'].indexOf(actual.Rol) < 0)
        throw errorPublic_('Aquests permisos només són per a l\'equip directiu, la coordinació i els caps de departament.', 'valor');
      var versio = Number(actual['Versió']) || 0;
      if (p.versio !== undefined && p.versio !== null && p.versio !== '' && Number(p.versio) !== versio) throw conflicte_(actual, 'aquesta fila');
      var iB = cap.indexOf('Edició bloquejada'), iP = cap.indexOf('Permisos d\'edició');
      if (iB < 0 || iP < 0) throw errorPublic_('A la pestanya Correus hi falten les columnes "Edició bloquejada" i "Permisos d\'edició".', 'estructura');
      if ('bloquejat' in p) {
        var b = p.bloquejat === true;
        if (actual['Edició bloquejada'] !== b) {
          sh.getRange(r + 1, iB + 1).setValue(b);
          registres.push([u, 'Permís: ' + (b ? 'edició bloquejada' : 'edició desbloquejada'), 'Correus', p.id, String(actual['Edició bloquejada']), String(b)]);
        }
      }
      if ('arees' in p && actual.Rol !== 'Equip directiu') {        // caps i coordinació: només el permís d'horaris
        var tH = (p.arees || []).map(net).indexOf('Horaris') >= 0 ? 'Horaris' : '';
        if (String(actual['Permisos d\'edició'] || '') !== tH) {
          sh.getRange(r + 1, iP + 1).setNumberFormat('@').setValue(tH);
          registres.push([u, 'Permís: edició d\'horaris', 'Correus', p.id, String(actual['Permisos d\'edició'] || '(cap)'), tH || '(cap)']);
        }
      }
      if ('arees' in p && actual.Rol === 'Equip directiu') {
        var perm = areesPermeses_();
        var ar = (p.arees || []).map(net).filter(function (a, i, l) { return perm.indexOf(a) >= 0 && l.indexOf(a) === i; });
        var perDefecte = ar.length === AREES_EDICIO.length && AREES_EDICIO.every(function (a) { return ar.indexOf(a) >= 0; });
        var text = perDefecte ? '' : ar.join('; ');
        if (!ar.length) text = '-';                       // cap àrea (sense deixar-ho buit, que vol dir totes)
        if (String(actual['Permisos d\'edició'] || '') !== text) {
          sh.getRange(r + 1, iP + 1).setNumberFormat('@').setValue(text);
          registres.push([u, 'Permís: àrees d\'edició', 'Correus', p.id, String(actual['Permisos d\'edició'] || '(totes)'), text || '(totes)']);
        }
      }
      marcaControl_(sh, cap, r + 1, u, versio + 1);
      SpreadsheetApp.flush();
      resultat = { fila: llegirFilaPerId_('Correus', p.id) };
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  },

  estatDepartament: function (u, p) {
    var canvis = {};
    if ('publicat' in p) {
      var potPublicar = potArea_(u, 'Blocs') || (te_(u, 'Cap de departament') && u.departaments.indexOf(p.departament) >= 0 && !depBloquejatPerPersona_(u, p.departament));
      if (!potPublicar) throw errorPublic_('No pots publicar aquest departament.', 'permis');
      canvis['Publicat al professorat'] = p.publicat === true;
    }
    if ('bloquejat' in p) {
      if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot bloquejar o desbloquejar un departament.', 'permis');
      canvis['Edició bloquejada'] = p.bloquejat === true;
    }
    var registres = [];
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_('Departaments'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID');
      for (var i = 1; i < valors.length; i++) {
        if (String(valors[i][iId]) !== String(p.departament)) continue;
        Object.keys(canvis).forEach(function (c) {
          var j = cap.indexOf(c);
          if (j < 0 || valors[i][j] === canvis[c]) return;
          sh.getRange(i + 1, j + 1).setValue(canvis[c]);
          registres.push([u, 'Modificació: ' + c, 'Departaments', p.departament, String(valors[i][j]), String(canvis[c])]);
        });
        marcaControl_(sh, cap, i + 1, u, (Number(valors[i][cap.indexOf('Versió')]) || 0) + 1);
        SpreadsheetApp.flush();
        return { departament: llegirFilaPerId_('Departaments', p.departament) };
      }
      throw errorPublic_('Departament desconegut: ' + p.departament, 'no_trobat');
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
  },

  /**
   * Modifica cel·les d'una fila existent.
   * params: { pestanya, id, versio, canvis: { "Nom de columna": valor, ... } }
   */
  desa: function (u, p) {
    comprovaEscriptura_(u, p.pestanya);
    var nom = p.pestanya, canvis = p.canvis || {};
    var registres = [], resultat;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_(nom), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
      // Columnes noves de l'esquema que encara no són al full (p. ex. «Nivell de català»): es creen
      asseguraLlistesDe_(nom, canvis);
      var noves = Object.keys(canvis).filter(function (col) { return cap.indexOf(col) < 0 && columnesDe(nom).some(function (c) { return c.nom === col; }); });
      if (noves.length) {
        noves.forEach(function (col) { var d = columnesDe(nom).filter(function (c) { return c.nom === col; })[0]; asseguraColumna_(sh, col, d.tipus === 'text' ? '@' : 'General'); });
        valors = sh.getDataRange().getValues(); cap = capcalera_(valors);
      }
      var iId = cap.indexOf('ID'), r = -1;
      for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(p.id)) { r = i; break; }
      if (r < 0) throw errorPublic_('No trobo la fila ' + p.id + ' a ' + nom + '. Torna a carregar les dades.', 'no_trobat');
      var actual = filaObjecte_(cap, valors[r]);

      if (filaProtegida_(nom, actual) || rolProtegit_(nom, canvis)) {
        registres.push([u, 'Intent denegat: modificar fila protegida', nom, p.id, '', JSON.stringify(canvis)]);
        throw errorPublic_('Les files amb rol Administrador o Equip directiu només es poden modificar directament al full.', 'protegida');
      }
      var versio = Number(actual['Versió']) || 0;
      if (p.versio !== undefined && p.versio !== null && p.versio !== '' && Number(p.versio) !== versio)
        throw conflicte_(actual, 'aquesta fila');

      // 1. Validar-ho tot abans d'escriure res
      var refs = {}, nous = {}, nova = {};
      Object.keys(actual).forEach(function (c) { nova[c] = actual[c]; });
      Object.keys(canvis).forEach(function (col) {
        if (COLUMNES_NO_EDITABLES.indexOf(col) >= 0) throw errorPublic_('La columna "' + col + '" no es pot modificar.', 'no_editable');
        if (cap.indexOf(col) < 0) throw errorPublic_('A ' + nom + ' no hi ha la columna "' + col + '".', 'columna');
        nous[col] = valida_(nom, col, canvis[col], refs);
        nova[col] = nous[col];
      });
      comprovaFila_(nom, nova);
      var derivats = [];
      if (nom === 'Càrrecs') derivats = preparaCarrecs_(valors, cap, r, actual, nous, nova);

      // 2. Escriure només el que canvia
      var fet = [];
      Object.keys(nous).forEach(function (col) {
        var j = cap.indexOf(col), abans = valors[r][j];
        if (iguals_(abans, nous[col])) return;
        sh.getRange(r + 1, j + 1).setValue(nous[col]);
        fet.push(col);
        var dc = {}; dc[col] = [abans, nous[col]];
        registres.push([u, 'Modificació: ' + col, nom, p.id, mostra_(abans), mostra_(nous[col]), desferCel_(nom, p.id, dc)]);
      });
      if (nom === 'Professorat' && (fet.indexOf('Naixement') >= 0)) {
        var jm = cap.indexOf('Major de 55 a 1/9');
        if (jm >= 0) sh.getRange(r + 1, jm + 1).setValue(majorDe55_(nova['Naixement']));
      }
      if (fet.length) marcaControl_(sh, cap, r + 1, u, versio + 1);
      var dotTocades = [];
      if (nom === 'Professorat' && fet.indexOf('Situació') >= 0 && nova['Acrònim'])
        dotTocades = mouADotacions_(u, String(nova['Acrònim']), String(nova['Situació'] || ''), registres);

      // 3. Places derivades: hereten el docent de la plaça mare (en cascada)
      var jDoc = cap.indexOf('Docent'), jVer = cap.indexOf('Versió'), altres = [];
      derivats.forEach(function (k) {
        var abans = valors[k][jDoc];
        if (iguals_(abans, nova['Docent'])) return;
        sh.getRange(k + 1, jDoc + 1).setValue(nova['Docent']);
        marcaControl_(sh, cap, k + 1, u, (Number(valors[k][jVer]) || 0) + 1);
        altres.push(String(valors[k][iId]));
        registres.push([u, 'Modificació en cascada: Docent (de ' + p.id + ')', nom, valors[k][iId], mostra_(abans), mostra_(nova['Docent']), desferCel_(nom, valors[k][iId], { Docent: [abans, nova['Docent']] })]);
      });
      SpreadsheetApp.flush();
      resultat = {
        fila: llegirFilaPerId_(nom, p.id), canviades: fet,
        dotacions: dotTocades.length ? llegirPestanya_('Dotacions').files.filter(function (f) { return dotTocades.indexOf(String(f.ID)) >= 0; }) : [],
        altres: altres.length ? llegirPestanya_(nom).files.filter(function (f) { return altres.indexOf(String(f.ID)) >= 0; }) : []
      };
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  },

  /**
   * Afegeix una fila nova.
   * params: { pestanya, valors: { "Nom de columna": valor, ... } }  (l'ID es genera si la pestanya ho permet)
   */
  afegeix: function (u, p) {
    comprovaEscriptura_(u, p.pestanya);
    var nom = p.pestanya, entrada = p.valors || {};
    var registres = [], resultat;
    var lock = LockService.getDocumentLock();
    lock.waitLock(20000);
    try {
      var sh = full_(nom), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
      if (rolProtegit_(nom, entrada)) {
        registres.push([u, 'Intent denegat: afegir fila protegida', nom, '', '', JSON.stringify(entrada)]);
        throw errorPublic_('Els rols Administrador i Equip directiu només es poden afegir directament al full.', 'protegida');
      }
      var refs = {}, fila = {};
      asseguraLlistesDe_(nom, entrada);
      Object.keys(entrada).forEach(function (col) {
        if (col === 'ID' || COLUMNES_NO_EDITABLES.indexOf(col) >= 0) return;
        if (cap.indexOf(col) < 0) throw errorPublic_('A ' + nom + ' no hi ha la columna "' + col + '".', 'columna');
        fila[col] = valida_(nom, col, entrada[col], refs);
      });
      var existents = {}, iId = cap.indexOf('ID');
      for (var i = 1; i < valors.length; i++) existents[String(valors[i][iId])] = true;
      var id = net(entrada.ID) || idAutomatic_(nom, fila, existents);
      if (!id) throw errorPublic_('Cal indicar el codi (ID) de la fila nova.', 'id');
      if (existents[id]) throw errorPublic_('Ja hi ha una fila amb el codi ' + id + ' a ' + nom + '.', 'id');
      fila.ID = id;
      if (!('Actiu' in fila)) fila.Actiu = true;
      if (nom === 'Professorat' && fila['Naixement']) fila['Major de 55 a 1/9'] = majorDe55_(fila['Naixement']);
      // Curs nou (copiat d'un altre): qui s'hi afegeix és una incorporació nova
      if (nom === 'Professorat' && cap.indexOf('Continuïtat') >= 0 && !fila['Continuïtat'] && teMestre_() && CURS_ && CURS_["Curs d'origen"]) fila['Continuïtat'] = 'Nou';
      if (nom === 'Càrrecs' && fila['Plaça mare']) {
        var iMare = -1, jD = cap.indexOf('Docent');
        for (var q = 1; q < valors.length; q++) if (String(valors[q][iId]) === fila['Plaça mare']) { iMare = q; break; }
        fila['Docent'] = iMare > 0 ? valors[iMare][jD] : '';
      }
      comprovaFila_(nom, fila);
      fila['Darrera modificació'] = new Date(); fila['Modificat per'] = u.real || u.email; fila['Versió'] = 1;

      var n = valors.length + 1;
      sh.getRange(n, 1, 1, cap.length).setValues([cap.map(function (c) { return c in fila ? fila[c] : ''; })]);
      columnesDe(nom).forEach(function (c) {
        var j = cap.indexOf(c.nom);
        if (c.tipus === 'bool' && j >= 0) sh.getRange(n, j + 1).insertCheckboxes().setValue(fila[c.nom] === true);
      });
      SpreadsheetApp.flush();
      registres.push([u, 'Fila nova', nom, id, '', JSON.stringify(fila, sensiblesFora_(nom)), desferNova_(nom, id, 1)]);
      resultat = { fila: llegirFilaPerId_(nom, id) };
    } finally {
      lock.releaseLock();
      registres.forEach(function (x) { registrar_.apply(null, x); });
    }
    return resultat;
  }
};

/* ---------------- Dotacions: un docent que canvia de situació canvia de fila ----------------
 * Les files de Dotacions són per especialitat i tipus (1 = funcionari D, CS, PP, I · 2 = laboral L).
 * Si un docent passa, per exemple, de L a D, se'l treu de la fila T2 i es posa a la fila T1 de la mateixa
 * especialitat, a la mateixa columna. A O. Def només hi van D (T1) o L (T2); a O. Real no hi van interins.
 * Retorna els ID de les files canviades. */
var COLS_DOCENTS_DOT = ['Docents O. Real', 'Docents O. Def', 'Docents congelades', 'Docents vacants'];
function llistaAcr_(v) { return String(v == null ? '' : v).split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
function mouADotacions_(u, acr, sit, registres) {
  var ss = llibrePer_('Dotacions');
  if (!ss.getSheetByName('Dotacions')) return [];
  var tipusNou = sit === 'L' ? 2 : (['D', 'CS', 'PP', 'I'].indexOf(sit) >= 0 ? 1 : 0);
  if (!tipusNou) return [];
  var sh = full_('Dotacions'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors);
  var iId = cap.indexOf('ID'), iEsp = cap.indexOf('Especialitat'), iTip = cap.indexOf('Tipus'), iAct = cap.indexOf('Actiu'), iVer = cap.indexOf('Versió');
  if (iEsp < 0 || iTip < 0) return [];
  function permes(col) {
    if (col === 'Docents O. Def') return sit === (tipusNou === 2 ? 'L' : 'D');
    if (col === 'Docents O. Real') return sit !== 'I';
    return true;
  }
  var canvis = {};                                     // fila → { col: [abans, després] }
  function posa(i, col, llista) {
    var j = cap.indexOf(col), abans = String(valors[i][j] || ''), nou = llista.join(', ');
    if (abans === nou) return;
    valors[i][j] = nou;
    (canvis[i] = canvis[i] || {})[col] = [abans, nou];
  }
  for (var i = 1; i < valors.length; i++) {
    if (valors[i][iAct] === false) continue;
    COLS_DOCENTS_DOT.forEach(function (col) {
      var j = cap.indexOf(col);
      if (j < 0) return;
      var l = llistaAcr_(valors[i][j]);
      if (l.indexOf(acr) < 0) return;
      var tipusFila = Number(valors[i][iTip]) === 2 ? 2 : 1;
      if (tipusFila === tipusNou && permes(col)) return;            // ja és on toca
      var desti = -1;
      if (tipusFila !== tipusNou) for (var k = 1; k < valors.length; k++) {
        if (valors[k][iAct] === false || k === i) continue;
        if (String(valors[k][iEsp]) === String(valors[i][iEsp]) && (Number(valors[k][iTip]) === 2 ? 2 : 1) === tipusNou) { desti = k; break; }
      }
      if (tipusFila !== tipusNou && desti < 0) return;              // no hi ha fila on posar-lo: es queda
      posa(i, col, l.filter(function (a) { return a !== acr; }));
      if (desti > 0 && permes(col)) {
        var ld = llistaAcr_(valors[desti][j]);
        if (ld.indexOf(acr) < 0) { ld.push(acr); ld.sort(); posa(desti, col, ld); }
      }
    });
  }
  var ids = [];
  Object.keys(canvis).forEach(function (k) {
    var i = Number(k), id = String(valors[i][iId]), d = canvis[k];
    Object.keys(d).forEach(function (col) {
      sh.getRange(i + 1, cap.indexOf(col) + 1).setValue(d[col][1]);
      var dc = {}; dc[col] = d[col];
      registres.push([u, 'Canvi de situació de ' + acr + ' (' + sit + '): ' + col, 'Dotacions', id, d[col][0], d[col][1], desferCel_('Dotacions', id, dc)]);
    });
    marcaControl_(sh, cap, i + 1, u, (Number(valors[i][iVer]) || 0) + 1);
    ids.push(id);
  });
  return ids;
}

/* ---------------- Escriptura ---------------- */

var COLUMNES_NO_EDITABLES = ['ID', 'Darrera modificació', 'Modificat per', 'Versió', 'Major de 55 a 1/9'];
var PESTANYES_NO_EDITABLES = ['Registre'];
/** Versió del codi del servidor: l'app l'ensenya per saber si l'Apps Script publicat és l'últim. */
var VERSIO_API = '2026-12-31c';

var PREFIX_ID = { 'Professorat': 'DOC-', 'Professorat no actiu': 'DOC-', 'Càrrecs': 'PLA-', 'Correus': 'COR-', 'Blocs': 'BLO-', 'Disponibilitat': 'DIS-', 'Substitucions': 'SUB-', 'Dotacions': 'DOT-' };

/** Pestanyes que l'equip directiu també pot modificar des de l'app (Fase 3). */
var PESTANYES_EQUIP_DIRECTIU = ['Professorat', 'Professorat no actiu', 'Càrrecs'];

function potGestionar_(u) { return te_(u, 'Administrador') || te_(u, 'Equip directiu'); }

/** Àrees d'edició que l'administrador pot donar o treure a cada membre de l'equip directiu.
 *  Per defecte (columna buida): Professorat, Càrrecs i Blocs (assignació). A més, se li poden donar altres pestanyes del full. */
var AREES_EDICIO = ['Professorat', 'Càrrecs', 'Blocs', 'Horaris'];
var PESTANYES_NOMES_ADMIN = ['Correus', 'Configuració', 'Registre', 'Llistes', 'Professorat no actiu'];
/** «Dades del full» és només de l'administrador: l'equip directiu només edita les àrees de les seves pantalles. */
function areesPermeses_() { return AREES_EDICIO.slice(); }
function areaDePestanya_(nom) { return nom === 'Professorat no actiu' || nom === 'Dotacions' ? 'Professorat' : nom; }
/** L'usuari pot editar aquesta àrea? (l'administrador sempre; l'equip directiu segons els seus permisos) */
var CLAU_AREA = { 'Professorat': 'professorat', 'Càrrecs': 'carrecs', 'Blocs': 'blocs', 'Horaris': 'horaris' };
function potArea_(u, area) {
  if (te_(u, 'Administrador')) return true;
  if (!te_(u, 'Equip directiu') || !CLAU_AREA[area]) return false;
  return permis_(u, 'Equip directiu', CLAU_AREA[area]);
}
/** Edició d'horaris (moure blocs de dia i hora): equip directiu amb el permís marcat, o qui l'administrador hagi marcat. */
function potHoraris_(u) { return potArea_(u, 'Horaris') || permis_(u, 'Cap de departament', 'horaris') || permis_(u, 'Coordinació', 'horaris'); }
/** Departaments on pot moure horaris: null = tots. Un cap de departament amb «Edició d'horaris» només els seus (no bloquejats). */
function horarisDeps_(u) {
  if (potArea_(u, 'Horaris')) return null;
  return permis_(u, 'Cap de departament', 'horaris') ? u.departaments.slice() : [];
}
/** Grups on pot moure horaris un coordinador (els del seu nivell). */
function horarisGrups_(u) { return permis_(u, 'Coordinació', 'horaris') && !potArea_(u, 'Horaris') ? grupsNivell_(u) : []; }
/** Comprovador per a un cap: és del seu departament el bloc / el docent / el grup? (null si no cal comprovar) */
function limitHoraris_(u) {
  var deps = horarisDeps_(u);
  if (!deps) return null;
  var grupsCoord = horarisGrups_(u);
  var depDe = {}, depDocent = {}, grupsDep = {};
  llegirPestanya_('Mòduls per grup').files.forEach(function (f) {
    depDe[f.Grup + '|' + f['Mòdul']] = f.Departament;
    if (deps.indexOf(f.Departament) >= 0) grupsDep[String(f.Grup)] = true;
  });
  llegirPestanya_('Grups').files.forEach(function (g) { if (g['Per reptes'] === true) depDe[g.ID + '|' + CODI_REPTES] = departamentDelGrup_(g.ID); });
  llegirPestanya_('Professorat').files.forEach(function (f) { if (f['Acrònim']) depDocent[String(f['Acrònim'])] = String(f.Departament || ''); });
  var nomDeps = deps.join(', ') || 'cap';
  return {
    bloc: function (b) {
      if (grupsCoord.indexOf(String(b.Grup)) >= 0) return;
      if (deps.indexOf(depDe[b.Grup + '|' + b['Mòdul']]) < 0) throw errorPublic_('El bloc ' + b.ID + ' (' + b.Grup + ' · ' + b['Mòdul'] + ') no és ' + (grupsCoord.length ? 'dels grups del teu nivell.' : 'del teu departament (' + nomDeps + ').'), 'permis');
    },
    docent: function (a) {
      if (grupsCoord.length) return;                          // coordinació: es comprova bloc a bloc
      if (deps.indexOf(depDocent[String(a)]) < 0) throw errorPublic_(a + ' no és del teu departament (' + nomDeps + ').', 'permis');
    },
    grup: function (g) {
      if (grupsCoord.indexOf(String(g)) >= 0) return;
      if (!grupsDep[String(g)]) throw errorPublic_('El grup ' + g + ' no ' + (grupsCoord.length ? 'és del teu nivell.' : 'té mòduls del teu departament (' + nomDeps + ').'), 'permis');
    }
  };
}
/** Ara el bloqueig per persona és el botó general d'Edició (amb excepcions): ho resol permis_. */
function depBloquejatPerPersona_(u, dep) { return te_(u, 'Cap de departament') && !permis_(u, 'Cap de departament', 'blocs'); }
/** Resum de permisos per a la interfície. */
function permisos_(u) {
  return {
    professorat: potArea_(u, 'Professorat'), dotacions: te_(u, 'Administrador') || te_(u, 'Equip directiu'), espais: te_(u, 'Administrador') || te_(u, 'Equip directiu'), carrecs: potArea_(u, 'Càrrecs'), blocs: potArea_(u, 'Blocs'), horaris: potHoraris_(u),
    horarisDeps: potHoraris_(u) ? horarisDeps_(u) : null,
    horarisGrups: potHoraris_(u) ? horarisGrups_(u) : [],
    tauler: te_(u, 'Administrador') || permis_(u, 'Equip directiu', 'tauler'),
    propostes: te_(u, 'Administrador') || permis_(u, 'Equip directiu', 'propostes') || permis_(u, 'Cap de departament', 'propostes') || permis_(u, 'Coordinació', 'propostes'),
    validaPropostes: (te_(u, 'Administrador') && !u.sucre) || permis_(u, 'Equip directiu', 'propostes'),
    desiderates: permisDesiderates_(u), validaDesiderates: esDirector_(u),
    visual: !senseVisualitzacio_(u), sucreMode: u.sucre ? (u.sucreMode || 'Edita') : null,
    pestanyes: te_(u, 'Administrador') ? ['*'] : areesPermeses_().filter(function (a) { return a !== 'Blocs' && potArea_(u, a); })
      .filter(function (a) { return a !== 'Horaris'; })
      .concat(potArea_(u, 'Professorat') ? ['Professorat no actiu'] : []),
    areesPermeses: areesPermeses_(),
    bloquejatED: te_(u, 'Equip directiu') && !te_(u, 'Administrador') && !!(u.perm && u.perm['Equip directiu'] && !u.perm['Equip directiu'].edicio),
    depsBloquejats: te_(u, 'Cap de departament') && !permis_(u, 'Cap de departament', 'blocs') ? u.departaments.slice() : []
  };
}

function comprovaEscriptura_(u, nom) {
  var area = areaDePestanya_(nom), possible = areesPermeses_().indexOf(area) >= 0;
  var pot = te_(u, 'Administrador') || (te_(u, 'Equip directiu') && possible && potArea_(u, area))
    || ((nom === 'Dotacions' || nom === 'Ocupació espais') && te_(u, 'Equip directiu') && !u.sucre);   // les edita tot l'equip directiu
  if (!pot && te_(u, 'Equip directiu') && possible)
    throw errorPublic_('L\'administrador no t\'ha donat permís per modificar ' + nom + '.', 'bloquejat');
  if (!pot) throw errorPublic_('No tens permís per modificar la pestanya ' + nom + '.', 'permis');
  if (!ESQUEMA[nom]) throw errorPublic_('Pestanya desconeguda: ' + nom, 'pestanya');
  if (PESTANYES_NO_EDITABLES.indexOf(nom) >= 0) throw errorPublic_('La pestanya ' + nom + ' no es pot modificar.', 'no_editable');
}

/** Una matèria (mòdul d'FP o matèria d'ESO / Batxillerat) pel cicle i el codi. */
function materiaDe_(cicle, codi) {
  var id = cicle + '-' + codi, ss = llibre_();
  for (var i = 0; i < PESTANYES_MATERIES.length; i++) {
    if (!ss.getSheetByName(PESTANYES_MATERIES[i])) continue;
    var f = llegirPestanya_(PESTANYES_MATERIES[i]).files.filter(function (x) { return String(x.ID) === id; })[0];
    if (f) return f;
  }
  return null;
}

/** Error d'edició simultània amb qui i quan ho ha modificat. */
function conflicte_(actual, que) {
  var qui = actual && actual['Modificat per'] ? String(actual['Modificat per']) : 'algú altre';
  var quan = actual && actual['Darrera modificació'] instanceof Date
    ? Utilities.formatDate(actual['Darrera modificació'], Session.getScriptTimeZone(), "dd/MM 'a les' HH:mm") : '';
  var e = errorPublic_(qui + ' ha modificat ' + que + (quan ? ' (' + quan + ')' : '') + ' mentre l\'editaves. Recarrega les dades i torna a fer el canvi.', 'conflicte');
  return e;
}

/** Fase 5 · L'administrador actua com un altre usuari. Les accions queden al registre amb l'usuari real. */
function suplanta_(real, email) {
  if (!te_(real, 'Administrador')) throw errorPublic_('Només l\'administrador pot veure l\'app com un altre usuari.', 'permis');
  email = String(email || '').trim().toLowerCase();
  if (!/@biada\.net$/.test(email)) throw errorPublic_('Correu no vàlid per suplantar: ' + email, 'valor');
  var u = rolsDe_(email);
  if (!u.rols.length) throw errorPublic_(email + ' no té cap rol a l\'aplicació.', 'valor');
  if (real.sucre && te_(u, 'Administrador')) throw errorPublic_('🍬 L\'administrador de sucre no pot veure l\'app com un administrador.', 'permis');
  u.real = real.email;
  u.nomReal = real.nom;
  u.suplantat = email;
  u.nom = email;
  return u;
}

/** Fase 5 · Què veu el professorat sense cap altre rol: blocs dels departaments publicats i els seus càrrecs. */
/** Acrònim → nom i cognoms del professorat actiu (només això, per als horaris de grup del professorat). */
function directori_() {
  var o = {};
  llegirPestanya_('Professorat').files.forEach(function (f) {
    if (f.Actiu === false || !f['Acrònim']) return;
    o[String(f['Acrònim'])] = [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(function (x) { return x; }).join(' ');
  });
  return o;
}

function filtraPerProfessorat_(u, nom, files) {
  if (!nomesProfessorat_(u)) return files;
  // Horari no visible per a aquest docent (Permisos): no se li envia cap bloc ni sessió
  // Desiderates: el professorat només veu les seves
  if (nom === 'Disponibilitat') return files.filter(function (f) { return f.Tipus === 'Docent' && u.acronims.indexOf(String(f.Element)) >= 0; });
  var vd = veuDocent_(u);
  if (vd.horari === false && vd.assignacio === false && (nom === 'Blocs' || nom === 'Altres sessions' || nom === 'Disponibilitat' || nom === 'Substitucions')) return [];
  if (vd.horari === false && (nom === 'Altres sessions' || nom === 'Disponibilitat' || nom === 'Substitucions')) return [];
  // Professorat: la seva fitxa sencera; dels companys, només l'acrònim, el nom i el departament (per als horaris)
  if (nom === 'Professorat') return files.map(function (f) {
    if (String(f['Correu biada']).toLowerCase() === u.email) return f;
    return { ID: f.ID, Actiu: f.Actiu, 'Acrònim': f['Acrònim'], Nom: f.Nom, 'Cognom 1': f['Cognom 1'], 'Cognom 2': f['Cognom 2'], Departament: f.Departament };
  });
  if (nom === 'Càrrecs') return files.filter(function (f) { return u.acronims.indexOf(String(f.Docent)) >= 0; });
  // Altres sessions: totes (per veure l'horari dels companys i de les aules)
  if (nom === 'Altres sessions') return files;
  // Blocs: tots. Qui pot veure els horaris es decideix a Permisos (Horari visible), docent per docent.
  return files;
}

/** Mou una fila d'una pestanya a una altra (mateixes columnes pel nom). */
function mouFila_(u, origen, desti, id, extra, accio) {
  var registres = [], resultat;
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var shO = full_(origen), vO = shO.getDataRange().getValues(), capO = capcalera_(vO);
    var iId = capO.indexOf('ID'), r = -1;
    for (var i = 1; i < vO.length; i++) if (String(vO[i][iId]) === String(id)) { r = i; break; }
    if (r < 0) throw errorPublic_('No trobo ' + id + ' a ' + origen + '. Torna a carregar les dades.', 'no_trobat');
    var obj = filaObjecte_(capO, vO[r]);
    Object.keys(extra).forEach(function (k) { obj[k] = extra[k]; });
    var shD = full_(desti), vD = shD.getDataRange().getValues(), capD = capcalera_(vD), iD = capD.indexOf('ID');
    for (var j = 1; j < vD.length; j++) if (String(vD[j][iD]) === String(id)) throw errorPublic_('Ja hi ha una fila ' + id + ' a ' + desti + '.', 'id');
    obj['Darrera modificació'] = new Date(); obj['Modificat per'] = u.real || u.email; obj['Versió'] = (Number(obj['Versió']) || 0) + 1;
    var n = vD.length + 1;
    shD.getRange(n, 1, 1, capD.length).setValues([capD.map(function (c) { return c in obj && obj[c] !== undefined ? obj[c] : ''; })]);
    columnesDe(desti).forEach(function (c) {
      var k = capD.indexOf(c.nom);
      if (c.tipus === 'bool' && k >= 0) shD.getRange(n, k + 1).insertCheckboxes().setValue(obj[c.nom] === true);
    });
    shO.deleteRow(r + 1);
    SpreadsheetApp.flush();
    registres.push([u, accio, desti, id, origen, desti + (extra['Motiu'] ? ' · ' + extra['Motiu'] : '')]);
    resultat = { fila: llegirFilaPerId_(desti, id), de: origen, a: desti };
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
  return resultat;
}

/** Per al registre: treu les dades sensibles d'una fila. */
function sensiblesFora_(nom) {
  var sens = columnesDe(nom).filter(function (c) { return c.sensible; }).map(function (c) { return c.nom; });
  return function (k, v) { return sens.indexOf(k) >= 0 ? undefined : v; };
}

function filaProtegida_(nom, f) { return nom === 'Correus' && ROLS_GESTIONATS_AL_FULL.indexOf(f.Rol) >= 0; }
function rolProtegit_(nom, valors) { return nom === 'Correus' && ROLS_GESTIONATS_AL_FULL.indexOf(net(valors.Rol)) >= 0; }

function full_(nom) {
  var ss = llibrePer_(nom), sh = ss.getSheetByName(nom);
  if (!sh) throw errorPublic_('Al full no hi ha la pestanya "' + nom + '".', 'estructura');
  marcaBruta_(ss, nom);                 // qui demana el full és per escriure-hi: la memòria d'aquesta pestanya ja no val
  return sh;
}
function capcalera_(valors) { return (valors[0] || []).map(function (c) { return String(c).trim(); }); }
function filaObjecte_(cap, fila) { var o = {}; cap.forEach(function (c, j) { if (c) o[c] = fila[j]; }); return o; }

/** Valida i converteix el valor d'una cel·la segons l'esquema. */
function valida_(nom, col, valor, refs) {
  var def = columnesDe(nom).filter(function (c) { return c.nom === col; })[0];
  if (!def) throw errorPublic_('La columna "' + col + '" no és a l\'esquema de ' + nom + '.', 'columna');
  var t = def.tipus, s = valor === null || valor === undefined ? '' : valor;
  if (t === 'bool') return s === true || s === 'true';
  if (t === 'num' || t === 'pct') {
    if (String(s).trim() === '') return '';
    var n = Number(String(s).replace(',', '.'));
    if (isNaN(n)) throw errorPublic_(col + ': "' + s + '" no és un número.', 'valor');
    if (n < (def.min || 0)) throw errorPublic_(col + ': ha de ser un número ≥ ' + (def.min || 0) + '.', 'valor');
    if (def.llista && LLISTES[def.llista].indexOf(n) < 0)
      throw errorPublic_(col + ': el valor ' + n + ' no és a la llista (' + LLISTES[def.llista].join(', ') + ').', 'valor');
    return n;
  }
  if (t === 'data') {
    if (String(s).trim() === '') return '';
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) throw errorPublic_(col + ': data no vàlida.', 'valor');
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  var txt = net(s);
  if (txt && def.llista && LLISTES_OBERTES.indexOf(def.llista) < 0 && LLISTES[def.llista].map(String).indexOf(txt) < 0)
    throw errorPublic_(col + ': "' + txt + '" no és a la llista (' + LLISTES[def.llista].join(', ') + ').', 'valor');
  if (txt && def.ref) {
    var clau = def.ref + '|' + (def.refCol || 'ID');
    if (!refs[clau]) {
      refs[clau] = {};
      [def.ref].concat(def.refAlt || []).forEach(function (nomRef) {
        var sh = llibrePer_(nomRef).getSheetByName(nomRef);
        if (!sh) return;
        llegirPestanya_(nomRef).files.forEach(function (f) { refs[clau][String(f[def.refCol || 'ID'])] = true; });
      });
    }
    if (!refs[clau][txt]) throw errorPublic_(col + ': "' + txt + '" no existeix a la pestanya ' + def.ref + '.', 'valor');
  }
  if (col === 'Correu' || col === 'Correu biada') txt = txt.toLowerCase();
  return txt;
}

/** Comprovacions que depenen de més d'una columna de la fila. */
function comprovaFila_(nom, f) {
  if (nom === 'Professorat' || nom === 'Professorat no actiu') {
    if (f['Aplica reducció 55+'] === true) {
      if (Number(f['Jornada']) !== 1) throw errorPublic_('La reducció de més de 55 anys només es pot aplicar amb jornada completa.', 'valor');
      if (!majorDe55_(f['Naixement'])) throw errorPublic_('La reducció de més de 55 anys només es pot aplicar si té 55 anys o més a l\'inici de curs.', 'valor');
    }
  }
  if (nom === 'Correus' && f.Rol === 'Cap de departament' && !net(f.Departament))
    throw errorPublic_('Un cap de departament ha de tenir el departament indicat.', 'valor');
}

/**
 * Càrrecs: regles de les places derivades (columna "Plaça mare").
 * - El docent d'una plaça derivada no es tria: és el de la plaça mare.
 * - Si canvia el docent d'una plaça, canvia a totes les que en depenen (en cascada).
 * - Si es posa o es canvia la plaça mare, la plaça agafa el docent de la nova mare.
 * Retorna les files (índex dins de valors) de les places derivades que s'han d'actualitzar.
 */
function preparaCarrecs_(valors, cap, r, actual, nous, nova) {
  var iId = cap.indexOf('ID'), jMare = cap.indexOf('Plaça mare'), jDoc = cap.indexOf('Docent');
  var perId = {}, fills = {};
  for (var i = 1; i < valors.length; i++) {
    var id = String(valors[i][iId]), m = String(valors[i][jMare] || '');
    perId[id] = i;
    if (m) (fills[m] = fills[m] || []).push(i);
  }
  var idFila = String(actual.ID), mare = String(nova['Plaça mare'] || '');
  if ('Docent' in nous && mare && !('Plaça mare' in nous))
    throw errorPublic_('Aquesta plaça depèn de ' + mare + ': el docent es canvia a la plaça mare i s\'actualitza sol.', 'derivada');
  if ('Plaça mare' in nous && mare) {
    if (mare === idFila) throw errorPublic_('Una plaça no pot dependre d\'ella mateixa.', 'valor');
    var m2 = mare, passos = 0;
    while (m2 && passos++ < 1000) {
      if (m2 === idFila) throw errorPublic_('No pot dependre de ' + mare + ': es crearia un cercle (' + mare + ' ja depèn d\'aquesta plaça).', 'valor');
      m2 = perId[m2] !== undefined ? String(valors[perId[m2]][jMare] || '') : '';
    }
    nova['Docent'] = perId[mare] !== undefined ? valors[perId[mare]][jDoc] : '';
    nous['Docent'] = nova['Docent'];
  }
  // Totes les descendents
  var out = [], cua = (fills[idFila] || []).slice(), vist = {};
  while (cua.length) {
    var k = cua.shift();
    if (vist[k]) continue;
    vist[k] = true; out.push(k);
    (fills[String(valors[k][iId])] || []).forEach(function (x) { cua.push(x); });
  }
  return out;
}

/* ---------------- Fase 2: blocs d'hores ---------------- */

/** Departaments on l'usuari pot assignar blocs ('*' = tots). */
function departamentsEditables_(u) {
  if (potArea_(u, 'Blocs')) return ['*'];
  var deps = permis_(u, 'Cap de departament', 'blocs') ? u.departaments.slice() : [];
  if (permis_(u, 'Coordinació', 'blocs')) depsNivell_(u).forEach(function (d) { if (deps.indexOf(d) < 0) deps.push(d); });
  return deps;
}

/** Comprova que l'usuari pot editar els blocs del mòdul (segons el departament que l'imparteix al grup). */
var CODI_REPTES = 'REPTES';
/** Grup amb metodologia per reptes (columna «Per reptes» de Grups). */
function grupPerReptes_(grup) {
  return llegirPestanya_('Grups').files.some(function (f) { return String(f.ID) === String(grup) && f['Per reptes'] === true; });
}
/** Departament d'un grup: el que imparteix més mòduls del grup. */
function departamentDelGrup_(grup) {
  var n = {}, millor = '';
  llegirPestanya_('Mòduls per grup').files.forEach(function (f) {
    if (String(f.Grup) !== String(grup) || f.Actiu === false || !f.Departament) return;
    n[f.Departament] = (n[f.Departament] || 0) + 1;
    if (!millor || n[f.Departament] > n[millor]) millor = f.Departament;
  });
  return millor;
}
function comprovaEdicioBloc_(u, grup, modul) {
  var mpg = String(modul) === CODI_REPTES ? (grupPerReptes_(grup) ? { Departament: departamentDelGrup_(grup) } : null)
    : llegirPestanya_('Mòduls per grup').files.filter(function (f) {
    return String(f.Grup) === String(grup) && String(f['Mòdul']) === String(modul) && f.Actiu !== false;
  })[0];
  if (!mpg) throw errorPublic_('El mòdul ' + modul + ' no és del grup ' + grup + '.', 'valor');
  var dep = mpg.Departament;
  if (potArea_(u, 'Blocs')) return dep;
  var coord = permis_(u, 'Coordinació', 'blocs') && grupsNivell_(u).indexOf(String(grup)) >= 0;
  if (!coord) {
    if (te_(u, 'Equip directiu') && !te_(u, 'Cap de departament'))
      throw errorPublic_('L\'administrador t\'ha bloquejat l\'edició de l\'assignació de blocs.', 'bloquejat');
    if (!te_(u, 'Cap de departament') || u.departaments.indexOf(dep) < 0)
      throw errorPublic_('Només pots assignar els mòduls del teu ' + (te_(u, 'Coordinació') ? 'nivell' : 'departament') + ' (' + grup + ' · ' + modul + ' és de ' + dep + ').', 'permis');
    if (depBloquejatPerPersona_(u, dep))
      throw errorPublic_('L\'administrador t\'ha bloquejat l\'edició de l\'assignació de mòduls.', 'bloquejat');
  }
  var d = llegirPestanya_('Departaments').files.filter(function (f) { return f.ID === dep; })[0];
  if (d && d['Edició bloquejada'] === true)
    throw errorPublic_('L\'administrador ha bloquejat l\'edició del departament ' + dep + '.', 'bloquejat');
  return dep;
}

/** «Va després de»: el bloc anterior ha d'existir, ser del mateix grup i no fer cap cercle. */
function comprovaSeguit_(valors, cap, id, b) {
  var iId = cap.indexOf('ID'), iG = cap.indexOf('Grup'), iS = cap.indexOf('Va després de'), per = {};
  for (var i = 1; i < valors.length; i++) per[String(valors[i][iId])] = valors[i];
  var ant = per[String(b['Va després de'])];
  if (!ant) throw errorPublic_('El bloc ' + b['Va després de'] + ' (el que ha d\'anar abans) no existeix.', 'valor');
  if (String(ant[iG]) !== String(b.Grup)) throw errorPublic_('El bloc que va abans ha de ser del mateix grup (' + b.Grup + ').', 'valor');
  if (id && String(b['Va després de']) === String(id)) throw errorPublic_('Un bloc no pot anar després d\'ell mateix.', 'valor');
  var x = String(b['Va després de']), vist = {};
  while (x && iS >= 0 && per[x] && !vist[x]) {
    if (id && x === String(id)) throw errorPublic_('Aquest encadenament faria un cercle (A després de B i B després de A).', 'valor');
    vist[x] = true; x = String(per[x][iS] || '');
  }
}

/** Crea una columna (abans de les de control) si encara no hi és. */
function asseguraColumna_(sh, nom, format) {
  var cap = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
  if (cap.indexOf(nom) >= 0) return;
  var abans = cap.indexOf('Darrera modificació'), j;
  if (abans >= 0) { sh.insertColumnBefore(abans + 1); j = abans; } else j = cap.length;
  sh.getRange(1, j + 1).setValue(nom).setFontWeight('bold');
  if (sh.getMaxRows() > 1) sh.getRange(2, j + 1, sh.getMaxRows() - 1, 1).setNumberFormat(format || '@').clearDataValidations();
  SpreadsheetApp.flush();
}

/**
 * Mòduls quadrimestrals amb hores diferents (p. ex. 0116 d'1 h amb 1249 de 4 h): només és quadrimestral un bloc,
 * de 2 × les hores del mòdul petit (1 h anual de cada mòdul). Quan es lliga la parella, es crea aquest bloc buit
 * (sense docents) si encara no n'hi ha cap; quan es deslliga, s'esborren els blocs quadrimestrals de la parella
 * antiga que encara estiguin buits (sense docents ni horari). Retorna true si ha canviat algun bloc.
 */
function blocsQuadrimestrals_(u, grup, modul, q, lligat, antic, registres) {
  var sh = full_('Blocs');
  var valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), canviat = false;
  function obj(i) { return filaObjecte_(cap, valors[i]); }
  function parella(b, a, c) {
    return String(b.Grup) === grup && b.Modalitat === 'Quadrimestral'
      && ((String(b['Mòdul']) === a && String(b['Mòdul 2']) === c) || (String(b['Mòdul']) === c && String(b['Mòdul 2']) === a));
  }
  // Deslligar: blocs quadrimestrals buits de la parella antiga
  if (antic && antic !== lligat) {
    for (var i = valors.length - 1; i >= 1; i--) {
      var b = obj(i);
      if (!parella(b, modul, antic) || b['Docent 1'] || b['Docent 2'] || b.Dia) continue;
      sh.deleteRow(i + 1);
      registres.push([u, 'Bloc esborrat', 'Blocs', b.ID, resumBloc_(b), '', desferFila_('Blocs', b.ID, b)]);
      canviat = true;
    }
    if (canviat) { valors = sh.getDataRange().getValues(); }
  }
  if (!q || !lligat) return canviat;
  var g = llegirPestanya_('Grups').files.filter(function (f) { return String(f.ID) === grup; })[0];
  if (!g) return canviat;
  function hores(c) { var m = materiaDe_(g.Cicle, c); return m ? Number(String(m['Hores setmana'] == null ? '' : m['Hores setmana']).replace(',', '.')) || 0 : 0; }
  // Blocs quadrimestrals que ja hi ha de la parella: el quadrimestre segueix el que s'ha triat ara
  var jQ = cap.indexOf('Quadrimestre'), hiEs = false;
  for (var k = 1; k < valors.length; k++) {
    var bk = obj(k);
    if (!parella(bk, modul, lligat)) continue;
    hiEs = true;
    var qk = String(bk['Mòdul']) === modul ? q : (q === '1r' ? '2n' : '1r');
    if (jQ >= 0 && String(valors[k][jQ] || '') !== qk) {
      sh.getRange(k + 1, jQ + 1).setValue(qk);
      registres.push([u, 'Bloc modificat', 'Blocs', bk.ID, resumBloc_(bk) + ' · ' + (valors[k][jQ] || '—'), resumBloc_(bk) + ' · ' + qk, desferCel_('Blocs', bk.ID, { 'Quadrimestre': [valors[k][jQ], qk] })]);
      canviat = true;
    }
  }
  var h1 = hores(modul), h2 = hores(lligat);
  if (hiEs || h1 === h2 || !(Math.min(h1, h2) > 0)) return canviat;          // mateixes hores: tot el mòdul és quadrimestral
  asseguraColumna_(sh, 'Quadrimestre', '@');
  asseguraLlista_('Modalitat');
  valors = sh.getDataRange().getValues(); cap = capcalera_(valors); iId = cap.indexOf('ID');
  var fila = { Grup: grup, 'Mòdul': modul, 'Mòdul 1': modul, 'Mòdul 2': lligat, Durada: 2 * Math.min(h1, h2), Modalitat: 'Quadrimestral',
    'Docent 1': '', 'Espais 1': '', 'Docent 2': '', 'Espais 2': '', Quadrimestre: q,
    'Darrera modificació': new Date(), 'Modificat per': u.real || u.email };
  var existents = {};
  for (var e = 1; e < valors.length; e++) existents[String(valors[e][iId])] = true;
  fila.ID = idAutomatic_('Blocs', fila, existents); fila.Actiu = true; fila['Versió'] = 1;
  var n = valors.length + 1;
  sh.getRange(n, 1, 1, cap.length).setValues([cap.map(function (c) { return c in fila ? fila[c] : ''; })]);
  var ja = cap.indexOf('Actiu');
  if (ja >= 0) sh.getRange(n, ja + 1).insertCheckboxes().setValue(true);
  registres.push([u, 'Bloc nou (quadrimestral)', 'Blocs', fila.ID, '', resumBloc_(fila), desferNova_('Blocs', fila.ID, 1)]);
  return true;
}

/**
 * La pestanya oculta "Llistes" és de la migració: si després s'ha afegit un valor a LLISTES (p. ex. la modalitat
 * "Quadrimestral"), hi falta i la validació del full rebutja la cel·la. Afegeix els valors que falten i torna a
 * aplicar la validació de les columnes que fan servir aquesta llista.
 */
var LLISTES_COMPROVADES_ = {};
/** Abans d'escriure: si algun valor va a una columna amb llista, comprova que la llista del full (pestanya Llistes) està al dia. */
function asseguraLlistesDe_(nom, valors) {
  columnesDe(nom).forEach(function (c) {
    if (!c.llista || !valors || valors[c.nom] === undefined || valors[c.nom] === '') return;
    var ss = llibrePer_(nom), clau = ss.getId() + '|' + c.llista;
    if (LLISTES_COMPROVADES_[clau]) return;
    LLISTES_COMPROVADES_[clau] = true;
    try { asseguraLlista_(c.llista, ss); } catch (e) { /* si no es pot, ho dirà la validació del full */ }
    try { asseguraValidacioColumna_(ss, nom, c); } catch (e) { /* idem */ }
  });
}

/** La validació de la mateixa columna (p. ex. Correus › Rol al full mestre, copiada d'un altre full) pot ser una llista
 *  antiga o apuntar a un rang que ja no hi és: si no accepta tots els valors de LLISTES, es posa la llista de valors al dia. */
function asseguraValidacioColumna_(ss, nom, c) {
  var sh = ss.getSheetByName(nom);
  if (!sh || sh.getMaxRows() < 2) return;
  var cap = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var k = cap.indexOf(c.nom);
  if (k < 0) return;
  var fi = Math.min(sh.getLastRow() + 1, sh.getMaxRows()), vals = LLISTES[c.llista] || [];
  var regla = sh.getRange(fi, k + 1).getDataValidation() || sh.getRange(2, k + 1).getDataValidation();
  if (!regla) return;
  var tipus = regla.getCriteriaType(), crit = regla.getCriteriaValues(), permesos = null;
  if (tipus === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) permesos = (crit[0] || []).map(String);
  else if (tipus === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
    try { permesos = crit[0].getValues().map(function (r) { return String(r[0]); }); } catch (e) { permesos = []; }
  }
  if (permesos && vals.every(function (v) { return permesos.indexOf(v) >= 0; })) return;
  sh.getRange(2, k + 1, sh.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(false).build());
  SpreadsheetApp.flush();
}

function asseguraLlista_(nomLlista, llibre) {
  var ss = llibre || llibre_(), ll = ss.getSheetByName('Llistes'), vals = LLISTES[nomLlista];
  if (!ll || !vals) return;
  var cap = ll.getRange(1, 1, 1, ll.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var j = cap.indexOf(nomLlista);
  if (j < 0) return;
  var n = Math.max(ll.getLastRow() - 1, vals.length);
  var actuals = ll.getRange(2, j + 1, n, 1).getValues().map(function (r) { return String(r[0]); });
  if (vals.every(function (v) { return actuals.indexOf(v) >= 0; })) return;
  ll.getRange(2, j + 1, n, 1).clearContent();
  ll.getRange(2, j + 1, vals.length, 1).setValues(vals.map(function (v) { return [v]; }));
  var regla = SpreadsheetApp.newDataValidation().requireValueInRange(ll.getRange(2, j + 1, vals.length, 1), true).setAllowInvalid(false).build();
  Object.keys(ESQUEMA).forEach(function (nom) {
    var cols = columnesDe(nom).filter(function (c) { return c.llista === nomLlista; });
    if (!cols.length) return;
    var sh = ss.getSheetByName(nom);
    if (!sh || sh.getMaxRows() < 2) return;
    var capS = capcalera_(sh.getRange(1, 1, 1, sh.getLastColumn()).getValues());
    cols.forEach(function (c) {
      var k = capS.indexOf(c.nom);
      if (k >= 0) sh.getRange(2, k + 1, sh.getMaxRows() - 1, 1).setDataValidation(regla);
    });
  });
  SpreadsheetApp.flush();
}

/** Valida un bloc i el retorna normalitzat. */
function validaBloc_(b) {
  var grup = net(b.Grup), modul = net(b['Mòdul']);
  var modulsGrup = llegirPestanya_('Mòduls per grup').files.filter(function (f) { return String(f.Grup) === grup && f.Actiu !== false; })
    .map(function (f) { return String(f['Mòdul']); });
  var reptes = modul === CODI_REPTES;
  if (reptes && !grupPerReptes_(grup)) throw errorPublic_('El grup ' + grup + ' no està marcat com a grup per reptes.', 'valor');
  if (reptes) modulsGrup.push(CODI_REPTES);
  if (modulsGrup.indexOf(modul) < 0) throw errorPublic_('El mòdul ' + modul + ' no és del grup ' + grup + '.', 'valor');
  var durada = Number(String(b.Durada == null ? '' : b.Durada).replace(',', '.'));
  if (!(durada > 0) || durada > 30) throw errorPublic_('La durada ha de ser un número d\'hores més gran que 0.', 'valor');
  var modalitat = net(b.Modalitat) || 'Sol';
  if (LLISTES['Modalitat'].indexOf(modalitat) < 0) throw errorPublic_('Modalitat no vàlida: ' + modalitat, 'valor');
  var mpgModul = null;
  var modulQ = '';
  if (modalitat === 'Quadrimestral') {
    // L'altre quadrimestre: el mòdul triat al bloc o, si no n'hi ha, el lligat del mòdul (Mòduls per grup)
    modulQ = net(b['Mòdul 2']);
    if (!modulQ) {
      mpgModul = llegirPestanya_('Mòduls per grup').files.filter(function (f) { return String(f.Grup) === grup && String(f['Mòdul']) === modul && f.Actiu !== false; })[0];
      modulQ = mpgModul ? net(mpgModul['Lligat amb']) : '';
    }
    if (!modulQ) throw errorPublic_('Tria amb quin mòdul del grup s\'alterna el bloc quadrimestral.', 'valor');
    if (modulQ === modul) throw errorPublic_('Un bloc quadrimestral s\'ha d\'alternar amb un altre mòdul.', 'valor');
    if (modulsGrup.indexOf(modulQ) < 0) throw errorPublic_('Mòdul ' + modulQ + ': no és del grup ' + grup + '.', 'valor');
  } else if (modalitat !== 'Sol' && !reptes) {
    var g = llegirPestanya_('Grups').files.filter(function (f) { return String(f.ID) === grup; })[0];
    var fm = g && materiaDe_(g.Cicle, modul);
    var hd = fm ? Number(String(fm['Hores desdoblament assignades'] == null ? '' : fm['Hores desdoblament assignades']).replace(',', '.')) || 0 : 0;
    if (!(hd > 0)) throw errorPublic_('El mòdul ' + modul + ' no té hores de desdoblament o codocència assignades: només es pot fer en modalitat Sol.', 'valor');
  }

  var docents = {};
  llegirPestanya_('Professorat').files.forEach(function (f) { if (f.Actiu !== false) docents[String(f['Acrònim'])] = true; });
  var espais = {};
  llegirPestanya_('Espais').files.forEach(function (f) { if (f.Actiu !== false) espais[String(f.ID)] = f['Assignable a classes'] !== false; });
  function docent(x, camp) {
    x = net(x);
    if (x && !docents[x]) throw errorPublic_(camp + ': el docent ' + x + ' no existeix o no està actiu.', 'valor');
    return x;
  }
  function llistaEspais(x, camp) {
    var ids = String(x == null ? '' : x).split(/[;,]/).map(net).filter(Boolean), vist = {};
    ids.forEach(function (id) {
      if (!(id in espais)) throw errorPublic_(camp + ': l\'espai ' + id + ' no existeix.', 'valor');
      if (!espais[id]) throw errorPublic_(camp + ': l\'espai ' + id + ' no està marcat com a assignable a classes.', 'valor');
    });
    return ids.filter(function (id) { if (vist[id]) return false; vist[id] = true; return true; }).join('; ');
  }
  var out = {
    Grup: grup, 'Mòdul': modul, Durada: durada, Modalitat: modalitat,
    'Docent 1': docent(b['Docent 1'], 'Docent 1'), 'Espais 1': llistaEspais(b['Espais 1'], 'Espais 1'),
    'Docent 2': '', 'Mòdul 2': '', 'Espais 2': ''
  };
  if ('Franja compartida' in b) out['Franja compartida'] = b['Franja compartida'] === true;
  if ('Desdoblament quadrimestral' in b) {
    var dq = net(b['Desdoblament quadrimestral']);
    if (dq && LLISTES['Quadrimestre'].indexOf(dq) < 0) throw errorPublic_('Quadrimestre de desdoblament no vàlid: ' + dq, 'valor');
    out['Desdoblament quadrimestral'] = modalitat === 'Desdoblament' || modalitat === 'Codocència' ? dq : '';
  }
  if ('Va després de' in b) out['Va després de'] = net(b['Va després de']);
  if ('Paquet' in b) out.Paquet = net(b.Paquet).slice(0, 40);
  // Blocs de reptes: el dia i les franges es posen des del mateix bloc (buit = a la safata)
  if (reptes && 'Dia' in b) {
    var dia = net(b.Dia), ini = net(b.Inici), fi = net(b.Final);
    if (dia && LLISTES['Dia'].indexOf(dia) < 0) throw errorPublic_('Dia no vàlid: ' + dia, 'valor');
    // Només al CEFA es tria la franja; als altres grups per reptes el bloc pot tenir dia sense hora (es posa a l'editor d'horaris)
    if (dia && (ini || fi) && (!/^\d{1,2}:\d{2}$/.test(ini) || !/^\d{1,2}:\d{2}$/.test(fi))) throw errorPublic_('Tria la franja d\'inici del bloc.', 'valor');
    out.Dia = dia; out.Inici = dia ? ini : ''; out.Final = dia ? fi : '';
  }
  if ('Número' in b) {
    var nb = b['Número'] === '' || b['Número'] == null ? '' : Number(b['Número']);
    if (nb !== '' && !(nb >= 1 && nb <= 99 && Math.round(nb) === nb)) throw errorPublic_('Número de bloc no vàlid: ' + b['Número'], 'valor');
    out['Número'] = nb;
  }
  if (modalitat !== 'Sol') {
    out['Docent 2'] = docent(b['Docent 2'], 'Docent 2');
    out['Espais 2'] = modalitat === 'Desdoblament' || modalitat === 'Quadrimestral' ? llistaEspais(b['Espais 2'], 'Espais 2') : '';
    if (modalitat !== 'Quadrimestral' && out['Docent 1'] && out['Docent 1'] === out['Docent 2']) throw errorPublic_('Els dos docents del bloc no poden ser el mateix.', 'valor');
  }
  if (modalitat === 'Desdoblament') {
    var m2 = net(b['Mòdul 2']);
    if (m2 && modulsGrup.indexOf(m2) < 0) throw errorPublic_('Mòdul 2: ' + m2 + ' no és del grup ' + grup + '.', 'valor');
    out['Mòdul 2'] = m2 || modul;
  }
  if (modalitat === 'Quadrimestral') out['Mòdul 2'] = modulQ;                         // el mòdul de l'altre quadrimestre
  if ('Quadrimestre' in b || modalitat === 'Quadrimestral') {
    var qb = modalitat === 'Quadrimestral' ? net(b.Quadrimestre) : '';
    if (qb && LLISTES['Quadrimestre'].indexOf(qb) < 0) throw errorPublic_('Quadrimestre no vàlid: ' + qb, 'valor');
    if (qb || 'Quadrimestre' in b) out.Quadrimestre = qb;                              // quin quadrimestre fa el mòdul 1 (buit = el del mòdul marcat)
  }
  return out;
}

function resumBloc_(b) {
  return [b.Grup, b['Mòdul'], (b.Durada || '') + 'h', b.Modalitat, b['Docent 1'], b['Espais 1'],
    b['Docent 2'] ? '/ ' + b['Docent 2'] : '', b['Mòdul 2'] && b['Mòdul 2'] !== b['Mòdul'] ? '(' + b['Mòdul 2'] + ')' : '', b['Espais 2']]
    .filter(function (x) { return x !== '' && x != null; }).join(' · ');
}

function configuracio_(clau, perDefecte) {
  var f = llegirPestanya_('Configuració').files.filter(function (x) { return x.ID === clau; })[0];
  return f && f.Valor !== '' && f.Valor !== undefined ? f.Valor : perDefecte;
}

function majorDe55_(naix) {
  if (!naix) return false;
  var d = naix instanceof Date ? naix : new Date(String(naix).slice(0, 10) + 'T00:00:00');
  if (isNaN(d)) return false;
  var ref = new Date(String(configuracio_('data_inici_curs', '')).slice(0, 10) + 'T00:00:00');
  if (isNaN(ref)) { var ara = new Date(); ref = new Date(ara.getMonth() >= 8 ? ara.getFullYear() : ara.getFullYear() - 1, 8, 1); }
  var e = ref.getFullYear() - d.getFullYear();
  if (ref.getMonth() < d.getMonth() || (ref.getMonth() === d.getMonth() && ref.getDate() < d.getDate())) e--;
  return e >= Number(String(configuracio_('edat_reduccio', '55')).replace(',', '.'));
}

function idAutomatic_(nom, f, existents) {
  if (PREFIX_ID[nom]) {
    var max = 0, pre = PREFIX_ID[nom];
    Object.keys(existents).forEach(function (id) {
      if (id.indexOf(pre) === 0) { var n = Number(id.slice(pre.length)); if (n > max) max = n; }
    });
    var amplada = pre === 'COR-' ? 3 : 4;
    return pre + ('0000' + (max + 1)).slice(-amplada);
  }
  if (PESTANYES_MATERIES.indexOf(nom) >= 0 && f['Cicle'] && f['Mòdul']) return f['Cicle'] + '-' + f['Mòdul'];
  if (nom === 'Mòduls per grup' && f['Grup'] && f['Mòdul']) return f['Grup'] + '-' + f['Mòdul'];
  if (nom === 'RAs' && f['Codi Generalitat'] && f['Mòdul'] && f['RA']) return f['Codi Generalitat'] + '-' + f['Mòdul'] + '-' + f['RA'];
  return '';
}

/** 'AAAA-MM-DD' → data local (sense desplaçament d'hora). */
function dataDe_(x) {
  var m = String(x).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(x);
}
/** Pestanyes que canvien amb una substitució, per refrescar-les a l'app. */
/**
 * Substitució on el substitut hereta l'acrònim del titular: l'horari no canvia, només s'apunta qui substitueix qui i quan.
 * params: { hereta: true, titular, substitutId? (ID de la fila de Professorat), nouDocent? {Nom, Cognom 1, Cognom 2, Correu biada},
 *           inici, finalPrevist?, motiu? }
 */
function substitucioHereta_(u, p) {
  var tit = net(p.titular), titF = null, prof = llegirPestanya_('Professorat').files;
  prof.forEach(function (f) { if (f.Actiu !== false && String(f['Acrònim']) === tit) titF = f; });
  if (!tit || !titF) throw errorPublic_('Tria qui està de baixa.', 'valor');
  var subId = net(p.substitutId), registres = [];
  if (p.nouDocent) {
    var nd = { 'Nom': net(p.nouDocent.Nom), 'Cognom 1': net(p.nouDocent['Cognom 1']), 'Cognom 2': net(p.nouDocent['Cognom 2']),
      'Correu biada': net(p.nouDocent['Correu biada']).toLowerCase(), 'Departament': titF.Departament, 'Jornada': titF.Jornada, 'Situació': 'I',
      'Especialitat 1': titF['Especialitat 1'] || '', 'Especialitat 2': titF['Especialitat 2'] || '', 'Especialitat 3': titF['Especialitat 3'] || '' };
    if (!nd.Nom) throw errorPublic_('Cal el nom del substitut.', 'valor');
    Object.keys(nd).forEach(function (k) { if (nd[k] === '' || nd[k] == null) delete nd[k]; });
    subId = String(ACCIONS.afegeix(u, { pestanya: 'Professorat', valors: nd }).fila.ID);
  } else {
    var sf = prof.filter(function (f) { return String(f.ID) === subId && f.Actiu !== false; })[0];
    if (!sf) throw errorPublic_('Tria el substitut.', 'valor');
    if (String(sf['Acrònim'] || '') === tit) throw errorPublic_('El substitut ha de ser una altra persona.', 'valor');
  }
  var inici = p.inici ? dataDe_(p.inici) : new Date(), finalP = p.finalPrevist ? dataDe_(p.finalPrevist) : '';
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var sh = full_('Substitucions'), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), existents = {};
    for (var i = 1; i < valors.length; i++) existents[String(valors[i][iId])] = true;
    var id = idAutomatic_('Substitucions', {}, existents);
    var fila = { 'ID': id, 'Actiu': true, 'Titular': tit, 'Substitut': subId, 'Inici': inici, 'Final previst': finalP, 'Data de retorn': '',
      'Estat': 'Activa', 'Classes': false, 'Sessions': false, 'Càrrecs': false, 'Tutoria': false, 'Motiu': net(p.motiu || ''), 'Traspassos': '',
      'Darrera modificació': new Date(), 'Modificat per': u.real || u.email, 'Versió': 1 };
    sh.getRange(sh.getLastRow() + 1, 1, 1, cap.length).setValues([cap.map(function (c) { return c in fila ? fila[c] : ''; })]);
    full_('Substitucions');
    SpreadsheetApp.flush();
    registres.push([u, 'Substitució (hereta l\'acrònim)', 'Substitucions', id, tit, subId]);
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
  return pestanyesSubstitucio_(u);
}

function pestanyesSubstitucio_(u) {
  var out = {};
  ['Substitucions', 'Professorat', 'Blocs', 'Altres sessions', 'Càrrecs'].forEach(function (n) { out[n] = dadesPestanya_(u, n, false); });
  return { pestanyes: out };
}

/**
 * Escriptura en bloc (molt més ràpida que cel·la a cel·la quan es desen centenars de canvis, p. ex. un horari del motor):
 * es van apuntant els valors nous i, en acabar, s'escriuen per columnes en trams de files seguides.
 */
function EscripturaBloc_(sh, cap, valors) {
  this.sh = sh; this.cap = cap; this.valors = valors; this.brut = {};   // columna → { fila: format }
}
EscripturaBloc_.prototype.posa = function (r, j, v, format) {
  this.valors[r][j] = v;
  (this.brut[j] = this.brut[j] || {})[r] = format || '';
};
EscripturaBloc_.prototype.control = function (r, u, versio) {
  var self = this;
  [['Darrera modificació', new Date()], ['Modificat per', u.real || u.email], ['Versió', versio]].forEach(function (x) {
    var j = self.cap.indexOf(x[0]); if (j >= 0) self.posa(r, j, x[1]);
  });
};
EscripturaBloc_.prototype.escriu = function () {
  var self = this;
  Object.keys(this.brut).forEach(function (jj) {
    var j = Number(jj), files = Object.keys(self.brut[j]).map(Number).sort(function (a, b) { return a - b; }), trams = [];
    files.forEach(function (r) { var t = trams[trams.length - 1]; if (t && t.fi === r - 1 && self.brut[j][t.ini] === self.brut[j][r]) t.fi = r; else trams.push({ ini: r, fi: r }); });
    trams.forEach(function (t) {
      var rg = self.sh.getRange(t.ini + 1, j + 1, t.fi - t.ini + 1, 1), f = self.brut[j][t.ini];
      if (f) rg.setNumberFormat(f);
      rg.setValues(self.valors.slice(t.ini, t.fi + 1).map(function (row) { return [row[j]]; }));
    });
  });
};

/** El canvi demanat ja és al full (mateixos valors): s'havia desat en un intent anterior. */
function jaAplicat_(actual, c) {
  var claus = Object.keys(c).filter(function (k) { return ['id', 'versio', '_jaFet'].indexOf(k) < 0; });
  if (!claus.length) return false;
  return claus.every(function (k) {
    if (k === 'esborra') return c.esborra === true ? actual.Actiu === false : true;
    var a = actual[k], v = c[k];
    if (k === 'Fix') return valorFix_(a) === valorFix_(v);
    if (k === 'Franja compartida') return (a === true) === (v === true);
    if (k === 'Actiu') return (a !== false) === !(v === false || String(v).toLowerCase() === 'false');
    if (k === 'Durada') return Number(String(a).replace(',', '.')) === Number(String(v).replace(',', '.'));
    return iguals_(a, String(v == null ? '' : v));
  });
}

function marcaControl_(sh, cap, n, u, versio) {
  [['Darrera modificació', new Date()], ['Modificat per', u.real || u.email], ['Versió', versio]].forEach(function (x) {
    var j = cap.indexOf(x[0]);
    if (j >= 0) sh.getRange(n, j + 1).setValue(x[1]);
  });
}

/** Candau (columna «Fix»): false · true (vermell) · 'ADMIN' (blau marí: només l'administrador el pot treure). */
function valorFix_(v) { var t = String(v == null ? '' : v).trim().toUpperCase(); return t === 'ADMIN' ? 'ADMIN' : (v === true || t === 'TRUE'); }
function esAdministrador_(u) { return (u.rols || []).indexOf('Administrador') >= 0; }
/** Un no administrador no pot tocar res que porti el candau blau marí, ni posar-lo. */
function comprovaFixAdmin_(u, actual, c, nom) {
  if (esAdministrador_(u)) return;
  if (valorFix_(actual.Fix) === 'ADMIN') throw errorPublic_(nom + ' està fixat per l\'administrador (candau blau marí): només l\'administrador el pot canviar.', 'permis');
  if ('Fix' in c && valorFix_(c.Fix) === 'ADMIN') throw errorPublic_('Només l\'administrador pot posar el candau blau marí.', 'permis');
}

function iguals_(a, b) {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Date || b instanceof Date) return false;
  return String(a) === String(b);
}
function mostra_(x) {
  if (x instanceof Date) return Utilities.formatDate(x, Session.getScriptTimeZone(), 'dd/MM/yyyy');
  return x === null || x === undefined ? '' : String(x);
}

function llegirFilaPerId_(nom, id) {
  return llegirPestanya_(nom).files.filter(function (f) { return String(f.ID) === String(id); })[0] || null;
}

/** Descripció de les columnes (tipus, referències i llistes) perquè la web pugui fer desplegables i validar. */
/** Llistes que només suggereixen valors: s'hi pot escriure qualsevol altra cosa. */
var LLISTES_OBERTES = ['Torn', 'Nivell de català'];

function esquemaPublic_(noms) {
  var o = {};
  noms.forEach(function (nom) {
    if (!ESQUEMA[nom]) return;
    o[nom] = columnesDe(nom).map(function (c) {
      return { nom: c.nom, tipus: c.tipus, ref: c.ref || null, refCol: c.refCol || null, refAlt: c.refAlt || null, llista: c.llista || null, obert: LLISTES_OBERTES.indexOf(c.llista) >= 0, min: c.min, sensible: !!c.sensible };
    });
  });
  return o;
}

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
    if (!dinsPeriode_(f)) return;                     // càrrec amb dates i avui fora del període
    if (u.rols.indexOf(f.Rol) < 0) u.rols.push(f.Rol);
    if (f.Rol === 'Cap de departament' && f.Departament && u.departaments.indexOf(f.Departament) < 0) u.departaments.push(f.Departament);
    permisosDeCorreu_(u, f);
    // Permisos d'edició que l'administrador pot restringir per persona
    if (f.Rol === 'Equip directiu') {
      var arees = String(f['Permisos d\'edició'] == null ? '' : f['Permisos d\'edició']).split(/[;,]/).map(net).filter(Boolean);
      u.ed = { bloquejat: f['Edició bloquejada'] === true, arees: arees.length ? arees : null };
    }
    if ((f.Rol === 'Cap de departament' || f.Rol === 'Coordinació') && f['Edició bloquejada'] !== true
      && String(f['Permisos d\'edició'] || '').split(/[;,]/).map(net).indexOf('Horaris') >= 0) u.horarisExtra = true;
    if (f.Rol === 'Cap de departament' && f['Edició bloquejada'] === true && f.Departament) {
      u.depsBloquejats = u.depsBloquejats || [];
      if (u.depsBloquejats.indexOf(f.Departament) < 0) u.depsBloquejats.push(f.Departament);
    }
  });
  // Administrador de sucre: veu l'app com l'administrador (sense dades personals) però no pot desar res
  if (u.rols.indexOf('Administrador de sucre') >= 0) {
    u.sucre = true;
    u.rols = u.rols.filter(function (r) { return r !== 'Administrador de sucre' && r !== 'Equip directiu'; });
    if (u.rols.indexOf('Administrador') < 0) u.rols.unshift('Administrador');
  }
  var altres = u.rols.filter(function (r) { return ['Administrador', 'Equip directiu'].indexOf(r) < 0; });
  if (u.rols.length > 1 && !(u.rols.length === 2 && altres.length === 0))
    u.avisos.push('Aquest correu té més d\'un rol a Correus (' + u.rols.join(', ') + '): només es permet Administrador + Equip directiu.');
  var visible = null;
  llegirPestanya_('Professorat').files.forEach(function (f) {
    if (f.Actiu === false || String(f['Correu biada']).toLowerCase() !== email) return;
    if (u.rols.indexOf('Professorat') < 0) u.rols.push('Professorat');
    if (u.acronims.indexOf(f['Acrònim']) < 0) u.acronims.push(f['Acrònim']);
    permisosDeDocent_(u, f);
  });
  // Substitut sense acrònim propi: mentre la substitució és activa, fa servir l'acrònim del titular
  var idsMeus = llegirPestanya_('Professorat').files.filter(function (f) {
    return f.Actiu !== false && !f['Acrònim'] && String(f['Correu biada']).toLowerCase() === email;
  }).map(function (f) { return String(f.ID); });
  if (idsMeus.length && llibrePer_('Substitucions').getSheetByName('Substitucions'))
    llegirPestanya_('Substitucions').files.forEach(function (s) {
      if (s.Actiu === false || s.Estat === 'Tancada' || idsMeus.indexOf(String(s.Substitut)) < 0) return;
      if (s.Titular && u.acronims.indexOf(String(s.Titular)) < 0) u.acronims.push(String(s.Titular));
    });
  u.acronims = u.acronims.filter(Boolean);
  u.horariOcult = veuDocent_(u).horari === false;
  return u;
}

function te_(u, rol) { return u.rols.indexOf(rol) >= 0; }
/** L'administrador, l'equip directiu i els caps de departament veuen sempre els horaris; la resta, segons Permisos. */
function veuTotsHoraris_(u) {
  return te_(u, 'Administrador') || te_(u, 'Equip directiu') || te_(u, 'Cap de departament')
    || permis_(u, 'Coordinació', 'horaris') || permis_(u, 'Coordinació', 'blocs');
}
function nomesProfessorat_(u) { return u.rols.length === 1 && u.rols[0] === 'Professorat'; }

function perfilPublic_(u) {
  return { email: u.email, nom: u.nom, rols: u.rols, departaments: u.departaments, acronims: u.acronims, avisos: u.avisos,
    real: u.real || null, horariOcult: !veuTotsHoraris_(u) && u.horariOcult === true, sucre: u.sucre === true };
}

/* ---------------- Permisos de lectura ---------------- */

function pestanyesVisibles_(u) {
  var totes = Object.keys(ESQUEMA);
  if (senseVisualitzacio_(u)) return ['Configuració', 'Franges horàries'];     // pot entrar, però no veu res
  if (te_(u, 'Administrador')) return totes;
  if (te_(u, 'Equip directiu')) return totes.filter(function (n) { return n !== 'Registre'; });
  if (te_(u, 'Coordinació') || te_(u, 'Cap de departament'))
    return totes.filter(function (n) { return ['Registre', 'Correus', 'Dotacions', 'Ocupació espais'].indexOf(n) < 0; });
  // Professorat: només el que cal per als horaris (el seu, el dels companys, grups i aules) i les seves hores
  return ['Configuració', 'Departaments', 'Cicles', 'Grups', 'Mòduls', 'Matèries ESO', 'Matèries Batxillerat',
    'Franges horàries', 'Mòduls per grup', 'Espais', 'Professorat', 'Blocs', 'Càrrecs', 'Reunions', 'Altres sessions', 'Disponibilitat'];
}

function potVeureColumna_(u, nomPestanya, col) {
  var def = columnesDe(nomPestanya).filter(function (c) { return c.nom === col; })[0];
  if (def && def.sensible) return !u.sucre && te_(u, 'Equip directiu');          // DNI, mòbil i naixement: només l'equip directiu
  return true;
}

/* ---------------- Lectura del full ---------------- */

/** Llegeix una pestanya pel nom de les capçaleres. Retorna { columnes, files:[{capçalera: valor}] }. */
function llegirPestanya_(nom) {
  var ss = llibrePer_(nom), k = ss.getId() + '|' + nom;
  if (MEMO_[k] && !BRUTS_[k]) return copiaPestanya_(MEMO_[k]);
  var cacheable = !BRUTS_[k] && PESTANYES_CACHE.indexOf(nom) >= 0, versio = null, r = null;
  if (cacheable) { versio = versioCache_(k); r = llegeixCache_(k, versio); }
  if (!r) {
    r = llegirPestanyaDelFull_(ss, nom);
    if (cacheable) desaCache_(k, versio, r);
  }
  if (!BRUTS_[k]) MEMO_[k] = r;
  return copiaPestanya_(r);
}
function llegirPestanyaDelFull_(ss, nom) {
  var sh = ss.getSheetByName(nom);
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
      else if (tipus[c] === 'bool' && typeof x === 'string') {          // caselles desades com a text ("TRUE", "false"…)
        var b = x.trim().toLowerCase();
        if (b === 'true' || b === 'vertader' || b === 'cert') x = true;
        else if (b === 'false' || b === 'fals') x = false;
      }
      o[c] = x;
    });
    files.push(o);
  }
  return { columnes: cap.filter(function (c) { return c; }), files: files };
}

/* ---------------- Registre ---------------- */

/* ---------------- Versions de l'horari (editor) ----------------
 * Pestanya «Versions horari» del full del curs: una fila per desat (o més, si el desat és molt gran), només amb els
 * increments: per a cada bloc o sessió que ha canviat, el departament i els valors d'abans i de després.
 * Canvis (JSON): [[tipus 'B'|'S', departament, id, {abans}, {després}], …]. No conté cap dada personal.
 */
var PESTANYA_VERSIONS = 'Versions horari';
function valorVersio_(k, v) {
  if (k === 'Fix') return valorFix_(v);
  if (k === 'Franja compartida' || k === 'Actiu') return v === true || String(v).toLowerCase() === 'true';
  if (v instanceof Date) return (k === 'Inici' || k === 'Final') ? Utilities.formatDate(v, Session.getScriptTimeZone(), 'H:mm') : mostra_(v);
  return v === null || v === undefined ? '' : String(v);
}
function fullVersions_() {
  var ss = llibre_(), sh = ss.getSheetByName(PESTANYA_VERSIONS);
  if (!sh) {
    sh = ss.insertSheet(PESTANYA_VERSIONS);
    sh.getRange(1, 1, 1, 6).setValues([['Versió', 'Data', 'Usuari', 'Nom', 'Departaments', 'Canvis']]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:F').setNumberFormat('@');
  }
  return sh;
}
function guardaVersio_(u, p, items) {
  if (!items.length || (u && u.sucre)) return;
  try {
    var depDe = {}, depDocent = {};
    llegirPestanya_('Mòduls per grup').files.forEach(function (f) { depDe[f.Grup + '|' + f['Mòdul']] = String(f.Departament || ''); });
    llegirPestanya_('Professorat').files.forEach(function (f) { if (f['Acrònim']) depDocent[String(f['Acrònim'])] = String(f.Departament || ''); });
    var canvis = items.map(function (it) {
      var f = it.fila, dep = it.t === 'B' ? (depDe[f.Grup + '|' + f['Mòdul']] || (typeof departamentDelGrup_ === 'function' ? departamentDelGrup_(f.Grup) : '') || '')
        : (f.Docent ? depDocent[String(f.Docent)] || '' : (typeof departamentDelGrup_ === 'function' ? departamentDelGrup_(f.Grup) : '') || '');
      var ab = {}, de = {};
      Object.keys(it.dif).forEach(function (k) { ab[k] = valorVersio_(k, it.dif[k][0]); de[k] = valorVersio_(k, it.dif[k][1]); });
      return [it.t, String(dep || ''), it.id, ab, de];
    });
    var id = net(p.versioId) || ('V' + new Date().getTime().toString(36)), nom = net(p.nomVersio).slice(0, 80);
    var deps = canvis.map(function (c) { return c[1]; }).filter(function (d, i, v) { return d && v.indexOf(d) === i; }).join(', ');
    var data = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    var files = [], tros = [];
    canvis.forEach(function (c) { tros.push(c); if (JSON.stringify(tros).length > 40000) { files.push(tros.slice(0, -1)); tros = [c]; } });
    if (tros.length) files.push(tros);
    var sh = fullVersions_();
    sh.getRange(sh.getLastRow() + 1, 1, files.length, 6).setNumberFormat('@')
      .setValues(files.map(function (t) { return [id, data, u.real || u.email || '', nom, deps, JSON.stringify(t)]; }));
  } catch (e) { console.error('No s\'ha pogut desar la versió: ' + e); }
}
/** Totes les versions en ordre de desat: [{ id, data, usuari, nom, items }] (les files d'un mateix desat s'ajunten). */
function filesVersions_() {
  var sh = llibre_().getSheetByName(PESTANYA_VERSIONS);
  if (!sh || sh.getLastRow() < 2) return [];
  var out = [], idx = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().forEach(function (r) {
    var id = String(r[0] || ''); if (!id) return;
    var items = []; try { items = JSON.parse(r[5] || '[]'); } catch (e) { items = []; }
    if (idx[id] === undefined) { idx[id] = out.length; out.push({ id: id, data: String(r[1] || ''), usuari: String(r[2] || ''), nom: String(r[3] || ''), items: [] }); }
    out[idx[id]].items = out[idx[id]].items.concat(items);
  });
  return out;
}

/** Comprovacions comunes del motor: permís, grups (els caps, només els seus; màxim 12, direcció 150; les optatives d'ESO/BAT no compten), configuració i límit diari. */
function comprovaMotor_(u, grupsP) {
  if (u.sucre) throw errorPublic_('L\'administrador de sucre no pot fer servir el motor.', 'permis');
  if (!potHoraris_(u)) throw errorPublic_('No tens permís per editar horaris.', 'permis');
  var direccio = te_(u, 'Administrador') || te_(u, 'Equip directiu'), admin = te_(u, 'Administrador');
  var grups = (grupsP || []).map(net).filter(Boolean);
  if (!grups.length) throw errorPublic_('Tria almenys un grup.', 'valor');
  // Els grups d'optativa d'ESO/BAT (3ESOBIA, 4ESO-MAT…) no compten: van amb el seu curs
  var nG = grups.filter(function (g) { g = String(g); return !(/^\d(ESO|BAT)/i.test(g) && !/^\dESO-[A-Z]$/i.test(g) && !/^\dBAT-[A-Z]{2}$/i.test(g)); }).length;
  // Molts grups alhora (tota l'FP, l'ESO i el Batxillerat, tot el centre): només l'administrador
  if (nG > (admin ? 150 : 12)) throw errorPublic_(admin ? 'Com a màxim 150 grups alhora.' : 'Com a màxim 12 grups alhora (calcular molts grups alhora és cosa de l\'administrador).', 'valor');
  var lim = limitHoraris_(u);
  if (lim) grups.forEach(function (g) { lim.grup(g); });
  var props = PropertiesService.getScriptProperties();
  var url = net(props.getProperty('MOTOR_URL')), clau = net(props.getProperty('MOTOR_CLAU'));
  if (!url || !clau) throw errorPublic_('El motor encara no està configurat (falten MOTOR_URL i MOTOR_CLAU a les propietats de l\'script).', 'config');
  var avui = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd');
  var clauUs = 'motor|' + avui + '|' + String(u.real || u.email).toLowerCase(), usos = Number(props.getProperty(clauUs) || 0);
  var total = usMotor_(u.real || u.email), limitDia = total.limitDia != null && total.limitDia !== '' ? Number(total.limitDia) : 20;
  if (!direccio && usos >= limitDia) throw errorPublic_(limitDia ? 'Avui ja has fet servir el motor ' + limitDia + ' vegades. Torna-hi demà.' : 'L\'administrador t\'ha desactivat el motor. Parla-hi si el necessites.', 'limit');
  props.getKeys().forEach(function (k) { if (/^motor\|/.test(k) && k.split('|')[1] !== avui) props.deleteProperty(k); });
  props.setProperty(clauUs, String(usos + 1));
  total.n = (Number(total.n) || 0) + 1; total.darrer = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
  desaUsMotor_(u.real || u.email, total);
  return { grups: grups, url: url, clau: clau, usos: usos + 1, limit: direccio ? null : limitDia, admin: admin };
}

/* ---------- Comptador d'ús del motor per persona (propietats de l'script: «motorUs|correu» → JSON) ----------
 * n: vegades que l'ha fet córrer · segons: temps de càlcul acumulat (el motor té 4 vCPU: CPU = segons × 4)
 * limitDia: usos al dia (buit = 20; 0 = desactivat) · darrer: data de l'últim ús */
var MOTOR_VCPU = 4;
function usMotor_(correu) {
  var v = PropertiesService.getScriptProperties().getProperty('motorUs|' + String(correu).toLowerCase());
  try { return v ? JSON.parse(v) : {}; } catch (e) { return {}; }
}
function desaUsMotor_(correu, o) {
  PropertiesService.getScriptProperties().setProperty('motorUs|' + String(correu).toLowerCase(), JSON.stringify(o));
}
function llistaUsMotor_() {
  var props = PropertiesService.getScriptProperties().getProperties(), per = {};
  Object.keys(props).forEach(function (k) {
    if (!/^motorUs\|/.test(k)) return;
    try { per[k.slice(8)] = JSON.parse(props[k]); } catch (e) { /* res */ }
  });
  // Tots els caps de departament i l'equip directiu, encara que no l'hagin fet servir mai
  var gent = {};
  llegirPestanya_('Correus').files.forEach(function (f) {
    var c = String(f.Correu || '').toLowerCase(); if (!c || f.Actiu === false) return;
    if (['Cap de departament', 'Equip directiu', 'Administrador'].indexOf(String(f.Rol)) < 0) return;
    var g = gent[c] = gent[c] || { correu: c, rols: [], departaments: [] };
    if (g.rols.indexOf(String(f.Rol)) < 0) g.rols.push(String(f.Rol));
    if (f.Departament && g.departaments.indexOf(String(f.Departament)) < 0) g.departaments.push(String(f.Departament));
  });
  Object.keys(per).forEach(function (c) { if (!gent[c]) gent[c] = { correu: c, rols: [], departaments: [] }; });
  return Object.keys(gent).sort().map(function (c) {
    var u = per[c] || {}, g = gent[c];
    return { correu: c, rols: g.rols, departaments: g.departaments, n: Number(u.n) || 0, segons: Math.round(Number(u.segons) || 0),
      cpu: Math.round((Number(u.segons) || 0) * MOTOR_VCPU), limitDia: u.limitDia == null ? '' : u.limitDia, darrer: u.darrer || '' };
  });
}

function registrar_(u, accio, pestanya, idFila, abans, despres, desfer) {
  if (u && u.sucre) return;                       // l'administrador de sucre no deixa cap rastre al full
  if (EN_PETICIO_) {                              // dins d'una petició: s'escriuen totes juntes en acabar (tancaPeticio_)
    REGISTRE_PENDENT_.push([new Date(), u.real || u.email || '', u.real ? (u.suplantat || u.email) : '', (u.rols || []).join(', '), accio, pestanya || '', idFila || '',
      abans == null ? '' : String(abans), despres == null ? '' : String(despres), desfer || '']);
    return;
  }
  try {
    var lock = LockService.getDocumentLock();
    lock.waitLock(10000);
    try {
      var sh = null;
      try { sh = llibre_().getSheetByName('Registre'); } catch (e) { sh = null; }
      if (!sh) sh = mestre_().getSheetByName('Registre');
      if (!sh) return;
      var fila = [new Date(), u.real || u.email || '', u.real ? (u.suplantat || u.email) : '', (u.rols || []).join(', '), accio, pestanya || '', idFila || '',
        abans == null ? '' : String(abans), despres == null ? '' : String(despres)];
      if (desfer) { columnesDesfer_(sh); fila.push(desfer); }
      sh.appendRow(fila);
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

/**
 * Executa aquesta funció des de l'editor d'Apps Script (botó Executar) quan Google demani permisos nous.
 * Obliga a demanar TOTS els permisos que necessita l'app i comprova que funcionen.
 * A la pantalla de Google, marca "Seleccionar todo" abans d'acceptar.
 */
function autoritzaExportacio() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  autoritzar();
  Logger.log('Tots els permisos concedits (inici de sessió, lectura i escriptura del full i exportacions).');
}


/** Pestanyes que no es carreguen en obrir l'app: no les fa servir cap càlcul i només es consulten a "Dades del full". */
var PESTANYES_A_DEMANDA = ['RAs'];

/**
 * Dades d'una pestanya tal com les veu l'usuari (columnes visibles i files filtrades).
 * Format compacte: { columnes, valors: [[...], ...], parcial } (els noms de columna només una vegada).
 * En la càrrega inicial (lleuger = true) no s'envien "Darrera modificació" ni "Modificat per": només calen
 * a "Dades del full", que demana la pestanya sencera (acció "pestanya") quan s'obre.
 */
var COLS_CONTROL_LLEUGER = ['Darrera modificació', 'Modificat per'];
function dadesPestanya_(u, nom, lleuger) {
  var t = llegirPestanya_(nom);
  var cols = t.columnes.filter(function (c) { return potVeureColumna_(u, nom, c) && !(lleuger && COLS_CONTROL_LLEUGER.indexOf(c) >= 0); });
  var files = filtraPerEstat_(u, nom, filtraPerProfessorat_(u, nom, t.files));
  return {
    columnes: cols,
    valors: files.map(function (f) { return cols.map(function (c) { var v = f[c]; return v === undefined ? '' : v; }); }),
    parcial: !!lleuger && t.columnes.some(function (c) { return COLS_CONTROL_LLEUGER.indexOf(c) >= 0; })
  };
}

/* ---------------- Desfer des del Registre ---------------- */
/*
 * Cada canvi de dades desa a la columna "Desfer" del Registre com es pot tornar enrere (JSON):
 *   { p: pestanya, id, c: { columna: [abans, després] } }   cel·les modificades
 *   { p, id, nova: 1, v: versió }                             fila nova (desfer = esborrar-la)
 *   { p, id, fila: {…} }                                      fila esborrada (desfer = tornar-la a posar)
 * Les dates es guarden com { $d: mil·lisegons }. Els canvis antics sense aquesta columna es poden desfer
 * si són modificacions simples de cel·les, files noves o files esborrades.
 */
var COLUMNES_CONTROL_DESFER = ['Darrera modificació', 'Modificat per', 'Versió'];
var PESTANYES_NO_DESFEIBLES = ['Correus', 'Registre', 'Cursos', 'Configuració'];

function codiDesfer_(v) { return v instanceof Date ? { $d: v.getTime() } : v; }
function decodiDesfer_(v) { return v && typeof v === 'object' && '$d' in v ? new Date(v.$d) : v; }
function desferCel_(nom, id, dif) {
  var c = {}, n = 0;
  Object.keys(dif || {}).forEach(function (k) { c[k] = [codiDesfer_(dif[k][0]), codiDesfer_(dif[k][1])]; n++; });
  return n ? JSON.stringify({ p: nom, id: String(id), c: c }) : '';
}
function desferNova_(nom, id, versio) { return JSON.stringify({ p: nom, id: String(id), nova: 1, v: versio || 1 }); }
function desferFila_(nom, id, fila) {
  var f = {};
  Object.keys(fila).forEach(function (k) { f[k] = codiDesfer_(fila[k]); });
  return JSON.stringify({ p: nom, id: String(id), fila: f });
}

function columnesDesfer_(sh) {
  var cap = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 11)).getValues()[0].map(function (c) { return String(c).trim(); });
  if (cap.indexOf('Desfer') >= 0 && cap.indexOf('Desfet') >= 0) return;
  if (sh.getMaxColumns() < 11) sh.insertColumnsAfter(sh.getMaxColumns(), 11 - sh.getMaxColumns());
  sh.getRange(1, 10, 1, 2).setValues([['Desfer', 'Desfet']]).setFontWeight('bold');
}

/** Interpreta una fila del registre (objecte amb les columnes) i en treu l'operació per desfer-la, o null. */
function operacioDesfer_(o) {
  var pest = String(o['Pestanya'] || ''), id = String(o['ID de fila'] || ''), accio = String(o['Acció'] || '');
  if (!pest || PESTANYES_NO_DESFEIBLES.indexOf(pest) >= 0) return null;
  if (o['Desfer']) {
    try {
      var op = JSON.parse(o['Desfer']);
      if (op.c) Object.keys(op.c).forEach(function (k) { op.c[k] = [decodiDesfer_(op.c[k][0]), decodiDesfer_(op.c[k][1])]; });
      if (op.fila) Object.keys(op.fila).forEach(function (k) { op.fila[k] = decodiDesfer_(op.fila[k]); });
      return op;
    } catch (e) { return null; }
  }
  if (!id) return null;
  var m = accio.match(/^Modificació: (.+)$/), mc = /^Modificació en cascada: Docent/.test(accio);
  if (m || mc) {
    var c = {}; c[mc ? 'Docent' : m[1]] = [String(o['Valor anterior'] == null ? '' : o['Valor anterior']), String(o['Valor nou'] == null ? '' : o['Valor nou'])];
    return { p: pest, id: id, c: c, text: true };
  }
  if (accio === 'Fila nova') return { p: pest, id: id, nova: 1, v: 1 };
  if (accio === 'Fila esborrada') {
    try { return { p: pest, id: id, fila: JSON.parse(o['Valor anterior']), parcial: true }; } catch (e) { return null; }
  }
  return null;
}
function esDesfeible_(o) { return !!operacioDesfer_(o); }

/** Converteix un valor tal com es mostrava al registre (text) al tipus de la columna. */
function deTextDesfer_(nom, col, s) {
  var def = columnesDe(nom).filter(function (c) { return c.nom === col; })[0], t = def ? def.tipus : 'text';
  if (col === 'Fix' && String(s).toUpperCase() === 'ADMIN') return 'ADMIN';
  if (t === 'bool') return s === 'true';
  if (t === 'num' || t === 'pct') { if (s === '') return ''; var n = Number(String(s).replace(',', '.')); return isNaN(n) ? s : n; }
  if (t === 'data') { var m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : s; }
  return s;
}

function escriuCelDesfer_(sh, r, j, v) {
  var rg = sh.getRange(r, j + 1);
  if (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v)) rg.setNumberFormat('@');
  rg.setValue(v);
}

/** Aplica una operació de desfer. Retorna l'entrada de registre del desfer, o llença un error amb el motiu. */
function aplicaDesfer_(u, op, accio) {
  var sh = full_(op.p), valors = sh.getDataRange().getValues(), cap = capcalera_(valors), iId = cap.indexOf('ID'), r = -1;
  if (iId < 0) throw errorPublic_('La pestanya ' + op.p + ' no té columna ID.', 'desfer');
  for (var i = 1; i < valors.length; i++) if (String(valors[i][iId]) === String(op.id)) { r = i; break; }
  var sens = sensiblesFora_(op.p);

  if (op.fila) {                                   // tornar a posar una fila esborrada
    if (r >= 0) throw errorPublic_('Ja hi torna a haver una fila amb el codi ' + op.id + '.', 'desfer');
    var f = op.fila, n = valors.length + 1;
    sh.getRange(n, 1, 1, cap.length).setValues([cap.map(function (c) { return c in f && f[c] !== null && f[c] !== undefined ? f[c] : ''; })]);
    columnesDe(op.p).forEach(function (c) {
      var j = cap.indexOf(c.nom);
      if (c.tipus === 'bool' && j >= 0) sh.getRange(n, j + 1).insertCheckboxes().setValue(f[c.nom] === true || f[c.nom] === 'true');
    });
    marcaControl_(sh, cap, n, u, (Number(f['Versió']) || 0) + 1);
    var fn = filaObjecte_(cap, sh.getRange(n, 1, 1, cap.length).getValues()[0]);
    return [u, 'Desfet: ' + accio, op.p, op.id, '', JSON.stringify(fn, sens), desferNova_(op.p, op.id, (Number(f['Versió']) || 0) + 1)];
  }
  if (r < 0) throw errorPublic_('La fila ' + op.id + ' ja no existeix a ' + op.p + '.', 'desfer');
  var actual = filaObjecte_(cap, valors[r]);
  if (filaProtegida_(op.p, actual)) throw errorPublic_('Aquesta fila només es pot canviar directament al full.', 'protegida');

  if (op.nova) {                                   // esborrar una fila que s'havia afegit
    if (op.v && cap.indexOf('Versió') >= 0 && (Number(actual['Versió']) || 0) !== Number(op.v))
      throw errorPublic_('La fila ' + op.id + ' s\'ha tornat a modificar després; esborrar-la perdria aquells canvis.', 'desfer');
    if (op.p === 'Càrrecs') {
      var jMare = cap.indexOf('Plaça mare');
      for (var k = 1; jMare >= 0 && k < valors.length; k++)
        if (String(valors[k][jMare]) === String(op.id)) throw errorPublic_('Hi ha places que depenen de ' + op.id + '.', 'desfer');
    }
    sh.deleteRow(r + 1);
    return [u, 'Desfet: ' + accio, op.p, op.id, JSON.stringify(actual, sens), '', desferFila_(op.p, op.id, actual)];
  }

  // cel·les modificades: només si encara valen el que es va desar
  var cols = Object.keys(op.c || {}), nous = {}, abansTxt = [], despresTxt = [], invers = {};
  if (!cols.length) throw errorPublic_('No hi ha res a desfer.', 'desfer');
  cols.forEach(function (col) {
    var j = cap.indexOf(col);
    if (j < 0) throw errorPublic_('A ' + op.p + ' ja no hi ha la columna ' + col + '.', 'desfer');
    var ara = valors[r][j], esperat = op.c[col][1];
    var ok = op.text ? mostra_(ara) === String(esperat) : (iguals_(ara, esperat) || mostra_(ara) === mostra_(esperat));
    if (!ok) throw errorPublic_(col + ': ara val «' + mostra_(ara) + '» i no «' + mostra_(esperat) + '». Algú ho ha tornat a canviar.', 'desfer');
    nous[col] = op.text ? deTextDesfer_(op.p, col, op.c[col][0]) : op.c[col][0];
  });
  if (rolProtegit_(op.p, nous)) throw errorPublic_('Aquest rol només es pot posar directament al full.', 'protegida');
  cols.forEach(function (col) {
    var j = cap.indexOf(col);
    escriuCelDesfer_(sh, r + 1, j, nous[col]);
    abansTxt.push(cols.length > 1 ? col + ': ' + mostra_(valors[r][j]) : mostra_(valors[r][j]));
    despresTxt.push(cols.length > 1 ? col + ': ' + mostra_(nous[col]) : mostra_(nous[col]));
    invers[col] = [valors[r][j], nous[col]];
  });
  if (op.p === 'Professorat' && cols.indexOf('Naixement') >= 0) {
    var jm = cap.indexOf('Major de 55 a 1/9');
    if (jm >= 0) sh.getRange(r + 1, jm + 1).setValue(majorDe55_(nous['Naixement']));
  }
  if (cap.indexOf('Versió') >= 0) marcaControl_(sh, cap, r + 1, u, (Number(actual['Versió']) || 0) + 1);
  return [u, 'Desfet: ' + accio, op.p, op.id, abansTxt.join(' · '), despresTxt.join(' · '), desferCel_(op.p, op.id, invers)];
}

function desfes_(u, p) {
  if (!te_(u, 'Administrador')) throw errorPublic_('Només l\'administrador pot desfer canvis.', 'permis');
  var nums = (p.files || []).map(Number).filter(function (n) { return n >= 2; });
  nums = nums.filter(function (n, i) { return nums.indexOf(n) === i; }).sort(function (a, b) { return b - a; });   // del més nou al més antic
  if (!nums.length) throw errorPublic_('No has marcat cap canvi.', 'valor');
  var registres = [], resultats = [], marca = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') + ' · ' + (u.real || u.email);
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    var reg = full_('Registre');
    columnesDesfer_(reg);
    var ncol = reg.getLastColumn(), cap = capcalera_(reg.getRange(1, 1, 1, ncol).getValues()), jF = cap.indexOf('Desfet');
    nums.forEach(function (n) {
      var o = filaObjecte_(cap, reg.getRange(n, 1, 1, ncol).getValues()[0]);
      var res = { fila: n, accio: String(o['Acció'] || ''), pestanya: String(o['Pestanya'] || ''), id: String(o['ID de fila'] || '') };
      try {
        if (o['Desfet']) throw errorPublic_('Ja s\'havia desfet (' + o['Desfet'] + ').', 'desfer');
        var op = operacioDesfer_(o);
        if (!op) throw errorPublic_('Aquesta acció no es pot desfer des de l\'aplicació.', 'desfer');
        registres.push(aplicaDesfer_(u, op, res.accio));
        reg.getRange(n, jF + 1).setValue(marca);
        res.ok = true;
        if (op.parcial) res.avis = 'Fila restaurada sense les dades personals (no es guardaven al registre).';
      } catch (e) {
        res.ok = false; res.motiu = e && e.publica ? e.message : String(e && e.message || e);
      }
      resultats.push(res);
    });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
    registres.forEach(function (x) { registrar_.apply(null, x); });
  }
  return { resultats: resultats, fets: resultats.filter(function (x) { return x.ok; }).length };
}


/* ---------------- Memòria de les pestanyes ----------------
 * Llegir una pestanya de Google Sheets és el que fa lent cada petició. Per això:
 *  · dins d'una mateixa petició, cada pestanya es llegeix un sol cop (MEMO_);
 *  · entre peticions, les pestanyes es guarden uns minuts a la memòria del servidor (CacheService),
 *    amb un número de versió per pestanya. Quan l'app hi escriu (full_ la marca com a «bruta»),
 *    en acabar la petició se'n canvia la versió i la còpia guardada deixa de valer.
 *  · Els canvis fets a mà directament al full es veuen com a molt al cap de CACHE_SEGONS.
 */
var MEMO_ = {}, BRUTS_ = {};
var CACHE_SEGONS = 120;
var PESTANYES_CACHE = ['Correus', 'Professorat', 'Departaments', 'Mòduls per grup', 'Grups', 'Cicles', 'Ensenyaments', 'Espais',
  'Franges horàries', 'Mòduls', 'Càrrecs', 'Dedicacions', 'Especialitats', 'Reunions', 'Configuració', 'Blocs', 'Altres sessions',
  'Disponibilitat', 'Substitucions', 'Dotacions', 'Ocupació espais', 'Matèries ESO', 'Matèries Batxillerat', 'RAs'];

function marcaBruta_(ss, nom) { var k = ss.getId() + '|' + nom; BRUTS_[k] = true; delete MEMO_[k]; }
function copiaPestanya_(r) {
  return { columnes: r.columnes.slice(), files: r.files.map(function (o) { var c = {}; for (var x in o) c[x] = o[x]; return c; }) };
}
function cache_() { try { return CacheService.getScriptCache(); } catch (e) { return null; } }
function versioCache_(k) { var c = cache_(); return (c && c.get('v|' + k)) || '0'; }
function llegeixCache_(k, versio) {
  var c = cache_(); if (!c) return null;
  try {
    var n = Number(c.get('n|' + k + '|' + versio) || 0);
    if (!n) return null;
    var claus = []; for (var i = 0; i < n; i++) claus.push('d|' + k + '|' + versio + '|' + i);
    var trossos = c.getAll(claus), txt = '';
    for (var j = 0; j < n; j++) { if (trossos[claus[j]] == null) return null; txt += trossos[claus[j]]; }
    return JSON.parse(txt);
  } catch (e) { return null; }
}
function desaCache_(k, versio, r) {
  var c = cache_(); if (!c) return;
  try {
    var txt = JSON.stringify(r), mida = 90000, n = Math.ceil(txt.length / mida) || 1, tot = {};
    if (n > 40) return;                                    // massa gran: no la guardem
    for (var i = 0; i < n; i++) tot['d|' + k + '|' + versio + '|' + i] = txt.substr(i * mida, mida);
    c.putAll(tot, CACHE_SEGONS);
    c.put('n|' + k + '|' + versio, String(n), CACHE_SEGONS);
  } catch (e) {}
}
/** Escriu d'una sola vegada totes les línies del registre d'aquesta petició. */
function escriuRegistrePendent_() {
  var files = REGISTRE_PENDENT_; REGISTRE_PENDENT_ = [];
  if (!files.length) return;
  try {
    var lock = LockService.getDocumentLock();
    lock.waitLock(10000);
    try {
      var sh = null;
      try { sh = llibre_().getSheetByName('Registre'); } catch (e) { sh = null; }
      if (!sh) sh = mestre_().getSheetByName('Registre');
      if (!sh) return;
      var ambDesfer = files.some(function (f) { return f[9]; });
      if (ambDesfer) columnesDesfer_(sh);
      var amplada = ambDesfer ? 10 : 9;
      sh.getRange(sh.getLastRow() + 1, 1, files.length, amplada).setValues(files.map(function (f) { return f.slice(0, amplada); }));
    } finally { lock.releaseLock(); }
  } catch (err) { console.error('No s\'ha pogut escriure al registre: ' + err); }
}
var EN_PETICIO_ = false, REGISTRE_PENDENT_ = [];

/** En acabar una petició: registre en bloc i les pestanyes on s'ha escrit canvien de versió (després d'haver desat de debò). */
function tancaPeticio_() {
  escriuRegistrePendent_();
  EN_PETICIO_ = false;
  var bruts = Object.keys(BRUTS_);
  if (bruts.length) {
    SpreadsheetApp.flush();
    var c = cache_();
    if (c) { var v = {}; bruts.forEach(function (k) { v['v|' + k] = String(Date.now()) + Math.floor(Math.random() * 1000); }); c.putAll(v, 21600); }
  }
  MEMO_ = {}; BRUTS_ = {};
}

/* ---------------- Servidor despert ----------------
 * Quan algú hi accedeix, s'obre una finestra de 20 minuts: un activador «toca» el servidor cada 5 minuts.
 * Si en 20 minuts no hi entra ningú, l'activador s'esborra sol. (Google no garanteix que el servidor
 * quedi calent, però redueix el temps de la primera petició.)
 */
var DESPERT_MINUTS = 20;
function mantenDespert_() {
  var c = cache_(); if (!c) return;
  try {
    c.put('darrer-acces', String(Date.now()), 21600);
    if (c.get('despertador-actiu')) return;
    var hiEs = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'despertador'; });
    if (!hiEs) ScriptApp.newTrigger('despertador').timeBased().everyMinutes(5).create();
    c.put('despertador-actiu', '1', 600);
  } catch (e) { /* sense permís per als activadors: no passa res */ }
}
/** L'executa l'activador cada 5 minuts. */
function despertador() {
  var c = CacheService.getScriptCache(), darrer = Number(c.get('darrer-acces') || 0);
  if (Date.now() - darrer > DESPERT_MINUTS * 60000) {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'despertador') ScriptApp.deleteTrigger(t); });
    c.remove('despertador-actiu');
    return;
  }
  try { SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cursos').getLastRow(); } catch (e) {}
}

/** Versió actual de cada pestanya (canvia cada cop que l'app hi escriu): la web la fa servir per saber què ha canviat. */
function versionsDe_(noms) {
  var c = cache_(), out = {}, claus = {};
  noms.forEach(function (n) { try { claus[n] = 'v|' + llibrePer_(n).getId() + '|' + n; } catch (e) {} });
  var vals = {};
  try { vals = c ? c.getAll(Object.keys(claus).map(function (n) { return claus[n]; })) : {}; } catch (e) { vals = {}; }
  Object.keys(claus).forEach(function (n) { out[n] = vals[claus[n]] || '0'; });
  return out;
}


/* ================= Avisos als caps (p. ex. quan un altre cap els canvia l'aula d'un bloc) ================= */
function clauAvisos_() { return 'avisos|' + ((CURS_ && CURS_.ID) || 'curs'); }
function afegeixAvis_(dep, text, u) {
  var pr = PropertiesService.getScriptProperties(), k = clauAvisos_(), l = [];
  try { l = JSON.parse(pr.getProperty(k) || '[]'); } catch (e) { l = []; }
  l.push({ t: Date.now(), dep: String(dep), text: String(text).slice(0, 600), de: String(u.real || u.email).toLowerCase() });
  if (l.length > 150) l = l.slice(-150);
  pr.setProperty(k, JSON.stringify(l));
}
function avisosPer_(u) {
  var deps = horarisDeps_(u);
  if (!deps || !deps.length) return [];
  var pr = PropertiesService.getScriptProperties(), k = clauAvisos_(), jo = String(u.real || u.email).toLowerCase();
  var vist = Number(pr.getProperty(k + '|vist|' + jo) || 0), l = [];
  try { l = JSON.parse(pr.getProperty(k) || '[]'); } catch (e) { l = []; }
  return l.filter(function (a) { return a.t > vist && deps.indexOf(a.dep) >= 0 && a.de !== jo; });
}
/** Aules de teoria de referència (pestanya «Ocupació espais»): {espai: {'matí': [grups], 'tarda': [grups]}}. */
function aulesReferencia_() {
  var out = {}, files = [];
  try { files = llegirPestanya_('Ocupació espais').files; } catch (e) { return out; }   // el curs encara no té aules de referència
  var teoria = aulesTeoria_();
  files.forEach(function (f) {
    if (f.Actiu === false || !teoria[String(f.ID)]) return;
    var o = out[String(f.ID)] = { 'matí': [], tarda: [] };
    ['matí', 'tarda'].forEach(function (t) { String(f['Grups ' + t] || '').split(';').forEach(function (x) { var g = x.split(':')[0].trim(); if (g) o[t].push(g); }); });
  });
  return out;
}
function aulesTeoria_() {
  var t = {};
  llegirPestanya_('Espais').files.forEach(function (e) { if (String(e.Tipus || '') === 'Aula de teoria' || /Aula de teoria/.test(String(e['També és'] || ''))) t[String(e.ID)] = true; });
  return t;
}
/**
 * Un cap pot treure d'una aula de teoria de referència d'un grup seu el bloc d'un grup d'un altre departament que no la té de
 * referència, sempre que li posi una altra aula de teoria. Només es pot canviar l'aula (Espais 1 / Espais 2), i no si està fixat.
 */
function comprovaDesallotja_(u, actual, c) {
  Object.keys(c).forEach(function (k) {
    if (['id', 'versio', 'desallotja', 'Espais 1', 'Espais 2'].indexOf(k) < 0 && k.charAt(0) !== '_') throw errorPublic_('En treure un bloc d\'una aula de referència només se\'n pot canviar l\'aula.', 'permis');
  });
  if (valorFix_(actual.Fix)) throw errorPublic_('El bloc ' + actual.ID + ' està fixat (🔒): no es pot treure de l\'aula.', 'permis');
  var refs = aulesReferencia_(), deps = horarisDeps_(u), grupsMeus = {}, depBloc = '', torn = /tarda/i.test(String((llegirPestanya_('Grups').files.filter(function (g) { return String(g.ID) === String(actual.Grup); })[0] || {}).Torn || '')) ? 'tarda' : 'matí';
  llegirPestanya_('Mòduls per grup').files.forEach(function (f) {
    if (!deps || deps.indexOf(f.Departament) >= 0) grupsMeus[String(f.Grup)] = true;
    if (String(f.Grup) === String(actual.Grup) && String(f['Mòdul']) === String(actual['Mòdul'])) depBloc = String(f.Departament || '');
  });
  var vells = String(actual['Espais 1'] || '').split(/[;,]/).concat(String(actual['Espais 2'] || '').split(/[;,]/)).map(net).filter(Boolean);
  var nous = String(c['Espais 1'] != null ? c['Espais 1'] : actual['Espais 1'] || '').split(/[;,]/).concat(String(c['Espais 2'] != null ? c['Espais 2'] : actual['Espais 2'] || '').split(/[;,]/)).map(net).filter(Boolean);
  var treta = vells.filter(function (a) { return nous.indexOf(a) < 0; })[0];
  var r = treta && refs[treta] ? refs[treta][torn] : [];
  var meusAmbPrivilegi = r.filter(function (g) { return grupsMeus[g]; });
  if (!treta || !meusAmbPrivilegi.length) throw errorPublic_('No tens privilegi sobre aquesta aula: no és l\'aula de teoria de referència de cap grup teu.', 'permis');
  if (r.indexOf(String(actual.Grup)) >= 0) throw errorPublic_(treta + ' també és l\'aula de referència de ' + actual.Grup + ': no el pots treure.', 'permis');
  var teo = aulesTeoria_(), novaTeoria = nous.filter(function (a) { return vells.indexOf(a) < 0; }).some(function (a) { return teo[a]; });
  if (!novaTeoria) throw errorPublic_('Cal posar-li una altra aula de teoria.', 'valor');
  c._avisDep = depBloc; c._avisAula = treta; c._avisGrups = meusAmbPrivilegi.join(', ');
}
