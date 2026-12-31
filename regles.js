/* Tauler › Regles del motor: les regles del generador d'horaris explicades amb colors i dibuixos (contingut fix). */
(function () {
  'use strict';

  var O = '<span class="rm-o" title="Obligatòria: el motor no la trenca mai">O</span>';
  var P = '<span class="rm-p" title="Preferència: el motor ho intenta i, si no pot, avisa">P</span>';
  var CAND_V = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#c62828" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#d32f2f"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';
  var CAND_B = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="#14254a" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#1f3366"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';
  var CAND_O = '<svg viewBox="0 0 16 16" width="16" height="16"><path d="M5 7V5a3 3 0 0 1 5.8-1" fill="none" stroke="#777" stroke-width="2"/><rect x="2.5" y="7" width="11" height="8" rx="1.5" fill="#9e9e9e"/><circle cx="8" cy="11" r="1.3" fill="#fff"/></svg>';

  function regla(codi, tipus, text) {
    return '<li class="rm-regla"><span class="rm-codi">' + codi + '</span>' + (tipus || '<span class="rm-buit"></span>') + '<span class="rm-text">' + text + '</span></li>';
  }
  function seccio(icona, titol, color, cos) {
    return '<section class="rm-seccio" style="--rm-c:' + color + '"><h2><span class="rm-icona">' + icona + '</span>' + titol + '</h2>' + cos + '</section>';
  }
  function min(h) { var p = h.split(':'); return +p[0] * 60 + +p[1]; }
  /** Cronograma d'un torn: franges de classe i patis en una barra. */
  function cronograma(nom, franges, ini, fi) {
    var tot = min(fi) - min(ini), h = '<div class="rm-crono"><div class="rm-crono-nom">' + nom + '</div><div class="rm-crono-barra">';
    franges.forEach(function (f) {
      var a = min(f[0]) - min(ini), w = min(f[1]) - min(f[0]);
      h += '<div class="rm-fr' + (f[2] ? ' pati' : '') + '" style="left:' + (a / tot * 100) + '%;width:' + (w / tot * 100) + '%" title="' + f[0] + '–' + f[1] + '">' +
        '<b>' + (f[2] ? '☕ pati' : f[0]) + '</b></div>';
    });
    return h + '</div><div class="rm-crono-peu"><span>' + ini + '</span><span>' + fi + '</span></div></div>';
  }

  function contingut() {
    var MATI = [['8:00', '9:00'], ['9:00', '10:00'], ['10:00', '11:00'], ['11:00', '11:30', 1], ['11:30', '12:30'], ['12:30', '13:30'], ['13:30', '14:30']];
    var TARDA = [['15:00', '15:55'], ['15:55', '16:50'], ['16:50', '17:45'], ['17:45', '18:15', 1], ['18:15', '19:10'], ['19:10', '20:05'], ['20:05', '21:00']];
    var PFIH = [['15:00', '15:55'], ['15:55', '16:50'], ['16:50', '17:20', 1], ['17:20', '18:15'], ['18:15', '19:10'], ['19:10', '20:05'], ['20:05', '21:00']];
    var h = '';

    h += '<div class="rm-intro"><p>Aquestes són les regles que segueix el botó <b>⚙️ Genera horari</b>. N\'hi ha de dos tipus:</p>' +
      '<div class="rm-llegenda"><div>' + O + ' <b>Obligatòria</b>: el motor no la trenca mai. Si no pot complir-la, deixa el bloc a la safata i ho diu.</div>' +
      '<div>' + P + ' <b>Preferència</b>: el motor ho intenta. Si no pot, ho fa igualment i ho avisa.</div></div></div>';

    // Motor: tres passades
    h += seccio('⚙️', 'Com treballa el motor', '#e65100',
      '<div class="rm-flux">' +
      '<div class="rm-pas"><div class="rm-num">1</div><b>Mòduls i tutories</b><small>Totes les regles de grup i de docent</small></div><div class="rm-fletxa">➜</div>' +
      '<div class="rm-pas"><div class="rm-num">2</div><b>Guàrdies</b><small>Repartides per tot el dia</small></div><div class="rm-fletxa">➜</div>' +
      '<div class="rm-pas"><div class="rm-num">3</div><b>Dedicacions</b><small>Primer als forats del docent</small></div><div class="rm-fletxa">➜</div>' +
      '<div class="rm-pas fi"><div class="rm-num">✓</div><b>Proposta</b><small>La revises i la desas</small></div></div>' +
      '<p class="rm-nota">⏱ Fins a 4 minuts per a tothom. 10 i 15 minuts, i els càlculs de molts grups («Tota l\'FP», «ESO i Batxillerat», «Tot el centre»), només l\'administrador. «✨ Millora l\'horari actual» parteix del que hi ha a la pantalla.</p>' +
      '<p class="rm-nota">📥 Si un bloc no hi cap, va a la safata i el motor diu per què: més hores que lloc, regles que no es poden complir alhora, o poc temps de càlcul.</p>');

    // Candaus
    h += seccio('🔒', 'Candaus', '#c62828',
      '<div class="rm-candaus">' +
      '<div class="rm-cand">' + CAND_O + '<b>Obert</b><small>El motor el pot moure (amb «Canviar el mínim possible», intenta deixar-lo on és).</small></div>' +
      '<div class="rm-cand v">' + CAND_V + '<b>Vermell</b><small>Fixat: el motor no el mou. Si és a la safata, s\'hi queda. El pot treure qui el pot editar.</small></div>' +
      '<div class="rm-cand b">' + CAND_B + '<b>Blau marí</b><small>Fixat per l\'administrador: només ell el pot treure. Els caps no el poden moure ni desfixar.</small></div></div>' +
      '<p class="rm-nota">Les <b>reunions</b> porten sempre candau (el motor no les mou), però es poden moure a mà. L\'administrador fa passar el candau per obert → vermell → blau marí → obert.</p>');

    // Franges
    h += seccio('🕗', 'Franges horàries (curs 2027-28)', '#1565c0',
      cronograma('☀️ Matí (FP, ESO i Batxillerat)', MATI, '8:00', '14:30') +
      cronograma('🌙 Tarda', TARDA, '15:00', '21:00') +
      cronograma('🍳 Tarda del PFI d\'hoteleria', PFIH, '15:00', '21:00') +
      '<ul class="rm-llista">' +
      regla('B5', O, 'Cap classe durant els patis. Dues sessions seguides només s\'uneixen en un bloc si són enganxades: mai amb el pati entremig.') +
      regla('B6', O, 'Dimarts de 15:00 a 17:45 hi ha reunions: cap classe ni guàrdia.') +
      regla('B7', O, 'Cada grup fa classe al seu torn. Només un grup amb més hores que franges pot fer a l\'altre torn les hores que sobren.') +
      '</ul>');

    // Bàsiques
    h += seccio('🧱', 'Regles bàsiques', '#455a64', '<ul class="rm-llista">' +
      regla('B1', O, 'Un docent no pot ser a dos llocs alhora.') +
      regla('B2', O, 'Un grup no fa dos mòduls alhora (excepte desdoblaments i optatives).') +
      regla('B3', O, 'Cada mòdul té exactament les seves hores setmanals, en blocs de la durada definida.') +
      regla('B4', O, 'El que porta candau no es mou. Els blocs d\'altres departaments es respecten.') + '</ul>');

    // Docent
    h += seccio('👤', 'Horari del docent', '#6a1b9a', '<ul class="rm-llista">' +
      regla('D2', '', 'Desiderates: <span class="rm-des no">No</span> (' + O + ' si l\'ha validat el director) · <span class="rm-des mn">Millor no</span> ' + P + ' · <span class="rm-des ep">Es podria</span> (neutre) · <span class="rm-des si">Sí</span> ' + P) +
      regla('D3', O, 'Almenys <b>12 hores de descans</b> entre l\'última activitat d\'un dia i la primera de l\'endemà (compten classes, guàrdies, dedicacions i reunions).') +
      regla('D4', O, 'Com a màxim <b>8 hores de classe</b> el mateix dia.') +
      regla('D5', P, 'No fer classe al matí i a la tarda el mateix dia (les reunions de dimarts no compten).') +
      regla('D6', P, 'Horari compacte: pocs forats entre classes.') +
      regla('D7', O, '<b>Hora per dinar</b>: entre les 12:30 i les 15:55 ha de quedar almenys una hora lliure seguida.') + '</ul>' +
      '<div class="rm-dinar"><div class="rm-dinar-fila"><span class="rm-et ok">✓ Bé</span>' +
      '<i class="oc">12:30</i><i class="lliure">13:30 🍽 lliure</i><i class="mig">14:30</i><i class="oc">15:00</i></div>' +
      '<div class="rm-dinar-fila"><span class="rm-et ko">✗ No</span>' +
      '<i class="oc">12:30</i><i class="oc">13:30</i><i class="mig">14:30</i><i class="oc">15:00</i></div>' +
      '<small>Les tres franges 12:30, 13:30 i 15:00 no poden estar ocupades alhora (de 14:30 a 15:00 només hi ha mitja hora).</small></div>' +
      '<ul class="rm-llista">' +
      regla('J1', P, '<b>Jornada completa</b>: ve cada dia al centre, encara que només sigui amb dedicacions.') +
      regla('J2', P, '<b>Mitja jornada</b>: com a màxim 3 dies a la setmana; <b>3/4 de jornada</b>: com a màxim 4. Compta qualsevol activitat.') + '</ul>' +
      '<div class="rm-setmana"><span class="rm-et">Mitja jornada</span>' +
      ['Dl', 'Dt', 'Dc', 'Dj', 'Dv'].map(function (d, i) { return '<i class="' + (i === 1 || i === 3 ? 'buit' : 've') + '">' + d + '</i>'; }).join('') +
      '<small>3 dies amb activitat, 2 dies lliures</small></div>');

    // Grup
    h += seccio('👥', 'Horari del grup', '#2e7d32', '<ul class="rm-llista">' +
      regla('G1', O, '<b>Sense forats</b> entre la primera i l\'última classe del dia (el pati no és un forat).') +
      regla('G2', P, 'Omplir abans les primeres hores del torn que les últimes.') +
      regla('G3', P, 'Un bloc de pràctiques (taller o laboratori) no es parteix pel pati. ' + O + ' als cicles de química (CMOL, CSPF, CSAC).') +
      regla('G4', O, 'Cicles superiors: <b>IPO I (1709)</b> i <b>IPO II (1710)</b> a primera o última hora, mai entremig.') +
      regla('G5', O, 'Segon curs de CM i CS: com a màxim <b>4 sessions</b> al dia que no siguin el Projecte intermodular (la tutoria no compta). Així l\'alumnat DUAL pot fer 4 h a l\'empresa.') +
      regla('G6', O, 'Desiderates del grup: el «No» és obligatori. Per defecte, «No» a tot l\'altre torn.') + '</ul>' +
      '<div class="rm-forats"><div><span class="rm-et ok">✓ Bé</span><i class="cl">M1</i><i class="cl">M2</i><i class="pt">pati</i><i class="cl">M3</i><i></i><i></i></div>' +
      '<div><span class="rm-et ko">✗ No</span><i class="cl">M1</i><i class="forat">forat</i><i class="pt">pati</i><i class="cl">M3</i><i></i><i></i></div></div>');

    // ESO/BAT
    h += seccio('🎒', 'ESO i Batxillerat', '#00838f', '<p class="rm-nota">Quan entra un grup d\'un curs (2ESO, 4ESO, 1BAT…), hi entra tot el curs: grups-classe i optatives.</p><ul class="rm-llista">' +
      regla('E1', O, 'Els blocs d\'un mateix <b>paquet d\'optatives</b> van junts (moure\'n un mou tot el paquet).') +
      regla('E2', O, 'Mentre hi ha un paquet, cap grup-classe del curs no fa classe pròpia; dos paquets del mateix curs mai van alhora.') +
      regla('E3', '', 'Dins d\'un paquet, el mateix docent o la mateixa aula vol dir grups junts: no és un conflicte.') +
      regla('E4', O, 'Una matèria com a màxim un cop al dia per grup.') +
      regla('E5', P, 'Les hores d\'una matèria, millor en dies no seguits.') +
      regla('E6', O, 'Horari complet sense forats.') +
      regla('E7', P, 'Els blocs de 2 h, millor sense el pati entremig.') +
      regla('E8', '', 'Els blocs de tarda de Batxillerat es copien amb el mateix dia i hora del curs anterior i amb candau.') + '</ul>' +
      '<div class="rm-paquet"><span class="rm-et">Paquet «4ESO Dj 10:10»</span><i>Francès</i><i>Música</i><i>Tecnologia</i><small>van alhora, a qualsevol dia i hora</small></div>');

    // Espais
    h += seccio('🏫', 'Aules i espais', '#ad1457', '<ul class="rm-llista">' +
      regla('Es1', O, 'Un sol grup per espai alhora.') +
      regla('Es2', O, 'Laboratori <b>B200</b>: dos grups alhora, però mai dos de primer.') +
      regla('Es3', O, 'Gimnàs <b>A100</b>: dos grups alhora.') +
      regla('Es4', O, 'Desiderates de l\'aula: el «No» és obligatori.') + '</ul>' +
      '<table class="rm-b200"><tr><th>B200</th><th>1r</th><th>2n</th></tr><tr><th>1r</th><td class="ko">✗</td><td class="ok">✓</td></tr><tr><th>2n</th><td class="ok">✓</td><td class="ok">✓</td></tr></table>' +
      '<h3>Aules de teoria de referència</h3>' +
      '<div class="rm-ref"><div class="rm-aula">🚪 Aula de referència<br><small>(Horari › 🏫 Espais)</small></div>' +
      '<div class="rm-ref-txt"><div><span class="rm-et ok">Grup que la té de referència</span> hi té <b>prioritat</b> al seu torn.</div>' +
      '<div><span class="rm-et ko">Altres grups</span> la poden fer servir si és lliure, però <b>van per darrere</b>.</div></div></div><ul class="rm-llista">' +
      regla('Es5', '', '<b>El motor no tria aules.</b> Si un bloc no té aula, compta la de referència del grup (sense escriure-la). Només comprova que no s\'encavalquin.') +
      regla('Es6', P, 'Un bloc en una aula que «NO procedeix» cedeix al grup que la té de referència: es mou d\'hora o va a la safata.') +
      regla('Es7', O, 'A mà, un grup sense privilegi no pot fer fora el bloc del grup que té l\'aula de referència.') +
      regla('Es8', '', 'A mà, un cap pot fer fora el bloc d\'un altre grup de l\'aula de referència del seu grup si li dona una altra aula de teoria lliure (mai si porta candau). L\'altre cap rep un avís.') + '</ul>');

    // Sessions
    h += seccio('🛡', 'Guàrdies i dedicacions', '#5d4037', '<ul class="rm-llista">' +
      regla('S1', O, 'Dimarts de 15:00 a 17:45 (reunions) no hi ha guàrdies ni cap altra sessió.') +
      regla('S2', P, 'Guàrdies repartides per tot el dia: com menys docents a la mateixa franja, millor. Les -M al matí, les -T a la tarda.') +
      regla('S3', O, 'Cada tipus de guàrdia (G-ESO-BAT, G-FP-M, G-FP-T…) es reparteix només entre qui la té. Les de pati es posen a mà.') +
      regla('S4', P, 'Les sessions iguals d\'un docent, millor en dies diferents.') +
      regla('S6', P, 'Dedicacions: primer als forats del docent; després enganxades al principi o al final del torn; després un dia buit.') + '</ul>' +
      '<p class="rm-nota">Les hores, el docent i l\'aula de dedicacions, guàrdies i càrrecs només les edita l\'administrador.</p>');

    return h;
  }

  window.ReglesMotor = {
    pinta: function (cont) { var d = document.createElement('div'); d.className = 'rm'; d.innerHTML = contingut(); cont.appendChild(d); }
  };
})();
