// Bucle de razonamiento de PanchItA con un modelo falso: pide herramientas,
// recibe resultados, responde; las acciones vuelven como botones y los
// hallazgos como propuestas que nunca se guardan solas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ejecutarAgenteChat, construirPromptSistema, extraerLlamadas, limpiarRespuesta,
  serializarConversacion, crearLlamadorModeloWorker, MAX_PASOS_CHAT
} from '../js/pancha-agente-chat.js';
import { crearHerramientasLectura } from '../js/pancha-herramientas-chat.js';
import { crearAccionesPagina } from '../js/pancha-acciones.js';
import { baseDemo, lectorMemoria } from './pancha-herramientas-chat.test.mjs';

const AHORA = Date.UTC(2026, 11, 26, 15);
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });

function modeloGuionado(guion) {
  const vistos = [];
  const fn = async (req) => {
    vistos.push(req);
    const paso = guion[vistos.length - 1];
    if (!paso) return { content: 'fin' };
    return typeof paso === 'function' ? paso(req) : paso;
  };
  fn.vistos = vistos;
  return fn;
}

const herramientas = (registro = []) => [
  crearHerramientasLectura(lectorMemoria(baseDemo(), registro), { ahora: () => AHORA }),
  crearAccionesPagina({ ahora: () => AHORA, contexto: { mh: 'MH2709' } })
];

test('varios pasos: pide resumenEquipo y pendientesHoy, luego responde con las cifras', async () => {
  const modelo = modeloGuionado([
    { tool_calls: [call('a', 'resumenEquipo', { mh: 'MH2709' })], modelo: 'groq/gpt-oss-120b' },
    (req) => {
      const tool = req.messages.filter((m) => m.role === 'tool');
      assert.equal(tool.length, 1);
      const r = JSON.parse(tool[0].content.replace(/…\(recortado\)$/, ''));
      assert.equal(r.mh, 'MH2709');
      return { tool_calls: [call('b', 'pendientesHoy', {})] };
    },
    (req) => {
      const r = JSON.parse(req.messages.filter((m) => m.role === 'tool')[0].content.replace(/…\(recortado\)$/, ''));
      return { content: `**MH2709**: índice de salud ${r.indiceSalud.valor}, dictamen ${r.dictamen.codigo}. [Centro 360°]` };
    }
  ]);
  const out = await ejecutarAgenteChat({ pregunta: 'Analiza este equipo', contexto: { modulo: 'centro-operaciones', nombreModulo: 'Centro 360°', mh: 'MH2709' }, conjuntos: herramientas(), llamarModelo: modelo });
  assert.equal(out.pasos, 3);
  assert.deepEqual(out.herramientasUsadas, ['resumenEquipo', 'pendientesHoy']);
  assert.match(out.texto, /^MH2709: índice de salud \d+, dictamen [A-Z_]+/);
  assert.ok(out.fuentes.includes('Centro 360°'));
  assert.equal(out.modelo, 'groq/gpt-oss-120b');
  // El contexto de página llega en el prompt de sistema
  assert.match(modelo.vistos[0].messages[0].content, /Equipo a la vista: MH2709/);
});

test('memoria corta: el historial va antes de la pregunta', async () => {
  const modelo = modeloGuionado([{ content: 'Sí, el mismo equipo.' }]);
  await ejecutarAgenteChat({
    pregunta: '¿y el aceite?', historial: [{ role: 'user', content: 'Analiza el MH2709' }, { role: 'assistant', content: 'MH2709 en SEGUIMIENTO.' }],
    conjuntos: herramientas(), llamarModelo: modelo
  });
  const roles = modelo.vistos[0].messages.map((m) => m.role);
  assert.deepEqual(roles, ['system', 'user', 'assistant', 'user']);
});

test('acciones y propuestas: botones y borrador, sin escribir nada', async () => {
  const registro = [];
  const modelo = modeloGuionado([
    { tool_calls: [call('n', 'navegar', { modulo: 'centro-operaciones', mh: 'MH2709' }), call('h', 'proponerHallazgo', { mh: 'MH2709', severidad: 'ALTA', descripcion: 'Vibración 5,4 mm/s en zona C, tendencia al alza.' })] },
    { content: 'Te dejé el botón y el borrador para que lo confirmes.' }
  ]);
  const out = await ejecutarAgenteChat({ pregunta: 'Crea un hallazgo', conjuntos: herramientas(registro), llamarModelo: modelo });
  assert.equal(out.acciones[0].tipo, 'navegar');
  assert.equal(out.acciones[0].href, 'centro-operaciones.html?mh=MH2709');
  assert.equal(out.propuestas[0].tipo, 'hallazgo');
  assert.equal(out.propuestas[0].registro.equipo, 'MH2709');
  assert.equal(out.propuestas[0].estado, undefined);
  // El modelo no ve las claves internas
  const tool = modelo.vistos[1].messages.filter((m) => m.role === 'tool').map((m) => m.content).join('');
  assert.doesNotMatch(tool, /__propuesta|__accion/);
  assert.ok(registro.every(([op]) => ['get', 'queryEq', 'queryRange'].includes(op)));
});

