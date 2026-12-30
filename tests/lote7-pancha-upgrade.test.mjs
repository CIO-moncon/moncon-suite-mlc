// ============================================================================
// tests/lote7-pancha-upgrade.test.mjs — Verificación Lote 7: Upgrade de PanchItA
// ============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  auditarCalidadDato,
  evaluarCorrelacionMultitecnica,
  calcularHechosNormativos
} from '../worker-pancha/src/agentes/normas-calculo.ts';
import { ejecutarCicloAutonomo } from '../worker-pancha/src/agentes/autonomo.ts';
import {
  ESPECIALISTAS_PANCHA,
  construirPromptUsuario,
  parsearYValidarRespuesta,
  generarResumenMandante
} from '../js/pancha-especialistas.js';

test('Lote 7: auditarCalidadDato detecta equipo detenido, dato obsoleto y falla de sensor', () => {
  const detEstado = auditarCalidadDato({ estadoOperacional: 'DETENIDO' });
  assert.equal(detEstado.estado, 'EQUIPO_DETENIDO');
  assert.equal(detEstado.equipoDetenido, true);
  assert.equal(detEstado.suprimirAlarmaMecanica, true);

  const detRpm = auditarCalidadDato({ rpm: 0 });
  assert.equal(detRpm.estado, 'EQUIPO_DETENIDO');
  assert.equal(detRpm.suprimirAlarmaMecanica, true);

  const obsoleto = auditarCalidadDato({ antiguedadDias: 75 });
  assert.equal(obsoleto.estado, 'DATO_OBSOLETO');
  assert.equal(obsoleto.datoObsoleto, true);
  assert.equal(obsoleto.suprimirAlarmaMecanica, false);
  assert.ok(obsoleto.penalizacionConfianza >= 25);
  assert.ok(obsoleto.datosFaltantes.length > 0);

  const sinGw = auditarCalidadDato({ sinGateway: true });
  assert.equal(sinGw.estado, 'ANOMALIA_INSTRUMENTACION');
  assert.equal(sinGw.fallaSensor, true);
  assert.equal(sinGw.suprimirAlarmaMecanica, true);

  const batBaja = auditarCalidadDato({ bateriaPct: 10 });
  assert.equal(batBaja.estado, 'ANOMALIA_INSTRUMENTACION');
  assert.equal(batBaja.suprimirAlarmaMecanica, true);

  const sinDesc = auditarCalidadDato({ diasSinDescarga: 35 });
  assert.equal(sinDesc.estado, 'ANOMALIA_INSTRUMENTACION');
  assert.equal(sinDesc.suprimirAlarmaMecanica, true);
});

test('Lote 7: correlación multitécnica y calcularHechosNormativos', () => {
  // Convergencia Vibración (ISO 20816 Zona D) + Aceite (Fe 120 ppm, ISO 4406 22/19/16)
  const conv = calcularHechosNormativos({
    vibracionRms: 8.2,
    isoGrupo: 2,
    isoBase: 'rigida',
    iso4406: '22/19/16',
    fePpm: 120,
    medicionesCount: 6,
    tendencia30d: 'alza acelerada'
  });
  assert.equal(conv.severidad_calculada, 'CRITICO');
  assert.equal(conv.correlacion.esConvergente, true);
  assert.equal(conv.correlacion.nivel, 'ALTA');
  assert.equal(conv.correlacion.tendenciaAcelerada, true);
  assert.ok(conv.confianzaPct >= 80);

  // Equipo detenido con vibración alta: suprime falsa alarma mecánica
  const detenido = calcularHechosNormativos({
    vibracionRms: 9.0,
    estadoOperacional: 'STAND BY',
    medicionesCount: 6
  });
  assert.equal(detenido.severidad_calculada, 'NORMAL');
  assert.equal(detenido.confianza_calculada, 'BAJA');
  assert.equal(detenido.correlacion.nivel, 'ANOMALIA_DATO');
  assert.equal(detenido.correlacion.esConvergente, false);

  // Una sola técnica en alerta sugiere técnica complementaria
  const aislada = evaluarCorrelacionMultitecnica({
    vibracionRms: 3.5,
    isoGrupo: 2,
    isoBase: 'rigida',
    medicionesCount: 4
  });
  assert.equal(aislada.nivel, 'MEDIA');
  assert.equal(aislada.esConvergente, false);
  assert.equal(aislada.tecnicaComplementariaSugerida, 'aceite');
});

