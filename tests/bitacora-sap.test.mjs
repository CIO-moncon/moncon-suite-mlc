// Bitácora diaria SAP (Control SAP › Reporte WhatsApp): OM + hallazgos + seguimientos
// realizados el día, todo el texto completo (sin «…» ni recortes), un bloque por
// equipo, un campo por línea, línea en blanco entre bloques y saltos del usuario.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoControlSapWa, textoDecisionSeguimiento, ordenarSeguimientosDia } from '../js/reportes-wa.js';
import { lineasLibres, campoWa, sinFormatoWa, planEnvioWa, WA_URL_MAX } from '../js/wa-texto.js';
import { ymdDe, hallazgosCreadosElDia, seguimientosHallazgosDelDia } from '../js/bitacora-sap-core.js';
import { problemasReporte } from './validar-reporte.mjs';

const P = 'Mina Los Colorados';
const LARGO = 'Se observa aumento sostenido de la velocidad RMS en el rodamiento lado acople del motor, con componentes a 1x y 2x de giro y bandas laterales alrededor de la frecuencia de engrane del reductor; se recomienda revisar alineamiento, torque de pernos de anclaje y estado de la grasa en la próxima detención programada, y medir nuevamente a los 7 días para confirmar la tendencia antes de emitir aviso.';
const sinProblemas = (t) => assert.deepEqual(problemasReporte(t, { whatsapp: true, lineasLargas: true }), [], t);

const HALL = [
  { id: 'h1', equipo: 'MH2704', area: 'Área 52', componente: 'Motor eléctrico', severidad: 'ALTA', fechaDeteccion: '2027-01-05', descripcion: `${LARGO}\nLínea 2: temperatura 78.5 °C en carcasa.\n\n\nLínea 3 con *asteriscos* y ~tildes~.`, accion: 'Revisar alineamiento.\nCambiar grasa.', aviso: '10456789' },
  { id: 'h2', equipo: 'MH3101', area: 'Área 31', componente: 'Polea cola', fechaDeteccion: '2026-12-10', estado: 'ACTIVO', freqDias: 7,
    seguimientos: [{ fecha: '2026-12-17', nota: 'Primer control' }, { fecha: '2027-01-05', nota: `${LARGO}\nSegunda línea de la nota.`, proximo: '2027-01-12' }] },
  { id: 'h3', equipo: 'MH1520', area: 'Área 15', componente: 'Reductor', fechaDeteccion: '2026-11-01', estado: 'ACTIVO', freqDias: 14,
    seguimientos: [{ fecha: '2027-01-05', nota: 'Control realizado sin observaciones nuevas; se reprograma el seguimiento.', proximo: '2027-01-19', auto: true }] },
  { id: 'h4', equipo: 'MH0911', area: 'Área 9', componente: 'Bomba', fechaDeteccion: '2026-10-01', estado: 'RESUELTO', fechaResuelto: '2027-01-05', notaCierre: 'Cambio de rodamiento en OM 4001229876.\nVibración normal post intervención.',
    seguimientos: [{ fecha: '2026-12-20', nota: 'Sigue alto' }] },
  { id: 'h5', equipo: 'MH9999', area: 'Área 1', fechaDeteccion: '2027-01-04', seguimientos: [{ fecha: '2027-01-04', nota: 'otro día' }] }
];

test('ymdDe: ISO, dd-mm-aaaa, dd/mm/aa y marca de tiempo', () => {
  assert.equal(ymdDe('2027-01-05T10:00:00'), '2027-01-05');
  assert.equal(ymdDe('5-1-2027'), '2027-01-05');
  assert.equal(ymdDe('05/01/27'), '2027-01-05');
  assert.equal(ymdDe(new Date(2027, 0, 5, 9).getTime()), '2027-01-05');
  assert.equal(ymdDe(''), '');
  assert.equal(ymdDe(null), '');
});

