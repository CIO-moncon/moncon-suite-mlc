// ============================================================================
// alarmas-isa18.js — Gestión de Alarmas ANSI/ISA-18.2 e IEC 62682 (MONCON)
// ----------------------------------------------------------------------------
// - Máximo 3 prioridades activas: P1 Crítica, P2 Alerta, P3 Precaución.
// - Agrupación por equipo MH para evitar avalanchas de alarmas.
// - Reconocimiento y supresión temporal (con motivo y vencimiento) guardados
//   en el nodo nuevo `moncon_alarmas_estado_v1`.
// ============================================================================

import { NIVELES_SEMAFORO } from './umbrales-norma.js?v=2026-12-26r30';

export const PATH_ALARMAS_ESTADO = 'alarmas_estado_v2';
export const PATH_ALARMAS_ESTADO_LEGACY = 'moncon_alarmas_estado_v1';

export const PRIORIDADES_ISA18 = {
  CRITICO:    { codigo: 'P1', nombre: 'Prioridad 1 · crítica',    orden: 1 },
  ALERTA:     { codigo: 'P2', nombre: 'Prioridad 2 · alerta',     orden: 2 },
  PRECAUCION: { codigo: 'P3', nombre: 'Prioridad 3 · precaución', orden: 3 }
};

export function construirIdAlarma(mh, tecnica = 'GENERAL') {
  const cleanMh = String(mh || '').trim().toUpperCase().replace(/[.#$\[\]\/]/g, '-');
  const cleanTec = String(tecnica || 'GENERAL').trim().toUpperCase().replace(/[.#$\[\]\/]/g, '-');
  return `${cleanMh}_${cleanTec}`;
}

/**
 * Id del reconocimiento por prioridad (2026-12-26): ISA-18.2 exige volver a
 * anunciar una alarma que sube de prioridad. Como el servidor solo guarda
 * quién y cuándo reconoció, la prioridad va en el id: un reconocimiento en P3
 * (`MH2704_CONSOLIDADA_P3`) no cubre la misma alarma cuando escala a P1.
 * La supresión temporal sigue en el id consolidado (`MH2704_CONSOLIDADA`).
 */
export function idReconocimientoAlarma(mh, nivel) {
  const pr = PRIORIDADES_ISA18[String(nivel || '').toUpperCase()];
  return construirIdAlarma(mh, `CONSOLIDADA_${pr ? pr.codigo : 'P3'}`);
}

function reconocimientoValido(st) {
  return Boolean(st && st.reconocidaPor && Number(st.reconocidaEn) > 0);
}

/**
 * Agrupa eventos anormales por equipo MH (anti-avalancha ISA-18.2) y aplica
 * estados de reconocimiento y supresión temporal vigentes.
 */
export function agruparAlarmasPorEquipo(eventos = [], estadosGuardados = {}, ahoraMs = Date.now()) {
  const porEquipo = new Map();

  for (const ev of eventos || []) {
    if (!ev || !ev.mh) continue;
    const nivel = String(ev.nivel || '').toUpperCase();
    if (!PRIORIDADES_ISA18[nivel]) continue; // Solo P1/P2/P3 (normal y sin dato no generan alarma)

    const mh = String(ev.mh).trim().toUpperCase();
    const peso = NIVELES_SEMAFORO[nivel].peso;
    const prev = porEquipo.get(mh);
    if (!prev) {
      porEquipo.set(mh, {
        id: construirIdAlarma(mh, 'CONSOLIDADA'),
        mh,
        area: ev.area || 'SIN ÁREA',
        nivel,
        prioridad: PRIORIDADES_ISA18[nivel],
        tecnicaPrincipal: ev.tecnica || 'Condición',
        norma: ev.norma || '',
        detallePrincipal: ev.detalle || '',
        puntosEnAlarma: 1,
        ultimoEventoMs: Number(ev.fechaMs) || 0,
        eventos: [ev]
      });
    } else {
      prev.puntosEnAlarma += 1;
      prev.eventos.push(ev);
      prev.ultimoEventoMs = Math.max(prev.ultimoEventoMs, Number(ev.fechaMs) || 0);
      if (peso > NIVELES_SEMAFORO[prev.nivel].peso) {
        prev.nivel = nivel;
        prev.prioridad = PRIORIDADES_ISA18[nivel];
        prev.tecnicaPrincipal = ev.tecnica || prev.tecnicaPrincipal;
        prev.norma = ev.norma || prev.norma;
        prev.detallePrincipal = ev.detalle || prev.detallePrincipal;
      }
    }
  }

  const activas = [];
  const suprimidas = [];

  for (const al of porEquipo.values()) {
    const st = estadosGuardados[al.id] || {};
    const suprimidaHasta = Number(st.suprimidaHasta || 0);
    const estaSuprimida = suprimidaHasta > ahoraMs && Boolean(st.motivoSupresion);
    // Reconocimiento que cubre la prioridad actual: el de la misma prioridad o
    // uno de prioridad más alta. Uno de prioridad más baja no la cubre (escaló).
    const ordenActual = al.prioridad.orden;
    let ack = null;
    let ackMenor = false;
    for (const [niv, pr] of Object.entries(PRIORIDADES_ISA18)) {
      const s = estadosGuardados[idReconocimientoAlarma(al.mh, niv)];
      if (!reconocimientoValido(s)) continue;
      if (pr.orden <= ordenActual) {
        if (!ack || Number(s.reconocidaEn) > Number(ack.reconocidaEn)) ack = s;
      } else ackMenor = true;
    }
    // Reconocimiento antiguo (sin prioridad en el id): no se sabe en qué
    // prioridad se hizo, así que no cubre una alarma crítica.
    if (!ack && reconocimientoValido(st)) {
      if (al.nivel !== 'CRITICO') ack = st;
      else ackMenor = true;
    }
    const reconocidaEn = ack ? Number(ack.reconocidaEn) : 0;
    // Idea de Alertmanager: un evento nuevo después del reconocimiento vuelve
    // a dejar la alarma sin reconocer (re-alarma), sin escribir nada en la base.
    const eventoNuevo = Boolean(ack) && al.ultimoEventoMs > reconocidaEn;
    const escalo = !ack && ackMenor;
    const reactivada = eventoNuevo || escalo;
    const reconocida = Boolean(ack) && !eventoNuevo;

    const enriched = {
      ...al,
      reconocida,
      reactivada,
      idReconocimiento: idReconocimientoAlarma(al.mh, al.nivel),
      subioPrioridad: escalo,
      reconocidaPor: ack ? ack.reconocidaPor || '' : '',
      reconocidaEn: ack ? ack.reconocidaEn || null : null,
      suprimida: estaSuprimida,
      suprimidaHasta: estaSuprimida ? suprimidaHasta : null,
      motivoSupresion: estaSuprimida ? String(st.motivoSupresion) : '',
      suprimidaPor: estaSuprimida ? String(st.suprimidaPor || '') : '',
      // Solo las críticas activas sin reconocer parpadean (ISA-18.2)
      debeParpadear: !estaSuprimida && al.nivel === 'CRITICO' && !reconocida
    };

    if (estaSuprimida) suprimidas.push(enriched);
    else activas.push(enriched);
  }

  activas.sort((a, b) => {
    if (a.prioridad.orden !== b.prioridad.orden) return a.prioridad.orden - b.prioridad.orden;
    if (a.reconocida !== b.reconocida) return a.reconocida ? 1 : -1;
    return a.mh.localeCompare(b.mh);
  });

  suprimidas.sort((a, b) => (a.suprimidaHasta || 0) - (b.suprimidaHasta || 0));

  return {
    activas,
    suprimidas,
    conteos: {
      totalActivas: activas.length,
      criticasSinReconocer: activas.filter((a) => a.nivel === 'CRITICO' && !a.reconocida).length,
      p1: activas.filter((a) => a.nivel === 'CRITICO').length,
      p2: activas.filter((a) => a.nivel === 'ALERTA').length,
      p3: activas.filter((a) => a.nivel === 'PRECAUCION').length,
      suprimidas: suprimidas.length
    }
  };
}

/** Texto corto de tiempo restante o transcurrido: "3 h", "2 d", "15 min". */
export function duracionCorta(ms) {
  const m = Math.max(0, Math.round(Math.abs(Number(ms) || 0) / 60000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h`;
  return `${Math.round(h / 24)} d`;
}
