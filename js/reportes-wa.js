// ============================================================================
// js/reportes-wa.js — Textos para WhatsApp de Ciclos, Hallazgos, Control SAP y
// Centro 360° (módulo puro: sin DOM ni Firebase; se prueba con node --test).
// ----------------------------------------------------------------------------
// Cada módulo junta sus datos y llama a la función que arma el texto. Reglas
// comunes (js/wa-texto.js + js/formato-cl.js):
//   - cabecera *Título · Planta* y 📅 con fecha dd-mm-aaaa;
//   - un ítem por línea título (• *MH* · Área) y debajo, con sangría, 1 o 2 datos;
//   - números con coma decimal, valores vacíos con respaldo legible (nunca
//     "undefined"), negritas que siempre se cierran y tope "… y N más".
// ============================================================================

import { limpio, b, cerrar, plural, cortarEnPalabra, encabezadoWa, conTope, campoWa, lineasLibres, sinFormatoWa } from './wa-texto.js?v=2027-01-01v1';
import { fechaCL, pctCL, numCL, textoCL } from './formato-cl.js?v=2026-12-28c';
import { esHallazgoAbierto } from './umbrales-norma.js?v=2026-12-26r31';

const SANGRIA = '   ';
const ICONO_SEV = { CRITICA: '🔴', ALTA: '🟠', MEDIA: '🟡', BAJA: '🟢' };
const ETIQUETA_SEV = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };
const ORDEN_SEV = { CRITICA: 0, ALTA: 1, MEDIA: 2, BAJA: 3 };

const isoDe = (v) => {
  const f = fechaCL(v, '');
  return f ? f.split('-').reverse().join('-') : '';
};
const normSev = (s) => {
  const t = String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (t.startsWith('CRIT')) return 'CRITICA';
  if (t.startsWith('ALT')) return 'ALTA';
  if (t.startsWith('BAJ')) return 'BAJA';
  return t ? 'MEDIA' : 'MEDIA';
};
const dias = (n) => plural(Math.abs(Number(n)), 'día');

// ---------------------------------------------------------------------------
// Control de ciclos
// ---------------------------------------------------------------------------
/**
 * datos: { planta, fechaCorte, total, medidos, areasResumen:[{area,pctCumplimiento,medidos,pendientes,noMedidos}],
 *          seguimientos, proximos, vencidos, standBy:[{equipo}], tope }
 * ítems: { equipo, area, critico, cycleDays, effectiveLastDate, diasRestantes, nextDateStr, projectedPms, projectedDateStr, note }
 */
