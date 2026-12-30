// ============================================================================
// dynamox-prueba.js — Módulo de prueba de tendencias Dynamox (NO escribe)
// ----------------------------------------------------------------------------
// Pasa un chart.csv de Dynamox por la misma cadena que usa Importar y muestra
// cada paso: tipo de archivo, filas, fechas, métrica, punto del inventario,
// valores diarios, llaves, lo que leería la vista 360° y, si se pide, cuántas
// lecturas serían nuevas comparando con la base (solo lectura). Al final deja
// bajar el CSV con el nombre que Importar reconoce solo.
// ============================================================================
import { db, ref } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { leerConCache, TTL_LECTURA } from './rtdb-lectura.js?v=2026-12-30v2';
import { normalizeSensorRecord, construirLecturaDynamox, registrosVibracionDynamox } from './dynamox-core.js?v=2026-12-30v1';
import { prepararVistaPreviaIncremental } from './import-incremental.js?v=2026-12-30v2';
import {
  METRICAS_TENDENCIA, leerCsvTendencia, sugerirMetrica, pistasDelNombre, candidatosSensor,
  lecturasDiariasTendencia, nombreArchivoListo
} from './dynamox-tendencias-core.js?v=2026-12-30v1';
import { EJEMPLO_MH3304_CSV, EJEMPLO_MH3304_NOMBRE } from './dynamox-prueba-ejemplo.js?v=2026-12-22a';
import { debounce, escapeHtml as esc } from './utils.js?v=2026-12-22f';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODO_SENSORES = COL.sensoresDynamox || 'moncon_sensores_dynamox_v1';
const NODO_LECTURAS = COL.dynamoxLecturasV2 || 'dynamox_lecturas_v2';
const NODO_HUELLAS = COL.dynamoxHuellasV2 || 'dynamox_huellas_v2';
const EJES = [['ejeX', 'X horizontal', '#2563eb'], ['ejeY', 'Y axial', '#d97706'], ['ejeZ', 'Z vertical', '#059669']];

const $ = (id) => document.getElementById(id);
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');

let sensores = [];
let inventarioListo = false;
let actual = null; // { nombre, texto, leido, metrica, motivo, sensor }

function etiquetaSensor(s) {
  return `${s.tagEquipo || 'Sin equipo'} · ${s.puntoMedicion || 'sin punto'} · ${s.idSensor}`;
}

function cargarInventario() {
  $('dpInventario').textContent = 'Leyendo inventario Dynamox…';
  leerConCache({
    clave: 'rtdb_sensores_dynamox',
    consulta: ref(db, NODO_SENSORES),
    ttlMs: TTL_LECTURA.sensoresDynamox,
    alRecibir: (val) => {
      sensores = Object.entries(val || {})
        .filter(([k, v]) => !String(k).startsWith('_') && v && typeof v === 'object')
        .map(([k, v]) => normalizeSensorRecord(k, v))
        .sort((a, b) => etiquetaSensor(a).localeCompare(etiquetaSensor(b), 'es', { numeric: true }));
      inventarioListo = true;
      $('dpSensores').innerHTML = sensores.map((s) => `<option value="${esc(etiquetaSensor(s))}"></option>`).join('');
      $('dpInventario').textContent = `${sensores.length} puntos en el inventario Dynamox de MONCON.`;
      if (actual && !actual.sensor) autoSensor();
      evaluar();
    },
    alError: (err) => {
      inventarioListo = true;
      $('dpInventario').textContent = `No se pudo leer el inventario (${(err && (err.code || err.message)) || 'sin conexión'}). Puedes probar igual con un punto de prueba.`;
      evaluar();
    }
  });
}

function autoSensor() {
  const c = candidatosSensor(sensores, pistasDelNombre(actual.nombre));
  if (c.length === 1) {
    actual.sensor = c[0];
    $('dpSensor').value = etiquetaSensor(c[0]);
  }
}

function abrir(nombre, texto) {
  const leido = leerCsvTendencia(texto);
  const sug = sugerirMetrica(nombre, leido.filas);
  actual = { nombre, texto, leido, metrica: sug.metrica, motivo: sug.motivo, sensor: null };
  $('dpMetrica').value = sug.metrica || '';
  $('dpSensor').value = '';
  $('dpComparacion').textContent = '';
  autoSensor();
  evaluar();
}