test('tope de pasos: tras 5 rondas de herramientas pide la respuesta final sin tools', async () => {
  let n = 0;
  const modelo = async (req) => {
    n += 1;
    if (req.toolChoice === 'none') { assert.equal(req.tools.length, 0); return { content: 'Resumen final.' }; }
    return { tool_calls: [call(`c${n}`, 'kpisPlanta', { vuelta: n })] };
  };
  const out = await ejecutarAgenteChat({ pregunta: 'x', conjuntos: herramientas(), llamarModelo: modelo });
  assert.equal(n, MAX_PASOS_CHAT + 1);
  assert.equal(out.texto, 'Resumen final.');
});

test('llamadas repetidas usan caché y herramientas desconocidas no rompen', async () => {
  const registro = [];
  const modelo = modeloGuionado([
    { tool_calls: [call('1', 'kpisPlanta', {}), call('2', 'kpisPlanta', {}), call('3', 'borrarTodo', {})] },
    (req) => {
      const t = req.messages.filter((m) => m.role === 'tool');
      assert.equal(t.length, 3);
      assert.match(t[2].content, /desconocida/);
      return { content: 'ok' };
    }
  ]);
  const out = await ejecutarAgenteChat({ pregunta: 'kpi', conjuntos: herramientas(registro), llamarModelo: modelo });
  assert.deepEqual(out.herramientasUsadas, ['kpisPlanta', 'borrarTodo']);
});

test('extraerLlamadas acepta JSON en el texto y limpiarRespuesta quita markdown', () => {
  const l = extraerLlamadas({ content: '```json\n{"name":"kpisPlanta","arguments":{}}\n```' }, new Set(['kpisPlanta']));
  assert.equal(l[0].nombre, 'kpisPlanta');
  assert.deepEqual(extraerLlamadas({ content: '{"name":"otra"}' }, new Set(['kpisPlanta'])), []);
  assert.equal(limpiarRespuesta('<think>x</think>## Hola\n* uno\n**dos**'), 'Hola\n- uno\ndos');
});

test('prompt de sistema: dominio MONCON, reglas de no inventar y no guardar', () => {
  const p = construirPromptSistema({ modulo: 'ciclos', nombreModulo: 'Control de Ciclos', filtros: [{ etiqueta: 'Área', valor: 'CHANCADO' }] }, { fechaHoy: '2026-12-26' });
  assert.match(p, /Mina Los Colorados/);
  assert.match(p, /ISO 20816/);
  assert.match(p, /ISO 4406/);
  assert.match(p, /BPFO/);
  assert.match(p, /RUL/);
  assert.match(p, /Nunca inventes/);
  assert.match(p, /No puedes guardar/);
  assert.match(p, /Área=CHANCADO/);
});

test('crearLlamadorModeloWorker manda messages + prompt serializado y entiende tool_calls', async () => {
  const pedidos = [];
  const fetchFalso = async (url, init) => {
    pedidos.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    return { ok: true, status: 200, json: async () => ({ ok: true, mode: 'tool_calls', toolCalls: [call('x', 'kpisPlanta', {})], modelo: 'openai/gpt-oss-120b' }) };
  };
  const llamar = crearLlamadorModeloWorker({ obtenerUrl: async () => 'https://w.example/', obtenerToken: async () => 'tok', fetchImpl: fetchFalso });
  const msgs = [{ role: 'system', content: 'S' }, { role: 'user', content: 'hola' }];
  const r = await llamar({ messages: msgs, tools: [{ type: 'function', function: { name: 'kpisPlanta' } }] });
  assert.equal(pedidos[0].url, 'https://w.example/api/pancha/analizar');
  assert.equal(pedidos[0].auth, 'Bearer tok');
  assert.equal(pedidos[0].body.systemPrompt, 'S');
  assert.match(pedidos[0].body.prompt, /Usuario: hola/);
  assert.deepEqual(pedidos[0].body.messages, msgs);
  assert.equal(pedidos[0].body.expectJson, false);
  assert.equal(r.tool_calls[0].function.name, 'kpisPlanta');
  const sinUrl = crearLlamadorModeloWorker({ obtenerUrl: async () => '', obtenerToken: async () => 't', fetchImpl: fetchFalso });
  await assert.rejects(sinUrl({ messages: msgs }), /WORKER_NOT_CONFIGURED/);
  assert.match(serializarConversacion([{ role: 'tool', name: 'kpisPlanta', content: '{"a":1}' }]), /Resultado de kpisPlanta/);
});