export function textoCiclosWa(datos = {}) {
  const tope = datos.tope || 20;
  const total = Number(datos.total) || 0;
  const medidos = Number(datos.medidos) || 0;
  const pct = total > 0 ? Math.round((medidos / total) * 100) : 0;
  const titulo = (e) => `• ${b(e.equipo, '*Sin equipo*')} · ${limpio(e.area, 'Sin área')}${e.critico ? ' 🔥' : ''}`;
  const semana = (e) => (limpio(e.projectedPms, '') ? ` · Semana ${limpio(e.projectedPms)}` : '');

  const L = [
    ...encabezadoWa('Control de ciclos', datos.planta, `Corte: ${fechaCL(datos.fechaCorte)}`),
    `✅ Cumplimiento del ciclo: ${b(`${pct}%`)} (${medidos} de ${plural(total, 'equipo')})`
  ];

  const areas = datos.areasResumen || [];
  if (areas.length) {
    L.push('', '📊 *Avance por área*');
    areas.forEach((a) => {
      const partes = [`${Number(a.medidos) || 0} ${Number(a.medidos) === 1 ? 'medido' : 'medidos'}`, `${Number(a.pendientes) || 0} ${Number(a.pendientes) === 1 ? 'pendiente' : 'pendientes'}`];
      if (Number(a.noMedidos)) partes.push(`${a.noMedidos} sin medir`);
      L.push(`• ${limpio(a.area, 'Sin área')}: ${b(`${Number(a.pctCumplimiento) || 0}%`)} · ${partes.join(' · ')}`);
    });
  }

  const seg = datos.seguimientos || [];
  L.push('', `🟣 *En seguimiento (ciclo personalizado): ${seg.length}*`);
  if (!seg.length) L.push('• Sin equipos con ciclo modificado.');
  L.push(...conTope(seg, tope, (e) => {
    const restan = Number.isFinite(Number(e.diasRestantes)) && e.diasRestantes !== null && e.diasRestantes !== ''
      ? (Number(e.diasRestantes) >= 0 ? `Restan ${dias(e.diasRestantes)}` : `${dias(e.diasRestantes)} de atraso`)
      : 'Sin fecha de vencimiento';
    const out = [titulo(e), `${SANGRIA}Ciclo ${plural(limpio(e.cycleDays, '—'), 'día')} · Última medición: ${fechaCL(e.effectiveLastDate, 'sin fecha')}`, `${SANGRIA}${restan}${semana(e)}`];
    if (limpio(e.note, '')) out.push(`${SANGRIA}Nota: ${cortarEnPalabra(e.note, 90)}`);
    return out;
  }));

  const prox = datos.proximos || [];
  L.push('', `🟡 *Vencen en 7 días o menos: ${prox.length}*`);
  L.push(...conTope(prox, tope, (e) => [titulo(e), `${SANGRIA}Vence en ${dias(e.diasRestantes)} (${fechaCL(e.nextDateStr, 'sin fecha')})${semana(e)}`]));

  const venc = datos.vencidos || [];
  L.push('', `🔴 *Vencidos (hasta 15 días): ${venc.length}*`);
  L.push(...conTope(venc, tope, (e) => {
    const reag = limpio(e.projectedPms, '') ? ` · Reagendar ${[fechaCL(e.projectedDateStr, ''), `(${limpio(e.projectedPms)})`].filter(Boolean).join(' ')}` : '';
    return [titulo(e), `${SANGRIA}${dias(e.diasRestantes)} de atraso${reag}`];
  }));

  const sb = datos.standBy || [];
  if (sb.length) {
    L.push('', `⚪ *Stand by / fuera de línea: ${sb.length}*`);
    if (sb.length > 10) L.push(`• ${sb.slice(0, 10).map((x) => limpio(x.equipo)).join(', ')} … y ${sb.length - 10} más`);
    else sb.forEach((x) => L.push(`• ${limpio(x.equipo)}`));
  }
  return cerrar(L);
}

// ---------------------------------------------------------------------------
// Hallazgos activos
// ---------------------------------------------------------------------------
/** Orden de severidad (crítica, alta, media) y luego por próximo seguimiento más cercano. */
export function ordenarHallazgosWa(lista = []) {
  return lista.slice().sort((a, b2) => (ORDEN_SEV[normSev(a.severidad)] - ORDEN_SEV[normSev(b2.severidad)])
    || (isoDe(a.proximoSeg) || '9999').localeCompare(isoDe(b2.proximoSeg) || '9999')
    || String(a.equipo || '').localeCompare(String(b2.equipo || '')));
}

/** datos: { planta, hoy (ISO), hallazgos } — sólo los abiertos (lista única de cerrados: umbrales-norma, igual que el índice y el PDF). */
export function textoHallazgosWa(datos = {}) {
  const hoyIso = isoDe(datos.hoy) || isoDe(new Date());
  const activos = ordenarHallazgosWa((datos.hallazgos || []).filter((f) => f && esHallazgoAbierto(f)));
  const criticos = activos.filter((f) => normSev(f.severidad) === 'CRITICA').length;
  const L = [
    ...encabezadoWa('Hallazgos activos', datos.planta, `${fechaCL(hoyIso)} · ${plural(activos.length, 'activo')}${criticos ? ` (${plural(criticos, 'crítico')})` : ''}`)
  ];
  if (!activos.length) L.push('', '✅ Sin hallazgos activos.');
  activos.forEach((f) => {
    const sev = normSev(f.severidad);
    const tituloComp = [limpio(f.componente, ''), limpio(f.modoFalla || f.tecnica, '')].filter(Boolean).join(' · ') || 'sin componente';
    const rec = limpio(f.accion || f.recomendacion, '');
    L.push('', `${ICONO_SEV[sev]} ${b(f.equipo, '*Sin equipo*')} · ${limpio(f.area, 'Sin área')} · ${ETIQUETA_SEV[sev]}`);
    L.push(`${SANGRIA}Título: ${tituloComp}`);
    L.push(`${SANGRIA}Análisis: ${cortarEnPalabra(textoCL(limpio(f.descripcion, 'sin análisis')), 220)}`);
    if (rec) L.push(`${SANGRIA}Recomendación: ${cortarEnPalabra(textoCL(rec), 180)}`);
    if (limpio(f.aviso, '')) L.push(`${SANGRIA}Aviso SAP: ${limpio(f.aviso)}`);
  });
  return cerrar(L);
}

