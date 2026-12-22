// ============================================================================
// biblioteca-componentes-ui.js — Pestaña "Rodamientos y equipos" de Biblioteca
// ----------------------------------------------------------------------------
// Buscador de rodamientos y ficha por tipo de equipo. El catálogo (~120 KB)
// se baja solo la primera vez que se busca algo.
// ============================================================================

import {
  cargarCatalogo,
  buscarTodo,
  factoresDesdeGeometria,
  frecuenciasA,
  fichaEquipo,
  FALLAS_POR_TIPO,
  TIPOS_EQUIPO
} from './biblioteca-componentes.js?v=2026-12-20b';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';

const $ = (id) => document.getElementById(id);
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 2) => Number(v).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });

const NOMBRES = { '1X': '1X (giro)', BPFO: 'BPFO pista exterior', BPFI: 'BPFI pista interior', BSF: 'BSF elemento rodante', FTF: 'FTF jaula' };

function tablaFrecuencias(frec) {
  if (!frec) return '<p class="text-[12px] text-slate-500">Ingresa las RPM para ver las frecuencias en Hz y CPM.</p>';
  const filas = Object.entries(frec).map(([k, v]) => `
    <tr class="border-t border-slate-200">
      <td class="py-1.5 pr-3">${esc(NOMBRES[k] || k)}</td>
      <td class="py-1.5 pr-3 text-right mono">${num(v.orden, 3)}×</td>
      <td class="py-1.5 pr-3 text-right mono">${num(v.hz)}</td>
      <td class="py-1.5 text-right mono">${num(v.cpm, 0)}</td>
    </tr>`).join('');
  return `
    <table class="w-full text-[12px] text-slate-700">
      <thead><tr class="text-[10px] uppercase tracking-wider text-slate-500">
        <th class="text-left font-bold pb-1">Frecuencia</th><th class="text-right font-bold pb-1">Orden</th>
        <th class="text-right font-bold pb-1">Hz</th><th class="text-right font-bold pb-1">CPM</th>
      </tr></thead>
      <tbody>${filas}</tbody>
    </table>`;
}

function formGeometria(id, valores = {}) {
  const campo = 'w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] text-slate-800';
  const c = (k, label, v) => `<label><span class="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">${label}</span><input data-geo="${k}" class="${campo}" type="number" min="0" step="any" value="${v ?? ''}"></label>`;
  return `
    <div class="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2" data-geo-form="${esc(id)}">
      <p class="text-[11px] text-slate-600">Ingresa la geometría del catálogo del fabricante o del rodamiento desmontado.</p>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
        ${c('n', 'Nº elementos', valores.n)}${c('bd', 'Ø elemento mm', valores.bd)}${c('pd', 'Ø primitivo mm', valores.pd)}${c('ang', 'Ángulo °', valores.ang ?? 0)}
      </div>
      <div data-geo-out></div>
    </div>`;
}

function enlazarGeometria(scope, rpmFn) {
  scope.querySelectorAll('[data-geo-form]').forEach((form) => {
    const calc = () => {
      const v = (k) => form.querySelector(`[data-geo="${k}"]`).value;
      const factores = factoresDesdeGeometria({ elementos: v('n'), diametroElemento: v('bd'), diametroPrimitivo: v('pd'), anguloDeg: v('ang') });
      form.querySelector('[data-geo-out]').innerHTML = factores ? tablaFrecuencias(frecuenciasA({ factores }, rpmFn())) : '';
    };
    form.addEventListener('input', calc);
    calc();
  });
}