function sensorElegido() {
  if (!actual) return null;
  if (actual.sensor) return actual.sensor;
  const pistas = pistasDelNombre(actual.nombre);
  if (!sensores.length && pistas.mh) {
    // Sin inventario: punto de prueba armado con el nombre del archivo
    return { idSensor: `PRUEBA-${pistas.mh}-${pistas.punto || '00'}`, tagEquipo: pistas.mh, puntoMedicion: pistas.punto || '', prueba: true };
  }
  return null;
}

function paso(ok, texto) {
  const cls = ok === true ? 'dp-ok' : ok === false ? 'dp-mal' : 'dp-aviso';
  const icono = ok === true ? 'fa-circle-check' : ok === false ? 'fa-circle-exclamation' : 'fa-triangle-exclamation';
  return `<li class="flex gap-2"><i class="fa-solid ${icono} ${cls} mt-0.5" aria-hidden="true"></i><span>${texto}</span></li>`;
}

function evaluar() {
  const pasos = [];
  const lect = [];
  if (!actual) { dibujar([]); tabla([], null); return; }
  const { leido } = actual;
  pasos.push(paso(true, `Archivo <strong>${esc(actual.nombre)}</strong> leído.`));
  if (leido.tipo === 'espectro') {
    pasos.push(paso(false, 'Es un CSV de <strong>espectro</strong> (Frequency CPM). No es tendencia: va en Espectros IA.'));
  } else if (leido.tipo !== 'tendencia') {
    pasos.push(paso(false, 'No tiene el encabezado de Dynamox: DateTime, Horizontal (X), Axial (Y), Vertical (Z).'));
  } else {
    const f = leido.filas;
    pasos.push(paso(true, `Encabezado de tendencia Dynamox reconocido. ${f.length} filas con datos${leido.descartadas ? `, ${leido.descartadas} descartadas` : ''}.`));
    pasos.push(paso(f.length > 0, f.length ? `Fechas del ${f[0].dia} al ${f[f.length - 1].dia}.` : 'Sin filas: en Dynamox el rango de fechas quedó vacío.'));
    const m = METRICAS_TENDENCIA[actual.metrica];
    pasos.push(m
      ? paso(true, `Métrica: <strong>${m.etiqueta} (${m.unidad})</strong>${actual.motivo ? `, ${esc(actual.motivo === 'Elegida por ti' ? 'elegida por ti' : `sugerida por ${actual.motivo}`)}` : ''}.`)
      : paso(null, `Elige la métrica${actual.motivo ? ` (${esc(actual.motivo)})` : ''}.`));
    const s = sensorElegido();
    if (s && s.prueba) pasos.push(paso(null, `Sin inventario: se usa un punto de prueba <span class="mono">${esc(s.idSensor)}</span>. En Importar hay que elegir el punto real.`));
    else if (s) pasos.push(paso(true, `Punto: <strong>${esc(etiquetaSensor(s))}</strong>.`));
    else pasos.push(paso(null, inventarioListo ? 'Elige el punto del inventario. Si no aparece, primero sube el Excel de estado de Dynamox.' : 'Esperando el inventario…'));
    if (m && s) {
      lect.push(...lecturasDiariasTendencia(f, { sensor: s, metrica: actual.metrica, archivo: actual.nombre }));
      const items = lect.map((l) => construirLecturaDynamox(l));
      const llaves = new Set(items.map((i) => i.llave).filter(Boolean));
      pasos.push(paso(llaves.size === lect.length, `${lect.length} días → ${llaves.size} llaves únicas${llaves.size === lect.length ? ', sin choques' : ': hay choques'}.`));
      const repetir = lecturasDiariasTendencia(f, { sensor: s, metrica: actual.metrica }).map((l) => construirLecturaDynamox(l).llave);
      pasos.push(paso(repetir.every((k, i) => k === items[i].llave), 'Subir el mismo archivo otra vez da las mismas llaves: no se duplica.'));
      const det = lect.filter((l) => l.equipoDetenido).length;
      if (det) pasos.push(paso(null, `${det} día${det === 1 ? '' : 's'} con el equipo aparentemente detenido (bajo el 10 % de la mediana). Se guardan marcados y no entran a 360° ni a la RUL.`));
      if (actual.metrica === 'velocidad') {
        const reg = registrosVibracionDynamox(items.map((i) => i.registro), [s]);
        pasos.push(paso(reg.length === lect.length - det, `La vista 360° y la RUL leerían ${reg.length} puntos de vibración (último: ${reg.length ? `${num(reg[reg.length - 1].points[0].vib, 1)} mm/s el ${reg[reg.length - 1].fecha}` : '—'}).`));
      } else if (actual.metrica === 'temperatura') {
        pasos.push(paso(true, 'La temperatura entra como dato de temperatura del punto, no como vibración.'));
      } else {
        pasos.push(paso(true, 'La aceleración se guarda aparte y no se mezcla con la velocidad de 360°.'));
      }
      pasos.push(paso(true, `Nombre listo para Importar: <span class="mono">${esc(nombreArchivoListo(s, actual.metrica))}</span>.`));
    }
  }
  $('dpPasos').innerHTML = pasos.join('');
  actual.lecturas = lect;
  $('dpComparar').disabled = !lect.length || !actual.sensor;
  $('dpDescargar').disabled = !lect.length;
  dibujar(lect);
  tabla(lect, METRICAS_TENDENCIA[actual.metrica]);
}

