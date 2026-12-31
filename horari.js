/* Assignació docent · Horari setmanal del professorat (graella amb classes, guàrdies, reunions i dedicacions) */
(function () {
  'use strict';

  var A = null;
  var vista = { acr: null };
  // Es recorda la vista en refrescar la pàgina (F5)
  var MEM = 'gho_vista_horari';
  try { var mem = JSON.parse(sessionStorage.getItem(MEM) || 'null'); if (mem) Object.assign(vista, mem); } catch (e) { /* res */ }
  function recorda() { try { sessionStorage.setItem(MEM, JSON.stringify({ tipus: vista.tipus, acr: vista.acr, grup: vista.grup, aula: vista.aula })); } catch (e) { /* res */ } }
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, f) { return A.el(t, a, f); }
  function files(nom) { var t = A.estat.pestanyes[nom]; return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : []; }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function hm(n) { return window.Assignacio.fmtHM(n); }

  var DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'];
  var PX_MIN = 1.25;                       // alçada (px) per minut

  /* Tipus de sessió: etiqueta, icona i colors fixos (les classes tenen color propi per mòdul) */
  var TIPUS = {
    'Classe':             { etiqueta: 'Classe', icona: '' },
    'Tutoria':            { etiqueta: 'Tutoria', icona: '👥', fons: '#e3f4e8', vora: '#2e8b57', text: '#1b5e3a' },
    'Guàrdia':            { etiqueta: 'Guàrdia', icona: '🛡', fons: '#fff4d6', vora: '#d9a400', text: '#7a5a00' },
    'Reunió':             { etiqueta: 'Reunió', icona: '💬', fons: '#efe7fb', vora: '#7e57c2', text: '#4a2c86' },
    'Dedicació lectiva':  { etiqueta: 'Dedicació lectiva', icona: '✦', fons: '#e0f5f1', vora: '#0f9d8a', text: '#0b5e53' },
    'Càrrec o dedicació': { etiqueta: 'Dedicació no lectiva', icona: '★', fons: '#e4f1f6', vora: '#3b8fb0', text: '#1c5870' },
    'Pla lector':         { etiqueta: 'Pla lector', icona: '📖', fons: '#fde8ef', vora: '#d0577f', text: '#8a2448' },
    'Altres':             { etiqueta: 'Altres', icona: '•', fons: '#eef0f3', vora: '#8b94a3', text: '#3c4552' }
  };

  /* Paleta per a les classes: tons clars i diferenciats, un per mòdul */
  var PALETA = [
    ['#dbeafe', '#3b82f6', '#1e3a8a'], ['#ffedd5', '#f97316', '#7c2d12'], ['#dcfce7', '#22c55e', '#14532d'],
    ['#fce7f3', '#ec4899', '#831843'], ['#ccfbf1', '#14b8a6', '#134e4a'], ['#fef9c3', '#eab308', '#713f12'],
    ['#ede9fe', '#8b5cf6', '#4c1d95'], ['#fee2e2', '#ef4444', '#7f1d1d'], ['#cffafe', '#06b6d4', '#164e63'],
    ['#ecfccb', '#84cc16', '#365314'], ['#fae8ff', '#d946ef', '#701a75'], ['#e0e7ff', '#6366f1', '#312e81']
  ];


  function minuts(h) {
    var m = String(h == null ? '' : h).trim().match(/^(\d{1,2})[:.h](\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  }
  function hora(min) { var h = Math.floor(min / 60), m = min % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }

  function rols() { return (A.estat.perfil && A.estat.perfil.rols) || []; }
  /** El quadre resum d'hores només el veuen l'administrador i l'equip directiu. */
  /** Administrador de sucre: horaris i quadres del professorat només amb l'acrònim (sense noms). */
  function sucre() { return !!(A && A.estat.perfil && A.estat.perfil.sucre); }
  function veuQuadres() { var r = rols(); return r.indexOf('Administrador') >= 0 || r.indexOf('Equip directiu') >= 0; }
  function nomesProfessorat() { var r = rols(); return r.length === 1 && r[0] === 'Professorat'; }
  /** Veu els horaris com el professorat (el seu, el dels altres, grups i aules; sense guàrdies ni «Qui hi ha?»):
   *  tothom menys l'administrador, l'equip directiu i els caps de departament (la coordinació, també). */
  function modeProfessor() { var r = rols(); return ['Administrador', 'Equip directiu', 'Cap de departament'].every(function (x) { return r.indexOf(x) < 0; }); }

  /* ================= Dades ================= */
  function tipusDe(s) {
    var t = String(s.Tipus || ''), c = String(s.Codi || '');
    if (/^R-|^FEM-?BIA$/i.test(c) || t === 'Reunió') return 'Reunió';        // reunions primer (R-GI-PLALEC és una reunió, no pla lector)
    if (/^PL-|LEC/i.test(c)) return /^G-/i.test(c) ? 'Guàrdia' : 'Pla lector';
    if (t !== 'Guàrdia' && !/^G/i.test(c) && (t === 'Càrrec o dedicació' || t === 'Dedicació lectiva' || /^(D-|TUTI-)/i.test(c)))
      return dedicacioLectiva(String(s.Nom || ''), c) ? 'Dedicació lectiva' : 'Càrrec o dedicació';
    if (/^FEM-?BIA$/i.test(c)) return 'Reunió';                       // Fem-BIA és una reunió encara que no comenci per R-
    if (TIPUS[t]) return t;
    if (/^G/i.test(c)) return 'Guàrdia';
    if (/^R-|^FEM-?BIA$/i.test(c)) return 'Reunió';
    if (/^T(UT|\d)/i.test(c)) return 'Tutoria';
    if (/^D-|^X-|^MR$/i.test(c)) return 'Càrrec o dedicació';
    return 'Altres';
  }

  /**
   * Una dedicació és lectiva tret que el nom digui el contrari: "+18h" (per sobre de les 18 lectives), "no lectiva"
   * o "entre les 24h i 30h". Si no té nom, es mira el codi: els que acaben en L (D-…L) són lectius.
   */
  function dedicacioLectiva(nom, codi) {
    if (/\+\s*18\s*h|no\s+lectiv|24\s*h\s+i\s+30\s*h/i.test(nom)) return false;
    if (/lectiv/i.test(nom)) return true;
    if (!nom.trim()) return /L$/.test(codi);
    return !/^X-/i.test(codi);
  }

  /** Totes les sessions d'un docent, ja normalitzades. */
  function sessions(ctx, acr) {
    var llista = [];
    ctx.blocs.forEach(function (b) {
      var es1 = String(b['Docent 1']) === acr, es2 = String(b['Docent 2']) === acr;
      if (!es1 && !es2) return;
      var desd = b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral', quad = b.Modalitat === 'Quadrimestral';
      var codi = es2 && desd ? (b['Mòdul 2'] || b['Mòdul']) : (es1 ? (b['Mòdul 1'] || b['Mòdul']) : b['Mòdul']);
      if (quad && es1 && es2) codi = String(b['Mòdul']) + ' / ' + String(b['Mòdul 2'] || '');   // fa els dos quadrimestres
      var g = ctx.grups[b.Grup], m = g ? ctx.moduls[g.Cicle + '-' + codi] : null;
      var espais = quad && es1 && es2 ? [b['Espais 1'], b['Espais 2']].filter(Boolean).join('; ') : es2 && desd ? b['Espais 2'] : b['Espais 1'];
      llista.push({
        tipus: 'Classe', id: b.ID, dia: b.Dia, ini: minuts(b.Inici), fi: minuts(b.Final),
        codi: String(codi || ''), nom: m ? m.Nom : '', grup: String(b.Grup || ''), espais: String(espais || ''),
        modalitat: b.Modalitat || 'Sol', amb: b.Modalitat === 'Sol' ? '' : quad ? (es1 && es2 ? '' : String((es2 ? b['Mòdul'] : b['Mòdul 2']) || '') + ' (' + String((es2 ? b['Docent 1'] : b['Docent 2']) || '—') + ')')
          : String((es2 ? b['Docent 1'] : b['Docent 2']) || ''),
        durada: window.Assignacio.horesDocent(b, acr), clauColor: String(b.Grup) + '|' + codi, compartida: b['Franja compartida'] === true,
        dq: b.Modalitat !== 'Quadrimestral' && b.Modalitat !== 'Sol' ? String(b['Desdoblament quadrimestral'] || '') : ''
      });
    });
    files('Altres sessions').forEach(function (s) {
      if (String(s.Docent) !== acr) return;
      var ini = minuts(s.Inici), fi = minuts(s.Final);
      llista.push({
        tipus: tipusDe(s), id: s.ID, dia: s.Dia, ini: ini, fi: fi,
        codi: String(s.Codi || ''), nom: String(s.Nom || ''), grup: String(s.Grup || ''), espais: String(s.Espai || ''),
        durada: window.Assignacio.horesSessio(s, acr)
      });
    });
    return llista;
  }

  /** Colors per a cada mòdul de classe del docent (estables dins de l'horari). */
  function assignaColors(llista) {
    var claus = [];
    llista.forEach(function (s) { if (s.tipus === 'Classe' && claus.indexOf(s.codi) < 0) claus.push(s.codi); });
    claus.sort();
    var mapa = {};
    claus.forEach(function (c, i) { var p = PALETA[i % PALETA.length]; mapa[c] = { fons: p[0], vora: p[1], text: p[2] }; });
    llista.forEach(function (s) { s.color = s.tipus === 'Classe' ? mapa[s.codi] : TIPUS[s.tipus]; });
  }

  /** Agrupa sessions consecutives idèntiques (mateix codi, grup, espai i tipus) en un sol requadre. */
  function fusiona(llista) {
    // 0) Franja compartida: blocs marcats que se solapen (setmanes alternes, mòduls que s'alternen) → un sol requadre
    var resta = [];
    var perDiaM = {};
    llista.forEach(function (s) { var k = s.dia + '|' + s.tipus; (perDiaM[k] = perDiaM[k] || []).push(s); });
    Object.keys(perDiaM).forEach(function (dia) {
      var v = perDiaM[dia].sort(function (a, b) { return a.ini - b.ini; }), c = null, cs = [];
      v.forEach(function (s) {
        if (c && s.ini < c.fi) { c.v.push(s); c.fi = Math.max(c.fi, s.fi); }
        else { c = { v: [s], fi: s.fi }; cs.push(c); }
      });
      cs.forEach(function (c) {
        if (c.v.length === 1) { resta.push(c.v[0]); return; }
        var o = Object.assign({}, c.v[0], { codis: [], grups: [], espaisL: [], alterna: true });
        c.v.forEach(function (s) {
          if (o.codis.indexOf(s.codi) < 0) o.codis.push(s.codi);
          if (s.grup && o.grups.indexOf(s.grup) < 0) o.grups.push(s.grup);
          s.espais.split(/;\s*/).forEach(function (e) { if (e && o.espaisL.indexOf(e) < 0) o.espaisL.push(e); });
        });
        o.fi = c.fi; o.espais = o.espaisL.join('; ');
        o.durada = window.Assignacio.horesCadena(c.v.map(function (s) { return { i: s.ini, f: s.fi, d: s.durada }; }));
        o.amb = ''; o.modalitat = 'Sol'; if (o.tipus !== 'Classe') o.nom = '';
        o.compartida = c.v.some(function (s) { return s.compartida; });
        resta.push(o);
      });
    });
    llista = resta;
    // 1) Agrupaments: el mateix docent amb diversos grups/mòduls alhora i a la mateixa aula → un sol requadre
    var claus = {}, base = [];
    llista.forEach(function (s) {
      if (s.tipus !== 'Classe' || s.alterna) { base.push(Object.assign({}, s)); return; }
      var k = s.dia + '|' + s.ini + '|' + s.espais.replace(/\s+/g, '').toUpperCase();
      var o = claus[k];
      if (!o) { o = claus[k] = Object.assign({}, s, { codis: [s.codi], grups: s.grup ? [s.grup] : [] }); base.push(o); return; }
      if (o.codis.indexOf(s.codi) < 0) o.codis.push(s.codi);
      if (s.grup && o.grups.indexOf(s.grup) < 0) o.grups.push(s.grup);
      o.fi = Math.max(o.fi, s.fi); o.durada = Math.max(o.durada, s.durada); o.agrupat = true;
      if (!o.amb && s.amb) { o.amb = s.amb; o.modalitat = s.modalitat; }
    });
    base.forEach(function (o) { if (o.codis) { o.codi = o.codis.join(' / '); o.grup = o.grups.join(' · '); } });
    base.forEach(function (o) { if (o.alterna) o.agrupat = false; });
    llista = base;
    var perDia = {};
    llista.forEach(function (s) { (perDia[s.dia] = perDia[s.dia] || []).push(s); });
    var res = [];
    Object.keys(perDia).forEach(function (d) {
      var v = perDia[d].sort(function (a, b) { return a.ini - b.ini; });
      v.forEach(function (s) {
        var prev = res.length ? res[res.length - 1] : null;
        if (prev && prev.dia === s.dia && prev.tipus !== 'Classe' && s.tipus === prev.tipus && s.codi === prev.codi
          && s.grup === prev.grup && s.espais === prev.espais && s.ini === prev.fi) {
          prev.fi = s.fi; prev.durada += s.durada; prev.n = (prev.n || 1) + 1;
        } else res.push(Object.assign({}, s));
      });
    });
    return res;
  }

  /** Reparteix en carrils les sessions que se solapen dins d'un mateix dia. */
  function carrils(v) {
    v.sort(function (a, b) { return a.ini - b.ini || b.fi - a.fi; });
    var grup = [], fiGrup = -1;
    function tanca() {
      var lanes = [];
      grup.forEach(function (s) {
        var i = 0;
        while (lanes[i] != null && lanes[i] > s.ini) i++;
        lanes[i] = s.fi; s.carril = i;
      });
      // Classes a la mateixa aula que se solapen = agrupament (no és un conflicte)
      var llocs = {};
      grup.forEach(function (s, i) { llocs[s.tipus === 'Classe' && s.espais ? 'C|' + s.espais.replace(/\s+/g, '').toUpperCase() : 'X' + i] = 1; });
      grup.forEach(function (s) { s.carrils = lanes.length; s.solapa = false; });
      grup = [];
    }
    v.forEach(function (s) {
      if (grup.length && s.ini >= fiGrup) tanca();
      grup.push(s);
      fiGrup = grup.length === 1 ? s.fi : Math.max(fiGrup, s.fi);
    });
    if (grup.length) tanca();
  }

  /* ================= Pintat ================= */
  function pinta() {
    setTimeout(recorda, 0);
    A = window.App;
    var arrel = $('vista-horari');
    arrel.innerHTML = '';
    var mestre = A.estat.cursos && A.estat.cursos.mestre, fase = A.faseCurs ? A.faseCurs() : 4;
    if (mestre && modeProfessor() && fase < 2) {
      arrel.appendChild(el('div', { class: 'avis-estat-curs' }, [
        el('strong', { text: '🧩 Els horaris del curs ' + A.estat.cursos.curs.Curs + ' encara no són visibles.' }),
        el('p', { text: 'Ara s\'està fent l\'assignació de mòduls. Quan el teu cap de departament ho permeti, la podràs consultar a «Les meves hores».' })]));
      return;
    }
    if (mestre && modeProfessor() && fase === 2)
      arrel.appendChild(el('p', { class: 'avis-estat-curs petit', text: '🕒 Horaris provisionals: només hi surten els horaris dels departaments que el cap ja ha fet visibles, i poden variar totalment.' }));
    var ctx = window.Assignacio.context();
    var potGrups = true;   // tothom pot veure els horaris de tots els grups
    vista.tipus = vista.tipus || 'docent';
    if ((vista.tipus === 'guardies' || vista.tipus === 'qui') && modeProfessor()) vista.tipus = 'docent';
    var potEditar = !!(window.EditorHorari && window.EditorHorari.disponible());
    if (/^edita/.test(vista.tipus) && !potEditar) vista.tipus = 'docent';
    var rolsH = (A.estat.perfil && A.estat.perfil.rols) || [];
    var potEspais = !!(window.EspaisOcupacio && window.EspaisOcupacio.disponible() && (rolsH.indexOf('Administrador') >= 0 || rolsH.indexOf('Equip directiu') >= 0));
    if (vista.tipus === 'espais' && !potEspais) vista.tipus = 'docent';
    var permDes = (A.estat.permisos || {}).desiderates || {};
    var desTipus = [];      // què pot triar a Desiderates: professorat, grups, aules
    if (permDes.propis || permDes.tots) desTipus.push('Docent');
    if (permDes.tots || permDes.grups) desTipus.push('Grup');
    if (permDes.tots || permDes.grups) desTipus.push('Aula');
    if (vista.tipus === 'desiderates' && (!desTipus.length || !window.Desiderates)) vista.tipus = 'docent';
    if (desTipus.indexOf(vista.desTipus) < 0) vista.desTipus = desTipus[0];
    var esDes = vista.tipus === 'desiderates';
    var esGrup = vista.tipus === 'grup' || vista.tipus === 'edita-grup' || esDes && vista.desTipus === 'Grup';
    var esAula = vista.tipus === 'edita-aula' || vista.tipus === 'aula' || esDes && vista.desTipus === 'Aula';
    PX_MIN = vista.tipus === 'guardies' ? 2.8 : 1.25;      // més alçada per veure totes les persones de cada guàrdia

    // Opcions del selector segons el tipus d'horari
    var propis = (A.estat.perfil && A.estat.perfil.acronims) || [];
    var opcions, etiq;
    if (vista.tipus === 'guardies' || vista.tipus === 'qui') {
      opcions = []; etiq = String;
    } else if (esAula) {
      var espais = {}, noms = {};
      ((A.estat.pestanyes.Espais || {}).files || []).forEach(function (e) {
        if (e.Actiu === false || !e.ID) return;
        noms[String(e.ID)] = e.Nom || '';
        if (e['Assignable a classes'] !== false && (vista.tipus === 'edita-aula' || esDes)) espais[String(e.ID)] = true;
      });
      files('Altres sessions').forEach(function (s) { String(s.Espai || '').split(/[;,]/).forEach(function (a) { a = a.trim(); if (a) espais[a] = true; }); });
      ctx.blocs.forEach(function (b) {
        [b['Espais 1'], b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral' ? b['Espais 2'] : ''].forEach(function (x) {
          String(x || '').split(/[;,]/).forEach(function (a) { a = a.trim(); if (a) espais[a] = true; });
        });
      });
      opcions = Object.keys(espais).sort(function (a, b) { return a.localeCompare(b, 'ca', { numeric: true }); });
      if (!vista.aula || opcions.indexOf(vista.aula) < 0) vista.aula = opcions[0] || null;
      etiq = function (a) { return a + (noms[a] ? ' · ' + noms[a] : ''); };
    } else if (esGrup) {
      var ambBlocs = {};
      ctx.blocs.forEach(function (b) { if (b.Grup) ambBlocs[String(b.Grup)] = true; });
      // A la consulta no surten els grups d'optativa d'ESO i Batxillerat (3ESOBIA, 1BATDT, 4ESO-MAT…): les optatives ja surten a l'horari
      // de cada grup-classe. A l'edició sí que hi són, perquè és on es desen els blocs de les optatives.
      var esOpt = function (g) { return (vista.tipus === 'grup' || esDes) && esGrupMateria(g); };
      opcions = Object.keys(ctx.grups).filter(function (g) { return ambBlocs[g] && !esOpt(g); }).sort(ordreGrups);
      if (esDes && !permDes.tots && permDes.grupsPermesos) opcions = opcions.filter(function (g) { return permDes.grupsPermesos.indexOf(g) >= 0; });
      if (!vista.grup || opcions.indexOf(vista.grup) < 0) vista.grup = opcions[0] || null;
      etiq = function (g) { var x = ctx.grups[g]; return g + (x && x.Nom ? ' · ' + x.Nom : ''); };
    } else {
      // El professorat també pot consultar l'horari dels companys (comença pel seu)
      opcions = Object.keys(ctx.docents).sort(function (a, b) { return sucre() ? a.localeCompare(b, 'ca') : ctx.docents[a].nom.localeCompare(ctx.docents[b].nom, 'ca'); });
      if (vista.tipus === 'desiderates' && !permDes.tots) opcions = opcions.filter(function (a) { return propis.indexOf(a) >= 0; });   // el docent, només les seves
      if (!vista.acr || opcions.indexOf(vista.acr) < 0) vista.acr = propis.filter(function (a) { return opcions.indexOf(a) >= 0; })[0] || opcions[0] || null;
      etiq = function (a) { return sucre() ? a : ctx.docents[a].nom + ' (' + a + ')'; };
    }
    var actual = esAula ? vista.aula : esGrup ? vista.grup : vista.acr;
    function tria(v) { if (esAula) vista.aula = v; else if (esGrup) vista.grup = v; else vista.acr = v; pinta(); }

    var sel = el('select', { class: 'cerca', 'aria-label': esAula ? 'Aula' : esGrup ? 'Grup' : 'Docent' });
    opcions.forEach(function (a) {
      var o = el('option', { value: a, text: etiq(a) });
      if (a === actual) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', function () { tria(sel.value); });
    var anterior = el('button', { class: 'boto boto-secundari boto-petit', type: 'button', title: 'Anterior', text: '◀' });
    var seguent = el('button', { class: 'boto boto-secundari boto-petit', type: 'button', title: 'Següent', text: '▶' });
    function salta(d) { var i = opcions.indexOf(actual) + d; if (i >= 0 && i < opcions.length) tria(opcions[i]); }
    anterior.addEventListener('click', function () { salta(-1); });
    seguent.addEventListener('click', function () { salta(1); });
    var imprimeix = el('button', { class: 'boto boto-petit', type: 'button', text: '🖨 Imprimeix / PDF' });
    imprimeix.addEventListener('click', function () { preparaImpressio(); window.print(); });

    var quadre = el('button', { class: 'boto boto-secundari boto-petit', type: 'button', text: '📄 Quadre resum', title: 'Imprimeix o desa en PDF el quadre resum d\'hores d\'aquest docent' });
    quadre.addEventListener('click', function () { imprimeixQuadres([vista.acr]); });
    var quadres = el('button', { class: 'boto boto-secundari boto-petit', type: 'button', text: '📚 Quadres de tot el professorat', title: 'Un PDF amb el quadre resum d\'hores de cada docent (un per pàgina)' });
    quadres.addEventListener('click', function () {
      var ctx = window.Assignacio.context();
      imprimeixQuadres(Object.keys(ctx.docents).filter(function (a) { return ctx.docents[a].jornada > 0; })
        .sort(function (x, y) { return ctx.docents[x].nom.localeCompare(ctx.docents[y].nom, 'ca'); }), ctx);
    });
    var quadresFP = el('button', { class: 'boto boto-secundari boto-petit', type: 'button', text: '📚 Quadres FP (4 per pàgina)', title: 'Un PDF amb el quadre resum d\'hores del professorat d\'FP, quatre per pàgina' });
    quadresFP.addEventListener('click', function () {
      var ctx = window.Assignacio.context();
      imprimeixQuadres(Object.keys(ctx.docents).filter(function (a) { return ctx.docents[a].jornada > 0 && esDocentFP(a, ctx); })
        .sort(function (x, y) { return ctx.docents[x].nom.localeCompare(ctx.docents[y].nom, 'ca'); }), ctx, 4);
    });
    var eines = [];
    if (potGrups) {
      var seg = el('div', { class: 'segmentat' });
      [['docent', 'Professorat'], ['grup', 'Grups'], ['aula', 'Aules']].concat(modeProfessor() ? [] : [['guardies', 'Què veure'], ['qui', 'Qui hi ha?']])
        .concat(potEditar ? [['edita-docent', '✏️ Editor d\'horaris ✏️']] : [])   // dins l'editor es tria docent, grup o aula
        .concat(potEspais ? [['espais', '🏫 Espais']] : [])   // el mateix que Tauler › Espais
        .concat(desTipus.length && window.Desiderates ? [['desiderates', '🖍 Desiderates']] : []).forEach(function (p) {
        var actiu = vista.tipus === p[0] || (p[0] === 'edita-docent' && /^edita/.test(vista.tipus));
        var bt = el('button', { type: 'button', class: actiu ? 'actiu' : '', text: p[1] });
        bt.addEventListener('click', function () { if (actiu && /^edita/.test(p[0])) return; if (p[0] === 'espais' && !actiu && window.EspaisOcupacio.reinicia) window.EspaisOcupacio.reinicia(); vista.tipus = p[0]; pinta(); });
        seg.appendChild(bt);
      });
      eines.push(seg);
    }
    if (esDes && desTipus.length > 1) {         // Desiderates de: professorat · grups · aules
      var segD = el('div', { class: 'segmentat des-tipus' });
      desTipus.forEach(function (t) {
        var bt = el('button', { type: 'button', class: vista.desTipus === t ? 'actiu' : '', text: { Docent: '👤 Professorat', Grup: '👥 Grups', Aula: '🚪 Aules' }[t] });
        bt.addEventListener('click', function () { vista.desTipus = t; pinta(); });
        segD.appendChild(bt);
      });
      eines.push(segD);
    }
    if (opcions.length > 1 && vista.tipus !== 'espais') eines.push(sel, el('span', { class: 'parell-fletxes' }, [anterior, seguent]));   // les dues fletxes sempre juntes
    if (vista.tipus !== 'desiderates' && vista.tipus !== 'espais') eines.push(imprimeix);
    if (vista.tipus === 'docent' && vista.acr && veuQuadres()) eines.push(quadre);
    if (vista.tipus === 'docent' && veuQuadres()) { eines.push(quadres); eines.push(quadresFP); }

    var esEditor = /^edita/.test(vista.tipus);
    arrel.appendChild(el('div', { class: 'capcalera-seccio no-imprimir' + (esEditor ? ' cap-editor' : '') }, [
      esEditor ? el('div', { class: 'ed-cap-buida' }) :   // espai reservat per a les pastilles de docents i grups de l'editor
      el('div', {}, [el('h1', { text: vista.tipus === 'edita-docent' ? 'Edita l\'horari del professorat' : vista.tipus === 'edita-grup' ? 'Edita l\'horari del grup' : vista.tipus === 'edita-aula' ? 'Edita l\'horari de l\'aula' : vista.tipus === 'grup' ? 'Horari del grup' : vista.tipus === 'aula' ? 'Horari de l\'aula' : vista.tipus === 'guardies' ? 'Guàrdies i dedicacions' : vista.tipus === 'qui' ? 'Qui hi ha de guàrdia o dedicació?' : vista.tipus === 'desiderates' ? 'Desiderates' : vista.tipus === 'espais' ? 'Espais: ocupació al matí i a la tarda' : 'Horari del professorat' }),
        el('p', { class: 'subtitol', text: /^edita/.test(vista.tipus) ? 'Mou els blocs, deixa\'ls a la safata i decideix què fer amb els conflictes. Res no es guarda fins que prems «Desa els canvis».'
          : vista.tipus === 'grup' ? 'Curs vinent · matèries, docents, aules, tutoria i pla lector'
          : vista.tipus === 'aula' ? 'Curs vinent · qui fa classe a cada aula'
          : vista.tipus === 'desiderates' ? (vista.desTipus === 'Grup' ? 'Franges on el grup pot (o no pot) tenir classe. Per defecte, «No» a l\'altre torn; es pot modificar.'
            : vista.desTipus === 'Aula' ? 'Franges on l\'aula es pot (o no es pot) fer servir. Per defecte, tot és blau.'
            : 'Tria un retolador i pinta les franges on vols (o no vols) tenir classe. Per defecte, tot és blau.')
          : vista.tipus === 'espais' ? 'Aules de teoria de referència dels grups i ocupació dels espais segons l\'Assignació de mòduls'
          : vista.tipus === 'qui' ? 'Clica una franja de l\'horari i et diré qui té guàrdia o dedicació en aquella hora'
          : vista.tipus === 'guardies' ? 'Marca les guàrdies i dedicacions que vulguis veure: surten sobre un horari en blanc amb les persones que les fan'
          : 'Curs vinent · classes, tutories, guàrdies, reunions i dedicacions' })]),
      el('div', { class: 'horari-eines' }, eines)
    ]));

    // A l'editor, les pestanyes i aquesta fila d'eines van al calaix que s'amaga sota la capçalera blau marí
    if (A.calaixEditor) A.calaixEditor(esEditor, esEditor ? arrel.querySelector('.capcalera-seccio') : null);
    if (/^edita/.test(vista.tipus)) window.EditorHorari.pinta(arrel, ctx, { tipus: vista.tipus, acr: vista.acr, grup: vista.grup, aula: vista.aula });
    else if (vista.tipus === 'grup') pintaGrup(arrel, ctx, vista.grup);
    else if (vista.tipus === 'aula') pintaAula(arrel, ctx, vista.aula);
    else if (vista.tipus === 'guardies') pintaGuardies(arrel, ctx);
    else if (vista.tipus === 'qui') pintaQui(arrel, ctx);
    else if (vista.tipus === 'espais') { var cosE = el('div'); arrel.appendChild(cosE); window.EspaisOcupacio.pinta(cosE, pinta); }
    else if (vista.tipus === 'desiderates') {
      if (vista.desTipus === 'Grup') window.Desiderates.pinta(arrel, ctx, vista.grup, { tipus: 'Grup', editable: !!(permDes.tots || permDes.grups) });
      else if (vista.desTipus === 'Aula') window.Desiderates.pinta(arrel, ctx, vista.aula, { tipus: 'Aula', editable: !!permDes.tots });
      else window.Desiderates.pinta(arrel, ctx, vista.acr, { tots: !!permDes.tots, nom: vista.acr && ctx.docents[vista.acr] ? ctx.docents[vista.acr].nom : vista.acr });
    }
    else pintaDocent(arrel, ctx);
  }

  function nomDocent(a) {
    if (sucre()) return a;
    var d = A.estat.directori || {};
    var docs = (window.Assignacio && A.estat.pestanyes.Professorat) ? A.estat.pestanyes.Professorat.files : [];
    var sub = A.nomSubstitut && A.nomSubstitut(a);
    if (sub) return sub;
    var f = docs.filter(function (x) { return String(x['Acrònim']) === a; })[0];
    return f ? [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ') : (d[a] || a);
  }
  function ordreGrups(a, b) { return a.localeCompare(b, 'ca', { numeric: true }); }

  /** Grup d'optativa o de matèria d'ESO/Batxillerat (3ESOBIA, 1BATDT, 4ESO-MAT…): no és grup-classe (2ESO-A, 1BAT-CT…). */
  function esGrupMateria(g) { g = String(g); return /^\d(ESO|BAT)/i.test(g) && !/^\dESO-[A-Z]$/i.test(g) && !/^\dBAT-[A-Z]{2}$/i.test(g); }
  /** Sessions d'un grup: les seves classes (i, si és un grup-classe d'ESO/Batxillerat, les optatives del curs), tutoria i pla lector. */
  function sessionsGrup(ctx, g) {
    var gr = ctx.grups[g] || {}, incl = [g];
    if (esGrupMateria(g) === false && /^\d(ESO|BAT)/i.test(g) && gr.Cicle) {
      Object.keys(ctx.grups).forEach(function (x) {
        if (x !== g && esGrupMateria(x) && String(ctx.grups[x].Cicle) === String(gr.Cicle)) incl.push(x);
      });
    }
    var llista = [];
    function nomDe(grup, codi) { var gg = ctx.grups[grup], m = gg ? ctx.moduls[gg.Cicle + '-' + codi] : null; return m ? m.Nom : ''; }
    ctx.blocs.forEach(function (b) {
      if (incl.indexOf(String(b.Grup)) < 0) return;
      var d1 = String(b['Docent 1'] || ''), d2 = String(b['Docent 2'] || ''), m1 = String(b['Mòdul'] || '');
      var m2 = String(b['Mòdul 2'] || '') || m1, e1 = String(b['Espais 1'] || ''), e2 = String(b['Espais 2'] || '');
      var base = { tipus: 'Classe', id: b.ID, dia: b.Dia, ini: minuts(b.Inici), fi: minuts(b.Final), durada: num(b.Durada), compartida: b['Franja compartida'] === true,
        optativa: String(b.Grup) !== g ? String(b.Grup) : '' };
      if (b.Modalitat === 'Desdoblament' && m2 !== m1) {
        llista.push(Object.assign({}, base, { codi: m1, nom: nomDe(b.Grup, m1), grup: d1 || '—', espais: e1, modalitat: 'Sol', desd: true }));
        llista.push(Object.assign({}, base, { codi: m2, nom: nomDe(b.Grup, m2), grup: d2 || '—', espais: e2, modalitat: 'Sol', desd: true }));
        return;
      }
      if (b.Modalitat === 'Quadrimestral') {
        llista.push(Object.assign({}, base, { codi: m1 + ' ◐ ' + m2, nom: 'Quadrimestral: ' + nomDe(b.Grup, m1) + ' / ' + nomDe(b.Grup, m2),
          grup: (d1 || '—') + (d2 && d2 !== d1 ? ' / ' + d2 : ''), espais: [e1, e2].filter(function (x, i, v) { return x && v.indexOf(x) === i; }).join('; '), modalitat: 'Quadrimestral', amb: '' }));
        return;
      }
      var sub = b.Modalitat === 'Desdoblament' ? (d1 || '—') + ' / ' + (d2 || '—') : b.Modalitat === 'Codocència' ? (d1 || '—') + ' + ' + (d2 || '—') : (d1 || '—');
      var esp = b.Modalitat === 'Desdoblament' ? [e1, e2].filter(Boolean).join('; ') : e1;
      llista.push(Object.assign({}, base, { codi: m1, nom: nomDe(b.Grup, m1), grup: sub, espais: esp, modalitat: b.Modalitat || 'Sol', amb: '' }));
    });
    files('Altres sessions').forEach(function (s) {
      if (String(s.Grup) !== g) return;
      llista.push({ tipus: tipusDe(s), id: s.ID, dia: s.Dia, ini: minuts(s.Inici), fi: minuts(s.Final),
        codi: String(s.Codi || ''), nom: String(s.Nom || ''), grup: String(s.Docent || ''), espais: String(s.Espai || ''),
        durada: Math.round((minuts(s.Final) - minuts(s.Inici)) / 30) / 2 || 0 });
    });
    return llista;
  }

  function pintaGrup(arrel, ctx, g) {
    if (!g) { arrel.appendChild(el('p', { class: 'avis avis-info', text: 'No hi ha cap grup amb blocs.' })); return; }
    var gr = ctx.grups[g] || {};
    var totes = sessionsGrup(ctx, g);
    var senseHora = totes.filter(function (s) { return DIES.indexOf(s.dia) < 0 || s.ini == null || s.fi == null || s.fi <= s.ini; });
    var amb = totes.filter(function (s) { return senseHora.indexOf(s) < 0; });
    assignaColors(amb);
    var caixes = parteixPerPatis(fusiona(amb));
    var full = el('div', { class: 'horari-full' });
    arrel.appendChild(full);

    var h = { classe: 0, tutoria: 0, lector: 0, altres: 0 };
    caixes.forEach(function (s) {
      if (s.tipus === 'Classe') h.classe += s.durada;
      else if (s.tipus === 'Tutoria') h.tutoria += s.durada;
      else if (s.tipus === 'Pla lector') h.lector += s.durada;
      else h.altres += s.durada;
    });
    var tutors = [];
    amb.forEach(function (s) { if (s.tipus === 'Tutoria' && s.grup) s.grup.split(/\s*[·+/]\s*/).forEach(function (a) { if (a && tutors.indexOf(a) < 0) tutors.push(a); }); });
    var nomsTutors = tutors.map(nomDocent);
    var docents = [];
    amb.forEach(function (s) { if (s.tipus === 'Classe') s.grup.split(/\s*[·+/]\s*/).forEach(function (a) { if (a && a !== '—' && docents.indexOf(a) < 0) docents.push(a); }); });

    full.appendChild(el('div', { class: 'horari-titol' }, [
      el('div', {}, [
        el('div', { class: 'cap-dep-titol' }, [el('span', { class: 'xip', text: g }), el('h2', { text: gr.Nom || g })]),
        el('div', { class: 'horari-dep', text: [gr.Cicle, gr.Torn, nomsTutors.length ? 'Tutoria: ' + nomsTutors.join(', ') : ''].filter(Boolean).join(' · ') })
      ]),
      el('div', { class: 'horari-lectives ok' }, [
        el('div', { class: 'hl-valor' }, [el('strong', { text: hm(h.classe + h.tutoria) })]),
        el('div', { class: 'hl-text', text: 'Hores de classe setmanals' }),
        el('div', { class: 'hl-detall', text: 'Matèries ' + hm(h.classe) + (h.tutoria ? ' + tutoria ' + hm(h.tutoria) : '') })
      ]),
      el('div', { class: 'horari-resum' }, [
        h.lector ? resum(hm(h.lector), 'pla lector', TIPUS['Pla lector']) : null,
        resum(String(docents.length), docents.length === 1 ? 'docent' : 'docents', TIPUS['Càrrec o dedicació'])
      ])
    ]));

    if (!amb.length) full.appendChild(el('p', { class: 'avis avis-info', text: 'Aquest grup encara no té cap sessió amb dia i hora.' }));
    else full.appendChild(graella(caixes));
    if (senseHora.length) {
      full.appendChild(el('p', { class: 'avis avis-info horari-avis', text: senseHora.length + ' sessió/ns sense dia o hora no surten a la graella: '
        + senseHora.map(function (s) { return s.codi; }).join(', ') + '.' }));
    }
    full.appendChild(llegenda(amb));
  }

  /* ================= Horari d'una aula (consulta) ================= */
  function teEspai(x, a) { return String(x || '').split(/[;,]/).map(function (y) { return y.trim(); }).indexOf(a) >= 0; }
  function sessionsAula(ctx, a) {
    var llista = [];
    ctx.blocs.forEach(function (b) {
      var desd = b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral', g = ctx.grups[b.Grup];
      var parts = desd
        ? [[b['Docent 1'], b['Mòdul'], b['Espais 1']], [b['Docent 2'], b['Mòdul 2'] || b['Mòdul'], b['Espais 2']]]
        : [[[b['Docent 1'], b['Docent 2']].filter(Boolean).join(' / '), b['Mòdul'], b['Espais 1']]];
      parts.forEach(function (p) {
        if (!teEspai(p[2], a)) return;
        var m = g ? ctx.moduls[g.Cicle + '-' + p[1]] : null;
        llista.push({ tipus: 'Classe', id: b.ID, dia: b.Dia, ini: minuts(b.Inici), fi: minuts(b.Final),
          codi: String(p[1] || ''), nom: m ? m.Nom : '', grup: String(b.Grup || '') + (p[0] ? ' · ' + p[0] : ''), espais: a,
          modalitat: desd ? 'Sol' : (b.Modalitat || 'Sol'), durada: num(b.Durada), compartida: b['Franja compartida'] === true, aulaGrup: String(b.Grup || '') });
      });
    });
    files('Altres sessions').forEach(function (s) {
      if (!teEspai(s.Espai, a)) return;
      llista.push({ tipus: tipusDe(s), id: s.ID, dia: s.Dia, ini: minuts(s.Inici), fi: minuts(s.Final),
        codi: String(s.Codi || ''), nom: String(s.Nom || ''), grup: [s.Grup, s.Docent].filter(Boolean).join(' · '), espais: a,
        durada: (minuts(s.Final) - minuts(s.Inici)) / 60 });
    });
    return llista;
  }
  function pintaAula(arrel, ctx, a) {
    if (!a) { arrel.appendChild(el('p', { class: 'avis avis-info', text: 'No hi ha cap aula per mostrar.' })); return; }
    var esp = files('Espais').filter(function (e) { return String(e.ID) === String(a); })[0] || {};
    var totes = sessionsAula(ctx, a);
    var amb = totes.filter(function (s) { return DIES.indexOf(s.dia) >= 0 && s.ini != null && s.fi != null && s.fi > s.ini; });
    assignaColors(amb);
    var caixes = parteixPerPatis(fusiona(amb));
    var full = el('div', { class: 'horari-full' });
    arrel.appendChild(full);
    // Hores ocupada: el temps que hi ha alguna cosa (si hi coincideixen dos grups, compta una sola vegada)
    var hores = 0, grups = [];
    DIES.forEach(function (dia) {
      var tr = amb.filter(function (s) { return s.dia === dia; }).map(function (s) { return [s.ini, s.fi]; }).sort(function (x, y) { return x[0] - y[0]; });
      var c = null;
      tr.forEach(function (t) {
        if (c && t[0] <= c[1]) c[1] = Math.max(c[1], t[1]);
        else { if (c) hores += (c[1] - c[0]) / 60; c = t.slice(); }
      });
      if (c) hores += (c[1] - c[0]) / 60;
    });
    amb.forEach(function (s) { if (s.aulaGrup && grups.indexOf(s.aulaGrup) < 0) grups.push(s.aulaGrup); });
    full.appendChild(el('div', { class: 'horari-titol' }, [
      el('div', {}, [
        el('div', { class: 'cap-dep-titol' }, [el('span', { class: 'xip', text: a }), el('h2', { text: esp.Nom || ('Aula ' + a) })]),
        el('div', { class: 'horari-dep', text: [esp["Tipus d'espai"], esp.Capacitat ? esp.Capacitat + ' places' : ''].filter(Boolean).join(' · ') })
      ]),
      el('div', { class: 'horari-lectives ok' }, [
        el('div', { class: 'hl-valor' }, [el('strong', { text: hm(hores) })]),
        el('div', { class: 'hl-text', text: 'Hores ocupada a la setmana' }),
        el('div', { class: 'hl-detall', text: grups.length + (grups.length === 1 ? ' grup' : ' grups') + (grups.length ? ': ' + grups.slice(0, 8).join(', ') + (grups.length > 8 ? '…' : '') : '') })
      ])
    ]));
    if (!amb.length) full.appendChild(el('p', { class: 'avis avis-info', text: 'Aquesta aula encara no té cap sessió amb dia i hora.' }));
    else full.appendChild(graella(caixes));
    full.appendChild(llegenda(amb));
  }

  /* ================= Guàrdies i dedicacions (horari en blanc amb caselles) ================= */
  var TIPUS_GD = [['Guàrdia', 'Guàrdies'], ['Dedicació lectiva', 'Dedicacions lectives'], ['Càrrec o dedicació', 'Dedicacions no lectives']];
  function esGD(t) { return t === 'Guàrdia' || t === 'Dedicació lectiva' || t === 'Càrrec o dedicació'; }
  function pintaGuardies(arrel, ctx) {
    vista.gd = vista.gd || { marcats: {}, cerca: '' };
    var st = vista.gd;
    // Tipus de guàrdia i de dedicació (per codi), amb totes les seves sessions (les reunions no)
    var perCodi = {};
    files('Altres sessions').forEach(function (x) {
      var t = tipusDe(x);
      if (!esGD(t)) return;
      var codi = String(x.Codi || ''); if (!codi) return;
      var o = perCodi[codi] || (perCodi[codi] = { codi: codi, tipus: t, nom: netejaNom(String(x.Nom || ''), codi), sessions: [], docents: {}, hores: 0 });
      o.sessions.push(x);
      if (x.Docent) o.docents[String(x.Docent)] = true;
      o.hores += window.Assignacio.horesSessio(x, String(x.Docent || ''));
    });
    var codis = Object.keys(perCodi).sort(function (x, y) { return x.localeCompare(y, 'ca'); });
    var colors = {}, marcats = codis.filter(function (c) { return st.marcats[c]; });
    marcats.forEach(function (c, i) { var p = PALETA[i % PALETA.length]; colors[c] = { fons: p[0], vora: p[1], text: p[2] }; });

    var cont = el('div', { class: 'gd-disposicio' });
    arrel.appendChild(cont);

    // ---- Panell: llistat de guàrdies i dedicacions amb caselles
    var panell = el('aside', { class: 'gd-panell no-imprimir' });
    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca guàrdia o dedicació…', value: st.cerca });
    var temps = null;
    cerca.addEventListener('input', function () {
      clearTimeout(temps);
      temps = setTimeout(function () {
        st.cerca = cerca.value; pinta();
        var c2 = document.querySelector('.gd-panell input[type=search]');
        if (c2) { c2.focus(); c2.setSelectionRange(c2.value.length, c2.value.length); }
      }, 250);
    });
    panell.appendChild(cerca);
    var q = st.cerca.trim().toLowerCase();
    var visibles = codis.filter(function (c) { return !q || (c + ' ' + perCodi[c].nom).toLowerCase().indexOf(q) >= 0; });
    var cap = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: 'Desmarca-ho tot' });
    cap.addEventListener('click', function () { st.marcats = {}; pinta(); });
    panell.appendChild(el('div', { class: 'gd-botons' }, [cap]));
    var llista = el('div', { class: 'gd-llista' });
    TIPUS_GD.forEach(function (t) {
      var delTipus = visibles.filter(function (c) { return perCodi[c].tipus === t[0]; });
      if (!delTipus.length) return;
      var totsMarcats = delTipus.every(function (c) { return st.marcats[c]; });
      var tot = el('input', { type: 'checkbox', title: 'Marca-les o desmarca-les totes' }); tot.checked = totsMarcats;
      tot.addEventListener('change', function () { delTipus.forEach(function (c) { if (tot.checked) st.marcats[c] = true; else delete st.marcats[c]; }); pinta(); });
      var mostra = el('span', { class: 'llegenda-mostra' }); mostra.style.background = TIPUS[t[0]].fons; mostra.style.borderColor = TIPUS[t[0]].vora;
      llista.appendChild(el('label', { class: 'gd-grup' }, [tot, mostra, el('strong', { text: ' ' + t[1] }), el('span', { class: 'gd-hores', text: delTipus.length + ' tipus' })]));
      delTipus.forEach(function (c) {
        var o = perCodi[c], n = Object.keys(o.docents).length;
        var chk = el('input', { type: 'checkbox' }); chk.checked = !!st.marcats[c];
        chk.addEventListener('change', function () { if (chk.checked) st.marcats[c] = true; else delete st.marcats[c]; pinta(); });
        var sw = el('span', { class: 'gd-mostra' });
        if (colors[c]) { sw.style.background = colors[c].fons; sw.style.borderColor = colors[c].vora; }
        llista.appendChild(el('label', { class: 'gd-persona' + (st.marcats[c] ? ' marcat' : ''), title: o.nom }, [chk, sw,
          el('span', { class: 'gd-nom' }, [el('strong', { text: c }), el('span', { class: 'gd-sub', text: o.nom })]),
          el('span', { class: 'gd-hores', title: 'Sessions setmanals · persones', text: o.sessions.length + ' s · ' + n + ' p' })]));
      });
    });
    if (!visibles.length) llista.appendChild(el('p', { class: 'buit', text: 'Cap guàrdia ni dedicació coincideix amb la cerca.' }));
    panell.appendChild(llista);
    cont.appendChild(panell);

    // ---- Graella: un requadre per codi i franja, amb les persones que la fan
    var full = el('div', { class: 'horari-full' });
    cont.appendChild(full);
    var perFranja = {};
    marcats.forEach(function (c) {
      perCodi[c].sessions.forEach(function (x) {
        var ini = minuts(x.Inici), fi = minuts(x.Final);
        if (DIES.indexOf(x.Dia) < 0 || ini == null || fi == null || fi <= ini) return;
        var k = x.Dia + '|' + ini + '|' + fi + '|' + c;
        var o = perFranja[k] || (perFranja[k] = { tipus: perCodi[c].tipus, dia: x.Dia, ini: ini, fi: fi, codi: c, nom: perCodi[c].nom,
          color: colors[c], xips: [], durada: 0, espais: '', grup: '' });
        var a = String(x.Docent || '');
        if (a && !o.xips.some(function (y) { return y.acr === a; }))
          o.xips.push({ acr: a, color: { fons: '#fff', vora: colors[c].vora, text: colors[c].text }, titol: nomDocent(a) + (x.Espai ? ' · ' + x.Espai : '') });
      });
    });
    var caixes = Object.keys(perFranja).map(function (k) { return perFranja[k]; });
    var nG = 0, nD = 0;
    caixes.forEach(function (c) { if (c.tipus === 'Guàrdia') nG += c.xips.length; else nD += c.xips.length; });
    full.appendChild(el('div', { class: 'horari-titol' }, [
      el('div', {}, [el('h2', { text: 'Guàrdies i dedicacions' }),
        el('div', { class: 'horari-dep', text: marcats.length ? 'Marcades: ' + marcats.join(', ') : 'Cap guàrdia ni dedicació marcada' })]),
      el('div', { class: 'horari-resum' }, [
        resum(String(nG), 'persones-sessió de guàrdia', TIPUS['Guàrdia']),
        resum(String(nD), 'persones-sessió de dedicació', TIPUS['Càrrec o dedicació'])
      ])
    ]));
    if (!caixes.length) {
      full.appendChild(graellaBuida());
      full.appendChild(el('p', { class: 'avis avis-info horari-avis no-imprimir', text: 'Marca a l\'esquerra les guàrdies o dedicacions que vulguis veure: sortiran a l\'horari amb les persones que les fan.' }));
      return;
    }
    full.appendChild(graella(caixes));
    // Llegenda dels codis marcats
    var sec = el('section', { class: 'horari-llegenda' }, [el('h3', { text: 'Llegenda' })]);
    var lg = el('div', { class: 'llegenda-graella' });
    marcats.forEach(function (c) {
      var o = perCodi[c], m = el('span', { class: 'llegenda-mostra' });
      m.style.background = colors[c].fons; m.style.borderColor = colors[c].vora;
      lg.appendChild(el('div', { class: 'llegenda-item' }, [m, el('span', { class: 'llegenda-codi', text: c }), el('span', { class: 'llegenda-nom', text: o.nom }),
        el('span', { class: 'llegenda-h', text: o.sessions.length + ' sessions' })]));
    });
    sec.appendChild(lg);
    full.appendChild(sec);
  }
  /* ================= Qui hi ha? (clicar una franja de l'horari en blanc) ================= */
  function pintaQui(arrel, ctx) {
    vista.qui = vista.qui || { sel: null, tipus: { 'Guàrdia': true, 'Dedicació lectiva': true, 'Càrrec o dedicació': true } };
    var st = vista.qui;
    // Sessions de guàrdia i dedicació de tothom
    var sess = [];
    files('Altres sessions').forEach(function (x) {
      var t = tipusDe(x);
      if (!esGD(t)) return;
      var ini = minuts(x.Inici), fi = minuts(x.Final);
      if (DIES.indexOf(x.Dia) < 0 || ini == null || fi == null || fi <= ini || !x.Docent) return;
      sess.push({ tipus: t, dia: x.Dia, ini: ini, fi: fi, codi: String(x.Codi || ''), nom: netejaNom(String(x.Nom || ''), String(x.Codi || '')),
        acr: String(x.Docent), espai: String(x.Espai || '') });
    });
    function dins(dia, ini, fi) {
      return sess.filter(function (x) { return x.dia === dia && st.tipus[x.tipus] && x.ini < fi && x.fi > ini; });
    }
    // Franges (sense duplicats). Matí: FP a l'esquerra, ESO i Batxillerat a la dreta. Tarda: tot l'ample.
    var vistes = {}, franges = [];
    files('Franges horàries').forEach(function (f) {
      var i = minuts(f.Inici), fi = minuts(f.Final);
      if (i == null || fi == null || fi <= i) return;
      var k = i + '-' + fi; if (vistes[k]) return; vistes[k] = true;
      var d = fi - i, xa = null;
      if (i >= 15 * 60) xa = d >= 50 ? 'tarda' : null;
      else if (d >= 50) xa = i % 30 === 0 && fi % 30 === 0 ? 'fp' : 'eso';
      else if (d === 30 && (i === 12 * 60 || i === 12 * 60 + 20)) xa = 'eso';      // pla lector
      if (xa) franges.push({ ini: i, fi: fi, xarxa: xa });                         // els patis no es mostren
    });
    if (!franges.length) {
      for (var h = 8; h < 21; h++) franges.push({ ini: h * 60, fi: h * 60 + 60, xarxa: h >= 15 ? 'tarda' : 'fp' });
    }
    var min = Math.floor(Math.min.apply(null, franges.map(function (f) { return f.ini; })) / 60) * 60;
    var max = Math.ceil(Math.max.apply(null, franges.map(function (f) { return f.fi; })) / 60) * 60;
    var PX = 1.6, alt = (max - min) * PX;

    var cont = el('div', { class: 'qui-disposicio' });
    arrel.appendChild(cont);
    var full = el('div', { class: 'horari-full' });
    cont.appendChild(full);
    var tip = el('div', { class: 'gd-tipus' });
    TIPUS_GD.forEach(function (t) {
      var c = el('input', { type: 'checkbox' }); c.checked = !!st.tipus[t[0]];
      c.addEventListener('change', function () { st.tipus[t[0]] = c.checked; pinta(); });
      var m = el('span', { class: 'llegenda-mostra' }); m.style.background = TIPUS[t[0]].fons; m.style.borderColor = TIPUS[t[0]].vora;
      tip.appendChild(el('label', { class: 'interruptor' }, [c, m, ' ' + t[1]]));
    });
    full.appendChild(el('div', { class: 'horari-titol' }, [
      el('div', {}, [el('h2', { text: 'Horari en blanc' }), el('div', { class: 'horari-dep', text: 'Al matí, a l\'esquerra les franges d\'FP i a la dreta les d\'ESO i Batxillerat. Cada casella indica quantes persones hi ha.' })]),
      tip
    ]));

    var g = el('div', { class: 'horari-graella qui-graella' });
    var eix = el('div', { class: 'horari-eix' }, [el('div', { class: 'horari-cap' })]);
    var cosEix = el('div', { class: 'horari-cos' }); cosEix.style.height = alt + 'px';
    for (var t = min; t <= max; t += 60) { var e = el('span', { class: 'horari-hora', text: hora(t) }); e.style.top = (t - min) * PX + 'px'; cosEix.appendChild(e); }
    eix.appendChild(cosEix); g.appendChild(eix);
    DIES.forEach(function (dia) {
      var col = el('div', { class: 'horari-dia' }, [el('div', { class: 'horari-cap', text: dia })]);
      var cos = el('div', { class: 'horari-cos' }); cos.style.height = alt + 'px';
      ['fp', 'eso', 'tarda'].forEach(function (xa) {
        var v = franges.filter(function (f) { return f.xarxa === xa; }).map(function (f) { return Object.assign({}, f); });
        carrils(v);
        v.forEach(function (f) {
          var n = dins(dia, f.ini, f.fi), pg = {}, pd = {};
          n.forEach(function (x) { (x.tipus === 'Guàrdia' ? pg : pd)[x.acr] = 1; });
          var nG = Object.keys(pg).length, nD = Object.keys(pd).length;
          var base = xa === 'fp' ? 0 : xa === 'eso' ? 50 : 0, ample = xa === 'tarda' ? 100 : 50;
          var w = ample / (f.carrils || 1);
          var sel = st.sel && st.sel.dia === dia && st.sel.ini === f.ini && st.sel.fi === f.fi;
          var c = el('button', { type: 'button', class: 'qui-cel qui-' + xa + (sel ? ' seleccionada' : '') + (n.length ? '' : ' buida'),
            title: dia + ' ' + hora(f.ini) + '–' + hora(f.fi) + (xa === 'eso' ? ' (ESO i Batxillerat)' : xa === 'fp' ? ' (FP)' : '') + ': ' + nG + ' de guàrdia, ' + nD + ' de dedicació' });
          c.style.top = (f.ini - min) * PX + 1 + 'px'; c.style.height = Math.max((f.fi - f.ini) * PX - 2, 12) + 'px';
          c.style.left = 'calc(' + (base + w * (f.carril || 0)) + '% + 2px)'; c.style.width = 'calc(' + w + '% - 4px)';
          c.appendChild(el('span', { class: 'qui-hora', text: hora(f.ini) }));
          var comptes = el('span', { class: 'qui-comptes' });
          if (st.tipus['Guàrdia'] && nG) comptes.appendChild(el('span', { class: 'qui-n g', text: '🛡' + nG }));
          if (nD) comptes.appendChild(el('span', { class: 'qui-n d', text: '★' + nD }));
          c.appendChild(comptes);
          c.addEventListener('click', function () { st.sel = { dia: dia, ini: f.ini, fi: f.fi, xarxa: xa }; pinta(); });
          cos.appendChild(c);
        });
      });
      col.appendChild(cos); g.appendChild(col);
    });
    full.appendChild(el('div', { class: 'horari-marc' }, [g]));

    // ---- Resultat
    var res = el('aside', { class: 'qui-resultat' });
    cont.appendChild(res);
    if (!st.sel) {
      res.appendChild(el('p', { class: 'avis avis-info', text: '👈 Clica una casella de l\'horari per veure qui té guàrdia o dedicació en aquella franja.' }));
      return;
    }
    var n = dins(st.sel.dia, st.sel.ini, st.sel.fi);
    res.appendChild(el('h2', { text: st.sel.dia + ' · ' + hora(st.sel.ini) + '–' + hora(st.sel.fi) }));
    res.appendChild(el('p', { class: 'suau', text: (st.sel.xarxa === 'eso' ? 'Franja d\'ESO i Batxillerat · ' : st.sel.xarxa === 'fp' ? 'Franja d\'FP · ' : 'Tarda · ')
      + (function () { var o = {}; n.forEach(function (x) { o[x.acr] = 1; }); var k = Object.keys(o).length; return k + (k === 1 ? ' persona' : ' persones'); })() }));
    if (!n.length) { res.appendChild(el('p', { class: 'buit', text: 'Ningú no té guàrdia ni dedicació en aquesta franja.' })); return; }
    TIPUS_GD.forEach(function (t) {
      var delTipus = n.filter(function (x) { return x.tipus === t[0]; });
      if (!delTipus.length) return;
      var perCodi = {};
      var persones = {};
      delTipus.forEach(function (x) { (perCodi[x.codi] = perCodi[x.codi] || []).push(x); persones[x.acr] = true; });
      res.appendChild(el('h3', { class: 'qui-tipus', text: (TIPUS[t[0]].icona || '') + ' ' + t[1] + ' (' + Object.keys(persones).length + ')' }));
      Object.keys(perCodi).sort().forEach(function (codi) {
        var v = [];
        perCodi[codi].sort(function (a, b) { return nomDocent(a.acr).localeCompare(nomDocent(b.acr), 'ca') || a.ini - b.ini; }).forEach(function (x) {
          var p = v[v.length - 1];
          if (p && p.acr === x.acr && x.ini <= p.fi) { p.fi = Math.max(p.fi, x.fi); return; }      // sessions seguides de la mateixa persona
          v.push(Object.assign({}, x));
        });
        var caixa = el('div', { class: 'qui-codi' });
        caixa.style.borderLeftColor = TIPUS[t[0]].vora; caixa.style.background = TIPUS[t[0]].fons;
        caixa.appendChild(el('div', { class: 'qui-codi-cap' }, [el('strong', { text: codi }), ' ', el('span', { class: 'suau', text: v[0].nom })]));
        var ul = el('ul', { class: 'qui-persones' });
        v.forEach(function (x) {
          var parcial = x.ini > st.sel.ini || x.fi < st.sel.fi;
          ul.appendChild(el('li', {}, [el('strong', { text: x.acr }), ' ' + nomDocent(x.acr),
            x.espai ? el('span', { class: 'suau', text: ' · 🚪 ' + x.espai }) : null,
            parcial ? el('span', { class: 'suau', text: ' · ' + hora(x.ini) + '–' + hora(x.fi) }) : null]));
        });
        caixa.appendChild(ul);
        res.appendChild(caixa);
      });
    });
  }

  /** Horari en blanc (8:00–21:00) quan encara no hi ha res marcat. */
  function graellaBuida() {
    return graella([{ dia: 'Dilluns', ini: 8 * 60, fi: 8 * 60 + 1, tipus: 'buit', buit: true }, { dia: 'Dilluns', ini: 21 * 60 - 1, fi: 21 * 60, tipus: 'buit', buit: true }]);
  }

  function pintaDocent(arrel, ctx) {
    if (!vista.acr) { arrel.appendChild(el('p', { class: 'avis avis-info', text: 'No hi ha cap docent per mostrar.' })); return; }
    var d = ctx.docents[vista.acr];
    var totes = sessions(ctx, vista.acr);
    var senseHora = totes.filter(function (s) { return DIES.indexOf(s.dia) < 0 || s.ini == null || s.fi == null || s.fi <= s.ini; });
    var amb = totes.filter(function (s) { return senseHora.indexOf(s) < 0; });
    assignaColors(amb);
    var caixes = parteixPerPatis(fusiona(amb));

    var full = el('div', { class: 'horari-full' });
    arrel.appendChild(full);

    // Horari d'un company (professorat): només la graella, sense el recompte d'hores
    var propis = (A.estat.perfil && A.estat.perfil.acronims) || [];
    if (modeProfessor() && propis.indexOf(vista.acr) < 0) {
      full.appendChild(el('div', { class: 'horari-titol' }, [el('div', {}, [
        el('div', { class: 'cap-dep-titol' }, [el('span', { class: 'xip', text: vista.acr }), el('h2', { text: sucre() ? '' : d.nom })]),
        el('div', { class: 'horari-dep', text: d.dep || '' })])]));
      if (!amb.length) full.appendChild(el('p', { class: 'avis avis-info', text: 'Aquest docent encara no té cap sessió amb dia i hora.' }));
      else full.appendChild(graella(caixes));
      full.appendChild(llegenda(amb));
      return;
    }

    // Títol (també surt a la impressió)
    // Hores lectives i de dedicació, tal com surten al quadre resum (a partir de l'horari)
    var q = quadreResum(caixes, ctx, d.acr);
    var lectives = q.totL, dedicacio = q.totA;
    var estatLect = lectives > d.lect + 0.01 ? 'passa' : lectives < d.lect - 0.01 ? 'falta' : 'ok';
    var total = lectives + dedicacio;
    var estatTotal = total > d.fix + 0.01 ? 'passa' : total < d.fix - 0.01 ? 'falta' : 'ok';
    var hores = q.perTipus;
    full.appendChild(el('div', { class: 'horari-titol' }, [
      el('div', {}, [
        el('div', { class: 'cap-dep-titol' }, [el('span', { class: 'xip', text: vista.acr }), el('h2', { text: sucre() ? '' : d.nom })]),
        el('div', { class: 'horari-dep', text: [d.dep, d.jornada ? 'jornada ' + fmt(d.jornada) : ''].filter(Boolean).join(' · ') })
      ]),
      el('div', { class: 'horari-lectives ' + estatLect }, [
        el('div', { class: 'hl-valor' }, [el('strong', { text: hm(lectives) }), el('span', { text: ' / ' + hm(d.lect) })]),
        el('div', { class: 'hl-text', text: 'Hores lectives' }),
        el('div', { class: 'hl-detall', text: ['Classes ' + hm(hores.classe), hores.tutoria ? 'tutoria ' + hm(hores.tutoria) : '',
          hores.plaLector ? 'pla lector ' + hm(hores.plaLector) : '', hores.dedLect ? 'dedicacions ' + hm(hores.dedLect) : ''].filter(Boolean).join(' + ') })
      ]),
      el('div', { class: 'horari-suma' }, [el('span', { text: '+' })]),
      el('div', { class: 'horari-lectives dedicacio' }, [
        el('div', { class: 'hl-valor' }, [el('strong', { text: hm(dedicacio) })]),
        el('div', { class: 'hl-text', text: 'Hores de dedicació' }),
        el('div', { class: 'hl-detall', text: ['Guàrdies ' + hm(hores.guardia), 'reunions ' + hm(hores.reunio),
          hores.carrec ? 'dedicacions ' + hm(hores.carrec) : '', hores.altres ? 'altres ' + hm(hores.altres) : ''].filter(Boolean).join(' + ') })
      ]),
      el('div', { class: 'horari-suma' }, [el('span', { text: '=' })]),
      el('div', { class: 'horari-lectives ' + estatTotal, title: 'Horari fix: lectives + dedicació. Jornada completa = 24 h (equip directiu 30 h; 22 h amb reducció 55+, 18 h a 0,75, 12 h a mitja jornada).' }, [
        el('div', { class: 'hl-valor' }, [el('strong', { text: hm(total) }), el('span', { text: ' / ' + hm(d.fix) })]),
        el('div', { class: 'hl-text', text: 'Total horari fix' }),
        el('div', { class: 'hl-detall', text: estatTotal === 'ok' ? 'Quadra' : estatTotal === 'falta' ? 'Falten ' + hm(d.fix - total) : 'Sobren ' + hm(total - d.fix) })
      ]),
      el('div', { class: 'horari-resum' }, [
        resum(hm(hores.guardia), 'guàrdia', TIPUS['Guàrdia']),
        resum(hm(hores.reunio), 'reunions', TIPUS['Reunió']),
        hores.dedLect ? resum(hm(hores.dedLect), 'dedicacions lectives', TIPUS['Dedicació lectiva']) : null,
        hores.carrec ? resum(hm(hores.carrec), 'dedicacions no lectives', TIPUS['Càrrec o dedicació']) : null,
        hores.plaLector ? resum(hm(hores.plaLector), 'pla lector', TIPUS['Pla lector']) : null,
        hores.altres ? resum(hm(hores.altres), 'altres', TIPUS['Altres']) : null
      ])
    ]));

    if (!amb.length) {
      full.appendChild(el('p', { class: 'avis avis-info', text: 'Aquest docent encara no té cap sessió amb dia i hora.' }));
    } else {
      full.appendChild(graella(caixes));
    }

    if (senseHora.length) {
      full.appendChild(el('p', { class: 'avis avis-info horari-avis', text: senseHora.length + ' sessió/ns sense dia o hora no surten a la graella: '
        + senseHora.map(function (s) { return (s.grup ? s.grup + ' ' : '') + s.codi; }).join(', ') + '.' }));
    }

    full.appendChild(llegenda(amb));
    if (veuQuadres()) arrel.appendChild(pintaQuadre(q, d, ctx));
  }

  /* ================= Quadre resum d'hores (full oficial) ================= */
  // [clau, etiqueta, codi, núm. lectives, núm. altres hores FIX (null = casella grisa)]
  var QUADRE_ESQ = [
    ['ESO', 'ESO', 'ESO', 1, null], ['BAT', 'BATXILLERAT', 'BAT', 2, null], ['CFGB', 'C. FORM. G. BÀSIC', 'CFGB', 3, null],
    ['CFGM', 'C. FORM. G. MITJÀ', 'CFGM', 4, null], ['CFGS', 'C. FORM. G. SUPERIOR', 'CFGS', 5, null],
    ['T-ESO', 'TUTORIA ESO', 'T-ESO', 6, 7], ['T-BAT', 'TUTORIA Batxillerat', 'T-BAT', 8, 9], ['T-FP', 'TUTORIA FP', 'T-FP', 10, 11],
    ['FCT', 'FCT - FP', 'FCT', 12, 13], ['PSI', 'Suport tècnic profes. (PSI)', 'PSI', 14, 15], ['SIEI', 'Suport inten. Ed inclusiva', 'SIEI', 16, 17]
  ];
  var QUADRE_DRE = [
    ['IFE', 'Itin. form. profes. IFE', 'IFE', '', ''], ['PFI', 'Prog. de formació i inserció', 'PFI', 18, 19],
    ['CAM', 'Curs accés CFGM', 'CAM', 20, null], ['CPIGS', 'Curs preparació inc. CFGS', 'CPIGS', 21, null], ['PPAS', 'Preparació proves accés', 'PPAS', 22, null],
    ['IOC', 'IOC – suport', 'IOC', 23, null], ['CEFP', 'Curs d\'especialització', 'CEFP', 24, null],
    ['CD', 'Càrrec directiu', 'CD', 25, 26], ['CC', 'Càrrec coordinació', 'CC', 27, 28],
    ['RD', 'Reunions (depart., coord.)', 'RD/RC', null, 29], ['G', 'Guàrdies', 'G', null, 30], ['ALT', 'Altres', '', '', 31]
  ];
  function ensenyamentDe(grup, ctx) {
    var g = ctx.grups[String(grup || '').split(/\s*[·,]\s*/)[0]];
    if (!g) return '';
    var c = files('Cicles').filter(function (x) { return String(x.ID) === String(g.Cicle); })[0];
    return c ? String(c.Ensenyament || '') : '';
  }
  function esNoLectiu(nom) { return /no\s+lectiv|\+\s*18\s*h/i.test(nom); }
  /** Fila del quadre i columna (L = lectiva, A = altres hores d'horari fix) d'una sessió de l'horari. */
  /**
   * Fila del quadre per a una dedicació: Càrrec directiu (CD), Càrrec coordinació (CC) o Altres (ALT).
   * CC només per a: caps de departament i de seminari, coordinació de mobilitat, PRL, cicles mitjans, cicles superiors,
   * batxillerat, DUAL i la coordinació digital de la persona indicada a Configuració (coordinacio_digital_carrec).
   * El nom es pren de la plaça de Càrrecs del docent amb aquest acrònim d'horari (un mateix codi pot ser de càrrecs diferents).
   */
  function filaCarrec(codi, nom, acr, ctx) {
    var d = acr && ctx.docents[acr], noms = [nom];
    if (d && d.carrecs) d.carrecs.forEach(function (c) {
      // el mateix càrrec pot tenir el codi lectiu (D-…L) i el no lectiu (D-…, +18h): es consideren el mateix
      var base = function (x) { return String(x || '').replace(/L$/, ''); };
      if (base(c['Acrònim horari']) === base(codi)) noms.push(String(c['Nom a la llegenda'] || ''), String(c['Càrrec'] || ''));
    });
    return window.Assignacio.tipusCarrec(codi, noms.join(' | '), acr, ctx.cfg);
  }
  /** Hores puntuals al centre (de 25 a 30 h): no formen part de l'horari fix (p. ex. D-GI-Reptes, "entre les 24h i 30h al centre"). */
  function esHoresCentre(s) {
    return /24\s*h\s*i\s*(les\s*)?30\s*h|25\s*h\s*(i|a)\s*(les\s*)?30\s*h|^D-GI-Reptes$/i.test(String(s.nom || '') + '|' + String(s.codi || '')) ||
      /^D-GI-Reptes$/i.test(String(s.codi || ''));
  }
  /**
   * Fila i columna del quadre. Primer mira la pestanya «Dedicacions» (on es pot dir, codi per codi, on es compta);
   * si hi posa «Automàtic» o el codi no hi és, ho decideixen les regles (filaQuadreAuto).
   */
  var COL_QUADRE = { 'Lectiva': 'L', 'Horari fix': 'A', 'Hores al centre': 'C' };
  var PER_ENS = { ESO: 'ESO', BAT: 'BAT', CFGB: 'CFGB', CFGM: 'CFGM', CFGS: 'CFGS', CE: 'CEFP', PFI: 'PFI', IFE: 'IFE' };
  var catDed = null, catFont = null;
  function cataleg() {
    var t = A.estat.pestanyes.Dedicacions;
    if (t !== catFont) {
      catFont = t; catDed = {};
      ((t && t.files) || []).forEach(function (d) { if (d.ID && d.Actiu !== false) catDed[String(d.ID).trim().toUpperCase()] = d; });
    }
    return catDed;
  }
  function filaQuadre(s, ctx, acr) {
    var auto = filaQuadreAuto(s, ctx, acr);
    if (s.tipus === 'Classe') return auto;
    var d = cataleg()[String(s.codi || '').trim().toUpperCase()];
    if (!d) return auto;
    var fila = String(d['Fila del quadre'] || 'Automàtic'), col = COL_QUADRE[String(d['Columna del quadre'] || '')];
    var f = auto.f;
    if (/^Fora del quadre/.test(fila)) return { f: 'CENTRE', col: 'C' };
    if (fila === 'Segons el grup') f = PER_ENS[ensenyamentDe(s.grup, ctx)] || 'ALT';
    else if (fila === 'Altres') f = 'ALT';
    else if (fila !== 'Automàtic') f = fila.split(' · ')[0].replace('RD/RC', 'RD');
    if (col === 'C') return { f: 'CENTRE', col: 'C' };
    return { f: f, col: col || (f === 'RD' || f === 'G' ? 'A' : auto.col) };
  }
  function filaQuadreAuto(s, ctx, acr) {
    var c = String(s.codi || ''), n = String(s.nom || ''), t = s.tipus, ens = ensenyamentDe(s.grup, ctx);
    if (esHoresCentre(s)) return { f: 'CENTRE', col: 'C' };
    var perEns = { ESO: 'ESO', BAT: 'BAT', CFGB: 'CFGB', CFGM: 'CFGM', CFGS: 'CFGS', CE: 'CEFP', PFI: 'PFI', IFE: 'IFE' };
    if (t === 'Classe' || t === 'Pla lector' || (t === 'Altres' && s.grup)) return { f: perEns[ens] || 'ALT', col: 'L' };
    if (/^(TUT-)?AA$/i.test(c)) return { f: 'ESO', col: 'L' };
    // Tutories individuals (TUTI-…) i tutories de PFI amb -TUT-PFI- al codi: tutoria FP, lectiva
    if (/^TUTI-/i.test(c) || /-TUT-PFI/i.test(c)) return { f: 'T-FP', col: 'L' };                              // Aula d'acollida: lectiva com una matèria
    if (t === 'Reunió' || /^X-|^FEM-?BIA$/i.test(c) || /^Reuni/i.test(n)) return { f: 'RD', col: 'A' };
    if (t === 'Guàrdia') return /lectiv/i.test(n) && !esNoLectiu(n) ? { f: 'CD', col: 'L' } : { f: 'G', col: 'A' };
    if (t === 'Tutoria') {
      var f = /PFI/i.test(c + n) || ens === 'PFI' ? 'PFI' : /IFE/i.test(c + n) || ens === 'IFE' ? 'IFE'
        : ens === 'ESO' || /^TUT(-AA)?$/i.test(c) ? 'T-ESO' : ens === 'BAT' || /^TUTB/i.test(c) ? 'T-BAT' : 'T-FP';
      return { f: f, col: 'L' };
    }
    // Escola-Empresa i caps de taller → Càrrec de coordinació. Lectives: D-ESCEMPL i D-CAPTL; no lectives (+18h): D-CESCEMP i D-ESCEMP
    if (/^D-(ESCEMPL|CAPTL)$/i.test(c)) return { f: 'CC', col: 'L' };
    if (/^D-(CESCEMP|ESCEMP)$/i.test(c)) return { f: 'CC', col: 'A' };
    if (t === 'Dedicació lectiva' || t === 'Càrrec o dedicació') {
      var col = t === 'Dedicació lectiva' ? 'L' : 'A';
      var fd = /^D-TUTESO/i.test(c) ? 'T-ESO' : /^D-TUTBAT/i.test(c) ? 'T-BAT' : /^D-TUTFP/i.test(c) ? 'T-FP'
        : /^D-TUT-?PFI/i.test(c) ? 'PFI' : /^D-TUT-?IFE/i.test(c) ? 'IFE' : /^D-(DUAL|FCT)/i.test(c) ? 'FCT'
        // Escola-Empresa i caps de taller: fila «Càrrec de coordinació» (la lectiva a hores lectives, la +18h a altres hores fixes)
        : /^D-(ESCEMPL?|CESCEMPL?|CAPTL?)$/i.test(c) || /escola\s*(i\s*)?empresa|caps? de taller/i.test(n) ? 'CC'
        : filaCarrec(c, n, acr, ctx);
      return { f: fd, col: col };
    }
    return { f: 'ALT', col: 'A' };
  }
  function quadreResum(caixes, ctx, acr) {
    var q = { files: {}, totL: 0, totA: 0, altres: {}, reunionsSolapades: [], centre: [], horesCentre: 0, perTipus: { classe: 0, tutoria: 0, plaLector: 0, dedLect: 0, guardia: 0, reunio: 0, carrec: 0, altres: 0 } };
    // Prioritat quan dues sessions del docent coincideixen: lectiva > reunió > dedicació no lectiva.
    // La de menys prioritat no es compta (o només la part que no coincideix).
    function rang(s, r) {
      if (r.f === 'CENTRE') return 0;
      if (r.col === 'L') return 3;
      if (r.f === 'RD') return 2;
      if (s.tipus === 'Càrrec o dedicació') return 1;
      return 0;
    }
    var franges = {};   // dia → [[ini, fi, rang]]
    var info = caixes.map(function (s) {
      var r = filaQuadre(s, ctx, acr), k = rang(s, r);
      if (s.ini != null && s.fi != null && k > 0) (franges[s.dia] = franges[s.dia] || []).push([s.ini, s.fi, k]);
      return r;
    });
    function solapament(s, k) {
      var v = (franges[s.dia] || []).filter(function (x) { return x[2] > k; })
        .map(function (x) { return [Math.max(x[0], s.ini), Math.min(x[1], s.fi)]; })
        .filter(function (x) { return x[1] > x[0]; }).sort(function (a, b) { return a[0] - b[0]; });
      var tot = 0, fi = -1;
      v.forEach(function (x) { var a = Math.max(x[0], fi); if (x[1] > a) tot += x[1] - a; fi = Math.max(fi, x[1]); });
      return tot;
    }
    var DIA_CURT = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
    caixes.forEach(function (s, i) {
      var h = s.durada || 0;
      if (!h) return;
      var r = info[i], k = rang(s, r);
      if (r.f === 'CENTRE') { q.centre.push((s.codi || '') + ' ' + ({ Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' }[s.dia] || s.dia) + ' ' + hora(s.ini) + '–' + hora(s.fi)); q.horesCentre += h; return; }
      if ((k === 1 || k === 2) && s.fi > s.ini) {
        var sol = solapament(s, k);
        if (sol > 0) {
          q.reunionsSolapades.push((s.codi || s.tipus) + ' ' + (DIA_CURT[s.dia] || s.dia) + ' ' + hora(s.ini) + '–' + hora(s.fi));
          h = Math.round(Math.max(0, h * (1 - sol / (s.fi - s.ini))) * 100) / 100;
          if (!h) return;
        }
      }
      var o = q.files[r.f] || (q.files[r.f] = { L: 0, A: 0, codis: {} });
      o[r.col] += h; o.codis[s.codi] = (o.codis[s.codi] || 0) + h;
      if (r.col === 'L') q.totL += h; else q.totA += h;
      if (r.f === 'ALT') q.altres[netejaNom(s.nom, s.codi) !== '—' ? netejaNom(s.nom, s.codi) : s.codi] = true;
      var pt = q.perTipus;
      if (s.tipus === 'Classe' || (s.tipus === 'Altres' && s.grup) || /^(TUT-)?AA$/i.test(s.codi)) pt.classe += h;
      else if (s.tipus === 'Tutoria') pt.tutoria += h;
      else if (s.tipus === 'Pla lector') pt.plaLector += h;
      else if (r.col === 'L') pt.dedLect += h;
      else if (s.tipus === 'Guàrdia') pt.guardia += h;
      else if (r.f === 'RD') pt.reunio += h;
      else if (s.tipus === 'Càrrec o dedicació') pt.carrec += h;
      else pt.altres += h;
    });
    return q;
  }
  /** Quadre resum d'un docent a partir del seu horari. */
  function quadreDe(acr, ctx) {
    var amb = sessions(ctx, acr).filter(function (s) { return DIES.indexOf(s.dia) >= 0 && s.ini != null && s.fi != null && s.fi > s.ini; });
    return quadreResum(parteixPerPatis(fusiona(amb)), ctx, acr);
  }
  /** Imprimeix (o desa en PDF) els quadres resum dels docents indicats, un per pàgina. */
  /** Professorat d'FP: d'un departament d'FP o amb hores a alguna fila d'FP del quadre. */
  var DEPS_FP = ['ADM', 'E/E', 'AUT', 'NAU', 'MAN', 'FAB', 'QUI', 'EDF', 'FOL', 'PFI', 'IFE', 'EMP'];
  var FILES_FP = ['CFGB', 'CFGM', 'CFGS', 'CEFP', 'T-FP', 'FCT', 'PFI', 'IFE', 'CAM', 'CPIGS'];
  function esDocentFP(acr, ctx) {
    var d = ctx.docents[acr];
    if (d && DEPS_FP.indexOf(String(d.dep || '').split(/\s*[·,;]\s*/)[0]) >= 0) return true;
    var q = quadreDe(acr, ctx);
    return FILES_FP.some(function (f) { var o = q.files[f]; return o && (o.L || o.A); });
  }
  function imprimeixQuadres(acrs, ctx, perPagina) {
    if (!veuQuadres()) return;
    ctx = ctx || window.Assignacio.context();
    var cont = document.getElementById('impr-quadres');
    if (cont) cont.remove();
    cont = el('div', { id: 'impr-quadres', class: perPagina === 4 ? 'tres-per-pagina' : '' });
    acrs.forEach(function (a) { var d = ctx.docents[a]; if (d) cont.appendChild(pintaQuadre(quadreDe(a, ctx), d, ctx)); });
    document.body.appendChild(cont);
    document.body.classList.add('imprimint-quadres');
    var titol = document.title;
    document.title = acrs.length === 1 ? 'Quadre resum d\'hores ' + acrs[0] : 'Quadres resum d\'hores del professorat' + (perPagina === 4 ? ' d\'FP' : '');
    function acaba() {
      document.body.classList.remove('imprimint-quadres');
      var c = document.getElementById('impr-quadres'); if (c) c.remove();
      document.title = titol;
      window.removeEventListener('afterprint', acaba);
    }
    window.addEventListener('afterprint', acaba);
    setTimeout(function () { window.print(); }, 50);
  }
  function pintaQuadre(q, d, ctx) {
    var cfg = ctx.cfg || {};
    function cel(v, ref) {
      if (ref === null) return el('td', { class: 'qr-gris', colspan: '2' });
      return [el('td', { class: 'qr-num', text: ref === '' ? '' : '(' + ref + ')' }), el('td', { class: 'qr-val', text: v ? hm(v) : '' })];
    }
    function fila(def) {
      var o = q.files[def[0]] || { L: 0, A: 0 };
      var nom = def[0] === 'ALT' ? el('td', { class: 'qr-nom' }, [el('span', { text: 'Altres: ' }), el('span', { class: 'qr-altres', text: Object.keys(q.altres).join(', ') })])
        : el('td', { class: 'qr-nom', text: def[1] });
      return [nom, el('td', { class: 'qr-codi', text: def[2] })]
        .concat(cel(o.L, def[3])).concat(cel(o.A, def[4]));
    }
    var cos = el('tbody');
    var n = Math.max(QUADRE_ESQ.length, QUADRE_DRE.length);
    for (var i = 0; i < n; i++) {
      var tr = el('tr');
      (QUADRE_ESQ[i] ? fila(QUADRE_ESQ[i]) : [el('td', { colspan: '6', class: 'qr-buida' })]).forEach(function (x) { tr.appendChild(x); });
      tr.appendChild(el('td', { class: 'qr-sep' }));
      (QUADRE_DRE[i] ? fila(QUADRE_DRE[i]) : [el('td', { colspan: '6', class: 'qr-buida' })]).forEach(function (x) { tr.appendChild(x); });
      cos.appendChild(tr);
    }
    var reduccio = d.reduccio55 ? 'Reducció 55+ (' + hm(num(cfg.jornada_1_lectives) - num(cfg.reduccio55_lectives)) + ' lectives menys)'
      : d.jornada && d.jornada < 1 ? 'Jornada de ' + fmt(d.jornada) : '';
    var estat = Math.abs(q.totL + q.totA - d.fix) < 0.01 ? 'ok' : q.totL + q.totA < d.fix ? 'falta' : 'passa';
    cos.appendChild(el('tr', { class: 'qr-peu' }, [
      el('td', { colspan: '4', class: 'qr-nom', text: 'Si disposeu de reducció de jornada, indiqueu quina:' }),
      el('td', { colspan: '2', class: 'qr-val', text: reduccio }),
      el('td', { class: 'qr-sep' }),
      el('td', { colspan: '2', class: 'qr-total-et', text: 'TOTAL' }),
      el('td', { colspan: '2', class: 'qr-val qr-total', text: hm(q.totL) }),
      el('td', { colspan: '2', class: 'qr-val qr-total', text: hm(q.totA) })
    ]));
    var cap = el('thead', {}, [
      el('tr', {}, [el('th', { colspan: '13', class: 'qr-titol', text: 'QUADRE RESUM D\'HORES' })]),
      el('tr', {}, [el('th', { text: '' }), el('th', { text: 'CODI' }), el('th', { colspan: '2', text: 'H. LECTIVES SETMANALS' }), el('th', { colspan: '2', text: 'Altres hores d\'horari FIX' }),
        el('th', { class: 'qr-sep' }),
        el('th', { text: '' }), el('th', { text: 'CODI' }), el('th', { colspan: '2', text: 'H. LECTIVES SETMANALS' }), el('th', { colspan: '2', text: 'Altres hores d\'horari FIX' })])
    ]);
    var curs = cfg.curs_actiu ? 'Curs ' + cfg.curs_actiu : '';
    return el('section', { class: 'quadre-full' }, [
      el('div', { class: 'qr-capcalera' }, [
        el('div', {}, [el('span', { class: 'xip', text: d.acr }), ' ', el('strong', { text: sucre() ? '' : d.nom })]),
        el('div', { class: 'suau', text: [d.dep, curs, d.jornada ? 'jornada ' + fmt(d.jornada) : ''].filter(Boolean).join(' · ') })
      ]),
      el('table', { class: 'quadre-resum' }, [cap, cos]),
      !A.estat.pestanyes.Dedicacions ? el('p', { class: 'avis avis-error no-imprimir', text: '⚠ No s\'ha carregat la pestanya «Dedicacions» d\'aquest curs: el quadre fa servir les regles automàtiques. O bé l\'Apps Script del full mestre no té l\'Esquema.gs nou, o bé el full d\'aquest curs no té la pestanya. Versió del servidor: ' + (A.estat.versioApi || 'anterior al 10/12/2026 (cal publicar l\'Api.gs i l\'Esquema.gs nous)') + '.' }) : null,
      q.centre.length ? el('p', { class: 'qr-nota', text: 'Hores puntuals al centre (de 25 a 30 h), no compten a l\'horari fix: ' + hm(q.horesCentre) + ' (' + q.centre.join(', ') + ').' }) : null,
      q.reunionsSolapades.length ? el('p', { class: 'qr-nota', text: 'No es compten perquè coincideixen amb una hora lectiva o amb una reunió: ' + q.reunionsSolapades.join(', ') + '.' }) : null,
      el('div', { class: 'qr-comprova ' + estat }, [
        el('strong', { text: 'Total horari fix: ' + hm(q.totL) + ' + ' + hm(q.totA) + ' = ' + hm(q.totL + q.totA) }),
        ' (ha de ser ' + hm(d.fix) + ': ' + hm(d.lect) + ' lectives + ' + hm(d.fix - d.lect) + ' de dedicació' + (d.equipDirectiu ? ', equip directiu' : '') + ')'
      ])
    ]);
  }

  function resum(valor, text, c, classe) {
    var x = el('span', { class: 'horari-resum-xip' + (classe ? ' classe' : '') }, [el('strong', { text: valor }), ' ' + text]);
    if (!classe && c) { x.style.background = c.fons; x.style.borderColor = c.vora; x.style.color = c.text; }
    return x;
  }

  /* Esbarjos (patis): cap requadre no pot passar per sobre d'un pati */
  var PATIS = [
    { ini: 9 * 60 + 50, fi: 10 * 60 + 10, xarxa: 'eso', nom: 'Pati ESO i Batxillerat' },
    { ini: 11 * 60, fi: 11 * 60 + 30, xarxa: 'fp', nom: 'Pati FP' },
    { ini: 12 * 60, fi: 12 * 60 + 20, xarxa: 'eso', nom: 'Pati 2n i 3r d\'ESO' },
    { ini: 12 * 60 + 20, fi: 12 * 60 + 40, xarxa: 'eso', nom: 'Pati 4t d\'ESO i Batxillerat' },
    { ini: 17 * 60 + 45, fi: 18 * 60 + 15, xarxa: 'tarda', nom: 'Pati FP tarda' }
  ];
  /** A quina graella horària pertany una sessió: FP de matí (hores en punt i mitja), ESO/Batxillerat o tarda. */
  function xarxaDe(s) {
    if (s.ini >= 15 * 60) return 'tarda';
    return s.ini % 30 === 0 && s.fi % 30 === 0 ? 'fp' : 'eso';
  }
  function parteixPerPatis(caixes) {
    var res = [];
    caixes.forEach(function (s) {
      var x = xarxaDe(s);
      var talls = PATIS.filter(function (p) { return p.xarxa === x && p.ini > s.ini && p.fi < s.fi; })
        .sort(function (a, b) { return a.ini - b.ini; });
      if (!talls.length) { res.push(s); return; }
      var trossos = [], cur = s.ini;
      talls.forEach(function (p) { if (p.ini > cur) trossos.push([cur, p.ini]); cur = Math.max(cur, p.fi); });
      if (s.fi > cur) trossos.push([cur, s.fi]);
      var total = trossos.reduce(function (a, t) { return a + t[1] - t[0]; }, 0);
      trossos.forEach(function (t) {
        res.push(Object.assign({}, s, { ini: t[0], fi: t[1], durada: total ? Math.round(s.durada * (t[1] - t[0]) / total * 100) / 100 : 0 }));
      });
    });
    return res;
  }

  function graella(caixes) {
    var min = Infinity, max = -Infinity;
    caixes.forEach(function (s) { min = Math.min(min, s.ini); max = Math.max(max, s.fi); });
    min = Math.floor(min / 60) * 60; max = Math.ceil(max / 60) * 60;
    var alt = (max - min) * PX_MIN;
    var xarxes = {};
    caixes.forEach(function (s) { if (s.fi - s.ini > 35) xarxes[xarxaDe(s)] = true; });
    var bandes = [
      { ini: 9 * 60 + 50, fi: 10 * 60 + 10, xarxa: 'eso', nom: 'Pati ESO i Batxillerat' },
      { ini: 11 * 60, fi: 11 * 60 + 30, xarxa: 'fp', nom: 'Pati FP' },
      { ini: 12 * 60, fi: 12 * 60 + 40, xarxa: 'eso', nom: 'Pati 2n i 3r d\'ESO (12:00–12:20) · 4t d\'ESO i Batxillerat (12:20–12:40)' },
      { ini: 17 * 60 + 45, fi: 18 * 60 + 15, xarxa: 'tarda', nom: 'Pati FP tarda' }
    ];
    var patisVisibles = bandes.filter(function (p) {
      return xarxes[p.xarxa] && p.ini >= min && p.fi <= max
        && caixes.some(function (s) { return s.fi <= p.ini; }) && caixes.some(function (s) { return s.ini >= p.fi; });
    });

    var g = el('div', { class: 'horari-graella' });
    if (A.estatCurs && A.estatCurs() === 'Horaris provisionals') {
      g.classList.add('graella-provisional');
      g.appendChild(el('div', { class: 'marca-provisional', 'aria-hidden': 'true' }, [el('span', { class: 'mp-gran', text: 'Provisional!' }), el('span', { class: 'mp-petit', text: 'Pot variar totalment' })]));
    }
    // Columna d'hores
    var eix = el('div', { class: 'horari-eix' }, [el('div', { class: 'horari-cap' })]);
    var cosEix = el('div', { class: 'horari-cos' }); cosEix.style.height = alt + 'px';
    for (var t = min; t <= max; t += 60) {
      var e = el('span', { class: 'horari-hora', text: hora(t) }); e.style.top = (t - min) * PX_MIN + 'px';
      cosEix.appendChild(e);
    }
    eix.appendChild(cosEix);
    g.appendChild(eix);

    DIES.forEach(function (dia) {
      var col = el('div', { class: 'horari-dia' }, [el('div', { class: 'horari-cap', text: dia })]);
      var cos = el('div', { class: 'horari-cos' }); cos.style.height = alt + 'px';
      for (var t = min; t < max; t += 60) {
        var l = el('div', { class: 'horari-linia' }); l.style.top = (t - min) * PX_MIN + 'px'; cos.appendChild(l);
        var m2 = el('div', { class: 'horari-linia mitja' }); m2.style.top = (t + 30 - min) * PX_MIN + 'px'; cos.appendChild(m2);
      }
      patisVisibles.forEach(function (p) {
        if (p.fi <= min || p.ini >= max) return;
        var band = el('div', { class: 'horari-pati', title: p.nom + ' (' + hora(p.ini) + '–' + hora(p.fi) + ')' }, [el('span', { text: 'pati' })]);
        band.style.top = (p.ini - min) * PX_MIN + 'px'; band.style.height = (p.fi - p.ini) * PX_MIN + 'px';
        cos.appendChild(band);
      });
      var v = caixes.filter(function (s) { return s.dia === dia; });
      carrils(v);
      v.forEach(function (s) { if (!s.buit) cos.appendChild(caixa(s, min)); });
      col.appendChild(cos);
      g.appendChild(col);
    });
    return el('div', { class: 'horari-marc' }, [g]);
  }

  function caixa(s, min) {
    var c = s.color || TIPUS.Altres, durada = s.fi - s.ini, alt = durada * PX_MIN;
    var b = el('div', { class: 'horari-bloc tipus-' + (s.tipus === 'Classe' ? 'classe' : 'altre') + (s.solapa ? ' solapa' : '') + (alt < 80 ? ' curt' : '') + ((s.carrils || 1) >= 3 ? ' estret' : '') + (alt < 52 ? ' compacte' : '') + (alt < 34 ? ' mini' : '') });
    b.style.top = (s.ini - min) * PX_MIN + 'px';
    b.style.height = Math.max(alt - 2, 14) + 'px';
    var w = 100 / (s.carrils || 1);
    b.style.left = 'calc(' + (w * (s.carril || 0)) + '% + 3px)';
    b.style.width = 'calc(' + w + '% - 6px)';
    b.style.background = c.fons; b.style.borderColor = c.vora; b.style.color = c.text;
    b.style.setProperty('--vora', c.vora);

    // Tutories de grup: «Tutoria» (les de PFI conserven el codi), sense repetir el nom
    var tutoriaGrup = s.tipus === 'Tutoria' && !/PFI/i.test(String(s.grup || '') + ' ' + String(s.codi || ''));
    var titol = tutoriaGrup ? 'Tutoria' : (s.codi || (TIPUS[s.tipus] || {}).etiqueta || '');
    var linies = [];
    linies.push(el('span', { class: 'hb-titol' + (titol.length > 16 ? ' llarg' : ''), text: (TIPUS[s.tipus] && TIPUS[s.tipus].icona ? TIPUS[s.tipus].icona + ' ' : '') + titol }));
    if (s.tipus !== 'Classe' && s.nom && !s.xips && !tutoriaGrup && alt >= 80) linies.push(el('span', { class: 'hb-nom', text: netejaNom(s.nom, s.codi) }));
    if (s.grup) linies.push(el('span', { class: 'hb-grup', text: s.grup }));
    if (s.espais) linies.push(el('span', { class: 'hb-aula', text: '🚪 ' + s.espais.replace(/;\s*/g, ' · ') }));
    if (s.agrupat) linies.push(el('span', { class: 'hb-extra', text: '🔗 grups junts' }));
    if (s.alterna) linies.push(el('span', { class: 'hb-extra', text: vista.tipus === 'grup' && !s.compartida ? '⇆ en paral·lel' : '⇆ s\'alternen' }));
    if (s.tipus === 'Classe' && s.modalitat !== 'Sol' && vista.tipus !== 'grup') {
      linies.push(el('span', { class: 'hb-extra', text: s.modalitat === 'Quadrimestral' ? '◐ quadrimestral' + (s.amb ? ', l\'altre: ' + s.amb : ' (els dos)')
        : (s.modalitat === 'Codocència' ? '👥 amb ' : '⇄ desdobla amb ') + (s.amb || '—') + (s.dq ? ' · 2n docent només ' + s.dq + ' Q' : '') }));
    }
    b.appendChild(el('span', { class: 'hb-ini', text: hora(s.ini) + 'h' }));
    if (s.xips) linies.push(el('div', { class: 'hb-xips' }, s.xips.map(function (x) {
      var c = el('span', { class: 'hb-xip', text: x.acr, title: x.titol });
      c.style.background = x.color.fons; c.style.borderColor = x.color.vora; c.style.color = x.color.text;
      return c;
    })));
    b.appendChild(el('div', { class: 'hb-centre' }, linies));
    b.appendChild(el('span', { class: 'hb-fi', text: hora(s.fi) + 'h' }));
    if (s.tipus === 'Classe' && s.modalitat !== 'Sol') b.appendChild(el('span', { class: 'hb-mod', text: s.modalitat === 'Codocència' ? 'CO' : s.modalitat === 'Quadrimestral' ? 'QD' : 'DS', title: s.modalitat }));

    b.title = [hora(s.ini) + '–' + hora(s.fi) + ' · ' + s.dia,
      (s.titolLlarg || s.codi ? (s.titolLlarg || s.codi) + ' · ' : '') + (s.nom || (TIPUS[s.tipus] || {}).etiqueta || ''),
      s.xips ? s.xips.map(function (x) { return x.titol; }).join('\n') : '',
      s.grup ? (vista.tipus === 'grup' ? 'Docents: ' : 'Grup: ') + s.grup : '', s.espais ? 'Espai: ' + s.espais : '',
      s.tipus === 'Classe' && s.modalitat !== 'Sol' ? s.modalitat + (s.amb ? ' amb ' + s.amb : '') : '',
      s.alterna ? 'Franja compartida: aquests blocs s\'alternen (setmanes alternes o segons el dia); compten una sola vegada' : '',
      s.agrupat ? 'Agrupament: diversos grups o mòduls alhora a la mateixa aula' : '',
      s.solapa ? '⚠ Coincideix amb una altra sessió' : ''].filter(Boolean).join('\n');
    return b;
  }

  function llegenda(llista) {
    var perCodi = {};
    llista.forEach(function (s) {
      var k = s.tipus + '|' + s.codi;
      var o = perCodi[k] || (perCodi[k] = { tipus: s.tipus, codi: s.codi, nom: s.nom, color: s.color, hores: 0, grups: [] });
      o.hores += s.durada;
      (vista.tipus === 'grup' ? String(s.grup || '').split(/\s*[·+\/]\s*/) : [s.grup]).forEach(function (x) {
        if (x && x !== '—' && o.grups.indexOf(x) < 0) o.grups.push(x);
      });
      if (!o.nom && s.nom) o.nom = s.nom;
    });
    var ordre = ['Classe', 'Tutoria', 'Dedicació lectiva', 'Pla lector', 'Guàrdia', 'Reunió', 'Càrrec o dedicació', 'Altres'];
    var items = Object.keys(perCodi).map(function (k) { return perCodi[k]; }).sort(function (a, b) {
      return ordre.indexOf(a.tipus) - ordre.indexOf(b.tipus) || a.codi.localeCompare(b.codi, 'ca');
    });
    var sec = el('section', { class: 'horari-llegenda' }, [el('h3', { text: 'Llegenda' }),
      el('p', { class: 'llegenda-claus', text: 'CO = codocència (dos docents a la mateixa aula) · DS = desdoblament (el grup es parteix) · QD = quadrimestral (cada mòdul la fa mig curs) · ⇆ = blocs que comparteixen franja (s\'alternen o van junts); compten una sola vegada · 🚪 = aula · Les sessions ratllades no són classes.' })]);
    var tipusActual = null, llistaEl = null;
    items.forEach(function (o) {
      if (o.tipus !== tipusActual) {
        tipusActual = o.tipus;
        sec.appendChild(el('h4', { text: (TIPUS[o.tipus].icona ? TIPUS[o.tipus].icona + ' ' : '') + (o.tipus === 'Classe' ? 'Mòduls i matèries' : TIPUS[o.tipus].etiqueta) }));
        llistaEl = el('div', { class: 'llegenda-graella' });
        sec.appendChild(llistaEl);
      }
      var mostra = el('span', { class: 'llegenda-mostra' });
      mostra.style.background = o.color.fons; mostra.style.borderColor = o.color.vora;
      llistaEl.appendChild(el('div', { class: 'llegenda-item' }, [
        mostra,
        el('span', { class: 'llegenda-codi', text: o.codi }),
        el('span', { class: 'llegenda-nom', text: netejaNom(o.nom, o.codi) + (o.grups.length && o.tipus === 'Classe' ? ' — ' + o.grups.join(', ') : '') }),
        el('span', { class: 'llegenda-h', text: hm(o.hores) })
      ]));
    });
    return sec;
  }
  function netejaNom(nom, codi) {
    var n = String(nom || '').replace(/\s*\[[^\]]*\]\s*$/, '').replace(/^0000\s+/, '');
    if (codi && n.indexOf(codi + ' ') === 0) n = n.slice(codi.length + 1);
    return n || '—';
  }

  /* Impressió: A4 vertical, tot en un full (s'escala segons l'alçada real) */
  var AMPLE_IMPR = 1000, A4_W = 733, A4_H = 1050;
  function preparaImpressio() {
    var full = document.querySelector('#vista-horari .horari-full');
    if (!full || document.body.classList.contains('imprimint-horari')) return;
    document.body.classList.add('imprimint-horari');
    full.style.zoom = '';
    var h = full.scrollHeight, w = AMPLE_IMPR;
    full.style.zoom = String(Math.min(A4_W / w, A4_H / h));
  }
  function acabaImpressio() {
    document.body.classList.remove('imprimint-horari');
    var full = document.querySelector('#vista-horari .horari-full');
    if (full) full.style.zoom = '';
  }
  window.addEventListener('beforeprint', function () { if (!$('vista-horari').hidden && !document.body.classList.contains('imprimint-quadres')) preparaImpressio(); });
  window.addEventListener('afterprint', acabaImpressio);

  window.Horari = {
    disponible: function () {
      A = window.App;
      if (!window.Assignacio || !A.estat.pestanyes.Blocs) return false;
      if (!modeProfessor()) return true;
      if (A.estat.perfil && A.estat.perfil.horariOcult) return false;
      return ((A.estat.perfil && A.estat.perfil.acronims) || []).length > 0;
    },
    pinta: pinta,
    tipusSessio: function (s) { return tipusDe(s); },
    /** Pinta l'horari real d'una aula dins d'un node (p. ex. una finestra emergent del Tauler). */
    /** Sessions reals (Blocs i altres sessions) que fan servir un espai. */
    sessionsAula: function (aula) { A = window.App; return sessionsAula(window.Assignacio.context(), aula); },
    pintaGrup: function (arrel, grup) { A = window.App; pintaGrup(arrel, window.Assignacio.context(), grup); },
    pintaAula: function (arrel, aula) { A = window.App; pintaAula(arrel, window.Assignacio.context(), aula); },
    _quadre: { sessions: function (ctx, acr) { return sessions(ctx, acr); }, fila: function (s, ctx, acr) { return filaQuadre(s, ctx, acr); } },
    /** Obre l'editor d'un docent, grup o aula (navegació des de l'editor). */
    obreEdicio: function (tipus, element) {
      if (tipus === 'Grup') { vista.tipus = 'edita-grup'; vista.grup = element; }
      else if (tipus === 'Aula') { vista.tipus = 'edita-aula'; vista.aula = element; }
      else { vista.tipus = 'edita-docent'; vista.acr = element; }
      pinta();
    }
  };
})();
