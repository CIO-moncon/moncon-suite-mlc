import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  extraerFechaIsoHallazgo,
  estaActivoAlCorte,
  formatearDelta,
  resumirAmenazasSemanales
} from '../js/amenazas-semanal-core.js';

const srcPptx = fs.readFileSync(new URL('../js/amenazas-pptx.js', import.meta.url), 'utf8');

function crearMockPptx() {
  const slides = [];
  const masters = [];
  class MockSlide {
    constructor() {
      this.shapes = [];
      this.texts = [];
      this.charts = [];
      this.tables = [];
      this.images = [];
      this.background = null;
    }
    addShape(type, opts) { this.shapes.push({ type, opts }); }
    addText(text, opts) { this.texts.push({ text, opts }); }
    addChart(type, data, opts) { this.charts.push({ type, data, opts }); }
    addTable(rows, opts) { this.tables.push({ rows, opts }); }
    addImage(opts) { this.images.push(opts); }
  }
  class MockPptx {
    constructor() {
      this.layout = '';
      this.title = '';
      this.company = '';
      this.ChartType = { doughnut: 'doughnut', bar: 'bar', line: 'line' };
    }
    defineSlideMaster(m) { masters.push(m); }
    addSlide(opts) {
      const s = new MockSlide();
      s.opts = opts;
      slides.push(s);
      return s;
    }
  }
  return { MockPptx, slides, masters };
}

test('extraerFechaIsoHallazgo normaliza YYYY-MM-DD, ISO y dd-mm-aaaa', () => {
  assert.equal(extraerFechaIsoHallazgo('2026-12-28'), '2026-12-28');
  assert.equal(extraerFechaIsoHallazgo('2026-12-28T14:30:00Z'), '2026-12-28');
  assert.equal(extraerFechaIsoHallazgo('28-12-2026'), '2026-12-28');
  assert.equal(extraerFechaIsoHallazgo('28-12-26'), '2026-12-28');
  assert.equal(extraerFechaIsoHallazgo(''), '');
});

test('estaActivoAlCorte distingue abiertos previos, nuevos de la semana y cerrados', () => {
  const corteAnt = '2026-12-21';
  const hAntiguoAbierto = { estado: 'ACTIVO', fechaDeteccion: '2026-12-10' };
  const hNuevoSemana = { estado: 'ACTIVO', fechaDeteccion: '2026-12-24' };
  const hCerradoDespues = { estado: 'CERRADO', fechaDeteccion: '2026-12-05', fechaCierre: '2026-12-25' };
  const hCerradoAntes = { estado: 'RESUELTO', fechaDeteccion: '2026-12-01', fechaCierre: '2026-12-18' };

  assert.equal(estaActivoAlCorte(hAntiguoAbierto, corteAnt, false), true);
  assert.equal(estaActivoAlCorte(hAntiguoAbierto, '2026-12-28', true), true);

  assert.equal(estaActivoAlCorte(hNuevoSemana, corteAnt, false), false);
  assert.equal(estaActivoAlCorte(hNuevoSemana, '2026-12-28', true), true);

  assert.equal(estaActivoAlCorte(hCerradoDespues, corteAnt, false), true);
  assert.equal(estaActivoAlCorte(hCerradoDespues, '2026-12-28', true), false);

  assert.equal(estaActivoAlCorte(hCerradoAntes, corteAnt, false), false);
  assert.equal(estaActivoAlCorte(hCerradoAntes, '2026-12-28', true), false);
});

