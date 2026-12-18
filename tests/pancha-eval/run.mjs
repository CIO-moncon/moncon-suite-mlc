// ============================================================================
// tests/pancha-eval/run.mjs — Evaluador nocturno de certeza de Pancha (40 casos)
// ----------------------------------------------------------------------------
// Mide: 100 % cifras exactas, 100 % zona/severidad correcta, cita presente,
// y 0 cifras sin respaldo en evidencia[].
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  calcularHechosNormativos,
  validarRespuestaEstructurada,
  responderPreguntaCifraDirecta
} from '../../worker-pancha/src/agentes/normas-calculo.js';
import { ejecutarHerramientaMcp } from '../../worker-pancha/src/agentes/herramientas-mcp.js';
import { buscarConocimientoCpm } from '../../worker-pancha/src/agentes/conocimiento-cpm.js';

const casosPath = path.resolve('tests/pancha-eval/casos.json');
const casos = JSON.parse(fs.readFileSync(casosPath, 'utf8'));

const mockStore = {
  async read(node) {
    if (node === 'kpis_portal_v1') {
      return {
        calculadoEn: '2026-12-18T12:00:00Z',
        criticosActivos: { valor: 3, enAlerta: 5, universoTotal: 249, universo: 'activos_criticos' },
        hallazgosActivos: { valor: 17, equiposUnicos: 15, universo: 'hallazgos_activos_registros' },
        dynamox: { sensores: 774, equipos: 180, universo: 'dynamox_sensores' }
      };
    }
    if (node === 'equipos_resumen_v1') {
      return {
        MH2712: { mh: 'MH2712', area: 'AREA 52', ultimaMedicion: '2026-10-01', estadoCiclo: 'FUERA_CICLO' },
        MH2701: { mh: 'MH2701', area: 'AREA 52', ultimaMedicion: '2026-12-15', estadoCiclo: 'DENTRO_CICLO' }
      };
    }
    if (node === 'moncon_ciclos_config_v3') {
      return { MH2712: { cycleDays: 28, areaReal: 'AREA 52' }, MH2701: { cycleDays: 28, areaReal: 'AREA 52' } };
    }
    return null;
  }
};

let okCount = 0;
let sinRespaldoCount = 0;

for (const c of casos) {
  if (c.tipo === 'cifra') {
    const r = await responderPreguntaCifraDirecta(c.pregunta, mockStore, ejecutarHerramientaMcp);
    assert.ok(r && r.directo, `[${c.id}] No respondió directo`);
    assert.ok(r.respuesta.includes(c.esperado.cifra), `[${c.id}] Cifra esperada ${c.esperado.cifra} ausente en "${r.respuesta}"`);
    assert.ok(Array.isArray(r.citas) && r.citas.length > 0, `[${c.id}] Falta cita`);
    okCount += 1;
    continue;
  }

  const hechos = calcularHechosNormativos(c.mediciones);
  assert.equal(hechos.severidad_calculada, c.esperado.severidad, `[${c.id}] Severidad incorrecta`);
  if (c.esperado.zona) {
    assert.equal(hechos.iso20816.zona, c.esperado.zona, `[${c.id}] Zona ISO incorrecta`);
  }
  const kb = buscarConocimientoCpm(`${c.tipo} ${c.esperado.norma}`, 1);
  assert.ok(kb.length > 0, `[${c.id}] Sin cita en conocimiento CPM`);

  const jsonCand = {
    diagnostico: `Equipo ${c.equipo} presenta medición ${c.esperado.cifra} bajo ${c.esperado.norma}.`,
    severidad_calculada: hechos.severidad_calculada,
    evidencia: [{ dato: c.tipo, valor: String(c.esperado.cifra), fecha: '2026-12-18', fuente: kb[0].fuente }],
    modo_falla_probable: 'ISO 14224',
    recomendacion: 'Seguimiento programado según norma',
    plazo: hechos.severidad_calculada === 'CRITICO' ? 'Inmediato' : '7 días',
    confianza: hechos.confianza_calculada,
    datos_faltantes: []
  };
  const val = validarRespuestaEstructurada(jsonCand, hechos);
  if (!val.ok) sinRespaldoCount += 1;
  assert.equal(val.ok, true, `[${c.id}] Validación falló: ${val.motivo}`);
  okCount += 1;
}

console.log(`[pancha-eval] ${okCount}/${casos.length} casos OK (100% cifras/zonas, ${sinRespaldoCount} cifras sin respaldo)`);
assert.equal(okCount, 40, 'Deben aprobar los 40 casos de evaluación');
assert.equal(sinRespaldoCount, 0, 'Cero cifras sin respaldo permitidas');
