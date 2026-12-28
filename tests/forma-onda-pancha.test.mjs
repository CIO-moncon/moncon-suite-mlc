// Forma de onda: diagnóstico compartido pantalla/PanchItA, herramienta
// formaOndaCargada en el bucle del agente y almacén local (IndexedDB).
import test from 'node:test';
import { marcadoPagina } from './marcado-paginas.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generarSenalSintetica, analizarFormaOnda } from '../js/workers/forma-onda-core.js';
import { diagnosticoFormaOnda, resumenFormaOndaPancha, crearHerramientaFormaOnda, espectroEnVelocidad, HERRAMIENTA_FORMA_ONDA } from '../js/forma-onda-diagnostico.js';
import { ejecutarAgenteChat } from '../js/pancha-agente-chat.js';
import { registroDeSenal, guardarSenal, listarSenales, leerSenal, borrarSenal, MAX_MUESTRAS_GUARDADAS } from '../js/forma-onda-almacen.js';

const RPM = 1480;
const FACT_6316 = { bpfo: 3.06, bpfi: 4.94, bsf: 2.02, ftf: 0.38 }; // órdenes típicos de un 63xx (para la prueba)

test('diagnóstico: falla de pista externa sintética → rodamiento indicado en BPFO con las frecuencias del giro', () => {
  const f1 = RPM / 60;
  const s = generarSenalSintetica({ tipo: 'pista_externa', rpm: RPM, duracion: 4, frecuencias: { bpfo: FACT_6316.bpfo * f1 } });
  const res = analizarFormaOnda(s.datos, s.fs, { stft: false });
  const d = diagnosticoFormaOnda(res, { rpm: RPM, rodamiento: { codigo: '6316', factores: FACT_6316 }, unidad: 'g' });
  assert.equal(d.rodamiento.resultado, 'indicada');
  assert.equal(d.rodamiento.candidatos[0].clave, 'bpfo');
  assert.ok(Math.abs(d.rodamiento.frecuencias.bpfo - FACT_6316.bpfo * f1) < 0.01);
  const r = resumenFormaOndaPancha(s, res, d);
  assert.equal(r.rodamiento.resultado, 'indicada');
  assert.equal(r.envolvente.origenBanda, 'kurtograma');
  assert.ok(r.metricas.curtosis > 4);
  assert.equal(r.verdadSintetica.tipo, 'pista_externa');
  assert.ok(JSON.stringify(r).length < 4000, 'resumen compacto para el modelo');
});

test('diagnóstico: engrane sintético con dientes → modulado; sin RPM no inventa 1X', () => {
  const s = generarSenalSintetica({ tipo: 'engrane', rpm: RPM, duracion: 4, dientes: 19 });
  const res = analizarFormaOnda(s.datos, s.fs, { stft: false });
  assert.equal(diagnosticoFormaOnda(res, { rpm: RPM, dientes: 19, unidad: 'g' }).engrane.estado, 'modulado');
  const sin = diagnosticoFormaOnda(res, { dientes: 19 });
  assert.equal(sin.ejeHz, null);
  assert.equal(sin.engrane, null);
  assert.deepEqual(sin.ejes, []);
});

test('espectro en velocidad: g y m/s² se integran; mm/s queda; desconocida queda sin convertir', () => {
  const esp = { freqs: [0, 1, 10, 100], mags: [1, 1, 1, 1], df: 1 };
  const g = espectroEnVelocidad(esp, 'g');
  assert.ok(g.enVelocidad);
  assert.equal(g.mags[1], 0, 'bajo 2 Hz se anula');
  assert.ok(Math.abs(g.mags[2] - 9806.65 / (2 * Math.PI * 10)) < 1e-9);
  assert.ok(Math.abs(espectroEnVelocidad(esp, 'm/s²').mags[3] - 1000 / (2 * Math.PI * 100)) < 1e-9);
  assert.equal(espectroEnVelocidad(esp, 'mm/s').enVelocidad, true);
  assert.equal(espectroEnVelocidad(esp, 'u. normalizada').enVelocidad, false);
});

