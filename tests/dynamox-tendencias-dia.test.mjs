// Tendencias Dynamox: equipoDetenido se limpia y un día parcial no baja el máximo (auditoría #15).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lecturasDiariasTendencia, fusionarLecturaDiariaTendencia } from '../js/dynamox-tendencias-core.js';
import { cambiosDeCandidata } from '../js/import-incremental-core.js';

const sensor = { idSensor: 'ABC123', tagEquipo: 'MH2705', puntoMedicion: 'LA' };
const fila = (dia, v) => ({ dia, iso: `${dia}T10:00:00`, x: v, y: v / 2, z: v / 3 });

test('#15 equipoDetenido siempre explícito en la lectura nueva', () => {
  const l = lecturasDiariasTendencia([fila('2025-01-01', 5), fila('2025-01-02', 5), fila('2025-01-03', 0.1)], { sensor, metrica: 'velocidad' });
  assert.deepEqual(l.map((x) => x.equipoDetenido), [false, false, true]);
  assert.equal(l[2].rms, undefined);
});

test('#15 un día guardado como detenido pasa a andando, y un CSV parcial no baja el máximo', () => {
  const [nuevo] = lecturasDiariasTendencia([fila('2025-01-03', 4)], { sensor, metrica: 'velocidad' });
  const guardadoDetenido = { ...nuevo, ejeX: 0.1, ejeY: 0.05, ejeZ: 0.03, maximo: 0.1, equipoDetenido: true, rms: undefined, muestras: 30 };
  delete guardadoDetenido.rms;
  const c1 = cambiosDeCandidata({ registro: nuevo, cambiosContra: (a) => fusionarLecturaDiariaTendencia(a, nuevo) }, guardadoDetenido);
  assert.equal(c1.equipoDetenido, false);
  assert.equal(c1.rms, 4);
  assert.equal(c1.muestras, undefined); // se conserva el mayor (30)

  const guardadoAlto = { ...nuevo, ejeX: 7, ejeY: 3, ejeZ: 2, maximo: 7, rms: 7, muestras: 48 };
  delete guardadoAlto.equipoDetenido;
  const c2 = cambiosDeCandidata({ registro: nuevo, cambiosContra: (a) => fusionarLecturaDiariaTendencia(a, nuevo) }, guardadoAlto);
  assert.deepEqual(c2, {});
});