test('Lote 7: ciclo autónomo suprime propuestas falsas en equipo detenido y enriquece equipo activo', async () => {
  const escritos = [];
  const store = {
    write: async (ruta, val) => {
      escritos.push({ ruta, val });
    }
  };

  const res = await ejecutarCicloAutonomo({
    autonomiaActiva: true,
    fechaHoyISO: '2026-12-22',
    activos: {
      MH1001: { area: 'Molienda', criticidad: 'DETENIDO', detenido: true },
      MH2002: { area: 'Chancado', criticidad: 'CRITICO' }
    },
    predictivos: {
      MH1001: { anomalia: { anomalia: true, score: '4σ' }, rulDias: 5 },
      MH2002: {
        anomalia: { anomalia: true, score: '3.5σ' },
        rulDias: 6,
        correlacion: { esConvergente: true, nivel: 'ALTA', confianzaPct: 88 }
      }
    },
    store
  });

  assert.equal(res.ok, true);
  assert.ok(!res.decisiones.some((d) => d.mh === 'MH1001'));
  const prop2002 = res.decisiones.find((d) => d.mh === 'MH2002' && d.tipo === 'pedir_remedicion');
  assert.ok(prop2002);
  assert.equal(prop2002.detalle.nivelAutonomia, 'N2');
  assert.equal(prop2002.detalle.confianzaPct, 88);
  assert.equal(prop2002.detalle.correlacion.esConvergente, true);
  assert.ok(Array.isArray(prop2002.detalle.evidencia) && prop2002.detalle.evidencia.length >= 1);
});

