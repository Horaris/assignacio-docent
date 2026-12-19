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
      marcats = {};
      pintaTaula();
      if (ultim) mostraResultat(ultim);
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

  var cosTaula = null, comptador = null, botoDesfer = null, capTot = null, marcats = {}, visibles = [], resultat = null;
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
    botoDesfer = el('button', { type: 'button', class: 'boto principal', text: '↶ Desfés els marcats', disabled: 'disabled' });
    botoDesfer.addEventListener('click', desfes);
    filt.appendChild(botoDesfer);
    var cos = arrel.querySelector('.registre-cos');
    cos.innerHTML = '';
    resultat = el('div', { class: 'registre-resultat', hidden: 'hidden' });
    cos.appendChild(resultat);
    capTot = el('input', { type: 'checkbox', title: 'Marca tots els canvis visibles que es poden desfer' });
    capTot.addEventListener('change', function () {
      visibles.forEach(function (x) { if (capTot.checked) marcats[x._fila] = x; else delete marcats[x._fila]; });
      pintaFiles();
    });
    var t = el('table', { class: 'taula-gestio taula-registre' }, [el('thead', {}, [el('tr', {},
      [el('th', { class: 'col-desfer' }, [capTot])].concat(['Data i hora', 'Usuari', 'Com a', 'Acció', 'Pestanya', 'ID', 'Valor anterior', 'Valor nou'].map(function (x) { return el('th', { text: x }); })))])]);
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
    visibles = llista.slice(0, 1000).filter(function (x) { return x._desfer; });
    llista.slice(0, 1000).forEach(function (x) {
      var cel = el('td', { class: 'col-desfer' });
      if (x._desfer) {
        var c = el('input', { type: 'checkbox', title: 'Marca per desfer aquest canvi' });
        c.checked = !!marcats[x._fila];
        c.addEventListener('change', function () { if (c.checked) marcats[x._fila] = x; else delete marcats[x._fila]; actualitzaBoto(); });
        cel.appendChild(c);
      } else if (x._desfet) cel.appendChild(el('span', { class: 'desfet', text: '↶', title: 'Desfet: ' + x._desfet }));
      cosTaula.appendChild(el('tr', { class: (x['Usuari suplantat'] ? 'fila-suplantada' : '') + (x._desfet ? ' fila-desfeta' : '') }, [
        cel,
        el('td', { class: 'id-petit', text: x['Data i hora'] || '' }), el('td', { text: x['Usuari real'] || '' }),
        el('td', { class: 'suau', text: x['Usuari suplantat'] || '' }), el('td', { text: x['Acció'] || '' }),
        el('td', { class: 'suau', text: x.Pestanya || '' }), el('td', { class: 'id-petit', text: x['ID de fila'] || '' }),
        valor(x['Valor anterior']), valor(x['Valor nou'])
      ]));
    });
    actualitzaBoto();
    if (llista.length > 1000) cosTaula.appendChild(el('tr', {}, [el('td', { colspan: '9', class: 'buit', text: 'Es mostren les 1.000 primeres. Fes servir els filtres per afinar.' })]));
  }
  function actualitzaBoto() {
    var n = Object.keys(marcats).length;
    botoDesfer.textContent = '↶ Desfés els marcats' + (n ? ' (' + n + ')' : '');
    if (n) botoDesfer.removeAttribute('disabled'); else botoDesfer.setAttribute('disabled', 'disabled');
    capTot.checked = visibles.length > 0 && visibles.every(function (x) { return marcats[x._fila]; });
  }

  function desfes() {
    var llista = Object.keys(marcats).map(function (k) { return marcats[k]; }).sort(function (a, b) { return b._fila - a._fila; });
    if (!llista.length) return;
    var text = 'Es desfaran ' + llista.length + ' canvis, del més nou al més antic:\n\n' + llista.slice(0, 12).map(function (x) {
      return '· ' + x['Data i hora'] + ' · ' + x['Acció'] + ' · ' + (x.Pestanya || '') + ' ' + (x['ID de fila'] || '');
    }).join('\n') + (llista.length > 12 ? '\n· … i ' + (llista.length - 12) + ' més' : '') +
      '\n\nNomés es desfà un canvi si la dada encara és com la va deixar; si algú l\'ha tornat a canviar, t\'avisaré i no es tocarà. Continuo?';
    if (!window.confirm(text)) return;
    window.Assignacio.progres(true, 'Desfent ' + llista.length + ' canvis…');
    A.api('desfes', { files: llista.map(function (x) { return x._fila; }) }).then(function (r) {
      window.Assignacio.progres(false);
      marcats = {};
      var mal = r.resultats.filter(function (x) { return !x.ok; }), avisos = r.resultats.filter(function (x) { return x.ok && x.avis; });
      A.toast(r.fets + ' canvis desfets' + (mal.length ? ' · ' + mal.length + ' no s\'han pogut desfer' : ''), mal.length ? 'alerta' : 'ok');
      var linies = mal.map(function (x) { return el('li', {}, [el('b', { text: x.accio + ' · ' + x.pestanya + ' ' + x.id + ': ' }), x.motiu]); })
        .concat(avisos.map(function (x) { return el('li', {}, [el('b', { text: x.accio + ' · ' + x.pestanya + ' ' + x.id + ': ' }), x.avis]); }));
      dades = null; ultim = linies.length ? linies : null;
      var noms = []; r.resultats.forEach(function (x) { if (x.ok && x.pestanya && noms.indexOf(x.pestanya) < 0) noms.push(x.pestanya); });
      return (A.recarregaPestanyes ? A.recarregaPestanyes(noms, true) : A.recarregaDades()).then(function () { if (window.Registre._visible() && !dades) pinta(); });
    }, function (e) {
      window.Assignacio.progres(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }
  var ultim = null;
  function mostraResultat(linies) {
    if (!resultat) return;
    resultat.innerHTML = '';
    var tanca = el('button', { type: 'button', class: 'boto-petit', text: '✕' });
    tanca.addEventListener('click', function () { resultat.hidden = true; ultim = null; });
    resultat.appendChild(el('div', { class: 'registre-resultat-cap' }, [el('b', { text: 'No s\'ha pogut desfer tot:' }), tanca]));
    resultat.appendChild(el('ul', {}, linies));
    resultat.hidden = false;
  }

  function valor(v) {
    v = v == null ? '' : String(v);
    return el('td', { class: 'valor-registre', title: v.length > 60 ? v : null, text: v.length > 60 ? v.slice(0, 60) + '…' : v });
  }

  window.Registre = {
    disponible: function () { A = window.App; return ((A.estat.perfil && A.estat.perfil.rols) || []).indexOf('Administrador') >= 0; },
    pinta: pinta,
    _visible: function () { var v = $('vista-registre'); return !!(v && !v.hidden && v.offsetParent !== null); }
  };
})();
