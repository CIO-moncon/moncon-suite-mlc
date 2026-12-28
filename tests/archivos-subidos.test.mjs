import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { marcadoPagina } from './marcado-paginas.mjs';
const leer = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('archivos subidos: registro en importaciones con modulo propio (no interfiere con Deshacer)', () => {
  const src = leer('../js/archivos-subidos.js');
  assert.match(src, /modulo: `archivo_\$\{modulo\}`/);
  assert.match(src, /modulo: 'papelera'/);
});

test('archivos subidos: eliminar copia a papelera antes de borrar y solo administrador', () => {
  const src = leer('../js/archivos-subidos.js');
  const iPap = src.indexOf("tipo: 'papelera'");
  const iBorrar = src.indexOf('const borrar = items.map');
  assert.ok(iPap > 0 && iBorrar > iPap);
  assert.match(src, /rolActual\(\) === 'administrador'/);
  assert.match(src, /export async function restaurarDePapelera/);
});

test('archivos subidos: Aceite y Mediciones TAG anotan cada Excel y tienen el botón', () => {
  assert.match(leer('../js/analisis-aceite.js'), /registrarArchivoSubido\(\{\s*modulo: 'aceite'/);
  assert.match(leer('../js/mediciones-tag.js'), /registrarArchivoSubido\(\{ modulo: 'mediciones_tag'/);
  assert.match(marcadoPagina('analisis-aceite.html'), /id="oilBtnArchivos"/);
  assert.match(marcadoPagina('mediciones-tag.html'), /id="mtBtnArchivos"/);
});

test('archivos subidos: la lista de equipos no baja el nodo completo (REST shallow) y tiene tiempo límite', () => {
  const src = leer('../js/archivos-subidos.js');
  assert.match(src, /shallow=true/);
  assert.match(src, /conTiempo\(/);
  assert.doesNotMatch(src, /get\(ref\(db, cfg\.nodoEquipos\)\)/);
});

test('mediciones TAG: lado FIJO y MOVIL del mismo equipo quedan como secciones separadas con su nombre', () => {
  const src = leer('../js/mediciones-tag.js');
  assert.match(src, /"EQUIPO \| MH2501 FIJO" es el nombre del lado, no una cabecera de tabla/);
  assert.match(src, /el nombre del lado va como título de la tabla/);
  assert.match(src, /Celda combinada \(ej\. "Observaciones" de H a L\)/);
});
