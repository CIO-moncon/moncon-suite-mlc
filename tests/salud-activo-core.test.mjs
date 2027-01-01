// Índice de salud v2 (js/salud-activo-core.js): cada entrada resta lo que dice
// PROPUESTA §4.2, lleva fuente, motivo, fecha y enlace con ?mh=, y la suma de los
// puntos da el índice. Es informativo: no cambia estados ni alarmas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { construirSaludActivo, enlaceModulo, cicloDelEquipo, ultimaMedicionEquipo, omsPendientesEquipo, nivelInformeOm, textoPorQueSalud } from '../js/salud-activo-core.js';

const AHORA = Date.parse('2027-01-01T12:00:00-03:00');
const MH = 'MH2704';
const S = (f = {}, op = {}) => construirSaludActivo(MH, f, { ahora: AHORA, cicloEstandar: 28, ...op });
const factor = (r, clave) => r.factores.find((x) => x.clave === clave);
const suma = (r) => 100 + r.factores.reduce((a, x) => a + x.puntos, 0);
// Base sana: medido hace 5 días, vibración y aceite normales.
const BASE = {
  cicloCfg: { ultimoCiclo: { fecha: '2026-12-27' } },
  vibracion: { nivel: 'NORMAL', fecha: '2026-12-27', valor: 2.1, zona: 'Zona A ISO 20816', fuente: 'TAG' },
  aceite: { nivel: 'NORMAL', fecha: '2026-12-20' }
};

test('equipo sano: 100, sin factores, confianza con las fuentes vigentes', () => {
  const r = S({ ...BASE, seguimientos: {}, informesOm: [] });
  assert.equal(r.score, 100);
  assert.equal(r.banda, 'SALUDABLE');
  assert.deepEqual(r.factores, []);
  assert.equal(r.version, 2);
  assert.equal(r.confianza.nivel, 'alta');
  assert.equal(textoPorQueSalud(r), 'Ningún factor bajó el índice.');
});

test('vibración ISO: −35/−20/−10 con fuente TAG o Dynamox, fecha y enlace', () => {
  for (const [nivel, pts] of [['CRITICO', -35], ['ALERTA', -20], ['PRECAUCION', -10]]) {
    const r = S({ ...BASE, vibracion: { ...BASE.vibracion, nivel } });
    const f = factor(r, 'vibracion');
    assert.equal(f.puntos, pts, nivel);
    assert.equal(f.fuente, 'Mediciones TAG');
    assert.equal(f.fecha, '2026-12-27');
    assert.equal(f.enlace, './mediciones-tag.html?mh=MH2704');
    assert.match(f.motivo, /2,1 mm\/s/);
  }
  const dyn = factor(S({ ...BASE, vibracion: { ...BASE.vibracion, nivel: 'ALERTA', fuente: 'Dynamox' } }), 'vibracion');
  assert.equal(dyn.fuente, 'Sensores Dynamox');
  assert.equal(dyn.enlace, './sensores-dynamox.html?mh=MH2704');
});

test('Informe OM más reciente que la medición manda en la vibración (criticidadGlobal)', () => {
  const inf = [{ mh: MH, om: '400123', fechaInspeccion: '2026-12-30', criticidadGlobal: 'ALERTA' }];
  const r = S({ ...BASE, informesOm: inf });
  const f = factor(r, 'vibracion');
  assert.equal(f.puntos, -20);
  assert.equal(f.fuente, 'Informes OM');
  assert.equal(f.fecha, '2026-12-30');
  assert.equal(f.enlace, './informes-om.html?mh=MH2704&om=400123');
  // Uno más viejo que la medición no cambia nada.
  assert.equal(S({ ...BASE, informesOm: [{ ...inf[0], fechaInspeccion: '2026-12-01' }] }).score, 100);
  assert.equal(nivelInformeOm({ criticidadGlobal: 'CRITICO' }), 'CRITICO');
  assert.equal(nivelInformeOm({ criticidadGlobal: 'NORMAL' }), 'NORMAL');
});