// ---------------------------------------------------------------------------
// Reporte de Seguridad (Condiciones Inseguras)
// ---------------------------------------------------------------------------
const ICONO_RIESGO = { ALTO: '🔴', MEDIO: '🟠', BAJO: '🟡' };

/** rep: registro de moncon_seguridad_v1; planta opcional. */
export function textoSeguridadWa(rep = {}, planta = '') {
  const riesgoRaw = String(rep.riesgo || 'MEDIO').toUpperCase();
  const riesgo = ICONO_RIESGO[riesgoRaw] ? riesgoRaw : 'MEDIO';
  const fCl = fechaCL(rep.fecha, '');
  const fechaHora = [fCl, limpio(rep.hora, '')].filter(Boolean).join(' ');
  const areaLugar = [limpio(rep.area, 'Sin área'), limpio(rep.lugar, '')].filter(Boolean).join(' · ');
  const L = [
    ...encabezadoWa('Reporte de seguridad', planta, `${fechaHora ? `${fechaHora} · ` : ''}${ICONO_RIESGO[riesgo]} Riesgo ${riesgo}`),
    `• Área / lugar: ${b(areaLugar)}`,
    limpio(rep.equipo, '') ? `• Equipo cercano: ${limpio(rep.equipo)}` : null,
    limpio(rep.tipoCondicion, '') ? `• Título / condición: ${limpio(rep.tipoCondicion)}` : null,
    `• Análisis: ${textoCL(limpio(rep.descripcion, 'sin análisis'))}`,
    limpio(rep.accionInmediata, '') ? `• Recomendación / acción inmediata: ${textoCL(limpio(rep.accionInmediata))}` : null,
    limpio(rep.notaCierre, '') ? `• Cierre: ${textoCL(limpio(rep.notaCierre))}` : null
  ];
  return cerrar(L);
}

// ---------------------------------------------------------------------------
// Resumen diario de Control SAP — bitácora diaria
// ---------------------------------------------------------------------------
// Bitácora del día: OM SAP, hallazgos y seguimientos realizados. Todo lo escrito
// va COMPLETO (sin recortes ni «…»), un bloque por equipo, un campo por línea y
// una línea en blanco entre bloques; los textos de varias líneas conservan sus
// saltos (campoWa). Sin formato de WhatsApp dentro del texto libre.
const esCompleta = (o) => (o.estadoSAP === 'CTEC' || o.estadoSAP === 'NOTI') && !!o.tieneAdjunto;

function detallePendiente(o) {
  if (o.estadoSAP === 'PENDIENTE' && !o.tieneAdjunto) return 'Falta notificación y anexo';
  if (o.estadoSAP === 'PENDIENTE') return 'Falta notificación en SAP';
  return `${limpio(o.estadoSAP, 'Sin estado')} · Falta anexo`;
}

const ETIQUETA_DECISION = {
  MANTENER: 'Mantener frecuencia',
  ACORTAR: 'Acortar frecuencia',
  EXTENDER: 'Extender frecuencia',
  CERRAR: 'Cerrar seguimiento'
};
const ETIQUETA_NIVEL = { NORMAL: 'Normal', A1: 'A1', A2: 'A2', SIN_DATO: 'sin dato' };

