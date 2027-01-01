// @ts-check
// ============================================================================
// js/seguimientos-migracion-core.js — Migración de los seguimientos que ya
// existen al módulo «Seguimientos» (núcleo puro, sin DOM ni Firebase)
// ----------------------------------------------------------------------------
// planMigracion() arma la VISTA PREVIA y el parche; la página (solo
// administrador) la muestra en «Revisar migración» y escribe solo si la persona
// pulsa «Aplicar». Reglas:
//   - Idempotente: la llave de cada registro es fija y se salta si ya existe.
//       Hallazgo ACTIVO «En seguimiento» (o legado EN_SEGUIMIENTO) → HAL_<id>
//         (la MISMA llave que usa Hallazgos en vivo: no se duplica).
//       Intervención/emergente con seguimiento activo y no validado → MIG_I_<id>
//       Ciclo acotado a mano en Ciclos (sin hallazgo vinculado) → MIG_C_<MH>
//   - Solo escribe llaves NUEVAS {MH}/{llave}: nunca reemplaza un registro ni
//     toca el origen (hallazgos, intervenciones, configuración de Ciclos).
//   - Un ciclo acotado no se migra si el equipo ya tiene un seguimiento abierto
//     en el módulo (sería el mismo seguimiento dos veces).
// ============================================================================

import { crearSeguimiento, parcheAlta, idHallazgo, llaveSegura, mhValido, parcheSoloAgrega, TIPOS_ORIGEN } from './seguimientos-core.js?v=2027-01-01av1';
import { datosDeHallazgo } from './seguimientos-integracion-core.js?v=2027-01-01bv1';
import { estaEnSeguimiento, isoValido, normalizarFrecuencia, CICLO_ESTANDAR_DIAS } from './hallazgos-seguimiento.js?v=2027-01-01v1';
import { normalizarIntervencion } from './intervenciones-core.js?v=2026-12-30v3';

const txt = (v) => String(v == null ? '' : v).trim();
const listaDe = (v) => (Array.isArray(v) ? v : Object.values(v || {})).filter((x) => x && typeof x === 'object');
const ETIQUETA_FUENTE = Object.freeze({ hallazgo: 'Hallazgo', intervencion: 'Intervención', emergente: 'Emergente', ciclo: 'Ciclo acotado' });
export { ETIQUETA_FUENTE };

/** aaaa-mm-dd + n días (aritmética UTC, sin horario de verano). */
const masDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Llave de la migración de una intervención/emergente. */
export const llaveIntervencion = (id) => `MIG_I_${llaveSegura(id)}`;
/** Llave de la migración de un ciclo acotado a mano. */
export const llaveCiclo = (mh) => `MIG_C_${mhValido(mh)}`;

/** Ordena fechas aaaa-mm-dd de una lista de controles de hallazgo. */
function controlesDeHallazgo(h, ahora) {
  /** @type {Record<string, any>} */
  const out = {};
  listaDe(h.seguimientos).forEach((s, i) => {
    const fecha = isoValido(s.fecha);
    if (!fecha || !txt(s.nota)) return;
    const id = `CMIG${String(i).padStart(3, '0')}`;
    out[id] = { fecha, ts: ahora + i, fuente: 'hallazgo', resultados: [], decision: 'MANTENER', nota: txt(s.nota), por: txt(s.por), migrado: true };
  });
  return out;
}

/**
 * Plan de migración (vista previa + parche).
 * @param {{
 *   hallazgos?: any, intervenciones?: any, ciclosConfig?: any, existentes?: any,
 *   hoy: string, por?: string, ahora?: number,
 *   cicloEstandar?: (mh: string, area: string) => number
 * }} p
 *   hallazgos: mapa o lista de moncon_hallazgos_v4; intervenciones: {MH: {id: reg}};
 *   ciclosConfig: {MH: cfg} de moncon_ciclos_config_v3; existentes: {MH: {segId: seg}} del módulo.
 * @returns {{ items: any[], parche: Record<string, any>, resumen: { nuevos: number, existentes: number, omitidos: number, porFuente: Record<string, number> }, problemas: string[] }}
 */
