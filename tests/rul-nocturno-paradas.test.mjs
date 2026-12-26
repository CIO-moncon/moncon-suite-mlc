// Auditoría 2026-12-26 #1: el RUL nocturno está en días reales, con los límites
// del equipo, y Paradas no arma un P1 CRÍTICO con datos que no lo respaldan.
// Además la copia en Python (scripts/rul_compartido.py) da los mismos números
// que calcularRul / resolverLimitesVibracionEquipo de JS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { calcularRul, rulDePrediccion } from '../js/decision-rul.js';
import { resolverLimitesVibracionEquipo } from '../js/umbrales-norma.js';
import { construirAlcanceParada } from '../js/paradas-core.js';

const DIA = 86400000;
const ahora = Date.UTC(2026, 11, 26, 12);
const PY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/rul_compartido.py');
const py = (modo, entrada) => {
  const r = spawnSync('python3', [PY, modo], { input: JSON.stringify(entrada), encoding: 'utf8' });
  if (r.error || r.status !== 0) return { sinPython: true, err: r.stderr || String(r.error) };
  return JSON.parse(r.stdout);
};
const hayPython = !py('limites', {}).sinPython;

test('Paradas ignora el rulDias antiguo (en muestras) y no da P1 sin tendencia firme', () => {
  assert.equal(rulDePrediccion({ rulDias: 3 }), null); // formato antiguo: número de muestras
  const legado = construirAlcanceParada({ predictivos: { MH2710: { rulDias: 3 } } });
  assert.equal(legado.length, 0);

  const pocoFirme = construirAlcanceParada({ predictivos: { MH2710: { rulDias: 5, rulUnidad: 'dias', rulTendenciaFirme: false } } });
  assert.equal(pocoFirme[0].severidad, 'ALTA');
  assert.notEqual(pocoFirme[0].ventanaParada, 'Parada Próxima');
  assert.match(pocoFirme[0].descripcion, /poco firme/);

  const firme = construirAlcanceParada({ predictivos: { MH2710: { rulDias: 5, rulUnidad: 'dias', rulTendenciaFirme: true, rulLimite: 7.1 } } });
  assert.equal(firme[0].severidad, 'CRITICA');
  assert.equal(firme[0].riesgo.codigo, 'P1');
  assert.match(firme[0].descripcion, /7\.1 mm\/s/);
});

test('Python y JS calculan el mismo RUL (días desde hoy) y los mismos límites ISO', { skip: !hayPython && 'sin python3' }, () => {
  const casos = [
    // 6 mensuales 2,0 → 3,5 (la última hoy)
    { pts: [0, 1, 2, 3, 4, 5].map((i) => ({ ms: ahora - (150 - 30 * i) * DIA, val: 2 + 0.3 * i })), umbral: 7.1 },
    // medición vieja ya cruzada
    { pts: [0, 1, 2, 3, 4].map((i) => ({ ms: ahora - (100 - 10 * i) * DIA, val: 3 + 0.5 * i })), umbral: 7.1 },
    // plana, superada, ruido
    { pts: [{ ms: ahora - 9 * DIA, val: 2 }, { ms: ahora - DIA, val: 2 }], umbral: 4.5 },
    { pts: [{ ms: ahora - 9 * DIA, val: 4 }, { ms: ahora - DIA, val: 4.6 }], umbral: 4.5 },
    { pts: [3.1, 2.9, 3.4, 3.3, 3.8, 3.6, 4.0, 3.9, 4.3].map((v, i) => ({ ms: ahora - (80 - 10 * i) * DIA, val: v })), umbral: 4.5 }
  ];
  for (const c of casos) {
    const js = calcularRul({ ...c, ahora });
    const p = py('rul', { ...c, ahora });
    assert.equal(p.dias ?? Infinity, js.dias, JSON.stringify(c));
    assert.equal(p.diasDesdeUltimo ?? Infinity, js.diasDesdeUltimo);
    assert.equal(p.superado, js.superado);
    assert.equal(p.yaCruzo, js.yaCruzo);
    assert.equal(p.tendenciaFirme, js.tendenciaFirme);
    assert.ok(Math.abs(p.pendiente - js.pendiente) < 1e-9);
  }
  const fichas = [{}, { descripcion: 'Chancador primario' }, { tipo: 'Reductor planetario' }, { grupoIso: '1', soporteIso: 'flexible' }, { nombre: 'Bomba pulpa', grupoIso: 'Grupo 2' }];
  for (const f of fichas) {
    const js = resolverLimitesVibracionEquipo(f);
    const p = py('limites', f);
    assert.deepEqual({ ab: p.ab, bc: p.bc, cd: p.cd, grupo: p.grupo, soporte: p.soporte }, { ab: js.ab, bc: js.bc, cd: js.cd, grupo: js.grupo, soporte: js.soporte });
  }
});

test('Python arma una serie por punto + eje y el máximo global por fecha, como el Centro 360°', { skip: !hayPython && 'sin python3' }, () => {
  const reg = (fecha, la, lb) => ({ fecha, pulleys: [{ elemento: 'Polea motriz', laVib: la, lbVib: lb }] });
  const r = py('series', { registros: [reg('2026-12-20', '3,1', '2'), reg('01-12-2026', '2.5', '4,2')] });
  assert.deepEqual(r.global.map((x) => [x.fecha, x.val]), [['2026-12-01', 4.2], ['2026-12-20', 3.1]]);
  assert.deepEqual(Object.keys(r.puntos).sort(), ['[VIB] Polea motriz L/A (mm/s)', '[VIB] Polea motriz L/B (mm/s)']);
});
