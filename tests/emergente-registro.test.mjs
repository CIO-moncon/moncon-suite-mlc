// ============================================================================
// emergente-registro.test.mjs — Registro de una emergente por puntos (regla del
// usuario, 2026-12-30): se marcan los puntos medidos de la lista del equipo, se
// pregunta si necesitan seguimiento y se guarda como intervención existente
// (moncon_fichas_equipo_v1/intervenciones/{MH}/{id}) sin cerrar el ciclo.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { normalizarIntervencion, evaluarSeguimientoIntervencion, reiniciaTecnicaIntervencion } from '../js/intervenciones-core.js';
import { construirPanelSeguimientos } from '../js/ciclos-seguimientos-core.js';
import { construirLineaTiempo } from '../js/linea-tiempo-equipo.js';

let core = {};
let puntosCore = {};
try { core = await import('../js/emergente-registro-core.js'); } catch { core = {}; }
try { puntosCore = await import('../js/puntos-equipo-core.js'); } catch { puntosCore = {}; }
const construir = core.construirRegistroEmergente || (() => ({ ok: false, error: 'sin módulo' }));

const activo = {
  componentes: [
    { id: 'c1', nombre: 'Motor LA', tipo: 'vibracion' },
    { id: 'c2', nombre: 'Motor LOA', tipo: 'vibracion' },
    { id: 'c3', nombre: 'Polea conducida', tipo: 'vibracion' },
    { id: 'c4', nombre: 'Carcasa', tipo: 'termografia' }
  ]
};
const sensores = [
  { idSensor: 'S1', tagEquipo: 'MH9301', puntoMedicion: 'Motor LA' },
  { idSensor: 'S9', tagEquipo: 'MH9301', puntoMedicion: 'Reductor salida' }
];

test('la lista de puntos sale de activos críticos (vibración) más los spots Dynamox extra', () => {
  assert.equal(typeof puntosCore.listaPuntosEquipo, 'function');
  const l = puntosCore.listaPuntosEquipo({ activo, sensores });
  assert.equal(l.completa, true);
  assert.deepEqual(l.puntos.map((p) => p.nombre), ['Motor LA', 'Motor LOA', 'Polea conducida', 'Reductor salida']);
  assert.deepEqual(l.puntos[0].sensores, ['S1']);
  assert.equal(l.puntos[3].fuente, 'dynamox');
  const soloDx = puntosCore.listaPuntosEquipo({ activo: null, sensores });
  assert.equal(soloDx.completa, false);
  assert.equal(soloDx.fuente, 'dynamox');
});

test('registro con un punto en seguimiento: intervención medicion_emergente que no cierra el ciclo', () => {
  const l = puntosCore.listaPuntosEquipo({ activo, sensores });
  const r = construir({
    mh: 'mh9301', fecha: '2026-12-29', om: '20012345', puntos: l.puntos,
    medidos: ['c1', 'c3'], necesitaSeguimiento: true, puntosSeguimiento: ['c1'], meta: 3,
    nota: 'alza en LA', autor: 'Analista', ahoraMs: Date.UTC(2026, 11, 29, 15), listaCompleta: l.completa, fuenteLista: l.fuente
  });
  assert.equal(r.ok, true);
  assert.match(r.ruta, /^MH9301\/EMG_20261229_/);
  assert.equal(r.registro.tipo, 'medicion_emergente');
  assert.equal(r.registro.cierraCiclo, false);
  assert.deepEqual(r.registro.puntos.medidos, ['Motor LA', 'Polea conducida']);
  assert.deepEqual(r.registro.puntos.noMedidos, ['Motor LOA', 'Reductor salida']);
  assert.deepEqual(r.registro.puntos.seguimiento, ['Motor LA']);
  assert.equal(r.registro.puntos.total, 4);
  assert.equal(r.registro.componente, 'Motor LA');
  assert.equal(r.registro.otSap, '20012345');
  assert.match(r.registro.nota, /2\/4 punto\(s\) medido\(s\).*No cierra el ciclo/);
  // Sin undefined: RTDB los rechaza
  assert.equal(JSON.stringify(r.registro).includes('undefined'), false);
  assert.ok(!Object.values(r.registro).some((v) => v === undefined));

  // Mecanismo existente de seguimientos: aparece como emergente activo (0/3)
  const norm = normalizarIntervencion(r.registro, r.id);
  assert.equal(norm.tipo, 'medicion_emergente');
  assert.equal(norm.seguimiento.activo, true);
  const ev = evaluarSeguimientoIntervencion(r.registro, { fechasVib: ['2026-12-30'] });
  assert.equal(ev.fase, 'EMERGENTE_ACTIVO');
  assert.equal(ev.contadas, 1);
  // No reinicia la línea base de vibraciones ni de aceite
  assert.equal(reiniciaTecnicaIntervencion('medicion_emergente'), null);
});

