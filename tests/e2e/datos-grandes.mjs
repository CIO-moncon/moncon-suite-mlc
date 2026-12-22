// Datos de tamaño planta para medir velocidad (MEDIR=1 node tests/e2e/humo.mjs).
import { DATOS_PRUEBA } from './datos-prueba.mjs';
const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
const areas = ['AREA 49','AREA 50','AREA 51','AREA 52','AREA 53'];
const iso = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
d.activos_criticos = {}; d.equipos_resumen_v1 = {};
for (let i = 0; i < 400; i++) { const mh = 'MH' + (2000 + i); d.activos_criticos[mh] = { mh, area: areas[i % 5], descripcion: 'Equipo ' + i, criticidad: ['NORMAL','ALERTA','CRITICO','PRECAUCION'][i % 4] };
  d.equipos_resumen_v1[mh] = { mh, area: areas[i % 5], ultimaMedicion: iso(i % 40), ultimoNivel: 'NORMAL', actualizadoEn: Date.now() }; }
d.ciclos_registros_v2 = {};
for (let i = 0; i < 6000; i++) { const mh = 'MH' + (2000 + (i % 400)); const f = iso(i % 90); d.ciclos_registros_v2[`${mh}_${f}_${i}`] = { e: mh, equipo: mh, a: areas[i % 5], fp: f, fechaIso: f, fe: i % 7 ? f : '', r: i % 7 ? 1 : 0, tp: i % 9 ? 'Programada' : 'Emergente', ac: 'Medición vibraciones', om: String(31000000 + i), t: 'D', m: i % 7 ? '' : 'Equipo detenido', actualizadoEn: Date.now() - i * 1000 }; }
d.moncon_hallazgos_v4 = {};
for (let i = 0; i < 1500; i++) d.moncon_hallazgos_v4['h' + i] = { id: 'h' + i, equipo: 'MH' + (2000 + (i % 400)), area: areas[i % 5], criticidad: ['ALERTA','CRITICO','PRECAUCION'][i % 3], descripcion: 'Hallazgo ' + i, fecha: iso(i % 120), estado: i % 4 ? 'RESUELTO' : 'ACTIVO', tecnica: 'VIBRACION' };
d.sap_ordenes_v2 = {};
for (let i = 0; i < 3000; i++) d.sap_ordenes_v2['o' + i] = { numeroOrden: String(40000000 + i), tagEquipo: 'MH' + (2000 + (i % 400)), semanaPlanificada: `PMS${String(1 + (i % 52)).padStart(2,'0')}-2026`, descripcion: 'OM predictiva', estadoSistema: i % 3 ? 'NOTI CTEC' : 'LIB', actualizadoEn: Date.now() - i * 1000 };
export const DATOS_GRANDES = d;
