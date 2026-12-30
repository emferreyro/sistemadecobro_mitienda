/* Mi Tienda — idb-definitivo-v1. IndexedDB es la única base de catálogo y ventas.
 * Conserva la instantánea activa, la estructura v1 y cualquier respaldo de corte existente.
 * La protección de cobros y las transacciones se mantienen. */
(function(){
'use strict';
const P='sistemacobro_products_v2', H='sistemacobro_history_v2', CART='sistemacobro_cart_v2',
  PENDING='sistemacobro_venta_pendiente_v1', LAST='sistemacobro_ultimo_id_venta_v1',
  OLD_MARK='mitienda_idb_migracion_v1', INITIALIZED='mitienda_idb_inicializado_v1', DB='mitienda_datos_v1', STORE='estado', ACTIVE='activo', BASE='corte_original', RESTORE='restauracion_pendiente_v1';
let dbp, current=null, locked=false, release, writing=false, changing=false, restoring=false, startup=null, blocked=false, uiLocks=0;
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
function valid(raw,label){let a;try{a=JSON.parse(raw);}catch(_){throw Error(label+' no es JSON válido. No se modificó la información.');}if(!Array.isArray(a)||a.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error(label+' no tiene un formato válido. No se modificó la información.');}
function validate(s){if(!s||s.version!==1||!Number.isSafeInteger(s.rev)||typeof s.p!=='string'||typeof s.h!=='string')throw Error('Estado IndexedDB incompleto. No se usará un catálogo vacío.');valid(s.p,'Catálogo');valid(s.h,'Historial');return s;}
async function readState(){const db=await open(),t=db.transaction(STORE,'readonly'),complete=done(t);const state=await req(t.objectStore(STORE).get(ACTIVE));await complete;return state;}
function rejectOldConflict(){
 // Solo una condición excepcional de incompatibilidad. No copiar, borrar ni activar datos antiguos.
 if(localStorage.getItem(P)!==null||localStorage.getItem(H)!==null)throw Error('Se encontraron datos de una versión antigua. No se combinarán ni sobrescribirán. Contacta soporte.');
 if(localStorage.getItem(PENDING)!==null)throw Error('Existe una operación antigua pendiente. No vuelvas a cobrar; contacta soporte.');
}
function setCurrent(s){current=validate(s);return current;}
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
// El bloqueo de interacción permanece, pero no muestra mensajes durante las operaciones normales.
function lockUI(){uiLocks++;document.documentElement.classList.add('mitienda-datos-ocupado');}
function unlockUI(){uiLocks=Math.max(0,uiLocks-1);if(!uiLocks)document.documentElement.classList.remove('mitienda-datos-ocupado');}
function fatal(e){
 blocked=true;const message=e?.message||String(e);const id='mitienda-idb-aviso';let el=document.getElementById(id);
 if(!el){el=document.createElement('div');el.id=id;el.setAttribute('role','alert');el.style.cssText='position:fixed;inset:0;background:#0a1626eF;color:white;z-index:2147483000;display:grid;place-content:center;text-align:center;padding:24px;font:600 17px system-ui;';document.body.append(el);}
 el.textContent='Mi Tienda · Operación detenida. '+message+' ';
 const retry=document.createElement('button');retry.type='button';retry.textContent='Recargar Mi Tienda';retry.style.cssText='margin:20px auto;padding:12px 22px;font:inherit;border-radius:8px;cursor:pointer';retry.onclick=()=>location.reload();el.append(retry);document.documentElement.classList.add('mitienda-datos-cargando');
}
function preventWhileBusy(e){
 // Permite únicamente la descarga Blob iniciada por el módulo de respaldos;
 // el bloqueo de ventas y demás interacciones sigue activo (incluye Android/PWA).
 if(e.type==='click'&&!e.isTrusted&&e.target.matches?.('a[data-mitienda-respaldo-descarga][download]')&&e.target.href?.startsWith('blob:'))return;
 if((changing||writing||uiLocks||blocked||document.documentElement.classList.contains('mitienda-datos-cargando'))&&!e.target.closest?.('#mitienda-idb-aviso')){e.preventDefault();e.stopImmediatePropagation();}
}
for(const type of ['keydown','pointerdown','click','submit'])document.addEventListener(type,preventWhileBusy,true);
window.addEventListener('beforeunload',e=>{if(writing||changing||restoring){e.preventDefault();e.returnValue='';}});
window.addEventListener('storage',e=>{
 if(current&&[P,H,PENDING].includes(e.key)&&e.newValue!==null)fatal(Error('Otra ventana escribió datos de una versión anterior. Ciérrala y contacta soporte. No se combinarán los registros.'));
});
async function createFirst(defaultProducts){
 // Únicamente una instalación nueva. Una base desaparecida o un perfil antiguo debe revisarse, no reiniciarse.
 rejectOldConflict();
 if(localStorage.getItem(OLD_MARK)!==null||localStorage.getItem(INITIALIZED)!==null)throw Error('No se encontró la base existente de IndexedDB. No se creará un catálogo vacío. Contacta soporte.');
 const next={version:1,rev:0,p:JSON.stringify(defaultProducts),h:'[]',cart:null,created:new Date().toISOString()};
 validate(next);
 const db=await open(),t=db.transaction(STORE,'readwrite'),complete=done(t),store=t.objectStore(STORE);
 try{
  const [existing,backup]=await Promise.all([req(store.get(ACTIVE)),req(store.get(BASE))]);
  if(existing||backup)throw Error('Se detectaron datos existentes. Recarga Mi Tienda; no se reemplazará la información.');
  store.put(next,ACTIVE);await complete;
 }catch(e){try{t.abort();}catch(_){}await complete.catch(()=>{});throw e;}
 // Comprobación inicial de la base nueva, sin marcar ni ejecutar migraciones.
 const saved=await readState();
 if(JSON.stringify(saved)!==JSON.stringify(next))throw Error('No se pudo verificar la base nueva.');
 try{localStorage.setItem(INITIALIZED,'1');}catch(_){/* La base quedó creada; no se sobrescribe por un error auxiliar. */}
 return saved;
}
async function updateTransaction(mutator){
 const db=await open(),t=db.transaction(STORE,'readwrite'),complete=done(t),store=t.objectStore(STORE);let result;
 try{const [liveRaw,pending]=await Promise.all([req(store.get(ACTIVE)),req(store.get(RESTORE))]);if(pending)throw Error("Hay una restauración pendiente.");const live=validate(liveRaw);result=mutator(live);store.put(result,ACTIVE);await complete;return result;}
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
async function startPOS(defaultProducts){
 if(startup)return startup;
 startup=(async()=>{changing=true;try{
  await lockPOS();
  let state=await readState();
  // Se consulta IndexedDB directamente. No hay negociación ni actualización de Service Worker aquí.
  rejectOldConflict();
  if(!state)state=await createFirst(defaultProducts);
  setCurrent(state);
  const pending=await readRestore();
  if(pending){
   if(!window.MiTiendaRespaldos)throw Error('Falta el módulo de recuperación. No se modificó la base.');
   await window.MiTiendaRespaldos.rollbackPending(pending);
   await window.MiTiendaGastos?.refresh?.();
   alert('Se revirtió una restauración interrumpida. Se conservaron los datos anteriores. Verifica la información antes de continuar.');
  }
  if(current.cart){await recoverCart();alert('Se recuperó un cobro ya guardado. Revisa el último ticket en Historial antes de continuar.');}
  navigator.storage?.persist?.().catch(()=>{});
  return current;
 }finally{changing=false;}})();
 return startup;
}
async function refresh(){
 if(blocked)throw Error('La operación fue detenida. Recarga Mi Tienda.');
 if(writing||restoring)throw Error('Hay un guardado en curso. Espera antes de consultar.');
 const state=await readState();
 if(!state)throw Error('IndexedDB aún no tiene datos activos. Abre primero Mi Tienda.');
 return setCurrent(state);
}
function get(key){if(!current)throw Error('Almacenamiento pendiente de iniciar.');if(key===P)return current.p;if(key===H)return current.h;throw Error('Clave de datos desconocida: '+key);}
function active(){return !!current;}
async function commit(updates,options={}){
 if(blocked)throw Error('La operación fue detenida. Recarga Mi Tienda.');
 if(writing||restoring)throw Error('Espera a que finalice el guardado anterior.');
 if(!active())throw Error('No se ha activado IndexedDB.');
 if(current.cart)throw Error('Hay un cobro pendiente de recuperar.');
 const expected=current;const next={...current,rev:current.rev+1};
 if(Object.hasOwn(updates,P)){valid(updates[P],'Catálogo');next.p=updates[P];}
 if(Object.hasOwn(updates,H)){valid(updates[H],'Historial');next.h=updates[H];}
 if(options.cart){next.cart={id:options.cart.id,before:localStorage.getItem(CART)};}
 writing=true;lockUI();
 try{
  current=await updateTransaction(live=>{
   if(blocked)throw Error('La operación fue detenida. Recarga Mi Tienda.');
   if(live.rev!==expected.rev||live.p!==expected.p||live.h!==expected.h||live.cart)throw Error('Los datos cambiaron en otra ventana. Recarga antes de continuar.');
   if(options.expectedP!==undefined&&live.p!==options.expectedP)throw Error('El inventario cambió. Revisa antes de continuar.');
   if(options.expectedH!==undefined&&live.h!==options.expectedH)throw Error('El historial cambió. Revisa antes de continuar.');
   if(next.cart&&localStorage.getItem(CART)!==next.cart.before)throw Error('El carrito cambió. Revisa la venta.');
   return next;
  });
  if(next.cart){try{await recoverCart();}catch(e){throw Error('La venta '+next.cart.id+' YA está guardada con su inventario. No repitas el cobro. Recarga para recuperar el carrito. '+e.message);}}
  signal();return current;
 }finally{writing=false;unlockUI();}
}
// Restauración completa: el catálogo e historial se cambian SOLO al confirmar
// todas las bases auxiliares. Si el proceso se interrumpe, se recuperan las
// auxiliares desde la copia anterior antes de permitir cualquier venta.
async function readRestore(){
 const db=await open(),t=db.transaction(STORE,'readonly'),c=done(t),j=await req(t.objectStore(STORE).get(RESTORE));await c;return j;
}
async function stageRestore(before,after){
 if(!locked||blocked||writing||restoring||!current||current.cart)throw Error('La caja no está disponible para restaurar.');
 valid(after.p,'Catálogo');valid(after.h,'Historial');
 restoring=true;
 const j={id:crypto.randomUUID(),rev:current.rev,before,after};
 const db=await open(),t=db.transaction(STORE,'readwrite'),c=done(t),s=t.objectStore(STORE);
 try{
  const [live,pending]=await Promise.all([req(s.get(ACTIVE)),req(s.get(RESTORE))]);
  validate(live);
  if(pending||live.rev!==j.rev||live.cart||live.p!==before.p||live.h!==before.h)throw Error('La información cambió antes de restaurar.');
  s.put(j,RESTORE);await c;return j;
 }catch(e){try{t.abort();}catch(_){}await c.catch(()=>{});restoring=false;throw e;}
}
async function finishRestore(j,apply){
 if(!locked||!current)throw Error('No se pudo bloquear la caja para recuperar.');
 const db=await open(),t=db.transaction(STORE,'readwrite'),c=done(t),s=t.objectStore(STORE);
 try{
  const [live,pending]=await Promise.all([req(s.get(ACTIVE)),req(s.get(RESTORE))]);validate(live);
  if(!pending||pending.id!==j.id||live.rev!==pending.rev||live.p!==pending.before.p||live.h!==pending.before.h||live.cart)throw Error('La restauración pendiente no coincide con la base.');
  const next=apply?{...live,rev:live.rev+1,p:pending.after.p,h:pending.after.h,cart:null}:live;
  validate(next);if(apply)s.put(next,ACTIVE);s.delete(RESTORE);await c;current=next;restoring=false;
 }catch(e){try{t.abort();}catch(_){}await c.catch(()=>{});throw e;}
}
function readyUI(){if(!blocked)document.documentElement.classList.remove('mitienda-datos-cargando');}
async function info(){
 const state=await readState(), estimate=await navigator.storage?.estimate?.().catch(()=>null), persistent=await navigator.storage?.persisted?.().catch(()=>false);
 if(state)validate(state);
 return {active:!!state,products:state?JSON.parse(state.p).length:null,sales:state?JSON.parse(state.h).length:null,bytes:state?2*(state.p.length+state.h.length):null,estimate,persistent};
}
window.MiTiendaDatos={P,H,startPOS,refresh,get,commit,active,readyUI,fatal,info,lockUI,unlockUI,stageRestore,finishRestore,readRestore};
})();
