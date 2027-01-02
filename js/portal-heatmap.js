// ============================================================================
// portal-heatmap.js — Mapa de Calor ISA-101 (Área × 8 semanas PMS) + Alarmas
// ----------------------------------------------------------------------------
// - Protagonista del Portal (Nivel 1 ISA-101) y Modo TV.
// - Cruza activos_criticos, moncon_hallazgos_v4, historial_informes y ciclos
//   por Área × últimas 8 semanas PMS (America/Santiago).
// - Celdas normales en tono neutro; Sin dato en gris rayado; tooltip con conteo
//   por estado y peor equipo con norma ISO.
// - Lista de alarmas ISA-18.2 / IEC 62682 agrupadas por equipo con Reconocer
//   y Supresión temporal en `moncon_alarmas_estado_v1`.
// ============================================================================

import { auth, db, ref, onValue, get } from './firebase-config.js';
import { CONFIG_PLANTA } from './config-planta.js?v=2026-12-30v2';
import { obtenerConfigPancha } from './pancha-router.js?v=2026-12-30v2';
import { suscribirResumenEquipos, escuchar } from './rtdb-lectura.js?v=2027-01-02v1';
import { ultimasSemanasPms } from './semana-pms.js?v=2026-12-26a';
import { NIVELES_SEMAFORO, renderChipSemaforo } from './umbrales-norma.js?v=2026-12-26r31';
import { construirMatrizHeatmap, diagnosticarVacio, resumenAFilasCiclo } from './portal-heatmap-core.js?v=2027-01-01v1';
import { escapeHtml as esc, fetchWithTimeout } from './utils.js?v=2026-12-22f';
import { bucleVisible } from './movimiento-core.js?v=2027-01-02v1';
import {
  PATH_ALARMAS_ESTADO,
  PATH_ALARMAS_ESTADO_LEGACY,
  agruparAlarmasPorEquipo,
  duracionCorta
} from './alarmas-isa18.js?v=2026-12-28c';

