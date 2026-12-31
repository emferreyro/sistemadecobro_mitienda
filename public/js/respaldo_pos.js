/* Mi Tienda — historial-permanente-v1; respaldos-admin-v1; respaldo-simple-v1. Respaldos locales, sin borrar ventas. */
(() => {
'use strict';
const D=()=>window.MiTiendaDatos, P='sistemacobro_products_v2', H='sistemacobro_history_v2', EMP='mitienda_empleados_v1', SOURCE='mitienda_origen_cierres_v1';
const LAST='mitienda_respaldo_completo_v1', REM='mitienda_respaldo_recordatorio_v1';
const KEYS=['sistemacobro_cash_start_v1','sistemacobro_cash_log_v1','sistemacobro_cash_closed_v1','sistemacobro_turnos_v2','sistemacobro_ultimo_id_venta_v1','sistemacobro_logo_v2','sistemacobro_theme_v2','sistemacobro_ticket_cfg_v1','sistemacobro_impresion_venta_v1','mitienda_comision_banco_v1','mitienda_posventa_requiere_clave_v1','mitienda_proteccion_catalogo_v1','mitienda_resumen_meses_v1',SOURCE,EMP,'mitienda_empleados_habilitado_v1','mitienda_listas_compras_v1','mitienda_recibo_borrador_v1'];
const DBS=[['mitienda_gastos_caja_v1',['gastos'],true],['mitienda_bitacora_v1',['movimientos'],false],['mitienda_recibo_mercancia_v1',['recibos','equivalencias','auditoria','proveedores'],false]];
const $=id=>document.getElementById(id), obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x), own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
const json=JSON.stringify, parse=JSON.parse, fmt='MiTienda', schema=1;
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const today=()=>dateKey(new Date());
const stamp=()=>today()+'_'+new Date().toTimeString().slice(0,8).replaceAll(':','-');
const monthLabel=k=>k==='sin-fecha'?'Sin fecha reconocida':new Date(k+'-01T12:00:00').toLocaleDateString('es-MX',{month:'long',year:'numeric'});
let cfg, dialog, busy=false, period='', page=1, previousFilter='';
const sales=()=>parse(D().get(H));
function day(v){const d=cfg.parseDate(v);return d&&!isNaN(d.getTime())?dateKey(d):'';}
function ticketDays(v){return [...new Set([day(v),...(v.posventa?.movimientos||[]).map(day)].filter(Boolean))];}
function months(rows){const counts=new Map();for(const v of rows){const ms=new Set(ticketDays(v).map(d=>d.slice(0,7)));if(!ms.size)ms.add('sin-fecha');for(const k of ms)counts.set(k,(counts.get(k)||0)+1);}return [...counts].sort((a,b)=>a[0]==='sin-fecha'?1:b[0]==='sin-fecha'?-1:b[0].localeCompare(a[0]));}
function select(rows,mode,from,to){
 if(mode==='all')return rows.slice();
 if(mode==='month'){if(!/^\d{4}-\d{2}$/.test(from))throw Error('Selecciona un mes.');return rows.filter(v=>ticketDays(v).some(d=>d.startsWith(from+'-')));}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to)throw Error('Selecciona fechas válidas y en orden.');
 return rows.filter(v=>ticketDays(v).some(d=>d>=from&&d<=to));
}
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(obj(x))return '{'+Object.keys(x).sort().map(k=>json(k)+':'+canonical(x[k])).join(',')+'}';return json(x);}
function records(a,label,key){
 if(!Array.isArray(a))throw Error(label+': se esperaba una lista.');
 const seen=new Set();for(const x of a){if(!obj(x))throw Error(label+': registro inválido.');const k=x[key];if((typeof k!=='number'&&typeof k!=='string')||String(k).trim()===''||seen.has(String(k)))throw Error(label+': identificador vacío o duplicado.');seen.add(String(k));}
 return a;
}
function validateProducts(a){records(a,'Catálogo','codigo');for(const p of a)if(typeof p.nombre!=='string'||!p.nombre.trim()||!Number.isFinite(Number(p.precio))||Number(p.precio)<0)throw Error('Producto inválido: '+p.codigo);return a;}
function validateSales(a){records(a,'Ventas','id');for(const v of a){
 if(!Number.isSafeInteger(Number(v.id))||Number(v.id)<=0||!Number.isFinite(Number(v.total))||!Array.isArray(v.items)||v.items.some(x=>!obj(x))||typeof v.fecha!=='string'&&typeof v.fechaISO!=='string')throw Error('Venta inválida: '+v.id);
 if(v.posventa!=null&&(!obj(v.posventa)||v.posventa.movimientos!=null&&!Array.isArray(v.posventa.movimientos)))throw Error('Ajustes inválidos: '+v.id);
 }return a;}
