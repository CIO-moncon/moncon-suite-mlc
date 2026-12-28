// Umbrales ISO editables por equipo (roadmap fase 4): activos_criticos/{mh}/limitesIsoEquipo
// manda sobre el grupo y el soporte en JS y en Python; solo un Administrador lo
// cambia, con confirmación y auditoría; sin el campo todo sigue igual.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { marcadoPagina } from './marcado-paginas.mjs';
import { resolverLimitesVibracionEquipo, limitesVibracionEquipo, normalizarLimitesIsoEquipo, evaluarVibracionIso } from '../js/umbrales-norma.js';
import { puedeEditarLimitesEquipo, prepararCambioLimites, guardarLimitesEquipo } from '../js/limites-equipo-core.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PY = path.join(RAIZ, 'scripts/rul_compartido.py');
const py = (entrada) => {
  const r = spawnSync('python3', [PY, 'limites'], { input: JSON.stringify(entrada), encoding: 'utf8' });
  if (r.error || r.status !== 0) return { sinPython: true };
  return JSON.parse(r.stdout);
};
const hayPython = !py({}).sinPython;
const propio = (bc, cd, extra = {}) => ({ bc, cd, autor: 'Admin Prueba', fecha: '2026-12-27T03:00:00.000Z', activo: true, ...extra });

test('limitesIsoEquipo manda sobre el grupo, el soporte y el selector manual', () => {
  const chancador = { descripcion: 'Chancador primario', grupoIso: '1', soporteIso: 'flexible' };
  const sin = resolverLimitesVibracionEquipo(chancador);
  assert.equal(sin.cd, 11.0);
  assert.equal(sin.porEquipo, undefined);
  const con = resolverLimitesVibracionEquipo({ ...chancador, limitesIsoEquipo: propio(5, 8.5) });
  assert.deepEqual([con.ab, con.bc, con.cd, con.grupo, con.soporte, con.porEquipo], [3.5, 5, 8.5, 'grupo1', 'flexible', true]);
  assert.match(con.norma, /propios del equipo/);
  assert.equal(con.autorLimites, 'Admin Prueba');
  // el selector manual del Centro 360° no lo pisa
  const man = limitesVibracionEquipo({ ...chancador, limitesIsoEquipo: propio(5, 8.5) }, { grupo: 'grupo2', soporte: 'rigido' });
  assert.equal(man.cd, 8.5);
  assert.equal(man.origen, 'equipo');
  assert.equal(limitesVibracionEquipo(chancador, { grupo: 'grupo2', soporte: 'rigido' }).cd, 4.5);
  // A/B baja si queda sobre el B/C propio; el semáforo usa los propios
  const bajo = resolverLimitesVibracionEquipo({ limitesIsoEquipo: propio(1.2, 2) });
  assert.equal(bajo.ab, 0.6);
  assert.equal(evaluarVibracionIso(2.1, { limitesIsoEquipo: propio(1.2, 2) }).nivel, 'CRITICO');
  assert.equal(evaluarVibracionIso(2.1, {}).nivel, 'PRECAUCION');
});

test('sin el campo, inválido o retirado (activo: false) todo sigue igual', () => {
  const base = resolverLimitesVibracionEquipo({ tipo: 'Reductor planetario' });
  for (const raw of [undefined, null, {}, 'x', [], propio(0, 4), propio(5, 4), propio(5, 60), propio('a', 4), propio(true, 4), propio(3, 6, { activo: false })]) {
    assert.deepEqual(resolverLimitesVibracionEquipo({ tipo: 'Reductor planetario', limitesIsoEquipo: raw }), base, JSON.stringify(raw));
  }
  assert.deepEqual(normalizarLimitesIsoEquipo({ bc: '3,456', cd: 6 }), { bc: 3.46, cd: 6, autor: '', fecha: '' });
});

test('solo Administrador puede preparar el cambio', () => {
  assert.equal(puedeEditarLimitesEquipo('administrador'), true);
  assert.equal(puedeEditarLimitesEquipo('Administrador'), true);
  for (const rol of ['analista', 'supervisor', 'mandante', 'lector', '', undefined]) {
    assert.equal(puedeEditarLimitesEquipo(rol), false, String(rol));
    const p = prepararCambioLimites({ mh: 'MH2704', bc: 3, cd: 6, rol });
    assert.equal(p.ok, false);
  }
  const ok = prepararCambioLimites({ mh: 'mh2704', bc: '3,2', cd: 6, rol: 'administrador', autor: 'A', ahora: new Date('2026-12-27T03:00:00Z') });
  assert.equal(ok.ok, true);
  assert.equal(ok.ok && ok.ruta, 'activos_criticos/MH2704/limitesIsoEquipo');
  assert.deepEqual(ok.ok && ok.valor, { bc: 3.2, cd: 6, autor: 'A', fecha: '2026-12-27T03:00:00.000Z', activo: true });
  assert.equal(prepararCambioLimites({ mh: 'MH2704', bc: 6, cd: 3, rol: 'administrador' }).ok, false);
});

