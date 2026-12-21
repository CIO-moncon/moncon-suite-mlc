import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  calcularSemanaPms,
  semanaPmsActiva,
  inicioSemanaPmsISO,
  normalizarCodigoPms,
  compararSemanasPms,
  ultimasSemanasPms,
  formatearFechaCL
} from '../js/semana-pms.js';

import {
  normalizarCodigoMh,
  contarEquipos
} from '../js/equipos-maestro.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('semana-pms: calcula semana ISO-8601/SAP consistente en America/Santiago', () => {
  assert.equal(semanaPmsActiva('2026-12-07'), 'PMS50-2026');
  assert.equal(semanaPmsActiva('2026-12-14'), 'PMS51-2026');
  assert.equal(semanaPmsActiva('2026-12-17'), 'PMS51-2026');
  // 2026 tiene 53 semanas ISO, pero la compañía fusionó la 52 y la 53 en PMS52-2026
  const w53 = calcularSemanaPms('2026-12-31');
  assert.equal(w53.code, 'PMS52-2026');
  assert.equal(w53.weekNumber, 52);
  assert.equal(calcularSemanaPms('2027-01-03').code, 'PMS52-2026');
  assert.equal(calcularSemanaPms('2027-01-04').code, 'PMS01-2027');
  assert.equal(inicioSemanaPmsISO('PMS52-2026'), '2026-12-21');
});

test('semana-pms: frontera horaria UTC vs America/Santiago (madrugada UTC es dia anterior en Chile)', () => {
  // 2026-12-14T01:30:00Z = 2026-12-13 22:30 en America/Santiago (domingo de PMS50-2026)
  const dt = new Date('2026-12-14T01:30:00Z');
  assert.equal(semanaPmsActiva(dt), 'PMS50-2026');
  assert.equal(formatearFechaCL('2026-12-17'), '17-12-2026');
});

test('semana-pms: normalizarCodigoPms, compararSemanasPms y ultimasSemanasPms', () => {
  assert.equal(normalizarCodigoPms('pms5-2026'), 'PMS05-2026');
  assert.equal(normalizarCodigoPms('53', '2026-12-17'), 'PMS52-2026');
  assert.equal(normalizarCodigoPms('PMS53-2026'), 'PMS52-2026');
  assert.ok(compararSemanasPms('PMS53-2026', 'PMS51-2026') > 0);
  const last8 = ultimasSemanasPms(8, '2026-12-17');
  assert.equal(last8.length, 8);
  assert.equal(last8[last8.length - 1], 'PMS51-2026');
});

test('equipos-maestro: contarEquipos con universos explicitos y regla MH', () => {
  assert.equal(normalizarCodigoMh(' mh2712 '), 'MH2712');
  assert.equal(normalizarCodigoMh('AR52'), '');

  const resActivos = contarEquipos({
    activosCriticos: {
      MH2709: { area: 'AR52' },
      MH2712: { area: 'AR52' },
      INVALIDO: { area: 'AR52' }
    }
  }, { universo: 'activos_criticos' });
  assert.equal(resActivos.total, 2);
  assert.match(resActivos.textoKpi, /2 activos críticos/);

  const resCiclos = contarEquipos({
    ciclosRecords: [
      { e: 'MH2709' },
      { e: 'MH2712' },
      { e: 'MH3471' },
      { e: 'AR52' }
    ]
  }, { universo: 'ruta_ciclo' });
  assert.equal(resCiclos.total, 3);
  assert.match(resCiclos.textoKpi, /3 en ruta de ciclo/);
});

test('ciclos.js: no contiene datos reales de produccion embebidos en SEED_RECORDS', () => {
  const ciclosPath = path.join(ROOT, 'js', 'ciclos.js');
  const content = fs.readFileSync(ciclosPath, 'utf8');
  assert.ok(content.length < 150000, `js/ciclos.js demasiado grande (${content.length} bytes), revisar datos embebidos`);
  assert.ok(!content.includes('31697541'), 'No debe contener OMs reales de produccion');
  assert.ok(!content.includes('31725905'), 'No debe contener OMs reales de produccion');
  assert.ok(content.includes('MH9001'), 'Debe conservar solo datos anonimos demo para emulador');
});
