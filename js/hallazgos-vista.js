// @ts-check
// ============================================================================
// hallazgos-vista.js — Tarjeta de hallazgo (HTML) con clases Tremor
// ----------------------------------------------------------------------------
// js/hallazgos.js pinta las tarjetas con innerHTML (la estructura fija de la
// página es React + Tremor, src/paginas/hallazgos-secciones.tsx). Aquí vive el
// marcado de una tarjeta, con las mismas clases del Badge de Tremor Raw
// (src/components/tremor/Badge.tsx) y los tokens gris/semáforo de la suite.
//
// Jerarquía pensada para terreno (390 px, sin desplazamiento horizontal):
//   1. Equipo MH (grande) + área; componente / punto debajo.
//   2. Criticidad (Badge con color semántico), estado, frecuencia si está «En
//      seguimiento» (marcado a mano: «cada 7 d») y edad en días.
//   3. Análisis (diagnóstico corto) y recomendación / acción.
//   4. Pie: detección, próximo control (rojo si está vencido), aviso SAP / OM,
//      responsable, técnica.
//   5. Miniatura Cloudinary w_400 con cantidad de fotos.
//   6. Acciones secundarias en un menú (⋮), no repartidas por la tarjeta.
// El título es role="heading" y no <h3>: PanchItA ofrece analizar el MH que vea en
// h1–h3 (vista de detalle), y en la lista no debe saltar con el primer equipo.
// Puro: no toca el DOM ni la base. Prueba: tests/hallazgos-vista.test.mjs.
// ============================================================================

import { metaCriticidad, estadoVisible, ESTADO_META, edadDias, fechaCierreIso, fechaDeteccionIso, estaAbierto } from './hallazgos-orden.js?v=2026-12-31h3';
import { resumenSeguimiento, estadoControl } from './hallazgos-seguimiento.js?v=2027-01-01v1';

/** Clases del Badge de Tremor Raw (Badge.tsx) + «alto» en naranja con el mismo patrón. */
export const BADGE = Object.freeze({
  base: 'inline-flex items-center gap-x-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium ring-1 ring-inset',
  error: 'bg-red-50 text-red-900 ring-red-600/20 dark:bg-red-400/10 dark:text-red-400 dark:ring-red-400/20',
  alto: 'bg-orange-50 text-orange-900 ring-orange-600/30 dark:bg-orange-400/10 dark:text-orange-400 dark:ring-orange-400/20',
  warning: 'bg-yellow-50 text-yellow-900 ring-yellow-600/30 dark:bg-yellow-400/10 dark:text-yellow-500 dark:ring-yellow-400/20',
  neutral: 'bg-gray-50 text-gray-900 ring-gray-500/30 dark:bg-gray-400/10 dark:text-gray-400 dark:ring-gray-400/20',
  success: 'bg-emerald-50 text-emerald-900 ring-emerald-600/30 dark:bg-emerald-400/10 dark:text-emerald-400 dark:ring-emerald-400/20',
  default: 'bg-blue-50 text-blue-900 ring-blue-500/30 dark:bg-blue-400/10 dark:text-blue-400 dark:ring-blue-400/30'
});

/** Criticidad → variante de Badge, punto y borde izquierdo de la tarjeta. */
const TONO_CRIT = Object.freeze({
  critical: { badge: BADGE.error, punto: 'bg-red-600 dark:bg-red-400', borde: 'border-l-red-600 dark:border-l-red-500' },
  high: { badge: BADGE.alto, punto: 'bg-orange-500 dark:bg-orange-400', borde: 'border-l-orange-500' },
  medium: { badge: BADGE.warning, punto: 'bg-yellow-500', borde: 'border-l-yellow-500' },
  low: { badge: BADGE.neutral, punto: 'bg-gray-400', borde: 'border-l-gray-400 dark:border-l-gray-600' },
  neutral: { badge: BADGE.neutral, punto: 'bg-gray-400', borde: 'border-l-gray-300 dark:border-l-gray-700' }
});
const TONO_ESTADO = Object.freeze({ neutral: BADGE.neutral, info: BADGE.default, success: BADGE.success });

/** @param {unknown} s */
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
}