function colorTexto() {
  return getComputedStyle(document.body).color || '#0f172a';
}

function dibujar(lect) {
  const cv = $('dpGrafico');
  const ctx = cv.getContext('2d');
  const W = cv.width; const H = cv.height;
  ctx.clearRect(0, 0, W, H);
  const tinta = colorTexto();
  ctx.fillStyle = tinta; ctx.font = '14px system-ui, sans-serif';
  if (!lect.length) { ctx.fillText('Sin datos para graficar.', 20, H / 2); return; }
  const alerta = Number($('dpAlerta').value);
  const vals = lect.flatMap((l) => EJES.map(([k]) => l[k])).filter((v) => Number.isFinite(v));
  let max = Math.max(...vals, Number.isFinite(alerta) && alerta > 0 ? alerta : 0);
  max = max > 0 ? max * 1.1 : 1;
  const x0 = 60; const x1 = W - 20; const y0 = H - 30; const y1 = 15;
  const t = lect.map((l) => Date.parse(l.fechaHoraDescarga));
  const tmin = Math.min(...t); const tmax = Math.max(...t);
  const px = (ti) => (tmax === tmin ? (x0 + x1) / 2 : x0 + ((ti - tmin) / (tmax - tmin)) * (x1 - x0));
  const py = (v) => y0 - (v / max) * (y0 - y1);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = tinta;
  for (let i = 0; i <= 4; i++) { const y = y0 - (i / 4) * (y0 - y1); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  ctx.restore();
  for (let i = 0; i <= 4; i++) ctx.fillText(num((max * i) / 4, max > 10 ? 0 : 2), 6, y0 - (i / 4) * (y0 - y1) + 4);
  ctx.fillText(lect[0].fechaHoraDescarga, x0, H - 8);
  const ultimo = lect[lect.length - 1].fechaHoraDescarga;
  ctx.fillText(ultimo, x1 - ctx.measureText(ultimo).width, H - 8);
  if (Number.isFinite(alerta) && alerta > 0) {
    ctx.save(); ctx.setLineDash([8, 6]); ctx.strokeStyle = '#dc2626'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x0, py(alerta)); ctx.lineTo(x1, py(alerta)); ctx.stroke(); ctx.restore();
    ctx.fillStyle = '#dc2626'; ctx.fillText(`Alerta ${num(alerta, 1)}`, x1 - 90, py(alerta) - 4); ctx.fillStyle = tinta;
  }
  EJES.forEach(([k, , color]) => {
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath();
    let empezado = false;
    lect.forEach((l, i) => {
      if (!Number.isFinite(l[k])) return;
      const X = px(t[i]); const Y = py(l[k]);
      if (empezado) ctx.lineTo(X, Y); else { ctx.moveTo(X, Y); empezado = true; }
    });
    ctx.stroke();
  });
}

