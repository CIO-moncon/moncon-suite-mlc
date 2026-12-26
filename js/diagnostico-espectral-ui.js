// ============================================================================
// js/diagnostico-espectral-ui.js — Panel "Diagnóstico numérico" en Espectros IA
// Lee un espectro exportado (CSV/TXT), toma MH y RPM del formulario y usa los
// rodamientos de la ficha técnica del equipo. Todo local, sin IA externa.
// ============================================================================
import { db, ref, get } from './firebase-config.js';
import { escapeHtml as esc } from './utils.js?v=2026-12-22f';
import { frecuenciasRodamiento } from './fichas-equipo-core.js?v=2026-12-25h';
import { leerEspectro, evaluarRodamiento, verificarVelocidad, patronesEje, ETIQUETA_ESTADO } from './diagnostico-espectral.js?v=2026-12-26a';

const $ = (id) => document.getElementById(id);
let baseRod = null;
let espectro = null;

async function cargarBase() {
  if (!baseRod) baseRod = (await import('./biblioteca-rodamientos-datos.js?v=2026-12-20a')).RODAMIENTOS || [];
  return baseRod;
}

async function rodamientosDeFicha(mh) {
  if (!mh) return [];
  try {
    const snap = await get(ref(db, `moncon_fichas_equipo_v1/fichas/${mh}`));
    const f = snap.exists() ? snap.val() : null;
    return Array.isArray(f?.rodamientos) ? f.rodamientos.filter((r) => r && r.codigo) : [];
  } catch { return []; }
}

async function refrescarRodamientos() {
  const mh = String($('mhInput')?.value || '').trim().toUpperCase();
  const lista = await rodamientosDeFicha(mh);
  const dl = $('dxRodDatalist');
  if (dl) dl.innerHTML = lista.map((r) => `<option value="${esc(r.codigo)}">${esc(r.punto || '')}</option>`).join('');
  const nota = $('dxRodNota');
  if (nota) nota.textContent = lista.length ? `Ficha de ${mh}: ${lista.map((r) => `${r.punto ? r.punto + ' ' : ''}${r.codigo}`).join(' · ')}` : (mh ? `${mh} no tiene rodamientos en su ficha técnica; escribe el código.` : '');
  if (lista.length && !$('dxRodInput').value) $('dxRodInput').value = lista[0].codigo;
}

function estadoChip(estado) {
  const ok = estado === 'ausente';
  const alto = estado === 'respaldada';
  const cls = alto ? 'mp-chip--danger' : ok ? 'mp-chip--ok' : estado === 'no_testeable' ? '' : 'mp-chip--warn';
  return `<span class="mp-chip ${cls} text-[10px]">${esc(ETIQUETA_ESTADO[estado] || estado)}</span>`;
}