export function planMigracion(p) {
  const hoy = isoValido(p && p.hoy);
  const ahora = Number(p && p.ahora) || Date.now();
  const por = txt(p && p.por);
  const existentes = (p && p.existentes && typeof p.existentes === 'object') ? p.existentes : {};
  const cicloEstandar = typeof (p && p.cicloEstandar) === 'function' ? p.cicloEstandar : () => CICLO_ESTANDAR_DIAS;
  const items = [];
  /** @type {Record<string, any>} */
  const parche = {};
  const existe = (mh, llave) => Boolean(existentes[mh] && existentes[mh][llave]);
  const abiertoEn = (mh) => Object.values(existentes[mh] || {}).some((s) => s && typeof s === 'object' && txt(s.estado) !== 'CERRADO');
  const nuevosPorMh = new Set();
  let n = 0;
  const ctx = () => ({ hoy, por, ahora: ahora + (n++) * 10, azar: 0.5 });
  const agregar = (item, seg) => {
    if (existe(item.mh, item.llave)) { items.push({ ...item, accion: 'existe', razon: 'Ya está en el módulo' }); return; }
    if (parche[`${item.mh}/${item.llave}`]) { items.push({ ...item, accion: 'omitido', razon: 'Repetido en el origen' }); return; }
    Object.assign(parche, parcheAlta(seg));
    nuevosPorMh.add(item.mh);
    items.push({ ...item, accion: 'nuevo', razon: '' });
  };

  // 1) Hallazgos ACTIVOS «En seguimiento» (marca a mano o legado EN_SEGUIMIENTO) → HAL_<id>
  listaDe(p && p.hallazgos).forEach((h) => {
    if (!estaEnSeguimiento(h)) return;
    const d = datosDeHallazgo(h);
    const base = { fuente: 'hallazgo', origenId: txt(h.id), mh: d.mh, llave: d.origen.hallazgoId ? idHallazgo(d.origen.hallazgoId) : '', titulo: d.titulo, frecuencia: d.frecuenciaDias, proximo: d.proximoControl };
    if (!d.mh || !d.origen.hallazgoId) { items.push({ ...base, accion: 'omitido', razon: !d.mh ? 'Sin MH válido' : 'Hallazgo sin id' }); return; }
    const { seg, errores } = crearSeguimiento({ ...d, id: base.llave }, ctx());
    if (errores.length) { items.push({ ...base, accion: 'omitido', razon: errores[0] }); return; }
    const ev = Object.keys(seg.eventos)[0];
    seg.eventos[ev] = { ...seg.eventos[ev], fecha: d.origen.fechaOrigen || hoy, motivoTexto: `Migrado desde Hallazgos. ${d.motivo}`.trim(), migrado: true };
    seg.controles = controlesDeHallazgo(h, ahora);
    seg.migradoDe = 'hallazgo';
    agregar(base, seg);
  });

  // 2) Intervenciones / emergentes con seguimiento activo y no validado → MIG_I_<id>
  Object.entries((p && p.intervenciones && typeof p.intervenciones === 'object') ? p.intervenciones : {}).forEach(([mhKey, porId]) => {
    if (!porId || typeof porId !== 'object') return;
    Object.entries(porId).forEach(([id, raw]) => {
      if (!raw || typeof raw !== 'object') return;
      const iv = normalizarIntervencion({ ...raw, mh: raw.mh || mhKey }, id);
      if (!iv.seguimiento.activo || iv.seguimiento.estado !== 'EN_SEGUIMIENTO') return;
      const mh = mhValido(iv.mh || mhKey);
      const esEmergente = iv.tipo === 'medicion_emergente';
      const puntosSeg = (raw.puntos && Array.isArray(raw.puntos.seguimiento)) ? raw.puntos.seguimiento : [];
      const nombres = puntosSeg.length ? puntosSeg.map(String) : (iv.componente ? iv.componente.split(',').map((x) => x.trim()).filter(Boolean) : []);
      const base = { fuente: esEmergente ? 'emergente' : 'intervencion', origenId: txt(iv.id || id), mh, llave: llaveIntervencion(iv.id || id), titulo: `${esEmergente ? 'Emergente' : 'Intervención'}${nombres.length ? ` · ${nombres.join(', ')}` : ''}`, frecuencia: 7, proximo: '' };
      if (!mh) { items.push({ ...base, accion: 'omitido', razon: 'Sin MH válido' }); return; }
      const { seg, errores } = crearSeguimiento({
        id: base.llave, mh, area: txt(raw.area), titulo: base.titulo,
        motivo: `${iv.nota}${iv.nota ? ' ' : ''}(${iv.seguimiento.meta} mediciones de seguimiento)`.trim(),
        origen: { tipo: base.fuente, intervencionId: txt(iv.id || id), om: iv.otSap, fechaOrigen: iv.fecha },
        puntos: nombres.map((x) => ({ nombre: x, fuente: 'intervencion', tecnica: iv.seguimiento.tecnica === 'aceite' ? 'aceite' : 'vibracion' })),
        // La medición de la intervención/emergente ya es el primer control: el siguiente va a 7 d de ella.
        frecuenciaDias: 7, inicio: iv.fecha || hoy, proximoControl: isoValido(iv.fecha) ? masDias(isoValido(iv.fecha), 7) : ''
      }, ctx());
      if (errores.length) { items.push({ ...base, accion: 'omitido', razon: errores[0] }); return; }
      const ev = Object.keys(seg.eventos)[0];
      seg.eventos[ev] = { ...seg.eventos[ev], fecha: iv.fecha || hoy, motivoTexto: `Migrado desde ${esEmergente ? 'la emergente' : 'la intervención'} del ${iv.fecha || 's/f'}`, migrado: true };
      seg.migradoDe = base.fuente;
      agregar({ ...base, proximo: seg.proximoControl }, seg);
    });
  });

  // 3) Ciclos acotados a mano (cycleDays ≠ estándar del área y sin hallazgo vinculado) → MIG_C_<MH>
  Object.entries((p && p.ciclosConfig && typeof p.ciclosConfig === 'object') ? p.ciclosConfig : {}).forEach(([mhKey, cfg]) => {
    if (!cfg || typeof cfg !== 'object') return;
    const mh = mhValido(mhKey);
    const dias = Number(cfg.cycleDays);
    if (!mh || !Number.isFinite(dias) || dias <= 0 || cfg.findingId || cfg.standby === true) return;
    const estandar = Number(cicloEstandar(mh, txt(cfg.areaReal || cfg.area))) || CICLO_ESTANDAR_DIAS;
    if (dias >= estandar) return; // solo los acortados: el módulo sigue equipos con control más frecuente
    const base = { fuente: 'ciclo', origenId: mh, mh, llave: llaveCiclo(mh), titulo: 'Ciclo acotado en Control de Ciclos', frecuencia: normalizarFrecuencia(dias), proximo: '' };
    if (!existe(mh, base.llave) && (abiertoEn(mh) || nuevosPorMh.has(mh))) { items.push({ ...base, accion: 'omitido', razon: 'El equipo ya tiene un seguimiento abierto' }); return; }
    const { seg, errores } = crearSeguimiento({
      id: base.llave, mh, area: txt(cfg.areaReal || cfg.area), titulo: base.titulo,
      motivo: txt(cfg.note) || `Ciclo de ${dias} días (estándar ${estandar} d) fijado en Control de Ciclos`,
      origen: { tipo: 'manual', detalle: `Ciclo ${dias} d en Control de Ciclos` },
      frecuenciaDias: dias, inicio: hoy
    }, ctx());
    if (errores.length) { items.push({ ...base, accion: 'omitido', razon: errores[0] }); return; }
    const ev = Object.keys(seg.eventos)[0];
    seg.eventos[ev] = { ...seg.eventos[ev], motivoTexto: `Migrado desde Control de Ciclos (ciclo ${dias} d). ${txt(cfg.note)}`.trim(), migrado: true };
    seg.migradoDe = 'ciclo';
    agregar({ ...base, proximo: seg.proximoControl }, seg);
  });

  const porFuente = /** @type {Record<string, number>} */ ({});
  items.filter((x) => x.accion === 'nuevo').forEach((x) => { porFuente[x.fuente] = (porFuente[x.fuente] || 0) + 1; });
  const problemas = parcheSoloAgrega(existentes, parche);
  return {
    items,
    parche: problemas.length ? {} : parche,
    resumen: { nuevos: items.filter((x) => x.accion === 'nuevo').length, existentes: items.filter((x) => x.accion === 'existe').length, omitidos: items.filter((x) => x.accion === 'omitido').length, porFuente },
    problemas
  };
}