test('bitácora: filtra por el día del reporte', () => {
  assert.deepEqual(hallazgosCreadosElDia(HALL, '2027-01-05').map((h) => h.id), ['h1']);
  const segs = seguimientosHallazgosDelDia(HALL, '2027-01-05');
  assert.deepEqual(segs.map((s) => [s.mh, s.decision]), [['MH3101', ''], ['MH1520', 'MANTENER'], ['MH0911', 'CERRAR']]);
  assert.equal(segs[0].nota, `${LARGO}\nSegunda línea de la nota.`, 'la nota va completa, con su salto');
  assert.equal(segs[0].frecuenciaA, 7);
  assert.equal(seguimientosHallazgosDelDia(HALL, '2027-01-06').length, 0);
});

test('texto libre: completo, con sus saltos y sin formato de WhatsApp', () => {
  assert.deepEqual(lineasLibres('a<br>b\r\n\n\nc'), ['a', 'b', 'c']);
  assert.deepEqual(lineasLibres(null), []);
  assert.equal(sinFormatoWa('*x* ~y~ ```z```'), "∗x∗ ∼y∼ '''z'''");
  assert.deepEqual(campoWa('Nota', 'uno'), ['   Nota: uno']);
  assert.deepEqual(campoWa('Nota', 'uno\ndos'), ['   Nota:', '      uno', '      dos']);
  assert.deepEqual(campoWa('Nota', ''), []);
  const largo = 'x '.repeat(900).trim();
  assert.equal(campoWa('Nota', largo)[0], `   Nota: ${largo}`);
});

test('decisión del control', () => {
  assert.equal(textoDecisionSeguimiento({ decision: 'ACORTAR', frecuenciaDe: 14, frecuenciaA: 7 }), 'Acortar frecuencia: 14 → 7 días');
  assert.equal(textoDecisionSeguimiento({ decision: 'EXTENDER', frecuenciaDe: 7, frecuenciaA: 14 }), 'Extender frecuencia: 7 → 14 días');
  assert.equal(textoDecisionSeguimiento({ decision: 'MANTENER', frecuenciaA: 1 }), 'Mantener frecuencia (cada 1 día)');
  assert.equal(textoDecisionSeguimiento({ decision: 'CERRAR' }), 'Cerrar seguimiento');
  assert.equal(textoDecisionSeguimiento({}), '');
  assert.deepEqual(ordenarSeguimientosDia([{ mh: 'B', hora: 5 }, { mh: 'A' }, { mh: 'C', hora: 2 }]).map((s) => s.mh), ['C', 'B', 'A']);
});

