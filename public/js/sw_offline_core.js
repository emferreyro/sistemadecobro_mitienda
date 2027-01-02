/* Mi Tienda POS — offline-first. Solo archivos estáticos de esta versión.
   No modifica IndexedDB, localStorage, licencias ni datos de ventas.
   Cada publicación de la aplicación debe incrementar RELEASE en ambos workers. */
'use strict';
const {release: RELEASE, mode: MODE} = self.MITIENDAPWA;
const MANUAL_PREFIX = 'mitienda-manual-offline-';
const NORMAL_PREFIX = 'mitienda-windows-web-prueba-';
const CACHE = (MODE === 'manual' ? MANUAL_PREFIX : NORMAL_PREFIX) + RELEASE;
const CORE = [
  "Productos.html",
  "acercade.html",
  "actualizar_pwa_idb.html",
  "catalogo_visual.html",
  "cobra_easy.html",
  "comprobante_gastos.html",
  "conoce_tu_tienda.html",
  "editor_catalogos.html",
  "finger.html",
  "food_services.html",
  "fullv.html",
  "fullv_demo.html",
  "gencodigo.html",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/mitienda-192.png",
  "icons/mitienda-512.png",
  "icons/mitienda-maskable-512.png",
  "imagenes/bandera-mx.png",
  "imagenes/catalogo/paquete-avanzado.webp",
  "imagenes/catalogo/paquete-basico.webp",
  "imagenes/catalogo/paquete-profesional.webp",
  "imagenes/logo.png",
  "index.html",
  "css/temporadas.css",
  "css/aviso_licencia.css",
  "js/aviso_licencia.js",
  "js/temporadas.js",
  "imagenes/temporadas/amor.webp",
  "imagenes/temporadas/anionuevo.webp",
  "imagenes/temporadas/clases.webp",
  "imagenes/temporadas/halloween.webp",
  "imagenes/temporadas/madres.webp",
  "imagenes/temporadas/muertos.webp",
  "imagenes/temporadas/navidad.webp",
  "imagenes/temporadas/ninez.webp",
  "imagenes/temporadas/otono.webp",
  "imagenes/temporadas/padres.webp",
  "imagenes/temporadas/patrias.webp",
  "imagenes/temporadas/primavera.webp",
  "imagenes/temporadas/revolucion.webp",
  "imagenes/temporadas/reyes.webp",
  "imagenes/temporadas/verano.webp",
  "instalar_offline.html",
  "js/acceso.js",
  "js/bitacora.js",
  "js/bitacora_vista.js",
  "js/cajeros.js",
  "js/cierre_mensual.js",
  "js/conoce_datos.js",
  "js/datos_idb.js",
  "js/empleados.js",
  "js/fp.min.js",
  "js/gastos_caja.js",
  "js/guardFullv.js",
  "js/pos_integridad.js",
  "js/respaldo_pos.js",
  "jstienditas.json",
  "lista_faltantes.html",
  "manifest-mitienda.webmanifest",
  "manifest.webmanifest",
  "mantenimiento.html",
  "offline_estado.html",
  "pos_integridad.js",
  "recibo_mercancia.html",
  "reporte.html",
  "sw.js",
  "sw_manual.js",
  "js/sw_offline_core.js"
];
const SCOPE = new URL(self.registration.scope);
const urls = CORE.map(path => new URL(path, SCOPE).href);
const staticUrls = new Set(urls);
const LICENSE_RE = /(?:^|\/)autorizados\.json$/i;
const NET_TIMEOUT = 4500;
const INSTALL_TIMEOUT = 40000;

