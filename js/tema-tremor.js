// ============================================================================
// js/tema-tremor.js — Modo claro / oscuro de las páginas React + Tremor.
// ----------------------------------------------------------------------------
// Script CLÁSICO y síncrono en <head> (antes de pintar, sin parpadeo).
// · Sin elección guardada se sigue al sistema (prefers-color-scheme) y se
//   reacciona si el sistema cambia.
// · El botón guarda la elección en localStorage.moncon_tremor_tema ('light'|'dark').
// · Migración: los skins antiguos (moncon_skin_v2, moncon_skin) y el «tema del
//   día» (moncon_tema_modo) no tienen equivalente en Tremor y se IGNORAN; un
//   valor inválido en la clave nueva se borra. Nunca lanza errores (almacenamiento
//   bloqueado, matchMedia ausente). Las claves antiguas no se borran todavía:
//   las páginas sin migrar aún las usan (se borran en la etapa final, ver plan).
// · Aplica <html class="dark"> (variante dark: de Tremor) y data-theme, que leen
//   los módulos existentes (gráficos, ui.js).
// ============================================================================
(function (raiz) {
  'use strict';
  var CLAVE = 'moncon_tremor_tema';
  var CLAVES_ANTIGUAS = ['moncon_skin_v2', 'moncon_skin', 'moncon_tema_modo'];

  function leerPreferencia(almacen) {
    try {
      var v = almacen && almacen.getItem(CLAVE);
      if (v === 'light' || v === 'dark') return v;
      if (v !== null && v !== undefined) almacen.removeItem(CLAVE);
    } catch (e) { /* almacenamiento bloqueado: se sigue al sistema */ }
    return null;
  }

  function guardarPreferencia(almacen, tema) {
    try { if (tema === 'light' || tema === 'dark') almacen.setItem(CLAVE, tema); } catch (e) { /* sin almacenamiento */ }
  }

  function temaEfectivo(preferencia, sistemaOscuro) {
    if (preferencia === 'light' || preferencia === 'dark') return preferencia;
    return sistemaOscuro ? 'dark' : 'light';
  }

  var api = { CLAVE: CLAVE, CLAVES_ANTIGUAS: CLAVES_ANTIGUAS, leerPreferencia: leerPreferencia, guardarPreferencia: guardarPreferencia, temaEfectivo: temaEfectivo };
  raiz.MonconTemaTremor = api;
  if (typeof document === 'undefined') return;

  var html = document.documentElement;
  var almacen = null;
  try { almacen = raiz.localStorage; } catch (e) { almacen = null; }
  var mq = null;
  try { mq = raiz.matchMedia ? raiz.matchMedia('(prefers-color-scheme: dark)') : null; } catch (e) { mq = null; }

  function aplicar(tema) {
    html.classList.toggle('dark', tema === 'dark');
    if (html.getAttribute('data-theme') !== tema) html.setAttribute('data-theme', tema);
    html.style.colorScheme = tema;
    try {
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', tema === 'dark' ? '#030712' : '#ffffff');
    } catch (e) { /* sin meta */ }
    try { document.dispatchEvent(new CustomEvent('moncon-tremor-tema', { detail: { tema: tema } })); } catch (e) { /* navegador antiguo */ }
  }

  api.actual = function () { return html.classList.contains('dark') ? 'dark' : 'light'; };
  api.siguePreferenciaSistema = function () { return leerPreferencia(almacen) === null; };
  api.alternar = function () {
    var nuevo = api.actual() === 'dark' ? 'light' : 'dark';
    guardarPreferencia(almacen, nuevo);
    aplicar(nuevo);
    return nuevo;
  };

  html.setAttribute('data-ui', 'tremor');
  html.removeAttribute('data-skin');
  aplicar(temaEfectivo(leerPreferencia(almacen), Boolean(mq && mq.matches)));

  if (mq) {
    var alCambiar = function () { if (leerPreferencia(almacen) === null) aplicar(mq.matches ? 'dark' : 'light'); };
    try { mq.addEventListener('change', alCambiar); } catch (e) { try { mq.addListener(alCambiar); } catch (e2) { /* sin escucha */ } }
  }
  // Si otro módulo cambia data-theme (MonconUI.setTheme), la clase .dark lo sigue.
  try {
    new MutationObserver(function () {
      var t = html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      if (api.actual() !== t) html.classList.toggle('dark', t === 'dark');
      if (html.hasAttribute('data-skin')) html.removeAttribute('data-skin');
    }).observe(html, { attributes: true, attributeFilter: ['data-theme', 'data-skin'] });
  } catch (e) { /* sin observador */ }
})(typeof window !== 'undefined' ? window : globalThis);
