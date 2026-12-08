/* Assignació docent · Fase 5: "Les meves hores" (cada docent veu les seves classes, càrrecs i hores) */
(function () {
  'use strict';

  var A = null;
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, f) { return A.el(t, a, f); }
  function files(nom) { var t = A.estat.pestanyes[nom]; return t ? t.files.filter(function (f) { return f.Actiu !== false; }) : []; }
  function num(x) { var n = Number(String(x == null ? '' : x).replace(',', '.')); return isNaN(n) ? 0 : n; }
  function fmt(n) { return (Math.round(n * 100) / 100).toString().replace('.', ','); }
  function hm(n) { return window.Assignacio.fmtHM(n); }
  function nomesProfessorat() { var r = A.estat.perfil.rols; return r.length === 1 && r[0] === 'Professorat'; }

  function pinta() {
    A = window.App;
    var arrel = $('vista-meva');
    arrel.innerHTML = '';
    if (A.estat.perfil.horariOcult) {
      arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Les meves hores' })])]));
      arrel.appendChild(el('p', { class: 'avis avis-info', text: 'El teu horari encara no es pot consultar. Quan estigui a punt, el podràs veure aquí i a la pestanya Horari.' }));
      return;
    }
    var ctx = window.Assignacio.context(), acrs = A.estat.perfil.acronims || [];
    var moduls = {}, grups = {};
    ['Mòduls', 'Matèries ESO', 'Matèries Batxillerat'].forEach(function (n) { files(n).forEach(function (m) { moduls[m.ID] = m; }); });
    files('Grups').forEach(function (g) { grups[g.ID] = g; });

    if (nomesProfessorat()) arrel.appendChild(avisPublicats(ctx));

    acrs.forEach(function (acr) {
      var d = ctx.docents[acr];
      if (!d) { arrel.appendChild(el('p', { class: 'avis avis-alerta', text: 'No trobo l\'acrònim ' + acr + ' al professorat actiu.' })); return; }
      var cap = el('div', { class: 'cap-dep' }, [
        el('div', { class: 'cap-dep-titol' }, [el('span', { class: 'xip', text: acr }), el('h1', { text: d.nom })]),
        el('div', { class: 'indicadors' }, [
          indicador(hm(d.classes), 'de classe', 'ok'),
          indicador(hm(d.pendL), 'lectives per adjudicar', d.pendL < 0 ? 'no' : 'ok'),
          indicador(hm(d.guardies), 'de guàrdia', d.guardies < 0 ? 'no' : 'ok'),
          indicador(hm(d.centreDisp), 'puntuals al centre', d.centreDisp < 0 ? 'no' : 'ok')
        ])
      ]);
      arrel.appendChild(cap);

      // Franges d'hores
      arrel.appendChild(el('div', { class: 'franges' }, [
        franja('Hores lectives', [['Base', d.lect], ['Càrrecs', d.cLect - d.tutoria - d.plaLector], ['Tutoria', d.tutoria], ['Pla lector', d.plaLector], ['Classes', d.classes], ['Per adjudicar', d.pendL]]),
        franja('Hores de dedicació', [['Base', d.ded], ['Càrrecs', d.cDed], ['Reunions', d.reunio], ['Disponibles', d.dedDisp], ['Guàrdies', d.guardies]]),
        franja('Hores puntuals al centre', [['Base', d.centre], ['Càrrecs', d.cCentre], ['Disponibles', d.centreDisp]])
      ]));

      // Classes
      var blocs = ctx.blocs.filter(function (b) { return String(b['Docent 1']) === acr || String(b['Docent 2']) === acr; })
        .sort(function (a, b) { return (dies(a) + a.Grup + a['Mòdul']).localeCompare(dies(b) + b.Grup + b['Mòdul'], 'ca'); });
      var tc = el('table', { class: 'taula-gestio' }, [el('thead', {}, [el('tr', {}, ['Horari', 'Grup', 'Mòdul', 'Hores', 'Modalitat', 'Amb', 'Espais'].map(function (x) { return el('th', { text: x, class: x === 'Hores' ? 'n' : null }); }))])]);
      var cos = el('tbody');
      blocs.forEach(function (b) {
        var soc2 = String(b['Docent 2']) === acr;
        var codi = soc2 && b.Modalitat === 'Desdoblament' ? (b['Mòdul 2'] || b['Mòdul']) : b['Mòdul'];
        var g = grups[b.Grup], m = g ? moduls[g.Cicle + '-' + codi] : null;
        var company = soc2 ? b['Docent 1'] : b['Docent 2'];
        cos.appendChild(el('tr', {}, [
          el('td', { class: 'id-petit', text: b.Dia ? b.Dia + ' ' + (b.Inici || '') + '–' + (b.Final || '') : '—' }),
          el('td', { text: b.Grup }), el('td', {}, [el('span', { class: 'id-petit', text: codi + ' ' }), m ? m.Nom : '']),
          el('td', { class: 'n', text: fmt(num(b.Durada)) }), el('td', { class: 'suau', text: b.Modalitat }),
          el('td', { text: b.Modalitat === 'Sol' ? '' : (company || '—') }),
          el('td', { class: 'suau', text: (soc2 && b.Modalitat === 'Desdoblament' ? b['Espais 2'] : b['Espais 1']) || '' })
        ]));
      });
      if (!blocs.length) cos.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'buit', text: 'Encara no tens cap bloc de classe assignat (o el departament encara no l\'ha publicat).' })]));
      else cos.appendChild(el('tr', { class: 'fila-total' }, [el('td', { colspan: '3', text: 'Total' }), el('td', { class: 'n', text: hm(d.classes) }), el('td', { colspan: '3' })]));
      tc.appendChild(cos);
      arrel.appendChild(el('section', { class: 'seccio-meva' }, [el('h2', { text: 'Les meves classes' }), el('div', { class: 'gestio-taula' }, [tc])]));

      // Càrrecs i reunió
      var tk = el('table', { class: 'taula-gestio' }, [el('thead', {}, [el('tr', {}, ['Càrrec', 'Descripció', 'L', 'D', 'C'].map(function (x, i) { return el('th', { text: x, class: i > 1 ? 'n' : null }); }))])]);
      var cos2 = el('tbody');
      d.carrecs.forEach(function (c) {
        cos2.appendChild(el('tr', {}, [el('td', { text: c['Càrrec'] || '' }), el('td', { class: 'suau', text: c['Nom a la llegenda'] || '' }),
          el('td', { class: 'n', text: num(c['Hores lectives']) ? fmt(num(c['Hores lectives'])) : '' }),
          el('td', { class: 'n', text: num(c['Hores dedicació']) ? fmt(num(c['Hores dedicació'])) : '' }),
          el('td', { class: 'n', text: num(c['Hores centre']) ? fmt(num(c['Hores centre'])) : '' })]));
      });
      if (d.reunioId) cos2.appendChild(el('tr', {}, [el('td', { text: 'Reunió de departament / equip docent' }), el('td', { class: 'suau', text: d.reunioId }),
        el('td'), el('td', { class: 'n', text: fmt(d.reunioDep) }), el('td')]));
      if (!d.carrecs.length && !d.reunioId) cos2.appendChild(el('tr', {}, [el('td', { colspan: '5', class: 'buit', text: 'Sense càrrecs.' })]));
      tk.appendChild(cos2);
      arrel.appendChild(el('section', { class: 'seccio-meva' }, [el('h2', { text: 'Els meus càrrecs i reunions' }), el('div', { class: 'gestio-taula' }, [tk])]));
    });
  }

  function dies(b) { var i = ['Dilluns', 'Dimarts', 'Dimecres', 'Dijous', 'Divendres'].indexOf(b.Dia); return (i < 0 ? 9 : i) + (b.Inici || '99:99'); }
  function indicador(valor, text, tipus) {
    return el('div', { class: 'indicador ' + tipus }, [el('span', { class: 'valor', text: valor }), el('span', { class: 'text', text: text })]);
  }
  function franja(titol, parells) {
    return el('div', { class: 'franja' }, [el('h3', { text: titol })].concat(parells.map(function (p) {
      return el('div', { class: 'franja-fila' }, [el('span', { text: p[0] }), el('strong', { class: p[1] < 0 ? 'negatiu' : '', text: hm(p[1]) })]);
    })));
  }
  function avisPublicats(ctx) {
    var amb = {};
    ctx.mpg.forEach(function (f) { if (f.Departament) amb[f.Departament] = true; });
    var pub = [], pend = [];
    Object.keys(amb).sort().forEach(function (d) { ((ctx.deps[d] || {})['Publicat al professorat'] === true ? pub : pend).push(d); });
    return el('p', { class: 'avis avis-info', text: pend.length
      ? 'Només surten les classes dels departaments que ja han publicat l\'assignació (' + (pub.join(', ') || 'cap encara') + '). Pendents de publicar: ' + pend.join(', ') + '.'
      : 'Tots els departaments han publicat l\'assignació.' });
  }

  window.Meva = {
    disponible: function () {
      A = window.App;
      return !!window.Assignacio && !!A.estat.pestanyes.Blocs && ((A.estat.perfil && A.estat.perfil.acronims) || []).length > 0;
    },
    pinta: pinta
  };
})();
