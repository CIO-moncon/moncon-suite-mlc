// ============================================================================
// orbitas.js — Módulo «Órbitas de harneros» (solo lectura en Firebase)
// ----------------------------------------------------------------------------
// Entrada por punto (alimentación, centro, descarga × izquierda, derecha),
// órbitas superpuestas en canvas, resultados, diagnóstico, guardado local por
// equipo, PDF corporativo y CSV. No escribe en la base de datos.
// ============================================================================
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v1';
import { generateCorporatePdf, subtituloPdf } from './pdf-diferido.js?v=2026-12-30v9';
import { fechaCL, nombreArchivoPdf, referenciaPdf } from './formato-cl.js?v=2026-12-28c';
import {
  UNIDADES, TOLERANCIAS, EXTREMOS, calcularPunto, trayectoria, analizarHarnero, elipse, aGPico, omega, G0
} from './orbitas-core.js?v=2026-12-26a';
import { debounce, escapeHtml as esc } from './utils.js?v=2026-12-22f';

const CLAVE = 'moncon_orbitas_v1';
const LADOS = [{ id: 'izq', nombre: 'Izquierda', color: '#dc2626' }, { id: 'der', nombre: 'Derecha', color: '#059669' }];
const $ = (id) => document.getElementById(id);
// esc centralizado en ./utils.js => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
const hoyIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());

let ultimo = null; // { entrada, analisis }

