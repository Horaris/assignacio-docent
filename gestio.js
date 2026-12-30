/* Assignació docent · Fase 3: gestió del professorat i dels càrrecs (administrador i equip directiu) */
(function () {
  'use strict';

  var A = null;
  var vista = {
    prof: { cerca: '', dep: '', nomesAvisos: false, nomesPendents: false, inactiusOberts: false, plegats: {}, sub: 'llista', tancadesObertes: false },
    carr: { cerca: '', nomesIncidencies: false, nomesSenseDocent: false, plegats: {} },
    modal: null
  };
  // Es recorda la vista en refrescar la pàgina (F5)
  var MEM = 'gho_vista_gestio';
  try { var mem = JSON.parse(sessionStorage.getItem(MEM) || 'null'); if (mem) vista.prof.sub = mem.sub || vista.prof.sub; } catch (e) { /* res */ }
  function recorda() { try { sessionStorage.setItem(MEM, JSON.stringify({ sub: vista.prof.sub })); } catch (e) { /* res */ } }
  var $ = function (id) { return document.getElementById(id); };
  var CONTROL = ['ID', 'Actiu', 'Darrera modificació', 'Modificat per', 'Versió', 'Major de 55 a 1/9'];

  /* ================= Utilitats ================= */
  function el(t, a, f) { return A.el(t, a, f); }
  function taula(nom) { return A.estat.pestanyes[nom] || { columnes: [], files: [] }; }
  function files(nom) { return taula(nom).files.filter(function (f) { return f.Actiu !== false; }); }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function nomComplet(f) { return [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' '); }
  function esquema(nom) { return A.estat.esquema[nom] || []; }
  function xip(text, clau, extra) {
    var c = A.color(clau || text), x = el('span', { class: 'xip ' + (extra || ''), text: text });
    x.style.background = c.fons; x.style.color = c.text; x.style.borderColor = c.vora;
    return x;
  }
  function ctxHores() { return window.Assignacio && window.Assignacio.context ? window.Assignacio.context() : { docents: {} }; }
  function progres(on, text) { if (window.Assignacio && window.Assignacio.progres) window.Assignacio.progres(on, text); }
  function acronimsActius() {
    var o = {};
    files('Professorat').forEach(function (f) { if (f['Acrònim']) o[String(f['Acrònim'])] = f; });
    return o;
  }
  function correuValid(c) { return /@biada\.net$/i.test(String(c || '').trim()); }

  /** Blocs i places de càrrec amb un docent que ja no és al professorat actiu. */
  function pendentsReassignar() {
    var act = acronimsActius(), out = { blocs: [], carrecs: [] };
    files('Blocs').forEach(function (b) {
      ['Docent 1', 'Docent 2'].forEach(function (k) { if (b[k] && !act[String(b[k])]) out.blocs.push({ bloc: b, acr: String(b[k]) }); });
    });
    files('Càrrecs').forEach(function (c) { if (c.Docent && !act[String(c.Docent)]) out.carrecs.push(c); });
    return out;
  }

  /* ================= Crides al servidor ================= */
  function crida(accio, params, text) {
    progres(true, text || 'Desant…');
    return A.api(accio, params).then(function (r) { progres(false); return r; }, function (e) {
      progres(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
      throw e;
    });
  }
  function posaFila(nom, fila) {
    var t = taula(nom);
    var vella = t.files.filter(function (f) { return String(f.ID) === String(fila.ID); })[0];
    A.substitueixFila(nom, vella || null, fila);
  }
  function treuFila(nom, id) {
    var t = A.estat.pestanyes[nom];
    if (t) t.files = t.files.filter(function (f) { return String(f.ID) !== String(id); });
    A.substitueixFila(nom, null, null);
  }
  function refresca() { A.refrescaDades(); pinta(A.estat.mode); }

  /* ================= Formulari genèric ================= */
  /** Control per a una columna de l'esquema. Retorna { node, valor() → {ok, valor, error} } */
  function control(def, valor, opts) {
    opts = opts || {};
    var v = valor == null ? '' : valor, inp, node;
    if (def.tipus === 'bool') {
      inp = el('input', { type: 'checkbox' });
      inp.checked = v === true;
      node = el('label', { class: 'camp camp-bool' }, [inp, el('span', { text: def.nom })]);
      return { node: node, inp: inp, valor: function () { return { ok: true, valor: inp.checked }; } };
    }
    if (def.llista && !def.obert) {
      inp = el('select');
      inp.appendChild(el('option', { value: '', text: '—' }));
      (A.estat.llistes[def.llista] || []).forEach(function (o) { inp.appendChild(el('option', { value: String(o), text: etiquetaLlista(def.llista, o) })); });
      inp.value = String(v);
      node = el('label', { class: 'camp' }, [el('span', { text: def.nom }), inp]);
      return { node: node, inp: inp, valor: function () { return { ok: true, valor: inp.value }; } };
    }
    if (def.tipus === 'data') {
      inp = el('input', { type: 'date', value: String(v).slice(0, 10) });
      node = el('label', { class: 'camp' }, [el('span', { text: def.nom }), inp]);
      return { node: node, inp: inp, valor: function () { return { ok: true, valor: inp.value }; } };
    }
    if (def.ref) {
      var ops = A.opcionsDe(def) || [], id = 'dl-g-' + Math.random().toString(36).slice(2);
      var dl = el('datalist', { id: id });
      ops.forEach(function (o) { dl.appendChild(el('option', { value: o.valor + (o.etiqueta ? ' · ' + o.etiqueta : '') })); });
      inp = el('input', { type: 'text', list: id, placeholder: 'Escriu per cercar…' });
      var actual = ops.filter(function (o) { return o.valor === String(v); })[0];
      inp.value = actual ? actual.valor + (actual.etiqueta ? ' · ' + actual.etiqueta : '') : String(v);
      buidaEnEntrar(inp);
      node = el('label', { class: 'camp' }, [el('span', { text: def.nom }), inp, dl]);
      return { node: node, inp: inp, valor: function () {
        var t = textDe(inp).trim();
        if (!t) return { ok: true, valor: '' };
        var codi = t.split(' · ')[0].trim();
        if (ops.some(function (o) { return o.valor === codi; })) return { ok: true, valor: codi };
        var n = A.normalitza(t), c = ops.filter(function (o) { return A.normalitza(o.valor + ' ' + o.etiqueta).indexOf(n) >= 0; });
        if (c.length === 1) return { ok: true, valor: c[0].valor };
        return { ok: false, error: def.nom + ': tria una opció de la llista ("' + t + '" no hi és).' };
      } };
    }
    inp = el('input', { type: 'text', value: String(v), inputmode: def.tipus === 'num' ? 'decimal' : null });
    if (!opts.llistaSuggerida && def.llista && def.obert) opts.llistaSuggerida = (A.estat.llistes[def.llista] || []).map(String);
    if (opts.llistaSuggerida) {
      var id2 = 'dl-s-' + Math.random().toString(36).slice(2), dl2 = el('datalist', { id: id2 });
      opts.llistaSuggerida.forEach(function (x) { dl2.appendChild(el('option', { value: x })); });
      inp.setAttribute('list', id2);
      buidaEnEntrar(inp);
      node = el('label', { class: 'camp' }, [el('span', { text: def.nom }), inp, dl2]);
    } else node = el('label', { class: 'camp' }, [el('span', { text: def.nom }), inp]);
    return { node: node, inp: inp, valor: function () {
      var t = textDe(inp).trim();
      if (def.tipus === 'num' && t && isNaN(Number(t.replace(',', '.')))) return { ok: false, error: def.nom + ': ha de ser un número.' };
      return { ok: true, valor: def.tipus === 'num' && t ? Number(t.replace(',', '.')) : t };
    } };
  }
  function etiquetaLlista(llista, o) {
    if (llista === 'Jornada') return o === 1 ? 'Completa (1)' : o === 0.75 ? '0,75' : o === 0.5 ? 'Mitja (0,5)' : o === 0 ? 'Sense hores (0)' : String(o);
    if (llista === 'Situació') return { D: 'D · Definitiu', CS: 'CS · Comissió de serveis', I: 'I · Interí', L: 'L · Laboral', PP: 'PP · Provisional' }[o] || String(o);
    return String(o);
  }
  /** Amb valor escrit, el desplegable del navegador només mostra coincidències: en entrar al camp, el valor passa a text de fons. */
  function buidaEnEntrar(inp) {
    inp.addEventListener('focus', function () {
      if (inp.value) { inp.dataset.original = inp.value; inp.dataset.intacte = '1'; inp.placeholder = inp.value; inp.value = ''; }
    });
    inp.addEventListener('input', function () { inp.dataset.intacte = ''; });
    inp.addEventListener('blur', function () {
      if (!inp.value && inp.dataset.intacte === '1') inp.value = inp.dataset.original;
      inp.dataset.intacte = '';
      inp.placeholder = 'Escriu per cercar…';
    });
  }
  function textDe(inp) { return inp.value || (inp.dataset.intacte === '1' ? inp.dataset.original : '') || ''; }
  function iguals(a, b) { return String(a == null ? '' : a) === String(b == null ? '' : b); }

  function obreModal(titol, contingut, accionsEsq, accionsDreta) {
    tancaModal();
    var fons = el('div', { class: 'modal-fons' });
    var caixa = el('div', { class: 'modal modal-ample' }, [el('h3', {}, titol)].concat(contingut));
    var acc = el('div', { class: 'accions' }, accionsEsq.concat([el('span', { class: 'espai' })]).concat(accionsDreta || []));
    caixa.appendChild(acc);
    fons.appendChild(caixa);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tancaModal(); });
    caixa.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') tancaModal(); });
    document.body.appendChild(fons);
    vista.modal = fons;
    var primer = caixa.querySelector('input:not([list]):not([type=checkbox]),select');
    if (primer) primer.focus();
    return fons;
  }
  function tancaModal() { if (vista.modal) { vista.modal.remove(); vista.modal = null; } }
  function boto(text, classe, fn) {
    var b = el('button', { type: 'button', class: 'boto ' + (classe || ''), text: text });
    b.addEventListener('click', fn);
    return b;
  }

  /* ================================================================
   *  PROFESSORAT
   * ================================================================ */
  function pintaProfessorat() {
    var arrel = $('vista-professorat');
    arrel.innerHTML = '';
    var ctx = ctxHores(), st = vista.prof;
    var profes = files('Professorat'), deps = {};
    profes.forEach(function (f) { deps[f.Departament || '—'] = true; });
    var perCorreu = {};
    profes.forEach(function (f) { var c = String(f['Correu biada'] || '').toLowerCase(); if (c) (perCorreu[c] = perCorreu[c] || []).push(f); });
    var pend = pendentsReassignar();

    // Capçalera
    var nSenseCorreu = profes.filter(function (f) { return !correuValid(f['Correu biada']) && f.Vacant !== true; }).length;
    arrel.appendChild(el('div', { class: 'cap-dep' }, [
      el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Professorat' })]),
      el('div', { class: 'indicadors' }, [
        indicador(String(profes.length), 'dotacions actives', 'ok'),
        indicador(String(nSenseCorreu), 'sense correu @biada.net', nSenseCorreu ? 'avis' : 'ok'),
        indicador(String(pend.blocs.length + pend.carrecs.length), 'pendents de reassignar', pend.blocs.length + pend.carrecs.length ? 'no' : 'ok')
      ]),
      el('div', { class: 'botons-cap' }, [
        (A.estat.permisos || {}).professorat ? boto('+ Vacant', 'boto-secundari', editorVacants) : null,
        boto('+ Nou docent', '', function () { editorDocent(null); })])
    ]));

    // Submenú: llista del professorat o substitucions per baixa
    var actives = substitucions().filter(function (s) { return s.Estat !== 'Tancada'; });
    var subs = el('div', { class: 'subvistes' });
    var opcionsSub = [['llista', '👩‍🏫 Professorat'], ['substitucions', '🩹 Substitucions' + (actives.length ? ' (' + actives.length + ' actives)' : '')]];
    if (A.estat.pestanyes.Dotacions) opcionsSub.push(['dotacions', '📋 Dotacions']);
    if (st.sub === 'dotacions' && !A.estat.pestanyes.Dotacions) st.sub = 'llista';
    opcionsSub.forEach(function (x) {
      var b = el('button', { type: 'button', class: 'subvista' + (st.sub === x[0] ? ' actiu' : ''), text: x[1] });
      b.addEventListener('click', function () { st.sub = x[0]; pintaProfessorat(); });
      subs.appendChild(b);
    });
    arrel.appendChild(subs);
    if (st.sub === 'substitucions') { pintaSubstitucions(arrel); return; }
    if (st.sub === 'dotacions') { pintaDotacions(arrel); return; }

    if (pend.blocs.length || pend.carrecs.length) arrel.appendChild(panellPendents(pend));

    // Eines
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca per nom, acrònim, correu o especialitat…', value: st.cerca });
    cerca.addEventListener('input', function () { st.cerca = cerca.value; pintaTaulaProf(); });
    var selDep = el('select', { class: 'filtre-dep' }, [el('option', { value: '', text: 'Tots els departaments' })]);
    Object.keys(deps).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).forEach(function (d) { selDep.appendChild(el('option', { value: d, text: d })); });
    selDep.value = st.dep;
    selDep.addEventListener('change', function () { st.dep = selDep.value; pintaTaulaProf(); });
    var avisos = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Només amb avisos']);
    avisos.firstChild.checked = st.nomesAvisos;
    avisos.firstChild.addEventListener('change', function () { st.nomesAvisos = this.checked; pintaTaulaProf(); });
    var plega = el('button', { type: 'button', class: 'boto-plega' });
    var einesProf = [plega, cerca, selDep, avisos];
    if (cursNou()) {
      var pend = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Només pendents de confirmar']);
      pend.firstChild.checked = st.nomesPendents;
      pend.firstChild.addEventListener('change', function () { st.nomesPendents = this.checked; pintaTaulaProf(); });
      einesProf.push(pend);
      var cur = A.estat.cursos.curs;
      if (A.estat.perfil.rols.indexOf('Administrador') >= 0 && cur.Estat === 'En preparació') {
        einesProf.push(boto('↺ Reinicia la continuïtat (proves)', 'boto-secundari boto-petit', function () {
          if (!window.confirm('Tots els docents tornaran a l\'estat inicial: els definitius «Continua» i la resta «Pendent de confirmar». Segur?')) return;
          crida('reiniciaContinuitat', {}, 'Reiniciant…').then(function (r) { posaPestanyes({ Professorat: r.pestanya }); A.toast('Continuïtat reiniciada', 'ok'); pintaProfessorat(); });
        }));
      }
    }
    arrel.appendChild(el('div', { class: 'eines-gestio' }, einesProf));

    if (cursNou()) arrel.appendChild(resumMoviments(profes));
    var cont = el('div', { class: 'gestio-taula' });
    arrel.appendChild(cont);
    arrel.appendChild(seccioInactius());

    function pintaTaulaProf() {
      cont.innerHTML = '';
      var n = A.normalitza(st.cerca.trim());
      var llista = profes.filter(function (f) {
        if (st.dep && (f.Departament || '—') !== st.dep) return false;
        if (n && A.normalitza([f['Acrònim'], nomComplet(f), f['Correu biada'], f['Especialitat 1'], f['Especialitat 2'], f['Especialitat 3'], f.Departament].join(' ')).indexOf(n) < 0) return false;
        if (st.nomesAvisos && !avisosDocent(f, ctx, perCorreu).length) return false;
        if (st.nomesPendents && cursNou() && continuitat(f) !== 'Pendent de confirmar') return false;
        if (st.mov && categoriaMov(f) !== st.mov) return false;
        return true;
      });
      var grups = {}, ordre = [];
      llista.forEach(function (f) { var d = f.Departament || '—'; if (!grups[d]) { grups[d] = []; ordre.push(d); } grups[d].push(f); });
      // Primer els departaments d'FP i a sota els d'ESO i Batxillerat (els de especialitats no numèriques)
      ordre.sort(function (a, b) { return (esDepEsoBat(a, profes) - esDepEsoBat(b, profes)) || (a === '—') - (b === '—') || a.localeCompare(b, 'ca'); });
      // Plegar i desplegar els departaments (tots de cop o un a un clicant-ne la capçalera)
      var algunObert = ordre.some(function (d) { return !st.plegats[d]; });
      plega.textContent = algunObert ? '▸ Plega tots els departaments' : '▾ Desplega tots els departaments';
      plega.onclick = function () { ordre.forEach(function (d) { st.plegats[d] = algunObert; }); pintaTaulaProf(); };
      var filtrat = !!(n || st.nomesAvisos || st.nomesPendents || st.mov);
      if (!ordre.length) { cont.appendChild(el('p', { class: 'buit', text: 'Cap docent coincideix amb el filtre.' })); return; }
      var colsP = colsPersonal();
      var t = el('table', { class: 'taula-gestio taula-personal' }, [el('thead', {}, [el('tr', {}, colsP.map(function (c) { return th(c[0], c[1]); }))])]);
      var nCols = colsP.length;
      var cos = el('tbody');
      ordre.forEach(function (d) {
        var info = (taula('Departaments').files.filter(function (x) { return x.ID === d; })[0]) || {};
        var plegat = !filtrat && !!st.plegats[d];
        var cdg = colorDep(d);
        var fg = el('tr', { class: 'fila-grup clicable', title: plegat ? 'Clica per desplegar' : 'Clica per plegar', style: 'background:' + cdg.fons }, [el('td', { colspan: String(nCols), style: 'box-shadow: inset 4px 0 0 ' + cdg.vora + '; border-top: 2px solid ' + cdg.vora }, [
          el('span', { class: 'fletxa', text: plegat ? '▸ ' : '▾ ' }), xip(d), ' ', el('span', { text: info.Nom || '' }), el('span', { class: 'suau', text: ' · ' + grups[d].length })])]);
        fg.addEventListener('click', function () { st.plegats[d] = !plegat; pintaTaulaProf(); });
        cos.appendChild(fg);
        if (plegat) return;
        grups[d].sort(ordreDocents)
          .forEach(function (f) { cos.appendChild(filaPersonal(f, ctx, perCorreu, colsP)); });
      });
      t.appendChild(cos);
      cont.appendChild(t);
    }
    pintaTaulaProf();
  }

  /* ================= Curs nou: continuïtat del professorat ================= */
  var CONT = ['Continua', 'Pendent de confirmar', 'No continua', 'Nou'];
  function cursNou() { var c = A.estat.cursos && A.estat.cursos.curs; return !!(c && c["Curs d'origen"]); }
  function continuitat(f) { return CONT.indexOf(f['Continuïtat']) >= 0 ? f['Continuïtat'] : 'Pendent de confirmar'; }
  /** La continuïtat del professorat la decideix l'equip directiu (qui té l'àrea Professorat). */
  function potContinuitat() { return !!(A.estat.permisos || {}).professorat; }
  function selectorContinuitat(f) {
    var v = continuitat(f), classe = 'cont cont-' + (v === 'Continua' ? 'si' : v === 'No continua' ? 'no' : v === 'Nou' ? 'nou' : 'pend');
    if (!potContinuitat(f)) return el('span', { class: 'etiqueta-petita ' + classe, text: v });
    var s = el('select', { class: 'cont-sel ' + classe, title: 'Continuïtat al curs ' + A.estat.cursos.curs.Curs }, CONT.map(function (x) {
      var o = el('option', { value: x, text: x === 'Continua' ? '✓ Continua' : x === 'No continua' ? '✕ No continua' : x === 'Nou' ? '★ Nou' : '? Pendent' }); if (x === v) o.selected = true; return o;
    }));
    s.addEventListener('click', function (ev) { ev.stopPropagation(); });
    s.addEventListener('change', function () {
      crida('desaContinuitat', { acronims: [String(f['Acrònim'])], valor: s.value }, 'Desant…').then(function (r) {
        posaPestanyes({ Professorat: r.pestanya }); A.toast(f['Acrònim'] + ': ' + s.value, 'ok'); pintaProfessorat();
      }).catch(function () { pintaProfessorat(); });
    });
    return s;
  }

  /* ================= Dotacions del Departament (plantilla del concurs) ================= */
  // Cada recompte (O. Real, O. Def, Congelades, Vacants) té al costat els acrònims de qui hi correspon.
  var COLS_DOT = [
    { n: 'O. Real', d: 'Docents O. Real', t: 'Ocupació real: qui hi ha al centre' },
    { n: 'O. Def', d: 'Docents O. Def', t: 'Ocupació definitiva: qui té la plaça (D o L)' },
    { n: 'Congelades', d: 'Docents congelades', t: 'Places congelades' },
    { n: 'Vacants', d: 'Docents vacants', t: 'Places vacants' }
  ];
  var ALIES_ESP = { ADC: ['AA'], AA: ['ADC'] };
  var COLS_ARROSSEGA = ['O. Def', 'Congelades', 'Vacants'], arrDot = null;
  var SIT_TIPUS = { 1: ['D', 'CS', 'I', 'PP'], 2: ['L'] };
  function llistaAcr(v) { return String(v == null ? '' : v).split(/[,;\s]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function teEspecialitat(f, codi) {
    var c = String(codi || '').toUpperCase(), codis = [c].concat(ALIES_ESP[c] || []);
    return ['Especialitat 1', 'Especialitat 2', 'Especialitat 3'].some(function (k) { return codis.indexOf(String(f[k] || '').toUpperCase()) >= 0; });
  }
  /** Encaixa el docent amb la fila i la columna? (especialitat i tipus de plaça) */
  function encaixaDot(f, fila, col) {
    if (!teEspecialitat(f, fila.Especialitat)) return false;
    var sit = String(f['Situació'] || ''), tipus = num(fila.Tipus) === 2 ? 2 : 1;
    if (col.n === 'Vacants') return f.Vacant === true || !sit || SIT_TIPUS[tipus].indexOf(sit) >= 0;
    if (col.n === 'O. Def') return sit === (tipus === 2 ? 'L' : 'D');
    return SIT_TIPUS[tipus].indexOf(sit) >= 0 || (!sit && f.Vacant !== true);
  }
  function jornadaDe(f) { var j = f ? num(f.Jornada) : 1; return f && String(f.Jornada) !== '' ? j : 1; }
  /** Avís si el nombre de places no quadra amb la gent triada (sumant jornades). */
  function avisDot(fila, col) {
    var acrs = llistaAcr(fila[col.d]), act = acronimsActius(), suma = 0, desc = [];
    acrs.forEach(function (a) { if (act[a]) suma += jornadaDe(act[a]); else { suma += 1; desc.push(a); } });
    var n = num(fila[col.n]), out = [];
    if (acrs.length && Math.abs(suma - n) > 0.001) out.push('Hi ha ' + fmt(n) + ' i n\'has triat ' + fmt(suma) + ' (sumant jornades)');
    else if (!acrs.length && n > 0 && col.n !== 'Congelades' && col.n !== 'Vacants') out.push('Falten els acrònims (' + fmt(n) + ')');
    if (desc.length) out.push(desc.join(', ') + ' no és al professorat actiu');
    return out.join(' · ');
  }
  function quadraFila(f) { return Math.abs(num(f.Dotacions) - num(f['O. Def']) - num(f.Congelades) - num(f.Vacants)) < 0.001; }

  function pintaDotacions(arrel) {
    var st = vista.prof, pot = !!((A.estat.permisos || {}).dotacions || (A.estat.permisos || {}).professorat);
    if (st.dotCerca === undefined) { st.dotCerca = ''; st.dotAvisos = false; }
    var totes = files('Dotacions');
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca per especialitat o acrònim…', value: st.dotCerca });
    cerca.addEventListener('input', function () { st.dotCerca = cerca.value; pintaTaula(); });
    var avisos = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Només amb avisos']);
    avisos.firstChild.checked = st.dotAvisos;
    avisos.firstChild.addEventListener('change', function () { st.dotAvisos = this.checked; pintaTaula(); });
    arrel.appendChild(el('div', { class: 'eines-gestio' }, [cerca, avisos,
      pot ? boto('+ Fila', 'boto-secundari', function () { editorFilaDot(null); }) : null,
      el('span', { class: 'ajuda', text: 'T: 1 = funcionari (D, CS, PP, I) · 2 = laboral (L). Clica una cel·la per triar-hi els acrònims. Pots arrossegar un acrònim entre O. Def, Congelades i Vacants.' })]));
    var cont = el('div', { class: 'gestio-taula' });
    arrel.appendChild(cont);

    // Curs en preparació: la plantilla encara no està validada. Els acrònims es mostren segons la continuïtat:
    // «?» si està pendent de confirmar, desapareix si no continua, i a O. Real hi surt qui hi és ara (també els nous,
    // i qui ha canviat d'especialitat surt a la fila que li toca). No es desa res: és com es veu.
    var prov = cursNou(), extresReal = {};
    var colReal = COLS_DOT.filter(function (c) { return c.n === 'O. Real'; })[0];
    function visibles(f, c) {
      var act = acronimsActius();
      var l = llistaAcr(f[c.d]);
      if (!prov) return l;
      l = l.filter(function (a) {
        var p = act[a];
        if (!p) return c.n !== 'O. Real';                       // a O. Real només hi va gent que és al professorat
        if (continuitat(p) === 'No continua') return false;
        if (c.n === 'O. Real' && !encaixaDot(p, f, c)) return false;
        return true;
      });
      if (c.n === 'O. Real') (extresReal[f.ID] || []).forEach(function (a) { if (l.indexOf(a) < 0) l.push(a); });
      return l;
    }
    if (prov && colReal) {
      var jaHi = {};
      totes.forEach(function (f) { extresReal[f.ID] = []; });
      totes.forEach(function (f) { visibles(f, colReal).forEach(function (a) { jaHi[a] = true; }); });
      files('Professorat').forEach(function (p) {
        var a = String(p['Acrònim'] || '');
        if (!a || jaHi[a] || p.Vacant === true || continuitat(p) === 'No continua') return;
        var fila = totes.filter(function (f) { return encaixaDot(p, f, colReal); })[0];
        if (fila) { extresReal[fila.ID].push(a); jaHi[a] = true; }
      });
    }
    if (prov) arrel.insertBefore(el('p', { class: 'avis avis-info', text: '🛠 Plantilla provisional del curs ' + A.estat.cursos.curs.Curs + ': «?» = pendent de confirmar que continua. Qui no continua no hi surt, i a O. Real hi apareixen els nous i qui ha canviat d\'especialitat. Quan es validi la continuïtat de cada docent (pestanya Professorat), s\'actualitza sol.' }), cont);
    pintaTaula();

    function pintaTaula() {
      cont.innerHTML = '';
      var q = A.normalitza(st.dotCerca || '');
      var llista = totes.filter(function (f) {
        if (q && A.normalitza([f.Especialitat, f.Nom].concat(COLS_DOT.map(function (c) { return f[c.d]; })).join(' ')).indexOf(q) < 0) return false;
        if (st.dotAvisos && quadraFila(f) && !COLS_DOT.some(function (c) { return avisDot(f, c); })) return false;
        return true;
      });
      if (!totes.length) { cont.appendChild(el('p', { class: 'buit', text: 'Encara no hi ha dotacions.' })); return; }
      var t = el('table', { class: 'taula-gestio taula-dot' }, [el('thead', {}, [el('tr', {}, [
        th('Lloc'), th('T', '1 = funcionari · 2 = laboral'), th('Dotacions')].concat(COLS_DOT.map(function (c) { return th(c.n, c.t); })).concat([th('Observacions')]))])]);
      var cos = el('tbody'), tot = { Dotacions: 0 };
      COLS_DOT.forEach(function (c) { tot[c.n] = 0; });
      llista.forEach(function (f) {
        tot.Dotacions += num(f.Dotacions);
        var lloc = el('td', { class: 'nom' + (pot ? ' clicable' : '') }, [el('strong', { text: f.Especialitat || '' }), ' ', el('span', { text: f.Nom || '' })]);
        if (pot) lloc.addEventListener('click', function () { editorFilaDot(f); });
        var dot = el('td', { class: 'num-dot' + (quadraFila(f) ? '' : ' avis-dot'), text: fmt(num(f.Dotacions)),
          title: quadraFila(f) ? null : 'Dotacions ≠ O. Def + Congelades + Vacants (' + fmt(num(f['O. Def']) + num(f.Congelades) + num(f.Vacants)) + ')' });
        if (!quadraFila(f)) dot.appendChild(el('span', { class: 'alerta-cela', text: '⚠' }));
        var tr = el('tr', { class: num(f.Tipus) === 2 ? 'fila-laboral' : null }, [lloc, el('td', { class: 'num-dot', text: num(f.Tipus) === 2 ? '2' : '1', title: num(f.Tipus) === 2 ? 'Laboral (L)' : 'Funcionari (D, CS, PP, I)' }), dot]);
        COLS_DOT.forEach(function (c) {
          var visib = visibles(f, c), actD = acronimsActius();
          var nCol = prov && c.n === 'O. Real' ? visib.reduce(function (s, a) { return s + (actD[a] ? jornadaDe(actD[a]) : 1); }, 0) : num(f[c.n]);
          tot[c.n] += nCol;
          var av = prov ? '' : avisDot(f, c), td = el('td', { class: 'cela-dot' + (av ? ' avis-dot' : '') + (pot ? ' clicable' : ''), title: av || null });
          td.appendChild(el('span', { class: 'num-dot', text: fmt(nCol) }));
          visib.forEach(function (a) {
            var p = actD[a], sit = p ? ({ PP: 'P', CS: 'C' }[p['Situació']] || String(p['Situació'] || '')) : '';
            var pend = prov && p && continuitat(p) === 'Pendent de confirmar', nou = prov && p && continuitat(p) === 'Nou';
            var x = xip((pend ? '? ' : nou ? '★ ' : '') + a + (sit ? '-' + sit : ''), a, 'xip-dot' + (pend ? ' xip-pendent' : ''));
            x.setAttribute('data-acr', a);
            x.title = p ? [p.Nom, p['Cognom 1']].filter(Boolean).join(' ') + (p['Situació'] ? ' · ' + p['Situació'] : '') : 'No és al professorat actiu';
            x.setAttribute('data-tip', p ? nomComplet(p) + (p['Situació'] ? ' · ' + p['Situació'] : '') + (pend ? ' · pendent de confirmar' : nou ? ' · nou' : '') : 'No és al professorat actiu');   // es veu de seguida en passar-hi el ratolí
            x.classList.add('amb-tip');
            td.appendChild(x);
          });
          if (av) td.appendChild(el('span', { class: 'alerta-cela', text: '⚠' }));
          if (pot) td.addEventListener('click', function () { editorCelaDot(f, c); });
          if (pot && COLS_ARROSSEGA.indexOf(c.n) >= 0) {
            Array.prototype.forEach.call(td.querySelectorAll('.xip-dot'), function (x) {
              var a = x.getAttribute('data-acr');
              x.draggable = true; x.classList.add('arrossegable');
              x.addEventListener('dragstart', function (ev) { arrDot = { id: f.ID, col: c.n, acr: a }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', a); });
              x.addEventListener('dragend', function () { arrDot = null; Array.prototype.forEach.call(document.querySelectorAll('.drop-dot'), function (n) { n.classList.remove('drop-dot'); }); });
              x.addEventListener('click', function (ev) { ev.stopPropagation(); editorCelaDot(f, c); });
            });
            td.addEventListener('dragover', function (ev) {
              if (!arrDot || arrDot.id !== f.ID || arrDot.col === c.n) return;
              ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; td.classList.add('drop-dot');
            });
            td.addEventListener('dragleave', function () { td.classList.remove('drop-dot'); });
            td.addEventListener('drop', function (ev) {
              ev.preventDefault(); td.classList.remove('drop-dot');
              var m = arrDot; arrDot = null;
              if (!m || m.id !== f.ID || m.col === c.n) return;
              var orig = COLS_DOT.filter(function (x) { return x.n === m.col; })[0], canvis = {};
              canvis[orig.d] = llistaAcr(f[orig.d]).filter(function (a) { return a !== m.acr; }).join(', ');
              var dest = llistaAcr(f[c.d]); if (dest.indexOf(m.acr) < 0) dest.push(m.acr);
              canvis[c.d] = dest.sort(function (a, b) { return a.localeCompare(b, 'ca'); }).join(', ');
              desaDot(f, canvis);
            });
          }
          tr.appendChild(td);
        });
        tr.appendChild(el('td', { class: 'suau', text: f.Observacions || '' }));
        cos.appendChild(tr);
      });
      cos.appendChild(el('tr', { class: 'fila-total' }, [el('td', { text: 'Total' }), el('td'), el('td', { class: 'num-dot', text: fmt(tot.Dotacions) })]
        .concat(COLS_DOT.map(function (c) { return el('td', { class: 'num-dot', text: fmt(tot[c.n]) }); })).concat([el('td')])));
      t.appendChild(cos);
      cont.appendChild(t);
    }
  }

  function desaDot(f, canvis) {
    tancaModal();
    return A.api('desa', { pestanya: 'Dotacions', id: f.ID, canvis: canvis }).then(function (r) { if (r && r.fila) posaFila('Dotacions', r.fila); pintaProfessorat(); },
      function (e) { if (!A.errorSessio(e)) A.toast(e.message, 'error'); pintaProfessorat(); });
  }

  /** Tria el número i els acrònims d'una columna (O. Real, O. Def, Congelades o Vacants). */
  function editorCelaDot(f, col) {
    var act = acronimsActius(), triats = llistaAcr(f[col.d]), marcats = {};
    triats.forEach(function (a) { marcats[a] = true; });
    var nInp = el('input', { type: 'text', inputmode: 'decimal', value: fmt(num(f[col.n])) });
    var tothom = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Mostra tot el professorat']);
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca…' });
    var llista = el('div', { class: 'llista-dot' }), resum = el('p', { class: 'ajuda' });
    function suma() { var s = 0; Object.keys(marcats).forEach(function (a) { s += act[a] ? jornadaDe(act[a]) : 1; }); return s; }
    function pintaResum() {
      var n = Number(String(nInp.value).replace(',', '.')) || 0, s = suma();
      resum.textContent = 'Triats: ' + Object.keys(marcats).length + ' (' + fmt(s) + ' sumant jornades) de ' + fmt(n) + (Math.abs(s - n) > 0.001 && Object.keys(marcats).length ? ' · ⚠ no quadra' : '');
      resum.className = 'ajuda' + (Math.abs(s - n) > 0.001 && Object.keys(marcats).length ? ' avis-dot' : '');
    }
    function pintaLlista() {
      llista.innerHTML = '';
      var q = A.normalitza(cerca.value || ''), tots = tothom.firstChild.checked;
      var cands = Object.keys(act).filter(function (a) { return marcats[a] || tots || encaixaDot(act[a], f, col); })
        .filter(function (a) { return !q || A.normalitza(a + ' ' + nomComplet(act[a])).indexOf(q) >= 0; })
        .sort(function (a, b) {
          var ea = encaixaDot(act[a], f, col) ? 0 : 1, eb = encaixaDot(act[b], f, col) ? 0 : 1;
          return ea - eb || a.localeCompare(b, 'ca');
        });
      Object.keys(marcats).forEach(function (a) { if (!act[a] && cands.indexOf(a) < 0) cands.unshift(a); });
      if (!cands.length) llista.appendChild(el('p', { class: 'buit', text: 'Ningú té l\'especialitat ' + f.Especialitat + ' amb aquest tipus de plaça. Marca «Mostra tot el professorat».' }));
      cands.forEach(function (a) {
        var d = act[a], cb = el('input', { type: 'checkbox' });
        cb.checked = !!marcats[a];
        cb.addEventListener('change', function () { if (cb.checked) marcats[a] = true; else delete marcats[a]; pintaResum(); });
        var info = d ? [nomComplet(d), d['Situació'] || '—', [d['Especialitat 1'], d['Especialitat 2'], d['Especialitat 3']].filter(Boolean).join('/'), 'jornada ' + fmt(jornadaDe(d))].join(' · ') : 'no és al professorat actiu';
        llista.appendChild(el('label', { class: 'opcio-dot' + (d && encaixaDot(d, f, col) ? '' : ' suau') }, [cb, el('strong', { text: a }), el('span', { text: ' ' + info })]));
      });
    }
    nInp.addEventListener('input', pintaResum);
    tothom.firstChild.addEventListener('change', pintaLlista);
    cerca.addEventListener('input', pintaLlista);
    pintaLlista(); pintaResum();
    obreModal([col.n + ' · ' + f.Especialitat + ' ' + (f.Nom || '') + ' (T' + (num(f.Tipus) === 2 ? '2 laboral' : '1 funcionari') + ')'], [
      el('p', { class: 'ajuda', text: col.t + '. Primer surten els que tenen l\'especialitat i el tipus de plaça que toca.' }),
      el('label', { class: 'camp' }, [el('span', { text: 'Nombre de places' }), nInp]),
      el('div', { class: 'eines-gestio' }, [cerca, tothom]),
      llista, resum
    ], [boto('Cancel·la', 'boto-secundari', tancaModal)], [boto('Desa', '', function () {
      var n = String(nInp.value).trim().replace(',', '.');
      if (n && isNaN(Number(n))) { A.toast('El nombre de places ha de ser un número.', 'error'); return; }
      var acrs = Object.keys(marcats).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).join(', '), canvis = {};
      if (!iguals(num(f[col.n]), num(n))) canvis[col.n] = n === '' ? '' : Number(n);
      if (!iguals(llistaAcr(f[col.d]).join(', '), acrs)) canvis[col.d] = acrs;
      if (!Object.keys(canvis).length) { tancaModal(); return; }
      desaDot(f, canvis);
    })]);
  }

  /** Especialitat, nom, tipus, dotacions i observacions d'una fila (o una fila nova). */
  function editorFilaDot(f) {
    var nou = !f; f = f || {};
    var idDl = 'dl-espd-' + Math.random().toString(36).slice(2), dl = el('datalist', { id: idDl });
    files('Especialitats').forEach(function (e) { dl.appendChild(el('option', { value: e.ID, label: e.Nom || '' })); });
    var esp = el('input', { type: 'text', list: idDl, value: f.Especialitat || '', placeholder: 'p. ex. 505' });
    var nom = el('input', { type: 'text', value: f.Nom || '' });
    var tip = el('select', {}, [el('option', { value: '1', text: '1 · Funcionari (D, CS, PP, I)' }), el('option', { value: '2', text: '2 · Laboral (L)' })]);
    tip.value = num(f.Tipus) === 2 ? '2' : '1';
    var dot = el('input', { type: 'text', inputmode: 'decimal', value: nou ? '' : fmt(num(f.Dotacions)) });
    var obs = el('input', { type: 'text', value: f.Observacions || '' });
    var esq = [boto('Cancel·la', 'boto-secundari', tancaModal)];
    if (!nou) esq.unshift(boto('Treu la fila', 'boto-perill', function () {
      if (!window.confirm('Treure la fila ' + f.Especialitat + ' (T' + tip.value + ')?')) return;
      desaDot(f, { Actiu: false });
    }));
    obreModal([nou ? '+ Fila de dotacions' : 'Dotacions · ' + f.Especialitat + ' ' + (f.Nom || '')], [
      el('label', { class: 'camp' }, [el('span', { text: 'Especialitat (codi)' }), esp, dl]),
      el('label', { class: 'camp' }, [el('span', { text: 'Nom' }), nom]),
      el('label', { class: 'camp' }, [el('span', { text: 'Tipus' }), tip]),
      el('label', { class: 'camp' }, [el('span', { text: 'Dotacions' }), dot]),
      el('label', { class: 'camp' }, [el('span', { text: 'Observacions' }), obs])
    ], esq, [boto(nou ? 'Afegeix' : 'Desa', '', function () {
      var d = String(dot.value).trim().replace(',', '.');
      if (!String(esp.value).trim()) { A.toast('Escriu l\'especialitat.', 'error'); return; }
      if (d && isNaN(Number(d))) { A.toast('Dotacions ha de ser un número.', 'error'); return; }
      var valors = { Especialitat: String(esp.value).trim().toUpperCase(), Nom: String(nom.value).trim(), Tipus: Number(tip.value), Dotacions: d === '' ? '' : Number(d), Observacions: String(obs.value).trim() };
      if (nou) {
        tancaModal();
        A.api('afegeix', { pestanya: 'Dotacions', valors: valors }).then(function (r) { if (r && r.fila) posaFila('Dotacions', r.fila); pintaProfessorat(); },
          function (e) { if (!A.errorSessio(e)) A.toast(e.message, 'error'); pintaProfessorat(); });
        return;
      }
      var canvis = {};
      Object.keys(valors).forEach(function (k) { if (!iguals(f[k], valors[k]) && !(k === 'Dotacions' && num(f[k]) === num(valors[k]) && String(valors[k]) !== '')) canvis[k] = valors[k]; });
      if (!Object.keys(canvis).length) { tancaModal(); return; }
      desaDot(f, canvis);
    })]);
  }

  /* ================= Substitucions per baixa ================= */
  function substitucions() { return files('Substitucions'); }
  function data(v) {
    if (v == null || v === '') return '';
    var m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) { var dt = new Date(v); if (!isNaN(dt)) return ('0' + dt.getDate()).slice(-2) + '/' + ('0' + (dt.getMonth() + 1)).slice(-2) + '/' + dt.getFullYear(); return m[3] + '/' + m[2] + '/' + m[1]; }
    return String(v);
  }
  function avui() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function esTutoria(o, codiCol) { return String(o.Tipus || '') === 'Tutoria' || /^T(UT|\d)/i.test(String(o[codiCol] || '')); }
  /** Què té un docent que es pot traspassar (per mostrar-ho al formulari). */
  function traspassables(acr) {
    var r = { classes: 0, sessions: 0, carrecs: 0, tutoria: 0 };
    if (!acr) return r;
    files('Blocs').forEach(function (b) { if (String(b['Docent 1']) === acr || String(b['Docent 2']) === acr) r.classes++; });
    files('Altres sessions').forEach(function (s) { if (String(s.Docent) === acr) r[esTutoria(s, 'Codi') ? 'tutoria' : 'sessions']++; });
    files('Càrrecs').forEach(function (c) { if (String(c.Docent) === acr) r[esTutoria(c, 'Acrònim horari') ? 'tutoria' : 'carrecs']++; });
    return r;
  }
  /** Substitueix les pestanyes que retorna el servidor després d'una substitució. */
  function posaPestanyes(p) {
    Object.keys(p || {}).forEach(function (nom) {
      var t = p[nom], cols = t.columnes;
      A.estat.pestanyes[nom] = t.files ? t : { columnes: cols, files: (t.valors || []).map(function (v) { var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
    });
    A.substitueixFila('Professorat', null, null);
  }
  function nomDe(acr) { var f = acronimsActius()[acr]; return f ? nomComplet(f) : ''; }
  /** El substitut pot ser una fila de Professorat (ID, hereta l'acrònim del titular) o, a les antigues, un acrònim. */
  function filaPerId(id) { return files('Professorat').filter(function (f) { return String(f.ID) === String(id); })[0] || null; }
  function hereta(s) { return /^DOC-/.test(String(s.Substitut || '')); }
  function nomSubstitut(s) { var f = hereta(s) ? filaPerId(s.Substitut) : acronimsActius()[String(s.Substitut)]; return f ? nomComplet(f) : String(s.Substitut || ''); }
  function substitucioActivaDe(f) {
    return substitucions().filter(function (s) { return s.Estat !== 'Tancada' && (String(s.Substitut) === String(f.ID) || (f['Acrònim'] && String(s.Substitut) === String(f['Acrònim']))); })[0] || null;
  }

  function pintaSubstitucions(arrel) {
    var st = vista.prof, totes = substitucions();
    var act = totes.filter(function (s) { return s.Estat !== 'Tancada'; }), tanc = totes.filter(function (s) { return s.Estat === 'Tancada'; });
    arrel.appendChild(el('div', { class: 'eines-gestio' }, [
      boto('+ Nova substitució', '', function () { editorSubstitucio(); }),
      el('span', { class: 'ajuda', text: 'El substitut hereta l\'acrònim del titular: l\'horari no canvia. Mentre dura la substitució, quan entra a l\'app veu l\'horari del titular.' })
    ]));
    function taulaSubs(llista, ambTanca) {
      var t = el('table', { class: 'taula-gestio taula-subs' }, [el('thead', {}, [el('tr', {}, [
        th('Titular (de baixa)'), th('Substitut'), th('Inici'), th(ambTanca ? 'Final previst' : 'Retorn'), th('Traspassat'), th('Motiu'), th('')])])]);
      var cos = el('tbody');
      llista.slice().sort(function (a, b) { return String(b.Inici).localeCompare(String(a.Inici)); }).forEach(function (s) {
        var tr = []; try { tr = JSON.parse(s.Traspassos || '[]'); } catch (e) { tr = []; }
        var que = [s.Classes === true ? 'classes' : '', s.Sessions === true ? 'guàrdies/reunions' : '', s['Càrrecs'] === true ? 'càrrecs' : '', s.Tutoria === true ? 'tutoria' : ''].filter(Boolean).join(', ');
        var acc = el('td');
        if (ambTanca) acc.appendChild(boto('↩ Torna el titular', 'boto-petit', function () { tancaSubstitucio(s); }));
        cos.appendChild(el('tr', {}, [
          el('td', { class: 'nom' }, [el('strong', { text: s.Titular }), ' ', el('span', { text: nomDe(String(s.Titular)) })]),
          el('td', { class: 'nom' }, hereta(s) ? [el('span', { text: nomSubstitut(s) }), el('span', { class: 'suau', text: ' (com a ' + s.Titular + ')' })] : [el('strong', { text: s.Substitut }), ' ', el('span', { text: nomDe(String(s.Substitut)) })]),
          el('td', { text: data(s.Inici) }), el('td', { text: data(ambTanca ? s['Final previst'] : s['Data de retorn']) }),
          el('td', { class: 'suau', text: hereta(s) ? 'hereta l\'acrònim' : que + (tr.length ? ' · ' + tr.length + ' canvis' : '') }), el('td', { class: 'suau', text: s.Motiu || '' }), acc]));
      });
      t.appendChild(cos);
      return t;
    }
    var cont = el('div', { class: 'gestio-taula' });
    cont.appendChild(el('h2', { class: 'subs-titol', text: 'Actives (' + act.length + ')' }));
    cont.appendChild(act.length ? taulaSubs(act, true) : el('p', { class: 'buit', text: 'No hi ha cap substitució activa.' }));
    var cap = el('h2', { class: 'subs-titol clicable', text: (st.tancadesObertes ? '▾ ' : '▸ ') + 'Tancades (' + tanc.length + ')' });
    cap.addEventListener('click', function () { st.tancadesObertes = !st.tancadesObertes; pintaProfessorat(); });
    cont.appendChild(cap);
    if (st.tancadesObertes && tanc.length) cont.appendChild(taulaSubs(tanc, false));
    arrel.appendChild(cont);
  }

  function editorSubstitucio() {
    var actius = acronimsActius(), acrs = Object.keys(actius).sort(function (a, b) { return a.localeCompare(b, 'ca'); });
    var ocupats = {}, enSub = {};
    substitucions().forEach(function (s) { if (s.Estat !== 'Tancada') { ocupats[String(s.Titular)] = nomSubstitut(s); enSub[String(s.Substitut)] = s.Titular; } });
    var selTit = el('select', {}, [el('option', { value: '', text: '— Tria qui és de baixa —' })].concat(acrs.map(function (a) {
      return el('option', { value: a, text: a + ' · ' + nomComplet(actius[a]) + (ocupats[a] ? ' (ja substituït per ' + ocupats[a] + ')' : '') });
    })));
    // Substituts possibles: professorat actiu sense acrònim (els que heretaran el del titular)
    var lliures = files('Professorat').filter(function (f) { return f.Actiu !== false && f.Vacant !== true && !f['Acrònim']; })
      .sort(function (a, b) { return nomComplet(a).localeCompare(nomComplet(b), 'ca'); });
    var selSub = el('select', {}, [el('option', { value: '', text: lliures.length ? '— Tria el substitut —' : '— No hi ha ningú pendent d\'adjudicar —' })].concat(lliures.map(function (f) {
      return el('option', { value: f.ID, text: nomComplet(f) + ' · ' + [f['Especialitat 1'], f.Departament].filter(Boolean).join(' · ') + (enSub[f.ID] ? ' (ja substitueix ' + enSub[f.ID] + ')' : '') });
    })));
    selTit.addEventListener('change', function () {
      var t = actius[selTit.value]; if (!t || selSub.value) return;
      var m = lliures.filter(function (f) { return !enSub[f.ID] && f['Especialitat 1'] && f['Especialitat 1'] === t['Especialitat 1']; });
      if (m.length === 1) selSub.value = m[0].ID;
    });
    var modeNou = false;
    var rLlista = el('input', { type: 'radio', name: 'tipus-subst', checked: 'checked' }), rNou = el('input', { type: 'radio', name: 'tipus-subst' });
    var nou = {};
    function camp(etiq, k, attrs) { var i = el('input', Object.assign({ type: 'text' }, attrs || {})); nou[k] = i; return el('label', { class: 'camp' }, [el('span', { text: etiq }), i]); }
    var capsNou = el('div', { class: 'subs-nou', hidden: 'hidden' }, [
      camp('Nom', 'Nom'), camp('Cognom 1', 'Cognom 1'), camp('Cognom 2', 'Cognom 2'), camp('Correu @biada.net', 'Correu biada', { placeholder: 'nom@biada.net' })]);
    var blocLlista = el('div', {}, [selSub]);
    function canviaMode() { modeNou = rNou.checked; capsNou.hidden = !modeNou; blocLlista.hidden = modeNou; }
    rLlista.addEventListener('change', canviaMode); rNou.addEventListener('change', canviaMode);
    var inici = el('input', { type: 'date', value: avui() }), finalP = el('input', { type: 'date' }), motiu = el('input', { type: 'text', placeholder: 'p. ex. baixa mèdica' });
    obreModal(['🩹 Nova substitució'], [
      el('label', { class: 'camp' }, [el('span', { text: 'Qui és de baixa (titular)' }), selTit]),
      el('fieldset', { class: 'grup-camps subs-fs' }, [el('legend', { text: 'Substitut' }),
        el('div', { class: 'subs-mode' }, [el('label', {}, [rLlista, ' Pendent d\'adjudicar (sense acrònim)']), el('label', {}, [rNou, ' Persona nova'])]),
        blocLlista, capsNou,
        el('p', { class: 'ajuda', text: 'El substitut hereta l\'acrònim del titular: l\'horari no es toca. La persona nova es crea al professorat sense acrònim, amb el departament, la jornada i les especialitats del titular.' })]),
      el('div', { class: 'subs-dates' }, [
        el('label', { class: 'camp' }, [el('span', { text: 'Inici' }), inici]),
        el('label', { class: 'camp' }, [el('span', { text: 'Final previst (opcional)' }), finalP]),
        el('label', { class: 'camp camp-ample' }, [el('span', { text: 'Motiu (opcional)' }), motiu])])
    ], [], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Fes la substitució', '', function () {
        var tit = selTit.value;
        if (!tit) { A.toast('Tria qui és de baixa.', 'error'); return; }
        var p = { hereta: true, titular: tit, inici: inici.value, finalPrevist: finalP.value, motiu: motiu.value }, nomS;
        if (modeNou) {
          var nd = {};
          ['Nom', 'Cognom 1', 'Cognom 2', 'Correu biada'].forEach(function (k) { nd[k] = nou[k].value.trim(); });
          if (!nd.Nom) { A.toast('Cal el nom del substitut.', 'error'); return; }
          if (nd['Correu biada'] && !correuValid(nd['Correu biada'])) { A.toast('El correu ha de ser @biada.net.', 'error'); return; }
          p.nouDocent = nd; nomS = [nd.Nom, nd['Cognom 1']].filter(Boolean).join(' ');
        } else {
          if (!selSub.value) { A.toast('Tria el substitut.', 'error'); return; }
          p.substitutId = selSub.value; nomS = nomComplet(filaPerId(selSub.value) || {});
        }
        crida('substitueix', p, 'Desant la substitució…').then(function (r) {
          tancaModal(); posaPestanyes(r.pestanyes);
          A.toast(nomS + ' substitueix ' + tit, 'ok');
          vista.prof.sub = 'substitucions'; pintaProfessorat();
        });
      })
    ]);
  }

  function tancaSubstitucio(s) {
    var retorn = el('input', { type: 'date', value: avui() });
    obreModal(['↩ Torna el titular'], [
      el('p', { text: hereta(s) ? s.Titular + ' torna i ' + nomSubstitut(s) + ' deixa de fer servir el seu acrònim.' : s.Titular + ' torna i ' + s.Substitut + ' deixa la substitució. Tot el que es va traspassar torna a ' + s.Titular + ' (el que s\'hagi canviat a mà després, no es toca).' }),
      el('label', { class: 'camp' }, [el('span', { text: 'Data de retorn' }), retorn]),
      el('p', { class: 'ajuda', text: 'El substitut continua a la llista del professorat; si ja no hi ha de ser, dona\'l de baixa des de la seva fitxa.' })
    ], [], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Torna el titular', '', function () {
        crida('tancaSubstitucio', { id: s.ID, retorn: retorn.value }, 'Tornant-ho tot al titular…').then(function (r) {
          tancaModal(); posaPestanyes(r.pestanyes);
          A.toast(s.Titular + ' torna a tenir les seves hores', 'ok');
          pintaProfessorat();
        });
      })
    ]);
  }

  function indicador(valor, text, tipus) {
    return el('div', { class: 'indicador ' + tipus }, [el('span', { class: 'valor', text: valor }), el('span', { class: 'text', text: text })]);
  }
  function th(t, titol) { return el('th', { text: t, title: titol || null }); }

  function avisosDocent(f, ctx, perCorreu) {
    var a = [];
    if (f.Vacant !== true && !correuValid(f['Correu biada'])) a.push('Sense correu @biada.net: no pot entrar a l\'app');
    if (!f['Acrònim'] && f.Vacant !== true && !substitucioActivaDe(f)) a.push('Sense acrònim: pendent d\'adjudicar una substitució');
    var d = ctx.docents[String(f['Acrònim'])];
    if (d && d.pendL < 0) a.push('Supera les hores lectives');
    if (d && d.guardies < 0) a.push('Guàrdies negatives');
    var p55 = d && d.proposta55;
    if (p55 && p55.pot && f['Aplica reducció 55+'] !== true) a.push('Proposta: pot tenir la reducció de 55+');
    if (p55 && !p55.pot && f['Aplica reducció 55+'] === true) a.push('Té la reducció de 55+ però ' + p55.motius.join('; '));
    return a;
  }

  /* ----- Vista «Dades del personal» ----- */
  function esEspNumerica(e) { return /^\d+$/.test(String(e || '').trim()); }
  /** Departament d'ESO/Batxillerat: la majoria del seu professorat té especialitats no numèriques (AN, MA…). */
  var memoEsoBat = null;
  /** Departament d'ESO/Batxillerat: la majoria dels seus mòduls són de grups d'ESO o BAT; si no en té, la majoria del
   *  seu professorat té especialitats no numèriques (AN, MA…). */
  function esDepEsoBat(d, profes) {
    if (!memoEsoBat || memoEsoBat._n !== profes.length) {
      memoEsoBat = { _n: profes.length };
      var ens = {}, cicle = {}, perMod = {}, perEsp = {};
      files('Cicles').forEach(function (c) { ens[String(c.ID)] = String(c.Ensenyament || ''); });
      files('Grups').forEach(function (g) { cicle[String(g.ID)] = ens[String(g.Cicle)] || String(g.Cicle || ''); });
      files('Mòduls per grup').forEach(function (m) {
        var k = String(m.Departament || ''), e = cicle[String(m.Grup)] || '';
        if (!k || !e) return;
        perMod[k] = perMod[k] || [0, 0]; perMod[k][/^(ESO|BAT)/.test(e) ? 1 : 0]++;
      });
      profes.forEach(function (f) { var k = f.Departament || '—'; perEsp[k] = perEsp[k] || [0, 0]; if (f['Especialitat 1']) perEsp[k][esEspNumerica(f['Especialitat 1']) ? 0 : 1]++; });
      Object.keys(perEsp).concat(Object.keys(perMod)).forEach(function (k) {
        var x = perMod[k] && (perMod[k][0] + perMod[k][1]) ? perMod[k] : perEsp[k] || [0, 0];
        memoEsoBat[k] = x[1] > x[0] ? 1 : 0;
      });
    }
    return memoEsoBat[d] || 0;
  }
  /** Dins del departament: primer especialitat 5xx, després 6xx, després la resta; i per cognoms. */
  function ordreDocents(a, b) {
    function grup(f) { var e = String(f['Especialitat 1'] || ''); return /^5\d\d$/.test(e) ? 0 : /^6\d\d$/.test(e) ? 1 : 2; }
    return (grup(a) - grup(b)) || String(a['Cognom 1'] || '').localeCompare(String(b['Cognom 1'] || ''), 'ca')
      || String(a['Cognom 2'] || '').localeCompare(String(b['Cognom 2'] || ''), 'ca') || String(a.Nom || '').localeCompare(String(b.Nom || ''), 'ca')
      || String(a['Acrònim']).localeCompare(String(b['Acrònim']), 'ca');
  }
  function nomEspecialitat(e) { var x = files('Especialitats').filter(function (s) { return String(s.ID) === String(e); })[0]; return x ? x.Nom : ''; }
  /** Columnes de la vista del personal (les sensibles només surten si el servidor les envia: equip directiu). */
  function colsPersonal() {
    var hi = taula('Professorat').columnes || [];
    var c = [['Acrònim'], ['Nom'], ['Cognom 1'], ['Cognom 2'], ['Especialitats', 'Passa el ratolí per sobre per veure\'n el nom'], ['Jornada'], ['Tipus', 'Situació: D, CS, I, L, PP'],
      ['DNI'], ['Mòbil'], ['Correu Biada'], ['Correu XTEC'], ['Naixement'], ['+55', 'Major de 55 anys a 1/9'], ['Pot gaudir +55', 'Aplica la reducció de +55 anys'],
      ['Inici docència', 'Incorporació a la docència'], ['Nivell de català'], ['']];
    return c.filter(function (x) { return ['DNI', 'Mòbil', 'Naixement'].indexOf(x[0]) < 0 || hi.indexOf(x[0]) >= 0; });
  }
  /** Color de cada departament (per distingir-los a la llista). */
  function colorDep(d) {
    var h = 0; String(d || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) % 360; });
    h = (h * 137) % 360;
    return { fons: 'hsl(' + h + ', 70%, 94%)', vora: 'hsl(' + h + ', 55%, 48%)' };
  }
  /** Cel·la amb un botó 📋 (en passar-hi el ratolí) per copiar-ne el valor. */
  function copiable(td, valor) {
    valor = String(valor == null ? '' : valor).trim();
    if (!valor) return td;
    td.classList.add('copiable');
    var b = el('button', { type: 'button', class: 'boto-copia', text: '📋', title: 'Copia «' + valor + '»' });
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      copiaText(valor).then(function () { A.toast('Copiat: ' + valor, 'ok'); }, function () { A.toast('No s\'ha pogut copiar', 'error'); });
    });
    td.appendChild(b);
    return td;
  }
  function copiaText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t);
    return new Promise(function (ok, ko) {
      var a = el('textarea', { style: 'position:fixed;opacity:0' }); a.value = t; document.body.appendChild(a); a.select();
      try { document.execCommand('copy') ? ok() : ko(); } catch (e) { ko(e); } a.remove();
    });
  }
  /** Fitxa amb les dades d'una persona (per exemple el substitut): cada dada es pot copiar. */
  function fitxaPersona(p, s) {
    var camps = [['Nom', nomComplet(p)], ['Acrònim', p['Acrònim'] || (s && hereta(s) ? s.Titular + ' (hereta el del titular)' : '')], ['Departament', p.Departament],
      ['DNI', p.DNI], ['Mòbil', p['Mòbil']], ['Correu Biada', p['Correu biada']], ['Correu XTEC', p['Correu XTEC']], ['Naixement', data(p.Naixement)],
      ['Especialitats', [p['Especialitat 1'], p['Especialitat 2'], p['Especialitat 3']].filter(Boolean).join(', ')], ['Jornada', etiquetaLlista('Jornada', num(p.Jornada)).replace(/ \(.*\)/, '')],
      ['Situació', p['Situació'] ? etiquetaLlista('Situació', p['Situació']) : '']];
    if (s) camps.push(['Substitueix', s.Titular + ' · ' + (nomSubstitut({ Substitut: s.Titular }) || '')], ['Des del', data(s.Inici)]);
    var plens = camps.filter(function (c) { return c[1] || c[0] === 'Correu XTEC'; });   // el correu XTEC sempre (buit si no en té)
    var t = el('table', { class: 'taula-fitxa-persona' }, plens.map(function (c) {
      return el('tr', {}, [el('th', { text: c[0] }), copiable(el('td', { text: c[1] || '' }), c[1])]);
    }));
    obreModal(['🪪 ' + nomComplet(p)], [t,
      el('p', { class: 'ajuda', text: 'Passa el ratolí per sobre d\'una dada i clica 📋 per copiar-la.' + (p.DNI === undefined ? ' El DNI, el mòbil i la data de naixement només els veu l\'equip directiu.' : '') })],
      [boto('Tanca', 'boto-secundari', function () { tancaModal(); }),
        boto('📋 Copia-ho tot', 'boto-secundari', function () {
          var text = plens.map(function (c) { return c[0] + ': ' + c[1]; }).join('\n');
          copiaText(text).then(function () { A.toast('Copiades totes les dades', 'ok'); }, function () { A.toast('No s\'ha pogut copiar', 'error'); });
        })],
      [boto('✏️ Modifica', 'boto', function () { tancaModal(); editorDocent(p); })]);
  }
  function filaPersonal(f, ctx, perCorreu, cols) {
    var av = avisosDocent(f, ctx, perCorreu), vac = f.Vacant === true;
    var acr = el('td', { class: 'nom' }, [el('strong', { text: f['Acrònim'] || '—' })]);
    if (vac) acr.appendChild(el('span', { class: 'etiqueta-petita etiqueta-vacant', text: '◌ vacant' }));
    else if (cursNou()) acr.appendChild(selectorContinuitat(f));
    var dotacions = perCorreu[String(f['Correu biada'] || '').toLowerCase()] || [];
    if (dotacions.length > 1) acr.appendChild(el('span', { class: 'etiqueta-petita', title: 'Aquesta persona té ' + dotacions.length + ' dotacions: ' + dotacions.map(function (x) { return x['Acrònim'] + ' (' + x.Departament + ')'; }).join(', '), text: dotacions.length + ' dot.' }));
    substitucions().forEach(function (s) {
      if (s.Estat === 'Tancada') return;
      if (String(s.Titular) === String(f['Acrònim'])) {
        var et = el('span', { class: 'etiqueta-petita etiqueta-baixa clicable', text: '🩹 ' + (hereta(s) ? nomSubstitut(s) : s.Substitut), title: 'De baixa: substituït per ' + nomSubstitut(s) + ' des del ' + data(s.Inici) + ' · clica per veure les dades del substitut' });
        et.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var p = hereta(s) ? filaPerId(s.Substitut) : acronimsActius()[String(s.Substitut)];
          if (p) fitxaPersona(p, s); else A.toast('No trobo el substitut al professorat.', 'error');
        });
        acr.appendChild(et);
      }
      if (String(s.Substitut) === String(f.ID) || (f['Acrònim'] && String(s.Substitut) === String(f['Acrònim']))) acr.appendChild(el('span', { class: 'etiqueta-petita etiqueta-subst', text: '↺ ' + s.Titular, title: 'Substitueix ' + s.Titular + ' des del ' + data(s.Inici) + (hereta(s) ? ' (fa servir el seu acrònim)' : '') }));
    });
    var esp = el('td', {}, [f['Especialitat 1'], f['Especialitat 2'], f['Especialitat 3']].filter(Boolean).map(function (e) { return el('span', { class: 'esp', text: e, title: nomEspecialitat(e) || e }); }));
    function ok(v) { return el('td', { class: 'c', text: v === true || v === 'TRUE' || v === 'Sí' ? '✓' : '' }); }
    var cel = {
      'Acrònim': acr, 'Nom': copiable(el('td', { text: vac ? 'Vacant' : (f.Nom || '') }), vac ? '' : f.Nom), 'Cognom 1': copiable(el('td', { text: f['Cognom 1'] || '' }), f['Cognom 1']), 'Cognom 2': copiable(el('td', { text: f['Cognom 2'] || '' }), f['Cognom 2']),
      'Especialitats': copiable(esp, [f['Especialitat 1'], f['Especialitat 2'], f['Especialitat 3']].filter(Boolean).map(function (e) { return e + (nomEspecialitat(e) ? ' ' + nomEspecialitat(e) : ''); }).join(', ')),
      'Jornada': copiable(el('td', { class: 'suau', text: etiquetaLlista('Jornada', num(f.Jornada)).replace(/ \(.*\)/, '') }), etiquetaLlista('Jornada', num(f.Jornada)).replace(/ \(.*\)/, '')),
      'Tipus': copiable(el('td', { class: 'tipus-sit', text: f['Situació'] ? etiquetaLlista('Situació', f['Situació']) : '' }), f['Situació'] ? etiquetaLlista('Situació', f['Situació']) : ''), 'DNI': copiable(el('td', { class: 'mono', text: f.DNI || '' }), f.DNI), 'Mòbil': copiable(el('td', { class: 'mono', text: f['Mòbil'] || '' }), f['Mòbil']),
      'Correu Biada': copiable(el('td', { class: 'correu' + (correuValid(f['Correu biada']) || vac ? '' : ' alerta'), text: f['Correu biada'] || (vac ? '' : 'sense correu') }), f['Correu biada']),
      'Correu XTEC': copiable(el('td', { class: 'correu', text: f['Correu XTEC'] || '' }), f['Correu XTEC']), 'Naixement': copiable(el('td', { class: 'mono', text: data(f.Naixement) }), data(f.Naixement)),
      '+55': ok(f['Major de 55 a 1/9']), 'Pot gaudir +55': ok(f['Aplica reducció 55+']), 'Inici docència': copiable(el('td', { class: 'mono', text: data(f['Incorporació a la docència']) }), data(f['Incorporació a la docència'])),
      'Nivell de català': copiable(el('td', { class: 'c', text: f['Nivell de català'] || '' }), f['Nivell de català']),
      '': el('td', { class: 'avisos-cel' }, av.length ? [el('span', { class: 'avis-icona', title: av.join('\n'), text: '⚠ ' + av.length })] : [])
    };
    var tr = el('tr', { class: 'clicable', title: 'Clica per modificar' }, cols.map(function (c) { return cel[c[0]]; }));
    var cd = colorDep(f.Departament); tr.style.background = cd.fons; tr.firstChild.style.boxShadow = 'inset 4px 0 0 ' + cd.vora;
    tr.addEventListener('click', function () { editorDocent(f); });
    return tr;
  }

  /* ----- Canvi de plantilla d'un curs a l'altre ----- */
  var CATS_MOV = [['Continua', '✓ Continuen'], ['Pendent de confirmar', '? Pendents'], ['No continua', '✕ No continuen'], ['Nou', '★ Nous'], ['vacant', '◌ Vacants per cobrir']];
  function categoriaMov(f) { return f.Vacant === true ? 'vacant' : continuitat(f); }
  /** Taula resum: per departament, quants continuen, estan pendents, no continuen, són nous o són vacants. Clicar un número filtra. */
  function resumMoviments(profes) {
    var st = vista.prof, per = {}, tot = {};
    profes.forEach(function (f) {
      var d = f.Departament || '—', c = categoriaMov(f);
      per[d] = per[d] || {}; per[d][c] = (per[d][c] || 0) + 1; tot[c] = (tot[c] || 0) + 1;
    });
    var det = el('details', { class: 'resum-mov' });
    if (st.movObert !== false) det.open = true;
    det.addEventListener('toggle', function () { st.movObert = det.open; });
    det.appendChild(el('summary', {}, [el('strong', { text: '📊 Moviments de plantilla · curs ' + A.estat.cursos.curs.Curs + ' ' }),
      el('span', { class: 'suau', text: CATS_MOV.map(function (c) { return c[1] + ': ' + (tot[c[0]] || 0); }).join(' · ') })]));
    function num(n, d, c) {
      var b = el('button', { type: 'button', class: 'mov-num' + (n ? '' : ' zero') + (st.mov === c && (st.dep || '') === (d || '') ? ' actiu' : ''), text: String(n || 0) });
      b.addEventListener('click', function () {
        var mateix = st.mov === c && (st.dep || '') === (d || '');
        st.mov = mateix ? '' : c; st.dep = mateix ? '' : (d || ''); pintaProfessorat();
      });
      return b;
    }
    var t = el('table', { class: 'taula-gestio taula-mov' }, [el('thead', {}, [el('tr', {}, [th('Departament')].concat(CATS_MOV.map(function (c) { return th(c[1]); })))])]);
    var cos = el('tbody');
    Object.keys(per).sort(function (a, b) { return (esDepEsoBat(a, profes) - esDepEsoBat(b, profes)) || a.localeCompare(b, 'ca'); }).forEach(function (d) {
      cos.appendChild(el('tr', {}, [el('td', {}, [xip(d)])].concat(CATS_MOV.map(function (c) { return el('td', { class: 'c' }, [num(per[d][c[0]], d, c[0])]); }))));
    });
    cos.appendChild(el('tr', { class: 'fila-total' }, [el('td', { text: 'Total' })].concat(CATS_MOV.map(function (c) { return el('td', { class: 'c' }, [num(tot[c[0]], '', c[0])]); }))));
    t.appendChild(cos);
    det.appendChild(el('p', { class: 'ajuda', text: 'Clica un número per veure només aquells docents (torna-hi a clicar per treure el filtre). Les vacants són places que vindran: s\'hi poden assignar blocs i horaris i, quan se sàpiga qui és, s\'omplen les dades de la persona a la mateixa fila.' }));
    det.appendChild(t);
    if (st.mov) {
      var cat = CATS_MOV.filter(function (c) { return c[0] === st.mov; })[0];
      var treu = boto('✕ Treu el filtre', 'boto-petit boto-secundari', function () { st.mov = ''; st.dep = ''; pintaProfessorat(); });
      det.appendChild(el('p', { class: 'mov-filtre' }, ['Mostrant: ', el('strong', { text: (cat ? cat[1] : st.mov) + (st.dep ? ' · ' + st.dep : '') }), ' ', treu]));
    }
    return det;
  }
  /** Crea una o més vacants (places que vindran) d'un departament. */
  function editorVacants() {
    var deps = taula('Departaments').files.filter(function (d) { return d.Actiu !== false; });
    var selDep = el('select', {}, [el('option', { value: '', text: '— Departament —' })].concat(deps.map(function (d) { return el('option', { value: d.ID, text: d.ID + ' · ' + (d.Nom || '') }); })));
    var idDl = 'dl-esp-' + Math.random().toString(36).slice(2), dl = el('datalist', { id: idDl });
    files('Especialitats').forEach(function (e) { dl.appendChild(el('option', { value: e.ID + ' · ' + (e.Nom || '') })); });
    var esp = el('input', { type: 'text', list: idDl, placeholder: 'p. ex. 501' });
    var jorn = el('select', {}, (A.estat.llistes.Jornada || [1, 0.5]).map(function (j) { return el('option', { value: String(j), text: etiquetaLlista('Jornada', j) }); }));
    var quantes = el('input', { type: 'number', min: '1', max: '20', value: '1' });
    obreModal(['◌ Noves vacants'], [
      el('p', { class: 'ajuda', text: 'Una vacant és una plaça que vindrà però encara no se sap qui l\'ocuparà. Els caps hi poden assignar blocs i fer-ne l\'horari. Quan se sàpiga qui és, obre la fila, escriu-hi les dades de la persona i desmarca «Vacant»: tot el que tenia assignat passa a ser seu.' }),
      el('label', { class: 'camp' }, [el('span', { text: 'Departament' }), selDep]),
      el('label', { class: 'camp' }, [el('span', { text: 'Especialitat' }), esp, dl]),
      el('label', { class: 'camp' }, [el('span', { text: 'Jornada' }), jorn]),
      el('label', { class: 'camp' }, [el('span', { text: 'Quantes vacants' }), quantes])
    ], [], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Crea-les', '', function () {
        if (!selDep.value) { A.toast('Tria el departament.', 'error'); return; }
        var n = Math.max(1, Math.min(20, Number(quantes.value) || 1)), e = String(esp.value || '').split(' · ')[0].trim();
        var usats = {}; files('Professorat').concat(taula('Professorat no actiu').files).forEach(function (f) { usats[String(f['Acrònim'])] = true; });
        var acrs = [], k = 1;
        while (acrs.length < n && k < 1000) { var a = 'V' + ('00' + k).slice(-3); if (!usats[a]) acrs.push(a); k++; }
        tancaModal();
        var cadena = Promise.resolve();
        acrs.forEach(function (a, i) {
          var valors = { 'Acrònim': a, Nom: 'Vacant', 'Cognom 1': selDep.value + ' ' + (i + 1), Vacant: true, Departament: selDep.value, Jornada: Number(jorn.value) };
          if (e) valors['Especialitat 1'] = e;
          cadena = cadena.then(function () { return A.api('afegeix', { pestanya: 'Professorat', valors: valors }).then(function (r) { posaFila('Professorat', r.fila); }); });
        });
        cadena.then(function () { A.toast(n === 1 ? 'Vacant creada' : n + ' vacants creades', 'ok'); refresca(); })
          .catch(function (err) { if (!A.errorSessio(err)) A.toast(err.message, 'error'); refresca(); });
      })
    ]);
  }

  function panellPendents(pend) {
    var det = el('details', { class: 'panell-pendents' });
    det.appendChild(el('summary', { text: '⚠ Pendents de reassignar: ' + pend.blocs.length + ' blocs i ' + pend.carrecs.length + ' places de càrrec tenen un docent que ja no és al professorat actiu' }));
    var ul = el('ul');
    pend.blocs.forEach(function (x) {
      ul.appendChild(el('li', { text: 'Bloc ' + x.bloc.ID + ' · ' + x.bloc.Grup + ' ' + x.bloc['Mòdul'] + ' · ' + fmt(num(x.bloc.Durada)) + ' h · docent ' + x.acr }));
    });
    pend.carrecs.forEach(function (c) {
      var li = el('li', {}, [el('a', { href: '#', text: c.ID }), ' · ' + c['Càrrec'] + ' (' + (c['Nom a la llegenda'] || '') + ') · docent ' + c.Docent]);
      li.firstChild.addEventListener('click', function (ev) { ev.preventDefault(); editorPlaca(c); });
      ul.appendChild(li);
    });
    det.appendChild(ul);
    return det;
  }

  function seccioInactius() {
    var inact = taula('Professorat no actiu').files;
    var det = el('details', { class: 'seccio-inactius' });
    if (vista.prof.inactiusOberts) det.open = true;
    det.addEventListener('toggle', function () { vista.prof.inactiusOberts = det.open; });
    det.appendChild(el('summary', { text: 'Professorat no actiu (' + inact.length + ')' }));
    if (!inact.length) { det.appendChild(el('p', { class: 'buit', text: 'No hi ha ningú.' })); return det; }
    var t = el('table', { class: 'taula-gestio' }, [el('thead', {}, [el('tr', {}, [th('Docent'), th('Departament'), th('Data de baixa'), th('Motiu'), th('')])])]);
    var cos = el('tbody');
    inact.forEach(function (f) {
      var b = boto('Recupera', 'boto-secundari boto-petit', function () {
        if (!window.confirm('Recuperar ' + (f['Acrònim'] || '') + ' ' + nomComplet(f) + ' al professorat actiu?')) return;
        crida('recuperaDocent', { id: f.ID }, 'Recuperant…').then(function (r) {
          treuFila('Professorat no actiu', f.ID);
          posaFila('Professorat', r.fila);
          A.toast('Recuperat al professorat actiu');
          refresca();
        }, function () {});
      });
      cos.appendChild(el('tr', {}, [
        el('td', { class: 'nom' }, [el('strong', { text: f['Acrònim'] || '—' }), ' ' + nomComplet(f)]),
        el('td', { text: f.Departament || '' }), el('td', { text: String(f['Data de baixa'] || '').slice(0, 10) }),
        el('td', { text: f.Motiu || '' }), el('td', {}, [b])
      ]));
    });
    t.appendChild(cos);
    det.appendChild(t);
    return det;
  }

  /* ----- Editor de docent ----- */
  var GRUPS_CAMPS_PROF = [
    ['Identificació', ['Acrònim', 'Nom', 'Cognom 1', 'Cognom 2', 'Vacant']],
    ['Dotació', ['Departament', 'Especialitat 1', 'Especialitat 2', 'Especialitat 3', 'Jornada', 'Situació']],
    ['Contacte', ['Correu biada', 'Correu XTEC', 'Mòbil', 'DNI']],
    ['Edat i reducció', ['Naixement', 'Incorporació a la docència', 'Aplica reducció 55+']],
    ['Altres', ['Nivell de català']]
  ];

  function editorDocent(f) {
    var nou = !f, defs = {}, ctrls = {};
    esquema('Professorat').forEach(function (d) { defs[d.nom] = d; });
    var cos = [];
    var ctx = ctxHores(), d = f ? ctx.docents[String(f['Acrònim'])] : null;
    if (f && f.Vacant === true) cos.push(el('p', { class: 'avis avis-alerta', text: '◌ És una vacant. Per cobrir-la: escriu el nom, els cognoms i el correu de la persona, canvia l\'acrònim pel seu i desmarca «Vacant». Les hores i els horaris que ja tenia assignats passen a ser seus.' }));
    if (f) {
      var resum = 'Hores: ' + (d ? fmt(d.lect) + ' lectives · ' + fmt(d.cLect) + ' de càrrecs · ' + fmt(d.classes) + ' de classe · ' + fmt(d.pendL) + ' pendents · ' + fmt(d.guardies) + ' de guàrdia' : '—');
      cos.push(el('p', { class: 'ajuda', text: f.ID + ' · ' + resum }));
      if (d && d.carrecs.length) cos.push(el('p', { class: 'ajuda', text: 'Càrrecs: ' + d.carrecs.map(function (c) { return c['Càrrec']; }).join(', ') }));
    }
    GRUPS_CAMPS_PROF.forEach(function (g) {
      var camps = g[1].filter(function (c) { return defs[c]; });
      if (!camps.length) return;
      var fs = el('fieldset', { class: 'grup-camps' }, [el('legend', { text: g[0] })]);
      camps.forEach(function (c) { ctrls[c] = control(defs[c], f ? f[c] : (c === 'Jornada' ? 1 : '')); fs.appendChild(ctrls[c].node); });
      if (g[0] === 'Edat i reducció' && f) {
        var p = d && d.proposta55;
        fs.appendChild(el('p', { class: 'ajuda', text: f['Major de 55 a 1/9'] === true ? '✓ Té 55 anys o més a l\'inici de curs.' : 'No arriba a 55 anys a l\'inici de curs (o falta la data de naixement).' }));
        if (p) fs.appendChild(el('p', { class: 'avis ' + (p.pot ? 'avis-ok' : 'avis-alerta'), text: p.pot
          ? 'Proposta de l\'app: POT tenir la reducció de 55+.' + (d.anysDocencia == null ? ' (Sense data d\'incorporació: se suposa que fa més de 10 anys que és docent.)' : '')
          : 'Proposta de l\'app: NO pot tenir la reducció de 55+ perquè ' + p.motius.join('; ') + '.' }));
      }
      cos.push(fs);
    });
    cos.push(el('p', { class: 'ajuda', text: 'Reducció de 55+: cal jornada completa, 55 anys complerts a l\'inici de curs, 10 anys o més de docència (si no hi ha data d\'incorporació se suposa que sí) i no tenir un càrrec amb complement (equip directiu, cap de departament o de seminari, coordinació de mobilitat, PRL, cicles mitjans o superiors, batxillerat, DUAL o la coordinació digital amb complement). L\'app en fa la proposta; la decisió és la casella «Aplica reducció 55+».' }));

    var desa = boto(nou ? 'Afegeix el docent' : 'Desa', '', function () {
      var valors = {}, errors = [];
      Object.keys(ctrls).forEach(function (c) { var r = ctrls[c].valor(); if (!r.ok) errors.push(r.error); else valors[c] = r.valor; });
      if (!errors.length && !valors['Acrònim']) errors.push('Cal un acrònim.');
      if (!errors.length) {
        var repetit = files('Professorat').filter(function (x) {
          return x !== f && String(x['Acrònim']) === String(valors['Acrònim'])
            && String(x['Correu biada'] || '').toLowerCase() !== String(valors['Correu biada'] || '').toLowerCase();
        })[0];
        if (repetit) errors.push('L\'acrònim ' + valors['Acrònim'] + ' ja és de ' + nomComplet(repetit) + '. Només es pot repetir per a una altra dotació de la mateixa persona (mateix correu).');
      }
      if (errors.length) { A.toast(errors[0], 'error'); return; }
      if (nou) {
        crida('afegeix', { pestanya: 'Professorat', valors: valors }, 'Afegint…').then(function (r) {
          posaFila('Professorat', r.fila); tancaModal(); A.toast('Docent afegit'); refresca();
        }, function () {});
        return;
      }
      var canvis = {};
      Object.keys(valors).forEach(function (c) {
        var abans = f[c];
        if (defs[c].tipus === 'bool') { if ((abans === true) !== valors[c]) canvis[c] = valors[c]; }
        else if (defs[c].tipus === 'num') { if (num(abans) !== num(valors[c]) || String(abans) === '' !== (String(valors[c]) === '')) canvis[c] = valors[c]; }
        else if (!iguals(String(abans || '').slice(0, defs[c].tipus === 'data' ? 10 : 9999), valors[c])) canvis[c] = valors[c];
      });
      if (!Object.keys(canvis).length) { tancaModal(); return; }
      var canviAcr = 'Acrònim' in canvis && f['Acrònim'];
      if (canviAcr && !window.confirm('Canviar l\'acrònim de ' + f['Acrònim'] + ' a ' + canvis['Acrònim'] + '?\nAtenció: els blocs i càrrecs que tenen ' + f['Acrònim'] + ' no es canvien sols i quedaran pendents de reassignar.')) return;
      crida('desa', { pestanya: 'Professorat', id: f.ID, versio: f['Versió'], canvis: canvis }).then(function (r) {
        posaFila('Professorat', r.fila); tancaModal(); A.toast('Desat'); refresca();
      }, function () {});
    });
    var esq = [desa, boto('Cancel·la', 'boto-secundari', tancaModal)];
    var dreta = [];
    if (!nou) {
      dreta.push(boto('Marca com a no actiu', 'boto-secundari', function () { baixaDocent(f); }));
      dreta.push(boto('Esborra', 'boto-perill', function () { esborraDocent(f); }));
    }
    obreModal([nou ? el('span', { text: 'Nou docent' }) : el('span', { text: (f['Acrònim'] || '') + ' · ' + (f.Vacant === true ? 'Vacant' : nomComplet(f)) })], cos, esq, dreta);
  }

  function referenciesDocent(acr) {
    var altres = files('Professorat').filter(function (x) { return String(x['Acrònim']) === String(acr); }).length;
    if (!acr || altres > 1) return { blocs: 0, carrecs: 0 };          // una altra dotació manté l'acrònim actiu
    return {
      blocs: files('Blocs').filter(function (b) { return String(b['Docent 1']) === String(acr) || String(b['Docent 2']) === String(acr); }).length,
      carrecs: files('Càrrecs').filter(function (c) { return String(c.Docent) === String(acr); }).length
    };
  }
  function textReferencies(r) {
    return r.blocs || r.carrecs ? '\n\nTé ' + r.blocs + ' blocs de classe i ' + r.carrecs + ' places de càrrec: quedaran marcats en vermell com a pendents de reassignar.' : '';
  }
  function baixaDocent(f) {
    var motiu = window.prompt('Marcar ' + (f['Acrònim'] || '') + ' ' + nomComplet(f) + ' com a no actiu.' + textReferencies(referenciesDocent(f['Acrònim'])) + '\n\nMotiu (opcional):', '');
    if (motiu === null) return;
    crida('baixaDocent', { id: f.ID, motiu: motiu }, 'Donant de baixa…').then(function (r) {
      treuFila('Professorat', f.ID);
      posaFila('Professorat no actiu', r.fila);
      tancaModal(); A.toast('Passat a Professorat no actiu'); refresca();
    }, function () {});
  }
  function esborraDocent(f) {
    if (!window.confirm('Esborrar definitivament ' + (f['Acrònim'] || '') + ' ' + nomComplet(f) + '?\nSi només ha deixat el centre, és millor "Marca com a no actiu" (es pot recuperar).' + textReferencies(referenciesDocent(f['Acrònim'])))) return;
    crida('esborraFila', { pestanya: 'Professorat', id: f.ID, versio: f['Versió'] }, 'Esborrant…').then(function () {
      treuFila('Professorat', f.ID); tancaModal(); A.toast('Docent esborrat'); refresca();
    }, function () {});
  }

  /* ================================================================
   *  CÀRRECS
   * ================================================================ */
  function pintaCarrecs() {
    var arrel = $('vista-carrecs');
    arrel.innerHTML = '';
    var st = vista.carr, ctx = ctxHores(), act = acronimsActius();
    var places = files('Càrrecs'), perId = {};
    places.forEach(function (c) { perId[c.ID] = c; });
    var incid = places.filter(function (c) { return incidenciaPlaca(c, act); });
    var senseDocent = places.filter(function (c) { return !c.Docent; });

    arrel.appendChild(el('div', { class: 'cap-dep' }, [
      el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Càrrecs' })]),
      el('div', { class: 'indicadors' }, [
        indicador(String(places.length), 'places', 'ok'),
        indicador(String(senseDocent.length), 'places sense docent', senseDocent.length ? 'avis' : 'ok'),
        indicador(String(incid.length), 'incongruències', incid.length ? 'no' : 'ok')
      ]),
      boto('+ Nova plaça', '', function () { editorPlaca(null, ''); })
    ]));

    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca per càrrec, plaça, acrònim o docent…', value: st.cerca });
    var cont = el('div', { class: 'gestio-taula' });
    cerca.addEventListener('input', function () { st.cerca = cerca.value; pintaLlista(); });
    var fInc = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Només incongruències']);
    fInc.firstChild.checked = st.nomesIncidencies;
    fInc.firstChild.addEventListener('change', function () { st.nomesIncidencies = this.checked; pintaLlista(); });
    var fSense = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Només sense docent']);
    fSense.firstChild.checked = st.nomesSenseDocent;
    fSense.firstChild.addEventListener('change', function () { st.nomesSenseDocent = this.checked; pintaLlista(); });
    var plega = el('button', { type: 'button', class: 'boto-plega' });
    arrel.appendChild(el('div', { class: 'eines-gestio' }, [plega, cerca, fInc, fSense]));
    arrel.appendChild(cont);

    function pintaLlista() {
      cont.innerHTML = '';
      var n = A.normalitza(st.cerca.trim());
      var grups = {}, ordre = [];
      places.forEach(function (c) {
        var d = c.Docent ? ctx.docents[String(c.Docent)] : null;
        if (n && A.normalitza([c.ID, c['Grup de càrrecs'], c['Càrrec'], c['Nom a la llegenda'], c['Acrònim horari'], c['Acrònim per al cap'], c.Docent, d ? d.nom : '', c['Text original']].join(' ')).indexOf(n) < 0) return;
        if (st.nomesIncidencies && !incidenciaPlaca(c, act)) return;
        if (st.nomesSenseDocent && c.Docent) return;
        var g = c['Grup de càrrecs'] || '(sense grup)';
        if (!grups[g]) { grups[g] = []; ordre.push(g); }
        grups[g].push(c);
      });
      var algunObert = ordre.some(function (g) { return !st.plegats[g]; });
      plega.textContent = algunObert ? '▸ Plega tots els grups' : '▾ Desplega tots els grups';
      plega.onclick = function () { ordre.forEach(function (g) { st.plegats[g] = algunObert; }); pintaLlista(); };
      if (!ordre.length) { cont.appendChild(el('p', { class: 'buit', text: 'Cap plaça coincideix amb el filtre.' })); return; }
      var filtrat = !!(n || st.nomesIncidencies || st.nomesSenseDocent);
      ordre.forEach(function (g) {
        var plegat = !filtrat && !!st.plegats[g];
        var hL = 0, hD = 0, hC = 0;
        grups[g].forEach(function (c) { hL += num(c['Hores lectives']); hD += num(c['Hores dedicació']); hC += num(c['Hores centre']); });
        var cap = el('div', { class: 'grup-cap' }, [
          el('span', { class: 'fletxa', text: plegat ? '▸' : '▾' }), el('span', { class: 'grup-titol', text: g }),
          el('span', { class: 'suau', text: grups[g].length + ' places' }), el('span', { class: 'espai' }),
          el('span', { class: 'suau', text: 'L ' + fmt(hL) + ' · D ' + fmt(hD) + ' · C ' + fmt(hC) + ' h' })
        ]);
        var mes = el('button', { type: 'button', class: 'bloc-nou', text: '+ plaça' });
        mes.addEventListener('click', function (ev) { ev.stopPropagation(); editorPlaca(null, g === '(sense grup)' ? '' : g); });
        cap.appendChild(mes);
        cap.addEventListener('click', function () { st.plegats[g] = !plegat; pintaLlista(); });
        var sec = el('section', { class: 'grup' + (plegat ? ' plegat' : '') }, [cap]);
        if (!plegat) {
          var t = el('table', { class: 'taula-gestio taula-carrecs' }, [el('thead', {}, [el('tr', {}, [
            th('Plaça'), th('Càrrec'), th('Nom a la llegenda'), th('Acr. horari'), th('L', 'Hores lectives'), th('D', 'Hores de dedicació'), th('C', 'Hores de centre'), th('Docent'), th('Total del docent', 'Hores de càrrecs que acumula la persona i hores lectives pendents')
          ])])]);
          var cos = el('tbody');
          grups[g].forEach(function (c) { cos.appendChild(filaPlaca(c, ctx, act, perId)); });
          t.appendChild(cos);
          sec.appendChild(t);
        }
        cont.appendChild(sec);
      });
    }
    pintaLlista();
  }

  function incidenciaPlaca(c, act) {
    if (c.Docent && !act[String(c.Docent)]) return 'El docent ' + c.Docent + ' no és al professorat actiu';
    if (!c.Docent && c['Text original']) return 'El nom original «' + c['Text original'] + '» no coincideix amb cap docent';
    return '';
  }

  function filaPlaca(c, ctx, act, perId) {
    var inc = incidenciaPlaca(c, act), d = c.Docent ? ctx.docents[String(c.Docent)] : null;
    var doc;
    if (c.Docent) doc = el('span', { class: 'docent ' + (act[String(c.Docent)] ? 'neutre' : 'no-idoni'), title: d ? d.nom : 'No és al professorat actiu', text: c.Docent });
    else doc = el('span', { class: 'docent buit', text: c['Text original'] ? '⚠ ' + c['Text original'] : 'sense docent' });
    var fp = c.Docent ? act[String(c.Docent)] : null;
    var celDoc = el('td', { class: 'nom' }, [doc, fp ? el('span', { class: 'nom-docent', text: ' ' + [fp.Nom, fp['Cognom 1']].filter(Boolean).join(' ') }) : null]);
    if (c['Plaça mare']) celDoc.appendChild(el('span', { class: 'herencia', title: 'El docent és el de la plaça ' + c['Plaça mare'] + (perId[c['Plaça mare']] ? ' (' + perId[c['Plaça mare']]['Càrrec'] + ')' : ''), text: ' ⤷ ' + c['Plaça mare'] }));
    var total = d ? el('td', { class: 'suau total-docent', title: d.carrecs.map(function (x) { return x.ID + ' ' + x['Càrrec'] + ' (L ' + fmt(num(x['Hores lectives'])) + ', D ' + fmt(num(x['Hores dedicació'])) + ', C ' + fmt(num(x['Hores centre'])) + ')'; }).join('\n'),
      text: 'L ' + fmt(d.cLect) + ' · D ' + fmt(d.cDed) + ' · C ' + fmt(d.cCentre) + ' · pend. ' + fmt(d.pendL) }) : el('td');
    if (d && d.pendL < 0) total.classList.add('negatiu');
    function h(k) { var v = num(c[k]); return el('td', { class: 'n' + (v ? '' : ' zero'), text: c[k] === '' || c[k] == null ? '' : fmt(v) }); }
    var tr = el('tr', { class: 'clicable' + (inc ? ' fila-incidencia' : ''), title: inc || 'Clica per modificar' }, [
      el('td', { class: 'id-petit', text: c.ID }), el('td', { class: 'retallat', text: c['Càrrec'] || '', title: c['Càrrec'] || null }),
      el('td', { class: 'suau retallat', text: c['Nom a la llegenda'] || '', title: c['Nom a la llegenda'] || null }),
      el('td', { class: 'suau', text: c['Acrònim horari'] || '' }), h('Hores lectives'), h('Hores dedicació'), h('Hores centre'), celDoc, total
    ]);
    tr.addEventListener('click', function () { editorPlaca(c); });
    return tr;
  }

  /* ----- Editor de plaça ----- */
  function editorPlaca(c, grupInicial) {
    var nou = !c, defs = {}, ctrls = {};
    esquema('Càrrecs').forEach(function (d) { defs[d.nom] = d; });
    var places = files('Càrrecs'), ctx = ctxHores(), act = acronimsActius();
    var grups = unics(places.map(function (x) { return x['Grup de càrrecs']; }));
    var noms = unics(places.map(function (x) { return x['Càrrec']; }));
    var llegendes = unics(places.map(function (x) { return x['Nom a la llegenda']; }));
    var acrs = unics(places.map(function (x) { return x['Acrònim horari']; }));
    var cos = [];
    if (c && incidenciaPlaca(c, act)) cos.push(el('p', { class: 'avis avis-alerta', text: '⚠ ' + incidenciaPlaca(c, act) }));

    var fs1 = el('fieldset', { class: 'grup-camps' }, [el('legend', { text: 'Plaça' })]);
    ctrls['Grup de càrrecs'] = control(defs['Grup de càrrecs'], c ? c['Grup de càrrecs'] : grupInicial, { llistaSuggerida: grups });
    ctrls['Càrrec'] = control(defs['Càrrec'], c ? c['Càrrec'] : '', { llistaSuggerida: noms });
    ctrls['Nom a la llegenda'] = control(defs['Nom a la llegenda'], c ? c['Nom a la llegenda'] : '', { llistaSuggerida: llegendes });
    ctrls['Acrònim horari'] = control(defs['Acrònim horari'], c ? c['Acrònim horari'] : '', { llistaSuggerida: acrs });
    ctrls['Acrònim per al cap'] = control(defs['Acrònim per al cap'], c ? c['Acrònim per al cap'] : '');
    ctrls['Càrrec'].node.classList.add('doble');
    ctrls['Nom a la llegenda'].node.classList.add('doble');
    ['Grup de càrrecs', 'Càrrec', 'Nom a la llegenda', 'Acrònim horari', 'Acrònim per al cap'].forEach(function (k) { fs1.appendChild(ctrls[k].node); });
    cos.push(fs1);

    var fs2 = el('fieldset', { class: 'grup-camps grup-hores' }, [el('legend', { text: 'Hores setmanals' })]);
    ['Hores lectives', 'Hores dedicació', 'Hores centre'].forEach(function (k) { ctrls[k] = control(defs[k], c ? c[k] : ''); ctrls[k].inp.classList.add('curt'); fs2.appendChild(ctrls[k].node); });
    cos.push(fs2);

    // Docent i plaça mare
    var fs3 = el('fieldset', { class: 'grup-camps' }, [el('legend', { text: 'Persona' })]);
    var opcionsMare = places.filter(function (x) { return !c || x.ID !== c.ID; }).map(function (x) { return x.ID + ' · ' + x['Càrrec'] + ' · ' + (x['Nom a la llegenda'] || ''); });
    var mare = control({ nom: 'Plaça mare (opcional: el docent serà el d\'aquesta plaça)', tipus: 'text' }, c && c['Plaça mare'] ? opcionsMare.filter(function (o) { return o.indexOf(c['Plaça mare'] + ' · ') === 0; })[0] || c['Plaça mare'] : '', { llistaSuggerida: opcionsMare });
    var docent = campDocentCarrec(ctx, c ? c.Docent : '');
    var hereta = el('p', { class: 'ajuda' });
    function actualitzaMare() {
      var m = textDe(mare.inp).split(' · ')[0].trim();
      var pm = places.filter(function (x) { return x.ID === m; })[0];
      docent.node.hidden = !!m;
      hereta.hidden = !m;
      hereta.textContent = pm ? 'El docent s\'hereta de ' + pm.ID + ': ' + (pm.Docent || 'sense docent') + '. Per canviar-lo, modifica la plaça mare.' : (m ? 'La plaça ' + m + ' no existeix.' : '');
    }
    mare.inp.addEventListener('input', actualitzaMare);
    mare.inp.addEventListener('blur', actualitzaMare);
    mare.node.classList.add('ample');
    fs3.appendChild(docent.node); fs3.appendChild(mare.node); fs3.appendChild(hereta);
    if (c && c['Text original']) fs3.appendChild(el('p', { class: 'ajuda', text: 'Nom original al full: «' + c['Text original'] + '»' }));
    cos.push(fs3);
    actualitzaMare();

    var desa = boto(nou ? 'Afegeix la plaça' : 'Desa', '', function () {
      var valors = {}, errors = [];
      Object.keys(ctrls).forEach(function (k) { var r = ctrls[k].valor(); if (!r.ok) errors.push(r.error); else valors[k] = r.valor; });
      var m = textDe(mare.inp).trim().split(' · ')[0].trim();
      if (m && !places.some(function (x) { return x.ID === m; })) errors.push('Plaça mare: ' + m + ' no existeix.');
      valors['Plaça mare'] = m;
      if (!m) { var rd = docent.valor(); if (!rd.ok) errors.push(rd.error); else valors.Docent = rd.valor; }
      if (!valors['Càrrec']) errors.push('Cal el nom del càrrec.');
      if (errors.length) { A.toast(errors[0], 'error'); return; }
      if (nou) {
        crida('afegeix', { pestanya: 'Càrrecs', valors: valors }, 'Afegint…').then(function (r) {
          posaFila('Càrrecs', r.fila); tancaModal(); A.toast('Plaça afegida'); refresca();
        }, function () {});
        return;
      }
      var canvis = {};
      Object.keys(valors).forEach(function (k) {
        var abans = c[k];
        if (defs[k] && defs[k].tipus === 'num') { if (num(abans) !== num(valors[k]) || (String(abans == null ? '' : abans) === '') !== (String(valors[k]) === '')) canvis[k] = valors[k]; }
        else if (!iguals(abans, valors[k])) canvis[k] = valors[k];
      });
      if (m && 'Docent' in canvis) delete canvis.Docent;
      if (!Object.keys(canvis).length) { tancaModal(); return; }
      // Reanomenar: el mateix nom de càrrec a altres places del grup
      var germanes = 'Càrrec' in canvis ? places.filter(function (x) { return x.ID !== c.ID && x['Càrrec'] === c['Càrrec'] && x['Grup de càrrecs'] === c['Grup de càrrecs']; }) : [];
      var totes = germanes.length && window.confirm('Hi ha ' + germanes.length + ' places més amb el càrrec «' + c['Càrrec'] + '».\nVols canviar-los també el nom a «' + canvis['Càrrec'] + '»?');
      crida('desa', { pestanya: 'Càrrecs', id: c.ID, versio: c['Versió'], canvis: canvis }).then(function (r) {
        posaFila('Càrrecs', r.fila);
        (r.altres || []).forEach(function (x) { posaFila('Càrrecs', x); });
        if (r.altres && r.altres.length) A.toast('També s\'han actualitzat ' + r.altres.length + ' places que en depenen');
        var cadena = Promise.resolve();
        if (totes) germanes.forEach(function (x) {
          cadena = cadena.then(function () {
            return crida('desa', { pestanya: 'Càrrecs', id: x.ID, versio: x['Versió'], canvis: { 'Càrrec': canvis['Càrrec'] } }, 'Reanomenant ' + x.ID + '…')
              .then(function (r2) { posaFila('Càrrecs', r2.fila); });
          });
        });
        return cadena.then(function () { tancaModal(); A.toast('Desat'); refresca(); });
      }).catch(function () { refresca(); });
    });
    var dreta = nou ? [] : [boto('Esborra', 'boto-perill', function () {
      var fills = places.filter(function (x) { return x['Plaça mare'] === c.ID; });
      if (fills.length) { A.toast('No es pot esborrar: ' + fills.map(function (x) { return x.ID; }).join(', ') + ' en depenen.', 'error'); return; }
      if (!window.confirm('Esborrar la plaça ' + c.ID + ' (' + c['Càrrec'] + ')?')) return;
      crida('esborraFila', { pestanya: 'Càrrecs', id: c.ID, versio: c['Versió'] }, 'Esborrant…').then(function () {
        treuFila('Càrrecs', c.ID); tancaModal(); A.toast('Plaça esborrada'); refresca();
      }, function () {});
    })];
    obreModal([el('span', { text: nou ? 'Nova plaça de càrrec' : c.ID + ' · ' + (c['Càrrec'] || '') })], cos, [desa, boto('Cancel·la', 'boto-secundari', tancaModal)], dreta);
  }
  function unics(l) {
    var o = {};
    l.forEach(function (x) { if (x) o[String(x)] = true; });
    return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, 'ca'); });
  }

  /** Docent d'una plaça: cerca entre el professorat actiu, amb les hores que ja acumula. */
  function campDocentCarrec(ctx, valorInicial) {
    var act = acronimsActius(), id = 'dl-dc-' + Math.random().toString(36).slice(2);
    var dl = el('datalist', { id: id });
    function etiqueta(a) {
      var f = act[a], d = ctx.docents[a];
      return a + ' · ' + nomComplet(f) + (d ? ' — càrrecs L ' + fmt(d.cLect) + ' · D ' + fmt(d.cDed) + ' · pend. ' + fmt(d.pendL) + ' h' : '');
    }
    Object.keys(act).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).forEach(function (a) { dl.appendChild(el('option', { value: etiqueta(a) })); });
    var inp = el('input', { type: 'text', list: id, placeholder: 'Escriu el nom o l\'acrònim… (buit = sense docent)' });
    inp.value = valorInicial ? (act[valorInicial] ? etiqueta(valorInicial) : valorInicial) : '';
    var info = el('span', { class: 'info-docent' });
    buidaEnEntrar(inp);
    function acrDe(t) {
      t = t.trim();
      if (!t) return '';
      var a = t.split(' · ')[0].trim();
      if (act[a]) return a;
      var n = A.normalitza(t), c = Object.keys(act).filter(function (k) { return A.normalitza(k + ' ' + nomComplet(act[k])).indexOf(n) >= 0; });
      return c.length === 1 ? c[0] : null;
    }
    function pintaInfo() {
      var a = acrDe(textDe(inp)), d = a ? ctx.docents[a] : null;
      inp.classList.toggle('invalid', a === null);
      info.textContent = a === null ? 'Tria un docent actiu de la llista' : d ? 'Ara té ' + d.carrecs.length + ' places de càrrec · L ' + fmt(d.cLect) + ' · D ' + fmt(d.cDed) + ' · C ' + fmt(d.cCentre) + ' h · ' + fmt(d.pendL) + ' h lectives pendents' : '';
    }
    inp.addEventListener('input', pintaInfo);
    inp.addEventListener('blur', pintaInfo);
    pintaInfo();
    return {
      node: el('label', { class: 'camp' }, [el('span', { text: 'Docent' }), inp, dl, info]),
      valor: function () {
        var a = acrDe(textDe(inp));
        return a === null ? { ok: false, error: 'Docent: tria una persona del professorat actiu ("' + textDe(inp) + '" no coincideix).' } : { ok: true, valor: a };
      }
    };
  }

  /* ================= Interfície pública ================= */
  function pinta(mode) {
    setTimeout(recorda, 0);
    A = window.App;
    if (mode === 'professorat') pintaProfessorat();
    else if (mode === 'carrecs') pintaCarrecs();
    var pm = A.estat.permisos || {}, pot = mode === 'professorat' ? pm.professorat !== false : pm.carrecs !== false;
    var arrel = $(mode === 'professorat' ? 'vista-professorat' : 'vista-carrecs');
    arrel.classList.toggle('nomes-lectura', !pot);
    if (!pot) arrel.insertBefore(el('p', { class: 'avis avis-alerta', text: '🔒 L\'administrador t\'ha bloquejat l\'edició d\'aquesta pantalla. Pots consultar les dades però no modificar-les.' }), arrel.firstChild);
  }
  window.Gestio = {
    disponible: function () {
      A = window.App;
      var rols = (A.estat.perfil && A.estat.perfil.rols) || [];
      return !!A.estat.pestanyes.Professorat && !!A.estat.pestanyes['Càrrecs']
        && (rols.indexOf('Administrador') >= 0 || rols.indexOf('Equip directiu') >= 0);
    },
    pinta: pinta
  };
})();
