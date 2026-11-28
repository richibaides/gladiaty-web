/* Reparto entre la landing con vídeo (A) y sin vídeo (B). Se decide una vez por navegador. */
(function () {
  'use strict';
  var KEY = 'gl_var';
  var v = null;
  try { v = window.localStorage.getItem(KEY); } catch (e) { v = null; }
  var forced = /[?&]v=([ab])(?:&|$)/.exec(window.location.search);
  if (forced) { v = forced[1]; }
  if (v !== 'a' && v !== 'b') { v = Math.random() < 0.5 ? 'a' : 'b'; }
  try { window.localStorage.setItem(KEY, v); } catch (e) { /* sin almacenamiento: se decide en cada visita */ }
  var isB = /llamada-b/.test(window.location.pathname) || document.documentElement.getAttribute('data-variant') === 'b';
  var path = window.location.pathname.replace(/\/+$/, '');
  if (v === 'b' && /\/llamada(-a)?$/.test(path) && !isB) {
    window.location.replace(path.replace(/llamada(-a)?$/, 'llamada-b') + window.location.hash);
  }
})();
