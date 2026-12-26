// Importación SAP: una orden existente solo recibe lo que trae el Excel (auditoría 26-12-2026, #2 y #3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { camposExcelSap, construirPayloadSap } from '../js/sap-upsert-core.js';
import { cambiosDeCandidata, compararRegistrosIncrementales } from '../js/import-incremental-core.js';

const deps = {
  parseFlexibleDate: (v) => {
    const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  },
  formatDateLocal: (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  normalizeWeekCode: (v) => String(v).trim().toUpperCase(),
  normalizeEstadoSAP: (v) => (/CTEC/.test(String(v)) ? 'CTEC' : String(v).trim().toUpperCase()),
  parseYesNo: (v) => /^(si|sí|yes|1|true|x)$/i.test(String(v).trim()),
  extractTag: (v) => (String(v || '').match(/MH\d{3,6}[A-Z]?/) || [''])[0],
  currentPmsCode: () => 'PMS52-2026',
  autoClassifySapOrder: () => ({ tipoOrden: 'PMS_PROGRAMADO', motivoAuto: 'auto' }),
  extractArea: (_a, tag) => (tag === 'MH2705' ? 'AR54' : ''),
  pmsWeekStartDate: () => null,
  ahora: 1767000000000,
  userName: 'Analista'
};

const guardada = {
  numeroOrden: '31710101', tagEquipo: 'MH2705', area: 'AR52', estadoSAP: 'CTEC', tieneAdjunto: true,
  tipoManual: true, tipoOrden: 'CORRECTIVO', clasificacionAuto: 'Reclasificado manual', reprogramado: false,
  semanaPlanificada: 'PMS47-2026', fechaProgramada: '2026-11-20', descripcionTrabajo: 'MON VIB', prioridad: '3'
};

function filaExcel(celdas) {
  return (campo) => (celdas[campo] === undefined ? '' : celdas[campo]);
}

test('#2 SAP: orden fuera de la ventana con Status y Adjunto vacíos no se pisa con valores por defecto', () => {
  const excel = camposExcelSap(filaExcel({ numeroOrden: '31710101', tagEquipo: 'MH2705', descripcionTrabajo: 'MON VIB', prioridad: '3', fechaProgramada: '2026-11-20', semanaPlanificada: 'PMS47-2026' }), deps);
  // La ventana de la pantalla no la tiene: la fila se arma como nueva...
  const registro = construirPayloadSap(excel, null, deps);
  assert.equal(registro.estadoSAP, 'PENDIENTE');
  // ...pero al comparar con la orden guardada en la base, no hay cambios reales.
  const candidata = { registro, cambiosContra: (actual) => construirPayloadSap(excel, actual, deps) };
  const cambios = cambiosDeCandidata(candidata, guardada);
  delete cambios.updatedAt; delete cambios.updatedBy;
  assert.deepEqual(cambios, {});
});

test('#2 SAP: el estado que sí trae el Excel se actualiza y NOTI/CTEC quita la reprogramación', () => {
  const g = { ...guardada, estadoSAP: 'LIB', reprogramado: true, tipoManual: false, tipoOrden: 'PMS_PROGRAMADO', clasificacionAuto: 'auto' };
  const excel = camposExcelSap(filaExcel({ numeroOrden: '31710101', tagEquipo: 'MH2705', estadoSAP: 'LIB NOTI CTEC', adjunto: '' }), deps);
  const cambios = cambiosDeCandidata({ registro: {}, cambiosContra: (a) => construirPayloadSap(excel, a, deps) }, g);
  delete cambios.updatedAt; delete cambios.updatedBy;
  assert.deepEqual(cambios, { estadoSAP: 'CTEC', reprogramado: false });
});

test('#2 SAP: una orden nueva se arma completa con sus valores por defecto', () => {
  const excel = camposExcelSap(filaExcel({ numeroOrden: '999', tagEquipo: 'MH2705' }), deps);
  const p = construirPayloadSap(excel, null, deps);
  assert.equal(p.estadoSAP, 'PENDIENTE');
  assert.equal(p.tieneAdjunto, false);
  assert.equal(p.reprogramado, false);
  assert.equal(p.tipoManual, false);
  assert.equal(p.area, 'AR54');
});

test('#2 motor: compararRegistrosIncrementales conserva cambiosContra en nuevas y modificadas', async () => {
  const f = () => ({});
  const d = await compararRegistrosIncrementales([{ llave: 'A', registro: { x: 1 }, cambiosContra: f }, { llave: 'B', registro: { x: 2 }, cambiosContra: f }], { B: 'otra' });
  assert.equal(d.nuevas[0].cambiosContra, f);
  assert.equal(d.modificadas[0].cambiosContra, f);
});

test('#3 updatedAt/updatedBy/importadoPor/archivo no cuentan como cambio ni cambian la huella', async () => {
  const { camposCambiados, calcularHuellaRegistro, rutasCambios, rutasHuellasRefrescar } = await import('../js/import-incremental-core.js');
  const guardado = { estadoSAP: 'CTEC', updatedAt: 1, updatedBy: 'A', importadoPor: 'A', archivo: 'a.xlsx' };
  const excel = { estadoSAP: 'CTEC', updatedAt: 2, updatedBy: 'B', importadoPor: 'B', archivo: 'b.xlsx' };
  assert.deepEqual(camposCambiados(guardado, excel), {});
  assert.equal(await calcularHuellaRegistro(guardado), await calcularHuellaRegistro(excel));
  // Con un cambio real, updatedAt/updatedBy se escriben junto al campo.
  const rutas = rutasCambios({ modificadas: [{ llave: 'K', huella: 'h', registro: { ...excel, estadoSAP: 'NOTI' }, cambios: { estadoSAP: 'NOTI' } }] }, 'n', 'nh', 9);
  const claves = rutas.map(([k]) => k);
  assert.ok(claves.includes('n/K/estadoSAP') && claves.includes('n/K/updatedAt') && claves.includes('n/K/updatedBy'));
  assert.deepEqual(rutasHuellasRefrescar({ huellasRefrescar: [{ llave: 'K', huella: 'h2' }] }, 'nh'), [['nh/K', 'h2']]);
});
