// Lecturas acotadas (velocidad 2): dos módulos que piden la misma copia en la misma
// página comparten una sola descarga, con el mismo resultado que dos get() separados.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crearLectorCompartido } from '../js/rtdb-lectura-core.js';

const leer = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const snapDe = (datos) => ({ val: () => JSON.parse(JSON.stringify(datos)) });

test('misma clave en vuelo: una sola descarga y cada uno recibe su propio objeto', async () => {
  let llamadas = 0; let soltar;
  const get = () => { llamadas += 1; return new Promise((ok) => { soltar = () => ok(snapDe({ h1: { estado: 'ACTIVO' } })); }); };
  const leerC = crearLectorCompartido(get);
  const a = leerC('rtdb_hallazgos_historico', 'q');
  const b = leerC('rtdb_hallazgos_historico', 'q');
  await Promise.resolve(); await Promise.resolve();
  soltar();
  const [sa, sb] = await Promise.all([a, b]);
  assert.equal(llamadas, 1);
  const va = sa.val(); const vb = sb.val();
  assert.deepEqual(va, vb);
  va.h1.estado = 'RESUELTO';
  assert.equal(vb.h1.estado, 'ACTIVO', 'un llamador no ve lo que otro modifica');
});

test('claves distintas no se mezclan; recién llegada se reutiliza dentro de la vigencia y después vuelve a la red', async () => {
  let llamadas = 0; let t = 1000;
  const leerC = crearLectorCompartido(async (q) => { llamadas += 1; return snapDe({ q }); }, () => t);
  const [x, y] = await Promise.all([leerC('a', 1, 60000), leerC('b', 2, 60000)]);
  assert.deepEqual(x.val(), { q: 1 }); assert.deepEqual(y.val(), { q: 2 });
  assert.equal(llamadas, 2);
  t += 30000; await leerC('a', 1, 60000);
  assert.equal(llamadas, 2, 'dentro de la vigencia se usa la descarga de esta página');
  t += 31000; await leerC('a', 1, 60000);
  assert.equal(llamadas, 3, 'vencida, vuelve a la red');
  await leerC('a', 1); await leerC('a', 1);
  assert.equal(llamadas, 5, 'sin vigencia (ttl 0) solo se comparte lo que está en vuelo');
});

test('un error se entrega a todos los que esperaban y libera la clave', async () => {
  let n = 0;
  const leerC = crearLectorCompartido(async () => { n += 1; if (n === 1) throw new Error('sin red'); return snapDe({ ok: 1 }); });
  const r = await Promise.allSettled([leerC('k', 0), leerC('k', 0)]);
  assert.deepEqual(r.map((x) => x.status), ['rejected', 'rejected']);
  assert.deepEqual((await leerC('k', 0)).val(), { ok: 1 });
});

test('leerConCache usa la lectura compartida; Mapa comparte la copia del historial con el portal', () => {
  const rl = leer('js/rtdb-lectura.js');
  assert.match(rl, /const getCompartido = crearLectorCompartido\(get\);/);
  assert.match(rl, /await getCompartido\(clave, consulta, ttlMs\)/);
  assert.doesNotMatch(rl.slice(rl.indexOf('export async function leerConCache')), /await get\(consulta\)/);
  assert.match(leer('js/mapa-planta.js'), /clave: 'rtdb_historial_informes',\s*\n\s*consulta: ref\(db, PATH_HISTORIAL\)/);
  assert.match(leer('js/portal-controlador.js'), /clave: 'rtdb_historial_informes',\s*\n\s*consulta: ref\(db, nodeHistorial\)/);
});
