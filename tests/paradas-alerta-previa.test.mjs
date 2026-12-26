// Auditoría 2026-12-26 #13: teniaAlertaPrevia no debe sobreestimar el aviso previo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { teniaAlertaPrevia } from '../js/paradas-core.js';

const det = { mh: 'MH2783', fecha: '2026-12-20' };

test('un hallazgo RESUELTO sin fecha de cierre no cuenta como alerta abierta para siempre', () => {
  assert.equal(teniaAlertaPrevia(det, [{ equipo: 'MH2783', estado: 'RESUELTO', fechaDeteccion: '2026-01-10' }]), false);
  assert.equal(teniaAlertaPrevia(det, [{ equipo: 'MH2783', estado: 'ACTIVO', fechaDeteccion: '2026-01-10' }]), true);
});

test('descartados y falsas alarmas no son aviso previo', () => {
  assert.equal(teniaAlertaPrevia(det, [{ equipo: 'MH2783', estado: 'DESCARTADO', fechaDeteccion: '2026-12-01' }]), false);
  assert.equal(teniaAlertaPrevia(det, [{ equipo: 'MH2783', estado: 'ACTIVO', resultadoIntervencion: 'falsa_alarma', fechaDeteccion: '2026-12-01' }]), false);
});

test('"MH 2783" con espacio es el mismo equipo', () => {
  assert.equal(teniaAlertaPrevia({ mh: 'MH 2783', fecha: '2026-12-20' }, [{ equipo: 'mh2783', estado: 'ACTIVO', fechaDeteccion: '2026-12-01' }]), true);
});
