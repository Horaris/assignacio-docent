/* Assignació docent · Permisos d'edició per persona (només administrador) */
(function () {
  'use strict';

  var A = null;
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, f) { return A.el(t, a, f); }
  function files(nom) { var t = A.estat.pestanyes[nom]; return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : []; }
  function rols() { return (A.estat.perfil && A.estat.perfil.rols) || []; }
  function esAdmin() { return rols().indexOf('Administrador') >= 0; }

  var AREES = [
    { id: 'Professorat', text: 'Professorat', ajuda: 'Fitxes del professorat, altes i baixes' },
    { id: 'Càrrecs', text: 'Càrrecs', ajuda: 'Places de càrrec i qui les ocupa' },
    { id: 'Blocs', text: 'Assignació de blocs', ajuda: 'Assignar docents i aules als mòduls de tots els departaments, i publicar' },
    { id: 'Horaris', text: 'Edició d\'horaris', ajuda: 'Moure blocs de dia i hora a l\'editor d\'horaris (Horari › Edita professorat / grup)' }
  ];
  var COL_AREES = 'Permisos d\'edició';

  function areesDe(f) {
    var t = String(f[COL_AREES] == null ? '' : f[COL_AREES]).trim();
    if (!t) return AREES.map(function (a) { return a.id; });
    return t.split(/[;,]/).map(function (x) { return x.trim(); }).filter(function (x) { return x && x !== '-'; });
  }
  function nomDe(correu) {
    var p = files('Professorat').filter(function (f) { return String(f['Correu biada'] || '').toLowerCase() === String(correu).toLowerCase(); })[0];
    return p ? [p.Nom, p['Cognom 1'], p['Cognom 2']].filter(Boolean).join(' ') : '';
  }
  function interruptor(actiu, onChange, titol) {
    var chk = el('input', { type: 'checkbox' });
    chk.checked = actiu;
    var l = el('label', { class: 'commutador', title: titol || '' }, [chk, el('span', { class: 'commutador-pista' }), el('span', { class: 'commutador-text', text: actiu ? 'Pot editar' : 'Bloquejat' })]);
    chk.addEventListener('change', function () { onChange(chk.checked, chk); });
    return l;
  }

  function desa(f, params, ok) {
    A.carregant(true, 'Desant…');
    var p = Object.assign({ id: f.ID, versio: f['Versió'] }, params);
    return A.api('desaPermis', p).then(function (r) {
      A.carregant(false);
      A.substitueixFila('Correus', f, r.fila);
      A.toast(ok, 'ok');
      pinta();
    }).catch(function (e) {
      A.carregant(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
      pinta();
    });
  }
  function desaDep(dep, bloquejat) {
    A.carregant(true, 'Desant…');
    return A.api('estatDepartament', { departament: dep.ID, bloquejat: bloquejat }).then(function (r) {
      A.carregant(false);
      A.substitueixFila('Departaments', dep, r.departament);
      A.toast(bloquejat ? 'Departament ' + dep.ID + ' bloquejat' : 'Departament ' + dep.ID + ' desbloquejat', 'ok');
      pinta();
    }).catch(function (e) {
      A.carregant(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
      pinta();
    });
  }

  function pinta() {
    A = window.App;
    var arrel = $('vista-permisos');
    arrel.innerHTML = '';
    var correus = files('Correus');
    var admins = {};
    correus.forEach(function (f) { if (f.Rol === 'Administrador') admins[String(f.Correu).toLowerCase()] = true; });

    arrel.appendChild(el('div', { class: 'capcalera-seccio' }, [
      el('div', {}, [el('h1', { text: 'Permisos d\'edició' }),
        el('p', { class: 'subtitol', text: 'Només l\'administrador. Decideix qui pot modificar dades a l\'app. Els rols (qui és equip directiu o cap) es continuen canviant directament al full, a la pestanya Correus.' })])
    ]));
    if (!A.estat.pestanyes.Correus || !A.estat.pestanyes.Correus.columnes || A.estat.pestanyes.Correus.columnes.indexOf('Edició bloquejada') < 0) {
      arrel.appendChild(el('p', { class: 'avis avis-alerta', text: 'A la pestanya Correus hi falten les columnes "Edició bloquejada" i "Permisos d\'edició". Actualitza l\'Apps Script (Esquema.gs i Api.gs).' }));
      return;
    }

    // Equip directiu
    var ed = correus.filter(function (f) { return f.Rol === 'Equip directiu'; });
    var t1 = el('table', { class: 'taula-gestio taula-permisos' }, [el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Membre de l\'equip directiu' }), el('th', { text: 'Edició' })
    ].concat(AREES.map(function (a) { return el('th', { text: a.text, title: a.ajuda, class: 'c' }); }))
    )])]);
    var c1 = el('tbody');
    ed.forEach(function (f) {
      var correu = String(f.Correu || ''), esAdm = admins[correu.toLowerCase()], bloq = f['Edició bloquejada'] === true, ar = areesDe(f);
      var fila = el('tr', { class: bloq ? 'fila-bloquejada' : '' });
      fila.appendChild(el('td', {}, [el('strong', { text: f['Càrrec'] || correu }), el('div', { class: 'suau', text: [nomDe(correu), correu].filter(Boolean).join(' · ') })]));
      if (esAdm) {
        fila.appendChild(el('td', { colspan: String(1 + AREES.length), class: 'suau', text: 'També és administrador/a: sempre pot editar-ho tot.' }));
      } else {
        fila.appendChild(el('td', {}, [interruptor(!bloq, function (v) { desa(f, { bloquejat: !v }, v ? 'Edició desbloquejada' : 'Edició bloquejada'); })]));
        AREES.forEach(function (a) {
          var chk = el('input', { type: 'checkbox', title: a.ajuda });
          chk.checked = ar.indexOf(a.id) >= 0;
          chk.disabled = bloq;
          chk.addEventListener('change', function () {
            var nou = ar.filter(function (y) { return y !== a.id; });
            if (chk.checked) nou.push(a.id);
            desa(f, { arees: nou }, 'Permisos desats');
          });
          fila.appendChild(el('td', { class: 'c' }, [chk]));
        });

      }
      c1.appendChild(fila);
    });
    if (!ed.length) c1.appendChild(el('tr', {}, [el('td', { colspan: String(2 + AREES.length), class: 'buit', text: 'No hi ha cap membre de l\'equip directiu a Correus.' })]));
    t1.appendChild(c1);
    arrel.appendChild(el('section', { class: 'seccio-meva' }, [
      el('h2', { text: 'Equip directiu' }),
      el('p', { class: 'ajuda', text: 'L\'interruptor bloqueja tota l\'edició de la persona. Les caselles indiquen què pot modificar quan està desbloquejada. Sempre pot consultar-ho tot (excepte «Dades del full», que és només de l\'administrador).' }),
      el('div', { class: 'gestio-taula' }, [t1])
    ]));

    // Caps de departament
    var deps = {};
    files('Departaments').forEach(function (d) { deps[d.ID] = d; });
    var caps = correus.filter(function (f) { return f.Rol === 'Cap de departament'; })
      .sort(function (a, b) { return String(a.Departament).localeCompare(String(b.Departament), 'ca') || String(a.Correu).localeCompare(String(b.Correu), 'ca'); });
    var t2 = el('table', { class: 'taula-gestio taula-permisos' }, [el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Departament' }), el('th', { text: 'Cap de departament' }), el('th', { text: 'Edició de la persona', title: 'Bloqueja només aquesta persona' }),
      el('th', { text: 'Departament sencer', title: 'Bloqueja tots els caps del departament (el mateix que la columna Bloquejat del tauler)' }),
      el('th', { text: 'Edició d\'horaris', class: 'c', title: 'Li deixes moure blocs de dia i hora a l\'editor d\'horaris' })
    ])])]);
    var c2 = el('tbody'), vist = {};
    caps.forEach(function (f) {
      var dep = deps[f.Departament], bloq = f['Edició bloquejada'] === true, correu = String(f.Correu || '');
      var primer = !vist[f.Departament]; vist[f.Departament] = true;
      var depBloq = dep && dep['Edició bloquejada'] === true;
      var cDep = el('td');
      if (primer && dep) cDep.appendChild(interruptor(!depBloq, function (v) { desaDep(dep, !v); }, 'Bloqueja o desbloqueja tot el departament'));
      else if (!dep) cDep.appendChild(el('span', { class: 'suau', text: 'Departament desconegut' }));
      c2.appendChild(el('tr', { class: bloq || depBloq ? 'fila-bloquejada' : '' }, [
        el('td', {}, primer ? [el('strong', { text: f.Departament || '—' }), el('div', { class: 'suau', text: dep ? dep.Nom : '' })] : []),
        el('td', {}, [el('strong', { text: f['Càrrec'] || correu }), el('div', { class: 'suau', text: [nomDe(correu), correu].filter(Boolean).join(' · ') })]),
        el('td', {}, [interruptor(!bloq, function (v) { desa(f, { bloquejat: !v }, v ? 'Edició desbloquejada' : 'Edició bloquejada'); })]),
        cDep,
        el('td', { class: 'c' }, [casellaHoraris(f, bloq)])
      ]));
    });
    if (!caps.length) c2.appendChild(el('tr', {}, [el('td', { colspan: '5', class: 'buit', text: 'No hi ha cap cap de departament a Correus.' })]));
    t2.appendChild(c2);
    arrel.appendChild(el('section', { class: 'seccio-meva' }, [
      el('h2', { text: 'Caps de departament' }),
      el('p', { class: 'ajuda', text: 'Pots bloquejar una persona concreta (per exemple, el cap de seminari) o el departament sencer. Si està bloquejat, pot consultar l\'assignació però no modificar-la ni publicar-la.' }),
      el('div', { class: 'gestio-taula' }, [t2])
    ]));
    seccioCoordinacio(arrel, correus);
    seccioHorariVisible(arrel);
  }

  function teHoraris(f) { return String(f[COL_AREES] || '').split(/[;,]/).map(function (x) { return x.trim(); }).indexOf('Horaris') >= 0; }
  function casellaHoraris(f, bloq) {
    var c = el('input', { type: 'checkbox', title: 'Pot moure blocs de dia i hora a l\'editor d\'horaris (un cap de departament, només els del seu departament)' });
    c.checked = teHoraris(f); c.disabled = bloq;
    c.addEventListener('change', function () { desa(f, { arees: c.checked ? ['Horaris'] : [] }, c.checked ? 'Pot editar horaris' : 'Ja no pot editar horaris'); });
    return c;
  }
  function seccioCoordinacio(arrel, correus) {
    var co = correus.filter(function (f) { return f.Rol === 'Coordinació'; });
    if (!co.length) return;
    var t = el('table', { class: 'taula-gestio taula-permisos' }, [el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Coordinació' }), el('th', { text: 'Edició', title: 'Bloqueja tota l\'edició de la persona' }),
      el('th', { text: 'Edició d\'horaris', class: 'c' })])])]);
    var cos = el('tbody');
    co.forEach(function (f) {
      var bloq = f['Edició bloquejada'] === true, correu = String(f.Correu || '');
      cos.appendChild(el('tr', { class: bloq ? 'fila-bloquejada' : '' }, [
        el('td', {}, [el('strong', { text: f['Càrrec'] || correu }), el('div', { class: 'suau', text: [nomDe(correu), correu].filter(Boolean).join(' · ') })]),
        el('td', {}, [interruptor(!bloq, function (v) { desa(f, { bloquejat: !v }, v ? 'Edició desbloquejada' : 'Edició bloquejada'); })]),
        el('td', { class: 'c' }, [casellaHoraris(f, bloq)])
      ]));
    });
    t.appendChild(cos);
    arrel.appendChild(el('section', { class: 'seccio-meva' }, [
      el('h2', { text: 'Coordinació' }),
      el('p', { class: 'ajuda', text: 'La coordinació només consulta. Si vols, li pots deixar editar els horaris.' }),
      el('div', { class: 'gestio-taula' }, [t])
    ]));
  }

  /* ----- Qui del professorat pot veure el seu horari ----- */
  var obertsDep = {};
  function horariVisible(f) { return f['Horari visible'] !== false; }
  function desaVisible(acrs, visible, text) {
    if (!acrs.length) return;
    A.carregant(true, 'Desant…');
    A.api('desaHorariVisible', { acronims: acrs, visible: visible }).then(function () {
      A.carregant(false);
      var t = A.estat.pestanyes.Professorat, set = {};
      acrs.forEach(function (a) { set[a] = true; });
      if (t.columnes.indexOf('Horari visible') < 0) t.columnes.push('Horari visible');
      t.files.forEach(function (f) {
        if (set[String(f['Acrònim'])]) f['Horari visible'] = visible;
        else if (f['Horari visible'] === undefined || f['Horari visible'] === '') f['Horari visible'] = true;
      });
      A.toast(text, 'ok');
      pinta();
    }).catch(function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); pinta(); });
  }
  function seccioHorariVisible(arrel) {
    var prof = files('Professorat').filter(function (f) { return f['Acrònim']; });
    var deps = {}, nomsDep = {};
    files('Departaments').forEach(function (d) { nomsDep[d.ID] = d.Nom || ''; });
    prof.forEach(function (f) { var d = String(f.Departament || '(sense departament)'); (deps[d] = deps[d] || []).push(f); });
    var totsAcr = prof.map(function (f) { return String(f['Acrònim']); });
    var nVis = prof.filter(horariVisible).length;
    var cap = el('div', { class: 'eines-gestio' }, [
      el('span', { class: 'vis-compte', text: nVis + ' de ' + prof.length + ' docents ' + (A.estat.cursos && A.estat.cursos.mestre
        ? 'el poden veure quan l\'estat del curs ho permeti' + (prof.length - nVis ? ' · ' + (prof.length - nVis) + ' amb l\'horari amagat' : '')
        : 'poden veure el seu horari') }),
      el('button', { type: 'button', class: 'boto boto-petit', text: '✓ Tots', title: 'Tot el professorat pot veure el seu horari' }),
      el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '✕ Ningú', title: 'Ningú del professorat pot veure el seu horari' }),
      el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: obertsAlgun() ? '▸ Plega els departaments' : '▾ Desplega els departaments' })
    ]);
    function obertsAlgun() { return Object.keys(obertsDep).some(function (k) { return obertsDep[k]; }); }
    cap.children[1].addEventListener('click', function () { desaVisible(totsAcr, true, 'Tot el professorat pot veure el seu horari'); });
    cap.children[2].addEventListener('click', function () { desaVisible(totsAcr, false, 'Ningú del professorat pot veure el seu horari'); });
    cap.children[3].addEventListener('click', function () {
      var obrir = !obertsAlgun();
      Object.keys(deps).forEach(function (d) { obertsDep[d] = obrir; });
      pinta();
    });
    var llista = el('div', { class: 'vis-deps' });
    Object.keys(deps).sort(function (a, b) { return a.localeCompare(b, 'ca'); }).forEach(function (d) {
      var fs = deps[d].sort(function (a, b) { return String(a['Acrònim']).localeCompare(String(b['Acrònim']), 'ca'); });
      var nv = fs.filter(horariVisible).length;
      var chk = el('input', { type: 'checkbox', title: 'Tot el departament' });
      chk.checked = nv === fs.length; chk.indeterminate = nv > 0 && nv < fs.length;
      chk.addEventListener('change', function () {
        desaVisible(fs.map(function (f) { return String(f['Acrònim']); }), chk.checked, d + ': ' + (chk.checked ? 'tothom pot veure el seu horari' : 'ningú pot veure el seu horari'));
      });
      var obert = !!obertsDep[d];
      var fletxa = el('button', { type: 'button', class: 'vis-fletxa', text: obert ? '▾' : '▸', title: obert ? 'Plega' : 'Mostra el professorat' });
      fletxa.addEventListener('click', function () { obertsDep[d] = !obert; pinta(); });
      var capDep = el('div', { class: 'vis-dep-cap' }, [fletxa, el('label', {}, [chk, el('span', { class: 'xip', text: d }), ' ', el('span', { text: nomsDep[d] || '' })]),
        el('span', { class: 'suau', text: nv + '/' + fs.length })]);
      var bloc = el('div', { class: 'vis-dep' + (obert ? ' obert' : '') }, [capDep]);
      if (obert) bloc.appendChild(el('div', { class: 'vis-docents' }, fs.map(function (f) {
        var c = el('input', { type: 'checkbox' });
        c.checked = horariVisible(f);
        c.addEventListener('change', function () { desaVisible([String(f['Acrònim'])], c.checked, f['Acrònim'] + (c.checked ? ' pot veure el seu horari' : ' ja no pot veure el seu horari')); });
        return el('label', { class: 'vis-docent' }, [c, el('strong', { text: f['Acrònim'] }), ' ' + [f.Nom, f['Cognom 1']].filter(Boolean).join(' ')]);
      })));
      llista.appendChild(bloc);
    });
    arrel.appendChild(el('section', { class: 'seccio-meva' }, [
      el('h2', { text: 'Horari visible per al professorat' }),
      el('p', { class: 'ajuda', text: (A.estat.cursos && A.estat.cursos.mestre
        ? 'Primer mana l\'estat del curs (i, a «Horaris provisionals», el xec del cap a l\'Assignació): aquí només pots AMAGAR l\'horari a qui el veuria. Qui té la casella desmarcada no veu cap horari (ni el seu, ni el dels companys, grups o aules). '
        : 'Tria qui del professorat pot veure els horaris (el seu, el dels companys, els grups i les aules): tothom, ningú, per departament o un a un. ')
        + 'La coordinació també segueix aquesta tria. L\'administrador, l\'equip directiu i els caps de departament els veuen sempre.' }),
      cap, llista
    ]));
  }

  window.Permisos = {
    disponible: function () { A = window.App; return esAdmin() && !!A.estat.pestanyes.Correus; },
    pinta: pinta
  };
})();
