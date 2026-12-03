/* Assignació docent · Fase 5: consulta del registre d'accions (només administrador) */
(function () {
  'use strict';

  var A = null;
  var dades = null;
  var f = { des: '', fins: '', persona: '', accio: '', pestanya: '', text: '' };
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, c) { return A.el(t, a, c); }
  function avui(dies) { var d = new Date(Date.now() - (dies || 0) * 86400000); return d.toISOString().slice(0, 10); }

  function carrega() {
    var arrel = $('vista-registre');
    arrel.querySelector('.registre-cos').innerHTML = '';
    arrel.querySelector('.registre-cos').appendChild(el('p', { class: 'buit', text: 'Llegint el registre…' }));
    window.Assignacio.progres(true, 'Llegint el registre…');
    A.api('registre', { des: f.des, fins: f.fins, limit: 5000 }).then(function (r) {
      window.Assignacio.progres(false);
      dades = r;
      pintaTaula();
    }, function (e) {
      window.Assignacio.progres(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }

  function pinta() {
    A = window.App;
    var arrel = $('vista-registre');
    arrel.innerHTML = '';
    if (!f.des) { f.des = avui(30); f.fins = avui(0); }
    var des = el('input', { type: 'date', value: f.des }), fins = el('input', { type: 'date', value: f.fins });
    var act = el('button', { type: 'button', class: 'boto', text: 'Actualitza' });
    act.addEventListener('click', function () { f.des = des.value; f.fins = fins.value; carrega(); });
    arrel.appendChild(el('div', { class: 'cap-dep' }, [
      el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Registre d\'accions' })]),
      el('div', { class: 'filtres-dates' }, [el('label', {}, ['Des de ', des]), el('label', {}, ['fins a ', fins]), act])
    ]));
    arrel.appendChild(el('div', { class: 'eines-gestio registre-filtres' }));
    arrel.appendChild(el('div', { class: 'registre-cos' }));
    if (dades) pintaTaula(); else carrega();
  }

  function opcions(clau) {
    var o = {};
    dades.files.forEach(function (x) { if (x[clau]) o[x[clau]] = (o[x[clau]] || 0) + 1; });
    return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).map(function (k) { return [k, o[k]]; });
  }
  function seleccio(text, clau, camp) {
    var s = el('select', { class: 'filtre-dep' }, [el('option', { value: '', text: text })]);
    opcions(clau).forEach(function (p) { s.appendChild(el('option', { value: p[0], text: p[0] + ' (' + p[1] + ')' })); });
    s.value = f[camp];
    s.addEventListener('change', function () { f[camp] = s.value; pintaFiles(); });
    return s;
  }

  var cosTaula = null, comptador = null;
  function pintaTaula() {
    var arrel = $('vista-registre');
    var filt = arrel.querySelector('.registre-filtres');
    filt.innerHTML = '';
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca en qualsevol camp (ID, valors…)', value: f.text });
    cerca.addEventListener('input', function () { f.text = cerca.value; pintaFiles(); });
    comptador = el('span', { class: 'suau' });
    filt.appendChild(seleccio('Totes les persones', 'Usuari real', 'persona'));
    filt.appendChild(seleccio('Totes les accions', 'Acció', 'accio'));
    filt.appendChild(seleccio('Totes les pestanyes', 'Pestanya', 'pestanya'));
    filt.appendChild(cerca);
    filt.appendChild(comptador);
    var cos = arrel.querySelector('.registre-cos');
    cos.innerHTML = '';
    var t = el('table', { class: 'taula-gestio taula-registre' }, [el('thead', {}, [el('tr', {},
      ['Data i hora', 'Usuari', 'Com a', 'Acció', 'Pestanya', 'ID', 'Valor anterior', 'Valor nou'].map(function (x) { return el('th', { text: x }); }))])]);
    cosTaula = el('tbody');
    t.appendChild(cosTaula);
    cos.appendChild(el('div', { class: 'gestio-taula' }, [t]));
    pintaFiles();
  }

  function pintaFiles() {
    cosTaula.innerHTML = '';
    var n = A.normalitza(f.text.trim());
    var llista = dades.files.filter(function (x) {
      if (f.persona && x['Usuari real'] !== f.persona) return false;
      if (f.accio && x['Acció'] !== f.accio) return false;
      if (f.pestanya && x.Pestanya !== f.pestanya) return false;
      if (n && A.normalitza(Object.keys(x).map(function (k) { return x[k]; }).join(' ')).indexOf(n) < 0) return false;
      return true;
    });
    comptador.textContent = llista.length + ' de ' + dades.files.length + ' accions' + (dades.total > dades.files.length ? ' (el registre en té ' + dades.total + ' en total; amplia les dates per veure\'n més)' : '');
    llista.slice(0, 1000).forEach(function (x) {
      cosTaula.appendChild(el('tr', { class: x['Usuari suplantat'] ? 'fila-suplantada' : '' }, [
        el('td', { class: 'id-petit', text: x['Data i hora'] || '' }), el('td', { text: x['Usuari real'] || '' }),
        el('td', { class: 'suau', text: x['Usuari suplantat'] || '' }), el('td', { text: x['Acció'] || '' }),
        el('td', { class: 'suau', text: x.Pestanya || '' }), el('td', { class: 'id-petit', text: x['ID de fila'] || '' }),
        valor(x['Valor anterior']), valor(x['Valor nou'])
      ]));
    });
    if (llista.length > 1000) cosTaula.appendChild(el('tr', {}, [el('td', { colspan: '8', class: 'buit', text: 'Es mostren les 1.000 primeres. Fes servir els filtres per afinar.' })]));
  }
  function valor(v) {
    v = v == null ? '' : String(v);
    return el('td', { class: 'valor-registre', title: v.length > 60 ? v : null, text: v.length > 60 ? v.slice(0, 60) + '…' : v });
  }

  window.Registre = {
    disponible: function () { A = window.App; return ((A.estat.perfil && A.estat.perfil.rols) || []).indexOf('Administrador') >= 0; },
    pinta: pinta
  };
})();
