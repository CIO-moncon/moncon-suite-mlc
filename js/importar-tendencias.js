// ============================================================================
// js/importar-tendencias.js — Tendencias Dynamox en la página Importar
// ----------------------------------------------------------------------------
// Recibe los chart.csv bajados de Dynamox (pestaña Telemetry, menú ≡ →
// "Download data as CSV"). Como el archivo no dice de qué punto ni de qué
// métrica es, cada uno se asocia aquí a un sensor del inventario Dynamox y a
// una métrica. Luego se guarda con el motor incremental de siempre
// (dynamox_lecturas_v2, vista previa, solo lo nuevo, Deshacer de Dynamox).
// ============================================================================

import { db, ref, auth } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { leerConCache, TTL_LECTURA } from './rtdb-lectura.js?v=2027-01-02v1';
import { normalizeSensorRecord, construirLecturaDynamox } from './dynamox-core.js?v=2027-01-01v1';
import {
  prepararVistaPreviaIncremental,
  ejecutarImportacionIncremental,
  construirResumenEquipoPatch,
  textoResumenImportacion
} from './import-incremental.js?v=2026-12-30v2';
import { confirmarVistaPreviaIncremental } from './import-ui.js?v=2026-12-30v2';
import {
  METRICAS_TENDENCIA,
  leerCsvTendencia,
  sugerirMetrica,
  pistasDelNombre,
  candidatosSensor,
  lecturasDiariasTendencia,
  fusionarLecturaDiariaTendencia
} from './dynamox-tendencias-core.js?v=2026-12-30v1';

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
const NODO_SENSORES = COL.sensoresDynamox || 'moncon_sensores_dynamox_v1';
const NODO_LECTURAS = COL.dynamoxLecturasV2 || 'dynamox_lecturas_v2';
const NODO_HUELLAS = COL.dynamoxHuellasV2 || 'dynamox_huellas_v2';
const CLAVE_SENSORES = 'rtdb_sensores_dynamox';

const $ = (id) => document.getElementById(id);
let items = []; // { id, file, filas, descartadas, metrica, motivo, idSensor }
let sensores = [];
let sensoresCargados = null;

/** Primeros bytes de un CSV: ¿es un CSV de Dynamox? */
export async function esCsvDynamox(file) {
  if (!/\.csv$/i.test(file.name)) return null;
  const cabeza = await file.slice(0, 400).text();
  const { tipo } = leerCsvTendencia(cabeza.split(/\r?\n/)[0] || '');
  return tipo;
}

function cargarSensores() {
  if (sensoresCargados) return sensoresCargados;
  sensoresCargados = new Promise((resolve) => {
    leerConCache({
      clave: CLAVE_SENSORES,
      consulta: ref(db, NODO_SENSORES),
      ttlMs: TTL_LECTURA.sensoresDynamox,
      alRecibir: (val) => {
        sensores = Object.entries(val || {})
          .filter(([k, v]) => !String(k).startsWith('_') && v && typeof v === 'object')
          .map(([k, v]) => normalizeSensorRecord(k, v))
          .sort((a, b) => `${a.tagEquipo} ${a.puntoMedicion}`.localeCompare(`${b.tagEquipo} ${b.puntoMedicion}`, 'es', { numeric: true }));
        llenarLista();
        render();
        resolve(sensores);
      },
      alError: () => resolve(sensores)
    });
  });
  return sensoresCargados;
}

function etiquetaSensor(s) {
  return `${s.tagEquipo || 'Sin equipo'} · ${s.puntoMedicion || 'sin punto'} · ${s.idSensor}`;
}

function llenarLista() {
  const dl = $('tendSensores');
  if (!dl) return;
  dl.innerHTML = '';
  sensores.forEach((s) => {
    const o = document.createElement('option');
    o.value = etiquetaSensor(s);
    dl.appendChild(o);
  });
}

function sensorPorTexto(txt) {
  const t = String(txt || '').trim();
  if (!t) return null;
  return sensores.find((s) => etiquetaSensor(s) === t)
    || sensores.find((s) => s.idSensor === t.toUpperCase())
    || null;
}

function estado(texto) {
  const el = $('tendEstado');
  if (el) el.textContent = texto;
}