/** dd-mm-aaaa @param {string} isoTxt */
function fecha(isoTxt) {
  const m = String(isoTxt || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/** @param {any} f */
function primerCampo(f, /** @type {string[]} */ ...claves) {
  for (const k of claves) {
    const v = f && f[k];
    if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
  }
  return '';
}

/** Badge de criticidad (texto + punto de color; el color nunca va solo). @param {any} f */
export function badgeCriticidad(f) {
  const m = metaCriticidad(f);
  const t = TONO_CRIT[/** @type {keyof typeof TONO_CRIT} */ (m.tono)] || TONO_CRIT.neutral;
  return `<span class="${BADGE.base} ${t.badge}" data-criticidad="${m.clave}"><span class="size-1.5 rounded-full ${t.punto}" aria-hidden="true"></span>${esc(m.etiqueta)}</span>`;
}

/** Badge de estado. @param {any} f */
export function badgeEstado(f) {
  const e = estadoVisible(f);
  const m = ESTADO_META[e];
  return `<span class="${BADGE.base} ${TONO_ESTADO[/** @type {keyof typeof TONO_ESTADO} */ (m.tono)]}" data-estado="${e}">${esc(m.etiqueta)}</span>`;
}

/** Texto de edad: «21 d» abierto, «duró 10 d» cerrado. @param {any} f @param {string} hoy */
export function textoEdad(f, hoy) {
  const d = edadDias(f, hoy);
  if (d == null) return { corto: '', largo: '' };
  if (!estaAbierto(f)) return { corto: `duró ${d} d`, largo: `Estuvo abierto ${d} día${d === 1 ? '' : 's'}` };
  return { corto: `${d} d`, largo: `Abierto hace ${d} día${d === 1 ? '' : 's'}` };
}

/**
 * HTML de la tarjeta.
 * @param {any} f hallazgo
 * @param {{ hoy: string, fotos?: Array<{src:string}>, miniatura?: (u:string)=>string, totalEquipo?: number, prioridad?: { codigo: string, etiqueta: string } | null }} ctx
 */
export function tarjetaHallazgoHtml(f, ctx) {
  const hoy = ctx.hoy;
  const fotos = Array.isArray(ctx.fotos) ? ctx.fotos : [];
  const mini = typeof ctx.miniatura === 'function' ? ctx.miniatura : (/** @type {string} */ u) => u;
  const meta = metaCriticidad(f);
  const abierto = estaAbierto(f);
  const tono = abierto ? (TONO_CRIT[/** @type {keyof typeof TONO_CRIT} */ (meta.tono)] || TONO_CRIT.neutral) : { borde: 'border-l-emerald-600 dark:border-l-emerald-500' };
  const id = esc(f.id);
  const equipo = esc(f.equipo || '—');
  const area = esc(f.area || 'Sin área');
  const componente = esc([primerCampo(f, 'componente') || 'General', primerCampo(f, 'punto', 'puntoMedicion')].filter(Boolean).join(' · '));
  const modo = primerCampo(f, 'modoFalla');
  const diagnostico = primerCampo(f, 'descripcion', 'diagnostico', 'analisisTecnico');
  const accion = primerCampo(f, 'accion', 'recomendacion');
  const aviso = primerCampo(f, 'aviso');
  const om = primerCampo(f, 'om', 'ordenSap', 'ordenTrabajo', 'numeroOm');
  const responsable = primerCampo(f, 'responsable', 'autor');
  const tecnica = primerCampo(f, 'tecnica');
  const edad = textoEdad(f, hoy);
  const det = fecha(fechaDeteccionIso(f));
  const cierre = fecha(fechaCierreIso(f));
  const seg = resumenSeguimiento(f, hoy);
  const prox = /^\d{4}-\d{2}-\d{2}$/.test(String(f.proximoSeg || '').slice(0, 10)) ? String(f.proximoSeg).slice(0, 10) : '';
  const control = abierto ? estadoControl(prox, hoy) : '';

  const foto = fotos.length
    ? `<button type="button" data-accion="fotos" class="relative size-[4.5rem] shrink-0 overflow-hidden rounded-md bg-gray-100 ring-1 ring-gray-200 focus-visible:outline-2 focus-visible:outline-blue-500 dark:bg-gray-900 dark:ring-gray-800" aria-label="Ver ${fotos.length === 1 ? 'la foto' : `las ${fotos.length} fotos`} de ${equipo}">
        <img src="${esc(mini(fotos[0].src))}" alt="" loading="lazy" decoding="async" class="size-full object-cover" />
        <span class="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded bg-gray-900/80 px-1.5 py-0.5 text-[11px] font-medium text-white"><i class="fa-solid fa-camera" aria-hidden="true"></i>${fotos.length}</span>
      </button>`
    : `<div class="flex size-[4.5rem] shrink-0 flex-col items-center justify-center gap-1 rounded-md bg-gray-50 text-gray-500 ring-1 ring-gray-200 dark:bg-gray-900 dark:text-gray-400 dark:ring-gray-800"><i class="fa-solid fa-camera" aria-hidden="true"></i><span class="text-[11px]">Sin foto</span></div>`;

  const item = (/** @type {string} */ accion_, /** @type {string} */ icono, /** @type {string} */ texto, escribe = false) =>
    `<button type="button" role="menuitem" data-accion="${accion_}" ${escribe ? 'data-roles="administrador,analista" data-write-action="1"' : ''} class="flex min-h-11 w-full items-center gap-2.5 rounded px-3 text-left text-sm text-gray-900 hover:bg-gray-100 focus:bg-gray-100 focus:outline-hidden dark:text-gray-50 dark:hover:bg-gray-800 dark:focus:bg-gray-800"><i class="fa-solid ${icono} w-4 text-center text-gray-500 dark:text-gray-400" aria-hidden="true"></i>${texto}</button>`;
  const freq = Math.max(1, Math.min(365, Number(f.freqDias) || 7));
  const menu = [
    item('detalle', 'fa-circle-info', 'Ver detalle'),
    fotos.length ? item('fotos', 'fa-images', `Ver fotos (${fotos.length})`) : '',
    item('historial', 'fa-clock-rotate-left', 'Historial del equipo'),
    `<a role="menuitem" href="./centro-operaciones.html?mh=${encodeURIComponent(String(f.equipo || ''))}" class="flex min-h-11 w-full items-center gap-2.5 rounded px-3 text-sm text-gray-900 hover:bg-gray-100 focus:bg-gray-100 focus:outline-hidden dark:text-gray-50 dark:hover:bg-gray-800 dark:focus:bg-gray-800"><i class="fa-solid fa-satellite-dish w-4 text-center text-gray-500 dark:text-gray-400" aria-hidden="true"></i>Centro 360°</a>`,
    item('mandante', 'fa-copy', 'Resumen para mandante'),
    '<div role="separator" class="my-1 border-t border-gray-200 dark:border-gray-800" data-roles="administrador,analista"></div>',
    abierto ? item('seguimiento', 'fa-notes-medical', 'Registrar seguimiento', true) : '',
    abierto ? item('posponer', 'fa-forward-step', `Posponer control +${freq} d`, true) : '',
    item('editar', 'fa-pen', 'Editar', true),
    abierto ? item('resolver', 'fa-check', 'Resolver', true) : item('reabrir', 'fa-rotate-left', 'Reabrir', true)
  ].filter(Boolean).join('');

  const pie = [
    det ? `<span class="inline-flex items-center gap-1"><i class="fa-regular fa-calendar" aria-hidden="true"></i>Detectado ${det}</span>` : '',
    !abierto && cierre ? `<span class="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400"><i class="fa-solid fa-circle-check" aria-hidden="true"></i>Cerrado ${cierre}</span>` : '',
    abierto && prox ? (control === 'vencido'
      ? `<span data-control="vencido" class="inline-flex items-center gap-1 font-medium text-red-700 dark:text-red-400"><i class="fa-solid fa-bell" aria-hidden="true"></i>Control vencido ${fecha(prox)}</span>`
      : control === 'hoy'
        ? `<span data-control="hoy" class="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-400"><i class="fa-solid fa-bell" aria-hidden="true"></i>Control hoy ${fecha(prox)}</span>`
        : `<span data-control="al-dia" class="inline-flex items-center gap-1"><i class="fa-solid fa-bell" aria-hidden="true"></i>Próx. control ${fecha(prox)}</span>`) : '',
    aviso ? `<span class="mono">Aviso ${esc(aviso)}</span>` : '',
    om ? `<span class="mono">OM ${esc(om)}</span>` : '',
    responsable ? `<span class="inline-flex items-center gap-1"><i class="fa-solid fa-user" aria-hidden="true"></i>${esc(responsable)}</span>` : '',
    tecnica ? `<span>${esc(tecnica)}</span>` : '',
    ctx.totalEquipo && ctx.totalEquipo > 1 ? `<span class="inline-flex items-center gap-1" title="Hallazgos registrados en este equipo"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>${ctx.totalEquipo} en el equipo</span>` : ''
  ].filter(Boolean).join('');

  return `
    <article data-hallazgo-id="${id}" data-estado="${estadoVisible(f)}" class="relative flex cursor-pointer flex-col gap-2.5 rounded-lg border border-l-4 border-gray-200 ${tono.borde} bg-white p-3 shadow-xs transition hover:shadow-md dark:border-gray-800 dark:bg-[#090E1A]">
      <div class="flex items-start gap-3">
        ${foto}
        <div class="min-w-0 flex-1">
          <div role="heading" aria-level="3" class="flex flex-wrap items-baseline gap-x-2 leading-tight">
            <button type="button" data-accion="detalle" class="mono text-base font-semibold text-gray-900 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-gray-50" aria-label="Ver detalle de ${equipo}, ${componente}">${equipo}</button>
            <span class="text-xs font-medium text-gray-600 dark:text-gray-400">${area}</span>
          </div>
          <p class="mt-0.5 line-clamp-2 break-words text-sm font-medium text-gray-800 dark:text-gray-200">${componente}${modo ? `<span class="font-normal text-gray-600 dark:text-gray-400"> · ${esc(modo)}</span>` : ''}</p>
          <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
            ${badgeCriticidad(f)}
            ${badgeEstado(f)}
            ${seg.activo ? `<span class="${BADGE.base} ${BADGE.default}" data-frecuencia="${seg.frecuencia}" title="Seguimiento cada ${seg.frecuencia} día${seg.frecuencia === 1 ? '' : 's'}"><i class="fa-solid fa-repeat" aria-hidden="true"></i><span class="sr-only">Seguimiento cada ${seg.frecuencia} día${seg.frecuencia === 1 ? '' : 's'}</span><span aria-hidden="true">${esc(seg.frecuenciaTexto)}</span></span>` : ''}
            ${abierto && ctx.prioridad ? `<span class="${BADGE.base} ${BADGE.neutral} font-semibold" title="Prioridad de riesgo: ${esc(ctx.prioridad.etiqueta)}" data-prioridad="${esc(ctx.prioridad.codigo)}"><span class="sr-only">Prioridad de riesgo </span>${esc(ctx.prioridad.codigo)}</span>` : ''}
            ${edad.corto ? `<span class="${BADGE.base} ${BADGE.neutral}" title="${esc(edad.largo)}"><i class="fa-regular fa-clock" aria-hidden="true"></i><span class="sr-only">${esc(edad.largo)}</span><span aria-hidden="true">${esc(edad.corto)}</span></span>` : ''}
          </div>
        </div>
        <div class="relative -mr-1 -mt-1 shrink-0">
          <button type="button" data-menu-toggle aria-haspopup="menu" aria-expanded="false" aria-label="Acciones de ${equipo}" class="inline-flex size-11 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-50"><span class="text-xl leading-none" aria-hidden="true">⋮</span></button>
          <div role="menu" aria-label="Acciones de ${equipo}" hidden class="absolute right-0 top-11 z-30 w-60 rounded-md border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-800 dark:bg-gray-950">${menu}</div>
        </div>
      </div>
      <dl class="space-y-1 text-sm leading-snug">
        <div class="line-clamp-3"><dt class="inline font-semibold text-gray-900 dark:text-gray-50">Análisis: </dt><dd class="inline break-words text-gray-700 dark:text-gray-300">${diagnostico ? esc(diagnostico) : '<span class="text-gray-500 dark:text-gray-400">Sin análisis registrado</span>'}</dd></div>
        ${accion ? `<div class="line-clamp-2"><dt class="inline font-semibold text-gray-900 dark:text-gray-50">Recomendación: </dt><dd class="inline break-words text-gray-700 dark:text-gray-300">${esc(accion)}</dd></div>` : ''}
        ${!abierto && f.notaCierre ? `<div><dt class="inline font-semibold text-emerald-800 dark:text-emerald-400">Cierre: </dt><dd class="inline break-words text-gray-700 dark:text-gray-300">${esc(f.notaCierre)}</dd></div>` : ''}
      </dl>
      ${pie ? `<div class="flex flex-wrap gap-x-3 gap-y-1 border-t border-gray-100 pt-2 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">${pie}</div>` : ''}
    </article>`;
}
