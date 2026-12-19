/* Gestió d'Horaris · Propostes de canvi en un curs productiu.
 * Els caps proposen canvis als blocs i als horaris; l'administrador els accepta (s'apliquen) o els rebutja.
 * L'equip directiu les veu totes; cada cap, les seves. */
(function () {
  'use strict';

  var A = null, dades = null, filtre = 'Pendent';
  var $ = function (id) { return document.getElementById(id); };
  function el(t, a, c) { return A.el(t, a, c); }
  function rols() { return (A.estat.perfil && A.estat.perfil.rols) || []; }

  function carrega() {
    var arrel = $('vista-propostes');
    arrel.innerHTML = '';
    arrel.appendChild(el('p', { class: 'buit', text: 'Llegint les propostes…' }));
    window.Assignacio.progres(true, 'Llegint les propostes…');
    A.api('propostes', {}).then(function (r) {
      window.Assignacio.progres(false);
      dades = r;
      if (A.estat.cursos) A.estat.cursos.propostesPendents = r.propostes.filter(function (p) { return p.Estat === 'Pendent' && (r.potResoldre || esMeva(p)); }).length;
      A.pintaComptePropostes();
      pinta();
    }).catch(function (e) {
      window.Assignacio.progres(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }
  function esMeva(p) {
    var jo = String((A.estat.perfil && (A.estat.perfil.real || A.estat.perfil.email)) || '').toLowerCase();
    return String(p['Proposat per'] || '').toLowerCase() === jo;
  }

  function pinta() {
    A = window.App;
    var arrel = $('vista-propostes');
    if (!dades) { carrega(); return; }
    arrel.innerHTML = '';
    var cap = el('div', { class: 'registre-cap' }, [
      el('h2', { text: 'Propostes de canvi' }),
      el('p', { class: 'ajuda', text: A.estatCurs() === 'Productiu'
        ? 'El curs és productiu: els caps no canvien els blocs directament. Cada canvi queda aquí com a proposta i ' + (dades.potResoldre ? 'tu l\'has d\'acceptar (s\'aplica a l\'horari) o rebutjar.' : 'l\'administrador l\'ha d\'acceptar o rebutjar.')
        : 'Les propostes es fan quan el curs és productiu. Aquí hi ha les que s\'havien fet.' })
    ]);
    arrel.appendChild(cap);
    var seg = el('div', { class: 'segmentat' });
    ['Pendent', 'Acceptada', 'Rebutjada', 'Retirada', 'Totes'].forEach(function (x) {
      var n = dades.propostes.filter(function (p) { return x === 'Totes' || p.Estat === x; }).length;
      var b = el('button', { type: 'button', class: filtre === x ? 'actiu' : '', text: { Pendent: 'Pendents', Acceptada: 'Acceptades', Rebutjada: 'Rebutjades', Retirada: 'Retirades', Totes: 'Totes' }[x] + ' (' + n + ')' });
      b.addEventListener('click', function () { filtre = x; pinta(); });
      seg.appendChild(b);
    });
    var act = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: '↻ Actualitza' });
    act.addEventListener('click', function () { dades = null; carrega(); });
    arrel.appendChild(el('div', { class: 'eines-gestio' }, [seg, act]));

    var llista = dades.propostes.filter(function (p) { return filtre === 'Totes' || p.Estat === filtre; });
    if (!llista.length) { arrel.appendChild(el('p', { class: 'buit', text: 'No hi ha cap proposta ' + (filtre === 'Totes' ? '' : filtre.toLowerCase()) + '.' })); return; }
    llista.forEach(function (p) { arrel.appendChild(targeta(p)); });
  }

  function targeta(p) {
    var classe = { Pendent: 'pend', Acceptada: 'si', Rebutjada: 'no', Retirada: 'ret' }[p.Estat] || '';
    var cos = el('div', { class: 'proposta-cos' }, [
      el('div', { class: 'proposta-cap' }, [
        el('strong', { text: p.ID }),
        p.Departament ? el('span', { class: 'xip', text: p.Departament }) : null,
        el('span', { class: 'proposta-estat ' + classe, text: p.Estat }),
        el('span', { class: 'suau', text: (p['Proposat per'] || '') + ' · ' + (p.Data || '') })
      ]),
      el('pre', { class: 'proposta-resum', text: p.Resum || '' }),
      p.Motiu ? el('p', {}, [el('strong', { text: 'Motiu: ' }), p.Motiu]) : null,
      p['Resolt per'] ? el('p', { class: 'suau', text: p.Estat + ' per ' + p['Resolt per'] + ' · ' + (p['Data resolució'] || '') + (p.Comentari ? ' · «' + p.Comentari + '»' : '') }) : null
    ]);
    var acc = el('div', { class: 'proposta-accions' });
    if (p.Estat === 'Pendent' && dades.potResoldre) {
      var si = el('button', { type: 'button', class: 'boto boto-petit', text: '✓ Accepta i aplica' });
      si.addEventListener('click', function () { resol(p, true); });
      var no = el('button', { type: 'button', class: 'boto boto-petit boto-perill', text: '✕ Rebutja' });
      no.addEventListener('click', function () { resol(p, false); });
      acc.appendChild(si); acc.appendChild(no);
    }
    if (p.Estat === 'Pendent' && esMeva(p)) {
      var ret = el('button', { type: 'button', class: 'boto boto-petit boto-secundari', text: 'Retira-la' });
      ret.addEventListener('click', function () { retira(p); });
      acc.appendChild(ret);
    }
    return el('div', { class: 'proposta ' + classe }, [cos, acc]);
  }

  function resol(p, accepta) {
    var comentari = window.prompt(accepta
      ? 'Acceptar la proposta ' + p.ID + ' i aplicar el canvi a l\'horari?\n\nComentari per al cap (opcional):'
      : 'Rebutjar la proposta ' + p.ID + '?\n\nMotiu per al cap (opcional):', '');
    if (comentari === null) return;
    window.Assignacio.progres(true, accepta ? 'Aplicant el canvi…' : 'Desant…');
    A.api('resolProposta', { id: p.ID, accepta: accepta, comentari: comentari }).then(function () {
      window.Assignacio.progres(false);
      A.toast('Proposta ' + p.ID + (accepta ? ' acceptada i aplicada' : ' rebutjada'), 'ok');
      dades = null;
      if (accepta) A.recarregaPestanyes(['Blocs', 'Altres sessions'], true).then(function () { if (!$('vista-propostes').hidden) carrega(); });
      else carrega();
    }).catch(function (e) {
      window.Assignacio.progres(false);
      if (!A.errorSessio(e)) A.toast(e.message, 'error');
    });
  }

  function retira(p) {
    if (!window.confirm('Retirar la proposta ' + p.ID + '? L\'administrador ja no la veurà com a pendent.')) return;
    A.api('retiraProposta', { id: p.ID }).then(function () {
      A.toast('Proposta retirada', 'ok'); dades = null; carrega();
    }).catch(function (e) { if (!A.errorSessio(e)) A.toast(e.message, 'error'); });
  }

  window.Propostes = {
    disponible: function () {
      A = window.App;
      if (!(A.estat.cursos && A.estat.cursos.mestre)) return false;
      var pm = A.estat.permisos || {};
      if ('propostes' in pm) return !!pm.propostes;
      var r = rols();
      return r.indexOf('Administrador') >= 0 || r.indexOf('Equip directiu') >= 0 || r.indexOf('Cap de departament') >= 0;
    },
    pinta: function () { dades = null; pinta(); }
  };
})();
