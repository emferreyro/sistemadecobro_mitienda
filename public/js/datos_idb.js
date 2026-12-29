/* Mi Tienda: almacenamiento transaccional v1. No migrar claves auxiliares ni otras bases.
 * Los datos se guardan en dos instantáneas JSON dentro de una transacción, conservando
 * el formato del POS. El respaldo de corte es independiente de la instantánea activa. */
(function(){
'use strict';
const P='sistemacobro_products_v2', H='sistemacobro_history_v2', CART='sistemacobro_cart_v2',
  PENDING='sistemacobro_venta_pendiente_v1', LAST='sistemacobro_ultimo_id_venta_v1',
  MARK='mitienda_idb_migracion_v1', DB='mitienda_datos_v1', STORE='estado', ACTIVE='activo', BASE='corte_original';
let dbp, current=null, legacy=false, locked=false, release, writing=false, changing=false, startup=null, blocked=false;
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('mitienda_datos_v1'):null;
const signal=()=>{try{channel?.postMessage('actualizado');}catch(_){}window.dispatchEvent(new Event('mitienda-datos-actualizados'));};
channel?.addEventListener('message',()=>window.dispatchEvent(new Event('mitienda-datos-remotos')));
function req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error||Error('Error de IndexedDB'));});}
function done(t){return new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||Error('Transacción cancelada'));t.onerror=()=>{};});}
function open(){
 if(!window.indexedDB)return Promise.reject(Error('IndexedDB no está disponible. No se modificó la información.'));
 if(!dbp)dbp=new Promise((ok,no)=>{
  const r=indexedDB.open(DB,1);let timed=false;
  const timer=setTimeout(()=>{timed=true;no(Error('IndexedDB no responde. Cierra otras ventanas de Mi Tienda.'));},12000);
  r.onupgradeneeded=()=>{if(!r.result.objectStoreNames.contains(STORE))r.result.createObjectStore(STORE);};
  r.onerror=()=>{clearTimeout(timer);no(r.error);};
  r.onblocked=()=>{clearTimeout(timer);timed=true;no(Error('Otra ventana bloquea la base de datos. Ciérrala y recarga.'));};
  r.onsuccess=()=>{clearTimeout(timer);if(timed){r.result.close();return;}r.result.onversionchange=()=>{r.result.close();fatal(Error('La base cambió. Recarga Mi Tienda.'));};ok(r.result);};
 });
 return dbp;
}
function valid(raw,label){if(raw===null)return;let a;try{a=JSON.parse(raw);}catch(_){throw Error(label+' no es JSON válido. No se migró ni borró.');}if(!Array.isArray(a)||a.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error(label+' no tiene un formato válido. No se migró ni borró.');}
function validate(s){if(!s||s.version!==1||!Number.isSafeInteger(s.rev)||typeof s.p!=='string'||typeof s.h!=='string')throw Error('Estado IndexedDB incompleto. No se usará un catálogo vacío.');valid(s.p,'Catálogo');valid(s.h,'Historial');return s;}
async function readPair(){const db=await open(),t=db.transaction(STORE,'readonly'),complete=done(t),store=t.objectStore(STORE);const [s,b]=await Promise.all([req(store.get(ACTIVE)),req(store.get(BASE))]);await complete;return {s,b};}
function localPair(){return {p:localStorage.getItem(P),h:localStorage.getItem(H)};}
function unchanged(a,b){return a.p===b.p&&a.h===b.h;}
function noLegacy(){if(localStorage.getItem(MARK)!=='activo')throw Error('Migración todavía no activada. Abre Mi Tienda primero.');if(localStorage.getItem(P)!==null||localStorage.getItem(H)!==null)throw Error('Se detectaron datos de una versión anterior después de migrar. Cierra las ventanas antiguas y solicita revisión técnica; no se sobrescribirá nada.');}
function setCurrent(s){current=validate(s);legacy=false;return current;}
async function lockPOS(){
 if(locked)return;
 if(!navigator.locks?.request)throw Error('Este navegador no permite el bloqueo seguro de caja. Utiliza Chrome o Edge en HTTPS o localhost.');
 const ac=new AbortController();const timer=setTimeout(()=>ac.abort(),3000);
 await new Promise((ok,no)=>{
  navigator.locks.request('mitienda-pos-datos-v1',{mode:'exclusive',signal:ac.signal},async lock=>{
   clearTimeout(timer);if(!lock){no(Error('Cierra las otras ventanas del POS.'));return;}
   locked=true;ok();await new Promise(r=>{release=r;});locked=false;
  }).catch(()=>{clearTimeout(timer);no(Error('Ya hay otra ventana de Mi Tienda abierta. Ciérrala y recarga.'));});
 });
}
window.addEventListener('pagehide',()=>{if(release)release();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
function progress(message){
 const id='mitienda-idb-aviso';let el=document.getElementById(id);
 if(!el){el=document.createElement('div');el.id=id;el.setAttribute('role','alert');el.style.cssText='position:fixed;inset:0;background:#0a1626eF;color:white;z-index:2147483000;display:grid;place-content:center;text-align:center;padding:24px;font:600 17px system-ui;';document.body.append(el);}
 el.textContent=message;return el;
}
function clearProgress(){if(!blocked)document.getElementById('mitienda-idb-aviso')?.remove();}
function fatal(e){blocked=true;const message=e?.message||String(e);const el=progress('Mi Tienda · Operación detenida. '+message+' ');const retry=document.createElement('button');retry.type='button';retry.textContent='Recargar Mi Tienda';retry.style.cssText='margin:20px auto;padding:12px 22px;font:inherit;border-radius:8px;cursor:pointer';retry.onclick=()=>location.reload();el.append(retry);document.documentElement.classList.add('mitienda-datos-cargando');}
document.addEventListener('keydown',e=>{if((changing||writing||!!document.getElementById('mitienda-idb-aviso')||document.documentElement.classList.contains('mitienda-datos-cargando'))&&!e.target.closest?.('#mitienda-idb-aviso')){e.preventDefault();e.stopImmediatePropagation();}},true);
window.addEventListener('beforeunload',e=>{if(writing||changing){e.preventDefault();e.returnValue='';}});
async function createFirst(defaultProducts,recoverLegacy){
 const marker=localStorage.getItem(MARK);
 if(marker)throw Error('La marca de migración existe pero IndexedDB no contiene datos. No se creará una base vacía. Contacta soporte.');
 if(localStorage.getItem(PENDING)){if(!recoverLegacy)throw Error('Hay una venta anterior pendiente de recuperación. Abre el POS.');recoverLegacy();if(localStorage.getItem(PENDING))throw Error('No se pudo resolver una venta anterior pendiente.');}
 const original=localPair();valid(original.p,'Catálogo anterior');valid(original.h,'Historial anterior');
 if(original.p===null&&original.h!==null&&JSON.parse(original.h).length)throw Error('Hay ventas pero no se encontró el catálogo original. No se inicializará una base vacía.');
 if(original.p!==null||original.h!==null){
  const pc=original.p===null?0:JSON.parse(original.p).length, hc=original.h===null?0:JSON.parse(original.h).length;
  if(!confirm('Actualización de almacenamiento de Mi Tienda.\n\nSe copiarán '+pc+' productos y '+hc+' registros de ventas a IndexedDB, sin modificar existencias ni fechas.\n\nConfirma que guardaste respaldos y cerraste las otras ventanas antiguas del POS. ¿Continuar?'))throw Error('Migración cancelada. No se borraron registros.');
 }
 const next={version:1,rev:0,p:original.p??JSON.stringify(defaultProducts),h:original.h??'[]',cart:null,created:new Date().toISOString()};
 const backup={version:1,p:original.p,h:original.h,created:next.created};
 const db=await open(),t=db.transaction(STORE,'readwrite'),complete=done(t),store=t.objectStore(STORE);
 // El bloqueo POS abarca la copia. Detectar una base ya creada y una escritura antigua.
 try{const existing=await req(store.get(ACTIVE));if(existing||!unchanged(original,localPair()))throw Error('Los datos cambiaron durante la migración; recarga para revisarlos.');store.put(next,ACTIVE);store.put(backup,BASE);await complete;}
 catch(e){try{t.abort();}catch(_){}await complete.catch(()=>{});throw e;}
 return {s:next,b:backup};
}
async function activate(pair){
 const {s,b}=pair;validate(s);
 if(!b||b.version!==1)throw Error('Falta el respaldo original de migración.');
 const marker=localStorage.getItem(MARK);
 if(marker==='activo'){noLegacy();return setCurrent(s);}
 if(marker!==null&&marker!=='verificando')throw Error('Estado de migración desconocido.');
 if(s.rev!==0)throw Error('La base tiene operaciones, pero la activación no coincide. Contacta soporte.');
 // Confirmar byte por byte una lectura posterior de la transacción.
 if(s.p!==(b.p??s.p)||s.h!==(b.h??'[]'))throw Error('La copia no coincide con los datos originales.');
 const old=localPair();
 if(marker===null&&!unchanged(old,b))throw Error('Los datos de LocalStorage cambiaron después de la copia. No se borrará nada.');
 if(marker==='verificando'&&((old.p!==null&&old.p!==b.p)||(old.h!==null&&old.h!==b.h)))throw Error('Se detectó una escritura antigua durante la migración. No se borrará nada.');
 // La marca permite completar la limpieza si se interrumpe entre las dos claves.
 localStorage.setItem(MARK,'verificando');
 if(localStorage.getItem(P)!==null){if(localStorage.getItem(P)!==b.p)throw Error('El catálogo original cambió.');localStorage.removeItem(P);}
 if(localStorage.getItem(H)!==null){if(localStorage.getItem(H)!==b.h)throw Error('El historial original cambió.');localStorage.removeItem(H);}
 localStorage.setItem(MARK,'activo');noLegacy();return setCurrent(s);
}
async function updateTransaction(mutator){
 const db=await open(),t=db.transaction(STORE,'readwrite'),complete=done(t),store=t.objectStore(STORE);let result;
 try{const live=validate(await req(store.get(ACTIVE)));result=mutator(live);store.put(result,ACTIVE);await complete;return result;}
 catch(e){try{t.abort();}catch(_){}await complete.catch(()=>{});throw e;}
}
async function recoverCart(){
 if(!current?.cart)return;
 if(!locked)throw Error('Existe un cobro guardado que debe recuperarse desde el POS.');
 const journal=current.cart, actual=localStorage.getItem(CART);
 if(actual!==journal.before&&actual!=='[]')throw Error('La venta '+journal.id+' está guardada, pero el carrito cambió. No vuelvas a cobrar; revisa Historial y contacta soporte.');
 localStorage.setItem(CART,'[]');
 localStorage.setItem(LAST,String(Math.max(Number(localStorage.getItem(LAST))||0,Number(journal.id)||0)));
 current=await updateTransaction(live=>{if(live.rev!==current.rev||live.cart?.id!==journal.id)throw Error('Cambió la recuperación.');return {...live,rev:live.rev+1,cart:null};});
}
async function ensureUpdatedWorker(){
 if(!navigator.serviceWorker)return;
 const reg=await navigator.serviceWorker.getRegistration('./');
 if(!reg)return;
 async function version(worker){if(!worker)return false;return new Promise(resolve=>{
  const mc=new MessageChannel(),timer=setTimeout(()=>{mc.port1.close();resolve(false);},800);
  mc.port1.onmessage=e=>{clearTimeout(timer);mc.port1.close();resolve(e.data?.version===1);};
  try{worker.postMessage({type:'MITIENDA_DATA_VERSION'},[mc.port2]);}catch(_){clearTimeout(timer);resolve(false);}
 });}
 if(await version(navigator.serviceWorker.controller||reg.active))return;
 // A veces Android tarda en despertar el worker: reintentar localmente antes de usar red.
 if(await version(navigator.serviceWorker.controller||reg.active))return;
 if(!navigator.onLine)throw Error('Conecta a internet para actualizar el modo offline antes de migrar.');
 // Solo una versión antigua o que no responde requiere actualización. Acotar la espera.
 let timer;
 try{await Promise.race([reg.update().catch(()=>{}),new Promise(resolve=>{timer=setTimeout(resolve,8000);})]);}
 finally{clearTimeout(timer);}
 const limit=Date.now()+15000;
 while(Date.now()<limit){if(await version(navigator.serviceWorker.controller||reg.active))return;await new Promise(r=>setTimeout(r,500));}
 throw Error('El modo offline todavía utiliza una versión anterior. Cierra las ventanas, abre conectado y recarga. No se inició migración.');
}
async function startPOS(defaultProducts,recoverLegacy){
 if(startup)return startup;
 startup=(async()=>{changing=true;progress('Preparando almacenamiento seguro de Mi Tienda…');try{
  await lockPOS();
  await ensureUpdatedWorker();
  let pair=await readPair();
  if(!pair.s){const written=await createFirst(defaultProducts,recoverLegacy);pair=await readPair();if(JSON.stringify(pair.s)!==JSON.stringify(written.s)||JSON.stringify(pair.b)!==JSON.stringify(written.b))throw Error('La lectura de verificación no coincide con lo escrito. No se borró LocalStorage.');}
  await activate(pair);
  if(localStorage.getItem(PENDING))throw Error('Existe una operación antigua pendiente. No vuelvas a cobrar; revisa el respaldo y contacta soporte.');
  if(current.cart){await recoverCart();alert('Se recuperó un cobro ya guardado. Revisa el último ticket en Historial antes de continuar.');}
  navigator.storage?.persist?.().catch(()=>{});
  return current;
 }finally{changing=false;}})();
 return startup;
}
async function refresh(){
 if(blocked)throw Error('La operación fue detenida. Recarga Mi Tienda.');
 if(writing)throw Error('Hay un guardado en curso. Espera antes de consultar.');
 const pair=await readPair();
 if(pair.s){noLegacy();return setCurrent(pair.s);}
 if(localStorage.getItem(MARK))throw Error('No se encontró IndexedDB; no se usarán datos vacíos.');
 const a=localPair();valid(a.p,'Catálogo');valid(a.h,'Historial');current={p:a.p,h:a.h,rev:-1};legacy=true;return current;
}
function get(key){if(!current)throw Error('Almacenamiento pendiente de iniciar.');if(key===P)return current.p;if(key===H)return current.h;throw Error('Clave de datos no migrada: '+key);}
function active(){return !!current&&!legacy;}
async function commit(updates,options={}){
 if(blocked)throw Error('La operación fue detenida. Recarga Mi Tienda.');
 if(writing)throw Error('Espera a que finalice el guardado anterior.');
 if(!active())throw Error('No se ha activado IndexedDB.');
 noLegacy();if(current.cart)throw Error('Hay un cobro pendiente de recuperar.');
 const expected=current;const next={...current,rev:current.rev+1};
 if(Object.hasOwn(updates,P)){valid(updates[P],'Catálogo');next.p=updates[P];}
 if(Object.hasOwn(updates,H)){valid(updates[H],'Historial');next.h=updates[H];}
 if(options.cart){next.cart={id:options.cart.id,before:localStorage.getItem(CART)};}
 writing=true;progress('Guardando de forma segura…');
 try{
  current=await updateTransaction(live=>{
   noLegacy();
   if(live.rev!==expected.rev||live.p!==expected.p||live.h!==expected.h||live.cart)throw Error('Los datos cambiaron en otra ventana. Recarga antes de continuar.');
   if(options.expectedP!==undefined&&live.p!==options.expectedP)throw Error('El inventario cambió. Revisa antes de continuar.');
   if(options.expectedH!==undefined&&live.h!==options.expectedH)throw Error('El historial cambió. Revisa antes de continuar.');
   if(next.cart&&localStorage.getItem(CART)!==next.cart.before)throw Error('El carrito cambió. Revisa la venta.');
   return next;
  });
  if(next.cart){try{await recoverCart();}catch(e){throw Error('La venta '+next.cart.id+' YA está guardada con su inventario. No repitas el cobro. Recarga para recuperar el carrito. '+e.message);}}
  signal();return current;
 }finally{writing=false;clearProgress();}
}
function readyUI(){if(blocked)return;clearProgress();document.documentElement.classList.remove('mitienda-datos-cargando');}
async function info(){const pair=await readPair(), estimate=await navigator.storage?.estimate?.().catch(()=>null), persistent=await navigator.storage?.persisted?.().catch(()=>false);return {marked:localStorage.getItem(MARK),active:!!pair.s,products:pair.s?JSON.parse(pair.s.p).length:null,sales:pair.s?JSON.parse(pair.s.h).length:null,bytes:pair.s?2*(pair.s.p.length+pair.s.h.length):null,initialProducts:pair.b?.p?JSON.parse(pair.b.p).length:null,initialSales:pair.b?.h?JSON.parse(pair.b.h).length:null,estimate,persistent};}
window.MiTiendaDatos={P,H,startPOS,refresh,get,commit,active,readyUI,fatal,info,progress,clearProgress};
})();
