/* Gestió d'Horaris · Administrador de sucre.
 * Qui té el rol «Administrador de sucre» veu l'app com l'administrador (sense dades personals) i pot fer canvis,
 * però cap canvi arriba al full: l'app el simula només a la seva pantalla i, un minut després de l'últim canvi
 * (o quan prem «Desfés ara»), torna a carregar les dades reals. El servidor, a més, rebutja qualsevol escriptura. */
(function () {
  'use strict';

  var SEGONS = 60;
  var A = null, restant = 0, rellotge = null, caixa = null, comptador = null, canvis = 0;

  function el(t, a, c) { return window.App.el(t, a, c); }
  function copia(o) { var c = {}; Object.keys(o || {}).forEach(function (k) { c[k] = o[k]; }); return c; }
  function taula(nom) { return (A.estat.pestanyes[nom] = A.estat.pestanyes[nom] || { columnes: ['ID'], files: [] }); }
  function troba(nom, id) { return taula(nom).files.filter(function (f) { return String(f.ID) === String(id); })[0] || null; }
  function compacta(nom) {
    var t = taula(nom), cols = t.columnes;
    return { columnes: cols, valors: t.files.map(function (f) { return cols.map(function (c) { return f[c] === undefined ? '' : f[c]; }); }) };
  }
  function ara() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  function marca(f) {
    f['Versió'] = (Number(f['Versió']) || 0) + 1;
    f['Darrera modificació'] = ara();
    f['Modificat per'] = (TEMPORAL ? '' : '🍬 ') + ((A.estat.perfil && A.estat.perfil.email) || '');
    return f;
  }
  /** ID nou amb el mateix prefix que els que ja hi ha (DOC-0147, BLO-1057…). */
  var TEMPORAL = false, nTemporal = 0;
  function idNou(nom, prefix) {
    if (TEMPORAL) return 'NOU-' + (++nTemporal);          // desar en segon pla: el servidor hi posarà l'ID de debò
    var max = 0, pre = prefix;
    taula(nom).files.forEach(function (f) {
      var m = String(f.ID || '').match(/^(.*?)(\d+)$/);
      if (!m) return;
      if (!pre) pre = m[1];
      if (m[1] === pre) max = Math.max(max, Number(m[2]));
    });
    pre = pre || 'ID-';
    return pre + String(max + 1).padStart(4, '0');
  }
  function modifica(nom, id, canvis) {
    var f = troba(nom, id);
    if (!f) throw new Error('No trobo ' + id + ' a ' + nom + '.');
    var n = copia(f);
    Object.keys(canvis || {}).forEach(function (k) { if (k !== 'id' && k !== 'versio') n[k] = canvis[k]; });
    return marca(n);
  }
  /** Les accions que modifiquen una pestanya sencera l'han de canviar al moment (el servidor retorna la pestanya). */
  function substitueix(nom, nova) {
    var t = taula(nom), i = t.files.indexOf(troba(nom, nova.ID));
    if (i >= 0) t.files[i] = nova; else t.files.push(nova);
  }

  var SIMULA = {
    desa: function (p) { return { fila: modifica(p.pestanya, p.id, p.canvis), canviades: Object.keys(p.canvis || {}), altres: [] }; },
    afegeix: function (p) {
      var f = copia(p.valors); f.ID = f.ID || idNou(p.pestanya); if (f.Actiu === undefined) f.Actiu = true; f['Versió'] = 0;
      return { fila: marca(f) };
    },
    esborraFila: function (p) { return { esborrat: String(p.id) }; },
    desaBloc: function (p) {
      if (p.id) return { bloc: modifica('Blocs', p.id, p.bloc) };
      var b = copia(p.bloc); b.ID = idNou('Blocs', 'BLO-'); b.Actiu = true; b['Versió'] = 0;
      return { bloc: marca(b) };
    },
    esborraBloc: function (p) { return { esborrat: p.id }; },
    desaHoraris: function (p) { return { blocs: (p.canvis || []).map(function (c) { return modifica('Blocs', c.id, c); }) }; },
    desaSessions: function (p) {
      return { sessions: (p.canvis || []).map(function (c) {
        if (c.id && troba('Altres sessions', c.id)) return modifica('Altres sessions', c.id, c);
        var s = copia(c); delete s.id; s.ID = idNou('Altres sessions', 'SES-'); s.Actiu = true; s['Versió'] = 0;
        return marca(s);
      }) };
    },
    desaDisponibilitat: function (p) {
      (p.canvis || []).forEach(function (c) {
        var f = c.id ? troba('Disponibilitat', c.id) : null;
        if (c.esborra) { var t = taula('Disponibilitat'); if (f) t.files.splice(t.files.indexOf(f), 1); return; }
        if (f) substitueix('Disponibilitat', modifica('Disponibilitat', c.id, c));
        else { var n = copia(c); delete n.id; n.ID = idNou('Disponibilitat', 'DIS-'); n.Actiu = true; taula('Disponibilitat').files.push(marca(n)); }
      });
      return { pestanya: compacta('Disponibilitat') };
    },
    estatDepartament: function (p) {
      var c = {};
      if ('publicat' in p) c['Publicat al professorat'] = p.publicat;
      if ('bloquejat' in p) c['Edició bloquejada'] = p.bloquejat;
      return { departament: modifica('Departaments', p.departament, c) };
    },
    publicaHorari: function (p) {
      var c = { 'Horari publicat': p.publicat === true };
      if (p.publicat === true) c['Publicat al professorat'] = true;
      return { departament: modifica('Departaments', p.departament, c) };
    },
    desaPermis: function (p) {
      var c = {};
      if ('arees' in p) c["Permisos d'edició"] = (p.arees || []).join('; ');
      if ('bloquejat' in p) c['Edició bloquejada'] = p.bloquejat;
      return { fila: modifica('Correus', p.id, c) };
    },
    desaHorariVisible: function (p) {
      var acr = {}; (p.acronims || []).forEach(function (a) { acr[a] = true; });
      var n = 0;
      taula('Professorat').files.forEach(function (f, i, l) {
        if (!acr[f['Acrònim']]) return;
        var nova = copia(f); nova['Horari visible'] = p.visible === true; l[i] = marca(nova); n++;
      });
      return { acronims: Object.keys(acr), visible: p.visible === true, canviats: n };
    },
    // Registre: es pot provar de desfer, però no es desfà res (ni al full ni a la pantalla)
    desfes: function (p) {
      var n = (p.files || []).length;
      return { fets: 0, resultats: (p.files || []).map(function (f) {
        return { ok: false, accio: 'Desfer', pestanya: 'Registre', id: 'fila ' + f, motiu: '🍬 Administrador de sucre: només és una prova, no s\'ha desfet res.' };
      }), sucre: n };
    },
    desaContinuitat: function (p) {
      var acr = {}; (p.acronims || []).forEach(function (a) { acr[a] = true; });
      var t = taula('Professorat');
      if (t.columnes.indexOf('Continuïtat') < 0) t.columnes.push('Continuïtat');
      t.files.forEach(function (f, i, l) { if (acr[f['Acrònim']]) { var n = copia(f); n['Continuïtat'] = p.valor; l[i] = marca(n); } });
      return { pestanya: compacta('Professorat') };
    }
  };

  function esLectura(accio) {
    return ['sessio', 'dades', 'pestanya', 'registre', 'presencia', 'cursos', 'propostes'].indexOf(accio) >= 0;
  }

  /** Crida des de App.api quan l'usuari és administrador de sucre. Retorna una promesa com la del servidor. */
  function simula(accio, params) {
    A = window.App;
    var mode = (A.estat.permisos && A.estat.permisos.sucreMode) || 'Edita';
    if (mode !== 'Edita') return Promise.reject(new Error('🍬 Només pots consultar: l\'administrador t\'ha posat en mode «' + mode + '».'));
    var fn = SIMULA[accio];
    if (!fn) {
      var e = new Error('🍬 Mode sucre: «' + accio + '» no es pot provar (treballa directament al servidor).');
      return Promise.reject(e);
    }
    try {
      var r = fn(params || {});
      canvis++;
      reinicia();
      return new Promise(function (ok) { setTimeout(function () { ok(r); }, 120); });
    } catch (err) { return Promise.reject(err); }
  }

  /* ---------- Compte enrere ---------- */
  function format(s) { return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function pintaCaixa() {
    if (!caixa) {
      comptador = el('strong', { class: 'sucre-temps' });
      var b = el('button', { type: 'button', class: 'sucre-boto', text: 'Desfés ara' });
      b.addEventListener('click', desfes);
      caixa = el('div', { class: 'sucre-caixa', role: 'status' }, [
        el('div', {}, [el('span', { class: 'sucre-icona', text: '🍬' }), el('span', { class: 'sucre-text' }), ' · es desfan en ', comptador]),
        b
      ]);
      document.body.appendChild(caixa);
    }
    caixa.querySelector('.sucre-text').textContent = canvis === 1 ? '1 canvi de prova' : canvis + ' canvis de prova';
    comptador.textContent = format(restant);
    caixa.hidden = false;
  }
  function reinicia() {
    restant = SEGONS;
    pintaCaixa();
    if (rellotge) clearInterval(rellotge);
    rellotge = setInterval(function () {
      restant--;
      if (restant <= 0) { desfes(); return; }
      comptador.textContent = format(restant);
      caixa.classList.toggle('poc', restant <= 10);
    }, 1000);
  }
  function desfes() {
    if (rellotge) { clearInterval(rellotge); rellotge = null; }
    if (caixa) { caixa.hidden = true; caixa.classList.remove('poc'); }
    if (!canvis) return;
    canvis = 0;
    A = window.App;
    A.toast('🍬 Canvis de prova desfets: tornen les dades reals', 'ok');
    A.recarregaDades().then(function () {
      var actiu = document.querySelector('.mode.actiu');
      if (actiu) actiu.click();                      // torna a pintar la pantalla amb les dades reals
    });
  }

  /** Per desar en segon pla (cua.js): fa el canvi només a la pantalla i en retorna la resposta com la del servidor. */
  function simulaLocal(accio, params) {
    A = window.App;
    if (!SIMULA[accio]) return null;
    TEMPORAL = true;
    try { return SIMULA[accio](params || {}); } finally { TEMPORAL = false; }
  }
  window.Sucre = { simula: simula, esLectura: esLectura, desfes: desfes, simulaLocal: simulaLocal, potSimular: function (a) { return !!SIMULA[a]; } };
})();
