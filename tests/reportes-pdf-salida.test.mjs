// Salidas de reporte PDF sin undefined, fechas ISO ni decimales con punto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { opcionesPdfHallazgos, filtrarParaPdf, prepararBoletinTremorHallazgos } from '../js/hallazgos-pdf-core.js';
import { celdaPdf } from '../js/pdf-report.js';
import { textosDe, problemasReporte } from './validar-reporte.mjs';

test('validador: detecta lo que no debe salir en un reporte', () => {
  assert.deepEqual(problemasReporte('26-12-2026 · 87,5% · 7,83 mm/s · 2026-S52 · OM 40012345'), []);
  assert.ok(problemasReporte('Fecha 2026-12-26').includes('fecha ISO'));
  assert.ok(problemasReporte('Emitido 26-12-26').includes('fecha dd-mm-aa'));
  assert.ok(problemasReporte('87.5%').includes('decimal con punto'));
  assert.ok(problemasReporte('(undefined)').includes('undefined/null/NaN'));
});

test('PDF de hallazgos: opciones sin undefined, fechas ISO ni decimales con punto', () => {
  const lista = [
    { id: 'a', equipo: 'MH-2210', area: 'Chancado Primario', componente: 'Rodamiento', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-20', proximoSeg: '2026-12-21', descripcion: 'Velocidad 7,8 mm/s' },
    { id: 'b', equipo: 'MH-1450', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-18' }
  ];
  const o = opcionesPdfHallazgos(filtrarParaPdf(lista, { periodo: 'todos' }), { hoy: '2026-12-26', sel: { periodo: 'todos' } });
  // Lo que el motor imprime pasa por celdaPdf (fechas sueltas → dd-mm-aaaa).
  const malos = textosDe({ title: o.title, subtitle: o.subtitle, meta: o.meta, kpis: o.kpis, sections: o.sections, status: o.status })
    .map((t) => celdaPdf(t)).flatMap((t) => problemasReporte(t).map((p) => `${p}: ${t}`));
  assert.deepEqual(malos, []);
});

test('PDF: ningún generador arma la fecha de emisión con año de 2 dígitos', () => {
  const malos = [];
  for (const f of fs.readdirSync('js').filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(`js/${f}`, 'utf8');
    if (!src.includes('generateCorporatePdf(') && f !== 'pdf-report.js' && f !== 'hallazgos-pdf-core.js') continue;
    // Funciones de exportación (nombre con Pdf/pdf/Report/Informe) no deben usar slice(-2) del año.
    for (const m of src.matchAll(/\n(?:async )?function (\w+)\([^]*?(?=\n(?:async )?function |\nexport |$)/g)) {
      if (/pdf|Pdf|PDF|Report|Informe|stamp/i.test(m[1]) && /getFullYear\(\)\)\.slice\(-2\)|y\.slice\(-2\)/.test(m[0])) malos.push(`${f}:${m[1]}`);
    }
  }
  assert.deepEqual(malos, []);
});

test('boletín Tremor A4: sin undefined, fechas ISO ni decimales con punto', () => {
  const lista = [
    { id: 'a', equipo: 'MH-2210', area: 'AR52', componente: 'Rodamiento', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-20', proximoSeg: '2026-12-21', descripcion: 'Velocidad 7.8 mm/s', seguimientos: [{ fecha: '2026-12-22', nota: 'Control 8.1 mm/s' }] },
    { id: 'b', equipo: 'MH-1450', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-18' }
  ];
  const bol = prepararBoletinTremorHallazgos(filtrarParaPdf(lista, { periodo: 'todos' }), { hoy: '2026-12-30', sel: { periodo: 'todos' } });
  const malos = textosDe({
    titulo: bol.titulo,
    subtitulo: bol.subtitulo,
    semanaPms: bol.semanaPms,
    periodoTexto: bol.periodoTexto,
    fechaEmisionCL: bol.fechaEmisionCL,
    distribucionSev: bol.distribucionSev,
    porArea: bol.porArea,
    grupos: bol.grupos
  }).map((t) => celdaPdf(t)).flatMap((t) => problemasReporte(t).map((p) => `${p}: ${t}`));
  assert.deepEqual(malos, []);
});
