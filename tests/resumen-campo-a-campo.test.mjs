// Etapa 4: ciclos-sync escribe equipos_resumen_v1/{MH} campo por campo, así no
// borra el índice guardado (equipos_resumen_v1/{MH}/salud); y las reglas ya
// permiten ese nodo a analista/administrador (no se modifican).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { construirResumenEquipoPatch } from '../js/import-incremental-core.js';
import { entradasResumenEquipo, CAMPOS_RESUMEN_EQUIPO } from '../js/resumen-equipo-core.js';

test('ciclos-sync: el resumen se escribe campo por campo y no toca «salud»', () => {
  const patch = construirResumenEquipoPatch('MH2704', { area: 'AREA 52', ultimaOm: 'DYNAMOX' });
  const e = entradasResumenEquipo('equipos_resumen_v1', 'MH2704', { ...patch, salud: { x: 1 } });
  assert.ok(Object.keys(e).every((k) => k.startsWith('equipos_resumen_v1/MH2704/')));
  assert.ok(!Object.keys(e).some((k) => /\/salud/.test(k)));
  assert.equal(e['equipos_resumen_v1/MH2704/area'], 'AREA 52');
  assert.equal(e['equipos_resumen_v1/MH2704/estadoCiclo'], null, 'los campos que no trae quedan en null (como el reemplazo)');
  CAMPOS_RESUMEN_EQUIPO.forEach((k) => assert.ok(`equipos_resumen_v1/MH2704/${k}` in e));
  assert.deepEqual(entradasResumenEquipo('equipos_resumen_v1', 'MH2704', null), {});
  const src = fs.readFileSync('js/ciclos-sync.js', 'utf8');
  assert.ok(!/\[`\$\{PATH_EQUIPOS_RESUMEN\}\/\$\{eq\}`\]\s*[:=]/.test(src) && !/multiPatch\[`\$\{PATH_EQUIPOS_RESUMEN\}\/\$\{eq\}`\]\s*=/.test(src), 'sin reemplazo del nodo completo');
  assert.equal((src.match(/entradasResumenEquipo\(PATH_EQUIPOS_RESUMEN/g) || []).length, 3);
  assert.match(src, /import \{ entradasResumenEquipo \} from '\.\/resumen-equipo-core\.js\?v=/);
});

test('firebase-rules: equipos_resumen_v1 permite escribir a analista/administrador (sin .validate)', () => {
  const reglas = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8').replace(/^\uFEFF/, ''));
  const r = reglas.rules.equipos_resumen_v1;
  assert.match(r['.write'], /administrador/);
  assert.match(r['.write'], /analista/);
  assert.equal(JSON.stringify(r).includes('.validate'), false);
});

test('firebase-rules: moncon_fichas_equipo_v1/saludHistorial lo escribe analista/administrador (sin .validate propio)', () => {
  const reglas = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8').replace(/^\uFEFF/, ''));
  const r = reglas.rules.moncon_fichas_equipo_v1;
  assert.match(r['.write'], /administrador/);
  assert.match(r['.write'], /analista/);
  assert.equal(r.saludHistorial, undefined);
  assert.equal(r.$mh, undefined, 'sin comodín que valide las llaves de primer nivel');
});
