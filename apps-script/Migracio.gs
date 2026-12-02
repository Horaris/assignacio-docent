/**
 * FASE 0 — Migració del full "Gestio horaris" a l'estructura objectiu.
 *
 * Com s'executa (vegeu INSTAL·LACIO.md):
 *   1. Obre el full > Extensions > Apps Script, enganxa Esquema.gs i Migracio.gs.
 *   2. Executa primer  provarMigracio()  : NO modifica res; escriu el resultat a l'execució (registre).
 *   3. Executa         migrar()          : fa la còpia de seguretat i migra.
 *   4. Si cal tornar enrere: desferMigracio() (o restaura la còpia de seguretat).
 *
 * Ho ha d'executar el PROPIETARI del full.
 */

var PREFIX_ANTIC = 'OLD_';
var PESTANYA_INFORME = 'Informe migració';

/** Pestanyes antigues que es llegeixen (nom exacte al full actual). */
var ORIGEN = {
  professorat: 'Professorat',
  carrecs: 'Càrrecs',
  especialitats: 'Especialitats',
  reunions: 'Reunions de departament i equip docent',
  departaments: 'Departaments',
  grups: 'Grups',
  traduccio: 'Traducció dels noms dels grups',
  noms: 'Noms dels mòduls i RAs',
  hores: 'Hores mòduls',
  espais: 'Espais',
  mpg: 'Moduls per grup',
  correus: 'Correus'
};

/** Reunió → departament (deduït a la fase 0 i aprovat). */
var REUNIO_DEPARTAMENT = {
  'R-DAD/ED': 'ADM', 'R-DEE/ED': 'E/E', 'R-DAU/ED': 'AUT', 'R-DNA/ED': 'NAU', 'R-DMN/ED': 'MAN',
  'R-DFM/ED': 'FAB', 'R-DQU/ED': 'QUI', 'R-DEV/ED': 'EDF', 'R-DFOL/ED': 'FOL', 'R-DPFI/ED': 'PFI',
  'R-DIFE/ED': 'IFE', 'R-DOR': 'ORI', 'R-DLL/ED': 'LLN', 'R-DLE/ED': 'LLE', 'R-DSTEAM/ED': 'STM',
  'R-DEX/ED': 'EXP', 'R-DSF/ED': 'SIF'
};

var ENSENYAMENTS = [
  ['CFGB', 'Cicle formatiu de grau bàsic'],
  ['CFGM', 'Cicle formatiu de grau mitjà'],
  ['CFGS', 'Cicle formatiu de grau superior'],
  ['CE', 'Curs d\'especialització'],
  ['PFI', 'Programa de formació i inserció'],
  ['IFE', 'Itinerari formatiu específic']
];

/* ===================================================================== */
/*  TRANSFORMACIÓ (funció pura: no toca el full, es pot provar fora)      */
/* ===================================================================== */

/**
 * @param {Object} entrada  { nomPestanyaAntiga: [[cel·les com a text]] }  (files tal com són al full, des de la fila 1)
 * @param {Object} formulesCarrecs  { numeroDeFila: '=I5', ... } de la columna "Professorat" de Càrrecs
 * @param {Object} op  { ara: Date, usuari: string, dataIniciCurs: Date, cursActiu: string }
 * @return {{pestanyes:Object, avisos:Array, recomptes:Array}}
 */
