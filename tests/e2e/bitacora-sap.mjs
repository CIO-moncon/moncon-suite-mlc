// ============================================================================
// bitacora-sap.mjs — Control SAP › Reporte WhatsApp como bitácora diaria, en el
// navegador con el Firebase falso (nada sale a la base real).
// ----------------------------------------------------------------------------
// Día 05-01-2027: 2 OM, 1 hallazgo creado ese día con un texto largo de varias
// líneas y 2 hallazgos con control ese día. Se comprueba que el texto sale
// COMPLETO (sin «…»), con la sección «Seguimientos realizados», una línea en
// blanco entre bloques y los saltos del usuario; que otro día no entra; que
// «Abrir WhatsApp» con un texto largo copia todo y abre wa.me sin ?text (no lo
// corta); que a 390 px la ventana no desborda; axe en claro y oscuro. La página
// no escribe nada. Capturas y el texto de muestra en $CAPTURAS (si se define).
// Módulo Seguimientos: el control del día de MH2704 (con valores) entra con el
// mismo formato; el eco HAL_h2 (sin valores, mismo hallazgo con control ese día)
// no se repite; «Seguimientos de la semana: 2 · sin OM: 1».
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { DATOS_PRUEBA } from './datos-prueba.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, '../..', process.env.SITIO || '.');
const FALSO = path.resolve(AQUI, 'firebase-falso');
const CAPTURAS = process.env.CAPTURAS || '';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };

const DIA = '2027-01-05';
const LARGO = 'Se observa aumento sostenido de la velocidad RMS en el rodamiento lado acople del motor, con componentes a 1x y 2x de giro y bandas laterales alrededor de la frecuencia de engrane del reductor; se recomienda revisar alineamiento, torque de pernos de anclaje y estado de la grasa en la próxima detención programada, y medir nuevamente a los 7 días para confirmar la tendencia antes de emitir aviso.';