test('bitácora completa: secciones, bloques separados y nada cortado', () => {
  const ymd = '2027-01-05';
  const modulo = [{
    mh: 'MH27204', area: 'Área 52', titulo: 'Reductor (aceite)', origen: 'Aviso TAG · A1 7,8 mm/s H LA',
    puntos: ['1H', '1V', '2H'], resultados: [{ punto: '1H', valor: 7.83, unidad: 'mm/s', nivel: 'A1' }, { punto: '1V', valor: 3.1, unidad: 'mm/s', nivel: 'NORMAL' }, { punto: '2H', valor: null }],
    tendencia: 'EMPEORA', nota: `${LARGO}\nSe deja registro fotográfico.`, decision: 'ACORTAR', frecuenciaDe: 14, frecuenciaA: 7,
    motivo: 'Cruza A1', proximo: '2027-01-12', por: 'F. Leiva', hora: 1
  }];
  const t = textoControlSapWa({
    planta: P, fecha: ymd, semana: 'PMS02-2027', alcanceHallazgos: 'DAY', kpis: {},
    ordenes: [
      { tagEquipo: 'MH2704', area: 'Área 52', numeroOrden: '3001', estadoSAP: 'NOTI', tieneAdjunto: true, descripcionTrabajo: LARGO },
      { tagEquipo: 'MH3101', area: 'Área 31', numeroOrden: '3002', estadoSAP: 'PENDIENTE', tieneAdjunto: false, descripcionTrabajo: 'Medición vibraciones', motivoDesviacion: 'Equipo detenido por operación.\nSe reprograma.' }
    ],
    hallazgos: hallazgosCreadosElDia(HALL, ymd),
    seguimientos: [...modulo, ...seguimientosHallazgosDelDia(HALL, ymd)]
  });
  sinProblemas(t);
  assert.doesNotMatch(t, /…/, 'sin elipsis');
  assert.equal(t.split(LARGO).length - 1, 4, 'el texto largo aparece completo en OM, hallazgo, seguimiento del módulo y del hallazgo');
  assert.match(t, /^\*Bitácora diaria SAP · Mina Los Colorados\*\n📅 05-01-2027 · Semana PMS02-2027/);
  for (const sec of ['✅ *Notificadas con anexo: 1*', '⏳ *Pendientes de regularizar: 1*', '🔎 *Hallazgos del día: 1*', '🟣 *Seguimientos realizados el 05-01-2027: 4*', '📊 *Avance del período*']) {
    assert.ok(t.includes(`\n\n${sec}\n`), `sección ${sec} con línea en blanco antes`);
  }
  // cada bloque de equipo empieza tras una línea en blanco
  t.split('\n').forEach((l, i, arr) => { if (l.startsWith('• *MH')) assert.equal(arr[i - 1], '', `línea en blanco antes de ${l}`); });
  // saltos del usuario conservados, con sangría
  assert.match(t, /   Motivo:\n      Equipo detenido por operación\.\n      Se reprograma\./);
  assert.match(t, /   Acción recomendada:\n      Revisar alineamiento\.\n      Cambiar grasa\./);
  assert.match(t, /      Línea 2: temperatura 78,5 °C en carcasa\.\n      Línea 3 con ∗asteriscos∗ y ∼tildes∼\./);
  // bloque del seguimiento del módulo: un campo por línea
  assert.match(t, /• \*MH27204\* · Área 52 · Reductor \(aceite\)\n   Origen: Aviso TAG · A1 7,8 mm\/s H LA\n   Puntos: 1H, 1V, 2H\n   Valores:\n      1H: 7,83 mm\/s \(A1\)\n      1V: 3,1 mm\/s \(Normal\)\n      2H: sin dato\n   Tendencia: Empeora\n   Observación:\n/);
  assert.match(t, /   Decisión: Acortar frecuencia: 14 → 7 días\n   Motivo: Cruza A1\n   Próximo control: 12-01-2027\n   Registró: F\. Leiva/);
  assert.match(t, /• \*MH1520\* · Área 15 · Reductor\n   Origen: Hallazgo · Reductor · detectado 01-11-2026\n   Observación: Control realizado sin observaciones nuevas; se reprograma el seguimiento\.\n   Decisión: Mantener frecuencia \(cada 14 días\)\n   Próximo control: 19-01-2027/);
  assert.match(t, /• \*MH0911\*[^\n]*\n   Origen: [^\n]*\n   Decisión: Cerrar seguimiento\n   Motivo:\n      Cambio de rodamiento en OM 4001229876\.\n      Vibración normal post intervención\./);
  assert.doesNotMatch(t.split('• *MH0911*')[1].split('\n\n')[0], /Próximo control/, 'un cierre no lleva próximo control');
  assert.doesNotMatch(t, /MH9999/, 'otro día no entra');
});

test('bitácora vacía: secciones con su leyenda', () => {
  const t = textoControlSapWa({ planta: P, fecha: '2027-01-05', kpis: {}, ordenes: [] });
  sinProblemas(t);
  assert.match(t, /Sin actividades registradas/);
  assert.match(t, /🟣 \*Seguimientos realizados el 05-01-2027: 0\*\nSin seguimientos registrados en la jornada\./);
});

test('envío a WhatsApp sin cortar: compartir, enlace o copiar', () => {
  assert.equal(planEnvioWa('hola', { puedeCompartir: true, movil: true }).modo, 'compartir');
  const corto = planEnvioWa('hola *mundo*');
  assert.equal(corto.modo, 'enlace');
  assert.equal(decodeURIComponent(corto.url.split('?text=')[1]), 'hola *mundo*');
  const largo = 'á'.repeat(WA_URL_MAX);
  const p = planEnvioWa(largo, { puedeCompartir: true, movil: false });
  assert.equal(p.modo, 'copiar');
  assert.equal(p.url, 'https://wa.me/');
});
