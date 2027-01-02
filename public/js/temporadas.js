/* Mi Tienda — calendario decorativo institucional. temporadas-pos-v1
   Solo utiliza la fecha local del dispositivo; no lee ni modifica datos del POS. */
(() => {
  'use strict';
  const root = document.documentElement;
  const mensual = [
    'reyes', 'amor', 'primavera', 'ninez', 'madres', 'padres',
    'verano', 'clases', 'patrias', 'otono', 'revolucion', 'navidad'
  ];

  function temporada(fecha) {
    const mes = fecha.getMonth() + 1;
    const dia = fecha.getDate();
    if (mes === 10 && dia >= 16) return 'halloween';
    if (mes === 11 && dia <= 3) return 'muertos';
    if (mes === 12 && dia >= 26) return 'anionuevo';
    return mensual[mes - 1];
  }

  // Se actualiza incluso si la caja permanece abierta al cambiar de día.
  // Al recuperar el foco se vuelve a consultar el reloj (también en PWA).
  function actualizar() {
    const nombre = temporada(new Date());
    if (root.dataset.mitiendaTemporada !== nombre) {
      root.dataset.mitiendaTemporada = nombre;
    }
  }

  actualizar();
  window.setInterval(actualizar, 60_000);
  window.addEventListener('focus', actualizar);
  window.addEventListener('pageshow', actualizar);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) actualizar();
  });
})();
