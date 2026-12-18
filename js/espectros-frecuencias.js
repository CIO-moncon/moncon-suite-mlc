// ============================================================================
// espectros-frecuencias.js — Marcadores espectrales cinemáticos (FASE 6)
// ----------------------------------------------------------------------------
// - Fórmulas portadas a JS puro tomando como referencia pyBearing y viblearn
//   (ambos bajo licencia MIT).
// - Calcula 1X, 2X, 3X, GMF con bandas laterales y BPFO, BPFI, BSF, FTF.
// ============================================================================

export function calcularFrecuenciasRodamiento({
  rpm = 1480,
  nBolillos = 9,
  bd = 15,
  pd = 75,
  anguloDeg = 0
} = {}) {
  const n = Number(rpm);
  const nb = Number(nBolillos);
  const d = Number(bd);
  const D = Number(pd);
  if (!Number.isFinite(n) || n <= 0) return null;

  const f1X = n / 60;
  const f2X = f1X * 2;
  const f3X = f1X * 3;

  if (!Number.isFinite(nb) || nb <= 0 || !Number.isFinite(d) || !Number.isFinite(D) || D <= d) {
    return { f1X, f2X, f3X, bpfo: null, bpfi: null, bsf: null, ftf: null };
  }

  const cosPhi = Math.cos((Number(anguloDeg) || 0) * (Math.PI / 180));
  const ratio = (d / D) * cosPhi;

  const ftf = 0.5 * f1X * (1 - ratio);
  const bpfo = 0.5 * nb * f1X * (1 - ratio);
  const bpfi = 0.5 * nb * f1X * (1 + ratio);
  const bsf = (D / (2 * d)) * f1X * (1 - ratio * ratio);

  return {
    f1X: Number(f1X.toFixed(2)),
    f2X: Number(f2X.toFixed(2)),
    f3X: Number(f3X.toFixed(2)),
    bpfo: Number(bpfo.toFixed(2)),
    bpfi: Number(bpfi.toFixed(2)),
    bsf: Number(bsf.toFixed(2)),
    ftf: Number(ftf.toFixed(2))
  };
}

export function calcularEngraneBandas({ rpm = 1480, zDientes = 0 } = {}) {
  const n = Number(rpm);
  const z = Number(zDientes);
  if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(z) || z <= 0) return null;
  const f1X = n / 60;
  const gmf = f1X * z;
  return {
    gmf: Number(gmf.toFixed(2)),
    gmf2: Number((gmf * 2).toFixed(2)),
    bandasLaterales: [
      Number((gmf - f1X).toFixed(2)),
      Number((gmf + f1X).toFixed(2))
    ]
  };
}

export function generarMarcadoresEspectro(spec = {}) {
  const rod = calcularFrecuenciasRodamiento(spec);
  if (!rod) return [];
  const marcadores = [
    { label: '1X', hz: rod.f1X, tipo: 'armonica' },
    { label: '2X', hz: rod.f2X, tipo: 'armonica' },
    { label: '3X', hz: rod.f3X, tipo: 'armonica' }
  ];
  if (rod.bpfo) marcadores.push({ label: 'BPFO', hz: rod.bpfo, tipo: 'rodamiento' });
  if (rod.bpfi) marcadores.push({ label: 'BPFI', hz: rod.bpfi, tipo: 'rodamiento' });
  if (rod.bsf) marcadores.push({ label: 'BSF', hz: rod.bsf, tipo: 'rodamiento' });
  if (rod.ftf) marcadores.push({ label: 'FTF', hz: rod.ftf, tipo: 'rodamiento' });

  const eng = calcularEngraneBandas(spec);
  if (eng) {
    marcadores.push({ label: 'GMF', hz: eng.gmf, tipo: 'engrane' });
    marcadores.push({ label: 'GMF-1X', hz: eng.bandasLaterales[0], tipo: 'banda_lateral' });
    marcadores.push({ label: 'GMF+1X', hz: eng.bandasLaterales[1], tipo: 'banda_lateral' });
  }
  return marcadores.sort((a, b) => a.hz - b.hz);
}