test('herramienta formaOndaCargada: sin señal avisa; con señal responde y acepta otro rodamiento o dientes', async () => {
  let estado = null;
  const h = crearHerramientaFormaOnda(() => estado, { frecuencias: async (c) => (c === '6316' ? { codigo: '6316', factores: FACT_6316 } : null) });
  assert.match((await h.ejecutar('formaOndaCargada', {})).error, /No hay una forma de onda/);
  const s = generarSenalSintetica({ tipo: 'pista_externa', rpm: RPM, duracion: 4, frecuencias: { bpfo: FACT_6316.bpfo * RPM / 60 } });
  estado = { senal: { ...s, unidad: 'g' }, resultado: analizarFormaOnda(s.datos, s.fs, { stft: false }), opciones: { rpm: RPM, unidad: 'g' } };
  const sinRod = await h.ejecutar('formaOndaCargada', {});
  assert.equal(sinRod.rodamiento, null);
  const conRod = await h.ejecutar('formaOndaCargada', { rodamiento: '6316' });
  assert.equal(conRod.rodamiento.resultado, 'indicada');
  assert.match((await h.ejecutar('formaOndaCargada', { rodamiento: 'XYZ' })).error, /no está en la base/);
  assert.equal((await h.ejecutar('otra', {})).error, 'Herramienta desconocida: otra');
});

test('PanchItA usa la herramienta de la página en su bucle (conjuntos extra)', async () => {
  const s = generarSenalSintetica({ tipo: 'desbalance', rpm: RPM, duracion: 2 });
  const estado = { senal: { ...s, unidad: 'g' }, resultado: analizarFormaOnda(s.datos, s.fs, { stft: false }), opciones: { rpm: RPM, unidad: 'g' } };
  const pagina = crearHerramientaFormaOnda(() => estado);
  const lectura = { herramientas: [], nombres: [], ejecutar: async () => ({}) };
  let paso = 0;
  let vistoTool = null;
  const llamarModelo = async ({ messages, tools }) => {
    paso += 1;
    assert.ok(tools.some((t) => t.function.name === 'formaOndaCargada'));
    if (paso === 1) return { tool_calls: [{ id: 'c1', type: 'function', function: { name: 'formaOndaCargada', arguments: '{}' } }] };
    vistoTool = JSON.parse(messages.find((m) => m.role === 'tool').content);
    return { content: 'Desbalance: 1X domina.' };
  };
  const r = await ejecutarAgenteChat({ pregunta: '¿qué tiene la señal?', conjuntos: [lectura, pagina], llamarModelo });
  assert.equal(r.texto, 'Desbalance: 1X domina.');
  assert.deepEqual(r.herramientasUsadas, ['formaOndaCargada']);
  assert.ok(vistoTool.patronesEje.some((p) => p.patron === 'Desbalance'));
  assert.ok(r.fuentes.some((f) => /forma de onda/.test(f)));
});

test('el widget suma las herramientas que registra la página y la UI registra formaOndaCargada', () => {
  const w = fs.readFileSync('js/pancha-widget.js', 'utf8');
  assert.match(w, /conjuntos: \[lectura, acciones, \.\.\.herramientasDePagina\(\)\]/);
  assert.match(w, /formaOndaCargada: 'la forma de onda cargada'/);
  const ui = fs.readFileSync('js/forma-onda-ui.js', 'utf8');
  assert.match(ui, /MonconPanchaHerramientasPagina/);
  assert.equal(HERRAMIENTA_FORMA_ONDA.function.name, 'formaOndaCargada');
  const html = marcadoPagina('espectros-ia.html');
  assert.match(html, /forma-onda-ui\.js\?v=\d{4}-\d{2}-\d{2}[0-9a-z]+/);
  assert.match(html, /id="foSection"/);
  assert.match(html, /solo en este equipo/);
});