/**
 * Antes de escribir: quita del parche lo que apareció en el módulo desde la vista
 * previa (otra persona o Hallazgos en vivo). Devuelve el parche seguro.
 * @param {Record<string, any>} parche @param {any} existentesAhora
 */
export function parcheSoloNuevas(parche, existentesAhora) {
  /** @type {Record<string, any>} */
  const out = {};
  Object.entries(parche || {}).forEach(([ruta, v]) => {
    const [mh, llave, resto] = ruta.split('/');
    if (resto !== undefined || !mh || !llave) return; // solo altas completas {MH}/{llave}
    if (existentesAhora && existentesAhora[mh] && existentesAhora[mh][llave]) return;
    out[ruta] = v;
  });
  return out;
}

/** Texto corto de un ítem para la lista de la vista previa. */
export function textoItemMigracion(x) {
  const f = ETIQUETA_FUENTE[/** @type {'hallazgo'|'intervencion'|'emergente'|'ciclo'} */ (x.fuente)] || TIPOS_ORIGEN[/** @type {keyof typeof TIPOS_ORIGEN} */ (x.fuente)] || x.fuente;
  const titulo = String(x.titulo || '');
  const fuente = titulo.toLowerCase().startsWith(String(f).toLowerCase()) ? '' : `${f} · `; // sin «Emergente · Emergente …»
  return `${x.mh || 's/MH'} · ${fuente}${titulo}${x.frecuencia ? ` · cada ${x.frecuencia} d` : ''}`;
}
