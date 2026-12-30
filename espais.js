/* Gestió d'Horaris · Tauler › Espais: ocupació dels espais al matí i a la tarda (planificació).
 * Dades a la pestanya «Ocupació espais» (una fila per espai, ID = el de la pestanya Espais).
 * Els grups s'escriuen «1ESO-A:22; 1CMIE:8». Només administració i equip directiu ho veuen i ho editen.
 * Moure un grup d'una aula a una altra NOMÉS canvia la planificació: l'horari (Blocs) no es toca. */
(function () {
  'use strict';

  var A = null, PEST = 'Ocupació espais';
  var DEF = { 'matí': 30, 'tarda': 27 };            // 6 sessions × 5 dies; tarda sense el dimarts de 15:00 a 17:45 (reunions)
  var TORNS = [['matí', 'Matí'], ['tarda', 'Tarda']];
  var vista = { cerca: '', tipus: '', dep: '' }, arrossega = null, arrG = null;
  // Lluna creixent plena (blau marí), sempre mirant cap al mateix costat
  var LLUNA_SVG = '<svg viewBox="0 0 24 24" width="1em" height="1em" style="vertical-align:-0.15em"><path fill="#1b2f5e" d="M14.5 2.5a9.5 9.5 0 1 0 7 15.9A8 8 0 0 1 14.5 2.5z"/></svg>';

  function el(t, a, f) { return A.el(t, a, f); }
  /** Torn oficial del grup segons la pestanya Grups ('matí' / 'tarda'; null si no es coneix). */
  function tornGrup(g) {
    var f = files('Grups').filter(function (x) { return String(x.ID) === String(g); })[0];
    if (!f || !f.Torn) return null;
    return /tarda/i.test(String(f.Torn)) ? 'tarda' : 'matí';
  }
  /** Grups d'optativa o de matèria d'ESO i Batxillerat (3ESOBIA, 1BATDT, 4ESO-MAT…): guarden els blocs de les optatives, però no són grups-classe. */
  // Grup-classe d'ESO = 2ESO-A, 3ESO-B…; de Batxillerat = 1BAT-CT, 2BAT-HS… Tota la resta d'ESO/Batxillerat són grups de matèria (3ESOBIA, 4ESO-MAT…).
  function esOptativa(id) { id = String(id); return /^\d(ESO|BAT)/i.test(id) && !/^\dESO-[A-Z]$/i.test(id) && !/^\dBAT-[A-Z]{2}$/i.test(id); }
  /** Grups-classe actius (sense els grups d'optativa). */
  function grupsActius() { return files('Grups').filter(function (g) { return g.Actiu !== false && String(g.Actiu).toUpperCase() !== 'FALSE' && !esOptativa(g.ID); }); }
  function tornOk(g, torn) { var t = tornGrup(g); return !t || t === torn; }
  // Seccions desplegades. En triar la subpestanya Espais: els tres apartats oberts i tot el que hi ha a dins, plegat.
  var INICI = { dist: true, grups: true, llistat: true, llistatAsg: true };
  var obert = Object.assign({}, INICI), CLAUS = {};   // CLAUS: totes les seccions plegables que s'han pintat
  function reinicia() { obert = Object.assign({}, INICI); }
  function esObert(k) { CLAUS[k] = true; return !!obert[k]; }
  var COL_TIPUS = { 'Aula de teoria': '#fde2a4', 'Taller': '#d4ebfb', 'Laboratori': '#d9f1d6', 'Altres': '#ececec' };
  /** Tipus d'un espai: el principal + els de «També és» (p. ex. un taller que també és aula de teoria). */
  function tipusDe(e) {
    var l = [String(e.Tipus || '')].concat(String(e['També és'] || '').split(/\s*,\s*/)).filter(Boolean);
    return l.filter(function (t, i) { return l.indexOf(t) === i; });
  }
  function esTeoria(e) { return tipusDe(e).indexOf('Aula de teoria') >= 0; }
  /** Fons: un color per tipus; si en té més d'un, ratllat fi amb els colors de cada tipus. */
  function fonsTipus(l) {
    var c = l.map(function (t) { return COL_TIPUS[t] || COL_TIPUS.Altres; });
    if (!c.length) return 'background:#fff';
    if (c.length === 1) return 'background:' + c[0];
    var parts = [], w = 4;
    c.forEach(function (col, i) { parts.push(col + ' ' + (i * w) + 'px ' + ((i + 1) * w) + 'px'); });
    return 'background:repeating-linear-gradient(135deg,' + parts.join(',') + ')';
  }
  /** Finestra emergent amb l'horari d'un grup o d'un espai, a 2/3 de la mida de la pestanya Horaris. */
  function finestraHorari(tipus, id) {
    var fons = el('div', { class: 'modal-fons' }), tanca = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Tanca' });
    var cos = el('div', { class: 'horari-petit' });
    function surt() { if (fons.parentNode) fons.parentNode.removeChild(fons); document.removeEventListener('keydown', esc); }
    function esc(ev) { if (ev.key === 'Escape') surt(); }
    tanca.addEventListener('click', surt);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) surt(); });
    document.addEventListener('keydown', esc);
    fons.appendChild(el('div', { class: 'modal modal-horari-petit' }, [cos, el('div', { class: 'accions' }, [el('span', { class: 'espai' }), tanca])]));
    document.body.appendChild(fons);
    var H = window.Horari, fn = H && (tipus === 'grup' ? H.pintaGrup : H.pintaAula);
    if (fn && window.Assignacio && A.estat.pestanyes.Blocs) {
      try { fn(cos, id); } catch (e) { cos.appendChild(el('p', { class: 'avis', text: 'No s\'ha pogut pintar l\'horari: ' + (e.message || e) })); }
    } else cos.appendChild(el('p', { class: 'avis avis-info', text: 'L\'horari encara no està disponible.' }));
  }
  /** Fa que clicar una pastilla obri l'horari (sense interferir amb arrossegar-la). */
  function clicHorari(node, tipus, id) {
    node.classList.add('amb-horari');
    node.addEventListener('click', function (ev) { ev.stopPropagation(); finestraHorari(tipus, id); });
    return node;
  }
  function llunaEl() { var s = A.el('span', { class: 'icona-lluna' }); s.innerHTML = LLUNA_SVG; return s; }
  function files(nom) { return ((A.estat.pestanyes[nom] || {}).files || []).filter(function (f) { return f.Actiu !== false; }); }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function buit(x) { return x === '' || x == null; }
  function pot() { var p = A.estat.permisos || {}; return !!p.espais; }

  /** «1ESO-A:22; 1CMIE:8» → [{g:'1ESO-A', h:22}, …] */
  function llegeixGrups(txt) {
    return String(txt || '').split(';').map(function (x) {
      var m = x.trim().match(/^(.+?)\s*[:=]\s*([\d.,]+)\s*h?$/);
      return m ? { g: m[1].trim(), h: num(m[2]) } : (x.trim() ? { g: x.trim(), h: 0 } : null);
    }).filter(Boolean);
  }
  function escriuGrups(llista) {
    return llista.filter(function (x) { return x.g; }).sort(function (a, b) { return b.h - a.h || a.g.localeCompare(b.g, 'ca', { numeric: true }); })
      .map(function (x) { return x.g + ':' + fmt(x.h).replace(',', '.'); }).join('; ');
  }
  function disponibles(f, t) { var v = f['Disponibles ' + t]; return buit(v) ? DEF[t] : num(v); }
  /* Hores compartides: estones en què, a l'horari real, dos o més grups diferents són alhora al mateix espai.
   * Compten una sola vegada a l'ocupació de l'espai. COMP[espai][torn] = { sh: {grup: hores compartides}, unio: hores } */
  var COMP = {};
  function compDe(f, t) { return (COMP[String(f.ID)] || {})[t] || null; }
  function partsGrup(f, t, g) {                        // {sol, comp} d'un grup a l'espai f
    var c = compDe(f, t), sh = c && c.sh[g.g] ? Math.min(c.sh[g.g], g.h) : 0;
    return { sol: Math.max(0, g.h - sh), comp: sh };
  }
  function ocupades(f, t) {
    var l = llegeixGrups(f['Grups ' + t]), base = l.reduce(function (s, x) { return s + x.h; }, 0), c = compDe(f, t);
    if (!c) return base;
    var sumSh = l.reduce(function (s, x) { return s + partsGrup(f, t, x).comp; }, 0);
    return base - sumSh + Math.min(c.unio, sumSh);
  }
  function hores(min) { return Math.round(min / 55); }           // sessions de 55 min → hores lectives
  function mesura(iv) {                                 // minuts coberts per una llista d'intervals [ini, fi]
    iv = iv.slice().sort(function (a, b) { return a[0] - b[0]; });
    var tot = 0, c = null;
    iv.forEach(function (x) { if (c && x[0] <= c[1]) c[1] = Math.max(c[1], x[1]); else { if (c) tot += c[1] - c[0]; c = x.slice(); } });
    return c ? tot + c[1] - c[0] : tot;
  }
  function intersec(a, b) {
    var out = [];
    a.forEach(function (x) { b.forEach(function (y) { var i = Math.max(x[0], y[0]), j = Math.min(x[1], y[1]); if (j > i) out.push([i, j]); }); });
    return out;
  }
  /** Calcula COMP a partir de l'horari real, només entre els grups que la planificació posa a cada espai i torn. */
  function calculaCompartides(totes) {
    COMP = {};
    if (!window.Horari || !window.Horari.sessionsAula || !window.Assignacio || !A.estat.pestanyes.Blocs) return;
    totes.forEach(function (x) {
      var id = String(x.e.ID), ses = null;
      TORNS.forEach(function (t) {
        var l = llegeixGrups(x.f['Grups ' + t[0]]);
        if (l.length < 2) return;
        if (!ses) { try { ses = window.Horari.sessionsAula(id); } catch (e) { ses = []; } }
        var noms = l.map(function (g) { return g.g; }), perDia = {};
        ses.forEach(function (s) {
          if (noms.indexOf(s.aulaGrup) < 0 || s.ini == null || s.fi == null || !(s.fi > s.ini)) return;
          ((perDia[s.dia] = perDia[s.dia] || {})[s.aulaGrup] = perDia[s.dia][s.aulaGrup] || []).push([s.ini, s.fi]);
        });
        var sh = {}, unio = 0, hi = false;
        Object.keys(perDia).forEach(function (dia) {
          var gs = Object.keys(perDia[dia]), totsComp = [];
          gs.forEach(function (g) {
            var altres = [];
            gs.forEach(function (h) { if (h !== g) altres = altres.concat(perDia[dia][h]); });
            var ii = intersec(perDia[dia][g], altres);
            if (ii.length) { sh[g] = (sh[g] || 0) + mesura(ii); totsComp = totsComp.concat(ii); hi = true; }
          });
          unio += mesura(totsComp);
        });
        if (!hi) return;
        Object.keys(sh).forEach(function (g) { sh[g] = hores(sh[g]); });
        (COMP[id] = COMP[id] || {})[t[0]] = { sh: sh, unio: hores(unio) };
      });
    });
  }
  /** Espais segons l'assignació de mòduls (Blocs): per a cada espai, els grups i les hores que hi han posat els caps.
   *  Mateixa forma que filesEspais(): {e, f} amb f['Grups matí'] = «1CMIE:6; 2CMIE:4»… (només lectura). */
  function llistaEsp(v) { return String(v || '').split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean); }
  function filesAssignacio() {
    FRANGES_ = null;
    var ref = {}, depMod = {}, per = {};
    files(PEST).forEach(function (f) { ref[String(f.ID)] = f; });
    files('Mòduls per grup').forEach(function (m) { depMod[m.Grup + '|' + m['Mòdul']] = String(m.Departament || ''); });
    files('Blocs').forEach(function (b) {
      var g = String(b.Grup || ''); if (!g) return;
      var esps = llistaEsp(b['Espais 1']).concat(b.Modalitat === 'Desdoblament' || b.Modalitat === 'Quadrimestral' ? llistaEsp(b['Espais 2']) : []);
      esps = esps.filter(function (e, i) { return esps.indexOf(e) === i; });
      var torn = tornGrup(g) || 'matí', dep = depMod[g + '|' + b['Mòdul']] || '', sl = slotsBloc(b);
      esps.forEach(function (e) {
        var o = per[e] = per[e] || { 'matí': {}, tarda: {}, dep: { 'matí': {}, tarda: {} }, sl: { 'matí': {}, tarda: {} } };
        var c = o.sl[torn][g] = o.sl[torn][g] || { set: {}, solt: 0 };
        if (sl) Object.keys(sl).forEach(function (k) { c.set[k] = sl[k]; });   // a la mateixa hora només compta una vegada
        else c.solt += num(b.Durada) || 0;                                        // a la safata: la durada
        if (dep) o.dep[torn][dep] = true;
      });
    });
    Object.keys(per).forEach(function (e) {
      TORNS.forEach(function (t) {
        var sg = per[e].sl[t[0]];
        Object.keys(sg).forEach(function (g) { per[e][t[0]][g] = Object.keys(sg[g].set).reduce(function (s, k) { return s + sg[g].set[k]; }, 0) + sg[g].solt; });
      });
    });
    var out = [], vist = {};
    files('Espais').forEach(function (e) {
      var o = per[String(e.ID)];
      if (!o && e['Assignable a classes'] === false) return;
      vist[String(e.ID)] = true;
      out.push({ e: e, f: fila(String(e.ID), o) });
    });
    Object.keys(per).forEach(function (id) { if (!vist[id]) out.push({ e: { ID: id, Nom: '(no és a Espais)', Tipus: '' }, f: fila(id, per[id]) }); });
    function fila(id, o) {
      var r = ref[id] || {}, f = { ID: id, _asg: true, Pupitres: r.Pupitres, 'Disponibles matí': r['Disponibles matí'], 'Disponibles tarda': r['Disponibles tarda'], Observacions: '' };
      TORNS.forEach(function (t) {
        var gs = o ? o[t[0]] : {};
        f['Grups ' + t[0]] = escriuGrups(Object.keys(gs).map(function (g) { return { g: g, h: gs[g] }; }));
        f['Departament ' + t[0]] = o ? Object.keys(o.dep[t[0]]).sort().join(', ') : '';
      });
      return f;
    }
    var ordre = { 'Aula de teoria': 0, 'Taller': 1, 'Laboratori': 2 };
    return out.sort(function (a, b) {
      return ((ordre[a.e.Tipus] == null ? 9 : ordre[a.e.Tipus]) - (ordre[b.e.Tipus] == null ? 9 : ordre[b.e.Tipus])) || String(a.e.ID).localeCompare(String(b.e.ID), 'ca', { numeric: true });
    });
  }
  /** Franges d'un bloc col·locat: {«Dilluns|15:00»: hores} (franges sense encavalcar-se; mitja hora = 0,5 h). null si és a la safata. */
  function minuts(h) { var m = String(h || '').match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
  var FRANGES_ = null;
  function franges() {
    if (!FRANGES_) FRANGES_ = files('Franges horàries').filter(function (f) { return String(f.Actiu).toUpperCase() !== 'FALSE'; })
      .map(function (f) { return [minuts(f.Inici), minuts(f.Final)]; }).filter(function (x) { return x[0] != null && x[1] > x[0]; })
      .sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    return FRANGES_;
  }
  function slotsBloc(b) {
    var a = minuts(b.Inici), z = minuts(b.Final);
    if (!b.Dia || a == null || z == null || z <= a) return null;
    var out = {}, fi = -1, n = 0;
    franges().forEach(function (f) {
      if (f[0] < a || f[1] > z || f[0] < fi) return;
      out[b.Dia + '|' + f[0]] = Math.max(0.5, Math.round((f[1] - f[0]) / 55 * 2) / 2); fi = f[1]; n++;
    });
    if (!n) out[b.Dia + '|' + a] = num(b.Durada) || 1;
    return out;
  }
  /** Aula de teoria de referència de cada grup (la que l'administrador hi ha posat amb més hores): {grup: espai}. Per al motor. */
  function aulesReferencia() {
    var millor = {};
    filesEspais().forEach(function (x) {
      if (!esTeoria(x.e)) return;
      TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) {
        if (!millor[g.g] || g.h > millor[g.g].h) millor[g.g] = { e: String(x.e.ID), h: g.h };
      }); });
    });
    var out = {}; Object.keys(millor).forEach(function (g) { out[g] = millor[g].e; });
    return out;
  }
  function pct(o, d) { return d ? Math.round(o / d * 100) : (o ? 100 : 0); }

  /** Una fila per espai assignable (o amb planificació); els que no tenen fila es creen en desar. */
  function filesEspais() {
    var plan = {};
    files(PEST).forEach(function (f) { plan[String(f.ID)] = f; });
    var out = [];
    files('Espais').forEach(function (e) {
      var f = plan[String(e.ID)];
      if (!f && e['Assignable a classes'] === false) return;
      out.push({ e: e, f: f || { ID: e.ID, _nou: true } });
      delete plan[String(e.ID)];
    });
    Object.keys(plan).forEach(function (id) { out.push({ e: { ID: id, Nom: '(no és a Espais)', Tipus: '' }, f: plan[id] }); });
    var ordre = { 'Aula de teoria': 0, 'Taller': 1, 'Laboratori': 2 };
    return out.sort(function (a, b) {
      return ((ordre[a.e.Tipus] == null ? 9 : ordre[a.e.Tipus]) - (ordre[b.e.Tipus] == null ? 9 : ordre[b.e.Tipus])) || String(a.e.ID).localeCompare(String(b.e.ID), 'ca', { numeric: true });
    });
  }

  function desa(f, canvis, repinta) {
    var p = f._nou
      ? A.api('afegeix', { pestanya: PEST, valors: Object.assign({ ID: f.ID }, canvis) })
      : A.api('desa', { pestanya: PEST, id: f.ID, canvis: canvis });
    return p.then(function (r) {
      if (r && r.fila) {
        var t = A.estat.pestanyes[PEST];
        if (f._nou) { if (t && t.files.indexOf(r.fila) < 0 && !t.files.some(function (x) { return String(x.ID) === String(r.fila.ID); })) t.files.push(r.fila); }
        else A.substitueixFila(PEST, f, r.fila);
      }
      repinta();
    }, function (e) { if (!A.errorSessio(e)) A.toast(e && e.message ? e.message : String(e), 'error'); repinta(); });
  }

  function xipGrup(x, t, f) {
    var p = f ? partsGrup(f, t, x) : { sol: x.h, comp: 0 };
    var txt = !p.comp ? fmt(x.h) + 'h' : (p.sol ? fmt(p.sol) + 'h+(' + fmt(p.comp) + 'h)' : '(' + fmt(p.comp) + 'h)');
    var c = A.color(x.g), s = el('span', { class: 'xip xip-esp', text: x.g + '-' + txt,
      title: x.g + ': ' + fmt(x.h) + ' h a la ' + t + (p.comp ? ' · ' + fmt(p.comp) + ' h compartides amb un altre grup (compten una sola vegada)' : '') });
    s.style.background = c.fons; s.style.color = c.text; s.style.borderColor = c.vora;
    return s;
  }

  function cellaOcup(o, d) {
    var p = pct(o, d);
    return el('td', { class: 'n ocup-esp' + (o > d ? ' sobre' : ''), title: fmt(o) + ' h ocupades de ' + fmt(d) + ' h disponibles' + (o > d ? ' · ⚠ més hores que les disponibles' : '') }, [
      el('span', { text: fmt(o) + '/' + fmt(d) }), el('small', { class: 'pct-esp', text: ' ' + p + '%' }), o > d ? el('span', { class: 'alerta-cela', text: ' ⚠' }) : null]);
  }

  function pinta(arrel, repintaTot) {
    A = window.App;
    var repinta = function () { pinta(arrel, repintaTot); };
    arrel.innerHTML = '';
    var hiHaRef = !!A.estat.pestanyes[PEST];
    var editable = pot() && hiHaRef, totes = filesEspais(), totesAsg = filesAssignacio();
    calculaCompartides(totesAsg); var COMP_ASG = COMP;
    calculaCompartides(totes); var COMP_REF = COMP;
    var deps = {};
    totes.forEach(function (x) { TORNS.forEach(function (t) { String(x.f['Departament ' + t[0]] || '').split(/\s*,\s*/).forEach(function (d) { if (d) deps[d] = true; }); }); });
    var tipusL = {};
    totes.forEach(function (x) { if (x.e.Tipus) tipusL[x.e.Tipus] = true; });

    var cerca = el('input', { type: 'search', class: 'cerca', placeholder: 'Cerca espai, grup o departament…', value: vista.cerca });
    var selT = el('select', {}, [el('option', { value: '', text: 'Tots els tipus' })].concat(Object.keys(tipusL).sort().map(function (t) { return el('option', { value: t, text: t }); })));
    selT.value = vista.tipus;
    var selD = el('select', {}, [el('option', { value: '', text: 'Tots els departaments' })].concat(Object.keys(deps).sort().map(function (d) { return el('option', { value: d, text: d }); })));
    selD.value = vista.dep;
    var cont = el('div', { class: 'gestio-taula' });
    var temps = null;
    cerca.addEventListener('input', function () { clearTimeout(temps); temps = setTimeout(function () { vista.cerca = cerca.value; pintaTaula(); }, 150); });
    selT.addEventListener('change', function () { vista.tipus = selT.value; pintaTaula(); });
    selD.addEventListener('change', function () { vista.dep = selD.value; pintaTaula(); });
    function plegable(clau, titol) {
      var ob = esObert(clau), cos = el('div', { class: 'cos-plegable' });
      var cap = el('h2', { class: 'cap-plegable' + (ob ? ' obert' : '') }, [el('span', { class: 'fletxa', text: ob ? '▾' : '▸' }), ' ' + titol]);
      cos.hidden = !ob;
      cap.addEventListener('click', function () { obert[clau] = !obert[clau]; cos.hidden = !obert[clau]; cap.classList.toggle('obert', obert[clau]); cap.firstChild.textContent = obert[clau] ? '▾' : '▸'; });
      arrel.appendChild(el('div', { class: 'seccio-plegable' }, [cap, cos]));
      return cos;
    }
    var totBar = el('div', { class: 'eines-plantes eines-espais' }, [
      el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▾ Desplega-ho tot' }),
      el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▸ Plega-ho tot' })]);
    totBar.children[0].addEventListener('click', function () { Object.keys(CLAUS).forEach(function (k) { obert[k] = true; }); repinta(); });
    totBar.children[1].addEventListener('click', function () { Object.keys(CLAUS).forEach(function (k) { obert[k] = false; }); repinta(); });
    if (!(A.estat.perfil && A.estat.perfil.sucre)) {          // l'administrador de sucre no es baixa dades
      var bExp = el('button', { type: 'button', class: 'boto boto-secundari petit boto-exporta', text: '⇩ Exporta les tres taules a Google Sheets' });
      bExp.addEventListener('click', function () { exporta(bExp); });
      totBar.appendChild(bExp);
    }
    arrel.appendChild(totBar);
    var cos1 = plegable('dist', 'Ocupació dels espais pels grups introduïts a la pestanya: Assignació de mòduls per part del cap de departament');
    cos1.appendChild(el('div', { class: 'eines-gestio' }, [cerca, selT, selD,
      el('span', { class: 'ajuda', text: 'És el reflex de l\'Assignació de mòduls: les aules i les hores que hi posen els caps de departament (només lectura; per canviar-ho, ves a l\'Assignació de mòduls). Hores disponibles per defecte: matí ' + DEF['matí'] + ' h, tarda ' + DEF.tarda + ' h (sense el dimarts de 15:00 a 17:45).' })]));
    var resum = el('div', { class: 'indicadors' });
    cos1.appendChild(resum);
    cos1.appendChild(cont);
    var cont2 = plegable('grups', 'Aules de teoria de referència pels grups');
    pintaTaula();
    var cont3 = plegable('llistat', 'Ocupació de les Aules de teoria per part dels grups');
    var cont4 = plegable('llistatAsg', 'Espais ocupats per cada grup introduïts a la pestanya: Assignació de mòduls per part del cap de departament');
    if (hiHaRef) { pintaGrups(); pintaLlistat(cont3, totes, 'l:'); }
    else [cont2, cont3].forEach(function (c) { c.appendChild(el('p', { class: 'buit', text: 'Encara no hi ha la pestanya «' + PEST + '» al full d\'aquest curs: l\'administrador hi ha d\'entrar les aules de teoria de referència.' })); });
    pintaLlistat(cont4, totesAsg, 'la:');
    // Ordre: ocupació de les aules de teoria (referència) · aules de teoria de referència · ocupació segons l'assignació · espais de cada grup segons l'assignació
    [cont3, cont2, cos1, cont4].forEach(function (c) { arrel.appendChild(c.parentNode); });

    function pintaTaula() {
      var editable = false;                 // reflex de l'assignació: no s'edita aquí
      COMP = COMP_ASG;
      cont.innerHTML = ''; resum.innerHTML = '';
      var q = A.normalitza(vista.cerca || '');
      var llista = totesAsg.filter(function (x) {
        if (vista.tipus && x.e.Tipus !== vista.tipus) return false;
        if (vista.dep && !TORNS.some(function (t) { return String(x.f['Departament ' + t[0]] || '').split(/\s*,\s*/).indexOf(vista.dep) >= 0; })) return false;
        if (q && A.normalitza([x.e.ID, x.e.Nom, x.e.Tipus, x.f['Departament matí'], x.f['Departament tarda'], x.f['Grups matí'], x.f['Grups tarda'], x.f.Observacions].join(' ')).indexOf(q) < 0) return false;
        return true;
      });
      var t = el('table', { class: 'taula-gestio taula-esp' });
      t.appendChild(el('thead', {}, [
        el('tr', {}, [el('th', { rowspan: '2', text: 'Espai  ·  pupitres  ·  nom' }),
          el('th', { colspan: '3', class: 'torn-mati titol-torn ini-torn fi-torn' }, [el('span', { class: 'icona-sol', text: '☀\uFE0E' }), ' Matí ', el('span', { class: 'icona-sol', text: '☀\uFE0E' })]), el('th', { colspan: '3', class: 'torn-tarda titol-torn ini-torn fi-torn' }, [llunaEl(), ' Tarda ', llunaEl()]),
          el('th', { rowspan: '2', text: 'Tot el dia' }), el('th', { rowspan: '2', text: 'Observacions' })]),
        el('tr', {}, [el('th', { class: 'torn-mati ini-torn', text: 'Departament' }), el('th', { class: 'torn-mati punts', text: 'Grups' }), el('th', { class: 'torn-mati fi-torn', text: 'Ocupació' }),
          el('th', { class: 'torn-tarda ini-torn', text: 'Departament' }), el('th', { class: 'torn-tarda punts', text: 'Grups' }), el('th', { class: 'torn-tarda fi-torn', text: 'Ocupació' })])]));
      var cos = el('tbody'), tot = { 'matí': [0, 0], tarda: [0, 0] }, tipusAnt = null, obT = true;
      var filtrant = !!(vista.cerca || vista.tipus || vista.dep);   // amb un filtre posat, es veu tot
      llista.forEach(function (x) {
        var f = x.f, e = x.e;
        if (e.Tipus !== tipusAnt) {
          tipusAnt = e.Tipus;
          var claut = 'd:' + (e.Tipus || 'Altres'), nT = llista.filter(function (y) { return y.e.Tipus === e.Tipus; }).length;
          obT = filtrant || esObert(claut);
          var capT = el('tr', { class: 'fila-seccio plegable-d' }, [el('td', { colspan: '9' }, [el('span', { class: 'fletxa', text: obT ? '▾' : '▸' }), ' ' + (e.Tipus || 'Altres'),
            el('span', { class: 'suau', text: ' · ' + nT + ' espais' })])]);
          if (!filtrant) capT.addEventListener('click', (function (k) { return function () { obert[k] = !obert[k]; pintaTaula(); }; })(claut));
          cos.appendChild(capT);
        }
        // «A003b - 33P - Aula CNC»: codi i pupitres en lletra d'amplada fixa perquè quedin alineats
        var id = String(e.ID), pup = buit(f.Pupitres) ? '' : fmt(num(f.Pupitres)) + 'P';
        // «B013 - 33P - Aula de Teoria» · sense pupitres: «B005 ─────── Aula d'acollida» (línia contínua)
        var mig = pup ? ' - ' + (pup.length < 3 ? ' ' : '') + pup + ' - ' : ' ' + '───────' + ' ';
        var nomTd = el('td', { class: 'nom nom-esp' }, [el('span', { class: 'codi-esp' }, [el('span', { class: 'id-esp', text: id }), mig]), el('span', { text: e.Nom || '' })]);
        var tr = el('tr', { class: editable ? 'clicable' : null }, [nomTd]);
        TORNS.forEach(function (tt) {
          var k = tt[0], o = ocupades(f, k), d = disponibles(f, k);
          tot[k][0] += o; tot[k][1] += d;
          tr.appendChild(el('td', { class: 'dep-esp ini-torn', text: f['Departament ' + k] || '' }));
          var gtd = el('td', { class: 'grups-esp punts' });
          llegeixGrups(f['Grups ' + k]).forEach(function (g) {
            var c = xipGrup(g, k, f);
            clicHorari(c, 'grup', g.g);
            if (editable) {
              c.draggable = true; c.classList.add('arrossegable');
              c.addEventListener('dragstart', function (ev) { arrossega = { id: e.ID, torn: k, g: g.g }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', g.g); });
              c.addEventListener('dragend', function () { arrossega = null; Array.prototype.forEach.call(document.querySelectorAll('.drop-esp'), function (n) { n.classList.remove('drop-esp'); }); });
              c.addEventListener('click', function (ev) { ev.stopPropagation(); });
            }
            gtd.appendChild(c);
          });
          if (editable) {
            gtd.addEventListener('dragover', function (ev) {
              if (!arrossega || arrossega.torn !== k || arrossega.id === e.ID || !tornOk(arrossega.g, k)) return;
              ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; gtd.classList.add('drop-esp');
            });
            gtd.addEventListener('dragleave', function () { gtd.classList.remove('drop-esp'); });
            gtd.addEventListener('drop', function (ev) {
              ev.preventDefault(); gtd.classList.remove('drop-esp');
              var m = arrossega; arrossega = null;
              if (!m || m.torn !== k || m.id === e.ID) return;
              mouGrup(m, x, k);
            });
          }
          tr.appendChild(gtd);
          var co = cellaOcup(o, d); co.classList.add('fi-torn');
          tr.appendChild(co);
        });
        var od = ocupades(f, 'matí') + ocupades(f, 'tarda'), dd = disponibles(f, 'matí') + disponibles(f, 'tarda');
        tr.appendChild(cellaOcup(od, dd));
        tr.appendChild(el('td', { class: 'suau', text: f.Observacions || '' }));
        if (editable) tr.addEventListener('click', function () { editor(x); });
        if (obT) cos.appendChild(tr);
      });
      var tm = tot['matí'], tta = tot.tarda;
      var c1 = cellaOcup(tm[0], tm[1]), c2 = cellaOcup(tta[0], tta[1]); c1.classList.add('fi-torn'); c2.classList.add('fi-torn');
      cos.appendChild(el('tr', { class: 'fila-total' }, [el('td', { text: 'Total (' + llista.length + ' espais)' }),
        el('td', { class: 'ini-torn' }), el('td', { class: 'punts' }), c1, el('td', { class: 'ini-torn' }), el('td', { class: 'punts' }), c2, cellaOcup(tm[0] + tta[0], tm[1] + tta[1]), el('td')]));
      t.appendChild(cos);
      cont.appendChild(t);
      [['Matí', tm], ['Tarda', tta], ['Tot el dia', [tm[0] + tta[0], tm[1] + tta[1]]]].forEach(function (r) {
        resum.appendChild(el('div', { class: 'indicador ' + (r[1][0] > r[1][1] ? 'no' : 'ok') }, [el('span', { class: 'valor', text: pct(r[1][0], r[1][1]) + ' %' }),
          el('span', { class: 'text', text: r[0] + ': ' + fmt(r[1][0]) + ' de ' + fmt(r[1][1]) + ' h ocupades' })]));
      });
    }

    /* ---------- Exportació de les tres taules a un full de Google (una pestanya per taula, amb colors) ---------- */
    function exporta(boto) {
      var dosH = function (h) { var n = Math.round(h * 100) / 100; return (n < 10 ? '0' : '') + String(n).replace('.', ',') + 'h'; };
      var hex = function (c) {                       // 'hsl(h,s%,l%)' o '#rrggbb' → '#rrggbb'
        if (!c) return null;
        if (c.charAt(0) === '#') return c;
        var m = /hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)/.exec(c);
        if (!m) return null;
        var h = +m[1] / 360, s = +m[2] / 100, l = +m[3] / 100;
        var f = function (n) { var k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); var v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return ('0' + Math.round(v * 255).toString(16)).slice(-2); };
        return '#' + f(0) + f(8) + f(4);
      };
      var colTipus = function (e) { return COL_TIPUS[tipusDe(e)[0]] || COL_TIPUS.Altres; };
      var grisSec = '#e8ecf3', grisCap = '#d9dee8', grocTeo = '#fde2a4', blauTall = '#d4ebfb';
      var txtGrup = function (f, t, g, sep) {
        var p = partsGrup(f, t, g);
        return g.g + sep + (!p.comp ? dosH(g.h) : (p.sol ? dosH(p.sol) + '+(' + dosH(p.comp) + ')' : '(' + dosH(p.comp) + ')'));
      };
      /** Full: matriu de valors + matriu de fons + matriu de color de lletra + files en negreta. */
      function nouFull(nom) { return { nom: nom, files: [], fons: [], lletra: [], negreta: [], ample: 0 }; }
      function afegeix(fl, cel, opc) {               // cel: [{v, fons, lletra}] o valors
        opc = opc || {};
        var r = [], fo = [], ll = [];
        cel.forEach(function (c) {
          var o = (c && typeof c === 'object') ? c : { v: c };
          r.push(o.v == null ? '' : o.v); fo.push(o.fons || opc.fons || null); ll.push(o.lletra || null);
        });
        fl.files.push(r); fl.fons.push(fo); fl.lletra.push(ll);
        if (opc.negreta) fl.negreta.push(fl.files.length);
        fl.ample = Math.max(fl.ample, r.length);
      }
      function cGrup(text, g) { var c = A.color(g); return { v: text, fons: hex(c.fons), lletra: hex(c.text) }; }

      // 1. Distribució d'espai
      var f1 = nouFull('Distribució d\'espai');
      afegeix(f1, ['Espai', 'Pupitres', 'Nom', 'Tipus', 'Departament matí', 'Grups matí', 'Ocupació matí', '% matí',
        'Departament tarda', 'Grups tarda', 'Ocupació tarda', '% tarda', '% tot el dia', 'Observacions'], { negreta: true, fons: grisCap });
      var tAnt = null;
      totes.forEach(function (x) {
        var e = x.e, f = x.f;
        if (e.Tipus !== tAnt) { tAnt = e.Tipus; afegeix(f1, [e.Tipus || 'Altres'], { negreta: true, fons: grisSec }); }
        var om = ocupades(f, 'matí'), dm = disponibles(f, 'matí'), ot = ocupades(f, 'tarda'), dt = disponibles(f, 'tarda');
        var pc = function (o, d) { return { v: pct(o, d) + '%', fons: o > d ? '#f8c9c4' : null }; };
        afegeix(f1, [{ v: e.ID, fons: colTipus(e) }, buit(f.Pupitres) ? '' : num(f.Pupitres), e.Nom || '', tipusDe(e).join(' + '),
          f['Departament matí'] || '', llegeixGrups(f['Grups matí']).map(function (g) { return txtGrup(f, 'matí', g, '-'); }).join(', '), dosH(om) + '/' + dosH(dm), pc(om, dm),
          f['Departament tarda'] || '', llegeixGrups(f['Grups tarda']).map(function (g) { return txtGrup(f, 'tarda', g, '-'); }).join(', '), dosH(ot) + '/' + dosH(dt), pc(ot, dt),
          pct(om + ot, dm + dt) + '%', f.Observacions || '']);
      });

      // 2. Grups i aules de teoria (per plantes): [grups de matí] · espai · hores · [grups de tarda]
      var ORDRE = ['B0', 'B1', 'B2', 'E0', 'E3', 'E4', 'A0', 'A1', 'A2', 'C0', 'C1', 'C2', 'F0', 'L0', 'P0', 'T0'];
      var planta = function (x) { return String(x.e.ID).slice(0, 2).toUpperCase(); };
      var perHores = function (a, b) { return b.h - a.h || a.g.localeCompare(b.g, 'ca', { numeric: true }); };
      var maxM = 1, maxT = 1;
      totes.forEach(function (x) { maxM = Math.max(maxM, llegeixGrups(x.f['Grups matí']).length); maxT = Math.max(maxT, llegeixGrups(x.f['Grups tarda']).length); });
      var f2 = nouFull('Grups i aules de teoria');
      var cap2 = [];
      for (var i = 0; i < maxM; i++) cap2.push(i === maxM - 1 ? '☀ Matí' : '');
      cap2 = cap2.concat(['Espai', '☀ Matí', '☾ Tarda', 'Tipus']);
      for (i = 0; i < maxT; i++) cap2.push(i === 0 ? '☾ Tarda' : '');
      afegeix(f2, cap2, { negreta: true, fons: grisCap });
      var perPlanta = {};
      totes.forEach(function (x) { (perPlanta[planta(x)] = perPlanta[planta(x)] || []).push(x); });
      ORDRE.filter(function (p) { return perPlanta[p]; }).concat(Object.keys(perPlanta).filter(function (p) { return ORDRE.indexOf(p) < 0; }).sort()).forEach(function (p) {
        var l = perPlanta[p].slice().sort(function (a, b) { return String(a.e.ID).localeCompare(String(b.e.ID), 'ca', { numeric: true }); });
        var om = 0, dm = 0, ot = 0, dt = 0;
        l.forEach(function (x) { om += ocupades(x.f, 'matí'); dm += disponibles(x.f, 'matí'); ot += ocupades(x.f, 'tarda'); dt += disponibles(x.f, 'tarda'); });
        var sec = [];
        for (var k = 0; k < maxM; k++) sec.push(k === 0 ? 'Planta ' + p + ' · ' + l.length + ' espais' : '');
        afegeix(f2, sec.concat(['', dosH(om) + '/' + dosH(dm), dosH(ot) + '/' + dosH(dt)]), { negreta: true, fons: grisSec });
        l.forEach(function (x) {
          var gm = llegeixGrups(x.f['Grups matí']).sort(perHores), gt = llegeixGrups(x.f['Grups tarda']).sort(perHores);
          var r = [];
          for (var k = 0; k < maxM - gm.length; k++) r.push('');
          gm.slice().reverse().forEach(function (g) { r.push(cGrup(txtGrup(x.f, 'matí', g, ':'), g.g)); });   // el de més hores, tocant l'espai
          var fe = colTipus(x.e);
          r.push({ v: x.e.ID, fons: fe }, { v: dosH(ocupades(x.f, 'matí')) + '/' + dosH(disponibles(x.f, 'matí')), fons: fe },
            { v: dosH(ocupades(x.f, 'tarda')) + '/' + dosH(disponibles(x.f, 'tarda')), fons: fe }, { v: tipusDe(x.e).join(' + '), fons: fe });
          gt.forEach(function (g) { r.push(cGrup(txtGrup(x.f, 'tarda', g, ':'), g.g)); });
          afegeix(f2, r);
        });
      });
      var teGrup = {};
      totes.forEach(function (x) { if (esTeoria(x.e)) TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) { teGrup[g.g] = true; }); }); });
      var pend = grupsActius().filter(function (g) { return !teGrup[String(g.ID)]; });
      if (pend.length) {
        afegeix(f2, ['Pendents d\'assignar aula de teoria · ' + pend.length + ' grups'], { negreta: true, fons: '#fdf3e1' });
        pend.forEach(function (g) {
          var id = String(g.ID), tarda = tornGrup(id) === 'tarda', r = [];
          for (var k = 0; k < maxM - 1; k++) r.push('');
          r.push(tarda ? '' : cGrup(id, id), 'Pendent', '', '', '');
          if (tarda) r.push(cGrup(id, id));
          afegeix(f2, r);
        });
      }

      // 3. Aules de cada grup
      var SECCIONS = [['ESO', 'ESO'], ['BAT', 'Batxillerat'], ['CFGB', 'Cicles de grau bàsic'], ['PFI', 'PFI'], ['IFE', 'IFE'],
        ['CFGM', 'Cicles mitjans'], ['CFGS', 'Cicles superiors'], ['CE', 'Curs d\'especialització'], ['', 'Altres grups']];
      var ens = {};
      files('Cicles').forEach(function (c) { ens[String(c.ID)] = String(c.Ensenyament || ''); });
      var seccioDe = function (g) { var s = ens[String(g.Cicle)] || ''; return SECCIONS.some(function (x) { return x[0] === s; }) ? s : ''; };
      var per = {};
      totes.forEach(function (x) {
        var teo = String(x.e.Tipus || '') === 'Aula de teoria';
        TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) {
          var o = per[g.g] = per[g.g] || { teoria: [], altres: [] }; (teo ? o.teoria : o.altres).push({ x: x, torn: t[0], g: g });
        }); });
      });
      var maxTe = 1, maxAl = 1;
      Object.keys(per).forEach(function (g) { maxTe = Math.max(maxTe, per[g].teoria.length); maxAl = Math.max(maxAl, per[g].altres.length); });
      var hp = function (r) { var p = partsGrup(r.x.f, r.torn, r.g); return p.sol + p.comp; };
      var ordre = function (a, b) {
        a = String(a); b = String(b);
        if (a.slice(0, 4) !== b.slice(0, 4)) return a.localeCompare(b, 'ca', { numeric: true });
        return (a.indexOf('-') >= 0 ? 0 : 1) - (b.indexOf('-') >= 0 ? 0 : 1) || a.localeCompare(b, 'ca', { numeric: true });
      };
      var f3 = nouFull('Aules de cada grup');
      var cap3 = ['Grup', 'Torn', { v: 'Hores teoria', fons: grocTeo }];
      for (i = 0; i < maxTe; i++) cap3.push({ v: i === 0 ? 'Aules de teoria' : '', fons: grocTeo });
      cap3.push({ v: 'Hores tallers i labs', fons: blauTall });
      for (i = 0; i < maxAl; i++) cap3.push({ v: i === 0 ? 'Tallers i laboratoris' : '', fons: blauTall });
      cap3.push('Total');
      afegeix(f3, cap3, { negreta: true, fons: grisCap });
      var grups = grupsActius();
      SECCIONS.forEach(function (sec) {
        var l = grups.filter(function (g) { return seccioDe(g) === sec[0]; }).sort(function (a, b) { return ordre(a.ID, b.ID); });
        if (!l.length) return;
        var tot = { teoria: { 'matí': 0, tarda: 0 }, altres: { 'matí': 0, tarda: 0 } };
        l.forEach(function (g) { var o = per[String(g.ID)]; if (o) ['teoria', 'altres'].forEach(function (k) { o[k].forEach(function (r) { tot[k][r.torn] += hp(r); }); }); });
        var s = [sec[1], l.length + (l.length === 1 ? ' grup' : ' grups'), { v: '☀ ' + dosH(tot.teoria['matí']) + ' · ☾ ' + dosH(tot.teoria.tarda), fons: grocTeo }];
        for (var k = 0; k < maxTe; k++) s.push({ v: '', fons: grocTeo });
        s.push({ v: '☀ ' + dosH(tot.altres['matí']) + ' · ☾ ' + dosH(tot.altres.tarda), fons: blauTall });
        for (k = 0; k < maxAl; k++) s.push({ v: '', fons: blauTall });
        s.push(dosH(tot.teoria['matí'] + tot.teoria.tarda + tot.altres['matí'] + tot.altres.tarda));
        afegeix(f3, s, { negreta: true, fons: grisSec });
        l.forEach(function (g) {
          var id = String(g.ID), o = per[id] || { teoria: [], altres: [] };
          var sense = !o.teoria.length ? '#fff4e2' : null;
          var r = [cGrup(id, id), { v: tornGrup(id) === 'tarda' ? '☾' : '☀', fons: sense }];
          var cel = function (llista, max, h) {
            r.push({ v: h ? dosH(h) : '', fons: sense });
            llista.sort(function (a, b) { return b.g.h - a.g.h; }).forEach(function (q) { r.push({ v: txtGrup(q.x.f, q.torn, q.g, ':').replace(/^[^:]*:/, '') + ':' + q.x.e.ID, fons: colTipus(q.x.e) }); });
            for (var k = llista.length; k < max; k++) r.push({ v: '', fons: sense });
          };
          var ht = o.teoria.reduce(function (s, q) { return s + hp(q); }, 0), ha = o.altres.reduce(function (s, q) { return s + hp(q); }, 0);
          cel(o.teoria, maxTe, ht); cel(o.altres, maxAl, ha);
          r.push({ v: dosH(ht + ha), fons: sense });
          afegeix(f3, r);
        });
      });

      boto.disabled = true;
      var txt = boto.textContent; boto.textContent = 'Creant el full…';
      f2.centra = true; f3.centra = true;
      A.api('exportaEspais', { fulls: [f3, f2, f1] }).then(function (res) {
        boto.disabled = false; boto.textContent = txt;
        A.toast('Full creat i compartit amb tu', 'ok');
        var w = window.open(res.url, '_blank');
        if (!w) {
          var fons = el('div', { class: 'modal-fons' }), ok = el('button', { type: 'button', class: 'boto', text: 'D\'acord' });
          ok.addEventListener('click', function () { fons.remove(); });
          fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: 'Full exportat' }),
            el('p', {}, [el('a', { href: res.url, target: '_blank', rel: 'noopener', text: 'Obre el full de Google' })]), el('div', { class: 'accions' }, [ok])]));
          document.body.appendChild(fons);
        }
      }).catch(function (e) {
        boto.disabled = false; boto.textContent = txt;
        if (!A.errorSessio(e)) A.toast(e.message, 'error');
      });
    }

    /* ---------- Bloc 3: llistat de grups amb les hores a cada espai (teoria | tallers i laboratoris). Només lectura. ---------- */
    function pintaLlistat(cont3, totes, pref) {
      COMP = totes === totesAsg ? COMP_ASG : COMP_REF;
      var refaLl = function () { pintaLlistat(cont3, totes, pref); };
      cont3.innerHTML = '';
      var SECCIONS = [['ESO', 'ESO'], ['BAT', 'Batxillerat'], ['CFGB', 'Cicles de grau bàsic'], ['PFI', 'PFI'], ['IFE', 'IFE'],
        ['CFGM', 'Cicles mitjans'], ['CFGS', 'Cicles superiors'], ['CE', 'Curs d\'especialització'], ['', 'Altres grups']];
      var dos = function (h) { var n = Math.round(h * 100) / 100; return (n < 10 ? '0' : '') + String(n).replace('.', ',') + 'h'; };
      var ens = {};
      files('Cicles').forEach(function (c) { ens[String(c.ID)] = String(c.Ensenyament || ''); });
      var seccioDe = function (g) {
        var s = ens[String(g.Cicle)] || '';
        return SECCIONS.some(function (x) { return x[0] === s; }) ? s : '';
      };
      // grup → { teoria: [{x, torn, g}], altres: [...] }
      var per = {};
      totes.forEach(function (x) {
        var teo = String(x.e.Tipus || '') === 'Aula de teoria';
        TORNS.forEach(function (t) {
          llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) {
            var o = per[g.g] = per[g.g] || { teoria: [], altres: [] };
            (teo ? o.teoria : o.altres).push({ x: x, torn: t[0], g: g });
          });
        });
      });
      var ordre = function (a, b) {                          // mateix curs: primer els grups de modalitat (1BAT-CT), després les optatives
        a = String(a); b = String(b);
        if (a.slice(0, 4) !== b.slice(0, 4)) return a.localeCompare(b, 'ca', { numeric: true });
        return (a.indexOf('-') >= 0 ? 0 : 1) - (b.indexOf('-') >= 0 ? 0 : 1) || a.localeCompare(b, 'ca', { numeric: true });
      };
      function pastilles(l) {
        var cel = el('td', { class: 'esp-llistat' });
        if (!l.length) { cel.appendChild(el('span', { class: 'suau', text: '—' })); return cel; }
        l.sort(function (a, b) { return b.g.h - a.g.h || String(a.x.e.ID).localeCompare(String(b.x.e.ID), 'ca', { numeric: true }); });
        l.forEach(function (r) {
          var p = partsGrup(r.x.f, r.torn, r.g);
          var h = !p.comp ? dos(r.g.h) : (p.sol ? dos(p.sol) + '+(' + dos(p.comp) + ')' : '(' + dos(p.comp) + ')');
          var tip = tipusDe(r.x.e);
          cel.appendChild(clicHorari(el('span', { class: 'xip-llistat', style: fonsTipus(tip),
            title: r.x.e.ID + ' · ' + (r.x.e.Nom || '') + ' · ' + tip.join(' + ') + ' · ' + r.torn + (p.comp ? ' · ' + fmt(p.comp) + ' h compartides amb un altre grup' : '') },
            [h + ':', el('strong', { text: r.x.e.ID })]), 'aula', r.x.e.ID));
        });
        return cel;
      }
      var suma = function (l) { return l.reduce(function (s, r) { var p = partsGrup(r.x.f, r.torn, r.g); return s + p.sol + p.comp; }, 0); };

      var taula = el('table', { class: 'taula-llistat-esp' });
      taula.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: 'Grup' }), el('th', { text: 'Torn' }),
        el('th', { colspan: '2', class: 't-teoria-cap', text: 'Aules de teoria' }), el('th', { colspan: '2', class: 't-taller-cap', text: 'Tallers i laboratoris' }), el('th', { text: 'Total' })])]));
      var cos = el('tbody');
      var grups = grupsActius();
      SECCIONS.forEach(function (sec) {
        var l = grups.filter(function (g) { return seccioDe(g) === sec[0]; }).sort(function (a, b) { return ordre(a.ID, b.ID); });
        if (!l.length) return;
        var clau = pref + sec[0], ob = esObert(clau);
        var tot = { teoria: { 'matí': 0, tarda: 0 }, altres: { 'matí': 0, tarda: 0 } };
        l.forEach(function (g) {
          var o = per[String(g.ID)]; if (!o) return;
          ['teoria', 'altres'].forEach(function (k) { o[k].forEach(function (r) { var p = partsGrup(r.x.f, r.torn, r.g); tot[k][r.torn] += p.sol + p.comp; }); });
        });
        var sol = function () { return el('span', { class: 'icona-sol', text: '☀\uFE0E' }); };
        var sumes = function (k, cls) {
          var n = function (h) { return el('span', { class: 'num-seccio', text: dos(h) }); };
          return el('td', { colspan: '2', class: 'suma-seccio ' + cls }, [sol(), n(tot[k]['matí']), el('span', { class: 'punt-seccio', text: '·' }), llunaEl(), n(tot[k].tarda)]);
        };
        var cap = el('tr', { class: 'fila-seccio plegable-l' + (ob ? ' obert' : '') }, [
          el('td', { colspan: '2', class: 'nom-seccio' }, [el('div', { class: 'nom-seccio-in' }, [el('span', {}, [el('span', { class: 'fletxa', text: ob ? '▾' : '▸' }), ' ' + sec[1]]),
            el('span', { class: 'n-grups', text: l.length + (l.length === 1 ? ' grup' : ' grups') })])]),
          sumes('teoria', 's-teoria'), sumes('altres', 's-taller'),
          el('td', { class: 'hores-llistat total', text: dos(tot.teoria['matí'] + tot.teoria.tarda + tot.altres['matí'] + tot.altres.tarda) })]);
        cap.addEventListener('click', function () { obert[clau] = !ob; refaLl(); });
        cos.appendChild(cap);
        if (!ob) return;
        l.forEach(function (g) {
          var id = String(g.ID), o = per[id] || { teoria: [], altres: [] }, c = A.color(id);
          var xg = el('span', { class: 'xip-g', text: id }); xg.style.background = c.fons; xg.style.color = c.text; xg.style.borderColor = c.vora;
          clicHorari(xg, 'grup', id);
          var ht = suma(o.teoria), ha = suma(o.altres);
          var torn = /tarda/i.test(String(g.Torn || '')) ? 'tarda' : 'matí';
          var editaRef = totes !== totesAsg && editable;          // l'administrador entra aquí l'aula de teoria de referència de cada grup
          var trG = el('tr', { class: (!o.teoria.length ? 'sense-teoria' : '') + (editaRef ? ' clicable' : ''), title: editaRef ? 'Clica per triar l\'aula de teoria de referència de ' + id : null }, [
            el('td', {}, [xg]),
            el('td', { class: 'torn-llistat' }, [torn === 'tarda' ? llunaEl() : el('span', { class: 'icona-sol', text: '☀\uFE0E' })]),
            el('td', { class: 'hores-llistat', text: ht ? dos(ht) : '' }), pastilles(o.teoria),
            el('td', { class: 'hores-llistat', text: ha ? dos(ha) : '' }), pastilles(o.altres),
            el('td', { class: 'hores-llistat total', text: dos(ht + ha) })]);
          if (editaRef) trG.addEventListener('click', function () { editaReferencia(id, torn, o.teoria[0] || null); });
          cos.appendChild(trG);
        });
      });
      taula.appendChild(cos);
      var eines = el('div', { class: 'eines-plantes' }, [
        el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▾ Desplega-ho tot' }),
        el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▸ Plega-ho tot' })]);
      eines.children[0].addEventListener('click', function () { SECCIONS.forEach(function (x) { obert[pref + x[0]] = true; }); refaLl(); });
      eines.children[1].addEventListener('click', function () { SECCIONS.forEach(function (x) { obert[pref + x[0]] = false; }); refaLl(); });
      cont3.appendChild(eines);
      cont3.appendChild(el('p', { class: 'ajuda', text: (totes === totesAsg ? 'Hores de cada grup a cada espai, segons l\'Assignació de mòduls dels caps de departament.' : (editable ? 'Clica un grup per triar-ne l\'aula de teoria de referència i les hores aproximades d\'ús (el motor la fa servir quan un mòdul no té aula). ' : '') + 'L\'apartat de sota mostra el mateix, aula per aula.') + ' Entre parèntesis, hores compartides amb un altre grup al mateix espai i hora. Les aules de teoria amb doble ús compten com a aula de teoria. Els grups sense cap aula de teoria surten amb fons ataronjat.' }));
      cont3.appendChild(taula);
    }

    /** Tria (o canvia) l'aula de teoria de referència d'un grup i les hores aproximades d'ús. */
    function editaReferencia(g, torn, actual) {
      var aules = totes.filter(function (x) { return esTeoria(x.e); });
      var sel = el('select', {}, [el('option', { value: '', text: '— Sense aula de teoria —' })].concat(aules.map(function (x) {
        return el('option', { value: String(x.e.ID), text: x.e.ID + (x.e.Nom ? ' · ' + x.e.Nom : '') + ' (' + fmt(ocupades(x.f, torn)) + '/' + fmt(disponibles(x.f, torn)) + ' h ' + torn + ')' });
      })));
      sel.value = actual ? String(actual.x.e.ID) : '';
      var hores = el('input', { type: 'number', min: '0', max: '40', step: '0.5', value: actual ? String(actual.g.h) : '', style: 'width:80px' });
      var fons = el('div', { class: 'modal-fons' }), ok = el('button', { type: 'button', class: 'boto', text: '💾 Desa' }), no = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
      function surt() { if (fons.parentNode) fons.parentNode.removeChild(fons); }
      no.addEventListener('click', surt);
      ok.addEventListener('click', function () {
        var nova = sel.value, h = num(hores.value);
        if (nova && !(h > 0)) { A.toast('Posa les hores aproximades d\'ús.', 'error'); return; }
        surt();
        // Treu el grup de les aules de teoria on era (aquest torn) i el posa a la nova
        var canvis = [];
        totes.forEach(function (x) {
          if (!esTeoria(x.e)) return;
          var l = llegeixGrups(x.f['Grups ' + torn]), hi = l.some(function (y) { return y.g === g; });
          var noms = l.filter(function (y) { return y.g !== g; });
          if (String(x.e.ID) === nova) noms.push({ g: g, h: h });
          else if (!hi) return;
          var c = {}; c['Grups ' + torn] = escriuGrups(noms); canvis.push([x.f, c]);
        });
        (function seg(i) {
          if (i >= canvis.length) { A.toast(nova ? g + ': aula de teoria ' + nova : g + ': sense aula de teoria', 'ok'); repinta(); return; }
          desa(canvis[i][0], canvis[i][1], function () { seg(i + 1); });
        })(0);
      });
      fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: '🏫 Aula de teoria de referència · ' + g }),
        el('p', { class: 'ajuda', text: 'Torn: ' + torn + '. El motor la fa servir quan un mòdul del grup no té cap aula posada a l\'Assignació de mòduls.' }),
        el('label', { class: 'camp' }, [el('span', { text: 'Aula de teoria' }), sel]),
        el('label', { class: 'camp' }, [el('span', { text: 'Hores aproximades d\'ús' }), hores]),
        el('div', { class: 'accions' }, [no, el('span', { class: 'espai' }), ok])]));
      document.body.appendChild(fons);
    }

    /* ---------- Bloc 2: grups i aules de teoria, per plantes (fila = [grups de matí] · espai · [grups de tarda]) ---------- */
    function pintaGrups() {
      var editable = false;                 // reflex de l'apartat de dalt (aules de teoria de referència): només lectura
      COMP = COMP_REF;
      cont2.innerHTML = '';
      var ORDRE = ['B0', 'B1', 'B2', 'E0', 'E3', 'E4', 'A0', 'A1', 'A2', 'C0', 'C1', 'C2', 'F0', 'L0', 'P0', 'T0'];
      var dos = function (h) { var n = Math.round(h * 100) / 100; return (n < 10 ? '0' : '') + String(n).replace('.', ',') + 'h'; };
      var sol = function () { return el('span', { class: 'icona-sol', text: '☀\uFE0E' }); };
      var perHores = function (a, b) { return b.h - a.h || a.g.localeCompare(b.g, 'ca', { numeric: true }); };
      var planta = function (x) { return String(x.e.ID).slice(0, 2).toUpperCase(); };

      // Plantes en l'ordre demanat (les que no hi són, al final)
      var perPlanta = {};
      totes.forEach(function (x) { (perPlanta[planta(x)] = perPlanta[planta(x)] || []).push(x); });
      var plantes = ORDRE.filter(function (p) { return perPlanta[p]; })
        .concat(Object.keys(perPlanta).filter(function (p) { return ORDRE.indexOf(p) < 0; }).sort());

      // Grups sense cap aula de teoria
      var teGrup = {};
      totes.forEach(function (x) { if (esTeoria(x.e)) TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) { teGrup[g.g] = true; }); }); });
      var pendents = grupsActius().map(function (g) { return String(g.ID); }).filter(function (g) { return !teGrup[g]; })
        .sort(function (a, b) { return a.localeCompare(b, 'ca', { numeric: true }); });

      var eines = el('div', { class: 'eines-plantes' }, [
        el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▾ Desplega-ho tot' }),
        el('button', { type: 'button', class: 'boto boto-secundari petit', text: '▸ Plega-ho tot' }),
        el('span', { class: 'llegenda-esp' }, [el('span', { class: 'mostra t-teoria' }), ' Aula de teoria ', el('span', { class: 'mostra t-taller' }), ' Taller ',
          el('span', { class: 'mostra t-lab' }), ' Laboratori ', el('span', { class: 'mostra', style: fonsTipus(['Aula de teoria', 'Taller']) }), ' Dos usos']),
        el('span', { class: 'ajuda', text: editable ? 'Arrossega un grup a un altre espai del seu torn (per canviar-lo de torn, ves a la pestanya Grups). Arrossega un espai sobre un altre per intercanviar-ne els grups.' : 'Només lectura.' })]);
      eines.children[0].addEventListener('click', function () { plantes.concat(['_pend']).forEach(function (p) { obert['p:' + p] = true; }); pintaGrups(); });
      eines.children[1].addEventListener('click', function () { plantes.concat(['_pend']).forEach(function (p) { obert['p:' + p] = false; }); pintaGrups(); });
      cont2.appendChild(eines);

      var taula = el('div', { class: 'taula-plantes' });
      taula.appendChild(el('div', { class: 'cap-plantes' }, [el('div', { class: 'titol-torn-g' }, [sol(), ' Matí ', sol()]), el('div', { class: 'titol-seccio-g', text: 'Espai' }),
        el('div', { class: 'titol-torn-g' }, [llunaEl(), ' Tarda ', llunaEl()])]));

      plantes.forEach(function (p) {
        var llista = perPlanta[p].slice().sort(function (a, b) { return String(a.e.ID).localeCompare(String(b.e.ID), 'ca', { numeric: true }); });
        var om = 0, dm = 0, ot = 0, dt = 0;
        llista.forEach(function (x) { om += ocupades(x.f, 'matí'); dm += disponibles(x.f, 'matí'); ot += ocupades(x.f, 'tarda'); dt += disponibles(x.f, 'tarda'); });
        var ob = esObert('p:' + p);
        var cap = el('div', { class: 'cap-planta' + (ob ? ' obert' : '') }, [
          el('span', { class: 'fletxa', text: ob ? '▾' : '▸' }), el('strong', { text: p }), el('span', { class: 'suau', text: ' · ' + llista.length + ' espais' }),
          el('span', { class: 'hores-planta' }, [sol(), ' ' + dos(om) + '/' + dos(dm) + '   ', llunaEl(), ' ' + dos(ot) + '/' + dos(dt)])]);
        cap.addEventListener('click', function () { obert['p:' + p] = !ob; pintaGrups(); });
        taula.appendChild(cap);
        if (ob) llista.forEach(function (x) { taula.appendChild(filaEspai(x)); });
      });

      // Pendents d'assignar aula de teoria
      var obP = esObert('p:_pend');
      var capP = el('div', { class: 'cap-planta pendents' + (obP ? ' obert' : '') }, [el('span', { class: 'fletxa', text: obP ? '▾' : '▸' }),
        el('strong', { text: 'Pendents d\'assignar aula de teoria' }), el('span', { class: 'suau', text: ' · ' + pendents.length + ' grups' })]);
      capP.addEventListener('click', function () { obert['p:_pend'] = !obP; pintaGrups(); });
      taula.appendChild(capP);
      if (obP) {
        var esq = el('div', { class: 'bloc-g bloc-mati' }), dre = el('div', { class: 'bloc-g bloc-tarda' });
        pendents.forEach(function (g) { var t = tornDe(g); (t === 'tarda' ? dre : esq).appendChild(xipG({ g: g, h: 0 }, null, t, true)); });
        taula.appendChild(el('div', { class: 'fila-g fila-pendent' }, [esq, el('div', { class: 'mig-g suau', text: pendents.length ? 'Arrossega\'ls a un espai' : 'Cap' }), dre]));
      }
      cont2.appendChild(taula);

      function tornDe(g) { return tornGrup(g) || 'matí'; }

      function xipG(g, x, torn, pendent) {
        var pp = x ? partsGrup(x.f, torn, g) : { sol: g.h, comp: 0 };
        var txtH = !pp.comp ? dos(g.h) : (pp.sol ? dos(pp.sol) + '+(' + dos(pp.comp) + ')' : '(' + dos(pp.comp) + ')');
        var c = A.color(g.g), s = el('div', { class: 'xip-g' + (pendent ? ' pendent' : ''), text: pendent ? g.g : g.g + ':' + txtH,
          title: pendent ? g.g + ': sense aula de teoria (' + torn + ')' : g.g + ': ' + fmt(g.h) + ' h a ' + x.e.ID + ' (' + torn + ')' + (pp.comp ? ' · ' + fmt(pp.comp) + ' h compartides amb un altre grup: compten una sola vegada' : '') });
        s.style.background = c.fons; s.style.color = c.text; s.style.borderColor = c.vora;
        clicHorari(s, 'grup', g.g);
        if (!tornOk(g.g, torn)) { s.classList.add('torn-erroni'); s.textContent = '⚠ ' + s.textContent; s.title = g.g + ' és un grup de ' + tornGrup(g.g) + ' però és a la columna de ' + torn + '. Canvia-ho a la pestanya Grups o a la taula de dalt.'; return s; }
        if (editable) {
          s.draggable = true;
          s.addEventListener('dragstart', function (ev) { arrG = { tipus: 'grup', g: g.g, h: g.h, torn: torn, de: x ? x.e.ID : null }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', g.g); ev.stopPropagation(); });
          s.addEventListener('dragend', netejaDrop);
        }
        return s;
      }

      function pastilla(x) {
        var tipus = tipusDe(x.e);
        var p = el('div', { class: 'pastilla-aula', style: fonsTipus(tipus),
          title: x.e.ID + ' · ' + (x.e.Nom || '') + ' · ' + tipus.join(' + ') + (buit(x.f.Pupitres) ? '' : ' · ' + fmt(num(x.f.Pupitres)) + ' pupitres') }, [
          el('span', { class: 'hores-aula h-mati' + (ocupades(x.f, 'matí') > disponibles(x.f, 'matí') ? ' sobre' : '') }, [sol(), dos(ocupades(x.f, 'matí')) + '/' + dos(disponibles(x.f, 'matí'))]),
          el('span', { class: 'codi-aula', text: x.e.ID }),
          el('span', { class: 'hores-aula h-tarda' + (ocupades(x.f, 'tarda') > disponibles(x.f, 'tarda') ? ' sobre' : '') }, [dos(ocupades(x.f, 'tarda')) + '/' + dos(disponibles(x.f, 'tarda')), llunaEl()])]);
        p.addEventListener('click', function () { finestraAula(x); });
        if (editable) {
          p.draggable = true;
          p.addEventListener('dragstart', function (ev) { arrG = { tipus: 'aula', id: x.e.ID }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', x.e.ID); });
          p.addEventListener('dragend', netejaDrop);
          zona(p, function (m) { return m.tipus === 'grup' ? (m.de !== x.e.ID && tornOk(m.g, m.torn)) : m.id !== x.e.ID; }, function (m) {
            if (m.tipus === 'grup') assignaGrup(m, x, m.torn); else intercanvia(perId(m.id), x);
          });
        }
        return p;
      }

      /** Finestra emergent amb l'horari real de l'espai (Blocs) i, a dalt, la planificació d'aquí. */
      function finestraAula(x) {
        var fons = el('div', { class: 'modal-fons' }), tanca = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Tanca' });
        var cos = el('div', { class: 'finestra-horari-aula' });
        var plan = el('div', { class: 'plan-aula' }, [el('strong', { text: 'Planificació (aquesta taula): ' })]);
        TORNS.forEach(function (t) {
          var l = llegeixGrups(x.f['Grups ' + t[0]]);
          plan.appendChild(el('span', { class: 'torn-plan' }, [t[0] === 'matí' ? sol() : llunaEl(), ' ' + dos(ocupades(x.f, t[0])) + '/' + dos(disponibles(x.f, t[0])) + ': ',
            l.length ? l.map(function (g) { return g.g + ' ' + fmt(g.h) + 'h'; }).join(', ') : '—']));
        });
        function surt() { if (fons.parentNode) fons.parentNode.removeChild(fons); document.removeEventListener('keydown', esc); }
        function esc(ev) { if (ev.key === 'Escape') surt(); }
        tanca.addEventListener('click', surt);
        fons.addEventListener('click', function (ev) { if (ev.target === fons) surt(); });
        document.addEventListener('keydown', esc);
        fons.appendChild(el('div', { class: 'modal modal-horari-aula' }, [plan, cos, el('div', { class: 'accions' }, [el('span', { class: 'espai' }), tanca])]));
        document.body.appendChild(fons);
        if (window.Horari && window.Horari.pintaAula && window.Assignacio && A.estat.pestanyes.Blocs) {
          try { window.Horari.pintaAula(cos, x.e.ID); } catch (e) { cos.appendChild(el('p', { class: 'avis', text: 'No s\'ha pogut pintar l\'horari: ' + (e.message || e) })); }
        } else cos.appendChild(el('p', { class: 'avis avis-info', text: 'L\'horari encara no està disponible.' }));
      }

      function filaEspai(x) {
        var esq = el('div', { class: 'bloc-g bloc-mati' }), dre = el('div', { class: 'bloc-g bloc-tarda' });
        llegeixGrups(x.f['Grups matí']).sort(perHores).forEach(function (g) { esq.appendChild(xipG(g, x, 'matí')); });
        llegeixGrups(x.f['Grups tarda']).sort(perHores).forEach(function (g) { dre.appendChild(xipG(g, x, 'tarda')); });
        if (editable) {
          zona(esq, function (m) { return m.tipus === 'grup' && m.torn === 'matí' && tornOk(m.g, 'matí') && m.de !== x.e.ID; }, function (m) { assignaGrup(m, x, 'matí'); });
          zona(dre, function (m) { return m.tipus === 'grup' && m.torn === 'tarda' && tornOk(m.g, 'tarda') && m.de !== x.e.ID; }, function (m) { assignaGrup(m, x, 'tarda'); });
        }
        return el('div', { class: 'fila-g' }, [esq, el('div', { class: 'mig-g' }, [pastilla(x)]), dre]);
      }

      function zona(node, pot, fes) {
        node.addEventListener('dragover', function (ev) { if (!arrG || !pot(arrG)) return; ev.preventDefault(); ev.stopPropagation(); node.classList.add('drop-esp'); });
        node.addEventListener('dragleave', function () { node.classList.remove('drop-esp'); });
        node.addEventListener('drop', function (ev) {
          if (!arrG || !pot(arrG)) return;
          ev.preventDefault(); ev.stopPropagation(); node.classList.remove('drop-esp');
          var m = arrG; arrG = null; fes(m);
        });
      }
      function netejaDrop() { arrG = null; Array.prototype.forEach.call(document.querySelectorAll('.drop-esp'), function (n) { n.classList.remove('drop-esp'); }); }
      function perId(id) { return totes.filter(function (x) { return String(x.e.ID) === String(id); })[0]; }

      /** Desa en ordre els canvis de diverses files (una sola repintada al final). */
      function desaVaries(canvis) {
        var ids = Object.keys(canvis), p = Promise.resolve();
        ids.forEach(function (id, i) { p = p.then(function () { return desa(perId(id).f, canvis[id], i === ids.length - 1 ? repinta : function () {}); }); });
        return p;
      }

      /** Mou un grup (amb totes les hores) a un espai; si ve de «pendents», demana les hores. */
      function assignaGrup(m, desti, torn) {
        function fes(h) {
          var canvis = {}, k = 'Grups ' + torn;
          if (m.de) {
            var orig = perId(m.de);
            canvis[m.de] = {}; canvis[m.de][k] = escriuGrups(llegeixGrups(orig.f[k]).filter(function (g) { return g.g !== m.g; }));
          }
          var ld = llegeixGrups(desti.f[k]), ja = ld.filter(function (g) { return g.g === m.g; })[0];
          if (ja) ja.h += h; else ld.push({ g: m.g, h: h });
          canvis[desti.e.ID] = canvis[desti.e.ID] || {}; canvis[desti.e.ID][k] = escriuGrups(ld);
          A.toast(m.g + ' (' + fmt(h) + ' h) → ' + desti.e.ID, 'ok');
          desaVaries(canvis);
        }
        if (m.de) return fes(m.h);
        demanaHores(m.g, desti.e.ID, torn, fes);
      }

      /** Espai sobre espai: s'intercanvien tots els grups (cada torn al seu lloc). */
      function intercanvia(x, y) {
        if (!x || !y) return;
        var cx = {}, cy = {};
        TORNS.forEach(function (t) { var k = 'Grups ' + t[0]; cx[k] = escriuGrups(llegeixGrups(y.f[k])); cy[k] = escriuGrups(llegeixGrups(x.f[k])); });
        var canvis = {}; canvis[x.e.ID] = cx; canvis[y.e.ID] = cy;
        A.toast(x.e.ID + ' ⇄ ' + y.e.ID, 'ok');
        desaVaries(canvis);
      }

      function demanaHores(g, aula, torn, fes) {
        var fons = el('div', { class: 'modal-fons' }), inp = el('input', { type: 'number', min: '0', step: '0.5', value: '' });
        var ok = el('button', { type: 'button', class: 'boto', text: 'Assigna' }), no = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
        function tanca() { if (fons.parentNode) fons.parentNode.removeChild(fons); }
        no.addEventListener('click', tanca);
        ok.addEventListener('click', function () { var h = num(inp.value); if (!(h > 0)) { A.toast('Escriu les hores.', 'error'); return; } tanca(); fes(h); });
        inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') ok.click(); });
        fons.appendChild(el('div', { class: 'modal' }, [el('h3', { text: g + ' → ' + aula + ' (' + torn + ')' }),
          el('label', { class: 'camp' }, [el('span', { text: 'Quantes hores a la setmana hi va?' }), inp]),
          el('div', { class: 'accions' }, [no, el('span', { class: 'espai' }), ok])]));
        document.body.appendChild(fons);
        setTimeout(function () { inp.focus(); }, 50);
      }
    }

    function mouGrup(m, desti, torn) {
      var orig = totes.filter(function (x) { return String(x.e.ID) === String(m.id); })[0];
      if (!orig) return;
      var lo = llegeixGrups(orig.f['Grups ' + torn]), g = lo.filter(function (x) { return x.g === m.g; })[0];
      if (!g) return;
      var ld = llegeixGrups(desti.f['Grups ' + torn]), ja = ld.filter(function (x) { return x.g === g.g; })[0];
      if (ja) ja.h += g.h; else ld.push({ g: g.g, h: g.h });
      var co = {}, cd = {};
      co['Grups ' + torn] = escriuGrups(lo.filter(function (x) { return x !== g; }));
      cd['Grups ' + torn] = escriuGrups(ld);
      A.toast(g.g + ' (' + fmt(g.h) + ' h) passa de ' + orig.e.ID + ' a ' + desti.e.ID, 'ok');
      desa(orig.f, co, function () {}).then(function () { return desa(desti.f, cd, repinta); });
    }

    function editor(x) {
      var f = x.f, e = x.e, camps = {};
      var idDl = 'dl-deps-esp', dl = el('datalist', { id: idDl });
      files('Departaments').map(function (d) { return d.ID; }).filter(function (d) { return d !== 'FOL'; }).concat(['ESO', 'BAT']).forEach(function (d) { dl.appendChild(el('option', { value: d })); });
      function camp(etiq, k, attrs, ajuda) {
        var i = el('input', Object.assign({ type: 'text', value: buit(f[k]) ? '' : String(f[k]) }, attrs || {}));
        camps[k] = i;
        return el('label', { class: 'camp' }, [el('span', { text: etiq }), i, ajuda ? el('small', { class: 'suau', text: ajuda }) : null]);
      }
      // Departaments: se'n poden marcar diversos (taller compartit)
      var llistaDeps = files('Departaments').map(function (d) { return d.ID; }).filter(function (d) { return d !== 'FOL'; }).concat(['ESO', 'BAT']);   // FOL no té espais propis
      function campDeps(k) {
        var actuals = String(f[k] || '').split(/\s*,\s*/).filter(Boolean), caixes = {}, llista = llistaDeps.slice();
        actuals.forEach(function (d) { if (llista.indexOf(d) < 0) llista.push(d); });
        var graella = el('div', { class: 'deps-esp' }, llista.map(function (d) {
          var c = el('input', { type: 'checkbox' }); c.checked = actuals.indexOf(d) >= 0; caixes[d] = c;
          return el('label', { class: 'dep-opcio' }, [c, ' ' + d]);
        }));
        camps[k] = { get value() { return actuals.filter(function (d) { return caixes[d].checked; }).concat(llista.filter(function (d) { return actuals.indexOf(d) < 0 && caixes[d].checked; })).join(', '); } };
        return el('div', { class: 'camp' }, [el('span', { text: 'Departament (en pots marcar més d\'un si és compartit)' }), graella]);
      }
      var cos = [
        el('p', { class: 'ajuda', text: (e.Tipus || '') + (e['Superfície (m²)'] ? ' · ' + e['Superfície (m²)'] + ' m²' : '') + (e.Aforament ? ' · aforament ' + e.Aforament : '') }),
        camp('Pupitres', 'Pupitres', { inputmode: 'numeric' }),
        el('div', { class: 'graella-2' }, [
          el('fieldset', { class: 'grup-camps' }, [el('legend', { text: 'Matí' }),
            campDeps('Departament matí'),
            camp('Hores disponibles', 'Disponibles matí', { inputmode: 'decimal', placeholder: String(DEF['matí']) }, 'Buit = ' + DEF['matí'] + ' h'),
            camp('Grups (grup:hores; …)', 'Grups matí', {}, 'p. ex. 1ESO-A:22; 1CMIE:8')]),
          el('fieldset', { class: 'grup-camps' }, [el('legend', { text: 'Tarda' }),
            campDeps('Departament tarda'),
            camp('Hores disponibles', 'Disponibles tarda', { inputmode: 'decimal', placeholder: String(DEF.tarda) }, 'Buit = ' + DEF.tarda + ' h'),
            camp('Grups (grup:hores; …)', 'Grups tarda', {}, 'p. ex. 2CMIE:6')])]),
        camp('Observacions', 'Observacions'), dl
      ];
      var fons = el('div', { class: 'modal-fons' }), caixa = el('div', { class: 'modal modal-ample' });
      function tanca() { if (fons.parentNode) fons.parentNode.removeChild(fons); }
      var desaB = el('button', { type: 'button', class: 'boto', text: 'Desa' }), cancel = el('button', { type: 'button', class: 'boto boto-secundari', text: 'Cancel·la' });
      cancel.addEventListener('click', tanca);
      fons.addEventListener('click', function (ev) { if (ev.target === fons) tanca(); });
      desaB.addEventListener('click', function () {
        var canvis = {}, error = '';
        Object.keys(camps).forEach(function (k) {
          var v = camps[k].value.trim();
          if (/^Disponibles|^Pupitres/.test(k)) {
            if (v !== '' && isNaN(num(v.replace(',', '.'))) ) error = k + ' ha de ser un número.';
            v = v === '' ? '' : num(v);
            if (String(buit(f[k]) ? '' : num(f[k])) !== String(v)) canvis[k] = v;
          } else {
            if (/^Grups/.test(k)) v = escriuGrups(llegeixGrups(v));
            if (String(f[k] == null ? '' : f[k]) !== v) canvis[k] = v;
          }
        });
        if (error) { A.toast(error, 'error'); return; }
        tanca();
        if (Object.keys(canvis).length) desa(f, canvis, repinta);
      });
      caixa.appendChild(el('h3', { text: e.ID + ' · ' + (e.Nom || '') }));
      cos.forEach(function (n) { if (n) caixa.appendChild(n); });
      caixa.appendChild(el('div', { class: 'accions' }, [cancel, el('span', { class: 'espai' }), desaB]));
      fons.appendChild(caixa);
      document.body.appendChild(fons);
    }
  }

  window.EspaisOcupacio = { pinta: pinta, reinicia: reinicia, disponible: function () { A = window.App; return !!(A.estat.pestanyes[PEST] || A.estat.pestanyes.Espais); },
    aulesReferencia: function () { A = window.App; return A.estat.pestanyes[PEST] ? aulesReferencia() : {}; },
    /** {aula: {'matí': [grups], 'tarda': [grups]}} de les aules de teoria de referència. */
    refsPerAula: function () {
      A = window.App; var out = {};
      if (!A.estat.pestanyes[PEST]) return out;
      filesEspais().forEach(function (x) {
        if (!esTeoria(x.e)) return;
        var o = { 'matí': [], tarda: [] }, hi = false;
        TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) { o[t[0]].push(g.g); hi = true; }); });
        if (hi) out[String(x.e.ID)] = o;
      });
      return out;
    } };
})();
