/* Assignació docent · INS Miquel Biada — fase 1: sessió, rols i lectura del full */
(function () {
  'use strict';

  var CFG = window.CONFIG || {};
  var CLAU_TOKEN = 'assignacio_token';
  var MAX_FILES_VISOR = 300;
  var estat = { token: null, perfil: null, pestanyes: {}, actual: null };

  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Utilitats ---------- */
  function normalitza(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function el(etiqueta, attrs, fills) {
    var e = document.createElement(etiqueta);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (fills || []).forEach(function (f) { if (f) e.appendChild(f); });
    return e;
  }
  function carregant(on, text) {
    $('carregant').hidden = !on;
    $('carregant-text').textContent = text || 'Carregant…';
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

  /* ---------- API ---------- */
  function api(accio, params) {
    return fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ accio: accio, token: estat.token, params: params || {} })
    }).then(function (r) {
      if (!r.ok) throw new Error('El servidor ha respost amb un error (' + r.status + ').');
      return r.json();
    }, function () {
      throw new Error('No s\'ha pogut connectar amb el servidor. Comprova la connexió i l\'adreça de l\'API (config.js).');
    }).then(function (res) {
      if (!res.ok) {
        var e = new Error(res.error || 'Error desconegut');
        e.codi = res.codi;
        throw e;
      }
      return res.dades;
    });
  }

  /* ---------- Sessió ---------- */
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
      .then(function () { return carregaDades(); })
      .catch(function (err) {
        carregant(false);
        surt(err.message);
      });
  }

  function surt(missatge) {
    estat.token = null; estat.perfil = null;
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

  /* ---------- Dades ---------- */
  function carregaDades() {
    carregant(true, 'Llegint el full…');
    return api('dades').then(function (d) {
      estat.perfil = d.perfil;
      estat.pestanyes = d.pestanyes;
      carregant(false);
      pintaApp(d);
    }).catch(function (err) {
      carregant(false);
      if (['token', 'sense_sessio', 'sense_rol'].indexOf(err.codi) >= 0) surt(err.message);
      else avis('error', err.message);
    });
  }

  function avis(tipus, text) {
    $('avisos').appendChild(el('div', { class: 'avis avis-' + tipus, role: tipus === 'error' ? 'alert' : 'status', text: text }));
  }

  /* ---------- Pintar ---------- */
  function pintaApp(d) {
    var p = d.perfil;
    $('pantalla-entrada').hidden = true;
    $('pantalla-app').hidden = false;
    $('usuari').hidden = false;
    $('usuari-nom').textContent = p.nom ? p.nom + ' · ' + p.email : p.email;
    var rols = $('usuari-rols'); rols.innerHTML = '';
    p.rols.forEach(function (r) {
      var t = r === 'Cap de departament' && p.departaments.length ? r + ' (' + p.departaments.join(', ') + ')' : r;
      rols.appendChild(el('span', { class: 'etiqueta', text: t }));
    });

    $('avisos').innerHTML = '';
    (p.avisos || []).forEach(function (a) { avis('alerta', a); });

    var noms = Object.keys(d.pestanyes);
    var hora = new Date(d.llegitA).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit' });
    $('estat-lectura').textContent = 'S\'han llegit ' + noms.length + ' pestanyes a les ' + hora + '. Clica una pestanya per veure\'n el contingut.';

    var cont = $('targetes'); cont.innerHTML = '';
    noms.forEach(function (nom) {
      var t = d.pestanyes[nom];
      var b = el('button', { class: 'targeta', type: 'button', 'data-pestanya': nom }, [
        el('span', { class: 'targeta-nom', text: nom }),
        el('span', { class: 'targeta-num', text: String(t.files.length) }),
        el('span', { class: 'targeta-peu', text: t.files.length === 1 ? 'fila' : 'files' })
      ]);
      b.addEventListener('click', function () { obreVisor(nom); });
      cont.appendChild(b);
    });
    if (estat.actual && d.pestanyes[estat.actual]) obreVisor(estat.actual);
    else $('visor').hidden = true;
  }

  function obreVisor(nom) {
    estat.actual = nom;
    Array.prototype.forEach.call(document.querySelectorAll('.targeta'), function (t) {
      t.classList.toggle('activa', t.getAttribute('data-pestanya') === nom);
    });
    $('visor').hidden = false;
    $('visor-titol').textContent = nom;
    $('visor-cerca').value = '';
    pintaTaula();
    $('visor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function format(v) {
    if (v === true) return '✓';
    if (v === false || v == null) return '';
    if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
    var m = /^(\d{4})-(\d{2})-(\d{2})(T(\d{2}):(\d{2}))?/.exec(v);
    if (m) return m[3] + '/' + m[2] + '/' + m[1] + (m[4] ? ' ' + m[5] + ':' + m[6] : '');
    return String(v);
  }

  function pintaTaula() {
    var t = estat.pestanyes[estat.actual];
    var cerca = normalitza($('visor-cerca').value.trim());
    var files = !cerca ? t.files : t.files.filter(function (f) {
      return t.columnes.some(function (c) { return normalitza(format(f[c])).indexOf(cerca) >= 0; });
    });
    var mostrades = files.slice(0, MAX_FILES_VISOR);
    $('visor-info').textContent = (cerca ? files.length + ' coincidències de ' + t.files.length : t.files.length + ' files')
      + (files.length > MAX_FILES_VISOR ? ' · se\'n mostren les primeres ' + MAX_FILES_VISOR : '');

    var taula = $('visor-taula'); taula.innerHTML = '';
    var thead = el('thead', {}, [el('tr', {}, t.columnes.map(function (c) { return el('th', { text: c }); }))]);
    var tbody = el('tbody');
    mostrades.forEach(function (f) {
      tbody.appendChild(el('tr', {}, t.columnes.map(function (c) {
        return el('td', { class: typeof f[c] === 'number' ? 'num' : '', text: format(f[c]) });
      })));
    });
    taula.appendChild(thead); taula.appendChild(tbody);
  }

  /* ---------- Esdeveniments ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    $('boto-sortir').addEventListener('click', function () { surt(''); });
    $('boto-recarregar').addEventListener('click', function () { carregaDades(); });
    $('visor-tanca').addEventListener('click', function () {
      $('visor').hidden = true; estat.actual = null;
      Array.prototype.forEach.call(document.querySelectorAll('.targeta'), function (t) { t.classList.remove('activa'); });
    });
    $('visor-cerca').addEventListener('input', pintaTaula);
    iniciaGoogle();
  });
})();
