// Dynamox: el día del cambio de hora (Chile, 6-sep-2026) la hora del serial no se corre (auditoría #7).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const serial = (y, m, d, h = 0, mi = 0) => (Date.UTC(y, m - 1, d, h, mi) - Date.UTC(1899, 11, 30)) / 86400000;

function enZona(tz, codigo) {
  return execFileSync(process.execPath, ['--input-type=module', '-e', codigo], { env: { ...process.env, TZ: tz }, encoding: 'utf8' }).trim();
}

test('#7 fechaHoraDescargaIso y la llave no dependen de la zona ni del cambio de hora', () => {
  const casos = [serial(2026, 9, 6, 10), serial(2026, 9, 6, 0, 30), serial(2026, 4, 4, 23, 30), serial(2026, 12, 7, 8, 15)];
  const codigo = `
    import { fechaHoraDescargaIso, llaveLecturaDynamox, parseFlexibleDate } from './js/dynamox-core.js';
    const casos = ${JSON.stringify(casos)};
    console.log(JSON.stringify({
      iso: casos.map((c) => fechaHoraDescargaIso(c)),
      llave: llaveLecturaDynamox({ idSensor: 'ABC123', tagEquipo: 'MH2705', fechaHoraDescarga: casos[0] }),
      dia: parseFlexibleDate(${serial(2026, 9, 6)})
    }));`;
  const santiago = JSON.parse(enZona('America/Santiago', codigo));
  const utc = JSON.parse(enZona('UTC', codigo));
  assert.deepEqual(santiago.iso, ['2026-09-06T10:00:00', '2026-09-06T00:30:00', '2026-04-04T23:30:00', '2026-12-07T08:15:00']);
  assert.deepEqual(santiago, utc);
  assert.equal(santiago.dia, '2026-09-06');
  assert.match(santiago.llave, /_2026-09-06T100000_/);
});
