/* Gestió d'Horaris · Tauler › Espais: ocupació dels espais al matí i a la tarda (planificació).
 * Dades a la pestanya «Ocupació espais» (una fila per espai, ID = el de la pestanya Espais).
 * Els grups s'escriuen «1ESO-A:22; 1CMIE:8». Només administració i equip directiu ho veuen i ho editen.
 * Moure un grup d'una aula a una altra NOMÉS canvia la planificació: l'horari (Blocs) no es toca. */
(function () {
  'use strict';

  var A = null, PEST = 'Ocupació espais';
  var DEF = { 'matí': 30, 'tarda': 27 };            // 6 sessions × 5 dies; tarda sense el dimarts de 15:00 a 17:45 (reunions)
  var TORNS = [['matí', 'Matí'], ['tarda', 'Tarda']];
  var vista = { cerca: '', tipus: '', dep: '' }, arrossega = null;

  function el(t, a, f) { return A.el(t, a, f); }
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
    pintaTaula();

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
          el('th', { colspan: '3', class: 'torn-mati titol-torn ini-torn fi-torn' }, [el('span', { class: 'icona-sol', text: '☀\uFE0E' }), ' Matí ', el('span', { class: 'icona-sol', text: '☀\uFE0E' })]), el('th', { colspan: '3', class: 'torn-tarda titol-torn ini-torn fi-torn' }, [el('span', { class: 'icona-lluna', text: '☾\uFE0E' }), ' Tarda ', el('span', { class: 'icona-lluna', text: '☽\uFE0E' })]),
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
              if (!arrossega || arrossega.torn !== k || arrossega.id === e.ID) return;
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
        var actuals = String(f[k] || '').split(/\s*,\s*/).filter(Boolean), caixes = {};
        actuals.forEach(function (d) { if (llistaDeps.indexOf(d) < 0) llistaDeps.push(d); });
        var graella = el('div', { class: 'deps-esp' }, llistaDeps.map(function (d) {
          var c = el('input', { type: 'checkbox' }); c.checked = actuals.indexOf(d) >= 0; caixes[d] = c;
          return el('label', { class: 'dep-opcio' }, [c, ' ' + d]);
        }));
        camps[k] = { get value() { return actuals.filter(function (d) { return caixes[d].checked; }).concat(llistaDeps.filter(function (d) { return actuals.indexOf(d) < 0 && caixes[d].checked; })).join(', '); } };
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
