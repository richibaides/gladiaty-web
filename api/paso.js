'use strict';

/* Contador anónimo de pasos del embudo de encuesta.gladiaty.com.

   Cada llamada suma 1 a un contador agregado por paso (total y por día). No lee ni guarda
   cookies, direcciones IP, identificadores ni nada que escriba el visitante, así que con
   estos datos no se puede reconocer ni seguir a nadie.

   Variables de entorno (las crea Vercel al conectar el almacén Redis de Upstash):
   KV_REST_API_URL y KV_REST_API_TOKEN, o UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN.
   Si faltan, la función responde 204 y no guarda nada. */

const HOST = 'encuesta.gladiaty.com';
const ORIGEN = 'https://' + HOST;
const PASOS = new Set([
  'inicio', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8',
  'datos', 'enviado_a', 'enviado_b', 'reservada'
]);
const MAX_CUERPO = 64;        // bytes: el cuerpo es {"p":"enviado_a"} como mucho
const MAX_POR_MINUTO = 300;   // tope global: frena una inundación sin guardar nada por visitante
const ESPERA_MS = 2000;
const DIAS_HISTORICO = 400;
const ROBOT = /bot|crawl|spider|slurp|facebookexternalhit|meta-external|headless|lighthouse|pingdom|uptime|monitor|preview|scan|curl|wget|python|httpclient|axios|node-fetch|go-http/i;

/* Tope por minuto y suma en una sola operación atómica. Devuelve 1 si ha contado y 0 si no. */
const GUION = [
  "local n = redis.call('INCR', KEYS[1])",
  "if n == 1 then redis.call('EXPIRE', KEYS[1], 120) end",
  "if n > tonumber(ARGV[1]) then return 0 end",
  "redis.call('HINCRBY', KEYS[2], ARGV[2], 1)",
  "redis.call('HINCRBY', KEYS[3], ARGV[2], 1)",
  "redis.call('EXPIRE', KEYS[3], tonumber(ARGV[3]))",
  "return 1"
].join('\n');

function fechaMadrid() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());
}

function leerPaso(body) {
  let b = body;
  if (Buffer.isBuffer(b)) { b = b.toString('utf8'); }
  if (typeof b === 'string') {
    if (b.length > MAX_CUERPO) { return null; }
    try { b = JSON.parse(b); } catch (e) { return null; }
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) { return null; }
  return (typeof b.p === 'string' && PASOS.has(b.p)) ? b.p : null;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }

  const h = req.headers || {};
  const host = String(h['x-forwarded-host'] || h.host || '').toLowerCase();
  if (host !== HOST) { return res.status(404).end(); }

  /* Solo se aceptan llamadas hechas desde las propias páginas de la encuesta */
  const origen = h.origin ? String(h.origin) : '';
  const referer = h.referer ? String(h.referer) : '';
  const mismoSitio = origen ? origen === ORIGEN : referer.indexOf(ORIGEN + '/') === 0;
  const sitio = h['sec-fetch-site'];
  if (!mismoSitio || (sitio && sitio !== 'same-origin')) { return res.status(403).end(); }

  if (Number(h['content-length'] || 0) > MAX_CUERPO) { return res.status(413).end(); }

  const paso = leerPaso(req.body);
  if (!paso) { return res.status(400).end(); }

  /* Los robots no cuentan, pero tampoco reciben una pista de por qué */
  const ua = String(h['user-agent'] || '');
  if (!ua || ROBOT.test(ua)) { return res.status(204).end(); }

  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) { return res.status(204).end(); }

  const minuto = Math.floor(Date.now() / 60000);
  const orden = [
    'EVAL', GUION, '3',
    'gl:pasos:tope:' + minuto, 'gl:pasos:total', 'gl:pasos:dia:' + fechaMadrid(),
    String(MAX_POR_MINUTO), paso, String(DIAS_HISTORICO * 86400)
  ];

  const corte = new AbortController();
  const reloj = setTimeout(function () { corte.abort(); }, ESPERA_MS);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(orden),
      signal: corte.signal
    });
    /* Sin datos del visitante ni secretos en el registro */
    if (!r.ok) { console.error('paso: el almacén respondió ' + r.status); }
  } catch (e) {
    console.error('paso: el almacén no respondió');
  } finally {
    clearTimeout(reloj);
  }
  return res.status(204).end();
};
