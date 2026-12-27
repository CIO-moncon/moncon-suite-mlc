// @ts-check
// ============================================================================
// orbitas-core.js — Órbitas de harneros (lógica pura, sin red)
// ----------------------------------------------------------------------------
// Dos señales senoidales de la misma frecuencia (X horizontal, Y vertical) con
// un desfase φ describen una elipse. De ahí salen la carrera (eje mayor del
// desplazamiento, pico a pico), el ángulo de lanzamiento (ángulo del eje mayor),
// el eje menor (cuán elíptica es), la G pico y la comparación entre lados.
// Inspirado en el simulador de 2 ejes de Motionics (solo la idea; código propio).
// ============================================================================

export const G0 = 9806.65; // mm/s² por g

/** Unidades de entrada aceptadas para la amplitud de cada eje. */
export const UNIDADES = Object.freeze({
  g_pk: 'g pico',
  g_rms: 'g RMS',
  mms_rms: 'mm/s RMS',
  mms_pk: 'mm/s pico',
  mm_pp: 'mm pico a pico (carrera)',
  um_pp: 'µm pico a pico'
});

export const omega = (hz) => 2 * Math.PI * Number(hz || 0);

/** Convierte una amplitud a aceleración en g pico (señal senoidal). */
export function aGPico(valor, unidad, hz) {
  const v = Math.abs(Number(valor) || 0);
  const w = omega(hz);
  switch (unidad) {
    case 'g_rms': return v * Math.SQRT2;
    case 'mms_rms': return (v * Math.SQRT2 * w) / G0;
    case 'mms_pk': return (v * w) / G0;
    case 'mm_pp': return ((v / 2) * w * w) / G0;
    case 'um_pp': return ((v / 2000) * w * w) / G0;
    case 'g_pk':
    default: return v;
  }
}

/**
 * Elipse de x(t)=Ax·sin(ωt), y(t)=Ay·sin(ωt+φ).
 * Devuelve semiejes (a ≥ b), ángulo del eje mayor en grados (-90..90],
 * medido desde X horizontal hacia Y, y el sentido de giro.
 */
export function elipse(ax, ay, faseGrados) {
  const Ax = Math.abs(Number(ax) || 0);
  const Ay = Math.abs(Number(ay) || 0);
  const f = (Number(faseGrados) || 0) * Math.PI / 180;
  const sxx = (Ax * Ax) / 2;
  const syy = (Ay * Ay) / 2;
  const sxy = (Ax * Ay * Math.cos(f)) / 2;
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.sqrt(Math.max(0, (tr * tr) / 4 - det));
  const l1 = tr / 2 + disc;
  const l2 = Math.max(0, tr / 2 - disc);
  let ang = (0.5 * Math.atan2(2 * sxy, sxx - syy)) * 180 / Math.PI;
  if (ang <= -90) ang += 180;
  if (ang > 90) ang -= 180;
  const sinf = Math.sin(f);
  const giro = Math.abs(sinf) < 1e-6 || Ax === 0 || Ay === 0 ? 'lineal' : (sinf > 0 ? 'antihorario' : 'horario');
  return { a: Math.sqrt(2 * l1), b: Math.sqrt(2 * l2), angulo: ang, giro };
}

/** Forma según la relación eje menor / eje mayor. */
export function forma(relacion) {
  if (relacion < 0.1) return 'Lineal';
  if (relacion < 0.6) return 'Elíptica';
  return 'Circular';
}

/**
 * Calcula un punto de medición.
 * @param {{x:number, y:number, unidad:string, fase:number, hz:number}} p
 */
export function calcularPunto(p) {
  const hz = Number(p.hz) || 0;
  if (!(hz > 0)) return null;
  const gx = aGPico(p.x, p.unidad, hz);
  const gy = aGPico(p.y, p.unidad, hz);
  if (!(gx > 0 || gy > 0)) return null;
  const w = omega(hz);
  const e = elipse(gx, gy, p.fase);
  const k = G0 / (w * w); // g → mm de desplazamiento pico
  const relacion = e.a > 0 ? e.b / e.a : 0;
  return {
    hz,
    rpm: hz * 60,
    gx, gy,
    gPico: e.a,
    gMenor: e.b,
    angulo: e.angulo,
    giro: e.giro,
    carreraMm: 2 * e.a * k,
    menorMm: 2 * e.b * k,
    velPicoMms: (e.a * G0) / w,
    relacion,
    forma: forma(relacion)
  };
}

/** Trayectoria de la órbita (n puntos) en la magnitud pedida: 'acel' (g), 'vel' (mm/s) o 'desp' (mm). */
export function trayectoria(p, magnitud = 'desp', n = 180) {
  const hz = Number(p.hz) || 0;
  const w = omega(hz);
  const gx = aGPico(p.x, p.unidad, hz);
  const gy = aGPico(p.y, p.unidad, hz);
  const f = (Number(p.fase) || 0) * Math.PI / 180;
  const esc = magnitud === 'acel' ? 1 : magnitud === 'vel' ? G0 / w : G0 / (w * w);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 * Math.PI;
    pts.push([gx * Math.sin(t) * esc, gy * Math.sin(t + f) * esc]);
  }
  return pts;
}

