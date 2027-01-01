// ============================================================================
// datos-salud.mjs — Muestra para el índice de salud v2 (salud-activo-core) con
// el Firebase falso: equipos con cada fuente nueva del índice.
// ----------------------------------------------------------------------------
// - MH2704: DATOS_RESULTADOS (vibración en alza, Dynamox, RUL y anomalía del
//   nightly, detenciones, hallazgo crítico) + seguimiento con control vencido,
//   OM vencida, 34 días sin medir e Informe OM antiguo: varios descuentos.
// - MH2501: sin fecha de medición (antes restaba 30 días supuestos).
// - MH2710: ciclo acotado a 14 d y 20 días sin medir.
// - MH2711: dos OM vencidas y un seguimiento vencido, técnicas normales.
// - MH2712: RUL P50 20 d con 60 % de zona D en 30 días.
// - MH2713: Informe OM en ALERTA más reciente que la medición TAG normal.
// ============================================================================
import { DATOS_RESULTADOS } from './resultados-vista.mjs';
import { calcularSemanaPms } from '../../js/semana-pms.js';

const DIA = 86400000;
const iso = (n) => new Date(Date.now() - n * DIA).toISOString().slice(0, 10);
const semana = (n) => calcularSemanaPms(iso(n)).code;
const tagNormal = (dias) => Object.fromEntries(dias.map((n, i) => [`r${i}`, { fecha: iso(n), points: [{ componente: 'Motor', punto: 'LA', vib: 1.4 + i * 0.05, temp: 38 }, { componente: 'Reductor', punto: 'LB', vib: 1.2, temp: 40 }] }]));
const seg = (mh, titulo, frec, proximoN) => ({ id: `S-${mh}`, mh, estado: 'ACTIVO', titulo, area: 'AREA 52', plan: { frecuenciaDias: frec }, proximoControl: iso(proximoN), origen: { tipo: 'manual' }, creadoEn: Date.now() - 40 * DIA });

export function datosSalud() {
  const d = JSON.parse(JSON.stringify(DATOS_RESULTADOS));
  Object.assign(d.activos_criticos, {
    MH2710: { mh: 'MH2710', area: 'AREA 52', descripcion: 'Bomba de pulpa 2710', criticidad: 'NORMAL' },
    MH2711: { mh: 'MH2711', area: 'AREA 52', descripcion: 'Correa 2711', criticidad: 'NORMAL' },
    MH2712: { mh: 'MH2712', area: 'AREA 52', descripcion: 'Harnero 2712', criticidad: 'CRITICO' },
    MH2713: { mh: 'MH2713', area: 'AREA 52', descripcion: 'Chancador 2713', criticidad: 'NORMAL' }
  });
  d.moncon_mediciones_tag_v1 = {
    ...d.moncon_mediciones_tag_v1,
    MH2710: tagNormal([60, 20]),
    MH2711: tagNormal([40, 5]),
    MH2712: tagNormal([50, 3]),
    MH2713: tagNormal([45, 15])
  };
  d.moncon_ciclos_config_v3 = {
    MH2704: { cycleDays: 28, ultimoCiclo: { fecha: iso(34) } },
    MH2710: { cycleDays: 14, ultimoCiclo: { fecha: iso(20) }, note: 'Ciclo acotado por seguimiento' },
    MH2711: { ultimoCiclo: { fecha: iso(5) } },
    MH2712: { ultimoCiclo: { fecha: iso(3) } },
    MH2713: { ultimoCiclo: { fecha: iso(15) } }
  };
  d.moncon_fichas_equipo_v1 = {
    seguimientos: {
      MH2704: { 'S-MH2704': seg('MH2704', 'Vibración Motor LA', 7, 6) },
      MH2711: { 'S-MH2711': seg('MH2711', 'Temperatura reductor', 14, 3) }
    }
  };
  d.sap_ordenes_v2 = {
    o1: { numeroOrden: '400777', tagEquipo: 'MH2704', estadoSAP: 'PENDIENTE', semanaPlanificada: semana(21), tipoOrden: 'PMS_PROGRAMADO', descripcionTrabajo: 'Medición vibraciones' },
    o2: { numeroOrden: '400801', tagEquipo: 'MH2711', estadoSAP: 'PENDIENTE', semanaPlanificada: semana(28), tipoOrden: 'PMS_PROGRAMADO', descripcionTrabajo: 'Medición vibraciones' },
    o3: { numeroOrden: '400802', tagEquipo: 'MH2711', estadoSAP: 'PENDIENTE', semanaPlanificada: semana(14), tipoOrden: 'PMS_PROGRAMADO', reprogramado: true, descripcionTrabajo: 'Análisis de aceite' }
  };
  d.historial_informes = {
    i1: { mh: 'MH2704', om: '400700', fechaInspeccion: iso(60), criticidadGlobal: 'ALERTA', timestamp: Date.now() - 60 * DIA },
    i2: { mh: 'MH2713', om: '400900', fechaInspeccion: iso(4), criticidadGlobal: 'ALERTA', timestamp: Date.now() - 4 * DIA }
  };
  d.resultados_predictivos_v1.MH2712 = {
    mh: 'MH2712', actualizadoEn: new Date(Date.now() - 3 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z'), rulUnidad: 'dias',
    rulP10: 12, rulP50: 20, rulP90: 45, rulModelo: 'lineal', rulConfianza: 'media', probZonaD30d: 0.6
  };
  return d;
}

export const MUESTRA_SALUD = ['MH2704', 'MH2501', 'MH2710', 'MH2711', 'MH2712', 'MH2713'];
