// Flujo completo del widget en jsdom con Firebase y Worker falsos: abre el chat,
// muestra sugerencias del módulo, pregunta, el modelo pide herramientas que se
// ejecutan con datos de RTDB, responde con botones y un borrador de hallazgo.
// Un clic generado por código (no del usuario) NO guarda el hallazgo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
import { baseDemo } from './pancha-herramientas-chat.test.mjs';

register('./fixtures/pancha-widget/cargador.mjs', import.meta.url);

const esperar = async (cond, ms = 4000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 20));
  }
  return false;
};

test('widget: pregunta → herramientas → respuesta con botón PDF y borrador que no se guarda solo', async () => {
  const dom = new JSDOM('<!doctype html><html><body><h1>Centro 360° · MH2709</h1><button id="btnPdf">Exportar PDF</button></body></html>', {
    url: 'https://cio-moncon.github.io/moncon-suite-mlc/centro-operaciones.html?mh=MH2709', pretendToBeVisual: true
  });
  const w = dom.window;
  for (const k of ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'MutationObserver', 'Event', 'HTMLElement', 'Node', 'CustomEvent']) {
    Object.defineProperty(globalThis, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  }
  w.MonconAuth = { user: { email: 'supervisor@ndtcpf.cl' } };
  const fb = await import('./fixtures/pancha-widget/firebase-falso.mjs');
  fb.estado.db = { ...baseDemo(), configuracion_ia: { pancha: { workerUrl: 'https://worker.prueba' } } };

  const pedidos = [];
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    pedidos.push({ url, body });
    const r = (json) => ({ ok: true, status: 200, json: async () => json });
    if (pedidos.length === 1) {
      return r({ ok: true, mode: 'tool_calls', modelo: 'openai/gpt-oss-120b', toolCalls: [
        { id: 'a', type: 'function', function: { name: 'resumenEquipo', arguments: '{"mh":"MH2709"}' } },
        { id: 'b', type: 'function', function: { name: 'generarReporte', arguments: '{"tipo":"pdf"}' } },
        { id: 'c', type: 'function', function: { name: 'proponerHallazgo', arguments: '{"mh":"MH2709","severidad":"ALTA","descripcion":"Vibración en zona C con tendencia al alza en motor LA."}' } }
      ] });
    }
    const tool = body.messages.find((m) => m.role === 'tool' && m.tool_call_id === 'a');
    const datos = JSON.parse(tool.content.replace(/…\(recortado\)$/, ''));
    return r({ ok: true, mode: 'text', rawText: `MH2709: índice de salud ${datos.indiceSalud.valor}, dictamen ${datos.dictamen.codigo}. Te dejé el PDF y un borrador. [Centro 360°]` });
  };

  await import('../js/pancha-widget.js');
  const $ = (id) => document.getElementById(id);
  assert.ok($('panchaFabBtn'), 'el widget se montó');
  $('panchaFabBtn').click();
  assert.equal($('panchaPanel').classList.contains('hidden'), false);
  const chips = Array.from($('panchaSugerencias').querySelectorAll('button')).map((b) => b.textContent);
  assert.ok(chips.includes('Analiza el MH2709'), `sugerencias: ${chips.join(' | ')}`);

  $('panchaChatInput').value = '¿Cómo está este equipo?';
  $('panchaChatForm').dispatchEvent(new w.Event('submit', { cancelable: true }));
  const listo = await esperar(() => /índice de salud \d+/.test($('panchaChatLog').textContent));
  assert.ok(listo, `sin respuesta: ${$('panchaChatLog').textContent.slice(-300)}`);

  // El modelo recibió el contexto de la página y el resultado de la herramienta
  assert.match(pedidos[0].body.messages[0].content, /Equipo a la vista: MH2709/);
  assert.equal(pedidos[0].url, 'https://worker.prueba/api/pancha/analizar');
  assert.ok(pedidos[0].body.tools.some((t) => t.function.name === 'pendientesHoy'));

  const botones = Array.from($('panchaChatLog').querySelectorAll('button')).map((b) => b.textContent);
  assert.ok(botones.includes('Generar PDF'));
  assert.ok(botones.includes('Confirmar y guardar'));

  // Un clic por código (isTrusted = false) no puede guardar el hallazgo.
  const confirmar = Array.from($('panchaChatLog').querySelectorAll('button')).find((b) => b.textContent === 'Confirmar y guardar');
  confirmar.click();
  await esperar(() => /No pude guardar/.test($('panchaChatLog').textContent), 1000);
  assert.equal(fb.estado.escrituras.length, 0, 'sin el clic del usuario no se escribe nada');
  assert.ok(Object.keys(fb.estado.db.moncon_hallazgos_v4).every((k) => !k.includes('-P')));

  // Botón PDF: al tocarlo usa el botón del módulo
  let clicsPdf = 0;
  $('btnPdf').addEventListener('click', () => { clicsPdf += 1; });
  Array.from($('panchaChatLog').querySelectorAll('button')).find((b) => b.textContent === 'Generar PDF').click();
  assert.equal(clicsPdf, 1);
});
