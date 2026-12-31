/* Assignació docent · Editor d'horaris (arrossegar blocs, safata, detecció de conflictes i ajuda a decidir) */
(function () {
  'use strict';

  var A = null;
  var DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'];
  var PX = 1.45;                                   // píxels per minut
  // Finestres flotants: escala reduïda. Estudi de l'espai mínim (dades 2026-27): la classe més curta és de 55 min,
  // i el bloc ha de mostrar el codi i el grup/docent (2 línies de ~11 px = 34 px) → 0,62 px/min. Un dia sencer
  // de 8:00 a 21:00 (780 min) ocupa 484 px. Les sessions de 20–30 min (guàrdies de pati) queden en una línia.
  // Amplada: 5 dies × 76 px (codi «0069» + grup «2CSAC») + 34 px d'eix ≈ 414 px; amb FP/ESO partit, 5 × 96 px.
  var PX_FIN = 0.62, COL_FIN = 76, COL_FIN_PARTIT = 96, EIX_FIN = 34;
  var E = { esborrany: {}, ses: {}, dis: {}, desfer: [], drag: null, sel: null, selS: null, modal: null, vista: null, modeDis: false, disQui: null, disNivell: 'No' };
  var GRAVETAT = {
    alta: { text: 'Conflicte', icona: '⛔', classe: 'alta' },
    mitjana: { text: 'Avís', icona: '⚠️', classe: 'mitjana' },
    baixa: { text: 'Recomanació', icona: 'ℹ️', classe: 'baixa' }
  };

  function el(t, a, f) { return A.el(t, a, f); }
  function files(nom) { var t = A.estat.pestanyes[nom]; return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : []; }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function minuts(h) { var m = String(h == null ? '' : h).trim().match(/^(\d{1,2})[:.h](\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  function hora(m) { var h = Math.floor(m / 60), mm = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm; }
  function llista(x) { return String(x == null ? '' : x).split(/[;,]/).map(function (s) { return s.trim(); }).filter(Boolean); }
  function boto(text, classe, fn, titol) {
    var b = el('button', { type: 'button', class: 'boto ' + (classe || ''), text: text, title: titol || null });
    b.addEventListener('click', fn);
    return b;
  }

  /* ================= Dades (amb l'esborrany aplicat) ================= */
  var CAMPS = ['Dia', 'Inici', 'Final', 'Espais 1', 'Espais 2', 'Franja compartida', 'Fix'];
  // original(): també els blocs inactius (un bloc unit a un altre queda Actiu = FALSE i es pot recuperar des de Versions)
  function totsBlocs() { var t = A.estat.pestanyes.Blocs; return t ? t.files : []; }
  function original(id) { return totsBlocs().filter(function (b) { return String(b.ID) === String(id); })[0]; }
  function ef(b) { var c = E.esborrany[b.ID]; return c ? Object.assign({}, b, c) : b; }
  function blocs() { return totsBlocs().map(ef).filter(function (b) { return b.Actiu !== false; }); }
  function bloc(id) { var o = original(id); return o ? ef(o) : null; }
  function teHora(b) { return DIES.indexOf(b.Dia) >= 0 && minuts(b.Inici) != null && minuts(b.Final) != null; }
  function docents(b) { return [b['Docent 1'], b['Docent 2']].map(function (x) { return String(x || ''); }).filter(function (x, i, v) { return x && v.indexOf(x) === i; }); }
  var CACHE_PER = null;
  function periodeDe(b) {
    var t = A.estat.pestanyes['Mòduls per grup'], llista = t ? t.files : null;
    if (!CACHE_PER || CACHE_PER.files !== llista) {
      var m = {};
      files('Mòduls per grup').forEach(function (f) { if (f['Període']) m[f.Grup + '|' + f['Mòdul']] = String(f['Període']); });
      CACHE_PER = { files: llista, m: m };
    }
    return CACHE_PER.m[b.Grup + '|' + b['Mòdul']] || '';
  }
  function duesParts(b) { return b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral'; }
  function espaisDe(b) { return llista(b['Espais 1']).concat(duesParts(b) ? llista(b['Espais 2']) : []).filter(function (x, i, v) { return v.indexOf(x) === i; }); }
  function nCanvis() { return Object.keys(E.esborrany).length + Object.keys(E.ses).length + Object.keys(E.dis).length; }
  /** Candau: 0 obert · 1 vermell (qualsevol el pot treure) · 2 blau marí (només l'administrador el pot treure). */
  function nivellFix(v) { var t = String(v == null ? '' : v).trim().toUpperCase(); return t === 'ADMIN' ? 2 : v === true || t === 'TRUE' ? 1 : 0; }
  function valorFix(n) { return n === 2 ? 'ADMIN' : n === 1; }
  function esFix(b) { return !!b && nivellFix(b.Fix) > 0; }
  function esFixAdmin(b) { return !!b && nivellFix(b.Fix) === 2; }
  function esAdminEd() { return ((A.estat.perfil && A.estat.perfil.rols) || []).indexOf('Administrador') >= 0; }
  /** Següent estat del candau en clicar-lo: l'administrador fa obert → vermell → blau marí → obert; la resta, obert ↔ vermell. */
  function seguentFix(x) { var n = nivellFix(x && x.Fix); return esAdminEd() ? valorFix((n + 1) % 3) : n === 2 ? null : valorFix(n ? 0 : 1); }
  function descFix(v, nom) { var n = nivellFix(v); return (n === 2 ? 'Fixar (blau marí) ' : n === 1 ? 'Fixar ' : 'Desfixar ') + nom; }
  /** Candau: tancat vermell (fixat: el motor no el toca) o obert gris (es pot fixar). */
  var SVG_CANDAU_TANCAT = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#c62828" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#d32f2f"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';
  var SVG_CANDAU_ADMIN = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#14254a" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#1f3366"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';
  var SVG_CANDAU_OBERT = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 5.8-1" fill="none" stroke="#777" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#9e9e9e"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';
  function candau(fixat, potCanviar, fn) {
    var adm = fixat === 2 || fixat === 'ADMIN';
    if (adm && !esAdminEd()) potCanviar = false;       // el blau marí només el treu l'administrador
    var c = el('span', { class: 'ed-candau' + (adm ? ' tancat admin' : fixat ? ' tancat' : ' obert'), role: potCanviar ? 'button' : null, tabindex: potCanviar ? '0' : null,
      title: adm ? 'Fixat per l\'administrador (candau blau marí): el generador no el mourà i només l\'administrador el pot desfixar' + (potCanviar ? '. Clica per desfixar-lo.' : '')
        : fixat ? 'Fixat: el generador d\'horaris no el mourà' + (potCanviar ? (esAdminEd() ? '. Clica per posar-hi el candau blau marí (només el pot treure l\'administrador).' : '. Clica per desfixar-lo.') : '')
        : 'Clica per fixar-lo: el generador d\'horaris no el mourà' });
    c.innerHTML = adm ? SVG_CANDAU_ADMIN : fixat ? SVG_CANDAU_TANCAT : SVG_CANDAU_OBERT;
    if (potCanviar) {
      var fes = function (ev) { ev.stopPropagation(); ev.preventDefault(); fn(); };
      c.addEventListener('click', fes);
      c.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
      c.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') fes(ev); });
    }
    return c;
  }
  /* Caps de departament amb «Edició d'horaris»: només poden tocar el que és del seu departament */
  function depsPermesos() { var p = A.estat.permisos || {}; return p.horarisDeps || null; }
  var LIM = null;
  function limits() {
    var deps = depsPermesos();
    if (!deps) return null;
    if (LIM && LIM.clau === deps.join('|') && LIM.mpg === A.estat.pestanyes['Mòduls per grup']) return LIM;
    var depDe = {}, grups = {}, docs = {};
    files('Mòduls per grup').forEach(function (f) { depDe[f.Grup + '|' + f['Mòdul']] = f.Departament; if (deps.indexOf(f.Departament) >= 0) grups[String(f.Grup)] = true; });
    files('Professorat').forEach(function (f) { if (f['Acrònim'] && deps.indexOf(f.Departament) >= 0) docs[String(f['Acrònim'])] = true; });
    // Coordinació: els grups del seu nivell (i el professorat que hi fa classe)
    var gc = (A.estat.permisos || {}).horarisGrups || [], grupsCoord = {};
    gc.forEach(function (g) { grupsCoord[String(g)] = true; grups[String(g)] = true; });
    if (gc.length) files('Blocs').forEach(function (b) {
      if (!grupsCoord[String(b.Grup)]) return;
      [b['Docent 1'], b['Docent 2']].forEach(function (d) { if (d) docs[String(d)] = true; });
    });
    LIM = { clau: deps.join('|'), mpg: A.estat.pestanyes['Mòduls per grup'], deps: deps, depDe: depDe, grups: grups, docs: docs, grupsCoord: grupsCoord };
    return LIM;
  }
  function delMeu(b) { var l = limits(); return !l || !!l.grupsCoord[String(b.Grup)] || l.deps.indexOf(l.depDe[b.Grup + '|' + b['Mòdul']]) >= 0; }
  function sessioMeva(s) { var l = limits(); return !l || (s.Docent ? !!l.docs[String(s.Docent)] : !!l.grups[String(s.Grup)]); }
  function disMeva(tipus, element) { var l = limits(); return !l || (tipus === 'Docent' ? !!l.docs[String(element)] : tipus === 'Grup' ? !!l.grups[String(element)] : false); }
  /** No es pot moure: fixat, o d'un altre departament (per a un cap). */
  function noMovible(b) { return esFix(b) || !delMeu(b); }

  /* ================= Desiderates (pestanya Disponibilitat), amb l'esborrany aplicat ================= */
  function clauDis(d) { return [d.Tipus, d.Element, d.Dia, d.Inici, d.Final].join('|'); }
  /** Totes les desiderates actives: les del full i els canvis sense desar. */
  function desiderates() {
    var out = {};
    files('Disponibilitat').forEach(function (d) { out[clauDis(d)] = d; });
    Object.keys(E.dis).forEach(function (k) { var c = E.dis[k]; if (c.esborra) delete out[k]; else out[k] = c; });
    return Object.keys(out).map(function (k) { return out[k]; });
  }
  /** Desiderates que afecten una posició per a un element (Tipus: Docent / Grup / Aula). */
  /** «No» que compta com a obligatori: el d'un grup o aula, o el d'un docent validat pel director. Un «No» pendent o rebutjat compta com «Millor no». */
  function esNoDis(d) { return d.Nivell === 'No' && (d.Tipus !== 'Docent' || d['Validació'] === 'Validada'); }
  function desideratesDe(tipus, elements, dia, ini, fi) {
    return desiderates().filter(function (d) {
      return (d.Nivell === 'No' || d.Nivell === 'Millor no') && d.Tipus === tipus && elements.indexOf(String(d.Element)) >= 0 && d.Dia === dia && minuts(d.Inici) < fi && minuts(d.Final) > ini;
    });
  }
  /** Canvia (a l'esborrany) el nivell d'una franja: null = treure-la. */
  function posaDis(tipus, element, dia, ini, fi, nivell) {
    if (!disMeva(tipus, element)) { A.toast('Només pots marcar la disponibilitat del teu departament.', 'error'); return; }
    var nova = { Tipus: tipus, Element: element, Dia: dia, Inici: hora(ini), Final: hora(fi), Nivell: nivell };
    var k = clauDis(nova), orig = files('Disponibilitat').filter(function (d) { return clauDis(d) === k; })[0];
    var d0 = instantania(); d0.desc = 'Disponibilitat ' + element + ' ' + dia + ' ' + nova.Inici; E.desfer.push(d0);
    if (!nivell) { if (orig) E.dis[k] = { id: orig.ID, esborra: true }; else delete E.dis[k]; return; }
    if (orig && orig.Nivell === nivell) { delete E.dis[k]; return; }
    E.dis[k] = Object.assign(nova, orig ? { id: orig.ID } : {});
  }
  /* Altres sessions (guàrdies, dedicacions, reunions…) amb l'esborrany aplicat */
  function sessioOriginal(id) { var t = A.estat.pestanyes['Altres sessions']; return t ? t.files.filter(function (f) { return String(f.ID) === String(id); })[0] : null; }
  function efS(s) { var c = E.ses[s.ID]; return c ? Object.assign({}, s, c) : s; }
  function sessio(id) { var o = sessioOriginal(id); return o ? efS(o) : null; }
  function instantania() { return { esborrany: JSON.parse(JSON.stringify(E.esborrany)), ses: JSON.parse(JSON.stringify(E.ses)), dis: JSON.parse(JSON.stringify(E.dis)) }; }
  function aplicaSessio(id, canvi, desc) {
    var so = sessioOriginal(id);
    if (so && !sessioMeva(so)) { A.toast('Aquesta sessió no és del teu departament: només la pots consultar.', 'error'); return; }
    var d = instantania(); d.desc = desc || ''; E.desfer.push(d);
    var o = sessioOriginal(id), nou = Object.assign({}, E.ses[id] || {}, canvi);
    if (nou.esborra === false) delete nou.esborra;
    ['Dia', 'Inici', 'Final'].forEach(function (k) { if (k in nou && o && String(o[k] == null ? '' : o[k]) === String(nou[k])) delete nou[k]; });
    if ('Fix' in nou && o && nivellFix(o.Fix) === nivellFix(nou.Fix)) delete nou.Fix;
    if (Object.keys(nou).length) E.ses[id] = nou; else delete E.ses[id];
  }

  function aplica(id, canvi, desc) {
    var bo = original(id);
    if (bo && !delMeu(bo) && !(canvi && canvi.desallotja === true)) { A.toast('El bloc ' + bo['Mòdul'] + ' de ' + bo.Grup + ' no és del teu departament: només el pots consultar.', 'error'); return; }
    var d0 = instantania(); d0.desc = desc || ''; E.desfer.push(d0);
    if (E.desfer.length > 100) E.desfer.shift();
    var o = original(id), nou = Object.assign({}, E.esborrany[id] || {}, canvi);
    Object.keys(nou).forEach(function (k) {
      var a = o[k], b = nou[k];
      if (k === 'Fix' ? nivellFix(a) === nivellFix(b) : k === 'Franja compartida' || k === 'Actiu' ? (a !== false && k === 'Actiu' ? true : a === true) === (b !== false && k === 'Actiu' ? true : b === true)
        : k === 'Durada' ? num(a) === num(b) : String(a == null ? '' : a) === String(b == null ? '' : b)) delete nou[k];
    });
    if (Object.keys(nou).length) E.esborrany[id] = nou; else delete E.esborrany[id];
  }
  /** Nivell d'un grup: CB, CM, CS, PFI, IFE, CE, ESO, BAT, ASREA o Altres. */
  var NIVELLS = [['CB', 'Cicles bàsics'], ['CM', 'Cicles mitjans'], ['CS', 'Cicles superiors'], ['PFI', 'PFI'], ['IFE', 'IFE'], ['CE', 'Cursos d\'especialització'],
    ['ESO', 'ESO'], ['BAT', 'Batxillerat'], ['ASREA', 'ASREA'], ['Altres', 'Altres']];
  function nivellGrup(g) {
    g = String(g || ''); var c = String(grupInfo(g).Cicle || '').toUpperCase();
    if (/^\dESO/i.test(g)) return 'ESO';
    if (/^\dBAT/i.test(g)) return 'BAT';
    if (/ASREA/i.test(g) || /^ASRE/.test(c)) return 'ASREA';
    var k = c || g.replace(/^\d+/, '').toUpperCase();
    if (/^PFI/.test(k)) return 'PFI';
    if (/^IFE/.test(k)) return 'IFE';
    if (/^CB/.test(k)) return 'CB';
    if (/^CM/.test(k)) return 'CM';
    if (/^CS/.test(k)) return 'CS';
    if (/^CE/.test(k)) return 'CE';
    return 'Altres';
  }
  /** 🧹 Treu a la safata tots els blocs i sessions del departament triat (no les reunions). Pregunta pels fixats (🔒).
   *  L'administrador també pot triar nivells sencers (CB, CM, CS, PFI, IFE, CE, ESO, Batxillerat…) de tot el centre. */
  function buidaHorari() {
    var dep = E.dep; if (!dep) return;
    var rols = (A.estat.perfil && A.estat.perfil.rols) || [];
    var nomDep = (departaments().filter(function (d) { return d.id === dep; })[0] || { nom: dep }).nom;
    if (rols.indexOf('Administrador') < 0) return confirmaBuida(objectiusDep(dep), nomDep);
    // Administrador: el departament o nivells sencers
    var compte = {};
    blocs().forEach(function (b) { if (teHora(b)) { var n = nivellGrup(b.Grup); compte[n] = (compte[n] || 0) + 1; } });
    var rDep = el('input', { type: 'radio', name: 'ed-buida-abast', value: 'dep' }), rNiv = el('input', { type: 'radio', name: 'ed-buida-abast', value: 'niv' });
    rDep.checked = true;
    var caselles = NIVELLS.filter(function (n) { return compte[n[0]]; }).map(function (n) {
      var c = el('input', { type: 'checkbox', value: n[0] });
      c.addEventListener('change', function () { rNiv.checked = true; });
      return el('label', { class: 'ed-motor-grup' }, [c, ' ' + n[1] + ' (' + compte[n[0]] + ' blocs)']);
    });
    var totes = boto('Marca-ho tot', 'boto-secundari boto-petit', function () { caselles.forEach(function (l) { l.querySelector('input').checked = true; }); rNiv.checked = true; });
    var profes = el('input', { type: 'checkbox' }); profes.checked = true;
    obreModal('🧹 Treure-ho tot de l\'horari', [
      el('label', { class: 'ed-motor-op' }, [rDep, ' Només ' + nomDep]),
      el('label', { class: 'ed-motor-op' }, [rNiv, ' Nivells sencers de tot el centre (tots els departaments):']),
      el('div', { class: 'ed-motor-grups' }, caselles.concat([totes])),
      el('label', { class: 'ed-motor-op' }, [profes, ' Amb els nivells, treu també les dedicacions, guàrdies i tutories del professorat que hi fa classe (les reunions mai)'])
    ], [
      boto('Continua', 'boto', function () {
        if (rDep.checked) return confirmaBuida(objectiusDep(dep), nomDep);
        var tria = caselles.map(function (l) { return l.querySelector('input'); }).filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
        if (!tria.length) { A.toast('Marca almenys un nivell.', 'error'); return; }
        var noms = NIVELLS.filter(function (n) { return tria.indexOf(n[0]) >= 0; }).map(function (n) { return n[1]; }).join(', ');
        confirmaBuida(objectiusNivells(tria, profes.checked), noms);
      }),
      boto('Cancel·la', 'boto-secundari', function () { tancaModal(); repinta(); })
    ]);
  }
  function objectiusDep(dep) {
    var D = delDepartament(dep), docs = {}, grups = {};
    D.docs.forEach(function (a) { docs[a] = true; }); D.grups.forEach(function (g) { grups[g] = true; });
    var depDe = {}; files('Mòduls per grup').forEach(function (f) { depDe[f.Grup + '|' + f['Mòdul']] = String(f.Departament || ''); });
    return {
      bl: blocs().filter(function (b) { return teHora(b) && depDe[b.Grup + '|' + b['Mòdul']] === dep && delMeu(original(b.ID) || b); }),
      ss: files('Altres sessions').map(efS).filter(function (x) {
        return x.Tipus !== 'Reunió' && !(E.ses[x.ID] || {}).esborra && teHora(x) && sessioMeva(sessioOriginal(x.ID) || x)
          && (x.Docent ? docs[String(x.Docent)] : grups[String(x.Grup)]);
      })
    };
  }
  function objectiusNivells(nivells, ambProfes) {
    var bl = blocs().filter(function (b) { return teHora(b) && nivells.indexOf(nivellGrup(b.Grup)) >= 0 && delMeu(original(b.ID) || b); });
    var grups = {}, docs = {};
    files('Grups').forEach(function (g) { if (nivells.indexOf(nivellGrup(g.ID)) >= 0) grups[String(g.ID)] = true; });
    if (ambProfes) bl.forEach(function (b) { docents(b).forEach(function (a) { docs[a] = true; }); });
    return {
      bl: bl,
      ss: files('Altres sessions').map(efS).filter(function (x) {
        return x.Tipus !== 'Reunió' && !(E.ses[x.ID] || {}).esborra && teHora(x) && sessioMeva(sessioOriginal(x.ID) || x)
          && (x.Docent ? !!docs[String(x.Docent)] : !!grups[String(x.Grup)]);
      })
    };
  }
  function confirmaBuida(obj, nom) {
    var bl = obj.bl, ss = obj.ss;
    if (!esAdminEd()) { bl = bl.filter(function (x) { return !esFixAdmin(x); }); ss = ss.filter(function (x) { return !esFixAdmin(x); }); }   // el candau blau marí només el treu l'administrador
    if (!bl.length && !ss.length) { tancaModal(); A.toast('No hi ha res col·locat a l\'horari de ' + nom + ' (les reunions no compten).'); repinta(); return; }
    var fB = bl.filter(esFix).length, fS = ss.filter(esFix).length;
    var fes = function (ambFixats) {
      tancaModal();
      var d0 = instantania(); d0.desc = 'Treure-ho tot (' + nom + ')'; E.desfer.push(d0);
      var nb = 0, ns = 0;
      bl.forEach(function (b) {
        if (esFix(b) && !ambFixats) return;
        var o = original(b.ID), c = Object.assign({}, E.esborrany[b.ID] || {}, { Dia: '', Inici: '', Final: '' });
        if (esFix(b)) c.Fix = false;
        if (o && !esFix(o)) delete c.Fix;
        E.esborrany[b.ID] = c; nb++;
      });
      ss.forEach(function (x) {
        if (esFix(x) && !ambFixats) return;
        var o = sessioOriginal(x.ID), c = Object.assign({}, E.ses[x.ID] || {}, { Dia: '', Inici: '', Final: '' });
        if (esFix(x)) c.Fix = false;
        if (o && !esFix(o)) delete c.Fix;
        E.ses[x.ID] = c; ns++;
      });
      E.refer = [];
      A.toast('🧹 ' + nb + ' blocs i ' + ns + ' sessions a la safata. No s\'ha desat res: «↺ Desfés» ho torna a posar com estava.', 'ok');
      repinta();
    };
    var cos = [el('p', { text: 'Es trauran a la safata ' + bl.length + ' blocs i ' + ss.length + ' sessions (dedicacions, guàrdies, tutories…) de ' + nom + '. Les reunions es queden on són. No es desa res fins que cliquis «💾 Desa els canvis».' })];
    if (fB + fS) {
      cos.push(el('p', {}, [el('strong', { text: 'N\'hi ha ' + (fB + fS) + ' amb el cadenat 🔒' }), ' (' + fB + ' blocs i ' + fS + ' sessions). Els vols treure també?']));
      obreModal('🧹 Treure-ho tot de l\'horari', cos, [
        opcio('Sí, treu-ho tot', 'També els que porten 🔒 (es desfixen)', 'risc', function () { fes(true); }),
        opcio('No, deixa els que porten 🔒', 'Treu la resta i deixa els fixats al seu lloc', '', function () { fes(false); }),
        opcio('Cancel·la', '', 'neutra', function () { repinta(); })]);
    } else {
      obreModal('🧹 Treure-ho tot de l\'horari', cos, [
        opcio('Treu-ho tot', '', 'risc', function () { fes(true); }),
        opcio('Cancel·la', '', 'neutra', function () { repinta(); })]);
    }
  }
  function aplicaVarios(llistaCanvis, desc) {
    var d0 = instantania(); d0.desc = desc || ''; E.desfer.push(d0);
    var copia = E.desfer.length;
    llistaCanvis.forEach(function (x) { aplica(x.id, x.canvi); });
    E.desfer.length = copia;                         // una sola passa per desfer
  }

  /** Vista compacta d'una finestra: per defecte, les del professorat (es canvia amb ⇕ a la capçalera de cada finestra). */
  function compactaFin(f) { return f.compacta != null ? !!f.compacta : true; }
  /** Nom que es veu a l'horari: les tutories de grup surten com «Tutoria» (les de PFI conserven el seu codi). */
  function nomSessio(s) {
    if (s.Tipus === 'Tutoria' && !/PFI/i.test(String(s.Grup || '') + ' ' + String(s.Codi || ''))) return 'Tutoria';
    return s.Codi || s.Tipus || '';
  }
  /* ================= Graelles horàries ================= */
  var CACHE_G = null;
  function graelles() {
    if (CACHE_G) return CACHE_G;
    var g = { fp: [], eso: [], tarda: [] }, vist = {};
    files('Franges horàries').forEach(function (f) {
      var i = minuts(f.Inici), fi = minuts(f.Final);
      if (i == null || fi == null || fi - i < 50) return;          // patis, pla lector… no són franges de classe
      var k = i + '-' + fi; if (vist[k]) return; vist[k] = true;
      var x = i >= 15 * 60 ? 'tarda' : (i % 30 === 0 && fi % 30 === 0 ? 'fp' : 'eso');
      g[x].push({ ini: i, fi: fi });
    });
    if (!g.fp.length) [[480, 540], [540, 600], [600, 660], [690, 750], [750, 810], [810, 870]].forEach(function (x) { g.fp.push({ ini: x[0], fi: x[1] }); });
    // Sense franges d'ESO al full (des del 2027-28): l'ESO i el Batxillerat fan les de l'FP
    if (!g.tarda.length) [[900, 955], [955, 1010], [1010, 1065], [1095, 1150], [1150, 1205], [1205, 1260]].forEach(function (x) { g.tarda.push({ ini: x[0], fi: x[1] }); });
    Object.keys(g).forEach(function (x) {                          // ordenades i sense solapaments
      var v = g[x].sort(function (a, b) { return a.ini - b.ini || a.fi - b.fi; }), out = [];
      v.forEach(function (f) { if (!out.length || f.ini >= out[out.length - 1].fi) out.push(f); });
      g[x] = out;
    });
    // PFI d'hoteleria: pati de 16:50 a 17:20 i 3a sessió de 17:20 a 18:15
    g.tardaH = g.tarda.map(function (f) { return f.ini === 16 * 60 + 50 ? { ini: 17 * 60 + 20, fi: 18 * 60 + 15 } : f; });
    CACHE_G = g;
    return g;
  }
  var GRUPS_TARDA_H = ['PFIH'];
  var AMPLE_BARRA = 14;
  var SEP_FIN = 22;                                       // separació entre finestres en obrir-les o ordenar-les                                   // barra de desplaçament vertical de les finestres
  function tardaH(grup) { return GRUPS_TARDA_H.indexOf(String(grup)) >= 0; }
  /** Graella d'un bloc per a una xarxa (la tarda del PFI d'hoteleria és diferent). */
  function seqDe(b, xarxa) { var G = graelles(); return xarxa === 'tarda' && b && tardaH(b.Grup) ? G.tardaH : G[xarxa]; }
  /** Paquet d'optatives d'ESO/BAT: { base: '4ESO Dj 10:10', off: 1 } (o null). */
  function paquetDe(b) {
    var v = String((b && b.Paquet) || '').trim(); if (!v) return null;
    var m = v.match(/^(.*?)\s*\+(\d+)$/);
    return m ? { base: m[1].trim(), off: Number(m[2]) } : { base: v, off: 0 };
  }
  function mateixPaquet(a, b) { var pa = paquetDe(a), pb = paquetDe(b); return !!(pa && pb && pa.base === pb.base); }
  function esESOBat(grup) {
    var g = A.estat.pestanyes.Grups ? files('Grups').filter(function (x) { return String(x.ID) === String(grup); })[0] : null;
    var cicle = g ? String(g.Cicle || '') : '';
    var c = files('Cicles').filter(function (x) { return String(x.ID) === cicle; })[0];
    var ens = c ? String(c.Ensenyament || '') : '';
    return ens === 'ESO' || ens === 'BAT' || /ESO|BAT/.test(cicle);
  }
  function xarxaMati(b) { return esESOBat(b.Grup) && graelles().eso.length ? 'eso' : 'fp'; }
  function xarxaActual(b) { var i = minuts(b.Inici); return i != null && i >= 15 * 60 ? 'tarda' : xarxaMati(b); }
  function nSessions(b) { return Math.max(1, Math.ceil(num(b.Durada) - 1e-9)); }
  /** Posició resultant de començar el bloc a la franja k d'una graella (o null si no hi cap). */
  function posicio(b, dia, xarxa, k) {
    var seq = seqDe(b, xarxa), n = nSessions(b);
    if (!seq || k < 0 || k + n > seq.length) return null;
    return { Dia: dia, ini: seq[k].ini, fi: seq[k + n - 1].fi, Inici: hora(seq[k].ini), Final: hora(seq[k + n - 1].fi), xarxa: xarxa, k: k };
  }

  /* ================= Conflictes ================= */
  /** Espais on hi caben dos grups alhora (igual que al motor). */
  var CAPACITAT_AULA = { A100: { grups: 2 }, B200: { grups: 2, noDos1r: true } };
  function grupInfo(id) { return files('Grups').filter(function (x) { return String(x.ID) === String(id); })[0] || {}; }
  /** Grups que comparteixen alumnat amb un grup (grup-classe i optatives del mateix curs d'ESO/Batxillerat). */
  function grupsAlumnes(g) {
    var gi = grupInfo(g), out = [String(g)];
    if (!gi.Cicle || !esESOBat(g)) return out;
    var classe = String(g).indexOf('-') >= 0;
    files('Grups').forEach(function (x) {
      if (String(x.ID) === String(g) || String(x.Cicle) !== String(gi.Cicle)) return;
      var esClasse = String(x.ID).indexOf('-') >= 0;
      if (classe ? !esClasse : esClasse) out.push(String(x.ID));
    });
    return out;
  }
  function solapa(a, ini, fi) { return minuts(a.Inici) < fi && minuts(a.Final) > ini; }
  function descBloc(o) { return o.Grup + ' · ' + o['Mòdul'] + ' (' + (o.Dia || '').slice(0, 2) + ' ' + o.Inici + '–' + o.Final + ')'; }

  /** Conflictes de col·locar el bloc b a la posició pos (Dia, ini, fi). b pot portar aules canviades. */
  function conflictes(b, pos) {
    var res = [], docB = docents(b), aulesB = espaisDe(b), gs = grupsAlumnes(b.Grup);
    var bOptativa = String(b.Grup).indexOf('-') < 0 && esESOBat(b.Grup);
    var ocupaAula = {};
    blocs().forEach(function (o) {
      if (String(o.ID) === String(b.ID) || !teHora(o) || o.Dia !== pos.Dia || !solapa(o, pos.ini, pos.fi)) return;
      var compartida = b['Franja compartida'] === true && o['Franja compartida'] === true;
      if (compartida) return;
      // Mòduls de períodes diferents del mateix grup (CEFA…): fan servir les mateixes franges, un període darrere l'altre
      var pb = periodeDe(b), po = periodeDe(o);
      if (pb && po && pb !== po && String(o.Grup) === String(b.Grup)) return;
      var comuns = docents(o).filter(function (a) { return docB.indexOf(a) >= 0; });
      var aulesO = espaisDe(o).slice().sort().join(';');
      // Mateix docent, mateix mòdul i mateixa aula alhora = grups junts (agrupament): no és cap conflicte
      if (comuns.length && String(o['Mòdul']) === String(b['Mòdul']) && aulesO === aulesB.slice().sort().join(';')) return;
      if (comuns.length) res.push({ tipus: 'docent', gravetat: 'mitjana', bloc: o, text: comuns.join(', ') + ' ja fa classe a ' + descBloc(o) + ' (si s\'alternen, marca-ho com a franja compartida)' });
      var oOptativa = String(o.Grup).indexOf('-') < 0 && esESOBat(o.Grup);
      // Blocs del mateix paquet d'optatives: van alhora a propòsit (l'alumnat es reparteix entre ells)
      var paq = mateixPaquet(o, b) && String(o.Grup).slice(0, 4) === String(b.Grup).slice(0, 4) && String(o.Grup) !== String(b.Grup);
      if (!paq && gs.indexOf(String(o.Grup)) >= 0 && !(bOptativa && oOptativa && String(o.Grup) !== String(b.Grup)))
        res.push({ tipus: 'grup', gravetat: 'alta', bloc: o, text: 'L\'alumnat de ' + b.Grup + ' ja té ' + descBloc(o) });
      var aulesComuns = espaisDe(o).filter(function (e) { return aulesB.indexOf(e) >= 0; });
      // Espais on hi caben dos grups (gimnàs A100; laboratori B200, mai dos grups de 1r): es compten a part
      aulesComuns = aulesComuns.filter(function (e) {
        if (!CAPACITAT_AULA[e]) return true;
        (ocupaAula[e] = ocupaAula[e] || []).push(o);
        return false;
      });
      if (aulesComuns.length) res.push({ tipus: 'aula', gravetat: 'alta', bloc: o, aules: aulesComuns, text: 'L\'aula ' + aulesComuns.join(', ') + ' està ocupada per ' + descBloc(o) });
    });
    Object.keys(ocupaAula).forEach(function (e) {
      var l = ocupaAula[e], cap = CAPACITAT_AULA[e], primer = function (x) { return /^1/.test(String(x.Grup)); };
      var dos1r = cap.noDos1r && primer(b) && l.some(primer);
      if (l.length + 1 > cap.grups || dos1r)
        res.push({ tipus: 'aula', gravetat: 'alta', bloc: l[0], aules: [e], text: 'L\'aula ' + e + (dos1r ? ' no pot tenir dos grups de 1r alhora' : ' ja té ' + l.length + ' grups') + ': ' + l.map(descBloc).join(', ') });
    });
    files('Altres sessions').forEach(function (s) {
      if (s.Dia !== pos.Dia || !solapa(s, pos.ini, pos.fi)) return;
      var codi = String(s.Codi || ''), quan = ' (' + s.Inici + '–' + s.Final + ')';
      if (s.Docent && docB.indexOf(String(s.Docent)) >= 0)
        res.push({ tipus: 'sessio', gravetat: 'mitjana', sessio: s, text: s.Docent + ' té ' + codi + (s.Tipus ? ' · ' + String(s.Tipus).toLowerCase() : '') + quan });
      else if (s.Grup && gs.indexOf(String(s.Grup)) >= 0)
        res.push({ tipus: 'grup', gravetat: 'mitjana', sessio: s, text: 'El grup ' + s.Grup + ' té ' + codi + quan });
    });
    // Desiderates: franges no disponibles (conflicte) o preferibles no (recomanació)
    [['Docent', docB, 'des-D'], ['Grup', [String(b.Grup)], 'des-G'], ['Aula', aulesB, 'des-A']].forEach(function (x) {
      desideratesDe(x[0], x[1], pos.Dia, pos.ini, pos.fi).forEach(function (d) {
        var no = esNoDis(d);
        res.push({ tipus: x[2], gravetat: no ? 'alta' : 'baixa', desiderata: d,
          text: (x[0] === 'Aula' ? 'L\'aula ' : x[0] === 'Grup' ? 'El grup ' : '') + d.Element + (no ? ' no està disponible' : d.Nivell === 'No' ? ' no hi vol classe (pendent de validar pel director)' : ' prefereix no tenir res') + ' ' + d.Dia + ' ' + d.Inici + '–' + d.Final + (d.Motiu ? ' (' + d.Motiu + ')' : '') });
      });
    });
    var torn = String(grupInfo(b.Grup).Torn || '');
    if (torn === 'Matí' && pos.ini >= 15 * 60) res.push({ tipus: 'torn', gravetat: 'mitjana', text: b.Grup + ' és un grup de matí i el bloc queda a la tarda' });
    if (torn === 'Tarda' && pos.ini < 15 * 60) res.push({ tipus: 'torn', gravetat: 'mitjana', text: b.Grup + ' és un grup de tarda i el bloc queda al matí' });
    var mateixDia = blocs().filter(function (o) {
      return String(o.ID) !== String(b.ID) && teHora(o) && o.Dia === pos.Dia && String(o.Grup) === String(b.Grup) && String(o['Mòdul']) === String(b['Mòdul']) && !solapa(o, pos.ini, pos.fi);
    });
    // No és avís si entre les dues sessions només hi ha el pati o sessions fixes del grup (tutoria…), és a dir,
    // cap altre mòdul del grup entremig; ni als cicles bàsics (CB), on un mòdul sovint ocupa gran part del dia.
    var entremig = function (o) {
      var a = Math.min(pos.fi, minuts(o.Final)), z = Math.max(pos.ini, minuts(o.Inici));
      return blocs().some(function (x) { return String(x.ID) !== String(b.ID) && String(x.ID) !== String(o.ID) && teHora(x) && x.Dia === pos.Dia && String(x.Grup) === String(b.Grup) && String(x['Mòdul']) !== String(b['Mòdul']) && minuts(x.Inici) < z && minuts(x.Final) > a; });
    };
    var esCB = /^\d?CB/i.test(String(b.Grup)) || /^CB/i.test(String(grupInfo(b.Grup).Cicle || ''));
    // Enganxat a una altra sessió del mateix mòdul: només s'avisa si es poden unir (mateixa modalitat, docents…);
    // un desdoblament seguit d'una codocència, per exemple, és correcte i no s'avisa.
    var enganxat = function (o) { return minuts(o.Final) === pos.ini || minuts(o.Inici) === pos.fi; };
    var clauB = clauUnio(Object.assign({}, b, { Dia: pos.Dia }));
    if (mateixDia.some(function (o) { return enganxat(o) && clauUnio(o) === clauB; })) {
      res.push({ tipus: 'pedagogia', gravetat: 'baixa', text: b['Mòdul'] + ' queda enganxat a una altra sessió igual del mateix mòdul (tria el bloc i clica «🔗 Uneix-los en un sol bloc»)' });
    }
    var separats = esCB ? [] : mateixDia.filter(function (o) { return !enganxat(o) && entremig(o); });
    if (separats.length) {
      res.push({ tipus: 'pedagogia', gravetat: 'baixa', text: b['Mòdul'] + ' es fa dues vegades el mateix dia amb ' + b.Grup + ', en hores separades (' + separats.map(function (o) { return o.Inici + '–' + o.Final; }).join(', ') + '). Potser és millor repartir-lo en dies diferents' });
    }
    // Blocs encadenats («Va després de»): han d'anar seguits, en aquest ordre (el pati, ≤ 30 min, no trenca)
    function seguits(primer, pIni, pFi, segon, sIni) {      // segon comença just després de primer?
      var buit = sIni - pFi;
      return buit >= 0 && buit <= 30 && (pIni >= 15 * 60) === (sIni >= 15 * 60);
    }
    var ant = b['Va després de'] ? bloc(b['Va després de']) : null;
    if (ant && teHora(ant) && !(ant.Dia === pos.Dia && seguits(ant, minuts(ant.Inici), minuts(ant.Final), b, pos.ini)))
      res.push({ tipus: 'seguit', gravetat: 'mitjana', bloc: ant, text: b['Mòdul'] + ' ha d\'anar just després de ' + descBloc(ant) });
    blocs().forEach(function (o) {
      if (String(o['Va després de'] || '') !== String(b.ID) || !teHora(o)) return;
      if (!(o.Dia === pos.Dia && seguits(b, pos.ini, pos.fi, o, minuts(o.Inici))))
        res.push({ tipus: 'seguit', gravetat: 'mitjana', bloc: o, text: descBloc(o) + ' ha d\'anar just després d\'aquest bloc (' + b['Mòdul'] + ')' });
    });
    docB.forEach(function (a) {
      var h = 0;
      blocs().forEach(function (o) { if (String(o.ID) !== String(b.ID) && teHora(o) && o.Dia === pos.Dia && docents(o).indexOf(a) >= 0) h += num(o.Durada); });
      if (h + num(b.Durada) > 7) res.push({ tipus: 'carrega', gravetat: 'baixa', text: a + ' tindria ' + fmt(h + num(b.Durada)) + ' h de classe aquest dia' });
    });
    return res;
  }
  function pitjor(llista) {
    return llista.some(function (c) { return c.gravetat === 'alta'; }) ? 'alta' : llista.some(function (c) { return c.gravetat === 'mitjana'; }) ? 'mitjana'
      : llista.length ? 'baixa' : 'ok';
  }
  function posActual(b) { return teHora(b) ? { Dia: b.Dia, ini: minuts(b.Inici), fi: minuts(b.Final) } : null; }
  /** Aules lliures (assignables) per a una posició, sense comptar el mateix bloc. */
  function aulesLliures(b, pos) {
    var ocupades = {};
    blocs().forEach(function (o) {
      if (String(o.ID) === String(b.ID) || !teHora(o) || o.Dia !== pos.Dia || !solapa(o, pos.ini, pos.fi)) return;
      espaisDe(o).forEach(function (e) { ocupades[e] = true; });
    });
    return files('Espais').filter(function (e) { return e['Assignable a classes'] !== false && !ocupades[String(e.ID)]; });
  }

  /* ================= Pintat ================= */
  /** Element que s'edita: { tipus: 'Docent' | 'Grup' | 'Aula', element }. */
  function quiDe(sel) {
    return sel.tipus === 'edita-grup' ? { tipus: 'Grup', element: sel.grup } : sel.tipus === 'edita-aula' ? { tipus: 'Aula', element: sel.aula } : { tipus: 'Docent', element: sel.acr };
  }
  function selDe(q) { return q.tipus === 'Grup' ? { tipus: 'edita-grup', grup: q.element } : q.tipus === 'Aula' ? { tipus: 'edita-aula', aula: q.element } : { tipus: 'edita-docent', acr: q.element }; }
  function nomEspai(a) { var e = files('Espais').filter(function (x) { return String(x.ID) === String(a); })[0]; return e && e.Nom ? e.Nom : ''; }
  function titolDe(q) {
    return q.tipus === 'Grup' ? q.element + ' · ' + (grupInfo(q.element).Nom || '') : q.tipus === 'Aula' ? 'Aula ' + q.element + (nomEspai(q.element) ? ' · ' + nomEspai(q.element) : '') : q.element + ' · ' + nomDocent(q.element);
  }
  /** Text secundari d'un bloc segons la vista: al docent, el grup; al grup, els docents; a l'aula, tots dos. */
  function subBloc(b, sel) {
    if (sel.tipus === 'edita-grup') return docents(b).join(' / ') + (b.Grup !== sel.grup ? ' · ' + b.Grup : '');
    if (sel.tipus === 'edita-aula') return b.Grup + ' · ' + docents(b).join(' / ');
    return b.Grup;
  }
  function sessioDe(s, sel) {
    if (sel.tipus === 'edita-grup') return String(s.Grup) === sel.grup;
    if (sel.tipus === 'edita-aula') return llista(s.Espai).indexOf(sel.aula) >= 0;
    return String(s.Docent) === sel.acr;
  }
  /** Docents, grups o aules que tenen blocs (i, per a les aules, totes les assignables). */
  function opcionsEntitat(tipus) {
    var s = {};
    blocs().forEach(function (b) {
      if (tipus === 'Docent') docents(b).forEach(function (a) { s[a] = 1; });
      else if (tipus === 'Grup') { if (b.Grup) s[String(b.Grup)] = 1; }
      else espaisDe(b).forEach(function (a) { s[a] = 1; });
    });
    if (tipus === 'Aula') files('Espais').forEach(function (e) { if (e['Assignable a classes'] !== false && e.ID) s[String(e.ID)] = 1; });
    return Object.keys(s).sort(function (a, b) { return a.localeCompare(b, 'ca', { numeric: true }); });
  }
  function matinsDe(meus) {
    var m = {};
    meus.forEach(function (b) { m[xarxaMati(b)] = true; });
    if (!Object.keys(m).length) m.fp = true;
    return ['fp', 'eso'].filter(function (x) { return m[x]; });
  }

  function entitat(sel) {
    var totes = blocs();
    if (sel.tipus === 'edita-aula') return totes.filter(function (b) { return espaisDe(b).indexOf(sel.aula) >= 0; });
    if (sel.tipus === 'edita-grup') {
      var gs = grupsAlumnes(sel.grup).filter(function (g) { return g === sel.grup || String(g).indexOf('-') < 0; });
      return totes.filter(function (b) { return gs.indexOf(String(b.Grup)) >= 0; });
    }
    return totes.filter(function (b) { return docents(b).indexOf(sel.acr) >= 0; });
  }

  /* ================= Finestres flotants (com a Untis): diverses vistes de l'horari alhora ================= */
  var CLAU_FIN = 'gho_editor_finestres';
  function carregaFinestres() {
    if (E.fin) return;
    // Cada departament té el seu espai de treball (finestres, mida del llenç i posició de la barra)
    var x = null;
    try { x = JSON.parse(localStorage.getItem(CLAU_FIN) || 'null'); } catch (e) { x = null; }
    E.dep = x && x.dep || null;
    E.espais = x && x.espais || {};
    if (x && x.fin && !x.espais) E.espais[E.dep || ''] = { fin: x.fin, llenc: x.llenc };   // format d'abans
    carregaEspai();
  }
  function carregaEspai() {
    var t = E.espais[E.dep || ''] || {};
    E.fin = (t.fin || []).filter(function (f) { return f && f.tipus && f.element; });
    E.fin.forEach(function (f) { if (!f.v2) { f.v2 = 1; f.zoom = 1; f.auto = true; } });   // finestres d'abans: nova escala
    E.fin.forEach(function (f) { if (!f.v3) { f.v3 = 1; f.auto = true; } });                 // vista compacta nova: es reajusten un cop
    E.llenc = Math.max(600, t.llenc || 0);
    E.scrollZona = t.scroll || 0;
    E.actiu = t.actiu || null;
  }
  /** Canvia de departament: es desa l'espai de treball actual i es carrega el del departament nou. */
  function canviaDep(nou) {
    if (E.fin) desaFinestres();
    E.dep = nou;
    carregaEspai();
    desaFinestres();
  }
  function desaFinestres() {
    if (!E.espais) E.espais = {};
    if (E.dep) E.espais[E.dep] = { fin: E.fin, llenc: E.llenc, scroll: E.scrollZona || 0, actiu: E.actiu || null };
    try { localStorage.setItem(CLAU_FIN, JSON.stringify({ dep: E.dep, espais: E.espais })); } catch (e) { /* res */ }
  }
  function clauQ(q) { return q.tipus + '|' + q.element; }
  function finestraDe(q) { return E.fin.filter(function (f) { return f.tipus === q.tipus && String(f.element) === String(q.element); })[0]; }
  /** Obre (o porta al davant) la finestra d'un docent, grup o aula. */
  function obreFinestra(q) {
    carregaFinestres();
    var f = finestraDe(q), zmax = E.fin.reduce(function (m, x) { return Math.max(m, x.z || 0); }, 0);
    if (!f) {
      var n = E.fin.length, ample = (E.zonaAmple || 1200), lloc = null;
      // Primer lloc lliure (d'esquerra a dreta i de dalt a baix); si no n'hi ha, en cascada
      var lliure = function (x, y) { return !E.fin.some(function (o) { var oh = o.min ? 40 : o.h; return x < o.x + o.w + 8 && x + 440 > o.x && y < o.y + oh + 8 && y + 300 > o.y; }); };
      for (var yy = 10; !lloc && yy < (E.llenc || 600); yy += 20) for (var xx = 10; xx + 440 <= ample; xx += 20) if (lliure(xx, yy)) { lloc = [xx, yy]; break; }
      if (!lloc) lloc = [10 + (n % 6) * 30, 10 + (n % 6) * 30];
      f = { tipus: q.tipus, element: String(q.element), x: lloc[0], y: lloc[1],
        w: 520, h: 600, zoom: 1, z: zmax + 1, v2: 1, v3: 1, auto: true };
      E.fin.push(f);
    } else f.z = zmax + 1;
    E.actiu = clauQ(q);
    desaFinestres();
  }
  /** Finestra on s'ha triat el bloc (si ja no hi és, l'activa); fora de les finestres, sempre sí. */
  function finestraSel() { return E.selFin && E.fin.some(function (f) { return clauQ(f) === E.selFin; }) ? E.selFin : E.actiu; }
  function marcaAqui() { return !E.pintantFin || E.pintantFin === finestraSel(); }
  function tancaFinestra(q) {
    E.fin = E.fin.filter(function (f) { return clauQ(f) !== clauQ(q); });
    if (E.actiu === clauQ(q)) E.actiu = E.fin.length ? clauQ(E.fin.slice().sort(function (a, b) { return (b.z || 0) - (a.z || 0); })[0]) : null;
    desaFinestres();
  }
  /** Nom curt d'un grup: «1r CM Instal·lacions elèctriques», «PFI Vivers i jardins», «CE Fabricació additiva»… */
  function nomCurtGrup(id) {
    var g = grupInfo(id), nom = String(g.Nom || ''), cic = String(g.Cicle || ''), n = (String(id).match(/^(\d)/) || [])[1];
    var ord = { 1: '1r', 2: '2n', 3: '3r', 4: '4t' }[n] || '';
    var niv = /^\d?CM/.test(id) ? 'CM' : /^\d?CS/.test(id) ? 'CS' : /^\d?CB/.test(id) ? 'CB' : /^CE/.test(id) ? 'CE' : /^PFI/.test(id) ? 'PFI'
      : /ASREA|IFE/.test(id + cic) ? 'IFE' : /ESO/.test(id) ? 'ESO' : /BAT/.test(id) ? 'Batx.' : '';
    var esp = nom.replace(/^.*?(grau mitj[àa]|grau superior|grau b[àa]sics?|especialitzaci[óo]|formaci[óo] i inserci[óo]|itinerari formatiu espec[íi]fic)\s*/i, '')
      .replace(/^(en |de |d[’'] ?|a )/i, '').replace(/\.$/, '').trim();
    if (niv === 'ESO' || niv === 'Batx.') esp = String(nom).replace(/^.*?(ESO|Batxillerat)\s*/i, '');
    if (esp.length > 30 && esp.indexOf(' i ') > 8) esp = esp.slice(0, esp.indexOf(' i '));
    if (esp) esp = esp.charAt(0).toUpperCase() + esp.slice(1);
    return [ord, niv, esp].filter(Boolean).join(' ') || String(id);
  }
  function nomCurtDocent(a) {
    var p = files('Professorat').filter(function (x) { return String(x['Acrònim']) === String(a); })[0];
    return p ? [p.Nom, p['Cognom 1']].filter(Boolean).join(' ') : nomDocent(a);
  }
  /** Departaments que es poden triar i els seus docents, grups i espais. */
  function departaments() {
    var l = limits(), noms = {};
    files('Departaments').forEach(function (d) { noms[String(d.ID)] = d.Nom || d.ID; });
    var ids = Object.keys(noms);
    if (!ids.length) files('Professorat').forEach(function (p) { if (p.Departament) { ids.push(String(p.Departament)); noms[p.Departament] = p.Departament; } });
    ids = ids.filter(function (x, i, v) { return v.indexOf(x) === i; });
    if (l) ids = ids.filter(function (d) { return l.deps.indexOf(d) >= 0; }).concat(l.deps.filter(function (d) { return ids.indexOf(d) < 0; }));
    // Només els departaments amb grups o professorat (p. ex. «Empresa de Pràctiques» no en té i no surt)
    ids = ids.filter(function (d) { var x = delDepartament(d); return x.grups.length || x.docs.length; });
    return ids.sort(function (a, b) { return String(noms[a]).localeCompare(String(noms[b]), 'ca'); }).map(function (d) { return { id: d, nom: noms[d] || d }; });
  }
  function delDepartament(dep) {
    var grups = {}, docs = {}, esp = {}, teo = {};
    files('Mòduls per grup').forEach(function (f) { if (String(f.Departament) === dep && f.Grup) grups[String(f.Grup)] = true; });
    files('Professorat').forEach(function (p) { if (String(p.Departament) === dep && p['Acrònim'] && num(p.Jornada) !== 0) docs[String(p['Acrònim'])] = true; });
    (A.estat.pestanyes['Ocupació espais'] ? files('Ocupació espais') : []).forEach(function (o) {
      if ((String(o['Departament matí'] || '') + ',' + String(o['Departament tarda'] || '')).split(/\s*,\s*/).indexOf(dep) >= 0) esp[String(o.ID)] = true;
    });
    var tipus = {};
    files('Espais').forEach(function (e) { tipus[String(e.ID)] = String(e.Tipus || ''); });
    blocs().forEach(function (b) { if (grups[String(b.Grup)]) espaisDe(b).forEach(function (e) { if (tipus[e] === 'Aula de teoria') teo[e] = true; else if (!esp[e] && tipus[e] && tipus[e] !== 'Aula de teoria') esp[e] = true; }); });
    var ord = function (o) { return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, 'ca', { numeric: true }); }); };
    var esOpt = function (g) { return /^\d(ESO|BAT)/i.test(g) && !/^\dESO-[A-Z]$/i.test(g) && !/^\dBAT-[A-Z]{2}$/i.test(g); };
    return { grups: ord(grups).filter(function (g) { return !esOpt(g); }), docs: ord(docs), espais: ord(esp), teoria: ord(teo).filter(function (e) { return !esp[e]; }) };
  }

  /** Fila de pastilles: departament, grups, professorat i espais. Clicar una pastilla obre la seva finestra. */
  function pastilles() {
    var deps = departaments();

    var D = delDepartament(E.dep), oberts = {};
    E.fin.forEach(function (f) { oberts[clauQ(f)] = true; });
    var selD = el('select', { class: 'ed-pas-dep', title: 'Departament' }, deps.map(function (d) { return el('option', { value: d.id, text: d.nom }); }));
    selD.value = E.dep;
    selD.addEventListener('change', function () { canviaDep(selD.value); repinta(); });
    function pas(q, text, titol, color) {
      var b = el('button', { type: 'button', class: 'ed-pas' + (oberts[clauQ(q)] ? ' oberta' : '') + (E.actiu === clauQ(q) ? ' activa' : ''), text: text, title: titol + (oberts[clauQ(q)] ? ' · oberta: clica per tancar-la' : ' · clica per obrir-ne l\'horari') });
      if (color) { b.style.background = color.fons; b.style.color = color.text; b.style.borderColor = color.vora; }
      b.addEventListener('click', function () { if (oberts[clauQ(q)]) tancaFinestra(q); else obreFinestra(q); repinta(); });   // oberta: un clic la tanca
      return b;
    }
    var fila = function (etiqueta, nodes) { return el('div', { class: 'ed-pas-fila' }, [el('span', { class: 'ed-pas-etiq', text: etiqueta })].concat(nodes.length ? nodes : [el('span', { class: 'suau', text: 'cap' })])); };
    // Espais: desplegable (del departament i aules de teoria dels seus grups) + cercador de qualsevol espai
    // Cercador de qualsevol espai: llista pròpia (compacta: número i nom en una línia), no la del navegador
    var totsE = opcionsEntitat('Aula'), dl = null;
    var cerca = el('input', { type: 'search', class: 'ed-pas-cerca', placeholder: '🔍 Espai', title: 'Escriu el número o el nom de qualsevol espai', autocomplete: 'off' });
    var llistaE = el('div', { class: 'ed-cerca-llista', hidden: 'hidden' }), triaE = -1;
    var caixaCerca = el('span', { class: 'ed-cerca' }, [cerca, llistaE]);
    function obreEspai(e) { cerca.value = ''; llistaE.hidden = true; obreFinestra({ tipus: 'Aula', element: e }); repinta(); }
    function filtraE() {
      var t = cerca.value.trim().toLowerCase();
      var l = totsE.filter(function (e) { return !t || (e + ' ' + (nomEspai(e) || '')).toLowerCase().indexOf(t) >= 0; });
      var meus = D.espais.concat(D.teoria);                       // primer, els espais del departament i les aules dels seus grups
      l.sort(function (x, y) { var a = meus.indexOf(x) < 0 ? 1 : 0, b = meus.indexOf(y) < 0 ? 1 : 0; return a - b; });
      llistaE.innerHTML = ''; triaE = l.length ? 0 : -1;
      l.slice(0, 200).forEach(function (e, i) {
        var o = el('div', { class: 'ed-cerca-op' + (i === 0 ? ' tria' : ''), 'data-e': e }, [el('strong', { text: e }), nomEspai(e) ? el('span', { text: ' · ' + nomEspai(e) }) : null]);
        o.addEventListener('mousedown', function (ev) { ev.preventDefault(); obreEspai(e); });
        llistaE.appendChild(o);
      });
      if (!l.length) llistaE.appendChild(el('div', { class: 'ed-cerca-buit', text: 'Cap espai coincideix' }));
      llistaE.hidden = false;
    }
    cerca.addEventListener('focus', filtraE);
    cerca.addEventListener('input', filtraE);
    cerca.addEventListener('blur', function () { setTimeout(function () { llistaE.hidden = true; }, 150); });
    cerca.addEventListener('keydown', function (ev) {
      var ops = llistaE.querySelectorAll('.ed-cerca-op');
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault(); if (!ops.length) return;
        triaE = Math.max(0, Math.min(ops.length - 1, triaE + (ev.key === 'ArrowDown' ? 1 : -1)));
        Array.prototype.forEach.call(ops, function (o, i) { o.classList.toggle('tria', i === triaE); });
        ops[triaE].scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (triaE >= 0 && ops[triaE]) obreEspai(ops[triaE].getAttribute('data-e'));
        else if (cerca.value.trim()) A.toast('No trobo l\'espai «' + cerca.value.trim() + '»', 'error');
      } else if (ev.key === 'Escape') { llistaE.hidden = true; cerca.blur(); }
    });
    var oberts2 = E.fin.filter(function (f) { return f.tipus === 'Aula'; }).map(function (f) { return pas({ tipus: 'Aula', element: f.element }, '🚪 ' + f.element, nomEspai(f.element) || f.element); });
    var qG = D.grups.map(function (g) { return { tipus: 'Grup', element: g }; }), qD = D.docs.map(function (a) { return { tipus: 'Docent', element: a }; });
    var accions = el('div', { class: 'ed-pas-accions' }, [
      boto('📂 Obre-ho tot', 'boto-secundari boto-petit', function () { obreMolts(qG.concat(qD)); }, 'Obre les finestres de tots els grups i de tot el professorat del departament, ordenades'),
      boto('✕ Tanca-ho tot', 'boto-secundari boto-petit', function () { E.fin = []; E.actiu = null; desaFinestres(); repinta(); }, 'Tanca totes les finestres'),
      boto('👥 Obre tots els grups', 'boto-secundari boto-petit', function () { obreMolts(qG); }, 'Obre les finestres de tots els grups del departament, ordenades'),
      boto('👤 Obre tots els profes', 'boto-secundari boto-petit', function () { obreMolts(qD); }, 'Obre les finestres de tot el professorat del departament, ordenades'),
      prepSessions(),
      boto('🂠 Profes en ventall', 'boto-secundari boto-petit', function () { obreMolts(qD, 'ventall'); }, 'Obre el professorat (o col·loca el que ja és obert) un sobre l\'altre, en ventall: cada finestra un 25 % a la dreta i un 5 % avall'),
      el('span', { class: 'ed-pas-parella' }, [
        (function () { var b = boto('', 'boto-secundari boto-petit ed-boto-candaus', function () { dialegCandaus(D); }, 'Posa o treu el cadenat 🔒 a tot el que és de grups o persones que triïs (el que hi ha posat no es mourà; el que és a la safata s\'hi quedarà)'); b.innerHTML = SVG_CANDAU_TANCAT.replace(/width="12" height="12"/, 'width="14" height="14"'); return b; })(),
        boto('▦ Ordena', 'boto-secundari boto-petit', function () { ordenaFinestres(); }, 'Col·loca les finestres: primer els grups de matí i després els de tarda, seguits (dels més joves als més grans, cicle per cicle: 1r i 2n), i a sota el professorat')
      ])
    ]);
    var caixa = el('div', { class: 'ed-pastilles' }, [
      el('div', { class: 'ed-pas-files' }, [
        el('div', { class: 'ed-pas-fila' }, [selD,
          el('span', { class: 'ed-pas-sep' }), caixaCerca].concat(oberts2)),
        el('div', { class: 'ed-pas-fila' }, D.grups.map(function (g) { return pas({ tipus: 'Grup', element: g }, g, nomCurtGrup(g), A.color(g)); })
          .concat(D.grups.length && D.docs.length ? [el('span', { class: 'ed-pas-sep' })] : [])
          .concat(D.docs.map(function (a) { return pas({ tipus: 'Docent', element: a }, a, nomCurtDocent(a)); })))]),
      accions
    ]);
    // Els botons de la dreta, en tantes files com en tingui l'esquerra (mínim 2, màxim 3)
    requestAnimationFrame(function () {
      var fl = caixa.querySelector('.ed-pas-files'), b0 = accions.querySelector('button');
      if (!fl || !b0) return;
      var hb = b0.offsetHeight || 26, n = Math.max(2, Math.min(3, Math.round((fl.offsetHeight + 5) / (hb + 5))));
      accions.style.gridTemplateColumns = 'repeat(' + Math.ceil(accions.children.length / n) + ', auto)';
    });
    return caixa;
  }

  /* ================= Obrir i ordenar finestres ================= */
  /** Obre (si no ho són) les finestres de la llista i, quan ja tenen la mida justa, les ordena. */
  function obreMolts(qs, com) {
    carregaFinestres();
    var zmax = E.fin.reduce(function (m, x) { return Math.max(m, x.z || 0); }, 0);
    qs.forEach(function (q) {
      if (finestraDe(q)) return;
      E.fin.push({ tipus: q.tipus, element: String(q.element), x: 10, y: 10, w: 430, h: 400, zoom: 1, z: ++zmax, v2: 1, v3: 1, auto: true });
    });
    E.ordenaDespres = com || true;
    desaFinestres(); repinta();
  }
  /** Ventall: els grups queden com estan i el professorat, a sota, un sobre l'altre (25 % a la dreta i 5 % avall). */
  function ventallProfes() {
    var ample = Math.max(500, E.zonaAmple || 1200) - 10;
    var profes = E.fin.filter(function (f) { return f.tipus === 'Docent'; }).sort(function (a, b) { return String(a.element).localeCompare(String(b.element), 'ca', { numeric: true }); });
    if (!profes.length) return;
    var y0 = E.fin.filter(function (f) { return f.tipus !== 'Docent'; }).reduce(function (m, f) { return Math.max(m, f.y + (f.min ? 40 : f.h)); }, 0) + 14;
    var zmax = E.fin.reduce(function (m, f) { return f.tipus === 'Docent' ? m : Math.max(m, f.z || 0); }, 0);
    var x = 10, y = y0, altTira = 0;
    profes.forEach(function (f) {
      var h = f.min ? 40 : f.h;
      if (x > 10 && x + f.w > ample) { x = 10; y = y0 + altTira + 14; y0 = y; altTira = 0; }   // no hi cap: un altre ventall a sota
      f.x = Math.round(x); f.y = Math.round(y); f.z = ++zmax;
      altTira = Math.max(altTira, f.y - y0 + h);
      x += f.w * 0.25; y += h * 0.05;
    });
    E.actiu = clauQ(profes[profes.length - 1]);
    desaFinestres(); repinta();
  }
  /** Files: a dalt els grups de matí, a sota els de tarda; després el professorat i les aules. */
  function filaOrdre(f) {
    if (f.tipus === 'Grup') return 0;                      // tots els grups seguits (primer els de matí); no es salta de línia entre 1r i 2n
    return f.tipus === 'Docent' ? 10 : 11;
  }
  function rangGrup(g) {
    g = String(g);
    var ordre = [/ESO/i, /BAT/i, /PFI|IFE|ASREA/i, /^\d?CB/i, /^\d?CM/i, /^\d?CS/i, /^CE/i];
    for (var i = 0; i < ordre.length; i++) if (ordre[i].test(g)) return i;
    return ordre.length;
  }
  function ordenaFinestres() {
    var ample = Math.max(500, E.zonaAmple || 1200) - 10, files = {}, claus = [];
    E.fin.forEach(function (f) { var k = filaOrdre(f); if (!files[k]) { files[k] = []; claus.push(k); } files[k].push(f); });
    claus.sort(function (a, b) { return a - b; });
    var y = 10;
    claus.forEach(function (k) {
      var l = files[k].sort(function (a, b) {
        // dins cada torn: dels més joves als més grans (ESO, Batx., PFI/IFE, CB, CM, CS, CE), cicle per cicle, 1r abans que 2n
        var cicle = function (g) { return String(g).replace(/^\d/, ''); }, curs = function (g) { return Number((String(g).match(/^(\d)/) || [])[1] || 0); };
        var tarda = function (g) { return /tarda/i.test(String(grupInfo(g).Torn || '')) ? 1 : 0; };
        if (a.tipus === 'Grup' && b.tipus === 'Grup') return tarda(a.element) - tarda(b.element) || rangGrup(a.element) - rangGrup(b.element) || cicle(a.element).localeCompare(cicle(b.element), 'ca') || curs(a.element) - curs(b.element);
        return String(a.element).localeCompare(String(b.element), 'ca', { numeric: true });
      });
      var x = 10, altFila = 0;
      l.forEach(function (f) {
        var h = f.min ? 40 : f.h;
        if (x > 10 && x + f.w > ample) { y += altFila + SEP_FIN; x = 10; altFila = 0; }   // no hi cap: fila nova
        f.x = x; f.y = y; x += f.w + SEP_FIN; altFila = Math.max(altFila, h);
      });
      y += altFila + SEP_FIN + 4;
    });
    E.fin.forEach(function (f, i) { f.z = i + 1; });
    E.scrollZona = 0;
    desaFinestres(); repinta();
  }

  /** 🔒 Candaus per grups o persones: tot el que hi tenen (posat o a la safata) queda fixat. */
  function dialegCandaus(D) {
    var triats = {};
    var pastilla = function (clau, text, color) {
      var p = el('button', { type: 'button', class: 'ed-pas ed-candau-tria', text: text, style: color ? 'background:' + color.fons + ';color:' + color.text + ';border-color:' + color.vora : '' });
      p.addEventListener('click', function () { if (triats[clau]) delete triats[clau]; else triats[clau] = true; p.classList.toggle('triat', !!triats[clau]); resum(); });
      p.setAttribute('data-clau', clau);
      return p;
    };
    var pG = D.grups.map(function (g) { return pastilla('G|' + g, g, A.color(g)); });
    var pD = D.docs.map(function (a) { return pastilla('D|' + a, a); });
    var marca = function (llista, v) { llista.forEach(function (p) { var k = p.getAttribute('data-clau'); if (v) triats[k] = true; else delete triats[k]; p.classList.toggle('triat', v); }); resum(); };
    var info = el('p', { class: 'suau' });
    var blau = false, triaColor = null;
    if (esAdminEd()) {          // l'administrador tria el color del candau
      var bV = el('button', { type: 'button', class: 'boto-secundari boto-petit ed-color-candau triat' }), bB = el('button', { type: 'button', class: 'boto-secundari boto-petit ed-color-candau' });
      bV.innerHTML = SVG_CANDAU_TANCAT + ' Vermell'; bB.innerHTML = SVG_CANDAU_ADMIN + ' Blau marí (només el pot treure l\'administrador)';
      var posa = function (v) { blau = v; bV.classList.toggle('triat', !v); bB.classList.toggle('triat', v); };
      bV.addEventListener('click', function () { posa(false); }); bB.addEventListener('click', function () { posa(true); });
      triaColor = el('div', { class: 'ed-candau-fila' }, [el('strong', { text: 'Color del candau ' }), bV, bB]);
    }
    function objectiu() {
      var g = {}, d = {};
      Object.keys(triats).forEach(function (k) { var x = k.split('|'); (x[0] === 'G' ? g : d)[x[1]] = true; });
      return {
        bl: blocs().filter(function (b) { return b.Actiu !== false && delMeu(original(b.ID) || b) && (g[String(b.Grup)] || docents(b).some(function (a) { return d[a]; })); }),
        ss: files('Altres sessions').map(efS).filter(function (x) {
          return x.Actiu !== false && !(E.ses[x.ID] || {}).esborra && sessioMeva(sessioOriginal(x.ID) || x) && sesFixable(x) && (d[String(x.Docent || '')] || g[String(x.Grup || '')]);
        })
      };
    }
    function resum() {
      var o = objectiu(), posats = o.bl.filter(teHora).length + o.ss.filter(teHora).length, total = o.bl.length + o.ss.length;
      info.textContent = Object.keys(triats).length ? total + ' blocs i sessions (' + posats + ' posats a l\'horari i ' + (total - posats) + ' a la safata) · ' + (o.bl.filter(esFix).length + o.ss.filter(esFix).length) + ' ja porten 🔒' : 'Clica els grups o les persones.';
    }
    function executa(fixa) {
      var o = objectiu();
      if (!o.bl.length && !o.ss.length) { A.toast('No hi ha res a fixar: tria algun grup o alguna persona.', 'error'); return; }
      tancaModal();
      var d0 = instantania(); d0.desc = (fixa ? 'Posar' : 'Treure') + ' candaus'; E.desfer.push(d0); E.refer = [];
      var v = fixa ? (esAdminEd() && blau ? 'ADMIN' : true) : false, adm = esAdminEd();
      o.bl.forEach(function (x) { if (!adm && esFixAdmin(x)) return; if (nivellFix(x.Fix) !== nivellFix(v)) { E.esborrany[x.ID] = Object.assign({}, E.esborrany[x.ID] || {}, { Fix: v }); netejaFix(x.ID); } });
      o.ss.forEach(function (x) {
        if ((!adm && esFixAdmin(x)) || nivellFix(x.Fix) === nivellFix(v)) return;
        E.ses[x.ID] = Object.assign({}, E.ses[x.ID] || {}, { Fix: v });
        var so = sessioOriginal(x.ID); if (so && nivellFix(so.Fix) === nivellFix(v)) { delete E.ses[x.ID].Fix; if (!Object.keys(E.ses[x.ID]).length) delete E.ses[x.ID]; }
      });
      A.toast(fixa ? '🔒 Fixat: el que hi ha posat no es mourà i el que és a la safata s\'hi quedarà. Recorda desar.' : '🔓 Candaus trets: el generador ja ho pot moure. Recorda desar.', 'ok');
      repinta();
    }
    obreModal('🔒 Candaus per grups o persones', [
      el('p', { class: 'ajuda', text: 'Clica els grups o les persones (s\'enfosqueixen). Amb «Executa», tot el que tenen queda amb el cadenat: el que hi ha posat no es mourà de lloc, i el que és a la safata s\'hi quedarà (el generador no el col·locarà). Les reunions sempre porten cadenat.' }),
      el('div', { class: 'ed-candau-fila' }, [el('strong', { text: 'Grups ' }), boto('Tots', 'boto-secundari boto-petit', function () { marca(pG, true); }), boto('Cap', 'boto-secundari boto-petit', function () { marca(pG, false); })]),
      el('div', { class: 'ed-candau-pastilles' }, pG),
      el('div', { class: 'ed-candau-fila' }, [el('strong', { text: 'Professorat ' }), boto('Tots', 'boto-secundari boto-petit', function () { marca(pD, true); }), boto('Cap', 'boto-secundari boto-petit', function () { marca(pD, false); })]),
      el('div', { class: 'ed-candau-pastilles' }, pD),
      triaColor, info
    ].filter(Boolean), [
      boto('🔒 Executa', 'boto', function () { executa(true); }),
      boto('🔓 Treu els candaus', 'boto-secundari', function () { executa(false); }),
      boto('Cancel·la', 'boto-secundari', function () { tancaModal(); repinta(); })
    ]);
    resum();
  }

  /** Una finestra flotant amb l'horari (editable) d'un docent, grup o aula, i la seva safata. */
  /** Botó de la capçalera: fixa (o desfixa) tot el que hi ha posat a la finestra i és teu. */
  function botoFixaTot(f, sel, ambHora) {
    var adm = esAdminEd();
    var bl = ambHora.filter(function (x) { return delMeu(x) && (adm || !esFixAdmin(x)); });
    var ses = files('Altres sessions').map(efS).filter(function (x) { return !(E.ses[x.ID] || {}).esborra && teHora(x) && sessioDe(x, sel) && sessioMeva(x) && sesFixable(x) && (adm || !esFixAdmin(x)); });
    if (!bl.length && !ses.length) return null;
    var tots = bl.every(esFix) && ses.every(esFix);
    var b = boto('', 'ed-fin-b ed-fin-candau', function (ev) {
      if (ev) ev.stopPropagation();
      var d = instantania(); d.desc = (tots ? 'Desfixar' : 'Fixar') + ' tot ' + f.element; E.desfer.push(d);
      bl.forEach(function (x) { if (esFix(x) === tots) E.esborrany[x.ID] = Object.assign({}, E.esborrany[x.ID] || {}, { Fix: !tots }); netejaFix(x.ID); });
      ses.forEach(function (x) { if (esFix(x) === tots) { E.ses[x.ID] = Object.assign({}, E.ses[x.ID] || {}, { Fix: !tots }); var o = sessioOriginal(x.ID); if (o && nivellFix(o.Fix) === nivellFix(!tots)) { delete E.ses[x.ID].Fix; if (!Object.keys(E.ses[x.ID]).length) delete E.ses[x.ID]; } } });
      A.toast(tots ? 'Desfixat: el generador ja pot moure els blocs i sessions d\'aquesta finestra.' : '🔒 Fixat tot el que hi ha posat a ' + f.element + ': el generador no ho mourà. Recorda desar.', 'ok');
      repinta();
    }, tots ? 'Tot fixat. Clica per desfixar-ho tot' : 'Fixa tot el que hi ha posat en aquesta finestra (el generador no ho mourà)');
    b.innerHTML = tots ? SVG_CANDAU_TANCAT : SVG_CANDAU_OBERT;
    return b;
  }
  /** Només les sessions que el generador pot moure (dedicacions, guàrdies d'FP, tutories) porten candau. */
  function sesFixable(x) {
    var no = graelles().eso.length ? /^(G-ESO|GF-ESO|G-LEC|G-P|PL-)/i : /^(G-LEC|G-P|PL-)/i;     // sense franges d'ESO, les guàrdies d'ESO/BAT també les mou el motor
    return ['Guàrdia', 'Tutoria', 'Càrrec o dedicació'].indexOf(String(x.Tipus || '')) >= 0 && !no.test(String(x.Codi || ''));
  }
  function netejaFix(id) {
    var o = original(id), c = E.esborrany[id];
    if (o && c && 'Fix' in c && nivellFix(o.Fix) === nivellFix(c.Fix)) { delete c.Fix; if (!Object.keys(c).length) delete E.esborrany[id]; }
  }

  function finestra(f, zona) {
    var q = { tipus: f.tipus, element: f.element }, sel = selDe(q), meus = entitat(sel);
    var ambHora = meus.filter(teHora), safata = meus.filter(function (b) { return !teHora(b); });
    var titol = f.tipus === 'Grup' ? f.element + ' · ' + nomCurtGrup(f.element) : f.tipus === 'Docent' ? f.element + ' · ' + nomCurtDocent(f.element) : '🚪 ' + f.element + (nomEspai(f.element) ? ' · ' + nomEspai(f.element) : '');
    var cf = 0;
    ambHora.forEach(function (b) { if (conflictes(b, posActual(b)).some(function (z) { return z.gravetat === 'alta'; })) cf++; });
    var zoomM = boto('−', 'ed-fin-b', function () { f.zoom = Math.max(0.6, Math.round(((f.zoom || 1) - 0.1) * 10) / 10); cosF.style.zoom = f.zoom; ajusta(); }, 'Redueix (la finestra s\'encongeix)');
    var zoomP = boto('+', 'ed-fin-b', function () { f.zoom = Math.min(1.6, Math.round(((f.zoom || 1) + 0.1) * 10) / 10); cosF.style.zoom = f.zoom; ajusta(); }, 'Amplia (la finestra creix)');
    var bFitxa = f.tipus === 'Docent' ? boto('📋', 'ed-fin-b', function (ev) { if (ev) ev.stopPropagation(); fitxaDocent(f.element); }, 'Mòduls, dedicacions i guàrdies: què té posat a l\'horari i què és a la safata; assigna o reassigna mòduls') : null;
    var bFixa = botoFixaTot(f, sel, ambHora);
    var bComp = boto(compactaFin(f) ? '⇕' : '⇳', 'ed-fin-b' + (compactaFin(f) ? ' actiu' : ''), function (ev) {
      if (ev) ev.stopPropagation();
      f.compacta = !compactaFin(f); f.auto = true; f.scrollG = null; desaFinestres(); repinta();
    }, compactaFin(f) ? 'Vista compacta (només les hores ocupades). Clica per veure tot el dia' : 'Vista de tot el dia. Clica per veure només les hores ocupades');
    var bMin = boto(f.min ? '▢' : '▁', 'ed-fin-b', function () { f.min = !f.min; desaFinestres(); repinta(); }, f.min ? 'Restaura la finestra' : 'Minimitza (només la capçalera)');
    var bAj = boto('⤢', 'ed-fin-b', function () { ajusta(); }, 'Ajusta la mida perquè es vegi tot l\'horari');
    var tanca = boto('✕', 'ed-fin-b ed-fin-tanca', function () { tancaFinestra(q); repinta(); }, 'Tanca la finestra');
    var cap = el('div', { class: 'ed-fin-cap', title: 'Arrossega per moure la finestra' }, [
      el('span', { class: 'ed-fin-tipus', text: f.tipus === 'Grup' ? '👥' : f.tipus === 'Docent' ? '👤' : '' }),
      el('strong', { class: 'ed-fin-titol', text: titol }),
      cf ? el('span', { class: 'ed-fin-cf', text: '⚠ ' + cf, title: cf + ' blocs amb conflictes greus' }) : null,
      safata.length ? el('span', { class: 'ed-fin-saf', text: '📥 ' + safata.length, title: safata.length + ' blocs per col·locar' }) : null,
      el('span', { class: 'espai' }), bComp, bFixa, bFitxa, bMin, bAj, zoomM, zoomP, tanca].filter(Boolean));
    // Només els torns on hi ha classes (un grup: el seu torn); si no hi ha res, tot el dia
    var M = matinsDe(meus), mati = false, tarda = false;
    if (f.tipus === 'Grup' && grupInfo(f.element).Torn) { if (/tarda/i.test(grupInfo(f.element).Torn)) tarda = true; else mati = true; }
    meus.forEach(function (b) { var i = minuts(b.Inici); if (i == null) return; if (i >= 15 * 60) tarda = true; else mati = true; });
    files('Altres sessions').map(efS).forEach(function (s) { var i = minuts(s.Inici); if (i == null || !sessioDe(s, sel)) return; if (i >= 15 * 60) tarda = true; else mati = true; });
    // Vista compacta: només de la primera a l'última hora ocupada (i només els torns on hi ha alguna cosa)
    // Vista compacta: es dibuixa tot el dia, però la finestra només ensenya l'estona ocupada (la barra de la dreta
    // porta a la resta). Vista total: es veu tot (de 8:00 a 21:00 al professorat) sense barra.
    var rang = null, compacte = compactaFin(f);
    if (compacte) {
      var ini = Infinity, fi = -Infinity;
      ambHora.forEach(function (b) { ini = Math.min(ini, minuts(b.Inici)); fi = Math.max(fi, minuts(b.Final)); });
      files('Altres sessions').map(efS).forEach(function (s) { var i = minuts(s.Inici), z = minuts(s.Final); if (i == null || z == null || !sessioDe(s, sel) || (E.ses[s.ID] || {}).esborra) return; ini = Math.min(ini, i); fi = Math.max(fi, z); });
      if (ini < fi) rang = { min: Math.floor(ini / 60) * 60, max: Math.ceil(fi / 60) * 60 };
    }
    mati = tarda = true;                                      // es dibuixa sempre tot el dia (8:00–21:00); la vista compacta n'ensenya l'estona ocupada
    var xs = (mati || !tarda ? M : []).concat(tarda || !mati ? ['tarda'] : []);
    var pxAbans = PX; PX = PX_FIN; E.pintantFin = clauQ(q);
    var gr = graella(sel, ambHora, M, xs), sf = safataNode(safata, sel, true);
    PX = pxAbans; E.pintantFin = null;
    var area = el('div', { class: 'ed-fin-graella' + (compacte && rang ? ' compacta' : '') }, [gr]);
    area.addEventListener('scroll', function () { f.scrollG = area.scrollTop; });
    var cosF = el('div', { class: 'ed-fin-cos ed-mini' }, [area, sf]);
    cosF.style.zoom = f.zoom || 1;
    var w = el('div', { class: 'ed-finestra' + (E.actiu === clauQ(q) ? ' activa' : '') + (f.min ? ' minimitzada' : ''), 'data-clau': clauQ(q) }, [cap, cosF]);
    w.style.left = f.x + 'px'; w.style.top = f.y + 'px'; w.style.width = f.w + 'px'; w.style.zIndex = 10 + (f.z || 0);
    if (!f.min) w.style.height = f.h + 'px';
    /** Mida justa per veure tot l'horari i la safata amb el zoom actual. */
    function ajusta() {
      var z = f.zoom || 1, ampleG = EIX_FIN + 5 * (M.length > 1 && xs.length > 1 ? COL_FIN_PARTIT : COL_FIN);
      if (M.length > 1 && xs.indexOf('fp') >= 0 && xs.indexOf('eso') >= 0) ampleG = EIX_FIN + 5 * COL_FIN_PARTIT;
      // + l'amplada de la barra de desplaçament (no s'escala amb el zoom), perquè divendres no quedi tallat
      f.w = Math.ceil(ampleG * z + 12 * z + 4 + (compacte && rang ? AMPLE_BARRA : 0));
      w.style.width = f.w + 'px'; w.style.height = 'auto'; cosF.style.flex = 'none'; cosF.style.overflow = 'visible';
      area.style.maxHeight = alturaCompacta() ? alturaCompacta() + 'px' : 'none';
      f.h = Math.ceil(w.getBoundingClientRect().height) + 8;  // marge perquè no surti cap barra de més
      cosF.style.flex = ''; cosF.style.overflow = ''; area.style.maxHeight = '';
      if (!f.min) w.style.height = f.h + 'px';
      f.auto = false; f.scrollG = null; desaFinestres(); ajustaZona(zona);
      situaScroll();
    }
    /** Alçada de la part visible en vista compacta: la capçalera dels dies + l'estona ocupada. */
    function alturaCompacta() {
      if (!(compacte && rang)) return 0;
      var capD = gr.querySelector('.horari-dia .horari-cap');
      var gg = gr.querySelector('.ed-graella') || gr, gmin = Number(gg.getAttribute('data-min')), gmax = Number(gg.getAttribute('data-max'));
      return (capD ? capD.offsetHeight : 22) + (Math.min(rang.max, gmax) - Math.max(rang.min, gmin)) * PX_FIN + 6;
    }
    function situaScroll() {
      if (!(compacte && rang)) { area.scrollTop = 0; return; }
      if (f.scrollG != null) { area.scrollTop = f.scrollG; return; }
      var gg = gr.querySelector('.ed-graella') || gr;
      area.scrollTop = Math.max(0, (rang.min - Number(gg.getAttribute('data-min'))) * PX_FIN);
    }
    requestAnimationFrame(function () { if (w.isConnected && !f.auto) situaScroll(); });
    if (f.auto && !f.min) requestAnimationFrame(function () { if (w.isConnected) ajusta(); });
    // Activa (al davant) en clicar-hi; els desplegables de dalt passen a ser d'aquesta finestra
    w.addEventListener('mousedown', function () {
      var zmax = E.fin.reduce(function (m, x) { return Math.max(m, x.z || 0); }, 0);
      if ((f.z || 0) < zmax) { f.z = zmax + 1; w.style.zIndex = 10 + f.z; desaFinestres(); }
      if (E.actiu !== clauQ(q)) { E.actiu = clauQ(q); E.canviActiu = true; }
    }, true);
    w.addEventListener('click', function () { if (E.canviActiu) { E.canviActiu = false; repinta(); } });
    // Moure arrossegant la capçalera
    cap.addEventListener('mousedown', function (ev) {
      if (ev.target.closest('button')) return;
      ev.preventDefault();
      var x0 = ev.clientX, y0 = ev.clientY, fx = f.x, fy = f.y, mogut = false;
      function mou(e) {
        mogut = true;
        f.x = Math.max(0, fx + e.clientX - x0); f.y = Math.max(0, fy + e.clientY - y0);
        w.style.left = f.x + 'px'; w.style.top = f.y + 'px';
        creixLlenc(zona, f.y + (f.min ? 40 : f.h), true);
      }
      function deixaAnar() {
        document.removeEventListener('mousemove', mou); document.removeEventListener('mouseup', deixaAnar);
        if (mogut) { desaFinestres(); ajustaZona(zona); E.canviActiu = false; }
      }
      document.addEventListener('mousemove', mou); document.addEventListener('mouseup', deixaAnar);
    });
    // Canviar de mida: per sota, per la dreta i per la cantonada
    if (!f.min) ['s', 'e', 'se'].forEach(function (dir) {
      var n = el('div', { class: 'ed-fin-mida ed-fin-mida-' + dir, title: dir === 's' ? 'Arrossega per fer-la més alta o més baixa' : dir === 'e' ? 'Arrossega per fer-la més ampla o més estreta' : 'Arrossega per canviar-ne la mida' });
      n.addEventListener('mousedown', function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        var x0 = ev.clientX, y0 = ev.clientY, w0 = f.w, h0 = f.h;
        function mou(e) {
          if (dir !== 's') { f.w = Math.max(240, w0 + e.clientX - x0); w.style.width = f.w + 'px'; }
          if (dir !== 'e') { f.h = Math.max(120, h0 + e.clientY - y0); w.style.height = f.h + 'px'; creixLlenc(zona, f.y + f.h, true); }
        }
        function deixaAnar() { document.removeEventListener('mousemove', mou); document.removeEventListener('mouseup', deixaAnar); desaFinestres(); ajustaZona(zona); }
        document.addEventListener('mousemove', mou); document.addEventListener('mouseup', deixaAnar);
      });
      w.appendChild(n);
    });
    return w;
  }
  /** El llenç només creix (no s'encongeix): l'espai que s'ha obert a sota es manté, també després d'F5. */
  function ajustaZona(zona) {
    var alt = E.fin.reduce(function (m, f) { return Math.max(m, f.y + (f.min ? 40 : f.h)); }, 0);
    // També la mida real de les finestres a la pantalla (poden haver crescut després de calcular-ne l'alçada)
    Array.prototype.forEach.call(zona.querySelectorAll('.ed-finestra'), function (w) { alt = Math.max(alt, w.offsetTop + w.offsetHeight); });
    creixLlenc(zona, alt);
    desaFinestres();
  }
  function creixLlenc(zona, fins, segueix) {
    var cal = Math.ceil(fins + 160);
    if (cal > (E.llenc || 0)) { E.llenc = cal; zona.style.height = cal + 'px'; }
    // si s'arrossega cap avall, la barra de la dreta acompanya
    var vista = zona.parentNode;
    if (segueix && vista && vista.classList && vista.classList.contains('ed-zona-vista')) {
      var baix = fins - vista.scrollTop - vista.clientHeight;
      if (baix > -20) vista.scrollTop += Math.min(40, baix + 20);
    }
  }

  function pinta(arrel, ctx, sel) {
    A = window.App;
    CACHE_G = null;
    carregaFinestres();
    if (!A.estat.pestanyes.Blocs) { arrel.appendChild(el('p', { class: 'avis avis-alerta', text: 'No hi ha la pestanya Blocs.' })); return; }
    var deps = departaments();
    if (!E.dep || !deps.some(function (d) { return d.id === E.dep; })) { var l = limits(); canviaDep(l && l.deps[0] || (deps[0] && deps[0].id) || ''); }
    // El desplegable de dalt (docent / grup / aula) també obre finestres
    var qSel = quiDe(sel);
    if (E.ultimaSel === undefined) E.ultimaSel = qSel.element ? clauQ(qSel) : null;   // en entrar no s'obre res sol
    else if (qSel.element && E.ultimaSel !== clauQ(qSel)) { E.ultimaSel = clauQ(qSel); obreFinestra(qSel); }
    if (!E.actiu || !E.fin.some(function (f) { return clauQ(f) === E.actiu; })) {
      var dalt = E.fin.slice().sort(function (a, b) { return (b.z || 0) - (a.z || 0); })[0];
      E.actiu = dalt ? clauQ(dalt) : null;
    }
    // Finestra activa: és la que fan servir els desplegables de dalt (bloc triat, conflictes, disponibilitat, hores)
    var fa = E.fin.filter(function (f) { return clauQ(f) === E.actiu; })[0];
    var selA = fa ? selDe({ tipus: fa.tipus, element: fa.element }) : sel;
    var clau = selA.tipus + '|' + quiDe(selA).element;
    if (E.clau !== clau) { E.selS = null; E.clau = clau; E.disQui = null; E.modeDis = false; }
    if (!E.disQui) E.disQui = quiDe(selA);
    E.vista = { arrel: arrel, ctx: ctx, sel: selA };
    var meusA = quiDe(selA).element ? entitat(selA) : [];
    if (E.sel && !blocs().some(function (b) { return String(b.ID) === String(E.sel); })) E.sel = null;

    var cont = el('div', { class: 'ed-disposicio ed-ample' });
    arrel.appendChild(cont);
    var esquerra = el('div', { class: 'horari-full ed-full ed-escriptori' });
    cont.appendChild(esquerra);
    var dreta = el('div');
    var barra = el('div', { class: 'ed-barra' }), desplegat = el('div', { class: 'ed-desplegat' });
    // Un sol marc per a la barra de dalt i les pastilles (separades per una línia fina); el desplegable, a sota
    esquerra.appendChild(el('div', { class: 'ed-capcal' }, [barra, pastilles()]));
    esquerra.appendChild(desplegat);
    var vista = el('div', { class: 'ed-zona-vista' }), zona = el('div', { class: 'ed-zona' });
    vista.appendChild(zona); esquerra.appendChild(vista);
    zona.style.height = (E.llenc || 600) + 'px';
    var restaurant = true;          // mentre es torna a posar la barra on era, els moviments no compten
    vista.addEventListener('scroll', function () { if (restaurant) return; E.scrollZona = vista.scrollTop; clearTimeout(E.tScroll); E.tScroll = setTimeout(desaFinestres, 300); });
    E.zonaAmple = esquerra.clientWidth || 1200;
    if (!E.fin.length) zona.appendChild(el('p', { class: 'ed-zona-buida', text: 'Clica una pastilla de grup, de professorat o d\'espai per obrir-ne l\'horari aquí. Pots obrir-ne diverses, moure-les arrossegant la capçalera i canviar-ne la mida per sota, per la dreta o per la cantonada.' }));
    E.fin.slice().sort(function (a, b) { return (a.z || 0) - (b.z || 0); }).forEach(function (f) { zona.appendChild(finestra(f, zona)); });
    ajustaZona(zona);
    if (E.ordenaDespres) { var com = E.ordenaDespres; E.ordenaDespres = false; requestAnimationFrame(function () { requestAnimationFrame(com === 'ventall' ? ventallProfes : ordenaFinestres); }); }
    // Un cop tot dibuixat i ajustat, el llenç s'allarga fins a la finestra de més avall
    setTimeout(function () { if (zona.isConnected) ajustaZona(zona); }, 600);
    setTimeout(function () { if (zona.isConnected) ajustaZona(zona); }, 1500);
    var lloc = E.scrollZona || 0;
    vista.scrollTop = lloc;
    requestAnimationFrame(function () { vista.scrollTop = lloc; requestAnimationFrame(function () { restaurant = false; }); });
    pintaPanell(dreta, selA, meusA, meusA.filter(function (b) { return !teHora(b); }));
    filaDesplegables(barra, desplegat, dreta);
    pintaFitxa(arrel);                       // panell 📋 del docent, si és obert
  }

  /**
   * Fila de desplegables a sobre de l'horari (en lloc del panell de la dreta): els botons de desar sempre visibles
   * i, al costat, Bloc triat · Safata · Conflictes · Disponibilitat · Hores. El desplegable obert empeny l'horari avall.
   * En triar un bloc o una sessió, s'obre sol «Bloc triat».
   */
  function filaDesplegables(barra, desplegat, dreta) {
    var fills = Array.prototype.slice.call(dreta.children);
    var troba = function (cls, no) { return fills.filter(function (n) { return n.classList.contains(cls) && !(no && n.classList.contains(no)); })[0]; };
    var estat = troba('ed-estat');
    var seccions = [
      ['bloc', '🎯 Bloc triat', troba('ed-seleccio')],
      ['conflictes', null, troba('ed-conflictes')],
      // (la disponibilitat es marca a Horari › Desiderates: professorat, grups i aules)
      ['hores', null, troba('ed-hores', 'ed-dispo')]
    ];
    // «Bloc triat» ja no s'obre sol en clicar un bloc (no empeny l'horari avall); s'obre amb el seu botó. Es tanca en desseleccionar.
    var triat = E.sel || E.selS || null;
    if (!triat && E.obert === 'bloc') E.obert = null;
    E.triatAbans = triat;
    E.modeDis = false;
    if (estat) barra.appendChild(estat);
    // Tres botons a la barra de dalt: 🎯 Bloc triat · ⚠️ Conflictes (N) · 📊 N hores pendents
    var nAv = 0, hPend = '0';
    var hC = seccions[1][2] && seccions[1][2].querySelector('h3'), hH = seccions[2][2] && seccions[2][2].querySelector('h3');
    var mC = hC && hC.textContent.match(/\((\d+)\)/); if (mC) nAv = Number(mC[1]);
    var mH = hH && hH.textContent.match(/\(([\d.,]+) h pendents\)/); if (mH) hPend = mH[1];
    seccions[1][1] = (nAv ? '⚠️' : '✓') + ' Conflictes' + (nAv ? ' (' + nAv + ')' : '');
    seccions[2][1] = '📊 ' + hPend + ' hores pendents';
    var pestanyes = el('div', { class: 'ed-desplegables ed-tres' });
    seccions.forEach(function (x) {
      var node = x[2], h3 = node && node.querySelector('h3');
      var text = x[1] || (h3 ? h3.textContent : x[0]);
      var b = el('button', { type: 'button', class: 'ed-despl' + (E.obert === x[0] ? ' obert' : '') + (node ? '' : ' buit') + (x[0] === 'conflictes' && nAv ? ' amb-avis' : '') + (x[0] === 'hores' && hPend !== '0' ? ' amb-pendent' : ''),
        title: node ? (E.obert === x[0] ? 'Plega' : 'Desplega') : (x[0] === 'bloc' ? 'Fes doble clic a un bloc de l\'horari per triar-lo' : '') }, [
        el('span', { text: text }), el('span', { class: 'ed-despl-fletxa', text: E.obert === x[0] ? '▴' : '▾' })]);
      if (!node) b.disabled = true;
      if (x[0] === 'safata') {   // es pot deixar un bloc a sobre del botó per treure'l a la safata, encara que estigui plegada
        b.addEventListener('dragover', function (ev) { if (E.drag) { ev.preventDefault(); b.classList.add('ed-sobre'); } });
        b.addEventListener('dragleave', function () { b.classList.remove('ed-sobre'); });
        b.addEventListener('drop', function (ev) {
          ev.preventDefault(); var id = E.drag; E.drag = null;
          var bb = bloc(id);
          if (bb && teHora(bb)) aplica(id, { Dia: '', Inici: '', Final: '' }, 'Treure ' + bb['Mòdul'] + ' a la safata');
          repinta();
        });
      }
      b.addEventListener('click', function () {
        E.obert = E.obert === x[0] ? null : x[0];
        if (x[0] === 'dispo' && E.obert !== 'dispo' && E.modeDis) { E.modeDis = false; repinta(); return; }
        mostra();
      });
      pestanyes.appendChild(b);
    });
    var lloc = barra.querySelector('.ed-info-lloc');
    if (lloc) lloc.appendChild(pestanyes); else barra.appendChild(pestanyes);
    function mostra() {
      Array.prototype.forEach.call(pestanyes.children, function (b, i) {
        var obert = E.obert === seccions[i][0];
        b.classList.toggle('obert', obert);
        b.querySelector('.ed-despl-fletxa').textContent = obert ? '▴' : '▾';
      });
      desplegat.innerHTML = '';
      var s = seccions.filter(function (x) { return x[0] === E.obert; })[0];
      if (s && s[2]) { desplegat.appendChild(s[2]); desplegat.classList.add('actiu'); } else desplegat.classList.remove('actiu');
    }
    mostra();
  }

  function nomDocent(a) {
    var p = files('Professorat').filter(function (x) { return String(x['Acrònim']) === a; })[0];
    if (p) return [p.Nom, p['Cognom 1'], p['Cognom 2']].filter(Boolean).join(' ');
    return (A.estat.directori || {})[a] || a;
  }

  /**
   * Navegació entre horaris (com a Untis): pestanyes a sobre de l'horari amb el grup, les aules i els altres docents
   * del bloc triat. Clicant-ne una, s'obre aquell horari amb el mateix bloc triat. ◀ ▶ = enrere i endavant.
   */
  function anarA(q, sensHistorial) {
    if (sensHistorial) E.navegant = true;
    if (window.Horari && window.Horari.obreEdicio) window.Horari.obreEdicio(q.tipus, q.element);
    E.navegant = false;
  }
  function apuntaHistorial(q) {
    var h = E.hist || (E.hist = []), act = h[E.histPos];
    if (E.navegant || (act && act.tipus === q.tipus && act.element === q.element)) return;
    h.splice(E.histPos + 1);
    h.push({ tipus: q.tipus, element: q.element });
    if (h.length > 50) h.shift();
    E.histPos = h.length - 1;
  }
  function navegacio(sel) {
    var q = quiDe(sel), h = E.hist || [], pos = E.histPos || 0;
    var barra = el('div', { class: 'ed-nav' });
    var enrere = boto('◀', 'boto-secundari boto-petit ed-nav-fletxa', function () { E.histPos = pos - 1; anarA(h[pos - 1], true); },
      pos > 0 ? 'Enrere: ' + h[pos - 1].tipus + ' ' + h[pos - 1].element : 'Enrere');
    var endavant = boto('▶', 'boto-secundari boto-petit ed-nav-fletxa', function () { E.histPos = pos + 1; anarA(h[pos + 1], true); },
      pos < h.length - 1 ? 'Endavant: ' + h[pos + 1].tipus + ' ' + h[pos + 1].element : 'Endavant');
    enrere.disabled = pos <= 0; endavant.disabled = pos >= h.length - 1;
    barra.appendChild(el('span', { class: 'ed-nav-fletxes' }, [enrere, endavant]));
    var ICONA = { Docent: '👤', Grup: '👥', Aula: '🚪' };
    function pestanya(p, actiu) {
      var t = el('button', { type: 'button', class: 'ed-nav-pest' + (actiu ? ' actiu' : ''), title: actiu ? 'Horari que estàs veient' : 'Obre l\'horari ' + (p.tipus === 'Aula' ? 'de l\'aula ' : p.tipus === 'Grup' ? 'del grup ' : 'de ') + p.element },
        [el('span', { class: 'ed-nav-tipus', text: ICONA[p.tipus] + ' ' + p.tipus }), el('strong', { text: p.element })]);
      if (!actiu) t.addEventListener('click', function () { anarA(p); });
      return t;
    }
    var pest = el('div', { class: 'ed-nav-pestanyes' }, [pestanya(q, true)]);
    var b = E.sel ? bloc(E.sel) : null;
    if (b) {
      var llistaP = [];
      if (b.Grup) llistaP.push({ tipus: 'Grup', element: String(b.Grup) });
      espaisDe(b).forEach(function (a) { llistaP.push({ tipus: 'Aula', element: a }); });
      docents(b).forEach(function (a) { llistaP.push({ tipus: 'Docent', element: a }); });
      var vistos = {};
      vistos[q.tipus + '|' + q.element] = true;
      llistaP.forEach(function (p) { var k = p.tipus + '|' + p.element; if (vistos[k]) return; vistos[k] = true; pest.appendChild(pestanya(p, false)); });
      pest.appendChild(el('span', { class: 'ed-nav-info', text: 'del bloc ' + b['Mòdul'] + ' · ' + b.Grup }));
    } else {
      pest.appendChild(el('span', { class: 'ed-nav-info', text: 'Fes doble clic a un bloc per veure aquí l\'horari del seu grup, de les seves aules i dels altres docents.' }));
    }
    barra.appendChild(pest);
    return barra;
  }

  function graella(sel, ambHora, M, nomesXarxes, rang) {
    var G = graelles(), xarxes = nomesXarxes || M.concat(['tarda']);
    if (sel && sel.tipus === 'edita-grup' && tardaH(sel.grup)) G = Object.assign({}, G, { tarda: G.tardaH });
    var min = Infinity, max = -Infinity;
    xarxes.forEach(function (x) { G[x].forEach(function (f) { min = Math.min(min, f.ini); max = Math.max(max, f.fi); }); });
    ambHora.forEach(function (b) { min = Math.min(min, minuts(b.Inici)); max = Math.max(max, minuts(b.Final)); });
    min = Math.floor(min / 60) * 60; max = Math.ceil(max / 60) * 60;
    if (rang && rang.max > rang.min) { min = Math.max(min, Math.floor(rang.min / 60) * 60); max = Math.min(max, Math.ceil(rang.max / 60) * 60); }
    var alt = (max - min) * PX, partit = M.length > 1;
    function horitzontal(x) { return x === 'tarda' || !partit ? [0, 100] : x === 'fp' ? [0, 50] : [50, 50]; }

    var dis = E.modeDis;
    // Les marques (D G A, franges recomanades…) només surten a la finestra on s'ha clicat el bloc
    var potMoureSel = E.sel && bloc(E.sel) && delMeu(bloc(E.sel)) && marcaAqui();
    var g = el('div', { class: 'horari-graella ed-graella' + (potMoureSel && !E.modeDis ? ' triant' : '') + (dis ? ' mode-dis' : ''), 'data-min': String(min), 'data-max': String(max) });
    // Desiderates que es mostren: les de l'element que s'està marcant, o les del docent / grup de la vista
    var quiDis = dis ? E.disQui : quiDe(sel);
    var eix = el('div', { class: 'horari-eix' }, [el('div', { class: 'horari-cap' })]);
    var cosEix = el('div', { class: 'horari-cos' }); cosEix.style.height = alt + 'px';
    for (var t = min; t <= max; t += 60) { var e = el('span', { class: 'horari-hora', text: hora(t) }); e.style.top = (t - min) * PX + 'px'; cosEix.appendChild(e); }
    eix.appendChild(cosEix); g.appendChild(eix);

    var seleccionat = potMoureSel ? bloc(E.sel) : null;
    DIES.forEach(function (dia) {
      var cap = el('div', { class: 'horari-cap' }, [dia]);
      if (partit) cap.appendChild(el('div', { class: 'ed-subcap' }, [el('span', { text: 'FP' }), el('span', { text: 'ESO/BAT' })]));
      var col = el('div', { class: 'horari-dia' }, [cap]);
      var cos = el('div', { class: 'horari-cos' }); cos.style.height = alt + 'px';
      // Caselles (franges on es pot deixar un bloc)
      xarxes.forEach(function (x) {
        var h = horitzontal(x);
        G[x].forEach(function (f, k) {
          if (f.ini < min || f.fi > max) return;                // vista compacta: franges fora de l'estona ocupada
          var c = el('div', { class: 'ed-cel', 'data-dia': dia, 'data-xarxa': x, 'data-k': String(k), title: dia + ' ' + hora(f.ini) + '–' + hora(f.fi) });
          // Mateixa geometria que els blocs (caixaBloc): el marc de color queda just al voltant del bloc
          c.style.top = (f.ini - min) * PX + 1 + 'px'; c.style.height = (f.fi - f.ini) * PX - 3 + 'px';
          // Franja dins un bloc de més d'una hora: el marc no talla el bloc (s'obre per dalt i/o per baix)
          var tapa = ambHora.filter(function (b) { return b.Dia === dia && (minuts(b.Inici) >= 15 * 60 ? 'tarda' : xarxaMati(b)) === x && minuts(b.Inici) <= f.ini && minuts(b.Final) >= f.fi; })[0];
          if (tapa) {
            var seg = G[x][k + 1], ant = G[x][k - 1];
            if (minuts(tapa.Final) > f.fi && seg && seg.ini === f.fi) { c.classList.add('ed-obert-baix'); c.style.height = (f.fi - f.ini) * PX + 'px'; }
            if (minuts(tapa.Inici) < f.ini && ant && ant.fi === f.ini) { c.classList.add('ed-obert-dalt'); c.style.top = (f.ini - min) * PX - 2 + 'px'; c.style.height = parseFloat(c.style.height) + 3 + 'px'; }
          }
          c.style.left = 'calc(' + h[0] + '% + 2px)'; c.style.width = 'calc(' + h[1] + '% - 4px)';
          c.appendChild(el('span', { class: 'ed-cel-hora', text: hora(f.ini) }));
          c._base = c.title;
          if (seleccionat) marcaCela(c, seleccionat);
          c.addEventListener('dragover', function (ev) { if (E.drag && !c.classList.contains('ed-no') && dinsOrigen(c)) { ev.preventDefault(); marcaSobre(c, dia, x, k); } });
          c.addEventListener('dragleave', function () { Array.prototype.forEach.call(c.parentNode.querySelectorAll('.ed-cel.ed-sobre'), function (o) { o.classList.remove('ed-sobre'); }); });
          c.addEventListener('drop', function (ev) { ev.preventDefault(); if (!dinsOrigen(c)) return; var id = E.drag; E.drag = null; deixa(id, dia, x, k); });
          var ds = desideratesDe(quiDis.tipus, [quiDis.element], dia, f.ini, f.fi)[0];
          if (ds) {
            var no = esNoDis(ds);
            c.classList.add(no ? 'ed-des-no' : 'ed-des-pref');
            c.appendChild(el('span', { class: 'ed-des', text: (no ? '🚫 ' : '⚠ ') + (dis ? ds.Nivell : ''), title: quiDis.element + ': ' + ds.Nivell + (ds.Motiu ? ' · ' + ds.Motiu : '') }));
            c._base = c.title += '\n' + (no ? '🚫 ' : '⚠ ') + quiDis.element + ': ' + ds.Nivell;
          }
          c.addEventListener('click', function () {
            if (dis) {                                          // marcar disponibilitat
              var act = desideratesDe(E.disQui.tipus, [E.disQui.element], dia, f.ini, f.fi)[0];
              posaDis(E.disQui.tipus, E.disQui.element, dia, f.ini, f.fi, act && act.Nivell === E.disNivell && minuts(act.Inici) === f.ini ? null : E.disNivell);
              repinta(); return;
            }
            if (E.selS && E.selSSafata) { deixaSessio(E.selS, dia, x, k); E.selSSafata = false; return; }
            if (E.sel && !c.classList.contains('ed-no')) deixa(E.sel, dia, x, k);
          });
          cos.appendChild(c);
        });
      });
      // Sessions fixes (guàrdies, reunions, tutoria…) com a referència
      var fixes = files('Altres sessions').map(efS).filter(function (s) {
        if (s.Dia !== dia || minuts(s.Inici) == null) return false;
        return sessioDe(s, sel);
      });
      var items = ambHora.filter(function (b) { return b.Dia === dia; }).map(function (b) {
        return { b: b, ini: minuts(b.Inici), fi: minuts(b.Final), x: minuts(b.Inici) >= 15 * 60 ? 'tarda' : xarxaMati(b) };
      }).concat(fixes.map(function (s) {
        var i = minuts(s.Inici);
        return { s: s, ini: i, fi: minuts(s.Final), x: i >= 15 * 60 ? 'tarda' : (i % 30 === 0 && minuts(s.Final) % 30 === 0 ? 'fp' : 'eso') };
      }));
      // carrils per columna
      ['fp', 'eso', 'tarda'].forEach(function (x) {
        var v = items.filter(function (it) { return (partit || x === 'tarda' ? it.x === x : it.x !== 'tarda'); });
        v.sort(function (a, b) { return a.ini - b.ini || b.fi - a.fi; });
        var grup = [], fiG = -1;
        function tanca() { var lanes = []; grup.forEach(function (it) { var i = 0; while (lanes[i] != null && lanes[i] > it.ini) i++; lanes[i] = it.fi; it.carril = i; }); grup.forEach(function (it) { it.carrils = lanes.length; }); grup = []; }
        v.forEach(function (it) { if (grup.length && it.ini >= fiG) tanca(); grup.push(it); fiG = grup.length === 1 ? it.fi : Math.max(fiG, it.fi); });
        if (grup.length) tanca();
        if (!partit && x === 'eso') return;
        v.forEach(function (it) {
          var h = horitzontal(it.x === 'tarda' ? 'tarda' : (partit ? it.x : 'fp'));
          var w = h[1] / (it.carrils || 1), left = h[0] + w * (it.carril || 0);
          if (it.b) trossos(it.b).forEach(function (t, i) { cos.appendChild(caixaBloc(it.b, sel, min, left, w, t, i)); });
          else cos.appendChild(caixaFixa(it.s, min, left, w));
        });
      });
      col.appendChild(cos); g.appendChild(col);
    });
    return el('div', { class: 'horari-marc' }, [g]);
  }

  /* ================= Disponibilitat i franges recomanades (fase 2) ================= */
  var ORDRE_G = { ok: 0, baixa: 1, mitjana: 2, alta: 3 };
  /** Pitjor gravetat per dimensió: D = docent(s), G = grup (alumnat), A = aula. */
  function perDimensio(cf) {
    var r = { D: 'ok', G: 'ok', A: 'ok' };
    var dim = { docent: 'D', sessio: 'D', carrega: 'D', 'des-D': 'D', grup: 'G', torn: 'G', pedagogia: 'G', seguit: 'G', 'des-G': 'G', aula: 'A', 'des-A': 'A' };
    cf.forEach(function (z) { var d = dim[z.tipus]; if (d && ORDRE_G[z.gravetat] > ORDRE_G[r[d]]) r[d] = z.gravetat; });
    return r;
  }
  /** Minuts de forat entre activitats d'un mateix torn (sense comptar els patis, de 30 min o menys). */
  function forats(intervals) {
    var v = intervals.slice().sort(function (a, b) { return a[0] - b[0]; }), tot = 0, fi = null;
    v.forEach(function (x) {
      if (fi !== null && x[0] > fi && (x[0] < 15 * 60) === (fi <= 15 * 60)) { var g = x[0] - fi; if (g > 30) tot += g; }
      fi = fi === null ? x[1] : Math.max(fi, x[1]);
    });
    return tot;
  }
  /** Activitat d'un dia per a un docent o un grup (sense comptar el bloc b). */
  function activitatDia(b, dia, qui, esGrup) {
    var out = [];
    blocs().forEach(function (o) {
      if (String(o.ID) === String(b.ID) || !teHora(o) || o.Dia !== dia) return;
      if (esGrup ? String(o.Grup) === qui : docents(o).indexOf(qui) >= 0) out.push([minuts(o.Inici), minuts(o.Final)]);
    });
    files('Altres sessions').map(efS).forEach(function (s) {
      if (s.Dia !== dia || minuts(s.Inici) == null || (E.ses[s.ID] || {}).esborra) return;
      if (esGrup ? String(s.Grup) === qui : String(s.Docent) === qui) out.push([minuts(s.Inici), minuts(s.Final)]);
    });
    return out;
  }
  /**
   * Puntuació d'una posició sense conflictes greus (més alta = millor): es penalitzen els avisos lleus,
   * els forats que es creen al docent i al grup, i venir un dia que no tenia res; es premia omplir forats.
   */
  function puntuacio(b, pos, cf) {
    var p = 100 - 30 * cf.length;
    var quins = docents(b).map(function (a) { return [a, false]; }).concat([[String(b.Grup), true]]);
    quins.forEach(function (q) {
      var act = activitatDia(b, pos.Dia, q[0], q[1]);
      var abans = forats(act), despres = forats(act.concat([[pos.ini, pos.fi]]));
      p -= (despres - abans) * 0.25;                       // forat nou: resta; forat omplert: suma
      if (!act.length && !q[1]) p -= 8;                     // el docent hauria de venir un dia que no tenia res
      if (act.some(function (x) { return x[1] === pos.ini || x[0] === pos.fi; })) p += 4;   // enganxat a una altra activitat
    });
    return Math.round(p * 10) / 10;
  }
  var CACHE_REC = null;
  /** Totes les posicions possibles d'un bloc, amb conflictes i puntuació; les millors primer. */
  function recomanacions(b) {
    var clau = b.ID + '|' + JSON.stringify(E.esborrany) + '|' + JSON.stringify(E.ses);
    if (CACHE_REC && CACHE_REC.clau === clau) return CACHE_REC;
    var G = graelles(), llista = [], mapa = {}, actual = posActual(b);
    [xarxaMati(b), 'tarda'].forEach(function (x) {
      DIES.forEach(function (dia) {
        (G[x] || []).forEach(function (f, k) {
          var pos = posicio(b, dia, x, k);
          if (!pos) return;
          var cf = conflictes(b, pos), niv = pitjor(cf);
          var r = { dia: dia, x: x, k: k, pos: pos, cf: cf, niv: niv, dims: perDimensio(cf),
            actual: !!(actual && actual.Dia === dia && actual.ini === pos.ini) };
          if (niv === 'ok' || niv === 'baixa') { r.punts = puntuacio(b, pos, cf); llista.push(r); }
          mapa[dia + '|' + x + '|' + k] = r;
        });
      });
    });
    llista.sort(function (a, c) { return c.punts - a.punts; });
    llista.filter(function (r) { return !r.actual; }).slice(0, 3).forEach(function (r, i) { r.rang = i + 1; });
    CACHE_REC = { clau: clau, llista: llista, mapa: mapa };
    return CACHE_REC;
  }

  /* ================= Intercanvis (fase 3) ================= */
  /** Executa fn amb uns canvis provisionals a l'esborrany (sense tocar res de debò). */
  function simula(canvis, fn) {
    var copia = E.esborrany, cache = CACHE_REC;
    E.esborrany = JSON.parse(JSON.stringify(copia));
    canvis.forEach(function (c) { E.esborrany[c.id] = Object.assign({}, E.esborrany[c.id] || {}, c.canvi); });
    CACHE_REC = null;
    try { return fn(); } finally { E.esborrany = copia; CACHE_REC = cache; }
  }
  function canviPos(pos) { return { Dia: pos.Dia, Inici: pos.Inici, Final: pos.Final }; }
  /** Posició d'un bloc o en una franja on comença un altre (mateixa hora d'inici). */
  function posA(o, dia, ini) {
    var xo = ini >= 15 * 60 ? 'tarda' : xarxaMati(o), seq = graelles()[xo] || [];
    var k = seq.map(function (f) { return f.ini; }).indexOf(ini);
    return k >= 0 ? posicio(o, dia, xo, k) : null;
  }
  /** Intercanvis directes possibles per al bloc b amb altres blocs del mateix docent o grup (tots dos queden bé). */
  function intercanvisPossibles(b, candidats) {
    var pb = posActual(b); if (!pb || noMovible(b)) return [];
    var out = [];
    candidats.forEach(function (o) {
      if (String(o.ID) === String(b.ID) || !teHora(o) || noMovible(o)) return;
      var po = posActual(o);
      if (po.Dia === pb.Dia && po.ini === pb.ini) return;
      var nb = posA(b, po.Dia, po.ini), no = posA(o, pb.Dia, pb.ini);
      if (!nb || !no) return;
      var r = simula([{ id: b.ID, canvi: canviPos(nb) }, { id: o.ID, canvi: canviPos(no) }], function () {
        return { cb: conflictes(b, nb), co: conflictes(o, no) };
      });
      var niv = pitjor(r.cb.concat(r.co));
      if (niv === 'ok' || niv === 'baixa') out.push({ o: o, nb: nb, no: no, niv: niv, n: r.cb.length + r.co.length });
    });
    out.sort(function (x, y) { return x.n - y.n; });
    return out;
  }
  /** Intercanvi en cadena: col·loca b a pos i busca la millor franja lliure per a cada bloc que hi molesta. */
  function cadena(b, pos, molesten) {
    if (!molesten.length || molesten.length > 3 || molesten.some(noMovible)) return null;
    var canvis = [{ id: b.ID, canvi: canviPos(pos) }], passos = [];
    for (var i = 0; i < molesten.length; i++) {
      var o = molesten[i];
      var millor = simula(canvis.concat([{ id: o.ID, canvi: { Dia: '', Inici: '', Final: '' } }]), function () {
        return recomanacions(o).llista.filter(function (r) { return !(r.dia === pos.Dia && r.pos.ini < pos.fi && r.pos.fi > pos.ini); })[0];
      });
      if (!millor) return null;
      canvis.push({ id: o.ID, canvi: canviPos(millor.pos) });
      passos.push({ o: o, pos: millor.pos, niv: millor.niv });
    }
    // comprovació final amb tots els canvis a la vegada
    var tot = simula(canvis, function () {
      var cf = conflictes(b, pos);
      passos.forEach(function (p) { cf = cf.concat(conflictes(p.o, p.pos)); });
      return cf;
    });
    var niv = pitjor(tot);
    if (niv !== 'ok' && niv !== 'baixa') return null;
    return { canvis: canvis, passos: passos, niv: niv };
  }

  /** Pinta una casella segons el que passaria si s'hi deixés el bloc obj. */
  /** En arrossegar un bloc de 2 o 3 hores per sobre d'una franja, s'assenyalen totes les franges que ocuparia. */
  function marcaSobre(c, dia, x, k) {
    var id = String(E.drag || ''), b = /^S:/.test(id) ? null : bloc(id), pos = b ? posicio(b, dia, x, k) : null;
    var seq = b ? seqDe(b, x) : graelles()[x];
    Array.prototype.forEach.call(c.parentNode.querySelectorAll('.ed-cel'), function (o) {
      var f = o.getAttribute('data-xarxa') === x ? (seq || [])[Number(o.getAttribute('data-k'))] : null;
      var dins = o === c || (pos && f && f.ini < pos.fi && f.fi > pos.ini);
      o.classList.toggle('ed-sobre', !!dins);
    });
  }
  function marcaCela(c, obj) {
    var dia = c.getAttribute('data-dia'), x = c.getAttribute('data-xarxa'), k = Number(c.getAttribute('data-k'));
    c.classList.remove('ed-no', 'ed-ok', 'ed-baixa', 'ed-mitjana', 'ed-alta', 'ed-actual', 'ed-sobre', 'ed-top');
    c.title = c._base || c.title;
    Array.prototype.forEach.call(c.querySelectorAll('.ed-disp, .ed-rang'), function (n) { n.remove(); });
    if (!obj) return;
    var pos = posicio(obj, dia, x, k);
    if ((x !== 'tarda' && x !== xarxaMati(obj)) || !pos) { c.classList.add('ed-no'); return; }
    var r = recomanacions(obj).mapa[dia + '|' + x + '|' + k];
    var cf = r ? r.cf : conflictes(obj, pos), dims = r ? r.dims : perDimensio(cf);
    c.classList.add('ed-' + pitjor(cf));
    // Disponibilitat per separat: docent, grup i aula
    var noms = { D: 'Docent', G: 'Grup', A: 'Aula' };
    c.appendChild(el('span', { class: 'ed-disp' }, ['D', 'G', 'A'].map(function (d) {
      return el('span', { class: 'ed-dot ' + dims[d], text: d, title: noms[d] + ': ' + (dims[d] === 'ok' ? 'lliure' : GRAVETAT[dims[d]].text.toLowerCase()) });
    })));
    if (r && r.rang) { c.classList.add('ed-top'); c.appendChild(el('span', { class: 'ed-rang', text: '★' + r.rang, title: 'Franja recomanada núm. ' + r.rang })); }
    if (cf.length) c.title += '\n' + cf.map(function (z) { return GRAVETAT[z.gravetat].icona + ' ' + z.text; }).join('\n');
    if (r && r.punts != null) c.title += '\nPuntuació: ' + r.punts;
    if (r && r.actual) c.classList.add('ed-actual');
  }
  function iniciaArrossegament(id, ev) {
    E.drag = id;
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', id); } catch (e) { /* IE */ }
    var obj = bloc(id);
    // Només dins la finestra d'origen: els blocs no es poden passar d'una finestra a una altra
    var arrel = (ev.target && ev.target.closest && ev.target.closest('.ed-finestra')) || document;
    E.dragArrel = arrel;
    setTimeout(function () {                                   // sense tornar a pintar: no es pot treure l'element que s'arrossega
      Array.prototype.forEach.call(arrel.querySelectorAll('.ed-graella'), function (g) { g.classList.add('arrossegant'); });
      Array.prototype.forEach.call(arrel.querySelectorAll('.ed-cel'), function (c) { marcaCela(c, obj); });
      Array.prototype.forEach.call(arrel.querySelectorAll('.ed-safata'), function (sf) { sf.classList.add('diana'); });
    }, 0);
  }
  /** Es pot deixar aquí el bloc que s'arrossega? (només a la mateixa finestra d'on surt) */
  function dinsOrigen(node) { return !E.dragArrel || E.dragArrel === document || E.dragArrel.contains(node); }
  /** Sessió de la safata (o ja posada) deixada en una franja: ocupa aquella franja sencera. */
  function deixaSessio(id, dia, xarxa, k) {
    var s = sessio(id), f = (graelles()[xarxa] || [])[k];
    if (!s || !f) return;
    if (esFix(s) && teHora(s) && s.Tipus !== 'Reunió') { A.toast('🔒 Aquesta sessió està fixada: desfixa-la per moure-la.', 'error'); return; }
    // Una sessió que ja tenia hora conserva la seva durada (una reunió de 2 h 45 min continua sent-ho)
    var dur = teHora(s) ? minuts(s.Final) - minuts(s.Inici) : f.fi - f.ini;
    var nou = { Dia: dia, Inici: hora(f.ini), Final: hora(f.ini + dur) };
    if (s.Dia === nou.Dia && minuts(s.Inici) === f.ini) { E.selS = null; repinta(); return; }
    if (s.Tipus === 'Reunió') {
      // Reunió amb més persones: la mateixa reunió (codi, dia i hora) la tenen altres docents
      var altres = files('Altres sessions').map(efS).filter(function (x) {
        return x.ID !== s.ID && x.Actiu !== false && !(E.ses[x.ID] || {}).esborra && String(x.Codi) === String(s.Codi)
          && x.Dia === s.Dia && minuts(x.Inici) === minuts(s.Inici) && minuts(x.Final) === minuts(s.Final);
      });
      if (altres.length) {
        var noMeves = altres.filter(function (x) { return !sessioMeva(x); });
        var noms = altres.map(function (x) { return x.Docent || x.Grup; }).filter(Boolean).sort();
        var mouTots = function (tots) {
          var d = instantania(); d.desc = 'Moure la reunió ' + s.Codi + ' a ' + dia + ' ' + nou.Inici; E.desfer.push(d);
          [s].concat(tots ? altres.filter(sessioMeva) : []).forEach(function (x) {
            var o = sessioOriginal(x.ID), c = Object.assign({}, E.ses[x.ID] || {}, nou);
            ['Dia', 'Inici', 'Final'].forEach(function (k) { if (o && String(o[k] == null ? '' : o[k]) === String(c[k])) delete c[k]; });
            if (Object.keys(c).length) E.ses[x.ID] = c; else delete E.ses[x.ID];
          });
          E.selS = null; E.sel = null; repinta();
        };
        obreModal('🔒 Moure la reunió ' + (s.Codi || ''), [
          el('p', { text: 'Aquesta reunió (' + s.Dia + ' ' + s.Inici + '–' + s.Final + ') la tenen ' + (altres.length + 1) + ' persones: ' + [s.Docent || s.Grup].concat(noms).join(', ') + '.' }),
          el('p', { text: 'Si la mous a ' + dia + ' ' + nou.Inici + '–' + nou.Final + ', també es mou per a totes les altres persones.' }),
          noMeves.length ? el('p', { class: 'avis avis-alerta', text: noMeves.length + ' d\'aquestes persones no són del teu departament i no les pots moure: ' + noMeves.map(function (x) { return x.Docent || x.Grup; }).join(', ') + '. Parla-ho amb direcció.' }) : null
        ].filter(Boolean), [
          opcio('Mou tota la reunió', 'Per a les ' + (altres.length - noMeves.length + 1) + ' persones', 'bona', function () { mouTots(true); }),
          opcio('Només per a ' + (s.Docent || s.Grup), 'Les altres persones la mantenen on és', '', function () { mouTots(false); }),
          opcio('Cancel·la', '', 'neutra', function () { })
        ]);
        return;
      }
    }
    aplicaSessio(id, nou, 'Posar ' + (s.Codi || 'la sessió') + ' a ' + dia + ' ' + nou.Inici);
    E.selS = null; E.sel = null; repinta();
  }
  function iniciaArrossegamentSessio(id, ev) {
    E.drag = 'S:' + id;
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', 'S:' + id); } catch (e) { /* IE */ }
    var arrel = (ev.target && ev.target.closest && ev.target.closest('.ed-finestra')) || document;
    E.dragArrel = arrel;
    setTimeout(function () { Array.prototype.forEach.call(arrel.querySelectorAll('.ed-graella'), function (g) { g.classList.add('arrossegant'); }); }, 0);
  }
  function acabaArrossegament() { E.dragArrel = null; if (E.drag !== null) { E.drag = null; repinta(); } }

  function colorBloc(b) {
    var s = String(b['Mòdul']), h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return { fons: 'hsl(' + h + ',75%,93%)', vora: 'hsl(' + h + ',55%,50%)', text: 'hsl(' + h + ',55%,25%)' };
  }

  /** Trossos visibles d'un bloc (es parteix als patis segons la seva graella). */
  function trossos(b) {
    var ini = minuts(b.Inici), fi = minuts(b.Final), seq = graelles()[xarxaActual(b)] || [];
    var dins = seq.filter(function (f) { return f.ini >= ini && f.fi <= fi; });
    if (!dins.length) return [{ ini: ini, fi: fi }];
    var out = [];
    dins.forEach(function (f) { var p = out[out.length - 1]; if (p && p.fi === f.ini) p.fi = f.fi; else out.push({ ini: f.ini, fi: f.fi }); });
    out[0].ini = Math.min(out[0].ini, ini); out[out.length - 1].fi = Math.max(out[out.length - 1].fi, fi);
    return out;
  }
  function caixaBloc(b, sel, min, left, w, tros, nTros) {
    var ini = tros ? tros.ini : minuts(b.Inici), fi = tros ? tros.fi : minuts(b.Final), c = colorBloc(b);
    var cf = conflictes(b, posActual(b)), niv = pitjor(cf);
    var fix = esFix(b), aliè = !delMeu(b);
    var fk = E.pintantFin || null;
    var d = el('div', { class: 'ed-bloc nivell-' + niv + (E.esborrany[b.ID] ? ' modificat' : '') + (E.sel === b.ID && marcaAqui() ? ' seleccionat' : '') + (E.ressalta === b.ID && /^Docent\|/.test(fk || '') ? ' ressaltat' : '') + (fix || aliè ? ' fix' : '') + (aliè ? ' alie' : ''), draggable: fix || aliè ? 'false' : 'true', tabindex: '0' });
    if (aliè) d.appendChild(el('span', { class: 'ed-cadenat', text: esFixAdmin(b) ? '🔐' : fix ? '🔒' : '👁', title: 'D\'un altre departament: només consulta' + (fix ? ' (fixat)' : '') }));
    else d.appendChild(candau(nivellFix(b.Fix), true, function () { var v = seguentFix(b); if (v === null) return; aplica(b.ID, { Fix: v }, descFix(v, b['Mòdul'])); repinta(); }));
    d.style.top = (ini - min) * PX + 1 + 'px'; d.style.height = Math.max((fi - ini) * PX - 3, 16) + 'px';
    d.style.left = 'calc(' + left + '% + 2px)'; d.style.width = 'calc(' + w + '% - 4px)';
    d.style.background = c.fons; d.style.borderColor = c.vora; d.style.color = c.text;
    var sub = subBloc(b, sel);
    // Inici a dalt i final a baix (com a la vista Horari)
    var alt = (fi - ini) * PX;
    if (alt < 30) d.classList.add('compacte');
    if (alt < (E.pintantFin ? 30 : 44)) d.classList.add('sense-aula');   // a les finestres hi cap en 3 línies juntes
    d.appendChild(el('span', { class: 'ed-h-ini', text: hora(ini) + 'h' + (nTros ? ' ↳' : '') }));
    d.appendChild(el('span', { class: 'ed-h-fi', text: hora(fi) + 'h' }));
    var aules = espaisDe(b).join(' · ');
    d.appendChild(el('div', { class: 'ed-bloc-cos' }, [
      el('strong', { class: 'ed-bloc-codi', text: b['Mòdul'] + (duesParts(b) && b['Mòdul 2'] && b['Mòdul 2'] !== b['Mòdul'] ? (b.Modalitat === 'Quadrimestral' ? ' ◐ ' : ' / ') + b['Mòdul 2'] : '') }),
      el('span', { class: 'ed-bloc-sub', text: sub }),
      aules ? el('span', { class: 'ed-bloc-aula', text: '🚪 ' + aules }) : null]));
    if (niv !== 'ok' && !nTros) d.appendChild(el('span', { class: 'ed-bloc-avis', text: GRAVETAT[niv].icona }));
    d.title = [b.ID + ' · ' + b.Grup + ' · ' + b['Mòdul'] + ' · ' + fmt(num(b.Durada)) + ' h · ' + (b.Modalitat || 'Sol'),
      'Docents: ' + (docents(b).join(', ') || '—'), aules ? 'Aula: ' + aules : '']
      .concat(cf.map(function (z) { return GRAVETAT[z.gravetat].icona + ' ' + z.text; })).filter(Boolean).join('\n');
    d.addEventListener('dragstart', function (ev) { iniciaArrossegament(b.ID, ev); });
    d.addEventListener('dragend', acabaArrossegament);
    // Marcar un bloc: doble clic (un sol clic no fa res; per moure'l, s'arrossega amb el botó esquerre premut)
    d.addEventListener('click', function (ev) { ev.stopPropagation(); });
    d.addEventListener('dblclick', function (ev) { ev.stopPropagation(); ev.preventDefault(); E.ressalta = null; E.sel = E.sel === b.ID && E.selFin === fk ? null : b.ID; E.selFin = fk; E.selS = null; repinta(); });
    d.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); E.sel = E.sel === b.ID && E.selFin === fk ? null : b.ID; E.selFin = fk; repinta(); } });
    return d;
  }
  function caixaFixa(s, min, left, w) {
    var ini = minuts(s.Inici), fi = minuts(s.Final), c = E.ses[s.ID] || {};
    var d = el('div', { class: 'ed-fixa' + (c.esborra ? ' esborrada' : '') + (Object.keys(c).length ? ' modificat' : '') + (E.selS === s.ID ? ' seleccionat' : ''),
      tabindex: '0', title: (s.Codi || '') + ' · ' + (s.Nom || s.Tipus || '') + (s.Docent ? '\nDocent: ' + s.Docent : '') + (s.Grup ? '\nGrup: ' + s.Grup : '') + (s.Espai ? '\nAula: ' + s.Espai : '') + '\nArrossega-la per moure-la, o fes-hi doble clic per marcar-la (esborrar-la, fixar-la o canviar-la d\'hora)' }, [
      el('span', { class: 'ed-bloc-hora', text: s.Inici }), el('span', { class: 'ed-fixa-codi', text: (c.esborra ? '🗑 ' : '') + nomSessio(s) })]);
    // Qui i on: el docent (o el grup, a la finestra d'un docent) i l'aula
    var aDocent = /^Docent\|/.test(E.pintantFin || '');
    var qui = aDocent ? (s.Grup || '') : (s.Docent || '');
    if (qui) d.appendChild(el('span', { class: 'ed-fixa-qui', text: qui }));
    if (s.Espai) d.appendChild(el('span', { class: 'ed-fixa-aula', text: '🚪 ' + String(s.Espai).split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean).join(' · ') }));
    var fixS = esFix(s);
    if (fixS) d.classList.add('fix');
    if (E.ressaltaS && E.ressaltaS.indexOf(s.ID) >= 0 && /^Docent\|/.test(E.pintantFin || '')) d.classList.add('ressaltat');
    if (s.Tipus === 'Tutoria') {                                // la tutoria es veu com un bloc de mòdul, amb el color del grup
      var ct = A.color(s.Grup || s.Docent || '');
      d.classList.add('ed-fixa-tutoria'); d.style.background = ct.fons; d.style.borderColor = ct.vora; d.style.color = ct.text;
    }
    if (s.Tipus === 'Reunió') d.appendChild(candau(true, false));      // el motor no les mou mai; a mà, sí (amb avís)
    else if (!c.esborra && sessioMeva(s) && sesFixable(s)) d.appendChild(candau(nivellFix(s.Fix), true, function () { var v = seguentFix(s); if (v === null) return; aplicaSessio(s.ID, { Fix: v }, descFix(v, s.Codi || 'la sessió')); repinta(); }));
    // Es pot moure com un bloc: arrossegant-la, o clicant-la i després clicant una franja (si és teva i no està fixada)
    var movible = !c.esborra && sessioMeva(s) && (!fixS || s.Tipus === 'Reunió');
    function tria(ev) { ev.stopPropagation(); var t = E.selS !== s.ID; E.selS = t ? s.ID : null; E.selSSafata = t && movible; E.sel = null; repinta(); }
    if (movible) {
      d.setAttribute('draggable', 'true');
      d.addEventListener('dragstart', function (ev) { iniciaArrossegamentSessio(s.ID, ev); });
      d.addEventListener('dragend', acabaArrossegament);
    }
    d.addEventListener('click', function (ev) { ev.stopPropagation(); });
    d.addEventListener('dblclick', function (ev) { ev.preventDefault(); tria(ev); });
    d.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); tria(ev); } });
    d.style.top = (ini - min) * PX + 1 + 'px'; d.style.height = Math.max((fi - ini) * PX - 3, 12) + 'px';
    d.style.left = 'calc(' + left + '% + 2px)'; d.style.width = 'calc(' + w + '% - 4px)';
    return d;
  }

  /* ================= Panell lateral ================= */
  function pintaPanell(dreta, sel, meus, safata) {
    // Canvis pendents
    var n = nCanvis();
    if (n && !E.primerCanvi) E.primerCanvi = Date.now();          // per a l'avís de «fa estona que no deses»
    if (!n) E.primerCanvi = null;
    var bDesfes = boto('↺ Desfés', 'boto-secundari boto-petit', desfes, E.desfer.length ? 'Desfés: ' + (E.desfer[E.desfer.length - 1].desc || 'darrer canvi') : 'Res a desfer');
    bDesfes.disabled = !E.desfer.length;
    var potRefer = (E.refer || []).length && E.refer[E.refer.length - 1].n === E.desfer.length;
    var bRefes = boto('Refés ↻', 'boto-secundari boto-petit', refes, potRefer ? 'Refés: ' + (E.refer[E.refer.length - 1].desc || 'el que has desfet') : 'Res a refer');
    bRefes.disabled = !potRefer;
    var grupsDep = E.dep ? delDepartament(E.dep).grups : [];
    var bGenera = boto('⚙️ Genera horari', 'boto-petit ed-boto-genera', function () { dialegMotor(grupsDep); }, 'Calcula amb el motor una proposta d\'horari (es carrega com a esborrany: la revises i la desas o la descartes)');
    var bDescarta = boto('✕ Descarta', 'boto-secundari boto-petit', function () {
      if (!n || !window.confirm('Vols descartar els ' + n + ' canvis sense desar?')) return;
      E.esborrany = {}; E.ses = {}; E.dis = {}; E.desfer = []; E.refer = []; E.selS = null; repinta();
    }, 'Descarta tots els canvis sense desar');
    bDescarta.disabled = !n;
    var bBuida = boto('🧹 Treu-ho tot', 'boto-secundari boto-petit', buidaHorari, 'Treu a la safata tots els blocs i sessions del departament (les reunions es queden)');
    bBuida.disabled = !E.dep;
    var bDesa = boto('💾 Desa els canvis', 'boto-petit', desa);
    bDesa.disabled = !n;
    var bVersions = boto('🕘 Versions', 'boto-secundari boto-petit', dialegVersions, 'Llista de versions desades: torna a qualsevol d\'elles o canvia\'n el nom');
    bVersions.disabled = !E.dep;
    var estat = el('div', { class: 'ed-estat' + (n ? ' pendents' : '') }, [
      el('div', { class: 'ed-barra-esq' }, [bDesfes, bRefes, el('span', { class: 'ed-info-lloc' })]),
      el('div', { class: 'ed-barra-mig' }, [bGenera]),
      el('div', { class: 'ed-barra-dre' }, [bDescarta, bBuida, bDesa, bVersions, bombolla(n)])]);
    dreta.appendChild(estat);

    // Bloc seleccionat
    var b = E.sel ? bloc(E.sel) : null;
    if (b) {
      var p = el('div', { class: 'ed-seleccio' }, [el('h3', { text: '🎯 ' + b['Mòdul'] + ' · ' + b.Grup }),
        el('p', { class: 'suau', text: (teHora(b) ? b.Dia + ' ' + b.Inici + '–' + b.Final : 'A la safata (sense hora)') + ' · ' + fmt(num(b.Durada)) + ' h · ' + docents(b).join(', ') }),
        el('p', { class: 'ajuda', text: 'Clica una franja de l\'horari per moure-hi el bloc.' })]);
      var rec = recomanacions(b).llista.filter(function (r) { return !r.actual; }).slice(0, 5);
      var nomsD = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
      p.appendChild(el('h4', { class: 'ed-rec-titol', text: rec.length ? '⭐ Millors franges' : '⭐ No hi ha cap franja lliure de conflictes' }));
      if (rec.length) p.appendChild(el('div', { class: 'ed-rec' }, rec.map(function (r, i) {
        var bt = el('button', { type: 'button', class: 'ed-rec-boto ' + r.niv, title: r.cf.length ? r.cf.map(function (z) { return z.text; }).join('\n') : 'Sense conflictes' }, [
          el('strong', { text: (i < 3 ? '★' + (i + 1) + ' ' : '') + nomsD[r.dia] + ' ' + r.pos.Inici + '–' + r.pos.Final }),
          el('span', { text: r.cf.length ? ' · ' + r.cf.length + ' recomanació' + (r.cf.length > 1 ? 'ns' : '') : ' · lliure' })]);
        bt.addEventListener('click', function () { deixa(b.ID, r.dia, r.x, r.k); });
        return bt;
      })));
      if (teHora(b)) {
        var inter = intercanvisPossibles(b, meus).slice(0, 4);
        if (inter.length) {
          var dC = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
          p.appendChild(el('h4', { class: 'ed-rec-titol', text: '⇄ Intercanvis possibles' }));
          p.appendChild(el('div', { class: 'ed-rec' }, inter.map(function (it) {
            var bt = el('button', { type: 'button', class: 'ed-rec-boto ' + it.niv, title: 'Tots dos blocs queden ' + (it.niv === 'ok' ? 'sense conflictes' : 'només amb recomanacions lleus') }, [
              el('strong', { text: it.o['Mòdul'] + ' ' + it.o.Grup }),
              el('span', { text: ' · ' + dC[it.o.Dia] + ' ' + it.o.Inici + ' ⇄ ' + dC[b.Dia] + ' ' + b.Inici })]);
            bt.addEventListener('click', function () {
              aplicaVarios([{ id: b.ID, canvi: canviPos(it.nb) }, { id: it.o.ID, canvi: canviPos(it.no) }], 'Intercanviar ' + b['Mòdul'] + ' i ' + it.o['Mòdul']);
              E.sel = null; repinta();
            });
            return bt;
          })));
        }
        var cf = conflictes(b, posActual(b));
        if (cf.length) p.appendChild(llistaConflictes(cf));
        else p.appendChild(el('p', { class: 'ed-ok', text: '✓ Sense conflictes a la posició actual' }));
        if (!delMeu(b)) p.appendChild(el('p', { class: 'avis avis-info', text: '👁 Aquest bloc és d\'un altre departament: el pots consultar, però no moure\'l.' }));
        else p.appendChild(el('div', { class: 'ed-botons' }, [
          esFixAdmin(b) && !esAdminEd() ? el('span', { class: 'suau', text: '🔐 Fixat per l\'administrador: només ell el pot desfixar.' }) :
          boto(esFix(b) ? '🔓 Desfixa' : '🔒 Fixa', 'boto-secundari boto-petit', function () { aplica(b.ID, { Fix: !esFix(b) }, (esFix(b) ? 'Desfixar ' : 'Fixar ') + b['Mòdul']); repinta(); },
            esFix(b) ? 'El bloc es podrà tornar a moure' : 'El bloc no es podrà moure ni intercanviar fins que el desfixis'),
          esAdminEd() && !esFixAdmin(b) ? boto('🔐 Fixa (blau marí)', 'boto-secundari boto-petit', function () { aplica(b.ID, { Fix: 'ADMIN' }, descFix('ADMIN', b['Mòdul'])); repinta(); },
            'Candau blau marí: només l\'administrador el pot treure') : null,
          unibles(b).length ? boto('🔗 Uneix-los en un sol bloc', 'boto-petit', function () {
            var cad = unibles(b), d0 = instantania(); d0.desc = 'Unir ' + b['Mòdul']; E.desfer.push(d0);
            var nou = uneix(cad); E.sel = null; E.selS = null;   // un cop units, el bloc deixa d'estar marcat
            A.toast('🔗 ' + cad.length + ' sessions de ' + b['Mòdul'] + ' unides en un bloc de ' + fmt(nou.Durada) + ' h. Clica «Desa els canvis» per guardar-ho.', 'ok');
            repinta();
          }, 'Fa un sol bloc amb les sessions seguides d\'aquest mòdul (la durada se suma)') : null,
          esFix(b) ? null : boto('Treu a la safata', 'boto-secundari boto-petit', function () { aplica(b.ID, { Dia: '', Inici: '', Final: '' }, 'Treure ' + b['Mòdul'] + ' a la safata'); E.sel = null; repinta(); }),
          boto('Canvia l\'aula…', 'boto-secundari boto-petit', function () { dialegAula(b, posActual(b)); }),
          boto('Deselecciona', 'boto-secundari boto-petit', function () { E.sel = null; repinta(); })
        ]));
      }
      dreta.appendChild(p);
    }

    // Sessió seleccionada (guàrdia, dedicació, reunió…)
    var ss = E.selS ? sessio(E.selS) : null;
    if (ss) dreta.appendChild(panellSessio(ss, sel));

    // Disponibilitat (desiderates)
    dreta.appendChild(panellDisponibilitat(sel, meus));

    // Hores per col·locar (com la llista de classes no planificades d'Untis)
    dreta.appendChild(resumHores(sel, meus));

    // Safata
    dreta.appendChild(safataNode(safata, sel));

    // Conflictes de tot l'horari
    var tots = [];
    meus.filter(teHora).forEach(function (bb) {
      conflictes(bb, posActual(bb)).filter(function (z) { return z.gravetat !== 'baixa'; }).forEach(function (z) { tots.push({ b: bb, c: z }); });
    });
    var sec = el('div', { class: 'ed-conflictes' }, [el('h3', { text: (tots.length ? '⚠️ ' : '✓ ') + 'Conflictes i avisos (' + tots.length + ')' })]);
    if (!tots.length) sec.appendChild(el('p', { class: 'ed-ok', text: 'Cap conflicte en aquest horari.' }));
    tots.sort(function (x, y) { return (x.c.gravetat === 'alta' ? 0 : 1) - (y.c.gravetat === 'alta' ? 0 : 1); }).slice(0, 60).forEach(function (t) {
      var r = el('button', { type: 'button', class: 'ed-conflicte ' + t.c.gravetat }, [
        el('span', { text: GRAVETAT[t.c.gravetat].icona + ' ' }), el('strong', { text: t.b['Mòdul'] + ' ' + t.b.Grup + ' ' }),
        el('span', { class: 'suau', text: (t.b.Dia || '').slice(0, 2) + ' ' + t.b.Inici + ': ' }), el('span', { text: t.c.text })]);
      r.addEventListener('click', function () { E.sel = t.b.ID; repinta(); });
      sec.appendChild(r);
    });
    dreta.appendChild(sec);
  }

  /** Safata (blocs sense hora) d'un horari: es pot arrossegar-hi un bloc per treure'l, o arrossegar-ne un cap a l'horari. */
  function safataNode(safata, sel, compacta) {
    var zona = el('div', { class: 'ed-safata' }, [el('h3', { text: '📥 Safata (' + safata.length + ')' }),
      el('p', { class: 'ajuda', text: 'Blocs sense hora. Arrossega-hi un bloc de l\'horari per treure\'l, o arrossega\'n un cap a l\'horari.' })]);
    zona.addEventListener('dragover', function (ev) { if (E.drag && dinsOrigen(zona)) { ev.preventDefault(); zona.classList.add('ed-sobre'); } });
    zona.addEventListener('dragleave', function () { zona.classList.remove('ed-sobre'); });
    zona.addEventListener('drop', function (ev) {
      ev.preventDefault(); if (!dinsOrigen(zona)) return; var id = E.drag; E.drag = null;
      if (/^S:/.test(String(id))) { var s0 = sessio(String(id).slice(2)); if (s0 && teHora(s0)) aplicaSessio(s0.ID, { Dia: '', Inici: '', Final: '' }, 'Treure ' + (s0.Codi || 'la sessió') + ' a la safata'); repinta(); return; }
      var bb = bloc(id);
      if (bb && teHora(bb)) aplica(id, { Dia: '', Inici: '', Final: '' }, 'Treure ' + bb['Mòdul'] + ' a la safata');
      repinta();
    });
    var graellaSafata = el('div', { class: 'ed-safata-blocs' });
    zona.appendChild(graellaSafata);
    safata.sort(function (x, y) { return (x.Grup + x['Mòdul']).localeCompare(y.Grup + y['Mòdul'], 'ca'); }).forEach(function (sb) {
      // A la safata el bloc té el mateix aspecte que a l'horari, però sense hora: XX:XXh a dalt i a baix
      var c = colorBloc(sb), aulesS = espaisDe(sb).join(' · '), durS = num(sb.Durada) || 1;
      var it = el('div', { class: 'ed-bloc ed-bloc-safata' + (E.sel === sb.ID ? ' seleccionat' : '') + (E.esborrany[sb.ID] ? ' modificat' : ''), draggable: 'true', tabindex: '0',
        title: sb.ID + ' · ' + sb.Grup + ' · ' + sb['Mòdul'] + ' · ' + fmt(durS) + ' h · ' + (sb.Modalitat || 'Sol') + '\nDocents: ' + (docents(sb).join(', ') || '—') + (aulesS ? '\nAula: ' + aulesS : '') + '\nArrossega\'l a l\'horari o clica\'l i després clica una franja' }, [
        el('span', { class: 'ed-h-ini', text: 'XX:XXh' }),
        el('span', { class: 'ed-h-fi', text: 'XX:XXh' }),
        el('span', { class: 'ed-bloc-durada', text: fmt(durS) + ' h' }),
        el('div', { class: 'ed-bloc-cos' }, [
          el('strong', { class: 'ed-bloc-codi', text: sb['Mòdul'] + (duesParts(sb) && sb['Mòdul 2'] && sb['Mòdul 2'] !== sb['Mòdul'] ? (sb.Modalitat === 'Quadrimestral' ? ' ◐ ' : ' / ') + sb['Mòdul 2'] : '') }),
          el('span', { class: 'ed-bloc-sub', text: subBloc(sb, sel) }),
          aulesS ? el('span', { class: 'ed-bloc-aula', text: '🚪 ' + aulesS }) : null])]);
      it.style.background = c.fons; it.style.borderColor = c.vora; it.style.color = c.text;
      it.style.height = Math.max(58, Math.min(160, durS * 55 * PX)) + 'px';
      // Candau (a dalt a la dreta): amb 🔒 el bloc es queda a la safata i el generador no el col·loca
      var fixSb = esFix(sb);
      if (fixSb) { it.classList.add('fix'); it.setAttribute('draggable', 'false'); }
      if (delMeu(original(sb.ID) || sb)) it.appendChild(candau(nivellFix(sb.Fix), true, function () { var v = seguentFix(sb); if (v === null) return; aplica(sb.ID, { Fix: v }, descFix(v, sb['Mòdul'])); repinta(); }));
      else if (fixSb) it.appendChild(candau(nivellFix(sb.Fix), false));
      it.addEventListener('dragstart', function (ev) { if (esFix(sb)) { ev.preventDefault(); A.toast('🔒 Aquest bloc està fixat a la safata: treu-li el cadenat per col·locar-lo.', 'error'); return; } iniciaArrossegament(sb.ID, ev); });
      it.addEventListener('dragend', acabaArrossegament);
      var fkS = E.pintantFin || null;
      it.addEventListener('click', function (ev) { ev.stopPropagation(); });
      it.addEventListener('dblclick', function (ev) { ev.preventDefault(); E.sel = E.sel === sb.ID && E.selFin === fkS ? null : sb.ID; E.selFin = fkS; E.selS = null; repinta(); });
      graellaSafata.appendChild(it);
    });
    // Sessions sense hora (dedicacions, guàrdies, tutories…): una pastilla per codi, amb quantes en queden
    var sesS = sel ? files('Altres sessions').map(efS).filter(function (x) { return x.Actiu !== false && !(E.ses[x.ID] || {}).esborra && !teHora(x) && sessioDe(x, sel); }) : [];
    // Tutories: com un bloc de mòdul (nom, grup, aula i docent), una per sessió
    sesS.filter(function (x) { return x.Tipus === 'Tutoria'; }).forEach(function (x) {
      var c = A.color(x.Grup || x.Docent || ''), aDoc = /^Docent\|/.test(E.pintantFin || '');
      var it = el('div', { class: 'ed-bloc ed-bloc-safata ed-tutoria' + (E.selS === x.ID ? ' seleccionat' : '') + ((E.ses[x.ID] && Object.keys(E.ses[x.ID]).length) ? ' modificat' : ''), draggable: 'true', tabindex: '0',
        title: (x.Codi || 'Tutoria') + ' · ' + (x.Nom || 'Tutoria') + (x.Grup ? '\nGrup: ' + x.Grup : '') + (x.Docent ? '\nDocent: ' + x.Docent : '') + (x.Espai ? '\nAula: ' + x.Espai : '') + '\nArrossega-la a l\'horari, o fes-hi doble clic i després clica una franja' }, [
        el('span', { class: 'ed-h-ini', text: 'XX:XXh' }), el('span', { class: 'ed-h-fi', text: 'XX:XXh' }),
        el('span', { class: 'ed-bloc-durada', text: '1 h' }),
        el('div', { class: 'ed-bloc-cos' }, [
          el('strong', { class: 'ed-bloc-codi', text: nomSessio(x) }),
          el('span', { class: 'ed-bloc-sub', text: aDoc ? (x.Grup || '') : (x.Docent || x.Grup || '') }),
          x.Espai ? el('span', { class: 'ed-bloc-aula', text: '🚪 ' + x.Espai }) : null])]);
      it.style.background = c.fons; it.style.borderColor = c.vora; it.style.color = c.text;
      it.style.height = '58px';
      var fixX = esFix(x);
      if (fixX) { it.classList.add('fix'); it.setAttribute('draggable', 'false'); }
      if (sessioMeva(sessioOriginal(x.ID) || x) && sesFixable(x)) it.appendChild(candau(nivellFix(x.Fix), true, function () { var v = seguentFix(x); if (v === null) return; aplicaSessio(x.ID, { Fix: v }, descFix(v, x.Codi || 'la tutoria')); repinta(); }));
      else if (fixX) it.appendChild(candau(nivellFix(x.Fix), false));
      it.addEventListener('dragstart', function (ev) { if (esFix(x)) { ev.preventDefault(); A.toast('🔒 Aquesta tutoria està fixada a la safata: treu-li el cadenat per col·locar-la.', 'error'); return; } iniciaArrossegamentSessio(x.ID, ev); });
      it.addEventListener('dragend', acabaArrossegament);
      it.addEventListener('click', function (ev) { ev.stopPropagation(); });
      it.addEventListener('dblclick', function (ev) { ev.stopPropagation(); ev.preventDefault(); var t = E.selS !== x.ID; E.selS = t ? x.ID : null; E.selSSafata = t; E.sel = null; repinta(); });
      graellaSafata.appendChild(it);
    });
    sesS = sesS.filter(function (x) { return x.Tipus !== 'Tutoria'; }).concat(sesS.filter(function (x) { return x.Tipus === 'Tutoria'; }).map(function (x) { return Object.assign({}, x, { _tutoria: true }); }));
    var grupsS = {}, ordreS = [];
    sesS.forEach(function (x) {
      if (x._tutoria) return; var k = (x.Codi || '') + '|' + (x.Docent || '') + '|' + (x.Grup || ''); if (!grupsS[k]) { grupsS[k] = []; ordreS.push(k); } grupsS[k].push(x); });
    if (ordreS.length) {
      var caixaS = el('div', { class: 'ed-safata-ses' });
      ordreS.sort().forEach(function (k) {
        var l = grupsS[k], x = l[0], t = window.Horari && window.Horari.tipusSessio ? window.Horari.tipusSessio(x) : (x.Tipus || '');
        var chip = el('div', { class: 'ed-ses-safata' + (E.selS === x.ID ? ' seleccionat' : '') + (/Guàrdia/.test(t) ? ' guardia' : /Tutoria/.test(t) ? ' tutoria' : ''), draggable: 'true', tabindex: '0',
          title: (x.Codi || '') + ' · ' + (x.Nom || t) + (x.Grup ? '\nGrup: ' + x.Grup : '') + (x.Docent ? '\nDocent: ' + x.Docent : '') + '\n' + l.length + (l.length === 1 ? ' sessió' : ' sessions') + ' sense hora. Arrossega-la a l\'horari, o fes-hi doble clic i després clica una franja.' },
          [el('strong', { text: x.Codi || t }), l.length > 1 ? el('span', { class: 'ed-ses-n', text: '×' + l.length }) : null]);
        chip.addEventListener('dragstart', function (ev) { iniciaArrossegamentSessio(x.ID, ev); });
        chip.addEventListener('dragend', acabaArrossegament);
        chip.addEventListener('click', function (ev) { ev.stopPropagation(); });
        chip.addEventListener('dblclick', function (ev) { ev.stopPropagation(); ev.preventDefault(); var tria = E.selS !== x.ID; E.selS = tria ? x.ID : null; E.selSSafata = tria; E.sel = null; repinta(); });
        caixaS.appendChild(chip);
      });
      zona.appendChild(caixaS);
    }
    if (!safata.length && !sesS.length) zona.appendChild(el('p', { class: 'buit', text: 'Buida' }));
    var h3 = zona.querySelector('h3'); if (h3 && sesS.length) h3.textContent = '📥 Safata (' + (safata.length ? safata.length + (safata.length === 1 ? ' bloc' : ' blocs') + ' + ' : '') + sesS.length + (sesS.length === 1 ? ' sessió' : ' sessions') + ')';
    if (compacta) zona.classList.add('ed-safata-compacta');
    return zona;
  }

  function panellSessio(ss, sel) {
    var c = E.ses[ss.ID] || {};
    var p = el('div', { class: 'ed-seleccio' }, [
      el('h3', { text: '🎯 ' + (ss.Codi || ss.Tipus || 'Sessió') + (ss.Docent ? ' · ' + ss.Docent : '') }),
      el('p', { class: 'suau', text: (ss.Nom || ss.Tipus || '') }),
      el('p', { text: (ss.Dia || '') + ' ' + (ss.Inici || '') + '–' + (ss.Final || '') + (ss.Espai ? ' · ' + ss.Espai : '') + (ss.Grup ? ' · ' + ss.Grup : '') })]);
    if (c.esborra) p.appendChild(el('p', { class: 'avis avis-alerta', text: 'Marcada per esborrar. S\'esborrarà quan premis «Desa els canvis».' }));
    var botons = [];
    if (c.esborra) botons.push(boto('↺ No l\'esborris', 'boto-secundari boto-petit', function () { aplicaSessio(ss.ID, { esborra: false }, 'Recuperar ' + ss.Codi); repinta(); }));
    else {
      botons.push(boto('🗑 Esborra aquesta sessió', 'boto-perill boto-petit', function () { aplicaSessio(ss.ID, { esborra: true }, 'Esborrar ' + ss.Codi + ' ' + ss.Dia + ' ' + ss.Inici); repinta(); }));
      if (!esFix(ss)) botons.push(boto('🕑 Canvia el dia o l\'hora…', 'boto-secundari boto-petit', function () { dialegHoraSessio(ss); }));
      if (sesFixable(ss) && esFixAdmin(ss) && !esAdminEd()) botons.push(el('span', { class: 'suau', text: '🔐 Fixada per l\'administrador: només ell la pot desfixar.' }));
      else if (sesFixable(ss)) botons.push(boto(esFix(ss) ? '🔓 Desfixa' : '🔒 Fixa', 'boto-secundari boto-petit', function () { aplicaSessio(ss.ID, { Fix: !esFix(ss) }, (esFix(ss) ? 'Desfixar ' : 'Fixar ') + (ss.Codi || 'la sessió')); repinta(); },
        esFix(ss) ? 'El generador d\'horaris la podrà tornar a col·locar' : 'El generador d\'horaris no la mourà'));
      if (sesFixable(ss) && esAdminEd() && !esFixAdmin(ss)) botons.push(boto('🔐 Fixa (blau marí)', 'boto-secundari boto-petit', function () { aplicaSessio(ss.ID, { Fix: 'ADMIN' }, descFix('ADMIN', ss.Codi || 'la sessió')); repinta(); }, 'Candau blau marí: només l\'administrador el pot treure'));
      if (teHora(ss) && !esFix(ss)) botons.push(boto('📥 Treu a la safata', 'boto-secundari boto-petit', function () { aplicaSessio(ss.ID, { Dia: '', Inici: '', Final: '' }, 'Treure ' + (ss.Codi || 'la sessió') + ' a la safata'); E.selS = null; repinta(); }));
    }
    // Totes les sessions iguals (mateix codi i docent)
    var germanes = files('Altres sessions').map(efS).filter(function (x) {
      return x.ID !== ss.ID && String(x.Codi) === String(ss.Codi) && String(x.Docent || '') === String(ss.Docent || '') && String(x.Grup || '') === String(ss.Grup || '') && !(E.ses[x.ID] || {}).esborra;
    });
    if (!c.esborra && germanes.length) {
      botons.push(boto('🗑 Esborra les ' + (germanes.length + 1) + ' sessions de ' + ss.Codi, 'boto-secundari boto-petit', function () {
        if (!window.confirm('Vols marcar per esborrar les ' + (germanes.length + 1) + ' sessions de ' + ss.Codi + (ss.Docent ? ' de ' + ss.Docent : '') + '?')) return;
        var d = instantania(); d.desc = 'Esborrar totes les sessions de ' + ss.Codi; E.desfer.push(d);
        [ss].concat(germanes).forEach(function (x) { E.ses[x.ID] = Object.assign({}, E.ses[x.ID] || {}, { esborra: true }); });
        repinta();
      }, germanes.map(function (x) { return x.Dia + ' ' + x.Inici + '–' + x.Final; }).join(', ')));
    }
    botons.push(boto('Deselecciona', 'boto-secundari boto-petit', function () { E.selS = null; repinta(); }));
    p.appendChild(el('div', { class: 'ed-botons' }, botons));
    return p;
  }

  function dialegHoraSessio(ss) {
    var dia = el('select', {}, DIES.map(function (x) { var o = el('option', { value: x, text: x }); if (x === ss.Dia) o.selected = true; return o; }));
    var ini = el('input', { type: 'time', value: ss.Inici || '', step: '300' });
    var fi = el('input', { type: 'time', value: ss.Final || '', step: '300' });
    var err = el('p', { class: 'ed-err' });
    var cos = el('div', { class: 'ed-form-hora' }, [
      el('label', {}, ['Dia ', dia]), el('label', {}, ['Inici ', ini]), el('label', {}, ['Final ', fi]), err]);
    var aplicaB = el('button', { type: 'button', class: 'ed-accio bona' }, [el('strong', { text: 'Aplica' }), el('span', { text: 'Es desa quan premis «Desa els canvis»' })]);
    aplicaB.addEventListener('click', function () {
      var a = minuts(ini.value), b = minuts(fi.value);
      if (a == null || b == null || b <= a) { err.textContent = 'L\'hora final ha de ser posterior a la d\'inici.'; return; }
      tancaModal();
      aplicaSessio(ss.ID, { Dia: dia.value, Inici: hora(a), Final: hora(b) }, 'Moure ' + ss.Codi);
      repinta();
    });
    obreModal('Canvia ' + (ss.Codi || 'la sessió') + ' de dia o d\'hora', cos, [aplicaB, opcio('Cancel·la', '', 'neutra', function () { })]);
  }

  /** Marcar franges "No" / "Millor no" per al docent, el grup o les seves aules. */
  function panellDisponibilitat(sel, meus) {
    var p = el('div', { class: 'ed-hores ed-dispo' + (E.modeDis ? ' actiu' : '') });
    p.appendChild(el('h3', { text: '🚫 Disponibilitat (desiderates)' }));
    var t = boto(E.modeDis ? '✓ Acaba de marcar' : '✏️ Marca franges', E.modeDis ? 'boto-petit' : 'boto-secundari boto-petit', function () {
      E.modeDis = !E.modeDis; E.sel = null; E.selS = null; repinta();
    });
    p.appendChild(el('div', { class: 'ed-botons' }, [t]));
    if (!E.modeDis) {
      var meves = desiderates().filter(function (d) {
        var q = quiDe(sel); return d.Tipus === q.tipus && d.Element === q.element;
      });
      p.appendChild(el('p', { class: 'ajuda', text: meves.length ? meves.length + ' franges marcades. Clica «Marca franges» per canviar-les.' : 'No hi ha cap franja marcada. Les franges «No» compten com a conflicte i les «Millor no», com a recomanació. Un «No» d\'un docent només és obligatori quan l\'ha validat el director.' }));
      return p;
    }
    // Per a qui: el docent o grup de la vista, o una de les aules dels seus blocs
    var q0 = quiDe(sel), opcions = [{ tipus: q0.tipus, element: q0.element, text: q0.tipus + ' ' + q0.element }];
    var aules = {};
    if (q0.tipus === 'Aula') aules = null;
    if (aules) meus.forEach(function (b) { espaisDe(b).forEach(function (a) { aules[a] = true; }); });
    Object.keys(aules || {}).sort().forEach(function (a) { opcions.push({ tipus: 'Aula', element: a, text: 'Aula ' + a }); });
    opcions = opcions.filter(function (o) { return disMeva(o.tipus, o.element); });
    if (!opcions.length) { p.appendChild(el('p', { class: 'ajuda', text: 'Només pots marcar la disponibilitat del professorat i dels grups del teu departament.' })); return p; }
    if (!opcions.some(function (o) { return o.tipus === E.disQui.tipus && o.element === E.disQui.element; })) E.disQui = { tipus: opcions[0].tipus, element: opcions[0].element };
    var s = el('select', {}, opcions.map(function (o, i) {
      var op = el('option', { value: String(i), text: o.text });
      if (o.tipus === E.disQui.tipus && o.element === E.disQui.element) op.selected = true;
      return op;
    }));
    s.addEventListener('change', function () { var o = opcions[Number(s.value)]; E.disQui = { tipus: o.tipus, element: o.element }; repinta(); });
    p.appendChild(el('label', { class: 'ed-dispo-qui' }, ['Per a: ', s]));
    var niv = el('div', { class: 'ed-dispo-nivell' }, ['No', 'Millor no'].map(function (n) {
      var b = el('button', { type: 'button', class: 'ed-dispo-b ' + (n === 'No' ? 'no' : 'pref') + (E.disNivell === n ? ' actiu' : ''), text: (n === 'No' ? '🚫 ' : '⚠ ') + n });
      b.addEventListener('click', function () { E.disNivell = n; repinta(); });
      return b;
    }));
    p.appendChild(niv);
    p.appendChild(el('p', { class: 'ajuda', text: 'Clica les franges de l\'horari per marcar-les amb el nivell triat. Clicar una franja ja marcada amb el mateix nivell l\'esborra. Es desa amb «Desa els canvis».' }));
    var llistaD = desiderates().filter(function (d) { return d.Tipus === E.disQui.tipus && d.Element === E.disQui.element; })
      .sort(function (a, c) { return DIES.indexOf(a.Dia) - DIES.indexOf(c.Dia) || minuts(a.Inici) - minuts(c.Inici); });
    if (llistaD.length) p.appendChild(el('ul', { class: 'ed-dispo-llista' }, llistaD.map(function (d) {
      var x = el('button', { type: 'button', class: 'ed-dispo-x', text: '✕', title: 'Esborra' });
      x.addEventListener('click', function () { posaDis(d.Tipus, d.Element, d.Dia, minuts(d.Inici), minuts(d.Final), null); repinta(); });
      return el('li', { class: d.Nivell === 'No' ? 'no' : 'pref' }, [el('span', { text: d.Dia.slice(0, 2) + ' ' + d.Inici + '–' + d.Final + ' · ' + d.Nivell }), x]);
    })));
    return p;
  }

  /** Hores de cada mòdul: currículum (grup), en blocs, col·locades a l'horari i pendents (a la safata). */
  function resumHores(sel, meus) {
    var ctx = E.vista && E.vista.ctx, files_ = {}, ordre = [];
    function fila(grup, modul) {
      var k = grup + '|' + modul;
      if (!files_[k]) { files_[k] = { grup: grup, modul: modul, blocs: 0, col: 0 }; ordre.push(k); }
      return files_[k];
    }
    if (sel.tipus === 'edita-grup') {
      files('Mòduls per grup').forEach(function (m) {
        if (String(m.Grup) === sel.grup && m.Actiu !== false) fila(sel.grup, String(m['Mòdul']));
      });
    }
    meus.forEach(function (b) {
      var f = fila(String(b.Grup), String(b['Mòdul'])), h = num(b.Durada);
      f.blocs += h; if (teHora(b)) f.col += h;
    });
    var totB = 0, totC = 0, pend = 0;
    var cos = el('tbody');
    ordre.sort(function (a, c) { return a.localeCompare(c, 'ca'); }).forEach(function (k) {
      var f = files_[k], curr = null;
      if (ctx && ctx.grups && ctx.moduls && ctx.grups[f.grup]) { var m = ctx.moduls[ctx.grups[f.grup].Cicle + '-' + f.modul]; if (m) curr = num(m['Hores setmana']); }
      var falta = f.blocs - f.col;
      totB += f.blocs; totC += f.col; pend += falta;
      var estat = falta > 0.01 ? 'pendent' : (curr != null && sel.tipus === 'edita-grup' && f.blocs + 0.01 < curr ? 'curt' : 'ok');
      cos.appendChild(el('tr', { class: 'ed-hh-' + estat, title: curr != null ? 'Currículum: ' + fmt(curr) + ' h setmanals' : '' }, [
        el('td', { text: f.modul + (sel.tipus === 'edita-grup' && f.grup === sel.grup ? '' : ' · ' + f.grup) }),
        el('td', { class: 'n', text: curr != null && sel.tipus === 'edita-grup' ? fmt(curr) : '' }),
        el('td', { class: 'n', text: fmt(f.blocs) }),
        el('td', { class: 'n', text: fmt(f.col) }),
        el('td', { class: 'n', text: falta > 0.01 ? fmt(falta) : '✓' })
      ]));
    });
    return el('div', { class: 'ed-hores' }, [
      el('h3', { text: '📊 Hores per col·locar' + (pend > 0.01 ? ' (' + fmt(pend) + ' h pendents)' : ' ✓') }),
      el('table', { class: 'ed-hh' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Mòdul' }), el('th', { text: sel.tipus === 'edita-grup' ? 'Curr.' : '' }), el('th', { text: 'Blocs' }), el('th', { text: 'Horari' }), el('th', { text: 'Falta' })])]),
        cos,
        el('tfoot', {}, [el('tr', {}, [el('td', { text: 'Total' }), el('td'), el('td', { class: 'n', text: fmt(totB) }), el('td', { class: 'n', text: fmt(totC) }), el('td', { class: 'n', text: pend > 0.01 ? fmt(pend) : '✓' })])])
      ]),
      el('p', { class: 'ajuda', text: sel.tipus === 'edita-grup' ? 'Curr. = hores setmanals del currículum · Blocs = hores assignades en blocs · Horari = col·locades · Falta = a la safata. En taronja, mòduls amb menys hores en blocs que el currículum.' : 'Blocs = hores assignades · Horari = col·locades · Falta = blocs a la safata.' })
    ]);
  }

  function llistaConflictes(cf) {
    var ul = el('ul', { class: 'ed-llista-conf' });
    cf.forEach(function (z) { ul.appendChild(el('li', { class: z.gravetat }, [GRAVETAT[z.gravetat].icona + ' ' + z.text])); });
    return ul;
  }

  /* ================= Accions ================= */
  function repinta() {
    if (!E.vista) return;
    var y = window.scrollY;
    if (window.Horari && window.Horari.pinta) window.Horari.pinta();
    window.scrollTo(0, y);
  }
  function desfes() {
    var d = E.desfer.pop();
    if (!d) return;
    var ara = instantania(); ara.desc = d.desc;
    E.refer = E.refer || [];
    E.refer.push({ snap: ara, desc: d.desc, n: E.desfer.length });     // es pot refer mentre no hi hagi cap canvi nou
    E.esborrany = d.esborrany; E.ses = d.ses || {}; E.dis = d.dis || {};
    A.toast('Desfet' + (d.desc ? ': ' + d.desc : ''));
    repinta();
  }
  function refes() {
    var r = (E.refer || []).pop();
    if (!r) return;
    if (r.n !== E.desfer.length) { E.refer = []; A.toast('Ja hi ha canvis nous: no es pot refer.', 'error'); repinta(); return; }
    var d = instantania(); d.desc = r.desc; E.desfer.push(d);
    E.esborrany = r.snap.esborrany; E.ses = r.snap.ses || {}; E.dis = r.snap.dis || {};
    A.toast('Refet' + (r.desc ? ': ' + r.desc : ''));
    repinta();
  }
  /** Bombolla d'estat: verd (tot desat), de groc a vermell segons els canvis pendents; vermell intermitent si
   *  n'hi ha més de 10 o fa 7 minuts que no deses. */
  function bombolla(n) {
    var b = el('span', { class: 'ed-bombolla' });
    pintaBombolla(b, n);
    if (!E.tBombolla) E.tBombolla = setInterval(function () {
      var x = document.querySelector('.ed-bombolla'); if (x) pintaBombolla(x, nCanvis());
      else { clearInterval(E.tBombolla); E.tBombolla = null; }
    }, 15000);
    return b;
  }
  function pintaBombolla(b, n) {
    var minutsS = E.primerCanvi ? (Date.now() - E.primerCanvi) / 60000 : 0;
    b.className = 'ed-bombolla' + (!n ? ' ok' : (n > 10 || minutsS >= 7 ? ' alarma' : ' pendent'));
    b.textContent = !n ? '✓ Tot desat' : n + (n === 1 ? ' canvi sense desar' : ' canvis sense desar') + (minutsS >= 1 ? ' · ' + Math.floor(minutsS) + ' min' : '');
    b.title = !n ? 'No hi ha cap canvi pendent' : 'Recorda clicar «💾 Desa els canvis»' + (minutsS >= 7 ? ' (fa ' + Math.floor(minutsS) + ' minuts que no deses)' : '');
    if (n && n <= 10 && minutsS < 7) {
      var t = (n - 1) / 9, hue = Math.round(50 - 50 * t);                // 1 canvi: groc · 10 canvis: vermell
      b.style.background = 'hsl(' + hue + ', 95%, 84%)'; b.style.borderColor = 'hsl(' + hue + ', 80%, 50%)'; b.style.color = 'hsl(' + hue + ', 70%, 22%)';
    } else { b.style.background = ''; b.style.borderColor = ''; b.style.color = ''; }
  }

  /** Deixar un bloc a la franja k d'una graella: si hi ha conflictes, s'obre el diàleg de decisió. */
  function deixa(id, dia, xarxa, k) {
    if (/^S:/.test(String(id))) return deixaSessio(String(id).slice(2), dia, xarxa, k);
    var b = bloc(id);
    if (!b) return;
    if (esFix(b)) { A.toast('🔒 Aquest bloc està fixat: desfixa\'l per moure\'l.', 'error'); E.sel = null; repinta(); return; }
    if (!delMeu(b)) { A.toast('👁 Aquest bloc és d\'un altre departament: només el pots consultar.', 'error'); E.sel = null; repinta(); return; }
    var pos = posicio(b, dia, xarxa, k);
    if (!pos) { A.toast('El bloc de ' + fmt(num(b.Durada)) + ' h no hi cap: passaria de l\'última franja.', 'error'); repinta(); return; }
    if (xarxa !== 'tarda' && xarxa !== xarxaMati(b)) { A.toast('Aquest grup fa servir les franges ' + (xarxaMati(b) === 'eso' ? 'd\'ESO i Batxillerat' : 'd\'FP') + '.', 'error'); repinta(); return; }
    if (paquetDe(b)) { mouPaquet(b, dia, xarxa, k, pos); return; }
    var abans = posActual(b);
    if (abans && abans.Dia === pos.Dia && abans.ini === pos.ini) { E.sel = null; repinta(); return; }
    var cf = conflictes(b, pos);
    var canvi = { Dia: pos.Dia, Inici: pos.Inici, Final: pos.Final };
    E.ultimMogut = id;
    if (!cf.length || cf.every(function (z) { return z.tipus === 'pedagogia' && z.gravetat === 'baixa'; }) && unibles(Object.assign({}, b, canvi)).length) {
      aplica(id, canvi, 'Moure ' + b['Mòdul'] + ' a ' + dia + ' ' + pos.Inici);
      uneixSiCal(id);
      E.sel = null; repinta(); return;
    }
    dialegDecisio(b, pos, cf, abans);
  }

  /** ESO/BAT: un bloc d'un paquet d'optatives es mou amb tots els altres del paquet (cadascun amb el seu desplaçament). */
  function mouPaquet(b, dia, xarxa, k, pos) {
    var pb = paquetDe(b), curs = String(b.Grup).slice(0, 4);
    var altres = blocs().filter(function (o) { return String(o.ID) !== String(b.ID) && String(o.Grup).slice(0, 4) === curs && mateixPaquet(o, b); });
    var bloquejats = altres.filter(function (o) { return esFix(o) || !delMeu(o); });
    if (bloquejats.length) { A.toast('El paquet ' + pb.base + ' té blocs fixats o d\'altres departaments (' + bloquejats.map(function (o) { return o.Grup; }).join(', ') + '): no es pot moure sencer.', 'error'); E.sel = null; repinta(); return; }
    var moviments = [{ b: b, pos: pos }];
    for (var i = 0; i < altres.length; i++) {
      var o = altres[i], po = posicio(o, dia, xarxa, k + (paquetDe(o).off - pb.off));
      if (!po) { A.toast('El paquet ' + pb.base + ' no hi cap a partir d\'aquesta franja.', 'error'); repinta(); return; }
      moviments.push({ b: o, pos: po });
    }
    var d = instantania(); d.desc = 'Moure el paquet ' + pb.base + ' a ' + dia + ' ' + pos.Inici; E.desfer.push(d);
    moviments.forEach(function (m) { E.esborrany[m.b.ID] = Object.assign({}, E.esborrany[m.b.ID] || {}, { Dia: m.pos.Dia, Inici: m.pos.Inici, Final: m.pos.Final }); });
    var cf = moviments.reduce(function (n, m) { return n + conflictes(bloc(m.b.ID), m.pos).filter(function (z) { return z.gravetat === 'alta'; }).length; }, 0);
    A.toast('📦 Paquet ' + pb.base + ': ' + moviments.length + ' blocs moguts junts' + (cf ? ' · ⚠ ' + cf + ' conflictes greus: revisa-ho' : '') + '.', cf ? 'error' : 'ok');
    E.sel = null; repinta();
  }

  /* ================= Unir blocs seguits del mateix mòdul ================= */
  /** Clau perquè dos blocs es puguin unir: mateix grup, mòdul, modalitat, docents (en qualsevol ordre), dia… */
  function clauUnio(b) {
    var dues = b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral';
    var aules = function (x) { return llista(x).slice().sort().join(','); };
    // Cada docent ha de fer el mateix mòdul a les mateixes aules a totes les hores (si no, no és un sol bloc)
    var perDocent = dues ? [String(b['Docent 1'] || '') + ':' + b['Mòdul'] + ':' + aules(b['Espais 1']), String(b['Docent 2'] || '') + ':' + (b['Mòdul 2'] || b['Mòdul']) + ':' + aules(b['Espais 2'])].sort().join('/')
      : aules(b['Espais 1']);
    return [b.Grup, b['Mòdul'], b.Modalitat || 'Sol', b.Dia, docents(b).slice().sort().join('+'), perDocent,
      b['Franja compartida'] === true, String(b['Desdoblament quadrimestral'] || ''), String(b.Quadrimestre || '')].join('|');
  }
  /** Cadena de blocs enganxats (sense pati entremig) que es poden unir amb b, ordenada per hora; [] si no n'hi ha. */
  function unibles(b) {
    if (!teHora(b)) return [];
    var cl = clauUnio(b), tots = blocs().filter(function (o) { return String(o.ID) !== String(b.ID) && teHora(o) && clauUnio(o) === cl; }).concat([b]);
    tots.sort(function (x, y) { return minuts(x.Inici) - minuts(y.Inici); });
    var i = tots.indexOf(b), ini = i, fi = i;
    // només enganxats de debò: si hi ha el pati entremig no s'uneixen (la franja del pati ha de quedar buida)
    var seguit = function (x, y) { return minuts(y.Inici) === minuts(x.Final); };
    while (ini > 0 && seguit(tots[ini - 1], tots[ini])) ini--;
    while (fi < tots.length - 1 && seguit(tots[fi], tots[fi + 1])) fi++;
    var cad = tots.slice(ini, fi + 1);
    if (cad.length < 2) return [];
    // no s'uneix el que està encadenat amb «Va després de» ni el que és d'un altre departament
    var ids = cad.map(function (x) { return String(x.ID); });
    if (cad.some(function (x) { return !delMeu(x) || x['Va després de']; })) return [];
    if (blocs().some(function (o) { return o['Va després de'] && ids.indexOf(String(o['Va després de'])) >= 0; })) return [];
    return cad;
  }
  /** Uneix la cadena en el primer bloc (durada = suma, final = el del darrer, aules unides); els altres queden Actiu = FALSE. */
  function uneix(cad) {
    // Les aules ja són les mateixes per a cada docent (clauUnio): es queden les del primer bloc
    var b0 = cad[0], dur = 0;
    cad.forEach(function (x) { dur += num(x.Durada); });
    var nou = { Dia: b0.Dia, Inici: b0.Inici, Final: cad[cad.length - 1].Final, Durada: Math.round(dur * 100) / 100 };
    if (cad.some(esFix)) nou.Fix = cad.some(esFixAdmin) ? 'ADMIN' : true;
    var o = original(b0.ID), net0 = Object.assign({}, E.esborrany[b0.ID] || {}, nou);
    Object.keys(net0).forEach(function (k) { if (k === 'Durada' ? num(o[k]) === num(net0[k]) : String(o[k] == null ? '' : o[k]) === String(net0[k] == null ? '' : net0[k])) delete net0[k]; });
    if (Object.keys(net0).length) E.esborrany[b0.ID] = net0; else delete E.esborrany[b0.ID];
    cad.slice(1).forEach(function (x) { E.esborrany[x.ID] = Object.assign({}, E.esborrany[x.ID] || {}, { Actiu: false }); });
    return nou;
  }
  /** Després de deixar un bloc: si queda enganxat a un altre del mateix mòdul, s'uneixen sols (es pot desfer). */
  function uneixSiCal(id) {
    var b = bloc(id); if (!b || esFix(b)) return;
    var cad = unibles(b); if (!cad.length || cad.some(esFix)) return;
    var nou = uneix(cad);
    A.toast('🔗 ' + b['Mòdul'] + ' (' + b.Grup + '): ' + cad.length + ' sessions seguides unides en un sol bloc de ' + fmt(nou.Durada) + ' h. Si els vols separats, clica «↶ Desfés».', 'ok');
  }

  /** Curs nou en preparació i sense sessions: botó per crear-les (dedicacions de Càrrecs, reunions amb hora, la resta a la safata). */
  function prepSessions() {
    var c = A.estat.cursos && A.estat.cursos.curs, rols = (A.estat.perfil && A.estat.perfil.rols) || [];
    if (!c || c.Estat !== 'En preparació' || rols.indexOf('Administrador') < 0) return null;
    if (files('Altres sessions').length) return null;
    return boto('🗂 Prepara les sessions', 'boto-petit', function () {
      obreModal('🗂 Prepara les sessions del curs ' + c.Curs, [
        el('p', { text: 'Es crearan les «Altres sessions» del professorat que continua:' }),
        el('ul', {}, [
          el('li', { text: 'Dedicacions: a partir de la pestanya Càrrecs (una sessió per hora), sense hora → a la safata.' }),
          el('li', { text: 'Reunions i pla lector: copiades del curs d\'origen amb el mateix dia i hora.' }),
          el('li', { text: 'Tutories, guàrdies i la resta: copiades del curs d\'origen sense hora → a la safata.' })]),
        el('p', { class: 'ajuda', text: 'Només es pot fer un cop, mentre la pestanya és buida.' })
      ], [
        boto('Crea les sessions', 'boto', function () {
          tancaModal();
          A.carregant(true, 'Creant les sessions del curs ' + c.Curs + '…');
          A.apiDirecta('preparaSessionsCursNou', {}).then(function (r) {
            A.carregant(false);
            A.toast(r.creades + ' sessions creades: ' + r.n.dedicacions + ' h de dedicacions, ' + r.n.ambHora + ' amb hora (reunions i pla lector), ' + r.n.safata + ' a la safata' + (r.n.fora ? ' · ' + r.n.fora + ' de docents que no continuen' : ''), 'ok');
            if (r.errors && r.errors.length) A.toast(r.errors.length + ' no s\'han pogut crear: ' + r.errors.slice(0, 3).join(' · '), 'error');
            (A.recarregaPestanyes ? A.recarregaPestanyes(['Altres sessions'], true) : Promise.resolve()).then(function () { repinta(); });
          }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
        }),
        boto('Cancel·la', 'boto-secundari', function () { tancaModal(); repinta(); })
      ]);
    }, 'Curs nou: crea les dedicacions (de Càrrecs), les reunions (amb hora) i les tutories i guàrdies (a la safata)');
  }

  /* ================= Motor d'horaris (Cloud Run) =================
   * El servidor (Apps Script) crida el motor i torna una proposta; aquí es carrega com a esborrany. */
  function dialegMotor(grupsDep) {
    var rols = (A.estat.perfil && A.estat.perfil.rols) || [], direccio = rols.indexOf('Administrador') >= 0;   // només l'administrador: tots els grups i càlculs llargs
    var pendents = nCanvis();
    // El motor treballa amb les franges d'FP (matí i tarda); els grups per reptes (p. ex. CEFA) no els pot fer.
    // L'ESO i el Batxillerat hi entren quan fan les mateixes franges que l'FP (des del 2027-28).
    var ambESO = !graelles().eso.length;
    var ambReptes = {}; blocs().forEach(function (b) { if (String(b['Mòdul']) === 'REPTES') ambReptes[String(b.Grup)] = true; });
    var potMotor = function (g) { var gi = grupInfo(g); return (ambESO || !/ESO|BAT/i.test(String(g))) && gi.Actiu !== false && gi['Per reptes'] !== true && !ambReptes[g]; };
    var esEB = function (g) { return /^\d(ESO|BAT)/i.test(String(g)); };
    var tots = files('Grups').map(function (g) { return String(g.ID); }).filter(potMotor).sort();
    var totaFP = tots.filter(function (g) { return !esEB(g); }), totESO = tots.filter(esEB);
    var deDep = grupsDep.filter(potMotor);
    var abast = el('select', {}, [el('option', { value: 'dep', text: 'Grups del departament' })].concat(direccio ? [el('option', { value: 'fp', text: 'Tota l\'FP (' + totaFP.length + ' grups)' })] : [])
      .concat(direccio && ambESO && totESO.length ? [el('option', { value: 'eso', text: 'ESO i Batxillerat (' + totESO.length + ' grups)' }), el('option', { value: 'tot', text: 'Tot el centre (' + tots.length + ' grups)' })] : []));
    var caixa = el('div', { class: 'ed-motor-grups' });
    var pintaCaselles = function () {
      caixa.innerHTML = '';
      var l = abast.value === 'fp' ? totaFP : abast.value === 'eso' ? totESO : abast.value === 'tot' ? tots : deDep;
      if (!l.length) caixa.appendChild(el('p', { class: 'ajuda', text: 'No hi ha grups d\'FP per calcular.' }));
      l.forEach(function (g) {
        var c = el('input', { type: 'checkbox', value: g }); c.checked = true;
        var col = A.color(g);
        caixa.appendChild(el('label', { class: 'ed-motor-grup' }, [c, el('span', { class: 'ed-fitxa-grup', text: g, style: 'background:' + col.fons + ';border-color:' + col.vora + ';color:' + col.text })]));
      });
      segons.value = abast.value === 'dep' ? '30' : '240';
    };
    var temps = [['20', 'Ràpid (20 s)'], ['30', 'Normal (30 s)'], ['60', 'A fons (1 min)'], ['120', 'Molt a fons (2 min)'], ['240', 'Màxim (4 min)']]
      .concat(direccio ? [['600', 'Llarg (10 min)'], ['900', 'Molt llarg (15 min)']] : []);
    var segons = el('select', {}, temps.map(function (o) { return el('option', { value: o[0], text: o[1] }); }));
    var minim = el('input', { type: 'checkbox' }); minim.checked = true;
    abast.addEventListener('change', pintaCaselles);
    pintaCaselles();
    function triats() {
      var grups = Array.prototype.map.call(caixa.querySelectorAll('input:checked'), function (c) { return c.value; });
      if (!grups.length) { A.toast('Tria almenys un grup.', 'error'); return null; }
      // ESO/BAT: tot el curs junt (grups-classe i optatives comparteixen alumnat)
      var cursos = {}; grups.forEach(function (g) { if (esEB(g)) cursos[String(g).slice(0, 4).toUpperCase()] = true; });
      tots.forEach(function (g) { if (esEB(g) && cursos[String(g).slice(0, 4).toUpperCase()] && grups.indexOf(g) < 0) grups.push(g); });
      return grups;
    }
    obreModal('⚙️ Genera horari amb el motor', [
      el('p', { class: 'ajuda', text: 'El motor busca un horari que compleixi totes les regles obligatòries i, tant com pugui, les preferències (desiderates, horari compacte, primeres hores…). No es desa res: la proposta es carrega a l\'editor perquè la revisis. Els grups per reptes (CEFA) no hi surten.' + (ambESO ? ' A l\'ESO i el Batxillerat, quan hi entra un grup hi entra tot el seu curs (grups-classe i optatives), i els blocs d\'un mateix paquet d\'optatives van alhora.' : ' L\'ESO i el Batxillerat no hi surten perquè aquest curs fan unes altres franges.') }),
      direccio ? el('label', { class: 'ed-motor-op' }, ['Quins grups: ', abast]) : null,
      caixa,
      el('label', { class: 'ed-motor-op' }, [minim, ' Canviar el mínim possible respecte de l\'horari actual (si ja en té)']),
      el('label', { class: 'ed-motor-op' }, ['Temps màxim de càlcul: ', segons]),
      el('p', { class: 'ajuda', text: '«Calcula de nou» busca un horari des de zero. «✨ Millora l\'horari actual» parteix del que veus a la pantalla (també els canvis sense desar) i el va millorant: el pots fer córrer tantes vegades com vulguis, i entremig fixar amb 🔒 el que ja t\'agradi.' })
    ].filter(Boolean), [
      boto('Calcula de nou', 'boto', function () {
        if (pendents) { A.toast('Per calcular de nou, desa o descarta primer els canvis pendents (o fes servir «Millora l\'horari actual»).', 'error'); return; }
        var grups = triats(); if (!grups) return;
        tancaModal();
        executaMotor(grups, Number(segons.value), minim.checked, false);
      }),
      boto('✨ Millora l\'horari actual', 'boto ed-boto-genera', function () {
        var grups = triats(); if (!grups) return;
        tancaModal();
        executaMotor(grups, Number(segons.value), false, true);
      }),
      boto('Cancel·la', 'boto-secundari', function () { tancaModal(); })
    ]);
  }
  /** Demana un permís a l'Apps Script i crida directament el motor (Cloud Run) amb les dades que ja té la pantalla.
   *  millora: parteix de l'horari que hi ha a la pantalla (amb els canvis sense desar) i el millora. */
  function executaMotor(grups, segons, canviMinim, millora) {
    E.darrerMotor = { grups: grups, segons: segons };
    var refsMotor = dadesAulesMotor(grups);
    var tria = function (nom, cols, filtre) {
      return files(nom).filter(filtre || function () { return true; }).map(function (f) { var o = {}; cols.forEach(function (c) { o[c] = f[c] == null ? '' : f[c]; }); return o; });
    };
    var t0 = Date.now(), rellotge = null;
    // Capa pròpia del motor: cap altra càrrega de l'app (refresc de dades, sessió…) no la pot amagar mentre calcula
    var capa = document.getElementById('ed-motor-capa');
    if (!capa) { capa = el('div', { id: 'ed-motor-capa', class: 'carregant' }, [el('div', { class: 'roda' }), el('span', { class: 'ed-motor-text' })]); document.body.appendChild(capa); }
    var posaText = function (t) { capa.hidden = false; capa.querySelector('.ed-motor-text').textContent = t; };
    var avis = function () {
      var s0 = Math.round((Date.now() - t0) / 1000);
      posaText('⚙️ El motor està calculant l\'horari de ' + grups.length + (grups.length === 1 ? ' grup' : ' grups') + '… ' + Math.floor(s0 / 60) + ' min ' + (s0 % 60) + ' s'
        + (segons >= 60 ? ' (fins a ' + Math.round(segons / 60) + ' min de càlcul, i una mica més per preparar-ho)' : ' de ' + segons + ' s') + '. No tanquis ni recarreguis aquesta pestanya.');
    };
    var tancaCapa = function () { clearInterval(rellotge); capa.hidden = true; window.removeEventListener('beforeunload', avisSortir); };
    var avisSortir = function (ev) { ev.preventDefault(); ev.returnValue = ''; return ''; };
    window.addEventListener('beforeunload', avisSortir);
    posaText('Demanant permís per fer servir el motor…');
    A.apiDirecta('permisMotor', { grups: grups, segons: segons }).then(function (perm) {
      if (perm.maxSegons && segons > perm.maxSegons) segons = perm.maxSegons;
      var dades = {
        grups: grups,
        blocs: (millora ? function (nom, cols) { return blocs().map(function (f) { var o = {}; cols.forEach(function (c) { o[c] = f[c] == null ? '' : f[c]; }); return o; }); } : tria)('Blocs', ['ID', 'Actiu', 'Grup', 'Mòdul', 'Durada', 'Modalitat', 'Docent 1', 'Docent 2', 'Espais 1', 'Espais 2', 'Dia', 'Inici', 'Final', 'Fix', 'Franja compartida', 'Paquet']).map(function (x) { return esFixAdmin(x) ? Object.assign({}, x, { Fix: true }) : x; }),
        sessions: tria('Altres sessions', ['ID', 'Actiu', 'Tipus', 'Codi', 'Docent', 'Grup', 'Espai', 'Dia', 'Inici', 'Final', 'Fix']).map(function (x) { x = millora ? efS(x) : x; return esFixAdmin(x) ? Object.assign({}, x, { Fix: true }) : x; }),
        espais: tria('Espais', ['ID', 'Tipus', 'També és']),
        moduls: tria('Mòduls', ['Cicle', 'Mòdul', 'Nom']),
        grupsInfo: tria('Grups', ['ID', 'Torn', 'Cicle', 'Per reptes']),
        professorat: tria('Professorat', ['Acrònim', 'Jornada']),          // només la jornada (regla de dies al centre)
        disponibilitat: tria('Disponibilitat', ['Tipus', 'Element', 'Dia', 'Inici', 'Final', 'Nivell', 'Validació']),
        opcions: { segons: segons, canviMinim: canviMinim, millora: !!millora, ambSafata: true, frangesESO: graelles().eso.length > 0,
          aulesRef: refsMotor.aulesRef, refsAula: refsMotor.refsAula, altPerBloc: refsMotor.altPerBloc }   // aules de teoria de referència (Tauler › Espais)
      };
      avis(); rellotge = setInterval(avis, 1000);
      // En flux: el motor envia una línia cada 15 s mentre calcula (perquè la xarxa no talli la connexió) i al final el resultat
      return fetch(perm.url + '/resol?flux=1', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Permis-Motor': perm.permis }, body: JSON.stringify(dades) })
        .then(function (resp) { return llegeixFlux(resp).then(function (j) { return j || { ok: false, error: resp.ok ? 'la connexió s\'ha tallat abans que arribés el resultat (el motor potser encara calculava)' : 'resposta no vàlida (' + resp.status + ')' }; }); })
        .then(function (j) {
          if (!j || !j.ok) throw new Error('El motor ha respost amb un error: ' + (j && j.error || '?'));
          // Comptador d'ús: temps de càlcul d'aquesta crida (l'administrador el veu a Permisos)
          var seg = Number(j.resultat && j.resultat.temps) || Math.round((Date.now() - t0) / 1000);
          A.apiDirecta('registraTempsMotor', { segons: seg }).catch(function () { /* no és imprescindible */ });
          return { resultat: j.resultat, usos: perm.usos, limit: perm.limit };
        }, function (e) { throw new Error('No s\'ha pogut connectar amb el motor (' + (e && e.message || e) + '). Si el motor és nou, cal tornar-lo a publicar amb la versió que accepta permisos.'); });
    }).then(function (r) {
      tancaCapa();
      carregaProposta(r.resultat || {}, grups, r, millora);
    }).catch(function (e) {
      tancaCapa();
      if (A.errorSessio(e)) return;
      obreModal('⚙️ El motor no ha pogut acabar', [el('p', { text: e.message }),
        el('p', { class: 'ajuda', text: 'Temps que ha estat esperant: ' + Math.round((Date.now() - t0) / 1000) + ' s. Si es repeteix, digues-ho a l\'administrador amb aquest missatge.' })],
        [boto('D\'acord', 'boto', function () { tancaModal(); })]);
    });
  }
  /** Aules de teoria de referència per al motor: la preferent de cada grup, qui té cada aula, i per a cada bloc sense aula
   *  (o amb la preferent) les alternatives: aules de referència d'altres grups del mateix departament i torn. */
  function dadesAulesMotor(grups) {
    var EO = window.EspaisOcupacio;
    var out = { aulesRef: EO && EO.aulesReferencia ? EO.aulesReferencia() : {}, refsAula: EO && EO.refsPerAula ? EO.refsPerAula() : {}, altPerBloc: {} };
    return out;                                         // el motor no tria aules (només prioritat del grup de referència)
    /* eslint-disable no-unreachable */
    var depDe = {}, grupsDep = {};
    files('Mòduls per grup').forEach(function (f) {
      var d = String(f.Departament || ''); depDe[f.Grup + '|' + f['Mòdul']] = d;
      (grupsDep[d] = grupsDep[d] || {})[String(f.Grup)] = true;
    });
    var tornDe = function (g) { var x = files('Grups').filter(function (y) { return String(y.ID) === String(g); })[0]; return x && /tarda/i.test(String(x.Torn || '')) ? 'tarda' : 'matí'; };
    var sel = {}; grups.forEach(function (g) { sel[String(g)] = true; });
    blocs().forEach(function (b) {
      var g = String(b.Grup), pref = out.aulesRef[g];
      if (!sel[g] || !pref) return;
      var esps = llista(b['Espais 1']);
      if (esps.length && !(esps.length === 1 && esps[0] === pref)) return;
      var dep = depDe[g + '|' + b['Mòdul']], t = tornDe(g), alt = [];
      Object.keys(out.refsAula).forEach(function (a) {
        if (a === pref) return;
        if ((out.refsAula[a][t] || []).some(function (h) { return grupsDep[dep] && grupsDep[dep][h]; })) alt.push(a);
      });
      if (alt.length) out.altPerBloc[String(b.ID)] = alt;
    });
    return out;
  }
  /** Llegeix la resposta del motor: línies JSON (la darrera és el resultat) o, si el motor és antic, un sol JSON. */
  function llegeixFlux(resp) {
    var text = '';
    var final = function () {
      try { return JSON.parse(text); } catch (e) { /* línies */ }
      var linies = text.split('\n').filter(function (l) { return l.trim(); });
      for (var i = linies.length - 1; i >= 0; i--) {
        try { var j = JSON.parse(linies[i]); if (j && j.ok !== undefined) return j; } catch (e) { /* següent */ }
      }
      return null;
    };
    if (!resp.body || !resp.body.getReader) return resp.text().then(function (t) { text = t; return final(); });
    var lector = resp.body.getReader(), dec = new TextDecoder();
    var llegeix = function () {
      return lector.read().then(function (r) {
        if (r.done) { text += dec.decode(); return final(); }
        text += dec.decode(r.value, { stream: true });
        return llegeix();
      });
    };
    return llegeix();
  }
  /** Blocs que el motor ha deixat a la safata, agrupats pel motiu (excés de dades, impossible o falta de temps). */
  function llistaNoColocats(l) {
    var grups = {}, ordre = [];
    l.forEach(function (x) {
      var m = String(x.motiu || ''), clau = m.replace(/^[^:]*·[^:]*:\s*/, '');      // «2BAT-CT · ECOBAT: motiu» → motiu
      if (!grups[clau]) { grups[clau] = { tipus: x.tipus || '', ids: [] }; ordre.push(clau); }
      grups[clau].ids.push(x.id + (m !== clau ? ' (' + m.split(':')[0] + ')' : ''));
    });
    var titol = { 'excés': '📊 Hi ha més hores que lloc', impossible: '⛔ Les regles no es poden complir totes', temps: '⏱ No hi ha hagut prou temps' };
    var ord = { 'excés': 0, impossible: 1, temps: 2, '': 3 };
    var o = function (k) { var t = grups[k].tipus; return t in ord ? ord[t] : 3; };
    ordre.sort(function (a, b) { return o(a) - o(b); });
    return el('div', { class: 'avis avis-alerta ed-nocol' }, [el('strong', { text: l.length + (l.length === 1 ? ' bloc s\'ha quedat' : ' blocs s\'han quedat') + ' a la safata:' })].concat(ordre.map(function (k) {
      var g = grups[k];
      return el('details', {}, [el('summary', { text: (titol[g.tipus] ? titol[g.tipus] + ' — ' : '') + k + ' (' + g.ids.length + ')' }),
        el('p', { class: 'suau', text: g.ids.join(', ') })]);
    })).concat([el('p', { class: 'ajuda', text: 'Clica cada línia per veure els blocs. «Més hores que lloc» s\'ha de corregir a les dades (un grup, docent o aula amb més hores que franges); «prou temps» se sol resoldre calculant per parts o amb més temps.' })]));
  }

  function carregaProposta(res, grups, r, millora) {
    var pos = res.posicions || {}, ids = Object.keys(pos), posS = res.posicionsSessions || {};
    if (!ids.length && !Object.keys(posS).length) {
      obreModal('⚙️ El motor no ha trobat cap horari', [el('p', { text: res.missatge || ('Estat: ' + (res.estat || '?')) }),
        (res.noColocats || []).length ? el('p', { class: 'ajuda', text: 'Blocs sense cap lloc possible: ' + res.noColocats.map(function (x) { return x.id + ' (' + x.motiu + ')'; }).join('; ') }) : null].filter(Boolean),
        [boto('D\'acord', 'boto', function () { tancaModal(); })]);
      return;
    }
    var d0 = instantania(); d0.desc = millora ? 'Millora del motor' : 'Proposta del motor'; E.desfer.push(d0);
    var n = 0;
    ids.forEach(function (id) {
      var o = original(id); if (!o || !delMeu(o)) return;
      var p = pos[id], nou = {};
      if (String(o.Dia || '') !== p.Dia) nou.Dia = p.Dia;
      if (minuts(o.Inici) !== minuts(p.Inici)) nou.Inici = p.Inici;
      if (minuts(o.Final) !== minuts(p.Final)) nou.Final = p.Final;
      if (Object.keys(nou).length) { E.esborrany[id] = Object.assign({}, E.esborrany[id] || {}, nou); if (!nou.Dia) E.esborrany[id].Dia = p.Dia; n++; }
      else if (E.esborrany[id]) {          // torna a la posició original: es treu el canvi d'hora que hi havia a l'esborrany
        delete E.esborrany[id].Dia; delete E.esborrany[id].Inici; delete E.esborrany[id].Final;
        if (!Object.keys(E.esborrany[id]).length) delete E.esborrany[id];
      }
    });
    // Aula de teoria triada pel motor: s'escriu al bloc (com si l'hagués posat el cap)
    var nAules = 0;
    Object.keys(res.espaisTriats || {}).forEach(function (id) {
      var o = original(id); if (!o || !delMeu(o)) return;
      var r = res.espaisTriats[id];
      if (llista(o['Espais 1']).join('; ') === r) { if (E.esborrany[id]) { delete E.esborrany[id]['Espais 1']; if (!Object.keys(E.esborrany[id]).length) delete E.esborrany[id]; } return; }
      E.esborrany[id] = Object.assign({}, E.esborrany[id] || {}, { 'Espais 1': r }); nAules++;
    });
    // Sessions de la safata (dedicacions, guàrdies d'FP, tutories) que el motor ha col·locat
    var nS = 0;
    var posaS = function (id, p) {
      var so = sessioOriginal(id); if (!so || !sessioMeva(so) || esFix(so)) return false;
      var nou = Object.assign({}, E.ses[id] || {}, p);
      ['Dia', 'Inici', 'Final'].forEach(function (k) { if (String(so[k] == null ? '' : so[k]) === String(nou[k]) || (k !== 'Dia' && minuts(so[k]) != null && minuts(so[k]) === minuts(nou[k]))) delete nou[k]; });
      if (Object.keys(nou).length) { E.ses[id] = nou; return true; }
      delete E.ses[id]; return false;
    };
    Object.keys(posS).forEach(function (id) { if (posaS(id, { Dia: posS[id].Dia, Inici: posS[id].Inici, Final: posS[id].Final })) nS++; });
    var nSaf = 0;
    (res.blocsASafata || []).forEach(function (id) {
      var o = original(id); if (!o || !delMeu(o) || esFix(o)) return;
      E.esborrany[id] = Object.assign({}, E.esborrany[id] || {}, { Dia: '', Inici: '', Final: '' }); nSaf++;
    });
    (res.sessionsASafata || []).forEach(function (id) { if (posaS(id, { Dia: '', Inici: '', Final: '' })) nSaf++; });
    E.nomVersio = 'Motor: ' + grups.join(', ');
    var suma = function (x) { return Object.keys((x && x.obligatories) || {}).reduce(function (t, k) { return t + x.obligatories[k]; }, 0); };
    var cos = [
      el('p', {}, [el('strong', { text: n + (n === 1 ? ' bloc canvia' : ' blocs canvien') + ' de lloc' + (nS ? ' · ' + nS + ' sessions col·locades o mogudes' : '') + (nSaf ? ' · ' + nSaf + ' blocs o sessions tornen a la safata' : '') + (nAules ? ' · ' + nAules + ' blocs amb aula canviada' : '') }), ' · ' + (res.optim ? 'solució òptima' : 'bona solució') + ' en ' + (res.temps || '?') + ' s']),
      el('p', { text: 'Regles obligatòries incomplertes: ara ' + suma(res.ara) + ' → amb la proposta ' + suma(res.nou) })
    ];
    if ((res.noColocats || []).length) cos.push(llistaNoColocats(res.noColocats));
    if ((res.sessionsNoColocades || []).length) cos.push(el('p', { class: 'avis avis-alerta', text: 'Sessions que es queden a la safata: ' + res.sessionsNoColocades.slice(0, 8).map(function (x) { return x.motiu; }).join('; ') + (res.sessionsNoColocades.length > 8 ? '…' : '') }));
    if ((res.avisos || []).length) cos.push(el('p', { class: 'ajuda', text: 'Avisos: ' + res.avisos.slice(0, 6).join(' · ') }));
    cos.push(el('p', { class: 'ajuda', text: 'La proposta és a l\'editor com a canvis sense desar. Revisa-la a les finestres; si t\'agrada, clica «💾 Desa els canvis» (es desa com a versió «' + E.nomVersio + '»). Si no, «Descarta la proposta».' + (r && r.limit ? ' Usos d\'avui: ' + r.usos + '/' + r.limit + '.' : '') }));
    obreModal('⚙️ Proposta del motor', cos, [
      boto('Revisa-la', 'boto', function () { tancaModal(); repinta(); }),
      boto('✨ Millora-ho més', 'boto ed-boto-genera', function () { tancaModal(); repinta(); executaMotor(grups, (E.darrerMotor || {}).segons || 60, false, true); }),
      boto('Descarta la proposta', 'boto-secundari', function () { tancaModal(); desfes(); E.nomVersio = ''; })
    ]);
    repinta();
  }

  /* ================= Fitxa del docent: mòduls, dedicacions i guàrdies =================
   * Panell flotant (no tapa la pantalla): surt al costat de la finestra del docent, es pot moure per la capçalera
   * i es refresca sol cada vegada que canvia l'horari. */
  var DIA_CURT = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
  /** Editor d'un grup de sessions d'un docent (dedicació, guàrdia, càrrec): es desa de seguida, com l'editor de blocs. */
  function dialegEditaSessions(a, acr) {
    var x = a.x, n = a.ids.length;
    var hores = el('input', { type: 'number', min: '0', max: '40', step: '1', value: String(n), style: 'width:70px' });
    var docs = (files('Professorat') || []).filter(function (p) { return p['Acrònim'] && num(p.Jornada) !== 0; })
      .map(function (p) { return String(p['Acrònim']); }).sort(function (p, q) { return p.localeCompare(q, 'ca'); });
    var selD = el('select', {}, docs.map(function (d) { return el('option', { value: d, text: d + ' · ' + nomDocent(d) }); }));
    selD.value = acr;
    var espai = el('input', { type: 'text', value: a.espais.join(', '), placeholder: '(sense aula)', style: 'width:140px' });
    var ves = function (params, msg) {
      tancaModal();
      A.carregant(true);
      A.apiDirecta('editaSessions', Object.assign({ ids: a.ids }, params)).then(function (r) {
        (r.sessions || []).forEach(function (nou) {
          var vell = A.estat.pestanyes['Altres sessions'].files.filter(function (f) { return String(f.ID) === String(nou.ID); })[0];
          A.substitueixFila('Altres sessions', vell || null, nou);
        });
        A.toast(msg, 'ok'); repinta();
      }).catch(function (e) { if (!A.errorSessio || !A.errorSessio(e)) A.toast(e.message, 'error'); })
        .then(function () { A.carregant(false); });
    };
    obreModal('✏️ ' + (x.Codi || '') + (x.Nom ? ' · ' + x.Nom : ''), [
      el('p', { class: 'ajuda', text: 'Els canvis es desen de seguida. Si n\'afegeixes, les noves van a la safata; si en treus, primer es treuen les de la safata.' }),
      el('label', { class: 'ed-motor-op' }, ['Hores (sessions): ', hores, el('span', { class: 'suau', text: ' ara ' + n + (a.sense ? ' · ' + a.sense + ' a la safata' : '') })]),
      el('label', { class: 'ed-motor-op' }, ['Professor: ', selD]),
      el('label', { class: 'ed-motor-op' }, ['Aula: ', espai])
    ], [
      boto('💾 Desa', 'boto', function () {
        var p = {}, h = Math.round(Number(hores.value));
        if (isNaN(h) || h < 0 || h > 40) { A.toast('Hores no vàlides.', 'error'); return; }
        if (h !== n) p.hores = h;
        if (selD.value !== acr) p.docent = selD.value;
        if (espai.value.trim() !== a.espais.join(', ')) p.espai = espai.value.trim();
        if (!Object.keys(p).length) { tancaModal(); return; }
        if (h === 0) p = { esborra: true };
        ves(p, 'Desat: ' + (x.Codi || 'sessions') + (p.docent ? ' → ' + p.docent : '') + (p.hores != null ? ' · ' + h + ' h' : ''));
      }),
      boto('🗑 Esborra-les totes', 'boto-secundari', function () {
        if (!window.confirm('Vols esborrar les ' + n + ' sessions de ' + (x.Codi || '') + ' de ' + acr + '?')) return;
        ves({ esborra: true }, 'Esborrades les sessions de ' + (x.Codi || ''));
      }),
      boto('Cancel·la', 'boto-secundari', function () { tancaModal(); })
    ]);
  }
  function fitxaDocent(acr) {
    var x = null, y = null, AMPLE = 600;
    var w = document.querySelector('.ed-finestra[data-clau="' + ('Docent|' + acr).replace(/"/g, '\\"') + '"]');
    if (w) {
      var r = w.getBoundingClientRect();
      x = r.right + 12 + AMPLE <= window.innerWidth ? r.right + 12 : Math.max(8, r.left - AMPLE - 12);
      y = Math.max(8, Math.min(r.top, window.innerHeight - 400));
    }
    E.fitxa = { acr: acr, x: x == null ? window.innerWidth - AMPLE - 20 : x, y: y == null ? 90 : y, scroll: 0, tots: false };
    repinta();
  }
  function tancaFitxa() { E.fitxa = null; var p = document.querySelector('.ed-fitxa-panell'); if (p) p.remove(); }
  function pintaFitxa(arrel) {
    var F = E.fitxa; if (!F) return;
    var vell = document.querySelector('.ed-fitxa-panell');
    if (vell) { var c0 = vell.querySelector('.ed-fitxa-cos'); if (c0) F.scroll = c0.scrollTop; vell.remove(); }
    var acr = F.acr, Asg = window.Assignacio, Hor = window.Horari;
    var pendents = nCanvis(), potEditar = !pendents && Asg && Asg.editaBloc;
    var tornaObrir = function () { repinta(); };
    var cos = el('div', { class: 'ed-fitxa-cos' });
    var ordenaHora = function (a, b) { return (DIES.indexOf(a.Dia) - DIES.indexOf(b.Dia)) || ((minuts(a.Inici) || 0) - (minuts(b.Inici) || 0)); };
    var estat = function (x) { var p = teHora(x); return el('span', { class: 'ed-fitxa-estat ' + (p ? 'posat' : 'safata'), text: p ? '🗓 ' + DIA_CURT[x.Dia] + ' ' + x.Inici + '–' + x.Final : '📥 a la safata' }); };
    var xipGrup = function (g) { if (!g) return ''; var c = A.color(g); return el('span', { class: 'ed-fitxa-grup', text: g, style: 'background:' + c.fons + ';border-color:' + c.vora + ';color:' + c.text }); };
    var ull = function (fn) { return boto('👁', 'boto-petit boto-secundari', fn, 'Marca-ho a l\'horari del professor'); };
    // 👁: només ressalta el bloc a la finestra del docent (sense triar-lo per moure'l: ni lletres D G A ni altres marques)
    var marca = function (id) {
      E.actiu = 'Docent|' + acr; E.sel = null; E.selS = null;
      E.ressalta = E.ressalta === id ? null : id;
      repinta();
    };

    // ---- Files: primer les lectives (mòduls, tutoria, dedicacions lectives, pla lector) i després les de 19 a 24 h
    // (guàrdies, dedicacions no lectives, reunions…). Sessions iguals en una sola línia: 1 h+1 h.
    var tb = el('tbody'), hClasse = 0, nSafata = 0;
    var grupFila = function (text) { tb.appendChild(el('tr', { class: 'ed-fitxa-seccio' }, [el('td', { colspan: '4', text: text })])); };
    var meus = blocs().filter(function (b) { return docents(b).indexOf(acr) >= 0; });
    var perModul = {}, ordre = [];
    meus.forEach(function (b) { var k = b.Grup + '|' + b['Mòdul']; if (!perModul[k]) { perModul[k] = []; ordre.push(k); } perModul[k].push(b); });
    ordre.sort();
    var filesLect = [], filesNo = [];
    ordre.forEach(function (k) {
      var l = perModul[k].sort(ordenaHora), g = l[0].Grup, codi = l[0]['Mòdul'], m = Asg && Asg.materia ? Asg.materia(g, codi) : null;
      l.forEach(function (b, i) {
        var h = Asg && Asg.horesDocent ? Asg.horesDocent(b) : num(b.Durada); hClasse += h;
        var safata = !teHora(b); if (safata) nSafata++;
        var altres = docents(b).filter(function (x) { return x !== acr; });
        var acc = el('td', { class: 'ed-fitxa-acc' });
        if (!safata) acc.appendChild(ull(function () { marca(b.ID); }));
        if (delMeu(b)) acc.appendChild(boto('✏️', 'boto-petit boto-secundari', function () {
          if (!potEditar) { A.toast(pendents ? 'Desa primer els canvis de l\'horari («💾 Desa ara»).' : 'No es pot editar des d\'aquí.', 'error'); return; }
          Asg.editaBloc(original(b.ID), tornaObrir);
        }, 'Edita: canvia el professor (desassigna i assigna a un altre), la durada, la modalitat o l\'aula, o esborra el bloc'));
        filesLect.push(el('tr', { class: (i === 0 ? 'primer' : '') + (E.ressalta === b.ID ? ' marcat' : '') }, [
          el('td', {}, i === 0 ? [xipGrup(g)] : []),
          el('td', { text: i === 0 ? codi + (m && m.Nom ? ' · ' + m.Nom : '') : '' }),
          el('td', {}, [fmt(num(b.Durada)) + ' h' + (b.Modalitat && b.Modalitat !== 'Sol' ? ' · ' + b.Modalitat.toLowerCase() : '') + (altres.length ? ' amb ' + altres.join(', ') : ''),
            safata ? el('span', { class: 'ed-fitxa-estat safata', text: '📥 safata', title: 'Encara no és a l\'horari: és a la safata per col·locar' }) : '']),
          acc]));
      });
    });

    var ses = files('Altres sessions').map(efS).filter(function (x) { return String(x.Docent) === acr && x.Actiu !== false && !(E.ses[x.ID] || {}).esborra; });
    var lectiu = { 'Tutoria': 1, 'Dedicació lectiva': 2, 'Pla lector': 3 }, noLectiu = { 'Guàrdia': 1, 'Càrrec o dedicació': 2, 'Reunió': 3 };
    var agrup = {}, claus = [], hTipus = {};
    ses.forEach(function (x) {
      var t = Hor && Hor.tipusSessio ? Hor.tipusSessio(x) : (x.Tipus || 'Altres');
      var h = Asg && Asg.horesSessio ? Asg.horesSessio(x) : 0;
      hTipus[t] = (hTipus[t] || 0) + h;
      var k = t + '|' + (x.Codi || '') + '|' + (x.Nom || '') + '|' + (x.Grup || '');
      if (!agrup[k]) { agrup[k] = { t: t, x: x, hores: [], total: 0, sense: 0, espais: [], ids: [] }; claus.push(k); }
      agrup[k].ids.push(x.ID);
      agrup[k].hores.push(h); agrup[k].total += h; if (!teHora(x)) agrup[k].sense++;
      if (x.Espai && agrup[k].espais.indexOf(x.Espai) < 0) agrup[k].espais.push(x.Espai);
    });
    var hLectSes = 0, hNo = 0;
    // 👁 marca les sessions a l'horari · ✏️ edita-les (hores, professor, aula o esborrar), com els mòduls
    var accSessions = function (a) {
      var td = el('td', { class: 'ed-fitxa-acc' });
      if (a.sense < a.ids.length) td.appendChild(ull(function () {
        E.actiu = 'Docent|' + acr; E.sel = null; E.selS = null; E.ressalta = null;
        E.ressaltaS = E.ressaltaS && E.ressaltaS[0] === a.ids[0] ? null : a.ids.slice();
        repinta();
      }));
      var so = sessioOriginal(a.ids[0]);
      var esAdmin = ((A.estat.perfil && A.estat.perfil.rols) || []).indexOf('Administrador') >= 0;   // varien els valors de Càrrecs
      if (esAdmin && a.t !== 'Reunió' && so && sessioMeva(so)) td.appendChild(boto('✏️', 'boto-petit boto-secundari', function () {
        if (pendents) { A.toast('Desa primer els canvis de l\'horari («💾 Desa ara»).', 'error'); return; }
        dialegEditaSessions(a, acr);
      }, 'Edita: quantes hores, a quin professor, a quina aula, o esborra-les'));
      return td;
    };
    claus.sort(function (a, b) {
      var A1 = agrup[a], B1 = agrup[b];
      var oa = lectiu[A1.t] || 10 + (noLectiu[A1.t] || 9), ob = lectiu[B1.t] || 10 + (noLectiu[B1.t] || 9);
      return oa - ob || String(A1.x.Codi || '').localeCompare(String(B1.x.Codi || ''), 'ca');
    }).forEach(function (k) {
      var a = agrup[k], esL = !!lectiu[a.t];
      if (esL) hLectSes += a.total; else hNo += a.total;
      var hores = fmt(a.total) + 'h';            // total d'hores (guàrdies, dedicacions i reunions)
      (esL ? filesLect : filesNo).push(el('tr', { class: a.t === 'Tutoria' ? 'primer' : '' }, [
        el('td', {}, [xipGrup(a.x.Grup)]),
        el('td', { text: (a.x.Codi || '') + (a.x.Nom ? ' · ' + a.x.Nom : '') }),
        el('td', {}, [hores + (a.espais.length ? ' · ' + a.espais.join(', ') : ''), a.sense ? el('span', { class: 'ed-fitxa-estat safata', text: a.sense + ' sense hora' }) : '']),
        accSessions(a)]));
    });
    grupFila('Lectives = ' + fmt(hClasse + hLectSes) + 'h');
    if (filesLect.length) filesLect.forEach(function (f) { tb.appendChild(f); });
    else tb.appendChild(el('tr', {}, [el('td', { colspan: '4', class: 'buit', text: 'No té cap mòdul assignat.' })]));
    if (filesNo.length) { grupFila('Dedicacions = ' + fmt(hNo) + 'h'); filesNo.forEach(function (f) { tb.appendChild(f); }); }
    var taula = el('table', { class: 'ed-fitxa-taula' }, [el('thead', {}, [el('tr', {}, ['Grup', 'Activitat', 'Hores', ''].map(function (t) { return el('th', { text: t }); }))]), tb]);

    // ---- Resum i avís de canvis pendents (amb «Desa ara»)
    var hDed = hTipus['Dedicació lectiva'] || 0, hG = hTipus['Guàrdia'] || 0;
    cos.appendChild(el('div', { class: 'ed-fitxa-resum' }, [
      // Lectives = classes + tutoria (i pla lector); Dedicació = dedicacions no lectives i reunions
      el('strong', { text: 'Total ' + fmt(hClasse + hLectSes + hNo) + 'h' }),
      el('span', { text: '· 📚 Lectives ' + fmt(hClasse + (hTipus['Tutoria'] || 0) + (hTipus['Pla lector'] || 0)) + 'h' }),
      el('span', { text: '· ✦ Dedic. lectiva ' + fmt(hDed) + 'h' }),
      el('span', { text: '· ★ Dedicació ' + fmt(hNo - hG) + 'h' }),
      el('span', { text: '· 🛡 Guàrdies ' + fmt(hG) + 'h' }), el('span', { class: 'espai' }),
      el('span', { class: nSafata ? 'avis' : 'ok', text: nSafata ? '📥 ' + nSafata + (nSafata === 1 ? ' bloc' : ' blocs') + ' a la safata' : '✓ Tot col·locat' })]));
    if (pendents) cos.appendChild(el('div', { class: 'ed-fitxa-pendents' }, [
      el('span', { text: 'Tens ' + pendents + (pendents === 1 ? ' canvi' : ' canvis') + ' de l\'horari sense desar: desa\'ls per poder assignar o editar mòduls.' }),
      boto('💾 Desa ara', 'boto-petit', function () { desa(); })]));
    cos.appendChild(taula);

    // ---- Assignar-li un mòdul (del departament; amb la casella, qualsevol)
    if (Asg && Asg.nouBloc) {
      var depMod = {};
      files('Mòduls per grup').forEach(function (f) { depMod[f.Grup + '|' + f['Mòdul']] = String(f.Departament || ''); });
      var l0 = limits(), totsOk = !l0;
      var grupsDe = function () {
        var g = {};
        files('Mòduls per grup').forEach(function (f) { if (f.Grup && (F.tots && totsOk || String(f.Departament) === String(E.dep))) g[String(f.Grup)] = true; });
        return Object.keys(g).filter(function (x) { return !(/^\d(ESO|BAT)/i.test(x) && !/^\dESO-[A-Z]$/i.test(x) && !/^\dBAT-[A-Z]{2}$/i.test(x)); }).sort();
      };
      var selG = el('select'), selM = el('select');
      var omple = function () {
        var gAbans = selG.value;
        selG.innerHTML = ''; selG.appendChild(el('option', { value: '', text: 'Grup…' }));
        grupsDe().forEach(function (g) { selG.appendChild(el('option', { value: g, text: g })); });
        if (gAbans && grupsDe().indexOf(gAbans) >= 0) selG.value = gAbans;
        ompleM();
      };
      var ompleM = function () {
        selM.innerHTML = ''; selM.appendChild(el('option', { value: '', text: 'Mòdul…' }));
        files('Mòduls per grup').filter(function (f) { return String(f.Grup) === selG.value && (F.tots && totsOk || String(f.Departament) === String(E.dep)); }).forEach(function (f) {
          var fet = blocs().filter(function (b) { return String(b.Grup) === selG.value && String(b['Mòdul']) === String(f['Mòdul']); }).reduce(function (t, b) { return t + num(b.Durada); }, 0);
          var m = Asg.materia ? Asg.materia(selG.value, f['Mòdul']) : null, tot = num(m && m['Hores setmana']);
          selM.appendChild(el('option', { value: f['Mòdul'], text: f['Mòdul'] + (m && m.Nom ? ' · ' + m.Nom : '') + (tot ? ' (' + fmt(fet) + '/' + fmt(tot) + ' h)' : '') }));
        });
        selM.disabled = !selG.value;
      };
      selG.addEventListener('change', ompleM);
      omple();
      var assigna = el('div', { class: 'ed-fitxa-assigna' }, [el('span', { class: 'ed-fitxa-etiq', text: '➕ Assigna-li un mòdul:' }), selG, selM,
        boto('Assigna-li', 'boto-petit', function () {
          if (!potEditar) { A.toast('Desa primer els canvis de l\'horari («💾 Desa ara»).', 'error'); return; }
          if (!selG.value || !selM.value) { A.toast('Tria el grup i el mòdul.', 'error'); return; }
          Asg.nouBloc(selG.value, selM.value, acr, tornaObrir);
        }, 'Crea un bloc d\'aquest mòdul per a ' + acr + ': anirà a la safata per col·locar-lo')]);
      if (totsOk) {
        var cb = el('input', { type: 'checkbox' }); cb.checked = !!F.tots;
        cb.addEventListener('change', function () { F.tots = cb.checked; omple(); });
        assigna.appendChild(el('label', { class: 'ed-fitxa-tots' }, [cb, ' tots els departaments']));
      }
      cos.appendChild(assigna);
    }
    cos.appendChild(el('p', { class: 'ajuda', text: '👁 marca el bloc o les sessions a l\'horari · ✏️ als mòduls obre l\'editor del bloc (professor, durada, modalitat, aula o esborrar); a les dedicacions i guàrdies, canvia\'n les hores, el professor o l\'aula. Per canviar-ne l\'hora, arrossega-les a l\'horari.' }));

    // ---- Panell amb capçalera per moure'l
    var cap = el('div', { class: 'ed-fitxa-cap', title: 'Arrossega per moure' }, [
      el('span', { class: 'ed-fitxa-titol', text: '📋 ' + acr + ' · ' + nomDocent(acr) }),
      boto('✕', 'ed-fin-b', function () { tancaFitxa(); }, 'Tanca')]);
    var p = el('div', { class: 'ed-fitxa-panell' }, [cap, cos]);
    // Sempre dins la pantalla: si no hi cap per sota, puja; l'alçada màxima és la que queda fins a baix
    var encaixa = function () {
      var alt = Math.min(p.scrollHeight, window.innerHeight - 16);
      if (F.y + alt > window.innerHeight - 8) F.y = Math.max(8, window.innerHeight - 8 - alt);
      p.style.left = F.x + 'px'; p.style.top = F.y + 'px'; p.style.maxHeight = (window.innerHeight - F.y - 8) + 'px';
    };
    p.style.left = F.x + 'px'; p.style.top = F.y + 'px';
    cap.addEventListener('mousedown', function (ev) {
      if (ev.target.closest('button')) return;
      ev.preventDefault();
      var x0 = ev.clientX, y0 = ev.clientY, fx = F.x, fy = F.y;
      function mou(e) {
        F.x = Math.max(0, Math.min(window.innerWidth - 120, fx + e.clientX - x0));
        F.y = Math.max(0, Math.min(window.innerHeight - 40, fy + e.clientY - y0));
        p.style.left = F.x + 'px'; p.style.top = F.y + 'px'; p.style.maxHeight = (window.innerHeight - F.y - 8) + 'px';
      }
      function deixa() { document.removeEventListener('mousemove', mou); document.removeEventListener('mouseup', deixa); }
      document.addEventListener('mousemove', mou); document.addEventListener('mouseup', deixa);
    });
    p.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') tancaFitxa(); });
    arrel.appendChild(p);
    encaixa();
    if (F.scroll) cos.scrollTop = F.scroll;
  }

  function tancaModal() { if (E.modal) { E.modal.remove(); E.modal = null; } }
  function obreModal(titol, cos, accions) {
    tancaModal();
    var fons = el('div', { class: 'modal-fons' });
    var caixa = el('div', { class: 'modal ed-modal' }, [el('h3', { text: titol })].concat(cos).concat([el('div', { class: 'ed-accions' }, accions)]));
    fons.appendChild(caixa);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) { tancaModal(); repinta(); } });
    caixa.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { tancaModal(); repinta(); } });
    document.body.appendChild(fons);
    E.modal = fons;
    var p = caixa.querySelector('.ed-accio'); if (p) p.focus();
  }
  function opcio(titol, desc, classe, fn) {
    var b = el('button', { type: 'button', class: 'ed-accio ' + (classe || '') }, [el('strong', { text: titol }), desc ? el('span', { text: desc }) : null]);
    b.addEventListener('click', function () { tancaModal(); fn(); if (E.ultimMogut) { uneixSiCal(E.ultimMogut); E.ultimMogut = null; } E.sel = null; repinta(); });
    return b;
  }

  function dialegDecisio(b, pos, cf, abans) {
    var canvi = { Dia: pos.Dia, Inici: pos.Inici, Final: pos.Final };
    var desc = b['Mòdul'] + ' (' + b.Grup + ') a ' + pos.Dia + ' ' + pos.Inici + '–' + pos.Final;
    var amb = {}, blocsConf = [];
    cf.forEach(function (z) { if (z.bloc && (z.gravetat === 'alta' || z.tipus === 'docent') && !amb[z.bloc.ID]) { amb[z.bloc.ID] = true; blocsConf.push(z.bloc); } });
    var nomesDocent = cf.filter(function (z) { return z.bloc; }).every(function (z) { return z.tipus === 'docent'; }) && blocsConf.length;
    var aula = cf.filter(function (z) { return z.tipus === 'aula'; });
    var accions = [];

    // 1. Intercanviar amb un sol bloc en conflicte
    if (blocsConf.length === 1 && abans) {
      var o = blocsConf[0], xo = abans.ini >= 15 * 60 ? 'tarda' : xarxaMati(o);
      var kAbans = graelles()[xo] ? graelles()[xo].map(function (f) { return f.ini; }).indexOf(abans.ini) : -1;
      var posO = kAbans >= 0 ? posicio(o, abans.Dia, xo, kAbans) : null;
      if (posO && (xo === 'tarda' || xo === xarxaMati(o))) {
        var simB = Object.assign({}, b, canvi), copia = E.esborrany;
        E.esborrany = JSON.parse(JSON.stringify(copia)); E.esborrany[b.ID] = Object.assign({}, E.esborrany[b.ID] || {}, canvi);
        var cfO = conflictes(o, posO).filter(function (z) { return !z.bloc || String(z.bloc.ID) !== String(b.ID); });
        E.esborrany = copia;
        void simB;
        accions.push(opcio('⇄ Intercanvia amb ' + o['Mòdul'] + ' (' + o.Grup + ')',
          o['Mòdul'] + ' passa a ' + abans.Dia + ' ' + posO.Inici + '–' + posO.Final + (cfO.length ? ' · ' + cfO.length + ' avís/os allà' : ' · sense conflictes allà'),
          cfO.some(function (z) { return z.gravetat === 'alta'; }) ? 'risc' : 'bona', function () {
            aplicaVarios([{ id: b.ID, canvi: canvi }, { id: o.ID, canvi: { Dia: posO.Dia, Inici: posO.Inici, Final: posO.Final } }], 'Intercanviar ' + b['Mòdul'] + ' i ' + o['Mòdul']);
          }));
      }
    }
    // 1b. Intercanvi en cadena: els blocs que hi molesten passen a la seva millor franja lliure
    var molesten = blocsConf.filter(function (o) { return teHora(o); });
    var ch = cadena(b, pos, molesten);
    // si la cadena és el mateix que l'intercanvi directe (el bloc que molesta va on era aquest), no es repeteix
    if (ch && abans && ch.passos.length === 1 && ch.passos[0].pos.Dia === abans.Dia && ch.passos[0].pos.ini === abans.ini && blocsConf.length === 1) ch = null;
    if (ch) {
      var dCurt = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
      accions.push(opcio('🔁 Intercanvi en cadena',
        ch.passos.map(function (p) { return p.o['Mòdul'] + ' (' + p.o.Grup + ') passa a ' + dCurt[p.pos.Dia] + ' ' + p.pos.Inici + '–' + p.pos.Final; }).join(' · ') +
        (ch.niv === 'ok' ? ' · tot queda sense conflictes' : ' · només queden recomanacions lleus'), 'bona', function () {
          aplicaVarios(ch.canvis, 'Intercanvi en cadena de ' + b['Mòdul']);
        }));
    }
    // 2a. Aules de teoria de referència (Tauler › Espais): qui hi té privilegi
    var refs = window.EspaisOcupacio && window.EspaisOcupacio.refsPerAula ? window.EspaisOcupacio.refsPerAula() : {};
    var tornB = pos.ini >= 15 * 60 ? 'tarda' : 'matí', senseDret = [], potTreure = [];
    aula.forEach(function (z) {
      z.aules.forEach(function (a) {
        var r = refs[a] && refs[a][tornB]; if (!r || !r.length) return;
        var jo = r.indexOf(String(b.Grup)) >= 0, ell = z.bloc && r.indexOf(String(z.bloc.Grup)) >= 0;
        if (!jo && z.bloc && ell) senseDret.push({ a: a, o: z.bloc, r: r });
        else if (jo && z.bloc && !ell && !esFix(z.bloc)) potTreure.push({ a: a, o: z.bloc });
      });
    });
    if (senseDret.length) {
      // Sense privilegi: no es pot posar el bloc a l'aula ni fer fora qui la té de referència
      var sd = senseDret[0];
      aula = aula.filter(function (z) { return !senseDret.some(function (x) { return x.o === z.bloc; }); });
      var lliuresT = aulesLliures(b, pos);
      var selT = el('select', { class: 'cerca' });
      lliuresT.slice(0, 80).forEach(function (e) { selT.appendChild(el('option', { value: e.ID, text: e.ID + (e.Nom ? ' · ' + e.Nom : '') })); });
      var accionsS = [];
      if (lliuresT.length) accionsS.push(el('div', { class: 'ed-accio-amb-camp' }, [opcio('🚪 Col·loca-ho en una altra aula', 'Canvia ' + sd.a + ' per l\'aula triada', 'bona', function () {
        var nova = selT.value, c2 = Object.assign({}, canvi);
        ['Espais 1', 'Espais 2'].forEach(function (k) { var l = llista(b[k]); if (l.indexOf(sd.a) >= 0) c2[k] = l.map(function (x) { return x === sd.a ? nova : x; }).join('; '); });
        aplica(b.ID, c2, 'Moure ' + b['Mòdul'] + ' a una altra aula');
      }), selT]));
      accionsS.push(opcio('Cancel·la', 'No mou res', 'neutra', function () { }));
      obreModal('⛔ ' + sd.a + ' no és l\'aula de referència de ' + b.Grup, [
        el('p', { text: sd.a + ' és l\'aula de teoria de referència de ' + sd.r.join(', ') + ' (' + tornB + '), i ara hi ha ' + sd.o['Mòdul'] + ' de ' + sd.o.Grup + '. ' + b.Grup + ' no hi té privilegi: no el pots fer fora.' }),
        el('p', { class: 'ajuda', text: 'Pots posar el bloc en una altra aula lliure a aquesta hora, o deixar-lo on era.' })], accionsS);
      return;
    }
    potTreure.forEach(function (x) {
      var o = x.o, posO = { Dia: o.Dia, ini: minuts(o.Inici), fi: minuts(o.Final) };
      var teoria = {}; files('Espais').forEach(function (e) { if (String(e.Tipus || '') === 'Aula de teoria' || /Aula de teoria/.test(String(e['També és'] || ''))) teoria[String(e.ID)] = true; });
      var lliuresO = aulesLliures(o, posO).filter(function (e) { return teoria[String(e.ID)] && String(e.ID) !== x.a; });
      if (!lliuresO.length) return;
      var selO = el('select', { class: 'cerca' });
      lliuresO.forEach(function (e) { selO.appendChild(el('option', { value: e.ID, text: e.ID + (e.Nom ? ' · ' + e.Nom : '') + (refs[e.ID] && !refs[e.ID][tornB].length ? '' : refs[e.ID] ? ' (referència de ' + refs[e.ID][tornB].join(', ') + ')' : '') })); });
      accions.push(el('div', { class: 'ed-accio-amb-camp' }, [opcio('🏫 Col·loca-ho i canvia l\'aula de ' + o['Mòdul'] + ' (' + o.Grup + ')',
        x.a + ' és l\'aula de referència de ' + b.Grup + ': ' + o.Grup + ' passa a l\'aula triada (el seu cap rebrà un avís)', 'bona', function () {
          var nova = selO.value, c2 = { desallotja: true };
          ['Espais 1', 'Espais 2'].forEach(function (k) { var l = llista(o[k]); if (l.indexOf(x.a) >= 0) c2[k] = l.map(function (y) { return y === x.a ? nova : y; }).join('; '); });
          aplicaVarios([{ id: b.ID, canvi: canvi }, { id: o.ID, canvi: c2 }], 'Moure ' + b['Mòdul'] + ' a la seva aula de referència (' + o.Grup + ' a ' + nova + ')');
        }), selO]));
    });

    // 2. Canviar d'aula si el conflicte és d'aula
    if (aula.length) {
      var lliures = aulesLliures(b, pos), actuals = espaisDe(b);
      var ocupades = {}; aula.forEach(function (z) { z.aules.forEach(function (a) { ocupades[a] = true; }); });
      var tipusActual = {};
      files('Espais').forEach(function (e) { if (actuals.indexOf(String(e.ID)) >= 0) tipusActual[e.Tipus] = true; });
      lliures.sort(function (x, y) { return (tipusActual[y.Tipus] ? 1 : 0) - (tipusActual[x.Tipus] ? 1 : 0) || String(x.ID).localeCompare(String(y.ID), 'ca'); });
      var selA = el('select', { class: 'cerca' });
      lliures.slice(0, 80).forEach(function (e) { selA.appendChild(el('option', { value: e.ID, text: e.ID + (e.Nom ? ' · ' + e.Nom : '') + (tipusActual[e.Tipus] ? ' ★' : '') })); });
      if (lliures.length) {
        var bt = opcio('🚪 Col·loca-ho i canvia l\'aula ocupada', 'Substitueix ' + Object.keys(ocupades).join(', ') + ' per l\'aula triada (★ = mateix tipus)', 'bona', function () {
          var nova = selA.value, c2 = Object.assign({}, canvi);
          ['Espais 1', 'Espais 2'].forEach(function (k) {
            var l = llista(b[k]); if (!l.length) return;
            var m = l.map(function (a) { return ocupades[a] ? nova : a; }).filter(function (a, i, v) { return v.indexOf(a) === i; });
            if (m.join('; ') !== l.join('; ')) c2[k] = m.join('; ');
          });
          aplica(b.ID, c2, 'Moure ' + b['Mòdul'] + ' i canviar d\'aula');
        });
        accions.push(el('div', { class: 'ed-accio-amb-camp' }, [bt, selA]));
      }
      // Duplicitat a l'espai: els dos grups comparteixen l'aula a la mateixa hora (queda l'avís a l'horari)
      var quiAula = aula.map(function (z) { return z.bloc ? z.bloc.Grup : ''; }).filter(function (g, i, v) { return g && v.indexOf(g) === i; });
      accions.push(opcio('👥 Col·loca-ho compartint l\'aula', 'Duplicitat a l\'espai: ' + b.Grup + (quiAula.length ? ' i ' + quiAula.join(', ') : '') + ' faran classe alhora a ' + Object.keys(ocupades).join(', ') + ' (l\'avís es manté a l\'horari)', 'risc', function () {
        aplica(b.ID, canvi, 'Moure ' + b['Mòdul'] + ' compartint l\'aula ' + Object.keys(ocupades).join(', '));
      }));
    }
    // 3. Franja compartida (setmanes alternes) si només coincideix el docent
    if (nomesDocent) {
      accions.push(opcio('⇆ Marca-ho com a franja compartida', 'Els blocs s\'alternen (setmanes o dies) i les hores compten una sola vegada', '', function () {
        var l = [{ id: b.ID, canvi: Object.assign({ 'Franja compartida': true }, canvi) }];
        blocsConf.forEach(function (o) { l.push({ id: o.ID, canvi: { 'Franja compartida': true } }); });
        aplicaVarios(l, 'Franja compartida ' + b['Mòdul']);
      }));
    }
    // 4. Enviar els blocs en conflicte a la safata (els fixats no es mouen)
    if (blocsConf.length && !blocsConf.some(noMovible)) {
      accions.push(opcio('📥 Col·loca-ho i envia a la safata els blocs en conflicte (' + blocsConf.length + ')',
        blocsConf.map(function (o) { return o['Mòdul'] + ' ' + o.Grup; }).join(', '), '', function () {
          var l = [{ id: b.ID, canvi: canvi }];
          blocsConf.forEach(function (o) { l.push({ id: o.ID, canvi: { Dia: '', Inici: '', Final: '' } }); });
          aplicaVarios(l, 'Moure ' + b['Mòdul'] + ' i treure els blocs en conflicte');
        }));
    }
    // 5. Col·locar igualment / cancel·lar
    accions.push(opcio('Col·loca-ho igualment', 'Es queda amb ' + cf.length + ' conflicte/s o avís/os marcats a l\'horari', 'risc', function () {
      aplica(b.ID, canvi, 'Moure ' + b['Mòdul'] + ' (amb conflictes)');
    }));
    accions.push(opcio('Cancel·la', 'No mou res', 'neutra', function () { }));

    obreModal(GRAVETAT[pitjor(cf)].icona + ' ' + desc, [
      el('p', { class: 'ajuda', text: 'En aquesta posició hi ha ' + cf.length + (cf.length === 1 ? ' problema' : ' problemes') + '. Tria què vols fer:' }),
      llistaConflictes(cf)
    ], accions);
  }

  function dialegAula(b, pos) {
    var lliures = aulesLliures(b, pos);
    var selA = el('select', { class: 'cerca' });
    lliures.forEach(function (e) { selA.appendChild(el('option', { value: e.ID, text: e.ID + (e.Nom ? ' · ' + e.Nom : '') })); });
    var actual = llista(b['Espais 1']);
    var selVella = el('select', { class: 'cerca' });
    espaisDe(b).forEach(function (a) { selVella.appendChild(el('option', { value: a, text: a })); });
    var afegir = el('option', { value: '', text: '(afegeix una aula nova)' }); selVella.appendChild(afegir);
    void actual;
    obreModal('🚪 Aula de ' + b['Mòdul'] + ' (' + b.Grup + ') · ' + b.Dia + ' ' + b.Inici + '–' + b.Final, [
      el('p', { class: 'ajuda', text: lliures.length + ' aules assignables lliures en aquesta franja.' }),
      el('label', { class: 'camp' }, [el('span', { text: 'Aula que canvies' }), selVella]),
      el('label', { class: 'camp' }, [el('span', { text: 'Aula nova' }), selA])
    ], [
      opcio('Aplica', 'Canvia l\'aula del bloc', 'bona', function () {
        var vella = selVella.value, nova = selA.value, c2 = {};
        if (!nova) return;
        ['Espais 1', 'Espais 2'].forEach(function (k) {
          var l = llista(b[k]);
          if (k === 'Espais 2' && !duesParts(b)) return;
          if (!vella && k === 'Espais 1') { l.push(nova); c2[k] = l.filter(function (a, i, v) { return v.indexOf(a) === i; }).join('; '); return; }
          if (l.indexOf(vella) >= 0) c2[k] = l.map(function (a) { return a === vella ? nova : a; }).filter(function (a, i, v) { return v.indexOf(a) === i; }).join('; ');
        });
        aplica(b.ID, c2, 'Canviar l\'aula de ' + b['Mòdul']);
      }),
      opcio('Cancel·la', '', 'neutra', function () { })
    ]);
  }

  /* ================= Versions (cada desat és una versió del departament) ================= */
  function nomVersioInput(n) {
    var i = el('input', { type: 'text', class: 'ed-nom-versio', placeholder: 'Nom de la versió (opcional)', maxlength: '80', title: 'Si vols, posa un nom a aquesta versió (p. ex. «Proposta A»). Es desa en clicar «Desa els canvis».' });
    i.value = E.nomVersio || '';
    i.disabled = !n;
    i.addEventListener('input', function () { E.nomVersio = i.value; });
    return i;
  }
  function etiquetaVersio(v) {
    var m = String(v.data || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/);
    var quan = m ? m[3] + '/' + m[2] + ' ' + m[4] : v.data;
    var qui = String(v.usuari || '').split('@')[0];
    var n = (v.blocs ? v.blocs + (v.blocs === 1 ? ' bloc' : ' blocs') : '') + (v.blocs && v.sessions ? ', ' : '') + (v.sessions ? v.sessions + (v.sessions === 1 ? ' sessió' : ' sessions') : '');
    return quan + ' · ' + qui + (v.nom ? ' · «' + v.nom + '»' : '') + (n ? ' (' + n + ')' : '');
  }
  function selectorVersions() {
    E.versions = E.versions || {};
    var dep = E.dep, llista = E.versions[dep];
    var s = el('select', { class: 'ed-versions', title: 'Versions desades del departament: tria\'n una per carregar-la com a esborrany' });
    s.appendChild(el('option', { value: '', text: '🕘 Versions…' }));
    if (!dep) { s.disabled = true; return s; }
    if (!llista) {
      s.appendChild(el('option', { value: '', text: 'Carregant…', disabled: 'disabled' }));
      if (!E.carregantVersions) {
        E.carregantVersions = true;
        A.apiDirecta('versionsHorari', { dep: dep }).then(function (r) { E.versions[dep] = r.versions || []; })
          .catch(function () { E.versions[dep] = []; })
          .then(function () { E.carregantVersions = false; repinta(); });
      }
      return s;
    }
    if (!llista.length) s.appendChild(el('option', { value: '', text: 'Encara no hi ha cap versió desada', disabled: 'disabled' }));
    llista.forEach(function (v, i) { s.appendChild(el('option', { value: v.id, text: (i === 0 ? '● ' : '') + etiquetaVersio(v) + (i === 0 ? ' · actual' : '') })); });
    if (llista.length) s.appendChild(el('option', { value: '__inici', text: '⏮ Abans del primer desat' }));
    s.addEventListener('change', function () {
      var id = s.value; if (!id) return;
      var v = llista.filter(function (x) { return x.id === id; })[0];
      carregaVersio(id === '__inici' ? '' : id, v ? etiquetaVersio(v) : 'abans del primer desat');
      s.value = '';
    });
    return s;
  }
  /** Finestra de versions: llista dels desats del departament; tornar a una versió o canviar-ne el nom. */
  function dialegVersions() {
    var dep = E.dep; if (!dep) return;
    E.versions = E.versions || {};
    var cos = el('div', { class: 'ed-versions-llista' }, [el('p', { class: 'suau', text: 'Carregant…' })]);
    obreModal('🕘 Versions de ' + (departaments().filter(function (d) { return d.id === dep; })[0] || { nom: dep }).nom, [
      el('p', { class: 'ajuda', text: 'Cada «Desa els canvis» és una versió. Tria\'n una per tornar a aquell horari (es carrega com a esborrany: no es grava res fins que desis). Amb ✏️ li pots posar o canviar el nom.' }),
      cos
    ], [opcio('Tanca', '', 'neutra', function () { })]);
    function pinta(llista) {
      cos.innerHTML = '';
      if (!llista.length) { cos.appendChild(el('p', { class: 'suau', text: 'Encara no hi ha cap versió desada.' })); return; }
      llista.concat([{ id: '__inici' }]).forEach(function (v, i) {
        var inici = v.id === '__inici';
        var fila = el('div', { class: 'ed-versio' + (i === 0 ? ' actual' : '') });
        var text = el('div', { class: 'ed-versio-text' }, inici ? [el('strong', { text: '⏮ Abans del primer desat' })] : [
          el('strong', { text: v.nom || 'Sense nom' }),
          el('span', { class: 'suau', text: ' · ' + etiquetaVersio(Object.assign({}, v, { nom: '' })) + (i === 0 ? ' · actual' : '') })]);
        var bTorna = boto('↩ Torna-hi', 'boto-secundari boto-petit', function () { tancaModal(); carregaVersio(inici ? '' : v.id, inici ? 'abans del primer desat' : etiquetaVersio(v)); });
        fila.appendChild(text);
        if (!inici) {
          var bNom = boto('✏️', 'boto-secundari boto-petit', function () {
            var inp = el('input', { type: 'text', maxlength: '80', value: v.nom || '', placeholder: 'Nom de la versió', class: 'ed-versio-nom' });
            var ok = boto('✓', 'boto-petit', function () { desaNom(v, inp.value.trim(), llista); });
            inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); desaNom(v, inp.value.trim(), llista); } if (ev.key === 'Escape') { ev.stopPropagation(); pinta(llista); } });
            text.innerHTML = ''; text.appendChild(inp); text.appendChild(ok); inp.focus(); inp.select();
          }, 'Canvia el nom d\'aquesta versió');
          fila.appendChild(bNom);
        }
        fila.appendChild(bTorna);
        cos.appendChild(fila);
      });
    }
    function desaNom(v, nom, llista) {
      A.apiDirecta('reanomenaVersio', { id: v.id, nom: nom, dep: dep }).then(function () {
        v.nom = nom; A.toast('Nom de la versió desat', 'ok'); pinta(llista);
      }).catch(function (e) { if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
    }
    A.apiDirecta('versionsHorari', { dep: dep }).then(function (r) { E.versions[dep] = r.versions || []; pinta(E.versions[dep]); })
      .catch(function (e) { cos.innerHTML = ''; cos.appendChild(el('p', { class: 'avis avis-alerta', text: e.message })); });
  }
  /** Carrega una versió com a esborrany: no s'escriu res fins que es clica «Desa els canvis». */
  function carregaVersio(id, etiqueta) {
    var n = nCanvis();
    if (n && !window.confirm('Tens ' + n + ' canvis sense desar. Si carregues la versió, es descartaran. Continuar?')) return;
    A.carregant(true, 'Carregant la versió…');
    A.apiDirecta('estatVersioHorari', { dep: E.dep, id: id }).then(function (r) {
      A.carregant(false);
      var d0 = instantania(); d0.desc = 'Carregar versió'; E.desfer.push(d0);
      E.esborrany = {}; E.ses = {}; E.dis = {}; E.sel = null; E.selS = null;
      var nb = 0, ns = 0, noRec = 0, alie = 0;
      var igual = function (k, a, b) {
        if (k === 'Fix') return nivellFix(a) === nivellFix(b);
        if (k === 'Franja compartida') return (a === true) === (b === true);
        if (k === 'Inici' || k === 'Final') return minuts(a) === minuts(b) || String(a == null ? '' : a) === String(b == null ? '' : b);
        if (k === 'Durada') return num(a) === num(b);
        if (k === 'Actiu') return (a !== false) === (b !== false && String(b) !== 'false');
        return String(a == null ? '' : a) === String(b == null ? '' : b);
      };
      Object.keys(r.blocs || {}).forEach(function (bid) {
        var o = original(bid); if (!o) return;
        if (!delMeu(o)) { alie++; return; }
        var ab = r.blocs[bid], nou = {};
        Object.keys(ab).forEach(function (k) { if (!igual(k, o[k], ab[k])) nou[k] = ab[k]; });
        if (Object.keys(nou).length) { E.esborrany[bid] = nou; nb++; }
      });
      Object.keys(r.sessions || {}).forEach(function (sid) {
        var o = sessioOriginal(sid), ab = r.sessions[sid];
        if (!o) { if (ab.Actiu === true) noRec++; return; }
        var nou = {};
        ['Dia', 'Inici', 'Final'].forEach(function (k) { if (k in ab && !igual(k, o[k], ab[k])) nou[k] = ab[k]; });
        if (Object.keys(nou).length) { E.ses[sid] = nou; ns++; }
      });
      E.nomVersio = 'Tornada a: ' + etiqueta;
      if (!nb && !ns) A.toast('L\'horari ja és igual que aquesta versió.', 'ok');
      else A.toast('Versió carregada com a esborrany: ' + nb + ' blocs' + (ns ? ' i ' + ns + ' sessions' : '') + ' tornen a com estaven. Revisa-ho i clica «Desa els canvis».', 'ok');
      if (noRec) A.toast(noRec + ' sessions esborrades després no es poden recuperar des d\'aquí.', 'error');
      if (alie) A.toast(alie + ' blocs no són del teu departament i no s\'han tocat.', 'error');
      repinta();
    }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
  }

  function desa() {
    var ids = Object.keys(E.esborrany), idsS = Object.keys(E.ses), clausD = Object.keys(E.dis);
    if (!ids.length && !idsS.length && !clausD.length) { A.toast('No hi ha cap canvi per desar: tot ja és desat al full.', 'ok'); return; }
    var canvisD = clausD.map(function (k) { return E.dis[k]; });
    var canvis = ids.map(function (id) {
      var o = original(id);
      return Object.assign({ id: id, versio: o ? o['Versió'] : '' }, E.esborrany[id]);
    });
    var canvisS = idsS.map(function (id) {
      var o = sessioOriginal(id);
      return Object.assign({ id: id, versio: o ? o['Versió'] : '' }, E.ses[id]);
    });
    var vid = 'V' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), vnom = String(E.nomVersio || '').trim();
    var ver = { versioId: vid, nomVersio: vnom };
    if (E.versions) delete E.versions[E.dep];
    A.carregant(true, 'Desant ' + (canvis.length + canvisS.length + canvisD.length) + ' canvis…');
    if (A.calProposta && A.calProposta('desaHoraris') && (canvis.length || canvisS.length)) {
      // Curs productiu: tots els canvis de blocs i sessions van en una sola proposta per a l'administrador
      (canvisD.length ? A.api('desaDisponibilitat', { canvis: canvisD }) : Promise.resolve(null)).then(function () {
        E.dis = {};
        return canvis.length ? A.api('desaHoraris', Object.assign({ canvis: canvis, _sessions: canvisS }, ver)) : A.api('desaSessions', Object.assign({ canvis: canvisS }, ver));
      }).catch(function (err) {
        A.carregant(false);
        if (err && err.proposta) { E.esborrany = {}; E.ses = {}; E.desfer = []; E.selS = null; E.nomVersio = ''; repinta(); return; }
        if (!A.errorSessio(err)) A.toast(err.message, 'error');
      });
      return;
    }
    var pas1 = canvis.length ? A.api('desaHoraris', Object.assign({ canvis: canvis }, ver)) : Promise.resolve({ blocs: [] });
    pas1.then(function (r) {
      (r.blocs || []).forEach(function (nou) {
        var vell = A.estat.pestanyes.Blocs.files.filter(function (x) { return String(x.ID) === String(nou.ID); })[0];
        A.substitueixFila('Blocs', vell || null, nou);
      });
      E.esborrany = {};
      return canvisS.length ? A.api('desaSessions', Object.assign({ canvis: canvisS }, ver)) : { sessions: [] };
    }).then(function (r) {
      (r.sessions || []).forEach(function (nou) {
        if (!nou) return;
        var vell = A.estat.pestanyes['Altres sessions'].files.filter(function (x) { return String(x.ID) === String(nou.ID); })[0];
        A.substitueixFila('Altres sessions', vell || null, nou);
      });
      E.ses = {};
      return canvisD.length ? A.api('desaDisponibilitat', { canvis: canvisD }) : null;
    }).then(function (r) {
      if (r && r.pestanya) {
        var t = r.pestanya, cols = t.columnes;
        A.estat.pestanyes['Disponibilitat'] = t.files ? t : { columnes: cols, files: t.valors.map(function (v) { var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
      }
      A.carregant(false);
      E.dis = {}; E.desfer = []; E.selS = null; E.nomVersio = '';
      A.toast('Horaris desats (' + (canvis.length ? canvis.length + ' blocs' : '') + (canvis.length && canvisS.length ? ' i ' : '') + (canvisS.length ? canvisS.length + ' sessions' : '') + (canvisD.length ? ((canvis.length || canvisS.length) ? ' i ' : '') + canvisD.length + ' franges de disponibilitat' : '') + ')', 'ok');
      repinta();
    }).catch(function (e) {
      A.carregant(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }

  window.addEventListener('beforeunload', function (ev) {
    if (nCanvis()) { ev.preventDefault(); ev.returnValue = ''; }
  });

  window.EditorHorari = {
    disponible: function () { A = window.App; return !!(A.estat.permisos && A.estat.permisos.horaris) && !!A.estat.pestanyes.Blocs; },
    pinta: pinta,
    canvisPendents: nCanvis,
    _prova: { cadena: cadena, intercanvis: intercanvisPossibles, bloc: bloc, blocs: blocs, posActual: posActual, conflictes: conflictes, posaDis: posaDis, desiderates: desiderates, E: E }
  };
})();