function datos() {
  const d = JSON.parse(JSON.stringify(DATOS_PRUEBA));
  d.sap_ordenes_v2 = {
    o1: { numeroOrden: '300123456', tagEquipo: 'MH2704', area: 'AREA 52', descripcionTrabajo: `${LARGO} Orden completa.`, semanaPlanificada: 'PMS02-2027', fechaProgramada: DIA, estadoSAP: 'NOTI', tieneAdjunto: true, tipoOrden: 'PROGRAMADA' },
    o2: { numeroOrden: '200987654', tagEquipo: 'MH3101', area: 'AREA 31', descripcionTrabajo: 'Medición de vibraciones emergente', semanaPlanificada: 'PMS02-2027', fechaProgramada: DIA, estadoSAP: 'PENDIENTE', tieneAdjunto: false, tipoOrden: 'EMERGENTE', motivoDesviacion: 'Equipo detenido por operación.\nSe reprograma para el turno B.' },
    o4: { numeroOrden: '300555777', tagEquipo: 'MH2704', area: 'AREA 52', descripcionTrabajo: 'Control de seguimiento', semanaPlanificada: 'PMS01-2027', fechaProgramada: '2027-01-07', estadoSAP: 'PENDIENTE', tieneAdjunto: false, tipoOrden: 'PROGRAMADA' },
    o3: { numeroOrden: '300000001', tagEquipo: 'MH0001', area: 'AREA 1', descripcionTrabajo: 'Otro día', semanaPlanificada: 'PMS02-2027', fechaProgramada: '2027-01-06', estadoSAP: 'PENDIENTE', tieneAdjunto: false }
  };
  d.moncon_hallazgos_v4 = {
    h1: { id: 'h1', equipo: 'MH2704', area: 'AREA 52', componente: 'Motor eléctrico', severidad: 'ALTA', estado: 'ACTIVO', fechaDeteccion: DIA, tecnica: 'VIBRACION',
      descripcion: `${LARGO}\nTemperatura de carcasa 78.5 °C.\nSin ruido anormal.`, accion: 'Revisar alineamiento.\nCambiar grasa.', aviso: '10456789' },
    h2: { id: 'h2', equipo: 'MH3101', area: 'AREA 31', componente: 'Polea cola', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-12-10', freqDias: 7, enSeguimiento: true,
      seguimientos: [{ fecha: '2026-12-17', nota: 'Primer control' }, { fecha: DIA, nota: `${LARGO} Nota de control.\nSe toma muestra de grasa.`, proximo: '2027-01-12' }] },
    h3: { id: 'h3', equipo: 'MH1520', area: 'AREA 15', componente: 'Reductor', severidad: 'MEDIA', estado: 'ACTIVO', fechaDeteccion: '2026-11-01', freqDias: 14,
      seguimientos: [{ fecha: DIA, nota: 'Control realizado sin observaciones nuevas; se reprograma el seguimiento.', proximo: '2027-01-19', auto: true }] },
    h4: { id: 'h4', equipo: 'MH9999', area: 'AREA 1', componente: 'Bomba', estado: 'ACTIVO', fechaDeteccion: '2027-01-04', seguimientos: [{ fecha: '2027-01-04', nota: 'Control de otro día' }] }
  };
  const ts = Date.parse(`${DIA}T13:00:00Z`);
  d.moncon_fichas_equipo_v1 = {
    seguimientos: {
      MH2704: {
        SEG_M: { id: 'SEG_M', mh: 'MH2704', area: 'AREA 52', titulo: 'Rodamiento LA motor', estado: 'ACTIVO', origen: { tipo: 'aviso_tag', detalle: 'A1 7,8 mm/s H LA' },
          puntos: [{ id: 'm1h', nombre: 'M1H' }, { id: 'm2h', nombre: 'M2H' }], plan: { frecuenciaDias: 7 }, proximoControl: '2027-01-07',
          controles: { C1: { fecha: DIA, ts, fuente: 'manual', resultados: [{ punto: 'M1H', valor: 7.9, unidad: 'mm/s', nivel: 'A1' }, { punto: 'M2H', valor: 3.4, unidad: 'mm/s', nivel: 'NORMAL' }], tendencia: 'EMPEORA', decision: 'ACORTAR', frecuenciaDe: 14, frecuenciaA: 7, motivoCodigo: 'CRUZA_A1', nota: 'Sube en H LA.\nSe revisa lubricación.', por: 'F. Leiva' } },
          eventos: { E1: { fecha: DIA, ts, tipo: 'CONTROL', controlId: 'C1' }, E2: { fecha: DIA, ts: ts + 1, tipo: 'FRECUENCIA_ACORTADA', de: 14, a: 7, motivoCodigo: 'CRUZA_A1', controlId: 'C1' } } }
      },
      MH3101: {
        HAL_h2: { id: 'HAL_h2', mh: 'MH3101', area: 'AREA 31', titulo: 'Polea cola', estado: 'ACTIVO', origen: { tipo: 'hallazgo', hallazgoId: 'h2' }, plan: { frecuenciaDias: 7 }, proximoControl: '2027-01-12',
          eventos: { E1: { fecha: DIA, ts, tipo: 'FRECUENCIA_ACORTADA', de: 14, a: 7, motivoCodigo: 'OTRO', motivoTexto: 'Cambio de frecuencia en Hallazgos' } }, controles: {} }
      },
      MH2501: {
        SEG_W: { id: 'SEG_W', mh: 'MH2501', area: 'AREA 51', titulo: 'Chancador', estado: 'ACTIVO', origen: { tipo: 'manual' }, plan: { frecuenciaDias: 7 }, proximoControl: '2027-01-08', eventos: {}, controles: {} }
      }
    }
  };
  return d;
}

