/* Assignació docent · Fase 2: pantalla del cap de departament (blocs, docents, espais i hores) */
(function () {
  'use strict';

  var A = null;                                   // window.App (app.js)
  var vista = { dep: null, plegats: {}, editor: null, nomesProblemes: false, mostraAltres: true, sub: 'assignacio' };
  // Es recorda la vista en refrescar la pàgina (F5)
  var MEM = 'gho_vista_assignacio';
  try { var mem = JSON.parse(sessionStorage.getItem(MEM) || 'null'); if (mem) { vista.dep = mem.dep || null; vista.sub = mem.sub || vista.sub; } } catch (e) { /* res */ }
  function recorda() { try { sessionStorage.setItem(MEM, JSON.stringify({ dep: vista.dep, sub: vista.sub })); } catch (e) { /* res */ } }
  var $ = function (id) { return document.getElementById(id); };

  /* ================= Dades ================= */
  function files(nom) {
    var t = A.estat.pestanyes[nom];
    return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : [];
  }
  function perId(nom) { var o = {}; files(nom).forEach(function (f) { o[String(f.ID)] = f; }); return o; }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  /** Hores en hores i minuts: 17,3 → "17 h 18 min"; 18 → "18 h"; 0,5 → "30 min". */
  function fmtHM(n) {
    n = Number(n) || 0;
    var neg = n < 0, m = Math.round(Math.abs(n) * 60), h = Math.floor(m / 60), r = m % 60;
    var t = h && r ? h + ' h ' + r + ' min' : h ? h + ' h' : r + ' min';
    return (neg ? '−' : '') + (m ? t : '0 h');
  }
  function config() {
    var c = {};
    files('Configuració').forEach(function (f) { c[f.ID] = f.Valor; });
    return c;
  }

  /** TRUE (per defecte): les sessions de tarda (55 min) compten com 1 h. FALSE: pels minuts reals. Al matí sempre compten els minuts reals. */
  function sessio55(cfg) { return String((cfg || config()).sessio_55_com_1h == null ? 'TRUE' : (cfg || config()).sessio_55_com_1h).toUpperCase() !== 'FALSE'; }
  var INICI_TARDA = 15 * 60;
  function esTarda(b) { var i = minutsDe(b.Inici); return i != null && i >= INICI_TARDA; }
  /** Minuts reals d'una sessió del bloc: 60 a l'horari d'FP de matí (hores en punt o i mitja), 55 a la resta. */
  function minutsSessio(b) {
    var i = minutsDe(b.Inici), f = minutsDe(b.Final);
    if (i == null || f == null) return 60;
    if (i >= INICI_TARDA) return 55;
    return i % 30 === 0 && f % 30 === 0 ? 60 : 55;
  }
  /** Hores que el bloc compta per al docent: al matí pels minuts reals; a la tarda, segons l'opció de Configuració. */
  function horesDocent(b, cfg) {
    var d = num(b.Durada);
    if (esTarda(b) && sessio55(cfg)) return d;
    if (minutsSessio(b) === 55 && blocEsoBat(b)) return d;   // ESO i Batxillerat: 55 min = 60 min
    return Math.round(d * minutsSessio(b) / 60 * 100) / 100;
  }

  function esTutoria(s) {
    var t = String(s.Tipus || ''), c = String(s.Codi || '');
    return t === 'Tutoria' || (!t && /^(TUT|T[12][A-Z]{2}_|EO10[_-]T)/i.test(c));
  }
  function esPlaLector(s) {
    var t = String(s.Tipus || ''), c = String(s.Codi || '');
    return !/^G/i.test(c) && (t === 'Pla lector' || /^PL-/i.test(c));
  }
  /** Hores d'una sessió d'"Altres sessions" (mateix criteri que els blocs: matí pels minuts reals, tarda segons l'opció). */
  function horesSessio(s, cfg) {
    var i = minutsDe(s.Inici), f = minutsDe(s.Final);
    if (i == null || f == null || f <= i) return 0;
    if (f - i <= 35) return 0.5;
    if (i >= INICI_TARDA && sessio55(cfg)) return Math.max(1, Math.round((f - i) / 55));
    if ((f - i) % 55 === 0 && sessioEsoBat(s)) return (f - i) / 55;   // ESO i Batxillerat: 55 min (o múltiples) = 60 min (o múltiples)
    return Math.round((f - i) / 60 * 100) / 100;
  }

  /**
   * Ensenyament de cada grup (ESO, BAT, CFGM…), segons el cicle. Serveix per decidir com compten els minuts:
   * a ESO i Batxillerat una sessió de 55 min (o múltiples) compta com 60 min (o múltiples); a FP, pels minuts reals al matí.
   */
  var ENS_GRUP = null;
  function ensGrups() {
    var ensCicle = {}, m = {};
    files('Cicles').forEach(function (c) { ensCicle[String(c.ID)] = String(c.Ensenyament || ''); });
    files('Grups').forEach(function (g) { m[String(g.ID)] = ensCicle[String(g.Cicle)] || ''; });
    return m;
  }
  function esEsoBatGrup(g) {
    if (!ENS_GRUP) ENS_GRUP = ensGrups();
    var e = ENS_GRUP[String(g || '')];
    return e ? /^(ESO|BAT)$/.test(e) : /^[1-4](ESO|BAT)/i.test(String(g || ''));
  }
  /** Bloc d'ESO o Batxillerat (pel grup). */
  function blocEsoBat(b) { return esEsoBatGrup(b.Grup); }
  /** Sessió d'ESO o Batxillerat: pel grup si en té; si no (guàrdies, reunions, dedicacions), per la franja: al matí, les de 55 min són de l'horari d'ESO i Batxillerat. */
  function sessioEsoBat(s) {
    if (s.Grup) return esEsoBatGrup(s.Grup);
    var i = minutsDe(s.Inici), f = minutsDe(s.Final);
    return i != null && f != null && i < INICI_TARDA && (f - i) % 55 === 0;
  }

  /** Índexs que es recalculen cada vegada que es pinta. */
  function context() {
    var cfg = config(), grups = perId('Grups'), deps = perId('Departaments');
    var moduls = {};
    ['Mòduls', 'Matèries ESO', 'Matèries Batxillerat'].forEach(function (n) { files(n).forEach(function (f) { moduls[String(f.ID)] = f; }); });
    var mpg = files('Mòduls per grup');
    var depDe = {};                                        // 'grup|mòdul' → departament
    var periodeDe = {};                                    // 'grup|mòdul' → P1, P2… (mòduls que es fan un darrere l'altre)
    mpg.forEach(function (f) { depDe[f.Grup + '|' + f['Mòdul']] = f.Departament; if (f['Període']) periodeDe[f.Grup + '|' + f['Mòdul']] = String(f['Període']); });
    // Grups per reptes: els blocs REPTES són del departament que imparteix més mòduls del grup
    var nDep = {};
    mpg.forEach(function (f) { if (f.Departament && f.Actiu !== false) { var k = String(f.Grup); (nDep[k] = nDep[k] || {})[f.Departament] = (nDep[k][f.Departament] || 0) + 1; } });
    Object.keys(nDep).forEach(function (g) {
      var millor = Object.keys(nDep[g]).sort(function (a, b) { return nDep[g][b] - nDep[g][a]; })[0];
      depDe[g + '|REPTES'] = millor;
    });
    var docents = {};
    files('Professorat').forEach(function (f) {
      var a = String(f['Acrònim'] || '');
      if (!a) return;
      if (f['Continuïtat'] === 'No continua') return;          // curs nou: qui no continua ja no compta
      var d = docents[a] || (docents[a] = {
        acr: a, nom: [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' '), dep: f.Departament,
        esp: [], vacant: f.Vacant === true, jornada: 0, lect: 0, ded: 0, fix: 0, centre: 0,
        cLect: 0, cDed: 0, cCentre: 0, reunio: 0, reunioDep: 0, reunioCarrecs: 0, classes: 0, perDep: {}, carrecs: []
      });
      if (!d.deps) d.deps = [];
      if (!d.dotacions) d.dotacions = [];
      d.dotacions.push(f);
      if (!d.correu && f['Correu biada']) d.correu = String(f['Correu biada']).toLowerCase();
      if (f['Major de 55 a 1/9'] === true) d.major55 = true;
      if (f['Aplica reducció 55+'] === true) d.reduccio55 = true;
      if (f.Departament && d.deps.indexOf(f.Departament) < 0) d.deps.push(f.Departament);
      [f['Especialitat 1'], f['Especialitat 2'], f['Especialitat 3']].forEach(function (e) { if (e && d.esp.indexOf(String(e)) < 0) d.esp.push(String(e)); });
      var j = num(f.Jornada), k = j === 1 ? (f['Aplica reducció 55+'] === true ? 'reduccio55' : 'jornada_1') : j === 0.75 ? 'jornada_075' : j === 0.5 ? 'jornada_05' : null;
      d.jornada += j;
      if (k) {
        d.lect += num(cfg[k + '_lectives']); d.ded += num(cfg[k + '_dedicacio']);
        d.fix += num(cfg[k + '_total_fix']); d.centre += num(cfg[k + '_centre']);
      }
    });
    // Substitut que hereta l'acrònim: el seu nom surt en lloc del del titular
    var subsA = A.substitutsActius ? A.substitutsActius() : {};
    Object.keys(subsA).forEach(function (acr) {
      var d = docents[acr], f = subsA[acr];
      if (!d) return;
      d.nomTitular = d.nom; d.substitut = true;
      d.nom = [f.Nom, f['Cognom 1'], f['Cognom 2']].filter(Boolean).join(' ');
    });
    // Equip directiu: horari fix de 30 h (Configuració: equip_directiu_acronims i equip_directiu_total_fix).
    // La diferència amb la jornada completa (24 h) s'afegeix a les hores de dedicació.
    var extraED = num(cfg.equip_directiu_total_fix || 30) - num(cfg.jornada_1_total_fix || 24);
    String(cfg.equip_directiu_acronims || '').split(/[;,\s]+/).forEach(function (a) {
      var d = docents[a.trim()];
      if (!d || d.equipDirectiu) return;
      d.equipDirectiu = true;
      if (extraED > 0) { d.fix += extraED; d.ded += extraED; }
    });
    files('Càrrecs').forEach(function (c) {
      var d = docents[String(c.Docent || '')];
      if (!d) return;
      // Les places que són reunions (codi R-…, CR-…, Fem-BIA o nom "Reunió…") compten com a reunions, no com a càrrecs
      var esReunio = /^(R-|CR-|FEM-?BIA)/i.test(String(c['Acrònim horari'] || '')) || /^Reuni/i.test(String(c['Càrrec'] || c['Nom a la llegenda'] || ''));
      d.cLect += num(c['Hores lectives']); d.cCentre += num(c['Hores centre']);
      if (esReunio) d.reunioCarrecs += num(c['Hores dedicació']); else d.cDed += num(c['Hores dedicació']);
      d.carrecs.push(c);
    });
    var reunioDep = {};
    files('Reunions').forEach(function (r) { if (r.Departament) reunioDep[r.Departament] = r; });
    Object.keys(docents).forEach(function (a) {
      var d = docents[a];
      var r = reunioDep[d.dep];
      // Hores de la reunió de departament / equip docent: les de la pestanya Reunions (2 h; PFI 1 h) o, si no n'hi ha, les de Configuració.
      if (d.jornada > 0 && r) { d.reunioDep = num(r.Hores) || num(cfg.durada_reunio || 2); d.reunioId = r.ID; }
      // Reunions = la de departament i equip docent + les reunions que surten a Càrrecs (consell de caps, coordinacions…)
      d.reunio = d.reunioDep + d.reunioCarrecs;
    });
    ENS_GRUP = ensGrups();
    var blocs = files('Blocs');
    function docentsBloc(b) { var v = [String(b['Docent 1'] || '')]; if (b['Docent 2'] && String(b['Docent 2']) !== v[0]) v.push(String(b['Docent 2'])); return v; }
    // Períodes: els mòduls de períodes diferents d'un grup fan servir les mateixes franges, un darrere l'altre.
    // Per a cada docent i grup compta el període on fa més hores (no la suma dels períodes).
    var perPeriode = {};                                   // docent → grup → període → { h, deps }
    blocs.forEach(function (b) {
      var dep = depDe[b.Grup + '|' + b['Mòdul']] || '?', per = periodeDe[b.Grup + '|' + b['Mòdul']];
      // Quadrimestral: cada docent té la franja reservada tot el curs (compta sencera, i una sola vegada si fa els dos quadrimestres)
      docentsBloc(b).forEach(function (a) {
        var d = docents[String(a || '')];
        if (!d) return;
        var hd = horesDocent(b, cfg);
        if (per) {
          var x = ((perPeriode[a] = perPeriode[a] || {})[b.Grup] = perPeriode[a][b.Grup] || {})[per] = perPeriode[a][b.Grup][per] || { h: 0, deps: {} };
          x.h += hd; x.deps[dep] = (x.deps[dep] || 0) + hd;
          return;
        }
        d.classes += hd;
        d.perDep[dep] = (d.perDep[dep] || 0) + hd;
      });
    });
    Object.keys(perPeriode).forEach(function (a) {
      var d = docents[a];
      Object.keys(perPeriode[a]).forEach(function (grup) {
        var millor = null;
        Object.keys(perPeriode[a][grup]).forEach(function (p) { var x = perPeriode[a][grup][p]; if (!millor || x.h > millor.h) millor = x; });
        d.classes += millor.h;
        Object.keys(millor.deps).forEach(function (dep) { d.perDep[dep] = (d.perDep[dep] || 0) + millor.deps[dep]; });
      });
    });
    // Blocs del mateix docent que coincideixen en dia i hora (s'alternen per setmanes o dies, o van junts):
    // el temps compartit compta una sola vegada per al docent.
    var perDocent = {};
    blocs.forEach(function (b) {
      if (periodeDe[b.Grup + '|' + b['Mòdul']]) return;    // els períodes ja s'han comptat a part
      docentsBloc(b).forEach(function (a) {
        if (a && docents[String(a)]) (perDocent[String(a)] = perDocent[String(a)] || []).push(b);
      });
    });
    Object.keys(perDocent).forEach(function (a) {
      var d = docents[a];
      clustersCompartits(perDocent[a], function (b) { return horesDocent(b, cfg); }).forEach(function (c) {
        var exces = c.suma - c.hores;
        if (exces <= 0.001) return;
        d.classes -= exces;
        c.blocs.forEach(function (b) {
          var dep = depDe[b.Grup + '|' + b['Mòdul']] || '?';
          d.perDep[dep] = (d.perDep[dep] || 0) - exces * horesDocent(b, cfg) / c.suma;
        });
        d.franjesCompartides = (d.franjesCompartides || 0) + exces;
      });
    });
    // Tutoria de grup (sessions de tipus Tutoria a "Altres sessions"): és lectiva. Es suma a les hores lectives de càrrecs.
    // El pla lector (sessions PL-…) també és lectiu.
    files('Altres sessions').forEach(function (s) {
      var d = docents[String(s.Docent || '')];
      if (!d) return;
      if (esTutoria(s)) { var h = horesSessio(s, cfg); d.tutoria = (d.tutoria || 0) + h; d.cLect += h; }
      else if (esPlaLector(s)) { var p = horesSessio(s, cfg); d.plaLector = (d.plaLector || 0) + p; d.cLect += p; }
    });
    // Proposta de reducció de 55+ (la decisió final és la columna "Aplica reducció 55+", que tria l'administració)
    var inici = String(cfg.data_inici_curs || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    files('Professorat').forEach(function (f) {
      var d = docents[String(f['Acrònim'] || '')];
      if (!d || !f['Incorporació a la docència']) return;
      var m = String(f['Incorporació a la docència']).match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (m) d.incorporacio = m[3] + '/' + m[2] + '/' + m[1];
      if (m && inici) {
        var anys = Number(inici[1]) - Number(m[1]) - ((Number(inici[2]) * 100 + Number(inici[3])) < (Number(m[2]) * 100 + Number(m[3])) ? 1 : 0);
        d.anysDocencia = anys;
      }
    });
    Object.keys(docents).forEach(function (a) {
      var d = docents[a];
      d.carrecsOficials = [];
      d.carrecs.forEach(function (c) {
        // les reunions i les tutories no són càrrecs amb complement
        if (/^(R-|CR-|X-|Fem-?BIA|T)/i.test(String(c['Acrònim horari'] || '')) || /^Reuni/i.test(String(c['Càrrec'] || c['Nom a la llegenda'] || ''))) return;
        var t = tipusCarrec(c['Acrònim horari'], [c['Nom a la llegenda'], c['Càrrec']].join(' | '), a, cfg);
        if ((t === 'CD' || t === 'CC') && d.carrecsOficials.indexOf(c['Càrrec'] || c['Nom a la llegenda']) < 0) d.carrecsOficials.push(c['Càrrec'] || c['Nom a la llegenda']);
      });
      if (d.equipDirectiu && !d.carrecsOficials.some(function (x) { return /directiu|direcci/i.test(x); })) d.carrecsOficials.unshift('Equip directiu');
      var motius = [];
      if (!d.major55) motius.push('no té 55 anys a l\'inici de curs (o falta la data de naixement)');
      if (d.jornada !== 1) motius.push('no té jornada completa');
      if (d.carrecsOficials.length) motius.push('té un càrrec amb complement: ' + d.carrecsOficials.join(', '));
      if (d.anysDocencia != null && d.anysDocencia < 10) motius.push('fa menys de 10 anys que és docent (' + d.anysDocencia + ' anys, des del ' + d.incorporacio + ')');
      d.proposta55 = { pot: !motius.length, motius: motius };
    });
    Object.keys(docents).forEach(function (a) {
      var d = docents[a];
      d.tutoria = d.tutoria || 0;
      d.plaLector = d.plaLector || 0;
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

  /**
   * Tipus de càrrec (per al quadre resum i la reducció de 55+):
   *  'CD' càrrec directiu · 'CC' coordinació del Departament d'Educació (amb complement) · 'ALT' altres (del centre).
   * CC: caps de departament i de seminari, coordinació de mobilitat, PRL, cicles mitjans, cicles superiors, batxillerat,
   * DUAL i la coordinació digital de la persona indicada a Configuració (coordinacio_digital_carrec).
   */
  function tipusCarrec(codi, text, acr, cfg) {
    codi = String(codi || ''); text = String(text || '');
    if (/^D-DIREC/i.test(codi) || /equip directiu|c[àa]rrec directiu/i.test(text)) return 'CD';
    if (/cap de (departament|seminari)|mobilitat|\bPRL\b|prevenci[óo] de riscos|cicles mitjans|cicles superiors|coordinaci[óo] de batxillerat|coordinaci[óo] dual/i.test(text)) return 'CC';
    if (/digital/i.test(text)) {
      var llista = String((cfg || {}).coordinacio_digital_carrec || '').split(/[;,\s]+/).filter(Boolean);
      if (llista.indexOf(acr) >= 0) return 'CC';
    }
    return 'ALT';
  }

  function minutsDe(h) { var m = String(h == null ? '' : h).trim().match(/^(\d{1,2})[:.h](\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  /** Agrupa per dia els blocs que se solapen i calcula les hores reals que ocupen (una sola vegada). */
  function clustersCompartits(llista, horesFn) {
    horesFn = horesFn || function (b) { return num(b.Durada); };
    var perDia = {}, res = [];
    llista.forEach(function (b) {
      var i = minutsDe(b.Inici), f = minutsDe(b.Final);
      if (!b.Dia || i == null || f == null || f <= i) return;
      (perDia[b.Dia] = perDia[b.Dia] || []).push({ b: b, i: i, f: f });
    });
    Object.keys(perDia).forEach(function (dia) {
      var v = perDia[dia].sort(function (x, y) { return x.i - y.i; }), c = null;
      v.forEach(function (x) {
        if (c && x.i < c.f) { c.v.push(x); c.f = Math.max(c.f, x.f); }
        else { c = { v: [x], i: x.i, f: x.f }; res.push(c); }
      });
    });
    return res.filter(function (c) { return c.v.length > 1; }).map(function (c) {
      var suma = 0;
      c.v.forEach(function (x) { suma += horesFn(x.b); });
      var hores = horesCadena(c.v.map(function (x) { return { i: x.i, f: x.f, d: horesFn(x.b) }; }));
      return { dia: c.v[0].b.Dia, blocs: c.v.map(function (x) { return x.b; }), suma: suma, hores: Math.min(hores, suma) };
    });
  }
  /** Hores reals del docent en una franja compartida: la cadena de blocs no solapats amb més hores. */
  function horesCadena(items) {
    var v = items.slice().sort(function (a, b) { return a.f - b.f; }), millor = [];
    v.forEach(function (x, k) {
      var prev = 0;
      for (var j = k - 1; j >= 0; j--) if (v[j].f <= x.i) { prev = millor[j]; break; }
      millor[k] = Math.max(k ? millor[k - 1] : 0, prev + x.d);
    });
    return v.length ? millor[v.length - 1] : 0;
  }

  var CODI_REPTES = 'REPTES', AULA_REPTES = 'A104';      // aula per defecte dels blocs de reptes (es pot canviar a cada bloc)
  // Docents per defecte dels blocs de reptes (codocència); es poden canviar a cada bloc
  var DOCENTS_REPTES = ['COM', 'SAF'];
  function plantillaReptes(g, extra) {
    return Object.assign({ Grup: g, 'Mòdul': CODI_REPTES, Durada: 2, Modalitat: 'Codocència', 'Docent 1': DOCENTS_REPTES[0], 'Docent 2': DOCENTS_REPTES[1], 'Espais 1': AULA_REPTES }, extra || {});
  }
  /** Reptes amb franja: només al CEFA es tria la franja a l'assignació (graella). Als altres, dia sense hora (la franja es posa a l'editor d'horaris). */
  function reptesAmbFranja(ctx, grup) { return String((ctx.grups[grup] || {}).Cicle) === 'CEFA'; }
  function perReptes(ctx, grup) { var g = ctx.grups[grup]; return !!(g && g['Per reptes'] === true); }
  function modulDe(ctx, grup, codi) {
    var g = ctx.grups[grup];
    if (String(codi) === CODI_REPTES) return g ? moduloReptes(ctx, grup) : null;
    return g ? ctx.moduls[g.Cicle + '-' + codi] : null;
  }
  /** «Mòdul» virtual dels grups per reptes: totes les hores i especialitats dels mòduls del grup. */
  function moduloReptes(ctx, grup) {
    var g = ctx.grups[grup], h = 0, hd = 0, esp = [];
    ctx.mpg.forEach(function (f) {
      if (String(f.Grup) !== String(grup) || f.Actiu === false) return;
      var m = ctx.moduls[g.Cicle + '-' + f['Mòdul']];
      if (!m) return;
      h += num(m['Hores setmana']); hd += num(m['Hores desdoblament assignades']);
      especialitatsModul(m).forEach(function (e) { if (esp.indexOf(e) < 0) esp.push(e); });
    });
    var r = { Nom: 'Reptes · tots els mòduls del grup barrejats', 'Hores setmana': h, 'Hores desdoblament assignades': hd };
    esp.forEach(function (e, i) { r['Especialitat ' + (i + 1)] = e; });
    return r;
  }
  function especialitatsModul(m) {
    return m ? Object.keys(m).filter(function (k) { return /^Especialitat \d+$/.test(k); }).map(function (k) { return String(m[k] || ''); }).filter(Boolean) : [];
  }
  /** 'ok' | 'no' | 'sense' (el mòdul no té especialitats) | '' (sense docent) */
  function idoneitat(ctx, acr, grup, codi) {
    if (!acr) return '';
    var esp = especialitatsModul(modulDe(ctx, grup, codi)), d = ctx.docents[acr];
    if (!esp.length) return 'sense';
    if (!d) return 'no';
    return d.esp.some(function (e) { return esp.indexOf(e) >= 0; }) ? 'ok' : 'no';
  }
  /** Blocs amb dues parts (dos docents amb el seu mòdul i les seves aules): desdoblament i quadrimestral. */
  function duesParts(b) { return b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral'; }
  /** Mòdul quadrimestral d'un grup: { q: '1r' | '2n', lligat: codi } o null si és anual. */
  function periodeModul(ctx, grup, codi) {
    var f = ctx.mpg.filter(function (x) { return String(x.Grup) === String(grup) && String(x['Mòdul']) === String(codi); })[0];
    return f && f['Període'] ? String(f['Període']) : '';
  }
  function quadDe(ctx, grup, codi) {
    var f = ctx.mpg.filter(function (x) { return String(x.Grup) === String(grup) && String(x['Mòdul']) === String(codi); })[0];
    return f && f['Lligat amb'] && f.Quadrimestre ? { q: String(f.Quadrimestre), lligat: String(f['Lligat amb']) } : null;
  }
  /** Quadrimestral amb hores diferents: només és quadrimestral un bloc (2 × les hores del mòdul petit). */
  function quadParcial(ctx, grup, codi) {
    var q = quadDe(ctx, grup, codi);
    if (!q) return false;
    var a = num((modulDe(ctx, grup, codi) || {})['Hores setmana']), b = num((modulDe(ctx, grup, q.lligat) || {})['Hores setmana']);
    return a !== b;
  }
  function blocsDelModul(ctx, grup, codi) {
    return ctx.blocs.filter(function (b) {
      return String(b.Grup) === String(grup) && (String(b['Mòdul']) === String(codi)
        || (duesParts(b) && String(b['Mòdul 2']) === String(codi) && String(b['Mòdul']) !== String(codi)));
    });
  }
  function estatModul(ctx, grup, codi) {
    var m = modulDe(ctx, grup, codi), bl = blocsDelModul(ctx, grup, codi);
    var hores = m ? num(m['Hores setmana']) : 0, desdPrevist = m ? num(m['Hores desdoblament assignades']) : 0;
    var total = 0, desd = 0, senseDocent = 0, noIdoni = 0;
    bl.forEach(function (b) {
      // Quadrimestral: la franja és de tot el curs però cada mòdul la fa mig curs → compta la meitat (hores anuals)
      // Desdoblament quadrimestral: el 2n docent només hi és mig curs → les hores de desdoblament compten la meitat
      var dq = b['Desdoblament quadrimestral'] && b.Modalitat !== 'Sol' && b.Modalitat !== 'Quadrimestral';
      // Desdoblament entre dos mòduls diferents: cada meitat del grup fa un mòdul, i normalment s'intercanvien en un altre bloc.
      // Per a cada mòdul, el bloc compta la meitat (cada alumne en fa la meitat), tant d'hores com de desdoblament.
      var creuat = b.Modalitat === 'Desdoblament' && String(b['Mòdul 2'] || b['Mòdul']) !== String(b['Mòdul']);
      var d = num(b.Durada), f = creuat ? 0.5 : 1;
      total += b.Modalitat === 'Quadrimestral' ? d / 2 : d * f;
      if (b.Modalitat !== 'Sol' && b.Modalitat !== 'Quadrimestral') desd += d * f * (dq ? 0.5 : 1);
      var propi = String(b['Mòdul']) === String(codi);
      if (propi && !b['Docent 1']) senseDocent++;
      if (b.Modalitat !== 'Sol' && !b['Docent 2']) senseDocent++;
      if (propi && idoneitat(ctx, b['Docent 1'], grup, codi) === 'no') noIdoni++;
    });
    // Període (CEFA…): els blocs són les hores setmanals mentre dura el mòdul, no tot el curs. Les hores introduïdes
    // es mostren com les del currículum (el mòdul dura les setmanes necessàries) si el mòdul té blocs.
    var periode = periodeModul(ctx, grup, codi), setmanal = total;
    // Grup per reptes: els mòduls no tenen blocs propis; les seves hores es fan dins dels blocs REPTES
    if (String(codi) !== CODI_REPTES && perReptes(ctx, grup)) {
      return { reptes: true, m: m, blocs: bl, hores: hores, total: hores, desd: desdPrevist, desdPrevist: desdPrevist, senseDocent: 0, noIdoni: 0, ok: true, setmanal: 0, periode: '' };
    }
    if (periode) { total = bl.length ? hores : 0; desd = desd ? desdPrevist : 0; }
    var ok = total === hores && senseDocent === 0;
    return { periode: periode, setmanal: setmanal, m: m, blocs: bl, hores: hores, total: total, desd: desd, desdPrevist: desdPrevist, senseDocent: senseDocent, noIdoni: noIdoni, ok: ok };
  }

  /**
   * Grups de blocs seguits del mateix dia que es poden fusionar en un de sol: mateix grup, mòdul, modalitat, mòdul 2,
   * franja compartida i docents (en qualsevol ordre), amb hora, i separats com a molt per un pati (≤ 30 min, sense creuar les 15 h).
   */
  function blocsFusionables(ctx, grup, codi) {
    var perClau = {};
    ctx.blocs.forEach(function (b) {
      if (String(b.Grup) !== String(grup) || String(b['Mòdul']) !== String(codi)) return;
      var i = minutsDe(b.Inici), f = minutsDe(b.Final);
      if (!b.Dia || i == null || f == null) return;
      var k = [b.Dia, b.Modalitat || 'Sol', duesParts(b) ? (b['Mòdul 2'] || b['Mòdul']) : '',
        [String(b['Docent 1'] || ''), String(b['Docent 2'] || '')].sort().join('+'), b['Franja compartida'] === true, String(b['Desdoblament quadrimestral'] || '')].join('|');
      (perClau[k] = perClau[k] || []).push({ b: b, i: i, f: f });
    });
    var res = [];
    Object.keys(perClau).forEach(function (k) {
      var v = perClau[k].sort(function (x, y) { return x.i - y.i; }), c = null;
      v.forEach(function (x) {
        var buit = c ? x.i - c.f : -1;
        if (c && buit === 0) { c.v.push(x.b); c.f = x.f; }
        else { c = { v: [x.b], i: x.i, f: x.f }; res.push(c); }
      });
    });
    return res.filter(function (c) { return c.v.length > 1; }).map(function (c) { return c.v; });
  }
  function textFusio(grups) {
    var dC = { Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' };
    return grups.map(function (v) {
      var h = 0; v.forEach(function (b) { h += num(b.Durada); });
      return '· ' + v[0].Grup + ' ' + v[0]['Mòdul'] + ': ' + v.length + ' blocs → 1 bloc de ' + fmt(h) + ' h (' + (dC[v[0].Dia] || v[0].Dia) + ' ' + v[0].Inici + '–' + v[v.length - 1].Final + ')';
    }).join('\n');
  }
  function fusiona(grups) {
    if (!grups.length) return;
    var n = 0; grups.forEach(function (v) { n += v.length; });
    if (!window.confirm('Es fusionaran ' + n + ' blocs en ' + grups.length + ':\n\n' + textFusio(grups).slice(0, 1500) +
      '\n\nEs queda el primer bloc de cada grup (amb la durada total i les aules de cada docent) i s\'esborren els altres. Es pot desfer des del Registre.\n\nVols continuar?')) return;
    progres(true, 'Fusionant blocs…');
    A.api('fusionaBlocs', { grups: grups.map(function (v) { return v.map(function (b) { return b.ID; }); }) }).then(function (r) {
      progres(false);
      var t = A.estat.pestanyes.Blocs, fora = {};
      (r.esborrats || []).forEach(function (id) { fora[String(id)] = true; });
      t.files = t.files.filter(function (f) { return !fora[String(f.ID)]; });
      (r.blocs || []).forEach(function (nou) {
        if (!nou) return;
        var vella = t.files.filter(function (f) { return String(f.ID) === String(nou.ID); })[0];
        A.substitueixFila('Blocs', vella || null, nou);
      });
      A.toast((r.esborrats || []).length + ' blocs fusionats', 'ok');
      pinta();
      A.refrescaDades();
    }).catch(function (e) {
      progres(false);
      if (A.errorSessio(e)) return;
      A.toast(/Acció desconeguda/.test(e.message) ? 'Cal actualitzar l\'Apps Script del full per poder fusionar blocs.' : e.message, 'error');
    });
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
    setTimeout(recorda, 0);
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
        b.addEventListener('click', function () { vista.dep = d; pinta(); if (A.presencia) A.presencia(); });
        sel.appendChild(b);
      });
      arrel.appendChild(sel);
    }

    var dep = vista.dep, depInfo = ctx.deps[dep] || {}, editable = potEditarDep(ctx, dep);
    var mpg = ctx.mpg.filter(function (f) { return f.Departament === dep; });
    var perGrup = {}, ordre = [];
    mpg.forEach(function (f) { if (!perGrup[f.Grup]) { perGrup[f.Grup] = []; ordre.push(f.Grup); } perGrup[f.Grup].push(f['Mòdul']); });
    ordre.sort(function (a, b) { return a.localeCompare(b, 'ca'); });
    // Grups del cicle del departament (n'és el titular: el que fa més mòduls del grup): s'hi veuen tots els mòduls,
    // també els d'altres departaments (FOL, anglès…), però no es poden tocar. Als grups d'altres cicles, només els propis.
    var totsGrup = {};
    ordre.forEach(function (g) {
      if (ctx.depDe[g + '|REPTES'] !== dep) return;
      totsGrup[g] = ctx.mpg.filter(function (f) { return String(f.Grup) === String(g) && f.Actiu !== false; }).map(function (f) { return f['Mòdul']; });
      perGrup[g].forEach(function (c) { if (totsGrup[g].indexOf(c) < 0) totsGrup[g].push(c); });
    });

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

    var subs = el('div', { class: 'subvistes' });
    [['assignacio', 'Assignació de blocs'], ['resum', 'Resum del departament']].forEach(function (x) {
      var b = el('button', { type: 'button', class: 'subvista' + (vista.sub === x[0] ? ' actiu' : ''), text: x[1] });
      b.addEventListener('click', function () { vista.sub = x[0]; pinta(); });
      subs.appendChild(b);
    });
    subs.appendChild(el('span', { class: 'espai' }));
    var exp = el('button', { type: 'button', class: 'boto boto-secundari', text: '⇩ Exportar a Google Sheets' });
    exp.addEventListener('click', function () { exporta(ctx, dep, exp); });
    if (!(A.estat.perfil && A.estat.perfil.sucre)) subs.appendChild(exp);     // l'administrador de sucre no pot baixar dades
    arrel.appendChild(subs);
    if (vista.sub === 'resum') { arrel.appendChild(pintaResum(ctx, dep)); return; }
    var herencia = panellHerencia(ctx, dep, editable, ordre, perGrup);
    if (herencia) arrel.appendChild(herencia);
    if (!editable) {
      arrel.appendChild(el('p', { class: 'avis avis-alerta', text: depInfo['Edició bloquejada'] === true && editables().indexOf(dep) >= 0
        ? 'L\'administrador ha bloquejat l\'edició d\'aquest departament. Pots consultar-lo però no modificar-lo.'
        : 'Pots consultar aquest departament però no modificar-lo.' }));
    }

    var filtre = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Mostra només els mòduls per completar']);
    filtre.firstChild.checked = vista.nomesProblemes;
    filtre.firstChild.addEventListener('change', function () { vista.nomesProblemes = this.checked; pinta(); });
    var filtreAltres = el('label', { class: 'interruptor' }, [el('input', { type: 'checkbox' }), ' Mostra els mòduls d\'altres departaments']);
    filtreAltres.firstChild.checked = vista.mostraAltres;
    filtreAltres.firstChild.addEventListener('change', function () { vista.mostraAltres = this.checked; pinta(); });

    var cos = el('div', { class: 'assignacio' });
    var algunObert = ordre.some(function (g) { return !vista.plegats[g]; });
    var plega = el('button', { type: 'button', class: 'boto-plega', text: algunObert ? '▸ Plega tots els grups' : '▾ Desplega tots els grups' });
    plega.addEventListener('click', function () {
      ordre.forEach(function (g) { vista.plegats[g] = algunObert; });
      pinta();
    });
    var einesFusio = null;
    if (editable) {
      var totsFus = [];
      ordre.forEach(function (g) { perGrup[g].forEach(function (c) { totsFus = totsFus.concat(blocsFusionables(ctx, g, c)); }); });
      if (totsFus.length) {
        var nTots = 0; totsFus.forEach(function (v) { nTots += v.length; });
        einesFusio = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '⇢ Fusiona tots els blocs seguits (' + nTots + ' → ' + totsFus.length + ')',
          title: 'Hores seguides del mateix dia, mateix mòdul i mateixos docents que estan en files separades' });
        einesFusio.addEventListener('click', function () { fusiona(totsFus); });
      }
    }
    var esquerra = el('div', { class: 'grups' }, [el('div', { class: 'eines-grups' }, [plega, einesFusio, el('span', { class: 'espai' }), Object.keys(totsGrup).length ? filtreAltres : null, filtre])]);
    ordre.forEach(function (g) { esquerra.appendChild(targetaGrup(ctx, g, perGrup[g], editable, vista.mostraAltres ? totsGrup[g] || null : null, dep)); });
    cos.appendChild(esquerra);
    cos.appendChild(resumDocents(ctx, dep));
    arrel.appendChild(cos);
  }

  /* ----- Curs nou: copiar l'assignació del curs anterior (i, per a proves, buidar el departament) ----- */
  function blocsDelDep(ctx, dep) { return ctx.blocs.filter(function (b) { return (ctx.depDe[b.Grup + '|' + b['Mòdul']]) === dep; }); }
  function posaBlocs(t) {
    var cols = t.columnes;
    A.estat.pestanyes.Blocs = t.files ? t : { columnes: cols, files: (t.valors || []).map(function (v) { var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
  }
  function panellHerencia(ctx, dep, editable, ordre, perGrup) {
    var c = A.estat.cursos && A.estat.cursos.curs;
    if (!c || !c["Curs d'origen"]) return null;
    var origen = ((A.estat.cursos.cursos || []).filter(function (x) { return x.ID === c["Curs d'origen"]; })[0] || {}).Curs || 'anterior';
    var n = blocsDelDep(ctx, dep).length, admin = A.estat.perfil.rols.indexOf('Administrador') >= 0;
    if (n && !(admin && c.Estat === 'En preparació')) return null;
    var p = el('div', { class: 'herencia' });
    if (!n) {
      p.appendChild(el('div', {}, [el('strong', { text: '📋 Aquest departament encara no té cap bloc al curs ' + c.Curs + '.' }),
        el('p', { class: 'ajuda', text: 'Pots començar copiant l\'assignació del curs ' + origen + ': es copien els blocs dels mòduls que encara existeixen, amb els mateixos docents i aules, però sense dia ni hora. Els docents que no continuen queden «sense docent».' })]));
      if (editable) {
        var b = el('button', { type: 'button', class: 'boto', text: '📋 Copia l\'assignació del curs ' + origen });
        b.addEventListener('click', function () {
          A.carregant(true, 'Copiant l\'assignació del curs ' + origen + '…');
          A.api('copiaAssignacio', { departament: dep }).then(function (r) {
            A.carregant(false); posaBlocs(r.pestanya);
            A.toast(r.copiats + ' blocs copiats del curs ' + r.origen + (r.senseDocent ? ' · ' + r.senseDocent + ' sense docent (no continuen)' : '') + (r.aulesTretes ? ' · ' + r.aulesTretes + ' aules que ja no existeixen' : ''), 'ok');
            if (r.errors && r.errors.length) A.toast(r.errors.length + ' blocs no s\'han pogut copiar (validacions del full): ' + r.errors.slice(0, 3).join(' · '), 'error');
            pinta();
          }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
        });
        p.appendChild(b);
      }
    } else {
      p.classList.add('proves');
      var bb = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '↺ Buida el departament (proves)' });
      bb.addEventListener('click', function () {
        if (!window.confirm('S\'esborraran els ' + n + ' blocs de ' + dep + ' d\'aquest curs, i el departament tornarà a quedar buit per poder tornar a copiar. Segur?')) return;
        A.carregant(true, 'Buidant el departament…');
        A.api('buidaDepartament', { departament: dep }).then(function (r) {
          A.carregant(false); posaBlocs(r.pestanya); A.toast(r.esborrats + ' blocs esborrats', 'ok'); pinta();
        }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
      });
      p.appendChild(el('span', { class: 'ajuda', text: 'Administrador · curs en preparació: ' }));
      p.appendChild(bb);
    }
    return p;
  }

  function indicador(valor, text, tipus) {
    return el('div', { class: 'indicador ' + tipus }, [el('span', { class: 'valor', text: valor }), el('span', { class: 'text', text: text })]);
  }

  function interruptors(ctx, dep, info) {
    var rols = A.estat.perfil.rols, cont = el('div', { class: 'interruptors' });
    var potPublicar = rols.indexOf('Administrador') >= 0 || rols.indexOf('Equip directiu') >= 0
      || (rols.indexOf('Cap de departament') >= 0 && A.estat.perfil.departaments.indexOf(dep) >= 0);
    var mestre = A.estat.cursos && A.estat.cursos.mestre, fase = A.faseCurs();
    if (!mestre) {
      cont.appendChild(interruptor('Publicat al professorat', info['Publicat al professorat'] === true, potPublicar, function (v) {
        return canviEstat(dep, { publicat: v });
      }));
    } else if (fase >= 3) {
      cont.appendChild(el('span', { class: 'xip-estat ok', text: '👁 L\'assignació i l\'horari ja són visibles per a tot el professorat' }));
    } else {
      cont.appendChild(interruptor('Assignació visible al professorat', info['Publicat al professorat'] === true || info['Horari publicat'] === true,
        potPublicar && info['Horari publicat'] !== true, function (v) { return canviEstat(dep, { publicat: v }); },
        info['Horari publicat'] === true ? 'L\'horari ja és visible: l\'assignació també ho ha de ser' : ''));
      var potHorari = potPublicar && fase === 2;
      cont.appendChild(interruptor('Horari visible al professorat (provisional)', info['Horari publicat'] === true, potHorari, function (v) {
        if (v && !window.confirm('Vols fer visible l\'horari del departament ' + dep + ' al professorat?\n\n' +
            'Cada docent veurà a quin dia i a quina hora té cada mòdul assignat, amb la marca «Provisional! Pot variar totalment».\n' +
            'Si després el canvies, el professorat veurà els canvis de seguida.\n\nVols continuar?')) { pinta(); return; }
        return canviEstat(dep, { horari: v });
      }, fase < 2 ? 'Es pot activar quan el curs passi a «Horaris provisionals»' : ''));
    }
    cont.appendChild(interruptor('Edició bloquejada', info['Edició bloquejada'] === true, rols.indexOf('Administrador') >= 0, function (v) {
      return canviEstat(dep, { bloquejat: v });
    }));
    return cont;
  }
  function interruptor(text, valor, pot, fn, motiu) {
    var inp = el('input', { type: 'checkbox' });
    inp.checked = valor; inp.disabled = !pot;
    inp.addEventListener('change', function () { inp.disabled = true; fn(inp.checked); });
    return el('label', { class: 'commutador' + (pot ? '' : ' desactivat'), title: pot ? '' : (motiu || 'No tens permís per canviar-ho') }, [inp, el('span', { class: 'pista' }), text]);
  }
  function canviEstat(dep, params) {
    params.departament = dep;
    progres(true, 'Desant…');
    var accio = 'horari' in params ? 'publicaHorari' : 'estatDepartament';
    if ('horari' in params) params = { departament: dep, publicat: params.horari };
    return A.api(accio, params).then(function (r) {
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
  function targetaGrup(ctx, g, codis, editable, tots, dep) {
    var info = ctx.grups[g] || {}, plegat = !!vista.plegats[g];
    var reptes = perReptes(ctx, g);
    var propis = codis.slice();
    if (reptes) codis = [CODI_REPTES].concat(codis);
    var estats = codis.map(function (c) { return estatModul(ctx, g, c); });
    var hores = 0, total = 0, mal = 0;
    // Per reptes: el que compta és el bloc REPTES (els mòduls hi estan inclosos)
    estats.forEach(function (e, i) { if (reptes && i > 0) return; hores += e.hores; total += e.total; if (!e.ok) mal++; });
    // Mòduls d'altres departaments (només lectura): es mostren en l'ordre del grup, barrejats amb els propis
    var altres = [], hG = hores, tG = total;
    if (tots && !reptes) {
      codis = tots.slice(); estats = codis.map(function (c) { return estatModul(ctx, g, c); });
      altres = codis.filter(function (c) { return propis.indexOf(c) < 0; });
      hG = 0; tG = 0;
      estats.forEach(function (e) { hG += e.hores; tG += e.total; });
    }
    var cap = el('div', { class: 'grup-cap' }, [
      el('span', { class: 'fletxa', text: plegat ? '▸' : '▾' }),
      xip(g, info.Cicle),
      el('span', { class: 'grup-titol', text: info.Nom || '' }),
      el('span', { class: 'espai' }),
      botoReptes(ctx, g, editable),
      xipsPeriodes(ctx, g),
      el('span', { class: 'estat-hores ' + (total === hores && !mal ? 'ok' : 'no'), title: 'Mòduls del departament ' + (dep || '') + ': hores introduïdes / curriculars', text: fmt(total) + ' / ' + fmt(hores) + ' h' }),
      altres.length ? el('span', { class: 'estat-hores grup-total ' + (tG === hG ? 'ok' : 'no'), title: 'Tot el grup (tots els departaments): hores introduïdes / curriculars', text: 'grup ' + fmt(tG) + ' / ' + fmt(hG) + ' h' }) : null
    ]);
    cap.addEventListener('click', function () { vista.plegats[g] = !plegat; pinta(); });
    var targeta = el('section', { class: 'grup' + (plegat ? ' plegat' : '') }, [cap]);
    if (plegat) return targeta;
    var llista = el('div', { class: 'moduls' });
    codis.forEach(function (c, i) {
      if (vista.nomesProblemes && estats[i].ok) return;
      var alie = altres.indexOf(c) >= 0;
      llista.appendChild(filaModul(ctx, g, c, estats[i], editable && !alie, alie ? (ctx.depDe[g + '|' + c] || '?') : null));
    });
    if (!llista.childNodes.length) llista.appendChild(el('p', { class: 'buit', text: 'Tots els mòduls d\'aquest grup estan complets.' }));
    targeta.appendChild(llista);
    return targeta;
  }

  /**
   * Grups per reptes: els blocs es veuen com un horari (dies × franges del torn del grup).
   * Clicant una franja buida es crea un bloc que hi comença; clicant un bloc es modifica.
   */
  function graellaReptes(ctx, g, e, editable) {
    var DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'], CURT = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv'];
    var franges = frangesGrup(ctx, g), propis = e.blocs.filter(function (b) { return String(b['Mòdul']) === CODI_REPTES; });
    function fila(m) { for (var k = 0; k < franges.length; k++) if (m < franges[k].fi) return k; return franges.length; }
    // Per a cada dia: quins blocs comencen a cada franja i quantes franges ocupen
    var inicis = {}, ocupat = {}, safata = [];
    propis.forEach(function (b) {
      var d = DIES.indexOf(b.Dia), i = minutsDe(b.Inici), f = minutsDe(b.Final);
      if (d < 0 || i == null || f == null) { safata.push(b); return; }
      var k0 = fila(i), k1 = Math.max(k0, fila(f - 1));
      if (k0 >= franges.length) { safata.push(b); return; }
      var clau = d + '|' + k0;
      (inicis[clau] = inicis[clau] || { blocs: [], fins: k0 }).blocs.push(b);
      inicis[clau].fins = Math.max(inicis[clau].fins, Math.min(k1, franges.length - 1));
    });
    var taula = el('table', { class: 'graella-reptes' });
    taula.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: '' })].concat(DIES.map(function (d) { return el('th', { text: d }); })))]));
    var cos = el('tbody');
    franges.forEach(function (f, k) {
      var tr = el('tr', { class: k && f.ini > franges[k - 1].fi ? 'despres-pati' : '' }, [el('th', { class: 'franja', text: hhmm(f.ini) + '–' + hhmm(f.fi) })]);
      DIES.forEach(function (dia, d) {
        if (ocupat[d + '|' + k]) return;
        var ini = inicis[d + '|' + k];
        if (ini) {
          for (var x = k + 1; x <= ini.fins; x++) ocupat[d + '|' + x] = true;
          var td = el('td', { class: 'amb-bloc', rowspan: String(ini.fins - k + 1) });
          ini.blocs.forEach(function (b) { td.appendChild(pastillaBloc(ctx, g, CODI_REPTES, b, editable, numeroDe(ctx, b))); });
          tr.appendChild(td);
          return;
        }
        var buida = el('td', { class: 'buida' });
        if (editable) {
          var bt = el('button', { type: 'button', class: 'franja-buida', title: 'Nou bloc el ' + dia + ' a les ' + hhmm(f.ini), text: '+' });
          bt.addEventListener('click', function () {
            obreEditor(ctx, g, CODI_REPTES, plantillaReptes(g, { Dia: dia, Inici: hhmm(f.ini) }), null, null, null);   // per defecte: 2 h, COM + SAF, A104
          });
          buida.appendChild(bt);
        }
        tr.appendChild(buida);
      });
      cos.appendChild(tr);
    });
    taula.appendChild(cos);
    var cont = el('div', { class: 'blocs reptes-cont' }, [taula]);
    if (safata.length || editable) {
      var s = el('div', { class: 'reptes-safata' }, [el('span', { class: 'bloc-num', text: 'Sense dia' })]);
      safata.forEach(function (b) { s.appendChild(pastillaBloc(ctx, g, CODI_REPTES, b, editable, numeroDe(ctx, b))); });
      if (editable) {
        var nou = el('button', { type: 'button', class: 'bloc-nou', text: '+ bloc sense dia' });
        nou.addEventListener('click', function () { obreEditor(ctx, g, CODI_REPTES, plantillaReptes(g), null, null, null); });
        s.appendChild(nou);
      }
      cont.appendChild(s);
    }
    return cont;
  }

  /** Grups per reptes (excepte CEFA): llista de blocs amb hores, dia, docents i aules, sense franja. */
  function llistaReptes(ctx, g, e, editable) {
    var DIES = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'];
    var propis = e.blocs.filter(function (b) { return String(b['Mòdul']) === CODI_REPTES; })
      .sort(function (a, b) { var x = DIES.indexOf(a.Dia), y = DIES.indexOf(b.Dia); return (x < 0 ? 9 : x) - (y < 0 ? 9 : y); });
    var cont = el('div', { class: 'blocs llista-blocs' });
    propis.forEach(function (b, k) {
      cont.appendChild(el('div', { class: 'fila-bloc' }, [el('span', { class: 'bloc-num', text: b.Dia || 'Sense dia' }), pastillaBloc(ctx, g, CODI_REPTES, b, editable, numeroDe(ctx, b))]));
    });
    if (editable) {
      var nou = el('button', { type: 'button', class: 'bloc-nou', text: '+ bloc' });
      nou.addEventListener('click', function () { obreEditor(ctx, g, CODI_REPTES, plantillaReptes(g), null, null, null); });
      cont.appendChild(el('div', { class: 'fila-bloc buida' }, [el('span', { class: 'bloc-num', text: '' }), nou]));
    } else if (!propis.length) cont.appendChild(el('span', { class: 'buit', text: 'Encara sense blocs' }));
    return cont;
  }

  function hhmm(m) { return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }
  /** Franges de classe del grup (com a l'editor d'horaris): FP de matí o de tarda segons el torn del grup. */
  function frangesGrup(ctx, g) {
    var tarda = String((ctx.grups[g] || {}).Torn || '') === 'Tarda', v = [], vist = {};
    files('Franges horàries').forEach(function (f) {
      var i = minutsDe(f.Inici), fi = minutsDe(f.Final);
      if (i == null || fi == null || fi - i < 50) return;                 // patis i similars no són franges de classe
      if (tarda ? i < 15 * 60 : (i >= 15 * 60 || i % 30 !== 0 || fi % 30 !== 0)) return;
      if (vist[i + '-' + fi]) return; vist[i + '-' + fi] = true;
      v.push({ ini: i, fi: fi });
    });
    if (!v.length) v = (tarda ? [[900, 955], [955, 1010], [1010, 1065], [1095, 1150], [1150, 1205], [1205, 1260]] : [[480, 540], [540, 600], [600, 660], [690, 750], [750, 810], [810, 870]])
      .map(function (x) { return { ini: x[0], fi: x[1] }; });
    v.sort(function (a, b) { return a.ini - b.ini; });
    var out = []; v.forEach(function (f) { if (!out.length || f.ini >= out[out.length - 1].fi) out.push(f); });
    return out;
  }

  /** Interruptor «Per reptes» del grup (metodologia per reptes: blocs sense mòdul). */
  function botoReptes(ctx, g, editable) {
    var actiu = perReptes(ctx, g);
    if (!actiu && !editable) return null;
    var b = el(editable ? 'button' : 'span', { type: editable ? 'button' : null, class: 'quad-etiqueta reptes' + (actiu ? ' actiu' : ''),
      title: actiu ? 'Grup per reptes: els blocs no van per mòduls, només dia, docents i aules. Les hores són les de tots els mòduls del grup.' + (editable ? '\nClica per tornar a fer-ho per mòduls' : '')
        : 'Metodologia per reptes: els blocs del grup no van per mòduls',
      text: actiu ? '🧩 Per reptes' : '🧩 Per reptes?' });
    if (editable) b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var n = ctx.blocs.filter(function (x) { return String(x.Grup) === String(g); }).length;
      if (!window.confirm(actiu ? 'El grup ' + g + ' tornarà a anar per mòduls. Els blocs «Reptes» que ja hi hagi es mantenen però no compten per a cap mòdul. Vols continuar?'
        : 'El grup ' + g + ' passarà a anar per reptes: hi introduireu blocs amb dia, docents i aules, sense mòdul (les hores són les de tots els mòduls del grup).'
          + (n ? '\n\nEls ' + n + ' blocs per mòduls que ja té es mantenen, però deixen de comptar.' : '') + '\n\nVols continuar?')) return;
      progres(true, 'Desant…');
      A.api('desaReptes', { grup: g, valor: !actiu }).then(function (r) {
        progres(false);
        var t = r.pestanya, cols = t.columnes;
        A.estat.pestanyes.Grups = t.files ? t : { columnes: cols, files: (t.valors || []).map(function (v) { var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
        A.estat.opcions = {};
        A.toast('Desat'); pinta();
      }).catch(function (e) {
        progres(false);
        if (!A.errorSessio(e)) A.toast(/Acció desconeguda/.test(e.message) ? 'Cal actualitzar l\'Apps Script del full (Api.gs i Esquema.gs).' : e.message, 'error');
      });
    });
    return b;
  }

  /** Grups amb períodes: hores setmanals de blocs de cada període, comparades amb les hores setmanals del grup. */
  function xipsPeriodes(ctx, g) {
    var mods = ctx.mpg.filter(function (f) { return String(f.Grup) === String(g) && f.Actiu !== false; });
    if (!mods.some(function (f) { return f['Període']; })) return null;
    var objectiu = 0, perP = {}, anual = 0;
    mods.forEach(function (f) { var m = modulDe(ctx, g, f['Mòdul']); objectiu += num(m && m['Hores setmana']); });
    ctx.blocs.forEach(function (b) {
      if (String(b.Grup) !== String(g)) return;
      var p = periodeModul(ctx, g, b['Mòdul']);
      if (p) perP[p] = (perP[p] || 0) + num(b.Durada); else anual += num(b.Durada);
    });
    var cont = el('span', { class: 'xips-periodes', title: 'Hores setmanals de blocs de cada període (+ les dels mòduls de tot el curs). Han de sumar les hores setmanals del grup: ' + fmt(objectiu) + ' h' });
    Object.keys(perP).sort().forEach(function (p) {
      var h = perP[p] + anual;
      cont.appendChild(el('span', { class: 'estat-hores ' + (h === objectiu ? 'ok' : h < objectiu ? 'falta' : 'no'), text: p + ' ' + fmt(h) + ' h/setm.' }));
    });
    return cont;
  }

  function filaModul(ctx, g, codi, e, editable, depAlie) {
    var m = e.m;
    if (e.reptes) {
      return el('div', { class: 'modul complet dins-reptes' }, [el('div', { class: 'modul-cap' }, [
        el('span', { class: 'modul-codi', text: codi }),
        el('span', { class: 'modul-nom', text: m ? m.Nom : '(sense nom a Mòduls)' }),
        el('span', { class: 'espai' }),
        el('span', { class: 'suau', text: fmt(e.hores) + ' h · inclòs als reptes' })])]);
    }
    var titol = el('div', { class: 'modul-cap' }, [
      el('span', { class: 'modul-codi', text: codi }),
      el('span', { class: 'modul-nom', text: m ? m.Nom : '(sense nom a Mòduls)' }),
      depAlie ? xip(depAlie, null, 'xip-dep-alie') : null,
      depAlie ? el('span', { class: 'suau', text: '🔒 només lectura', title: 'Aquest mòdul l\'imparteix ' + depAlie + ': el pots veure però no modificar' }) : null,
      codi === CODI_REPTES ? null : etiquetaQuad(ctx, g, codi, editable)
    ]);
    // Comptadors a la dreta, en una columna fixa (alineats entre mòduls) i centrats a l'altura dels blocs
    var comptadors = el('div', { class: 'modul-comptadors' }, [
      comptador('Curriculars', 'Introduïdes', e.hores, e.total,
        e.total === e.hores ? (e.senseDocent ? 'falta' : 'ok') : 'no',
        e.senseDocent ? 'Hi ha blocs sense docent' : 'Hores del mòdul segons el currículum / hores dels blocs introduïts'),
      e.desdPrevist || e.desd ? comptador('Desd. curriculars', 'Desd. introduïdes', e.desdPrevist, e.desd,
        e.desd === e.desdPrevist ? 'ok' : e.desd < e.desdPrevist ? 'falta' : 'no',
        'Hores en desdoblament o codocència: previstes / introduïdes')
        : el('div', { class: 'comptador buit', 'aria-hidden': 'true' })   // manté l'alineació entre mòduls
    ]);
    if (codi === CODI_REPTES) return el('div', { class: 'modul reptes ' + (e.ok ? 'complet' : 'incomplet') }, [titol, comptadors,
      reptesAmbFranja(ctx, g) ? graellaReptes(ctx, g, e, editable) : llistaReptes(ctx, g, e, editable)]);
    var blocs = el('div', { class: 'blocs llista-blocs' });
    // Cada mòdul té 4 caselles fixes (Bloc 1 … Bloc 4); el cap omple les que vol. El número es guarda al bloc
    // (columna Número), així no canvia encara que s'esborri un altre bloc o se li posi dia i hora.
    var slots = casellesBlocs(e.blocs, codi, codi === CODI_REPTES ? 8 : CASELLES_BLOCS);
    var quad = quadDe(ctx, g, codi);
    slots.caselles.forEach(function (b, k) {
      var n = k + 1, cont;
      if (!b && depAlie) return;                            // altres departaments: només els blocs que hi ha
      if (b) cont = pastillaBloc(ctx, g, codi, b, editable, n);
      else if (editable && slots.caselles.indexOf(null) < k) {
        // Només es pot omplir la primera casella buida: el Bloc 3 no es pot posar si el 1 i el 2 no estan plens
        cont = el('button', { type: 'button', class: 'bloc-nou bloc-buit', disabled: 'disabled', text: '+ bloc',
          title: 'Omple primer el Bloc ' + (slots.caselles.indexOf(null) + 1) });
      } else if (editable) {
        cont = el('button', { type: 'button', class: 'bloc-nou bloc-buit', text: '+ bloc' });
        cont.addEventListener('click', function () {
          var resta = Math.max(e.hores - e.total, 0);
          var totQuad = quad && !quadParcial(ctx, g, codi);   // amb hores diferents, el bloc quadrimestral ja hi és: la resta són normals
          if (totQuad) resta *= 2;                           // quadrimestral: el doble d'hores durant mig curs
          obreEditor(ctx, g, codi, null, resta || 1, totQuad ? 'Quadrimestral' : null, n);
        });
      } else cont = el('span', { class: 'buit', text: '—' });
      blocs.appendChild(el('div', { class: 'fila-bloc' + (b ? '' : ' buida') }, [el('span', { class: 'bloc-num', text: 'Bloc ' + n }), cont,
        b ? controlSeguit(ctx, g, b, editable) : null]));
    });
    // Blocs d'un altre mòdul que inclouen aquest (desdoblament amb un altre mòdul, o l'altre quadrimestre)
    slots.aliens.forEach(function (b) {
      blocs.appendChild(el('div', { class: 'fila-bloc' }, [el('span', { class: 'bloc-num', text: b.Modalitat === 'Quadrimestral' ? '◐ Lligat' : 'Desd.' }),
        pastillaBloc(ctx, g, codi, b, editable), controlSeguit(ctx, g, b, false)]));
    });
    if (editable) {
      var fus = blocsFusionables(ctx, g, codi);
      if (fus.length) {
        var nf = 0; fus.forEach(function (v) { nf += v.length; });
        var bf = el('button', { type: 'button', class: 'bloc-nou bloc-fusiona', text: '⇢ Fusiona ' + nf + ' blocs seguits',
          title: 'Ajunta en un sol bloc les hores seguides del mateix dia amb els mateixos docents:\n' + textFusio(fus) });
        bf.addEventListener('click', function () { fusiona(fus); });
        blocs.appendChild(el('div', { class: 'fila-bloc botons' }, [bf]));
      }
    }
    if (depAlie && !blocs.childNodes.length) blocs.appendChild(el('span', { class: 'buit', text: 'Encara sense blocs' }));
    return el('div', { class: 'modul ' + (e.ok ? 'complet' : 'incomplet') + (depAlie ? ' modul-altre' : '') }, [titol, comptadors, blocs]);
  }

  var CASELLES_BLOCS = 4;
  /**
   * Reparteix els blocs propis d'un mòdul a les caselles Bloc 1…Bloc N (N = 4, o més si n'hi ha més).
   * Els que tenen Número es queden a la seva casella; els altres (blocs antics) ocupen les lliures per ordre de creació.
   */
  function casellesBlocs(blocs, codi, nCaselles) {
    function ordreId(b) { var m = String(b.ID || '').match(/(\d+)\s*$/); return m ? Number(m[1]) : Infinity; }
    var propis = blocs.filter(function (b) { return String(b['Mòdul']) === String(codi); })
      .map(function (b, i) { return { b: b, i: i }; })
      .sort(function (x, y) { return (ordreId(x.b) - ordreId(y.b)) || x.i - y.i; }).map(function (x) { return x.b; });
    var aliens = blocs.filter(function (b) { return String(b['Mòdul']) !== String(codi); });
    var caselles = [], sense = [];
    propis.forEach(function (b) {
      var n = Math.round(num(b['Número']));
      if (n >= 1 && !caselles[n - 1]) caselles[n - 1] = b; else sense.push(b);
    });
    var k = 0;
    sense.forEach(function (b) { while (caselles[k]) k++; caselles[k] = b; });
    for (var i = 0; i < Math.max(nCaselles || CASELLES_BLOCS, caselles.length); i++) if (!caselles[i]) caselles[i] = null;
    return { caselles: caselles, aliens: aliens };
  }

  /**
   * Al final de la línia del bloc: amb quin bloc va encadenat (ha d'anar just després d'un altre bloc del grup)
   * i quins van just després d'aquest. Si es pot editar, es tria o es treu aquí mateix.
   */
  function controlSeguit(ctx, g, b, editable) {
    var cont = el('span', { class: 'seguit-ctrl' });
    var ant = blocPerId(ctx, b['Va després de']);
    var despres = ctx.blocs.filter(function (x) { return String(x['Va després de'] || '') === String(b.ID); });
    function pinta() {
      cont.innerHTML = '';
      if (ant) {
        var t = el(editable ? 'button' : 'span', { type: editable ? 'button' : null, class: 'bloc-seguit',
          title: 'Ha d\'anar just després de ' + nomBlocCurt(ctx, ant) + ' (el pati no trenca)' + (editable ? '\nClica per canviar-ho' : ''),
          text: '↳ després de ' + nomBlocCurt(ctx, ant) });
        if (editable) t.addEventListener('click', tria);
        cont.appendChild(t);
      } else if (editable) {
        var bt = el('button', { type: 'button', class: 'bloc-seguit buit', title: 'Indica que aquest bloc ha d\'anar just després d\'un altre bloc del grup', text: '↳ va després de…' });
        bt.addEventListener('click', tria);
        cont.appendChild(bt);
      }
      despres.forEach(function (x) {
        cont.appendChild(el('span', { class: 'bloc-seguit', title: nomBlocCurt(ctx, x) + ' ha d\'anar just després d\'aquest bloc', text: '→ ' + nomBlocCurt(ctx, x) }));
      });
    }
    function tria() {
      var sel = el('select', { class: 'seguit-sel' }, [el('option', { value: '', text: '— no va després de cap bloc —' })]);
      ctx.blocs.filter(function (x) { return String(x.Grup) === String(g) && String(x.ID) !== String(b.ID); })
        .map(function (x) { return { x: x, n: numeroDe(ctx, x) || 99 }; })
        .sort(function (p1, p2) { return String(p1.x['Mòdul']).localeCompare(String(p2.x['Mòdul'])) || p1.n - p2.n; })
        .forEach(function (o) {
          var x = o.x, mm = modulDe(ctx, g, x['Mòdul']);
          sel.appendChild(el('option', { value: x.ID, text: nomBlocCurt(ctx, x) + ' · ' + fmt(num(x.Durada)) + ' h · ' + [x['Docent 1'], x['Docent 2']].filter(Boolean).join(' + ') + (mm ? ' · ' + mm.Nom : '') }));
        });
      sel.value = ant ? String(ant.ID) : '';
      cont.innerHTML = '';
      cont.appendChild(sel);
      sel.focus();
      sel.addEventListener('blur', function () { if (!sel.disabled) pinta(); });
      sel.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') pinta(); });
      sel.addEventListener('change', function () {
        var nou = sel.value;
        if (nou === String(b['Va després de'] || '')) { pinta(); return; }
        sel.disabled = true;
        var bloc = { Grup: b.Grup, 'Mòdul': b['Mòdul'], Durada: b.Durada, Modalitat: b.Modalitat || 'Sol',
          'Docent 1': b['Docent 1'] || '', 'Espais 1': b['Espais 1'] || '', 'Docent 2': b['Docent 2'] || '',
          'Espais 2': b['Espais 2'] || '', 'Mòdul 2': b['Mòdul 2'] || '', 'Va després de': nou };
        if (b['Desdoblament quadrimestral']) bloc['Desdoblament quadrimestral'] = b['Desdoblament quadrimestral'];
        progres(true, 'Desant…');
        A.api('desaBloc', { id: b.ID, versio: b['Versió'], bloc: bloc }).then(function (r) {
          progres(false);
          var t = A.estat.pestanyes.Blocs, vella = t.files.filter(function (f) { return String(f.ID) === String(r.bloc.ID); })[0];
          A.substitueixFila('Blocs', vella || null, r.bloc);
          A.toast(nou ? 'Encadenat' : 'Tret l\'encadenament');
          window.Assignacio.pinta();                       // el pinta() general (aquí dins n'hi ha un de local)
          A.refrescaDades();
        }).catch(function (e) {
          progres(false); pinta();
          if (!A.errorSessio(e)) A.toast(e.message, 'error');
        });
      });
    }
    pinta();
    return cont;
  }

  /** Número de casella (Bloc 1, Bloc 2…) d'un bloc dins del seu mòdul. */
  function numeroDe(ctx, b) {
    var c = casellesBlocs(blocsDelModul(ctx, b.Grup, b['Mòdul']), b['Mòdul']).caselles;
    for (var i = 0; i < c.length; i++) if (c[i] && String(c[i].ID) === String(b.ID)) return i + 1;
    return null;
  }
  function nomBlocCurt(ctx, b) { var n = numeroDe(ctx, b); return b['Mòdul'] + (n ? ' · B' + n : ''); }
  function blocPerId(ctx, id) { return id ? ctx.blocs.filter(function (x) { return String(x.ID) === String(id); })[0] || null : null; }

  /** Etiqueta «1r Q ⇄ 0xxx» d'un mòdul quadrimestral i, si es pot editar, botó per marcar-lo o canviar-lo. */
  function etiquetaQuad(ctx, g, codi, editable) {
    var q = quadDe(ctx, g, codi), per = periodeModul(ctx, g, codi);
    if (per) {
      var e = estatModul(ctx, g, codi);
      var tp = el(editable ? 'button' : 'span', { type: editable ? 'button' : null, class: 'quad-etiqueta actiu periode',
        title: 'Mòdul del període ' + per + ': es fa a les mateixes franges que els mòduls dels altres períodes, les setmanes necessàries. '
          + 'Blocs: ' + fmt(e.setmanal) + ' h a la setmana mentre dura.' + (editable ? '\nClica per canviar-ho' : ''),
        text: '⏱ ' + per + ' · ' + fmt(e.setmanal) + ' h/setm.' });
      if (editable) tp.addEventListener('click', function (ev) { ev.stopPropagation(); obreQuad(ctx, g, codi); });
      return tp;
    }
    if (!q && !editable) return null;
    var nomL = q ? ((modulDe(ctx, g, q.lligat) || {}).Nom || '') : '';
    var t = el(editable ? 'button' : 'span', { type: editable ? 'button' : null, class: 'quad-etiqueta' + (q ? ' actiu' : ''),
      title: q ? (quadParcial(ctx, g, codi) ? 'Un bloc quadrimestral amb ' + q.lligat + ' ' + nomL + ': aquest mòdul el fa el ' + q.q + ' quadrimestre i ' + q.lligat + ' l\'altre, a la mateixa franja. Com que tenen hores diferents, la resta de blocs són de tot el curs.'
          : 'Mòdul quadrimestral: el fa el ' + q.q + ' quadrimestre i l\'altre quadrimestre, a la mateixa franja, el fa ' + q.lligat + ' ' + nomL) + (editable ? '\nClica per canviar-ho' : '')
        : 'Marcar com a mòdul quadrimestral (lligat amb un altre mòdul del grup) o d\'un període (mòduls que es fan un darrere l\'altre)',
      text: q ? q.q + ' Q ⇄ ' + q.lligat + (quadParcial(ctx, g, codi) ? ' · un bloc' : '') : '◐ Quadrimestral?' });
    if (editable) t.addEventListener('click', function (ev) { ev.stopPropagation(); obreQuad(ctx, g, codi); });
    return t;
  }
  function obreQuad(ctx, g, codi) {
    tancaEditor();
    var q = quadDe(ctx, g, codi) || { q: '', lligat: '' }, m = modulDe(ctx, g, codi);
    var fons = el('div', { class: 'modal-fons' });
    var form = el('form', { class: 'modal', autocomplete: 'off' });
    form.appendChild(el('h3', {}, [xip(g, (ctx.grups[g] || {}).Cicle), ' ', el('span', { text: codi + ' · ' + (m ? m.Nom : '') })]));
    form.appendChild(el('p', { class: 'ajuda', text: 'Un mòdul quadrimestral fa el doble d\'hores durant mig curs (p. ex. 1 h anual → 2 h a la setmana un quadrimestre). '
      + 'Va lligat amb un altre mòdul del grup que fa l\'altre quadrimestre a la mateixa franja. Als blocs, la franja compta sencera per als docents (la tenen reservada tot el curs) i la meitat per a cada mòdul.' }));
    var perActual = periodeModul(ctx, g, codi);
    // «Per períodes» només als grups que ja en fan servir (CEFA i semblants): als altres no surt
    var ambPeriodes = !!perActual || String((ctx.grups[g] || {}).Cicle) === 'CEFA'
      || ctx.mpg.some(function (f) { return String(f.Grup) === String(g) && f['Període']; });
    var selOrg = el('select', {}, [['anual', 'Tot el curs'], ['quad', 'Quadrimestral (lligat amb un altre mòdul)']]
      .concat(ambPeriodes ? [['periode', 'Per períodes (un mòdul darrere l\'altre, com al CEFA)']] : [])
      .map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    selOrg.value = perActual ? 'periode' : q.q ? 'quad' : 'anual';
    var selP = el('select', {}, ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'].map(function (x) { return el('option', { value: x, text: x }); }));
    selP.value = perActual || 'P1';
    var campP = camp('Període', selP);
    var ajudaP = el('p', { class: 'ajuda', text: 'Per períodes: els mòduls de cada període es fan a les mateixes franges del grup, un període darrere l\'altre, les setmanes necessàries. '
      + 'Als blocs hi poses les hores setmanals mentre dura el mòdul; les hores introduïdes del mòdul es mostren com les del currículum, i a la capçalera del grup es veu el total setmanal de cada període. '
      + 'Als docents se\'ls compta el període on fan més hores.' });
    var selQ = el('select', {}, [['1r', '1r quadrimestre'], ['2n', '2n quadrimestre']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    selQ.value = q.q || '1r';
    var selL = el('select', {}, [el('option', { value: '', text: '— tria el mòdul —' })].concat(ctx.mpg.filter(function (f) {
      return String(f.Grup) === String(g) && String(f['Mòdul']) !== String(codi);
    }).map(function (f) {
      var mm = modulDe(ctx, g, f['Mòdul']), alt = quadDe(ctx, g, f['Mòdul']);
      return el('option', { value: f['Mòdul'], text: f['Mòdul'] + ' · ' + (mm ? mm.Nom : '') + ' · ' + fmt(num(mm && mm['Hores setmana'])) + ' h'
        + (alt && alt.lligat !== String(codi) ? ' (ara lligat amb ' + alt.lligat + ')' : '') });
    })));
    selL.value = q.lligat;
    var campL = camp('Lligat amb (fa l\'altre quadrimestre)', selL);
    var campQ = camp('Quadrimestre', selQ);
    form.appendChild(camp('Organització', selOrg));
    form.appendChild(campQ);
    form.appendChild(campL);
    form.appendChild(campP);
    form.appendChild(ajudaP);
    var avis = el('p', { class: 'ajuda' });
    form.appendChild(avis);
    function refresca() {
      var org = selOrg.value;
      campQ.hidden = campL.hidden = org !== 'quad';
      campP.hidden = ajudaP.hidden = org !== 'periode';
      if (org !== 'quad') { avis.textContent = ''; return; }
      var mm = modulDe(ctx, g, selL.value), h1 = num(m && m['Hores setmana']), h2 = num(mm && mm['Hores setmana']);
      avis.textContent = selQ.value && selL.value ? 'El ' + selL.value + ' passarà a ser del ' + (selQ.value === '1r' ? '2n' : '1r') + ' quadrimestre.'
        + (mm && h1 !== h2 ? ' Tenen hores diferents (' + fmt(h1) + ' h i ' + fmt(h2) + ' h): només serà quadrimestral un bloc de ' + fmt(2 * Math.min(h1, h2)) + ' h ('
          + fmt(Math.min(h1, h2)) + ' h de cada mòdul). Es crearà sol, sense docents, i sortirà als dos mòduls; la resta d\'hores es fan amb blocs normals.' : '') : '';
    }
    selOrg.addEventListener('change', refresca); selQ.addEventListener('change', refresca); selL.addEventListener('change', refresca); refresca();
    var desa = el('button', { type: 'submit', class: 'boto', text: 'Desa' });
    var cancel = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
    form.appendChild(el('div', { class: 'accions' }, [desa, cancel]));
    cancel.addEventListener('click', tancaEditor);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tancaEditor(); });
    form.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') tancaEditor(); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var org = selOrg.value;
      if (org === 'quad' && !selL.value) { A.toast('Tria amb quin mòdul va lligat.', 'error'); return; }
      desa.disabled = true; fons.hidden = true;
      progres(true, 'Desant…');
      A.api('desaQuadrimestral', { grup: g, modul: codi, quadrimestre: org === 'quad' ? selQ.value : '', lligat: org === 'quad' ? selL.value : '',
        periode: org === 'periode' ? selP.value : '' }).then(function (r) {
        progres(false);
        var t = r.pestanya, cols = t.columnes;
        A.estat.pestanyes['Mòduls per grup'] = t.files ? t : { columnes: cols, files: (t.valors || []).map(function (v) { var o = {}; cols.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
        if (r.blocs) {
          var tb = r.blocs, cb = tb.columnes;
          A.estat.pestanyes.Blocs = tb.files ? tb : { columnes: cb, files: (tb.valors || []).map(function (v) { var o = {}; cb.forEach(function (c, i) { o[c] = v[i]; }); return o; }) };
        }
        A.estat.opcions = {};
        if (org === 'periode' && cols.indexOf('Període') < 0) A.toast('No s\'ha desat el període: cal actualitzar l\'Apps Script del full (Api.gs i Esquema.gs).', 'error');
        else A.toast('Desat');
        tancaEditor(); pinta();
      }).catch(function (e) {
        progres(false); fons.hidden = false; desa.disabled = false;
        if (A.errorSessio(e)) return;
        A.toast(/Acció desconeguda|indexOf/.test(e.message) ? 'Cal actualitzar l\'Apps Script del full (Api.gs i Esquema.gs).' : e.message, 'error');
      });
    });
    fons.appendChild(form);
    document.body.appendChild(fons);
    vista.editor = fons;
    selQ.focus();
  }

  /** Parella de caselles: hores de referència (currículum) i hores introduïdes, amb color d'estat. */
  /** Comptador de tres línies: etiqueta en dues línies («Hores / curriculars», «Desd. / introduïdes») i el número gran a sota. */
  function comptador(etRef, etIntro, ref, intro, estat, title) {
    function etiqueta(t) {
      var p = String(t).split(' '), l1 = p.length > 1 ? p[0] : 'Hores', l2 = p.length > 1 ? p.slice(1).join(' ') : t.toLowerCase();
      return el('span', { class: 'comptador-et' }, [l1, el('br'), l2]);
    }
    return el('div', { class: 'comptador', title: title || '' }, [
      el('div', { class: 'comptador-casella ref' }, [etiqueta(etRef), el('span', { class: 'comptador-val', text: fmt(ref) + ' h' })]),
      el('div', { class: 'comptador-casella intro ' + estat }, [etiqueta(etIntro), el('span', { class: 'comptador-val', text: fmt(intro) + ' h' })])
    ]);
  }

  function pastillaBloc(ctx, g, codi, b, editable, numero) {
    var aliena = String(b['Mòdul']) !== String(codi);       // bloc d'un altre mòdul que inclou aquest (desdoblament o quadrimestral)
    var quad = b.Modalitat === 'Quadrimestral';
    var parts = [el('span', { class: 'bloc-durada', text: fmt(num(b.Durada)) + ' h' })];
    if (b.Dia) parts.push(el('span', { class: 'bloc-hora', title: b.Dia + ' de ' + (b.Inici || '') + ' a ' + (b.Final || ''), text: ({ Dilluns: 'Dl', Dimarts: 'Dt', Dimecres: 'Dc', Dijous: 'Dj', Divendres: 'Dv' }[b.Dia] || b.Dia) + ' ' + (b.Inici || '') }));
    if (quad) {
      parts.push(el('span', { class: 'bloc-modalitat quad', text: 'Quad.' }));
      var p1 = { d: b['Docent 1'], m: String(b['Mòdul']), e: b['Espais 1'] }, p2 = { d: b['Docent 2'], m: String(b['Mòdul 2'] || ''), e: b['Espais 2'] };
      var ordre = quadDelBloc(ctx, g, b) === '2n' ? [p2, p1] : [p1, p2];
      ordre.forEach(function (x, i) {
        if (i) parts.push(el('span', { class: 'bloc-sep', text: '→' }));
        parts.push(el('span', { class: 'bloc-quad' + (x.m === String(codi) ? ' propi' : ''), text: (i ? '2n' : '1r') + ' ' + x.m }));
        parts.push(docentXip(ctx, x.d, g, x.m));
        if (x.e) parts.push(el('span', { class: 'bloc-espai', text: x.e }));
      });
    } else {
      if (b.Modalitat !== 'Sol') parts.push(el('span', { class: 'bloc-modalitat' + (b['Desdoblament quadrimestral'] ? ' quad' : ''),
        title: b['Desdoblament quadrimestral'] ? 'El 2n docent només hi és el ' + b['Desdoblament quadrimestral'] + ' quadrimestre (té la franja reservada tot el curs); compta ' + fmt(num(b.Durada) / 2) + ' h de desdoblament' : null,
        text: (b.Modalitat === 'Desdoblament' ? 'Desd.' : 'Codoc.') + (b['Desdoblament quadrimestral'] ? ' ' + b['Desdoblament quadrimestral'] + ' Q' : '') }));
      parts.push(docentXip(ctx, b['Docent 1'], g, b['Mòdul']));
      if (b['Espais 1']) parts.push(el('span', { class: 'bloc-espai', text: b['Espais 1'] }));
      if (b.Modalitat !== 'Sol') {
        parts.push(el('span', { class: 'bloc-sep', text: '+' }));
        var m2 = b.Modalitat === 'Desdoblament' ? (b['Mòdul 2'] || b['Mòdul']) : b['Mòdul'];
        parts.push(docentXip(ctx, b['Docent 2'], g, m2));
        if (b.Modalitat === 'Desdoblament' && m2 !== b['Mòdul']) parts.push(el('span', { class: 'bloc-modul2', text: m2 }));
        if (b['Espais 2']) parts.push(el('span', { class: 'bloc-espai', text: b['Espais 2'] }));
      }
    }
    // Un bloc quadrimestral es pot modificar des de qualsevol dels dos mòduls (el servidor comprova el permís)
    var pot = editable && (!aliena || quad);
    var p = el(pot ? 'button' : 'span', { class: 'bloc' + (aliena ? ' alie' : ''), type: pot ? 'button' : null,
      title: quad ? 'Franja quadrimestral: cada mòdul la fa mig curs (compta ' + fmt(num(b.Durada) / 2) + ' h per mòdul; els docents la tenen reservada tot el curs)' + (pot ? '\nClica per modificar' : '')
        : aliena ? 'Bloc de desdoblament del mòdul ' + b['Mòdul'] + ' (es modifica des d\'aquell mòdul)' : (pot ? 'Clica per modificar' : '') }, parts);
    if (pot) p.addEventListener('click', function () { obreEditor(ctx, g, String(b['Mòdul']), b, null, null, aliena ? null : numero); });
    return p;
  }

  /** Quadrimestre que fa el mòdul 1 d'un bloc quadrimestral: el del bloc o, si no en té, el del mòdul marcat. */
  function quadDelBloc(ctx, g, b) {
    if (b.Quadrimestre) return String(b.Quadrimestre);
    var q = quadDe(ctx, g, String(b['Mòdul']));
    return q ? q.q : '1r';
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
      th('Docent'), th('LectL.', 'Hores lectives de la jornada'), th('DedL.', 'Hores de dedicació lectiva (càrrecs i tutoria de grup)'),
      th('AsigL.', 'Hores de classe adjudicades (tots els departaments)'), th('PendL.', 'Hores lectives pendents d\'adjudicar = LectL. − DedL. − AsigL.'),
      th('Ded.', 'Hores de dedicació no lectiva (càrrecs + reunions)'), th('Guàrd.', 'Guàrdies = horari fix (24 h amb jornada completa) − AsigL. − DedL. − Ded.')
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
      + (d.reunioId ? '\nReunió de departament: ' + d.reunioId + ' (' + fmt(d.reunioDep) + ' h)' : '')
      + (d.reunioCarrecs ? '\nAltres reunions (Càrrecs): ' + fmt(d.reunioCarrecs) + ' h' : '');
    return el('tr', { class: d.pendL < 0 || d.guardies < 0 ? 'excedit' : '' }, [
      el('td', { class: 'nom', title: titol }, [el('strong', { text: d.acr }), ' ', el('span', { class: 'suau', text: d.vacant ? 'Vacant' : d.nom.split(' ')[0] })]),
      c(d.lect), c(d.cLect), c(d.classes), c(d.pendL, true), c(d.dedNL), c(d.guardies, true)
    ]);
  }

  /* ================= Editor de blocs ================= */
  function obreEditor(ctx, g, codi, b, duradaInicial, modalitatInicial, numero) {
    tancaEditor();
    vista.alDesar = null;
    var nou = !b || !b.ID;                                   // un bloc sense ID és una plantilla (p. ex. amb el dia i la franja ja triats)
    b = b || { Grup: g, 'Mòdul': codi, Durada: duradaInicial, Modalitat: modalitatInicial || 'Sol' };
    var m = modulDe(ctx, g, codi), quad = quadDe(ctx, g, codi);
    var modulsGrup = ctx.mpg.filter(function (f) { return f.Grup === g; }).map(function (f) { return f['Mòdul']; });
    var estatEd = { modalitat: b.Modalitat || 'Sol', espais1: llista(b['Espais 1']), espais2: llista(b['Espais 2']) };

    var fons = el('div', { class: 'modal-fons' });
    var form = el('form', { class: 'modal', autocomplete: 'off' });
    form.appendChild(el('h3', {}, [xip(g, (ctx.grups[g] || {}).Cicle), ' ', el('span', { text: (numero ? 'Bloc ' + numero + ' · ' : '') + codi + ' · ' + (m ? m.Nom : '') })]));
    var esp = especialitatsModul(m);
    if (b.Dia) form.appendChild(el('p', { class: 'ajuda', text: '🕘 Horari: ' + b.Dia + ' de ' + (b.Inici || '?') + ' a ' + (b.Final || '?') }));
    form.appendChild(el('p', { class: 'ajuda', text: 'Especialitats idònies: ' + (esp.length ? esp.join(', ') : 'cap definida') + ' · ' + fmt(num(m && m['Hores setmana'])) + ' h setmanals' }));

    if (quad) form.appendChild(el('p', { class: 'ajuda', text: '◐ Mòdul quadrimestral (' + quad.q + ' quadrimestre), lligat amb ' + quad.lligat + ' ' + ((modulDe(ctx, g, quad.lligat) || {}).Nom || '') + '.' }));
    var actual = num(b.Durada) || 1, maxim = Math.max(Math.ceil(num(m && m['Hores setmana'])) * 2, Math.ceil(actual), 1);
    var durada = el('select');
    for (var h = 1; h <= maxim; h++) durada.appendChild(el('option', { value: String(h), text: h + (h === 1 ? ' hora' : ' hores') }));
    if (actual !== Math.round(actual)) durada.appendChild(el('option', { value: String(actual), text: fmt(actual) + ' hores' }));
    durada.value = String(actual);
    form.appendChild(camp('Durada (h)', durada, 'camp-curt'));
    // Reptes: el dia i la franja d'inici es posen aquí mateix (el final surt de la graella i de la durada)
    var esReptes = String(codi) === CODI_REPTES, ambFranja = esReptes && reptesAmbFranja(ctx, g), selDia = null, selIni = null, infoFi = null, franges = esReptes ? frangesGrup(ctx, g) : [];
    function posicioReptes() {
      if (!selDia || !selDia.value) return { Dia: '', Inici: '', Final: '' };
      if (!ambFranja) return { Dia: selDia.value, Inici: '', Final: '' };   // només el dia: la franja es posa a l'editor d'horaris
      var k = franges.map(function (f) { return f.ini; }).indexOf(minutsDe(selIni.value)), n = Math.max(1, Math.ceil(num(durada.value) - 1e-9));
      if (k < 0 || k + n > franges.length) return null;
      return { Dia: selDia.value, Inici: hhmm(franges[k].ini), Final: hhmm(franges[k + n - 1].fi) };
    }
    function pintaFi() {
      if (!infoFi) return;
      var p = posicioReptes();
      if (!ambFranja) { infoFi.textContent = selDia.value ? 'L\'hora es posa després, a l\'editor d\'horaris.' : 'Sense dia: el bloc queda a la safata de l\'editor d\'horaris.'; return; }
      infoFi.textContent = !selDia.value ? 'Sense dia: el bloc queda a la safata de l\'editor d\'horaris.' : p ? 'De ' + p.Inici + ' a ' + p.Final + ' (els patis no compten).' : '⚠ El bloc no hi cap: passaria de l\'última franja.';
    }
    if (esReptes) {
      selDia = el('select', {}, [['', '— sense dia —'], ['Dilluns', 'Dilluns'], ['Dimarts', 'Dimarts'], ['Dimecres', 'Dimecres'], ['Dijous', 'Dijous'], ['Divendres', 'Divendres']]
        .map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
      selDia.value = b.Dia || '';
      selIni = el('select', {}, franges.map(function (f) { return el('option', { value: hhmm(f.ini), text: hhmm(f.ini) + ' – ' + hhmm(f.fi) }); }));
      if (b.Inici && minutsDe(b.Inici) != null) selIni.value = hhmm(minutsDe(b.Inici));
      infoFi = el('p', { class: 'ajuda' });
      form.appendChild(el('div', { class: 'meitats' }, [camp('Dia', selDia), ambFranja ? camp('Comença a la franja', selIni) : null]));
      form.appendChild(infoFi);
      [selDia, selIni, durada].forEach(function (x) { x.addEventListener('change', function () { selIni.disabled = !selDia.value; pintaFi(); }); });
      selIni.disabled = !selDia.value;
      pintaFi();
    }

    var potDesd = num(m && m['Hores desdoblament assignades']) > 0 || String(codi) === CODI_REPTES;   // reptes: es pot fer codocència
    var mods = el('div', { class: 'segmentat' });
    ['Sol', 'Desdoblament', 'Codocència'].concat(quad || estatEd.modalitat === 'Quadrimestral' ? ['Quadrimestral'] : []).forEach(function (mo) {
      var bt = el('button', { type: 'button', class: mo === estatEd.modalitat ? 'actiu' : '', text: mo });
      if (mo === 'Quadrimestral') { if (!quad && estatEd.modalitat !== 'Quadrimestral') bt.disabled = true; bt.title = 'Es marca des de l\'etiqueta «◐ Quadrimestral?» del mòdul'; }
      else if (mo !== 'Sol' && !potDesd) { bt.disabled = true; bt.title = 'Aquest mòdul no té hores de desdoblament o codocència assignades'; }
      bt.addEventListener('click', function () { estatEd.modalitat = mo; actualitza(); });
      mods.appendChild(bt);
    });
    var campMods = camp('Modalitat', mods);
    form.appendChild(campMods);
    // Reptes: només un docent o dos alhora (codocència), sense desdoblament
    if (String(codi) === CODI_REPTES) Array.prototype.forEach.call(mods.childNodes, function (bt) { if (bt.textContent === 'Desdoblament' || bt.textContent === 'Quadrimestral') bt.hidden = true; });
    var selDQ = el('select', {}, [['', 'Tot el curs'], ['1r', 'Només el 1r quadrimestre'], ['2n', 'Només el 2n quadrimestre']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    selDQ.value = String(b['Desdoblament quadrimestral'] || '');
    var campDQ = camp('El 2n docent hi és', selDQ);
    form.appendChild(campDQ);
    // Quadrimestral (només aquest bloc): amb quin mòdul del grup s'alterna i quin quadrimestre fa aquest mòdul
    var selQMod = el('select', {}, [el('option', { value: '', text: '— tria el mòdul —' })].concat(modulsGrup.filter(function (mc) { return String(mc) !== String(codi); }).map(function (mc) {
      var mm = modulDe(ctx, g, mc);
      return el('option', { value: mc, text: mc + ' · ' + (mm ? mm.Nom : '') + ' · ' + (ctx.depDe[g + '|' + mc] || '') });
    })));
    selQMod.value = b.Modalitat === 'Quadrimestral' && b['Mòdul 2'] ? String(b['Mòdul 2']) : quad ? quad.lligat : '';
    var selQQ = el('select', {}, [['1r', '1r quadrimestre'], ['2n', '2n quadrimestre']].map(function (x) { return el('option', { value: x[0], text: x[1] }); }));
    selQQ.value = b.Modalitat === 'Quadrimestral' ? quadDelBloc(ctx, g, b) : quad ? quad.q : '1r';
    var campQ = el('div', { class: 'meitats' }, [camp(codi + ' es fa el', selQQ), camp('L\'altre quadrimestre, a la mateixa franja', selQMod)]);
    form.appendChild(campQ);
    selQMod.addEventListener('change', function () { actualitza(); });
    selQQ.addEventListener('change', function () { actualitza(); });

    var d1 = campDocent(ctx, g, function () { return codi; }, b['Docent 1']);
    var e1 = campEspais(estatEd, 'espais1', g);
    var llegenda1 = el('legend', { text: 'Docent 1' });
    var grup1 = el('fieldset', { class: 'meitat' }, [llegenda1, d1.node, e1]);

    var selMod2 = el('select');
    modulsGrup.forEach(function (mc) {
      var mm = modulDe(ctx, g, mc);
      selMod2.appendChild(el('option', { value: mc, text: mc + ' · ' + (mm ? mm.Nom : '') }));
    });
    selMod2.value = b['Mòdul 2'] || codi;
    var d2 = campDocent(ctx, g, function () { return estatEd.modalitat === 'Desdoblament' ? selMod2.value : estatEd.modalitat === 'Quadrimestral' ? selQMod.value : codi; }, b['Docent 2']);
    selMod2.addEventListener('change', function () { d2.refresca(); });
    var campMod2 = camp('Mòdul de la segona meitat', selMod2);
    var e2 = campEspais(estatEd, 'espais2', g);
    var llegenda2 = el('legend', { text: 'Docent 2' });
    var grup2 = el('fieldset', { class: 'meitat' }, [llegenda2, campMod2, d2.node, e2]);
    form.appendChild(el('div', { class: 'meitats' }, [grup1, grup2]));

    var explicacio = el('p', { class: 'ajuda' });
    form.appendChild(explicacio);

    // ESO/BAT: paquet d'optatives (els blocs amb el mateix nom van sempre alhora; el motor els mou junts)
    var esESOBatG = /^\d(ESO|BAT)/i.test(String(g));
    var inpPaquet = el('input', { type: 'text', maxlength: '40', value: String(b.Paquet || ''), placeholder: 'p. ex. 4ESO Dj 11:05', list: 'llista-paquets' });
    if (esESOBatG) {
      var noms = {};
      (ctx.blocs || []).forEach(function (x) { if (x.Paquet && String(x.Grup).slice(0, 4) === String(g).slice(0, 4)) noms[x.Paquet] = true; });
      form.appendChild(el('datalist', { id: 'llista-paquets' }, Object.keys(noms).sort().map(function (n) { return el('option', { value: n }); })));
      form.appendChild(camp('Paquet d\'optatives (els blocs del mateix paquet van alhora; buit = cap)', inpPaquet));
    }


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
      var esQ = estatEd.modalitat === 'Quadrimestral';
      var qq = selQQ.value, lq = selQMod.value || '?';
      campQ.hidden = true;                                   // el mòdul lligat i el quadrimestre es trien des de l'etiqueta del mòdul
      campDQ.hidden = estatEd.modalitat !== 'Desdoblament' && estatEd.modalitat !== 'Codocència';
      campMod2.hidden = estatEd.modalitat !== 'Desdoblament' || String(codi) === CODI_REPTES;
      e2.hidden = estatEd.modalitat !== 'Desdoblament' && !esQ;
      llegenda1.textContent = esQ ? qq + ' quadrimestre · ' + codi : 'Docent 1';
      llegenda2.textContent = esQ ? (qq === '1r' ? '2n' : '1r') + ' quadrimestre · ' + lq : 'Docent 2';
      explicacio.textContent = esQ ? 'Només aquest bloc és quadrimestral: la mateixa franja tot el curs, el ' + qq + ' quadrimestre ' + codi + ' i l\'altre ' + lq + '. Compta la meitat de les hores per a cada mòdul (p. ex. 2 h → 1 h a cadascun); els docents la tenen reservada tot el curs (pot ser el mateix docent). La resta de blocs dels dos mòduls poden ser de tot el curs.'
        : estatEd.modalitat === 'Sol' ? 'Un docent amb tot el grup.' + (potDesd ? '' : ' (Aquest mòdul no té hores de desdoblament ni codocència.)')
        : estatEd.modalitat === 'Desdoblament' ? 'El grup es parteix en dues meitats, cadascuna amb un docent (el mateix mòdul o un altre). Les hores compten senceres per a cada docent.'
          + ' Si el 2n docent només hi és un quadrimestre, compta la meitat de les hores de desdoblament però té la franja reservada tot el curs (no s\'hi pot posar cap altra classe).'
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
        'Docent 2': v2.valor, 'Espais 2': estatEd.modalitat === 'Desdoblament' || estatEd.modalitat === 'Quadrimestral' ? estatEd.espais2.join('; ') : '',
        'Mòdul 2': estatEd.modalitat === 'Desdoblament' ? (String(codi) === CODI_REPTES ? codi : selMod2.value) : estatEd.modalitat === 'Quadrimestral' ? selQMod.value : ''
      };
      if (estatEd.modalitat === 'Quadrimestral') {
        if (!selQMod.value) { A.toast('Marca primer el mòdul com a quadrimestral (etiqueta ◐ del mòdul).', 'error'); return; }
        bloc.Quadrimestre = selQQ.value;
      } else if (b.Quadrimestre) bloc.Quadrimestre = '';
      if (numero) bloc['Número'] = numero;
      if (esReptes) {
        var pos = posicioReptes();
        if (!pos) { A.toast('El bloc no hi cap: tria una franja d\'inici més aviat o menys durada.', 'error'); return; }
        bloc.Dia = pos.Dia; bloc.Inici = pos.Inici; bloc.Final = pos.Final;
      }
      if (esESOBatG && (inpPaquet.value.trim() || b.Paquet)) bloc.Paquet = inpPaquet.value.trim();
      if (estatEd.modalitat === 'Desdoblament' || estatEd.modalitat === 'Codocència') bloc['Desdoblament quadrimestral'] = selDQ.value;
      else if (b['Desdoblament quadrimestral']) bloc['Desdoblament quadrimestral'] = '';                 // la casella (Bloc 1, Bloc 2…) queda guardada al bloc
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
        if (vista.alDesar) { var fet = vista.alDesar; vista.alDesar = null; fet(r); }   // obert des d'una altra pantalla (p. ex. l'editor d'horaris)
        else pinta();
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
    // Departament de la llista: el que imparteix el mòdul que fa aquest docent (p. ex. al 2n docent d'un bloc
    // quadrimestral o d'un desdoblament amb un mòdul d'un altre departament); si no se sap, el de la vista.
    function depActual() { return (ctx.depDe && ctx.depDe[g + '|' + codiFn()]) || vista.dep; }
    function delDep(d) { return (d.deps || [d.dep]).indexOf(depActual()) >= 0; }
    var totsCheck = el('input', { type: 'checkbox' });
    var textTots = document.createTextNode('');
    var interruptorTots = el('label', { class: 'tot-professorat' }, [totsCheck, textTots]);
    function etiqueta(d) { return d.acr + ' · ' + d.nom + ' — ' + fmt(d.lectDisp) + ' h lliures' + (delDep(d) ? '' : ' · ' + d.dep); }
    function omple() {
      dl.innerHTML = '';
      var codi = codiFn();
      textTots.textContent = ' Mostra tot el professorat (no només ' + depActual() + ')';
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
  function campEspais(estatEd, clau, grup) {
    var A2 = window.App, espais = files('Espais').filter(function (e) { return e['Assignable a classes'] !== false; });
    var id = 'dl-espais-' + Math.random().toString(36).slice(2);
    var dl = el('datalist', { id: id });
    // Aules de teoria: la de referència del grup (Tauler › Espais) és la PREFERENT; la resta, «NO procedeix». Tallers i laboratoris, igual.
    var ref = (window.EspaisOcupacio && window.EspaisOcupacio.aulesReferencia ? window.EspaisOcupacio.aulesReferencia() : {})[String(grup || '')] || '';
    var esTeo = function (e) { return String(e.Tipus || '') === 'Aula de teoria'; };          // els tallers i laboratoris (encara que també facin de teoria), sense marca
    var marca = function (e) { return !ref ? '' : String(e.ID) === ref ? ' (PREFERENT)' : esTeo(e) ? ' (NO procedeix)' : ''; };
    espais.slice().sort(function (a, b) { return (String(b.ID) === ref) - (String(a.ID) === ref); })
      .forEach(function (e) { dl.appendChild(el('option', { value: e.ID + ' · ' + e.Nom + (e.Tipus ? ' (' + e.Tipus + ')' : '') + marca(e) })); });
    var xips = el('span', { class: 'xips-espais' });
    var inp = el('input', { type: 'text', list: id, placeholder: '+ espai' });
    function pintaXips() {
      xips.innerHTML = '';
      estatEd[clau].forEach(function (eid) {
        var e = espais.filter(function (x) { return x.ID === eid; })[0];
        var m = e ? marca(e) : '';
        var x = el('span', { class: 'xip-espai' + (m === ' (NO procedeix)' ? ' no-procedeix' : m ? ' preferent' : ''), title: (e ? e.Nom : 'No existeix') + (m === ' (NO procedeix)' ? ' · no és l\'aula de teoria de referència del grup (' + ref + ')' : m ? ' · aula de teoria de referència del grup' : '') }, [eid + (m ? m : ''), ' ']);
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

  /* ================= Resum del departament (Fase 4) ================= */
  function docentsDelResum(ctx, dep) {
    var tots = Object.keys(ctx.docents).map(function (a) { return ctx.docents[a]; });
    var propis = tots.filter(function (d) { return (d.deps || [d.dep]).indexOf(dep) >= 0; });
    var altres = tots.filter(function (d) { return (d.deps || [d.dep]).indexOf(dep) < 0 && d.perDep[dep]; });
    var ord = function (a, b) { return a.acr.localeCompare(b.acr, 'ca'); };
    return { propis: propis.sort(ord), altres: altres.sort(ord) };
  }
  function jornadaText(d) {
    var j = d.jornada === 1 ? 'Completa' : d.jornada === 0.5 ? 'Mitja' : d.jornada === 0.75 ? '0,75' : fmt(d.jornada);
    return j + (d.reduccio55 ? ' · reducció 55+' : d.major55 ? ' · 55+' : '');
  }
  function carrecsText(d) {
    return d.carrecs.map(function (c) { return c['Acrònim per al cap'] || c['Càrrec']; })
      .filter(function (x, i, l) { return x && l.indexOf(x) === i; }).join(', ');
  }
  /** Files del resum: [acr, nom, jornada, càrrecs, L base, L càrrecs, L aquí, L altres, L disp, D base, D càrrecs, D reunió, D disp, guàrdies, C base, C càrrecs, C disp] */
  function filaResum(d, dep) {
    var aqui = d.perDep[dep] || 0;
    return [d.acr, d.vacant ? 'Vacant' : d.nom, jornadaText(d), carrecsText(d),
      d.lect, d.cLect, aqui, d.classes - aqui, d.pendL,
      d.ded, d.cDed, d.reunio, d.dedDisp, d.guardies,
      d.centre, d.cCentre, d.centreDisp];
  }
  var CAP_RESUM = ['Acrònim', 'Nom', 'Jornada', 'Places de càrrec',
    'Lectives base', 'Lectives càrrecs i tutoria', 'Lectives aquí', 'Lectives altres dep.', 'Lectives disponibles',
    'Dedicació base', 'Dedicació càrrecs', 'Reunions (dep. i ED + altres)', 'Dedicació disponible', 'Guàrdies',
    'Puntuals al centre base', 'Puntuals al centre càrrecs', 'Puntuals al centre disponible'];

  function pintaResum(ctx, dep) {
    var r = docentsDelResum(ctx, dep);
    var t = el('table', { class: 'taula-resum' });
    t.appendChild(el('thead', {}, [
      el('tr', {}, [el('th', { colspan: '4', text: '' }), el('th', { colspan: '5', class: 'grup-col amb-ajuda', text: 'Hores lectives (' + franja(ctx, 'jornada_1', 0) + ')', title: titolFranja(ctx, 0) }),
        el('th', { colspan: '5', class: 'grup-col amb-ajuda', text: 'Hores de dedicació (' + franja(ctx, 'jornada_1', 1) + ')', title: titolFranja(ctx, 1) }),
        el('th', { colspan: '3', class: 'grup-col amb-ajuda', text: 'Hores puntuals al centre (' + franja(ctx, 'jornada_1', 2) + ')', title: titolFranja(ctx, 2) })]),
      el('tr', {}, ['Docent', '', 'Jornada', 'Places de càrrec', 'Base', 'Càrrecs', 'Aquí', 'Altres', 'Disponibles', 'Base', 'Càrrecs', 'Reunions', 'Disponibles', 'Guàrdies', 'Base', 'Càrrecs', 'Disponibles']
        .map(function (x, i) { return el('th', { class: i >= 4 ? 'n' + ([4, 9, 14].indexOf(i) >= 0 ? ' sep' : '') : '', text: x }); }))
    ]));
    var cos = el('tbody');
    function afegeix(llista) {
      // Agrupa per correu: una persona amb dues dotacions mostra també el total
      var perCorreu = {};
      llista.forEach(function (d) { if (d.correu) (perCorreu[d.correu] = perCorreu[d.correu] || []).push(d); });
      var fets = {};
      llista.forEach(function (d) {
        if (fets[d.acr]) return;
        var grup = d.correu && perCorreu[d.correu].length > 1 ? perCorreu[d.correu] : [d];
        grup.forEach(function (x) { fets[x.acr] = true; cos.appendChild(trResum(filaResum(x, dep), x.dotacions && x.dotacions.length > 1 ? ' (' + x.dotacions.length + ' dotacions)' : '')); });
        if (grup.length > 1) {
          var tot = grup.map(function (x) { return filaResum(x, dep); }).reduce(function (a, b) { return a.map(function (v, i) { return i < 4 ? v : v + b[i]; }); });
          tot[0] = 'Total'; tot[1] = grup.map(function (x) { return x.acr; }).join(' + '); tot[2] = ''; tot[3] = '';
          cos.appendChild(trResum(tot, '', 'fila-total'));
        }
      });
    }
    afegeix(r.propis);
    if (r.altres.length) {
      cos.appendChild(el('tr', { class: 'separador' }, [el('td', { colspan: '17', text: 'D\'altres departaments que fan hores aquí' })]));
      afegeix(r.altres);
    }
    t.appendChild(cos);
    return el('div', { class: 'resum-dep' }, [
      el('p', { class: 'nota-franges', text: 'Les franges horàries dels títols (0h-18h, 19h-24h, 25h-30h) són per a una jornada completa. Passa el ratolí per sobre de cada títol per veure les de mitja jornada, 3/4 de jornada i reducció 55+.' }),
      el('p', { class: 'ajuda', text: 'Disponibles = base − càrrecs − classes (lectives) i base − càrrecs − reunió (dedicació). Guàrdies = horari fix − classes − càrrecs − reunió. En vermell, les xifres negatives.' }),
      el('div', { class: 'resum-desplacable' }, [t]),
      pintaDotacions(ctx, dep, r)
    ]);
  }

  /* ----- Dotacions necessàries per impartir la docència del departament ----- */
  function calculaDotacions(ctx, dep, r) {
    r = r || docentsDelResum(ctx, dep);
    var ref = num(ctx.cfg['jornada_1_lectives']) || 18;
    // Hores de docència que necessita el departament: hores setmanals de cada mòdul + hores de
    // desdoblament/codocència (en aquestes hores hi ha dos docents alhora, i compten per a tots dos).
    var hMod = 0, hDesd = 0, nMod = 0;
    ctx.mpg.filter(function (f) { return f.Departament === dep; }).forEach(function (f) {
      var m = modulDe(ctx, f.Grup, f['Mòdul']);
      nMod++;
      hMod += m ? num(m['Hores setmana']) : 0;
      hDesd += m ? num(m['Hores desdoblament assignades']) : 0;
    });
    var necessaries = hMod + hDesd;
    // Professorat propi: docència disponible = lectives base − reducció per càrrecs (i tutoria)
    var files = r.propis.filter(function (d) { return d.jornada > 0; }).map(function (d) {
      var aqui = d.perDep[dep] || 0, fora = d.classes - aqui, disp = d.lect - d.cLect;
      return { d: d, base: d.lect, reduccio: d.cLect, disp: disp, fora: fora, perDep: disp - fora, aqui: aqui };
    });
    var sum = function (k) { return files.reduce(function (a, f) { return a + f[k]; }, 0); };
    var altres = r.altres.reduce(function (a, d) { return a + (d.perDep[dep] || 0); }, 0);
    var dotActuals = files.reduce(function (a, f) { return a + (f.d.jornada || 0); }, 0);
    var aCobrir = necessaries - altres, disponibles = sum('perDep');
    return {
      ref: ref, nMod: nMod, hMod: hMod, hDesd: hDesd, necessaries: necessaries, files: files,
      base: sum('base'), reduccio: sum('reduccio'), disp: sum('disp'), fora: sum('fora'), perDep: disponibles,
      altres: altres, aCobrir: aCobrir, balanc: disponibles - aCobrir,
      dotNecessaries: necessaries / ref, dotActuals: dotActuals, dotDiferencia: (aCobrir - disponibles) / ref
    };
  }
  function fmtDot(n) { return (Math.round(n * 100) / 100).toFixed(2).replace('.', ','); }

  function pintaDotacions(ctx, dep, r) {
    var c = calculaDotacions(ctx, dep, r);
    var falten = c.dotDiferencia > 0.005, sobren = c.dotDiferencia < -0.005;
    function td(v, neg, extra) { return el('td', { class: 'n' + (neg && v < 0 ? ' negatiu' : '') + (v === 0 ? ' zero' : '') + (extra || ''), text: fmt(v) }); }

    var t = el('table', { class: 'taula-resum taula-dotacions' });
    t.appendChild(el('thead', {}, [el('tr', {}, [
      ['Docent', ''], ['', ''], ['Jornada', ''],
      ['Lectives base', 'Hores lectives de la jornada (18, 16 amb reducció 55+, 14 o 9)'],
      ['Reducció càrrecs', 'Hores lectives de càrrecs i tutoria (pestanya Càrrecs)'],
      ['Docència disponible', 'Lectives base − reducció per càrrecs'],
      ['Fa a altres dep.', 'Hores de classe ja assignades en altres departaments'],
      ['Disponible per al dep.', 'Docència disponible − hores que fa en altres departaments'],
      ['Ja assignades aquí', 'Hores de classe ja assignades en aquest departament']
    ].map(function (x, i) { return el('th', { class: i >= 3 ? 'n' + (i === 3 ? ' sep' : '') : '', text: x[0], title: x[1] || null }); }))]));
    var cos = el('tbody');
    c.files.forEach(function (f) {
      var d = f.d;
      cos.appendChild(el('tr', {}, [
        el('td', { class: 'nom' }, [el('strong', { text: d.acr })]),
        el('td', { class: 'suau', text: d.vacant ? 'Vacant' : d.nom }),
        el('td', { class: 'suau', text: jornadaText(d), title: carrecsText(d) ? 'Càrrecs: ' + carrecsText(d) : null }),
        td(f.base, false, ' sep'), td(f.reduccio), td(f.disp, true), td(f.fora), td(f.perDep, true), td(f.aqui)
      ]));
    });
    cos.appendChild(el('tr', { class: 'fila-total' }, [
      el('td', { class: 'nom' }, [el('strong', { text: 'Total' })]),
      el('td', { class: 'suau', text: c.files.length + ' dotacions' }),
      el('td', { class: 'suau', text: fmtDot(c.dotActuals) + ' jornades' }),
      td(c.base, false, ' sep'), td(c.reduccio), td(c.disp, true), td(c.fora), td(c.perDep, true),
      td(c.files.reduce(function (a, f) { return a + f.aqui; }, 0))
    ]));
    t.appendChild(cos);

    var indic = el('div', { class: 'indicadors' }, [
      indicador(fmt(c.necessaries) + ' h', 'docència necessària (' + fmt(c.hMod) + ' h mòduls + ' + fmt(c.hDesd) + ' h desdoblament)', 'ok'),
      indicador(fmt(c.perDep) + ' h', 'docència disponible del professorat propi', 'ok'),
      indicador(fmt(c.altres) + ' h', 'cobertes per docents d\'altres departaments', c.altres ? 'avis' : 'ok'),
      indicador((c.balanc >= 0 ? '+' : '') + fmt(c.balanc) + ' h', c.balanc >= 0 ? 'hores sobrants' : 'hores que falten', c.balanc < 0 ? 'no' : c.balanc > 0 ? 'avis' : 'ok'),
      indicador(fmtDot(c.dotNecessaries), 'dotacions necessàries (a ' + fmt(c.ref) + ' h)', 'ok'),
      indicador(fmtDot(c.dotActuals), 'dotacions actuals (jornades)', 'ok'),
      indicador((falten ? '+' : sobren ? '−' : '') + fmtDot(Math.abs(c.dotDiferencia)),
        falten ? 'dotacions que falten' : sobren ? 'dotacions que sobren' : 'dotacions quadrades', falten ? 'no' : sobren ? 'avis' : 'ok')
    ]);

    return el('div', { class: 'dotacions-dep' }, [
      el('h2', { text: 'Dotacions necessàries per impartir la docència' }),
      el('p', { class: 'ajuda', text: 'Docència necessària = hores setmanals dels ' + c.nMod + ' mòduls del departament + hores de desdoblament/codocència (amb dos docents alhora). '
        + 'Docència disponible de cada docent = lectives base − reducció per càrrecs − hores que fa en altres departaments. '
        + 'Dotacions = hores ÷ ' + fmt(c.ref) + ' h lectives d\'una jornada completa. Les dedicacions no lectives (reunions, guàrdies) no resten docència.' }),
      indic,
      el('div', { class: 'resum-desplacable' }, [t]),
      pintaHoresCicles(ctx, dep)
    ]);
  }

  /* ----- Hores de classe per cicle (tots els mòduls del cicle, amb FOL i anglès) ----- */
  // FOL i anglès es reconeixen pel codi del mòdul o, si no, pel nom
  var FOL_CODIS = ['1709', '1710'], ANG_CODIS = ['0156', '0179'];
  var RE_FOL = /itinerari.*ocupabilitat|formaci[oó] i orientaci[oó] laboral/i;
  var RE_ANG = /angl[eè]s/i;
  var HORES_TUTORIA = 1;
  function esFol(codi, nom) { return FOL_CODIS.indexOf(String(codi)) >= 0 || RE_FOL.test(nom); }
  function esAngles(codi, nom) { return ANG_CODIS.indexOf(String(codi)) >= 0 || RE_ANG.test(nom); }
  function calculaHoresCicles(ctx, dep) {
    var cicles = {}, ordre = [], delDep = {};
    function cicleDe(grup) { var g = ctx.grups[grup] || {}; return String(g.Cicle || grup); }
    function buida() { return { ang: 0, fol: 0, dep: 0, altres: 0, tutoria: 0, total: 0, desd: 0 }; }
    // Cicles on el departament imparteix algun mòdul
    ctx.mpg.forEach(function (f) { if (f.Departament === dep) delDep[cicleDe(f.Grup)] = true; });
    // Tots els mòduls d'aquests cicles, sigui quin sigui el departament, separats per curs.
    // Columnes excloents: FOL i anglès primer; la resta, del departament o d'altres departaments.
    ctx.mpg.filter(function (f) { return delDep[cicleDe(f.Grup)]; }).forEach(function (f) {
      var cicle = cicleDe(f.Grup), g = ctx.grups[f.Grup] || {}, curs = String(g.Curs || '').trim() || 'únic';
      var m = modulDe(ctx, f.Grup, f['Mòdul']);
      var h = m ? num(m['Hores setmana']) : 0, dd = m ? num(m['Hores desdoblament assignades']) : 0, nom = String(m && m.Nom || '');
      var c = cicles[cicle];
      if (!c) { c = cicles[cicle] = { cicle: cicle, cursos: {}, ordreCursos: [], tot: buida(), grups: {}, senseHores: [] }; ordre.push(cicle); }
      var k = c.cursos[curs];
      if (!k) { k = c.cursos[curs] = buida(); c.ordreCursos.push(curs); }
      if (!m) c.senseHores.push(f.Grup + ' ' + f['Mòdul']);
      // 1 hora de tutoria per cada grup de 1r i de 2n de cicle formatiu
      if (!c.grups[f.Grup]) {
        c.grups[f.Grup] = true;
        if (/^C[MSB]/.test(cicle) && (curs === '1' || curs === '2')) { k.tutoria += HORES_TUTORIA; k.total += HORES_TUTORIA; }
      }
      if (esFol(f['Mòdul'], nom)) k.fol += h;
      else if (esAngles(f['Mòdul'], nom)) k.ang += h;
      else if (f.Departament === dep) k.dep += h;
      else k.altres += h;
      k.total += h; k.desd += dd;
    });
    ordre.sort(function (a, b) { return a.localeCompare(b, 'ca'); });
    return { cicles: ordre.map(function (nom) {
      var c = cicles[nom];
      c.ordreCursos.sort(function (a, b) { if (a === 'únic') return 1; if (b === 'únic') return -1; return num(a) - num(b); });
      c.ordreCursos.forEach(function (k) { Object.keys(c.tot).forEach(function (x) { c.tot[x] += c.cursos[k][x]; }); });
      return c;
    }) };
  }
  function nomCurs(c) { return c === 'únic' ? 'Curs únic' : c === '1' ? '1r' : c === '2' ? '2n' : c === '3' ? '3r' : c === '4' ? '4t' : c + 'è'; }

  function pintaHoresCicles(ctx, dep) {
    var r = calculaHoresCicles(ctx, dep);
    if (!r.cicles.length) return el('span');
    function td(v, extra) { return el('td', { class: 'n' + (v === 0 ? ' zero' : '') + (extra || ''), text: fmt(v) }); }
    function cel(v) {
      return [td(v.dep, ' sep'), td(v.altres), td(v.fol), td(v.ang), td(v.tutoria),
        el('td', { class: 'n sep' }, [el('strong', { text: fmt(v.total) })]), td(v.total + v.desd), td(v.desd, ' sep')];
    }
    var t = el('table', { class: 'taula-resum taula-cicles' });
    t.appendChild(el('thead', {}, [
      el('tr', {}, [el('th', { colspan: '2', text: '' }),
        el('th', { colspan: '5', class: 'grup-col', text: 'Hores de classe sense desdoblament' }),
        el('th', { colspan: '2', class: 'grup-col', text: 'Totals' }),
        el('th', { class: 'grup-col', text: '' })]),
      el('tr', {}, [
        ['Cicle', ''], ['Curs', ''],
        [dep, 'Mòduls que imparteix aquest departament (sense FOL ni anglès)'],
        ['Altres dep.', 'Mòduls que imparteixen altres departaments (sense FOL ni anglès)'],
        ['FOL', 'Itinerari personal per a l\'ocupabilitat I i II (1709 / 1710)'],
        ['Anglès', 'Anglès professional (0156 / 0179)'],
        ['Tutoria', '1 hora de tutoria per curs'],
        ['Sense desdoblament', 'Departament + altres + FOL + anglès + tutoria'],
        ['Amb desdoblament', 'Sense desdoblament + hores de desdoblament'],
        ['Desdoblament', 'Hores de desdoblament o codocència (amb un segon docent)']
      ].map(function (x, i) { return el('th', { class: i >= 2 ? 'n' + (i === 2 || i === 7 || i === 9 ? ' sep' : '') : '', text: x[0], title: x[1] || null }); }))
    ]));
    var cos = el('tbody');
    r.cicles.forEach(function (c) {
      var titol = c.senseHores.length ? 'Mòduls sense hores al full: ' + c.senseHores.join(', ') : null;
      c.ordreCursos.forEach(function (k, i) {
        cos.appendChild(el('tr', { class: i === 0 ? 'inici-cicle' : '' }, [
          el('td', { class: 'nom', title: titol }, i === 0 ? [xip(c.cicle)].concat(c.senseHores.length ? [' ⚠'] : []) : []),
          el('td', { class: 'suau', text: nomCurs(k) })
        ].concat(cel(c.cursos[k]))));
      });
      if (c.ordreCursos.length > 1) cos.appendChild(el('tr', { class: 'fila-total' }, [
        el('td', { class: 'nom' }, []), el('td', {}, [el('strong', { text: 'Total ' + c.cicle })])
      ].concat(cel(c.tot))));
    });
    t.appendChild(cos);
    return el('div', { class: 'cicles-dep' }, [
      el('h2', { text: 'Hores de classe per cicle' }),
      el('p', { class: 'ajuda', text: 'Hores setmanals de tots els mòduls de cada cicle on imparteix el departament, per curs i en total. Cada hora surt en una sola columna: aquest departament, altres departaments, FOL, anglès o tutoria (1 h per curs). A l\'última columna, les hores de desdoblament o codocència. Sense desdoblament = la suma d\'aquestes columnes.' }),
      el('div', { class: 'resum-desplacable' }, [t])
    ]);
  }

  /** Franja horària d'un tipus d'hores: 0 lectives, 1 dedicació, 2 centre. */
  function franja(ctx, k, i) {
    var l = num(ctx.cfg[k + '_lectives']), d = num(ctx.cfg[k + '_dedicacio']), c = num(ctx.cfg[k + '_centre']);
    var ini = [0, l + 1, l + d + 1][i], fi = [l, l + d, l + d + c][i];
    return fmt(ini) + 'h-' + fmt(fi) + 'h';
  }
  function titolFranja(ctx, i) {
    return [['jornada_1', 'Jornada completa'], ['reduccio55', 'Jornada completa amb reducció 55+'], ['jornada_075', '3/4 de jornada'], ['jornada_05', 'Mitja jornada']]
      .map(function (x) { return x[1] + ': ' + franja(ctx, x[0], i); }).join('\n');
  }
  function trResum(f, nota, classe) {
    return el('tr', { class: classe || '' }, f.map(function (v, i) {
      if (i === 0) return el('td', { class: 'nom' }, [el('strong', { text: v })]);
      if (i < 4) return el('td', { class: i === 3 ? 'carrecs-cel' : 'suau', text: String(v) + (i === 1 && nota ? nota : ''), title: i === 3 ? String(v) : null });
      return el('td', { class: 'n' + (v < 0 ? ' negatiu' : '') + (v === 0 ? ' zero' : '') + ([4, 9, 14].indexOf(i) >= 0 ? ' sep' : ''), text: fmt(v) });
    }));
  }

  /* ----- Exportació ----- */
  function exporta(ctx, dep, boto) {
    var r = docentsDelResum(ctx, dep), depInfo = ctx.deps[dep] || {};
    var resum = [CAP_RESUM];
    r.propis.forEach(function (d) { resum.push(filaResum(d, dep)); });
    if (r.altres.length) { resum.push(['D\'altres departaments']); r.altres.forEach(function (d) { resum.push(filaResum(d, dep)); }); }
    var mpg = ctx.mpg.filter(function (f) { return f.Departament === dep; })
      .sort(function (a, b) { return (a.Grup + a['Mòdul']).localeCompare(b.Grup + b['Mòdul'], 'ca'); });
    var moduls = [['Grup', 'Mòdul', 'Nom', 'Hores setmana', 'Hores assignades', 'Desdoblament previst', 'Desdoblament assignat', 'Estat']];
    var assign = [['Grup', 'Mòdul', 'Nom del mòdul', 'Durada', 'Modalitat', 'Docent 1', 'Idoni 1', 'Espais 1', 'Docent 2', 'Mòdul 2', 'Idoni 2', 'Espais 2', 'Bloc']];
    function idon(acr, g, m) { var i = idoneitat(ctx, acr, g, m); return i === 'ok' ? 'Sí' : i === 'no' ? 'No' : i === 'sense' ? 'Sense especialitat definida' : ''; }
    mpg.forEach(function (f) {
      var e = estatModul(ctx, f.Grup, f['Mòdul']);
      moduls.push([f.Grup, f['Mòdul'], e.m ? e.m.Nom : '', e.hores, e.total, e.desdPrevist, e.desd,
        e.ok ? 'Complet' : e.total !== e.hores ? 'Falten ' + fmt(e.hores - e.total) + ' h' : 'Blocs sense docent']);
      e.blocs.filter(function (b) { return String(b['Mòdul']) === String(f['Mòdul']); }).forEach(function (b) {
        var m2 = b.Modalitat === 'Desdoblament' ? (b['Mòdul 2'] || b['Mòdul']) : b.Modalitat === 'Codocència' ? b['Mòdul'] : '';
        assign.push([f.Grup, f['Mòdul'], e.m ? e.m.Nom : '', num(b.Durada), b.Modalitat, b['Docent 1'] || '', idon(b['Docent 1'], f.Grup, f['Mòdul']), b['Espais 1'] || '',
          b['Docent 2'] || '', b.Modalitat === 'Desdoblament' ? m2 : '', b['Docent 2'] ? idon(b['Docent 2'], f.Grup, m2) : '', b['Espais 2'] || '', b.ID]);
      });
    });
    boto.disabled = true;
    progres(true, 'Creant el full de Google…');
    A.api('exportaDepartament', {
      departament: dep, nom: depInfo.Nom || dep,
      fulls: [{ nom: 'Resum professorat', files: resum }, { nom: 'Mòduls', files: moduls }, { nom: 'Assignacions', files: assign }]
    }).then(function (res) {
      progres(false); boto.disabled = false;
      A.toast('Full creat i compartit amb tu');
      var w = window.open(res.url, '_blank');
      if (!w) mostraEnllac(res.url);
    }).catch(function (e) {
      progres(false); boto.disabled = false;
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }
  function mostraEnllac(url) {
    var fons = el('div', { class: 'modal-fons' });
    var tanca = el('button', { type: 'button', class: 'boto', text: 'D\'acord' });
    tanca.addEventListener('click', function () { fons.remove(); });
    fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: 'Full exportat' }),
      el('p', {}, [el('a', { href: url, target: '_blank', rel: 'noopener', text: 'Obre el full de Google' })]), el('div', { class: 'accions' }, [tanca])]));
    document.body.appendChild(fons);
  }

  /* ----- Indicadors per al tauler ----- */
  function analisiDepartament(ctx, dep) {
    var act = {};
    files('Professorat').forEach(function (f) { if (f['Acrònim']) act[String(f['Acrònim'])] = true; });
    var o = { dep: dep, nom: (ctx.deps[dep] || {}).Nom || dep, hores: 0, assignades: 0, moduls: 0, errors: 0, noIdonis: 0, pendents: 0,
      sobrepassats: [], senseIdoniActiu: 0,
      publicat: (ctx.deps[dep] || {})['Publicat al professorat'] === true, bloquejat: (ctx.deps[dep] || {})['Edició bloquejada'] === true };
    var esps = {};
    Object.keys(ctx.docents).forEach(function (a) { ctx.docents[a].esp.forEach(function (e) { esps[e] = true; }); });
    ctx.mpg.filter(function (f) { return f.Departament === dep; }).forEach(function (f) {
      var e = estatModul(ctx, f.Grup, f['Mòdul']);
      o.moduls++; o.hores += e.hores; o.assignades += e.total; if (!e.ok) o.errors++; o.noIdonis += e.noIdoni;
      var em = especialitatsModul(e.m);
      if (em.length && !em.some(function (x) { return esps[x]; })) o.senseIdoniActiu++;
      e.blocs.forEach(function (b) {
        if (String(b['Mòdul']) !== String(f['Mòdul'])) return;
        ['Docent 1', 'Docent 2'].forEach(function (k) { if (b[k] && !act[String(b[k])]) o.pendents++; });
      });
    });
    docentsDelResum(ctx, dep).propis.forEach(function (d) {
      if (d.pendL < 0 || d.dedDisp < 0 || d.guardies < 0) o.sobrepassats.push(d.acr);
    });
    return o;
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
    clustersCompartits: clustersCompartits, horesCadena: horesCadena, tipusCarrec: tipusCarrec,
    horesDocent: function (b) { A = window.App; return horesDocent(b); },
    horesSessio: function (x) { A = window.App; return horesSessio(x); },
    fmtHM: fmtHM, sessio55: function () { A = window.App; return sessio55(); },
    progres: function (on, text) { A = window.App; progres(on, text); },
    depActual: function () { return vista.dep; },
    departaments: function () { A = window.App; return departamentsVisibles(context()); },
    analisi: function (dep) { A = window.App; return analisiDepartament(context(), dep); },
    especialitatsModul: especialitatsModul,
    materia: function (grup, codi) { A = window.App; return modulDe(context(), grup, codi); },
    /** Editor de bloc (el mateix de l'Assignació) obert des d'una altra pantalla; alDesar(r) en desar o esborrar. */
    editaBloc: function (b, alDesar) { A = window.App; obreEditor(context(), b.Grup, b['Mòdul'], b, null, null, b['Número']); vista.alDesar = alDesar || null; },
    nouBloc: function (grup, codi, docent, alDesar) {
      A = window.App;
      var ctx = context(), m = modulDe(ctx, grup, codi), fet = 0;
      (A.estat.pestanyes.Blocs.files || []).forEach(function (b) { if (b.Actiu !== false && String(b.Grup) === String(grup) && String(b['Mòdul']) === String(codi)) fet += num(b.Durada); });
      var falta = Math.max(1, Math.round((num(m && m['Hores setmana']) - fet) * 2) / 2 || 1);
      obreEditor(ctx, grup, codi, { Grup: grup, 'Mòdul': codi, Durada: falta, Modalitat: 'Sol', 'Docent 1': docent || '' }, falta, 'Sol');
      vista.alDesar = alDesar || null;
    },
    obre: function (dep, sub) { vista.dep = dep; vista.sub = sub || 'assignacio'; window.App.canviaMode('assignacio'); }
  };
})();