test('no escribe ni audita sin confirmación; con confirmación escribe una vez y audita', async () => {
  const escrituras = []; const auditoria = [];
  const base = { mh: 'MH2704', bc: 3, cd: 6, rol: 'administrador', autor: 'A', escribir: async (r, v) => { escrituras.push([r, v]); }, auditar: (...a) => { auditoria.push(a); } };
  assert.deepEqual(await guardarLimitesEquipo({ ...base, confirmar: async () => false }), { ok: false, motivo: 'cancelado' });
  assert.deepEqual(await guardarLimitesEquipo({ ...base, confirmar: () => undefined }), { ok: false, motivo: 'cancelado' });
  let preguntas = 0;
  const analista = await guardarLimitesEquipo({ ...base, rol: 'analista', confirmar: async () => { preguntas += 1; return true; } });
  assert.equal(analista.ok, false);
  assert.equal(preguntas, 0, 'a un analista ni siquiera se le pregunta');
  assert.equal(escrituras.length, 0);
  assert.equal(auditoria.length, 0);
  const r = await guardarLimitesEquipo({ ...base, confirmar: async (q) => /B\/C 3 mm\/s y C\/D 6 mm\/s/.test(q) });
  assert.equal(r.ok, true);
  assert.equal(escrituras.length, 1);
  assert.equal(escrituras[0][0], 'activos_criticos/MH2704/limitesIsoEquipo');
  assert.deepEqual(auditoria[0].slice(0, 2), ['editar_limites_equipo', 'MH2704']);
  // Volver a la norma no borra: deja activo: false y también audita
  const q = await guardarLimitesEquipo({ ...base, quitar: true, actual: escrituras[0][1], confirmar: async () => true });
  assert.equal(q.ok, true);
  assert.equal(escrituras[1][1].activo, false);
  assert.equal(escrituras[1][1].bc, 3);
  assert.equal(auditoria[1][0], 'quitar_limites_equipo');
});

test('JS y Python resuelven los mismos límites con y sin limitesIsoEquipo', { skip: !hayPython && 'sin python3' }, () => {
  const fichas = [
    {}, { descripcion: 'Chancador primario' }, { tipo: 'Reductor planetario' }, { grupoIso: '1', soporteIso: 'flexible' },
    { limitesIsoEquipo: propio(3.2, 6) }, { descripcion: 'Chancador primario', limitesIsoEquipo: propio('3,456', '7,1') },
    { tipo: 'Reductor planetario', limitesIsoEquipo: propio(1.5, 2.5) }, { limitesIsoEquipo: propio(1.2, 2) },
    { limitesIsoEquipo: propio(3, 6, { activo: false }) }, { limitesIsoEquipo: propio(6, 3) }, { limitesIsoEquipo: propio(true, 3) },
    { limitesIsoEquipo: propio(2.345, 4.005) }, { limitesIsoEquipo: { bc: 2, cd: 51 } }
  ];
  for (const f of fichas) {
    const js = resolverLimitesVibracionEquipo(f);
    const p = py(f);
    const campos = (o) => ({ ab: o.ab, bc: o.bc, cd: o.cd, norma: o.norma, grupo: o.grupo, soporte: o.soporte, porEquipo: o.porEquipo || false, autor: o.autorLimites || '', fecha: o.fechaLimites || '' });
    assert.deepEqual(campos(p), campos(js), JSON.stringify(f));
  }
});

test('la ficha técnica edita los umbrales con rol, confirmación y auditoría; las reglas lo exigen', () => {
  const js = readFileSync(path.join(RAIZ, 'js/fichas-equipo.js'), 'utf8');
  const html = marcadoPagina('fichas-equipo.html');
  assert.match(html, /id="limEquipoSeccion"/);
  assert.match(html, /src="\.\/js\/audit\.js\?v=/);
  assert.match(js, /guardarLimitesEquipo\(\{/);
  assert.match(js, /window\.MonconUI\.confirm\(/);
  assert.match(js, /window\.MonconAudit\.log\('fichas-equipo'/);
  const reglas = JSON.parse(readFileSync(path.join(RAIZ, 'firebase-rules.json'), 'utf8'));
  const v = reglas.rules.activos_criticos.$mh.limitesIsoEquipo['.validate'];
  assert.match(v, /'administrador'/);
  assert.match(v, /newData\.child\('cd'\)\.val\(\) > newData\.child\('bc'\)\.val\(\)/);
});