const srv = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const f = path.join(RAIZ, p === '/' ? 'index.html' : p);
  if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${srv.address().port}/`;
const nav = await chromium.launch();
const estado = fs.readFileSync(path.join(FALSO, 'estado.js'), 'utf8');

async function contexto(d, { ancho = 1366, tema = 'light' } = {}) {
  const ctx = await nav.newContext({ serviceWorkers: 'block', viewport: { width: ancho, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(([x, t]) => {
    globalThis.__monconDatos = x; globalThis.__monconEscrituras = [];
    globalThis.__abiertos = []; globalThis.__copiado = '';
    window.open = (u) => { globalThis.__abiertos.push(String(u)); return null; };
    try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (s) => { globalThis.__copiado = String(s); } } }); } catch { /* sin clipboard */ }
    try { localStorage.setItem('moncon_recorrido_portal_v1', '1'); localStorage.setItem('moncon_tremor_tema', t); } catch { /* sin storage */ }
  }, [d, tema]);
  await ctx.route(/gstatic\.com\/firebasejs\/[^/]+\/firebase-(app|database|auth|storage)\.js/, (route) => {
    const n = route.request().url().match(/firebase-(app|database|auth|storage)\.js/)[1];
    const cuerpo = fs.readFileSync(path.join(FALSO, `${n}.js`), 'utf8');
    route.fulfill({ contentType: 'text/javascript', body: /from '\.\/estado\.js'/.test(cuerpo) ? estado + '\n' + cuerpo.replace(/^import .*from '\.\/estado\.js';?$/m, '') : cuerpo });
  });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)(?!www\.gstatic\.com)/, (r) => r.abort());
  return ctx;
}
const fallas = [];
const ok = (cond, msg) => { if (!cond) fallas.push(msg); console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}`); };

async function abrirBitacora(ctx) {
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(String(e)));
  await page.goto(`${BASE}control-sap.html`, { waitUntil: 'load' });
  await page.waitForSelector('#btnWhatsappReport', { state: 'visible', timeout: 25000 });
  await page.waitForFunction(() => document.querySelectorAll('#sapTableBody tr, tbody tr').length > 0 || document.body.dataset.cargado, null, { timeout: 25000 }).catch(() => {});
  await page.click('#btnWhatsappReport');
  await page.waitForSelector('#whatsappModal:not(.hidden)', { timeout: 10000 });
  await page.fill('#waDateInput', DIA);
  await page.dispatchEvent('#waDateInput', 'change');
  await page.waitForFunction(() => /2 OM del día/.test(document.getElementById('waCountBadge')?.textContent || ''), null, { timeout: 15000 });
  return { page, errores };
}

