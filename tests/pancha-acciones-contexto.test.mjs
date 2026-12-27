// Contexto de página, sugerencias por módulo, acciones con botón y la guardia
// de confirmación: un hallazgo solo se guarda con el clic del usuario.
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { leerContextoPagina, sugerenciasModulo, contextoComoTexto, detectarMhPagina } from '../js/pancha-contexto.js';
import {
  crearAccionesPagina, construirPropuestaHallazgo, crearConfirmacionUsuario, confirmarPropuesta,
  ejecutarAccionEnPagina, resumirGraficos, CONFIRMACION_VALIDA_MS
} from '../js/pancha-acciones.js';

const AHORA = Date.UTC(2026, 11, 26, 15);

function pagina(url = 'https://cio-moncon.github.io/moncon-suite-mlc/ciclos.html') {
  const dom = new JSDOM(`<!doctype html><html><head><title>Ciclos</title></head><body>
    <h1>Control de Ciclos</h1>
    <label for="areaSel">Área</label>
    <select id="areaSel"><option value="TODAS">Todas</option><option value="CHANCADO" selected>Chancado</option><option value="MOLIENDA">Molienda</option></select>
    <input id="buscar" type="search" aria-label="Buscar equipo" value="">
    <div class="hidden"><select id="oculto"><option value="X" selected>X</option></select></div>
    <button role="tab" aria-selected="true">Pendientes</button>
    <button id="btnPdf">Exportar PDF</button><button id="btnWa" title="Reporte WhatsApp">WA</button>
    <div id="panchaFloatingRoot"><select id="dentroChat"><option value="MH9999" selected>MH9999</option></select><button>PDF chat</button></div>
  </body></html>`, { url });
  return dom;
}

test('contexto: módulo, filtros visibles (sin ocultos ni el chat) y pestaña', () => {
  const dom = pagina();
  const raiz = dom.window.document.getElementById('panchaFloatingRoot');
  const ctx = leerContextoPagina(dom.window.document, dom.window.location, { raizExcluida: raiz });
  assert.equal(ctx.modulo, 'ciclos');
  assert.equal(ctx.nombreModulo, 'Control de Ciclos');
  assert.deepEqual(ctx.filtros, [{ id: 'areaSel', etiqueta: 'Área', valor: 'Chancado' }]);
  assert.equal(ctx.pestana, 'Pendientes');
  assert.equal(ctx.mh, '');
  assert.match(contextoComoTexto(ctx), /Filtros aplicados: Área=Chancado/);
});

test('contexto: MH desde ?mh= o desde el título de la ficha', () => {
  const dom = pagina('https://x/centro-operaciones.html?mh=mh-2709');
  assert.equal(detectarMhPagina(dom.window.document, dom.window.location), 'MH2709');
  const d2 = new JSDOM('<h2>Ficha MH 3323 · Harnero</h2>', { url: 'https://x/fichas-equipo.html' });
  assert.equal(detectarMhPagina(d2.window.document, d2.window.location), 'MH3323');
});

test('sugerencias por módulo; las que piden MH solo aparecen con equipo a la vista', () => {
  assert.deepEqual(sugerenciasModulo('index'), ['¿Qué tengo pendiente hoy?', 'Prioriza mi ronda', '¿Cuántos equipos están fuera de ciclo?', 'Resumen del turno para jefatura']);
  assert.ok(sugerenciasModulo('centro-operaciones', 'MH2709').includes('Analiza el MH2709'));
  assert.ok(sugerenciasModulo('centro-operaciones', '').every((s) => !s.includes('{mh}')));
  assert.ok(sugerenciasModulo('modulo-raro').length >= 2);
});

test('aplicarFiltro y generarReporte devuelven un botón; al tocarlo actúa en la página', async () => {
  const dom = pagina();
  const doc = dom.window.document;
  const raiz = doc.getElementById('panchaFloatingRoot');
  const acc = crearAccionesPagina({ doc, raizExcluida: raiz, ahora: () => AHORA });
  const f = await acc.ejecutar('aplicarFiltro', { filtro: 'area', valor: 'molienda' });
  assert.equal(f.__accion.tipo, 'filtro');
  assert.equal(doc.getElementById('areaSel').value, 'CHANCADO', 'no se aplica solo');
  let cambio = 0;
  doc.getElementById('areaSel').addEventListener('change', () => { cambio += 1; });
  assert.equal(ejecutarAccionEnPagina(f.__accion, { doc }).ok, true);
  assert.equal(doc.getElementById('areaSel').value, 'MOLIENDA');
  assert.equal(cambio, 1);
  const malo = await acc.ejecutar('aplicarFiltro', { filtro: 'area', valor: 'Puerto' });
  assert.match(malo.error, /no tiene la opción/);
  const pdf = await acc.ejecutar('generarReporte', { tipo: 'pdf' });
  assert.equal(pdf.__accion.idBoton, 'btnPdf');
  let clics = 0;
  doc.getElementById('btnPdf').addEventListener('click', () => { clics += 1; });
  ejecutarAccionEnPagina(pdf.__accion, { doc });
  assert.equal(clics, 1);
  const wa = await acc.ejecutar('generarReporte', { tipo: 'whatsapp' });
  assert.equal(wa.__accion.idBoton, 'btnWa');
  const nav = await acc.ejecutar('navegar', { modulo: 'hallazgos', mh: 'MH2709' });
  assert.equal(nav.__accion.href, 'hallazgos.html');
});

