/* Desiderates del professorat, dels grups i de les aules: graella petita per pintar amb retoladors (Horari › Desiderates)
 * i validació del vermell del professorat per al director (Tauler › Validació).
 * Es desen a la pestanya «Disponibilitat» (Tipus = Docent / Grup / Aula). «Es podria» (blau) és el valor per defecte i no es desa.
 * Un grup sense cap franja desada té per defecte «No» fora del seu torn (matí o tarda); en pintar-lo, es desa tot. */
(function () {
  'use strict';
  var A;
  function el(t, a, f) { return A.el(t, a, f); }

  var NIVELLS = [
    { id: 'No', nom: 'No', color: '#d93025', fons: '#f6c4bf', text: 'No posar classe aquí' },
    { id: 'Millor no', nom: 'Millor no', color: '#ef7d00', fons: '#fddcb5', text: 'Si pot ser, que no hi hagi classes aquí' },
    { id: 'Es podria', nom: 'Es podria', color: '#1a73e8', fons: '#d2e3fc', text: 'Un bon lloc per fer classe aquí' },
    { id: 'Sí', nom: 'Sí', color: '#188038', fons: '#c8ead0', text: 'Voldria tenir classe aquí' }
  ];
  var PER_ID = {};
  NIVELLS.forEach(function (n) { PER_ID[n.id] = n; });
  var DEFECTE = 'Es podria';
  var DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'];
  // Franges de la graella. FP: hores en punt; ESO i Batxillerat: sessions de 55 minuts. Tarda: igual per a tothom.
  var TARDA = [['15:00', '15:55'], ['15:55', '16:50'], ['16:50', '17:45'], ['17:45', '18:15', 'Pati'], ['18:15', '19:10'], ['19:10', '20:05'], ['20:05', '21:00']];
  var GRAELLES = {
    fp: [['8:00', '9:00'], ['9:00', '10:00'], ['10:00', '11:00'], ['11:00', '11:30', 'Pati'], ['11:30', '12:30'], ['12:30', '13:30'], ['13:30', '14:30']].concat(TARDA),
    eso: [['8:00', '8:55'], ['8:55', '9:50'], ['9:50', '10:10', 'Pati'], ['10:10', '11:05'], ['11:05', '12:00'], ['12:00', '12:50'], ['12:50', '13:45'], ['13:45', '14:40']].concat(TARDA)
  };
  // PFI d'hoteleria: a la tarda, pati de 16:50 a 17:20 i 3a sessió de 17:20 a 18:15
  var TARDA_H = [['15:00', '15:55'], ['15:55', '16:50'], ['16:50', '17:20', 'Pati'], ['17:20', '18:15'], ['18:15', '19:10'], ['19:10', '20:05'], ['20:05', '21:00']];
  GRAELLES.fph = GRAELLES.fp.slice(0, 7).concat(TARDA_H);
  var GRUPS_TARDA_H = ['PFIH'];
  /** El curs no té franges pròpies d'ESO/BAT (des del 2027-28 tothom fa les de l'FP al matí). */
  function senseFrangesESO() {
    var t = A.estat.pestanyes['Franges horàries'];
    if (!t || !t.files.length) return false;
    return !t.files.some(function (f) {
      if (f.Actiu === false) return false;
      var i = min(f.Inici), fi = min(f.Final);
      return i != null && fi != null && i < 15 * 60 && fi - i >= 50 && (i % 30 !== 0 || fi % 30 !== 0);
    });
  }
  function min(h) { var m = String(h).match(/(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; }
  function hh(v) { var m = min(v); return m == null ? String(v) : Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2); }
  function clau(dia, ini, fi) { return dia + '|' + hh(ini) + '|' + hh(fi); }
  /** Dimarts de 15:00 a 17:45: reunions per a tothom. */
  function esReunio(dia, ini) { return dia === 'Dimarts' && min(ini) >= 15 * 60 && min(ini) < 17 * 60 + 45; }

  var st = { retolador: null, pintant: false, pendents: {}, temps: null, qui: false, graella: {}, avisat: false,
    traç: null, desfer: {}, refer: {} };   // desfer/refer: per docent, llista de traços [{ k, Dia, Inici, Final, abans, despres }]

  function files() { var t = A.estat.pestanyes.Disponibilitat; return t ? t.files : []; }
  function delElement(tipus, e) { return files().filter(function (d) { return (d.Tipus || 'Docent') === tipus && String(d.Element) === String(e) && d.Actiu !== false; }); }
  function grupInfo(g) { var t = A.estat.pestanyes.Grups; return (t ? t.files : []).filter(function (x) { return String(x.ID) === String(g); })[0] || {}; }
  function esESOBat(g) { return /ESO|BAT/i.test(String(g)) || /ESO|BAT/i.test(String(grupInfo(g).Cicle || '')); }
  /** Per defecte d'un grup: «No» a les franges de l'altre torn. */
  function defecteGrup(g, franges) {
    var tarda = String(grupInfo(g).Torn || '') === 'Tarda', out = {};
    franges.forEach(function (f) {
      if (f[2]) return;
      var esTarda = min(f[0]) >= 15 * 60;
      if (esTarda !== tarda) DIES.forEach(function (dia) { out[clau(dia, f[0], f[1])] = { Nivell: 'No', _defecte: true }; });
      else if (esReunio('Dimarts', f[0])) out[clau('Dimarts', f[0], f[1])] = { Nivell: 'No', _defecte: true };   // dimarts 15:00–17:45: reunions
    });
    return out;
  }
  function direccio() { var r = (A.estat.perfil && A.estat.perfil.rols) || []; return r.indexOf('Administrador') >= 0 || r.indexOf('Equip directiu') >= 0; }
  function admin() { var r = (A.estat.perfil && A.estat.perfil.rols) || []; return r.indexOf('Administrador') >= 0; }
  function nomDe(acr) {
    var f = ((A.estat.pestanyes.Professorat || {}).files || []).filter(function (x) { return String(x['Acrònim']) === String(acr); })[0];
    return f ? [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ') : String(acr);
  }
  function curt(correu) { return String(correu || '').split('@')[0]; }
  function data(v) {
    if (!v) return '';
    var d = v instanceof Date ? v : new Date(v);
    return isNaN(d) ? String(v) : ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  /** Retolador com a punter del ratolí (SVG amb el color del nivell). */
  function cursor(color) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26"><g transform="rotate(45 13 13)">' +
      '<rect x="9" y="1" width="8" height="15" rx="2" fill="' + color + '" stroke="#333" stroke-width="1"/>' +
      '<rect x="9" y="13" width="8" height="4" fill="#fff" stroke="#333" stroke-width="1"/>' +
      '<path d="M10 17 L16 17 L13 24 Z" fill="' + color + '" stroke="#333" stroke-width="1"/></g></svg>';
    return 'url("data:image/svg+xml;utf8,' + encodeURIComponent(svg) + '") 4 22, crosshair';
  }

  /* ================= Graella per pintar ================= */
  function pinta(arrel, ctx, element, opc) {
    A = window.App;
    opc = opc || {};
    var tipus = opc.tipus || 'Docent', esDoc = tipus === 'Docent';
    var nomTipus = { Docent: 'docent', Grup: 'grup', Aula: 'aula' }[tipus];
    if (!element) { arrel.appendChild(el('p', { class: 'avis avis-info', text: 'No tens cap ' + nomTipus + ' per triar.' })); return; }
    var acr = tipus + '|' + element;            // clau interna (piles de desfer, graella triada…)
    var editable = esDoc ? (!!((A.estat.permisos || {}).desiderates || {}).propis || !!opc.tots) : !!opc.editable;
    // Graella: un grup, la del seu ensenyament; la resta, la que ja fa servir (si té desiderates desades) o la de FP
    if (!st.graella[acr]) {
      var meves = delElement(tipus, element), eso = tipus === 'Grup' ? esESOBat(element) : meves.some(function (d) { return /:(55|50|05|10|45|40)$/.test(hh(d.Inici)) && min(d.Inici) < 15 * 60; });
      st.graella[acr] = eso && !senseFrangesESO() ? 'eso' : 'fp';
    }
    if (tipus === 'Grup' && GRUPS_TARDA_H.indexOf(String(element)) >= 0) st.graella[acr] = 'fph';
    if (st.graella[acr] === 'eso' && senseFrangesESO()) st.graella[acr] = 'fp';
    var franges = GRAELLES[st.graella[acr]];

    // Estat de cada casella: el del full (o el per defecte d'un grup sense res desat) + els canvis encara no desats
    var model = {}, desats = delElement(tipus, element);
    var perDefecte = tipus === 'Grup' && !desats.length && !Object.keys(st.pendents).some(function (k) { return st.pendents[k].qui === acr; });
    if (perDefecte) model = defecteGrup(element, franges);
    desats.forEach(function (d) { model[clau(d.Dia, d.Inici, d.Final)] = d; });
    Object.keys(st.pendents).forEach(function (k) { var p = st.pendents[k]; if (p.qui === acr) model[k] = Object.assign({}, model[k] || {}, { Nivell: p.Nivell, _pendent: true }); });

    var cont = el('div', { class: 'des-cont' });
    arrel.appendChild(cont);

    // Retoladors
    var barra = el('div', { class: 'des-retoladors' });
    NIVELLS.forEach(function (n) {
      var b = el('button', { type: 'button', class: 'des-retolador' + (st.retolador === n.id ? ' actiu' : ''), title: n.text }, [
        el('span', { class: 'des-punta', style: 'background:' + n.color }), el('span', { class: 'des-nom-ret', text: n.nom }), el('span', { class: 'des-desc', text: n.text })]);
      if (!editable) b.disabled = true;
      b.addEventListener('click', function () { st.retolador = st.retolador === n.id ? null : n.id; repinta(); });
      barra.appendChild(b);
    });
    // Desfés / refés (un pas = un traç: tot el que s'ha pintat sense deixar anar el ratolí)
    var pilaD = st.desfer[acr] || [], pilaR = st.refer[acr] || [];
    var bD = el('button', { type: 'button', class: 'des-desfer', title: 'Desfés l\'últim traç' + (pilaD.length ? ' (' + pilaD.length + ')' : '') }, [el('span', { class: 'des-desfer-ic', text: '↶' }), el('span', { text: 'Desfés' })]);
    var bR = el('button', { type: 'button', class: 'des-desfer', title: 'Refés' + (pilaR.length ? ' (' + pilaR.length + ')' : '') }, [el('span', { class: 'des-desfer-ic', text: '↷' }), el('span', { text: 'Refés' })]);
    if (!editable || !pilaD.length) bD.disabled = true;
    if (!editable || !pilaR.length) bR.disabled = true;
    bD.addEventListener('click', function () { mouTraç(st.desfer, st.refer, 'abans'); });
    bR.addEventListener('click', function () { mouTraç(st.refer, st.desfer, 'despres'); });
    barra.appendChild(el('span', { class: 'des-desfer-grup' }, [bD, bR]));
    cont.appendChild(barra);

    var eines = el('div', { class: 'des-eines' });
    var gr = el('div', { class: 'segmentat des-graella-tria' });
    (senseFrangesESO() || st.graella[acr] === 'fph' ? [] : [['fp', 'Hores de FP'], ['eso', 'Sessions d\'ESO i Batxillerat']]).forEach(function (x) {
      var b = el('button', { type: 'button', class: st.graella[acr] === x[0] ? 'actiu' : '', text: x[1] });
      b.addEventListener('click', function () { st.graella[acr] = x[0]; repinta(); });
      gr.appendChild(b);
    });
    eines.appendChild(gr);
    if (tipus === 'Grup') {
      var torn = String(grupInfo(element).Torn || '');
      eines.appendChild(el('span', { class: 'des-info-torn', text: torn ? '🕘 Torn de ' + torn.toLowerCase() + (perDefecte ? ' · per defecte, «No» fora del torn' : '') : 'Aquest grup no té torn' }));
      if (editable && !perDefecte) {
        var br = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '↺ Torna al per defecte del torn', title: 'Posa «No» a tot l\'altre torn i «Es podria» a la resta' });
        br.addEventListener('click', function () {
          if (!window.confirm('Vols tornar les desiderates de ' + element + ' al per defecte del seu torn? Es perdran les modificacions.')) return;
          var def = defecteGrup(element, franges);
          iniciaTraç();
          franges.forEach(function (f) { if (f[2]) return; DIES.forEach(function (dia) { var d = def[clau(dia, f[0], f[1])]; posa(dia, f, d ? 'No' : DEFECTE); }); });
          acabaTraç(); repinta();
        });
        eines.appendChild(br);
      }
    }
    if (admin()) {
      var bq = el('button', { type: 'button', class: 'boto boto-secundari boto-petit' + (st.qui ? ' actiu' : ''), text: st.qui ? '👁 Amaga qui ho ha pintat' : '👁 Qui ho ha pintat' });
      bq.addEventListener('click', function () { st.qui = !st.qui; repinta(); });
      eines.appendChild(bq);
    }
    cont.appendChild(eines);
    if (!editable) cont.appendChild(el('p', { class: 'avis avis-info', text: esDoc ? 'Ara no pots modificar les desiderates: el període per entrar-les és tancat. Si creus que és un error, parla amb l\'equip directiu.'
      : 'Només les pot modificar ' + (tipus === 'Aula' ? 'l\'equip directiu.' : 'l\'equip directiu o el cap del departament del grup.') }));

    // Graella
    var taula = el('table', { class: 'des-taula' + (st.retolador && editable ? ' amb-retolador' : '') });
    if (st.retolador && editable) taula.style.cursor = cursor(PER_ID[st.retolador].color);
    var cap = el('tr', {}, [el('th', { class: 'des-hora', text: '' })]);
    DIES.forEach(function (dia) {
      var th = el('th', { class: 'des-dia', text: dia, title: editable ? 'Clica per pintar tot el ' + dia.toLowerCase() : '' });
      th.addEventListener('click', function () { if (st.retolador && editable) { iniciaTraç(); franges.forEach(function (f) { if (!f[2]) pintaCela(dia, f); }); acabaTraç(); } });
      cap.appendChild(th);
    });
    taula.appendChild(el('thead', {}, [cap]));
    var cos = el('tbody');
    var abansTarda = true;
    franges.forEach(function (f) {
      if (abansTarda && min(f[0]) >= 15 * 60) { abansTarda = false; cos.appendChild(el('tr', { class: 'des-separador' }, [el('td', { colspan: '6' })])); }
      var tr = el('tr', { class: f[2] ? 'des-pati' : '' });
      var th = el('th', { class: 'des-hora', text: f[0] + '–' + f[1], title: f[2] || (editable ? 'Clica per pintar tota la fila' : '') });
      th.addEventListener('click', function () { if (st.retolador && editable && !f[2]) { iniciaTraç(); DIES.forEach(function (dia) { pintaCela(dia, f); }); acabaTraç(); } });
      tr.appendChild(th);
      DIES.forEach(function (dia) {
        var td;
        if (f[2]) td = el('td', { class: 'des-cel des-bloq', text: f[2] });
        else if (esReunio(dia, f[0])) td = el('td', { class: 'des-cel des-bloq' + (esDoc ? '' : ' des-bloq-no'), text: 'Reunions', title: 'Dimarts de 15:00 a 17:45: reunions per a tothom' + (esDoc ? '' : ' (no s\'hi posen classes)') });
        else {
          td = el('td', { class: 'des-cel', 'data-k': clau(dia, f[0], f[1]) });
          td.addEventListener('mousedown', function (ev) { if (ev.button !== 0 || !st.retolador || !editable) return; ev.preventDefault(); st.pintant = true; iniciaTraç(); pintaCela(dia, f); });
          td.addEventListener('mouseenter', function () { if (st.pintant) pintaCela(dia, f); });
          estil(td, model[clau(dia, f[0], f[1])]);
        }
        tr.appendChild(td);
      });
      cos.appendChild(tr);
    });
    taula.appendChild(cos);
    cont.appendChild(el('div', { class: 'des-marc' }, [taula]));

    // Recompte
    var compte = {};
    NIVELLS.forEach(function (n) { compte[n.id] = 0; });
    var total = 0;
    franges.forEach(function (f) {
      if (f[2]) return;
      DIES.forEach(function (dia) { if (esReunio(dia, f[0])) return; total++; var m = model[clau(dia, f[0], f[1])]; compte[m && m.Nivell ? m.Nivell : DEFECTE]++; });
    });
    var pendentsV = esDoc ? Object.keys(model).filter(function (k) { return model[k].Nivell === 'No' && (model[k]['Validació'] || 'Pendent') === 'Pendent'; }).length : 0;
    cont.appendChild(el('div', { class: 'des-compte' }, NIVELLS.map(function (n) {
      return el('span', { class: 'des-xip', style: 'background:' + n.fons + ';border-color:' + n.color }, [n.nom + ': ', el('strong', { text: String(compte[n.id]) })]);
    }).concat([el('span', { class: 'suau', text: ' de ' + total + ' franges' })])
      .concat(pendentsV ? [el('span', { class: 'des-avis-vermell', text: '⏳ ' + pendentsV + ' franges vermelles pendents de validar pel director' })] : [])));

    function estil(td, m) {
      var niv = m && m.Nivell ? m.Nivell : DEFECTE, n = PER_ID[niv] || PER_ID[DEFECTE];
      td.style.background = n.fons; td.style.boxShadow = 'inset 0 0 0 1px ' + n.color;
      td.className = 'des-cel nivell-' + n.id.replace(/\W+/g, '');
      var val = niv === 'No' && esDoc ? (m['Validació'] || 'Pendent') : '';
      if (niv === 'No' && esDoc && m._pendent && !direccio()) val = 'Pendent';
      td.textContent = '';
      if (val === 'Pendent') { td.classList.add('des-pendent'); td.appendChild(el('span', { class: 'des-marca', text: '⏳' })); }
      if (val === 'Validada') td.appendChild(el('span', { class: 'des-marca', text: '✓' }));
      if (val === 'Rebutjada') { td.classList.add('des-rebutjada'); td.appendChild(el('span', { class: 'des-marca', text: '✗' })); }
      if (st.qui && m && m['Modificat per']) td.appendChild(el('span', { class: 'des-qui', text: curt(m['Modificat per']) }));
      td.title = n.nom + ' — ' + n.text + (val ? ' · ' + (val === 'Pendent' ? 'pendent de validar pel director' : val === 'Validada' ? 'validada' + (m['Validat per'] ? ' per ' + curt(m['Validat per']) : '') : 'rebutjada pel director: compta com «Millor no»') : '')
        + (m && m['Modificat per'] ? '\nPintat per ' + m['Modificat per'] + (m['Darrera modificació'] ? ' (' + data(m['Darrera modificació']) + ')' : '') : '');
    }

    function pintaCela(dia, f) {
      if (!st.retolador || !editable || f[2] || esReunio(dia, f[0])) return;
      // Grup encara amb el per defecte: el primer canvi desa també tot el per defecte (perquè quedi igual al full)
      if (perDefecte) {
        perDefecte = false;
        Object.keys(model).forEach(function (k2) {
          var p = k2.split('|');
          st.pendents[k2 + '|' + acr] = { qui: acr, tipus: tipus, element: element, Dia: p[0], Inici: p[1], Final: p[2], Nivell: model[k2].Nivell };
        });
      }
      posa(dia, f, st.retolador);
      if (st.retolador === 'No' && esDoc && !direccio() && !st.avisat) { st.avisat = true; if (st.pintant) st.calAvis = true; else avisVermell(); }   // l'avís, en deixar anar el ratolí
      programa();
    }
    function posa(dia, f, nivell) {
      var k = clau(dia, f[0], f[1]), m = model[k], ara = m && m.Nivell ? m.Nivell : DEFECTE;
      if (ara === nivell) return;
      model[k] = Object.assign({}, m || {}, { Nivell: nivell, _pendent: true, 'Validació': nivell === 'No' && esDoc ? (direccio() ? 'Validada' : 'Pendent') : '', 'Modificat per': (A.estat.perfil || {}).email });
      st.pendents[k + '|' + acr] = { qui: acr, tipus: tipus, element: element, Dia: dia, Inici: hh(f[0]), Final: hh(f[1]), Nivell: nivell };
      if (st.traç) st.traç.passos.push({ k: k, Dia: dia, Inici: hh(f[0]), Final: hh(f[1]), abans: ara, despres: nivell });
      var td = taula.querySelector('td[data-k="' + k + '"]');
      if (td) estil(td, model[k]);
      programa();
    }

    function iniciaTraç() { st.traç = { acr: acr, passos: [] }; }
    /** Torna a posar un traç sencer amb els nivells d'abans (desfer) o de després (refer). */
    function mouTraç(de, a, quin) {
      var pila = de[acr] || [], t = pila.pop();
      if (!t) return;
      (a[acr] = a[acr] || []).push(t);
      t.passos.forEach(function (p) {
        st.pendents[p.k + '|' + acr] = { qui: acr, tipus: tipus, element: element, Dia: p.Dia, Inici: p.Inici, Final: p.Final, Nivell: p[quin] };
      });
      programa();
      repinta();
    }
    function repinta() { if (window.Horari) window.Horari.pinta(); }
  }

  /** Finestra: el vermell l'ha de validar el cap de personal (el director). */
  function avisVermell() {
    var fons = el('div', { class: 'modal-fons' }), ok = el('button', { type: 'button', class: 'boto', text: 'Entesos' });
    ok.addEventListener('click', function () { fons.remove(); });
    fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: '🔴 Franges en vermell («No»)' }),
      el('p', { text: 'Les franges en vermell vol dir que no hi pots fer classe. Les ha de validar el cap de personal, que és el director: parla-hi perquè te les validi.' }),
      el('p', { class: 'suau', text: 'Mentre no estiguin validades surten amb ⏳ i el programa d\'horaris les tractarà com «Millor no».' }),
      el('div', { class: 'accions' }, [el('span', { class: 'espai' }), ok])]));
    document.body.appendChild(fons);
  }

  /* ================= Desar (en segon pla, sense bloquejar) ================= */
  /** Tanca el traç actual i el posa a la pila de desfer (i buida la de refer). */
  function acabaTraç() {
    var t = st.traç; st.traç = null;
    if (!t || !t.passos.length) return;
    (st.desfer[t.acr] = st.desfer[t.acr] || []).push(t);
    if (st.desfer[t.acr].length > 50) st.desfer[t.acr].shift();
    st.refer[t.acr] = [];
    if (window.Horari && !st.pintant) setTimeout(function () { if (!st.pintant) window.Horari.pinta(); }, 0);   // activa el botó Desfés
  }
  document.addEventListener('mouseup', function () {
    if (st.pintant) { st.pintant = false; acabaTraç(); programa(); }
    if (st.calAvis) { st.calAvis = false; avisVermell(); }
  });
  function programa() {
    clearTimeout(st.temps);
    st.temps = setTimeout(desa, st.pintant ? 1500 : 700);
  }
  function desa() {
    if (st.pintant) { programa(); return; }
    var perQui = {};
    Object.keys(st.pendents).forEach(function (k) { var p = st.pendents[k]; (perQui[p.qui] = perQui[p.qui] || []).push(p); });
    st.pendents = {};
    Object.keys(perQui).forEach(function (q) {
      var p0 = perQui[q][0];
      var cel = perQui[q].map(function (p) { return { Dia: p.Dia, Inici: p.Inici, Final: p.Final, Nivell: p.Nivell }; });
      var params = p0.tipus === 'Docent' ? { docent: p0.element, 'cel·les': cel } : { tipus: p0.tipus, element: p0.element, 'cel·les': cel };
      window.Cua.encuaDirecta('desaDesiderates', params, 'desiderates').then(function (r) {
        if (r && r.pestanya) A.estat.pestanyes.Disponibilitat = A.desplega(r.pestanya);
        if (!Object.keys(st.pendents).length && !st.pintant && A.estat.mode === 'horari' && window.Horari) window.Horari.pinta();
      }).catch(function (e) {
        if (!A.errorSessio(e)) A.toast('No s\'han pogut desar les desiderates: ' + (e.message || e), 'error');
        if (window.Horari) window.Horari.pinta();
      });
    });
  }
  function pendents() { return Object.keys(st.pendents).length; }

  /* ================= Tauler › Validació (director) ================= */
  var vv = { filtre: 'Pendent', obert: {} };
  function pintaValidacio(arrel, repintaTot) {
    A = window.App;
    var vermells = files().filter(function (d) { return d.Tipus === 'Docent' && d.Nivell === 'No' && d.Actiu !== false; });
    var estatDe = function (d) { return d['Validació'] || 'Pendent'; };
    var n = { Pendent: 0, Validada: 0, Rebutjada: 0 };
    vermells.forEach(function (d) { n[estatDe(d)] = (n[estatDe(d)] || 0) + 1; });

    arrel.appendChild(el('p', { class: 'ajuda', text: 'Franges en vermell («No posar classe aquí») que ha pintat el professorat. Les validades són obligatòries per al programa d\'horaris; les rebutjades compten com «Millor no».' }));
    var seg = el('div', { class: 'segmentat' });
    [['Pendent', '⏳ Pendents'], ['Validada', '✓ Validades'], ['Rebutjada', '✗ Rebutjades']].forEach(function (x) {
      var b = el('button', { type: 'button', class: vv.filtre === x[0] ? 'actiu' : '', text: x[1] + ' (' + (n[x[0]] || 0) + ')' });
      b.addEventListener('click', function () { vv.filtre = x[0]; repintaTot(); });
      seg.appendChild(b);
    });
    arrel.appendChild(el('div', { class: 'des-eines' }, [seg]));

    var llista = vermells.filter(function (d) { return estatDe(d) === vv.filtre; });
    if (!llista.length) { arrel.appendChild(el('p', { class: 'avis avis-info', text: vv.filtre === 'Pendent' ? 'No hi ha cap franja vermella pendent de validar.' : 'No n\'hi ha cap.' })); return; }
    var perDocent = {};
    llista.forEach(function (d) { (perDocent[String(d.Element)] = perDocent[String(d.Element)] || []).push(d); });
    var ordreDia = function (d) { return DIES.indexOf(d.Dia) * 10000 + (min(d.Inici) || 0); };
    Object.keys(perDocent).sort(function (a, b) { return nomDe(a).localeCompare(nomDe(b), 'ca'); }).forEach(function (acr) {
      var l = perDocent[acr].sort(function (a, b) { return ordreDia(a) - ordreDia(b); });
      var ids = l.map(function (d) { return d.ID; });
      var botons = accions(ids, true);
      var cap = el('div', { class: 'des-val-cap' }, [el('strong', { text: nomDe(acr) }), el('span', { class: 'suau', text: ' (' + acr + ') · ' + l.length + ' franges' }), el('span', { class: 'espai' })].concat(botons));
      var taula = el('table', { class: 'taula-gestio des-val-taula' }, [el('thead', {}, [el('tr', {}, ['Dia', 'Franja', 'Pintat per', 'Quan', vv.filtre === 'Pendent' ? '' : 'Decidit per', ''].map(function (t) { return el('th', { text: t }); }))])]);
      var cos = el('tbody');
      l.forEach(function (d) {
        cos.appendChild(el('tr', {}, [el('td', { text: d.Dia }), el('td', { text: hh(d.Inici) + '–' + hh(d.Final) }), el('td', { text: curt(d['Modificat per']) }),
          el('td', { text: data(d['Darrera modificació']) }), el('td', { text: curt(d['Validat per']) }), el('td', { class: 'des-val-acc' }, accions([d.ID], false))]));
      });
      taula.appendChild(cos);
      arrel.appendChild(el('div', { class: 'des-val-docent' }, [cap, taula]));
    });

    function accions(ids, totes) {
      var out = [];
      var fes = function (estat, text, cls) {
        var b = el('button', { type: 'button', class: 'boto boto-petit ' + cls, text: text + (totes && ids.length > 1 ? ' totes' : '') });
        b.addEventListener('click', function () {
          b.disabled = true;
          A.apiDirecta('validaDesiderates', { ids: ids, estat: estat }).then(function (r) {
            if (r && r.pestanya) A.estat.pestanyes.Disponibilitat = A.desplega(r.pestanya);
            A.toast(estat === 'Validada' ? 'Validat' : estat === 'Rebutjada' ? 'Rebutjat' : 'Torna a pendent', 'ok');
            repintaTot();
          }).catch(function (e) { b.disabled = false; if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
        });
        out.push(b);
      };
      if (vv.filtre !== 'Validada') fes('Validada', '✓ Valida', 'boto-ok');
      if (vv.filtre !== 'Rebutjada') fes('Rebutjada', '✗ Rebutja', 'boto-secundari');
      if (vv.filtre !== 'Pendent') fes('Pendent', '↺ A pendent', 'boto-secundari');
      return out;
    }
  }
  function nombrePendents() {
    A = window.App;
    return files().filter(function (d) { return d.Tipus === 'Docent' && d.Nivell === 'No' && (d['Validació'] || 'Pendent') === 'Pendent'; }).length;
  }

  window.Desiderates = { pinta: pinta, pintaValidacio: pintaValidacio, nombrePendents: nombrePendents, pendents: pendents, NIVELLS: NIVELLS };
})();