test('aceite −25/−15/−8 y tendencia D7720 −5 solo con el nivel absoluto normal', () => {
  for (const [nivel, pts] of [['CRITICO', -25], ['ALERTA', -15], ['PRECAUCION', -8]]) {
    const f = factor(S({ ...BASE, aceite: { nivel, fecha: '2026-12-20', resumen: ['Fe=130'] } }), 'aceite');
    assert.equal(f.puntos, pts);
    assert.equal(f.enlace, './analisis-aceite.html?mh=MH2704');
    assert.equal(f.fecha, '2026-12-20');
  }
  const t = S({ ...BASE, aceiteTendencia: { nivel: 'ALERTA', fecha: '2026-12-20', razon: 'Fierro sobre su límite estadístico D7720' } });
  assert.equal(factor(t, 'tendenciaAceite').puntos, -5);
  assert.match(factor(t, 'tendenciaAceite').motivo, /D7720/);
  const conNivel = S({ ...BASE, aceite: { nivel: 'ALERTA', fecha: '2026-12-20' }, aceiteTendencia: { nivel: 'ALERTA' } });
  assert.equal(factor(conNivel, 'tendenciaAceite'), undefined, 'no se cuenta dos veces');
});

test('termografía solo si hay dato', () => {
  assert.equal(factor(S({ ...BASE }), 'termografia'), undefined);
  assert.equal(factor(S({ ...BASE, termografia: { nivel: 'ALERTA', fecha: '2026-12-28' } }), 'termografia').puntos, -15);
});