function tabla(lect, m) {
  const el = $('dpTabla');
  if (!lect.length) { el.innerHTML = ''; return; }
  const filas = lect.slice(-60).reverse();
  el.innerHTML = `<thead class="text-slate-500"><tr>
      <th scope="col" class="text-left py-1 pr-3">Día</th>
      ${EJES.map(([, n]) => `<th scope="col" class="text-right py-1 px-2">${n}${m ? ` (${esc(m.unidad)})` : ''}</th>`).join('')}
      <th scope="col" class="text-right py-1 px-2">Máximo</th>
      <th scope="col" class="text-right py-1 pl-2">Muestras</th>
    </tr></thead><tbody>${filas.map((l) => `<tr class="border-t border-slate-100">
      <td class="py-1 pr-3 mono">${esc(l.fechaHoraDescarga)}</td>
      ${EJES.map(([k]) => `<td class="py-1 px-2 text-right mono">${num(l[k])}</td>`).join('')}
      <td class="py-1 px-2 text-right mono font-semibold">${num(l.maximo)}</td>
      <td class="py-1 pl-2 text-right mono">${l.muestras}${l.equipoDetenido ? ' · detenido' : ''}</td></tr>`).join('')}</tbody>`;
  if (lect.length > 60) el.insertAdjacentHTML('beforeend', `<caption class="caption-bottom text-left text-slate-500 pt-2">Se muestran los últimos 60 de ${lect.length} días.</caption>`);
}

async function comparar() {
  if (!actual || !actual.lecturas || !actual.lecturas.length || !actual.sensor) return;
  const btn = $('dpComparar');
  btn.disabled = true;
  $('dpComparacion').textContent = 'Comparando con la base, solo lectura…';
  try {
    const items = actual.lecturas.map((l) => construirLecturaDynamox(l)).filter((i) => i.llave);
    const diff = await prepararVistaPreviaIncremental(items, NODO_HUELLAS, NODO_LECTURAS);
    const ya = (diff.yaExistian || diff.sinCambios || []).length;
    $('dpComparacion').textContent = `Si lo subes en Importar: ${diff.nuevas.length} días nuevos, ${diff.modificadas.length} con cambios y ${ya} que ya estaban. No se escribió nada.`;
  } catch (err) {
    $('dpComparacion').textContent = `No se pudo comparar (${(err && (err.code || err.message)) || err}). No se escribió nada.`;
  } finally {
    btn.disabled = false;
  }
}

function descargar() {
  if (!actual) return;
  const s = sensorElegido() || {};
  const blob = new Blob([actual.texto], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombreArchivoListo(s, actual.metrica);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

function enlazar() {
  $('dpMetrica').innerHTML = `<option value="">Elegir métrica</option>${Object.entries(METRICAS_TENDENCIA).map(([k, m]) => `<option value="${k}">${esc(m.etiqueta)} (${esc(m.unidad)})</option>`).join('')}`;
  $('dpArchivo').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) abrir(f.name, await f.text());
    e.target.value = '';
  });
  $('dpEjemplo').addEventListener('click', () => abrir(EJEMPLO_MH3304_NOMBRE, EJEMPLO_MH3304_CSV));
  $('dpMetrica').addEventListener('change', () => {
    if (!actual) return;
    actual.metrica = $('dpMetrica').value;
    actual.motivo = actual.metrica ? 'Elegida por ti' : '';
    evaluar();
  });
  $('dpSensor').addEventListener('change', () => {
    if (!actual) return;
    const t = $('dpSensor').value.trim();
    actual.sensor = sensores.find((s) => etiquetaSensor(s) === t) || sensores.find((s) => s.idSensor === t.toUpperCase()) || null;
    $('dpSensor').setAttribute('aria-invalid', actual.sensor || !t ? 'false' : 'true');
    evaluar();
  });
  $('dpAlerta').addEventListener('input', debounce(() => dibujar((actual && actual.lecturas) || []), 140));
  $('dpComparar').addEventListener('click', comparar);
  $('dpDescargar').addEventListener('click', descargar);
  dibujar([]);
  cargarInventario();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazar, { once: true });
else enlazar();
