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
import { CONFIG_PLANTA, normalizarAreaPlanta } from './config-planta.js?v=2026-12-18b';
import { obtenerConfigPancha } from './pancha-router.js?v=2026-12-17o';
import { guardarRegistrosCache, leerRegistrosCache } from './cache-local.js?v=2026-12-18a';
import { ultimasSemanasPms, calcularSemanaPms, formatearFechaCL } from './semana-pms.js?v=2026-12-17q';
import { normalizarCodigoMh } from './equipos-maestro.js?v=2026-12-18b';
import { calcularIndiceSaludEquipo } from './indice-salud.js?v=2026-12-18a';
import {
  NIVELES_SEMAFORO,
  normalizarSeveridadHallazgo,
  resolverLimitesVibracionEquipo,
  renderChipSemaforo
} from './umbrales-norma.js?v=2026-12-17r';
import {
  PATH_ALARMAS_ESTADO,
  PATH_ALARMAS_ESTADO_LEGACY,
  agruparAlarmasPorEquipo
} from './alarmas-isa18.js?v=2026-12-18a';

async function postWorkerAlarma(path, payload) {
  const cfg = await obtenerConfigPancha();
  const workerUrl = String(cfg && cfg.workerUrl || '').trim().replace(/\/+$/, '');
  if (!workerUrl) throw new Error('Configura el Worker de Pancha en Usuarios > Pancha.');
  const user = auth.currentUser || (window.MonconAuth && window.MonconAuth.user);
  if (!user || typeof user.getIdToken !== 'function') throw new Error('Sesión no válida.');
  const token = await user.getIdToken();
  const res = await fetch(`${workerUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload)
  });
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
  alarmasEstado: {}
};

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function detectarTecnica(texto = '') {
  const t = String(texto || '').toLowerCase();
  if (/aceite|lubric|tribolog|iso\s*4406|visc|ferro/.test(t)) return 'ACEITE';
  if (/termo|infrarroj|Δt|delta\s*t|temp/.test(t)) return 'TERMOGRAFIA';
  return 'VIBRACION';
}

function extraerFechaIso(obj = {}) {
  const raw = obj.fecha || obj.fechaDeteccion || obj.fechaEmision || obj.fe || obj.fp || '';
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}`;
  return '';
}

function canAckAlarms() {
  const role = String((window.MonconAuth && window.MonconAuth.role) || '').toLowerCase();
  return role === 'administrador' || role === 'analista';
}

function buildHeatmapMatrix() {
  const semanas = ultimasSemanasPms(8);
  const semanaSet = new Set(semanas);
  const areasCatalog = (CONFIG_PLANTA.areas || []).map((a) => a.etiqueta || a.codigo).filter(Boolean);
  const areasSet = new Set(areasCatalog);

  // Mapa cellKey = `${area}|${semana}` -> { equipos: Map<mh, { nivel, detalle, norma }> }
  const cells = new Map();
  const ensureCell = (area, sem) => {
    if (!area || !semanaSet.has(sem)) return null;
    areasSet.add(area);
    const k = `${area}|${sem}`;
    if (!cells.has(k)) cells.set(k, new Map());
    return cells.get(k);
  };

  const pushSample = (area, sem, mh, nivel, detalle, norma, tecnica) => {
    if (filtroTecnica !== 'TODAS' && tecnica !== filtroTecnica) return;
    const cell = ensureCell(area, sem);
    if (!cell) return;
    const prev = cell.get(mh);
    const peso = (NIVELES_SEMAFORO[nivel] || NIVELES_SEMAFORO.SIN_DATO).peso;
    if (!prev || peso > (NIVELES_SEMAFORO[prev.nivel] || NIVELES_SEMAFORO.SIN_DATO).peso) {
      cell.set(mh, { mh, nivel, detalle, norma, tecnica });
    }
  };

  // 1. Ciclos (mediciones realizadas -> al menos NORMAL en esa semana)
  const ciclosList = Array.isArray(cache.ciclos) ? cache.ciclos : Object.values(cache.ciclos || {});
  for (const r of ciclosList) {
    if (!r || Number(r.r) !== 1) continue;
    const mh = normalizarCodigoMh(r.e || r.equipo);
    if (!mh) continue;
    const iso = extraerFechaIso(r);
    if (!iso) continue;
    const sem = calcularSemanaPms(iso).code;
    const act = cache.activos[mh] || {};
    const area = normalizarAreaPlanta(act.area || r.a || '');
    const lim = resolverLimitesVibracionEquipo(act);
    pushSample(area, sem, mh, 'NORMAL', `Medido el ${formatearFechaCL(iso)}`, lim.norma, detectarTecnica(r.ac || ''));
  }

  // 2. Informes OM
  for (const inf of Object.values(cache.informes || {})) {
    if (!inf || typeof inf !== 'object') continue;
    const mh = normalizarCodigoMh(inf.equipo || inf.mh || inf.tagEquipo);
    if (!mh) continue;
    const iso = extraerFechaIso(inf);
    if (!iso) continue;
    const sem = calcularSemanaPms(iso).code;
    const act = cache.activos[mh] || {};
    const area = normalizarAreaPlanta(act.area || inf.area || '');
    const nivel = normalizarSeveridadHallazgo(inf.criticidad || inf.estado || 'NORMAL');
    const lim = resolverLimitesVibracionEquipo(act);
    pushSample(area, sem, mh, nivel === 'SIN_DATO' ? 'NORMAL' : nivel, `Informe OM ${inf.om || '—'} (${nivel})`, lim.norma, detectarTecnica(inf.tecnica || inf.actividad || ''));
  }

  // 3. Hallazgos activos / históricos
  const eventosAlarmas = [];
  for (const h of Object.values(cache.hallazgos || {})) {
    if (!h || typeof h !== 'object') continue;
    const mh = normalizarCodigoMh(h.equipo || h.mh);
    if (!mh) continue;
    const act = cache.activos[mh] || {};
    const area = normalizarAreaPlanta(act.area || h.area || '');
    const nivel = normalizarSeveridadHallazgo(h.criticidad || h.severidad || h.prioridad);
    const tecnica = detectarTecnica(h.tecnica || h.descripcion || '');
    const lim = resolverLimitesVibracionEquipo(act);
    const iso = extraerFechaIso(h);
    const sem = iso ? calcularSemanaPms(iso).code : semanas[semanas.length - 1];

    if (nivel !== 'SIN_DATO') {
      pushSample(area, sem, mh, nivel, h.descripcion || `Hallazgo ${nivel}`, lim.norma, tecnica);
    }

    const st = String(h.estado || h.condicion || 'ACTIVO').toUpperCase();
    if (st !== 'RESUELTO' && st !== 'CERRADO' && st !== 'DESCARTADO' && nivel !== 'NORMAL' && nivel !== 'SIN_DATO') {
      eventosAlarmas.push({
        mh,
        area,
        nivel,
        tecnica,
        norma: tecnica === 'VIBRACION' ? lim.norma : (tecnica === 'ACEITE' ? 'ISO 4406 / ASTM D7720' : 'ISO 18434-1 / NETA ΔT'),
        detalle: String(h.descripcion || h.titulo || `Hallazgo ${nivel}`).slice(0, 95)
      });
    }
  }

  // 4. Activos críticos en estado ALERTA/CRITICO/PRECAUCION sin hallazgo explícito
  const semanaActual = semanas[semanas.length - 1];
  for (const [k, act] of Object.entries(cache.activos || {})) {
    const mh = normalizarCodigoMh(k);
    if (!mh || !act || typeof act !== 'object') continue;
    const area = normalizarAreaPlanta(act.area || '');
    const nivel = normalizarSeveridadHallazgo(act.criticidad || act.estado);
    const lim = resolverLimitesVibracionEquipo(act);
    if (nivel === 'CRITICO' || nivel === 'ALERTA' || nivel === 'PRECAUCION') {
      pushSample(area, semanaActual, mh, nivel, `Catálogo activos_criticos (${nivel})`, lim.norma, 'VIBRACION');
      eventosAlarmas.push({
        mh,
        area,
        nivel,
        tecnica: 'Condición Planta',
        norma: lim.norma,
        detalle: `Estado ${nivel} en activos_criticos`
      });
    }
  }

  const areas = Array.from(areasSet).filter((a) => a && a !== 'SIN ÁREA');
  return { semanas, areas, cells, eventosAlarmas };
}

function renderPortalHeatmapAndAlarms() {
  const hmHost = document.getElementById('portalHeatmapContainer');
  const alHost = document.getElementById('portalAlarmsContainer');
  if (!hmHost && !alHost) return;

  const { semanas, areas, cells, eventosAlarmas } = buildHeatmapMatrix();
  const isTvMode = document.documentElement.classList.contains('tv-mode');

  if (hmHost) {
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
    const { activas, conteos } = agruparAlarmasPorEquipo(eventosAlarmas, cache.alarmasEstado);
    const badgeEl = document.getElementById('portalAlarmsBadge');
    if (badgeEl) {
      badgeEl.textContent = `${conteos.totalActivas} activas · ${conteos.criticasSinReconocer} sin reconocer`;
    }

    const listToShow = isTvMode
      ? activas.filter((a) => a.nivel === 'CRITICO' || a.nivel === 'ALERTA').slice(0, 12)
      : activas.slice(0, 10);

    if (!listToShow.length) {
      alHost.innerHTML = '<div class="text-xs text-[var(--mp-text-muted)] py-4 text-center">Sin alarmas activas fuera de rango.</div>';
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
        ? `<span class="text-[10px] text-[var(--mp-text-muted)]">Reconocida por ${esc(al.reconocidaPor)}</span>${suppressBtn}`
        : (editable
          ? `<button type="button" data-ack-alarm="${esc(al.id)}" class="mp-btn py-1 px-2 text-[11px]">Reconocer</button>${suppressBtn}`
          : '<span class="text-[10px] text-[var(--mp-text-muted)]">Pendiente</span>');
      return `
        <div class="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-lg border border-[var(--mp-border)] bg-[var(--mp-surface-2)]">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              ${chip}
              <a href="./centro-operaciones.html?mh=${encodeURIComponent(al.mh)}" class="font-extrabold text-xs mono text-[var(--mp-accent-text)] hover:underline">${esc(al.mh)}</a>
              <span class="text-[11px] text-[var(--mp-text-muted)]">${esc(al.area)}</span>
              ${al.puntosEnAlarma > 1 ? `<span class="text-[10px] text-[var(--mp-text-muted)]">(${al.puntosEnAlarma} eventos agrupados)</span>` : ''}
            </div>
            <div class="text-[11px] text-[var(--mp-text)] truncate mt-0.5">${esc(al.detallePrincipal)}</div>
            <div class="text-[10px] text-[var(--mp-text-muted)]">${esc(al.norma)}</div>
          </div>
          <div class="shrink-0 flex items-center gap-1.5">${ackInfo}</div>
        </div>
      `;
    }).join('');

    alHost.querySelectorAll('[data-ack-alarm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-ack-alarm');
        try {
          await postWorkerAlarma('/api/pancha/alarmas/reconocer', { id });
          window.MonconUI?.toast(`Alarma ${id} reconocida en el servidor.`, { type: 'success' });
        } catch (err) {
          window.MonconUI?.toast(`No se pudo reconocer la alarma: ${err.message}`, { type: 'error' });
        }
      });
    });

    alHost.querySelectorAll('[data-suppress-alarm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-suppress-alarm');
        const motivo = window.prompt('Motivo de supresión temporal (ISA-18.2):', 'Equipo en mantención programada');
        if (!motivo || !motivo.trim()) return;
        const horasStr = window.prompt('Horas de supresión (1 a 168):', '24');
        const horas = Math.max(1, Math.min(168, Number(horasStr || 24)));
        try {
          await postWorkerAlarma('/api/pancha/alarmas/suprimir', { id, motivo: motivo.trim(), horas });
          window.MonconUI?.toast(`Alarma ${id} suprimida por ${horas} h.`, { type: 'info' });
        } catch (err) {
          window.MonconUI?.toast(`No se pudo suprimir la alarma: ${err.message}`, { type: 'error' });
        }
      });
    });
  }
}