/** Texto de la decisión de un control: «Acortar frecuencia: 14 → 7 días». */
export function textoDecisionSeguimiento(s = {}) {
  const d = String(s.decision || '').toUpperCase();
  const de = Number(s.frecuenciaDe);
  const a = Number(s.frecuenciaA);
  if (!ETIQUETA_DECISION[d]) return '';
  if ((d === 'ACORTAR' || d === 'EXTENDER') && de > 0 && a > 0) return `${ETIQUETA_DECISION[d]}: ${de} → ${plural(a, 'día')}`;
  if (d === 'MANTENER' && (a > 0 || de > 0)) return `${ETIQUETA_DECISION[d]} (cada ${plural(a || de, 'día')})`;
  return ETIQUETA_DECISION[d];
}

/** Bloque de un seguimiento realizado en el día (una línea por campo). */
function bloqueSeguimiento(s) {
  const mh = String(s.mh || s.equipo || '').toUpperCase();
  const cab = [limpio(s.area, 'Sin área'), limpio(s.titulo || s.componente, '')].filter(Boolean).map(sinFormatoWa).join(' · ');
  const L = [`• ${b(mh, '*Sin equipo*')} · ${cab}`];
  L.push(...campoWa('Origen', s.origen, SANGRIA));
  const puntos = (s.puntos || []).map((p) => limpio(typeof p === 'string' ? p : (p && (p.nombre || p.id)), '')).filter(Boolean);
  if (puntos.length) L.push(`${SANGRIA}Puntos: ${sinFormatoWa(puntos.join(', '))}`);
  const res = (s.resultados || []).filter((r) => r && (limpio(r.punto, '') || Number.isFinite(Number(r.valor))));
  if (res.length) {
    L.push(`${SANGRIA}Valores:`);
    res.forEach((r) => {
      const v = r.valor === null || r.valor === undefined || r.valor === '' || !Number.isFinite(Number(r.valor))
        ? 'sin dato' : `${numCL(Number(r.valor), 2)}${limpio(r.unidad, '') ? ` ${limpio(r.unidad)}` : ''}`;
      const nivel = ETIQUETA_NIVEL[String(r.nivel || '').toUpperCase()] || limpio(r.nivel, '');
      L.push(`${SANGRIA}${SANGRIA}${sinFormatoWa(limpio(r.punto, 'Punto'))}: ${v}${nivel && v !== 'sin dato' ? ` (${nivel})` : ''}`);
    });
  }
  if (limpio(s.tendencia, '')) L.push(`${SANGRIA}Tendencia: ${textoCL(limpio(s.tendencia)).toLowerCase().replace(/^./, (c) => c.toUpperCase())}`);
  L.push(...campoWa('Observación', s.nota, SANGRIA, textoCL));
  const dec = textoDecisionSeguimiento(s);
  if (dec) L.push(`${SANGRIA}Decisión: ${dec}`);
  else if (Number(s.frecuenciaA) > 0) L.push(`${SANGRIA}Frecuencia: cada ${plural(Number(s.frecuenciaA), 'día')}`);
  L.push(...campoWa('Motivo', s.motivo, SANGRIA, textoCL));
  if (limpio(s.om, '')) L.push(`${SANGRIA}OM: ${limpio(s.om)}`);
  if (String(s.decision || '').toUpperCase() !== 'CERRAR' && fechaCL(s.proximo, '')) L.push(`${SANGRIA}Próximo control: ${fechaCL(s.proximo)}`);
  if (limpio(s.por, '')) L.push(`${SANGRIA}Registró: ${sinFormatoWa(limpio(s.por))}`);
  return L;
}

/** Orden de la bitácora: hora de registro (si la hay), luego área y equipo. */
export function ordenarSeguimientosDia(lista = []) {
  return lista.slice().sort((x, y) => (Number(x.hora) || Number.MAX_SAFE_INTEGER) - (Number(y.hora) || Number.MAX_SAFE_INTEGER)
    || String(x.area || '').localeCompare(String(y.area || ''), 'es')
    || String(x.mh || '').localeCompare(String(y.mh || '')));
}

