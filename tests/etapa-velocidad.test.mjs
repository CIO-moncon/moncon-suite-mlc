// ============================================================================
// etapa-velocidad.test.mjs — Etapa de rendimiento (descargas RTDB y peso de página)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const PAGINAS = fs.readdirSync('.').filter((f) => f.endsWith('.html'));

test('#16: ninguna página carga jsPDF ni Chart.js con <script> en la primera pantalla', () => {
  for (const page of PAGINAS) {
    const html = fs.readFileSync(page, 'utf8');
    const scripts = html.match(/<script[^>]*src="[^"]*"[^>]*>/g) || [];
    for (const s of scripts) {
      assert.ok(!/jspdf/i.test(s), `${page} aún carga jsPDF por <script>`);
      assert.ok(!/chart\.umd/i.test(s), `${page} aún carga Chart.js por <script>`);
    }
  }
});

test('#16: vendor-loader descarga jsPDF y Chart.js bajo demanda con SRI', async () => {
  const src = fs.readFileSync('js/vendor-loader.js', 'utf8');
  assert.match(src, /export const ensureJsPDF/);
  assert.match(src, /export function ensureChart/);
  assert.match(src, /export function chartDisponible/);
  assert.match(src, /jspdf\.umd\.min\.js[\s\S]*integrity: 'sha384-/);
  assert.match(src, /chart\.umd\.min\.js[\s\S]*integrity: 'sha384-/);
  const pdf = fs.readFileSync('js/pdf-report.js', 'utf8');
  assert.match(pdf, /await ensureJsPDF\(\)/);
  assert.match(pdf, /const JsPDF = await getJsPdf\(\)/);
  const tv = fs.readFileSync('js/tv.js', 'utf8');
  assert.match(tv, /moncon-chart-listo/);
});

test('#16: los módulos que dibujan con Chart.js piden la librería al dibujar', () => {
  for (const f of ['ciclos', 'control-sap', 'dynamox', 'mapa-planta', 'mediciones-tag', 'analisis-aceite', 'centro-operaciones']) {
    const src = fs.readFileSync(`js/${f}.js`, 'utf8');
    assert.match(src, /chartDisponible\(/, `${f}.js debe usar chartDisponible()`);
    assert.ok(!/typeof Chart === 'undefined'\) return/.test(src), `${f}.js no debe abandonar el dibujo si Chart.js aún no llega`);
  }
});

// ---------------------------------------------------------------------------
// #12 consultas acotadas
// ---------------------------------------------------------------------------
import {
  debeRevalidar,
  fusionarHallazgos,
  aplicarDeltaResumen,
  marcaMaximaResumen,
  RANGO_CLAVES_MH,
  TTL_LECTURA
} from '../js/rtdb-lectura-core.js';

test('#12: debeRevalidar respeta la vigencia y desconfía de relojes adelantados', () => {
  const ahora = 1_000_000_000;
  assert.equal(debeRevalidar(0, 1000, ahora), true);
  assert.equal(debeRevalidar(ahora - 500, 1000, ahora), false);
  assert.equal(debeRevalidar(ahora - 1000, 1000, ahora), true);
  assert.equal(debeRevalidar(ahora + 10 * 60 * 1000, 1000, ahora), true);
  assert.ok(TTL_LECTURA.activosCriticos >= 60 * 60 * 1000);
});

test('#12: fusionarHallazgos toma los activos en vivo y del histórico solo los cerrados', () => {
  const historico = {
    a: { id: 'a', equipo: 'MH1001', estado: 'ACTIVO' },   // ya resuelto: no está en vivo
    b: { id: 'b', equipo: 'MH1001', estado: 'RESUELTO' },
    c: { id: 'c', equipo: 'MH1002', estado: 'ACTIVO' }
  };
  const vivo = { c: { id: 'c', equipo: 'MH1002', estado: 'ACTIVO', severidad: 'CRITICA' }, d: { id: 'd', equipo: 'MH1003', estado: 'ACTIVO' } };
  const r = fusionarHallazgos(historico, vivo);
  const ids = r.map((h) => h.id).sort();
  assert.deepEqual(ids, ['b', 'c', 'd']);
  assert.equal(r.find((h) => h.id === 'c').severidad, 'CRITICA');
});

test('#12: aplicarDeltaResumen mezcla filas cambiadas y avanza la marca', () => {
  const base = { MH1: { mh: 'MH1', actualizadoEn: 10 }, MH2: { mh: 'MH2', actualizadoEn: 20 } };
  const { base: nueva, marca } = aplicarDeltaResumen(base, { MH2: { mh: 'MH2', actualizadoEn: 30, area: 'X' }, MH3: { mh: 'MH3', actualizadoEn: 25 } }, 20);
  assert.equal(marca, 30);
  assert.equal(nueva.MH2.area, 'X');
  assert.ok(nueva.MH1 && nueva.MH3);
  assert.equal(base.MH2.actualizadoEn, 20, 'no muta la base');
  assert.equal(marcaMaximaResumen(nueva), 30);
});

test('#12: el rango de claves MH excluye _ruf_rul y otras claves internas', () => {
  const dentro = (k) => k >= RANGO_CLAVES_MH.desde && k <= RANGO_CLAVES_MH.hasta;
  assert.ok(dentro('MH2712'));
  assert.ok(dentro('MH10234A'));
  assert.ok(!dentro('_ruf_rul'));
  assert.ok(!dentro('_meta'));
});

test('#12: los módulos ya no escuchan nodos completos señalados en la auditoría', () => {
  const centro = fs.readFileSync('js/centro-operaciones.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, COL\.activosCriticos/.test(centro), 'centro: activos_criticos con copia local');
  assert.ok(!/onValue\(ref\(db, COL\.hallazgos/.test(centro), 'centro: hallazgos solo ACTIVO en vivo');
  assert.ok(!/onValue\(ref\(db, COL\.controlSap/.test(centro), 'centro: SAP con ventana limitToLast');
  assert.ok(!/onValue\(ref\(db, COL\.ciclosConfig/.test(centro), 'centro: config solo claves MH');
  const ciclos = fs.readFileSync('js/ciclos.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, NODE_(ACTIVOS|CONFIG|DYNAMOX)\)/.test(ciclos), 'ciclos: sin onValue a activos/config/dynamox completos');
  const dyn = fs.readFileSync('js/dynamox.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, HALLAZGOS_PATH\)/.test(dyn), 'dynamox: hallazgos solo ACTIVO');
  const hall = fs.readFileSync('js/hallazgos.js', 'utf8');
  assert.ok(!/onValue\(ref\(db, NODE_CICLOS_CONFIG\)/.test(hall), 'hallazgos: config con get() de claves MH');
  for (const f of ['js/portal-heatmap.js', 'js/portal-moncon-pro.js']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/onValue\(ref\(db, COL\.equiposResumen/.test(src), `${f}: resumen por delta compartido`);
    assert.match(src, /suscribirResumenEquipos\(/);
  }
  const rules = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8')).rules;
  assert.ok(rules.moncon_hallazgos_v4['.indexOn'].includes('estado'), 'índice estado publicado');
  assert.ok(rules.equipos_resumen_v1['.indexOn'].includes('actualizadoEn'), 'índice actualizadoEn publicado');
});