test('graficosPagina resume series de Chart.js', () => {
  const r = resumirGraficos([{ canvas: { getAttribute: (k) => (k === 'aria-label' ? 'Tendencia vibración' : null) }, config: { type: 'line' }, data: { labels: ['a', 'b', 'c'], datasets: [{ label: 'RMS', data: [1.2, 2.5, { y: 3.1 }] }] } }]);
  assert.equal(r[0].titulo, 'Tendencia vibración');
  assert.deepEqual([r[0].series[0].ultimo, r[0].series[0].minimo, r[0].series[0].maximo], [3.1, 1.2, 3.1]);
});

test('propuesta de hallazgo: formato del módulo Hallazgos y validación', () => {
  const r = construirPropuestaHallazgo({ mh: 'mh2709', severidad: 'alerta', descripcion: 'Vibración en zona C con tendencia al alza', componente: 'Motor LA' }, { ahora: AHORA, area: 'CHANCADO', autor: 'f@ndtcpf.cl' });
  assert.equal(r.ok, true);
  const h = r.propuesta.registro;
  assert.equal(h.equipo, 'MH2709');
  assert.equal(h.severidad, 'ALTA');
  assert.equal(h.estado, 'ACTIVO');
  assert.equal(h.fechaDeteccion, '2026-12-26');
  assert.equal(h.proximoSeg, '2027-01-02');
  assert.equal(h.origen, 'pancha-chat');
  assert.equal(construirPropuestaHallazgo({ mh: 'x', severidad: 'rara', descripcion: '' }).ok, false);
});

test('guardia: sin clic del usuario NO escribe; con clic escribe una vez y permite deshacer', async () => {
  const { propuesta } = construirPropuestaHallazgo({ mh: 'MH2709', severidad: 'CRITICA', descripcion: 'Fisura en polea de cola' }, { ahora: AHORA });
  const escritos = [];
  const escritor = {
    async crearHallazgo(reg) { escritos.push(reg.id); return { ok: true, id: reg.id, deshacer: async () => { escritos.pop(); return { ok: true }; } }; }
  };
  // 1) Sin confirmación, confirmación falsa del script (isTrusted false) u otra propuesta
  assert.equal((await confirmarPropuesta(propuesta, null, escritor, { ahora: AHORA })).error, 'CONFIRMACION_REQUERIDA');
  assert.equal(crearConfirmacionUsuario(propuesta, { evento: { isTrusted: false } }), null);
  assert.equal((await confirmarPropuesta(propuesta, { origen: 'modelo', propuestaId: propuesta.id, ts: AHORA }, escritor, { ahora: AHORA })).error, 'CONFIRMACION_REQUERIDA');
  assert.equal((await confirmarPropuesta(propuesta, { origen: 'clic-usuario', propuestaId: 'otra', ts: AHORA }, escritor, { ahora: AHORA })).error, 'CONFIRMACION_REQUERIDA');
  const vieja = crearConfirmacionUsuario(propuesta, { evento: { isTrusted: true }, ahora: AHORA - CONFIRMACION_VALIDA_MS - 1 });
  assert.equal((await confirmarPropuesta(propuesta, vieja, escritor, { ahora: AHORA })).error, 'CONFIRMACION_VENCIDA');
  assert.equal(escritos.length, 0);
  // 2) Clic real del usuario
  const conf = crearConfirmacionUsuario(propuesta, { evento: { isTrusted: true }, ahora: AHORA });
  const ok = await confirmarPropuesta(propuesta, conf, escritor, { ahora: AHORA });
  assert.equal(ok.ok, true);
  assert.deepEqual(escritos, [propuesta.registro.id]);
  // 3) Doble clic no duplica
  assert.equal((await confirmarPropuesta(propuesta, conf, escritor, { ahora: AHORA })).error, 'YA_GUARDADA');
  assert.equal(escritos.length, 1);
  // 4) Deshacer
  await ok.deshacer();
  assert.equal(escritos.length, 0);
});