/**
 * datos: { planta, fecha (ISO), semana, ordenes (del día), hallazgos (del alcance), alcanceHallazgos: 'DAY'|'WEEK'|'ACTIVE',
 *          seguimientos (realizados el día): [{ mh, area, titulo, origen, puntos, resultados:[{punto,valor,unidad,nivel}],
 *                         tendencia, nota, decision, frecuenciaDe, frecuenciaA, motivo, om, proximo, por, hora }],
 *          kpis: { pmsTotal, pmsExec, adherenciaPct, consolidadoPct, consolidadoExec, emergentesExec, notifiedTotal,
 *                  adjuntosPct, withAttachment, withoutAttachment, ctecTotal, emergentesTotal, reprogTotal },
 *          compromiso: texto opcional para los pendientes }
 */
export function textoControlSapWa(datos = {}) {
  const ordenes = datos.ordenes || [];
  const completas = ordenes.filter(esCompleta);
  const pendientes = ordenes.filter((o) => !esCompleta(o));
  const segs = ordenarSeguimientosDia(datos.seguimientos || []);
  const k = datos.kpis || {};
  const semana = limpio(datos.semana, '');
  const L = [...encabezadoWa('Bitácora diaria SAP', datos.planta, `${fechaCL(datos.fecha)}${semana ? ` · Semana ${semana}` : ''}`)];

  const bloqueOm = (o, estado) => [
    '',
    `• ${b(o.tagEquipo, '*Sin equipo*')} · ${sinFormatoWa(limpio(o.area, 'Sin área'))}${o.tipoOrden === 'EMERGENTE' ? ' · ⚡ Emergente' : ''}`,
    `${SANGRIA}OM: ${limpio(o.numeroOrden, 'sin número')}${limpio(o.numeroAviso, '') ? ` · Aviso ${limpio(o.numeroAviso)}` : ''}`,
    ...campoWa('Trabajo', limpio(o.descripcionTrabajo, '') ? o.descripcionTrabajo : 'Actividad SAP', SANGRIA, textoCL),
    `${SANGRIA}Estado: ${estado}`,
    ...campoWa('Motivo', o.motivoDesviacion, SANGRIA, textoCL)
  ];

  if (!ordenes.length) {
    L.push('', 'Sin actividades registradas en Control SAP para esta jornada.');
  } else {
    L.push(`${plural(ordenes.length, 'actividad', 'actividades')} del día: ${completas.length} ${completas.length === 1 ? 'completa' : 'completas'} · ${pendientes.length} ${pendientes.length === 1 ? 'pendiente' : 'pendientes'}`);
    if (completas.length) {
      L.push('', `✅ *Notificadas con anexo: ${completas.length}*`);
      completas.forEach((o) => L.push(...bloqueOm(o, `${limpio(o.estadoSAP)} · con anexo`)));
    }
    if (pendientes.length) {
      const faltaNotif = pendientes.filter((o) => o.estadoSAP === 'PENDIENTE').length;
      const faltaAnexo = pendientes.length - faltaNotif;
      let motivo = 'notificación y/o anexo en SAP';
      if (faltaNotif && !faltaAnexo) motivo = 'notificación en SAP';
      else if (!faltaNotif && faltaAnexo) motivo = 'anexo técnico en SAP';
      L.push('', `⏳ *Pendientes de regularizar: ${pendientes.length}*`);
      L.push(pendientes.length === 1 ? `Queda 1 equipo pendiente de ${motivo}.` : `Quedan ${pendientes.length} equipos pendientes de ${motivo}.`);
      pendientes.forEach((o) => L.push(...bloqueOm(o, detallePendiente(o))));
      if (limpio(datos.compromiso, '')) L.push('', ...lineasLibres(datos.compromiso));
    }
  }

  const hall = datos.hallazgos || [];
  const tituloHall = datos.alcanceHallazgos === 'ACTIVE' ? 'Hallazgos activos' : (datos.alcanceHallazgos === 'WEEK' ? `Hallazgos de la semana${semana ? ` ${semana}` : ''}` : 'Hallazgos del día');
  L.push('', `🔎 *${tituloHall}: ${hall.length}*`);
  if (!hall.length) L.push(`Sin hallazgos registrados${datos.alcanceHallazgos === 'DAY' || !datos.alcanceHallazgos ? ` el ${fechaCL(datos.fecha)}` : ''}.`);
  ordenarHallazgosWa(hall).forEach((h) => {
    const sevRaw = h.severidad || h.criticidad;
    const sev = sevRaw ? ETIQUETA_SEV[normSev(sevRaw)] : '';
    const cab = [limpio(h.area, 'Planta'), limpio(h.componente, ''), sev].filter(Boolean).map(sinFormatoWa).join(' · ');
    L.push('', `• ${b(String(h.equipo || h.mh || '').toUpperCase(), '*Equipo*')} · ${cab}`);
    if (fechaCL(h.fechaDeteccion, '')) L.push(`${SANGRIA}Detectado: ${fechaCL(h.fechaDeteccion)}`);
    const tec = [limpio(h.tecnica, ''), limpio(h.modoFalla, '')].filter(Boolean).map(sinFormatoWa).join(' · ');
    if (tec) L.push(`${SANGRIA}Técnica / modo de falla: ${tec}`);
    const desc = [h.descripcion, h.hallazgo, h.detalle, h.titulo].find((v) => limpio(v, ''));
    L.push(...campoWa('Descripción', desc || 'Hallazgo registrado en terreno', SANGRIA, textoCL));
    L.push(...campoWa('Análisis técnico', h.analisisTecnico, SANGRIA, textoCL));
    L.push(...campoWa('Acción recomendada', h.accion || h.recomendacion, SANGRIA, textoCL));
    const aviso = limpio(h.aviso || h.numeroAviso || h.avisoSap, '');
    if (aviso) L.push(`${SANGRIA}Aviso SAP: ${sinFormatoWa(aviso)}`);
    if (h.enSeguimiento && Number(h.freqDias) > 0) L.push(`${SANGRIA}En seguimiento cada ${plural(Number(h.freqDias), 'día')}${fechaCL(h.proximoSeg, '') ? ` · próximo control ${fechaCL(h.proximoSeg)}` : ''}`);
  });

  L.push('', `🟣 *Seguimientos realizados el ${fechaCL(datos.fecha)}: ${segs.length}*`);
  if (datos.resumenSemanaSeg) L.push(`Seguimientos de la semana: ${Number(datos.resumenSemanaSeg.total) || 0} · sin OM: ${Number(datos.resumenSemanaSeg.sinOm) || 0}`);
  if (!segs.length) L.push('Sin seguimientos registrados en la jornada.');
  segs.forEach((s) => L.push('', ...bloqueSeguimiento(s)));

  const consolidado = k.consolidadoPct !== null && k.consolidadoPct !== undefined
    ? `${b(pctCL(k.consolidadoPct))} (${k.pmsExec || 0} prog. + ${k.emergentesExec || 0} emerg.)`
    : `${b(`${k.consolidadoExec || 0} OM`)}`;
  L.push(
    '',
    '📊 *Avance del período*',
    `• Adherencia programa: ${k.pmsTotal > 0 ? b(pctCL(k.adherenciaPct)) : 's/i'} (${k.pmsExec || 0} de ${k.pmsTotal || 0})`,
    `• Consolidado vs programa: ${consolidado}`,
    `• Adjuntos técnicos: ${k.notifiedTotal > 0 ? b(pctCL(k.adjuntosPct)) : 's/i'} (${k.withAttachment || 0} OK · ${k.withoutAttachment || 0} ${Number(k.withoutAttachment) === 1 ? 'pendiente' : 'pendientes'})`,
    `• Cierres CTEC: ${k.ctecTotal || 0}`,
    `• Emergentes: ${k.emergentesTotal || 0}`,
    `• Reprogramadas: ${k.reprogTotal || 0}`
  );
  return cerrar(L);
}

