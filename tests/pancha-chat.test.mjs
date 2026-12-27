// ============================================================================
// PanchItA como chat libre (auditoría ETAPA CRÍTICA #1)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  agregarMensaje,
  leerHistorial,
  detectarMhEnTexto,
  moduloDesdeRuta,
  formatearRespuestaAgente,
  mensajeErrorChat,
  construirPanelChatHtml,
  construirHistorialParaAgente,
  CHAT_MAX_MENSAJES
} from '../js/pancha-chat-core.js';

test('Chat: la respuesta directa del agente se muestra tal cual, con sus fuentes', () => {
  const msg = formatearRespuestaAgente({
    ok: true,
    directo: true,
    respuesta: 'Equipos fuera de ciclo (TODAS): 120 de 267 equipos en ruta de ciclo · 12 sin medición (misma regla que Control de Ciclos, fecha ref. 2026-12-19).',
    citas: [{ modulo: 'ciclos_registros_v2' }, { modulo: 'moncon_ciclos_config_v3' }, { modulo: 'ciclos_registros_v2' }]
  });
  assert.equal(msg.autor, 'pancha');
  assert.match(msg.texto, /120 de 267/);
  assert.doesNotMatch(msg.texto, /NORMAL/);
  assert.deepEqual(msg.fuentes, ['ciclos_registros_v2', 'moncon_ciclos_config_v3']);
});

test('Chat: observaciones y propuestas del flujo de agentes; sin datos no inventa', () => {
  const m1 = formatearRespuestaAgente({ observaciones: ['Equipo MH2709 (AREA 49) evaluado bajo ISO 20816-3.'], propuestasCreadas: [{ id: 'p1' }] });
  assert.match(m1.texto, /MH2709/);
  assert.match(m1.texto, /1 propuesta para revisión humana/);
  const m2 = formatearRespuestaAgente({ ok: true, observaciones: [] });
  assert.match(m2.texto, /No encontré datos/);
});

test('Chat: historial con tope, tolerante a datos corruptos y detección de MH / módulo', () => {
  let h = [];
  for (let i = 0; i < CHAT_MAX_MENSAJES + 5; i += 1) h = agregarMensaje(h, { autor: i % 2 ? 'pancha' : 'usuario', texto: `m${i}` });
  assert.equal(h.length, CHAT_MAX_MENSAJES);
  assert.equal(h[h.length - 1].texto, `m${CHAT_MAX_MENSAJES + 4}`);
  assert.deepEqual(agregarMensaje([], { autor: 'usuario', texto: '   ' }), []);
  assert.deepEqual(leerHistorial('{no es json'), []);
  assert.equal(leerHistorial(JSON.stringify(h)).length, CHAT_MAX_MENSAJES);
  assert.equal(detectarMhEnTexto('analiza el mh2709 por favor'), 'MH2709');
  assert.equal(detectarMhEnTexto('¿Cuántos equipos están fuera de ciclo?'), '');
  assert.equal(moduloDesdeRuta('/moncon-suite-mlc/ciclos.html'), 'ciclos');
  assert.equal(moduloDesdeRuta('/'), 'index');
  assert.match(mensajeErrorChat(new Error('RATE_LIMITED')), /límite/);
  assert.match(mensajeErrorChat(new Error('WORKER_NOT_CONFIGURED')), /administrador/);
});

test('Chat: marcado accesible (role="log", aria-live, etiqueta del campo, sin campos de equipo/nota)', () => {
  const html = construirPanelChatHtml('');
  assert.match(html, /id="panchaChatLog"[^>]*role="log"/);
  assert.match(html, /role="log"[^>]*aria-live="polite"/);
  assert.match(html, /<label for="panchaChatInput"/);
  assert.match(html, /id="panchaChatEstado" role="status"/);
  assert.match(html, /aria-label="Enviar pregunta"/);
  assert.doesNotMatch(html, /panchaMhInput|panchaDescInput/);
});

test('Widget: envía la conversación a /api/pancha/agente y no usa el formulario de diagnóstico', () => {
  const src = fs.readFileSync('js/pancha-widget.js', 'utf8');
  assert.match(src, /consultarAgentePancha\(/);
  assert.doesNotMatch(src, /analizarConPancha|panchaQuickForm|panchaMhInput|panchaDescInput/);
  assert.match(src, /aria-expanded/);
  assert.match(src, /key === 'Escape'/);
  assert.match(src, /input\.focus\(\)/);
  // El formulario anterior solo lo usaba este widget (cargado desde js/ui.js)
  const ui = fs.readFileSync('js/ui.js', 'utf8');
  assert.match(ui, /pancha-widget\.js\?v=\d{4}-\d{2}-\d{2}[0-9a-z]+/);
});

test('Chat: historial corto para el agente (6 turnos, ~600 por turno, ~3.000 total, sin errores)', () => {
  let h = [];
  for (let i = 0; i < 10; i += 1) {
    h = agregarMensaje(h, { autor: i % 2 ? 'pancha' : 'usuario', texto: `mensaje ${i}` });
  }
  h = agregarMensaje(h, { autor: 'pancha', texto: 'No pude obtener respuesta', error: true });
  const corto = construirHistorialParaAgente(h);
  assert.equal(corto.length, 6);
  assert.deepEqual(corto[0], { role: 'user', content: 'mensaje 4' });
  assert.deepEqual(corto[5], { role: 'assistant', content: 'mensaje 9' });
  assert.ok(corto.every((t) => t.role === 'user' || t.role === 'assistant'));

  let largos = [];
  for (let i = 0; i < 6; i += 1) largos = agregarMensaje(largos, { autor: i % 2 ? 'pancha' : 'usuario', texto: 'x'.repeat(1000) });
  const rec = construirHistorialParaAgente(largos);
  assert.ok(rec.every((t) => t.content.length <= 600));
  assert.ok(rec.reduce((n, t) => n + t.content.length, 0) <= 3000);
  assert.deepEqual(construirHistorialParaAgente([]), []);
});

test('Chat: botón accesible «Nueva conversación» y el historial no se escribe en RTDB', () => {
  const html = construirPanelChatHtml('');
  assert.match(html, /<button id="panchaClearBtn" type="button"[^>]*aria-label="Nueva conversación"/);
  const src = fs.readFileSync('js/pancha-widget.js', 'utf8');
  assert.match(src, /historial: historialPrevio/);
  assert.match(src, /sessionStorage\.setItem\(CHAT_STORAGE_KEY/);
  assert.doesNotMatch(src, /firebase-database|\bset\(ref\(|update\(ref\(/);
});
