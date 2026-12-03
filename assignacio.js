/* Assignació docent · Fase 2: pantalla del cap de departament (blocs, docents, espais i hores) */
(function () {
  'use strict';

  var A = null;                                   // window.App (app.js)
  var vista = { dep: null, plegats: {}, editor: null, nomesProblemes: false };
  var $ = function (id) { return document.getElementById(id); };

  /* ================= Dades ================= */
  function files(nom) {
    var t = A.estat.pestanyes[nom];
    return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : [];
  }
  function perId(nom) { var o = {}; files(nom).forEach(function (f) { o[String(f.ID)] = f; }); return o; }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function config() {
    var c = {};
    files('Configuració').forEach(function (f) { c[f.ID] = f.Valor; });
    return c;
  }

  /** Índexs que es recalculen cada vegada que es pinta. */
  function context() {
    var cfg = config(), grups = perId('Grups'), moduls = perId('Mòduls'), deps = perId('Departaments');
    var mpg = files('Mòduls per grup');
    var depDe = {};                                        // 'grup|mòdul' → departament
    mpg.forEach(function (f) { depDe[f.Grup + '|' + f['Mòdul']] = f.Departament; });
    var docents = {};
    files('Professorat').forEach(function (f) {
      var a = String(f['Acrònim'] || '');
      if (!a) return;
      var d = docents[a] || (docents[a] = {
        acr: a, nom: [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' '), dep: f.Departament,
        esp: [], vacant: f.Vacant === true, jornada: 0, lect: 0, ded: 0, fix: 0, centre: 0,
        cLect: 0, cDed: 0, cCentre: 0, reunio: 0, classes: 0, perDep: {}, carrecs: []
      });
      if (!d.deps) d.deps = [];
      if (f.Departament && d.deps.indexOf(f.Departament) < 0) d.deps.push(f.Departament);
      [f['Especialitat 1'], f['Especialitat 2'], f['Especialitat 3']].forEach(function (e) { if (e && d.esp.indexOf(String(e)) < 0) d.esp.push(String(e)); });
      var j = num(f.Jornada), k = j === 1 ? (f['Aplica reducció 55+'] === true ? 'reduccio55' : 'jornada_1') : j === 0.75 ? 'jornada_075' : j === 0.5 ? 'jornada_05' : null;
      d.jornada += j;
      if (k) {
        d.lect += num(cfg[k + '_lectives']); d.ded += num(cfg[k + '_dedicacio']);
        d.fix += num(cfg[k + '_total_fix']); d.centre += num(cfg[k + '_centre']);
      }
    });
    files('Càrrecs').forEach(function (c) {
      var d = docents[String(c.Docent || '')];
      if (!d) return;
      d.cLect += num(c['Hores lectives']); d.cDed += num(c['Hores dedicació']); d.cCentre += num(c['Hores centre']);
      d.carrecs.push(c);
    });
    var reunioDep = {};
    files('Reunions').forEach(function (r) { if (r.Departament) reunioDep[r.Departament] = r.ID; });
    Object.keys(docents).forEach(function (a) {
      var d = docents[a];
      if (d.jornada > 0 && reunioDep[d.dep]) { d.reunio = num(cfg.durada_reunio || 1); d.reunioId = reunioDep[d.dep]; }
    });
    var blocs = files('Blocs');
    blocs.forEach(function (b) {
      var dep = depDe[b.Grup + '|' + b['Mòdul']] || '?';
      [b['Docent 1'], b['Docent 2']].forEach(function (a) {
        var d = docents[String(a || '')];
        if (!d) return;
        d.classes += num(b.Durada);
        d.perDep[dep] = (d.perDep[dep] || 0) + num(b.Durada);
      });
    });
    Object.keys(docents).forEach(function (a) {
      var d = docents[a];
      d.lectOcupades = d.classes + d.cLect;
      d.lectDisp = d.lect - d.lectOcupades;
      d.pendL = d.lectDisp;
      d.dedNL = d.cDed + d.reunio;
      d.dedDisp = d.ded - d.cDed - d.reunio;
      d.guardies = d.fix - d.cLect - d.classes - d.dedNL;   // fins a completar l'horari fix (24, 22, 18 o 12 h)
      d.centreDisp = d.centre - d.cCentre;
    });
    return { cfg: cfg, grups: grups, moduls: moduls, deps: deps, mpg: mpg, depDe: depDe, docents: docents, blocs: blocs };
  }

  function modulDe(ctx, grup, codi) {
    var g = ctx.grups[grup];
    return g ? ctx.moduls[g.Cicle + '-' + codi] : null;
  }
  function especialitatsModul(m) {
    return m ? ['Especialitat 1', 'Especialitat 2', 'Especialitat 3', 'Especialitat 4'].map(function (k) { return String(m[k] || ''); }).filter(Boolean) : [];
  }
  /** 'ok' | 'no' | 'sense' (el mòdul no té especialitats) | '' (sense docent) */
  function idoneitat(ctx, acr, grup, codi) {
    if (!acr) return '';
    var esp = especialitatsModul(modulDe(ctx, grup, codi)), d = ctx.docents[acr];
    if (!esp.length) return 'sense';
    if (!d) return 'no';
    return d.esp.some(function (e) { return esp.indexOf(e) >= 0; }) ? 'ok' : 'no';
  }
  function blocsDelModul(ctx, grup, codi) {
    return ctx.blocs.filter(function (b) {
      return String(b.Grup) === String(grup) && (String(b['Mòdul']) === String(codi)
        || (b.Modalitat === 'Desdoblament' && String(b['Mòdul 2']) === String(codi) && String(b['Mòdul']) !== String(codi)));
    });
  }
  function estatModul(ctx, grup, codi) {
    var m = modulDe(ctx, grup, codi), bl = blocsDelModul(ctx, grup, codi);
    var hores = m ? num(m['Hores setmana']) : 0, desdPrevist = m ? num(m['Hores desdoblament assignades']) : 0;
    var total = 0, desd = 0, senseDocent = 0, noIdoni = 0;
    bl.forEach(function (b) {
      total += num(b.Durada);
      if (b.Modalitat !== 'Sol') desd += num(b.Durada);
      var propi = String(b['Mòdul']) === String(codi);
      if (propi && !b['Docent 1']) senseDocent++;
      if (b.Modalitat !== 'Sol' && !b['Docent 2']) senseDocent++;
      if (propi && idoneitat(ctx, b['Docent 1'], grup, codi) === 'no') noIdoni++;
    });
    var ok = total === hores && senseDocent === 0;
    return { m: m, blocs: bl, hores: hores, total: total, desd: desd, desdPrevist: desdPrevist, senseDocent: senseDocent, noIdoni: noIdoni, ok: ok };
  }

  /* ================= Permisos ================= */
  function editables() { return A.estat.departamentsEditables || []; }
  function potEditarDep(ctx, dep) {
    var e = editables();
    if (e.indexOf('*') >= 0) return true;
    if (e.indexOf(dep) < 0) return false;
    var d = ctx.deps[dep];
    return !(d && d['Edició bloquejada'] === true);
  }
  function departamentsVisibles(ctx) {
    var amb = {};
    ctx.mpg.forEach(function (f) { if (f.Departament) amb[f.Departament] = true; });
    var p = A.estat.perfil, rols = p.rols;
    var tots = rols.indexOf('Administrador') >= 0 || rols.indexOf('Equip directiu') >= 0 || rols.indexOf('Coordinació') >= 0;
    return Object.keys(amb).filter(function (d) { return tots || p.departaments.indexOf(d) >= 0; })
      .sort(function (a, b) { return a.localeCompare(b, 'ca'); });
  }

  /* ================= Pintar ================= */
  function el(t, a, f) { return A.el(t, a, f); }
  function xip(text, clau, extra) {
    var c = A.color(clau || text), x = el('span', { class: 'xip ' + (extra || ''), text: text });
    x.style.background = c.fons; x.style.color = c.text; x.style.borderColor = c.vora;
    return x;
  }

  function pinta() {
    A = window.App;
    var arrel = $('vista-assignacio');
    if (!arrel) return;
    var ctx = context(), deps = departamentsVisibles(ctx);
    arrel.innerHTML = '';
    if (!deps.length) {
      arrel.appendChild(el('p', { class: 'avis avis-alerta', text: 'No tens cap departament assignat per fer l\'assignació de mòduls.' }));
      return;
    }
    if (!vista.dep || deps.indexOf(vista.dep) < 0) vista.dep = deps.indexOf('E/E') >= 0 ? 'E/E' : deps[0];

    // Selector de departament
    if (deps.length > 1) {
      var sel = el('nav', { class: 'deps' });
      deps.forEach(function (d) {
        var b = el('button', { type: 'button', class: 'dep' + (d === vista.dep ? ' actiu' : ''), title: ctx.deps[d] ? ctx.deps[d].Nom : d }, [xip(d)]);
        b.addEventListener('click', function () { vista.dep = d; pinta(); });
        sel.appendChild(b);
      });
      arrel.appendChild(sel);
    }

    var dep = vista.dep, depInfo = ctx.deps[dep] || {}, editable = potEditarDep(ctx, dep);
    var mpg = ctx.mpg.filter(function (f) { return f.Departament === dep; });
    var perGrup = {}, ordre = [];
    mpg.forEach(function (f) { if (!perGrup[f.Grup]) { perGrup[f.Grup] = []; ordre.push(f.Grup); } perGrup[f.Grup].push(f['Mòdul']); });
    ordre.sort(function (a, b) { return a.localeCompare(b, 'ca'); });

    // Resum del departament
    var tot = 0, ass = 0, errors = 0, noIdonis = 0;
    ordre.forEach(function (g) { perGrup[g].forEach(function (m) {
      var e = estatModul(ctx, g, m); tot += e.hores; ass += e.total; if (!e.ok) errors++; noIdonis += e.noIdoni;
    }); });

    var cap = el('div', { class: 'cap-dep' }, [
      el('div', { class: 'cap-dep-titol' }, [xip(dep), el('h1', { text: depInfo.Nom || dep })]),
      el('div', { class: 'indicadors' }, [
        indicador(fmt(ass) + ' / ' + fmt(tot) + ' h', 'hores assignades', ass === tot ? 'ok' : 'no'),
        indicador(String(errors), errors === 1 ? 'mòdul per completar' : 'mòduls per completar', errors ? 'no' : 'ok'),
        indicador(String(noIdonis), 'assignacions no idònies', noIdonis ? 'avis' : 'ok')
      ]),
      el('div', { class: 'cap-dep-accions' }, [interruptors(ctx, dep, depInfo)])
    ]);
    arrel.appendChild(cap);
    if (!editable) {
      arrel.appendChild(el('p', { class: 'avis avis-alerta', text: depInfo['Edició bloquejada'] === true && editables().indexOf(dep) >= 0
        ? 'L\'administrador ha bloquejat l\'edició d\'aquest departament. Pots consultar-lo però no modificar-lo.'
        : 'Pots consultar aquest departament però no modificar-lo.' }));
    }

    var filtre = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Mostra només els mòduls per completar']);
    filtre.firstChild.checked = vista.nomesProblemes;
    filtre.firstChild.addEventListener('change', function () { vista.nomesProblemes = this.checked; pinta(); });

    var cos = el('div', { class: 'assignacio' });
    var algunObert = ordre.some(function (g) { return !vista.plegats[g]; });
    var plega = el('button', { type: 'button', class: 'boto-plega', text: algunObert ? '▸ Plega tots els grups' : '▾ Desplega tots els grups' });
    plega.addEventListener('click', function () {
      ordre.forEach(function (g) { vista.plegats[g] = algunObert; });
      pinta();
    });
    var esquerra = el('div', { class: 'grups' }, [el('div', { class: 'eines-grups' }, [plega, el('span', { class: 'espai' }), filtre])]);
    ordre.forEach(function (g) { esquerra.appendChild(targetaGrup(ctx, g, perGrup[g], editable)); });
    cos.appendChild(esquerra);
    cos.appendChild(resumDocents(ctx, dep));
    arrel.appendChild(cos);
  }

  function indicador(valor, text, tipus) {
    return el('div', { class: 'indicador ' + tipus }, [el('span', { class: 'valor', text: valor }), el('span', { class: 'text', text: text })]);
  }

  function interruptors(ctx, dep, info) {
    var rols = A.estat.perfil.rols, cont = el('div', { class: 'interruptors' });
    var potPublicar = rols.indexOf('Administrador') >= 0 || rols.indexOf('Equip directiu') >= 0
      || (rols.indexOf('Cap de departament') >= 0 && A.estat.perfil.departaments.indexOf(dep) >= 0);
    cont.appendChild(interruptor('Publicat al professorat', info['Publicat al professorat'] === true, potPublicar, function (v) {
      return canviEstat(dep, { publicat: v });
    }));
    cont.appendChild(interruptor('Edició bloquejada', info['Edició bloquejada'] === true, rols.indexOf('Administrador') >= 0, function (v) {
      return canviEstat(dep, { bloquejat: v });
    }));
    return cont;
  }
  function interruptor(text, valor, pot, fn) {
    var inp = el('input', { type: 'checkbox' });
    inp.checked = valor; inp.disabled = !pot;
    inp.addEventListener('change', function () { inp.disabled = true; fn(inp.checked); });
    return el('label', { class: 'commutador' + (pot ? '' : ' desactivat'), title: pot ? '' : 'No tens permís per canviar-ho' }, [inp, el('span', { class: 'pista' }), text]);
  }
  function canviEstat(dep, params) {
    params.departament = dep;
    progres(true, 'Desant…');
    return A.api('estatDepartament', params).then(function (r) {
      progres(false);
      var vella = A.estat.pestanyes.Departaments.files.filter(function (f) { return f.ID === dep; })[0];
      A.substitueixFila('Departaments', vella, r.departament);
      A.toast('Desat');
      pinta();
    }).catch(function (e) { progres(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); pinta(); });
  }

  /** Barra de progrés a dalt de tot i avís flotant mentre es parla amb el servidor. */
  var pendents = 0;
  function progres(on, text) {
    var b = $('progres-desa');
    if (!b) {
      b = el('div', { id: 'progres-desa', class: 'progres-desa', hidden: 'hidden' }, [
        el('div', { class: 'progres-barra' }), el('div', { class: 'progres-avis' }, [el('span', { class: 'roda' }), el('span', { class: 'progres-text' })])
      ]);
      document.body.appendChild(b);
    }
    pendents = Math.max(0, pendents + (on ? 1 : -1));
    if (on) b.querySelector('.progres-text').textContent = text || 'Desant…';
    b.hidden = pendents === 0;
  }

  /* ----- Grups i mòduls ----- */
  function targetaGrup(ctx, g, codis, editable) {
    var info = ctx.grups[g] || {}, plegat = !!vista.plegats[g];
    var estats = codis.map(function (c) { return estatModul(ctx, g, c); });
    var hores = 0, total = 0, mal = 0;
    estats.forEach(function (e) { hores += e.hores; total += e.total; if (!e.ok) mal++; });
    var cap = el('div', { class: 'grup-cap' }, [
      el('span', { class: 'fletxa', text: plegat ? '▸' : '▾' }),
      xip(g, info.Cicle),
      el('span', { class: 'grup-titol', text: info.Nom || '' }),
      el('span', { class: 'espai' }),
      el('span', { class: 'estat-hores ' + (total === hores && !mal ? 'ok' : 'no'), text: fmt(total) + ' / ' + fmt(hores) + ' h' })
    ]);
    cap.addEventListener('click', function () { vista.plegats[g] = !plegat; pinta(); });
    var targeta = el('section', { class: 'grup' + (plegat ? ' plegat' : '') }, [cap]);
    if (plegat) return targeta;
    var llista = el('div', { class: 'moduls' });
    codis.forEach(function (c, i) {
      if (vista.nomesProblemes && estats[i].ok) return;
      llista.appendChild(filaModul(ctx, g, c, estats[i], editable));
    });
    if (!llista.childNodes.length) llista.appendChild(el('p', { class: 'buit', text: 'Tots els mòduls d\'aquest grup estan complets.' }));
    targeta.appendChild(llista);
    return targeta;
  }

  function filaModul(ctx, g, codi, e, editable) {
    var m = e.m;
    var titol = el('div', { class: 'modul-cap' }, [
      el('span', { class: 'modul-codi', text: codi }),
      el('span', { class: 'modul-nom', text: m ? m.Nom : '(sense nom a Mòduls)' }),
      el('span', { class: 'espai' }),
      e.desdPrevist || e.desd ? el('span', { class: 'estat-desd ' + (e.desd === e.desdPrevist ? 'ok' : e.desd < e.desdPrevist ? 'falta' : 'no'),
        title: 'Hores en desdoblament o codocència (assignades / previstes)', text: 'desd. ' + fmt(e.desd) + ' / ' + fmt(e.desdPrevist) + ' h' }) : null,
      el('span', { class: 'estat-hores ' + (e.total === e.hores ? (e.senseDocent ? 'falta' : 'ok') : 'no'),
        title: e.senseDocent ? 'Hi ha blocs sense docent' : '', text: 'Assignades ' + fmt(e.total) + ' de ' + fmt(e.hores) + ' h' })
    ]);
    var blocs = el('div', { class: 'blocs' });
    e.blocs.forEach(function (b) { blocs.appendChild(pastillaBloc(ctx, g, codi, b, editable)); });
    if (editable) {
      var nou = el('button', { type: 'button', class: 'bloc-nou', text: '+ bloc' });
      nou.addEventListener('click', function () {
        var resta = Math.max(e.hores - e.total, 0);
        obreEditor(ctx, g, codi, null, resta || 1);
      });
      blocs.appendChild(nou);
    }
    if (!e.blocs.length && !editable) blocs.appendChild(el('span', { class: 'buit', text: 'Encara sense blocs' }));
    return el('div', { class: 'modul ' + (e.ok ? 'complet' : 'incomplet') }, [titol, blocs]);
  }

  function pastillaBloc(ctx, g, codi, b, editable) {
    var aliena = String(b['Mòdul']) !== String(codi);       // bloc de desdoblament d'un altre mòdul que inclou aquest
    var parts = [el('span', { class: 'bloc-durada', text: fmt(num(b.Durada)) + ' h' })];
    if (b.Modalitat !== 'Sol') parts.push(el('span', { class: 'bloc-modalitat', text: b.Modalitat === 'Desdoblament' ? 'Desd.' : 'Codoc.' }));
    parts.push(docentXip(ctx, b['Docent 1'], g, b['Mòdul']));
    if (b['Espais 1']) parts.push(el('span', { class: 'bloc-espai', text: b['Espais 1'] }));
    if (b.Modalitat !== 'Sol') {
      parts.push(el('span', { class: 'bloc-sep', text: '+' }));
      var m2 = b.Modalitat === 'Desdoblament' ? (b['Mòdul 2'] || b['Mòdul']) : b['Mòdul'];
      parts.push(docentXip(ctx, b['Docent 2'], g, m2));
      if (b.Modalitat === 'Desdoblament' && m2 !== b['Mòdul']) parts.push(el('span', { class: 'bloc-modul2', text: m2 }));
      if (b['Espais 2']) parts.push(el('span', { class: 'bloc-espai', text: b['Espais 2'] }));
    }
    var pot = editable && !aliena;
    var p = el(pot ? 'button' : 'span', { class: 'bloc' + (aliena ? ' alie' : ''), type: pot ? 'button' : null,
      title: aliena ? 'Bloc de desdoblament del mòdul ' + b['Mòdul'] + ' (es modifica des d\'aquell mòdul)' : (pot ? 'Clica per modificar' : '') }, parts);
    if (pot) p.addEventListener('click', function () { obreEditor(ctx, g, codi, b); });
    return p;
  }

  function docentXip(ctx, acr, g, codi) {
    if (!acr) return el('span', { class: 'docent buit', text: 'sense docent' });
    var id = idoneitat(ctx, acr, g, codi), d = ctx.docents[acr];
    return el('span', { class: 'docent ' + (id === 'ok' ? 'idoni' : id === 'no' ? 'no-idoni' : 'neutre'),
      title: (d ? d.nom : acr) + (id === 'no' ? ' · no té cap especialitat idònia per a aquest mòdul' : id === 'sense' ? ' · el mòdul no té especialitats idònies definides' : ''),
      text: acr });
  }

  /* ----- Resum de docents ----- */
  function resumDocents(ctx, dep) {
    var propis = Object.keys(ctx.docents).map(function (a) { return ctx.docents[a]; })
      .filter(function (d) { return (d.deps || [d.dep]).indexOf(dep) >= 0; }).sort(function (a, b) { return a.acr.localeCompare(b.acr, 'ca'); });
    var altres = Object.keys(ctx.docents).map(function (a) { return ctx.docents[a]; })
      .filter(function (d) { return (d.deps || [d.dep]).indexOf(dep) < 0 && d.perDep[dep]; });
    var taula = el('table', { class: 'resum' }, [el('thead', {}, [el('tr', {}, [
      th('Docent'), th('LectL.', 'Hores lectives de la jornada'), th('DedL.', 'Hores de dedicació lectiva (càrrecs)'),
      th('AsigL.', 'Hores de classe adjudicades (tots els departaments)'), th('PendL.', 'Hores lectives pendents d\'adjudicar = LectL. − DedL. − AsigL.'),
      th('Ded.', 'Hores de dedicació no lectiva (càrrecs + reunió de departament)'), th('Guàrd.', 'Guàrdies = horari fix (24 h amb jornada completa) − AsigL. − DedL. − Ded.')
    ])])]);
    var cos = el('tbody');
    propis.forEach(function (d) { cos.appendChild(filaDocent(d, dep)); });
    if (altres.length) {
      cos.appendChild(el('tr', { class: 'separador' }, [el('td', { colspan: '7', text: 'D\'altres departaments que fan hores aquí' })]));
      altres.forEach(function (d) { cos.appendChild(filaDocent(d, dep)); });
    }
    taula.appendChild(cos);
    return el('aside', { class: 'panell-docents' }, [
      el('h2', { text: 'Professorat · hores' }),
      el('p', { class: 'ajuda', text: 'Es recalcula a cada canvi. En vermell, qui supera les seves hores.' }),
      el('div', { class: 'resum-contenidor' }, [taula])
    ]);
  }
  function th(t, titol) { return el('th', { text: t, title: titol || null }); }
  function filaDocent(d, dep) {
    var aqui = d.perDep[dep] || 0;
    var jor = d.jornada === 1 ? 'Completa' : d.jornada === 0.5 ? 'Mitja' : fmt(d.jornada);
    function c(v, neg) { return el('td', { class: 'n' + (neg && v < 0 ? ' negatiu' : '') + (v === 0 ? ' zero' : ''), text: fmt(v) }); }
    var titol = d.nom + (d.vacant ? ' (vacant)' : '') + ' · jornada ' + jor + (d.lect === 16 ? ' 55+' : '')
      + '\nEspecialitats: ' + (d.esp.join(', ') || '—')
      + '\nClasses en aquest departament: ' + fmt(aqui) + ' h · en altres: ' + fmt(d.classes - aqui) + ' h'
      + (d.carrecs.length ? '\nCàrrecs: ' + d.carrecs.map(function (x) { return x['Càrrec']; }).join(', ') : '')
      + (d.reunioId ? '\nReunió: ' + d.reunioId + ' (' + fmt(d.reunio) + ' h)' : '');
    return el('tr', { class: d.pendL < 0 || d.guardies < 0 ? 'excedit' : '' }, [
      el('td', { class: 'nom', title: titol }, [el('strong', { text: d.acr }), ' ', el('span', { class: 'suau', text: d.vacant ? 'Vacant' : d.nom.split(' ')[0] })]),
      c(d.lect), c(d.cLect), c(d.classes), c(d.pendL, true), c(d.dedNL), c(d.guardies, true)
    ]);
  }

  /* ================= Editor de blocs ================= */
  function obreEditor(ctx, g, codi, b, duradaInicial) {
    tancaEditor();
    var nou = !b;
    b = b || { Grup: g, 'Mòdul': codi, Durada: duradaInicial, Modalitat: 'Sol' };
    var m = modulDe(ctx, g, codi);
    var modulsGrup = ctx.mpg.filter(function (f) { return f.Grup === g; }).map(function (f) { return f['Mòdul']; });
    var estatEd = { modalitat: b.Modalitat || 'Sol', espais1: llista(b['Espais 1']), espais2: llista(b['Espais 2']) };

    var fons = el('div', { class: 'modal-fons' });
    var form = el('form', { class: 'modal', autocomplete: 'off' });
    form.appendChild(el('h3', {}, [xip(g, (ctx.grups[g] || {}).Cicle), ' ', el('span', { text: codi + ' · ' + (m ? m.Nom : '') })]));
    var esp = especialitatsModul(m);
    form.appendChild(el('p', { class: 'ajuda', text: 'Especialitats idònies: ' + (esp.length ? esp.join(', ') : 'cap definida') + ' · ' + fmt(num(m && m['Hores setmana'])) + ' h setmanals' }));

    var actual = num(b.Durada) || 1, maxim = Math.max(Math.ceil(num(m && m['Hores setmana'])), Math.ceil(actual), 1);
    var durada = el('select');
    for (var h = 1; h <= maxim; h++) durada.appendChild(el('option', { value: String(h), text: h + (h === 1 ? ' hora' : ' hores') }));
    if (actual !== Math.round(actual)) durada.appendChild(el('option', { value: String(actual), text: fmt(actual) + ' hores' }));
    durada.value = String(actual);
    form.appendChild(camp('Durada (h)', durada, 'camp-curt'));

    var potDesd = num(m && m['Hores desdoblament assignades']) > 0;
    var mods = el('div', { class: 'segmentat' });
    ['Sol', 'Desdoblament', 'Codocència'].forEach(function (mo) {
      var bt = el('button', { type: 'button', class: mo === estatEd.modalitat ? 'actiu' : '', text: mo });
      if (mo !== 'Sol' && !potDesd) { bt.disabled = true; bt.title = 'Aquest mòdul no té hores de desdoblament o codocència assignades'; }
      bt.addEventListener('click', function () { estatEd.modalitat = mo; actualitza(); });
      mods.appendChild(bt);
    });
    form.appendChild(camp('Modalitat', mods));

    var d1 = campDocent(ctx, g, function () { return codi; }, b['Docent 1']);
    var e1 = campEspais(estatEd, 'espais1');
    var grup1 = el('fieldset', { class: 'meitat' }, [el('legend', { text: 'Docent 1' }), d1.node, e1]);

    var selMod2 = el('select');
    modulsGrup.forEach(function (mc) {
      var mm = modulDe(ctx, g, mc);
      selMod2.appendChild(el('option', { value: mc, text: mc + ' · ' + (mm ? mm.Nom : '') }));
    });
    selMod2.value = b['Mòdul 2'] || codi;
    var d2 = campDocent(ctx, g, function () { return estatEd.modalitat === 'Desdoblament' ? selMod2.value : codi; }, b['Docent 2']);
    selMod2.addEventListener('change', function () { d2.refresca(); });
    var campMod2 = camp('Mòdul de la segona meitat', selMod2);
    var e2 = campEspais(estatEd, 'espais2');
    var grup2 = el('fieldset', { class: 'meitat' }, [el('legend', { text: 'Docent 2' }), campMod2, d2.node, e2]);
    form.appendChild(el('div', { class: 'meitats' }, [grup1, grup2]));

    var explicacio = el('p', { class: 'ajuda' });
    form.appendChild(explicacio);

    var accions = el('div', { class: 'accions' });
    var desa = el('button', { type: 'submit', class: 'boto', text: nou ? 'Afegeix el bloc' : 'Desa' });
    var cancel = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
    accions.appendChild(desa); accions.appendChild(cancel);
    if (!nou) {
      var esb = el('button', { type: 'button', class: 'boto boto-perill', text: 'Esborra' });
      esb.addEventListener('click', function () {
        if (!window.confirm('Segur que vols esborrar aquest bloc?')) return;
        envia('esborraBloc', { id: b.ID }, 'Bloc esborrat');
      });
      accions.appendChild(el('span', { class: 'espai' })); accions.appendChild(esb);
    }
    form.appendChild(accions);
    cancel.addEventListener('click', tancaEditor);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tancaEditor(); });
    form.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') tancaEditor(); });

    function actualitza() {
      Array.prototype.forEach.call(mods.childNodes, function (bt) { bt.classList.toggle('actiu', bt.textContent === estatEd.modalitat); });
      grup2.hidden = estatEd.modalitat === 'Sol';
      campMod2.hidden = estatEd.modalitat !== 'Desdoblament';
      e2.hidden = estatEd.modalitat !== 'Desdoblament';
      explicacio.textContent = estatEd.modalitat === 'Sol' ? 'Un docent amb tot el grup.' + (potDesd ? '' : ' (Aquest mòdul no té hores de desdoblament ni codocència.)')
        : estatEd.modalitat === 'Desdoblament' ? 'El grup es parteix en dues meitats, cadascuna amb un docent (el mateix mòdul o un altre). Les hores compten senceres per a cada docent.'
        : 'Dos docents alhora amb tot el grup. Les hores compten senceres per a cada docent.';
      d2.refresca();
    }
    actualitza();

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v1 = d1.valor(), v2 = estatEd.modalitat === 'Sol' ? { ok: true, valor: '' } : d2.valor();
      if (!v1.ok) { A.toast(v1.error, 'error'); return; }
      if (!v2.ok) { A.toast(v2.error, 'error'); return; }
      var bloc = {
        Grup: g, 'Mòdul': codi, Durada: durada.value, Modalitat: estatEd.modalitat,
        'Docent 1': v1.valor, 'Espais 1': estatEd.espais1.join('; '),
        'Docent 2': v2.valor, 'Espais 2': estatEd.modalitat === 'Desdoblament' ? estatEd.espais2.join('; ') : '',
        'Mòdul 2': estatEd.modalitat === 'Desdoblament' ? selMod2.value : ''
      };
      envia('desaBloc', { id: nou ? '' : b.ID, versio: nou ? '' : b['Versió'], bloc: bloc }, nou ? 'Bloc afegit' : 'Bloc desat');
    });

    function envia(accio, params, missatge) {
      desa.disabled = true;
      fons.hidden = true;
      progres(true, accio === 'esborraBloc' ? 'Esborrant el bloc…' : 'Desant el bloc…');
      A.api(accio, params).then(function (r) {
        progres(false);
        var t = A.estat.pestanyes.Blocs;
        if (r.esborrat) t.files = t.files.filter(function (f) { return String(f.ID) !== String(r.esborrat); });
        else {
          var vella = t.files.filter(function (f) { return String(f.ID) === String(r.bloc.ID); })[0];
          A.substitueixFila('Blocs', vella || null, r.bloc);
        }
        A.toast(missatge);
        tancaEditor();
        pinta();
        A.refrescaDades();
      }).catch(function (e) {
        progres(false);
        fons.hidden = false;
        desa.disabled = false;
        if (!A.errorSessio(e)) A.toast(e.message, 'error');
      });
    }

    fons.appendChild(form);
    document.body.appendChild(fons);
    vista.editor = fons;
    durada.focus();
  }

  function tancaEditor() {
    if (vista.editor) { vista.editor.remove(); vista.editor = null; }
  }
  function llista(s) { return String(s || '').split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function camp(text, control, extra) {
    return el('label', { class: 'camp ' + (extra || '') }, [el('span', { text: text }), control]);
  }

  /** Camp de docent amb cerca, color d'idoneïtat i hores lliures. */
  function campDocent(ctx, g, codiFn, valorInicial) {
    var id = 'dl-docents-' + Math.random().toString(36).slice(2);
    var dl = el('datalist', { id: id });
    var inp = el('input', { type: 'text', list: id, placeholder: 'Escriu el nom o l\'acrònim…' });
    var info = el('span', { class: 'info-docent' });
    var dep = vista.dep;
    function delDep(d) { return (d.deps || [d.dep]).indexOf(dep) >= 0; }
    var totsCheck = el('input', { type: 'checkbox' });
    var interruptorTots = el('label', { class: 'tot-professorat' }, [totsCheck, ' Mostra tot el professorat (d\'altres departaments)']);
    function etiqueta(d) { return d.acr + ' · ' + d.nom + ' — ' + fmt(d.lectDisp) + ' h lliures' + (delDep(d) ? '' : ' · ' + d.dep); }
    function omple() {
      dl.innerHTML = '';
      var codi = codiFn();
      var llista = Object.keys(ctx.docents).map(function (a) { return ctx.docents[a]; })
        .filter(function (d) { return totsCheck.checked || delDep(d); });
      var rang = function (d) { var i = idoneitat(ctx, d.acr, g, codi); return (delDep(d) ? 0 : 2) + (i === 'ok' ? 0 : 1); };
      llista.sort(function (a, b) { return rang(a) - rang(b) || a.acr.localeCompare(b.acr, 'ca'); });
      llista.forEach(function (d) { dl.appendChild(el('option', { value: etiqueta(d) })); });
    }
    function acrDe(text) {
      var t = text.trim();
      if (!t) return '';
      var a = t.split(' · ')[0].trim();
      if (ctx.docents[a]) return a;
      var n = A.normalitza(t), cands = Object.keys(ctx.docents).filter(function (k) {
        return A.normalitza(k + ' ' + ctx.docents[k].nom).indexOf(n) >= 0;
      });
      return cands.length === 1 ? cands[0] : null;
    }
    function text() { return inp.value || (inp.dataset.intacte === '1' ? inp.dataset.original : ''); }
    function pintaEstat() {
      var a = acrDe(text());
      inp.classList.remove('idoni', 'no-idoni', 'neutre', 'invalid');
      if (a === null) { inp.classList.add('invalid'); info.textContent = 'Tria un docent de la llista'; return; }
      if (!a) { info.textContent = ''; return; }
      var id = idoneitat(ctx, a, g, codiFn()), d = ctx.docents[a];
      inp.classList.add(id === 'ok' ? 'idoni' : id === 'no' ? 'no-idoni' : 'neutre');
      info.textContent = (id === 'ok' ? '✓ Especialitat idònia' : id === 'no' ? '✗ No té cap especialitat idònia' : 'El mòdul no té especialitats definides')
        + ' · ' + fmt(d.lectDisp) + ' h lectives lliures' + (delDep(d) ? '' : ' · departament ' + d.dep);
    }
    if (valorInicial && ctx.docents[valorInicial]) {
      inp.value = etiqueta(ctx.docents[valorInicial]);
      if (!delDep(ctx.docents[valorInicial])) totsCheck.checked = true;
    } else inp.value = valorInicial || '';
    // En entrar al camp, el valor actual passa a text de fons perquè la llista mostri totes les opcions.
    inp.addEventListener('focus', function () {
      if (inp.value) { inp.dataset.original = inp.value; inp.dataset.intacte = '1'; inp.placeholder = inp.value; inp.value = ''; }
    });
    inp.addEventListener('input', function () { inp.dataset.intacte = ''; pintaEstat(); });
    inp.addEventListener('blur', function () {
      if (!inp.value && inp.dataset.intacte === '1') inp.value = inp.dataset.original;
      inp.dataset.intacte = ''; inp.placeholder = 'Escriu el nom o l\'acrònim…';
      pintaEstat();
    });
    totsCheck.addEventListener('change', function () { omple(); inp.focus(); });
    omple(); pintaEstat();
    return {
      node: el('div', { class: 'camp' }, [el('span', { text: 'Docent' }), inp, dl, info, interruptorTots]),
      refresca: function () { omple(); pintaEstat(); },
      valor: function () {
        var a = acrDe(text());
        return a === null ? { ok: false, error: 'Docent: tria una persona de la llista ("' + text() + '" no coincideix).' } : { ok: true, valor: a };
      }
    };
  }

  /** Espais: etiquetes + camp amb cerca per afegir-ne. */
  function campEspais(estatEd, clau) {
    var A2 = window.App, espais = files('Espais').filter(function (e) { return e['Assignable a classes'] !== false; });
    var id = 'dl-espais-' + Math.random().toString(36).slice(2);
    var dl = el('datalist', { id: id });
    espais.forEach(function (e) { dl.appendChild(el('option', { value: e.ID + ' · ' + e.Nom + (e.Tipus ? ' (' + e.Tipus + ')' : '') })); });
    var xips = el('span', { class: 'xips-espais' });
    var inp = el('input', { type: 'text', list: id, placeholder: '+ espai' });
    function pintaXips() {
      xips.innerHTML = '';
      estatEd[clau].forEach(function (eid) {
        var e = espais.filter(function (x) { return x.ID === eid; })[0];
        var x = el('span', { class: 'xip-espai', title: e ? e.Nom : 'No existeix' }, [eid, ' ']);
        var tanca = el('button', { type: 'button', class: 'treu', text: '×', title: 'Treu' });
        tanca.addEventListener('click', function () { estatEd[clau] = estatEd[clau].filter(function (y) { return y !== eid; }); pintaXips(); });
        x.appendChild(tanca);
        xips.appendChild(x);
      });
    }
    function afegeix() {
      var t = inp.value.trim();
      if (!t) return;
      var eid = t.split(' · ')[0].trim();
      var e = espais.filter(function (x) { return x.ID === eid; })[0];
      if (!e) {
        var n = A2.normalitza(t), c = espais.filter(function (x) { return A2.normalitza(x.ID + ' ' + x.Nom).indexOf(n) >= 0; });
        if (c.length === 1) e = c[0];
      }
      if (!e) { A2.toast('Espai: tria una opció de la llista.', 'error'); return; }
      if (estatEd[clau].indexOf(e.ID) < 0) estatEd[clau].push(e.ID);
      inp.value = '';
      pintaXips();
    }
    inp.addEventListener('change', afegeix);
    inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); afegeix(); } });
    pintaXips();
    return el('label', { class: 'camp' }, [el('span', { text: 'Espais' }), xips, inp, dl]);
  }

  /* ================= Interfície pública ================= */
  window.Assignacio = {
    disponible: function () {
      A = window.App;
      var rols = (A.estat.perfil && A.estat.perfil.rols) || [];
      return !!A.estat.pestanyes.Blocs && ['Administrador', 'Equip directiu', 'Coordinació', 'Cap de departament'].some(function (r) { return rols.indexOf(r) >= 0; });
    },
    pinta: pinta,
    context: function () { A = window.App; return context(); },
    progres: function (on, text) { A = window.App; progres(on, text); }
  };
})();
