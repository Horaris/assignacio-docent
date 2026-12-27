/* Gestió d'Horaris · Permisos (només administrador)
 * Sis grups plegables: Administradors, Administradors de sucre, Equip directiu, Caps de departament, Coordinació i Professorat.
 * Cada persona té dos botons generals (Visualització i Edició; el professorat només Visualització) i uns interruptors per àrea.
 *   Verd / vermell: el que diu l'estat del curs.  Blau: excepció feta a mà (amb ↺ per tornar a l'estat).
 *   ⚠: l'excepció dona un permís amb el botó general apagat (se salta la norma general).
 * El càlcul el fa el servidor (acció permisosPersones), així la pantalla diu exactament el que l'app aplica. */
(function () {
  'use strict';

  var A = null, dades = null, carregant = false;
  var plegat = {};                        // grup o departament → true si està plegat
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, f) { return A.el(t, a, f); }

  var GRUPS = [
    ['Administrador', 'Administradors', 'Sempre ho poden fer tot. Només es posen i es treuen directament al full (pestanya Correus).'],
    ['Administrador de sucre', 'Administradors de sucre', 'Veuen l\'app com l\'administrador (sense dades personals). «Edita»: fan canvis de prova que es desfan al cap d\'un minut; mai es desa res.'],
    ['Equip directiu', 'Equip directiu', 'Per defecte ho poden fer tot. Només es posen i es treuen directament al full (pestanya Correus).'],
    ['Cap de departament', 'Caps de departament', 'Per defecte fan el que diu l\'estat del curs per al seu departament.'],
    ['Coordinació', 'Coordinació', 'Els mateixos interruptors que els caps, però per defecte en vermell. Si en poses algun en verd, ho poden fer als grups del seu nivell.'],
    ['Professorat', 'Professorat', 'Per defecte veuen el que diu l\'estat del curs i el que ha fet visible el cap del seu departament.']
  ];

  function carrega() {
    if (carregant) return;
    carregant = true;
    A.carregant(true, 'Llegint els permisos…');
    A.api('permisosPersones', {}).then(function (r) {
      carregant = false; A.carregant(false); dades = r; pinta();
    }).catch(function (e) {
      carregant = false; A.carregant(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
      var arrel = $('vista-permisos');
      arrel.innerHTML = '';
      arrel.appendChild(el('p', { class: 'avis avis-alerta', text: 'No s\'han pogut llegir els permisos: ' + e.message + ' (cal la versió nova de l\'Apps Script).' }));
    });
  }

  /** Desa en segon pla: el canvi es veu al moment, s'envia en cua (indicador «Desant…» a dalt a la dreta)
   *  i es pot continuar treballant. Quan el servidor respon l'últim canvi, es repinta amb les dades de debò. */
  var pendents = 0;
  function aplicaLocal(params) {
    var llista = [];
    var grups = (dades && dades.grups) || {};
    Object.keys(grups).forEach(function (g) { (grups[g] || []).forEach(function (p) { llista.push(p); }); });
    llista.filter(function (p) { return (params.ids && p.ids && JSON.stringify(p.ids) === JSON.stringify(params.ids)) || (params.id && p.id === params.id); }).forEach(function (p) {
      if ('visual' in params) p.visual = params.visual;
      if ('edicio' in params) p.edicio = params.edicio;
      if (params.mode) p.mode = params.mode;
      if (params.nivells) p.nivells = params.nivells;
      if (params.periode) { p.des = params.periode.des; p.fins = params.periode.fins; }
      if (params.excepcio) (p.arees || []).forEach(function (a) {
        if (a.id !== params.excepcio.area) return;
        var v = params.excepcio.valor;
        a.valor = v === null ? a.defecte : v; a.origen = v === null ? 'estat' : 'excepcio'; a.salta = false;
      });
    });
  }
  function desa(params, ok) {
    if (!window.Cua || !window.Cua.encuaDirecta) {          // sense cua (no hauria de passar): com abans
      A.carregant(true, 'Desant…');
      return A.api('desaPermisos', params).then(function (r) { A.carregant(false); dades = r; A.toast(ok || 'Permís desat', 'ok'); pinta(); })
        .catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); pinta(); });
    }
    try { aplicaLocal(params); } catch (e) { /* es veurà quan respongui el servidor */ }
    pinta();
    pendents++;
    return window.Cua.encuaDirecta('desaPermisos', params, 'permís').then(function (r) {
      pendents--;
      if (!pendents && r) { dades = r; pinta(); }
    }, function () {
      pendents--;
      if (!pendents) { dades = null; carrega(); }        // ha fallat: es torna a llegir tal com és al full
    });
  }
  function pestanyaDe(p) { return p.rol === 'Professorat' ? 'Professorat' : 'Correus'; }

  /* ---------- Controls ---------- */
  /** Botó general (Visualització / Edició): interruptor basculant Sí (verd) | No (vermell); el costat actiu queda enfonsat. */
  function botoGeneral(text, actiu, fn, titol) {
    var b = el('button', { type: 'button', class: 'rocker' + (actiu ? ' encès' : ''), 'aria-pressed': String(actiu),
      title: titol || (text + ': ' + (actiu ? 'Sí' : 'No') + ' (clica per canviar-ho)'), 'aria-label': text + ': ' + (actiu ? 'Sí' : 'No') }, [
      el('span', { class: 'rk-marc' }, [el('span', { class: 'rk-tecla' }, [el('span', { class: 'rk-si', text: 'Sí' }), el('span', { class: 'rk-no', text: 'No' })])])]);
    b.addEventListener('click', function () { fn(!actiu); });
    return b;
  }
  /** Interruptor d'àrea: verd/vermell (estat del curs) o blau (excepció), amb ⚠ si se salta la norma general. */
  function interruptor(p, a) {
    var exc = a.origen === 'excepcio';
    var classe = 'perm-int ' + (exc ? 'blau' : a.valor ? 'verd' : 'vermell') + (a.valor ? ' encès' : '');
    var textOn = a.tipus === 'veu' ? 'Veu' : 'Pot editar', textOff = a.tipus === 'veu' ? 'No veu' : 'Bloquejat';
    var titol = a.nom + ': ' + (a.valor ? textOn : textOff) + (exc ? ' (excepció feta a mà)' : a.origen === 'general' ? ' (pel botó general)' : ' (segons l\'estat del curs)');
    var chk = el('input', { type: 'checkbox' });
    chk.checked = !!a.valor;
    var l = el('label', { class: classe, title: titol, 'aria-label': titol }, [chk,
      el('span', { class: 'perm-placa' }, [el('span', { class: 'pp-si', text: 'Sí' }), el('span', { class: 'pp-palanca' }, [el('span', { class: 'pp-vara' })]), el('span', { class: 'pp-no', text: 'No' })])]);
    chk.addEventListener('change', function () {
      var nou = chk.checked;
      var valor = nou === a.defecte ? null : nou;            // si torna a ser el de l'estat, no cal excepció
      if (valor !== null && nou && !a.general && !window.confirm('El botó general de ' + (a.tipus === 'veu' ? 'Visualització' : 'Edició') + ' és OFF.\n\nSi actives «' + a.nom + '», aquesta persona ho podrà fer igualment i se saltarà la norma general (sortirà ⚠). Continuar?')) { chk.checked = !nou; return; }
      desa(paramsPersona(p, { excepcio: { area: a.id, valor: valor } }), a.nom + ': ' + (nou ? textOn : textOff));
    });
    // Espai fix a la dreta per a ⚠ i ↺: així tots els interruptors queden alineats
    var extra = el('span', { class: 'perm-extra' });
    if (a.salta) extra.appendChild(el('span', { class: 'perm-perill', text: '⚠', title: 'Aquest permís se salta la norma general (el botó general és OFF)' }));
    if (exc) {
      var r = el('button', { type: 'button', class: 'perm-reset', text: '↺', title: 'Torna al que diu l\'estat del curs' });
      r.addEventListener('click', function () { desa(paramsPersona(p, { excepcio: { area: a.id, valor: null } }), a.nom + ': torna a l\'estat del curs'); });
      extra.appendChild(r);
    }
    return el('td', { class: 'c perm-cel' }, [el('div', { class: 'perm-cont' }, [l, extra])]);
  }
  function paramsPersona(p, extra) {
    var o = { pestanya: pestanyaDe(p) };
    if (p.ids) o.ids = p.ids; else o.id = p.id;
    return Object.assign(o, extra);
  }
  function persona(p) {
    if (p.rol === 'Professorat') return el('td', { class: 'perm-persona' }, [el('strong', { text: p.nom || p.acronim }), el('div', { class: 'suau', text: p.acronim })]);
    var cos = [el('strong', { text: p.carrec || p.correu }), el('div', { class: 'suau', text: p.correu })];
    if (p.rol === 'Coordinació') cos.push(selectorNivells(p));
    return el('td', { class: 'perm-persona' }, cos);
  }
  function selectorNivells(p) {
    var cont = el('div', { class: 'perm-nivells', title: 'Nivells (ensenyaments) dels grups que pot editar' });
    (dades.nivells || []).forEach(function (n) {
      var on = (p.nivells || []).indexOf(n.id) >= 0;
      var b = el('button', { type: 'button', class: 'xip-nivell' + (on ? ' on' : ''), text: n.id, title: n.nom });
      b.addEventListener('click', function () {
        var nou = (p.nivells || []).filter(function (x) { return x !== n.id; });
        if (!on) nou.push(n.id);
        desa({ pestanya: 'Correus', id: p.id, nivells: nou }, 'Nivell desat');
      });
      cont.appendChild(b);
    });
    return cont;
  }
  function botoTreu(p) {
    var b = el('button', { type: 'button', class: 'perm-treu', text: '✕', title: 'Treu aquest càrrec' });
    if (String(p.correu || '').toLowerCase() === dades.jo) { b.disabled = true; b.title = 'No et pots treure a tu mateix'; }
    b.addEventListener('click', function () {
      if (!window.confirm('Treure ' + (p.carrec || p.correu) + ' (' + p.rol + ')?\n\nDeixarà de tenir aquest càrrec a l\'app.')) return;
      A.carregant(true, 'Traient…');
      A.apiDirecta('esborraFila', { pestanya: 'Correus', id: p.id }).then(function () {
        A.carregant(false); A.toast('Càrrec tret', 'ok'); dades = null; carrega();
      }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
    });
    return el('td', { class: 'c' }, [b]);
  }

  /* ---------- Grups ---------- */
  function seccio(clau, titol, ajuda, n, cos, eines) {
    var obert = !plegat[clau];
    var cap = el('button', { type: 'button', class: 'perm-grup-cap', 'aria-expanded': String(obert) }, [
      el('span', { class: 'perm-fletxa', text: obert ? '▾' : '▸' }), el('span', { class: 'perm-grup-nom', text: titol }), el('span', { class: 'perm-compte', text: String(n) })]);
    cap.addEventListener('click', function () { plegat[clau] = obert; pinta(); });
    var s = el('section', { class: 'perm-grup' + (obert ? '' : ' plegat') }, [el('div', { class: 'perm-grup-barra' }, [cap].concat(eines || []))]);
    if (obert) { s.appendChild(el('p', { class: 'ajuda', text: ajuda })); s.appendChild(cos); }
    return s;
  }
  /** Amplades fixes perquè totes les taules quedin alineades: persona, botons generals i interruptors. */
  function colgroup(nGenerals, nArees, treure) {
    var c = [el('col', { style: 'width:300px' })];
    for (var i = 0; i < nGenerals; i++) c.push(el('col', { style: 'width:150px' }));
    for (var j = 0; j < nArees; j++) c.push(el('col', {}));
    if (treure) c.push(el('col', { style: 'width:46px' }));
    return el('colgroup', {}, c);
  }
  function capcalera(cols) {
    return el('thead', {}, [el('tr', {}, cols.map(function (c) { return el('th', { class: c[1] || '', text: c[0], title: c[2] || '' }); }))]);
  }

  function taulaCarrec(rol, llista) {
    var arees = dades.arees[rol] || [];
    var cols = [['Persona'], ['Visualització', 'c'], ['Edició', 'c']].concat(arees.map(function (a) { return [a[2], 'c']; }));
    var treure = rol === 'Cap de departament' || rol === 'Coordinació';
    if (treure) cols.push(['', 'c']);
    var t = el('table', { class: 'taula-gestio taula-permisos' }, [colgroup(2, arees.length, treure), capcalera(cols)]);
    var cos = el('tbody');
    llista.forEach(function (p) {
      var tr = el('tr', { class: !p.visual ? 'fila-bloquejada' : '' }, [persona(p),
        el('td', { class: 'c' }, [botoGeneral('Visualització', p.visual, function (v) { desa(paramsPersona(p, { visual: v }), 'Visualització ' + (v ? 'ON' : 'OFF')); })]),
        el('td', { class: 'c' }, [botoGeneral('Edició', p.edicio, function (v) { desa(paramsPersona(p, { edicio: v }), 'Edició ' + (v ? 'ON' : 'OFF')); })])
      ]);
      p.arees.forEach(function (a) { tr.appendChild(interruptor(p, a)); });
      if (treure) tr.appendChild(botoTreu(p));
      cos.appendChild(tr);
    });
    if (!llista.length) cos.appendChild(el('tr', {}, [el('td', { colspan: String(cols.length), class: 'buit', text: 'No n\'hi ha cap.' })]));
    t.appendChild(cos);
    return el('div', { class: 'gestio-taula' }, [t]);
  }
  function taulaAdmins(llista) {
    var t = el('table', { class: 'taula-gestio taula-permisos' }, [colgroup(0, 1, false), capcalera([['Persona'], ['Permisos']])]);
    var cos = el('tbody');
    llista.forEach(function (p) { cos.appendChild(el('tr', {}, [persona(p), el('td', { class: 'suau', text: 'Ho pot fer tot, sempre.' })])); });
    t.appendChild(cos);
    return el('div', { class: 'gestio-taula' }, [t]);
  }
  function taulaSucre(llista) {
    var t = el('table', { class: 'taula-gestio taula-permisos' }, [colgroup(0, 2, true), capcalera([['Persona'], ['Mode', 'c'], ['Període actiu', 'c', 'Si poses dates, només té el càrrec entre aquestes dues dates (incloses). Sense dates: sempre.'], ['', 'c']])]);
    var cos = el('tbody');
    llista.forEach(function (p) {
      var seg = el('div', { class: 'segmentat perm-tres' });
      (dades.modesSucre || []).forEach(function (m) {
        var b = el('button', { type: 'button', class: (p.mode === m ? 'actiu ' : '') + 'mode-' + m.replace(/\s+/g, '-').toLowerCase(), text: m });
        b.addEventListener('click', function () { if (p.mode !== m) desa({ pestanya: 'Correus', id: p.id, mode: m }, 'Mode: ' + m); });
        seg.appendChild(b);
      });
      cos.appendChild(el('tr', { class: p.dinsPeriode === false ? 'fila-bloquejada' : '' }, [persona(p), el('td', { class: 'c' }, [seg]), el('td', { class: 'c' }, [periode(p)]), botoTreu(p)]));
    });
    if (!llista.length) cos.appendChild(el('tr', {}, [el('td', { colspan: '4', class: 'buit', text: 'No n\'hi ha cap.' })]));
    t.appendChild(cos);
    return el('div', { class: 'gestio-taula' }, [t]);
  }
  function taulaProfessorat(llista) {
    var arees = dades.arees.Professorat || [];
    var perDep = {}, nomsDep = {};
    ((A.estat.pestanyes.Departaments || {}).files || []).forEach(function (d) { nomsDep[d.ID] = d.Nom || ''; });
    llista.forEach(function (p) { var d = String(p.departament || '(sense departament)'); (perDep[d] = perDep[d] || []).push(p); });
    var cols = [['Docent'], ['Visualització', 'c']].concat(arees.map(function (a) { return [a[2], 'c']; }));
    var t = el('table', { class: 'taula-gestio taula-permisos' }, [colgroup(1, arees.length, false), capcalera(cols)]);
    Object.keys(perDep).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).forEach(function (d) {
      var clau = 'dep:' + d, obert = !plegat[clau], fs = perDep[d].sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'ca'); });
      var nExc = fs.filter(function (p) { return !p.visual || p.arees.some(function (a) { return a.origen === 'excepcio'; }); }).length;
      var capDep = el('tr', { class: 'fila-grup perm-dep' }, [el('td', { colspan: String(cols.length) }, [
        el('span', { class: 'perm-fletxa', text: obert ? '▾' : '▸' }), el('strong', { text: d }), ' ', el('span', { class: 'suau', text: (nomsDep[d] || '') + ' · ' + fs.length + ' docents' + (nExc ? ' · ' + nExc + ' amb excepcions' : '') })])]);
      capDep.addEventListener('click', function () { plegat[clau] = obert; pinta(); });
      var tb = el('tbody', {}, [capDep]);
      if (obert) fs.forEach(function (p) {
        var tr = el('tr', { class: !p.visual ? 'fila-bloquejada' : '' }, [persona(p),
          el('td', { class: 'c' }, [botoGeneral('Visualització', p.visual, function (v) { desa(paramsPersona(p, { visual: v }), 'Visualització ' + (v ? 'ON' : 'OFF')); })])]);
        p.arees.forEach(function (a) { tr.appendChild(interruptor(p, a)); });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
    });
    return el('div', { class: 'gestio-taula' }, [t]);
  }

  /** Dates d'inici i final (opcionals) del càrrec, amb l'estat d'avui. */
  function periode(p) {
    var des = el('input', { type: 'date', value: p.des || '', title: 'Actiu des de' });
    var fins = el('input', { type: 'date', value: p.fins || '', title: 'Actiu fins a (inclòs)' });
    function canvia() {
      if (des.value && fins.value && fins.value < des.value) { A.toast('La data final no pot ser anterior a la inicial', 'error'); return; }
      desa({ pestanya: 'Correus', id: p.id, periode: { des: des.value, fins: fins.value } }, 'Període desat');
    }
    des.addEventListener('change', canvia); fins.addEventListener('change', canvia);
    var estat = !p.des && !p.fins ? el('span', { class: 'perm-periode-estat sempre', text: 'Sempre' })
      : el('span', { class: 'perm-periode-estat ' + (p.dinsPeriode ? 'actiu' : 'inactiu'), text: p.dinsPeriode ? 'Actiu ara' : 'Fora de període' });
    return el('div', { class: 'perm-periode' }, [des, el('span', { class: 'suau', text: '→' }), fins, estat]);
  }

  /* ---------- Afegir un càrrec ---------- */
  function afegeixCarrec() {
    var rol = el('select', {}, ['Cap de departament', 'Coordinació', 'Administrador de sucre'].map(function (r) { return el('option', { value: r, text: r }); }));
    var correu = el('input', { type: 'email', placeholder: 'nom.cognom@biada.net' });
    var carrec = el('input', { type: 'text', placeholder: 'p. ex. Cap de seminari de Química' });
    var dep = el('select', {}, [el('option', { value: '', text: '— Tria el departament —' })].concat(((A.estat.pestanyes.Departaments || {}).files || [])
      .filter(function (d) { return d.Actiu !== false; }).map(function (d) { return el('option', { value: d.ID, text: d.ID + ' · ' + (d.Nom || '') }); })));
    var filaDep = el('label', { class: 'camp' }, ['Departament', dep]);
    var des = el('input', { type: 'date' }), fins = el('input', { type: 'date' });
    var filaPer = el('div', { class: 'camp' }, ['Període actiu (opcional; sense dates, sempre)', el('div', { class: 'perm-periode' }, [des, el('span', { text: '→' }), fins])]);
    function mostra() { filaDep.hidden = rol.value !== 'Cap de departament'; filaPer.hidden = rol.value !== 'Administrador de sucre'; }
    rol.addEventListener('change', mostra); mostra();
    var fons = el('div', { class: 'modal-fons' });
    var ok = el('button', { type: 'button', class: 'boto', text: 'Afegeix' });
    var no = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
    fons.appendChild(el('div', { class: 'modal' }, [
      el('h2', { text: 'Afegeix un càrrec' }),
      el('p', { class: 'ajuda', text: 'Administradors i equip directiu només es poden afegir directament al full (pestanya Correus).' }),
      el('label', { class: 'camp' }, ['Rol', rol]), el('label', { class: 'camp' }, ['Correu', correu]),
      el('label', { class: 'camp' }, ['Càrrec (el nom que es veu)', carrec]), filaDep, filaPer,
      el('div', { class: 'modal-botons' }, [no, ok])]));
    document.body.appendChild(fons);
    correu.focus();
    no.addEventListener('click', function () { fons.remove(); });
    ok.addEventListener('click', function () {
      var c = correu.value.trim().toLowerCase();
      if (!/@biada\.net$/.test(c)) { A.toast('El correu ha de ser @biada.net', 'error'); return; }
      if (rol.value === 'Cap de departament' && !dep.value) { A.toast('Tria el departament', 'error'); return; }
      var valors = { Correu: c, Rol: rol.value, 'Càrrec': carrec.value.trim() || rol.value, Actiu: true };
      if (rol.value === 'Cap de departament') valors.Departament = dep.value;
      A.carregant(true, 'Afegint…');
      if (des.value && fins.value && fins.value < des.value) { A.carregant(false); A.toast('La data final no pot ser anterior a la inicial', 'error'); return; }
      // Directament al servidor (no en segon pla): cal l'ID de debò per desar-hi el període i tornar a llegir els permisos
      A.apiDirecta('afegeix', { pestanya: 'Correus', valors: valors }).then(function (r) {
        var dates = rol.value === 'Administrador de sucre' && (des.value || fins.value) && r && r.fila;
        return dates ? A.apiDirecta('desaPermisos', { pestanya: 'Correus', id: r.fila.ID, periode: { des: des.value, fins: fins.value } }) : null;
      }).then(function () {
        A.carregant(false); fons.remove(); A.toast('Càrrec afegit', 'ok'); dades = null; carrega();
        if (A.recarregaPestanyes) A.recarregaPestanyes(['Correus'], true);
      }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
    });
  }

  /* ---------- Pantalla ---------- */
  function pinta() {
    A = window.App;
    var arrel = $('vista-permisos');
    if (!dades) { arrel.innerHTML = ''; carrega(); return; }
    arrel.innerHTML = '';
    var totPlegat = GRUPS.every(function (g) { return plegat[g[0]]; });
    var plega = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: totPlegat ? '▾ Desplega-ho tot' : '▸ Plega-ho tot' });
    plega.addEventListener('click', function () {
      var p = !totPlegat;
      GRUPS.forEach(function (g) { plegat[g[0]] = p; });
      dades.grups.Professorat.forEach(function (x) { plegat['dep:' + String(x.departament || '(sense departament)')] = p; });
      pinta();
    });
    var afegeix = el('button', { type: 'button', class: 'boto boto-petit', text: '+ Afegeix un càrrec' });
    afegeix.addEventListener('click', afegeixCarrec);
    var recarrega = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '↻ Actualitza' });
    recarrega.addEventListener('click', function () { dades = null; carrega(); });
    arrel.appendChild(el('div', { class: 'capcalera-seccio' }, [
      el('div', {}, [el('h1', { text: 'Permisos' }),
        el('p', { class: 'subtitol', text: 'Curs ' + ((A.estat.cursos && A.estat.cursos.curs && A.estat.cursos.curs.Curs) || '') + ' · estat «' + dades.estat + '». Per defecte, cadascú fa el que diu l\'estat del curs; aquí pots afegir-hi o treure-hi permisos persona per persona.' })])
    ]));
    arrel.appendChild(el('div', { class: 'eines-gestio perm-eines' }, [plega, afegeix, recarrega,
      el('span', { class: 'perm-llegenda' }, [
        el('span', { class: 'perm-mostra verd' }), 'segons l\'estat: pot ', el('span', { class: 'perm-mostra vermell' }), 'segons l\'estat: bloquejat ',
        el('span', { class: 'perm-mostra blau' }), 'excepció (↺ la treu) ', el('span', { class: 'perm-perill', text: '⚠' }), ' se salta el botó general'])]));
    GRUPS.forEach(function (g) {
      var llista = dades.grups[g[0]] || [], cos;
      if (g[0] === 'Administrador') cos = taulaAdmins(llista);
      else if (g[0] === 'Administrador de sucre') cos = taulaSucre(llista);
      else if (g[0] === 'Professorat') cos = taulaProfessorat(llista);
      else cos = taulaCarrec(g[0], llista);
      var eines = [];
      if (g[0] === 'Professorat' && !plegat.Professorat) {
        var deps = llista.map(function (x) { return 'dep:' + String(x.departament || '(sense departament)'); });
        var tots = deps.length && deps.every(function (k) { return plegat[k]; });
        var b = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: tots ? '▾ Desplega tots els departaments' : '▸ Plega tots els departaments' });
        b.addEventListener('click', function () { deps.forEach(function (k) { plegat[k] = !tots; }); pinta(); });
        eines.push(b);
      }
      if (g[0] === 'Professorat') eines.push(controlDesiderates());
      arrel.appendChild(seccio(g[0], g[1], g[2], llista.length, cos, eines));
    });
    arrel.appendChild(seccioMotor());
  }

  /* ---------- Ús del motor d'horaris per persona ---------- */
  var usMotor = null, carregantMotor = false;
  function seccioMotor() {
    var obert = plegat.motor === false;
    var cos;
    if (obert && !usMotor && !carregantMotor) {
      carregantMotor = true;
      A.apiDirecta('usosMotor', {}).then(function (r) { carregantMotor = false; usMotor = r; pinta(); })
        .catch(function (e) { carregantMotor = false; if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
    }
    if (!usMotor) cos = el('p', { class: 'suau', text: 'Carregant…' });
    else {
      var vcpu = usMotor.vcpu || 4;
      var desa = function (correu, camp, valor) {
        var p = { correu: correu }; p[camp] = valor;
        A.carregant(true, 'Desant…');
        A.apiDirecta('desaUsMotor', p).then(function (r) { A.carregant(false); usMotor = r; A.toast('Ús del motor desat', 'ok'); pinta(); })
          .catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); pinta(); });
      };
      var num = function (p, camp, placeholder, titol) {
        var i = el('input', { type: 'number', min: '0', step: camp === 'segons' ? '0.1' : '1', value: p[camp] === '' ? '' : String(p[camp]), placeholder: placeholder || '', class: 'perm-motor-num', title: titol || '' });
        i.addEventListener('change', function () { desa(p.correu, camp, i.value === '' ? '' : Number(i.value)); });
        return i;
      };
      var tot = usMotor.persones.reduce(function (a, p) { a.n += p.n; a.s += p.segons; return a; }, { n: 0, s: 0 });
      cos = el('div', {}, [
        el('table', { class: 'taula perm-motor' }, [
          el('thead', {}, [el('tr', {}, [['Persona'], ['Càrrec'], ['Vegades', 'c'], ['Segons de càlcul', 'c'], ['Segons de CPU', 'c', 'Segons de càlcul × ' + vcpu + ' vCPU (el que factura Google Cloud)'], ['Límit al dia', 'c', 'Buit = 20; 0 = no el pot fer servir. L\'equip directiu i l\'administrador no tenen límit.'], ['Darrer ús', 'c']]
            .map(function (c) { return el('th', { class: c[1] || '', text: c[0], title: c[2] || '' }); }))]),
          el('tbody', {}, usMotor.persones.map(function (p) {
            return el('tr', {}, [
              el('td', { text: p.correu }),
              el('td', { class: 'suau', text: p.rols.join(', ') + (p.departaments.length ? ' · ' + p.departaments.join(', ') : '') }),
              el('td', { class: 'c' }, [num(p, 'n')]),
              el('td', { class: 'c' }, [num(p, 'segons')]),
              el('td', { class: 'c', text: String(p.cpu) }),
              el('td', { class: 'c' }, [num(p, 'limitDia', '20')]),
              el('td', { class: 'c suau', text: p.darrer || '—' })]);
          }))]),
        el('p', { class: 'suau', text: 'Total: ' + tot.n + ' vegades · ' + Math.round(tot.s) + ' s de càlcul · ' + Math.round(tot.s * vcpu) + ' s de CPU. Canvia un número i es desa sol (per posar un comptador a zero, escriu 0).' })
      ]);
    }
    var cap = el('button', { type: 'button', class: 'perm-grup-cap', 'aria-expanded': String(obert) }, [
      el('span', { class: 'perm-fletxa', text: obert ? '▾' : '▸' }), el('span', { class: 'perm-grup-nom', text: '⚙️ Ús del motor d\'horaris' }),
      el('span', { class: 'perm-compte', text: usMotor ? String(usMotor.persones.reduce(function (a, p) { return a + p.n; }, 0)) : '' })]);
    cap.addEventListener('click', function () { plegat.motor = obert; if (!obert) usMotor = null; pinta(); });
    var s = el('section', { class: 'perm-grup' + (obert ? '' : ' plegat') }, [el('div', { class: 'perm-grup-barra' }, [cap])]);
    if (obert) { s.appendChild(el('p', { class: 'ajuda', text: 'Quantes vegades ha fet córrer el motor cada persona i quant temps ha calculat. Pots corregir els comptadors i posar un límit de vegades al dia a cada cap.' })); s.appendChild(cos); }
    return s;
  }

  /** Desiderates: botó general per a tot el professorat, amb dates d'inici i final opcionals.
   *  Amb el xec individual (columna «Desiderates») un docent hi pot entrar encara que el període s'hagi acabat. */
  function controlDesiderates() {
    var c = dades.desiderates || { obertes: false, des: '', fins: '' };
    var avui = new Date(); avui = avui.getFullYear() + '-' + ('0' + (avui.getMonth() + 1)).slice(-2) + '-' + ('0' + avui.getDate()).slice(-2);
    var dins = c.obertes && (!c.des || avui >= c.des) && (!c.fins || avui <= c.fins);
    var des = el('input', { type: 'date', value: c.des || '', title: 'Des de' }), fins = el('input', { type: 'date', value: c.fins || '', title: 'Fins a (inclòs)' });
    function desaC(obertes) {
      if (des.value && fins.value && fins.value < des.value) { A.toast('La data final no pot ser anterior a la inicial', 'error'); return; }
      A.carregant(true, 'Desant…');
      A.apiDirecta('desaConfigDesiderates', { obertes: obertes, des: des.value, fins: fins.value }).then(function (r) {
        A.carregant(false); dades = r; A.toast('Desiderates: desat', 'ok'); pinta();
      }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
    }
    des.addEventListener('change', function () { desaC(c.obertes); });
    fins.addEventListener('change', function () { desaC(c.obertes); });
    var chk = el('input', { type: 'checkbox' });
    chk.checked = !!c.obertes;
    chk.addEventListener('change', function () { desaC(chk.checked); });
    return el('div', { class: 'perm-desiderates', title: 'Si està marcat, tot el professorat pot entrar les seves desiderates entre aquestes dates (sense dates: sempre). La columna «Desiderates» de cada docent ho canvia per a aquella persona: amb el xec individual hi pot entrar encara que el període hagi acabat.' }, [
      el('label', { class: 'perm-des-chk' }, [chk, ' 🖍 Desiderates per a tot el professorat']),
      el('span', { class: 'perm-periode' }, [des, el('span', { class: 'suau', text: '→' }), fins]),
      el('span', { class: 'perm-periode-estat ' + (dins ? 'actiu' : 'inactiu'), text: !c.obertes ? 'Tancades' : dins ? 'Obertes ara' : 'Fora de període' })]);
  }

  window.Permisos = {
    disponible: function () { A = window.App; var r = (A.estat.perfil && A.estat.perfil.rols) || []; return r.indexOf('Administrador') >= 0; },
    pinta: function () { A = window.App; dades = null; pinta(); }
  };
})();
