// PDF de hallazgos: selección por período/estado/severidad y estructura común.
import test from 'node:test';
import assert from 'node:assert/strict';
import { semanaDe, rangoPeriodo, filtrarParaPdf, opcionesPdfHallazgos } from '../js/hallazgos-pdf-core.js';
import { colorCssARgb, paletaDesdePagina } from '../js/pdf-report.js';

const H = [
  { id: 'a', equipo: 'MH2702', area: 'AR50', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-21', proximoSeg: '2026-12-20', descripcion: 'Fisura', accion: 'Cambiar' },
  { id: 'b', equipo: 'MH3323', area: 'AR82', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-16', proximoSeg: '2026-12-30' },
  { id: 'c', equipo: 'MH3304', area: 'AR52', severidad: 'MEDIA', estado: 'RESUELTO', fechaDeteccion: '2026-12-14', fechaResuelto: '2026-12-18', notaCierre: 'OK' },
  { id: 'd', equipo: 'MH3306', area: 'AR52', severidad: 'ALTA', estado: 'DESCARTADO', fechaDeteccion: '2026-12-21' },
  { id: 'e', equipo: 'MH3307', area: 'AR52', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '' }
];

test('la semana es la semana PMS (lunes a domingo, con la fusión PMS52-2026)', () => {
  assert.deepEqual(semanaDe('2026-12-16'), { desde: '2026-12-14', hasta: '2026-12-20', codigo: 'PMS51-2026' });
  // PMS52-2026 fusionada con la 53: del 21-12-2026 al 03-01-2027 (antes el PDF cortaba el 27-12).
  for (const d of ['2026-12-21', '2026-12-27', '2026-12-28', '2027-01-01', '2027-01-03']) {
    assert.deepEqual(semanaDe(d), { desde: '2026-12-21', hasta: '2027-01-03', codigo: 'PMS52-2026' }, d);
  }
  assert.deepEqual(semanaDe('2027-01-04'), { desde: '2027-01-04', hasta: '2027-01-10', codigo: 'PMS01-2027' });
  assert.equal(semanaDe('sin fecha'), null);
  assert.equal(rangoPeriodo({ periodo: 'semana', fecha: '2026-12-30' }).texto, 'Semana PMS52-2026 (21-12-2026 al 03-01-2027)');
  assert.deepEqual(filtrarParaPdf([{ id: 'x', equipo: 'MH2704', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-29' }], { periodo: 'semana', fecha: '2026-12-22' }).map((f) => f.id), ['x']);
});

test('rango: todos, día, semana y entre fechas (invertidas se ordenan)', () => {
  assert.equal(rangoPeriodo({ periodo: 'todos' }), null);
  assert.equal(rangoPeriodo({ periodo: 'dia', fecha: '2026-12-21' }).hasta, '2026-12-21');
  assert.equal(rangoPeriodo({ periodo: 'rango', desde: '2026-12-20', hasta: '2026-12-10' }).desde, '2026-12-10');
});

test('filtra por día, semana, estado y severidad; nunca descartados', () => {
  // mismo orden que la pantalla (Prioridad): abiertos por criticidad, cerrados al final
  assert.deepEqual(filtrarParaPdf(H, { periodo: 'todos' }).map((f) => f.id), ['a', 'b', 'e', 'c']);
  assert.deepEqual(filtrarParaPdf(H, { periodo: 'dia', fecha: '2026-12-21' }).map((f) => f.id), ['a']);
  assert.deepEqual(filtrarParaPdf(H, { periodo: 'semana', fecha: '2026-12-17' }).map((f) => f.id), ['b', 'c']);
  assert.deepEqual(filtrarParaPdf(H, { estado: 'resueltos' }).map((f) => f.id), ['c']);
  assert.deepEqual(filtrarParaPdf(H, { estado: 'activos', severidades: ['ALTA'] }).map((f) => f.id), ['b']);
});

test('el PDF lleva la estructura común: datos, 4 KPI y 3 secciones', () => {
  const lista = filtrarParaPdf(H, { periodo: 'todos' });
  const o = opcionesPdfHallazgos(lista, { hoy: '2026-12-22', sel: { periodo: 'todos' } });
  assert.equal(o.kpis.length, 4);
  assert.equal(o.kpis[1].value, '1');           // un crítico activo
  assert.equal(o.kpis[2].label, 'Severidad alta');
  assert.equal(o.kpis[2].value, '1');           // b alta activa
  assert.equal(o.kpis[3].value, '1');           // c resuelto
  assert.equal(o.status.tone, 'critical');
  assert.deepEqual(o.sections.map((s) => s.heading), ['Resumen por área', 'Hallazgos seleccionados', 'Detalle y seguimiento']);
  assert.equal(o.sections[1].table.headers.includes('Próx. seg.'), false);
  assert.equal(o.sections[1].table.rows.length, 4);
  assert.equal(o.sections[1].table.highlight[0], 'critical');
  assert.equal(o.fileName, 'MONCON_Hallazgos_todos_2026-12-22.pdf');
  assert.equal(o.reference, 'HAL-20261222');
  assert.equal(o.status.text, '1 CRÍTICO ACTIVO');
  const vacio = opcionesPdfHallazgos([], { hoy: '2026-12-22' });
  assert.equal(vacio.sections[0].heading, 'Sin hallazgos');
});

test('el PDF toma los colores de la barra y el acento de la página', () => {
  assert.deepEqual(colorCssARgb('#0B2545'), [11, 37, 69]);
  assert.deepEqual(colorCssARgb('rgba(29, 29, 31, 0.86)'), [29, 29, 31]);
  const vars = { '--mp-header-bg': '#0B2545', '--mp-accent': '#3b6e8f' };
  const p = paletaDesdePagina((n) => vars[n]);
  assert.deepEqual(p.navy, [11, 37, 69]);
  assert.deepEqual(p.accent, [59, 110, 143]);
  // Barra clara (no sirve para texto blanco): vuelve a la paleta fija Tremor.
  const fija = paletaDesdePagina((n) => ({ '--mp-header-bg': '#ffffff' })[n]);
  assert.deepEqual(fija.navy, [17, 24, 39]);
  // Acento muy claro: usa el color de la barra.
  const p2 = paletaDesdePagina((n) => ({ '--mp-header-bg': '#111827', '--mp-accent': '#9cc3dc' })[n]);
  assert.deepEqual(p2.accent, [17, 24, 39]);
});

import { planFotos, fotosDeHallazgo } from '../js/hallazgos-pdf-core.js';

test('fotos: adjuntos sin videos, o la foto antigua', () => {
  const f = { adjuntos: [{ url: 'https://x/u1', thumbUrl: 'https://x/t1' }, { tipo: 'video', url: 'v' }, { mimeType: 'video/mp4', url: 'v2' }] };
  assert.deepEqual(fotosDeHallazgo(f), [{ grande: 'https://x/u1', chica: 'https://x/t1' }]);
  assert.deepEqual(fotosDeHallazgo({ foto: 'https://x/f' }), [{ grande: 'https://x/f', chica: 'https://x/f' }]);
  // nunca Base64 en el PDF: ni foto antigua ni adjunto en dataURL ni pendiente sin URL
  assert.deepEqual(fotosDeHallazgo({ foto: 'data:image/jpeg;base64,AAAA' }), []);
  assert.deepEqual(fotosDeHallazgo({ adjuntos: [{ url: 'data:image/jpeg;base64,AAAA', thumbUrl: 'data:image/jpeg;base64,BB' }, { id: 'p1', url: '', pendiente: true, originalLocal: true }] }), []);
  assert.deepEqual(fotosDeHallazgo({ adjuntos: [{ url: 'https://x/u', thumbUrl: 'data:image/jpeg;base64,BB' }] }), [{ grande: 'https://x/u', chica: 'https://x/u' }]);
  assert.deepEqual(fotosDeHallazgo({}), []);
});

test('fotos según la cantidad: pocos grandes, muchos en miniatura', () => {
  const hz = (n, fotos) => Array.from({ length: n }, (_, i) => ({ id: 'h' + i, equipo: 'MH' + i, severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-21', adjuntos: Array.from({ length: fotos }, (_, k) => ({ url: `https://x/u${i}-${k}`, thumbUrl: `https://x/t${i}-${k}` })) }));
  const pocos = planFotos(hz(2, 5));
  assert.equal(pocos.columnas, 2); assert.equal(pocos.items.length, 8); assert.equal(pocos.items[0].fuente, 'https://x/u0-0');
  const medios = planFotos(hz(6, 5));
  assert.equal(medios.columnas, 3); assert.equal(medios.items.length, 12);
  const muchos = planFotos(hz(60, 3));
  assert.equal(muchos.columnas, 4); assert.equal(muchos.items.length, 48); assert.equal(muchos.recortadas, true);
  assert.equal(muchos.items[0].fuente, 'https://x/t0-0');
  assert.equal(planFotos([{ id: 'x', equipo: 'MH1' }]).items.length, 0);
});

import fs from 'node:fs';
import {
  formatearFechaLargaCL,
  normalizarEtiquetaAreaPdf,
  prepararLaminasHallazgosVisual
} from '../js/hallazgos-pdf-core.js';

test('presentación visual 16:9: fechas largas, áreas y armado de láminas 2×3', () => {
  assert.equal(formatearFechaLargaCL('2026-12-28'), '28 de Diciembre | 2026');
  assert.equal(normalizarEtiquetaAreaPdf('AR52'), 'ÁREA 52');
  assert.equal(normalizarEtiquetaAreaPdf('AREA 82'), 'ÁREA 82');
  assert.equal(normalizarEtiquetaAreaPdf('55'), 'ÁREA 55');
  assert.equal(normalizarEtiquetaAreaPdf('SSEE'), 'SSEE');

  const dia1 = Array.from({ length: 8 }, (_, i) => ({
    id: `d1-${i}`,
    equipo: `MH27${10 + i}`,
    area: 'AR52',
    componente: `Polín C-${i + 1}`,
    tecnica: 'Inspección Visual',
    severidad: i === 7 ? 'CRITICA' : (i === 0 ? 'MEDIA' : 'ALTA'),
    estado: 'ACTIVO',
    fechaDeteccion: '2026-12-21',
    accion: 'Cambio de polín',
    aviso: `160022${10 + i}`,
    descripcion: `Desgaste en polín ${i + 1}`
  }));
  const dia2 = [
    {
      id: 'd2-0',
      equipo: 'MH2705',
      area: '54',
      componente: 'Reductor',
      severidad: 'ALTA',
      estado: 'RESUELTO',
      fechaDeteccion: '2026-12-27',
      fechaResuelto: '2026-12-28',
      aviso: '16009999',
      descripcion: 'Alineación corregida'
    }
  ];

  const deck = prepararLaminasHallazgosVisual([...dia2, ...dia1], {
    hoy: '2026-12-28',
    sel: { periodo: 'semana', fecha: '2026-12-27' },
    responsable: 'Equipo Predictivo MLC',
    organizacion: 'CPF Ingeniería Ltda',
    planta: 'Mina Los Colorados',
    ubicacion: 'Valle de Huasco | CMP'
  });

  assert.equal(deck.tituloPortada, 'HALLAZGOS RELEVANTES');
  assert.equal(deck.plantaLabel, 'Planta Mina Los Colorados');
  assert.equal(deck.periodoPortada, 'SEMANA 52');
  assert.equal(deck.totalHallazgos, 9);
  assert.equal(deck.totalCriticos, 1);
  assert.equal(deck.totalResueltos, 1);
  assert.equal(deck.laminas.length, 3); // 2026-12-21 (6 + 2) y 2026-12-27 (1)
  assert.equal(deck.laminas[0].fechaTexto, '21-12-2026');
  assert.equal(deck.laminas[0].paginaDia, 1);
  assert.equal(deck.laminas[0].totalPaginasDia, 2);
  assert.equal(deck.laminas[0].tarjetas.length, 6);
  assert.equal(deck.laminas[0].tarjetas[0].criticidadLabel, 'CRITICIDAD CRÍTICA');
  assert.equal(deck.laminas[0].tarjetas[0].areaLabel, 'ÁREA 52');
  assert.equal(deck.laminas[0].tarjetas[0].pieAccion, 'Cambio de polín: 16002217');
  assert.equal(deck.laminas[1].tarjetas.length, 2);
  assert.equal(deck.laminas[2].tarjetas[0].criticidadLabel, 'RESUELTO');
  assert.equal(deck.laminas[2].tarjetas[0].areaLabel, 'ÁREA 54');
  assert.match(deck.fileName, /^MONCON_Hallazgos-Visual_.*_2026-12-28\.pdf$/);
});

test('presentación visual cableada en pdf-report.js, hallazgos.js y modal', () => {
  const motor = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.match(motor, /export async function generateHallazgosDeckPdf/);
  assert.match(motor, /export async function generateHallazgosBoletinPdf/);
  const h = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.match(h, /generateHallazgosDeckPdf/);
  assert.match(h, /generateHallazgosBoletinPdf/);
  assert.match(h, /prepararLaminasHallazgosVisual/);
  assert.match(h, /prepararBoletinTremorHallazgos/);
  const ui = fs.readFileSync('src/paginas/hallazgos-secciones.tsx', 'utf8');
  assert.match(ui, /name="pdfSelFormato"/);
  assert.match(ui, /defaultValue="boletin"/);
  assert.match(ui, /id="pdfSelAgrupar"/);
  assert.match(ui, /id="pdfSelResponsable"/);
});

import { prepararBoletinTremorHallazgos } from '../js/hallazgos-pdf-core.js';

test('boletín Tremor A4 y deck 2×2 enriquecidos (KPIs, áreas, días abierto, seguimiento y vencido)', () => {
  const datos = [
    {
      id: 'x1',
      equipo: 'MH2709',
      area: 'AR52',
      componente: 'Polea Motriz P1',
      tecnica: 'Termografía',
      severidad: 'CRITICA',
      estado: 'ACTIVO',
      fechaDeteccion: '2026-12-18',
      proximoSeg: '2026-12-26',
      aviso: 'A1 15984200',
      accion: 'Cambio de rodamiento',
      descripcion: 'Temperatura 68 °C en descanso',
      seguimientos: [{ fecha: '2026-12-22', nota: 'Sube a 71 °C en carga' }]
    },
    {
      id: 'x2',
      equipo: 'MH2710',
      area: 'AR52',
      componente: 'Reductor',
      severidad: 'ALTA',
      estado: 'ACTIVO',
      fechaDeteccion: '2026-12-25',
      proximoSeg: '2027-01-05',
      descripcion: 'Vibración 5.2 mm/s'
    },
    {
      id: 'x3',
      equipo: 'MH3301',
      area: 'AR61',
      componente: 'Motor',
      severidad: 'MEDIA',
      estado: 'RESUELTO',
      fechaDeteccion: '2026-12-10',
      fechaResuelto: '2026-12-20',
      notaCierre: 'Alineación láser ejecutada',
      valorAntes: '6.8 mm/s',
      valorDespues: '1.9 mm/s',
      descripcion: 'Desalineación leve'
    }
  ];

  const bol = prepararBoletinTremorHallazgos(datos, {
    hoy: '2026-12-30',
    sel: { periodo: 'todos', estado: 'todos' },
    agruparPor: 'severidad'
  });

  assert.equal(bol.kpis.total, 3);
  assert.equal(bol.kpis.activos, 2);
  assert.equal(bol.kpis.criticos, 1);
  assert.equal(bol.kpis.vencidos, 1);
  assert.equal(bol.kpis.resueltos, 1);
  assert.equal(bol.distribucionSev.length, 4);
  assert.equal(bol.porArea[0].area, 'ÁREA 52');
  assert.equal(bol.porArea[0].peorNivel, 'critical');
  assert.deepEqual(bol.grupos.map((g) => g.clave), ['CRITICA', 'ALTA', 'RESUELTO']);
  assert.equal(bol.fichas[0].diasAbierto, 12);
  assert.equal(bol.fichas[0].proximoSegCL, '');
  assert.equal(bol.fichas[0].segVencido, false);
  assert.equal(bol.fichas[0].ultimoSeguimiento.fechaCL, '22-12-2026');
  assert.equal(bol.fichas[1].descripcion, 'Vibración 5,2 mm/s');
  assert.equal(bol.fichas[2].valorAntes, '6,8 mm/s');
  assert.equal(bol.fichas[2].valorDespues, '1,9 mm/s');
  assert.match(bol.fileName, /^MONCON_Hallazgos-Boletin_.*_2026-12-30\.pdf$/);

  // Sin análisis de PanchItA en hallazgos/PDF, con Título, Análisis y Recomendación claros y sin próxima medición
  const sinPancha = prepararBoletinTremorHallazgos([{
    id: 'p1', equipo: 'MH2709', area: 'AR52', componente: 'Polea motriz lado derecho',
    tecnica: 'Vibraciones', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-12-28',
    proximoSeg: '2027-01-04', descripcion: 'Aumento 1X radial', accion: 'Balancear en parada',
    analisisTecnico: 'Texto legado de PanchItA que no debe mostrarse.',
    pancha: { estado: 'listo', analisisTecnico: 'Legacy IA', recomendacion: 'Rec IA', tipoAvisoSugerido: 'AVISO A1' }
  }], { hoy: '2026-12-30' });
  assert.equal(sinPancha.fichas[0].apoyadoPancha, false);
  assert.equal(sinPancha.fichas[0].analisisTecnico, '');
  assert.equal(sinPancha.fichas[0].recomendacion, 'Balancear en parada');
  assert.equal(sinPancha.fichas[0].tipoAvisoSugerido, '');
  assert.equal(sinPancha.fichas[0].proximoSegCL, '');

  const pdfSrc = fs.readFileSync('js/pdf-report.js', 'utf8');
  // Próximo control solo en hallazgos «En seguimiento» (marcados a mano): f.enSeguimiento / t.enSeguimiento
  assert.doesNotMatch(pdfSrc, /Próx: |Seg\. vencido \/ hoy|críticos y vencidos/);
  for (const m of pdfSrc.matchAll(/'Próx\. control'/g)) {
    const antes = pdfSrc.slice(Math.max(0, m.index - 260), m.index);
    assert.match(antes, /[ft]\.enSeguimiento/, 'Próx. control solo con «En seguimiento»');
  }
  assert.doesNotMatch(pdfSrc, /PANCHITA|PanchItA/);
  // El título de cada ficha es el equipo MH + componente / punto (como en pantalla); sin rótulo «Título:»
  assert.doesNotMatch(pdfSrc, /`Título: /);
  assert.match(pdfSrc, /f\.componenteTitulo/);
  assert.match(pdfSrc, /t\.componenteTitulo/);
  assert.match(pdfSrc, /Análisis:/);
  assert.match(pdfSrc, /Recomendación:/);
  const hallUi = fs.readFileSync('src/paginas/hallazgos-secciones.tsx', 'utf8');
  assert.doesNotMatch(hallUi, /btnPanchaAnalizarHallazgo|fAnalisisTecnico|PanchItA/);
  assert.match(hallUi, /Título \/ Componente/);
  assert.match(hallUi, /Análisis del hallazgo/);
  assert.match(hallUi, /Recomendación \/ acción técnica/);
  const hallJs = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.doesNotMatch(hallJs, /analizarHallazgoConPancha|analizarHallazgoDesdeDetalle|fAnalisisTecnico|PanchItA/);
  // Tarjeta en pantalla (js/hallazgos-vista.js): el equipo MH y el componente son el título;
  // Análisis y Recomendación se rotulan igual que en el formulario y el PDF.
  const vistaJs = fs.readFileSync('js/hallazgos-vista.js', 'utf8');
  assert.match(vistaJs, /Análisis: /);
  assert.match(vistaJs, /Recomendación: /);
  assert.doesNotMatch(hallJs, /text-amber-700 truncate/);
  const pptxSrc = fs.readFileSync('js/amenazas-pptx.js', 'utf8');
  assert.doesNotMatch(pptxSrc, /PanchItA|analisisTecnico/);
  assert.match(pptxSrc, /Título: /);
  assert.match(pptxSrc, /Análisis: /);
  assert.match(pptxSrc, /Recomendación: /);

  const deck2x2 = prepararLaminasHallazgosVisual(datos, {
    hoy: '2026-12-30',
    sel: { periodo: 'todos' },
    porLamina: 4,
    agruparPor: 'area'
  });
  assert.equal(deck2x2.porLamina, 4);
  assert.equal(deck2x2.agruparPor, 'area');
  assert.equal(deck2x2.laminas.length, 2); // ÁREA 52 y ÁREA 61
  assert.equal(deck2x2.laminas[0].tituloGrupo, 'ÁREA 52');
  assert.equal(deck2x2.prioritarios[0].equipo, 'MH-2709');
});

test('el PDF sigue el mismo orden y agrupación que la pantalla (js/hallazgos-orden.js)', async () => {
  const { ordenarHallazgos, agruparHallazgos } = await import('../js/hallazgos-orden.js');
  const { prepararBoletinTremorHallazgos, prepararLaminasHallazgosVisual } = await import('../js/hallazgos-pdf-core.js');
  const L = [
    { id: 'm-nuevo', equipo: 'MH2502', area: 'AREA 51', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-29' },
    { id: 'cerr-viejo', equipo: 'MH2501', area: 'AREA 51', severidad: 'CRITICA', estado: 'RESUELTO', fechaDeteccion: '2026-10-01', fechaResuelto: '2026-11-01' },
    { id: 'c-nuevo', equipo: 'MH2501', area: 'AREA 51', severidad: 'CRITICA', estado: 'ACTIVO', fechaDeteccion: '2026-12-27' },
    { id: 'a-viejo', equipo: 'MH5501', area: 'AREA 55', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: '2026-10-02' },
    { id: 'c-viejo', equipo: 'MH2704', area: 'AREA 52', severidad: 'CRITICA', estado: 'ACTIVO', enSeguimiento: true, freqDias: 7, proximoSeg: '2026-12-27', fechaDeteccion: '2026-12-10', seguimientos: [{ fecha: '2026-12-20', nota: 'sigue' }] },
    { id: 'cerr-reciente', equipo: 'MH5410', area: 'AREA 54', severidad: 'ALTA', estado: 'RESUELTO', fechaDeteccion: '2026-11-21', fechaResuelto: '2026-12-28' }
  ];
  const pantalla = ordenarHallazgos(L, 'prioridad').map((f) => f.id);
  assert.deepEqual(pantalla, ['c-viejo', 'c-nuevo', 'a-viejo', 'm-nuevo', 'cerr-reciente', 'cerr-viejo']);
  const ctx = { hoy: '2026-12-31', sel: { periodo: 'todos' } };
  // Boletín sin agrupar y por criticidad: leído de corrido es el orden de la pantalla
  assert.deepEqual(prepararBoletinTremorHallazgos(L, { ...ctx, agruparPor: 'prioridad' }).fichas.map((f) => f.id), pantalla);
  const porCrit = prepararBoletinTremorHallazgos(L, { ...ctx, agruparPor: 'severidad' });
  assert.deepEqual(porCrit.fichas.map((f) => f.id), pantalla);
  assert.deepEqual(porCrit.grupos.map((g) => g.clave), ['CRITICA', 'ALTA', 'MEDIA', 'RESUELTO']);
  // Por área y por equipo: mismos grupos y orden que «Agrupar» en pantalla
  for (const por of ['area', 'equipo']) {
    const enPantalla = agruparHallazgos(L, por, 'prioridad').map((g) => g.items.map((f) => f.id));
    const bol = prepararBoletinTremorHallazgos(L, { ...ctx, agruparPor: por });
    assert.deepEqual(bol.grupos.map((g) => g.fichas.map((f) => f.id)), enPantalla, por);
  }
  // Otro orden elegido en pantalla (Más antiguos) también manda en el PDF
  const antiguos = ordenarHallazgos(L, 'antiguos').map((f) => f.id);
  assert.deepEqual(prepararBoletinTremorHallazgos(L, { ...ctx, agruparPor: 'prioridad', orden: 'antiguos' }).fichas.map((f) => f.id), antiguos);
  assert.deepEqual(filtrarParaPdf(L, { periodo: 'todos', orden: 'antiguos' }).map((f) => f.id), antiguos);
  // Presentación: láminas en el mismo orden
  const deck = prepararLaminasHallazgosVisual(L, { ...ctx, agruparPor: 'prioridad', porLamina: 4 });
  assert.deepEqual(deck.laminas.flatMap((l) => l.tarjetas.map((t) => t.id)), pantalla);
  // Corporativo: la tabla de hallazgos va en el orden de la pantalla
  const corp = opcionesPdfHallazgos(L, ctx);
  assert.deepEqual(corp.sections[1].table.rows.map((r) => r[0]), ['MH2704', 'MH2501', 'MH5501', 'MH2502', 'MH5410', 'MH2501']);
  // Jerarquía de la ficha: MH + componente en el título, criticidad con color, estado y edad
  const f0 = porCrit.fichas[0];
  assert.equal(f0.titulo, 'MH-2704 · General');
  assert.equal(f0.criticidadToneActual, 'critical');
  assert.equal(f0.estadoEtiqueta, 'En seguimiento');
  // Marcado a mano: frecuencia y próximo control (vencido: 27-12 < 31-12)
  assert.equal(f0.frecuenciaTexto, 'cada 7 d');
  assert.equal(f0.proximoSegCL, '27-12-2026');
  assert.equal(f0.segVencido, true);
  assert.equal(corp.sections[1].table.rows[0][4], 'En seguimiento · cada 7 d\nControl vencido 27-12-2026');
  // «m-nuevo» abierto sin marcar: ni frecuencia ni próximo control en el PDF
  const abierto = porCrit.fichas.find((f) => f.id === 'm-nuevo');
  assert.equal(abierto.estadoEtiqueta, 'Abierto');
  assert.equal(abierto.frecuenciaTexto, '');
  assert.equal(f0.edadTexto, '21 d abierto');
  const cerrada = porCrit.fichas.find((f) => f.id === 'cerr-reciente');
  assert.equal(cerrada.estadoEtiqueta, 'Cerrado');
  assert.equal(cerrada.criticidadToneActual, 'neutral', 'un cerrado no se pinta como riesgo activo');
  assert.equal(cerrada.edadTexto, 'duró 37 d');
});
