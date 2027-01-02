// datos-volumen.mjs — datos sintéticos de volumen planta para medir bytes RTDB por página (bytes-rtdb.mjs).
// Parte de tests/e2e/datos-grandes.mjs (400 equipos, 6000 registros de ciclos, 1500 hallazgos, 3000 OM)
// y agrega: 12 meses de Mediciones TAG (26 registros por equipo, formato sections), 776 sensores Dynamox
// con 180 días de lecturas diarias (~140 mil), 3000 hallazgos (con fotos ya migradas: solo URLs de Cloudinary), 6000 OM, predicciones nocturnas y seguimientos.
import { DATOS_GRANDES } from './datos-grandes.mjs';

const DIA = 86400000;
const AHORA = Date.now();
const iso = (n) => new Date(AHORA - n * DIA).toISOString().slice(0, 10);
const areas = ['AREA 49', 'AREA 50', 'AREA 51', 'AREA 52', 'AREA 53'];
let semilla = 12345;
const rnd = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);

export const N_EQ = 400;
export const MHS = Array.from({ length: N_EQ }, (_, i) => 'MH' + (2000 + i));

function registroTag(mh, i, n, base, subida) {
  const v = (k) => +(base + k * 0.1 + subida * n + rnd() * 0.3).toFixed(2);
  return {
    id: `${mh}-r${n}`, fecha: iso((25 - n) * 14 + 1),
    sections: [
      { id: 'sec-pulleys', title: 'Registro vibraciones y temperaturas — pulleys / descansos',
        columns: [
          { key: 'item', group: '', label: 'N°', type: 'text' }, { key: 'elemento', group: '', label: 'Elemento', type: 'text' },
          { key: 'laVib', group: 'L/A (Der)', label: 'mm/s', type: 'vib' }, { key: 'lbVib', group: 'L/B (Izq)', label: 'mm/s', type: 'vib' },
          { key: 'laTemp', group: 'L/A (Der)', label: '°C', type: 'temp' }, { key: 'aviso', group: '', label: 'Aviso SAP', type: 'aviso' }],
        rows: [['1', 'Cabeza'], ['2', 'Cola'], ['3', 'Tensora']].map(([item, elemento], k) => ({ item, elemento, laVib: v(k), lbVib: v(k + 1), laTemp: 40 + k, aviso: '' })) },
      { id: 'sec-points', title: 'Registro por puntos — motor y reductor',
        columns: [{ key: 'componente', group: '', label: 'Componente', type: 'text' }, { key: 'punto', group: '', label: 'Punto', type: 'text' },
          { key: 'vib', group: '', label: 'Valor global (mm/s)', type: 'vib' }, { key: 'temp', group: '', label: 'Temp (°C)', type: 'temp' }],
        rows: [['Motor', 'M1H'], ['Motor', 'M2A'], ['Motor', 'M2V'], ['Reductor', 'G1H'], ['Reductor', 'G3V'], ['Reductor', 'G4A']].map(([componente, punto], k) => ({ componente, punto, vib: v(k), temp: 45 + k })) }
    ],
    points: [{ componente: 'Motor', punto: 'LA', vib: v(0), temp: 48 }, { componente: 'Reductor', punto: 'LB', vib: v(1), temp: 52 }]
  };
}

