/* Gestió d'Horaris · Desar en segon pla.
 * Els canvis habituals (desar una cel·la, crear o moure un bloc, sessions, disponibilitat, publicar…) es fan
 * a la pantalla al moment i s'envien al servidor en cua, un darrere l'altre i en ordre. Mentrestant es pot
 * continuar treballant. Quan la cua es buida, es tornen a llegir les pestanyes tocades perquè la pantalla
 * quedi exactament igual que el full (IDs nous, versions, canvis en cascada…).
 * Si un canvi falla, s'avisa i la relectura final torna la pantalla al que diu el full. */
(function () {
  'use strict';

  var A = null, cua = [], enMarxa = false, pausada = false, correuPausa = '', errors = [], tocades = {}, mapaIds = {}, chip = null, tempsOk = null, reintents = 0;
  var OPTIMISTES = ['desa', 'afegeix', 'esborraFila', 'desaBloc', 'esborraBloc', 'desaHoraris', 'desaSessions', 'desaDisponibilitat',
    'estatDepartament', 'publicaHorari', 'desaContinuitat'];
  var PESTANYES = {
    desa: function (p) { return p.pestanya === 'Professorat' && p.canvis && 'Situació' in p.canvis ? ['Professorat', 'Dotacions'] : [p.pestanya]; }, afegeix: function (p) { return [p.pestanya]; }, esborraFila: function (p) { return [p.pestanya]; },
    desaBloc: function () { return ['Blocs']; }, esborraBloc: function () { return ['Blocs']; },
    desaHoraris: function (p) { return ['Blocs'].concat(p._sessions && p._sessions.length ? ['Altres sessions'] : []); },
    desaSessions: function () { return ['Altres sessions']; }, desaDisponibilitat: function () { return ['Disponibilitat']; },
    estatDepartament: function () { return ['Departaments']; }, publicaHorari: function () { return ['Departaments']; },
    desaContinuitat: function () { return ['Professorat']; }
  };
  var NOMS = { desa: 'canvi', afegeix: 'fila nova', esborraFila: 'esborrar una fila', desaBloc: 'bloc', esborraBloc: 'esborrar un bloc',
    desaHoraris: 'canvi d\'horari', desaSessions: 'sessions', desaDisponibilitat: 'disponibilitat', estatDepartament: 'estat del departament',
    publicaHorari: 'publicar l\'horari', desaContinuitat: 'continuïtat' };

  function potEncuar(accio) { return OPTIMISTES.indexOf(accio) >= 0 && !!window.Sucre && window.Sucre.potSimular(accio); }

  /** Fa el canvi a la pantalla i l'encua. Retorna la resposta simulada, o null si no es pot fer a la pantalla (s'envia directament). */
  function encua(accio, params) {
    A = window.App;
    var r;
    try { r = window.Sucre.simulaLocal(accio, params); } catch (e) { return null; }
    if (!r) return null;
    cua.push({ accio: accio, params: JSON.parse(JSON.stringify(params || {})), local: r });
    (PESTANYES[accio](params || {}) || []).forEach(function (n) { if (n) tocades[n] = true; });
    pintaChip();
    setTimeout(seguent, 0);
    return Promise.resolve(r);
  }

  /** Substitueix els IDs provisionals (NOU-n) pels de debò en els paràmetres pendents i a la pantalla. */
  function reescriu(v) {
    if (typeof v === 'string') return mapaIds[v] || v;
    if (Array.isArray(v)) return v.map(reescriu);
    if (v && typeof v === 'object') { var o = {}; Object.keys(v).forEach(function (k) { o[k] = reescriu(v[k]); }); return o; }
    return v;
  }
  function apuntaId(provisional, real, nom) {
    if (!provisional || !real || provisional === real || !/^NOU-/.test(provisional)) return;
    mapaIds[provisional] = real;
    var t = A.estat.pestanyes[nom];
    if (t) t.files.forEach(function (f) { if (f.ID === provisional) f.ID = real; });
  }
  function apuntaIds(item, resp) {
    if (!resp) return;
    var l = item.local;
    if (item.accio === 'afegeix' && l.fila && resp.fila) apuntaId(l.fila.ID, resp.fila.ID, item.params.pestanya);
    if (item.accio === 'desaBloc' && l.bloc && resp.bloc) apuntaId(l.bloc.ID, resp.bloc.ID, 'Blocs');
    if (item.accio === 'desaSessions' && l.sessions && resp.sessions) l.sessions.forEach(function (s, i) { if (resp.sessions[i]) apuntaId(s.ID, resp.sessions[i].ID, 'Altres sessions'); });
    if (item.accio === 'desaHoraris' && resp.sessions && resp.sessions.sessions && item.params._sessions) {
      (item.params._sessions || []).forEach(function (s, i) { var r = resp.sessions.sessions[i]; if (r && s.id && /^NOU-/.test(s.id)) apuntaId(s.id, r.ID, 'Altres sessions'); });
    }
  }

  function seguent() {
    A = window.App;
    if (enMarxa || pausada) return;
    if (!cua.length) { acaba(); return; }
    enMarxa = true;
    var item = cua[0];
    var params = reescriu(item.params);
    // Un ID provisional que encara no té ID de debò: el canvi depèn d'una creació que ha fallat
    if (JSON.stringify(params).indexOf('"NOU-') >= 0 && item.accio !== 'afegeix' && item.accio !== 'desaBloc') {
      cua.shift(); enMarxa = false;
      errors.push({ accio: item.accio, missatge: 'depenia d\'un element nou que no s\'ha pogut crear' });
      pintaChip(); seguent(); return;
    }
    var fresques = A.estat.dadesFresques || Promise.resolve();
    // Si la càrrega de dades o el servidor no responen, no ens quedem penjats: al cap d'una estona es torna a provar
    var limit = function (p, ms, motiu) {
      return Promise.race([p, new Promise(function (ok, ko) { setTimeout(function () { var e = new Error(motiu); e.xarxa = true; e.temps = true; ko(e); }, ms); })]);
    };
    limit(fresques.catch(function () {}), 30000, 'La càrrega de dades triga massa').catch(function () {})
      .then(function () { return limit(A.apiDirecta(item.accio, params), 90000, 'El servidor no respon'); }).then(function (resp) {
      reintents = 0;
      try { apuntaIds(item, resp); } catch (e) { /* els IDs es corregiran en recarregar */ }
      cua.shift(); enMarxa = false;
      try { pintaChip(); } catch (e) { /* res */ }
      if (item.resol) { try { item.resol(resp); } catch (e) { /* la pantalla ja es repintarà */ } }
      seguent();
    }).catch(function (err) {
      enMarxa = false;
      err = err || new Error('Error desconegut');
      // Una fila nova no es torna a enviar per temps (es podria crear dues vegades); la resta de canvis sí (escriuen el mateix valor)
      if (err.xarxa && reintents < 6 && !(err.temps && item.accio === 'afegeix')) {             // sense connexió: es torna a provar al cap d'una estona
        reintents++;
        pintaChip(err.temps ? 'El servidor triga: es tornarà a provar…' : 'Sense connexió: es tornarà a provar…');
        setTimeout(seguent, 3000 * reintents);
        return;
      }
      // Sessió caducada: la cua es queda en pausa i es reprèn sola quan es torna a entrar (amb el mateix compte)
      if (['token', 'sense_sessio', 'sense_rol'].indexOf(err.codi) >= 0) {
        pausada = true; correuPausa = correuActual();
        try { pintaChip(); } catch (e) { /* res */ }
        try { A.errorSessio(err); } catch (e) { /* res */ }
        return;
      }
      cua.shift();
      if (item.falla) { try { item.falla(err); } catch (e) { /* res */ } }
      errors.push({ accio: item.accio, missatge: err && err.message || String(err) });
      try { A.toast('No s\'ha pogut desar (' + (NOMS[item.accio] || item.accio) + '): ' + (err && err.message || err), 'error'); } catch (e) { /* res */ }
      try { pintaChip(); } catch (e) { /* res */ }
      seguent();
    });
  }

  /** Cua buida: es tornen a llegir les pestanyes tocades perquè la pantalla sigui igual que el full. */
  function acaba() {
    var noms = Object.keys(tocades);
    tocades = {}; mapaIds = {};
    pintaChip();
    if (noms.length && A.recarregaPestanyes) A.recarregaPestanyes(noms, true);
  }

  /* ---------- Indicador ---------- */
  function pintaChip(text) {
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'cua-chip';
      chip.setAttribute('role', 'status');
      chip.addEventListener('click', function () { if (!cua.length && errors.length) { errors = []; pintaChip(); } });
      document.body.appendChild(chip);
    }
    clearTimeout(tempsOk);
    var n = cua.length;
    chip.classList.remove('ok', 'error', 'desant');
    if (n && pausada) {
      chip.classList.add('error');
      chip.textContent = '⏸ ' + (n === 1 ? '1 canvi' : n + ' canvis') + ' per desar: torna a entrar i es desarà sol';
      chip.title = 'La sessió ha caducat. Quan tornis a entrar amb el mateix compte, el canvi es desarà automàticament.';
      chip.hidden = false;
    } else if (n) {
      chip.classList.add('desant');
      chip.innerHTML = '<span class="cua-roda"></span>' + (text || ('Desant ' + (n === 1 ? '1 canvi' : n + ' canvis') + '…'));
      chip.hidden = false;
    } else if (errors.length) {
      chip.classList.add('error');
      chip.textContent = '⚠ ' + (errors.length === 1 ? '1 canvi no s\'ha pogut desar' : errors.length + ' canvis no s\'han pogut desar') + ' · ✕';
      chip.title = errors.map(function (e) { return (NOMS[e.accio] || e.accio) + ': ' + e.missatge; }).join('\n');
      chip.hidden = false;
    } else {
      chip.classList.add('ok');
      chip.textContent = '✓ Tot desat';
      chip.hidden = false;
      tempsOk = setTimeout(function () { chip.hidden = true; }, 2500);
    }
  }

  window.addEventListener('beforeunload', function (e) {
    if (cua.length) { e.preventDefault(); e.returnValue = 'Encara s\'estan desant canvis.'; return e.returnValue; }
  });

  /** Encua una acció que la pantalla ja ha fet a la seva manera (p. ex. Permisos): s'envia en ordre, en segon pla,
   *  amb el mateix indicador «Desant…». Retorna una promesa amb la resposta del servidor. */
  function encuaDirecta(accio, params, nom) {
    A = window.App;
    if (nom) NOMS[accio] = nom;
    return new Promise(function (resol, falla) {
      cua.push({ accio: accio, params: JSON.parse(JSON.stringify(params || {})), local: null, resol: resol, falla: falla });
      pintaChip();
      setTimeout(seguent, 0);
    });
  }

  function correuActual() {
    try { var t = (window.App && window.App.estat && window.App.estat.token) || ''; var p = t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'); return String(JSON.parse(decodeURIComponent(escape(atob(p)))).email || '').toLowerCase(); }
    catch (e) { return ''; }
  }
  /** Després de tornar a entrar: es reprèn la cua en pausa (si és el mateix compte; si no, es descarta). */
  function repren() {
    A = window.App;
    if (!pausada) return;
    pausada = false;
    var ara = correuActual();
    if (correuPausa && ara && ara !== correuPausa) {
      var n = cua.length;
      cua.forEach(function (it) { if (it.falla) { try { it.falla(new Error('S\'ha entrat amb un altre compte')); } catch (e) { /* res */ } } });
      cua = []; tocades = {};
      try { A.toast(n + (n === 1 ? ' canvi pendent no s\'ha desat' : ' canvis pendents no s\'han desat') + ': eren d\'un altre compte (' + correuPausa + ').', 'error'); } catch (e) { /* res */ }
      pintaChip(); return;
    }
    reintents = 0;
    pintaChip();
    setTimeout(seguent, 0);
  }

  window.Cua = {
    repren: repren,
    potEncuar: potEncuar,
    encua: encua,
    encuaDirecta: encuaDirecta,
    pendents: function () { return cua.length; },
    /** Espera que tot estigui desat (per a accions grans que han de veure les dades al full). */
    buida: function () {
      return new Promise(function (ok) { (function mira() { if (!cua.length && !enMarxa) ok(); else setTimeout(mira, 200); })(); });
    }
  };
})();
