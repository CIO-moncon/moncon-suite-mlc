// ============================================================================
// js/pancha/memoria.js — Etapa E: Memoria de decisiones del analista
// ============================================================================

export function crearRegistroMemoria({ mh = '', accion = '', decision = 'editado', motivo = '', analista = '' } = {}) {
  return {
    fecha: new Date().toISOString(),
    mh: String(mh || '').trim().toUpperCase(),
    accion: String(accion || '').trim(),
    decision: String(decision || 'editado').toLowerCase(),
    motivo: String(motivo || '').trim(),
    analista: String(analista || '').trim()
  };
}

export function buscarMemoriaRelevante(registros = [], { mh = '', accion = '' } = {}, limite = 5) {
  const eq = String(mh || '').trim().toUpperCase();
  const act = String(accion || '').trim().toLowerCase();
  const list = Array.isArray(registros) ? registros : Object.values(registros || {});
  return list
    .filter((r) => r && typeof r === 'object')
    .map((r) => {
      let score = 0;
      if (eq && String(r.mh || '').toUpperCase() === eq) score += 2;
      if (act && String(r.accion || '').toLowerCase().includes(act)) score += 1;
      return { ...r, _score: score };
    })
    .filter((r) => r._score > 0)
    .sort((a, b) => b._score - a._score)
    .slice(0, limite)
    .map(({ _score, ...clean }) => clean);
}