export function datosPlanta() {
  const d = JSON.parse(JSON.stringify(DATOS_GRANDES));
  d.moncon_mediciones_tag_v1 = {};
  MHS.forEach((mh, i) => {
    const o = {}; const base = 1 + (i % 7) * 0.3; const subida = i % 10 === 0 ? 0.15 : 0.01;
    for (let n = 0; n < 26; n++) o[`r${n}`] = registroTag(mh, i, n, base, subida);
    d.moncon_mediciones_tag_v1[mh] = o;
    d.activos_criticos[mh].descripcion = ['Correa transportadora', 'Bomba de pulpa', 'Harnero', 'Chancador'][i % 4] + ' ' + i;
  });
  d.moncon_sensores_dynamox_v1 = {}; d.dynamox_lecturas_v2 = {};
  for (let s = 0; s < 776; s++) {
    const id = 'DY' + s; const mh = MHS[s % N_EQ];
    d.moncon_sensores_dynamox_v1[id] = { idSensor: id, tagEquipo: mh, puntoMedicion: ['Motor LA', 'Motor LB', 'Reductor LA'][s % 3], fechaUltimaDescarga: iso(s % 9), estadoConexion: s % 11 ? 'ONLINE' : 'OFFLINE', bateria: 20 + (s % 80) + '%', gateway: 'GW' + (s % 12) };
    for (let k = 0; k < 180; k++) {
      const x = 1 + rnd() * 0.5 + (s % 13 === 0 ? k * 0.02 : 0);
      d.dynamox_lecturas_v2[`${id}_${k}`] = { idSensor: id, tagEquipo: mh, puntoMedicion: d.moncon_sensores_dynamox_v1[id].puntoMedicion, fechaHoraDescarga: iso(179 - k) + 'T08:00:00', fechaIso: iso(179 - k) + 'T08:00:00', metrica: 'velocidad', unidad: 'mm/s', ejeX: +x.toFixed(3), ejeY: +(x * 1.3).toFixed(3), ejeZ: +(x * 0.8).toFixed(3), rms: +(x * 1.3).toFixed(3), temperatura: 40 + rnd() * 5 };
    }
  }
  d.moncon_hallazgos_v4 = {};
  // Fotos con la forma que dejan Terreno/Hallazgos y «Revisar fotos» (solo URLs de Cloudinary,
  // miniatura w_400 por URL; nunca Base64): 1 de cada 3 con foto + 2 adjuntos (web) y
  // 1 de cada 10 con 3 fotos en media y adjuntos (Terreno).
  const cld = (i, k) => `https://res.cloudinary.com/bdxmtmit/image/upload/v17980${String(i).padStart(5, '0')}${k}/cpf_terreno_hallazgos/h${i}_${k}_a1b2c3d4e5.jpg`;
  const mini = (u) => u.replace('/upload/', '/upload/w_400,c_limit,q_auto,f_auto/');
  const adj = (i, n) => Array.from({ length: n }, (_, k) => ({ id: `img-${i}-${k}`, tipo: 'image', etiqueta: '', url: cld(i, k), thumbUrl: mini(cld(i, k)), mimeType: 'image/jpeg', sizeBytes: 98000 + k, durationSec: null }));
  const fotos = (i) => (i % 10 === 1 ? { foto: mini(cld(i, 0)), media: adj(i, 3), adjuntos: adj(i, 3), origen: 'pwa_terreno' } : (i % 3 === 0 ? { foto: mini(cld(i, 0)), adjuntos: adj(i, 2) } : {}));
  for (let i = 0; i < 3000; i++) d.moncon_hallazgos_v4['h' + i] = { id: 'h' + i, equipo: MHS[i % N_EQ], area: areas[i % 5], criticidad: ['ALERTA', 'CRITICO', 'PRECAUCION'][i % 3], descripcion: 'Hallazgo de prueba número ' + i + ' con holgura en base y desalineamiento', recomendacion: 'Revisar y corregir', fecha: iso(i % 365), estado: i % 4 ? 'RESUELTO' : 'ACTIVO', tecnica: ['VIBRACION', 'TERMOGRAFIA', 'ACEITE'][i % 3], componente: 'Motor', inspector: 'Técnico ' + (i % 8), ...fotos(i) };
  d.sap_ordenes_v2 = {};
  for (let i = 0; i < 6000; i++) d.sap_ordenes_v2['o' + i] = { numeroOrden: String(40000000 + i), tagEquipo: MHS[i % N_EQ], semanaPlanificada: `PMS${String(1 + (i % 52)).padStart(2, '0')}-2026`, descripcion: 'OM predictiva', estadoSistema: i % 3 ? 'NOTI CTEC' : 'LIB', fechaInicio: iso(i % 365), actualizadoEn: AHORA - i * 1000 };
  d.resultados_predictivos_v1 = {};
  MHS.forEach((mh, i) => { d.resultados_predictivos_v1[mh] = { mh, actualizadoEn: new Date(AHORA - 3 * 3600000).toISOString().replace(/\.\d+Z$/, 'Z'), rulUnidad: 'dias', rulDias: 40 + i, rulTendenciaFirme: i % 3 === 0, rulLimite: 4.5, rulP10: 22, rulP50: 35 + i, rulP90: 60 + i, rulModelo: 'exponencial', rulConfianza: 'media', probZonaD30d: 0.1, anomaliaScore: i % 20 ? 1 : 9.5, anomaliaDesde: iso(2), anomaliaVariables: ['rms'] }; });
  d.moncon_seguimientos_v1 = {};
  MHS.forEach((mh, i) => { if (i % 3 === 0) d.moncon_seguimientos_v1[mh] = { ['S-' + mh]: { id: 'S-' + mh, mh, estado: 'ACTIVO', titulo: 'Control', area: areas[i % 5], plan: { frecuenciaDias: 14 }, proximoControl: iso((i % 30) - 10), origen: { tipo: 'manual' }, creadoEn: AHORA - 40 * DIA } }; });
  d.moncon_ciclos_config_v3 = {};
  MHS.forEach((mh, i) => { d.moncon_ciclos_config_v3[mh] = { cycleDays: 28, ultimoCiclo: { fecha: iso(i % 40) } }; });
  d.moncon_paradas_v1 = { detenciones: {} };
  for (let i = 0; i < 800; i++) d.moncon_paradas_v1.detenciones['d' + i] = { mh: MHS[i % N_EQ], fecha: iso(i % 200), tipo: 'IMPREVISTA', horas: 1 + (i % 6), causa: 'Rodamiento' };
  return d;
}

export { AHORA, DIA, iso, MHS as LISTA_MH };
