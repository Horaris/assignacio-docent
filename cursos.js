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
    var t = el('table', { class: 'taula-gestio taula-cursos' }, [el('thead', {}, [el('tr', {}, ['Curs', 'Estat', 'Per defecte', 'Copiat de', 'Full', ''].map(function (x) { return el('th', { text: x }); }))])]);
    var cos = el('tbody');
    cursos.forEach(function (c) {
      var actual = info.curs && info.curs.ID === c.ID;
      var estatC = c.Estat === 'Actiu' ? 'Productiu' : c.Estat;
      var est = el('select', {}, A.ESTATS_CURS.map(function (e, i) { var o = el('option', { value: e[0], text: (i + 1) + '. ' + e[0] }); if (e[0] === estatC) o.selected = true; return o; }));
      est.addEventListener('change', function () {
        var nou = est.value, txt = A.ESTATS_CURS.filter(function (e) { return e[0] === nou; })[0][2];
        if (!window.confirm('Passar el curs ' + c.Curs + ' a «' + nou + '»?\n\n' + txt)) { est.value = estatC; return; }
        crida('desaCurs', { id: c.ID, Estat: nou }, 'Desant…').catch(function () { est.value = estatC; });
      });
      var def = el('input', { type: 'radio', name: 'curs-defecte', title: 'El curs que s\'obre en entrar a l\'app' });
      def.checked = c['Per defecte'];
      def.addEventListener('change', function () { crida('desaCurs', { id: c.ID, 'Per defecte': true }, 'Desant…').catch(function () {}); });
      var origen = cursos.filter(function (x) { return x.ID === c["Curs d'origen"]; })[0];
      var acc = el('td', { class: 'accions-cel' });
      if (!actual) acc.appendChild(boto('Obre a l\'app', 'boto-petit', function () { A.canviaCurs(c.ID); A.canviaMode('horari'); }));
      else acc.appendChild(el('span', { class: 'etiqueta-petita', text: 'Ets aquí' }));
      if (c.Estat === 'En preparació' && !c['Per defecte']) {
        acc.appendChild(boto('↺ Torna a crear', 'boto-petit boto-secundari', function () { tornaACrear(c, origen); }, 'Esborra el full d\'aquest curs i el torna a crear des del curs d\'origen (per fer proves)'));
        acc.appendChild(boto('Esborra', 'boto-petit boto-perill', function () { esborra(c); }));
      }
      cos.appendChild(el('tr', { class: actual ? 'curs-actual' : '' }, [
        el('td', {}, [el('strong', { text: c.Curs }), c.proves ? accesProves(c) : null]), el('td', {}, [est]), el('td', { class: 'centre' }, [def]),
        el('td', { class: 'suau', text: origen ? origen.Curs : '' }),
        el('td', {}, [c.url ? el('a', { href: c.url, target: '_blank', rel: 'noopener', text: 'Obre ↗' }) : null]), acc]));
    });
    t.appendChild(cos);
    arrel.appendChild(el('div', { class: 'gestio-taula' }, [t]));
    arrel.appendChild(el('div', { class: 'cursos-llegenda' }, A.ESTATS_CURS.map(function (e, i) {
      return el('p', {}, [el('strong', { text: e[1] + ' ' + (i + 1) + '. ' + e[0] + ': ' }), e[2]]);
    }).concat([el('p', {}, [el('strong', { text: 'Per defecte: ' }), 'el curs que s\'obre en entrar. Si qui entra no hi té accés (per exemple, un curs en preparació), se li obre el curs productiu.'])])));
  }

  /** Curs de proves: per defecte, ni els caps ni el professorat no el veuen ni l'editen; l'administrador ho pot obrir. */
  function accesProves(c) {
    var a = c.accesProves || {}, caixa = el('div', { class: 'acces-proves' }, [el('div', { class: 'acces-proves-tit', text: '🧪 Curs de proves · accés (fora de l\'administrador i l\'equip directiu)' })]);
    var xec = function (k, text, tip) {
      var i = el('input', { type: 'checkbox' }); i.checked = !!a[k];
      i.addEventListener('change', function () {
        var nou = Object.assign({}, a); nou[k] = i.checked;
        if (k === 'editaCaps' && i.checked) nou.veuCaps = true;
        if (k === 'editaProf' && i.checked) nou.veuProf = true;
        if (k === 'veuCaps' && !i.checked) nou.editaCaps = false;
        if (k === 'veuProf' && !i.checked) nou.editaProf = false;
        crida('desaCurs', { id: c.ID, 'Accés proves': Object.keys(nou).filter(function (x) { return nou[x]; }).join(', ') }, 'Desant…').catch(function () { i.checked = !i.checked; });
      });
      return el('label', { class: 'acces-proves-xec', title: tip }, [i, el('span', { text: ' ' + text })]);
    };
    caixa.appendChild(el('div', { class: 'acces-proves-fila' }, [el('span', { class: 'suau', text: 'Caps de departament:' }),
      xec('veuCaps', 'el veuen', 'Els caps el poden obrir i consultar (segons l\'estat del curs)'), xec('editaCaps', 'el poden editar', 'Els caps hi poden fer canvis (segons l\'estat del curs)')]));
    caixa.appendChild(el('div', { class: 'acces-proves-fila' }, [el('span', { class: 'suau', text: 'Professorat:' }),
      xec('veuProf', 'el veu', 'El professorat el pot obrir i consultar (segons l\'estat del curs)'), xec('editaProf', 'el pot editar', 'El professorat hi pot fer canvis (desiderates…)')]));
    if (c.Estat === 'En preparació') caixa.appendChild(el('div', { class: 'suau', text: 'Mentre és «En preparació», igualment només el veieu l\'administrador i l\'equip directiu.' }));
    return caixa;
  }

  function formulariNou(cursos) {
    var nom = el('input', { type: 'text', value: seguent(cursos), maxlength: '9', placeholder: '2027-2028' });
    var actual = A.estat.cursos.curs;
    var origen = el('select', {}, cursos.map(function (c) { var o = el('option', { value: c.ID, text: c.Curs + ' (' + c.Estat.toLowerCase() + ')' }); if (c.ID === actual.ID) o.selected = true; return o; }));
    var proves = el('input', { type: 'checkbox' });
    var campNom = el('label', { class: 'camp' }, [el('span', { text: 'Curs' }), nom]);
    var queNou, queProves = el('div', { class: 'cursos-que', style: 'display:none' }, [
      el('p', {}, [el('strong', { text: 'Còpia de proves: ' }), 'es copia tot el curs triat tal com és ara (blocs, horaris, sessions, desiderates…) en un full nou que es diu «… (proves)».']),
      el('p', {}, ['Hi pots provar el motor i desar sense tocar el curs de debò. Es crea «En preparació»: només el veuen l\'administrador i l\'equip directiu. Quan no el necessitis, l\'esborres o el tornes a crear.'])]);
    proves.addEventListener('change', function () {
      nom.value = proves.checked ? '' : seguent(cursos); campNom.style.display = proves.checked ? 'none' : ''; queNou.style.display = proves.checked ? 'none' : ''; queProves.style.display = proves.checked ? '' : 'none'; });
    obreModal('Nou curs', [
      el('label', { class: 'camp camp-xec' }, [proves, el('span', { text: ' 🧪 Còpia de proves d\'un curs (ho copia tot, també els horaris)' })]),
      campNom,
      el('label', { class: 'camp' }, [el('span', { text: 'Es copia del curs' }), origen]),
      queProves,
      queNou = el('div', { class: 'cursos-que' }, [
        el('p', {}, [el('strong', { text: 'Es copia: ' }), 'departaments, especialitats, cicles, grups, mòduls, matèries, espais, franges, reunions, configuració, professorat i places de càrrec.']),
        el('p', {}, [el('strong', { text: 'Comença buit: ' }), 'blocs (els caps els poden copiar del curs anterior), guàrdies, reunions i dedicacions, substitucions, desiderates i registre.']),
        el('p', {}, [el('strong', { text: 'Professorat: ' }), 'els definitius surten com a «Continua» i la resta, «Pendent de confirmar».']),
        el('p', { class: 'ajuda', text: 'El curs es crea «En preparació»: el professorat no el veurà fins que el facis visible. Tarda uns segons.' })])
    ], [
      boto('Cancel·la', 'boto-secundari', tancaModal),
      boto('Crea el curs', '', function () {
        var n = nom.value.trim();
        if (proves.checked) n = (cursos.filter(function (c) { return c.ID === origen.value; })[0] || {}).Curs + ' (proves)';
        else if (!/^\d{4}-\d{4}$/.test(n)) { A.toast('El curs ha de ser com 2027-2028.', 'error'); return; }
        tancaModal();
        crida('nouCurs', { curs: n, origen: origen.value, proves: proves.checked }, 'Creant el curs ' + n + '… (pot tardar una mica)').then(function () {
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
          return crida('nouCurs', { curs: c.Curs, origen: origen.ID, proves: / \(proves\)$/.test(c.Curs) }, 'Creant de nou el curs ' + c.Curs + '…');
        }).then(function (r) {
          A.toast('Curs ' + c.Curs + ' tornat a crear', 'ok');
          if (tornar) { var nou = (r.cursos || []).filter(function (x) { return x.Curs === c.Curs; })[0]; if (nou) A.canviaCurs(nou.ID); }
        }).catch(function () {});
      })
    ]);
  }

  window.Cursos = { pinta: pinta };
})();