function mergeSales(current,incoming){validateSales(current);validateSales(incoming);const byId=new Map(current.map(v=>[String(v.id),v]));const add=[];let duplicates=0;for(const v of incoming){const old=byId.get(String(v.id));if(old){if(canonical(old)!==canonical(v))throw Error('El folio '+v.id+' ya existe con datos diferentes. No se importó nada. Utiliza el respaldo correcto.');duplicates++;}else add.push(v);}return {add,duplicates,all:[...current,...add].sort((a,b)=>(cfg.parseDate(b)?.getTime()||0)-(cfg.parseDate(a)?.getTime()||0))};}
function req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error||Error('Error de almacenamiento'));});}
function done(t){return new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=()=>no(t.error||Error('Transacción cancelada'));t.onerror=()=>{};});}
function openDb(name,stores,auto){return new Promise((ok,no)=>{let expired=false;const r=indexedDB.open(name,1),timer=setTimeout(()=>{expired=true;no(Error('Base auxiliar no responde: '+name));},12000);r.onupgradeneeded=()=>{for(const k of stores)if(!r.result.objectStoreNames.contains(k))r.result.createObjectStore(k,{keyPath:'id',autoIncrement:auto});};r.onerror=()=>{clearTimeout(timer);no(r.error);};r.onblocked=()=>{clearTimeout(timer);expired=true;no(Error('Cierra las otras ventanas de Mi Tienda.'));};r.onsuccess=()=>{clearTimeout(timer);if(expired){r.result.close();return;}ok(r.result);};});}
async function readAux(){const out={};for(const [name,stores,auto] of DBS){const db=await openDb(name,stores,auto);try{const t=db.transaction(stores,'readonly'),end=done(t);const rows=await Promise.all(stores.map(k=>req(t.objectStore(k).getAll())));await end;out[name]=Object.fromEntries(stores.map((k,i)=>[k,rows[i]]));}finally{db.close();}}return out;}
function localSnapshot(){return Object.fromEntries(KEYS.map(k=>[k,localStorage.getItem(k)]));}
function checkAux(aux){if(!obj(aux))throw Error('Faltan bases auxiliares.');for(const [name,stores] of DBS){if(!obj(aux[name]))throw Error('Falta '+name);for(const k of stores)records(aux[name][k],k,'id');}if(aux.mitienda_recibo_mercancia_v1.recibos.some(r=>r.estado==='pendiente'))throw Error('Hay un recibo de mercancía pendiente. Revisa el recibo con soporte antes de generar o restaurar el respaldo.');}
function checkLoc(local){if(!obj(local))throw Error('Faltan configuraciones.');for(const k of KEYS){if(!own(local,k)||local[k]!==null&&typeof local[k]!=='string')throw Error('Configuración incompleta: '+k);}
 for(const k of [EMP,'mitienda_listas_compras_v1','mitienda_recibo_borrador_v1','sistemacobro_ticket_cfg_v1','sistemacobro_cash_start_v1','sistemacobro_cash_log_v1','sistemacobro_cash_closed_v1','sistemacobro_turnos_v2','mitienda_resumen_meses_v1','mitienda_proteccion_catalogo_v1'])if(local[k]!==null){try{parse(local[k]);}catch(_){throw Error('Configuración JSON inválida: '+k);}}
 if(local[EMP]!==null)records(parse(local[EMP]),'Empleados','id');
}
function checkFull(s){if(!obj(s)||typeof s.p!=='string'||typeof s.h!=='string')throw Error('Respaldo completo inválido.');validateProducts(parse(s.p));validateSales(parse(s.h));checkAux(s.aux);checkLoc(s.local);}
function noOpen(){if(cfg?.openSales().length||window.MiTiendaCajeros?.pending()||localStorage.getItem('sistemacobro_venta_pendiente_v1')||cfg?.operating())throw Error('Finaliza o cancela las ventas pendientes y termina los cierres antes de continuar.');}
async function snapshot(){noOpen();await D().refresh();await window.MiTiendaBitacora?.read();const s={p:D().get(P),h:D().get(H),local:localSnapshot(),aux:await readAux()};checkFull(s);return s;}
function portable(s){const l={...s.local};if(l[EMP]!==null)l[EMP]=json(parse(l[EMP]).map(({privado,...r})=>r));return {...s,local:l};}
function preservePrivate(target,before){const copy={...target,local:{...target.local}};if(copy.local[EMP]!==null){const prev=new Map(parse(before.local[EMP]||'[]').map(e=>[e.id,e]));copy.local[EMP]=json(parse(copy.local[EMP]).map(({privado,...e})=>{const old=prev.get(e.id);return old?.privado?{...e,privado:old.privado}:e;}));}return copy;}
async function applyAux(s){checkFull(s);for(const [name,stores,auto] of DBS){const db=await openDb(name,stores,auto);try{const t=db.transaction(stores,'readwrite'),c=done(t);try{for(const k of stores){const st=t.objectStore(k);st.clear();for(const r of s.aux[name][k])st.put(r);}await c;}catch(e){try{t.abort();}catch(_){}await c.catch(()=>{});throw e;}}finally{db.close();}}
 // La copia previa sigue en el diario de IndexedDB, incluso si falla la cuota local.
 for(const k of KEYS)localStorage.removeItem(k);for(const k of KEYS)if(s.local[k]!==null)localStorage.setItem(k,s.local[k]);
 if(canonical(localSnapshot())!==canonical(s.local)||canonical(await readAux())!==canonical(s.aux))throw Error('No se pudo verificar la información restaurada.');
}
async function rollbackPending(j){await applyAux(j.before);await D().finishRestore(j,false);}
async function restoreFull(before,target){noOpen();const j=await D().stageRestore(before,target);try{await applyAux(target);await D().finishRestore(j,true);}catch(e){try{await rollbackPending(j);}catch(rollbackError){dialog?.close();D().fatal(Error('Restauración interrumpida. Recarga para recuperar la copia anterior. '+rollbackError.message));throw rollbackError;}throw Error('No se restauró el archivo. Se revirtió la operación: '+e.message);}}
function wrap(kind,payload){return {app:fmt,version:schema,tipo:kind,fecha:new Date().toISOString(),origen:window.MiTiendaIntegridad.source(),...payload};}
// CSV anterior: se recuperan únicamente los objetos originales incluidos en la
// columna Registro original JSON. No se reconstruyen tickets desde renglones de Excel.
function csvRows(text){
 text=String(text).replace(/^\uFEFF/,'');const rows=[];let row=[],cell='',quoted=false,ended=false;
 function field(){row.push(cell);cell='';ended=false;}function line(){field();if(row.some(x=>x!==''))rows.push(row);row=[];}
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;ended=true;}}else cell+=c;continue;}
 if(c===','){field();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue;}
 if(ended)throw Error('CSV modificado o inválido.');if(c==='"'){if(cell!=='')throw Error('CSV inválido.');quoted=true;}else cell+=c;
 }if(quoted)throw Error('CSV incompleto.');if(cell!==''||row.length)line();return rows;
}
function recoverCsv(text){
 const rows=csvRows(text),header=rows.shift()||[],col=k=>header.indexOf(k),raw=col('Registro original JSON'),id=col('Venta ID'),origin=col('Origen equipo'),movement=col('Movimiento'),total=col('Total'),code=col('Código');
 if([raw,id,origin,movement,total,code].some(i=>i<0))throw Error('Este CSV no contiene los tickets originales recuperables. Úsalo en Reportes; no se puede reconstruir el historial con seguridad.');
 const by=new Map(),origins=new Set();let omitted=0;
 for(const row of rows){if(row.length!==header.length)throw Error('CSV incompleto o alterado.');if(!row[id]&&['gasto_caja','cierre_operativo'].includes(row[movement])){omitted++;continue;}
 if(!row[id]||!row[raw]||!row[origin])throw Error('Falta el registro original de una venta. No se recuperará parcialmente el archivo.');
 let v;try{v=parse(row[raw]);}catch(_){throw Error('JSON original inválido en folio '+row[id]);}
 if(!obj(v)||String(v.id)!==row[id]||!Array.isArray(v.items)||!Number.isFinite(Number(v.total))||Number(row[total])!==Number(v.total))throw Error('Datos no coincidentes en folio '+row[id]);
 const k=String(v.id),old=by.get(k);if(old&&canonical(old.v)!==canonical(v))throw Error('Folio '+k+' con registros distintos.');if(old)old.codes.push(row[code]);else by.set(k,{v,codes:[row[code]]});origins.add(row[origin]);}
 if(origins.size!==1||!by.size)throw Error('El CSV debe contener ventas de una sola tienda.');
 const out=[];
 for(const {v,codes} of by.values()){
  if(canonical(codes.sort())!==canonical((v.items.length?v.items.map(it=>String(it.codigo||'')):['']).sort()))throw Error('Faltan renglones del folio '+v.id+'.');
  if(v.movimiento){const parent=by.get(String(v.movimiento.origen))?.v;if(!parent)throw Error('Falta el ticket de origen de un ajuste. Utiliza su respaldo JSON o CSV completo.');
   const m=(parent.posventa?.movimientos||[]).find(x=>String(x.id||String(parent.id)+':'+x.fechaISO)===String(v.id));
   if(m){if(canonical({...m,origen:parent.id})!==canonical(v.movimiento))throw Error('Ajuste no coincide con su ticket original.');continue;}
  }
  out.push(v);
 }
 validateSales(out);return {app:fmt,version:schema,tipo:'ventas',fecha:new Date().toISOString(),origen:[...origins][0],ventas:out,desdeCSV:true,complementosOmitidos:omitted};
}
async function readFile(file,kind){if(!file)throw Error('Selecciona un respaldo.');if(file.size>250*1024*1024)throw Error('Archivo demasiado grande para esta versión. Solicita soporte.');const content=await file.text();if(kind==='ventas'&&/\.csv$/i.test(file.name))return recoverCsv(content);try{return parse(content);}catch(_){throw Error('El archivo no contiene JSON válido.');}}
function validateEnvelope(x,kind){if(!obj(x)||x.app!==fmt||x.version!==schema||x.tipo!==kind||typeof x.fecha!=='string'||typeof x.origen!=='string')throw Error('Selecciona un respaldo de '+(kind==='completo'?'Mi Tienda completo':'ventas')+' compatible.');}
function download(name,content,mime){const url=URL.createObjectURL(new Blob([content],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;a.dataset.mitiendaRespaldoDescarga='1';document.body.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}}
async function save(name,content,mime='application/json'){
 if(typeof window.showSaveFilePicker==='function'&&navigator.userActivation?.isActive){try{const ext=name.endsWith('.csv')?'.csv':'.json',h=await window.showSaveFilePicker({suggestedName:name,types:[{description:ext==='.json'?'Respaldo JSON':'Archivo '+ext,accept:{[mime.split(';')[0]]:[ext]}}]});const w=await h.createWritable();await w.write(new Blob([content],{type:mime}));await w.close();if(await (await h.getFile()).text()!==content.replace(/^\uFEFF/,''))throw Error('No se verificó el archivo guardado.');return 'verificado';}catch(e){if(e.name==='AbortError')return null;if(e.name!=='SecurityError'&&e.name!=='NotAllowedError')throw e;}}
 download(name,content,mime);return 'descarga solicitada';
}
function status(msg){dialog.querySelector('[data-status]').textContent=msg;}
function button(text,fn,primary=false){const b=document.createElement('button');b.type='button';b.textContent=text;b.className='btn '+(primary?'rp-primary':'btn-outline');b.onclick=fn;return b;}
function label(text,el){const l=document.createElement('label');l.textContent=text;l.append(el);return l;}
function node(tag,text){const el=document.createElement(tag);if(text!=null)el.textContent=text;return el;}
function close(){if(!busy)dialog.close();}
function show(title,compact=false){dialog.replaceChildren();dialog.classList.toggle('rp-compact',compact);const top=node('div');top.className='rp-top';top.append(node('strong',title));if(!compact)top.append(button('Cerrar',close));const body=node('div');body.className='rp-body';const st=node('p');st.dataset.status='';st.setAttribute('role','status');dialog.append(top,body,st);if(!dialog.open)dialog.showModal();return body;}
async function run(fn){if(busy||!auth()||!dialog)return;busy=true;D().lockUI();dialog.setAttribute('aria-busy','true');try{await fn();}catch(e){status(e.message||String(e));}finally{busy=false;D().unlockUI();dialog.removeAttribute('aria-busy');refreshAccess();}}
// Los servicios administrativos NO se habilitan en index, aunque exista una
// licencia guardada o el empleado conozca la clave. El index conserva el
// motor compartido de consulta paginada y recuperación de una restauración
// previamente interrumpida, sin interfaz ni operaciones nuevas de respaldo.
const adminPage=()=>/\/(?:fullv|fullv_demo)\.html$/.test(location.pathname);
function adminAvailable(){
 if(!cfg?.admin||!adminPage()||!cfg.canAdmin?.())return false;
 if(location.pathname.endsWith('/fullv.html'))
  return !document.documentElement.classList.contains('licencia-pendiente')&&!document.documentElement.classList.contains('licencia-rechazada');
 // Respetar el mismo periodo de 30 días ya establecido por la DEMO; no reiniciarlo.
 const start=Number(localStorage.getItem('mitienda_fullv_trial_start_v1'));
 return Number.isFinite(start)&&start>0&&Date.now()<start+30*86400000&&!$('demoTrialExpiredOverlay');
}
let adminVisible=false;
function refreshAccess(){
 if(!cfg?.admin||!adminPage())return false;
 const allowed=adminAvailable(),row=$('rp-actions');
 if(row)row.hidden=!allowed;
 if(!allowed){
  $('rp-reminder')?.remove();
  if(!busy&&dialog?.open)dialog.close();
  if(period&&!busy){cfg.resetDate();cfg.render();}
 }else if(!adminVisible)setTimeout(reminder,1800);
 adminVisible=allowed;
 return allowed;
}
function auth(){if(adminAvailable())return true;alert('Acceso reservado al administrador con versión completa o DEMO vigente.');refreshAccess();return false;}
function noteFull(result){if(result){try{localStorage.setItem(LAST,json({fecha:new Date().toISOString(),estado:result}));localStorage.setItem(REM,today().slice(0,7));}catch(_){}$('rp-reminder')?.remove();}}
function saleDialog(){if(!auth())return;const b=show('Respaldo de ventas'),mode=node('select'),month=node('select'),start=node('input'),end=node('input');for(const [k,t] of [['all','Todo el historial'],['month','Por mes'],['day','Por día'],['range','Rango de fechas']])mode.add(new Option(t,k));for(const [m,n] of months(sales()).filter(x=>x[0]!=='sin-fecha'))month.add(new Option(monthLabel(m)+' ('+n+')',m));start.type=end.type='date';start.value=end.value=today();start.max=end.max=today();const ml=label('Mes',month),sl=label('Desde / día',start),el=label('Hasta',end),count=node('p');function selected(){return select(sales(),mode.value,mode.value==='month'?month.value:start.value,mode.value==='day'?start.value:end.value);}
 function update(){ml.hidden=mode.value!=='month';sl.hidden=!['day','range'].includes(mode.value);el.hidden=mode.value!=='range';try{count.textContent=selected().length+' registros guardados en el periodo.';}catch(e){count.textContent=e.message;}}for(const x of [mode,month,start,end])x.onchange=update;
 b.append(label('Periodo',mode),ml,sl,el,count,node('p','JSON recupera tickets completos, incluidos los ajustes relacionados con el periodo. CSV muestra los movimientos del periodo para Reportes o Excel. Ninguna opción elimina registros.'),button('Guardar JSON recuperable',()=>run(async()=>{const rows=selected();if(!rows.length)throw Error('No hay registros en el periodo.');validateSales(rows);const data=wrap('ventas',{periodo:{modo:mode.value,mes:month.value,desde:start.value,hasta:mode.value==='day'?start.value:end.value},ventas:rows});const result=await save('MiTienda_Ventas_'+stamp()+'.json',json(data));status(result?'Respaldo '+result+'. '+rows.length+' registros.':'Respaldo cancelado.');}),true),button('Exportar CSV para Reportes',()=>run(async()=>{const all=sales(),separate=new Set(all.filter(v=>v.movimiento).map(v=>String(v.id))),expanded=window.MiTiendaIntegridad.expandirVentas(all).filter(v=>!v.movimiento||!separate.has(String(v.id))||all.includes(v));const m=mode.value,from=m==='month'?month.value:start.value,to=m==='day'?start.value:end.value;select([],m,from,to);const rows=expanded.filter(v=>m==='all'||(m==='month'?day(v).startsWith(from+'-'):day(v)>=from&&day(v)<=to));if(!rows.length)throw Error('No hay registros en el periodo.');const result=await save('Ventas_'+stamp()+'.csv',cfg.csv(rows,true),'text/csv;charset=utf-8');status(result?'Archivo CSV: '+result+'.':'Exportación cancelada.');})));update();
}
// Una sola acción: guardar el respaldo completo. El usuario no elige módulos.
function backupFeedback(message){
 const old=$('rp-backup-feedback');old?.remove();const el=node('div',message);el.id='rp-backup-feedback';el.setAttribute('role','status');document.body.append(el);setTimeout(()=>el.remove(),5500);
}
async function saveFull(){noOpen();status('Generando respaldo completo…');window.MiTiendaIntegridad.source();const s=await snapshot();const result=await save('MiTienda_Completo_'+stamp()+'.json',json(wrap('completo',{datos:portable(s)})));noteFull(result);
 if(result){dialog.close();backupFeedback(result==='verificado'?'Respaldo completo guardado y verificado.':'Descarga solicitada. Verifica el archivo en Descargas.');}
 else status('Respaldo cancelado.');
}
function fullDialog(){if(!auth())return;const b=show('Respaldo completo de Mi Tienda',true),actions=node('div');actions.className='rp-confirm';
 b.append(node('p','Guarda el catálogo, inventario, ventas y demás datos operativos en un solo archivo JSON. Conserva el archivo en un lugar seguro.'),node('p','No incluye licencias, clave del propietario ni expedientes privados cifrados.'));
 actions.append(button('Cancelar',close),button('Aceptar',()=>run(saveFull),true));b.append(actions);
}
function restoreDialog(){if(!auth())return;const b=show('Restaurar respaldo');const f=node('input');f.type='file';f.accept='.json,.csv,application/json,text/csv';const detail=node('p','Selecciona el respaldo de ventas o el respaldo completo de Mi Tienda.');let kind=null,target=null, before=null, safety=null, checked=false;const go=button('Restaurar',()=>run(async()=>{
 if(!target||!checked||!['ventas','completo'].includes(kind))throw Error('Verifica primero la copia de seguridad actual.');noOpen();if(!auth())return;await D().refresh();
 if(kind==='ventas'){const raw=D().get(H),merged=mergeSales(parse(raw),target.ventas);if(!merged.add.length){status('Todos los registros ya existen. No se realizaron cambios.');return;}
 const source=localStorage.getItem(SOURCE);if(source&&source!==target.origen&&parse(raw).length&&!confirm('El origen del respaldo es diferente al de este perfil. Esto puede ocurrir al cambiar de equipo o borrar los datos. Confirma únicamente si ambos pertenecen a la MISMA tienda. ¿Continuar?'))return;
 if(merged.add.some(v=>ticketDays(v).includes(today()))){const turn=parse(localStorage.getItem('sistemacobro_turnos_v2')||'{}');const closed=parse(localStorage.getItem('sistemacobro_cash_closed_v1')||'[]');if(turn.records?.some(r=>r.fecha===today())||closed.some(r=>r.fecha===today()))throw Error('Hay cierres registrados hoy. Para no alterar la caja conciliada, restaura un respaldo completo o importa las ventas después de este día.');if(!confirm('El archivo contiene ventas de hoy. Se actualizarán los totales de caja de hoy, sin descontar inventario. Comprueba el efectivo y los cobros después de restaurar. ¿Continuar?'))return;}
 if(!confirm('Se agregarán '+merged.add.length+' ventas sin volver a descontar inventario. Los registros existentes se conservan. ¿Continuar?'))return;
 await D().commit({[H]:json(merged.all)},{expectedH:raw});if(!source||!parse(raw).length){try{localStorage.setItem(SOURCE,target.origen);}catch(_){}}
 }else{
 const actual=await snapshot();if(canonical(actual)!==canonical(before))throw Error('Los datos cambiaron desde la copia previa. Vuelve a guardar y verificar la copia de seguridad.');
 if(!confirm('Se reemplazarán los datos operativos actuales por los de este respaldo COMPLETO. No se combinarán periodos. Los inventarios serán los del momento del archivo. Los expedientes privados no incluidos deberán configurarse de nuevo. ¿Continuar?'))return;
 await restoreFull(before,preservePrivate(target.datos,before));try{sessionStorage.removeItem('mitienda_cajero_sesion_v1');}catch(_){}
 }
 alert('Restauración terminada. Mi Tienda se recargará para mostrar los datos guardados.');location.reload();
 }),true);go.disabled=true;
 const safetyBtn=button('1. Guardar copia de seguridad actual',()=>run(async()=>{noOpen();window.MiTiendaIntegridad.source();before=await snapshot();safety=json(wrap('completo',{datos:portable(before)}));checked=false;go.disabled=true;const result=await save('MiTienda_ANTES_DE_RESTAURAR_'+stamp()+'.json',safety);if(result){verifyLabel.hidden=false;status('Selecciona la copia que acabas de guardar para verificarla.');}else status('Copia cancelada.');}));safetyBtn.disabled=true;
 const verification=node('input');verification.type='file';verification.accept='.json';const verifyLabel=label('2. Selecciona la copia anterior para verificar',verification);verifyLabel.hidden=true;
 verification.onchange=()=>run(async()=>{checked=false;go.disabled=true;if(!safety||!verification.files[0]||await verification.files[0].text()!==safety)throw Error('El archivo no coincide con la copia de seguridad actual.');checked=true;go.disabled=false;status('Copia anterior verificada. Ya puedes restaurar.');});
 f.onchange=()=>run(async()=>{kind=null;target=null;before=null;safety=null;checked=false;go.disabled=true;go.textContent='Restaurar';safetyBtn.disabled=true;verifyLabel.hidden=true;verification.value='';detail.textContent='Archivo seleccionado. Aún no se ha restaurado información.';
 const x=await readFile(f.files[0],'ventas');
 if(x?.tipo==='completo'){validateEnvelope(x,'completo');checkFull(x.datos);kind='completo';target=x;go.textContent='Restaurar Mi Tienda';detail.textContent='RESPALDO COMPLETO · '+parse(x.datos.p).length+' productos · '+parse(x.datos.h).length+' registros de ventas · '+new Date(x.fecha).toLocaleString('es-MX')+'. Reemplazará los datos operativos, incluido el catálogo e inventario. No modifica la licencia ni la clave del propietario.';}
 else{validateEnvelope(x,'ventas');validateSales(x.ventas);const m=mergeSales(sales(),x.ventas);kind='ventas';target=x;go.textContent='Restaurar ventas';detail.textContent='RESPALDO DE VENTAS · '+m.add.length+' nuevos registros; '+m.duplicates+' idénticos se omitirán. No modifica existencias.'+(x.desdeCSV?' CSV con registros originales verificados. '+x.complementosOmitidos+' renglones de gastos/cierres no se importan con ventas.':'');}
 safetyBtn.disabled=false;status('Archivo revisado. Guarda una copia de seguridad antes de restaurar.');});
 b.append(node('p','Utiliza archivos de esta tienda. Puedes recuperar ventas o restaurar un respaldo completo; el archivo determinará el tipo de restauración. Para importar solo el catálogo, utiliza Productos.'),label('Archivo de respaldo (JSON o CSV de ventas compatible)',f),detail,safetyBtn,verifyLabel,go);
}
function periodDialog(){if(!auth())return;const b=show('Periodos disponibles');const groups=months(sales());if(!groups.length)b.append(node('p','Aún no hay ventas registradas.'));else{for(const [m,n] of groups)b.append(button(monthLabel(m)+' · '+n+' registros',()=>{if(!auth())return;dialog.close();cfg.resetDate();period=m;page=1;$('buscarTicketCentral').value='';cfg.render();}));}b.append(button('Registros de hoy',()=>{if(!auth())return;dialog.close();cfg.resetDate();cfg.render();},true));}
function resetPeriod(){period='';page=1;previousFilter='';$('panel-historial')?.classList.remove('consulta-periodo');if($('rp-pages'))$('rp-pages').hidden=true;}
function filter(rows,q,match){if(q)return rows.filter(v=>match(v,q));if(period==='sin-fecha')return rows.filter(v=>!ticketDays(v).length);if(period)return rows.filter(v=>ticketDays(v).some(d=>d.startsWith(period+'-')));return rows.filter(v=>ticketDays(v).includes(today()));}
function paginate(rows,q){const key=period+'|'+q+'|'+today();if(key!==previousFilter){page=1;previousFilter=key;}const panel=$('panel-historial');panel.classList.toggle('consulta-periodo',!!period);if(period)$('historialConsultaHoy').hidden=false;
 const bar=$('rp-pages'),label=$('rp-page-label'),prev=$('rp-prev'),next=$('rp-next'),max=Math.max(1,Math.ceil(rows.length/60));page=Math.min(page,max);bar.hidden=false;label.textContent=(q?'Búsqueda global':period?monthLabel(period):'Registros de hoy')+' · '+rows.length+' registros'+(max>1?' · Página '+page+' de '+max:'');prev.hidden=next.hidden=max<=1;prev.disabled=page<=1;next.disabled=page>=max;return rows.slice((page-1)*60,page*60);}
function reminder(){if(!adminAvailable()||busy||cfg.operating()||cfg.openSales().length||document.querySelector('dialog[open]')||window.MiTiendaCajeros?.enabled()&&!window.MiTiendaCajeros.allowed())return;const m=today().slice(0,7);if(localStorage.getItem(REM)===m||$('rp-reminder'))return;
 const el=node('div');el.id='rp-reminder';el.append(node('span','Se recomienda realizar un respaldo completo de tus datos. ¿Quieres hacerlo ahora?'),button('Aceptar',()=>{if(!auth())return;fullDialog();run(saveFull);}),button('Ahora no',()=>{try{localStorage.setItem(REM,m);}catch(_){}el.remove();}));
 document.querySelector('header')?.after(el);
}
function init(options){cfg=options;const style=node('style');style.textContent=`
#rp-dialog{width:min(510px,94vw);max-height:90vh;overflow:auto;box-sizing:border-box;padding:18px;border-radius:12px;border:1px solid var(--clas-line,#c5d0b0);background:var(--clas-bg,#fffefa)!important;color:var(--clas-ink,#172033)!important}
body.dark #rp-dialog,body.neon #rp-dialog{color-scheme:dark}#rp-dialog::backdrop{background:#000a}#rp-dialog .rp-top,#rp-pages,#rp-reminder{display:flex;align-items:center;gap:7px;flex-wrap:wrap}#rp-dialog .rp-top{justify-content:space-between}
#rp-dialog .rp-body{display:grid;gap:10px;margin-top:12px}
#rp-dialog.rp-compact{width:min(435px,94vw);padding:16px}#rp-dialog.rp-compact .rp-body{gap:8px;margin-top:8px}#rp-dialog .rp-confirm{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:4px}#rp-dialog .rp-confirm .btn{min-width:92px}#rp-dialog [data-status]:empty{display:none}#rp-backup-feedback{position:fixed;bottom:16px;right:16px;z-index:2147483000;max-width:calc(100vw - 32px);box-sizing:border-box;padding:10px 14px;border:1px solid var(--clas-line,#c5d0b0);border-radius:9px;background:var(--clas-bg,#fffefa);color:var(--clas-ink,#172033);font-size:13px;box-shadow:0 3px 14px #0004;pointer-events:none}#rp-dialog .rp-body p,#rp-dialog [data-status]{margin:4px 0;line-height:1.45;font-size:13px}
#rp-dialog label{display:grid;gap:5px;font-weight:600}#rp-dialog input,#rp-dialog select{width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--clas-line,#c5d0b0)!important;border-radius:7px;background:var(--clas-field,#fff)!important;color:var(--clas-ink,#172033)!important;font:inherit}
#rp-dialog button,#rp-pages button,#rp-reminder button{min-height:34px;color:var(--clas-ink,#172033)!important;background:var(--clas-field,#fff)!important;border:1px solid var(--clas-line,#c5d0b0)!important;border-radius:8px;box-shadow:none!important;text-shadow:none!important}
#rp-dialog button.rp-primary{background:#195cce!important;color:#fff!important;border-color:#195cce!important}#rp-dialog button:disabled,#rp-pages button:disabled{opacity:.55}
#rp-dialog [hidden],#rp-pages[hidden],#rp-pages [hidden]{display:none!important}
#rp-pages{justify-content:space-between;font-size:12px;margin:7px 0}
#rp-reminder{padding:10px 14px;background:var(--clas-bg,#fffefa);color:var(--clas-ink,#172033);border-bottom:1px solid var(--clas-line,#c5d0b0);justify-content:center;font-size:13px}
#panel-historial.consulta-periodo > .histHeaderRow,#panel-historial.consulta-periodo > .historial-header,#panel-historial.consulta-historica #rp-pages{display:none!important}
`;document.head.append(style);
 $('rp-prev').onclick=()=>{page=Math.max(1,page-1);cfg.render();};$('rp-next').onclick=()=>{page++;cfg.render();};
 // Sin diálogo, eventos de respaldo ni recordatorio en la versión gratuita.
 if(!cfg.admin||!adminPage())return;
 dialog=node('dialog');dialog.id='rp-dialog';dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});document.body.append(dialog);
 $('rp-periodos').onclick=periodDialog;$('rp-ventas').onclick=saleDialog;$('rp-completo').onclick=()=>fullDialog();$('rp-restaurar').onclick=restoreDialog;
 refreshAccess();
 // Actualizar cuando se acepta/rechaza la licencia existente o cambia la sesión.
 const observer=new MutationObserver(refreshAccess);observer.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
 window.addEventListener('mitienda-cajero-cambio',refreshAccess);
 setInterval(()=>{if(refreshAccess())reminder();},60000);
}
window.MiTiendaRespaldos={init,refreshAccess,resetPeriod,filter,paginate,rollbackPending,months,select,mergeSales,checkFull,portable};
})();