// ---------------------------------------------------------------------------
// Seguimientos (módulo) ligado a la semana PMS y a las OM SAP
// ---------------------------------------------------------------------------
/**
 * datos: { planta, semana:{codigo,inicio,fin}, corte (ISO), kpis:{activos,vencidos,semana,conOm,sinOm},
 *          vencidos:[{mh,area,titulo,frecuenciaDias,diasAtraso,ultimoControl,ultimoDetalle}],
 *          semanaItems:[{mh,area,titulo,proximoControl,oms:[{numeroOrden,tipoOrden,estadoSAP}]}],
 *          cambios:[{mh,de,a,motivo}], cerrados:[{mh,resultado,motivo,om}] }
 * Todo el texto va completo; un bloque por equipo con línea en blanco entre bloques.
 */
export function textoSeguimientosWa(datos = {}) {
  const sem = datos.semana || {};
  const k = datos.kpis || {};
  const L = [...encabezadoWa('Seguimientos', datos.planta, `Semana ${limpio(sem.codigo, 's/i')}${sem.inicio ? ` (${fechaCL(sem.inicio)} al ${fechaCL(sem.fin)})` : ''} · corte ${fechaCL(datos.corte)}`)];
  L.push(`🟣 Activos: ${b(String(k.activos || 0))} · vencidos: ${b(String(k.vencidos || 0))} · esta semana: ${b(String(k.semana || 0))} (${k.conOm || 0} con OM · ${k.sinOm || 0} sin OM)`);
  const cab = (x) => `• ${b(String(x.mh || '').toUpperCase(), '*Sin equipo*')} · ${[limpio(x.area, 'Sin área'), limpio(x.titulo, '')].filter(Boolean).map(sinFormatoWa).join(' · ')}`;

  const venc = datos.vencidos || [];
  L.push('', `🔴 *Vencidos: ${venc.length}*`);
  if (!venc.length) L.push('Sin seguimientos vencidos.');
  venc.forEach((x) => {
    L.push('', cab(x), `${SANGRIA}Frecuencia: cada ${plural(Number(x.frecuenciaDias) || 0, 'día')}`, `${SANGRIA}Vencido hace ${dias(x.diasAtraso)}`);
    if (fechaCL(x.ultimoControl, '')) L.push(`${SANGRIA}Último control: ${fechaCL(x.ultimoControl)}`);
    L.push(...campoWa('Último resultado', x.ultimoDetalle, SANGRIA, textoCL));
  });

  const items = datos.semanaItems || [];
  L.push('', `📆 *Controles de la semana: ${items.length}*`);
  if (!items.length) L.push('Sin controles programados en la semana.');
  items.forEach((x) => {
    L.push('', cab(x), `${SANGRIA}Vence: ${fechaCL(x.proximoControl)}`);
    const oms = x.oms || [];
    if (oms.length) oms.forEach((o) => L.push(`${SANGRIA}OM ${limpio(o.numeroOrden, 'sin número')} (${[limpio(o.tipoOrden, ''), limpio(o.estadoSAP, '')].filter(Boolean).join(' · ') || 's/i'})`));
    else L.push(`${SANGRIA}⚠ Sin OM en la semana: crear emergente o aviso`);
  });

  const cambios = datos.cambios || [];
  L.push('', `↕️ *Cambios de frecuencia (7 días): ${cambios.length}*`);
  if (!cambios.length) L.push('Sin cambios de frecuencia.');
  cambios.forEach((x) => { L.push('', `• ${b(String(x.mh || '').toUpperCase())} · ${Number(x.de) || '—'} → ${plural(Number(x.a) || 0, 'día')}`); L.push(...campoWa('Motivo', x.motivo, SANGRIA, textoCL)); });

  const cerr = datos.cerrados || [];
  L.push('', `✅ *Cerrados (7 días): ${cerr.length}*`);
  if (!cerr.length) L.push('Sin seguimientos cerrados.');
  cerr.forEach((x) => {
    L.push('', `• ${b(String(x.mh || '').toUpperCase())} · ${sinFormatoWa(limpio(x.resultado, 'Cerrado'))}${limpio(x.om, '') ? ` · OM ${limpio(x.om)}` : ''}`);
    L.push(...campoWa('Motivo', x.motivo, SANGRIA, textoCL));
  });
  return cerrar(L);
}

