/* Cursos (només administrador): llista de cursos del full mestre, curs nou, estat, per defecte i visibilitat. */
(function () {
  'use strict';
  var A, modal = null;
  function el(t, a, f) { return A.el(t, a, f); }
  function boto(text, classe, fn, titol) {
    var b = el('button', { type: 'button', class: 'boto ' + (classe || ''), text: text, title: titol || '' });
    b.addEventListener('click', fn);
    return b;
  }
  function obreModal(titol, contingut, accions) {
    tancaModal();
    var fons = el('div', { class: 'modal-fons' });
    var caixa = el('div', { class: 'modal' }, [el('h3', { text: titol })].concat(contingut)
      .concat([el('div', { class: 'accions' }, [el('span', { class: 'espai' })].concat(accions))]));
    fons.appendChild(caixa);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tancaModal(); });
    caixa.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') tancaModal(); });
    document.body.appendChild(fons);
    modal = fons;
  }
  function tancaModal() { if (modal) { modal.remove(); modal = null; } }
  function crida(accio, p, text) {
    A.carregant(true, text);
    return A.api(accio, p).then(function (r) {
      A.carregant(false);
      A.estat.cursos = r; A.pintaCurs(); pinta();
      return r;
    }, function (e) { A.carregant(false); if (!A.errorSessio(e)) A.toast(e.message, 'error'); throw e; });
  }
  function seguent(cursos) {
    var max = cursos.reduce(function (m, c) { return Math.max(m, Number(String(c.Curs).slice(0, 4)) || 0); }, new Date().getFullYear() - 1);
    return (max + 1) + '-' + (max + 2);
  }

  function pinta() {
    A = window.App;
    var arrel = document.getElementById('vista-cursos');
    arrel.innerHTML = '';
    var info = A.estat.cursos;
    arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [
      el('h1', { text: 'Cursos' }),
      el('p', { class: 'subtitol', text: 'Cada curs té el seu full de Google. Aquí es creen, s\'activen i es tanquen.' })])]));
    if (!info || !info.mestre) {
      arrel.appendChild(el('div', { class: 'avis avis-info' }, [
        el('p', { text: 'Encara no hi ha full mestre: l\'app treballa amb un sol full.' }),
        el('p', { text: 'Per tenir més d\'un curs, cal crear el full mestre i posar-hi l\'Apps Script (ho tens explicat a les instruccions que t\'he enviat).' })]));
      return;
    }
    var cursos = info.cursos || [];
    var eines = el('div', { class: 'eines-gestio' }, [
      boto('+ Nou curs', '', function () { formulariNou(cursos); }),
      info.urlMestre ? el('a', { class: 'boto boto-secundari', href: info.urlMestre, target: '_blank', rel: 'noopener', text: 'Obre el full mestre ↗' }) : null
    ]);
    arrel.appendChild(eines);
    var t = el('table', { class: 'taula-gestio taula-cursos' }, [el('thead', {}, [el('tr', {}, ['Curs', 'Estat', 'Per defecte', 'Visible al professorat', 'Copiat de', 'Full', ''].map(function (x) { return el('th', { text: x }); }))])]);
    var cos = el('tbody');
    cursos.forEach(function (c) {
      var actual = info.curs && info.curs.ID === c.ID;
      var est = el('select', {}, ['En preparació', 'Actiu', 'Tancat'].map(function (e) { var o = el('option', { value: e, text: e }); if (e === c.Estat) o.selected = true; return o; }));
      est.addEventListener('change', function () { crida('desaCurs', { id: c.ID, Estat: est.value }, 'Desant…').catch(function () {}); });
      var def = el('input', { type: 'radio', name: 'curs-defecte', title: 'El curs que s\'obre en entrar a l\'app' });
      def.checked = c['Per defecte'];
      def.addEventListener('change', function () { crida('desaCurs', { id: c.ID, 'Per defecte': true }, 'Desant…').catch(function () {}); });
      var vis = el('input', { type: 'checkbox', title: 'El professorat pot veure aquest curs' });
      vis.checked = c['Visible al professorat'];
      vis.addEventListener('change', function () { crida('desaCurs', { id: c.ID, 'Visible al professorat': vis.checked }, 'Desant…').catch(function () {}); });
      var origen = cursos.filter(function (x) { return x.ID === c["Curs d'origen"]; })[0];
      var acc = el('td', { class: 'accions-cel' });
      if (!actual) acc.appendChild(boto('Obre a l\'app', 'boto-petit', function () { A.canviaCurs(c.ID); A.canviaMode('horari'); }));
      else acc.appendChild(el('span', { class: 'etiqueta-petita', text: 'Ets aquí' }));
      if (c.Estat === 'En preparació' && !c['Per defecte']) {
        acc.appendChild(boto('↺ Torna a crear', 'boto-petit boto-secundari', function () { tornaACrear(c, origen); }, 'Esborra el full d\'aquest curs i el torna a crear des del curs d\'origen (per fer proves)'));
        acc.appendChild(boto('Esborra', 'boto-petit boto-perill', function () { esborra(c); }));
      }
      cos.appendChild(el('tr', { class: actual ? 'curs-actual' : '' }, [
        el('td', {}, [el('strong', { text: c.Curs })]), el('td', {}, [est]), el('td', { class: 'centre' }, [def]), el('td', { class: 'centre' }, [vis]),
        el('td', { class: 'suau', text: origen ? origen.Curs : '' }),
        el('td', {}, [c.url ? el('a', { href: c.url, target: '_blank', rel: 'noopener', text: 'Obre ↗' }) : null]), acc]));
    });
    t.appendChild(cos);
    arrel.appendChild(el('div', { class: 'gestio-taula' }, [t]));
    arrel.appendChild(el('div', { class: 'cursos-llegenda' }, [
      el('p', {}, [el('strong', { text: 'En preparació: ' }), 'el professorat no el veu; l\'equip directiu i els caps hi poden treballar.']),
      el('p', {}, [el('strong', { text: 'Actiu: ' }), 'el curs en marxa.']),
      el('p', {}, [el('strong', { text: 'Tancat: ' }), 'només es pot consultar (l\'administrador encara el pot modificar).']),
      el('p', {}, [el('strong', { text: 'Per defecte: ' }), 'el curs que s\'obre en entrar. ', el('strong', { text: 'Visible al professorat: ' }), 'el professorat el pot veure.'])]));
  }

  function formulariNou(cursos) {
    var nom = el('input', { type: 'text', value: seguent(cursos), maxlength: '9', placeholder: '2027-2028' });
    var actual = A.estat.cursos.curs;
    var origen = el('select', {}, cursos.map(function (c) { var o = el('option', { value: c.ID, text: c.Curs + ' (' + c.Estat.toLowerCase() + ')' }); if (c.ID === actual.ID) o.selected = true; return o; }));
    obreModal('Nou curs', [
      el('label', { class: 'camp' }, [el('span', { text: 'Curs' }), nom]),
      el('label', { class: 'camp' }, [el('span', { text: 'Es copia del curs' }), origen]),
      el('div', { class: 'cursos-que' }, [
        el('p', {}, [el('strong', { text: 'Es copia: ' }), 'departaments, especialitats, cicles, grups, mòduls, matèries, espais, franges, reunions, configuració, professorat i places de càrrec.']),
        el('p', {}, [el('strong', { text: 'Comença buit: ' }), 'blocs (els caps els poden copiar del curs anterior), guàrdies, reunions i dedicacions, substitucions, desiderates i registre.']),
        el('p', {}, [el('strong', { text: 'Professorat: ' }), 'els definitius surten com a «Continua» i la resta, «Pendent de confirmar».']),
        el('p', { class: 'ajuda', text: 'El curs es crea «En preparació»: el professorat no el veurà fins que el facis visible. Tarda uns segons.' })])
    ], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Crea el curs', '', function () {
        var n = nom.value.trim();
        if (!/^\d{4}-\d{4}$/.test(n)) { A.toast('El curs ha de ser com 2027-2028.', 'error'); return; }
        tancaModal();
        crida('nouCurs', { curs: n, origen: origen.value }, 'Creant el curs ' + n + '… (pot tardar una mica)').then(function () {
          A.toast('Curs ' + n + ' creat. Obre\'l amb «Obre a l\'app».', 'ok');
        }).catch(function () {});
      })
    ]);
  }

  function esborra(c) {
    obreModal('Esborrar el curs ' + c.Curs, [
      el('p', { text: 'El full del curs ' + c.Curs + ' anirà a la paperera de Google Drive i desapareixerà de la llista. Tot el que s\'hi hagi fet es perd.' })
    ], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Esborra', 'boto-perill', function () {
        tancaModal();
        var eraAqui = A.estat.cursos.curs && A.estat.cursos.curs.ID === c.ID;
        crida('esborraCurs', { id: c.ID }, 'Esborrant…').then(function (r) {
          A.toast('Curs ' + c.Curs + ' esborrat', 'ok');
          if (eraAqui && r.curs) { A.estat.curs = null; A.canviaCurs(r.curs.ID); }
        }).catch(function () {});
      })
    ]);
  }

  function tornaACrear(c, origen) {
    if (!origen) { A.toast('No sé de quin curs es va copiar. Esborra\'l i crea\'l de nou.', 'error'); return; }
    obreModal('Tornar a crear el curs ' + c.Curs, [
      el('p', { text: 'S\'esborrarà el full del curs ' + c.Curs + ' (amb tot el que s\'hi hagi fet) i se\'n crearà un de nou copiant el ' + origen.Curs + ', com el primer dia.' }),
      el('p', { class: 'ajuda', text: 'Serveix per fer proves i tornar a començar de zero.' })
    ], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Torna a crear', 'boto-perill', function () {
        tancaModal();
        var tornar = A.estat.cursos.curs && A.estat.cursos.curs.ID === c.ID;
        crida('esborraCurs', { id: c.ID }, 'Esborrant…').then(function () {
          return crida('nouCurs', { curs: c.Curs, origen: origen.ID }, 'Creant de nou el curs ' + c.Curs + '…');
        }).then(function (r) {
          A.toast('Curs ' + c.Curs + ' tornat a crear', 'ok');
          if (tornar) { var nou = (r.cursos || []).filter(function (x) { return x.Curs === c.Curs; })[0]; if (nou) A.canviaCurs(nou.ID); }
        }).catch(function () {});
      })
    ]);
  }

  window.Cursos = { pinta: pinta };
})();