async function postWorkerAlarma(path, payload) {
  const cfg = await obtenerConfigPancha();
  const workerUrl = String(cfg && cfg.workerUrl || '').trim().replace(/\/+$/, '');
  if (!workerUrl) throw new Error('Configura el worker de Pancha en usuarios > Pancha.');
  const user = auth.currentUser || (window.MonconAuth && window.MonconAuth.user);
  if (!user || typeof user.getIdToken !== 'function') throw new Error('Sesión no válida.');
  const token = await user.getIdToken();
  const res = await fetchWithTimeout(`${workerUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  }, 12000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.errorCode || `HTTP_${res.status}`);
  return data;
}

const COL = (CONFIG_PLANTA.firebase && CONFIG_PLANTA.firebase.colecciones) || {};
let filtroTecnica = 'TODAS';
let tvRotationIdx = 0;
let tvRotationTimer = null;

const cache = {
  activos: {},
  hallazgos: {},
  informes: {},
  ciclos: [],
  ciclosRegistros: [],
  alarmasEstado: {}
};

// escapeHtml importado desde utils.js como esc

function canAckAlarms() {
  const role = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  return role === 'administrador' || role === 'analista';
}

// Datos recibidos (resumen, datos del portal o heatmap): distingue "cargando" de "vacío".
let datosRecibidos = false;
let ultimoMotivoVacio = '';

function buildHeatmapMatrix() {
  const semanas = ultimasSemanasPms(8);
  const ciclos = [...(cache.ciclosRegistros || []), ...(cache.ciclos || [])];
  return construirMatrizHeatmap({
    semanas,
    ciclos,
    informes: cache.informes,
    hallazgos: cache.hallazgos,
    activos: cache.activos,
    filtroTecnica
  });
}

function renderEstadoVacio(hmHost, motivo) {
  const clave = `${motivo.titulo}|${motivo.detalle}`;
  if (clave !== ultimoMotivoVacio) {
    ultimoMotivoVacio = clave;
    console.warn(`[Mapa de calor] Vacío: ${motivo.titulo}. ${motivo.detalle}`);
  }
  hmHost.innerHTML = `
    <div class="mp-hm-vacio" role="status">
      <i class="fa-solid fa-table-cells" aria-hidden="true"></i>
      <p class="mp-hm-vacio__titulo">${esc(motivo.titulo)}</p>
      <p class="mp-hm-vacio__detalle">${esc(motivo.detalle)}</p>
    </div>`;
}

function renderPortalHeatmapAndAlarms() {
  const hmHost = document.getElementById('portalHeatmapContainer');
  const alHost = document.getElementById('portalAlarmsContainer');
  if (!hmHost && !alHost) return;

  const { semanas, areas, cells, eventosAlarmas, stats } = buildHeatmapMatrix();
  const isTvMode = document.documentElement.classList.contains('tv-mode');
  const motivoVacio = diagnosticarVacio({ cells, stats, semanas, filtroTecnica, datosRecibidos });

  if (hmHost && motivoVacio) {
    renderEstadoVacio(hmHost, motivoVacio);
  } else if (hmHost) {
    ultimoMotivoVacio = '';
    // En Modo TV filtrar solo áreas con anomalías si hay alguna, y rotar foco
    const visibleAreas = isTvMode
      ? areas.filter((area) => semanas.some((s) => {
          const c = cells.get(`${area}|${s}`);
          if (!c) return false;
          return Array.from(c.values()).some((v) => v.nivel === 'CRITICO' || v.nivel === 'ALERTA');
        }))
      : areas;
    const finalAreas = visibleAreas.length ? visibleAreas : areas;

    const headerCols = semanas.map((s) => `<th class="text-center mono">${esc(s.replace('-20', '-'))}</th>`).join('');
    const bodyRows = finalAreas.map((area, idx) => {
      const tvHighlight = isTvMode && finalAreas.length > 0 && (idx === (tvRotationIdx % finalAreas.length))
        ? ' style="outline: 2px solid var(--mp-accent-text);"'
        : '';
      const tds = semanas.map((sem) => {
        const mapEq = cells.get(`${area}|${sem}`);
        if (!mapEq || mapEq.size === 0) {
          return `<td><div class="mp-hm-cell mp-hm-cell--nodata" title="${esc(area)} · ${esc(sem)}: Sin dato registrado">■ —</div></td>`;
        }
        const vals = Array.from(mapEq.values());
        let worst = vals[0];
        const counts = { CRITICO: 0, ALERTA: 0, PRECAUCION: 0, NORMAL: 0 };
        for (const v of vals) {
          if (counts[v.nivel] != null) counts[v.nivel] += 1;
          if ((NIVELES_SEMAFORO[v.nivel]?.peso || 0) > (NIVELES_SEMAFORO[worst.nivel]?.peso || 0)) worst = v;
        }
        const clsMap = {
          CRITICO: 'mp-hm-cell--crit',
          ALERTA: 'mp-hm-cell--warn',
          PRECAUCION: 'mp-hm-cell--caution',
          NORMAL: 'mp-hm-cell--ok'
        };
        const meta = NIVELES_SEMAFORO[worst.nivel] || NIVELES_SEMAFORO.SIN_DATO;
        const countDisplay = worst.nivel === 'NORMAL'
          ? `${vals.length}`
          : `${counts[worst.nivel] || 1}/${vals.length}`;
        const tooltip = `${area} · ${sem}\nCríticos: ${counts.CRITICO} · Alerta: ${counts.ALERTA} · Precaución: ${counts.PRECAUCION} · Normal: ${counts.NORMAL}\nPeor equipo: ${worst.mh} — ${worst.detalle}\nNorma: ${worst.norma}`;
        return `<td><a href="./mapa-planta.html?mh=${encodeURIComponent(worst.mh)}" class="mp-hm-cell ${clsMap[worst.nivel] || 'mp-hm-cell--nodata'}" title="${esc(tooltip)}">${meta.forma} ${esc(countDisplay)}</a></td>`;
      }).join('');
      return `<tr${tvHighlight}><td class="mp-hm-sticky">${esc(area)}</td>${tds}</tr>`;
    }).join('');

    hmHost.innerHTML = `
      <div class="mp-heatmap-wrap">
        <table class="mp-heatmap-table">
          <thead>
            <tr>
              <th class="mp-hm-sticky text-left">Área</th>
              ${headerCols}
            </tr>
          </thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </div>
    `;
  }

  if (alHost) {
    const { activas, suprimidas, conteos } = agruparAlarmasPorEquipo(eventosAlarmas, cache.alarmasEstado);
    const ahora = Date.now();
    const badgeEl = document.getElementById('portalAlarmsBadge');
    if (badgeEl) {
      badgeEl.textContent = `${conteos.totalActivas} activas · ${conteos.criticasSinReconocer} sin reconocer`;
    }

    const listToShow = isTvMode
      ? activas.filter((a) => a.nivel === 'CRITICO' || a.nivel === 'ALERTA').slice(0, 12)
      : activas.slice(0, 10);

    if (!listToShow.length) {
      alHost.innerHTML = '<div class="text-xs text-[var(--mp-text-muted)] py-4 text-center">Sin alarmas activas fuera de rango.</div>' + htmlSuprimidas(suprimidas, ahora);
      return;
    }

    const editable = canAckAlarms();
    alHost.innerHTML = listToShow.map((al) => {
      const chip = renderChipSemaforo(al.nivel, {
        texto: `${al.prioridad.codigo} · ${NIVELES_SEMAFORO[al.nivel].etiqueta}`,
        noReconocida: al.debeParpadear
      });
      const suppressBtn = editable
        ? `<button type="button" data-suppress-alarm="${esc(al.id)}" class="mp-btn py-1 px-2 text-[11px]" title="Suprimir temporalmente (ISA-18.2)">Suprimir</button>`
        : '';
      const ackInfo = al.reconocida
        ? `<span class="text-[10px] text-[var(--mp-text-muted)]" title="${esc(new Date(Number(al.reconocidaEn) || 0).toLocaleString('es-CL'))}">Reconocida por ${esc(al.reconocidaPor)} hace ${duracionCorta(ahora - (Number(al.reconocidaEn) || ahora))}</span>${suppressBtn}`
        : (editable
          ? `<button type="button" data-ack-alarm="${esc(al.idReconocimiento || al.id)}" class="mp-btn py-1 px-2 text-[11px]">Reconocer</button>${suppressBtn}`
          : '<span class="text-[10px] text-[var(--mp-text-muted)]">Pendiente</span>');
      return `
        <div class="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-lg border border-[var(--mp-border)] bg-[var(--mp-surface-2)]">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              ${chip}
              <a href="./centro-operaciones.html?mh=${encodeURIComponent(al.mh)}" class="font-extrabold text-xs mono text-[var(--mp-accent-text)] hover:underline">${esc(al.mh)}</a>
              <span class="text-[11px] text-[var(--mp-text-muted)]">${esc(al.area)}</span>
              ${al.reactivada ? `<span class="text-[10px] font-bold text-[var(--mp-text)]" title="${al.subioPrioridad ? 'Subió de prioridad después del último reconocimiento (ISA-18.2)' : 'Hubo un evento nuevo después del último reconocimiento'}">${al.subioPrioridad ? 'Subió a ' + esc(al.prioridad.codigo) : 'Volvió a alarmar'}</span>` : ''}
            </div>
            <div class="text-[11px] text-[var(--mp-text)] truncate mt-0.5">${esc(al.detallePrincipal)}</div>
            ${al.puntosEnAlarma > 1 ? `<details class="mt-0.5"><summary class="text-[10px] text-[var(--mp-text-muted)] cursor-pointer">${al.puntosEnAlarma} eventos agrupados</summary><ul class="mt-1 space-y-0.5">${al.eventos.slice(0, 12).map((ev) => `<li class="text-[10px] text-[var(--mp-text-muted)] truncate">${esc(ev.nivel)} · ${esc(ev.detalle || '')}</li>`).join('')}</ul></details>` : ''}
            <div class="text-[10px] text-[var(--mp-text-muted)]">${esc(al.norma)}</div>
          </div>
          <div class="shrink-0 flex items-center gap-1.5">${ackInfo}</div>
        </div>
      `;
    }).join('') + htmlSuprimidas(suprimidas, ahora);
  }
}

function htmlSuprimidas(suprimidas, ahora) {
  if (!suprimidas || !suprimidas.length) return '';
  return `<details class="mt-2 rounded-lg border border-[var(--mp-border)] px-3 py-2">
    <summary class="text-[11px] font-semibold text-[var(--mp-text-muted)] cursor-pointer">${suprimidas.length} silenciada${suprimidas.length === 1 ? '' : 's'} temporalmente</summary>
    <ul class="mt-1.5 space-y-1">${suprimidas.map((al) => `
      <li class="text-[11px] flex flex-wrap gap-x-2">
        <a href="./centro-operaciones.html?mh=${encodeURIComponent(al.mh)}" class="mono font-bold text-[var(--mp-accent-text)] hover:underline">${esc(al.mh)}</a>
        <span class="text-[var(--mp-text-muted)]">${esc(al.motivoSupresion)}</span>
        <span class="text-[var(--mp-text-muted)]">· vuelve en ${duracionCorta((al.suprimidaHasta || ahora) - ahora)}${al.suprimidaPor ? ` · por ${esc(al.suprimidaPor)}` : ''}</span>
      </li>`).join('')}</ul>
  </details>`;
}

function bindHeatmapControls() {
  const alHost = document.getElementById('portalAlarmsContainer');
  if (alHost && !alHost.dataset.delegated) {
    alHost.dataset.delegated = '1';
    alHost.addEventListener('click', async (ev) => {
      const ackBtn = ev.target.closest('[data-ack-alarm]');
      if (ackBtn) {
        const id = ackBtn.getAttribute('data-ack-alarm');
        try {
          await postWorkerAlarma('/api/pancha/alarmas/reconocer', { id });
          window.MonconUI?.toast(`Alarma ${id} reconocida en el servidor.`, { type: 'success' });
        } catch (err) {
          window.MonconUI?.toast(`No se pudo reconocer la alarma: ${err.message}`, { type: 'error' });
        }
        return;
      }
      const supBtn = ev.target.closest('[data-suppress-alarm]');
      if (supBtn) {
        const id = supBtn.getAttribute('data-suppress-alarm');
        const ask = window.MonconUI?.prompt;
        const motivo = ask
          ? await ask({ title: 'Suprimir alarma (ISA-18.2)', message: `Motivo de supresión temporal para ${id}:`, defaultValue: 'Equipo en mantención programada', confirmText: 'Siguiente' })
          : window.prompt('Motivo de supresión temporal (ISA-18.2):', 'Equipo en mantención programada');
        if (!motivo || !motivo.trim()) return;
        const horasStr = ask
          ? await ask({ title: 'Duración de supresión', message: 'Horas de supresión (1 a 168):', defaultValue: '24', inputType: 'number', confirmText: 'Suprimir' })
          : window.prompt('Horas de supresión (1 a 168):', '24');
        if (horasStr === null) return;
        const horas = Math.max(1, Math.min(168, Number(horasStr || 24)));
        try {
          await postWorkerAlarma('/api/pancha/alarmas/suprimir', { id, motivo: motivo.trim(), horas });
          window.MonconUI?.toast(`Alarma ${id} suprimida por ${horas} h.`, { type: 'info' });
        } catch (err) {
          window.MonconUI?.toast(`No se pudo suprimir la alarma: ${err.message}`, { type: 'error' });
        }
      }
    });
  }

  document.querySelectorAll('[data-hm-tech]').forEach((btn) => {
    btn.addEventListener('click', () => {
      filtroTecnica = btn.getAttribute('data-hm-tech') || 'TODAS';
      document.querySelectorAll('[data-hm-tech]').forEach((b) => {
        const active = b.getAttribute('data-hm-tech') === filtroTecnica;
        b.classList.toggle('mp-btn--primary', active);
      });
      renderPortalHeatmapAndAlarms();
    });
  });

  // Rotación automática por área en Modo TV: el intervalo solo existe con la pestaña
  // visible (js/movimiento-core.js; al volver no salta de área) y se limpia en pagehide.
  const iniciarRotacionTv = () => {
    if (tvRotationTimer) return;
    tvRotationTimer = bucleVisible(() => {
      if (document.documentElement.classList.contains('tv-mode')) {
        tvRotationIdx += 1;
        renderPortalHeatmapAndAlarms();
      }
    }, 12000, { ponerseAlDia: false });
  };
  iniciarRotacionTv();
  window.addEventListener('pagehide', () => {
    if (tvRotationTimer) { tvRotationTimer(); tvRotationTimer = null; }
  });
  window.addEventListener('pageshow', (ev) => {
    if (ev.persisted) iniciarRotacionTv();
  });
}

function initPortalHeatmap() {
  if (!document.getElementById('portalHeatmapContainer')) return;
  bindHeatmapControls();

  let iniciado = false;
  const iniciarSuscripciones = () => {
    if (iniciado) return;
    iniciado = true;

    // Prioridad 2 (ancho de banda): eliminadas escuchas duplicadas a nodos completos
    // (activos_criticos, moncon_hallazgos_v4, historial_informes).
    // El portal mantiene tiempo real usando solo nodos resumen livianos.
    escuchar(() => onValue(ref(db, COL.heatmap8Sem || 'heatmap_8sem_v1'), (s) => {
      const hm = s.val();
      if (hm && hm.areas && Object.keys(hm.areas).length > 0) {
        cache.heatmap8Sem = hm;
        renderPortalHeatmapAndAlarms();
      }
    }, () => {}));

    // #12: equipos_resumen_v1 desde copia local + solo filas cambiadas (actualizadoEn),
    // compartido con portal-moncon-pro.js (una sola lectura por página).
    // Toda fila con ultimaMedicion cuenta como medición (antes solo DENTRO_CICLO).
    suscribirResumenEquipos((val) => {
      datosRecibidos = true;
      cache.ciclos = val && Object.keys(val).length ? resumenAFilasCiclo(val) : [];
      renderPortalHeatmapAndAlarms();
    });

    // Activos (área por equipo), hallazgos, informes y registros de ciclos (8+ semanas)
    // que el portal ya baja en startSync: se reutilizan sin lecturas extra a la RTDB.
    const tomarDatosPortal = (d) => {
      if (!d || typeof d !== 'object') return;
      datosRecibidos = true;
      if (d.activos) cache.activos = d.activos;
      if (d.hallazgos) cache.hallazgos = d.hallazgos;
      if (d.informes) cache.informes = d.informes;
      if (d.ciclos) cache.ciclosRegistros = Array.isArray(d.ciclos) ? d.ciclos : Object.values(d.ciclos);
      renderPortalHeatmapAndAlarms();
    };
    document.addEventListener('moncon-portal-datos', (ev) => tomarDatosPortal(ev.detail));
    if (window.__monconPortalDatos) tomarDatosPortal(window.__monconPortalDatos);

    // Si en 10 s no llegó nada (sin red o sin permiso), mostrar la razón en vez del esqueleto.
    setTimeout(() => { if (!datosRecibidos) renderPortalHeatmapAndAlarms(); }, 10000);

    escuchar(() => onValue(ref(db, PATH_ALARMAS_ESTADO), async (s) => {
      let val = s.val();
      if (!val || Object.keys(val).length === 0) {
        const legacy = await get(ref(db, PATH_ALARMAS_ESTADO_LEGACY)).catch(() => null);
        val = (legacy && legacy.val()) || {};
      }
      cache.alarmasEstado = val;
      renderPortalHeatmapAndAlarms();
    }, () => {}));
  };

  // En el portal, el Monitor Operativo está colapsado por defecto (<details id="portalDetalleOperativo">):
  // diferimos las lecturas pesadas hasta que el usuario lo abra (salvo en Modo TV).
  const detalle = document.getElementById('portalDetalleOperativo');
  const esTv = document.documentElement.classList.contains('tv-mode');
  if (!detalle || detalle.open || esTv) {
    if (detalle && esTv) detalle.open = true;
    iniciarSuscripciones();
  } else {
    detalle.addEventListener('toggle', () => {
      if (detalle.open) iniciarSuscripciones();
    });
  }
}

if (window.MonconAuth && window.MonconAuth.user) {
  initPortalHeatmap();
} else {
  document.addEventListener('moncon-auth-ready', initPortalHeatmap, { once: true });
}
