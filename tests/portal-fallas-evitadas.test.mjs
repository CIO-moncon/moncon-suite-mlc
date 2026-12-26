// ============================================================================
// portal-fallas-evitadas.test.mjs — #9 auditoría RUL/fallas 2026-12-26.
// "Fallas evitadas" del portal (portal-moncon-pro.js) y de Confiabilidad
// cuadran: el portal usa calcularRoiFallasEvitadas con el MH normalizado y la
// severidad desde severidad/criticidad/prioridad.
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcularRoiFallasEvitadas } from '../js/confiabilidad-core.js';

// El módulo del portal toca el DOM y Firebase al cargar: se evalúa solo la
// función pura, con sus dependencias reales.
const src = fs.readFileSync('js/portal-moncon-pro.js', 'utf8');
const ini = src.indexOf('export function fallasEvitadasPortal');
const fin = src.indexOf('\n}\n', ini) + 2;
const { normalizarCodigoMh } = await import('../js/equipos-maestro.js');
const fallasEvitadasPortal = new Function('normalizarCodigoMh', 'calcularRoiFallasEvitadas', 'DIAS_VENTANA_FALLAS_EVITADAS',
  `${src.slice(ini, fin).replace('export function', 'function')}; return fallasEvitadasPortal;`)(normalizarCodigoMh, calcularRoiFallasEvitadas, 365);

const AHORA = Date.parse('2026-12-26T12:00:00Z');
// Caso de la auditoría: Confiabilidad 1 caso / 4 h, portal 3 casos / 16 h.
const HALLAZGOS = [
  { equipo: 'MH1001', severidad: 'CRITICA', estado: 'RESUELTO', fallaEvitada: false, resultadoIntervencion: 'falsa_alarma', fechaDeteccion: '2026-11-01' },
  { equipo: 'MH1002', severidad: 'MEDIA', estado: 'RESUELTO', fallaEvitada: false, fechaDeteccion: '2026-11-02' },
  { equipo: 'MH1003', severidad: 'ALTA', estado: 'RESUELTO', fallaEvitada: true, fechaDeteccion: '2026-11-03' }
];

test('portal y Confiabilidad dan el mismo número (1 caso, 4 h)', () => {
  const conf = calcularRoiFallasEvitadas(HALLAZGOS);
  const portal = fallasEvitadasPortal(HALLAZGOS, { ahora: AHORA });
  assert.equal(conf.totalCasos, 1);
  assert.equal(conf.totalHoras, 4);
  assert.equal(portal.totalCasos, conf.totalCasos);
  assert.equal(portal.totalHoras, conf.totalHoras);
});

test('portal: MH con espacios/minúsculas y severidad desde criticidad o prioridad', () => {
  const h = [
    { equipo: 'mh 2783', criticidad: 'Crítica', estado: 'RESUELTO', fechaDeteccion: '2026-12-01' },
    { equipo: 'MH-X', severidad: 'CRITICA', estado: 'RESUELTO', fechaDeteccion: '2026-12-01' },
    { equipo: 'MH2784', prioridad: 'A2', estado: 'CERRADO', fechaDeteccion: '2026-12-02' },
    { equipo: 'MH2785', severidad: 'ALTA', estado: 'RESUELTO', fechaDeteccion: '2024-01-01' }
  ];
  const r = fallasEvitadasPortal(h, { ahora: AHORA });
  assert.equal(r.totalCasos, 2, 'MH2783 (crítica con tilde) y MH2784 (A2); MH-X no es MH; MH2785 fuera de 365 d');
  assert.equal(r.totalHoras, 16);
  assert.deepEqual(r.casos.map((c) => c.mh).sort(), ['MH2783', 'MH2784']);
  assert.equal(fallasEvitadasPortal([], { ahora: AHORA }), null, 'sin hallazgos no inventa un 0');
});

test('calcularRoiFallasEvitadas reconoce "CRÍTICA" con tilde', () => {
  const r = calcularRoiFallasEvitadas([{ equipo: 'MH1001', severidad: 'CRÍTICA', estado: 'RESUELTO' }]);
  assert.equal(r.totalCasos, 1);
  assert.equal(r.totalHoras, 8);
});

test('renderMonconProAnalytics usa el cálculo común y kpis_portal_v1 no lo pisa', () => {
  const r = src.slice(src.indexOf('function renderMonconProAnalytics'), src.indexOf('let fallasEvitadasCalculadas'));
  assert.match(r, /fallasEvitadasPortal\(allH\)/);
  assert.ok(!/RELEVANT_CRIT/.test(src), 'la regla propia del portal ya no existe');
  assert.match(src, /import \{ calcularRoiFallasEvitadas \} from '\.\/confiabilidad-core\.js\?v=/);
  assert.match(src, /if \(fallasEvitadasCalculadas\) return;/);
});