// ---------------------------------------------------------------------------
// Resumen 360° del equipo (Centro de Operaciones)
// ---------------------------------------------------------------------------
/**
 * datos: { mh, area, salud (número o null), estado, cicloDias, hallazgosActivos, sapPendientes, sapTotal,
 *          vibracion (mm/s), temperatura (°C), aceite: [{ nombre, valor, unidad }], textoVib, textoAceite,
 *          rul, decision: { titulo, confianza }, recomendaciones: [html o texto] }
 */
export function textoCentro360Wa(datos = {}) {
  const cabecera = (limpio(datos.planta, '') || datos.fecha)
    ? encabezadoWa(`Resumen 360° · ${limpio(datos.mh, 'Equipo')}`, datos.planta, datos.fecha ? fechaCL(datos.fecha, '') : '')
    : [b(`Resumen 360° · ${limpio(datos.mh, 'Equipo')}`)];
  const L = [...cabecera, `Área: ${limpio(datos.area, 'Sin área')}`];
  const salud = Number.isFinite(Number(datos.salud)) && datos.salud !== null && datos.salud !== '' ? `${b(`${Math.round(Number(datos.salud))}/100`)}` : b('Sin datos');
  L.push(`🩺 Salud integral: ${salud}${limpio(datos.estado, '') ? ` · ${limpio(datos.estado)}` : ''}`);
  if (datos.decision && limpio(datos.decision.titulo, '')) {
    L.push(`🧭 Decisión: ${b(datos.decision.titulo)}${limpio(datos.decision.confianza, '') ? ` · confianza ${limpio(datos.decision.confianza).toLowerCase()}` : ''}`);
  }
  L.push('');
  if (Number.isFinite(Number(datos.vibracion)) && datos.vibracion !== null && datos.vibracion !== '') L.push(`• Vibración máx.: ${numCL(datos.vibracion, 2)} mm/s`);
  else if (limpio(datos.textoVib, '')) L.push(`• Vibración: ${textoCL(limpio(datos.textoVib))}`);
  if (Number.isFinite(Number(datos.temperatura)) && datos.temperatura !== null && datos.temperatura !== '') L.push(`• Temperatura máx.: ${numCL(datos.temperatura, 1)} °C`);
  const aceite = (datos.aceite || []).filter((a) => a && limpio(a.nombre, ''));
  if (aceite.length) L.push(`• Aceite: ${aceite.map((a) => `${limpio(a.nombre)} ${numCL(a.valor, 1)}${a.unidad ? ` ${a.unidad}` : ''}`).join(' · ')}`);
  else if (limpio(datos.textoAceite, '')) L.push(`• Aceite: ${textoCL(limpio(datos.textoAceite))}`);
  if (limpio(datos.rul, '')) L.push(`• Vida remanente estimada: ${textoCL(limpio(datos.rul))}`);
  if (limpio(datos.cicloDias, '')) L.push(`• Ciclo de medición: ${plural(limpio(datos.cicloDias), 'día')}`);
  L.push(`• Hallazgos activos: ${Number(datos.hallazgosActivos) || 0}`);
  L.push(`• Órdenes SAP pendientes: ${Number(datos.sapPendientes) || 0} de ${Number(datos.sapTotal) || 0}`);
  const recs = (datos.recomendaciones || []).map((r) => textoCL(limpio(r, ''))).filter(Boolean);
  if (recs.length) {
    L.push('', '*Recomendaciones*');
    recs.forEach((r, i) => L.push(`${i + 1}. ${r}`));
  }
  return cerrar(L);
}

/** Separa "Fierro (Fe) ppm" en { nombre: 'Fierro (Fe)', unidad: 'ppm' } para poner la unidad después del número. */
export function separarUnidad(etiqueta) {
  const s = limpio(etiqueta, '');
  const m = s.match(/^(.*?)\s*\(?\b(ppm|cSt|mg KOH\/g|%|°C|mm\/s|ml\/100ml)\)?\s*$/i);
  return m && m[1] ? { nombre: m[1].trim(), unidad: m[2] } : { nombre: s, unidad: '' };
}
