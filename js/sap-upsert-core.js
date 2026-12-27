// @ts-check
// ============================================================================
// sap-upsert-core.js — Fila del Excel SAP → orden de sap_ordenes_v2 (PURO)
// ----------------------------------------------------------------------------
// Separa lo que TRAE el Excel (celda mapeada y no vacía) de lo derivado o
// manual (tipo de orden, área, adjunto, reprogramación). Una orden nueva se
// arma completa, con valores por defecto. En una orden que ya existe se
// compara solo lo que viene del Excel, derivado contra la orden GUARDADA en la
// base (no contra la ventana de 600 de la pantalla): una celda vacía nunca deja
// la orden en PENDIENTE ni borra el adjunto, el tipo manual o el área.
// Las funciones de negocio (clasificación, semana PMS, etc.) llegan en `deps`
// desde js/control-sap.js. No importa Firebase ni toca el DOM.
// ============================================================================

const vacio = (v) => v === undefined || v === null || String(v).replace(/[\s\u00a0]/g, '') === '';

/**
 * Campos que trae la fila (solo celdas mapeadas y no vacías), normalizados.
 * @param {(campo:string)=>any} getCell
 * @param {object} deps  { parseFlexibleDate, formatDateLocal, normalizeWeekCode, normalizeEstadoSAP, parseYesNo, extractTag }
 */
export function camposExcelSap(getCell, deps) {
  const out = {};
  const txt = (campo) => String(getCell(campo) == null ? '' : getCell(campo)).trim();
  out.numeroOrden = txt('numeroOrden').toUpperCase();
  const tag = deps.extractTag(getCell('tagEquipo'));
  if (tag) out.tagEquipo = tag;
  const aviso = txt('numeroAviso').toUpperCase();
  if (aviso) out.numeroAviso = aviso;
  const desc = txt('descripcionTrabajo');
  if (desc) out.descripcionTrabajo = desc;
  const fProg = deps.parseFlexibleDate(getCell('fechaProgramada'));
  if (fProg) { out.fechaProgramada = deps.formatDateLocal(fProg); out._fechaProgDate = fProg; }
  const fCre = deps.parseFlexibleDate(getCell('fechaCreacion'));
  if (fCre) { out.fechaCreacion = deps.formatDateLocal(fCre); out._fechaCreacDate = fCre; }
  const sem = getCell('semanaPlanificada');
  if (!vacio(sem)) out.semanaPlanificada = deps.normalizeWeekCode(sem);
  const plan = txt('planMantenimiento').toUpperCase();
  if (plan) out.planMantenimiento = plan;
  const clase = txt('tipoOrden').toUpperCase();
  if (clase) out.claseOrden = clase;
  const prio = txt('prioridad');
  if (prio) out.prioridad = prio;
  const estado = getCell('estadoSAP');
  if (!vacio(estado)) out.estadoSAP = deps.normalizeEstadoSAP(estado);
  const adj = getCell('tieneAdjunto');
  if (!vacio(adj)) out.tieneAdjunto = deps.parseYesNo(adj);
  const motivo = txt('motivoDesviacion');
  if (motivo) out.motivoDesviacion = motivo;
  const reprog = getCell('reprogramado');
  if (!vacio(reprog)) out.reprogramado = deps.parseYesNo(reprog);
  const area = txt('area');
  if (area) out.areaExcel = area;
  return out;
}

/**
 * Orden a guardar. `existing` = orden guardada (de la base) o null si es nueva.
 * Con `existing`, los campos que el Excel no trae quedan con el valor guardado
 * (o sin definir), nunca con un valor por defecto.
 * @param {object} excel  salida de camposExcelSap
 * @param {object|null} existing
 * @param {object} deps  { formatDateLocal, currentPmsCode, autoClassifySapOrder, extractArea, pmsWeekStartDate, ahora?, userName? }
 */