test('resumirAmenazasSemanales calcula totales, Δ por severidad, área y Bad Actors', () => {
  const activos = {
    MH1001: { area: 'AREA 49' },
    MH1002: { area: 'AREA 49' },
    MH2001: { area: 'AREA 82' }
  };
  const hallazgos = {
    h1: { equipo: 'MH1001', estado: 'ACTIVO', severidad: 'CRITICA', fechaDeteccion: '2026-12-10' },
    h2: { equipo: 'MH1001', estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: '2026-12-15' },
    h3: { equipo: 'MH2001', estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: '2026-12-24' },
    h4: { equipo: 'MH1002', estado: 'CERRADO', severidad: 'MEDIA', fechaDeteccion: '2026-12-05', fechaCierre: '2026-12-26' }
  };

  const r = resumirAmenazasSemanales(hallazgos, activos, {
    corteAnteriorIso: '2026-12-21',
    corteActualIso: '2026-12-28'
  });

  assert.equal(r.totales.antes, 3);
  assert.equal(r.totales.hoy, 3);
  assert.equal(r.totales.delta, 0);
  assert.equal(r.totales.critAlertaAntes, 2);
  assert.equal(r.totales.critAlertaHoy, 3);
  assert.equal(r.totales.deltaCritAlerta, 1);
  assert.equal(r.totales.equiposConHallazgos, 2);
  assert.equal(r.totales.equipoCriticoTop, 'MH1001');

  const sevAlerta = r.porSeveridad.find((s) => s.clave === 'ALERTA');
  assert.equal(sevAlerta.antes, 1);
  assert.equal(sevAlerta.hoy, 2);
  assert.equal(sevAlerta.delta, 1);

  const area82 = r.porArea.find((a) => a.area === 'AREA 82');
  assert.equal(area82.antes, 0);
  assert.equal(area82.hoy, 1);
  assert.equal(area82.delta, 1);
  assert.equal(area82.deltaCrit, 1);

  assert.equal(formatearDelta(2), '+2');
  assert.equal(formatearDelta(-1), '-1');
  assert.equal(formatearDelta(0), '0');
  assert.match(r.titularBadActors, /MH1001 y MH2001 concentran 3 de 3/);
  assert.match(r.titularCriticos, /MH1001 \(2\) y MH2001 \(1\)/);
});

