// ============================================================================
// js/pancha/herramientas.js — Etapa A: Herramientas de solo lectura de Pancha
// ----------------------------------------------------------------------------
// - Solo lectura sobre Firebase RTDB (nunca nodos completos sin acotar).
// - El código calcula las cifras y la severidad (ISO 20816, ISO 4406, ASTM D7720,
//   NETA ΔT); el modelo solo elige herramientas y explica citando dato y fecha.
// - Exporta HERRAMIENTAS_OPENAI en formato OpenAI `tools` para el Worker /agente.
// ============================================================================

import {
  calcularArmonicosRpm,
  detectarCambioRegimen,
  evaluarSupresionRecurrente,
  calcularKurtosis,
  rankingUrgenciaRul,
  normalizarMedicionCbm
} from '../moncon-cbm-kit.js';

export {
  calcularArmonicosRpm,
  detectarCambioRegimen,
  evaluarSupresionRecurrente,
  calcularKurtosis,
  rankingUrgenciaRul,
  normalizarMedicionCbm
};

function normalizarMh(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
  const m = s.match(/MH\d{3,6}[A-Z]?/);
  return m ? m[0] : '';
}

export const HERRAMIENTAS_OPENAI = [
  {
    type: 'function',
    function: {
      name: 'equiposFueraDeCiclo',
      description: 'Devuelve la cantidad y el top de equipos MH fuera de ciclo según días límite (default 28).',
      parameters: {
        type: 'object',
        properties: {
          dias: { type: 'number', description: 'Días máximos de ciclo (default 28).' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'estadoEquipo',
      description: 'Devuelve el estado resumen de un equipo MH (área, última medición, ciclo, última OM).',
      parameters: {
        type: 'object',
        properties: {
          mh: { type: 'string', description: 'Código del equipo MH, ej. MH2712.' }
        },
        required: ['mh']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'serieVibracion',
      description: 'Devuelve las últimas mediciones de vibración de un punto y calcula tendencia / zona ISO 20816.',
      parameters: {
        type: 'object',
        properties: {
          mh: { type: 'string' },
          punto: { type: 'string' },
          desde: { type: 'string', description: 'Fecha ISO YYYY-MM-DD opcional.' }
        },
        required: ['mh']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'serieAceite',
      description: 'Devuelve las últimas muestras de aceite de un equipo MH con código ISO 4406 y severidad.',
      parameters: {
        type: 'object',
        properties: {
          mh: { type: 'string' },
          desde: { type: 'string', description: 'Fecha ISO YYYY-MM-DD opcional.' }
        },
        required: ['mh']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'termografias',
      description: 'Devuelve las últimas termografías de un equipo MH con ΔT NETA.',
      parameters: {
        type: 'object',
        properties: { mh: { type: 'string' } },
        required: ['mh']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'hallazgosAbiertos',
      description: 'Lista compacta de hallazgos abiertos filtrados opcionalmente por equipo o severidad.',
      parameters: {
        type: 'object',
        properties: {
          filtro: { type: 'string', description: 'MH, área o severidad (ej. CRITICO, MH2712).' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'avisosSapSinCierre',
      description: 'Devuelve avisos/órdenes SAP sin cierre CTEC dentro de una ventana de días.',
      parameters: {
        type: 'object',
        properties: {
          dias: { type: 'number', description: 'Ventana en días (default 30).' }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'cruzarCiclosSap',
      description: 'Cruza el estado de ciclo 28d con el estado SAP/CTEC de un equipo MH.',
      parameters: {
        type: 'object',
        properties: { mh: { type: 'string' } },
        required: ['mh']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'kpisPortal',
      description: 'Devuelve los KPIs consolidados del portal desde el nodo liviano kpis_portal_v1.',
      parameters: { type: 'object', properties: {} }
    }
  }
];

function diasDesdeIso(fechaIso, refMs = Date.now()) {
  if (!fechaIso) return null;
  const t = Date.parse(fechaIso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.floor((refMs - t) / 86400000));
}

function zonaIso20816(mmS) {
  const v = Number(mmS);
  if (!Number.isFinite(v)) return 'S/D';
  if (v <= 1.8) return 'A';
  if (v <= 4.5) return 'B';
  if (v <= 7.1) return 'C';
  return 'D';
}

/**
 * Crea el ejecutor de herramientas de solo lectura inyectando un lector RTDB
 * `leerRuta(ruta)` -> Promise<any> (en el navegador usa get(ref(db, ruta))).
 */
export function crearEjecutorHerramientas(leerRuta) {
  if (typeof leerRuta !== 'function') {
    throw new Error('Se requiere una función leerRuta(ruta) de solo lectura.');
  }

  const impl = {
    async equiposFueraDeCiclo({ dias = 28 } = {}) {
      const limite = Number(dias) > 0 ? Number(dias) : 28;
      const resumen = (await leerRuta('equipos_resumen_v1')) || {};
      const lista = [];
      for (const [k, r] of Object.entries(resumen)) {
        if (!r || typeof r !== 'object') continue;
        const d = diasDesdeIso(r.ultimaMedicion);
        const fuera = r.estadoCiclo === 'FUERA_CICLO' || (d !== null && d > limite);
        if (fuera) {
          lista.push({
            mh: r.mh || k,
            area: r.area || '',
            ultimaMedicion: r.ultimaMedicion || '',
            diasSinMedir: d
          });
        }
      }
      lista.sort((a, b) => (b.diasSinMedir ?? -1) - (a.diasSinMedir ?? -1));
      return {
        fuente: 'equipos_resumen_v1',
        diasLimite: limite,
        totalFuera: lista.length,
        top: lista.slice(0, 15)
      };
    },

    async estadoEquipo({ mh }) {
      const eq = normalizarMh(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const r = (await leerRuta(`equipos_resumen_v1/${eq}`)) || null;
      if (!r) return { fuente: 'equipos_resumen_v1', mh: eq, encontrado: false };
      return {
        fuente: 'equipos_resumen_v1',
        mh: eq,
        encontrado: true,
        area: r.area || '',
        estadoCiclo: r.estadoCiclo || 'S/D',
        ultimaMedicion: r.ultimaMedicion || '',
        diasSinMedir: diasDesdeIso(r.ultimaMedicion),
        ultimaOm: r.ultimaOm || ''
      };
    },

    async serieVibracion({ mh, punto = '', desde = '' } = {}) {
      const eq = normalizarMh(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const raw = (await leerRuta(`moncon_mediciones_tag_v1/${eq}`)) || {};
      const pts = [];
      for (const rec of Object.values(raw)) {
        if (!rec || typeof rec !== 'object') continue;
        const fecha = String(rec.fecha || rec.date || '').slice(0, 10);
        if (desde && fecha && fecha < desde) continue;
        // Con el equipo detenido el rms no es vibración de operación: se ignora (como dynamox-core).
        const detenido = rec.equipoDetenido === true;
        if (detenido && rec.vib == null && rec.vel == null) continue;
        const val = Number(String(rec.vib ?? (detenido ? undefined : rec.rms) ?? rec.vel ?? '').replace(',', '.'));
        if (!Number.isFinite(val)) continue;
        if (punto && String(rec.punto || '').toLowerCase() !== String(punto).toLowerCase()) continue;
        pts.push({ fecha, punto: rec.punto || '', mmS: val, zona: zonaIso20816(val) });
      }
      pts.sort((a, b) => a.fecha.localeCompare(b.fecha));
      const ult = pts[pts.length - 1] || null;
      return {
        fuente: `moncon_mediciones_tag_v1/${eq}`,
        mh: eq,
        muestras: pts.length,
        ultimoValor: ult ? ult.mmS : null,
        ultimaFecha: ult ? ult.fecha : '',
        zonaIso20816: ult ? ult.zona : 'S/D',
        confianza: pts.length < 3 ? 'baja' : 'media_alta',
        serie: pts.slice(-10)
      };
    },

    async serieAceite({ mh, desde = '' } = {}) {
      const eq = normalizarMh(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const raw = (await leerRuta(`moncon_analisis_aceite_v1/${eq}`)) || {};
      const muestras = [];
      for (const m of Object.values(raw)) {
        if (!m || typeof m !== 'object') continue;
        const fecha = String(m.fecha || '').slice(0, 10);
        if (desde && fecha && fecha < desde) continue;
        muestras.push({
          fecha,
          iso4406: m.iso4406 || m.codigoIso || 'S/D',
          severidad: m.severidad || m.alarma || 'NORMAL'
        });
      }
      muestras.sort((a, b) => a.fecha.localeCompare(b.fecha));
      return {
        fuente: `moncon_analisis_aceite_v1/${eq}`,
        mh: eq,
        muestras: muestras.length,
        ultimas: muestras.slice(-5)
      };
    },

    async termografias({ mh } = {}) {
      const eq = normalizarMh(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const raw = (await leerRuta(`moncon_termografias_v1/${eq}`)) || {};
      const items = Object.values(raw)
        .filter((t) => t && typeof t === 'object')
        .map((t) => {
          const dt = Number(t.deltaT ?? t.dt ?? NaN);
          let severidadNeta = 'S/D';
          if (Number.isFinite(dt)) {
            severidadNeta = dt > 15 ? 'CRITICO' : (dt > 10 ? 'ALTO' : (dt > 4 ? 'MEDIO' : 'NORMAL'));
          }
          return {
            fecha: String(t.fecha || '').slice(0, 10),
            deltaT: Number.isFinite(dt) ? dt : null,
            severidadNeta
          };
        })
        .slice(-5);
      return { fuente: `moncon_termografias_v1/${eq}`, mh: eq, total: items.length, ultimas: items };
    },

    async hallazgosAbiertos({ filtro = '' } = {}) {
      const raw = (await leerRuta('moncon_hallazgos_v4')) || {};
      const f = String(filtro || '').trim().toUpperCase();
      const abiertos = [];
      for (const h of Object.values(raw)) {
        if (!h || typeof h !== 'object') continue;
        const est = String(h.estado || 'ABIERTO').toUpperCase();
        if (est === 'CERRADO' || est === 'FINALIZADO') continue;
        if (f && !`${h.equipo || ''} ${h.area || ''} ${h.severidad || ''}`.toUpperCase().includes(f)) continue;
        abiertos.push({
          id: h.id || '',
          mh: h.equipo || '',
          area: h.area || '',
          severidad: h.severidad || '',
          fecha: h.fechaDeteccion || ''
        });
      }
      return {
        fuente: 'moncon_hallazgos_v4',
        filtro: f || null,
        totalAbiertos: abiertos.length,
        top: abiertos.slice(0, 15)
      };
    },

    async avisosSapSinCierre({ dias = 30 } = {}) {
      const raw = (await leerRuta('sap_ordenes_v2')) || {};
      const pendientes = [];
      for (const o of Object.values(raw)) {
        if (!o || typeof o !== 'object') continue;
        const st = String(o.estado || o.status || '').toUpperCase();
        if (st.includes('CTEC') || st.includes('CERR')) continue;
        const d = diasDesdeIso(o.fecha || o.fechaIso);
        if (d !== null && d > Number(dias || 30)) continue;
        pendientes.push({
          om: o.om || o.numeroOrden || '',
          mh: o.equipo || o.mh || '',
          estado: st || 'PENDIENTE',
          fecha: o.fecha || o.fechaIso || ''
        });
      }
      return {
        fuente: 'sap_ordenes_v2',
        ventanaDias: Number(dias || 30),
        totalPendientes: pendientes.length,
        top: pendientes.slice(0, 15)
      };
    },

    async cruzarCiclosSap({ mh } = {}) {
      const eq = normalizarMh(mh);
      if (!eq) return { error: 'Código MH inválido.' };
      const [estado, sap] = await Promise.all([
        impl.estadoEquipo({ mh: eq }),
        impl.avisosSapSinCierre({ dias: 90 })
      ]);
      const ordenesEquipo = (sap.top || []).filter((o) => normalizarMh(o.mh) === eq);
      return {
        fuente: 'equipos_resumen_v1+sap_ordenes_v2',
        mh: eq,
        ciclo: estado.encontrado ? estado.estadoCiclo : 'S/D',
        ultimaMedicion: estado.ultimaMedicion || '',
        ordenesSinCtec: ordenesEquipo
      };
    },

    async kpisPortal() {
      const k = (await leerRuta('kpis_portal_v1')) || {};
      return { fuente: 'kpis_portal_v1', ...k };
    }
  };

  return {
    herramientas: HERRAMIENTAS_OPENAI,
    async ejecutar(nombre, args = {}) {
      const fn = impl[nombre];
      if (!fn) return { error: `Herramienta desconocida: ${nombre}` };
      return fn(args || {});
    }
  };
}

/**
 * Resuelve la fecha de medición con trazabilidad de origen:
 *   1) Fecha leída desde el archivo Excel/CSV ('archivo')
 *   2) Última medición en Ciclos (equipos_resumen_v1/{MH}) ('ciclos')
 *   3) Orden SAP del equipo (sap_ordenes_v2) ('sap')
 */
export async function resolverFechaMedicion(mh, fechaArchivo, leerRuta) {
  const fArchivo = String(fechaArchivo || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fArchivo)) {
    return { fecha: fArchivo, origen: 'archivo' };
  }
  const eq = normalizarMh(mh);
  if (!eq || typeof leerRuta !== 'function') {
    return { fecha: '', origen: 'sin_fecha' };
  }
  const resumen = (await leerRuta(`equipos_resumen_v1/${eq}`)) || null;
  const fCiclo = String(resumen?.ultimaMedicion || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fCiclo)) {
    return { fecha: fCiclo, origen: 'ciclos' };
  }
  const sap = (await leerRuta('sap_ordenes_v2')) || {};
  const ordenesEq = Object.values(sap)
    .filter((o) => o && typeof o === 'object' && normalizarMh(o.equipo || o.mh) === eq)
    .map((o) => String(o.fecha || o.fechaIso || '').trim().slice(0, 10))
    .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
    .sort();
  if (ordenesEq.length > 0) {
    return { fecha: ordenesEq[ordenesEq.length - 1], origen: 'sap' };
  }
  return { fecha: '', origen: 'sin_fecha' };
}

/**
 * Ejecuta en una sola llamada el diagnóstico CBM sobre una serie numérica:
 * cambio de régimen, supresión anti-fatiga (ISA-18.2) y kurtosis.
 */
export function analizarSerieCbm(valores = [], opts = {}) {
  const factor = Number.isFinite(Number(opts.factor)) ? Number(opts.factor) : 1.8;
  const umbral = Number.isFinite(Number(opts.umbral)) ? Number(opts.umbral) : 4.5;
  return {
    cambioRegimen: detectarCambioRegimen(valores, factor),
    supresion: evaluarSupresionRecurrente(valores, umbral),
    kurtosis: calcularKurtosis(valores)
  };
}
