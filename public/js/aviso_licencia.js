/* aviso-licencia-pos-v1 — Indicador visual, independiente de la autorización.
   Recibe exclusivamente el resultado de la comprobación existente. */
(() => {
  'use strict';
  let estado = 'pendiente';
  let vencimiento = '';
  const meses = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
  const mesesLargos = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  function datosFecha(valor) {
    const match = typeof valor === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    if (!match) return null;
    const a = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
    const fecha = new Date(0);
    fecha.setFullYear(a, m - 1, d);
    fecha.setHours(0, 0, 0, 0);
    if (fecha.getFullYear() !== a || fecha.getMonth() !== m - 1 || fecha.getDate() !== d) return null;
    const hoy = new Date();
    // Días de calendario, incluso si cambia el horario local.
    const utc = (y, mo, day) => { const t = new Date(0); t.setUTCFullYear(y, mo, day); t.setUTCHours(0, 0, 0, 0); return t.getTime(); };
    const dias = Math.round((utc(a,m-1,d) - utc(hoy.getFullYear(),hoy.getMonth(),hoy.getDate())) / 86400000);
    return {
      corta: d + ' ' + meses[m-1] + ' ' + a,
      larga: d + ' de ' + mesesLargos[m-1] + ' de ' + a,
      dias
    };
  }
  function contenido() {
    if (estado === 'gratuita') return {tono:'neutral',icono:'i',titulo:'Versión gratuita',detalle:'Sin licencia Fullv',ayuda:'Modo gratuito sin licencia Fullv vigente comprobada.'};
    if (estado === 'rechazada') return {tono:'urgente',icono:'!',titulo:'Licencia no vigente',detalle:'Consulta a soporte',ayuda:'No hay una autorización vigente comprobada.'};
    if (estado !== 'vigente') return {tono:'neutral',icono:'·',titulo:'Licencia',detalle:'Verificando…',ayuda:'Comprobando la autorización de esta instalación.'};
    const fecha = datosFecha(vencimiento);
    if (!fecha) return {tono:'neutral',icono:'i',titulo:'Licencia vigente',detalle:'Fecha por verificar',ayuda:'La autorización se ha comprobado; el vencimiento no tiene una fecha de calendario válida.'};
    if (fecha.dias < 0) return {tono:'urgente',icono:'!',titulo:'Licencia vencida',detalle:'Venció ' + fecha.corta,ayuda:'La fecha de vencimiento fue el ' + fecha.larga + '.'};
    const detalle = 'Hasta ' + fecha.corta;
    const ayuda = 'Licencia válida hasta el ' + fecha.larga + (fecha.dias === 0 ? ' (hoy).' : '.');
    if (fecha.dias === 0) return {tono:'urgente',icono:'!',titulo:'La licencia vence hoy',detalle,ayuda};
    if (fecha.dias <= 7) return {tono:'urgente',icono:'!',titulo:'Vence en ' + fecha.dias + (fecha.dias === 1 ? ' día' : ' días'),detalle,ayuda};
    if (fecha.dias <= 30) return {tono:'proxima',icono:'!',titulo:'Renovación próxima',detalle,ayuda:ayuda + ' Quedan ' + fecha.dias + ' días.'};
    return {tono:'vigente',icono:'✓',titulo:'Licencia vigente',detalle,ayuda};
  }
  function render() {
    const badge = document.getElementById('mitiendaAvisoLicencia');
    if (!badge) return;
    const info = contenido();
    if (badge.dataset.tono !== info.tono) badge.dataset.tono = info.tono;
    const icono = badge.querySelector('.licencia-icono');
    const titulo = badge.querySelector('.licencia-titulo');
    const detalle = badge.querySelector('.licencia-detalle');
    if (icono.textContent !== info.icono) icono.textContent = info.icono;
    if (titulo.textContent !== info.titulo) titulo.textContent = info.titulo;
    if (detalle.textContent !== info.detalle) detalle.textContent = info.detalle;
    if (badge.title !== info.ayuda) badge.title = info.ayuda;
  }
  window.MiTiendaAvisoLicencia = {
    mostrar(resultado, fecha = '') {
      estado = resultado;
      vencimiento = fecha;
      render();
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render, {once:true});
  else render();
  // Una caja abierta durante varios días mantiene actualizado el indicador.
  window.setInterval(render, 60_000);
  window.addEventListener('focus', render);
  window.addEventListener('pageshow', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