test('hallazgos abiertos por severidad (−10 crítico, −5 resto, tope −25), enlace al peor con ?mh= e id', () => {
  const h = [
    { id: 'H1', equipo: MH, severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-10' },
    { id: 'H2', equipo: MH, severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-15', componente: 'Rodamiento LA' },
    { id: 'H3', equipo: MH, severidad: 'CRITICA', estado: 'ATENDIDO', fechaDeteccion: '2026-12-20' }
  ];
  const r = S({ ...BASE, hallazgos: h });
  const f = factor(r, 'hallazgos');
  assert.equal(f.puntos, -15);
  assert.equal(f.enlace, './hallazgos.html?mh=MH2704&id=H2');
  assert.equal(f.fecha, '2026-12-15');
  assert.equal(r.banda, 'CRITICO', 'hallazgo crítico: el peor estado manda');
  const muchos = S({ ...BASE, hallazgos: Array.from({ length: 4 }, (_, i) => ({ id: `C${i}`, equipo: MH, severidad: 'CRITICA', estado: 'ACTIVO' })) });
  assert.equal(factor(muchos, 'hallazgos').puntos, -25);
});

test('detenciones imprevistas (−10 catastrófica, −5 imprevista, tope −15) con enlace a Paradas', () => {
  const r = S({ ...BASE, detenciones: [{ fecha: '2026-12-20', imprevista: true, catastrofica: true }, { fecha: '2026-12-22', tipo: 'IMPREVISTA' }, { fecha: '2026-12-23', tipo: 'PLANIFICADA' }] });
  const f = factor(r, 'detenciones');
  assert.equal(f.puntos, -15);
  assert.equal(f.fecha, '2026-12-22');
  assert.equal(f.enlace, './paradas.html?mh=MH2704');
});

test('días sin medir contra el ciclo real del equipo; sin fecha lo dice y no resta', () => {
  // 20 días sin medir: con el estándar 28 no resta; con ciclo acotado de 14 resta 6.
  const cfg = { ultimoCiclo: { fecha: '2026-12-12' } };
  assert.equal(factor(S({ ...BASE, cicloCfg: cfg }), 'ciclo'), undefined);
  const acotado = S({ ...BASE, cicloCfg: { ...cfg, cycleDays: 14 } });
  assert.equal(factor(acotado, 'ciclo').puntos, -6);
  assert.match(factor(acotado, 'ciclo').motivo, /sobre 14/);
  assert.equal(factor(acotado, 'ciclo').enlace, './ciclos.html?mh=MH2704');
  // Un área con ciclo de 90 días no penaliza a los 40.
  assert.equal(factor(S({ ...BASE, cicloCfg: { ultimoCiclo: { fecha: '2026-11-22' } } }, { cicloEstandar: 90 }), 'ciclo'), undefined);
  assert.equal(factor(S({ ...BASE, cicloCfg: { ultimoCiclo: { fecha: '2026-11-22' } } }), 'ciclo').puntos, -12);
  // Un seguimiento activo cada 7 d acorta el ciclo.
  const seg = { S1: { estado: 'ACTIVO', titulo: 'Vib LA', plan: { frecuenciaDias: 7 }, proximoControl: '2027-01-05' } };
  assert.equal(factor(S({ ...BASE, cicloCfg: cfg, seguimientos: seg }), 'ciclo').puntos, -13);
  // Sin fecha: aviso «sin fecha», 0 puntos (antes 30 días supuestos = −2).
  const sin = S({ ...BASE, cicloCfg: null });
  assert.equal(factor(sin, 'ciclo'), undefined);
  assert.equal(sin.ciclo.diasSinMedir, null);
  assert.ok(sin.avisos.some((a) => a.clave === 'ciclo' && /sin fecha/.test(a.motivo)));
});

test('regla OM: la última OM programada NOTI/CTEC cuenta como medición si es más reciente que la planilla', () => {
  const sap = [
    { numeroOrden: '400900', tagEquipo: MH, tipoOrden: 'PMS', estadoSAP: 'NOTI', fechaNotificacion: '2026-12-28' },
    { numeroOrden: '400901', tagEquipo: MH, tipoOrden: 'CORRECTIVO', estadoSAP: 'CTEC', fechaNotificacion: '2026-12-31' }
  ];
  const u = ultimaMedicionEquipo({ cicloCfg: { ultimoCiclo: { fecha: '2026-11-01' } }, sapOrders: sap, mh: MH });
  assert.deepEqual(u, { fecha: '2026-12-28', fuente: 'OM programada NOTI/CTEC', om: '400900' });
  const r = S({ ...BASE, cicloCfg: { ultimoCiclo: { fecha: '2026-11-01' } }, sapOrders: sap });
  assert.equal(factor(r, 'ciclo'), undefined, 'la correctiva no cierra ciclo, la PMS sí');
  assert.equal(r.ciclo.diasSinMedir, 4);
  // Un control registrado en un seguimiento del módulo también es una medición.
  const conControl = ultimaMedicionEquipo({ cicloCfg: { ultimoCiclo: { fecha: '2026-11-01' } }, sapOrders: [], mh: MH, seguimientos: [{ estado: 'ACTIVO', controles: { c1: { fecha: '2026-12-30' } } }] });
  assert.deepEqual(conControl, { fecha: '2026-12-30', fuente: 'control de seguimiento', om: '' });
});

test('seguimiento con control vencido −5 (tope −10); al día es aviso sin puntos', () => {
  const segs = {
    A: { estado: 'ACTIVO', titulo: 'Vib LA', plan: { frecuenciaDias: 7 }, proximoControl: '2026-12-25' },
    B: { estado: 'ACTIVO', titulo: 'Temp', plan: { frecuenciaDias: 14 }, proximoControl: '2026-12-30' },
    C: { estado: 'ACTIVO', titulo: 'Aceite', plan: { frecuenciaDias: 14 }, proximoControl: '2026-12-31' },
    D: { estado: 'ACTIVO', titulo: 'Al día', plan: { frecuenciaDias: 28 }, proximoControl: '2027-01-10' },
    E: { estado: 'CERRADO', titulo: 'Viejo', plan: { frecuenciaDias: 7 }, proximoControl: '2026-11-01' }
  };
  const r = S({ ...BASE, seguimientos: segs });
  const f = factor(r, 'seguimientos');
  assert.equal(f.puntos, -10);
  assert.equal(f.enlace, './seguimientos.html?mh=MH2704');
  assert.equal(f.fecha, '2026-12-25', 'el más atrasado primero');
  assert.match(f.motivo, /Vib LA: control 25-12-2026, 7 días de atraso/);
  assert.ok(r.avisos.some((a) => a.clave === 'seguimiento' && /Al día/.test(a.motivo)));
  assert.equal(factor(S({ ...BASE, seguimientos: { D: segs.D } }), 'seguimientos'), undefined);
});

test('OM vencidas (pendiente o reprogramada tras su semana PMS) −3 c/u, tope −9; en plazo es aviso', () => {
  const sap = [
    { numeroOrden: '1', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS50-2026' },
    { numeroOrden: '2', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS51-2026', reprogramado: true },
    { numeroOrden: '3', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS49-2026' },
    { numeroOrden: '4', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS48-2026' },
    // PMS52-2026 fusionada termina el 03-01-2027: todavía en plazo el 01-01-2027.
    { numeroOrden: '5', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS52-2026' },
    { numeroOrden: '6', tagEquipo: MH, estadoSAP: 'NOTI', semanaPlanificada: 'PMS40-2026' }
  ];
  const o = omsPendientesEquipo(sap, '2027-01-01');
  assert.deepEqual(o.vencidas.map((x) => x.om), ['4', '3', '1', '2']);
  assert.deepEqual(o.enPlazo.map((x) => x.om), ['5']);
  const r = S({ ...BASE, sapOrders: sap });
  const f = factor(r, 'omVencidas');
  assert.equal(f.puntos, -9);
  assert.equal(f.fuente, 'Control SAP');
  assert.equal(f.enlace, './control-sap.html?mh=MH2704&om=4');
  assert.ok(r.avisos.some((a) => a.clave === 'om' && /PMS52-2026/.test(a.motivo)));
});

test('RUL del nightly: P50 < 30 d −10, < 90 d −5; probZonaD30d ≥ 0,5 deja el índice en alerta', () => {
  const pred = (p50, prob) => ({ rulUnidad: 'dias', actualizadoEn: '2027-01-01T06:00:00Z', rulP10: Math.max(0, p50 - 5), rulP50: p50, rulP90: p50 + 20, probZonaD30d: prob, rulModelo: 'lineal' });
  const r20 = S({ ...BASE, prediccion: pred(20, 0.2) });
  assert.equal(factor(r20, 'rul').puntos, -10);
  assert.equal(factor(r20, 'rul').fecha, '2027-01-01');
  assert.equal(factor(r20, 'rul').enlace, './centro-operaciones.html?mh=MH2704#coRulSection');
  assert.equal(factor(S({ ...BASE, prediccion: pred(60, 0.1) }), 'rul').puntos, -5);
  assert.equal(factor(S({ ...BASE, prediccion: pred(200, 0) }), 'rul'), undefined);
  const zonaD = S({ ...BASE, prediccion: pred(60, 0.6) });
  assert.equal(zonaD.banda, 'ALERTA');
  assert.equal(zonaD.score, 74);
  assert.equal(factor(zonaD, 'peorEstado').fuente, 'RUL nocturno');
  // Corrida de más de 7 días: no cuenta.
  assert.equal(factor(S({ ...BASE, prediccion: { ...pred(10, 0.9), actualizadoEn: '2026-12-01T06:00:00Z' } }), 'rul'), undefined);
});

test('anomalía Dynamox vigente −5, −10 si ya cruza ISO B/C', () => {
  const pred = (cruza) => ({ actualizadoEn: '2027-01-01T06:00:00Z', anomaliaDesde: '2026-12-29', anomaliaScore: 4.2, anomaliaVariables: ['rms'], anomaliaDetalle: { cruzaIsoBC: cruza } });
  const a = factor(S({ ...BASE, prediccion: pred(false) }), 'anomalia');
  assert.equal(a.puntos, -5);
  assert.equal(a.fecha, '2026-12-29');
  assert.equal(a.enlace, './sensores-dynamox.html?mh=MH2704');
  assert.equal(factor(S({ ...BASE, prediccion: pred(true) }), 'anomalia').puntos, -10);
});

test('«Fuera de su grupo» y sensor sin descarga son avisos sin puntos', () => {
  const r = S({ ...BASE, grupo: { lineas: ['LA H 6,1 mm/s: 2,3 veces la mediana de su grupo'], fecha: '2026-12-27' }, sensoresDynamox: [{ idSensor: 'S1', fechaUltimaDescarga: '2026-11-01' }] });
  assert.equal(r.score, 100);
  assert.ok(r.avisos.some((a) => a.clave === 'grupo' && a.enlace === './mediciones-tag.html?mh=MH2704' && /informativo/.test(a.motivo)));
  assert.ok(r.avisos.some((a) => a.clave === 'dynamox'));
  assert.equal(r.confianza.fuentes.find((x) => x.fuente === 'Dynamox').vigente, false);
});

test('fuentes no consultadas (PanchItA sin seguimientos ni informes) quedan dichas en la confianza', () => {
  const r = S({ ...BASE });
  assert.equal(r.confianza.fuentes.find((x) => x.fuente === 'Seguimientos').detalle, 'no consultados');
  assert.equal(r.confianza.fuentes.find((x) => x.fuente === 'Informes OM').detalle, 'no consultados');
});

test('total: la suma de los puntos da el índice; cada factor tiene fuente, motivo, puntos, fecha y enlace con ?mh=', () => {
  const r = S({
    ...BASE,
    cicloCfg: { ultimoCiclo: { fecha: '2026-11-25' }, cycleDays: 28 },
    vibracion: { ...BASE.vibracion, nivel: 'PRECAUCION' },
    aceiteTendencia: { nivel: 'PRECAUCION', razon: 'Silicio sube' },
    hallazgos: [{ id: 'H1', equipo: MH, severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-10' }],
    seguimientos: { A: { estado: 'ACTIVO', titulo: 'Vib LA', plan: { frecuenciaDias: 28 }, proximoControl: '2026-12-28' } },
    sapOrders: [{ numeroOrden: '9', tagEquipo: MH, estadoSAP: 'PENDIENTE', semanaPlanificada: 'PMS50-2026' }],
    prediccion: { rulUnidad: 'dias', actualizadoEn: '2027-01-01T06:00:00Z', rulP10: 40, rulP50: 60, rulP90: 90, probZonaD30d: 0.1, anomaliaDesde: '2026-12-30', anomaliaDetalle: { cruzaIsoBC: false } }
  });
  // −10 vib −5 tendencia −5 hallazgo −9 ciclo (37 d sobre 28) −5 seguimiento −3 OM −5 RUL −5 anomalía = 53
  assert.equal(r.score, 53);
  assert.equal(suma(r), r.score, 'sin tope: la suma de los puntos es el índice');
  assert.equal(r.banda, 'ALERTA');
  for (const f of r.factores) {
    assert.ok(f.fuente && f.motivo && f.puntos < 0, f.clave);
    assert.match(f.enlace, /\?mh=MH2704/, f.clave);
    assert.match(f.fecha, /^\d{4}-\d{2}-\d{2}$/, f.clave);
  }
  assert.match(textoPorQueSalud(r), /Vibraciones −10: .*\(Mediciones TAG, 27-12-2026\)/);
  // Con tope del peor estado, el factor «El peor estado manda» completa la suma.
  const t = S({ ...BASE, vibracion: { ...BASE.vibracion, nivel: 'CRITICO' } });
  assert.equal(t.score, 49);
  assert.equal(suma(t), 49);
});

test('enlaceModulo y cicloDelEquipo', () => {
  assert.equal(enlaceModulo('hallazgos', { mh: 'MH2704', id: 'a b' }), './hallazgos.html?mh=MH2704&id=a+b');
  assert.equal(enlaceModulo('sap', { mh: 'MH2704', om: '400123' }), './control-sap.html?mh=MH2704&om=400123');
  assert.deepEqual(cicloDelEquipo({ cicloCfg: { cycleDays: 21 }, cicloEstandar: 28 }), { dias: 21, origen: 'ciclo acotado en Ciclos' });
  assert.deepEqual(cicloDelEquipo({ cicloCfg: null, cicloEstandar: 90 }), { dias: 90, origen: 'estándar del área' });
});