function bindHeatmapControls() {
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

  // Rotación automática por área en Modo TV
  if (!tvRotationTimer) {
    tvRotationTimer = setInterval(() => {
      if (document.documentElement.classList.contains('tv-mode')) {
        tvRotationIdx += 1;
        renderPortalHeatmapAndAlarms();
      }
    }, 12000);
  }
}

function initPortalHeatmap() {
  if (!document.getElementById('portalHeatmapContainer')) return;
  bindHeatmapControls();

  onValue(ref(db, COL.activosCriticos || 'activos_criticos'), (s) => {
    cache.activos = s.val() || {};
    renderPortalHeatmapAndAlarms();
  }, () => {});

  onValue(ref(db, COL.hallazgos || 'moncon_hallazgos_v4'), (s) => {
    cache.hallazgos = s.val() || {};
    renderPortalHeatmapAndAlarms();
  }, () => {});

  onValue(ref(db, COL.historialInformes || 'historial_informes'), (s) => {
    cache.informes = s.val() || {};
    renderPortalHeatmapAndAlarms();
  }, () => {});

  leerRegistrosCache('portal_resumen').then((cached) => {
    if (cached && Object.keys(cached).length && (!cache.ciclos || cache.ciclos.length === 0)) {
      cache.ciclos = Object.values(cached).map((r) => ({
        e: r.mh,
        fe: r.ultimaMedicion || '',
        om: r.ultimaOm || '',
        r: r.estadoCiclo === 'DENTRO_CICLO' ? 1 : 0
      }));
      renderPortalHeatmapAndAlarms();
    }
  }).catch(() => {});

  onValue(ref(db, COL.heatmap8Sem || 'heatmap_8sem_v1'), (s) => {
    const hm = s.val();
    if (hm && hm.areas && Object.keys(hm.areas).length > 0) {
      cache.heatmap8Sem = hm;
      renderPortalHeatmapAndAlarms();
    }
  }, () => {});

  onValue(ref(db, COL.equiposResumen || 'equipos_resumen_v1'), (s) => {
    const val = s.val();
    if (val && Object.keys(val).length > 0) {
      cache.ciclos = Object.values(val).map((r) => ({
        e: r.mh,
        a: r.area || '',
        fe: r.ultimaMedicion || '',
        om: r.ultimaOm || '',
        r: r.estadoCiclo === 'DENTRO_CICLO' ? 1 : 0
      }));
      guardarRegistrosCache('portal_resumen', val).catch(() => {});
    } else {
      cache.ciclos = cache.ciclos || [];
    }
    renderPortalHeatmapAndAlarms();
  }, () => {});

  onValue(ref(db, PATH_ALARMAS_ESTADO), async (s) => {
    let val = s.val();
    if (!val || Object.keys(val).length === 0) {
      const legacy = await get(ref(db, PATH_ALARMAS_ESTADO_LEGACY)).catch(() => null);
      val = (legacy && legacy.val()) || {};
    }
    cache.alarmasEstado = val;
    renderPortalHeatmapAndAlarms();
  }, () => {});
}

if (window.MonconAuth && window.MonconAuth.user) {
  initPortalHeatmap();
} else {
  document.addEventListener('moncon-auth-ready', initPortalHeatmap, { once: true });
}