test('Lote 7: pancha-especialistas soporta salida dual Analista/Mandante, fallback y contexto multi-faena', () => {
  const esp = ESPECIALISTAS_PANCHA.vibraciones;
  assert.ok(esp.maxTokens >= 1100);

  const prompt = construirPromptUsuario(esp, {
    equipo: 'MH2712',
    descripcion: 'Vibración elevada en descanso lado acople',
    correlacion: { esConvergente: true, nivel: 'ALTA' }
  });
  assert.ok(prompt.includes('"faena_id"'));
  assert.ok(prompt.includes('"planta"'));
  assert.ok(prompt.includes('"cliente"'));
  assert.ok(prompt.includes('"correlacion_multitecnica"'));

  // Salida dual completa
  const dualJson = JSON.stringify({
    especialista: 'vibraciones',
    severidad_sugerida: 'CRITICO',
    confianza_pct: 91,
    datos_faltantes: ['Confirmar espectro envolvente'],
    causas_probables: ['Daño en pista externa BPFO'],
    puntos_verificar: ['Medir temperatura de descanso'],
    recomendacion: 'Programar cambio de rodamiento en próxima parada.',
    indicadores_clave: ['8.1 mm/s RMS', 'BPFO 4x'],
    guia_analista: {
      hipotesis_fmea: ['Fatiga superficial en rodamiento'],
      checklist_terreno: ['Verificar holgura radial']
    },
    resumen_mandante: {
      diagnostico_ejecutivo: 'Se detecta desgaste avanzado en rodamiento principal.',
      riesgo_operacional: 'Riesgo alto de detención no programada.',
      accion_recomendada: 'Ejecutar reemplazo programado del conjunto.',
      ventana_intervencion: 'Próxima ventana menor a 7 días',
      norma_respaldo: 'ISO 20816-3'
    }
  });
  const parsedDual = parsearYValidarRespuesta(dualJson, esp);
  assert.equal(parsedDual.confianzaPct, 91);
  assert.deepEqual(parsedDual.datosFaltantes, ['Confirmar espectro envolvente']);
  assert.equal(parsedDual.guiaAnalista.hipotesisFmea[0], 'Fatiga superficial en rodamiento');
  assert.equal(parsedDual.resumenMandante.normaRespaldo, 'ISO 20816-3');

  const resumenTxt = generarResumenMandante('MH2712', parsedDual);
  assert.ok(resumenTxt.includes('INFORME EJECUTIVO'));
  assert.ok(resumenTxt.includes('MH2712'));
  assert.ok(resumenTxt.includes('ISO 20816-3'));
  assert.ok(resumenTxt.includes('Próxima ventana menor a 7 días'));
  assert.ok(resumenTxt.includes('91%'));

  // Retrocompatibilidad: JSON clásico sin campos duales usa fallback determinista
  const clasicoJson = JSON.stringify({
    especialista: 'vibraciones',
    severidad_sugerida: 'ALERTA',
    causas_probables: ['Desbalanceo leve'],
    puntos_verificar: ['Revisar pernos de base'],
    recomendacion: 'Planificar balanceo en sitio.',
    indicadores_clave: ['3.2 mm/s', '1X radial']
  });
  const parsedClasico = parsearYValidarRespuesta(clasicoJson, esp);
  assert.equal(parsedClasico.confianzaPct, 75);
  assert.ok(Array.isArray(parsedClasico.datosFaltantes));
  assert.equal(parsedClasico.guiaAnalista.hipotesisFmea[0], 'Desbalanceo leve');
  assert.ok(parsedClasico.resumenMandante.diagnosticoEjecutivo.length > 0);
  assert.equal(parsedClasico.resumenMandante.normaRespaldo, 'ISO 20816-3');
  const promptFoto = construirPromptUsuario(esp, {
    equipo: 'MH2712',
    descripcion: 'Fuga y corrosión en descanso',
    conImagen: true
  });
  assert.match(promptFoto, /fotograf[ií]a o imagen t[eé]cnica/);
  assert.match(promptFoto, /observacion_foto/);
  assert.match(promptFoto, /tipo_aviso_sugerido/);

  assert.equal(parsedClasico.tipoAvisoSugerido, 'AVISO A1');
  assert.ok(parsedClasico.analisisTecnico.length > 0);
  assert.equal(parsedDual.tipoAvisoSugerido, 'AVISO A2');
  assert.ok(parsedDual.analisisTecnico.length > 0);

  const dualFotoJson = JSON.stringify({
    especialista: 'vibraciones',
    severidad_sugerida: 'CRITICO',
    tipo_aviso_sugerido: 'AVISO A2',
    observacion_foto: 'Se observa pérdida de grasa y óxido en carcasa.',
    analisis_tecnico: 'Deterioro de sello confirmado por imagen y alza térmica.',
    causas_probables: ['Sello dañado'],
    puntos_verificar: ['Revisar rodamiento'],
    recomendacion: 'Emitir A2 y reemplazar sello y rodamiento.'
  });
  const parsedFoto = parsearYValidarRespuesta(dualFotoJson, esp);
  assert.equal(parsedFoto.observacionFoto, 'Se observa pérdida de grasa y óxido en carcasa.');
  assert.equal(parsedFoto.analisisTecnico, 'Deterioro de sello confirmado por imagen y alza térmica.');
  assert.equal(parsedFoto.tipoAvisoSugerido, 'AVISO A2');
});

test('Lote 7: pancha-propuestas expone lazo cerrado post-intervención e íconos válidos', () => {
  const src = fs.readFileSync('js/pancha-propuestas.js', 'utf8');
  assert.ok(src.includes('data-acc-outcome="confirmada"'));
  assert.ok(src.includes('data-acc-outcome="falsa_alarma"'));
  assert.ok(src.includes('data-acc-outcome="otro_modo_falla"'));
  assert.ok(src.includes('resultadoIntervencion'));
  assert.ok(!src.includes('fa-gauge'));
  assert.ok(!src.includes('window.prompt('));
});