/** Tolerancias de terreno por defecto (orientativas; manda el fabricante). */
export const TOLERANCIAS = Object.freeze({ carreraPct: 10, anguloGrados: 5, gPct: 10, relacionLineal: 0.2 });

const pct = (a, b) => (Math.max(a, b) > 0 ? (Math.abs(a - b) / Math.max(a, b)) * 100 : 0);

/** Compara izquierda y derecha de un mismo extremo. */
export function compararLados(izq, der, tol = TOLERANCIAS) {
  if (!izq || !der) return null;
  const difCarreraPct = pct(izq.carreraMm, der.carreraMm);
  const difAngulo = Math.abs(izq.angulo - der.angulo);
  const difGPct = pct(izq.gPico, der.gPico);
  const alertas = [];
  if (difCarreraPct > tol.carreraPct) alertas.push({ tipo: 'carrera', texto: `Carrera distinta entre lados (${difCarreraPct.toFixed(0)} %): posible balanceo lateral. Revisa resortes, contrapesos y estructura del lado con menos carrera.` });
  if (difAngulo > tol.anguloGrados) alertas.push({ tipo: 'angulo', texto: `Ángulo distinto entre lados (${difAngulo.toFixed(1)}°): posible torsión. Revisa sincronismo de excitadores y resortes.` });
  if (difGPct > tol.gPct && difCarreraPct <= tol.carreraPct) alertas.push({ tipo: 'g', texto: `G pico distinta (${difGPct.toFixed(0)} %) con carrera pareja: revisa la frecuencia medida y la fijación de los sensores.` });
  if ((izq.relacion < tol.relacionLineal) !== (der.relacion < tol.relacionLineal)) alertas.push({ tipo: 'forma', texto: 'Un lado lineal y el otro elíptico: pandeo o desfase local. Revisa pernos, soportes laterales y el excitador de ese lado.' });
  return { difCarreraPct, difAngulo, difGPct, alertas, ok: alertas.length === 0 };
}

/** Compara alimentación contra descarga (mismo lado): detecta cabeceo (rocking). */
export function compararExtremos(alim, desc, tol = TOLERANCIAS) {
  if (!alim || !desc) return null;
  const difCarreraPct = pct(alim.carreraMm, desc.carreraMm);
  const difAngulo = Math.abs(alim.angulo - desc.angulo);
  const alertas = [];
  if (difCarreraPct > tol.carreraPct) alertas.push({ tipo: 'rocking', texto: `Carrera de alimentación y descarga distinta (${difCarreraPct.toFixed(0)} %): posible cabeceo (rocking). Revisa el centro de gravedad, la carga y los resortes del extremo débil.` });
  if (difAngulo > tol.anguloGrados * 2) alertas.push({ tipo: 'cabeceo', texto: `Ángulo cambia ${difAngulo.toFixed(1)}° de un extremo al otro: la línea de fuerza no pasa por el centro de gravedad.` });
  return { difCarreraPct, difAngulo, alertas, ok: alertas.length === 0 };
}

export const EXTREMOS = Object.freeze([
  { id: 'alim', nombre: 'Alimentación' },
  { id: 'centro', nombre: 'Centro' },
  { id: 'desc', nombre: 'Descarga' }
]);

/** Analiza el harnero completo: puntos[extremo][lado] = entrada. */
export function analizarHarnero(puntos, tol = TOLERANCIAS) {
  const calc = {};
  for (const ex of EXTREMOS) {
    calc[ex.id] = { izq: puntos?.[ex.id]?.izq ? calcularPunto(puntos[ex.id].izq) : null, der: puntos?.[ex.id]?.der ? calcularPunto(puntos[ex.id].der) : null };
  }
  const lados = {};
  for (const ex of EXTREMOS) lados[ex.id] = compararLados(calc[ex.id].izq, calc[ex.id].der, tol);
  const extremos = {
    izq: compararExtremos(calc.alim.izq, calc.desc.izq, tol),
    der: compararExtremos(calc.alim.der, calc.desc.der, tol)
  };
  const alertas = [
    ...EXTREMOS.flatMap((ex) => (lados[ex.id]?.alertas || []).map((a) => ({ ...a, donde: ex.nombre }))),
    ...['izq', 'der'].flatMap((l) => (extremos[l]?.alertas || []).map((a) => ({ ...a, donde: l === 'izq' ? 'Lado izquierdo' : 'Lado derecho' })))
  ];
  return { calc, lados, extremos, alertas };
}