export function construirPayloadSap(excel, existing, deps) {
  const ex = existing && typeof existing === 'object' && Object.keys(existing).length ? existing : null;
  const pick = (campo) => (excel[campo] !== undefined ? excel[campo] : ((ex && ex[campo]) || ''));

  const numeroOrden = excel.numeroOrden || (ex && ex.numeroOrden) || '';
  const tagEquipo = pick('tagEquipo');
  const numeroAviso = pick('numeroAviso');
  const descripcionTrabajo = pick('descripcionTrabajo');
  const fechaCreacion = pick('fechaCreacion');
  let fechaProgramada = pick('fechaProgramada');

  let semanaPlanificada;
  if (excel.semanaPlanificada) semanaPlanificada = excel.semanaPlanificada;
  else if (excel._fechaProgDate) semanaPlanificada = deps.currentPmsCode(excel._fechaProgDate);
  else if (ex && ex.semanaPlanificada) semanaPlanificada = ex.semanaPlanificada;
  else if (excel._fechaCreacDate) semanaPlanificada = deps.currentPmsCode(excel._fechaCreacDate);
  else semanaPlanificada = deps.currentPmsCode();

  if (!fechaProgramada) {
    const inicio = deps.pmsWeekStartDate(semanaPlanificada);
    fechaProgramada = inicio ? deps.formatDateLocal(inicio) : '';
  }

  const planMantenimiento = pick('planMantenimiento');
  const claseOrden = pick('claseOrden');
  const prioridad = pick('prioridad');

  let tipoOrden;
  let clasificacionAuto = '';
  const tipoManual = Boolean(ex && ex.tipoManual);
  if (tipoManual && ex.tipoOrden) {
    tipoOrden = ex.tipoOrden;
    clasificacionAuto = ex.clasificacionAuto || 'Reclasificado manual';
  } else {
    const classified = deps.autoClassifySapOrder({
      numeroOrden, claseOrden, planMantenimiento, prioridad, descripcionTrabajo, fechaCreacion, semanaPlanificada
    });
    tipoOrden = classified.tipoOrden;
    clasificacionAuto = classified.motivoAuto;
  }

  const estadoSAP = excel.estadoSAP !== undefined
    ? excel.estadoSAP
    : ((ex && ex.estadoSAP) || (ex ? undefined : 'PENDIENTE'));

  // Marcas manuales: un adjunto marcado no se desmarca desde el Excel.
  let tieneAdjunto;
  if (ex && ex.tieneAdjunto) tieneAdjunto = true;
  else if (excel.tieneAdjunto !== undefined) tieneAdjunto = excel.tieneAdjunto;
  else tieneAdjunto = ex ? undefined : false;

  const motivoDesviacion = (ex && ex.motivoDesviacion) ? ex.motivoDesviacion : (excel.motivoDesviacion || '');

  let reprogramado;
  if (ex && typeof ex.reprogramado === 'boolean') reprogramado = ex.reprogramado;
  else if (excel.reprogramado !== undefined) reprogramado = excel.reprogramado;
  else reprogramado = ex ? undefined : false;
  // Si SAP la trae NOTI o CTEC, deja de estar en reprogramación.
  if (excel.estadoSAP === 'NOTI' || excel.estadoSAP === 'CTEC' || (!ex && (estadoSAP === 'NOTI' || estadoSAP === 'CTEC'))) {
    reprogramado = false;
  }

  const area = (ex && ex.area) ? ex.area : deps.extractArea(excel.areaExcel || '', tagEquipo);

  const payload = {
    numeroOrden,
    numeroAviso,
    tagEquipo,
    descripcionTrabajo,
    area,
    semanaPlanificada,
    fechaProgramada,
    fechaCreacion,
    planMantenimiento,
    claseOrden,
    prioridad,
    clasificacionAuto,
    // En una orden guardada sin la marca no se agrega un false que no vino del Excel.
    tipoManual: ex ? (ex.tipoManual === undefined ? undefined : tipoManual) : false,
    tipoOrden,
    estadoSAP,
    tieneAdjunto,
    motivoDesviacion,
    reprogramado,
    updatedAt: deps.ahora || Date.now(),
    updatedBy: deps.userName || ''
  };
  Object.keys(payload).forEach((k) => { if (payload[k] === undefined) delete payload[k]; });
  return payload;
}
