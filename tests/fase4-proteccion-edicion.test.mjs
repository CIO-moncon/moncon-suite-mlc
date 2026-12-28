import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('FASE 4: Informes OM tiene checkbox Adjunto OK en Control SAP desmarcado por defecto', () => {
  const html = marcadoPagina('informes-om.html');
  const m = html.match(/<input[^>]*id="autoSyncSapCheck"[^>]*>/i);
  assert.ok(m, 'Debe existir el checkbox autoSyncSapCheck');
  assert.ok(!/\bchecked\b/i.test(m[0]), 'autoSyncSapCheck no debe venir marcado por defecto');
});

test('FASE 4: ui.js implementa Modo solo lectura por defecto y bloqueo de botones de escritura', () => {
  const ui = fs.readFileSync(path.join(ROOT, 'js', 'ui.js'), 'utf8');
  assert.ok(ui.includes("EDIT_MODE_STORAGE_KEY = 'moncon_edit_mode_v1'"), 'Clave sessionStorage de modo edición');
  assert.ok(ui.includes('moncon-readonly'), 'Clase global moncon-readonly');
  assert.ok(ui.includes('isEditMode'), 'API MonconUI.isEditMode expuesta');
  assert.ok(ui.includes('setEditMode'), 'API MonconUI.setEditMode expuesta');
  assert.ok(ui.includes('data-moncon-write'), 'Marcado de botones de escritura');
});

test('FASE 4: confirmaciones con conteo de registros en cierre semanal SAP e importacion Excel de Ciclos', () => {
  const sapJs = fs.readFileSync(path.join(ROOT, 'js', 'control-sap.js'), 'utf8');
  assert.ok(sapJs.includes('Confirmar cierre semanal'), 'Cierre semanal SAP pide confirmación');
  assert.ok(sapJs.includes('selectedItems.length'), 'Cierre semanal muestra cuántos registros cambian');

  const ciclosJs = fs.readFileSync(path.join(ROOT, 'js', 'ciclos.js'), 'utf8');
  assert.ok(ciclosJs.includes('confirmarVistaPreviaIncremental'), 'Importación Excel Ciclos muestra vista previa y pide confirmación');
  assert.ok(ciclosJs.includes('diff.nuevas.length') && ciclosJs.includes('diff.yaExistian.length'), 'Importación Excel muestra cuántos registros son nuevos y cuántos ya existían');

  const usuariosJs = fs.readFileSync(path.join(ROOT, 'js', 'usuarios-admin.js'), 'utf8');
  assert.ok(usuariosJs.includes('data-action="reset" data-write-action="1"'), 'Restablecer clave protegido por Modo edición');

  const mapaHtml = fs.readFileSync(path.join(ROOT, 'mapa-planta.html'), 'utf8');
  assert.ok(mapaHtml.includes('id="btnSaveQuickCrit" type="button" data-write-action="1"'), 'Guardar criticidad protegido por Modo edición');

  const panchaAdmin = fs.readFileSync(path.join(ROOT, 'js', 'pancha-admin.js'), 'utf8');
  assert.ok(panchaAdmin.includes('id="panchaAdminSaveBtn" type="button" data-write-action="1"'), 'Guardar Configuración Pancha protegido por Modo edición');
});
