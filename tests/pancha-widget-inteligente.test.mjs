// Widget de PanchItA: usa el bucle con herramientas, muestra sugerencias por
// módulo y solo escribe un hallazgo tras el clic del usuario en «Confirmar».
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { construirPanelChatHtml, MENSAJE_BIENVENIDA, formatearRespuestaAgente } from '../js/pancha-chat-core.js';

test('el widget usa el agente con herramientas y deja el /agente anterior como plan B', () => {
  const w = fs.readFileSync('js/pancha-widget.js', 'utf8');
  assert.match(w, /ejecutarAgenteChat\(\{/);
  assert.match(w, /conjuntos: \[lectura, acciones(, \.\.\.herramientasDePagina\(\))?\]/);
  assert.match(w, /leerContextoPagina\(document, window\.location, \{ raizExcluida: root \}\)/);
  assert.match(w, /consultarAgentePancha\(\{/);
  assert.match(w, /renderSugerencias/);
  assert.match(w, /import\('\.\/pancha-herramientas-chat\.js\?v=/);
});

test('panel: contenedor de sugerencias accesible y bienvenida que explica lo que hace', () => {
  const html = construirPanelChatHtml('');
  assert.match(html, /id="panchaSugerencias" role="group" aria-label="Sugerencias para este módulo"/);
  assert.match(MENSAJE_BIENVENIDA, /pendiente/);
  assert.match(MENSAJE_BIENVENIDA, /confirmes/);
});

test('el widget no tiene ninguna ruta de escritura sin la tarjeta de confirmación', () => {
  
  const w = fs.readFileSync('js/pancha-widget.js', 'utf8');
  const tools = fs.readFileSync('js/pancha-herramientas-chat.js', 'utf8') + fs.readFileSync('js/pancha-agente-chat.js', 'utf8') + fs.readFileSync('js/pancha-acciones.js', 'utf8') + fs.readFileSync('js/pancha-contexto.js', 'utf8');
  assert.doesNotMatch(tools, /\b(set|update|push|remove)\(ref\(/, 'las herramientas del chat no escriben en RTDB');
  // El widget no escribe; la única escritura vive en pancha-rtdb-chat.js y solo se llama desde la tarjeta.
  assert.doesNotMatch(w, /\b(set|update|push|remove)\(ref\(/);
  const rt = fs.readFileSync('js/pancha-rtdb-chat.js', 'utf8');
  assert.equal((rt.match(/\bupdate\(ref\(/g) || []).length, 2, 'crear el hallazgo y deshacerlo');
  assert.doesNotMatch(rt, /\bset\(ref\(|\bpush\(ref\(|\bremove\(ref\(/);
  assert.equal((w.match(/escritorHallazgos/g) || []).length, 2, 'importado y usado solo en confirmarPropuesta');
  assert.match(w, /crearConfirmacionUsuario\(prop, \{ evento: ev \}\)/);
  assert.match(w, /confirmarPropuesta\(prop, confirmacion, escritorHallazgos\)/);
});

test('respuesta del /agente con borrador sugerido: avisa que no guardó nada', () => {
  const m = formatearRespuestaAgente({ observaciones: ['Vibración MH9010: CRITICO.'], borradoresSugeridos: [{ mh: 'MH9010', criticidad: 'CRITICO' }] });
  assert.match(m.texto, /registrar un hallazgo CRITICO en MH9010/);
  assert.match(m.texto, /no guardé nada/);
});
