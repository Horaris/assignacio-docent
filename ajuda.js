/* Ajuda: petits manuals de cada apartat (pestanya «Ajuda») i botó d'ajuda contextual (farmaciola) a cada apartat. */
(function () {
  'use strict';
  var A;
  function el(t, a, f) { return A.el(t, a, f); }
  function img(nom, peu) { return { img: nom, peu: peu || '' }; }

  /* ================= Continguts ================= */
  var MANUALS = [
    { mode: 'ajuda', titol: 'Treballar amb l\'app', icona: '⚡',
      intro: 'Com desa l\'app i com es veuen els canvis dels companys.',
      seccions: [
        { titol: 'Desar en segon pla', text: [
          'Quan canvies una dada, crees o mous un bloc, el canvi es veu <b>de seguida</b> i es desa al servidor mentre continues treballant. A dalt a la dreta surt <b>💾 Desant N canvis…</b> i després <b>✓ Tot desat</b>.',
          'Si un canvi no es pot desar (per exemple, algú altre ha tocat el mateix bloc), surt un avís en vermell i la pantalla torna a mostrar el que hi ha al full. Clica l\'avís per tancar-lo.',
          'Si tanques la pestanya mentre encara s\'està desant, el navegador t\'avisa perquè no es perdi res.',
          'Les accions grans (copiar l\'assignació, crear cursos, desfer des del Registre…) esperen que tot estigui desat abans de començar.'] },
        { titol: 'Entrar més de pressa', text: [
          'En obrir l\'app es veuen a l\'instant les dades de l\'última vegada (guardades en aquest navegador, <b>sense dades personals</b>) amb l\'avís <b>Actualitzant les dades…</b>. En pocs segons arriben les de debò. En tancar la sessió, aquesta còpia s\'esborra.'] },
        { titol: 'Canvis dels companys', text: [
          'Cada 25 segons l\'app mira si algú altre ha canviat alguna cosa i, si cal, actualitza la pantalla sola (surt <b>🔄 S\'han actualitzat canvis fets per altres persones</b>). Si estàs escrivint o tens una finestra oberta, espera que acabis.',
          'Els canvis fets directament al full de càlcul (no des de l\'app) es poden veure amb fins a 2 minuts de retard, o prement el botó de recarregar.'] }
      ] },
    { mode: 'horari', titol: 'Horari', icona: '🗓',
      intro: 'Horaris del curs vinent: de cada docent, de cada grup, de guàrdies i dedicacions, i l\'editor per moure els blocs.',
      seccions: [
        { sub: ['Professorat'], titol: 'Horari del professorat', text: [
          'Tria el docent al desplegable o passa d\'un a l\'altre amb ◀ ▶.',
          'Les caixes de dalt sumen <b>hores lectives + hores de dedicació = total</b> (24 h a jornada completa).',
          '<b>🖨 Imprimeix / PDF</b> treu l\'horari en una plana, en paper o PDF.', 'Només l\'administrador i l\'equip directiu: <b>📄 Quadre resum</b> fa el quadre oficial d\'hores del docent i <b>📚 Quadres de tot el professorat</b>, un PDF amb tots (un per pàgina). <b>📚 Quadres FP (4 per pàgina)</b> fa el mateix només amb el professorat d\'FP (dels departaments d\'FP o amb hores a cicles, FCT, PFI o IFE), quatre quadres per full.', 'On es compta cada guàrdia, reunió o dedicació al quadre es tria al full, a la pestanya <b>Dedicacions</b>: una fila per codi, amb la <b>fila del quadre</b> i la <b>columna</b> (Lectiva, Horari fix o Hores al centre). «Automàtic» vol dir que ho decideix el programa.'],
          imatges: [img('horari-menu', 'Pestanyes, docent i impressió'), img('horari-capsa', 'Recompte d\'hores'), img('horari-docent', 'L\'horari setmanal'), img('horari-quadre', 'Quadre resum d\'hores')] },
        { sub: ['Professorat'], titol: 'Professorat i coordinació', text: [
          'En entrar, surt directament el teu horari, amb el recompte de les teves hores.',
          'Al desplegable pots triar qualsevol company: en veus l\'horari, sense el recompte d\'hores. També pots consultar els <b>Grups</b> i les <b>Aules</b>.'] },
        { sub: ['Aules'], titol: 'Horari de l\'aula', text: [
          'Tria una aula: veus quins grups i docents hi fan classe cada hora, i també les guàrdies o reunions que s\'hi fan.'] },
        { sub: ['Grups'], titol: 'Horari del grup', text: [
          'Tria un grup: veus les matèries o mòduls, els docents, les aules, la tutoria i el pla lector.',
          'Passa el ratolí per sobre d\'un bloc per veure\'n tots els detalls.'],
          imatges: [img('horari-grup')] },
        { sub: ['Guàrdies i dedicacions'], titol: 'Guàrdies i dedicacions', text: [
          'Marca a l\'esquerra les guàrdies o dedicacions que vulguis veure (pots cercar-les pel nom).',
          'Surten sobre un horari en blanc amb les persones que les fan.'],
          imatges: [img('horari-guardies')] },
        { sub: ['Qui hi ha?'], titol: 'Qui hi ha?', text: [
          'Cada casella diu quantes persones tenen guàrdia o dedicació en aquella franja.',
          'Clica una franja per veure qui hi ha.'],
          imatges: [img('horari-qui')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Editor d\'horaris (professorat, grup i aula)', text: [
          '<b>Moure un bloc:</b> arrossega\'l, o clica\'l i després clica la franja on el vols.',
          '<b>Colors del marc</b> en triar un bloc: verd = lliure, groc = recomanació, taronja = avís, vermell = conflicte. Les lletres <b>D G A</b> diuen si el problema és del docent, del grup o de l\'aula. ★ = les millors franges.',
          'Les guàrdies, reunions i dedicacions (ratllades en gris) també es poden clicar per esborrar-les o canviar-les d\'hora.'],
          imatges: [img('editor-triat', 'Bloc triat: les caselles indiquen on es pot posar')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Panell del bloc', text: [
          'A la dreta surten les <b>millors franges</b>, els conflictes i els botons:',
          '<b>🔒 Fixa</b>: el bloc ja no es mou ni s\'intercanvia fins que el desfixis. <b>Treu a la safata</b>: el deixa sense hora. <b>Canvia l\'aula…</b>: tria una aula lliure.',
          '<b>⇄ Intercanvis possibles</b>: blocs amb els quals es pot canviar de lloc sense problemes.'],
          imatges: [img('editor-panell')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Quan hi ha un conflicte', text: [
          'Si deixes un bloc on hi ha un problema, et pregunta què vols fer: canviar d\'aula, enviar a la safata els blocs que molesten, fer un intercanvi (també en cadena) o col·locar-lo igualment.'],
          imatges: [img('editor-conflicte')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Safata i hores per col·locar', text: [
          'La <b>safata</b> guarda els blocs sense hora. Arrossega\'ls a l\'horari, o arrossega-hi un bloc per treure\'l.',
          '<b>Hores per col·locar</b> compara, per a cada mòdul, les hores assignades amb les que ja tenen lloc a l\'horari.'],
          imatges: [img('editor-safata')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Navegar entre horaris', text: [
          'Amb un bloc triat, a sobre dels dies surten pestanyes amb el seu <b>grup</b>, les seves <b>aules</b> i l\'<b>altre docent</b> (codocència o desdoblament). Clica-les per anar a aquell horari amb el bloc encara triat.',
          '<b>◀ ▶</b> tornen enrere i endavant pels horaris on has estat.'],
          imatges: [img('editor-navega')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Disponibilitat (desiderates)', text: [
          'Prem <b>✏️ Marca franges</b>, tria per a qui (docent, grup o aula) i el nivell: <b>🚫 No disponible</b> o <b>⚠ Preferible no</b>. Després clica les franges.',
          'Les franges «No disponible» compten com a conflicte i les «Preferible no», com a avís lleu.'],
          imatges: [img('editor-dispo-panell'), img('editor-dispo-graella')] },
        { sub: ['Edita professorat', 'Edita grup', 'Edita aula'], titol: 'Desar', text: [
          'Res no es guarda fins que prems <b>💾 Desa els canvis</b>. <b>↶ Desfés</b> torna enrere un pas i <b>Descarta</b> ho deixa tot com estava.'] }
      ] },
    { mode: 'assignacio', titol: 'Assignació de mòduls', icona: '🧩',
      intro: 'Cada departament reparteix els mòduls en blocs d\'hores i hi posa docents i aules.',
      seccions: [
        { titol: 'Triar el departament', text: [
          'Clica el departament a la fila de dalt. Les caixes mostren les hores assignades, els mòduls per completar i les assignacions no idònies.',
          '<b>Assignació visible al professorat</b>: el professorat ja pot veure l\'assignació del departament (a «Les meves hores»), sense dia ni hora.',
          '<b>Horari visible al professorat (provisional)</b>: només es pot activar quan el curs és a «Horaris provisionals». Abans de fer-ho, l\'app demana confirmació. El professorat veurà a quin dia i hora té cada mòdul, amb la marca «Provisional!».',
          'A partir d\'«Horaris definitius», l\'assignació i l\'horari ja són visibles per a tothom. <b>Edició bloquejada</b>: ningú més ho pot canviar (només l\'administrador ho activa).'],
          imatges: [img('assig-cap')] },
        { sub: ['Assignació de blocs'], titol: 'Assignació de blocs', text: [
          'Cada grup (es pot plegar) mostra els seus mòduls i blocs: hores, horari, docents i aules. <b>DESD.</b> = desdoblament.',
          '<b>+ bloc</b> n\'afegeix un. Clica un bloc per modificar-lo o esborrar-lo.'],
          imatges: [img('assig-grup')] },
        { sub: ['Assignació de blocs'], titol: 'Modificar un bloc', text: [
          'Tria la durada, la modalitat (<b>Sol</b>, <b>Desdoblament</b> o <b>Codocència</b>), els docents i els espais.',
          'En verd, els docents idonis amb hores lliures.'],
          imatges: [img('assig-editor')] },
        { sub: ['Assignació de blocs'], titol: 'Professorat · hores', text: [
          'El panell de la dreta es recalcula a cada canvi. En vermell, qui passa de les seves hores.'],
          imatges: [img('assig-docents')] },
        { sub: ['Resum del departament'], titol: 'Resum del departament', text: [
          'Una fila per docent: jornada, places de càrrec, hores lectives i de dedicació i hores disponibles.',
          '<b>⇩ Exportar a Google Sheets</b> en fa un full de càlcul.'],
          imatges: [img('assig-resum-pest'), img('assig-resum')] }
      ] },
    { mode: 'professorat', titol: 'Professorat', icona: '👩‍🏫',
      intro: 'La llista de tot el professorat amb les seves dades i hores.',
      seccions: [
        { titol: 'Dades del personal', text: [
          'La vista <b>👤 Dades del personal</b> és la taula compacta per al cap de personal: acrònim, nom i cognoms, especialitats (passa el ratolí per sobre per veure\'n el nom), jornada, tipus (D, CS, I, L, PP), correus, +55, pot gaudir +55, inici a la docència i nivell de català. <b>⏱ Hores</b> mostra les hores de cada docent.',
          'El DNI, el mòbil i la data de naixement només els veu l\'equip directiu.',
          'Primer surten els departaments d\'FP i a sota els d\'ESO i Batxillerat; dins de cada departament, primer especialitats 5xx, després 6xx, i per cognoms. Clica una fila per modificar-la.'] },
        { titol: 'Canvi de plantilla d\'un curs a l\'altre', text: [
          'Al curs nou, l\'equip directiu marca per a cada docent <b>✓ Continua</b>, <b>? Pendent</b> o <b>✕ No continua</b>. Qui s\'afegeix al curs nou surt com a <b>★ Nou</b>.',
          '<b>+ Vacant</b> crea places que vindran (departament, especialitat i jornada) encara que no se sàpiga qui les ocuparà. Els caps hi poden assignar blocs i horaris. Quan se sàpiga qui és, obre la fila, escriu-hi les dades de la persona, canvia l\'acrònim i desmarca «Vacant»: tot el que tenia assignat passa a ser seu.',
          'El quadre <b>📊 Moviments de plantilla</b> diu, per departament, quants continuen, estan pendents, no continuen, són nous o són vacants. Clica un número per veure només aquells docents.'] },
        { sub: ['Professorat'], titol: 'Llista', text: [
          'A dalt hi ha dues pestanyes: <b>👩‍🏫 Professorat</b> (la llista) i <b>🩹 Substitucions</b>.',
          'La llista està agrupada per departaments. Clica la capçalera d\'un departament per plegar-lo o desplegar-lo, o fes-ho amb tots de cop amb <b>▸ Plega tots els departaments</b>.',
          'Pots cercar per nom, acrònim o especialitat, triar un departament o veure només els que tenen avisos. A dalt, en vermell, els <b>pendents de reassignar</b>.',
          'Qui és de baixa porta l\'etiqueta <b>🩹 de baixa</b> i el seu substitut, <b>↺ substitueix</b>.'],
          imatges: [img('prof-plega'), img('prof-llista')] },
        { sub: ['Professorat'], titol: 'Fitxa del docent', text: [
          'Clica una fila per obrir la fitxa i modificar-la. <b>+ Nou docent</b> n\'afegeix un.',
          'El DNI, el mòbil i la data de naixement només els veuen l\'administrador i l\'equip directiu.'],
          imatges: [img('prof-fitxa')] },
        { sub: ['Substitucions'], titol: 'Substitucions per baixa', text: [
          'Prem <b>+ Nova substitució</b> i tria qui és de baixa i el substitut: algú de la llista o una <b>persona nova</b> (es crea amb el departament, la jornada i les especialitats del titular).',
          'Marca què passa al substitut: <b>Tot</b>, o només classes, guàrdies/reunions/dedicacions, càrrecs o tutoria. Al costat surt quantes en té el titular.',
          'Mentre dura, l\'horari, les hores i els càrrecs surten al nom del substitut.',
          'Quan el titular torna, prem <b>↩ Torna el titular</b>: tot el que es va traspassar torna al seu nom. El que s\'hagi canviat a mà després no es toca. Les substitucions tancades queden guardades a sota.'],
          imatges: [img('subs-llista'), img('subs-nova')] }
      ] },
    { mode: 'carrecs', titol: 'Càrrecs', icona: '🏷',
      intro: 'Les places de càrrec (direcció, coordinacions, caps de departament…) i qui les ocupa.',
      seccions: [
        { titol: 'Llista de places', text: [
          'Agrupades per grups de càrrecs (es poden plegar). Pots cercar i veure només les incongruències o les places sense docent.',
          'A la dreta, el total d\'hores del docent (L lectives, D dedicació, C centre).'],
          imatges: [img('carrecs-llista')] },
        { titol: 'Modificar una plaça', text: [
          'Clica una fila per modificar-la. <b>+ plaça</b> n\'afegeix una al grup i <b>+ Nova plaça</b>, en un grup nou.',
          'Una plaça pot tenir una <b>plaça mare</b>: el docent és el de la plaça mare.'],
          imatges: [img('carrecs-fitxa')] }
      ] },
    { mode: 'permisos', titol: 'Permisos', icona: '🔐',
      intro: 'Només l\'administrador. Per defecte, cadascú fa el que diu l\'estat del curs; aquí s\'hi poden afegir o treure permisos persona per persona.',
      seccions: [
        { titol: 'Els sis grups', text: [
          '<b>Administradors</b> (ho poden fer tot), <b>Administradors de sucre</b>, <b>Equip directiu</b>, <b>Caps de departament</b> (i de seminari), <b>Coordinació</b> i <b>Professorat</b> (per departaments, com a la pestanya Professorat).',
          'Cada grup i cada departament es plega i es desplega clicant-ne el títol. A dalt, <b>Plega-ho tot / Desplega-ho tot</b> ho fa amb tots alhora.'] },
        { titol: 'Botons generals i interruptors', text: [
          '<b>Visualització</b> ON/OFF: amb OFF la persona pot entrar però no veu res. <b>Edició</b> ON/OFF: amb OFF pot mirar però no pot canviar res (el professorat no té botó d\'Edició).',
          'Equip directiu: Professorat, Càrrecs, Assignació de blocs, Edició d\'horaris, Propostes (validar-les) i Tauler (veure\'l). Caps i coordinació: Horaris (professor, grup i aula), Assignació de mòduls i menú Propostes. Professorat: veure l\'Horari i l\'Assignació de mòduls.',
          '<b>Verd</b> i <b>vermell</b>: el que diu l\'estat del curs. <b>Blau</b>: una excepció feta a mà; el botó <b>↺</b> la treu i torna a l\'estat del curs.',
          '<b>⚠</b>: l\'excepció dona un permís amb el botó general en OFF (se salta la norma general). Abans de fer-ho, l\'app ho pregunta.',
          'La coordinació té els mateixos interruptors que els caps, però per defecte en vermell. Si en poses algun en verd, ho pot fer als grups del seu <b>nivell</b> (CFGB, CFGM, CFGS, IFE, PFI…), que es tria amb les etiquetes sota el nom.',
          'Als curs productiu, un cap amb «Horaris» en verd continua fent propostes: l\'interruptor no salta la validació.'] },
        { titol: 'Afegir i treure càrrecs', text: [
          '<b>+ Afegeix un càrrec</b>: caps de departament (o de seminari), coordinació i administradors de sucre. El botó <b>✕</b> de cada fila el treu.',
          'Administradors i equip directiu només es posen i es treuen directament al full (pestanya Correus). Ningú no es pot treure a si mateix.',
          '<b>Administrador de sucre</b>: <b>Edita</b> (fa canvis de prova que es desfan al cap d\'un minut), <b>Visualitza</b> (només mira) o <b>No visualitza</b>.',
          'Als administradors de sucre els pots posar un <b>període actiu</b> (data d\'inici i de final, totes dues opcionals i incloses). Fora d\'aquestes dates, entra com si no tingués el càrrec. Sense dates, és actiu sempre.'] }
      ] },
    { mode: 'dades', titol: 'Dades del full', icona: '📋',
      intro: 'Només l\'administrador: totes les pestanyes del full de càlcul.',
      seccions: [
        { titol: 'Veure i modificar', text: [
          'Si una taula té columnes amagades i el monitor és prou ample, a dalt (al costat de les pestanyes) surt <b>⇔ Amplada completa</b>: la pàgina passa a ocupar tota l\'amplada de la pantalla. <b>⇥⇤ Amplada normal</b> la torna com estava. L\'app recorda la tria en aquest ordinador.',
          'Tria la pestanya a la fila de dalt.',
          'Les pestanyes grans (Professorat, Càrrecs, Blocs…) surten agrupades: clica un grup per plegar-lo o desplegar-lo, o fes-ho amb tots de cop amb <b>▸ Plega-ho tot</b>.',
          'Clica una cel·la per modificar-la: <b>Intro</b> desa i <b>Esc</b> cancel·la.',
          '<b>Torna a llegir el full</b> recarrega les dades si s\'ha tocat el full directament.'],
          imatges: [img('dades-pest'), img('dades')] }
      ] },
    { mode: 'tauler', titol: 'Tauler', icona: '📊',
      intro: 'L\'estat de l\'assignació de tots els departaments d\'un cop d\'ull.',
      seccions: [
        { titol: 'Departaments', text: [
          'Per a cada departament: hores, progrés, mòduls per completar, assignacions no idònies, docents sobrepassats i si està publicat.',
          'Clica un departament per anar a la seva assignació.',
          'A sota, les <b>incoherències de dades</b> del full, amb la pestanya i la fila on corregir-les.'],
          imatges: [img('tauler')] }
      ] },
    { mode: 'cursos', titol: 'Cursos', icona: '📅',
      intro: 'Només l\'administrador: cada curs té el seu full de Google, i tots es gestionen des del full mestre.',
      seccions: [
        { titol: 'Canviar de curs', text: [
          'A dalt a l\'esquerra, al costat del títol, hi ha el <b>selector de curs</b>. Tria el curs i l\'app el carrega.',
          'Si el curs no és el productiu, surt una franja a sota de la capçalera amb l\'estat del curs.'] },
        { titol: 'Estats del curs', text: [
          'Cada curs passa per sis estats. Només l\'administrador el canvia, a la columna <b>Estat</b>:',
          '<b>1. 🛠 En preparació</b>: només l\'administrador i l\'equip directiu el veuen i l\'editen. Ningú més no veu res del curs.',
          '<b>2. 🧩 Assignació de mòduls</b>: els caps de departament i de seminari assignen mòduls, docents i aules, i ja poden fer horaris. El professorat només veu l\'assignació dels departaments on el cap ha activat <b>Assignació visible al professorat</b>, i cap horari.',
          '<b>3. 🕒 Horaris provisionals</b>: el cap pot activar <b>Horari visible al professorat (provisional)</b>. Llavors el professorat veu a quin dia i hora té cada mòdul, amb la marca «Provisional! · Pot variar totalment».',
          '<b>4. 📅 Horaris definitius</b>: tot el professorat veu el seu horari. El cap i l\'equip directiu encara el poden ajustar per força major (l\'app ho recorda abans de desar).',
          '<b>5. ● Productiu</b>: el curs en marxa. Els caps ja no canvien els blocs: cada canvi queda com a <b>proposta</b> i l\'administrador l\'accepta o la rebutja a la pestanya <b>Propostes</b>.',
          '<b>6. 🔒 Tancat</b>: només consulta (l\'administrador encara el pot modificar).'] },
        { titol: 'Llista de cursos', text: [
          '<b>Per defecte</b>: el curs que s\'obre en entrar. Si qui entra no hi té accés (per exemple, un curs en preparació), se li obre el curs productiu.',
          '<b>Obre a l\'app</b> hi va directament i <b>Obre ↗</b> obre el full de Google del curs.'] },
        { titol: 'Curs nou', text: [
          '<b>+ Nou curs</b> copia un curs: es copien les dades de referència, el professorat i les places de càrrec. Els blocs, les guàrdies, reunions i dedicacions, les substitucions i les desiderates comencen buits.',
          'Al professorat, els definitius surten com a «Continua» i la resta, «Pendent de confirmar».'] },
        { titol: 'Heretar del curs anterior', text: [
          'Al <b>Professorat</b> del curs nou, cada docent té un selector: <b>✓ Continua</b>, <b>? Pendent</b> o <b>✕ No continua</b>. L\'equip directiu el marca (és qui gestiona el personal); amb «Només pendents de confirmar» es veu qui falta.',
          'A l\'<b>Assignació de mòduls</b>, si el departament encara no té blocs, surt el botó <b>📋 Copia l\'assignació del curs anterior</b>: copia els blocs dels mòduls que encara existeixen, amb els docents i les aules, però sense dia ni hora. Els docents que no continuen queden sense docent.'] },
        { titol: 'Fer proves', text: [
          'Un curs <b>en preparació</b> es pot <b>esborrar</b> (el full va a la paperera) o <b>tornar a crear</b>: s\'esborra i es torna a copiar del curs d\'origen, com el primer dia.',
          'Dins d\'un curs en preparació, l\'administrador també pot <b>↺ Buidar un departament</b> (a l\'Assignació, per tornar a copiar) i <b>↺ Reiniciar la continuïtat</b> (al Professorat).'] }
      ] },
    { mode: 'propostes', titol: 'Propostes', icona: '📨',
      intro: 'Quan el curs és productiu, els caps no canvien els blocs directament: en fan propostes que l\'administrador valida.',
      seccions: [
        { titol: 'Fer una proposta (caps)', text: [
          'Fes el canvi com sempre (a l\'editor d\'horaris o a l\'assignació). En desar, l\'app et demana el <b>motiu</b> i el canvi queda com a proposta: l\'horari no canvia fins que l\'administrador l\'accepta.',
          'A <b>Propostes</b> hi veus les teves, amb l\'estat (pendent, acceptada, rebutjada) i el comentari de l\'administrador. Una proposta pendent la pots <b>retirar</b>.'] },
        { titol: 'Validar (administrador)', text: [
          'El número al costat de <b>Propostes</b> diu quantes n\'hi ha de pendents. Cada proposta diu què canvia, qui la fa i per què.',
          '<b>✓ Accepta i aplica</b> fa el canvi a l\'horari (i queda al Registre). <b>✕ Rebutja</b> la descarta. En tots dos casos pots escriure un comentari per al cap.',
          'Si el bloc ha canviat després de fer la proposta, no s\'aplica i surt un avís: rebutja-la i demana al cap que la torni a fer.'] }
      ] },
    { mode: 'registre', titol: 'Registre', icona: '🧾',
      intro: 'Qui ha canviat què i quan.',
      seccions: [
        { titol: 'Consultar', text: [
          'Tria les dates i prem <b>Actualitza</b>. Cada fila diu qui ha fet el canvi, a quina pestanya, i el valor d\'abans i el de després.'],
          imatges: [img('registre')] },
        { titol: 'Desfer canvis', text: [
          'Els canvis que es poden desfer tenen una <b>casella</b> a l\'esquerra. Marca\'n un o diversos (la casella de dalt els marca tots els visibles) i prem <b>↶ Desfés els marcats</b>.',
          'Es desfan del més nou al més antic. Un canvi només es desfà si la dada encara és com la va deixar: si algú l\'ha tornat a canviar, surt un avís i no es toca.',
          'El desfer també queda al registre (com a «Desfet: …») i es pot tornar a desfer. Les files ja desfetes surten ratllades amb ↶.',
          'Es poden desfer les modificacions de cel·les, les files noves i esborrades, els blocs i els canvis d\'horari. No es poden desfer els permisos ni els canvis de cursos.'] }
      ] },
    { mode: 'meva', titol: 'Les meves hores', icona: '🙋',
      intro: 'El resum de les teves hores per al curs vinent.',
      seccions: [
        { titol: 'Resum', text: [
          'Hores lectives, de dedicació i puntuals al centre, i a sota les teves classes, càrrecs i reunions.'],
          imatges: [img('meva')] }
      ] }
  ];

  /* ================= Pintat d'un manual ================= */
  function net(s) { return String(s || '').replace(/\(.*\)/g, '').replace(/[^\wÀ-ÿ·' ?]/g, '').replace(/\s+/g, ' ').trim().toLowerCase(); }
  function html(s) { var d = document.createElement('div'); d.innerHTML = s; return d; }
  function amplia(src) {
    var fons = el('div', { class: 'ajuda-zoom', title: 'Clica per tancar' }, [el('img', { src: src, alt: '' })]);
    fons.addEventListener('click', function () { fons.remove(); });
    document.body.appendChild(fons);
  }
  function pintaManual(m, subActiu) {
    var cont = el('article', { class: 'ajuda-manual' });
    cont.appendChild(el('h2', {}, [el('span', { class: 'ajuda-icona', text: m.icona }), ' ' + m.titol]));
    cont.appendChild(el('p', { class: 'ajuda-intro', text: m.intro }));
    var primera = null;
    m.seccions.forEach(function (s) {
      var actiu = subActiu && s.sub && s.sub.some(function (x) { return net(x) === net(subActiu); });
      var sec = el('section', { class: 'ajuda-seccio' + (actiu ? ' actiu' : '') });
      sec.appendChild(el('h3', { text: s.titol }));
      var txt = el('div', { class: 'ajuda-text' });
      s.text.forEach(function (t) { var p = el('p'); p.appendChild(html(t)); txt.appendChild(p); });
      sec.appendChild(txt);
      if (s.imatges) {
        var ims = el('div', { class: 'ajuda-imatges' });
        s.imatges.forEach(function (x) {
          var src = 'img/ajuda/' + x.img + '.jpg';
          var i = el('img', { src: src, alt: x.peu || s.titol, loading: 'lazy', title: 'Clica per ampliar' });
          i.addEventListener('click', function () { amplia(src); });
          ims.appendChild(el('figure', {}, [i, x.peu ? el('figcaption', { text: x.peu }) : null]));
        });
        sec.appendChild(ims);
      }
      if (actiu && !primera) primera = sec;
      cont.appendChild(sec);
    });
    cont._primera = primera;
    return cont;
  }
  function visibles() {
    return MANUALS.filter(function (m) {
      var b = document.querySelector('.mode[data-mode="' + m.mode + '"]');
      return b && !b.hidden;
    });
  }

  /* ================= Pestanya «Ajuda» ================= */
  var triat = null;
  function pinta(mode, sub) {
    A = window.App;
    var arrel = document.getElementById('vista-ajuda');
    arrel.innerHTML = '';
    var ms = visibles();
    if (mode) triat = mode;
    if (!ms.some(function (m) { return m.mode === triat; })) triat = ms.length ? ms[0].mode : null;
    arrel.appendChild(el('div', { class: 'cap-dep' }, [el('div', { class: 'cap-dep-titol' }, [el('h1', { text: 'Ajuda' }),
      el('p', { class: 'subtitol', text: 'Petits manuals de cada apartat. A cada apartat, el botó vermell ' }, [farmaciola(), ' de la dreta obre l\'ajuda d\'allà on ets.'])])]));
    var disp = el('div', { class: 'ajuda-disposicio' });
    var index = el('nav', { class: 'ajuda-index' });
    ms.forEach(function (m) {
      var b = el('button', { type: 'button', class: m.mode === triat ? 'actiu' : '' }, [el('span', { class: 'ajuda-icona', text: m.icona }), ' ' + m.titol]);
      b.addEventListener('click', function () { pinta(m.mode); window.scrollTo(0, 0); });
      index.appendChild(b);
    });
    disp.appendChild(index);
    var m = MANUALS.filter(function (x) { return x.mode === triat; })[0];
    var man = m ? pintaManual(m, sub) : el('p', { text: 'No hi ha cap apartat disponible.' });
    disp.appendChild(man);
    arrel.appendChild(disp);
    if (man._primera) setTimeout(function () { man._primera.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 50);
  }

  /* ================= Ajuda contextual (panell lateral) ================= */
  function subActiu(mode) {
    var x = mode === 'horari' ? document.querySelector('#vista-horari .segmentat .actiu')
      : document.querySelector('#vista-' + mode + ' .subvistes .subvista.actiu');
    return x ? x.textContent : null;
  }
  function obre(mode) {
    A = window.App;
    var m = MANUALS.filter(function (x) { return x.mode === mode; })[0];
    if (!m) return;
    var vell = document.querySelector('.ajuda-lateral-fons'); if (vell) vell.remove();
    var sub = subActiu(mode);
    var fons = el('div', { class: 'ajuda-lateral-fons' });
    var panell = el('aside', { class: 'ajuda-lateral', role: 'dialog', 'aria-label': 'Ajuda' });
    var tanca = el('button', { type: 'button', class: 'ajuda-tanca', text: '✕', title: 'Tanca' });
    var tot = el('button', { type: 'button', class: 'boto boto-secundari boto-petit', text: 'Obre tota l\'ajuda' });
    function tancar() { fons.remove(); document.removeEventListener('keydown', esc); }
    function esc(ev) { if (ev.key === 'Escape') tancar(); }
    tanca.addEventListener('click', tancar);
    fons.addEventListener('click', function (ev) { if (ev.target === fons) tancar(); });
    document.addEventListener('keydown', esc);
    tot.addEventListener('click', function () { tancar(); triat = mode; A.canviaMode('ajuda'); pinta(mode, sub); });
    panell.appendChild(el('div', { class: 'ajuda-lateral-cap' }, [farmaciola(), el('strong', { text: 'Ajuda' + (sub ? ' · ' + sub.replace(/^[^\wÀ-ÿ]+/, '') : '') }), tot, tanca]));
    var man = pintaManual(m, sub);
    panell.appendChild(man);
    fons.appendChild(panell);
    document.body.appendChild(fons);
    if (man._primera) setTimeout(function () { man._primera.scrollIntoView({ block: 'start' }); }, 30);
  }

  /** Icona: farmaciola vermella amb una creu blanca. */
  function farmaciola() {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'farmaciola'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path d="M9 5V3.8C9 3.4 9.4 3 9.8 3h4.4c.4 0 .8.4.8.8V5" fill="none" stroke="#b3261e" stroke-width="1.8"/>' +
      '<rect x="2.5" y="5" width="19" height="15.5" rx="3" fill="#d93025"/>' +
      '<path d="M10.4 8.5h3.2v3.1h3.1v3.2h-3.1v3.1h-3.2v-3.1H7.3v-3.2h3.1z" fill="#fff"/>';
    return s;
  }

  /** Posa el botó d'ajuda a la dreta de la fila de sota de cada apartat. */
  function posaBoto(vista) {
    var mode = vista.id.replace('vista-', '');
    if (!MANUALS.some(function (m) { return m.mode === mode; })) return;
    var on = mode === 'horari' ? vista.querySelector('.horari-eines')
      : vista.querySelector(':scope > .cap-dep, :scope > .capcalera-seccio, :scope > nav.deps') || vista.firstElementChild;
    if (!on || on.querySelector(':scope > .boto-ajuda')) return;
    var b = el('button', { type: 'button', class: 'boto-ajuda no-imprimir', title: 'Ajuda d\'aquest apartat', 'aria-label': 'Ajuda d\'aquest apartat' }, [farmaciola()]);
    b.addEventListener('click', function (ev) { ev.stopPropagation(); obre(mode); });
    on.appendChild(b);
  }
  function installa() {
    A = window.App;
    Array.prototype.forEach.call(document.querySelectorAll('.vista'), function (v) {
      if (v.id === 'vista-ajuda') return;
      posaBoto(v);
      new MutationObserver(function () { posaBoto(v); }).observe(v, { childList: true });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installa); else installa();

  window.Ajuda = { pinta: function () { pinta(triat); }, obre: obre, manuals: MANUALS };
})();
