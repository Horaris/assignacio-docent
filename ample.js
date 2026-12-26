/* Gestió d'Horaris · Botó «Amplada completa».
 * Botó sempre visible a la barra blava de dalt: la pàgina ocupa tota l'amplada del monitor o l'amplada normal. Es recorda la tria en aquest navegador. */
(function () {
  'use strict';
  var CLAU = 'gho_amplada_completa';
  function llegeix() { try { return localStorage.getItem(CLAU) === '1'; } catch (e) { return false; } }
  function desa(v) { try { localStorage.setItem(CLAU, v ? '1' : '0'); } catch (e) {} }

  /** Hi ha contingut retallat? Algun element desplaçable de costat dins la vista actual o la pàgina mateixa. */
  function hiHaAmagat() {
    var main = document.getElementById('contingut');
    if (!main) return false;
    if (document.documentElement.scrollWidth > window.innerWidth + 2) return true;
    var vistes = main.querySelectorAll('.vista:not([hidden])');
    for (var v = 0; v < vistes.length; v++) {
      var els = vistes[v].querySelectorAll('div');
      for (var i = 0; i < els.length; i++) {
        var x = els[i];
        if (x.scrollWidth > x.clientWidth + 4 && x.clientWidth > 200) {
          var ov = getComputedStyle(x).overflowX;
          if (ov === 'auto' || ov === 'scroll') return true;
        }
      }
    }
    return false;
  }

  function actualitza() {
    var b = document.getElementById('boto-ample'), modes = document.getElementById('modes');
    if (!b) return;
    var actiu = document.body.classList.contains('ample');
    // Només té sentit si la pantalla és més ampla que la pàgina normal i hi ha dades amagades
    // Sempre a la barra de dalt mentre s'és dins l'aplicació (es pot passar d'una amplada a l'altra quan es vulgui)
    var dins = !!(modes && !modes.hidden && !(modes.closest && modes.closest('[hidden]')));
    b.hidden = !dins;
    b.textContent = actiu ? '⇥⇤ Amplada normal' : '⇔ Amplada completa';
    b.classList.toggle('actiu', actiu);
  }

  function inicia() {
    var b = document.getElementById('boto-ample');
    if (!b) return;
    // El botó va a la barra blava de dalt, al costat de «Veure com a…»: així no ocupa cap fila de la pàgina
    var u = document.getElementById('usuari'), sup = document.getElementById('boto-suplanta');
    if (u) u.insertBefore(b, sup && sup.parentNode === u ? sup : u.firstChild ? u.firstChild.nextSibling : null);
    if (llegeix()) document.body.classList.add('ample');
    b.addEventListener('click', function () {
      var nou = !document.body.classList.contains('ample');
      document.body.classList.toggle('ample', nou);
      desa(nou);
      window.dispatchEvent(new Event('resize'));   // perquè les graelles es tornin a ajustar
      setTimeout(actualitza, 50);
    });
    window.addEventListener('resize', function () { setTimeout(actualitza, 100); });
    document.addEventListener('click', function () { setTimeout(actualitza, 400); }, true);
    setInterval(actualitza, 4000);
    actualitza();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicia); else inicia();
})();
