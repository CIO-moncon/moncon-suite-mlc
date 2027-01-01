// Migración de los seguimientos existentes al módulo: vista previa, idempotente,
// solo llaves nuevas, misma llave HAL_<id> que Hallazgos en vivo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/seguimientos-migracion-core.js';
import * as S from '../js/seguimientos-core.js';
import { parcheDesdeHallazgo } from '../js/seguimientos-integracion-core.js';

const HOY = '2027-01-05';
const AHORA = Date.parse('2027-01-05T12:00:00Z');
const hallazgos = {
  h1: { id: 'h1', equipo: 'MH2704', area: 'AREA 52', componente: 'Motor', descripcion: 'Vibración alta', estado: 'ACTIVO', enSeguimiento: true, freqDias: 7, proximoSeg: '2027-01-08', fechaDeteccion: '2026-12-20',
    seguimientos: [{ fecha: '2026-12-27', nota: 'Sigue igual', proximo: '2027-01-03' }, { fecha: 'malo', nota: 'x' }, { fecha: '2027-01-01', nota: '' }] },
  h2: { id: 'h2', equipo: 'MH3101', area: 'AREA 31', componente: 'Polea', descripcion: 'Legado', estado: 'EN_SEGUIMIENTO', freqDias: 14, proximoSeg: '2027-01-10', fechaDeteccion: '2026-12-01' },
  h3: { id: 'h3', equipo: 'MH1520', descripcion: 'Abierto sin seguimiento', estado: 'ACTIVO' },
  h4: { id: 'h4', equipo: 'MH1521', descripcion: 'Cerrado', estado: 'RESUELTO', enSeguimiento: true },
  h5: { id: 'h5', equipo: 'PLANTA', descripcion: 'Sin MH', estado: 'ACTIVO', enSeguimiento: true }
};
const intervenciones = {
  MH9302: {
    EMG_1: { id: 'EMG_1', mh: 'MH9302', fecha: '2026-12-30', tipo: 'medicion_emergente', otSap: '20012345', nota: 'Alza en Motor LOA', puntos: { seguimiento: ['Motor LOA'] }, seguimiento: { activo: true, meta: 4, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' } },
    EMG_2: { id: 'EMG_2', mh: 'MH9302', fecha: '2026-11-30', tipo: 'medicion_emergente', seguimiento: { activo: true, meta: 4, estado: 'VALIDADO' } },
    INT_3: { id: 'INT_3', mh: 'MH9302', fecha: '2026-12-10', tipo: 'cambio_rodamiento', seguimiento: { activo: false } }
  }
};
const ciclosConfig = {
  MH4001: { cycleDays: 14, note: 'Pedido de operaciones' },
  MH4002: { cycleDays: 28 },
  MH4003: { cycleDays: 7, findingId: 'h9' },
  MH4004: { cycleDays: 7, standby: true },
  MH2704: { cycleDays: 7 },
  MH4005: { cycleDays: 60 },
  _ruf_rul: { x: 1 }
};
const plan = (existentes = {}) => M.planMigracion({ hallazgos, intervenciones, ciclosConfig, existentes, hoy: HOY, por: 'Admin', ahora: AHORA });

test('vista previa: hallazgos en seguimiento (marca y legado), emergente activa y ciclo acotado sin hallazgo', () => {
  const r = plan();
  const nuevos = r.items.filter((x) => x.accion === 'nuevo').map((x) => `${x.mh}/${x.llave}`).sort();
  assert.deepEqual(nuevos, ['MH2704/HAL_h1', 'MH3101/HAL_h2', 'MH4001/MIG_C_MH4001', 'MH9302/MIG_I_EMG_1']);
  assert.deepEqual(r.resumen, { nuevos: 4, existentes: 0, omitidos: 2, porFuente: { hallazgo: 2, emergente: 1, ciclo: 1 } });
  const om = r.items.filter((x) => x.accion === 'omitido').map((x) => `${x.mh || x.origenId}:${x.razon}`).sort();
  assert.deepEqual(om, ['MH2704:El equipo ya tiene un seguimiento abierto', 'h5:Sin MH válido']);
  assert.deepEqual(Object.keys(r.parche).sort(), nuevos, 'solo altas {MH}/{llave}');
  assert.deepEqual(r.problemas, []);
});

test('contenido migrado: plan, controles con la nota, evento CREADO con la fecha de origen', () => {
  const r = plan();
  const h1 = r.parche['MH2704/HAL_h1'];
  assert.equal(h1.plan.frecuenciaDias, 7);
  assert.equal(h1.proximoControl, '2027-01-08');
  assert.equal(h1.origen.hallazgoId, 'h1');
  assert.equal(h1.migradoDe, 'hallazgo');
  const ctrls = Object.values(h1.controles);
  assert.equal(ctrls.length, 1, 'solo los controles con fecha y nota');
  assert.deepEqual([ctrls[0].fecha, ctrls[0].nota, ctrls[0].fuente], ['2026-12-27', 'Sigue igual', 'hallazgo']);
  const ev = Object.values(h1.eventos)[0];
  assert.equal(ev.tipo, 'CREADO'); assert.equal(ev.fecha, '2026-12-20'); assert.match(ev.motivoTexto, /^Migrado desde Hallazgos/);
  const e1 = r.parche['MH9302/MIG_I_EMG_1'];
  assert.equal(e1.origen.tipo, 'emergente'); assert.equal(e1.origen.om, '20012345'); assert.equal(e1.origen.intervencionId, 'EMG_1');
  assert.deepEqual(e1.puntos.map((p) => p.nombre), ['Motor LOA']);
  assert.match(e1.motivo, /4 mediciones de seguimiento/);
  assert.equal(e1.proximoControl, '2027-01-06', 'la medición emergente del 30-12 es el primer control: el siguiente va a 7 d');
  const c1 = r.parche['MH4001/MIG_C_MH4001'];
  assert.equal(c1.plan.frecuenciaDias, 14); assert.equal(c1.motivo, 'Pedido de operaciones'); assert.equal(c1.origen.tipo, 'manual');
  Object.values(r.parche).forEach((s) => assert.deepEqual(S.validarSeguimiento(s), []));
});

test('idempotente: aplicada la migración, la segunda vista previa no trae nada nuevo', () => {
  const r1 = plan();
  const existentes = {};
  Object.entries(r1.parche).forEach(([k, v]) => { const [mh, id] = k.split('/'); existentes[mh] = existentes[mh] || {}; existentes[mh][id] = v; });
  const r2 = plan(existentes);
  assert.equal(r2.resumen.nuevos, 0);
  assert.equal(r2.resumen.existentes, 4);
  assert.deepEqual(r2.parche, {});
});

test('misma llave que Hallazgos en vivo: un HAL_<id> ya creado no se duplica ni se pisa', () => {
  const vivo = parcheDesdeHallazgo(hallazgos.h1, null, { hoy: HOY, por: 'X', ahora: AHORA }).parche['MH2704/HAL_h1'];
  const r = plan({ MH2704: { HAL_h1: vivo } });
  assert.equal(r.items.find((x) => x.llave === 'HAL_h1').accion, 'existe');
  assert.ok(!('MH2704/HAL_h1' in r.parche));
});

test('ciclo acotado: usa el estándar del área y no migra si el equipo ya tiene un seguimiento abierto', () => {
  const r = M.planMigracion({ ciclosConfig: { MH4001: { cycleDays: 60, areaReal: 'AREA 90' } }, hoy: HOY, ahora: AHORA, cicloEstandar: (mh, area) => (area === 'AREA 90' ? 90 : 28) });
  assert.equal(r.resumen.nuevos, 1);
  const r2 = M.planMigracion({ ciclosConfig: { MH4001: { cycleDays: 14 } }, existentes: { MH4001: { SEG_X: { estado: 'ACTIVO' } } }, hoy: HOY, ahora: AHORA });
  assert.equal(r2.resumen.nuevos, 0);
  assert.equal(r2.items[0].razon, 'El equipo ya tiene un seguimiento abierto');
  const r3 = M.planMigracion({ ciclosConfig: { MH4001: { cycleDays: 14 } }, existentes: { MH4001: { SEG_X: { estado: 'CERRADO' } } }, hoy: HOY, ahora: AHORA });
  assert.equal(r3.resumen.nuevos, 1, 'uno cerrado no impide migrar');
});

test('antes de escribir: parcheSoloNuevas quita lo que apareció y todo lo que no sea un alta completa', () => {
  const r = plan();
  const seguro = M.parcheSoloNuevas({ ...r.parche, 'MH2704/HAL_h1/estado': 'X' }, { MH3101: { HAL_h2: { estado: 'ACTIVO' } } });
  assert.deepEqual(Object.keys(seguro).sort(), ['MH2704/HAL_h1', 'MH4001/MIG_C_MH4001', 'MH9302/MIG_I_EMG_1']);
});

test('texto de la lista de vista previa', () => {
  assert.equal(M.textoItemMigracion({ mh: 'MH2704', fuente: 'hallazgo', titulo: 'Motor', frecuencia: 7 }), 'MH2704 · Hallazgo · Motor · cada 7 d');
  assert.equal(M.textoItemMigracion({ mh: '', fuente: 'ciclo', titulo: 'x' }), 's/MH · Ciclo acotado · x');
  // El título de intervenciones/emergentes ya empieza con la fuente: no se repite («Emergente · Emergente …»).
  assert.equal(M.textoItemMigracion({ mh: 'MH9302', fuente: 'emergente', titulo: 'Emergente · Motor LOA', frecuencia: 7 }), 'MH9302 · Emergente · Motor LOA · cada 7 d');
  assert.equal(M.textoItemMigracion({ mh: 'MH4001', fuente: 'intervencion', titulo: 'Intervención · Bomba LA', frecuencia: 7 }), 'MH4001 · Intervención · Bomba LA · cada 7 d');
  assert.equal(M.textoItemMigracion({ mh: 'MH4001', fuente: 'ciclo', titulo: 'Ciclo acotado en Control de Ciclos', frecuencia: 14 }), 'MH4001 · Ciclo acotado en Control de Ciclos · cada 14 d');
});
