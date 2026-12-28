import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  TIPOS_INTERVENCION,
  obtenerTipoIntervencion,
  rutaIntervencionesBase,
  normalizarIntervencion,
  extraerFechasMedicionesVib,
  extraerFechasMedicionesAceite,
  evaluarSeguimientoIntervencion,
  evaluarIntervencionesEquipo,
  resumenSeguimientosPlanta
} from '../js/intervenciones-core.js';
import { construirLineaTiempo } from '../js/linea-tiempo-equipo.js';

describe('intervenciones-core', () => {
  it('incluye los tipos clave con seguimiento por defecto de 4 mediciones', () => {
    const ids = TIPOS_INTERVENCION.map((t) => t.id);
    assert.ok(ids.includes('cambio_rodamiento'));
    assert.ok(ids.includes('preventiva_rodamiento'));
    assert.ok(ids.includes('cambio_aceite'));
    assert.ok(ids.includes('cambio_componente'));
    assert.equal(obtenerTipoIntervencion('cambio_rodamiento').metaDefault, 4);
    assert.equal(obtenerTipoIntervencion('cambio_reductor').id, 'cambio_componente');
    assert.equal(rutaIntervencionesBase({ fichasEquipo: 'moncon_fichas_equipo_v1' }), 'moncon_fichas_equipo_v1/intervenciones');
  });

  it('normaliza campos, sanea id y acota meta entre 1 y 20', () => {
    const reg = normalizarIntervencion({
      id: 'INT/1.2$3',
      mh: 'mh2705',
      fecha: '20-12-2026',
      tipo: 'cambio_rodamiento',
      seguimiento: { activo: true, meta: 99, tecnica: 'vibraciones', medicionesManuales: ['2026-12-22', '2026-12-22'] }
    });
    assert.equal(reg.id, 'INT-1-2-3');
    assert.equal(reg.mh, 'MH2705');
    assert.equal(reg.fecha, '2026-12-20');
    assert.equal(reg.seguimiento.meta, 20);
    assert.equal(reg.seguimiento.estado, 'EN_SEGUIMIENTO');
    assert.deepEqual(reg.seguimiento.medicionesManuales, ['2026-12-22']);
  });

  it('extrae fechas únicas y ordenadas de vibraciones y aceite', () => {
    assert.deepEqual(
      extraerFechasMedicionesVib({ a: { fecha: '2026-12-20' }, b: { fecha: '2026-12-10' }, c: { fecha: '2026-12-20' } }),
      ['2026-12-10', '2026-12-20']
    );
    assert.deepEqual(
      extraerFechasMedicionesAceite({
        COMP1: { samples: [{ fecha: '2026-12-15' }, { fecha: '2026-12-05' }] },
        COMP2: { samples: [{ fecha: '2026-12-15' }, { fecha: '2026-12-22' }] }
      }),
      ['2026-12-05', '2026-12-15', '2026-12-22']
    );
  });

  it('solo cuenta fechas estrictamente posteriores y diferencia por técnica', () => {
    const interv = {
      id: 'INT-1',
      mh: 'MH2705',
      fecha: '2026-12-10',
      tipo: 'cambio_rodamiento',
      seguimiento: { activo: true, meta: 4, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' }
    };
    const ev = evaluarSeguimientoIntervencion(interv, {
      fechasVib: ['2026-12-09', '2026-12-10', '2026-12-12', '2026-12-15'],
      fechasAceite: ['2026-12-13', '2026-12-16']
    });
    assert.equal(ev.fase, 'EMERGENTE_ACTIVO');
    assert.equal(ev.requiereEmergente, true);
    assert.equal(ev.contadas, 2);
    assert.equal(ev.faltantes, 2);
    assert.deepEqual(ev.fechasContadas, ['2026-12-12', '2026-12-15']);
    assert.match(ev.mensajeEmergente, /EMERGENTE \(2\/4\)/);
  });

  it('acepta mediciones manuales y deduplica técnica ambas por fecha', () => {
    const interv = {
      id: 'INT-2',
      mh: 'MH2705',
      fecha: '2026-12-01',
      tipo: 'cambio_componente',
      seguimiento: {
        activo: true,
        meta: 4,
        tecnica: 'ambas',
        estado: 'EN_SEGUIMIENTO',
        medicionesManuales: ['2026-12-01']
      }
    };
    const ev = evaluarSeguimientoIntervencion(interv, {
      fechasVib: ['2026-12-05', '2026-12-10'],
      fechasAceite: ['2026-12-05', '2026-12-12']
    });
    assert.equal(ev.contadas, 4);
    assert.equal(ev.fase, 'LISTO_PARA_CERRAR');
    assert.equal(ev.listoParaCerrar, true);
    assert.equal(ev.requiereEmergente, false);
  });

  it('mantiene historial permanente al validar cierre (falla corregida)', () => {
    const ev = evaluarSeguimientoIntervencion({
      id: 'INT-3',
      mh: 'MH2705',
      fecha: '2026-12-01',
      tipo: 'cambio_aceite',
      seguimiento: { activo: true, meta: 4, tecnica: 'aceite', estado: 'VALIDADO' }
    }, { fechasAceite: ['2026-12-05', '2026-12-10', '2026-12-15', '2026-12-20'] });
    assert.equal(ev.fase, 'VALIDADO');
    assert.equal(ev.cerrado, true);
    assert.match(ev.resumenCorto, /Falla corregida/);
  });

  it('resume seguimientos emergentes en toda la planta priorizando activos', () => {
    const resumen = resumenSeguimientosPlanta({
      MH2705: {
        a: { id: 'a', mh: 'MH2705', fecha: '2026-12-01', tipo: 'cambio_rodamiento', seguimiento: { activo: true, meta: 4, tecnica: 'vibraciones', estado: 'EN_SEGUIMIENTO' } }
      },
      MH2718: {
        b: { id: 'b', mh: 'MH2718', fecha: '2026-12-01', tipo: 'cambio_aceite', seguimiento: { activo: true, meta: 2, tecnica: 'aceite', estado: 'EN_SEGUIMIENTO' } }
      }
    }, {
      MH2705: { fechasVib: ['2026-12-05'] },
      MH2718: { fechasAceite: ['2026-12-05', '2026-12-12'] }
    });
    assert.equal(resumen.totalEmergentesActivos, 1);
    assert.equal(resumen.totalListosParaCerrar, 1);
    assert.equal(resumen.equiposPendientes[0].mh, 'MH2705');
    assert.equal(resumen.equiposPendientes[1].mh, 'MH2718');

    const eq = evaluarIntervencionesEquipo({
      x: { id: 'x', mh: 'MH2705', fecha: '2026-12-01', tipo: 'otra_intervencion', seguimiento: { activo: false } }
    });
    assert.equal(eq.requiereEmergente, false);
  });

  it('integra intervenciones en construirLineaTiempo del Centro 360°', () => {
    const tl = construirLineaTiempo({
      intervenciones: {
        i1: { id: 'i1', fecha: '2026-12-18', tipo: 'cambio_rodamiento', componente: 'Motor LA', otSap: '4001', nota: 'SKF 6318', autor: 'Ana', seguimiento: { activo: true, estado: 'EN_SEGUIMIENTO' } },
        i2: { id: 'i2', fecha: '2026-12-10', tipo: 'cambio_aceite', componente: 'Reductor', seguimiento: { activo: true, estado: 'VALIDADO' } }
      }
    });
    assert.equal(tl.length, 2);
    assert.equal(tl[0].tipo, 'Intervención');
    assert.equal(tl[0].nivel, 'ALERTA');
    assert.match(tl[0].titulo, /Cambio de rodamiento.*Emergente activo/);
    assert.equal(tl[1].nivel, 'NORMAL');
    assert.match(tl[1].titulo, /Falla corregida/);
  });
});