export async function agregarCsvTendencias(lista) {
  const wrap = $('tendSeccion');
  wrap?.classList.remove('hidden');
  cargarSensores();
  let espectros = 0;
  for (const file of Array.from(lista || [])) {
    if (items.some((x) => x.file.name === file.name && x.file.size === file.size)) continue;
    const leido = leerCsvTendencia(await file.text());
    if (leido.tipo === 'espectro') { espectros += 1; continue; }
    if (leido.tipo !== 'tendencia') continue;
    const sug = sugerirMetrica(file.name, leido.filas);
    const pistas = pistasDelNombre(file.name);
    const cand = candidatosSensor(sensores, pistas);
    items.push({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      filas: leido.filas,
      descartadas: leido.descartadas,
      metrica: sug.metrica,
      motivo: sug.motivo,
      pistas,
      idSensor: cand.length === 1 ? cand[0].idSensor : ''
    });
  }
  estado(espectros
    ? `${espectros} archivo${espectros === 1 ? ' es' : 's son'} de espectro: aquí no se guardan. Súbelo${espectros === 1 ? '' : 's'} en Espectros IA.`
    : '');
  render();
  wrap?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function rango(filas) {
  if (!filas.length) return '—';
  return `${filas[0].dia} a ${filas[filas.length - 1].dia}`;
}

function render() {
  const body = $('tendLista');
  if (!body) return;
  body.innerHTML = '';
  items.forEach((it) => {
    // Al llegar el inventario, completa el sensor por el nombre del archivo
    if (!it.idSensor && sensores.length) {
      const c = candidatosSensor(sensores, it.pistas || {});
      if (c.length === 1) it.idSensor = c[0].idSensor;
    }
    const tr = document.createElement('tr');
    tr.className = 'border-t border-gray-200 dark:border-gray-800 align-top';

    const tdArch = document.createElement('td');
    tdArch.className = 'py-2.5 pr-3';
    const nom = document.createElement('div');
    nom.className = 'font-semibold text-gray-900 dark:text-gray-50 break-all';
    nom.textContent = it.file.name;
    const det = document.createElement('div');
    det.className = 'text-gray-600 dark:text-gray-400 mt-0.5';
    det.textContent = `${it.filas.length} filas · ${rango(it.filas)}`;
    tdArch.append(nom, det);

    const tdSen = document.createElement('td');
    tdSen.className = 'py-2 pr-3 min-w-[260px]';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.setAttribute('list', 'tendSensores');
    inp.className = 'w-full border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50';
    inp.placeholder = sensores.length ? 'Escribe el MH o el punto' : 'Cargando inventario…';
    inp.setAttribute('aria-label', `Punto Dynamox de ${it.file.name}`);
    const s = sensores.find((x) => x.idSensor === it.idSensor);
    if (s) inp.value = etiquetaSensor(s);
    inp.addEventListener('change', () => {
      const elegido = sensorPorTexto(inp.value);
      it.idSensor = elegido ? elegido.idSensor : '';
      inp.setAttribute('aria-invalid', elegido ? 'false' : 'true');
      actualizarBoton();
    });
    tdSen.appendChild(inp);

    const tdMet = document.createElement('td');
    tdMet.className = 'py-2 pr-3';
    const sel = document.createElement('select');
    sel.className = 'border border-gray-300 dark:border-gray-700 rounded-lg px-2 py-1.5 text-xs bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-50';
    sel.setAttribute('aria-label', `Métrica de ${it.file.name}`);
    const vacio = document.createElement('option');
    vacio.value = '';
    vacio.textContent = 'Elegir métrica';
    sel.appendChild(vacio);
    Object.entries(METRICAS_TENDENCIA).forEach(([k, m]) => {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = `${m.etiqueta} (${m.unidad})`;
      if (it.metrica === k) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => { it.metrica = sel.value; it.motivo = sel.value ? 'Elegida por ti' : ''; render(); });
    const mot = document.createElement('div');
    mot.className = 'text-gray-600 dark:text-gray-400 mt-1';
    mot.textContent = !it.motivo ? '' : (it.motivo === 'Elegida por ti' ? it.motivo : `Sugerida por ${it.motivo}`);
    tdMet.append(sel, mot);

    const tdAcc = document.createElement('td');
    tdAcc.className = 'py-2 text-right';
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'px-2.5 py-1 rounded-full border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800';
    quitar.textContent = 'Quitar';
    quitar.setAttribute('aria-label', `Quitar ${it.file.name}`);
    quitar.addEventListener('click', () => { items = items.filter((x) => x.id !== it.id); render(); });
    tdAcc.appendChild(quitar);

    tr.append(tdArch, tdSen, tdMet, tdAcc);
    body.appendChild(tr);
  });
  $('tendTablaWrap')?.classList.toggle('hidden', items.length === 0);
  actualizarBoton();
}

function actualizarBoton() {
  const btn = $('tendSubir');
  if (!btn) return;
  const listos = items.filter((it) => it.idSensor && it.metrica).length;
  btn.disabled = !items.length || listos !== items.length;
  btn.textContent = items.length ? `Revisar y subir ${items.length} tendencia${items.length === 1 ? '' : 's'}` : 'Revisar y subir';
  const falta = items.length - listos;
  if (items.length && falta) estado(`Falta elegir punto o métrica en ${falta} archivo${falta === 1 ? '' : 's'}.`);
}

async function subir() {
  const btn = $('tendSubir');
  if (btn) btn.disabled = true;
  try {
    const usuario = (auth && auth.currentUser && auth.currentUser.email) || '';
    const lecturas = items.flatMap((it) => {
      const sensor = sensores.find((s) => s.idSensor === it.idSensor);
      return lecturasDiariasTendencia(it.filas, { sensor, metrica: it.metrica, usuario, archivo: it.file.name });
    });
    const porLlave = new Map();
    lecturas.map((l) => construirLecturaDynamox(l)).filter((x) => x.llave).forEach((x) => {
      // Día ya guardado: máximo por eje entre lo guardado y lo nuevo (un CSV parcial no lo baja).
      porLlave.set(x.llave, { ...x, cambiosContra: (actual) => fusionarLecturaDiariaTendencia(actual, x.registro) });
    });
    const lista = Array.from(porLlave.values());
    if (!lista.length) { estado('Los archivos no traen días con datos.'); return; }
    estado('Comparando con lo que ya está en la base…');
    const diff = await prepararVistaPreviaIncremental(lista, NODO_HUELLAS, NODO_LECTURAS);
    const nombre = items.length === 1 ? items[0].file.name : `${items.length} CSV de tendencias Dynamox`;
    const ok = await confirmarVistaPreviaIncremental({ moduloLabel: 'Tendencias Dynamox', fileName: nombre, diff });
    if (!ok) { estado('No se subió nada.'); return; }
    const resumenPorEquipo = {};
    [...diff.nuevas, ...diff.modificadas].forEach((item) => {
      const p = item.registro || {};
      const mh = String(p.equipo || '').trim().toUpperCase();
      if (!mh) return;
      const f = String(p.fechaIso || '').slice(0, 10);
      const prev = resumenPorEquipo[mh];
      if (!prev || (f && f > (prev.ultimaMedicion || ''))) {
        resumenPorEquipo[mh] = construirResumenEquipoPatch(mh, f ? { ultimaMedicion: f } : {}, prev || {});
      }
    });
    const res = await ejecutarImportacionIncremental({
      modulo: 'dynamox',
      nodoRegistros: NODO_LECTURAS,
      nodoHuellas: NODO_HUELLAS,
      fileName: nombre,
      archivoSha256: '',
      diff,
      resumenPorEquipo
    });
    estado(`Listo: ${textoResumenImportacion({ nuevas: res.escritas || 0, modificadas: res.actualizadas || 0, yaExistian: diff.yaExistian.length + (res.yaExistian || 0) })}. Se deshace con el botón Sensores Dynamox.`);
    items = [];
    render();
  } catch (err) {
    console.error('[tendencias dynamox]', err);
    estado(`No se pudo subir: ${(err && (err.code || err.message)) || err}`);
  } finally {
    actualizarBoton();
  }
}

function enlazar() {
  const input = $('tendFiles');
  input?.addEventListener('change', (e) => { agregarCsvTendencias(e.target.files); e.target.value = ''; });
  $('tendSubir')?.addEventListener('click', () => { subir(); });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', enlazar, { once: true });
else enlazar();
