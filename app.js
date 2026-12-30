/* Assignació docent · INS Miquel Biada — fase 1: sessió, rols, lectura i edició de dades (administrador) */
(function () {
  'use strict';

  var CFG = window.CONFIG || {};
  var CLAU_TOKEN = 'assignacio_token';
  var CLAU_SUPLANTA = 'assignacio_suplanta';
  var MAX_FILES = 600;               // files que es pinten com a màxim (per rapidesa)
  var PLEGAT_SI_MES_DE = 150;        // per defecte, grups plegats si la pestanya té més files

  /** Columnes de control: ID i Actiu al principi; aquestes al final (Versió no es mostra). */
  var COLS_INICI = ['ID', 'Actiu'];
  var COLS_FINAL = ['Darrera modificació', 'Modificat per'];
  var COLS_OCULTES = ['Versió'];
  var COLS_NO_EDITABLES = ['ID', 'Darrera modificació', 'Modificat per', 'Versió', 'Major de 55 a 1/9'];
  var PESTANYES_NO_EDITABLES = ['Registre'];

  /** Agrupació de files per pestanya. */
  var AGRUPA_PER = {
    'Professorat': 'Departament', 'Professorat no actiu': 'Departament', 'Càrrecs': 'Grup de càrrecs',
    'Mòduls': 'Cicle', 'Mòduls per grup': 'Grup', 'Grups': 'Cicle', 'Cicles': 'Ensenyament',
    'RAs': 'Codi Generalitat', 'Correus': 'Rol', 'Espais': 'Tipus', 'Blocs': 'Grup', 'Reunions': 'Departament'
  };
  /** Columnes que es mostren com a etiqueta de color. */
  var COLS_ETIQUETA = ['Departament', 'Rol', 'Jornada', 'Situació', 'Tipus', 'Modalitat', 'Ensenyament', 'Torn',
    'Especialitat 1', 'Especialitat 2', 'Especialitat 3', 'Especialitat 4', 'Cicle', 'Grup de càrrecs'];
  var NOMS_JORNADA = { '1': 'Completa', '0.75': '0,75', '0.5': 'Mitja', '0': '0' };

  var estat = {
    token: null, perfil: null, pestanyes: {}, esquema: {}, llistes: {}, potEditar: false, rolsProtegits: [],
    actual: (function () { try { return sessionStorage.getItem('gho_pestanya') || null; } catch (e) { return null; } })(), plegats: {}, inactius: false, editant: null, opcions: {},
    curs: (function () { try { return localStorage.getItem('gho_curs') || null; } catch (e) { return null; } })(), cursos: null,
    // En refrescar (F5) es torna a la mateixa pestanya i a la mateixa pestanya del full
    mode: (function () { try { return sessionStorage.getItem('gho_mode') || null; } catch (e) { return null; } })(),
    suplanta: sessionStorage.getItem('assignacio_suplanta') || null, presencia: []
  };

  var $ = function (id) { return document.getElementById(id); };

  /* ================= Utilitats ================= */
  function normalitza(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function el(etiqueta, attrs, fills) {
    var e = document.createElement(etiqueta);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === undefined || attrs[k] === null) return;
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (fills || []).forEach(function (f) { if (f) e.appendChild(typeof f === 'string' ? document.createTextNode(f) : f); });
    return e;
  }
  function carregant(on, text) {
    $('carregant').hidden = !on;
    $('carregant-text').textContent = text || 'Carregant…';
    if (!on) aturaProgres();
  }

  /* ----- Barra de progrés de la càrrega inicial -----
   * El servidor no informa de per on va mentre llegeix el full: fins que arriba la resposta, la barra avança
   * segons el que van trigar les últimes càrregues en aquest navegador (fins al 85 %). Quan arriben les dades,
   * avança pels bytes rebuts respecte als de l'última vegada (del 85 % al 100 %). */
  var PROGRES = null, CLAU_PROGRES = 'assignacio_carrega2';
  function historicCarrega() {
    try { return JSON.parse(localStorage.getItem(CLAU_PROGRES) || 'null') || { ms: 6000, bytes: 450000 }; } catch (e) { return { ms: 6000, bytes: 450000 }; }
  }
  function iniciaProgres(text, nParts) {
    var h = historicCarrega();
    PROGRES = { inici: Date.now(), msPrevist: Math.max(1500, h.ms), bytesPrevist: Math.max(50000, h.bytes), parts: [], pct: 0, text: text, bytes: 0 };
    for (var i = 0; i < (nParts || 1); i++) PROGRES.parts.push({ fase: 'servidor', bytes: 0 });
    $('carregant-progres').hidden = false;
    pintaProgres();
    PROGRES.interval = setInterval(pintaProgres, 120);
  }
  function pintaProgres() {
    var p = PROGRES; if (!p) return;
    var t = (Date.now() - p.inici) / p.msPrevist;            // 1 = el temps que va trigar l'última vegada
    var temps = t < 1 ? 80 * t : 80 + 5 * (1 - Math.exp(-(t - 1) * 2));   // passat el temps previst, s'alenteix fins al 85 %
    var bytes = 0, fetes = 0, rebent = false;
    p.parts.forEach(function (x) { bytes += x.bytes; if (x.fi) fetes++; if (x.fase === 'dades' && !x.fi) rebent = true; });
    p.bytes = bytes;
    // Cada part acabada compta sencera; la resta avança pel temps previst
    var n = p.parts.length, pct = (fetes * 100 + (n - fetes) * Math.min(temps, 85 + 15 * Math.min(1, bytes / p.bytesPrevist))) / n;
    p.pct = Math.max(p.pct, Math.min(99, pct));
    $('cp-ple').style.width = p.pct.toFixed(1) + '%';
    $('cp-pct').textContent = Math.floor(p.pct) + ' %';
    $('carregant-text').textContent = (rebent ? 'Rebent dades… ' + Math.round(bytes / 1024) + ' KB' : (p.text || 'Llegint el full…'))
      + (n > 1 ? ' (' + fetes + ' de ' + n + ' parts)' : '');
  }
  function progresBytes(part, n, primer) {
    if (!PROGRES || !PROGRES.parts[part]) return;
    var x = PROGRES.parts[part];
    if (primer) x.fase = 'dades';
    x.bytes = n;
  }
  function progresFi(part) {
    if (!PROGRES || !PROGRES.parts[part]) return;
    PROGRES.parts[part].fi = true;
  }
  function aturaProgres(desa) {
    if (!PROGRES) return;
    clearInterval(PROGRES.interval);
    if (desa) {
      var h = historicCarrega(), ms = Date.now() - PROGRES.inici;
      // mitjana amb les càrregues anteriors perquè la previsió no salti massa
      var nou = { ms: Math.round((h.ms + ms) / 2), bytes: Math.round((h.bytes + PROGRES.bytes) / 2) };
      try { localStorage.setItem(CLAU_PROGRES, JSON.stringify(nou)); } catch (e) { /* res */ }
    }
    PROGRES = null;
    $('carregant-progres').hidden = true;
  }
  function toast(text, tipus) {
    if (!text) return;                       // errors silenciosos (p. ex. proposta enviada o cancel·lada)
    var t = el('div', { class: 'toast toast-' + (tipus || 'ok'), text: text });
    $('toasts').appendChild(t);
    setTimeout(function () { t.classList.add('fora'); }, tipus === 'error' ? 6000 : 2500);
    setTimeout(function () { t.remove(); }, tipus === 'error' ? 6600 : 3100);
  }
  function decodificaJwt(token) {
    try {
      var p = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(p))));
    } catch (e) { return null; }
  }
  function tokenValid(token) {
    var p = token && decodificaJwt(token);
    return !!(p && p.exp * 1000 > Date.now() + 60000);
  }
  /** Color estable per a un text (etiquetes). */
  function color(text) {
    var h = 0, s = String(text);
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return { fons: 'hsl(' + h + ',70%,92%)', text: 'hsl(' + h + ',55%,28%)', vora: 'hsl(' + h + ',45%,80%)' };
  }

  /* ================= API ================= */
  var PARTS_CARREGA = ['Blocs', 'Altres sessions', 'Càrrecs'];
  /** Curs productiu: els caps no canvien els blocs, en fan propostes que valida l'administrador. */
  var ACCIONS_PROPOSTA = ['desaBloc', 'esborraBloc', 'desaHoraris', 'desaSessions'];
  function calProposta(accio) {
    var r = (estat.perfil && estat.perfil.rols) || [];
    return !!(estat.cursos && estat.cursos.mestre) && estatCurs() === 'Productiu' && ACCIONS_PROPOSTA.indexOf(accio) >= 0
      && r.indexOf('Administrador') < 0 && r.indexOf('Equip directiu') < 0;
  }
  function errorSilenciós() { var e = new Error(''); e.silenci = true; return e; }
  var forcaMajorAvisat = false;
  function api(accio, params, ambProgres) {
    // Administrador de sucre: cap canvi arriba al servidor; es fa només a la pantalla i es desfà al cap d'un minut
    if (estat.perfil && estat.perfil.sucre && window.Sucre && !window.Sucre.esLectura(accio)) return window.Sucre.simula(accio, params);
    var r0 = (estat.perfil && estat.perfil.rols) || [];
    if (!forcaMajorAvisat && ACCIONS_PROPOSTA.indexOf(accio) >= 0 && estat.cursos && estat.cursos.mestre && estatCurs() === 'Horaris definitius'
        && r0.indexOf('Administrador') < 0) {
      if (!window.confirm('Els horaris ja són definitius i el professorat ja els veu.\n\nNomés s\'han de canviar per força major. Vols fer el canvi?')) return Promise.reject(errorSilenciós());
      forcaMajorAvisat = true;
    }
    if (calProposta(accio)) {
      var motiu = window.prompt('El curs és productiu: aquest canvi no s\'aplicarà fins que l\'administrador el validi.\n\nPer què cal fer aquest canvi?');
      if (motiu === null) return Promise.reject(errorSilenciós());
      params = Object.assign({}, params || {}, { motiu: motiu });
      return apiReal(accio, params, ambProgres).then(function (r) {
        if (r && r.proposta) {
          toast('Proposta ' + r.proposta.id + ' enviada a l\'administrador', 'ok');
          if (estat.cursos) estat.cursos.propostesPendents = (estat.cursos.propostesPendents || 0) + 1;
          pintaComptePropostes();
          carregaDades();                      // torna l'horari tal com era (el canvi encara no s'ha aplicat)
          var e = errorSilenciós(); e.proposta = r.proposta; throw e;
        }
        return r;
      });
    }
    // Desar en segon pla: el canvi es veu de seguida i s'envia al servidor en cua (cua.js)
    if (window.Cua && window.Cua.potEncuar(accio) && !estat.suplanta) {
      var enCua = window.Cua.encua(accio, params);
      if (enCua) return enCua;
    }
    // Una acció gran (no es pot fer a la pantalla) espera que la cua estigui buida, perquè vegi tots els canvis al full
    if (window.Cua && window.Cua.pendents() && !(window.Sucre && window.Sucre.esLectura(accio)))
      return window.Cua.buida().then(function () { return apiReal(accio, params, ambProgres); });
    return apiReal(accio, params, ambProgres);
  }
  function pintaComptePropostes() {
    var b = document.querySelector('.mode[data-mode="propostes"]');
    if (!b) return;
    var n = (estat.cursos && estat.cursos.propostesPendents) || 0;
    b.textContent = 'Propostes' + (n ? ' (' + n + ')' : '');
  }
  function apiReal(accio, params, ambProgres) {
    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accio: accio, token: estat.token, suplanta: estat.suplanta || undefined, curs: estat.curs || undefined, params: params || {} })
    }).then(function (r) {
      if (!r.ok) throw new Error('El servidor ha respost amb un error (' + r.status + ').');
      var part = typeof ambProgres === 'number' ? ambProgres : (ambProgres ? 0 : -1);
      if (part < 0 || !r.body || !r.body.getReader || !window.TextDecoder) {
        return r.json().then(function (j) { if (part >= 0) progresFi(part); return j; });
      }
      // Llegeix la resposta a trossos per poder comptar els bytes rebuts
      var lector = r.body.getReader(), dec = new TextDecoder('utf-8'), text = '', n = 0;
      progresBytes(part, 0, true);
      function llegeix() {
        return lector.read().then(function (x) {
          if (x.done) { text += dec.decode(); progresFi(part); return JSON.parse(text); }
          n += x.value.length; text += dec.decode(x.value, { stream: true }); progresBytes(part, n);
          return llegeix();
        });
      }
      return llegeix();
    }, function () {
      var e = new Error('No s\'ha pogut connectar amb el servidor. Comprova la connexió i l\'adreça de l\'API (config.js).');
      e.xarxa = true;
      throw e;
    }).then(function (res) {
      if (!res.ok) {
        var e = new Error(res.error || 'Error desconegut');
        e.codi = res.codi;
        if (e.codi === 'conflicte') mostraConflicte(e.message);
        throw e;
      }
      if (!(window.Sucre && window.Sucre.esLectura(accio))) estat.canviPropi = Date.now();   // les versions que canviaran són meves
      return res.dades;
    });
  }

  /* ================= Sessió ================= */
  function iniciaGoogle() {
    if (!window.google || !google.accounts || !google.accounts.id) { setTimeout(iniciaGoogle, 150); return; }
    if (!CFG.CLIENT_ID || /POSA_AQUI/.test(CFG.CLIENT_ID)) {
      mostraEntrada('Falta configurar l\'ID de client de Google a config.js (vegeu INSTAL·LACIO.md).');
      return;
    }
    google.accounts.id.initialize({
      client_id: CFG.CLIENT_ID,
      callback: function (resp) { entra(resp.credential); },
      hd: 'biada.net',
      auto_select: true,
      cancel_on_tap_outside: false
    });
    google.accounts.id.renderButton($('boto-google'), { theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'ca' });
    var desat = sessionStorage.getItem(CLAU_TOKEN);
    if (tokenValid(desat)) entra(desat, true);
    else google.accounts.id.prompt();
  }

  function entra(token, recuperat) {
    var p = decodificaJwt(token);
    if (!p || !/@biada\.net$/i.test(p.email || '')) {
      mostraEntrada('Has d\'entrar amb un compte @biada.net.');
      return;
    }
    estat.token = token;
    sessionStorage.setItem(CLAU_TOKEN, token);
    carregant(true, 'Comprovant l\'accés…');
    (recuperat ? Promise.resolve(null) : api('sessio'))
      .then(function () { var c = carregaDades(); if (window.Cua && window.Cua.repren) window.Cua.repren(); return c; })
      .catch(function (err) {
        carregant(false);
        surt(err.message);
      });
  }

  function surt(missatge) {
    estat.token = null; estat.perfil = null; estat.teDades = false;
    estat.suplanta = null; sessionStorage.removeItem(CLAU_SUPLANTA);
    if (window.MemoriaLocal) window.MemoriaLocal.esborraTot();          // en sortir no queda cap còpia de les dades al navegador
    aturaPresencia();
    sessionStorage.removeItem(CLAU_TOKEN);
    if (window.google && google.accounts && google.accounts.id) google.accounts.id.disableAutoSelect();
    $('usuari').hidden = true;
    $('pantalla-app').hidden = true;
    mostraEntrada(missatge);
  }

  function mostraEntrada(missatge) {
    $('pantalla-entrada').hidden = false;
    $('missatge-entrada').hidden = !missatge;
    $('missatge-entrada').textContent = missatge || '';
  }

  function errorSessio(err) {
    if (['token', 'sense_sessio', 'sense_rol'].indexOf(err.codi) >= 0) { surt(err.message); return true; }
    return false;
  }

  /* ================= Dades ================= */
  /** Format compacte del servidor ({ columnes, valors }) → { columnes, files: [{ col: valor }] }. */
  function desplega(t) {
    if (!t || t.files || !t.valors) return t;
    var cols = t.columnes;
    return { columnes: cols, parcial: !!t.parcial, files: t.valors.map(function (r) { var o = {}; for (var i = 0; i < cols.length; i++) o[cols[i]] = r[i]; return o; }) };
  }
  /** Correu del compte (del token de Google), per saber de qui és la còpia local de les dades. */
  function correuDelToken() {
    try { var p = estat.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return String(JSON.parse(decodeURIComponent(escape(atob(p)))).email || '').toLowerCase(); }
    catch (e) { return ''; }
  }
  function clauMemoria() { return 'gho|' + correuDelToken() + '|' + (estat.curs || 'defecte'); }

  function aplicaDades(d, versions) {
    estat.teDades = true;
    estat.perfil = d.perfil;
    estat.pestanyes = d.pestanyes;
    estat.directori = d.directori || null;
    estat.permisos = d.permisos || {};
    estat.esquema = d.esquema || {};
    estat.llistes = d.llistes || {};
    estat.potEditar = !!d.potEditar;
    estat.rolsProtegits = d.rolsProtegits || [];
    estat.departamentsEditables = d.departamentsEditables || [];
    estat.opcions = {};
    estat.cursos = d.cursos || null;
    estat.versions = versions || {};
    if (d.versioApi || !estat.versioApi) estat.versioApi = d.versioApi || null;
    if (estat.cursos && estat.cursos.mestre && estat.cursos.curs) estat.curs = estat.cursos.curs.ID;
    var y = window.scrollY;
    pintaApp(d);
    pintaCurs();
    window.scrollTo(0, y);
  }

  function carregaDades() {
    var clau = clauMemoria(), arribades = false, local = false;
    // Mentre arriben les dades del servidor, es mostren les de l'última vegada (si n'hi ha i no s'està suplantant ningú)
    if (window.MemoriaLocal && !estat.suplanta && !estat.teDades) {
      window.MemoriaLocal.llegeix(clau).then(function (x) {
        if (!x || arribades || estat.teDades) return;
        local = true;
        carregant(false); aturaProgres(true);
        aplicaDades(x.d, {});
        estat.teDades = false;                       // encara no són les de debò
        pintaFresques(true);
      });
    }
    if (!estat.teDades) { carregant(true, 'Llegint el full…'); iniciaProgres('Llegint el full…', PARTS_CARREGA.length + 1); }
    else pintaFresques(true);
    // Es demana en paral·lel: les pestanyes grans per separat i la resta (amb el perfil i els permisos) en una altra petició
    var peticions = [api('dades', { excepte: PARTS_CARREGA, meta: true }, 0)].concat(PARTS_CARREGA.map(function (n, i) {
      return api('dades', { nomes: [n], meta: false }, i + 1);
    }));
    var res0 = [];
    var promesa = Promise.all(peticions).then(function (res) {
      res0 = res;
      var d = res[0];
      // Servidor antic (sense params): la primera resposta ja ho porta tot
      var tot = {};
      res.forEach(function (r) { Object.keys(r.pestanyes || {}).forEach(function (n) { if (!tot[n]) tot[n] = r.pestanyes[n]; }); });
      var ordenades = {};
      (d.ordre || Object.keys(tot)).forEach(function (n) { if (tot[n]) ordenades[n] = tot[n]; });
      Object.keys(tot).forEach(function (n) { if (!ordenades[n]) ordenades[n] = tot[n]; });
      d.pestanyes = ordenades;
      return d;
    }).then(function (d) {
      arribades = true;
      aturaProgres(true);
      Object.keys(d.pestanyes).forEach(function (n) { d.pestanyes[n] = desplega(d.pestanyes[n]); });
      var versions = {};
      res0.forEach(function (r) { Object.assign(versions, r.versions || {}); });
      carregant(false);
      aplicaDades(d, versions);
      pintaFresques(false);
      if (window.MemoriaLocal && !estat.suplanta) window.MemoriaLocal.desa(clauMemoria(), d);
    }).catch(function (err) {
      arribades = true;
      carregant(false);
      pintaFresques(false);
      if (!errorSessio(err)) avis('error', err.message);
    });
    estat.dadesFresques = promesa;
    return promesa;
  }
  /** Avís petit mentre es veuen les dades de l'última vegada. */
  function pintaFresques(si) {
    var c = $('chip-fresques');
    if (!c) { c = el('div', { id: 'chip-fresques', class: 'cua-chip desant', role: 'status' }, [el('span', { class: 'cua-roda' }), 'Actualitzant les dades…']); document.body.appendChild(c); }
    c.hidden = !si;
  }

  /** Torna a llegir només unes pestanyes (després de desar, o quan un company les ha canviat) i repinta la vista. */
  var pendentsRecarrega = {}, recarregant = false;
  function recarregaPestanyes(noms, propi) {
    if (!estat.pestanyes) return Promise.resolve();
    noms = (noms || []).filter(function (n) { return n && estat.pestanyes[n]; });
    noms.forEach(function (n) { pendentsRecarrega[n] = true; });
    if (!noms.length) return Promise.resolve();
    if (ocupat()) { setTimeout(function () { recarregaPestanyes(Object.keys(pendentsRecarrega), propi); }, 2500); return Promise.resolve(); }
    var demanades = Object.keys(pendentsRecarrega); pendentsRecarrega = {};
    recarregant = true;
    return apiReal('dades', { nomes: demanades, meta: false }).then(function (r) {
      recarregant = false;
      if (window.Cua && window.Cua.pendents()) return;            // mentrestant s'han fet més canvis: ja es tornarà a llegir
      Object.keys(r.pestanyes || {}).forEach(function (n) { estat.pestanyes[n] = desplega(r.pestanyes[n]); });
      estat.versions = Object.assign(estat.versions || {}, r.versions || {});
      repinta();
      if (!propi) toast('🔄 S\'han actualitzat canvis fets per altres persones', 'ok');
    }).catch(function () { recarregant = false; });
  }
  /** L'usuari està escrivint, té una finestra oberta o canvis de l'editor sense desar: millor no repintar ara. */
  function ocupat() {
    if (document.querySelector('.modal-fons')) return true;
    var f = document.activeElement;
    if (f && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName) && f.type !== 'checkbox' && f.type !== 'button' && document.body.contains(f) && f.closest('main')) return true;
    if (window.EditorHorari && window.EditorHorari.canvisPendents && window.EditorHorari.canvisPendents() > 0) return true;
    return false;
  }
  /** Torna a pintar la vista actual amb les dades noves, sense canviar de lloc. */
  function repinta() {
    var y = window.scrollY, m = estat.mode;
    if (m === 'assignacio' && window.Assignacio) window.Assignacio.pinta();
    if ((m === 'professorat' || m === 'carrecs') && window.Gestio) window.Gestio.pinta(m);
    if (m === 'tauler' && window.Tauler) window.Tauler.pinta();
    if (m === 'meva' && window.Meva) window.Meva.pinta();
    if (m === 'horari' && window.Horari) window.Horari.pinta();
    if (m === 'dades' && estat.actual) obreVisor(estat.actual);
    window.scrollTo(0, y);
  }
  /** Compara les versions del servidor amb les que tenim i torna a llegir les pestanyes que han canviat. */
  function sincronitza(versions) {
    if (!estat.versions || (window.Cua && window.Cua.pendents()) || recarregant) return;
    var canviades = Object.keys(versions).filter(function (n) { return estat.pestanyes[n] && estat.versions[n] !== undefined && versions[n] !== estat.versions[n]; });
    if (canviades.length) recarregaPestanyes(canviades, Date.now() - (estat.canviPropi || 0) < 60000);
  }

  function avis(tipus, text) {
    $('avisos').appendChild(el('div', { class: 'avis avis-' + tipus, role: tipus === 'error' ? 'alert' : 'status', text: text }));
  }

  /* ----- Esquema i permisos ----- */
  function defCol(pestanya, col) {
    return (estat.esquema[pestanya] || []).filter(function (c) { return c.nom === col; })[0] || { nom: col, tipus: 'text' };
  }
  function filaProtegida(pestanya, f) {
    return pestanya === 'Correus' && estat.rolsProtegits.indexOf(f.Rol) >= 0;
  }
  function pestanyaEditable(pestanya) {
    var pp = (estat.permisos && estat.permisos.pestanyes) || [];
    var pot = estat.potEditar || pp.indexOf('*') >= 0 || pp.indexOf(pestanya) >= 0;
    return pot && PESTANYES_NO_EDITABLES.indexOf(pestanya) < 0 && !!estat.esquema[pestanya];
  }
  /** Càrrecs: una plaça derivada hereta el docent de la seva plaça mare. */
  function esDerivada(pestanya, f) { return pestanya === 'Càrrecs' && !!f['Plaça mare']; }
  function celaEditable(pestanya, f, col) {
    if (col === 'Docent' && esDerivada(pestanya, f)) return false;
    return pestanyaEditable(pestanya) && COLS_NO_EDITABLES.indexOf(col) < 0 && !filaProtegida(pestanya, f);
  }
  function columnesOrdenades(t) {
    var cols = t.columnes.filter(function (c) { return COLS_OCULTES.indexOf(c) < 0; });
    var inici = COLS_INICI.filter(function (c) { return cols.indexOf(c) >= 0; });
    var finals = COLS_FINAL.filter(function (c) { return cols.indexOf(c) >= 0; });
    var mig = cols.filter(function (c) { return inici.indexOf(c) < 0 && finals.indexOf(c) < 0; });
    return inici.concat(mig).concat(finals);
  }

  /* ----- Opcions dels desplegables ----- */
  function etiquetaRef(ref, f) {
    if (!f) return '';
    if (ref === 'Professorat') return [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ');
    return f.Nom || f['Càrrec'] || f.Correu || f['Nom del RA'] || '';
  }
  /** Llista d'opcions [{valor, etiqueta}] per a una columna amb referència o llista. */
  function opcionsDe(def) {
    var clau = def.ref ? 'ref|' + def.ref + '|' + (def.refCol || 'ID') : def.llista ? 'llista|' + def.llista : null;
    if (!clau) return null;
    if (estat.opcions[clau]) return estat.opcions[clau];
    var out = [], vist = {};
    if (def.ref) {
      var t = estat.pestanyes[def.ref];
      (t ? t.files : []).forEach(function (f) {
        if (f.Actiu === false) return;
        var v = String(f[def.refCol || 'ID'] == null ? '' : f[def.refCol || 'ID']);
        if (!v || vist[v]) return;
        vist[v] = true;
        out.push({ valor: v, etiqueta: etiquetaRef(def.ref, f) });
      });
    } else {
      (estat.llistes[def.llista] || []).forEach(function (v) {
        out.push({ valor: String(v), etiqueta: def.llista === 'Jornada' ? (NOMS_JORNADA[String(v)] || '') : '' });
      });
    }
    out.mapa = {};
    out.forEach(function (o) { out.mapa[o.valor] = o; });
    estat.opcions[clau] = out;
    return out;
  }
  function datalistPer(def) {
    var ops = opcionsDe(def);
    if (!ops) return null;
    var id = 'dl-' + normalitza((def.ref || def.llista) + '-' + (def.refCol || '')).replace(/[^a-z0-9]/g, '-');
    if (!$(id)) {
      var dl = el('datalist', { id: id });
      ops.forEach(function (o) { dl.appendChild(el('option', { value: o.etiqueta ? o.valor + ' · ' + o.etiqueta : o.valor })); });
      $('opcions-llistes').appendChild(dl);
    }
    return id;
  }

  /* ================= Pintar ================= */
  function pintaApp(d) {
    var p = d.perfil;
    $('pantalla-entrada').hidden = true;
    $('pantalla-app').hidden = false;
    $('usuari').hidden = false;
    $('usuari-nom').textContent = p.real ? p.real : (p.nom ? p.nom + ' · ' + p.email : p.email);
    if (!p.real && p.rols.indexOf('Administrador') >= 0) { estat.dirSuplanta = null; directoriSuplantacio(); }
    pintaSuplantacio(p);
    var rols = $('usuari-rols'); rols.innerHTML = '';
    p.rols.forEach(function (r) {
      var t = r === 'Cap de departament' && p.departaments.length ? r + ' (' + p.departaments.join(', ') + ')' : r;
      if (p.sucre && r === 'Administrador') t = '🍬 Administrador de sucre';
      rols.appendChild(el('span', { class: 'etiqueta' + (p.sucre && r === 'Administrador' ? ' etiqueta-sucre' : ''), text: t }));
    });

    $('avisos').innerHTML = '';
    (p.avisos || []).forEach(function (a) { avis('alerta', a); });
    if (estat.permisos && estat.permisos.visual === false) avis('alerta', 'L\'administrador t\'ha desactivat la visualització: pots entrar, però no veuràs cap dada.');

    var noms = Object.keys(d.pestanyes);
    estat.aDemanda = d.pestanyesADemanda || [];
    var hora = new Date(d.llegitA).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' });
    $('estat-lectura').textContent = noms.length + ' pestanyes llegides a les ' + hora
      + (estat.potEditar ? ' · Com a administrador/a, pots modificar les dades.' : '');

    var nav = $('pestanyes'); nav.innerHTML = '';
    // Les pestanyes "a demanda" (RAs) surten a la llista però no es carreguen fins que s'obren
    var ordre = noms.concat(estat.aDemanda.filter(function (x) { return noms.indexOf(x) < 0; }));
    ordre.forEach(function (nom) {
      var t = d.pestanyes[nom];
      var actius = t ? t.files.filter(function (f) { return f.Actiu !== false; }).length : null;
      var b = el('button', { class: 'pestanya', type: 'button', 'data-pestanya': nom, title: t ? t.files.length + ' files' : 'Es carrega en obrir-la' }, [
        el('span', { class: 'pestanya-nom', text: nom }),
        el('span', { class: 'pestanya-num', text: t ? String(actius) : '…' })
      ]);
      b.addEventListener('click', function () { obreVisor(nom); });
      nav.appendChild(b);
    });
    obreVisor(estat.actual && d.pestanyes[estat.actual] ? estat.actual : (d.pestanyes['Professorat'] ? 'Professorat' : noms[0]));
    var potAssignar = !!(window.Assignacio && window.Assignacio.disponible());
    var potGestionar = !!(window.Gestio && window.Gestio.disponible());
    var potTauler = !!(window.Tauler && window.Tauler.disponible());
    var potMeva = !!(window.Meva && window.Meva.disponible());
    var potRegistre = !!(window.Registre && window.Registre.disponible());
    var potHorari = !!(window.Horari && window.Horari.disponible());
    var potPermisos = !!(window.Permisos && window.Permisos.disponible());
    var rolsU = (estat.perfil && estat.perfil.rols) || [];
    var potDades = rolsU.indexOf('Administrador') >= 0;   // "Dades del full" només per a l'administrador
    var disponibles = { tauler: potTauler, dades: potDades, assignacio: potAssignar, professorat: potGestionar, carrecs: potGestionar,
      meva: potMeva, registre: potRegistre, horari: potHorari, permisos: potPermisos, ajuda: true,
      propostes: !!(window.Propostes && window.Propostes.disponible()),
      cursos: rolsU.indexOf('Administrador') >= 0 && !(estat.perfil && estat.perfil.real) };
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (b) {
      b.hidden = !disponibles[b.getAttribute('data-mode')];
    });
    pintaComptePropostes();
    $('modes').hidden = !(potAssignar || potGestionar || potTauler || potMeva || potRegistre || potHorari);
    // El professorat entra directament al seu horari
    if (!estat.mode || !disponibles[estat.mode]) estat.mode = potAssignar ? 'assignacio' : potHorari ? 'horari' : potMeva ? 'meva' : potDades ? 'dades' : 'buit';
    canviaMode(estat.mode);
    iniciaPresencia();
  }

  /* ================= Cursos ================= */
  /** Estats del curs, en ordre: icona i què vol dir cadascun. */
  var ESTATS_CURS = [
    ['En preparació', '🛠', 'Només l\'administrador i l\'equip directiu el veuen i el poden editar.'],
    ['Assignació de mòduls', '🧩', 'Els caps assignen mòduls, docents i aules (i ja poden fer horaris). El professorat només veu l\'assignació dels departaments on el cap l\'ha fet visible; cap horari.'],
    ['Horaris provisionals', '🕒', 'El professorat veu l\'horari dels departaments on el cap l\'ha fet visible, amb la marca «Provisional!».'],
    ['Horaris definitius', '📅', 'Tot el professorat veu el seu horari. El cap i l\'equip directiu el poden ajustar per força major.'],
    ['Productiu', '●', 'Curs en marxa. Els caps ja no canvien els blocs: en fan propostes i l\'administrador les valida.'],
    ['Tancat', '🔒', 'Només es pot consultar (l\'administrador encara el pot modificar).']
  ];
  var ESTAT_ICONA = {}, ESTAT_TEXT = {};
  ESTATS_CURS.forEach(function (e) { ESTAT_ICONA[e[0]] = e[1]; ESTAT_TEXT[e[0]] = e[2]; });
  ESTAT_ICONA['Actiu'] = '●';
  function estatCurs() { var c = estat.cursos; return c && c.curs && c.curs.Estat ? (c.curs.Estat === 'Actiu' ? 'Productiu' : c.curs.Estat) : 'Productiu'; }
  function faseCurs() { var i = ESTATS_CURS.map(function (e) { return e[0]; }).indexOf(estatCurs()); return i < 0 ? 4 : i; }
  /** Selector de curs a la capçalera i avís si el curs no és l'actiu. */
  function pintaCurs() {
    var c = estat.cursos, lloc = $('curs-capcalera'), banda = $('banda-curs');
    lloc.innerHTML = ''; banda.hidden = true; banda.innerHTML = '';
    if (!c || !c.curs || !c.curs.Curs) { lloc.hidden = true; return; }
    lloc.hidden = false;
    var llista = (c.cursos || []);
    var e = estatCurs(), classeEstat = 'estat-' + (e === 'En preparació' ? 'preparacio' : e === 'Assignació de mòduls' ? 'assignacio' : e === 'Horaris provisionals' ? 'provisionals' : e === 'Horaris definitius' ? 'definitius' : e === 'Tancat' ? 'tancat' : 'productiu');
    var textCurs = function (x) { var ee = x.Estat === 'Actiu' || !x.Estat ? 'Productiu' : x.Estat; return 'Curs ' + x.Curs + ' · ' + (ESTAT_ICONA[ee] || '') + ' ' + ee; };
    if (llista.length > 1) {
      var s = el('select', { class: 'curs-select ' + classeEstat, 'aria-label': 'Curs', title: (ESTAT_TEXT[e] || '') + ' · Canvia de curs' }, llista.map(function (x) {
        var o = el('option', { value: x.ID, text: textCurs(x) });
        if (x.ID === c.curs.ID) o.selected = true;
        return o;
      }));
      s.addEventListener('change', function () { canviaCurs(s.value); });
      lloc.appendChild(s);
    } else lloc.appendChild(el('span', { class: 'curs-etiqueta curs-select ' + classeEstat, title: ESTAT_TEXT[e] || '', text: textCurs(c.curs) }));
    if (false) {   // la franja de color de sota la capçalera ja no es mostra: l'estat surt al selector de curs
      banda.hidden = false;
      banda.className = 'banda-curs ' + (e === 'Tancat' ? 'tancat' : e === 'Horaris definitius' ? 'definitiu' : 'preparacio');
      banda.title = ESTAT_TEXT[e] || '';
      banda.appendChild(el('span', { text: (ESTAT_ICONA[e] || '') + ' Curs ' + c.curs.Curs + ' · ' + e + (e === 'Tancat' ? ': només es pot consultar.' : '') }));
    }
  }
  function canviaCurs(id) {
    if (!id || (estat.cursos && estat.cursos.curs && estat.cursos.curs.ID === id)) return;
    estat.curs = id;
    try { localStorage.setItem('gho_curs', id); } catch (e) { /* res */ }
    estat.pestanyes = {}; estat.teDades = false; estat.actual = null; estat.plegats = {};
    $('avisos').innerHTML = '';
    carregaDades().then(function () { if (estat.cursos && estat.cursos.curs) toast('Ara estàs al curs ' + estat.cursos.curs.Curs, 'ok'); });
  }

  /* ================= Suplantació (Fase 5) ================= */
  function pintaSuplantacio(p) {
    var barra = $('barra-suplantacio'), boto = $('boto-suplanta');
    barra.hidden = !p.real;
    if (p.real) {
      barra.innerHTML = '';
      barra.appendChild(el('span', { text: '👁 Estàs actuant com a ' }));
      barra.appendChild(el('strong', { text: p.email }));
      barra.appendChild(el('span', { text: ' (' + p.rols.map(function (r) { return r === 'Cap de departament' && p.departaments.length ? r + ' ' + p.departaments.join(', ') : r; }).join(', ') + ').' }));
      barra.appendChild(el('span', { text: ' Tot el que facis queda al registre amb el teu nom.' }));
      var canvia = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: 'Canvia de persona…' });
      canvia.addEventListener('click', obreSuplantacio);
      if (estat.dirSuplanta) barra.appendChild(canvia);
      var sortir = el('button', { type: 'button', class: 'boto boto-petit', text: 'Torna a ser jo' });
      sortir.addEventListener('click', function () { canviaSuplantacio(null); });
      barra.appendChild(sortir);
    }
    boto.hidden = !(p.real || p.rols.indexOf('Administrador') >= 0) || !!p.real;
  }
  function canviaSuplantacio(email) {
    estat.suplanta = email || null;
    if (email) sessionStorage.setItem(CLAU_SUPLANTA, email); else sessionStorage.removeItem(CLAU_SUPLANTA);
    estat.mode = null; estat.teDades = false;
    carregant(true, email ? 'Entrant com a ' + email + '…' : 'Tornant al teu usuari…');
    api('sessio').then(function () { return carregaDades(); }, function (err) {
      estat.suplanta = null; sessionStorage.removeItem(CLAU_SUPLANTA);
      carregant(false);
      toast(err.message, 'error');
      return carregaDades();
    });
  }
  /** Llista de persones que l'administrador pot suplantar (es desa mentre és ell mateix, per poder canviar de persona). */
  function directoriSuplantacio() {
    if (estat.suplanta && estat.dirSuplanta) return estat.dirSuplanta;
    var persones = {}, ord = [], jo = String((estat.perfil && estat.perfil.email) || '').toLowerCase();
    function p(correu) {
      correu = String(correu || '').trim().toLowerCase();
      if (!/@biada\.net$/.test(correu) || correu === jo) return null;
      if (!persones[correu]) { persones[correu] = { correu: correu, nom: '', acr: '', rols: [], deps: [], carrec: '' }; ord.push(correu); }
      return persones[correu];
    }
    ((estat.pestanyes.Correus || {}).files || []).forEach(function (f) {
      if (f.Actiu === false) return;
      var x = p(f.Correu); if (!x) return;
      if (f.Rol && x.rols.indexOf(f.Rol) < 0) x.rols.push(f.Rol);
      if (f.Departament && x.deps.indexOf(f.Departament) < 0) x.deps.push(f.Departament);
      if (f['Càrrec'] && !x.carrec) x.carrec = f['Càrrec'];
    });
    ((estat.pestanyes.Professorat || {}).files || []).forEach(function (f) {
      if (f.Actiu === false) return;
      var x = p(f['Correu biada']); if (!x) return;
      if (x.rols.indexOf('Professorat') < 0) x.rols.push('Professorat');
      if (!x.nom) x.nom = [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ');
      if (f['Acrònim'] && !x.acr) x.acr = String(f['Acrònim']);
    });
    var llista = ord.map(function (c) { return persones[c]; });
    var pes = { 'Administrador': 0, 'Equip directiu': 1, 'Cap de departament': 2, 'Coordinació': 3, 'Professorat': 4 };
    llista.sort(function (a, b) {
      var pa = Math.min.apply(null, a.rols.map(function (r) { return r in pes ? pes[r] : 9; }).concat([9]));
      var pb = Math.min.apply(null, b.rols.map(function (r) { return r in pes ? pes[r] : 9; }).concat([9]));
      return pa - pb || (a.deps.join() + (a.nom || a.correu)).localeCompare(b.deps.join() + (b.nom || b.correu), 'ca');
    });
    if (!estat.suplanta) estat.dirSuplanta = llista;
    return llista;
  }
  function obreSuplantacio() {
    var persones = directoriSuplantacio();
    // L'administrador de sucre no pot veure l'app com cap administrador (ni de sucre)
    if (estat.perfil && estat.perfil.sucre) persones = persones.filter(function (x) { return x.rols.indexOf('Administrador') < 0 && x.rols.indexOf('Administrador de sucre') < 0; });
    var FILTRES = [['', 'Tothom'], ['Administrador', 'Administració'], ['Equip directiu', 'Equip directiu'], ['Cap de departament', 'Caps de departament'],
      ['Coordinació', 'Coordinació'], ['Professorat', 'Professorat']];
    var filtre = '';
    var fons = el('div', { class: 'modal-fons' });
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca per nom, acrònim, correu, departament o càrrec…' });
    var xips = el('div', { class: 'xips-permis' });
    var llista = el('div', { class: 'llista-persones' });
    function pintaXips() {
      xips.innerHTML = '';
      FILTRES.forEach(function (f) {
        var n = f[0] ? persones.filter(function (x) { return x.rols.indexOf(f[0]) >= 0; }).length : persones.length;
        if (f[0] && !n) return;
        var b = el('button', { type: 'button', class: 'xip-permis' + (filtre === f[0] ? ' actiu' : ''), text: f[1] + ' (' + n + ')' });
        b.addEventListener('click', function () { filtre = f[0]; pintaXips(); pinta(); });
        xips.appendChild(b);
      });
    }
    function pinta() {
      llista.innerHTML = '';
      var n = normalitza(cerca.value.trim()), k = 0;
      persones.forEach(function (x) {
        if (filtre && x.rols.indexOf(filtre) < 0) return;
        var text = [x.nom, x.acr, x.correu, x.carrec, x.deps.join(' '), x.rols.join(' ')].join(' ');
        if (n && normalitza(text).indexOf(n) < 0) return;
        if (++k > 300) return;
        var etiquetes = el('span', { class: 'persona-rols' }, x.rols.map(function (r) {
          return el('span', { class: 'rol-xip rol-' + normalitza(r).replace(/\s+/g, '-'), text: r === 'Cap de departament' && x.deps.length ? 'Cap ' + x.deps.join(', ') : r });
        }));
        var b = el('button', { type: 'button', class: 'persona' }, [
          el('span', {}, [el('strong', { text: x.nom || x.carrec || x.correu }), x.acr ? el('span', { class: 'suau', text: ' · ' + x.acr }) : null]),
          el('span', { class: 'suau', text: x.correu + (x.nom && x.carrec ? ' · ' + x.carrec : '') }),
          etiquetes]);
        b.addEventListener('click', function () { fons.remove(); canviaSuplantacio(x.correu); });
        llista.appendChild(b);
      });
      if (!k) llista.appendChild(el('p', { class: 'buit', text: 'Cap coincidència.' }));
    }
    cerca.addEventListener('input', pinta);
    var tanca = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
    tanca.addEventListener('click', function () { fons.remove(); });
    fons.addEventListener('click', function (ev) { if (ev.target === fons) fons.remove(); });
    fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: 'Veure l\'app com a…' }),
      el('p', { class: 'ajuda', text: 'Pots entrar com qualsevol persona amb accés: administració, equip directiu, caps de departament, coordinació o professorat. Veuràs l\'app exactament com la veu i, si fas canvis, queden al registre amb el teu nom.' }),
      xips, cerca, llista, el('div', { class: 'accions' }, [tanca])]));
    document.body.appendChild(fons);
    pintaXips(); pinta();
    cerca.focus();
  }

  /* ================= Edició simultània i presència (Fase 5) ================= */
  function mostraConflicte(missatge) {
    if (document.querySelector('.modal-conflicte')) return;
    var fons = el('div', { class: 'modal-fons modal-conflicte' });
    var recarrega = el('button', { type: 'button', class: 'boto', text: 'Recarrega les dades' });
    var tanca = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Tanca' });
    recarrega.addEventListener('click', function () {
      fons.remove();
      Array.prototype.forEach.call(document.querySelectorAll('.modal-fons'), function (m) { m.remove(); });
      carregaDades();
    });
    tanca.addEventListener('click', function () { fons.remove(); });
    fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: '⚠ Algú altre ho ha modificat' }), el('p', { text: missatge }),
      el('div', { class: 'accions' }, [recarrega, tanca])]));
    document.body.appendChild(fons);
  }
  var temporitzadorPresencia = null;
  function llocActual() {
    var l = estat.mode || '';
    if (l === 'assignacio' && window.Assignacio && window.Assignacio.depActual) l += ':' + (window.Assignacio.depActual() || '');
    return l;
  }
  function nomLloc(l) {
    var p = String(l || '').split(':');
    var noms = { tauler: 'Tauler', assignacio: 'Assignació', professorat: 'Professorat', carrecs: 'Càrrecs', dades: 'Dades del full', meva: 'Les meves hores', registre: 'Registre' };
    return (noms[p[0]] || p[0]) + (p[1] ? ' ' + p[1] : '');
  }
  function enviaPresencia() {
    if (!estat.token) return;
    api('presencia', { lloc: llocActual(), versions: true }).then(function (r) {
      estat.presencia = r.altres || [];
      pintaPresencia();
      if (r.versions) sincronitza(r.versions);
      if (r.avisos && r.avisos.length) mostraAvisos(r.avisos);
    }, function () {});
  }
  /** Avisos per al cap (p. ex. un altre cap li ha canviat l'aula d'un bloc): es mostren un cop i es marquen com a llegits. */
  var avisosOberts = false;
  function mostraAvisos(l) {
    if (avisosOberts) return;
    avisosOberts = true;
    var fons = el('div', { class: 'modal-fons' }), ok = el('button', { type: 'button', class: 'boto', text: 'D\'acord' });
    var data = function (t) { var d = new Date(t); return d.toLocaleDateString('ca-ES') + ' ' + d.toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' }); };
    fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: '🔔 ' + (l.length === 1 ? 'Tens un avís' : 'Tens ' + l.length + ' avisos') }),
      el('ul', { class: 'llista-avisos' }, l.map(function (a) { return el('li', {}, [el('span', { class: 'suau', text: data(a.t) + ' · ' + a.de + ' · ' + a.dep }), el('div', { text: a.text })]); })),
      el('div', { class: 'accions' }, [el('span', { class: 'espai' }), ok])]));
    ok.addEventListener('click', function () {
      fons.remove(); avisosOberts = false;
      api('avisosLlegits', { t: Math.max.apply(null, l.map(function (a) { return a.t; })) }).catch(function () {});
    });
    document.body.appendChild(fons);
  }
  function pintaPresencia() {
    var c = $('presencia');
    c.innerHTML = '';
    var altres = estat.presencia || [];
    if (!altres.length) { c.hidden = true; return; }
    c.hidden = false;
    var aqui = llocActual();
    c.appendChild(el('span', { class: 'punt-verd' }));
    c.appendChild(el('span', { text: 'També hi ha connectat: ' }));
    altres.forEach(function (x, i) {
      var mateix = x.lloc === aqui && /^assignacio:/.test(aqui);
      c.appendChild(el('span', { class: 'presencia-persona' + (mateix ? ' mateix-lloc' : ''), title: x.email + ' · ' + nomLloc(x.lloc) + (mateix ? ' · és al mateix departament que tu' : ''),
        text: (x.nom || x.email) + (mateix ? ' (aquí mateix)' : '') + (i < altres.length - 1 ? ',' : '') }));
    });
  }
  function iniciaPresencia() {
    aturaPresencia();
    enviaPresencia();
    temporitzadorPresencia = setInterval(function () { if (!document.hidden) enviaPresencia(); }, 25000);
  }
  function aturaPresencia() {
    if (temporitzadorPresencia) clearInterval(temporitzadorPresencia);
    temporitzadorPresencia = null;
    estat.presencia = [];
    if ($('presencia')) $('presencia').hidden = true;
  }

  /**
   * Calaix de l'Editor d'horaris: les pestanyes de dalt (#modes) i la fila d'eines d'Horari s'amaguen cap amunt
   * i tornen a baixar, per sobre de l'horari, quan es passa el ratolí per la capçalera blau marí.
   * calaixEditor(true, nodeEines) l'activa; calaixEditor(false) ho torna tot al seu lloc.
   */
  var CALAIX = { node: null, modesPare: null, modesSeg: null, temps: null };
  function calaixEditor(actiu, eines) {
    var modes = document.getElementById('modes'), barra = document.querySelector('header.barra');
    if (!actiu) {
      if (CALAIX.node) {
        if (CALAIX.modesPare && modes) CALAIX.modesPare.insertBefore(modes, CALAIX.modesSeg);
        CALAIX.node.remove(); CALAIX.node = null;
        document.body.classList.remove('amb-calaix');
      }
      return;
    }
    if (!CALAIX.node) {
      var n = document.createElement('div');
      n.className = 'calaix-editor';
      n.setAttribute('aria-label', 'Pestanyes i eines (passa el ratolí per la capçalera per veure-les)');
      CALAIX.modesPare = modes.parentNode; CALAIX.modesSeg = modes.nextSibling;
      n.appendChild(modes);
      document.body.appendChild(n);
      CALAIX.node = n;
      document.body.classList.add('amb-calaix');
      var mostra = function () { clearTimeout(CALAIX.temps); posa(); n.classList.add('obert'); };
      var amaga = function () {
        clearTimeout(CALAIX.temps);
        CALAIX.temps = setTimeout(function () {
          var a = document.activeElement;
          if (a && a.tagName === 'SELECT' && n.contains(a)) return;   // un desplegable obert no tanca el calaix
          n.classList.remove('obert');
        }, 350);
      };
      var posa = function () {
        if (!barra) return;
        n.style.top = Math.max(0, barra.getBoundingClientRect().bottom) + 'px';
        document.documentElement.style.setProperty('--alt-barra', barra.offsetHeight + 'px');
      };
      if (barra) { barra.addEventListener('mouseenter', function () { if (CALAIX.node) mostra(); }); barra.addEventListener('mouseleave', function () { if (CALAIX.node) amaga(); }); }
      n.addEventListener('mouseenter', mostra);
      n.addEventListener('mouseleave', amaga);
      n.addEventListener('change', function () { setTimeout(function () { if (!n.matches(':hover')) n.classList.remove('obert'); }, 400); });
      window.addEventListener('scroll', function () { if (CALAIX.node) posa(); }, { passive: true });
      posa();
    }
    var vella = CALAIX.node.querySelector('.capcalera-seccio');
    if (vella && vella !== eines) vella.remove();
    if (eines && eines.parentNode !== CALAIX.node) CALAIX.node.appendChild(eines);
  }

  function canviaMode(mode) {
    if (mode !== 'horari') calaixEditor(false);
    estat.mode = mode;
    try { if (mode && mode !== 'buit') sessionStorage.setItem('gho_mode', mode); } catch (e) { /* res */ }
    Array.prototype.forEach.call(document.querySelectorAll('.vista'), function (v) { v.hidden = v.id !== 'vista-' + mode; });
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (b) {
      b.classList.toggle('actiu', b.getAttribute('data-mode') === mode);
    });
    if (mode === 'assignacio' && window.Assignacio) window.Assignacio.pinta();
    if ((mode === 'professorat' || mode === 'carrecs') && window.Gestio) window.Gestio.pinta(mode);
    if (mode === 'tauler' && window.Tauler) window.Tauler.pinta();
    if (mode === 'meva' && window.Meva) window.Meva.pinta();
    if (mode === 'registre' && window.Registre) window.Registre.pinta();
    if (mode === 'horari' && window.Horari) window.Horari.pinta();
    if (mode === 'permisos' && window.Permisos) window.Permisos.pinta();
    if (mode === 'ajuda' && window.Ajuda) window.Ajuda.pinta();
    if (mode === 'cursos' && window.Cursos) window.Cursos.pinta();
    if (mode === 'propostes' && window.Propostes) window.Propostes.pinta();
    if (mode === 'dades' && estat.actual) obreVisor(estat.actual);
    if (estat.token && temporitzadorPresencia) enviaPresencia();
  }

  function obreVisor(nom) {
    if (!nom) return;
    // Pestanyes a demanda (RAs) o carregades sense columnes de control: es demana la pestanya sencera en obrir-la
    if ((!estat.pestanyes[nom] && (estat.aDemanda || []).indexOf(nom) >= 0) || (estat.pestanyes[nom] && estat.pestanyes[nom].parcial)) {
      if ($('vista-dades').hidden) { estat.actual = nom; return; }   // es demanarà quan s'obri "Dades del full"
      carregant(true, 'Carregant ' + nom + '…');
      api('pestanya', { nom: nom }).then(function (r) {
        carregant(false);
        estat.pestanyes[nom] = desplega(r.pestanya);
        var b = document.querySelector('.pestanya[data-pestanya="' + nom + '"] .pestanya-num');
        if (b) b.textContent = String(estat.pestanyes[nom].files.filter(function (f) { return f.Actiu !== false; }).length);
        obreVisor(nom);
      }).catch(function (e) { carregant(false); toast(e.message || String(e), 'error'); });
      return;
    }
    var canvi = estat.actual !== nom;
    estat.actual = nom;
    try { sessionStorage.setItem('gho_pestanya', nom); } catch (e) { /* res */ }
    Array.prototype.forEach.call(document.querySelectorAll('.pestanya'), function (t) {
      t.classList.toggle('activa', t.getAttribute('data-pestanya') === nom);
    });
    $('visor').hidden = false;
    $('visor-titol').textContent = nom;
    if (canvi) { $('visor-cerca').value = ''; $('formulari-nou').hidden = true; }
    var editable = pestanyaEditable(nom);
    $('visor-afegeix').hidden = !editable;
    $('visor-ajuda').hidden = !editable;
    if (!(nom in estat.plegats)) {
      estat.plegats[nom] = {};
      var t = estat.pestanyes[nom];
      if (AGRUPA_PER[nom] && t.files.length > PLEGAT_SI_MES_DE)
        t.files.forEach(function (f) { estat.plegats[nom][clauGrup(nom, f)] = true; });
    }
    pintaTaula();
  }

  function clauGrup(nom, f) {
    var c = AGRUPA_PER[nom];
    return c ? String(f[c] == null || f[c] === '' ? '(sense ' + c.toLowerCase() + ')' : f[c]) : '';
  }

  /* ----- Format de cel·les ----- */
  function textCela(pestanya, col, v) {
    var def = defCol(pestanya, col);
    if (v === true) return '✓';
    if (v === false || v == null || v === '') return '';
    if (def.tipus === 'pct' && typeof v === 'number') return Math.round(v * 100) + ' %';
    if (col === 'Jornada') return NOMS_JORNADA[String(v)] || String(v).replace('.', ',');
    if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
    var m = /^(\d{4})-(\d{2})-(\d{2})(T(\d{2}):(\d{2}))?/.exec(v);
    if (m) return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[5] + ':' + m[6] : '');
    return String(v);
  }
  function textCerca(pestanya, f) {
    return normalitza(Object.keys(f).map(function (c) {
      var def = defCol(pestanya, c), ops = def.ref ? opcionsDe(def) : null;
      var extra = ops && ops.mapa[String(f[c])] ? ' ' + ops.mapa[String(f[c])].etiqueta : '';
      return textCela(pestanya, c, f[c]) + extra;
    }).join(' '));
  }

  function contingutCela(pestanya, f, col) {
    var v = f[col], def = defCol(pestanya, col), txt = textCela(pestanya, col, v);
    var ops = (def.ref || def.llista) ? opcionsDe(def) : null;
    var nodes = [], titol = null, problema = null;
    if (ops && txt && def.ref && !ops.mapa[String(v)]) problema = '"' + v + '" no existeix a ' + def.ref;
    if (ops && ops.mapa[String(v)] && ops.mapa[String(v)].etiqueta) titol = ops.mapa[String(v)].etiqueta;
    if (pestanya === 'Càrrecs' && col === 'Docent' && !v && f['Text original'])
      problema = '"' + f['Text original'] + '" no coincideix amb cap docent';

    if (def.tipus === 'bool') {
      nodes.push(el('span', { class: 'casella' + (v === true ? ' marcada' : ''), 'aria-label': v === true ? 'Sí' : 'No' }));
    } else if (txt && COLS_ETIQUETA.indexOf(col) >= 0) {
      var c = color(col === 'Jornada' ? 'j' + v : v);
      var x = el('span', { class: 'xip', text: txt });
      x.style.background = c.fons; x.style.color = c.text; x.style.borderColor = c.vora;
      nodes.push(x);
    } else {
      nodes.push(document.createTextNode(txt));
    }
    if (problema) nodes.push(el('span', { class: 'alerta-cela', title: problema, text: '⚠' }));
    if (col === 'Docent' && esDerivada(pestanya, f)) {
      nodes.unshift(el('span', { class: 'herencia', text: '⤷ ' }));
      titol = 'Hereta el docent de la plaça ' + f['Plaça mare'] + '. Per canviar-lo, canvia la plaça mare.' + (titol ? ' (' + titol + ')' : '');
    }
    return { nodes: nodes, titol: problema || titol };
  }

  /* ----- Taula ----- */
  function pintaTaula() {
    var nom = estat.actual, t = estat.pestanyes[nom];
    if (!t) return;
    var contenidor = document.querySelector('.taula-contenidor'), scroll = contenidor.scrollTop;
    var cerca = normalitza($('visor-cerca').value.trim());
    var cols = columnesOrdenades(t);
    var teActiu = t.columnes.indexOf('Actiu') >= 0;
    var files = t.files.filter(function (f) {
      if (teActiu && f.Actiu === false && !estat.inactius) return false;
      return !cerca || textCerca(nom, f).indexOf(cerca) >= 0;
    });
    var inactius = teActiu ? t.files.filter(function (f) { return f.Actiu === false; }).length : 0;
    $('visor-info').textContent = (cerca ? files.length + ' de ' + t.files.length : files.length) + ' files'
      + (inactius && !estat.inactius ? ' · ' + inactius + ' inactives amagades' : '');
    $('visor-inactius').parentNode.hidden = !teActiu;
    $('visor-plega').hidden = !AGRUPA_PER[nom];
    if (AGRUPA_PER[nom] && estat.plegats[nom]) {
      var obert = t.files.some(function (f) { return !estat.plegats[nom][clauGrup(nom, f)]; });
      $('visor-plega').textContent = obert ? '▸ Plega-ho tot' : '▾ Desplega-ho tot';
    }

    var taula = $('visor-taula'); taula.innerHTML = '';
    var editable = pestanyaEditable(nom);
    taula.classList.toggle('editable', editable);
    taula.appendChild(el('thead', {}, [el('tr', {}, cols.map(function (c) {
      return el('th', { class: (COLS_FINAL.indexOf(c) >= 0 ? 'ctrl' : '') + (COLS_NO_EDITABLES.indexOf(c) >= 0 ? '' : ''), text: c });
    }))]));

    var grups = [], perGrup = {};
    files.forEach(function (f) {
      var g = clauGrup(nom, f);
      if (!perGrup[g]) { perGrup[g] = []; grups.push(g); }
      perGrup[g].push(f);
    });
    if (AGRUPA_PER[nom]) grups.sort(function (a, b) { return a.localeCompare(b, 'ca'); });

    var tbody = el('tbody'), pintades = 0, tallat = false;
    grups.forEach(function (g) {
      var plegat = !cerca && estat.plegats[nom] && estat.plegats[nom][g];
      if (AGRUPA_PER[nom]) {
        var defG = defCol(nom, AGRUPA_PER[nom]), opsG = (defG.ref || defG.llista) ? opcionsDe(defG) : null;
        var nomG = opsG && opsG.mapa[g] && opsG.mapa[g].etiqueta ? opsG.mapa[g].etiqueta : '';
        var cg = color(AGRUPA_PER[nom] === 'Jornada' ? 'j' + g : g);
        var marca = el('span', { class: 'xip', text: g });
        marca.style.background = cg.fons; marca.style.color = cg.text; marca.style.borderColor = cg.vora;
        var cap = el('tr', { class: 'fila-grup' + (plegat ? ' plegat' : '') }, [el('td', { colspan: String(cols.length) }, [
          el('span', { class: 'fletxa', text: plegat ? '▸' : '▾' }), marca,
          nomG ? el('span', { class: 'grup-nom', text: nomG }) : null,
          el('span', { class: 'grup-num', text: perGrup[g].length + (perGrup[g].length === 1 ? ' fila' : ' files') })
        ])]);
        cap.addEventListener('click', function () {
          estat.plegats[nom][g] = !estat.plegats[nom][g];
          pintaTaula();
        });
        tbody.appendChild(cap);
      }
      if (plegat) return;
      perGrup[g].forEach(function (f) {
        if (pintades >= MAX_FILES) { tallat = true; return; }
        pintades++;
        tbody.appendChild(filaHtml(nom, f, cols));
      });
    });
    if (tallat) tbody.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), class: 'nota', text: 'Es mostren les primeres ' + MAX_FILES + ' files. Fes servir el cercador o plega grups per veure la resta.' })]));
    if (!files.length) tbody.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), class: 'nota', text: 'No hi ha cap fila que coincideixi.' })]));
    taula.appendChild(tbody);
    contenidor.scrollTop = scroll;
  }

  function filaHtml(nom, f, cols) {
    var protegida = filaProtegida(nom, f);
    var tr = el('tr', { class: (f.Actiu === false ? 'inactiva ' : '') + (protegida ? 'protegida' : ''), 'data-id': f.ID == null ? '' : String(f.ID) });
    cols.forEach(function (c) {
      var cont = contingutCela(nom, f, c), def = defCol(nom, c);
      var classes = [];
      if (COLS_FINAL.indexOf(c) >= 0) classes.push('ctrl');
      if ((def.tipus === 'num' || def.tipus === 'pct') && COLS_ETIQUETA.indexOf(c) < 0) classes.push('num');
      if (c === 'ID') classes.push('id');
      var pot = celaEditable(nom, f, c);
      if (pot) classes.push('pot-editar');
      var td = el('td', { class: classes.join(' '), title: cont.titol }, cont.nodes);
      if (c === 'ID' && protegida) td.appendChild(el('span', { class: 'cadenat', title: 'Només es pot modificar directament al full', text: '🔒' }));
      if (pot) td.addEventListener('click', function () { editaCela(td, nom, f, c); });
      tr.appendChild(td);
    });
    return tr;
  }

  /* ================= Edició ================= */
  /** Crea el control d'entrada adequat per a una columna. */
  function controlPer(pestanya, col, valor) {
    var def = defCol(pestanya, col), inp;
    if (def.tipus === 'bool') {
      inp = el('input', { type: 'checkbox' });
      inp.checked = valor === true;
      return inp;
    }
    if (def.ref || def.llista) {
      var ops = opcionsDe(def), o = ops.mapa[String(valor == null ? '' : valor)];
      inp = el('input', { type: 'text', list: datalistPer(def), autocomplete: 'off', placeholder: 'Escriu per cercar…' });
      inp.value = valor == null || valor === '' ? '' : (o && o.etiqueta ? o.valor + ' · ' + o.etiqueta : String(valor));
      // Amb un valor escrit, el navegador només suggereix les opcions que hi coincideixen.
      // En entrar-hi, el valor passa a ser el text de fons perquè es vegin totes les opcions.
      var original = inp.value;
      if (original) {
        inp.placeholder = original;
        inp.value = '';
        inp.dataset.intacte = '1';
        inp.dataset.original = original;
      }
      inp.addEventListener('input', function () { inp.dataset.intacte = ''; });
      return inp;
    }
    if (def.tipus === 'num' || def.tipus === 'pct') {
      inp = el('input', { type: 'number', step: 'any', min: String(def.min || 0) });
      inp.value = valor === '' || valor == null ? '' : (def.tipus === 'pct' ? Math.round(valor * 10000) / 100 : valor);
      return inp;
    }
    if (def.tipus === 'data') {
      inp = el('input', { type: 'date' });
      inp.value = valor ? String(valor).slice(0, 10) : '';
      return inp;
    }
    inp = el('input', { type: 'text' });
    inp.value = valor == null ? '' : String(valor);
    return inp;
  }

  /** Converteix el que hi ha al control al valor que s'envia; llança error si no és vàlid. */
  function valorDe(pestanya, col, inp) {
    var def = defCol(pestanya, col);
    if (def.tipus === 'bool') return inp.checked;
    var raw = inp.value.trim();
    if (!raw && inp.dataset && inp.dataset.intacte === '1') raw = inp.dataset.original;
    if (def.ref || def.llista) {
      if (!raw) return '';
      var codi = raw.split(' · ')[0].trim(), ops = opcionsDe(def);
      if (def.llista === 'Jornada') codi = codi.replace(',', '.');
      var obert = def.obert || def.llista === 'Torn';
      if (!ops.mapa[codi] && obert) {
        var igual = ops.filter(function (o) { return normalitza(o.valor) === normalitza(raw); })[0];
        return igual ? igual.valor : raw;
      }
      if (!ops.mapa[codi]) {
        var cands = ops.filter(function (o) { return normalitza(o.valor + ' ' + o.etiqueta).indexOf(normalitza(raw)) >= 0; });
        if (cands.length === 1) return cands[0].valor;
        throw new Error(col + ': tria una opció de la llista' + (cands.length > 1 ? ' (n\'hi ha ' + cands.length + ' que coincideixen)' : '') + '.');
      }
      return codi;
    }
    if (def.tipus === 'num' || def.tipus === 'pct') {
      if (raw === '') return '';
      var n = Number(raw.replace(',', '.'));
      if (isNaN(n)) throw new Error(col + ': ha de ser un número.');
      if (n < (def.min || 0)) throw new Error(col + ': ha de ser ≥ ' + (def.min || 0) + '.');
      return def.tipus === 'pct' ? n / 100 : n;
    }
    return raw;
  }

  function iguals(a, b) {
    if ((a === '' || a == null) && (b === '' || b == null)) return true;
    if (a === '' || a == null || b === '' || b == null) return false;
    if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
    return String(a) === String(b);
  }

  function editaCela(td, nom, f, col) {
    if (estat.editant || td.classList.contains('desant')) return;
    var def = defCol(nom, col);
    if (def.tipus === 'bool') { desa(td, nom, f, col, f[col] !== true); return; }
    estat.editant = td;
    var inp = controlPer(nom, col, f[col]);
    inp.className = 'editor';
    td.innerHTML = '';
    td.classList.add('editant');
    td.appendChild(inp);
    inp.focus();
    var acabat = false;
    function tanca() { acabat = true; estat.editant = null; td.classList.remove('editant'); }
    function cancel() { if (acabat) return; tanca(); pintaTaula(); }
    function commit() {
      if (acabat) return;
      var v;
      try { v = valorDe(nom, col, inp); }
      catch (e) { toast(e.message, 'error'); inp.focus(); return; }
      tanca();
      if (iguals(v, f[col])) { pintaTaula(); return; }
      desa(td, nom, f, col, v);
    }
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commit(); }
      else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    });
    inp.addEventListener('blur', function () { setTimeout(function () { if (!acabat && document.activeElement !== inp) commit(); }, 120); });
  }

  function desa(td, nom, f, col, valor) {
    td.classList.add('desant');
    var canvis = {}; canvis[col] = valor;
    api('desa', { pestanya: nom, id: f.ID, versio: f['Versió'], canvis: canvis }).then(function (r) {
      substitueixFila(nom, f, r.fila);
      (r.altres || []).forEach(function (nova) {
        var vella = estat.pestanyes[nom].files.filter(function (x) { return String(x.ID) === String(nova.ID); })[0];
        if (vella) substitueixFila(nom, vella, nova);
      });
      toast(r.canviades && r.canviades.length
        ? 'Desat: ' + col + (r.altres && r.altres.length ? ' · també s\'han actualitzat ' + r.altres.length + ' places que en depenen' : '')
        : 'Sense canvis');
      pintaTaula();
    }).catch(function (err) {
      td.classList.remove('desant');
      if (errorSessio(err)) return;
      toast(err.message, 'error');
      pintaTaula();
    });
  }

  function substitueixFila(nom, vella, nova) {
    var t = estat.pestanyes[nom];
    if (!nova) return;
    var i = t.files.indexOf(vella);
    var neta = {};
    Object.keys(nova).forEach(function (c) {   // columna nova al full (no les de control, que no es carreguen)
      if (t.columnes.indexOf(c) < 0 && !/^_/.test(c) && ['Darrera modificació', 'Modificat per', 'Versió'].indexOf(c) < 0) t.columnes.push(c);
    });
    t.columnes.forEach(function (c) { neta[c] = nova[c]; });
    if (i >= 0) t.files[i] = neta; else t.files.push(neta);
    estat.opcions = {};                       // les llistes de desplegables poden haver canviat
    $('opcions-llistes').innerHTML = '';
    var b = document.querySelector('.pestanya[data-pestanya="' + nom + '"] .pestanya-num');
    if (b) b.textContent = String(t.files.filter(function (f) { return f.Actiu !== false; }).length);
  }

  /* ----- Fila nova ----- */
  var AMB_ID_AUTOMATIC = ['Professorat', 'Professorat no actiu', 'Càrrecs', 'Correus', 'Blocs', 'Mòduls', 'Mòduls per grup', 'RAs'];

  function obreFormulariNou() {
    var nom = estat.actual, t = estat.pestanyes[nom], form = $('formulari-nou');
    if (!form.hidden) { form.hidden = true; return; }
    form.innerHTML = '';
    var controls = {};
    var cols = columnesOrdenades(t).filter(function (c) { return COLS_NO_EDITABLES.indexOf(c) < 0 || c === 'ID'; });
    cols.forEach(function (c) {
      var def = defCol(nom, c), inp;
      if (c === 'ID') {
        inp = el('input', { type: 'text', placeholder: AMB_ID_AUTOMATIC.indexOf(nom) >= 0 ? 'automàtic' : 'obligatori' });
      } else {
        inp = controlPer(nom, c, c === 'Actiu' ? true : '');
      }
      if (nom === 'Correus' && c === 'Rol') inp.placeholder = 'Coordinació o Cap de departament';
      controls[c] = inp;
      var lab = el('label', { class: 'camp' + (def.tipus === 'bool' ? ' camp-bool' : '') }, [el('span', { text: c }), inp]);
      form.appendChild(lab);
    });
    var accions = el('div', { class: 'accions' }, [
      el('button', { type: 'submit', class: 'boto boto-petit', text: 'Desa la fila nova' }),
      el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: 'Cancel·la' })
    ]);
    accions.lastChild.addEventListener('click', function () { form.hidden = true; });
    form.appendChild(accions);
    form.onsubmit = function (e) {
      e.preventDefault();
      var valors = {};
      try {
        Object.keys(controls).forEach(function (c) {
          if (c === 'ID') { if (controls.ID.value.trim()) valors.ID = controls.ID.value.trim(); return; }
          var v = valorDe(nom, c, controls[c]);
          if (v !== '' || defCol(nom, c).tipus === 'bool') valors[c] = v;
        });
      } catch (err) { toast(err.message, 'error'); return; }
      carregant(true, 'Desant…');
      api('afegeix', { pestanya: nom, valors: valors }).then(function (r) {
        carregant(false);
        substitueixFila(nom, null, r.fila);
        form.hidden = true;
        toast('Fila nova desada: ' + (r.fila && r.fila.ID));
        if (estat.plegats[nom]) estat.plegats[nom][clauGrup(nom, r.fila)] = false;
        pintaTaula();
      }).catch(function (err) {
        carregant(false);
        if (!errorSessio(err)) toast(err.message, 'error');
      });
    };
    form.hidden = false;
    var primer = form.querySelector('input:not([type=checkbox])');
    if (primer) primer.focus();
  }

  /* ================= Utilitats compartides amb assignacio.js ================= */
  /** Substitucions on el substitut hereta l'acrònim: acrònim del titular → fila de Professorat del substitut (si n'hi ha d'activa). */
  function substitutsActius() {
    var subs = ((estat.pestanyes.Substitucions || {}).files) || [], prof = ((estat.pestanyes.Professorat || {}).files) || [], perId = {}, out = {};
    if (!subs.length) return out;
    prof.forEach(function (f) { perId[String(f.ID)] = f; });
    subs.forEach(function (s) {
      if (s.Actiu === false || s.Estat === 'Tancada' || !/^DOC-/.test(String(s.Substitut || ''))) return;
      var f = perId[String(s.Substitut)];
      if (f && s.Titular) out[String(s.Titular)] = f;
    });
    return out;
  }
  function nomSubstitut(acr) { var f = substitutsActius()[String(acr)]; return f ? [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ') : null; }

  window.App = {
    substitutsActius: substitutsActius, nomSubstitut: nomSubstitut, desplega: desplega, calaixEditor: calaixEditor,
    estat: estat, api: api, el: el, toast: toast, normalitza: normalitza, color: color,
    carregant: carregant, errorSessio: errorSessio, opcionsDe: opcionsDe, etiquetaRef: etiquetaRef,
    substitueixFila: substitueixFila, canviaMode: canviaMode, presencia: function () { if (temporitzadorPresencia) enviaPresencia(); }, refrescaDades: function () { if (estat.actual) pintaTaula(); },
    canviaCurs: canviaCurs, pintaCurs: pintaCurs, ESTATS_CURS: ESTATS_CURS, estatCurs: estatCurs, faseCurs: faseCurs,
    apiDirecta: function (a, p) { return apiReal(a, p); }, recarregaPestanyes: recarregaPestanyes, repinta: repinta, ocupat: ocupat, pintaComptePropostes: pintaComptePropostes, calProposta: calProposta, recarregaDades: function () { return carregaDades(); }
  };

  /* ================= Esdeveniments ================= */
  document.addEventListener('DOMContentLoaded', function () {
    $('boto-sortir').addEventListener('click', function () { surt(''); });
    $('boto-suplanta').addEventListener('click', obreSuplantacio);
    $('boto-recarregar').addEventListener('click', function () { carregaDades(); });
    var temps = null;
    $('visor-cerca').addEventListener('input', function () { clearTimeout(temps); temps = setTimeout(pintaTaula, 150); });
    $('visor-inactius').addEventListener('change', function () { estat.inactius = this.checked; pintaTaula(); });
    $('visor-afegeix').addEventListener('click', obreFormulariNou);
    Array.prototype.forEach.call(document.querySelectorAll('.mode'), function (b) {
      b.addEventListener('click', function () { canviaMode(b.getAttribute('data-mode')); });
    });
    $('visor-plega').addEventListener('click', function () {
      var nom = estat.actual, t = estat.pestanyes[nom];
      if (!t) return;
      estat.plegats[nom] = estat.plegats[nom] || {};
      var algunObert = t.files.some(function (f) { return !estat.plegats[nom][clauGrup(nom, f)]; });
      t.files.forEach(function (f) { estat.plegats[nom][clauGrup(nom, f)] = algunObert; });
      pintaTaula();
    });
    iniciaGoogle();
  });
})();
