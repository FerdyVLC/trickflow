// Deja abrir TrickFlow sin conexión. Guarda las pantallas que pide la app (lib/offline.ts) y los archivos que necesitan.
// Aquí no hay datos: las pantallas llegan vacías y las copias de los eventos las guarda lib/device.ts.
const PAGES = 'trickflow-paginas-1', FILES = 'trickflow-archivos-1', OFFLINE = '/sin-conexion';
/** Con mala cobertura no se espera más que esto si la pantalla ya está guardada. */
const WAIT = 3000, SLOW = 15000, MAX_PAGES = 40;
const ANY = { ignoreSearch: true, ignoreVary: true };

const saved = async path => (await caches.open(PAGES)).match(path, ANY);
const wait = ms => new Promise(r => setTimeout(r, ms));
const filesIn = html => new Set(html.match(/\/_next\/static\/[^"'\\\s<>?)]+/g));

/** Guarda una pantalla solo cuando ya tiene todos sus archivos: a medias no se abriría. */
async function savePage(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok || res.redirected || !res.headers.get('content-type')?.includes('text/html')) return;
  const files = await caches.open(FILES), pages = await caches.open(PAGES);
  await Promise.all([...filesIn(await res.clone().text())].map(async f => {
    if (await files.match(f, ANY)) return;
    const r = await fetch(f);
    if (!r.ok) throw new Error(f);
    await files.put(f, r);
  }));
  // Se borra antes para que quede la última: las primeras de la lista son las que llevan más tiempo sin usarse
  await pages.delete(path, ANY);
  await pages.put(path, res);
}
/** Quita las pantallas más antiguas y los archivos que ya no usa ninguna, como los de versiones anteriores de la app. */
async function prune() {
  const files = await caches.open(FILES), pages = await caches.open(PAGES), used = new Set();
  const keys = await pages.keys(), extra = keys.filter(k => new URL(k.url).pathname !== OFFLINE).slice(0, Math.max(0, keys.length - MAX_PAGES));
  await Promise.all(extra.map(k => pages.delete(k, ANY)));
  for (const p of await pages.matchAll()) for (const f of filesIn(await p.text())) used.add(f);
  for (const k of await files.keys()) if (!used.has(new URL(k.url).pathname)) await files.delete(k);
}
// De una en una: limpiar mientras se guarda otra pantalla le quitaría archivos
let queue = Promise.resolve();
const save = paths => (queue = queue.then(async () => {
  for (const p of paths) await savePage(p).catch(() => undefined);
  await prune();
}).catch(() => undefined));

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(savePage(OFFLINE)); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^trickflow-(paginas|archivos)-/.test(k) && k !== PAGES && k !== FILES) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => {
  const paths = Array.isArray(e.data?.save) ? e.data.save.filter(p => typeof p === 'string' && /^\/(?!\/)/.test(p)) : [];
  if (paths.length) e.waitUntil(save(paths));
});

/** Hasta cuándo se da por mala la conexión, para no volver a esperar en el siguiente paso. */
let slowUntil = 0;
async function openPage(req) {
  const path = new URL(req.url).pathname, net = fetch(req), copy = await saved(path);
  if (!copy) return net.catch(async () => (await saved(OFFLINE)) ?? Response.error());
  const online = net.then(r => (r.status >= 500 ? copy : r), () => copy);
  return Date.now() < slowUntil ? copy : Promise.race([online, wait(WAIT).then(() => copy)]);
}
/** Cambio de pantalla dentro de la app. Si falla, Next abre la dirección entera y entonces sale la copia. */
async function movePage(req) {
  const net = fetch(req);
  net.catch(() => undefined);
  if (!(await saved(new URL(req.url).pathname))) return net;
  return Promise.race([net, wait(WAIT).then(() => { slowUntil = Date.now() + SLOW; return Response.error(); })]);
}
self.addEventListener('fetch', e => {
  const { request: req } = e, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/_next/static/')) e.respondWith(caches.open(FILES).then(c => c.match(req, ANY)).then(r => r ?? fetch(req)));
  else if (req.mode === 'navigate') e.respondWith(openPage(req));
  else if (req.headers.get('rsc') && !req.headers.get('next-router-prefetch')) e.respondWith(movePage(req));
});