function montarEntradas() {
  $('orbUnidad').innerHTML = Object.entries(UNIDADES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
  $('orbEntradas').innerHTML = EXTREMOS.flatMap((ex) => LADOS.map((l) => `
    <tr class="border-t border-slate-100">
      <th scope="row" class="text-left py-1 pr-2 font-semibold whitespace-nowrap"><span style="color:${l.color}">●</span> ${ex.nombre} ${l.nombre.toLowerCase()}</th>
      ${['x', 'y', 'fase'].map((c) => `<td class="py-1 px-1"><input type="number" step="any" inputmode="decimal" class="orb-input mono" data-ex="${ex.id}" data-lado="${l.id}" data-campo="${c}" aria-label="${ex.nombre} ${l.nombre} ${c === 'fase' ? 'fase' : c.toUpperCase()}" /></td>`).join('')}
    </tr>`)).join('');
  $('orbGraficos').innerHTML = EXTREMOS.map((ex) => `
    <figure class="rounded-xl border border-slate-200 p-2">
      <canvas class="orb-canvas" id="orbCanvas_${ex.id}" width="520" height="520" role="img" aria-label="Órbita ${ex.nombre}"></canvas>
      <figcaption class="text-[11px] text-slate-600 mt-1 text-center font-semibold">${ex.nombre}</figcaption>
    </figure>`).join('');
  const t = TOLERANCIAS;
  $('tolCarrera').value = t.carreraPct; $('tolAngulo').value = t.anguloGrados; $('tolG').value = t.gPct; $('tolLineal').value = t.relacionLineal;
  $('orbFecha').value = hoyIso();
  const equipos = Object.keys((CONFIG_PLANTA && CONFIG_PLANTA.areaPorEquipo) || {}).sort();
  $('orbEquipos').innerHTML = equipos.map((e) => `<option value="${esc(e)}">`).join('');
}

function leerEntrada() {
  const vel = Number($('orbVel').value) || 0;
  const hz = $('orbVelUnidad').value === 'hz' ? vel : vel / 60;
  const unidad = $('orbUnidad').value;
  const puntos = {};
  document.querySelectorAll('#orbEntradas input').forEach((inp) => {
    const { ex, lado, campo } = inp.dataset;
    puntos[ex] = puntos[ex] || {};
    puntos[ex][lado] = puntos[ex][lado] || { unidad, hz, x: '', y: '', fase: '' };
    puntos[ex][lado][campo] = inp.value;
  });
  for (const ex of Object.keys(puntos)) for (const l of Object.keys(puntos[ex])) {
    const p = puntos[ex][l];
    if (p.x === '' && p.y === '') delete puntos[ex][l];
    else { p.x = Number(p.x) || 0; p.y = Number(p.y) || 0; p.fase = Number(p.fase) || 0; }
  }
  const tol = {
    carreraPct: Number($('tolCarrera').value) || TOLERANCIAS.carreraPct,
    anguloGrados: Number($('tolAngulo').value) || TOLERANCIAS.anguloGrados,
    gPct: Number($('tolG').value) || TOLERANCIAS.gPct,
    relacionLineal: Number($('tolLineal').value) || TOLERANCIAS.relacionLineal
  };
  return { equipo: $('orbEquipo').value.trim().toUpperCase(), fecha: $('orbFecha').value, vel, velUnidad: $('orbVelUnidad').value, unidad, hz, puntos, tol };
}

function escribirEntrada(e) {
  $('orbEquipo').value = e.equipo || '';
  $('orbFecha').value = e.fecha || hoyIso();
  $('orbVel').value = e.vel ?? 960;
  $('orbVelUnidad').value = e.velUnidad || 'rpm';
  $('orbUnidad').value = e.unidad || 'g_pk';
  document.querySelectorAll('#orbEntradas input').forEach((inp) => {
    const p = e.puntos?.[inp.dataset.ex]?.[inp.dataset.lado];
    inp.value = p ? p[inp.dataset.campo] : '';
  });
  if (e.tol) { $('tolCarrera').value = e.tol.carreraPct; $('tolAngulo').value = e.tol.anguloGrados; $('tolG').value = e.tol.gPct; $('tolLineal').value = e.tol.relacionLineal; }
}

function colorTexto() {
  return getComputedStyle(document.body).color || '#334155';
}

function dibujar(entrada, analisis) {
  const magnitud = $('orbMagnitud').value;
  const ejes = $('orbEjes').checked;
  const unidadMag = { desp: 'mm', vel: 'mm/s', acel: 'g' }[magnitud];
  // Escala común a los tres gráficos para comparar a simple vista.
  let max = 0;
  const tray = {};
  for (const ex of EXTREMOS) for (const l of LADOS) {
    const p = entrada.puntos?.[ex.id]?.[l.id];
    if (!p || !(entrada.hz > 0)) continue;
    const pts = trayectoria(p, magnitud);
    tray[`${ex.id}_${l.id}`] = pts;
    for (const [x, y] of pts) max = Math.max(max, Math.abs(x), Math.abs(y));
  }
  max = max > 0 ? max * 1.15 : 1;
  const tinta = colorTexto();
  for (const ex of EXTREMOS) {
    const cv = $(`orbCanvas_${ex.id}`);
    const ctx = cv.getContext('2d');
    const W = cv.width; const H = cv.height; const c = W / 2; const k = (W / 2 - 34) / max;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.25; ctx.strokeStyle = tinta; ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      const v = c + (i / 4) * (W / 2 - 34);
      ctx.beginPath(); ctx.moveTo(v, 20); ctx.lineTo(v, H - 20); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(20, v); ctx.lineTo(W - 20, v); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = tinta; ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`X (${unidadMag})`, W - 70, c - 6);
    ctx.fillText(`Y (${unidadMag})`, c + 6, 16);
    ctx.fillText(`±${n1(max / 1.15, max > 10 ? 0 : 2)}`, 22, H - 6);
    for (const l of LADOS) {
      const pts = tray[`${ex.id}_${l.id}`];
      if (!pts) continue;
      ctx.strokeStyle = l.color; ctx.lineWidth = 2.5;
      ctx.beginPath();
      pts.forEach(([x, y], i) => { const px = c + x * k; const py = c - y * k; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
      ctx.stroke();
      const r = analisis.calc[ex.id][l.id];
      if (ejes && r) {
        const p = entrada.puntos[ex.id][l.id];
        const gx = aGPico(p.x, p.unidad, p.hz); const gy = aGPico(p.y, p.unidad, p.hz);
        const e = elipse(gx, gy, p.fase);
        const w = omega(p.hz);
        const escala = magnitud === 'acel' ? 1 : magnitud === 'vel' ? G0 / w : G0 / (w * w);
        const th = e.angulo * Math.PI / 180;
        ctx.setLineDash([6, 5]); ctx.lineWidth = 1.5;
        for (const [len, ang] of [[e.a, th], [e.b, th + Math.PI / 2]]) {
          const dx = Math.cos(ang) * len * escala * k; const dy = Math.sin(ang) * len * escala * k;
          ctx.beginPath(); ctx.moveTo(c - dx, c + dy); ctx.lineTo(c + dx, c - dy); ctx.stroke();
        }
        ctx.setLineDash([]);
      }
    }
  }
}

function pintarResultados(entrada, analisis) {
  const filas = [];
  for (const ex of EXTREMOS) for (const l of LADOS) {
    const r = analisis.calc[ex.id][l.id];
    if (!r) continue;
    filas.push(`<tr class="border-t border-slate-100">
      <th scope="row" class="text-left py-1 pr-2 whitespace-nowrap"><span style="color:${l.color}">●</span> ${ex.nombre} ${l.nombre.toLowerCase()}</th>
      <td class="py-1 px-2 mono text-right">${n1(r.carreraMm, 2)}</td><td class="py-1 px-2 mono text-right">${n1(r.angulo)}°</td>
      <td class="py-1 px-2 mono text-right">${n1(r.gPico, 2)}</td><td class="py-1 px-2 mono text-right">${n1(r.velPicoMms, 0)}</td>
      <td class="py-1 px-2 mono text-right">${n1(r.menorMm, 2)}</td><td class="py-1 px-2">${r.forma}</td><td class="py-1 px-2">${r.giro}</td></tr>`);
  }
  $('orbResultados').innerHTML = filas.length ? `<thead class="text-slate-500"><tr>
      <th scope="col" class="text-left py-1 pr-2">Punto</th><th scope="col" class="text-right px-2">Carrera (mm p-p)</th><th scope="col" class="text-right px-2">Ángulo</th>
      <th scope="col" class="text-right px-2">G pico</th><th scope="col" class="text-right px-2">Vel. pico (mm/s)</th><th scope="col" class="text-right px-2">Eje menor (mm)</th>
      <th scope="col" class="text-left px-2">Forma</th><th scope="col" class="text-left px-2">Giro</th></tr></thead><tbody>${filas.join('')}</tbody>`
    : '<tbody><tr><td class="text-slate-500 py-3">Ingresa X e Y de al menos un punto y la velocidad.</td></tr></tbody>';
  const comps = EXTREMOS.map((ex) => {
    const c = analisis.lados[ex.id];
    return c ? `<li class="text-slate-600">${ex.nombre}: carrera ${n1(c.difCarreraPct, 0)} %, ángulo ${n1(c.difAngulo)}°, G ${n1(c.difGPct, 0)} % entre lados.</li>` : '';
  }).join('');
  const alertas = analisis.alertas.map((a) => `<li class="text-amber-800"><i class="fa-solid fa-triangle-exclamation"></i> <strong>${esc(a.donde)}:</strong> ${esc(a.texto)}</li>`).join('');
  const hayPares = EXTREMOS.some((ex) => analisis.lados[ex.id]);
  $('orbAlertas').innerHTML = comps + (alertas || (hayPares ? '<li class="text-emerald-700"><i class="fa-solid fa-circle-check"></i> Lados parejos dentro de las tolerancias.</li>' : '<li class="text-slate-500">Para comparar, ingresa izquierda y derecha de un mismo extremo.</li>'));
}

function recalcular() {
  const entrada = leerEntrada();
  const analisis = analizarHarnero(entrada.puntos, entrada.tol);
  ultimo = { entrada, analisis };
  dibujar(entrada, analisis);
  pintarResultados(entrada, analisis);
}

// ---------------- Guardado local por equipo ----------------
const leerGuardadas = () => { try { return JSON.parse(localStorage.getItem(CLAVE) || '[]'); } catch (_) { return []; } };
const escribirGuardadas = (l) => { try { localStorage.setItem(CLAVE, JSON.stringify(l.slice(-200))); } catch (_) {} };

function pintarHistorial() {
  const eq = $('orbEquipo').value.trim().toUpperCase();
  const lista = leerGuardadas().filter((m) => !eq || m.equipo === eq).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  if (!lista.length) { $('orbHistorial').innerHTML = `<p class="text-slate-500">${eq ? `Sin mediciones guardadas de ${esc(eq)}.` : 'Escribe un equipo para ver sus mediciones guardadas.'}</p>`; return; }
  $('orbHistorial').innerHTML = `<table class="w-full"><thead class="text-slate-500"><tr><th scope="col" class="text-left py-1">Fecha</th><th scope="col" class="text-left">Equipo</th><th scope="col" class="text-right px-2">Carrera alim. izq/der (mm)</th><th scope="col" class="text-right px-2">Carrera desc. izq/der (mm)</th><th scope="col"><span class="sr-only">Acciones</span></th></tr></thead><tbody>${lista.map((m) => {
    const a = analizarHarnero(m.puntos, m.tol).calc;
    const c = (r) => (r ? n1(r.carreraMm, 2) : '—');
    return `<tr class="border-t border-slate-100"><td class="py-1 mono">${esc(m.fecha)}</td><td class="mono">${esc(m.equipo)}</td>
      <td class="text-right px-2 mono">${c(a.alim.izq)} / ${c(a.alim.der)}</td><td class="text-right px-2 mono">${c(a.desc.izq)} / ${c(a.desc.der)}</td>
      <td class="text-right whitespace-nowrap"><button type="button" class="underline px-1" data-cargar="${esc(m.id)}">Cargar</button><button type="button" class="underline px-1 text-rose-700" data-borrar="${esc(m.id)}">Quitar</button></td></tr>`;
  }).join('')}</tbody></table>`;
}

function guardar() {
  const e = leerEntrada();
  if (!e.equipo) { window.MonconUI?.toast('Escribe el equipo antes de guardar.', { type: 'warning' }); $('orbEquipo').focus(); return; }
  const lista = leerGuardadas();
  const id = `${e.equipo}_${e.fecha}`;
  const i = lista.findIndex((m) => m.id === id);
  const registro = { ...e, id, guardadoEn: Date.now() };
  if (i >= 0) lista[i] = registro; else lista.push(registro);
  escribirGuardadas(lista);
  pintarHistorial();
  window.MonconUI?.toast(`Medición de ${e.equipo} del ${e.fecha} guardada en este navegador.`, { type: 'success' });
}

// ---------------- Exportar ----------------
function csv() {
  if (!ultimo) return;
  const { entrada, analisis } = ultimo;
  const filas = [['Equipo', 'Fecha', 'Punto', 'Lado', 'X', 'Y', 'Unidad', 'Fase', 'Hz', 'Carrera mm p-p', 'Angulo', 'G pico', 'Vel pico mm/s', 'Eje menor mm', 'Forma']];
  for (const ex of EXTREMOS) for (const l of LADOS) {
    const p = entrada.puntos?.[ex.id]?.[l.id]; const r = analisis.calc[ex.id][l.id];
    if (!p || !r) continue;
    filas.push([entrada.equipo, entrada.fecha, ex.nombre, l.nombre, p.x, p.y, UNIDADES[p.unidad], p.fase, r.hz.toFixed(2), r.carreraMm.toFixed(3), r.angulo.toFixed(1), r.gPico.toFixed(3), r.velPicoMms.toFixed(1), r.menorMm.toFixed(3), r.forma]);
  }
  const texto = filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + texto], { type: 'text/csv;charset=utf-8' }));
  a.download = `orbitas_${entrada.equipo || 'harnero'}_${entrada.fecha}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function imagenCanvas(id) {
  const cv = $(id);
  const tmp = document.createElement('canvas');
  tmp.width = cv.width; tmp.height = cv.height;
  const ctx = tmp.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, tmp.width, tmp.height);
  ctx.drawImage(cv, 0, 0);
  return tmp.toDataURL('image/png');
}

async function pdf() {
  if (!ultimo) return;
  // Gráficos con tinta oscura para el papel.
  const previo = document.body.style.color;
  document.body.style.color = '#334155';
  dibujar(ultimo.entrada, ultimo.analisis);
  document.body.style.color = previo;
  const { entrada, analisis } = ultimo;
  const filas = [];
  for (const ex of EXTREMOS) for (const l of LADOS) {
    const r = analisis.calc[ex.id][l.id];
    if (r) filas.push([`${ex.nombre} ${l.nombre.toLowerCase()}`, n1(r.carreraMm, 2), `${n1(r.angulo)}°`, n1(r.gPico, 2), n1(r.menorMm, 2), r.forma]);
  }
  const ident = CONFIG_PLANTA.identidad || {};
  const secciones = [
    { heading: 'Resultados por punto', table: { headers: ['Punto', 'Carrera (mm p-p)', 'Ángulo', 'G pico', 'Eje menor (mm)', 'Forma'], rows: filas } },
    { heading: 'Diagnóstico', paragraphs: analisis.alertas.length ? analisis.alertas.map((a) => `${a.donde}: ${a.texto}`) : ['Lados parejos dentro de las tolerancias usadas.'], tone: analisis.alertas.length ? 'warning' : 'normal' }
  ];
  for (const ex of EXTREMOS) {
    if (analisis.calc[ex.id].izq || analisis.calc[ex.id].der) {
      secciones.push({ heading: `Órbita ${ex.nombre} (rojo izquierda, verde derecha)`, image: { dataUrl: imagenCanvas(`orbCanvas_${ex.id}`), width: 520, height: 520, caption: `${$('orbMagnitud').selectedOptions[0].text}; escala común a los tres extremos.` } });
    }
  }
  await generateCorporatePdf({
    unaHoja: true,
    title: `Órbitas de harnero ${entrada.equipo || ''}`.trim(),
    subtitle: subtituloPdf('Análisis de órbitas por punto'),
    reference: referenciaPdf('ORB', entrada.fecha || new Date(), entrada.equipo || 'HAR'),
    status: { text: analisis.alertas.length ? `${analisis.alertas.length} ALERTA${analisis.alertas.length > 1 ? 'S' : ''}` : 'PAREJO', tone: analisis.alertas.length ? 'warning' : 'normal' },
    meta: [
      { label: 'Equipo', value: entrada.equipo || '—' },
      { label: 'Fecha', value: fechaCL(entrada.fecha, '—') },
      { label: 'Velocidad', value: `${n1(entrada.hz * 60, 0)} RPM (${n1(entrada.hz, 2)} Hz)` },
      { label: 'Unidad de entrada', value: UNIDADES[entrada.unidad] }
    ],
    kpis: [
      { label: 'Puntos medidos', value: String(filas.length), tone: 'navy' },
      { label: 'Alertas', value: String(analisis.alertas.length), tone: analisis.alertas.length ? 'warning' : 'normal' },
      { label: 'Tol. carrera', value: `${entrada.tol.carreraPct} %`, tone: 'info' },
      { label: 'Tol. ángulo', value: `${entrada.tol.anguloGrados}°`, tone: 'info' }
    ],
    sections: secciones,
    fileName: nombreArchivoPdf('Orbitas', entrada.equipo || 'harnero', entrada.fecha || new Date())
  });
  dibujar(ultimo.entrada, ultimo.analisis);
}

function ejemplo() {
  escribirEntrada({
    equipo: $('orbEquipo').value || '', fecha: hoyIso(), vel: 960, velUnidad: 'rpm', unidad: 'g_pk',
    puntos: {
      alim: { izq: { x: 2.9, y: 4.0, fase: 3 }, der: { x: 3.0, y: 3.9, fase: 2 } },
      centro: { izq: { x: 3.0, y: 4.1, fase: 4 }, der: { x: 3.1, y: 3.6, fase: 12 } },
      desc: { izq: { x: 3.2, y: 4.2, fase: 5 }, der: { x: 3.4, y: 3.1, fase: 25 } }
    }
  });
  recalcular();
}

function iniciar() {
  montarEntradas();
  const recalcularDebounced = debounce(recalcular, 140);
  $('orbEntradas').addEventListener('input', recalcularDebounced);
  ['orbVel', 'orbVelUnidad', 'orbUnidad', 'orbMagnitud', 'orbEjes', 'tolCarrera', 'tolAngulo', 'tolG', 'tolLineal'].forEach((id) => $(id).addEventListener('input', recalcularDebounced));
  ['orbMagnitud', 'orbEjes', 'orbVelUnidad', 'orbUnidad'].forEach((id) => $(id).addEventListener('change', recalcular));
  $('orbEquipo').addEventListener('change', pintarHistorial);
  $('orbEjemplo').addEventListener('click', ejemplo);
  $('orbGuardar').addEventListener('click', guardar);
  $('orbCsv').addEventListener('click', csv);
  $('orbPdf').addEventListener('click', pdf);
  $('orbHistorial').addEventListener('click', (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const lista = leerGuardadas();
    if (b.dataset.cargar) { const m = lista.find((x) => x.id === b.dataset.cargar); if (m) { escribirEntrada(m); recalcular(); } }
    if (b.dataset.borrar) { escribirGuardadas(lista.filter((x) => x.id !== b.dataset.borrar)); pintarHistorial(); }
  });
  const mh = new URLSearchParams(location.search).get('mh');
  if (mh) $('orbEquipo').value = mh.toUpperCase();
  recalcular();
  pintarHistorial();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
