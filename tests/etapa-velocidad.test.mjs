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