function staticURL(url) {
  const canonical = new URL(url.href);
  canonical.search = '';
  canonical.hash = '';
  if (canonical.href === SCOPE.href) return new URL('index.html', SCOPE).href;
  return staticUrls.has(canonical.href) ? canonical.href : null;
}
function correctType(url, response) {
  const ct = (response.headers.get('Content-Type') || '').toLowerCase();
  if (!response.ok || response.type === 'opaque' || response.redirected) return false;
  const path = new URL(url).pathname;
  if (/\.html$/i.test(path)) return ct.includes('text/html');
  if (/\.css$/i.test(path)) return ct.includes('text/css');
  if (/\.js$/i.test(path)) return /javascript|ecmascript|text\/plain|application\/octet-stream/.test(ct);
  if (/\.(json|webmanifest)$/i.test(path)) return /json|text\/plain|application\/octet-stream/.test(ct);
  if (/\.(png|webp)$/i.test(path)) return ct.includes('image/');
  return false;
}
async function fetchLimited(request, timeout = NET_TIMEOUT, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try { return await fetch(request, {...options, signal:controller.signal}); }
  finally { clearTimeout(timer); }
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Nueva caché independiente. No se activa si un archivo esencial no llegó.
    // Cada instalación tiene un nombre de versión distinto al de la caja activa.
    const existed = (await caches.keys()).includes(CACHE);
    const cache = await caches.open(CACHE);
    // Un registro repetido de la misma versión no modifica una caché activa.
    if (existed && (await Promise.all(urls.map(async u=>!!(await cache.match(u))?.ok))).every(Boolean)) return;
    try {
      const downloaded = await Promise.all(urls.map(async url => {
        const resp = await fetchLimited(url, INSTALL_TIMEOUT, {cache:'reload',credentials:'same-origin'});
        if (!correctType(url, resp)) throw Error('Recurso incompleto: ' + url);
        return [url, resp];
      }));
      // Evita activar accidentalmente un despliegue que todavía entrega el index anterior.
      for (const path of ['index.html','fullv.html','fullv_demo.html','js/datos_idb.js']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('idb-definitivo-v1')) throw Error('POS incompatible: '+path);
      }
      for (const path of ['index.html','fullv.html','fullv_demo.html','js/respaldo_pos.js']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('respaldos-admin-v1')) throw Error('Respaldos administrativos incompatibles: '+path);
      }
      for (const path of ['fullv.html','fullv_demo.html','js/respaldo_pos.js']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('respaldo-simple-v1')) throw Error('Respaldo simplificado incompatible: '+path);
      }
      for (const path of ['fullv.html','fullv_demo.html']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('division-historial-v1')) throw Error('Interfaz de historial incompatible: '+path);
      }
      const report = downloaded.find(([url]) => url === new URL('reporte.html',SCOPE).href);
      if (!report || !(await report[1].clone().text()).includes('reporte-encabezados-fijos-v1')) throw Error('Reporte incompatible.');
      // No activar una versión que omitió el calendario o sus referencias.
      for (const path of ['index.html','fullv.html','fullv_demo.html','js/temporadas.js','css/temporadas.css']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('temporadas-pos-v1')) throw Error('Calendario de temporada incompatible: '+path);
      }
      for (const path of ['index.html','fullv.html','js/aviso_licencia.js','css/aviso_licencia.css']) {
        const resource = downloaded.find(([url]) => url === new URL(path,SCOPE).href);
        if (!resource || !(await resource[1].clone().text()).includes('aviso-licencia-pos-v1')) throw Error('Aviso de licencia incompatible: '+path);
      }
      await Promise.all(downloaded.map(([url, resp])=>cache.put(url,resp)));
    } catch (error) {
      if (!existed) await caches.delete(CACHE);
      throw error;
    }
    // NO skipWaiting automático: la versión actual sigue operando hasta que se cierran
    // sus ventanas. El instalador permite activación explícita sin otras ventanas.
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if ((key.startsWith(NORMAL_PREFIX) || key.startsWith(MANUAL_PREFIX)) && key !== CACHE) {
        await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});
function unavailable(req) {
  if (req.mode === 'navigate') return new Response(
    '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mi Tienda sin conexión</title><body style="font:16px system-ui;padding:20px"><h2>Pantalla no disponible</h2><p>El archivo no está guardado y no hay conexión suficiente. Tus datos locales no se han modificado.</p><a href="./index.html">Volver a Mi Tienda</a></body></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8'}});
  return new Response('Recurso no disponible', {status:503});
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE.pathname)) return;
  // Las licencias siempre son de red y nunca se guardan en caché.
  // La verificación técnica explícita debe leer el servidor, no la copia instalada.
  if (LICENSE_RE.test(url.pathname) || url.searchParams.has('comprobar_idb')) return;
  const key = staticURL(url);
  if (!key) return; // API, imágenes externas y funciones en línea: comportamiento original.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(key);
    if (cached && cached.ok) return cached; // Sin petición de red en el camino de operación.
    // Caso excepcional: almacenamiento de caché incompleto. No guardar una mezcla
    // de versiones. Se puede consultar el servidor, pero con espera limitada.
    try {
      const response = await fetchLimited(req);
      return response.ok ? response : unavailable(req);
    } catch (_) { return unavailable(req); }
  })());
});
async function status() {
  const cache = await caches.open(CACHE);
  const entries = await Promise.all(CORE.map(async path => {
    const r = await cache.match(new URL(path,SCOPE).href);
    return {path,ready:!!r?.ok};
  }));
  return {release:RELEASE, strategy:'cache-first-v1', cache:CACHE,
          ready:entries.every(x=>x.ready), entries};
}
self.addEventListener('message', event => {
  const type = event.data?.type;
  const reply = value => event.ports?.[0]?.postMessage(value);
  if (type === 'MITIENDA_DATA_VERSION') { reply({version:1}); return; }
  if (type === 'OFFLINE_VERSION') { reply({version:RELEASE,cache:CACHE}); return; }
  if (type === 'MITIENDA_PWA_STATUS' || type === 'CHECK_OFFLINE') {
    event.waitUntil((async () => {
      try {
        const result = await status();
        if (type === 'CHECK_OFFLINE') event.source?.postMessage({type:'OFFLINE_STATUS',...result});
        else reply(result);
      } catch(e) { reply({error:String(e.message||e)}); }
    })());
    return;
  }
  if (type === 'MITIENDA_ACTIVATE_UPDATE') {
    event.waitUntil((async () => {
      const clients = await self.clients.matchAll({type:'window',includeUncontrolled:true});
      const others = clients.filter(c=>c.id!==event.source?.id && c.url.startsWith(SCOPE.href));
      if (others.length) {reply({ok:false,error:'Cierra las demás ventanas de Mi Tienda antes de activar.'});return;}
      const s = await status();
      if (!s.ready) {reply({ok:false,error:'La nueva caché está incompleta. No se activará.'});return;}
      reply({ok:true});
      await self.skipWaiting();
    })());
  }
});
