// ============================================================================
// paradas-hora-inicio.test.mjs — cierre auditoría 2026-12-26.
// "Registrar detención" pide la hora de inicio (opcional, HH:MM). Vacía no se
// escribe; los cálculos (confiabilidad-detenciones.js) ya la usan si existe.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import { normalizarHoraInicio } from '../js/paradas-core.js';
import { secuenciaEquipo } from '../js/confiabilidad-detenciones.js';

test('normalizarHoraInicio: HH:MM válida o vacía', () => {
  assert.equal(normalizarHoraInicio('14:30'), '14:30');
  assert.equal(normalizarHoraInicio('7:05'), '07:05');
  assert.equal(normalizarHoraInicio(' 00:00 '), '00:00');
  for (const v of ['', null, undefined, '24:00', '12:60', '1430', 'abc', '12:3']) assert.equal(normalizarHoraInicio(v), '', String(v));
});

test('el formulario tiene "Hora de inicio" opcional con su etiqueta', () => {
  const html = marcadoPagina('paradas.html');
  assert.match(html, /<label for="detHora"[^>]*>Hora de inicio <span[^>]*>\(opcional\)<\/span><\/label><input id="detHora" type="time"/);
  assert.ok(!/id="detHora"[^>]*required/.test(html), 'no es obligatorio');
});

test('guardarDetencion escribe `hora` solo si viene y no toca registros existentes', () => {
  const src = fs.readFileSync('js/paradas.js', 'utf8');
  const g = src.slice(src.indexOf('async function guardarDetencion'), src.indexOf('function recomputar'));
  assert.match(g, /const hora = normalizarHoraInicio\(horaTxt\);/);
  assert.match(g, /\.\.\.\(hora \? \{ hora \} : \{\}\),/);
  // Una sola escritura: la llave nueva bajo detenciones (no reescribe el nodo ni otras llaves).
  assert.equal((g.match(/\b(update|set|remove|push)\(/g) || []).length, 1);
  assert.ok(g.includes('/detenciones`), { [key]: data })'));
  // Mismo armado del objeto que en la página, con y sin hora.
  const armar = (horaTxt) => { const hora = normalizarHoraInicio(horaTxt); return { fecha: '2026-12-20', mh: 'MH2705', ...(hora ? { hora } : {}) }; };
  assert.ok(!('hora' in armar('')), 'vacía: la llave no se escribe');
  assert.equal(armar('9:15').hora, '09:15');
});

test('con hora, la secuencia ordena las fallas del mismo día por esa hora', () => {
  const seq = secuenciaEquipo([
    { fecha: '2026-12-20', mh: 'MH2705', tipo: 'IMPREVISTA', horas: 1, hora: normalizarHoraInicio('16:00') },
    { fecha: '2026-12-20', mh: 'MH2705', tipo: 'IMPREVISTA', horas: 1, hora: normalizarHoraInicio('8:00') }
  ]);
  assert.equal(seq.length, 2);
  assert.ok(seq[0].start < seq[1].start);
  assert.equal(seq[1].start - seq[0].start, 8 * 3600000);
});
