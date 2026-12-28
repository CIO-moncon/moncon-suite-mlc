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
const src = fs.readFileSync('js/portal-moncon-pro.js', 'utf8').replace(/\r\n/g, '\n');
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

test('cargarFallasEvitadas usa el cálculo común y kpis_portal_v1 no lo pisa', () => {
  const r = src.slice(src.indexOf('async function cargarFallasEvitadas'), src.indexOf('export function fallasEvitadasPortal'));
  assert.match(r, /fallasEvitadasPortal\(await lecturaFallasEvitadas\)/);
  assert.ok(!/RELEVANT_CRIT/.test(src), 'la regla propia del portal ya no existe');
  assert.match(src, /import \{ calcularRoiFallasEvitadas \} from '\.\/confiabilidad-core\.js\?v=/);
  assert.match(src, /if \(fallasEvitadasCalculadas\) return;/);
});

// ---------------------------------------------------------------------------
// Cierre auditoría: el portal lee los hallazgos él mismo (365 d, campos
// mínimos, una vez por carga, sessionStorage) y muestra "—" si falla.
// ---------------------------------------------------------------------------
function extraer(nombre) {
  const i = src.indexOf(nombre);
  return src.slice(i, src.indexOf('\n}\n', i) + 2).replace(/^export /, '');
}
const fabrica = new Function('COL', 'DIAS_VENTANA_FALLAS_EVITADAS', 'CAMPOS_FALLAS_EVITADAS', 'CLAVE_SESION_FALLAS', 'db', 'ref', 'get', 'query', 'orderByChild', 'startAt',
  `${extraer('function fechaLocalIso')}\n${extraer('export function proyectarHallazgosFallas')}\n${extraer('export async function leerHallazgosFallasEvitadas')}
   return { proyectarHallazgosFallas, leerHallazgosFallasEvitadas };`);
const CAMPOS = JSON.parse(src.match(/const CAMPOS_FALLAS_EVITADAS = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
const { proyectarHallazgosFallas, leerHallazgosFallasEvitadas } = fabrica({ hallazgos: 'moncon_hallazgos_v4' }, 365, CAMPOS, 'moncon_portal_fallas_evitadas_v1');
function almacenFalso() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; }

test('portal: consulta acotada a 365 días por fechaDeteccion, solo lectura', () => {
  const r = extraer('export async function leerHallazgosFallasEvitadas');
  assert.match(r, /orderByChild\('fechaDeteccion'\), startAt\(desde\)/);
  assert.ok(!/\b(set|update|remove|push)\(/.test(r), 'no escribe');
  assert.match(src, /import \{ db, ref, get, query, orderByChild, startAt \} from '\.\/firebase-config\.js';/);
  const reglas = JSON.parse(fs.readFileSync('firebase-rules.json', 'utf8'));
  assert.ok(reglas.rules.moncon_hallazgos_v4['.indexOn'].includes('fechaDeteccion'), 'índice para filtrar en el servidor');
});

test('portal: guarda solo los campos del cálculo y lee una vez (sessionStorage)', async () => {
  const almacen = almacenFalso();
  const llamadas = [];
  const leer = async (nodo, desde) => { llamadas.push([nodo, desde]); return {
    a: { ...HALLAZGOS[2], descripcion: 'texto largo', fotos: ['x'], tecnico: 'J' },
    b: { ...HALLAZGOS[0], recomendacion: '...' }
  }; };
  const l1 = await leerHallazgosFallasEvitadas({ ahora: AHORA, almacen, leer });
  const l2 = await leerHallazgosFallasEvitadas({ ahora: AHORA, almacen, leer });
  assert.equal(llamadas.length, 1, 'la segunda vez sale de sessionStorage');
  assert.deepEqual(llamadas[0], ['moncon_hallazgos_v4', '2025-12-26']);
  assert.deepEqual(l1, l2);
  for (const h of l1) for (const k of Object.keys(h)) assert.ok(CAMPOS.includes(k), `campo extra ${k}`);
  assert.ok(!almacen.m.get('moncon_portal_fallas_evitadas_v1').includes('texto largo'));
  const fe = fallasEvitadasPortal(l1, { ahora: AHORA });
  assert.equal(fe.totalCasos, 1); assert.equal(fe.totalHoras, 4);
  // Otro día: la ventana cambia y se vuelve a leer.
  await leerHallazgosFallasEvitadas({ ahora: AHORA + 86400000, almacen, leer });
  assert.equal(llamadas.length, 2);
});

test('portal: si la lectura falla, lanza (la vista muestra "—") y no guarda nada', async () => {
  const almacen = almacenFalso();
  await assert.rejects(leerHallazgosFallasEvitadas({ ahora: AHORA, almacen, leer: async () => { throw new Error('PERMISSION_DENIED'); } }));
  assert.equal(almacen.m.size, 0);
  const r = extraer('async function cargarFallasEvitadas');
  assert.match(r, /fallo \? '—' : String\(fe\.totalCasos\)/);
  assert.match(r, /if \(!lecturaFallasEvitadas\) lecturaFallasEvitadas = leerHallazgosFallasEvitadas\(\)/);
  assert.equal(proyectarHallazgosFallas(null).length, 0);
});
