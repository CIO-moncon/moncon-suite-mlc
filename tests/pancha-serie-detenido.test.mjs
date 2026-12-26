// ============================================================================
// pancha-serie-detenido.test.mjs — cierre auditoría 2026-12-26.
// La herramienta serieVibracion de Pancha ignora el rms de una lectura con
// equipoDetenido === true, igual que dynamox-core.js (cambio mínimo de lectura).
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { crearEjecutorHerramientas } from '../js/pancha/herramientas.js';

const DB = {
  'moncon_mediciones_tag_v1/MH2704': {
    a: { fecha: '2026-12-20', punto: 'LA', rms: 2.1 },
    b: { fecha: '2026-12-21', punto: 'LA', rms: 0.1, equipoDetenido: true },
    c: { fecha: '2026-12-22', punto: 'LA', rms: 2.4, equipoDetenido: false },
    d: { fecha: '2026-12-23', punto: 'LA', vib: 3.0, equipoDetenido: true }
  }
};

test('serieVibracion no usa el rms de un día con el equipo detenido', async () => {
  const exec = crearEjecutorHerramientas(async (ruta) => DB[ruta] ?? null);
  const r = await exec.ejecutar('serieVibracion', { mh: 'MH2704' });
  const fechas = r.serie.map((p) => p.fecha);
  assert.ok(!fechas.includes('2026-12-21'), 'rms con equipoDetenido=true queda fuera');
  assert.ok(fechas.includes('2026-12-20') && fechas.includes('2026-12-22'));
  assert.ok(fechas.includes('2026-12-23'), 'solo se ignora el rms; vib medido sigue igual');
  assert.equal(r.muestras, 3);
});