test('amenazas-pptx arma láminas nativas editables con identidad CPF', async () => {
  // Sin Calibri ni nombres fijos de empresa/planta en el código fuente
  assert.doesNotMatch(srcPptx, /Calibri|'CPF Ingeniería Ltda'|'Mina Los Colorados'/);
  assert.match(srcPptx, /logo-cpf\.png/);
  assert.match(srcPptx, /Documento de uso interno · confidencial/);
  assert.match(srcPptx, /loadVendor\('pptxgen'\)/);

  // Evalúa armarPptxAmenazas sin importar Firebase CDN en Node
  const ini = srcPptx.indexOf('const FUENTE =');
  const fin = srcPptx.indexOf('async function safeGet');
  const cuerpo = srcPptx.slice(ini, fin)
    .replace(/export\s+function\s+armarPptxAmenazas/, 'function armarPptxAmenazas')
    .replace(/import\.meta\.url/g, "'file:///app/js/amenazas-pptx.js'");
  const { fechaHoraCL, numCL } = await import('../js/formato-cl.js');
  const armarPptxAmenazas = new Function(
    'CONFIG_PLANTA', 'fechaHoraCL', 'numCL', 'formatearDelta',
    `${cuerpo}; return armarPptxAmenazas;`
  )(
    { identidad: { organizacion: 'Org Test', planta: 'Planta Test' } },
    fechaHoraCL,
    numCL,
    formatearDelta
  );

  const r = resumirAmenazasSemanales({
    h1: {
      equipo: 'MH1001', area: 'AREA 49', estado: 'ACTIVO', severidad: 'CRITICA', fechaDeteccion: '2026-12-10',
      componente: 'Reductor', descripcion: 'Vibración alta', recomendacion: 'Inspeccionar rodamiento', aviso: '16001', om: '11001',
      adjuntos: [
        { tipo: 'video', mimeType: 'video/mp4', url: 'https://ejemplo.cl/v.mp4' },
        { tipo: 'imagen', mimeType: 'image/jpeg', url: 'data:image/jpeg;base64,BBB==' }
      ]
    },
    h2: {
      equipo: 'MH2001', area: 'AREA 82', estado: 'ACTIVO', severidad: 'ALTA', fechaDeteccion: '2026-12-24',
      descripcion: 'Fuga de aceite', foto: 'data:image/jpeg;base64,CCC=='
    }
  }, {}, { corteAnteriorIso: '2026-12-21', corteActualIso: '2026-12-28' });

  // Solo imágenes válidas (video descartado), críticos primero
  assert.equal(r.hallazgosConFoto.length, 2);
  assert.equal(r.hallazgosConFoto[0].mh, 'MH1001');
  assert.equal(r.hallazgosConFoto[0].fotos.length, 1);
  assert.equal(r.hallazgosConFoto[1].mh, 'MH2001');
  assert.equal(r.hallazgosConFoto[1].esNuevoSemana, true);

  const fichas360 = [
    {
      mh: 'MH1001',
      area: 'AREA 49',
      critico: 1,
      alerta: 0,
      saludScore: 42,
      saludBanda: 'CRÍTICO',
      factoresSalud: ['Vibración (-30)', 'Hallazgos (-10)'],
      dictamenCodigo: 'INTERVENIR',
      dictamenFrase: 'El equipo ya no puede seguir sin intervención.',
      motivosDictamen: ['Vibración en Zona D', 'Hierro crítico en aceite'],
      diasSinMedir: 6,
      vibUnidad: 'mm/s',
      vibUltimo: 7.8,
      vibNivel: 'CRITICO',
      vibZonaCorta: 'ZD',
      vibZonaLabel: 'Zona D · Crítico',
      vibPuntos: [
        { fechaCL: '10-12-2026', val: 4.1 },
        { fechaCL: '18-12-2026', val: 6.2 },
        { fechaCL: '28-12-2026', val: 7.8 }
      ],
      bc: 4.5,
      cd: 7.1,
      norma: 'ISO 20816-3 (grupo 2 · flexible)',
      aceiteNivel: 'CRITICO',
      aceiteLabel: 'Hierro (Fe)',
      aceiteUnidad: 'ppm',
      aceiteLimite: 100,
      aceiteResumen: 'Fe: 138',
      aceitePuntos: [
        { fechaCL: '01-11-2026', val: 58 },
        { fechaCL: '01-12-2026', val: 94 },
        { fechaCL: '20-12-2026', val: 138 }
      ],
      rulCorto: 'P10–P90: 0 a 5 d',
      prob30: 0.94,
      pendienteTexto: 'Pend.: +0,205 mm/s/d',
      anomaliaTexto: 'Anómalo desde 15-12-2026 (z 4,6)',
      seguimientoTexto: 'Cambio rodamiento · med. 2/4',
      fotoSrc: '',
      recomendacion: 'Programar cambio de rodamiento LA.',
      aviso: '16001',
      om: '11001'
    },
    {
      mh: 'MH2001',
      area: 'AREA 82',
      critico: 0,
      alerta: 1,
      saludScore: 68,
      saludBanda: 'OBSERVACIÓN',
      factoresSalud: ['Vibración (-15)'],
      dictamenCodigo: 'SEGUIMIENTO',
      dictamenFrase: 'Puede seguir operando con mediciones más seguidas.',
      motivosDictamen: ['Tendencia en alza'],
      diasSinMedir: 4,
      vibUnidad: 'mm/s',
      vibUltimo: 4.8,
      vibNivel: 'ALERTA',
      vibZonaCorta: 'ZC',
      vibZonaLabel: 'Zona C · Alerta',
      vibPuntos: [
        { fechaCL: '10-12-2026', val: 3.1 },
        { fechaCL: '28-12-2026', val: 4.8 }
      ],
      bc: 4.5,
      cd: 7.1,
      norma: 'ISO 20816-3 (grupo 2 · flexible)',
      maxTemp: 62.4,
      maxCf: 2.1,
      aceiteNivel: 'SIN_DATO',
      aceitePuntos: [],
      rulCorto: '~18 d (Vib.)',
      prob30: null,
      pendienteTexto: 'Pend.: +0,094 mm/s/d',
      anomaliaTexto: 'Anómalo desde 22-12-2026 (z 3,4)',
      seguimientoTexto: 'Cambio aceite · med. 3/4',
      fotoSrc: 'data:image/jpeg;base64,CCC==',
      recomendacion: 'Mantener seguimiento semanal.',
      aviso: '16002',
      om: ''
    }
  ];

  const { MockPptx, slides, masters } = crearMockPptx();
  armarPptxAmenazas(MockPptx, r, { logoHref: 'data:image/png;base64,AA==', fichas360 });

  assert.equal(masters.length, 1);
  assert.equal(masters[0].title, 'CPF_AMENAZAS');
  // portada + resumen + severidad + área + críticos + bad actors + priorización 360° + 2 fichas 360° + 1 evidencia + cierre = 11
  assert.equal(slides.length, 11);
  assert.equal(slides[0].background.color, 'FFFFFF');
  assert.equal(slides[0].images.length, 1);
  assert.equal(slides[1].charts[0].type, 'doughnut');
  assert.equal(slides[2].charts[0].type, 'bar');
  assert.equal(slides[3].tables.length, 1);
  assert.equal(slides[4].tables.length, 1);
  assert.equal(slides[5].tables.length, 1);
  // Lámina 6: Tabla maestra de Priorización 360° (10 columnas)
  assert.equal(slides[6].tables.length, 1);
  assert.equal(slides[6].tables[0].rows[0].length, 10);
  // Lámina 7: Ficha 360° MH1001 con Vibración + Tribología (2 gráficos line editables)
  assert.equal(slides[7].charts.length, 2);
  assert.equal(slides[7].charts[0].type, 'line');
  assert.equal(slides[7].charts[1].type, 'line');
  // Lámina 8: Ficha 360° MH2001 solo Vibración + Foto del hallazgo (logo + foto)
  assert.equal(slides[8].charts.length, 1);
  assert.equal(slides[8].charts[0].type, 'line');
  assert.ok(slides[8].images.length >= 2, 'ficha 360° sin aceite debe mostrar logo y foto del hallazgo');
  // Lámina 9: Evidencia fotográfica (logo + 2 fotos)
  assert.ok(slides[9].images.length >= 3, 'lámina de evidencia debe incluir logo y ambas fotos');
  // Contraportada: placa blanca redondeada detrás del logo CPF
  const backSlide = slides[10];
  assert.equal(backSlide.background.color, '0B1B6B');
  assert.ok(backSlide.shapes.some((s) => s.type === 'roundRect' && s.opts.fill && s.opts.fill.color === 'FFFFFF'));
  assert.equal(backSlide.images.length, 1);

  // Auditoría estricta OOXML sobre el mazo generado
  const verificarOoxml = (deckSlides, deckMasters, { permitirRemoto = true } = {}) => {
    const revisarEntero = (val, etiqueta) => {
      if (val !== undefined) {
        assert.ok(Number.isInteger(val), `${etiqueta} debe ser entero (recibido: ${val})`);
      }
    };
    const tieneCtrl = (txt) => /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(String(txt || ''));

    for (const m of deckMasters) {
      for (const obj of (m.objects || [])) {
        if (obj.rect && obj.rect.line) assert.equal(obj.rect.line.pt, undefined, 'rect del master no debe usar line.pt');
        if (obj.text && obj.text.options) revisarEntero(obj.text.options.fontSize, 'master text.fontSize');
      }
      if (m.slideNumber) revisarEntero(m.slideNumber.fontSize, 'master slideNumber.fontSize');
    }

    deckSlides.forEach((sl, si) => {
      for (const sh of sl.shapes) {
        if (sh.opts && sh.opts.line) {
          assert.equal(sh.opts.line.pt, undefined, `slide ${si} addShape no debe usar line.pt`);
        }
      }
      for (const tx of sl.texts) {
        revisarEntero(tx.opts && tx.opts.fontSize, `slide ${si} addText.fontSize`);
        if (typeof tx.text === 'string') {
          assert.equal(tieneCtrl(tx.text), false, `slide ${si} addText tiene caracteres de control XML`);
          assert.equal(tx.text.includes('⚡'), false, `slide ${si} addText no debe incluir emoji ⚡`);
        } else if (Array.isArray(tx.text)) {
          for (const run of tx.text) {
            assert.equal(tieneCtrl(run.text), false, `slide ${si} run tiene caracteres de control XML`);
            assert.equal(String(run.text || '').includes('⚡'), false, `slide ${si} run no debe incluir emoji ⚡`);
          }
        }
      }
      for (const tb of sl.tables) {
        revisarEntero(tb.opts && tb.opts.fontSize, `slide ${si} addTable.fontSize`);
        for (const row of tb.rows) {
          for (const cell of row) {
            const cText = typeof cell === 'object' && cell ? cell.text : cell;
            assert.equal(tieneCtrl(cText), false, `slide ${si} celda de tabla tiene caracteres de control XML`);
            if (typeof cell === 'object' && cell && cell.options) {
              revisarEntero(cell.options.fontSize, `slide ${si} cell.fontSize`);
            }
          }
        }
      }
      for (const ch of sl.charts) {
        revisarEntero(ch.opts.titleFontSize, `slide ${si} chart.titleFontSize`);
        revisarEntero(ch.opts.legendFontSize, `slide ${si} chart.legendFontSize`);
        revisarEntero(ch.opts.catAxisLabelFontSize, `slide ${si} chart.catAxisLabelFontSize`);
        revisarEntero(ch.opts.valAxisLabelFontSize, `slide ${si} chart.valAxisLabelFontSize`);
        revisarEntero(ch.opts.lineSize, `slide ${si} chart.lineSize`);
        revisarEntero(ch.opts.lineDataSymbolSize, `slide ${si} chart.lineDataSymbolSize`);
        if (ch.opts.valGridLine) {
          revisarEntero(ch.opts.valGridLine.size, `slide ${si} chart.valGridLine.size`);
        }
        if (ch.opts.valAxisMaxVal !== undefined) {
          assert.ok(
            Number.isInteger(ch.opts.valAxisMaxVal) && ch.opts.valAxisMaxVal > 0,
            `slide ${si} chart.valAxisMaxVal debe ser entero positivo (recibido: ${ch.opts.valAxisMaxVal})`
          );
        }
        for (const ser of ch.data) {
          assert.equal(tieneCtrl(ser.name), false, `slide ${si} serie chart tiene caracteres de control XML`);
          assert.ok(Array.isArray(ser.labels) && ser.labels.length > 0, `slide ${si} serie chart sin labels`);
          for (const lbl of ser.labels) {
            assert.ok(typeof lbl === 'string' && lbl.length > 0, `slide ${si} label chart vacío`);
            assert.equal(tieneCtrl(lbl), false, `slide ${si} label chart tiene caracteres de control XML`);
          }
          for (const v of ser.values) {
            assert.ok(Number.isFinite(v), `slide ${si} valor chart no finito: ${v}`);
          }
        }
      }
      for (const img of sl.images) {
        for (const k of ['x', 'y', 'w', 'h']) {
          assert.ok(Number.isFinite(img[k]) && (k === 'x' || k === 'y' || img[k] > 0), `slide ${si} addImage.${k} inválido: ${img[k]}`);
        }
        assert.equal(img.sizing, undefined, `slide ${si} addImage no debe depender de sizing`);
        if (!permitirRemoto && img.path) {
          assert.doesNotMatch(String(img.path), /^https?:\/\//i, `slide ${si} addImage no debe incrustar URL remota sin precarga`);
        }
      }
    });
  };

  verificarOoxml(slides, masters, { permitirRemoto: true });

  // Casos borde OOXML: saludScore null, NaN en curva, chars de control XML, imagen con wPx/hPx y URL remota no cacheada
  const rEdge = resumirAmenazasSemanales({
    hEdge: {
      equipo: 'MH3001', area: 'AREA 10', estado: 'ACTIVO', severidad: 'CRITICA', fechaDeteccion: '2026-12-26',
      descripcion: 'Falla\u0007 severa\u0000 registrada',
      recomendacion: 'Revisar\u000B motor\u000C',
      foto: 'https://blocked.example/remota.jpg'
    }
  }, {}, { corteAnteriorIso: '2026-12-21', corteActualIso: '2026-12-28' });

  const fichasEdge = [
    {
      mh: 'MH3001',
      area: 'AREA 10',
      critico: 1,
      alerta: 0,
      saludScore: null,
      saludBanda: '',
      dictamenCodigo: 'INTERVENIR',
      dictamenFrase: 'Detención\u0007 inmediata',
      motivosDictamen: ['Vibración alta'],
      vibUnidad: 'mm/s',
      vibUltimo: NaN,
      vibNivel: 'CRITICO',
      vibPuntos: [
        { fechaCL: '10-12-2026', val: 4.5 },
        { fechaCL: '15-12-2026', val: NaN },
        { fechaCL: '20-12-2026', val: 7.2 }
      ],
      bc: 4.5,
      cd: 7.1,
      aceiteNivel: 'SIN_DATO',
      aceitePuntos: [
        { fechaCL: '10-12-2026', val: NaN },
        { fechaCL: '20-12-2026', val: 12 }
      ],
      anomaliaTexto: 'Anómalo\u0000 desde 18-12-2026',
      hallazgoDesc: 'Ruido\u0007 anormal',
      recomendacion: 'Inspeccionar\u0000 rodamiento',
      fotoSrc: 'https://blocked.example/a.jpg',
      aviso: '17001',
      om: ''
    }
  ];

  const edge = crearMockPptx();
  armarPptxAmenazas(edge.MockPptx, rEdge, {
    logoHref: { data: 'data:image/png;base64,AA==', wPx: 1200, hPx: 600 },
    fotosPorHallazgo: {},
    fichas360: fichasEdge
  });
  verificarOoxml(edge.slides, edge.masters, { permitirRemoto: false });
  // Portada: logo 1200x600 (2:1) centrado en caja 3.25 x 1.32 -> h=1.32, w=2.64
  const logoEdge = edge.slides[0].images[0];
  assert.equal(logoEdge.w, 2.64);
  assert.equal(logoEdge.h, 1.32);
  // Ficha MH3001: solo el gráfico de vibración válido (2 puntos tras filtrar NaN); aceite descartado (< 2 válidos)
  const fichaEdgeSlide = edge.slides[7];
  assert.equal(fichaEdgeSlide.charts.length, 1);
  assert.equal(fichaEdgeSlide.charts[0].data[0].values.length, 2);
  // URL remota sin precarga omitida (solo queda el logo en la ficha)
  assert.equal(fichaEdgeSlide.images.length, 1);
});

test('PWA Terreno: sección Seguridad (condiciones inseguras) y reglas Firebase', () => {
  const terrenoHtml = fs.readFileSync(new URL('../terreno.html', import.meta.url), 'utf8');
  const terrenoJs = fs.readFileSync(new URL('../js/terreno.js', import.meta.url), 'utf8');
  const syncJs = fs.readFileSync(new URL('../js/terreno-sync.js', import.meta.url), 'utf8');
  const cfgJs = fs.readFileSync(new URL('../js/config-planta.js', import.meta.url), 'utf8');
  const hallHtml = fs.readFileSync(new URL('../hallazgos.html', import.meta.url), 'utf8');
  const hallTsx = fs.readFileSync(new URL('../src/paginas/hallazgos-secciones.tsx', import.meta.url), 'utf8');
  const hallSegJs = fs.readFileSync(new URL('../js/hallazgos-seguridad.js', import.meta.url), 'utf8');
  const rules = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8'));

  assert.match(terrenoHtml, /id="tabBtnSafety"/);
  assert.match(terrenoHtml, /id="viewSafety"/);
  assert.match(terrenoHtml, /id="safetyForm"/);
  assert.match(terrenoHtml, /id="sWhatsappBtn"/);
  assert.match(cfgJs, /seguridadTerreno:\s*'moncon_seguridad_v1'/);
  assert.match(terrenoJs, /tipoReporte:\s*'SEGURIDAD'/);
  assert.match(syncJs, /if \(report\.tipoReporte === 'SEGURIDAD'\)/);
  assert.ok(rules.rules.moncon_seguridad_v1, 'firebase-rules.json debe definir moncon_seguridad_v1');
  assert.match(rules.rules.moncon_seguridad_v1.$reportId['.validate'], /SEGURIDAD/);

  // Separación estricta: Seguridad NO se escribe ni se mezcla en moncon_hallazgos_v4
  const fnSeg = syncJs.slice(syncJs.indexOf('async function syncSeguridadReport'));
  assert.equal(/NODE_HALLAZGOS|moncon_hallazgos_v4/.test(fnSeg), false, 'seguridad no debe escribir en moncon_hallazgos_v4');
  assert.match(hallHtml, /js\/hallazgos-seguridad\.js\?v=/);
  assert.match(hallTsx, /id="tabSeguridadBtn"/);
  assert.match(hallTsx, /id="viewSeguridad"/);
  assert.match(hallTsx, /id="segModal"/);
  assert.match(hallSegJs, /moncon_seguridad_v1/);
  assert.equal(/ref\(db,\s*['"`]?moncon_hallazgos_v4/.test(hallSegJs), false, 'bandeja seguridad no lee ni escribe hallazgos operativos');
});