test('sin seguimiento: queda solo en el historial (hoja de vida) y no en el radar', () => {
  const l = puntosCore.listaPuntosEquipo({ activo, sensores });
  const r = construir({ mh: 'MH9301', fecha: '2026-12-29', puntos: l.puntos, medidos: ['c2'], necesitaSeguimiento: false, ahoraMs: 1 });
  assert.equal(r.ok, true);
  assert.equal(r.registro.seguimiento.activo, false);
  const lt = construirLineaTiempo({ intervenciones: { [r.id]: r.registro } });
  assert.ok(lt.some((e) => /Emergente|emergente/.test(`${e.titulo} ${e.detalle}`)));
  const panel = construirPanelSeguimientos({ equiposCiclo: [], intervencionesPorMh: { MH9301: { [r.id]: r.registro } }, fechasPorMh: {}, cicloBase: 28 });
  assert.equal(panel.kpis.emergentesActivos, 0);
});

test('validaciones: sin puntos medidos, seguimiento sin puntos o MH inválido no se guarda', () => {
  const pts = [{ id: 'c1', nombre: 'Motor LA' }];
  assert.equal(construir({ mh: 'MH9301', fecha: '2026-12-29', puntos: pts, medidos: [], necesitaSeguimiento: false }).ok, false);
  assert.equal(construir({ mh: 'MH9301', fecha: '2026-12-29', puntos: pts, medidos: ['c1'], necesitaSeguimiento: true, puntosSeguimiento: [] }).ok, false);
  assert.equal(construir({ mh: 'BOMBA1', fecha: '2026-12-29', puntos: pts, medidos: ['c1'], necesitaSeguimiento: false }).ok, false);
  // seguimiento solo sobre puntos medidos
  const r = construir({ mh: 'MH9301', fecha: '2026-12-29', puntos: [...pts, { id: 'c2', nombre: 'Motor LOA' }], medidos: ['c1'], necesitaSeguimiento: true, puntosSeguimiento: ['c1', 'c2'] });
  assert.deepEqual(r.registro.puntos.seguimiento, ['Motor LA']);
});

test('la ventana escribe solo en el nodo existente de intervenciones (sin reglas nuevas)', () => {
  const src = fs.readFileSync(new URL('../js/emergente-registro.js', import.meta.url), 'utf8');
  assert.match(src, /rutaIntervencionesBase/);
  assert.equal((src.match(/update\(ref\(db,/g) || []).length, 1);
  // Solo importa get/update de Firebase (nada de set/remove/push sobre la base)
  assert.match(src, /import \{ db, ref, get, update \} from '\.\/firebase-config\.js';/);
  const reglas = JSON.parse(fs.readFileSync(new URL('../firebase-rules.json', import.meta.url), 'utf8'));
  assert.ok(reglas.rules.moncon_fichas_equipo_v1.intervenciones.$mh);
  assert.match(reglas.rules.moncon_fichas_equipo_v1['.write'], /analista/);
});