// ---------------------------------------------------------------- almacén
function idbFalso() {
  const bases = new Map();
  const asinc = (fn) => setTimeout(fn, 0);
  return {
    open(nombre) {
      const req = {};
      asinc(() => {
        let db = bases.get(nombre);
        const nueva = !db;
        if (!db) { db = { stores: new Map() }; bases.set(nombre, db); }
        const api = {
          objectStoreNames: { contains: (n) => db.stores.has(n) },
          createObjectStore: (n) => { db.stores.set(n, new Map()); },
          close() {},
          transaction(nombres) {
            const tx = { oncomplete: null, onerror: null, onabort: null };
            let pendientes = 0;
            const fin = () => { if (pendientes === 0) asinc(() => tx.oncomplete && tx.oncomplete()); };
            const pedir = (valor) => { const r = {}; pendientes++; asinc(() => { r.result = valor(); if (r.onsuccess) r.onsuccess(); pendientes--; fin(); }); return r; };
            tx.objectStore = (n) => {
              const st = db.stores.get(n);
              const clave = (v, k) => (k !== undefined ? k : v.id);
              return {
                put: (v, k) => pedir(() => { st.set(clave(v, k), v); }),
                get: (k) => pedir(() => st.get(k)),
                getAll: () => pedir(() => Array.from(st.values())),
                delete: (k) => pedir(() => { st.delete(k); })
              };
            };
            asinc(fin);
            return tx;
          }
        };
        req.result = api;
        if (nueva && req.onupgradeneeded) req.onupgradeneeded();
        if (req.onsuccess) req.onsuccess();
      });
      return req;
    }
  };
}

test('almacén local: guarda, lista, lee y borra señales solo en IndexedDB', async () => {
  const idb = idbFalso();
  const s = generarSenalSintetica({ tipo: 'desbalance', duracion: 0.1 });
  const meta = await guardarSenal({ ...s, mh: 'mh2709' }, { idb });
  assert.equal(meta.mh, 'MH2709');
  assert.equal(meta.muestras, s.datos.length);
  const lista = await listarSenales({ idb });
  assert.equal(lista.length, 1);
  assert.equal(lista[0].datos, undefined, 'la lista no carga las muestras');
  const leida = await leerSenal(meta.id, { idb });
  assert.ok(leida.datos instanceof Float32Array);
  assert.ok(Math.abs(leida.datos[100] - s.datos[100]) < 1e-6);
  await borrarSenal(meta.id, { idb });
  assert.equal((await listarSenales({ idb })).length, 0);
  assert.equal(await leerSenal(meta.id, { idb }), null);
  await assert.rejects(() => listarSenales({ idb: null }), /IndexedDB/);
});

test('registroDeSenal valida fs, largo y tope de muestras', () => {
  assert.throws(() => registroDeSenal({ fs: 0, datos: new Float64Array(100) }), /frecuencia/);
  assert.throws(() => registroDeSenal({ fs: 100, datos: new Float64Array(4) }), /corta/);
  assert.throws(() => registroDeSenal({ fs: 100, datos: { length: MAX_MUESTRAS_GUARDADAS + 1 } }), /máximo/);
  const r = registroDeSenal({ fs: 1000, datos: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], nombre: 'x' }, { ahora: 5, id: 'a' });
  assert.equal(r.meta.id, 'a');
  assert.equal(r.meta.duracion, 0.016);
  assert.ok(r.datos instanceof Float32Array);
});

test('el almacén nunca toca Firebase ni Storage', () => {
  const src = fs.readFileSync('js/forma-onda-almacen.js', 'utf8') + fs.readFileSync('js/forma-onda-ui.js', 'utf8') + fs.readFileSync('js/forma-onda-diagnostico.js', 'utf8');
  assert.doesNotMatch(src, /firebase-config|from '.\/firebase|storage-diferido|uploadBytes/);
});
