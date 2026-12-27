/* Mi Tienda Windows offline opt-in; no automatic installation from the POS. */
'use strict';
const VERSION = 'manual-v3-idb';
const ACTIVE = 'mitienda-manual-offline-' + VERSION;
const PREFIX = 'mitienda-manual-offline-';
const EXCLUDED = new Set(['/autorizados.json']);
function excluded(url){return EXCLUDED.has(url.pathname.toLowerCase()) || url.pathname.toLowerCase().endsWith('/autorizados.json');}
const CORE = ['./index.html', './fullv.html', './fullv_demo.html', './reporte.html', './gencodigo.html', './recibo_mercancia.html', './lista_faltantes.html', './catalogo_visual.html', './comprobante_gastos.html', './mantenimiento.html', './js/datos_idb.js', './js/gastos_caja.js', './js/cierre_mensual.js', './js/acceso.js', './js/guardFullv.js', './js/fp.min.js', './js/pos_integridad.js', './offline_estado.html', './js/cajeros.js', './js/empleados.js', './js/bitacora.js', './js/bitacora_vista.js', './js/conoce_datos.js', './conoce_tu_tienda.html', './instalar_offline.html', './sw_manual.js', './imagenes/logo.png', './imagenes/bandera-mx.png'];
self.addEventListener('install', evt=>evt.waitUntil((async()=>{const cache=await caches.open(ACTIVE);await cache.addAll(CORE);await self.skipWaiting();})()));
self.addEventListener('activate', evt=>evt.waitUntil((async()=>{for(const key of await caches.keys())if((key.startsWith(PREFIX)||key.startsWith('mitienda-windows-web-prueba-'))&&key!==ACTIVE)await caches.delete(key);await self.clients.claim();})()));
self.addEventListener('message', evt=>{
  if(evt.data?.type==='MITIENDA_DATA_VERSION'){evt.ports?.[0]?.postMessage({version:1});return;}
  if(evt.data?.type==='OFFLINE_VERSION' && evt.ports?.[0])evt.ports[0].postMessage({version:VERSION, cache:ACTIVE});
});
self.addEventListener('fetch',evt=>{
  const req=evt.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin || excluded(url))return; // NEVER cache license JSON.
  if(!['http:','https:'].includes(url.protocol))return;
  evt.respondWith((async()=>{
    const cache=await caches.open(ACTIVE);
    try {
      // Network-first; keeps online revocation and normal deployments fresh.
      const resp=await fetch(req);
      if(resp.ok && resp.type==='basic') {
        // Cache URL without query string only if not navigation? URLs with query cached separately.
        try{await cache.put(req,resp.clone());}catch(_){/* quota / permissions */}
      }
      return resp;
    }catch(err){
      const cached=await cache.match(req,{ignoreSearch:true});
      if(cached)return cached;
      if(req.mode==='navigate')return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><title>Mi Tienda offline</title><body style="font:16px system-ui;padding:2rem"><h2>Esta pantalla no está descargada</h2><p>Conéctate a internet y ejecuta instalar_offline.html para guardarla.</p><a href="./index.html">Volver a Mi Tienda</a></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8'},status:503});
      throw err;
    }
  })());
});
