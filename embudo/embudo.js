/* Embudo de la encuesta de Gladiaty: tema, aviso de cookies, píxel de Meta y lógica de cada página.
   Sin dependencias. Nada de lo que escribe el visitante se inserta como HTML. */
(function () {
  'use strict';

  var PIXEL_ID = '1844844803561524';
  var CONSENT_KEY = 'gl_consent';
  var CONSENT_MAX_MS = 365 * 24 * 60 * 60 * 1000; // 12 meses, como dice la política de cookies
  var page = document.body.getAttribute('data-page') || '';
  var base = window.location.pathname.indexOf('/embudo/') === 0 ? '/embudo' : '';

  /* ---------- almacenamiento tolerante a fallos ---------- */
  function get(store, key) { try { return window[store].getItem(key); } catch (e) { return null; } }
  function set(store, key, val) { try { window[store].setItem(key, val); } catch (e) { /* modo privado */ } }
  function del(store, key) { try { window[store].removeItem(key); } catch (e) { /* nada */ } }
  function readJSON(store, key) {
    var raw = get(store, key);
    if (!raw) { return null; }
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function el(tag, attrs, text) {
    var n = document.createElement(tag);
    if (attrs) { Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); }
    if (text !== undefined) { n.textContent = text; }
    return n;
  }
  function go(path) { window.location.assign(base + (base && path === '/' ? '/encuesta' : path)); }

  /* ---------- contador anónimo de pasos ----------
     Suma 1 a un contador agregado por paso. No usa cookies ni identificadores y no guarda nada
     en el navegador: solo sirve para saber en qué punto se abandona la encuesta. */
  var contado = {};
  function recarga() {
    try {
      var n = window.performance.getEntriesByType('navigation')[0];
      return !!n && (n.type === 'reload' || n.type === 'back_forward');
    } catch (e) { return false; }
  }
  function paso(p) {
    if (contado[p] || window.location.hostname !== 'encuesta.gladiaty.com') { return; }
    contado[p] = true;
    try {
      var body = JSON.stringify({ p: p });
      if (navigator.sendBeacon && navigator.sendBeacon('/api/paso', new Blob([body], { type: 'text/plain' }))) { return; }
      window.fetch('/api/paso', { method: 'POST', body: body, keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }).catch(function () { /* sin red: no pasa nada */ });
    } catch (e) { /* el contador nunca debe romper la página */ }
  }

  /* En la vista previa (ruta /embudo/...) los enlaces internos necesitan el prefijo */
  if (base) {
    Array.prototype.forEach.call(document.querySelectorAll('a[href^="/"]'), function (a) {
      var h = a.getAttribute('href');
      if (/^\/(datos|llamada|confirmada)(#|$)/.test(h)) { a.setAttribute('href', base + h); }
    });
  }

  /* ---------- UTM: se guardan al entrar para pasarlas al formulario ---------- */
  (function () {
    if (readJSON('sessionStorage', 'gl_utm')) { return; }
    var out = {};
    var allowed = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
    var q;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return; }
    allowed.forEach(function (k) {
      var v = q.get(k);
      if (v && /^[\w .,:+\-|()áéíóúñÁÉÍÓÚÑ]{1,120}$/.test(v)) { out[k] = v; }
    });
    if (Object.keys(out).length) { set('sessionStorage', 'gl_utm', JSON.stringify(out)); }
  })();

  /* ---------- URL limpia: el formulario de Sellcloud añade las respuestas a la redirección ----------
     Se quitan antes de cargar el píxel para que nunca viajen a terceros en la dirección de la página. */
  (function () {
    var q, keep = [], dirty = false;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return; }
    q.forEach(function (v, k) {
      if (k === 'enc_resultado') { set('sessionStorage', 'gl_enviado', '1'); }
      if (/^(utm_[a-z]+|fbclid|v)$/.test(k)) { keep.push(encodeURIComponent(k) + '=' + encodeURIComponent(v)); } else { dirty = true; }
    });
    if (dirty && window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', window.location.pathname + (keep.length ? '?' + keep.join('&') : '') + window.location.hash);
    }
  })();

  /* ---------- tema día y noche ---------- */
  var root = document.getElementById('gl-root');
  function applyTheme(dark) {
    if (!root) { return; }
    root.className = dark ? 't-dark' : 't-light';
    Array.prototype.forEach.call(document.querySelectorAll('[data-gl="theme-label"]'), function (s) {
      s.textContent = dark ? 'Modo día' : 'Modo noche';
    });
  }
  applyTheme(get('localStorage', 'gl_theme') === 'dark');
  Array.prototype.forEach.call(document.querySelectorAll('[data-gl="theme"]'), function (btn) {
    btn.addEventListener('click', function () {
      var dark = !(root && root.className === 't-dark');
      set('localStorage', 'gl_theme', dark ? 'dark' : 'light');
      applyTheme(dark);
    });
  });

  /* ---------- consentimiento y píxel de Meta ---------- */
  var pending = [];
  var pixelLoaded = false;

  function consent() {
    var c = readJSON('localStorage', CONSENT_KEY);
    if (!c || (c.v !== 'a' && c.v !== 'r') || typeof c.t !== 'number') { return null; }
    if (Date.now() - c.t > CONSENT_MAX_MS) { del('localStorage', CONSENT_KEY); return null; }
    return c.v;
  }
  function loadPixel() {
    if (pixelLoaded) { return; }
    pixelLoaded = true;
    var n = window.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
    if (!window._fbq) { window._fbq = n; }
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(s);
    window.fbq('init', PIXEL_ID);
    window.fbq('track', 'PageView');
    pending.splice(0).forEach(function (e) { window.fbq(e[0], e[1], e[2]); });
  }
  function clearPixelCookies() {
    var host = window.location.hostname;
    var parts = host.split('.');
    var domains = [host];
    if (parts.length > 2) { domains.push('.' + parts.slice(-2).join('.')); }
    ['_fbp', '_fbc'].forEach(function (name) {
      domains.forEach(function (d) {
        document.cookie = name + '=; Max-Age=0; path=/; domain=' + d;
      });
      document.cookie = name + '=; Max-Age=0; path=/';
    });
  }
  /* once = clave para no repetir el evento en la misma sesión */
  function track(kind, name, once) {
    if (once) {
      if (get('sessionStorage', 'gl_ev_' + once)) { return; }
      set('sessionStorage', 'gl_ev_' + once, '1');
    }
    if (consent() === 'a') { loadPixel(); window.fbq(kind, name); } else { pending.push([kind, name, undefined]); }
  }

  function closeBanner() {
    var b = document.getElementById('gl-consent');
    if (b && b.parentNode) { b.parentNode.removeChild(b); }
  }
  function decide(v) {
    set('localStorage', CONSENT_KEY, JSON.stringify({ v: v, t: Date.now() }));
    closeBanner();
    if (v === 'a') { loadPixel(); } else {
      pending.length = 0;
      if (typeof window.fbq === 'function') { window.fbq('consent', 'revoke'); }
      clearPixelCookies();
    }
  }
  function showBanner() {
    if (document.getElementById('gl-consent')) { return; }
    var wrap = el('div', { id: 'gl-consent', role: 'dialog', 'aria-label': 'Aviso de cookies' });
    var box = el('div', { 'class': 'gl-c-box' });
    box.appendChild(el('h2', null, 'Cookies'));
    var p = el('p', null, 'Uso cookies técnicas para que esta página funcione. Si aceptas, también el píxel de Meta, para medir mis anuncios y mostrarte publicidad. Puedes cambiar tu elección cuando quieras en «Configurar cookies». ');
    var a = el('a', { href: 'https://www.gladiaty.com/cookies', target: '_blank', rel: 'noopener' }, 'Política de cookies');
    p.appendChild(a);
    box.appendChild(p);
    var btns = el('div', { 'class': 'gl-c-btns' });
    var no = el('button', { type: 'button' }, 'Rechazar');
    var yes = el('button', { type: 'button' }, 'Aceptar');
    no.addEventListener('click', function () { decide('r'); });
    yes.addEventListener('click', function () { decide('a'); });
    btns.appendChild(no); btns.appendChild(yes);
    box.appendChild(btns);
    wrap.appendChild(box);
    document.body.appendChild(wrap);
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-gl="cookies"]'), function (b) {
    b.addEventListener('click', showBanner);
  });
  var current = consent();
  if (current === 'a') { loadPixel(); } else if (current === null) { showBanner(); }

  /* ---------- reparto A y B (misma regla que variant.js) ---------- */
  function variant() {
    var v = get('localStorage', 'gl_var');
    if (v !== 'a' && v !== 'b') { v = Math.random() < 0.5 ? 'a' : 'b'; set('localStorage', 'gl_var', v); }
    return v;
  }

  /* ---------- encuesta ---------- */
  var QS = [
    { q: '¿Qué vendes?', o: ['Mentoría, coaching o consultoría', 'Servicios profesionales', 'Negocio local', 'Negocio internacional', 'Curso o infoproducto', 'Agencia', 'Otro'] },
    { q: '¿Tienes un negocio que ya vende?', o: ['Sí, vendo mis servicios o productos', 'Sí, pero todavía no factura', 'No, aún no tengo negocio'] },
    { q: '¿Cuánto factura tu negocio al mes?', o: ['Menos de 5.000 €', '5.000 a 10.000 €', '10.000 a 30.000 €', '30.000 a 100.000 €', 'Más de 100.000 €'] },
    { q: '¿Cada cuánto publicas contenido?', o: ['No publico o casi nunca', '1 o 2 veces por semana', '3 a 5 veces por semana', 'Todos los días'] },
    { q: '¿Cuántas visualizaciones tiene de media un vídeo tuyo?', o: ['No publico vídeo o no lo sé', 'Menos de 1.000', '1.000 a 10.000', '10.000 a 100.000', 'Más de 100.000'] },
    { q: '¿Cuántos clientes potenciales te han llegado por tu contenido en los últimos 3 meses?', o: ['0', '1-10', '11-100', '101-1.000', '+1.000'] },
    { q: '¿Cuál es tu principal problema ahora mismo?', o: ['No estoy creando contenido y no sé por dónde empezar', 'Casi nadie me conoce, tengo pocas visualizaciones', 'No soy constante: no sé qué publicar o me quita demasiado tiempo', 'Mi competencia sabe menos que yo y vende más', 'Me ven, pero casi nadie me escribe ni pregunta por mis servicios', 'Tengo visualizaciones, pero no se convierten en clientes', 'Solo vendo cuando hago un lanzamiento', 'He trabajado con agencias y no he visto resultados en ventas'] },
    { q: '¿Quién lleva hoy tu contenido?', o: ['Yo solo', 'Mi equipo', 'Una agencia o freelance', 'Nadie'] }
  ];
  var VENDES = ['mentoría, coaching o consultoría', 'servicios profesionales', 'los productos o servicios de tu negocio local', 'los productos o servicios de tu negocio internacional', 'cursos o infoproductos', 'los servicios de tu agencia', 'tus propios productos o servicios'];
  var VISTAS = ['todavía no sabes cuántas visualizaciones tienen de media tus vídeos', 'tus vídeos tienen de media menos de 1.000 visualizaciones', 'tus vídeos tienen de media entre 1.000 y 10.000 visualizaciones', 'tus vídeos tienen de media entre 10.000 y 100.000 visualizaciones', 'tus vídeos tienen de media más de 100.000 visualizaciones'];
  var CLIENTES = ['en los últimos 3 meses no te ha llegado ningún cliente potencial por tu contenido', 'en los últimos 3 meses te han llegado entre 1 y 10 clientes potenciales por tu contenido', 'en los últimos 3 meses te han llegado entre 11 y 100 clientes potenciales por tu contenido', 'en los últimos 3 meses te han llegado entre 101 y 1.000 clientes potenciales por tu contenido', 'en los últimos 3 meses te han llegado más de 1.000 clientes potenciales por tu contenido'];

  function validAnswers(a) {
    return Array.isArray(a) && a.length <= QS.length && a.every(function (v, i) {
      return typeof v === 'number' && v % 1 === 0 && v >= 0 && v < QS[i].o.length;
    });
  }
  function resultOf(a) {
    if (a[3] === 0 || a[6] === 0) { return 'Aún no publica'; }
    if (a[6] === 1 || a[6] === 2) { return 'Atención'; }
    if (a[6] === 3 || a[6] === 4) { return 'Confianza'; }
    return 'Conversión';
  }
  function summary(a) {
    return {
      enc_resultado: resultOf(a),
      enc_facturacion: QS[2].o[a[2]],
      enc_que_vendes: VENDES[a[0]],
      enc_frase_visualizaciones: VISTAS[a[4]],
      enc_frase_clientes: CLIENTES[a[5]],
      enc_respuestas: QS.map(function (q, i) { return q.q + ' ' + q.o[a[i]]; }).join(' | ')
    };
  }

  if (page === 'encuesta') {
    (function () {
      var quiz = document.getElementById('quiz');
      var done = document.getElementById('quiz-done');
      var box = document.getElementById('q-options');
      var title = document.getElementById('q-title');
      var back = document.getElementById('q-back');
      var optStyle = quiz.getAttribute('data-opt-style') || '';
      var saved = readJSON('sessionStorage', 'gl_enc');
      var answers = (saved && validAnswers(saved)) ? saved : [];
      variant();
      if (!answers.length && !recarga()) { paso('inicio'); }

      function save() { set('sessionStorage', 'gl_enc', JSON.stringify(answers)); }
      function render(focus) {
        var i = answers.length;
        if (i >= QS.length) {
          set('sessionStorage', 'gl_res', JSON.stringify(summary(answers)));
          /* Al responder la última pregunta se pasa directo a los datos. La pantalla de
             «Continuar» queda solo para quien vuelve atrás con la encuesta ya hecha. */
          if (focus) { go('/datos'); return; }
          quiz.hidden = true; done.hidden = false;
          return;
        }
        quiz.hidden = false; done.hidden = true;
        document.getElementById('q-num').textContent = String(i + 1);
        document.getElementById('q-total').textContent = String(QS.length);
        document.getElementById('q-bar').style.width = Math.round(((i + 1) / QS.length) * 100) + '%';
        title.textContent = QS[i].q;
        while (box.firstChild) { box.removeChild(box.firstChild); }
        QS[i].o.forEach(function (label, idx) {
          var b = el('button', { type: 'button', style: optStyle }, label);
          b.addEventListener('click', function () { answers.push(idx); save(); paso('r' + answers.length); render(true); });
          box.appendChild(b);
        });
        back.hidden = i === 0;
        if (focus) { title.focus(); window.scrollTo(0, 0); }
      }
      back.addEventListener('click', function () { answers.pop(); save(); render(true); });
      document.getElementById('q-restart').addEventListener('click', function () {
        answers = []; save(); del('sessionStorage', 'gl_res'); render(true);
      });
      render(false);
    })();
  }

  /* ---------- datos: formulario de Sellcloud con las respuestas ---------- */
  if (page === 'datos') {
    (function () {
      var res = readJSON('sessionStorage', 'gl_res');
      var frame = document.querySelector('iframe[data-gl="form"]');
      if (!frame) { return; }
      if (!res || typeof res.enc_resultado !== 'string') { go('/'); return; }
      track('trackCustom', 'EncuestaCompletada', 'encuesta');
      if (!recarga()) { paso('datos'); }
      var src = frame.getAttribute('data-src') || '';
      if (!/^https:\/\/go\.gladiaty\.com\/widget\/form\/[A-Za-z0-9]+$/.test(src)) { return; }
      var q = new URLSearchParams();
      ['enc_resultado', 'enc_facturacion', 'enc_que_vendes', 'enc_frase_visualizaciones', 'enc_frase_clientes', 'enc_respuestas'].forEach(function (k) {
        if (typeof res[k] === 'string') { q.set(k, res[k].slice(0, 900)); }
      });
      q.set('enc_variante', variant().toUpperCase());
      var utm = readJSON('sessionStorage', 'gl_utm') || {};
      Object.keys(utm).forEach(function (k) { if (/^utm_[a-z]+$/.test(k)) { q.set(k, String(utm[k]).slice(0, 120)); } });
      /* Sellcloud calcula el origen del contacto con la dirección de esta página, no con la del
         formulario. Se devuelven a la dirección las UTM guardadas al entrar (solo esas claves, ya
         validadas, sin recargar) antes de cargar su script. */
      try {
        var u = new URL(window.location.href), puesto = false;
        ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
          if (typeof utm[k] === 'string' && /^[\w .,:+\-|()áéíóúñÁÉÍÓÚÑ]{1,120}$/.test(utm[k]) && !u.searchParams.has(k)) { u.searchParams.set(k, utm[k]); puesto = true; }
        });
        if (puesto && window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', u.pathname + u.search + u.hash);
        }
      } catch (e) { /* sin UTM en la dirección el formulario funciona igual */ }
      frame.src = src + '?' + q.toString();
      /* El script de Sellcloud ajusta la altura y gestiona la redirección. Se carga después de fijar el src. */
      var embed = frame.getAttribute('data-embed') || '';
      if (/^https:\/\/go\.gladiaty\.com\/js\/form_embed\.js$/.test(embed)) {
        var sc = document.createElement('script');
        sc.src = embed;
        sc.async = true;
        document.body.appendChild(sc);
      }
      set('sessionStorage', 'gl_datos', '1');
    })();
  }

  /* ---------- landings ---------- */
  if (page === 'llamada-a' || page === 'llamada-b') {
    (function () {
      /* Solo cuenta como Lead quien llega desde el envío del formulario y tiene negocio
         (pregunta 2: ya vende o aún no factura). Quien contesta que no tiene negocio se
         registra con un evento propio, que no se usa para optimizar las campañas.
         Si las respuestas no están o no son válidas, se mantiene el evento Lead. */
      if (get('sessionStorage', 'gl_enviado') === '1') {
        var enc = readJSON('sessionStorage', 'gl_enc');
        var sinNegocio = validAnswers(enc) && enc.length > 1 && enc[1] === 2;
        if (sinNegocio) { track('trackCustom', 'LeadSinNegocio', 'lead'); } else { track('track', 'Lead', 'lead'); }
      }
      if (get('sessionStorage', 'gl_enviado') === '1' && page === 'llamada-' + variant() && !recarga()) { paso(page === 'llamada-a' ? 'enviado_a' : 'enviado_b'); }

      var panel = document.getElementById('gl-cap-panel');
      var img = document.getElementById('gl-cap-img');
      var tracks = document.querySelectorAll('.gl-track');
      function pause(on) {
        Array.prototype.forEach.call(tracks, function (t) { t.classList[on ? 'add' : 'remove']('gl-paused'); });
      }
      Array.prototype.forEach.call(document.querySelectorAll('.gl-cap'), function (b) {
        b.addEventListener('click', function () {
          var full = b.getAttribute('data-full') || '';
          if (!/^\/embudo\/img\/cap-[a-z0-9-]+\.jpg$/.test(full)) { return; }
          img.src = full;
          img.alt = b.getAttribute('data-alt') || '';
          panel.hidden = false;
          pause(true);
          panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
      });
      var close = document.getElementById('gl-cap-close');
      if (close) { close.addEventListener('click', function () { panel.hidden = true; pause(false); }); }
    })();
  }

  /* ---------- vídeos de YouTube: solo se conecta al pulsar ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.gl-yt'), function (boxEl) {
    function load() {
      var id = boxEl.getAttribute('data-id') || '';
      if (!/^[A-Za-z0-9_-]{11}$/.test(id) || boxEl.querySelector('iframe')) { return; }
      var f = document.createElement('iframe');
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.src = 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&modestbranding=1&playsinline=1';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.title = boxEl.getAttribute('aria-label') || 'Vídeo';
      while (boxEl.firstChild) { boxEl.removeChild(boxEl.firstChild); }
      boxEl.appendChild(f);
      boxEl.style.cursor = 'default';
      boxEl.removeAttribute('role'); boxEl.removeAttribute('tabindex');
    }
    boxEl.addEventListener('click', load);
    boxEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); load(); }
    });
  });

  /* ---------- confirmada ---------- */
  if (page === 'confirmada') { track('track', 'Schedule', 'schedule'); if (!recarga()) { paso('reservada'); } }
})();
