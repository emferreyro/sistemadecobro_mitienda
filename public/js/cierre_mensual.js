/* Cierre mensual: un CSV por mes calendario completo. */
(function(){'use strict';
const cell=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
function preparar(historial,gastos,actual){
 const period=MiTiendaIntegridad.period;
 const invalid=historial.filter(v=>!period(v));
 if(invalid.length)throw Error('Hay '+invalid.length+' registros sin fecha válida. No se puede garantizar un respaldo completo.');
 const meses=[...new Set([...historial.map(period),...gastos.filter(g=>!g.archivadoMes).map(g=>String(g.dia).slice(0,7))].filter(m=>m&&m<actual))].sort();
 if(!meses.length)return null;
 const mes=meses[0],ventas=historial.filter(v=>period(v)===mes),restantes=historial.filter(v=>period(v)!==mes);
 // La versión actual solo permite posventa el mismo día. Si existen datos heredados
 // con ajustes de otro mes, detenerse antes de perder o atribuir mal sus movimientos.
 for(const v of historial)for(const m of v.posventa?.movimientos||[]){const p=period(m);if((period(v)===mes||p===mes)&&p!==period(v))throw Error('La venta '+v.id+' contiene un ajuste de otro periodo o sin fecha válida. Se requiere revisar ese registro antes de cerrar.');}
 const todosGastos=gastos.filter(g=>String(g.dia).startsWith(mes+'-'));
 const pendientes=todosGastos.filter(g=>!g.archivadoMes);
 const cierres=(JSON.parse(localStorage.getItem('sistemacobro_turnos_v2')||'{}').records||[]).filter(c=>String(c.fecha).startsWith(mes+'-'));
 return {mes,ventas,restantes,todosGastos,pendientes,cierres};
}
function csv(plan,crear){
 const original=crear(plan.ventas);const cut=original.indexOf('\r\n');
 const header=cut<0?original:original.slice(0,cut), body=cut<0?'':original.slice(cut+2);
 // Mantener exactamente las columnas originales para compatibilidad con reportes.
 // Los datos complementarios llevan Venta ID vacío y tipo explícito en Movimiento.
 const extra=(tipo,id,fecha,concepto,raw)=>{const row=Array(26).fill('');row[1]=fecha;row[4]=concepto;if(tipo==='gasto_caja'){row[2]=-(Number(raw.centavos)||0)/100;row[8]='Efectivo';row[11]=raw.categoria||'';}row[19]=tipo;row[20]=id;row[22]=JSON.stringify(raw);row[23]=MiTiendaIntegridad.source();row[25]=JSON.stringify(raw);return row.map(cell).join(',');};
 const additional=[...plan.todosGastos.map(g=>{const {archivadoMes,archivadoEn,...registro}=g;return extra('gasto_caja','G-'+g.id,g.dia,g.concepto,registro);}),...plan.cierres.map(c=>extra('cierre_operativo',c.id,c.fecha,c.tipo,c))];
 return [header,...(body?[body]:[]),...additional].join('\r\n');
}
function verificar(nombre,contenido){return new Promise(resolve=>{
 const overlay=document.createElement('div');overlay.style.cssText='position:fixed;inset:0;z-index:10020;background:#000b;display:grid;place-items:center;padding:16px';
 const panel=document.createElement('div');panel.style.cssText='background:white;color:#1f2937;border-radius:12px;padding:20px;width:min(100%,480px);box-sizing:border-box';
 const h=document.createElement('h3');h.textContent='Respaldo mensual: '+nombre;
 const p=document.createElement('p');p.textContent='1. Guarda el archivo mensual. 2. Selecciona ese mismo archivo para verificarlo. Solo entonces se retirará el mes del historial.';
 const save=document.createElement('button');save.className='btn btn-primary';save.textContent='Guardar archivo mensual';save.style.cssText='display:block;width:100%;margin:12px 0;color:#fff;background:#167447;min-height:42px';
 const input=document.createElement('input');input.type='file';input.accept='.csv,text/csv';input.style.cssText='display:block;width:100%;margin:12px 0';input.setAttribute('aria-label','Seleccionar respaldo mensual guardado');
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Si ya descargaste el respaldo en un intento anterior, puedes seleccionarlo directamente.';
 const cancel=document.createElement('button');cancel.className='btn btn-outline';cancel.textContent='Cancelar (conservar registros)';cancel.style.cssText='width:100%;color:#1f2937;min-height:42px';
 let done=false;const finish=v=>{if(done)return;done=true;overlay.remove();resolve(v);};
 save.onclick=async()=>{save.disabled=true;try{if(typeof window.showSaveFilePicker==='function'){let handle;try{handle=await window.showSaveFilePicker({suggestedName:nombre,types:[{description:'CSV mensual',accept:{'text/csv':['.csv']}}]});}catch(e){if(e.name==='AbortError')return; if(e.name!=='SecurityError'&&e.name!=='NotAllowedError')throw e;}if(handle){const w=await handle.createWritable();await w.write(new Blob([contenido],{type:'text/csv;charset=utf-8'}));await w.close();if(normalize(await (await handle.getFile()).text())!==normalize(contenido))throw Error('El contenido guardado no coincide.');finish(true);return;}}
 const url=URL.createObjectURL(new Blob([contenido],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=nombre;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent='Descarga solicitada. Selecciona el CSV guardado para completar la verificación.';
 }catch(e){status.textContent='No se guardó el archivo: '+e.message;}finally{save.disabled=false;}};
 input.onchange=async()=>{const f=input.files?.[0];if(!f)return;try{if(normalize(await f.text())===normalize(contenido)){finish(true);return;}status.textContent='El archivo no coincide con el mes completo. No se retiró ningún registro.';}catch(e){status.textContent='No se pudo leer el archivo: '+e.message;}input.value='';};
 cancel.onclick=()=>finish(false);panel.append(h,p,save,input,status,cancel);overlay.append(panel);document.body.append(overlay);
});}
const normalize=s=>String(s).replace(/^\uFEFF/,'');
window.MiTiendaCierreMensual={preparar,csv,verificar};
})();
