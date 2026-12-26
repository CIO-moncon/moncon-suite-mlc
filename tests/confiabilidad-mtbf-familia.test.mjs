// Auditoría 2026-12-26 #6: el "MTBF por familia" no era un MTBF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularMtbfPorFamilia } from '../js/confiabilidad-core.js';

const activos = {
  MH2701: { area: 'AREA 52', descripcion: 'Bomba 1' },
  MH2702: { area: 'AREA 52', descripcion: 'Bomba 2' },
  MH5101: { area: 'AREA 51', descripcion: 'Chancador primario' }
};
const fam = (r, f) => r.find((x) => x.familia === f);

test('0 fallas → sin MTBF (antes 730 d, igual que con 1 falla)', () => {
  const r = calcularMtbfPorFamilia([], activos, 365);
  assert.equal(fam(r, 'Bombas').mtbfDias, null);
  assert.equal(fam(r, 'Bombas').eventos, 0);
});

test('hallazgos MEDIA, descartados, falsas alarmas y repetidos del mismo día no son fallas', () => {
  const h = [
    { equipo: 'MH2701', severidad: 'CRITICA', fechaDeteccion: '2026-06-01' },
    { equipo: 'MH2701', severidad: 'ALTA', fechaDeteccion: '2026-06-01' }, // mismo día
    { equipo: 'MH2701', severidad: 'ALTA', fechaDeteccion: '2026-06-01' },
    { equipo: 'MH2702', severidad: 'MEDIA', fechaDeteccion: '2026-07-01' },
    { equipo: 'MH2702', severidad: 'CRITICA', fechaDeteccion: '2026-08-01', estado: 'DESCARTADO' },
    { equipo: 'MH2702', severidad: 'CRITICA', fechaDeteccion: '2026-09-01', resultadoIntervencion: 'falsa_alarma' }
  ];
  const b = fam(calcularMtbfPorFamilia(h, activos, 365), 'Bombas');
  assert.equal(b.eventos, 1);
  assert.equal(b.mtbfDias, 730); // 2 equipos × 365 d / 1 falla
});

test('la familia sale del activo, no del componente del hallazgo', () => {
  const r = calcularMtbfPorFamilia([{ equipo: 'MH2701', componente: 'Reductor', severidad: 'ALTA', fechaDeteccion: '2026-06-01' }], activos, 365);
  assert.equal(fam(r, 'Bombas').eventos, 1);
  assert.equal(fam(r, 'Reductores / Transmisión'), undefined);
});

test('"Todo" usa la ventana real desde la primera falla y el filtro de área quita equipos de otras áreas', () => {
  const h = [
    { equipo: 'MH5101', severidad: 'CRITICA', fechaDeteccion: '2023-12-26' },
    { equipo: 'MH5101', severidad: 'CRITICA', fechaDeteccion: '2024-12-26' },
    { equipo: 'MH5101', severidad: 'CRITICA', fechaDeteccion: '2025-12-26' }
  ];
  const c = fam(calcularMtbfPorFamilia(h, activos, null, { hoy: '2026-12-26' }), 'Chancadores');
  assert.equal(c.diasVentana, 1096);
  assert.equal(c.mtbfDias, 365); // antes 365/3 = 122 d con ventana fija de 365
  const soloA51 = calcularMtbfPorFamilia([], activos, 365, { area: 'AREA 51' });
  assert.equal(fam(soloA51, 'Bombas'), undefined);
});

test('las detenciones imprevistas de Paradas cuentan como fallas', () => {
  const r = calcularMtbfPorFamilia([], activos, 365, { detenciones: { d1: { mh: 'MH 2701', fecha: '2026-05-01', tipo: 'IMPREVISTA' }, d2: { mh: 'MH2701', fecha: '2026-05-02', tipo: 'PLANIFICADA' } } });
  assert.equal(fam(r, 'Bombas').eventos, 1);
});
