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
  function tornOk(g, torn) { var t = tornGrup(g); return !t || t === torn; }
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
  function ocupades(f, t) { return llegeixGrups(f['Grups ' + t]).reduce(function (s, x) { return s + x.h; }, 0); }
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

  function xipGrup(x, t) {
    var c = A.color(x.g), s = el('span', { class: 'xip xip-esp', text: x.g + '-' + fmt(x.h) + 'h', title: x.g + ': ' + fmt(x.h) + ' h a la ' + t });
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
    if (!A.estat.pestanyes[PEST]) {
      arrel.appendChild(el('p', { class: 'buit', text: 'Encara no hi ha la pestanya «' + PEST + '» al full d\'aquest curs.' }));
      return;
    }
    var editable = pot(), totes = filesEspais();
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
    arrel.appendChild(el('div', { class: 'eines-gestio' }, [cerca, selT, selD,
      el('span', { class: 'ajuda', text: 'Hores disponibles per defecte: matí ' + DEF['matí'] + ' h, tarda ' + DEF.tarda + ' h (sense el dimarts de 15:00 a 17:45). ' +
        (editable ? 'Arrossega un grup a una altra aula del mateix torn. Clica una fila per editar-la. Només és planificació: l\'horari no canvia.' : 'Només lectura.') })]));
    var resum = el('div', { class: 'indicadors' });
    arrel.appendChild(resum);
    arrel.appendChild(cont);
    var cont2 = el('div', { class: 'bloc-grups-esp' });
    arrel.appendChild(cont2);
    pintaTaula();
    pintaGrups();

    function pintaTaula() {
      cont.innerHTML = ''; resum.innerHTML = '';
      var q = A.normalitza(vista.cerca || '');
      var llista = totes.filter(function (x) {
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
      var cos = el('tbody'), tot = { 'matí': [0, 0], tarda: [0, 0] }, tipusAnt = null;
      llista.forEach(function (x) {
        var f = x.f, e = x.e;
        if (e.Tipus !== tipusAnt) { tipusAnt = e.Tipus; cos.appendChild(el('tr', { class: 'fila-seccio' }, [el('td', { colspan: '9', text: e.Tipus || 'Altres' })])); }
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
            var c = xipGrup(g, k);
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
        cos.appendChild(tr);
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

    /* ---------- Bloc 2: grups i aules de teoria (fila = [grups de matí] · aula · [grups de tarda]) ---------- */
    function pintaGrups() {
      cont2.innerHTML = '';
      var SECCIONS = [['ESO', 'ESO'], ['BAT', 'Batxillerat'], ['PFI', 'PFI'], ['IFE', 'IFE'], ['CFGB', 'Cicles de grau bàsic'],
        ['CFGM', 'Cicles mitjans'], ['CFGS', 'Cicles superiors'], ['CE', 'Curs d\'especialització'], ['', 'Altres grups']];
      var ens = {}, grups = {};
      files('Cicles').forEach(function (c) { ens[String(c.ID)] = String(c.Ensenyament || ''); });
      files('Grups').forEach(function (g) { grups[String(g.ID)] = { torn: /tarda/i.test(String(g.Torn || '')) ? 'tarda' : 'matí', sec: ens[String(g.Cicle)] || '' }; });
      function seccioDe(g) { var s = (grups[g] || {}).sec || ''; return SECCIONS.some(function (x) { return x[0] === s; }) ? s : ''; }
      function tornDe(g) { return (grups[g] || {}).torn || 'matí'; }
      var aules = totes.filter(function (x) { return x.e.Tipus === 'Aula de teoria'; });
      var dos = function (h) { var n = Math.round(h * 100) / 100; return (n < 10 ? '0' : '') + String(n).replace('.', ',') + 'h'; };
      var lluna = function () { return llunaEl(); };
      var sol = function () { return el('span', { class: 'icona-sol', text: '☀\uFE0E' }); };

      cont2.appendChild(el('h2', { class: 'titol-bloc-esp', text: 'Grups i aules de teoria' }));
      cont2.appendChild(el('p', { class: 'ajuda', text: editable
        ? 'Arrossega un grup a una altra aula del seu torn (per canviar-lo de torn, fes-ho a la pestanya Grups). Arrossega una aula a sobre d\'una altra per intercanviar-les, o a un grup pendent per assignar-l\'hi. Només és planificació.'
        : 'Només lectura.' }));

      var assignats = {};                                   // grup → true si té alguna aula de teoria
      aules.forEach(function (x) { TORNS.forEach(function (t) { llegeixGrups(x.f['Grups ' + t[0]]).forEach(function (g) { assignats[g.g] = true; }); }); });

      SECCIONS.forEach(function (sec) {
        var files_ = [];
        aules.forEach(function (x) {
          var m = llegeixGrups(x.f['Grups matí']).filter(function (g) { return seccioDe(g.g) === sec[0]; });
          var t = llegeixGrups(x.f['Grups tarda']).filter(function (g) { return seccioDe(g.g) === sec[0]; });
          if (!m.length && !t.length) return;
          var perHores = function (a, b) { return b.h - a.h || ordreGrup(a.g, b.g); };
          m.sort(perHores); t.sort(perHores);
          var gran = m.concat(t).sort(perHores)[0];            // la fila s'ordena pel grup principal (el de més hores)
          files_.push({ x: x, m: m, t: t, clau: gran.g });
        });
        var pendents = Object.keys(grups).filter(function (g) { return seccioDe(g) === sec[0] && !assignats[g]; }).sort(ordreGrup);
        if (!files_.length && !pendents.length) return;
        files_.sort(function (a, b) { return ordreGrup(a.clau, b.clau); });
        var bloc = el('div', { class: 'seccio-grups' }, [el('div', { class: 'cap-seccio-grups' }, [
          el('div', { class: 'titol-torn-g' }, [sol(), ' Matí ', sol()]), el('div', { class: 'titol-seccio-g', text: sec[1] }), el('div', { class: 'titol-torn-g' }, [lluna(), ' Tarda ', lluna()])])]);
        files_.forEach(function (r) { bloc.appendChild(filaAula(r, sec[0])); });
        pendents.forEach(function (g) { bloc.appendChild(filaPendent(g)); });
        cont2.appendChild(bloc);
      });
      // Aules de teoria sense cap grup en un torn: es poden arrossegar a un grup pendent o a sobre d'una aula
      var lliures = el('div', { class: 'aules-lliures' }, [el('strong', { text: 'Aules de teoria lliures: ' })]);
      TORNS.forEach(function (t) {
        var ll = aules.filter(function (x) { return !llegeixGrups(x.f['Grups ' + t[0]]).length; });
        lliures.appendChild(el('span', { class: 'suau', text: (t[0] === 'matí' ? ' ☀ ' : ' ☾ ') }));
        ll.forEach(function (x) { lliures.appendChild(pastillaAula(x, null, t[0])); });
        if (!ll.length) lliures.appendChild(el('span', { class: 'suau', text: 'cap' }));
      });
      cont2.appendChild(lliures);

      function ordreGrup(a, b) {                          // mateix curs: primer els grups de modalitat (1BAT-CT), després les optatives
        a = String(a); b = String(b);
        if (a.slice(0, 4) !== b.slice(0, 4)) return a.localeCompare(b, 'ca', { numeric: true });
        return (a.indexOf('-') >= 0 ? 0 : 1) - (b.indexOf('-') >= 0 ? 0 : 1) || a.localeCompare(b, 'ca', { numeric: true });
      }

      function xipG(g, x, torn) {
        var c = A.color(g.g), s = el('div', { class: 'xip-g', text: g.g + ':' + dos(g.h), title: g.g + ': ' + fmt(g.h) + ' h a ' + (x ? x.e.ID : '') + ' (' + torn + ')' });
        s.style.background = c.fons; s.style.color = c.text; s.style.borderColor = c.vora;
        if (!tornOk(g.g, torn)) { s.classList.add('torn-erroni'); s.textContent = '⚠ ' + s.textContent; s.title = g.g + ' és un grup de ' + tornGrup(g.g) + ' però és a la columna de ' + torn + '. Canvia-ho a la pestanya Grups o a la taula de dalt.'; return s; }
        if (editable) {
          s.draggable = true;
          s.addEventListener('dragstart', function (ev) { arrG = { tipus: 'grup', g: g.g, h: g.h, torn: torn, de: x ? x.e.ID : null }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', g.g); ev.stopPropagation(); });
          s.addEventListener('dragend', netejaDrop);
        }
        return s;
      }

      function pastillaAula(x, sec, tornLliure) {
        var p = el('div', { class: 'pastilla-aula', title: (x.e.Nom || '') + (buit(x.f.Pupitres) ? '' : ' · ' + fmt(num(x.f.Pupitres)) + ' pupitres') }, [el('div', { class: 'codi-aula', text: x.e.ID })]);
        TORNS.forEach(function (t) {
          var o = ocupades(x.f, t[0]), d = disponibles(x.f, t[0]);
          if (tornLliure ? t[0] !== tornLliure : !o) return;
          p.appendChild(el('div', { class: 'hores-aula' + (o > d ? ' sobre' : '') }, [t[0] === 'matí' ? sol() : lluna(), ' ' + dos(o) + '/' + dos(d)]));
        });
        if (editable) {
          p.draggable = true;
          p.addEventListener('dragstart', function (ev) { arrG = { tipus: 'aula', id: x.e.ID, sec: sec, torn: tornLliure || null }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', x.e.ID); });
          p.addEventListener('dragend', netejaDrop);
          zona(p, function (m) { return m.tipus === 'grup' ? (m.de !== x.e.ID && tornOk(m.g, m.torn) && (!tornLliure || tornLliure === m.torn)) : (m.id !== x.e.ID && (!m.torn || !tornLliure || m.torn === tornLliure)); }, function (m) {
            if (m.tipus === 'grup') return assignaGrup(m, x, m.torn);
            intercanvia(m, x, sec, tornLliure);
          });
        }
        return p;
      }

      function filaAula(r, sec) {
        var esq = el('div', { class: 'bloc-g bloc-mati' }), dre = el('div', { class: 'bloc-g bloc-tarda' });
        r.m.forEach(function (g) { esq.appendChild(xipG(g, r.x, 'matí')); });
        r.t.forEach(function (g) { dre.appendChild(xipG(g, r.x, 'tarda')); });
        if (editable) {
          zona(esq, function (m) { return m.tipus === 'grup' && m.torn === 'matí' && tornOk(m.g, 'matí') && m.de !== r.x.e.ID; }, function (m) { assignaGrup(m, r.x, 'matí'); });
          zona(dre, function (m) { return m.tipus === 'grup' && m.torn === 'tarda' && tornOk(m.g, 'tarda') && m.de !== r.x.e.ID; }, function (m) { assignaGrup(m, r.x, 'tarda'); });
        }
        return el('div', { class: 'fila-g' }, [esq, el('div', { class: 'mig-g' }, [pastillaAula(r.x, sec)]), dre]);
      }

      function filaPendent(g) {
        var torn = tornDe(g), xg = xipG({ g: g, h: 0 }, null, torn);
        xg.textContent = g; xg.classList.add('pendent');
        var buida = el('div', { class: 'pastilla-aula buida', text: 'Pendent d\'assignar aula' });
        if (editable) zona(buida, function (m) { return m.tipus === 'aula' && (!m.torn || m.torn === torn); }, function (m) {
          var x = aules.filter(function (a) { return String(a.e.ID) === String(m.id); })[0];
          if (x) assignaGrup({ tipus: 'grup', g: g, h: 0, torn: torn, de: null }, x, torn);
        });
        var esq = el('div', { class: 'bloc-g bloc-mati' }), dre = el('div', { class: 'bloc-g bloc-tarda' });
        (torn === 'matí' ? esq : dre).appendChild(xg);
        return el('div', { class: 'fila-g fila-pendent' }, [esq, el('div', { class: 'mig-g' }, [buida]), dre]);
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

      /** Mou un grup (amb totes les hores) a una aula; si ve de «pendent», demana les hores. */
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

      /** Aula sobre aula: s'intercanvien els grups d'aquesta secció (des de les aules lliures, només aquell torn). */
      function intercanvia(m, y, secDesti, tornLliure) {
        var x = perId(m.id), sec = m.sec != null ? m.sec : secDesti, torns = m.torn ? [m.torn] : (tornLliure ? [tornLliure] : ['matí', 'tarda']);
        if (!x || !y) return;
        var cx = {}, cy = {};
        torns.forEach(function (t) {
          var k = 'Grups ' + t, lx = llegeixGrups(x.f[k]), ly = llegeixGrups(y.f[k]);
          var ex = function (g) { return sec == null || seccioDe(g.g) === sec; };
          var movX = lx.filter(ex), movY = ly.filter(function (g) { return sec == null || seccioDe(g.g) === sec; });
          cx[k] = escriuGrups(lx.filter(function (g) { return !ex(g); }).concat(movY));
          cy[k] = escriuGrups(ly.filter(function (g) { return !(sec == null || seccioDe(g.g) === sec); }).concat(movX));
        });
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

  window.EspaisOcupacio = { pinta: pinta, disponible: function () { A = window.App; return !!A.estat.pestanyes[PEST]; } };
})();