function fichaRodamiento(rod, rpm) {
  const fallas = FALLAS_POR_TIPO[rod.tipoIdx];
  const m = rod.medidas;
  const medidas = m ? `<p class="text-[12px] text-slate-600">Medidas: d ${num(m.d, 0)} mm, D ${num(m.D, 0)} mm, ${m.etiquetaAncho} ${num(m.ancho, 2)} mm.</p>` : '';
  const geometria = rod.elementos
    ? `<p class="text-[12px] text-slate-600">${rod.elementos} elementos de ${num(rod.diametroElementoMm)} mm, diámetro primitivo ${num(rod.diametroPrimitivoMm)} mm, ángulo de contacto ${rod.anguloDeg}°.</p>`
    : '';
  const aviso = rod.aproximadoDe
    ? `<p class="text-[11px] text-amber-700">Frecuencias aproximadas con la geometría del ${esc(rod.aproximadoDe)} (mismo diámetro exterior). Confírmalas con el fabricante del inserto.</p>`
    : '';
  const frecuencias = rod.factores
    ? tablaFrecuencias(frecuenciasA(rod, rpm))
    : formGeometria(rod.designacion);
  return `
    <article class="glass-card rounded-xl p-5 space-y-3">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h3 class="text-base font-extrabold text-slate-900">${esc(rod.designacion)}</h3>
        <span class="text-[11px] text-slate-500">${esc(rod.tipo)}</span>
      </div>
      ${medidas}${geometria}${aviso}
      ${frecuencias}
      ${fallas ? `
      <div>
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Fallas típicas</p>
        <ul class="mt-1 list-disc pl-4 text-[12px] text-slate-700 space-y-0.5">${fallas.fallas.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <p class="mt-1 text-[11px] text-slate-500">Uso habitual: ${esc(fallas.uso)}</p>
      </div>` : ''}
    </article>`;
}

let catalogo = null;
async function asegurarCatalogo() {
  if (!catalogo) catalogo = await cargarCatalogo();
  return catalogo;
}

async function buscarUno(designacion) {
  if (!designacion) return null;
  const c = await asegurarCatalogo();
  return buscarTodo(c, designacion, 1)[0] || null;
}

async function pintarBusqueda() {
  const q = $('rodQ').value;
  const rpm = $('rodRpm').value;
  const out = $('rodResultado');
  if (!q.trim()) { out.innerHTML = ''; return; }
  out.innerHTML = '<p class="text-[12px] text-slate-500">Buscando…</p>';
  const c = await asegurarCatalogo();
  const res = buscarTodo(c, q, 6);
  out.innerHTML = res.length
    ? res.map((r) => fichaRodamiento(r, rpm)).join('')
    : `<article class="glass-card rounded-xl p-5 space-y-3"><p class="text-[12px] text-slate-600">No está en el catálogo. Calcúlalo con su geometría:</p>${formGeometria('manual')}</article>`;
  enlazarGeometria(out, () => $('rodRpm').value);
}

async function pintarEquipo() {
  const out = $('eqResultado');
  const [la, loa] = await Promise.all([buscarUno($('eqRodLa').value), buscarUno($('eqRodLoa').value)]);
  const ficha = fichaEquipo({
    tipo: $('eqTipo').value,
    rpm: $('eqRpm').value,
    dientes: $('eqDientes').value,
    alabes: $('eqAlabes').value,
    rodamientos: [la && { ...la, lado: 'Lado acople' }, loa && { ...loa, lado: 'Lado opuesto' }]
  });
  if (!ficha) { out.innerHTML = ''; return; }
  const m = ficha.maquina;
  const noEncontrados = [['eqRodLa', la], ['eqRodLoa', loa]].filter(([id, r]) => $(id).value.trim() && !r).map(([id]) => $(id).value.trim());
  out.innerHTML = `
    <article class="glass-card rounded-xl p-5 space-y-3">
      <h3 class="text-base font-extrabold text-slate-900">${esc(m.name)}</h3>
      <p class="text-[12px] text-slate-600 leading-relaxed">${esc(m.desc)}</p>
      <div>
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Fallas típicas</p>
        <p class="mt-1 text-[12px] text-slate-700">${m.faults.map(esc).join(', ')}</p>
      </div>
      <div>
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Dónde medir</p>
        <ul class="mt-1 list-disc pl-4 text-[12px] text-slate-700 space-y-0.5">${m.measure.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      </div>
      <div class="rounded-lg bg-slate-50 border border-slate-200 p-3">
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Frecuencias de referencia</p>
        <p class="mt-1 text-[12px] text-slate-700">${esc(m.freq)}</p>
        ${ficha.extras.map((e) => `<p class="mt-1 text-[12px] text-slate-700">${esc(e.nombre)}: <span class="mono">${num(e.hz)} Hz · ${num(e.cpm, 0)} CPM</span></p>`).join('')}
      </div>
      ${noEncontrados.length ? `<p class="text-[12px] text-amber-700">Sin datos en el catálogo: ${noEncontrados.map(esc).join(', ')}.</p>` : ''}
    </article>
    ${ficha.rodamientos.map((r) => `<p class="text-[11px] font-bold uppercase tracking-wider text-slate-500 mt-2">${esc(r.lado)}</p>${fichaRodamiento(r, ficha.rpm)}`).join('')}`;
  enlazarGeometria(out, () => $('eqRpm').value);
}

function render() {
  const root = $('tab-componentes');
  if (!root) return;
  const campo = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] text-slate-800';
  const etiqueta = 'block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1';
  root.innerHTML = `
    <div class="glass-card rounded-xl p-5 space-y-3">
      <h2 class="text-sm font-extrabold text-slate-900">Buscar rodamiento</h2>
      <p class="text-[11px] text-slate-500">Escribe la designación (6205, 6309, 22220, NU2220…) y las RPM del eje. Incluye 2.360 rodamientos NTN con geometría, y cónicos e insertos UC con sus medidas. Otro fabricante puede tener otra geometría.</p>
      <div class="grid grid-cols-2 gap-3 max-w-md">
        <label><span class="${etiqueta}">Designación</span><input id="rodQ" class="${campo}" autocomplete="off" placeholder="6205"></label>
        <label><span class="${etiqueta}">RPM</span><input id="rodRpm" class="${campo}" type="number" min="1" value="1480"></label>
      </div>
    </div>
    <div id="rodResultado" class="grid md:grid-cols-2 gap-4"></div>

    <div class="glass-card rounded-xl p-5 space-y-3">
      <h2 class="text-sm font-extrabold text-slate-900">Ficha por tipo de equipo</h2>
      <p class="text-[11px] text-slate-500">Elige el tipo de equipo y, si los conoces, sus rodamientos, dientes o álabes.</p>
      <div class="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <label class="col-span-2"><span class="${etiqueta}">Tipo de equipo</span>
          <select id="eqTipo" class="${campo}">${TIPOS_EQUIPO.map((t) => `<option value="${esc(t.key)}">${esc(t.nombre)}</option>`).join('')}</select></label>
        <label><span class="${etiqueta}">RPM</span><input id="eqRpm" class="${campo}" type="number" min="1" value="1480"></label>
        <label><span class="${etiqueta}">Rodamiento lado acople</span><input id="eqRodLa" class="${campo}" autocomplete="off" placeholder="6309"></label>
        <label><span class="${etiqueta}">Rodamiento lado opuesto</span><input id="eqRodLoa" class="${campo}" autocomplete="off" placeholder="6209"></label>
        <label><span class="${etiqueta}">Dientes o álabes</span><span class="grid grid-cols-2 gap-1">
          <input id="eqDientes" class="${campo}" type="number" min="0" placeholder="Dientes" aria-label="Dientes">
          <input id="eqAlabes" class="${campo}" type="number" min="0" placeholder="Álabes" aria-label="Álabes"></span></label>
      </div>
    </div>
    <div id="eqResultado" class="space-y-3"></div>`;

  let t1;
  const busc = () => { clearTimeout(t1); t1 = setTimeout(pintarBusqueda, 200); };
  $('rodQ').addEventListener('input', busc);
  $('rodRpm').addEventListener('input', busc);
  let t2;
  const eq = () => { clearTimeout(t2); t2 = setTimeout(pintarEquipo, 250); };
  ['eqTipo', 'eqRpm', 'eqRodLa', 'eqRodLoa', 'eqDientes', 'eqAlabes'].forEach((id) => $(id).addEventListener('input', eq));
  pintarEquipo();
}

render();