function transformar(entrada, formulesCarrecs, op, altresFormules) {
  var avisos = [];
  var recomptes = [];
  var out = {};
  function avis(seccio, text) { avisos.push([seccio, text]); }
  function comunes(id, actiu) { return [id, actiu !== false, op.ara, op.usuari, 1]; }

  function taula(nom) {
    var files = entrada[nom];
    if (!files) throw new Error('No trobo la pestanya "' + nom + '"');
    var h = -1;
    for (var i = 0; i < files.length; i++) {
      if (files[i].filter(function (c) { return net(c) !== ''; }).length >= 2) { h = i; break; }
    }
    if (h < 0) throw new Error('La pestanya "' + nom + '" no té capçalera');
    var cap = files[h].map(normalitza);
    var dades = [];
    for (var j = h + 1; j < files.length; j++) dades.push({ fila: j + 1, c: files[j] });
    return {
      dades: dades,
      cap: files[h],
      col: function (test, obligatoria) {
        for (var k = 0; k < cap.length; k++) if (test(cap[k])) return k;
        if (obligatoria !== false) throw new Error('A "' + nom + '" no trobo la columna (' + (test.desc || test) + ')');
        return -1;
      }
    };
  }
  function v(r, k) { return k < 0 ? '' : net(r.c[k]); }
  function buida(r) { return r.c.every(function (x) { return net(x) === ''; }); }
  function amb(f, d) { f.desc = d; return f; }
  function eq(s) { return amb(function (h) { return h === normalitza(s); }, '= "' + s + '"'); }
  function te(s) { return amb(function (h) { return h.indexOf(normalitza(s)) >= 0; }, 'conté "' + s + '"'); }
  function comenca(s) { return amb(function (h) { return h.indexOf(normalitza(s)) === 0; }, 'comença per "' + s + '"'); }
  function num(s) {
    s = net(s).replace('%', '').replace(/\s*m2$|\s*m²$/i, '');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');   // format català: 1.234,5
    if (s === '') return '';
    var n = Number(s);
    return isNaN(n) ? null : n;
  }
  function pct(s) { var n = num(s); return (n === '' || n === null) ? n : (/%/.test(s) ? n / 100 : n); }
  function bool(s) { return ['true', 'cert', 'verdadero', 'si', 'sí', '1', 'x'].indexOf(normalitza(s)) >= 0; }
  function data(s) {
    var m = net(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
  }
  function edatA(naix, ref) {
    var e = ref.getFullYear() - naix.getFullYear();
    if (ref.getMonth() < naix.getMonth() || (ref.getMonth() === naix.getMonth() && ref.getDate() < naix.getDate())) e--;
    return e;
  }
  function recompte(origen, n, desti) { recomptes.push([origen, n, desti, out[desti].length]); }

  /* ---------- Configuració ---------- */
  var cfg = [
    ['curs_actiu', op.cursActiu, 'Curs acadèmic d\'aquest full'],
    ['data_inici_curs', Utilitats_dataISO(op.dataIniciCurs), 'Data de referència per calcular els 55 anys (1 de setembre)'],
    ['edat_reduccio', '55', 'Edat a partir de la qual es pot aplicar la reducció'],
    ['domini', 'biada.net', 'Domini dels correus que poden iniciar sessió'],
    ['durada_reunio', '1', 'Durada (h) del bloc setmanal de reunió de departament / equip docent'],
    ['jornada_1_lectives', '18', 'Jornada completa: hores lectives'],
    ['jornada_1_dedicacio', '6', 'Jornada completa: hores de dedicació'],
    ['jornada_1_total_fix', '24', 'Jornada completa: total horari fix'],
    ['jornada_1_centre', '6', 'Jornada completa: hores al centre per a tasques puntuals'],
    ['reduccio55_lectives', '16', 'Jornada completa amb reducció 55+: hores lectives'],
    ['reduccio55_dedicacio', '6', 'Jornada completa amb reducció 55+: hores de dedicació'],
    ['reduccio55_total_fix', '22', 'Jornada completa amb reducció 55+: total horari fix'],
    ['reduccio55_centre', '6', 'Jornada completa amb reducció 55+: hores al centre'],
    ['jornada_075_lectives', '14', 'Jornada 0,75: hores lectives'],
    ['jornada_075_dedicacio', '4', 'Jornada 0,75: hores de dedicació'],
    ['jornada_075_total_fix', '18', 'Jornada 0,75: total horari fix'],
    ['jornada_075_centre', '4,5', 'Jornada 0,75: hores al centre'],
    ['jornada_05_lectives', '9', 'Mitja jornada: hores lectives'],
    ['jornada_05_dedicacio', '3', 'Mitja jornada: hores de dedicació'],
    ['jornada_05_total_fix', '12', 'Mitja jornada: total horari fix'],
    ['jornada_05_centre', '3', 'Mitja jornada: hores al centre'],
    ['admins_proteccio', '', 'Calculat: correus amb rol Administrador (editors dels intervals protegits)']
  ];
  out['Configuració'] = cfg.map(function (r) { return comunes(r[0]).concat([r[1], r[2]]); });

  /* ---------- Departaments ---------- */
  var tD = taula(ORIGEN.departaments);
  var cDa = tD.col(te('nim departament')), cDn = tD.col(te('nom del departament')), cDal = tD.col(te('altre nom'), false);
  var depMap = {}; out['Departaments'] = [];
  tD.dades.forEach(function (r) {
    if (buida(r)) return;
    var a = v(r, cDa), n = v(r, cDn), al = v(r, cDal);
    [a, n, al].forEach(function (x) { if (x) depMap[normalitza(x)] = a; });
    out['Departaments'].push(comunes(a).concat([n, (al && normalitza(al) !== normalitza(n)) ? al : '', false, false]));
  });
  recompte(ORIGEN.departaments, tD.dades.filter(function (r) { return !buida(r); }).length, 'Departaments');
  function dep(x, seccio, fila) {
    if (!net(x)) return '';
    var a = depMap[normalitza(x)];
    if (!a) { avis(seccio, 'Fila ' + fila + ': departament desconegut "' + x + '" (es deixa buit)'); return ''; }
    return a;
  }

  /* ---------- Reunions ---------- */
  var tR = taula(ORIGEN.reunions);
  var cRn = tR.col(te('nom de la reunio')), cRa = tR.col(te('acronim'));
  out['Reunions'] = [];
  tR.dades.forEach(function (r) {
    if (buida(r)) return;
    var a = v(r, cRa), d = REUNIO_DEPARTAMENT[a] || '';
    if (!d) avis('Reunions', 'Fila ' + r.fila + ': la reunió ' + a + ' no té departament assignat');
    out['Reunions'].push(comunes(a).concat([d, v(r, cRn)]));
  });
  recompte(ORIGEN.reunions, out['Reunions'].length, 'Reunions');

  /* ---------- Especialitats ---------- */
  var tE = taula(ORIGEN.especialitats);
  var cEc = tE.col(eq('especialitat')), cEn = tE.col(te('nom'));
  var espSet = {}; out['Especialitats'] = [];
  tE.dades.forEach(function (r) {
    if (buida(r)) return;
    var c = v(r, cEc); espSet[c] = true;
    out['Especialitats'].push(comunes(c).concat([v(r, cEn)]));
  });
  recompte(ORIGEN.especialitats, out['Especialitats'].length, 'Especialitats');
  function esp(x, seccio, fila) {
    x = net(x);
    if (x && !espSet[x]) { avis(seccio, 'Fila ' + fila + ': especialitat inexistent "' + x + '" (es deixa buida)'); return ''; }
    return x;
  }

  /* ---------- Ensenyaments i Cicles ---------- */
  out['Ensenyaments'] = ENSENYAMENTS.map(function (e) { return comunes(e[0]).concat([e[1]]); });
  var tT = taula(ORIGEN.traduccio);
  var cTc = tT.col(te('codi del cicle del centre')), cTg = tT.col(te('codi del departament')), cTn = tT.col(te('nom'));
  var cicles = {}, perGeneralitat = {}; out['Cicles'] = [];
  tT.dades.forEach(function (r) {
    if (buida(r)) return;
    var c = v(r, cTc), g = v(r, cTg);
    var ens = /^CB/.test(c) ? 'CFGB' : /^CM/.test(c) ? 'CFGM' : /^CS/.test(c) ? 'CFGS' : /^CE/.test(c) ? 'CE' : /^PFI/.test(c) ? 'PFI' : 'IFE';
    cicles[c] = g; (perGeneralitat[g] = perGeneralitat[g] || []).push(c);
    out['Cicles'].push(comunes(c).concat([g, ens, v(r, cTn)]));
  });
  recompte(ORIGEN.traduccio, out['Cicles'].length, 'Cicles');

  /* ---------- Grups ---------- */
  var tG = taula(ORIGEN.grups);
  var cGc = tG.col(te('codi')), cGn = tG.col(te('nom')), cGt = tG.col(te('torn'), false);
  var grups = {}; out['Grups'] = [];
  tG.dades.forEach(function (r) {
    if (buida(r)) return;
    var g = v(r, cGc), m = g.match(/^(\d*)(.*)$/), cic = m[2], curs = m[1];
    if (!cicles[cic]) avis('Grups', 'Fila ' + r.fila + ': el grup ' + g + ' no té cicle ' + cic + ' a Cicles');
    grups[g] = cic;
    out['Grups'].push(comunes(g).concat([cic, curs, v(r, cGn), v(r, cGt)]));
  });
  recompte(ORIGEN.grups, out['Grups'].length, 'Grups');

  /* ---------- Noms dels mòduls i RAs → RAs ---------- */
  var tN = taula(ORIGEN.noms);
  var cNc = tN.col(te('codi del cicle')), cNm = tN.col(te('numero del modul')), cNr = tN.col(te('numero del re')),
      cNnm = tN.col(eq('nom del modul')), cNnr = tN.col(comenca('nom del resultat'));
  var nomsCurr = {}, raIds = {}; out['RAs'] = [];
  tN.dades.forEach(function (r) {
    if (buida(r)) return;
    var g = v(r, cNc), m = v(r, cNm), ra = v(r, cNr);
    nomsCurr[g + '|' + m] = v(r, cNnm);
    if (!ra) return; // fila de mòdul sense RA: el nom passa a Mòduls
    var id = g + '-' + m + '-' + ra;
    if (raIds[id]) { avis('RAs', 'Fila ' + r.fila + ': RA repetit ' + id); id += '-' + r.fila; }
    raIds[id] = true;
    out['RAs'].push(comunes(id).concat([g, m, ra, v(r, cNnr)]));
  });
  recompte(ORIGEN.noms, tN.dades.filter(function (r) { return !buida(r); }).length, 'RAs');

  /* ---------- Hores mòduls → Mòduls (clau: codi de cicle del centre) ---------- */
  var tH = taula(ORIGEN.hores);
  var H = {
    cicle: tH.col(te('codi del cicle')), mod: tH.col(te('numero del modul')), nom: tH.col(eq('nom del modul')),
    dep: tH.col(te('departament')), hs: tH.col(eq('hores del modul curricular a la setmana')),
    pct: tH.col(comenca('%')), hdc: tH.col(comenca('hores que marca el curricul')),
    hda: tH.col(te("s'han assignat per desdoblar el modul a la setmana")), emp: tH.col(te('empresa')),
    anu: tH.col(eq('hores del modul curricular')), dan: tH.col(eq("hores que s'han assignat per desdoblar")),
    e: [1, 2, 3, 4].map(function (n) { return tH.col(eq('especialitat ' + n), n < 4); })
  };
  var moduls = {}; out['Mòduls'] = []; var filesHores = 0;
  tH.dades.forEach(function (r) {
    if (buida(r)) return;
    filesHores++;
    var codi = v(r, H.cicle), m = v(r, H.mod);
    var desti = cicles[codi] !== undefined ? [codi] : (perGeneralitat[codi] || []);
    if (!desti.length) { avis('Mòduls', 'Fila ' + r.fila + ': codi de cicle ' + codi + ' desconegut; mòdul ' + m + ' no migrat'); return; }
    var nom = v(r, H.nom), gen = cicles[desti[0]];
    var alt = nomsCurr[gen + '|' + m];
    if (alt && normalitza(alt).replace(/\.$/, '') !== normalitza(nom).replace(/\.$/, ''))
      avis('Mòduls', codi + ' ' + m + ': es manté el nom "' + nom + '" (a Noms dels mòduls deia "' + alt + '")');
    var nums = [H.hs, H.pct, H.hdc, H.hda, H.emp, H.anu, H.dan].map(function (k, i) {
      var x = i === 1 ? pct(r.c[k]) : num(r.c[k]);
      if (x === null) { avis('Mòduls', 'Fila ' + r.fila + ': valor no numèric "' + r.c[k] + '" (es deixa buit)'); x = ''; }
      return x;
    });
    var hs = nums[0], hda = nums[3];
    if (hs !== '' && hda !== '' && hda > hs) avis('Mòduls', codi + ' ' + m + ': desdoblament assignat (' + hda + ') > hores setmana (' + hs + ')');
    var espe = H.e.map(function (k) { return esp(r.c[k] || '', 'Mòduls', r.fila); });
    desti.forEach(function (cic) {
      var id = cic + '-' + m;
      if (moduls[id]) { avis('Mòduls', 'Mòdul duplicat ' + id + ' (fila ' + r.fila + '): es conserva el primer'); return; }
      moduls[id] = { dep: dep(v(r, H.dep), 'Mòduls', r.fila) };
      out['Mòduls'].push(comunes(id).concat([cic, m, nom, moduls[id].dep]).concat(nums).concat(espe));
    });
    if (desti.length > 1) avis('Mòduls', codi + ' ' + m + ': duplicat per als cicles ' + desti.join(', '));
  });
  recompte(ORIGEN.hores, filesHores, 'Mòduls');

  /* ---------- Moduls per grup ---------- */
  var tM = taula(ORIGEN.mpg);
  var cMd = tM.col(te('departament')), cMg = tM.col(eq('grup')), cMm = tM.col(te('moduls'));
  var mpgIds = {}; out['Mòduls per grup'] = [];
  tM.dades.forEach(function (r) {
    if (buida(r)) return;
    var g = v(r, cMg), m = v(r, cMm), d = dep(v(r, cMd), 'Mòduls per grup', r.fila);
    var id = g + '-' + m;
    if (mpgIds[id]) { avis('Mòduls per grup', 'Fila ' + r.fila + ': ' + id + ' repetit (no es duplica)'); return; }
    mpgIds[id] = true;
    if (!grups[g]) avis('Mòduls per grup', 'Fila ' + r.fila + ': grup ' + g + ' inexistent');
    else {
      var mod = moduls[grups[g] + '-' + m];
      if (!mod) avis('Mòduls per grup', 'Fila ' + r.fila + ': ' + g + ' ' + m + ' sense fila a Mòduls (sense hores ni nom)');
      else if (mod.dep && d && mod.dep !== d) avis('Mòduls per grup', g + ' ' + m + ': departament ' + d + ' (Mòduls diu ' + mod.dep + '; mana aquest)');
    }
    out['Mòduls per grup'].push(comunes(id).concat([g, m, d]));
  });
  recompte(ORIGEN.mpg, out['Mòduls per grup'].length, 'Mòduls per grup');

  /* ---------- Professorat ---------- */
  var tP = taula(ORIGEN.professorat);
  var P = {
    actiu: tP.col(eq('actiu')), acr: tP.col(te('acronim')), nom: tP.col(eq('nom del professor')),
    c1: tP.col(te('cognom 1')), c2: tP.col(te('cognom 2')),
    e: [1, 2, 3].map(function (n) { return tP.col(eq('especialitat ' + n)); }),
    jor: tP.col(eq('jornada')), dep: tP.col(te('departament')), dni: tP.col(eq('dni'), false),
    mob: tP.col(te('mobil'), false), naix: tP.col(te('naix')), cb: tP.col(te('correu biada')),
    cx: tP.col(te('correu xtec')), sit: tP.col(function (h) { return h.indexOf('destinacio definitiva') >= 0 || h.indexOf('situacio') === 0; })
  };
  var perNom = {}, nDoc = 0; out['Professorat'] = []; out['Professorat no actiu'] = [];
  tP.dades.forEach(function (r) {
    if (buida(r)) return;
    nDoc++;
    var id = 'DOC-' + ('000' + nDoc).slice(-4);
    var acr = v(r, P.acr), nom = v(r, P.nom), c1 = v(r, P.c1), c2 = v(r, P.c2);
    var vacant = /^\d+$/.test(acr) && nom === acr;
    var jor = num(r.c[P.jor]);
    if (jor === null || [1, 0.75, 0.5, 0].indexOf(jor) < 0) { avis('Professorat', acr + ': jornada "' + r.c[P.jor] + '" no vàlida (es deixa buida)'); jor = ''; }
    var sit = v(r, P.sit).toUpperCase();
    if (sit === 'C') sit = 'CS';
    if (sit && LLISTES['Situació'].indexOf(sit) < 0) { avis('Professorat', acr + ': situació "' + sit + '" desconeguda (es deixa buida)'); sit = ''; }
    var naixT = v(r, P.naix), naix = naixT ? data(naixT) : '';
    if (naix === null) { avis('Professorat', acr + ': data de naixement "' + naixT + '" no vàlida (es deixa buida)'); naix = ''; }
    var major = naix ? edatA(naix, op.dataIniciCurs) >= 55 : false;
    var reduccio = major && jor === 1;
    var correu = v(r, P.cb).toLowerCase();
    var fila = [acr, nom, c1, c2, vacant, dep(v(r, P.dep), 'Professorat', r.fila)]
      .concat(P.e.map(function (k) { return esp(r.c[k], 'Professorat', r.fila); }))
      .concat([jor, sit, correu, v(r, P.cx).toLowerCase(), naix, major, reduccio, v(r, P.dni), v(r, P.mob)]);
    var actiu = P.actiu < 0 || net(r.c[P.actiu]) === '' || bool(r.c[P.actiu]);
    if (actiu) out['Professorat'].push(comunes(id, true).concat(fila));
    else out['Professorat no actiu'].push(comunes(id, false).concat(fila).concat([op.ara, 'Migració: ja estava inactiu']));
    perNom[normalitza([nom, c1, c2].join(' '))] = acr;
  });
  recompte(ORIGEN.professorat, nDoc, 'Professorat');

  /* ---------- Càrrecs ---------- */
  var tC = taula(ORIGEN.carrecs);
  var C = {
    grup: tC.col(te('grup de carrecs')), nom: tC.col(te('nom del carrec')), lleg: tC.col(te('llegenda')),
    acrH: tC.col(te("dins de l'horari")), acrC: tC.col(te('per informacio')),
    hl: tC.col(te('hores lectives')), hd: tC.col(te('hores de dedicacio')), hc: tC.col(te('hores en el centre')),
    prof: tC.col(eq('professorat'))
  };
  var lletraProf = Utilitats_lletra(C.prof + 1);
  var seccio = '', places = [], perFila = {};
  tC.dades.forEach(function (r) {
    if (buida(r)) return;
    if (v(r, C.grup) && !v(r, C.nom)) { seccio = v(r, C.grup).replace(/^grup\s+/i, ''); return; }
    var id = 'PLA-' + ('000' + (places.length + 1)).slice(-4);
    var p = { id: id, fila: r.fila, r: r }; places.push(p); perFila[r.fila] = p;
    p.seccio = seccio || v(r, C.grup);
  });
  out['Càrrecs'] = []; var enllacos = 0, senseCoincidencia = 0;
  places.forEach(function (p) {
    var r = p.r, mare = '';
    var f = formulesCarrecs[p.fila];
    if (f) {
      var m = String(f).replace(/\$/g, '').match(/^=([A-Z]+)(\d+)$/);
      if (m && m[1] === lletraProf && perFila[Number(m[2])]) { mare = perFila[Number(m[2])].id; enllacos++; }
      else avis('Càrrecs', 'Fila ' + p.fila + ': fórmula "' + f + '" no reconeguda; es conserva només el valor');
    }
    var text = v(r, C.prof), acr = '', original = '';
    if (text) {
      acr = perNom[normalitza(text)] || '';
      if (!acr) { original = text; senseCoincidencia++; avis('Càrrecs', 'Fila ' + p.fila + ' (' + p.id + '): "' + text + '" no coincideix amb cap docent'); }
    }
    var hores = [C.hl, C.hd, C.hc].map(function (k) {
      var x = num(r.c[k]);
      if (x === null) { avis('Càrrecs', 'Fila ' + p.fila + ': hores no numèriques "' + r.c[k] + '"'); x = ''; }
      return x;
    });
    out['Càrrecs'].push(comunes(p.id).concat([p.seccio, v(r, C.nom), v(r, C.lleg), v(r, C.acrH), v(r, C.acrC)])
      .concat(hores).concat([acr, original, mare]));
  });
  recompte(ORIGEN.carrecs, places.length, 'Càrrecs');
  if (altresFormules && altresFormules.length) {
    var perCol = {};
    altresFormules.forEach(function (a) { var c = net(tC.cap[a[1]] || ('columna ' + (a[1] + 1))); perCol[c] = (perCol[c] || 0) + 1; });
    Object.keys(perCol).forEach(function (c) {
      avis('Càrrecs', perCol[c] + ' cel·les amb fórmula a la columna "' + c + '": es desa el resultat (el valor que es veu), no la fórmula');
    });
  }
  avis('Càrrecs', enllacos + ' places derivades enllaçades amb la seva plaça mare; ' + senseCoincidencia + ' places amb un nom que no és cap docent');

  /* ---------- Espais ---------- */
  var tS = taula(ORIGEN.espais);
  var cSc = tS.col(te("numero d'espai")), cSn = tS.col(te("nom de l'espai")), cSs = tS.col(te('superficie'), false),
      cSa = tS.col(te('aforament'), false), cSt = tS.col(eq('tipus'), false), cSas = tS.col(te('assignable'), false);
  out['Espais'] = [];
  tS.dades.forEach(function (r) {
    if (buida(r)) return;
    var nom = v(r, cSn), n = normalitza(nom);
    var tipus = v(r, cSt) || (/taller|obrador/.test(n) ? 'Taller' : /laboratori/.test(n) ? 'Laboratori'
      : /^(aula|simulacio)/.test(n) ? 'Aula de teoria' : 'Altres');
    var assig = cSas >= 0 && v(r, cSas) ? bool(r.c[cSas]) : tipus !== 'Altres';
    var sup = num(r.c[cSs] || ''), af = num(r.c[cSa] || '');
    if (sup === null) { avis('Espais', v(r, cSc) + ': superfície "' + r.c[cSs] + '" no numèrica'); sup = ''; }
    if (af === null) { avis('Espais', v(r, cSc) + ': aforament "' + r.c[cSa] + '" no numèric'); af = ''; }
    out['Espais'].push(comunes(v(r, cSc)).concat([nom, tipus, assig, sup, af]));
  });
  recompte(ORIGEN.espais, out['Espais'].length, 'Espais');
  avis('Espais', 'Tipus i "Assignable a classes" s\'han proposat a partir del nom: cal revisar-los');

  /* ---------- Correus ---------- */
  var tK = taula(ORIGEN.correus);
  var cKr = tK.col(te('rol')), cKc = tK.col(eq('correu')), cKca = tK.col(te('carrec')), cKd = tK.col(te('departament'));
  out['Correus'] = []; var nK = 0, admins = [];
  tK.dades.forEach(function (r) {
    if (buida(r)) return;
    var correu = v(r, cKc).toLowerCase();
    if (correu.indexOf('@') < 0) { avis('Correus', 'Fila ' + r.fila + ': no és un correu ("' + v(r, cKc) + '"); no es migra'); return; }
    var rol = v(r, cKr);
    if (LLISTES['Rol'].indexOf(rol) < 0) avis('Correus', correu + ': rol "' + rol + '" desconegut');
    if (rol === 'Administrador') admins.push(correu);
    nK++;
    out['Correus'].push(comunes('COR-' + ('00' + nK).slice(-3)).concat([correu, rol, v(r, cKca), dep(v(r, cKd), 'Correus', r.fila)]));
  });
  recompte(ORIGEN.correus, tK.dades.filter(function (r) { return !buida(r); }).length, 'Correus');
  out['Configuració'].forEach(function (f) { if (f[0] === 'admins_proteccio') f[5] = admins.join(';'); });

  /* ---------- Pestanyes noves buides ---------- */
  out['Blocs'] = [];
  out['Registre'] = [[op.ara, op.usuari, '', 'Administrador', 'Migració de l\'estructura (fase 0)', '(tot el full)', '', '', '']];

  return { pestanyes: out, avisos: avisos, recomptes: recomptes, admins: admins };
}

function Utilitats_lletra(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function Utilitats_dataISO(d) {
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}

/* ===================================================================== */
/*  PART QUE TOCA EL FULL (Apps Script)                                   */
/* ===================================================================== */

function llegirEntrada_(ss) {
  var entrada = {}, formules = {}, altres = [];
  Object.keys(ORIGEN).forEach(function (k) {
    var sh = ss.getSheetByName(ORIGEN[k]);
    if (!sh) throw new Error('No trobo la pestanya "' + ORIGEN[k] + '". Potser ja s\'ha migrat?');
    var rg = sh.getDataRange(), tz = ss.getSpreadsheetTimeZone(), valors = rg.getValues();
    // Text tal com es veu, excepte les dates, que es normalitzen a dd/mm/aaaa sigui quina sigui la configuració regional
    entrada[ORIGEN[k]] = rg.getDisplayValues().map(function (fila, i) {
      return fila.map(function (t, j) {
        return valors[i][j] instanceof Date ? Utilities.formatDate(valors[i][j], tz, 'dd/MM/yyyy') : t;
      });
    });
    if (k === 'carrecs') {
      // Només les fórmules de la columna "Professorat" defineixen places derivades (=I5).
      // Les fórmules d'altres columnes (p. ex. =concatenate("D-CAPTL";" ";F448;"h")) es conserven com a valor.
      var files = entrada[ORIGEN[k]], colProf = -1;
      for (var i = 0; i < files.length && colProf < 0; i++) {
        colProf = files[i].map(normalitza).indexOf('professorat');
      }
      rg.getFormulas().forEach(function (fila, i) {
        fila.forEach(function (f, j) {
          if (!f) return;
          if (j === colProf) formules[i + 1] = f;
          else altres.push([i + 1, j, f]);
        });
      });
    }
  });
  return { entrada: entrada, formules: formules, altres: altres };
}

function opcions_() {
  var ara = new Date();
  var any = ara.getMonth() >= 8 ? ara.getFullYear() : ara.getFullYear() - 1;
  return {
    ara: ara,
    usuari: Session.getActiveUser().getEmail() || 'migració',
    dataIniciCurs: new Date(any, 8, 1),
    cursActiu: any + '-' + (any + 1)
  };
}

/** Simulació: no modifica res. Mira el resultat a "Execucions" o al registre. */
function provarMigracio() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var e = llegirEntrada_(ss);
  var res = transformar(e.entrada, e.formules, opcions_(), e.altres);
  Logger.log('RECOMPTES (origen, files, destí, files):');
  res.recomptes.forEach(function (r) { Logger.log(r.join(' | ')); });
  Logger.log('AVISOS:');
  res.avisos.forEach(function (a) { Logger.log(a[0] + ': ' + a[1]); });
}

/** Migració real. */
function migrar() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    if (ss.getSheetByName('Configuració') || ss.getSheetByName(PREFIX_ANTIC + 'Professorat'))
      throw new Error('Aquest full ja està migrat. Si vols repetir-ho, executa primer desferMigracio().');
    var op = opcions_();
    var e = llegirEntrada_(ss);
    var res = transformar(e.entrada, e.formules, op, e.altres);   // si hi ha cap error, s'atura abans de tocar res

    // 1. Còpia de seguretat
    var fitxer = DriveApp.getFileById(ss.getId());
    var carpetes = fitxer.getParents();
    var nomCopia = ss.getName() + ' — còpia abans de migrar ' + Utilities.formatDate(op.ara, Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm');
    var copia = carpetes.hasNext() ? fitxer.makeCopy(nomCopia, carpetes.next()) : fitxer.makeCopy(nomCopia);
    res.avisos.unshift(['Còpia de seguretat', copia.getName() + ' → ' + copia.getUrl()]);

    // 2. Reanomenar les pestanyes antigues (s'amaguen al final, quan ja hi ha pestanyes noves visibles)
    Object.keys(ORIGEN).forEach(function (k) {
      ss.getSheetByName(ORIGEN[k]).setName(PREFIX_ANTIC + ORIGEN[k]);
    });

    // 3. Crear les pestanyes noves
    escriureLlistes_(ss);
    Object.keys(ESQUEMA).forEach(function (nom) { escriurePestanya_(ss, nom, res.pestanyes[nom] || []); });

    // 4. Validacions (quan ja existeixen totes les pestanyes)
    Object.keys(ESQUEMA).forEach(function (nom) { aplicarValidacions_(ss, nom); });

    // 5. Ordre de pestanyes
    ORDRE_PESTANYES.forEach(function (nom, i) {
      var sh = ss.getSheetByName(nom);
      if (sh) { ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); }
    });
    ss.getSheetByName('Llistes').hideSheet();

    // 6. Proteccions
    var protegides = Object.keys(ESQUEMA).concat(['Llistes']);
    protegides.forEach(function (nom) { protegir_(ss.getSheetByName(nom), res.admins); });

    // 7. Informe
    escriureInforme_(ss, res);

    // 8. Amagar les pestanyes antigues
    Object.keys(ORIGEN).forEach(function (k) { ss.getSheetByName(PREFIX_ANTIC + ORIGEN[k]).hideSheet(); });
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

function escriureLlistes_(ss) {
  var sh = ss.insertSheet('Llistes');
  var noms = Object.keys(LLISTES), max = 0;
  noms.forEach(function (n) { max = Math.max(max, LLISTES[n].length); });
  var files = [noms];
  for (var i = 0; i < max; i++) files.push(noms.map(function (n) { return LLISTES[n][i] !== undefined ? LLISTES[n][i] : ''; }));
  sh.getRange(1, 1, files.length, noms.length).setNumberFormat('@');
  sh.getRange(1, noms.indexOf('Jornada') + 1, files.length, 1).setNumberFormat('General');
  sh.getRange(1, 1, files.length, noms.length).setValues(files);
  sh.setFrozenRows(1);
  sh.getRange(1, 1, 1, noms.length).setFontWeight('bold');
}

function escriurePestanya_(ss, nom, files) {
  var cols = columnesDe(nom);
  var sh = ss.insertSheet(nom);
  var nFiles = Math.max(files.length + 1, 2);
  if (sh.getMaxRows() < nFiles + 50) sh.insertRowsAfter(sh.getMaxRows(), nFiles + 50 - sh.getMaxRows());
  if (sh.getMaxColumns() > cols.length) sh.deleteColumns(cols.length + 1, sh.getMaxColumns() - cols.length);
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var alt = sh.getMaxRows() - 1;
  cols.forEach(function (c, i) {
    var rg = sh.getRange(2, i + 1, alt, 1);
    if (c.tipus === 'text') rg.setNumberFormat('@');
    else if (c.tipus === 'num') rg.setNumberFormat('General');
    else if (c.tipus === 'pct') rg.setNumberFormat('0%');
    else if (c.tipus === 'data') rg.setNumberFormat('dd/mm/yyyy');
    else if (c.tipus === 'datahora') rg.setNumberFormat('dd/mm/yyyy HH:mm:ss');
  });
  sh.getRange(1, 1, 1, cols.length).setValues([cols.map(function (c) { return c.nom; })])
    .setFontWeight('bold').setBackground('#e7f1fb').setWrap(true);
  sh.setFrozenRows(1);
  if (files.length) sh.getRange(2, 1, files.length, cols.length).setValues(files);
  // Caselles només a les files amb dades (l'app les afegeix a les files noves)
  if (files.length) cols.forEach(function (c, i) {
    if (c.tipus === 'bool') sh.getRange(2, i + 1, files.length, 1).insertCheckboxes();
  });
  sh.autoResizeColumns(1, cols.length);
}

function aplicarValidacions_(ss, nom) {
  var sh = ss.getSheetByName(nom), cols = columnesDe(nom), alt = sh.getMaxRows() - 1;
  cols.forEach(function (c, i) {
    var rg = sh.getRange(2, i + 1, alt, 1), regla = null;
    if (c.ref) {
      var desti = ss.getSheetByName(c.ref);
      var k = columnesDe(c.ref).map(function (x) { return x.nom; }).indexOf(c.refCol || 'ID') + 1;
      regla = SpreadsheetApp.newDataValidation()
        .requireValueInRange(desti.getRange(2, k, desti.getMaxRows() - 1, 1), true).setAllowInvalid(false)
        .setHelpText('Tria un valor de la pestanya ' + c.ref + '.').build();
    } else if (c.llista) {
      var ll = ss.getSheetByName('Llistes'), kk = Object.keys(LLISTES).indexOf(c.llista) + 1;
      regla = SpreadsheetApp.newDataValidation()
        .requireValueInRange(ll.getRange(2, kk, LLISTES[c.llista].length, 1), true).setAllowInvalid(false).build();
    } else if (c.tipus === 'num' || c.tipus === 'pct') {
      regla = SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(c.min || 0)
        .setAllowInvalid(false).setHelpText('Ha de ser un número ≥ 0.').build();
    } else if (c.tipus === 'data') {
      regla = SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(false).build();
    }
    if (regla) rg.setDataValidation(regla);
  });
}

function protegir_(sh, admins) {
  var p = sh.protect().setDescription('Gestionat per l\'app d\'assignació docent');
  p.addEditor(Session.getEffectiveUser());
  p.removeEditors(p.getEditors());
  if (p.canDomainEdit()) p.setDomainEdit(false);
  if (admins.length) {
    try { p.addEditors(admins); } catch (err) { Logger.log('No s\'han pogut afegir editors: ' + err); }
  }
}

function escriureInforme_(ss, res) {
  var sh = ss.insertSheet(PESTANYA_INFORME);
  var files = [['INFORME DE MIGRACIÓ', '', '', ''], ['Pestanya antiga', 'Files', 'Pestanya nova', 'Files']]
    .concat(res.recomptes)
    .concat([['', '', '', ''], ['Secció', 'Detall', '', '']])
    .concat(res.avisos.map(function (a) { return [a[0], a[1], '', '']; }));
  sh.getRange(1, 1, files.length, 4).setNumberFormat('@').setValues(files.map(function (f) { return f.map(String); }));
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(13);
  sh.getRange(2, 1, 1, 4).setFontWeight('bold');
  sh.getRange(res.recomptes.length + 4, 1, 1, 2).setFontWeight('bold');
  sh.autoResizeColumns(1, 4);
  ss.setActiveSheet(sh);
}

/** Desfà la migració: esborra les pestanyes noves i recupera les antigues. */
function desferMigracio() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var hiHaAntigues = Object.keys(ORIGEN).every(function (k) { return ss.getSheetByName(PREFIX_ANTIC + ORIGEN[k]); });
  if (!hiHaAntigues) throw new Error('No trobo totes les pestanyes ' + PREFIX_ANTIC + '…; restaura la còpia de seguretat.');
  // 1. Mostrar les antigues (encara amb el prefix, perquè no xoquin amb els noms nous)
  Object.keys(ORIGEN).forEach(function (k) { ss.getSheetByName(PREFIX_ANTIC + ORIGEN[k]).showSheet(); });
  // 2. Esborrar les pestanyes noves
  Object.keys(ESQUEMA).concat(['Llistes', PESTANYA_INFORME]).forEach(function (nom) {
    var sh = ss.getSheetByName(nom);
    if (sh) ss.deleteSheet(sh);
  });
  // 3. Recuperar els noms originals
  Object.keys(ORIGEN).forEach(function (k) { ss.getSheetByName(PREFIX_ANTIC + ORIGEN[k]).setName(ORIGEN[k]); });
  SpreadsheetApp.flush();
}