for (const [ancho, tema] of [[1366, 'light'], [390, 'light'], [390, 'dark']]) {
  const ctx = await contexto(datos(), { ancho, tema });
  const { page, errores } = await abrirBitacora(ctx);
  const et = `${ancho}px ${tema}`;
  const txt = await page.inputValue('#waPreviewText');
  const badge = await page.textContent('#waCountBadge');
  if (ancho === 1366) {
    ok(/1 hallazgo · 3 seguimientos/.test(badge || ''), `badge cuenta hallazgos y seguimientos (hallazgos + módulo): ${badge}`);
    ok(txt.startsWith('*Bitácora diaria SAP'), 'título «Bitácora diaria SAP»');
    ok(!txt.includes('…'), 'sin elipsis');
    ok(txt.split(LARGO).length - 1 === 3, 'el texto largo sale completo en la OM, el hallazgo y el seguimiento');
    ok(txt.includes('🟣 *Seguimientos realizados el 05-01-2027: 3*'), 'sección de seguimientos del día');
    ok(txt.includes('🟣 *Seguimientos realizados el 05-01-2027: 3*\nSeguimientos de la semana: 2 · sin OM: 1\n'), 'línea «Seguimientos de la semana» del módulo');
    ok(/• \*MH2704\* · AREA 52 · Rodamiento LA motor\n   Origen: Aviso TAG · A1 7,8 mm\/s H LA\n   Puntos: M1H, M2H\n   Valores:\n      M1H: 7,9 mm\/s \(A1\)\n      M2H: 3,4 mm\/s \(Normal\)\n   Tendencia: Empeora\n   Observación:\n      Sube en H LA\.\n      Se revisa lubricación\.\n   Decisión: Acortar frecuencia: 14 → 7 días\n   Motivo: Cruza A1\n   Próximo control: 07-01-2027\n   Registró: F\. Leiva/.test(txt), 'control del módulo con el mismo formato (un campo por línea, valores por punto)');
    ok(txt.split('• *MH3101*').length - 1 === 2, 'el eco del hallazgo en el módulo no se repite (MH3101 solo en la OM y en su seguimiento)');
    ok(/• \*MH3101\* · AREA 31 · Polea cola\n   Origen: Hallazgo · Polea cola · detectado 10-12-2026\n   Observación:\n      [^\n]+Nota de control\.\n      Se toma muestra de grasa\.\n   Frecuencia: cada 7 días\n   Próximo control: 12-01-2027/.test(txt), 'bloque del seguimiento con un campo por línea y los saltos de la nota');
    ok(/   Descripción:\n      [^\n]+\n      Temperatura de carcasa 78,5 °C\.\n      Sin ruido anormal\./.test(txt), 'descripción del hallazgo completa y en sus líneas');
    ok(/   Motivo:\n      Equipo detenido por operación\.\n      Se reprograma para el turno B\./.test(txt), 'motivo de la OM en sus líneas');
    ok(txt.split('\n').every((l, i, a) => !l.startsWith('• *MH') || a[i - 1] === ''), 'línea en blanco antes de cada bloque de equipo');
    ok(!/MH9999|MH0001/.test(txt), 'lo de otro día no entra');
    ok(!/\n\n\n/.test(txt), 'sin líneas en blanco dobles');
    // Abrir WhatsApp con texto largo: se copia completo y wa.me va sin ?text
    await page.click('#btnOpenWhatsappWeb');
    await page.waitForFunction(() => globalThis.__abiertos.length > 0, null, { timeout: 5000 }).catch(() => {});
    const [abiertos, copiado] = await page.evaluate(() => [globalThis.__abiertos, globalThis.__copiado]);
    ok(encodeURIComponent(txt).length > 2000, `el texto de prueba es largo (${encodeURIComponent(txt).length} > 2000 codificado)`);
    ok(abiertos[0] === 'https://wa.me/', `wa.me sin ?text para no cortar: ${abiertos[0]}`);
    ok(copiado === txt, 'se copió el texto completo al portapapeles');
    if (CAPTURAS) { fs.mkdirSync(CAPTURAS, { recursive: true }); fs.writeFileSync(path.join(CAPTURAS, 'bitacora-diaria-muestra.txt'), txt + '\n'); }
  } else {
    const desb = await page.evaluate(() => {
      const m = document.querySelector('#whatsappModal [role="dialog"]');
      const r = m.getBoundingClientRect();
      return { dialogo: r.right <= window.innerWidth + 1 && r.left >= -1, pagina: document.documentElement.scrollWidth <= window.innerWidth + 1 };
    });
    ok(desb.dialogo && desb.pagina, `${et}: la ventana no desborda (${JSON.stringify(desb)})`);
    await page.addScriptTag({ content: AXE });
    const viol = await page.evaluate(async () => {
      const r = await globalThis.axe.run('#whatsappModal', { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } });
      return r.violations.map((v) => `${v.id}: ${v.nodes.length}`);
    });
    ok(!viol.length, `${et}: axe sin violaciones en la ventana ${viol.join(', ')}`);
    if (CAPTURAS) {
      fs.mkdirSync(CAPTURAS, { recursive: true });
      await page.evaluate(() => { const ta = document.getElementById('waPreviewText'); ta.rows = 60; const d = document.querySelector('#whatsappModal [role="dialog"]'); d.style.maxHeight = 'none'; d.parentElement.style.alignItems = 'flex-start'; d.parentElement.style.position = 'absolute'; });
      await page.locator('#whatsappModal [role="dialog"]').screenshot({ path: path.join(CAPTURAS, `bitacora-diaria-390-${tema}.png`) });
    }
  }
  const escrituras = await page.evaluate(() => globalThis.__monconEscrituras.length);
  ok(escrituras === 0, `${et}: la página no escribe en la base (${escrituras})`);
  ok(!errores.length, `${et}: sin errores de página ${errores.join(' | ')}`);
  await ctx.close();
}

await nav.close();
srv.close();
if (fallas.length) { console.error(`\n${fallas.length} falla(s)`); process.exit(1); }
console.log('\nbitacora-sap: todo OK');
