/* Assignació docent · Fase 4: tauler d'estat (administrador, equip directiu i coordinació) */
(function () {
  'use strict';

  var A = null;
  var vista = { tipus: '', cerca: '', sub: 'resum' };
  // Es recorda la vista en refrescar la pàgina (F5)
  var MEM = 'gho_vista_tauler';
  try { var mem = JSON.parse(sessionStorage.getItem(MEM) || 'null'); if (mem) vista.sub = mem.sub || vista.sub; } catch (e) { /* res */ }
  function recorda() { try { sessionStorage.setItem(MEM, JSON.stringify({ sub: vista.sub })); } catch (e) { /* res */ } }
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, f) { return A.el(t, a, f); }
  function taula(nom) { return A.estat.pestanyes[nom] || { columnes: [], files: [] }; }
  function files(nom) { return taula(nom).files.filter(function (f) { return f.Actiu !== false; }); }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function rols() { return (A.estat.perfil && A.estat.perfil.rols) || []; }
  function te(r) { return rols().indexOf(r) >= 0; }
  function xip(text) {
    var c = A.color(text), x = el('span', { class: 'xip', text: text });
    x.style.background = c.fons; x.style.color = c.text; x.style.borderColor = c.vora;
    return x;
  }

  function pinta() {
    setTimeout(recorda, 0);
    A = window.App;
    var arrel = $('vista-tauler');
    arrel.innerHTML = '';
    var deps = window.Assignacio.departaments();
    var an = deps.map(function (d) { return window.Assignacio.analisi(d); });
    var tot = { hores: 0, assignades: 0, errors: 0, noIdonis: 0, sobrepassats: 0, pendents: 0, publicats: 0, bloquejats: 0 };
    an.forEach(function (o) {
      tot.hores += o.hores; tot.assignades += o.assignades; tot.errors += o.errors; tot.noIdonis += o.noIdonis;
      tot.sobrepassats += o.sobrepassats.length; tot.pendents += o.pendents; if (o.publicat) tot.publicats++; if (o.bloquejat) tot.bloquejats++;
    });
    var incoh = te('Administrador') || te('Equip directiu') ? incoherencies() : null;

    // Subpestanyes: Resum assignacions · Incoherències de dades · Espais (les dues últimes, administració i equip directiu)
    var subs = [['resum', 'Resum assignacions']];
    if (incoh) subs.push(['incoherencies', 'Incoherències de dades (' + incoh.length + ')']);
    // Espais: ara és a Horari › 🏫 Espais
    if (window.ReglesMotor) subs.push(['regles', '⚙️ Regles del motor']);
    // Validació de les desiderates vermelles: el director (cap de personal) i l'administrador
    if ((A.estat.permisos || {}).validaDesiderates && window.Desiderates) {
      var nPend = window.Desiderates.nombrePendents();
      subs.push(['validacio', 'Validació' + (nPend ? ' (' + nPend + ')' : '')]);
    }
    if (!subs.some(function (s) { return s[0] === vista.sub; })) vista.sub = 'resum';
    var barra = el('div', { class: 'subvistes' });
    subs.forEach(function (s) {
      var b = el('button', { type: 'button', class: 'subvista' + (vista.sub === s[0] ? ' actiu' : ''), text: s[1] });
      b.addEventListener('click', function () { if (s[0] === 'espais' && window.EspaisOcupacio && window.EspaisOcupacio.reinicia) window.EspaisOcupacio.reinicia(); vista.sub = s[0]; pinta(); });
      barra.appendChild(b);
    });
    if (subs.length > 1) arrel.appendChild(barra);
    if (vista.sub === 'incoherencies') {
      arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Incoherències de dades' })])]));
      arrel.appendChild(seccioIncoherencies(incoh));
      return;
    }
    if (vista.sub === 'espais') {
      arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Espais: ocupació al matí i a la tarda' })])]));
      var cosE = el('div');
      arrel.appendChild(cosE);
      window.EspaisOcupacio.pinta(cosE, pinta);
      return;
    }

    if (vista.sub === 'regles') {
      arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: '⚙️ Regles del motor d\'horaris' })])]));
      var cosR = el('div'); arrel.appendChild(cosR);
      window.ReglesMotor.pinta(cosR);
      return;
    }
    if (vista.sub === 'validacio') {
      arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Validació de desiderates' })])]));
      var cosV = el('div');
      arrel.appendChild(cosV);
      window.Desiderates.pintaValidacio(cosV, pinta);
      return;
    }

    arrel.appendChild(el('div', { class: 'cap-dep' }, [
      el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Tauler d\'estat' })]),
      el('div', { class: 'indicadors' }, [
        indicador(fmt(tot.assignades) + ' / ' + fmt(tot.hores) + ' h', 'hores de mòduls assignades', tot.assignades === tot.hores ? 'ok' : 'no'),
        indicador(String(tot.errors), 'mòduls per completar', tot.errors ? 'no' : 'ok'),
        indicador(String(tot.noIdonis), 'assignacions no idònies', tot.noIdonis ? 'avis' : 'ok'),
        indicador(String(tot.sobrepassats), 'docents sobrepassats', tot.sobrepassats ? 'no' : 'ok'),
        indicador(tot.publicats + ' / ' + deps.length, 'departaments publicats', tot.publicats === deps.length ? 'ok' : 'avis'),
        null
      ])
    ]));

    arrel.appendChild(opcioSessions55());

    // Taula de departaments
    var t = el('table', { class: 'taula-gestio taula-tauler' }, [el('thead', {}, [el('tr', {}, [
      th('Departament'), th('Mòduls', null, 'n'), th('Hores', 'Hores setmanals de tots els mòduls', 'n'), th('Assignades', null, 'n'), th('Pendents', 'Hores que falten per assignar', 'n'),
      th('Progrés'), th('Per completar', 'Mòduls amb error de suma o blocs sense docent', 'n'), th('No idònies', 'Blocs amb un docent sense especialitat idònia', 'n'),
      th('Sobrepassats', 'Docents del departament amb hores lectives, de dedicació o de guàrdia negatives'), th('Pend. reassignar', 'Blocs amb un docent que ja no és actiu', 'n'),
      th('Publicat'), th('Bloquejat')
    ])])]);
    var cos = el('tbody');
    an.forEach(function (o) {
      var pend = o.hores - o.assignades, pct = o.hores ? Math.min(100, Math.round(o.assignades / o.hores * 100)) : 100;
      var barra = el('div', { class: 'barra-progres', title: pct + ' %' }, [el('div', { class: 'barra-ple' + (pct === 100 && !o.errors ? ' complet' : '') })]);
      barra.firstChild.style.width = pct + '%';
      var tr = el('tr', { class: 'clicable', title: 'Obre el departament' }, [
        el('td', { class: 'nom' }, [xip(o.dep), ' ', el('span', { text: o.nom })]),
        n(o.moduls), n(o.hores), n(o.assignades), n(pend, pend !== 0 ? 'alerta' : ''),
        el('td', { class: 'cel-barra' }, [barra, el('span', { class: 'suau', text: ' ' + pct + ' %' })]),
        n(o.errors, o.errors ? 'alerta' : ''), n(o.noIdonis, o.noIdonis ? 'avis-num' : ''),
        el('td', { class: o.sobrepassats.length ? 'alerta' : 'zero', text: o.sobrepassats.length ? o.sobrepassats.join(', ') : '0' }),
        n(o.pendents, o.pendents ? 'alerta' : ''),
        el('td', {}, [estat(o.publicat, 'Publicat', 'No publicat')]),
        el('td', {}, [estat(o.bloquejat, 'Bloquejat', '—', true)])
      ]);
      tr.addEventListener('click', function () { window.Assignacio.obre(o.dep); });
      cos.appendChild(tr);
    });
    t.appendChild(cos);
    arrel.appendChild(el('div', { class: 'gestio-taula' }, [t]));
    if (te('Coordinació') && !te('Administrador') && !te('Equip directiu'))
      arrel.appendChild(el('p', { class: 'ajuda', text: 'Clica un departament per veure\'n el detall (només lectura).' }));

  }

  function indicador(valor, text, tipus) {
    return el('div', { class: 'indicador ' + tipus }, [el('span', { class: 'valor', text: valor }), el('span', { class: 'text', text: text })]);
  }
  function th(t, titol, classe) { return el('th', { text: t, title: titol || null, class: classe || null }); }
  function n(v, classe) { return el('td', { class: 'n ' + (classe || '') + (v === 0 ? ' zero' : ''), text: fmt(v) }); }
  function estat(v, si, no, alertaSiCert) {
    return el('span', { class: 'estat-pastilla ' + (v ? (alertaSiCert ? 'avis' : 'ok') : 'neutre'), text: v ? si : no });
  }

  /* ================= Incoherències ================= */
  function incoherencies() {
    var out = [];
    function afegeix(tipus, pestanya, f, text) { out.push({ tipus: tipus, pestanya: pestanya, fila: f && f._fila ? f._fila : '', id: f ? f.ID : '', text: text }); }
    var vist = {};

    // 1. Referències trencades (qualsevol columna que apunta a una altra pestanya)
    Object.keys(A.estat.esquema).forEach(function (nom) {
      if (!A.estat.pestanyes[nom] || nom === 'Professorat no actiu') return;
      A.estat.esquema[nom].forEach(function (def) {
        if (!def.ref || !A.estat.pestanyes[def.ref]) return;
        var valids = {};
        [def.ref].concat(def.refAlt || []).forEach(function (n) {
          files(n).forEach(function (r) { var v = r[def.refCol || 'ID']; if (v !== '' && v != null) valids[String(v)] = true; });
        });
        files(nom).forEach(function (f) {
          var v = f[def.nom];
          if (v === '' || v == null) return;
          String(v).split(/\s*[;]\s*/).filter(Boolean).forEach(function (x) {
            if (valids[x]) return;
            var clau = nom + '|' + f.ID + '|' + def.nom;
            if (vist[clau]) return;
            vist[clau] = true;
            var tipus = def.ref === 'Professorat' ? 'Docent inexistent o no actiu' : 'Referència trencada';
            afegeix(tipus, nom, f, def.nom + ' = «' + x + '» no existeix a ' + def.ref + (def.ref === 'Professorat' ? ' (pendent de reassignar)' : ''));
          });
        });
      });
    });

    // 2. Mòduls per grup sense nom o sense hores, i departament diferent
    var grups = {}, moduls = {};
    files('Grups').forEach(function (g) { grups[g.ID] = g; });
    ['Mòduls', 'Matèries ESO', 'Matèries Batxillerat'].forEach(function (n) { files(n).forEach(function (m) { moduls[m.ID] = m; }); });
    files('Mòduls per grup').forEach(function (f) {
      var g = grups[f.Grup], m = g ? moduls[g.Cicle + '-' + f['Mòdul']] : null;
      if (!g) return;
      if (!m) { afegeix('Mòdul sense dades', 'Mòduls per grup', f, f.Grup + ' ' + f['Mòdul'] + ': no hi ha la matèria ' + g.Cicle + '-' + f['Mòdul'] + ' (sense nom ni hores)'); return; }
      if (!m.Nom) afegeix('Mòdul sense dades', 'Mòduls', m, m.ID + ': sense nom');
      if (!num(m['Hores setmana'])) afegeix('Mòdul sense dades', 'Mòduls', m, m.ID + ': sense hores setmanals');
      if (m.Departament && f.Departament && m.Departament !== f.Departament)
        afegeix('Departament diferent', 'Mòduls per grup', f, f.Grup + ' ' + f['Mòdul'] + ': departament ' + f.Departament + ' (Mòduls diu ' + m.Departament + '). Mana Mòduls per grup.');
    });

    // 3. Especialitats idònies
    var espActives = {};
    files('Professorat').forEach(function (p) { ['Especialitat 1', 'Especialitat 2', 'Especialitat 3'].forEach(function (k) { if (p[k]) espActives[String(p[k])] = true; }); });
    files('Mòduls').forEach(function (m) {
      var esp = window.Assignacio.especialitatsModul(m);
      if (!esp.length) afegeix('Sense especialitat idònia', 'Mòduls', m, m.ID + ' ' + (m.Nom || '') + ': sense especialitat idònia definida');
      else if (!esp.some(function (e) { return espActives[e]; })) afegeix('Cap docent idoni', 'Mòduls', m, m.ID + ' ' + (m.Nom || '') + ': cap docent actiu té l\'especialitat ' + esp.join(' / '));
    });

    // 4. Càrrecs amb nom original sense docent
    files('Càrrecs').forEach(function (c) {
      if (!c.Docent && c['Text original']) afegeix('Càrrec sense docent', 'Càrrecs', c, c.ID + ' ' + c['Càrrec'] + ': el nom «' + c['Text original'] + '» no coincideix amb cap docent');
    });

    // 5. Correus
    files('Professorat').forEach(function (p) {
      if (p.Vacant !== true && !/@biada\.net$/i.test(String(p['Correu biada'] || '').trim()))
        afegeix('Sense correu @biada.net', 'Professorat', p, (p['Acrònim'] || p.ID) + ' ' + [p.Nom, p['Cognom 1']].filter(Boolean).join(' ') + ': ' + (p['Correu biada'] ? 'correu «' + p['Correu biada'] + '» no és @biada.net' : 'sense correu'));
    });
    var perAcr = {};
    files('Professorat').forEach(function (p) { if (p['Acrònim']) (perAcr[p['Acrònim']] = perAcr[p['Acrònim']] || []).push(p); });
    Object.keys(perAcr).forEach(function (a) {
      var correus = perAcr[a].map(function (p) { return String(p['Correu biada'] || '').toLowerCase(); }).filter(function (x, i, l) { return l.indexOf(x) === i; });
      if (correus.length > 1) perAcr[a].forEach(function (p) { afegeix('Acrònim repetit', 'Professorat', p, 'L\'acrònim ' + a + ' el tenen persones diferents'); });
    });
    return out;
  }

  function seccioIncoherencies(llista) {
    var sec = el('section', { class: 'seccio-incoherencies' });
    var tipus = {};
    llista.forEach(function (x) { tipus[x.tipus] = (tipus[x.tipus] || 0) + 1; });
    sec.appendChild(el('p', { class: 'ajuda', text: 'L\'app funciona igualment, però convé corregir-les. Indiquen la pestanya i la fila del full.' }));
    var xips = el('div', { class: 'filtres-tipus' });
    [''].concat(Object.keys(tipus).sort()).forEach(function (k) {
      var b = el('button', { type: 'button', class: 'filtre-tipus' + (vista.tipus === k ? ' actiu' : ''), text: (k || 'Totes') + ' · ' + (k ? tipus[k] : llista.length) });
      b.addEventListener('click', function () { vista.tipus = k; pinta(); });
      xips.appendChild(b);
    });
    sec.appendChild(xips);
    var t = el('table', { class: 'taula-gestio' }, [el('thead', {}, [el('tr', {}, [th('Tipus'), th('Pestanya'), th('Fila', null, 'n'), th('Detall')])])]);
    var cos = el('tbody');
    llista.filter(function (x) { return !vista.tipus || x.tipus === vista.tipus; }).slice(0, 800).forEach(function (x) {
      cos.appendChild(el('tr', {}, [el('td', { class: 'suau', text: x.tipus }), el('td', { text: x.pestanya }), el('td', { class: 'n', text: String(x.fila) }), el('td', { text: x.text })]));
    });
    t.appendChild(cos);
    sec.appendChild(el('div', { class: 'gestio-taula' }, [t]));
    return sec;
  }

  /** Opció global (només l'administrador la pot canviar): com compten les sessions de 55 minuts. */
  function opcioSessions55() {
    var fila = files('Configuració').filter(function (f) { return f.ID === 'sessio_55_com_1h'; })[0];
    var admin = te('Administrador');
    var actiu = window.Assignacio.sessio55();
    var chk = el('input', { type: 'checkbox' });
    chk.checked = actiu;
    chk.disabled = !admin || !fila;
    var caixa = el('div', { class: 'opcio-global' }, [
      el('label', { class: 'interruptor' }, [chk, el('strong', { text: ' Les sessions de tarda (55 minuts) compten com 1 hora' })]),
      el('span', { class: 'suau', text: actiu
        ? ' Ara: cada sessió de tarda compta 1 h sencera per al professorat. Al matí, les sessions compten sempre pels minuts reals (55 min = 0,92 h; 60 min = 1 h).'
        : ' Ara: les sessions de tarda compten pels minuts reals (55 min = 0,92 h). Al matí, les sessions compten sempre pels minuts reals (55 min = 0,92 h; 60 min = 1 h).' }),
      !admin ? el('span', { class: 'suau', text: ' Només l\'administrador ho pot canviar.' }) : null,
      admin && !fila ? el('span', { class: 'suau', text: ' Falta la fila sessio_55_com_1h a Configuració.' }) : null
    ]);
    chk.addEventListener('change', function () {
      chk.disabled = true;
      A.carregant(true, 'Desant…');
      A.api('desa', { pestanya: 'Configuració', id: fila.ID, versio: fila['Versió'], canvis: { Valor: chk.checked ? 'TRUE' : 'FALSE' } }).then(function (r) {
        A.carregant(false);
        A.substitueixFila('Configuració', fila, r.fila);
        A.toast(chk.checked ? 'Les sessions de tarda compten com 1 h' : 'Les sessions de tarda compten pels minuts reals', 'ok');
        pinta();
      }).catch(function (e) {
        A.carregant(false); chk.checked = !chk.checked; chk.disabled = false;
        A.toast(e && e.message ? e.message : String(e), 'error');
      });
    });
    return caixa;
  }

  window.Tauler = {
    disponible: function () {
      A = window.App;
      if (A.estat.permisos && A.estat.permisos.tauler === false) return false;      // l'administrador li ha tret el Tauler
      return !!window.Assignacio && !!A.estat.pestanyes.Blocs && (te('Administrador') || te('Equip directiu') || te('Coordinació'));
    },
    pinta: pinta
  };
})();