async function diagnosticar() {
  const out = $('dxResultado');
  try {
    if (!espectro) throw new Error('Primero carga el archivo del espectro.');
    const rpm = Number($('rpmInput')?.value);
    if (!(rpm > 0)) throw new Error('Falta la RPM en el formulario.');
    const vel = verificarVelocidad(espectro, rpm);
    const rpmUso = vel.estado === 'desviada' && vel.rpmEstimada ? vel.rpmEstimada : rpm;
    const ejeHz = rpmUso / 60;
    const codigo = $('dxRodInput').value.trim();
    let bloqueRod = '<p class="text-xs text-slate-500">Sin código de rodamiento: no se evalúan BPFO/BPFI/BSF/FTF.</p>';
    if (codigo) {
      const fr = frecuenciasRodamiento(codigo, rpmUso, await cargarBase());
      if (!fr?.encontrado) bloqueRod = `<p class="text-xs text-amber-700">El rodamiento ${esc(codigo)} no está en la base NTN; no se pueden calcular sus frecuencias.</p>`;
      else {
        const banda = Number($('dxBandaInput').value) || null;
        const r = evaluarRodamiento(espectro, fr.hz, { ejeHz, bandaEnvolventeHz: $('dxTipoSelect').value === 'envolvente' ? banda : null });
        bloqueRod = `<p class="text-xs font-semibold text-slate-800 mb-2">${esc(r.texto)}</p>
          <div class="table-wrap overflow-x-auto"><table class="w-full text-left text-xs border-collapse">
          <caption class="text-left text-[11px] font-bold uppercase tracking-wider text-slate-500 pb-1">Rodamiento ${esc(fr.codigo)} a ${rpmUso} RPM</caption>
          <thead><tr><th class="px-2 py-1.5">Falla</th><th class="px-2 py-1.5">Esperada</th><th class="px-2 py-1.5">Pico</th><th class="px-2 py-1.5">Nivel / umbral</th><th class="px-2 py-1.5">Familia</th><th class="px-2 py-1.5">Estado</th></tr></thead>
          <tbody>${r.chequeos.map((c) => `<tr class="border-t border-slate-200"><td class="px-2 py-1.5 font-semibold">${esc(c.falla)}</td>
            <td class="px-2 py-1.5 mono">${c.esperadoHz} Hz</td><td class="px-2 py-1.5 mono">${c.picoHz ?? '—'}</td>
            <td class="px-2 py-1.5 mono">${c.nivelDb != null ? `${c.nivelDb} / ${c.umbralDb} dB` : '—'}</td>
            <td class="px-2 py-1.5">${c.corroboracion.filter((x) => x.cuenta).map((x) => esc(x.h ? `${x.h}×` : x.clase)).join(', ') || '—'}</td>
            <td class="px-2 py-1.5">${estadoChip(c.estado)}</td></tr>`).join('')}</tbody></table></div>`;
      }
    }
    const ejes = patronesEje(espectro, ejeHz, { direccion: $('direccionSelect')?.value || '' });
    out.innerHTML = `
      <p class="text-xs"><strong>Velocidad:</strong> ${esc(vel.texto)}</p>
      ${bloqueRod}
      <p class="text-xs"><strong>Patrones de eje:</strong> ${ejes.length ? ejes.map((p) => `${esc(p.patron)} (${esc(p.detalle)})`).join(' · ') : 'sin patrón de desbalance, desalineación ni soltura.'}</p>
      <p class="text-[10px] text-slate-500">Prueba estadística OS-CFAR contra el piso de ruido local (falsa alarma 1%). Son evidencias compatibles, no un diagnóstico validado: confirmar con tendencia, fase y terreno. Lógica portada de predictive-maintenance-mcp (MIT).</p>`;
    out.classList.remove('hidden');
  } catch (e) {
    out.innerHTML = `<p class="text-xs text-rose-700">${esc(e.message || String(e))}</p>`;
    out.classList.remove('hidden');
  }
}

function iniciar() {
  if (!$('dxArchivoInput')) return;
  $('dxArchivoInput').addEventListener('change', async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      espectro = leerEspectro(await file.text(), { unidadFrecuencia: $('dxUnidadSelect').value });
      $('dxArchivoInfo').textContent = `${file.name}: ${espectro.freqs.length} líneas, 0 a ${Math.round(espectro.freqs.at(-1))} Hz, resolución ${Math.round(espectro.df * 1000) / 1000} Hz${espectro.remuestreado ? ' (remuestreado)' : ''}`;
    } catch (e) {
      espectro = null;
      $('dxArchivoInfo').textContent = e.message;
    }
  });
  $('dxUnidadSelect').addEventListener('change', () => { $('dxArchivoInput').value = ''; espectro = null; $('dxArchivoInfo').textContent = 'Vuelve a elegir el archivo.'; });
  $('btnDiagnosticoNumerico').addEventListener('click', diagnosticar);
  $('mhInput')?.addEventListener('change', () => { $('dxRodInput').value = ''; refrescarRodamientos(); });
  refrescarRodamientos();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar);
else iniciar();
