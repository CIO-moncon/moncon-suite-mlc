// ============================================================================
// pancha-bloque2b.test.mjs — Pruebas Etapa 2 Bloque 2B (normas + JSON + cifras)
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calcularHechosNormativos,
  validarRespuestaEstructurada,
  responderPreguntaCifraDirecta
} from '../src/agentes/normas-calculo.js';
import { ejecutarHerramientaMcp } from '../src/agentes/herramientas-mcp.js';

test('Bloque 2B: calcularHechosNormativos calcula ISO 20816, ISO 4406/ASTM D7720, NETA y confianza baja < 3 med.', () => {
  const hechos = calcularHechosNormativos({
    vibracionRms: 5.2,
    isoGrupo: 2,
    isoBase: 'rigida',
    iso4406: '22/20/17',
    fePpm: 110,
    deltaT: 18,
    medicionesCount: 2
  });
  assert.equal(hechos.iso20816.zona, 'D');
  assert.equal(hechos.iso20816.severidad, 'CRITICO');
  assert.equal(hechos.aceite.severidad, 'CRITICO');
  assert.equal(hechos.neta.severidad, 'CRITICO');
  assert.equal(hechos.severidad_calculada, 'CRITICO');
  assert.equal(hechos.confianza_calculada, 'BAJA');
});

test('Bloque 2B: validarRespuestaEstructurada rechaza contradicción o cifra sin respaldo y valida JSON completo', () => {
  const hechos = calcularHechosNormativos({ vibracionRms: 5.2, medicionesCount: 2 });

  const contradice = validarRespuestaEstructurada({
    diagnostico: 'Vibración de 5.2 mm/s dentro de rango normal.',
    severidad_calculada: 'NORMAL',
    evidencia: [{ dato: 'RMS', valor: '5.2 mm/s', fecha: '2026-12-18', fuente: 'dynamox_lecturas_v2' }],
    modo_falla_probable: 'Desbalanceo',
    recomendacion: 'Monitorear',
    plazo: '30 días',
    confianza: 'ALTA',
    datos_faltantes: []
  }, hechos);
  assert.equal(contradice.ok, false);
  assert.equal(contradice.motivo, 'contradice_hechos_fijos');

  const sinRespaldo = validarRespuestaEstructurada({
    diagnostico: 'Vibración alcanzó 9.9 mm/s en descanso.',
    severidad_calculada: 'CRITICO',
    evidencia: [{ dato: 'RMS', valor: '5.2 mm/s', fecha: '2026-12-18', fuente: 'dynamox_lecturas_v2' }],
    modo_falla_probable: 'Desbalanceo',
    recomendacion: 'Detener',
    plazo: 'Inmediato',
    confianza: 'ALTA',
    datos_faltantes: []
  }, hechos);
  assert.equal(sinRespaldo.ok, false);
  assert.ok(sinRespaldo.motivo.startsWith('cifra_sin_respaldo'));

  const valido = validarRespuestaEstructurada({
    diagnostico: 'Vibración RMS de 5.2 mm/s en zona D (ISO 20816-3).',
    severidad_calculada: 'CRITICO',
    evidencia: [{ dato: 'RMS', valor: '5.2 mm/s', fecha: '2026-12-18', fuente: 'dynamox_lecturas_v2' }],
    modo_falla_probable: 'Desbalanceo / Soltura (ISO 14224)',
    recomendacion: 'Inspección mecánica y balanceo',
    plazo: 'Inmediato',
    confianza: 'ALTA',
    datos_faltantes: ['espectro FFT']
  }, hechos);
  assert.equal(valido.ok, true);
  assert.equal(valido.data.confianza, 'BAJA');
});

test('Bloque 2B: responderPreguntaCifraDirecta responde preguntas de cifras directo desde herramientas MCP', async () => {
  const store = {
    async read(path) {
      if (path === 'kpis_portal_v1') {
        return {
          calculadoEn: '2026-12-18T12:00:00Z',
          dynamox: { sensores: 774, equipos: 180, universo: 'dynamox_sensores' },
          hallazgosActivos: { valor: 17, equiposUnicos: 15, universo: 'hallazgos_activos_registros' }
        };
      }
      return null;
    }
  };
  const r1 = await responderPreguntaCifraDirecta('¿Cuántos sensores Dynamox hay activos?', store, ejecutarHerramientaMcp);
  assert.equal(r1.directo, true);
  assert.ok(r1.respuesta.includes('774'));

  const r2 = await responderPreguntaCifraDirecta('Analiza la tendencia vibracional de MH2712', store, ejecutarHerramientaMcp);
  assert.equal(r2, null);
});
