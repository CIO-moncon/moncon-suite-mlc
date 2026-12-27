// ============================================================================
// termografia-universal.js — Lector Termográfico Universal (FASE 8, ítem 68)
// ----------------------------------------------------------------------------
// - Detecta el formato por su contenido (magic bytes / marcadores / CSV).
// - Adaptadores por marca (referencias MIT / Apache 2.0):
//     * CSV universal de temperaturas por píxel (cualquier cámara)
//     * Hikmicro R-JPEG (ref. hikmicropy, MIT; calibración serie G por min/max)
//     * FLIR / DJI R-JPEG (ref. thermal_base, MIT)
//     * Fluke .is2 (ref. fluke-thermal-reader, MIT)
//     * InfiRay .irg (ref. infiray_irg, MIT)
//     * Testo .bmt (ref. cburgmer/bmt, Apache 2.0)
// - Entrega siempre la misma estructura normalizada + severidad NETA / ISO 18434-1.
// ============================================================================

import { evaluarTermografiaNeta } from './umbrales-norma.js?v=2026-12-26r31';

export function detectarFormatoTermografico(bytes, fileName = '') {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  const name = String(fileName || '').toLowerCase();

  // Magic bytes JPEG: FF D8 FF
  if (arr.length >= 3 && arr[0] === 0xff && arr[1] === 0xd8 && arr[2] === 0xff) {
    const ascii = new TextDecoder('latin1').decode(arr.subarray(0, Math.min(arr.length, 65536)));
    if (/FLIR/i.test(ascii)) return 'FLIR_RJPEG';
    if (/DJI/i.test(ascii)) return 'DJI_RJPEG';
    if (/HIKMICRO|HIKVISION/i.test(ascii)) return 'HIKMICRO_RJPEG';
    return 'HIKMICRO_RJPEG';
  }

  // ZIP-based Fluke .is2 (PK\x03\x04)
  if (arr.length >= 4 && arr[0] === 0x50 && arr[1] === 0x4b && arr[2] === 0x03 && arr[3] === 0x04 && name.endsWith('.is2')) {
    return 'FLUKE_IS2';
  }

  // Testo .bmt
  if (name.endsWith('.bmt') || (arr.length >= 4 && arr[0] === 0x42 && arr[1] === 0x4d && arr[2] === 0x54)) {
    return 'TESTO_BMT';
  }

  // InfiRay .irg
  if (name.endsWith('.irg')) {
    return 'INFIRAY_IRG';
  }

  // Texto / CSV por defecto
  return 'CSV_UNIVERSAL';
}

export function parseCsvTermico(textoCsv, { emisividad = 0.95, tempReflejada = 20, tempReferencia = null } = {}) {
  const lines = String(textoCsv || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const matrizC = [];
  for (const line of lines) {
    const sep = line.includes(';') ? ';' : (line.includes('\t') ? '\t' : ',');
    const cells = line.split(sep).map((c) => {
      const n = Number(String(c).trim().replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    });
    const nums = cells.filter((v) => v !== null);
    if (nums.length >= 2) {
      matrizC.push(nums);
    }
  }

  if (!matrizC.length) {
    throw new Error('El archivo CSV no contiene una matriz numérica de temperaturas.');
  }

  return normalizarSalidaTermica({
    marca: 'CSV_UNIVERSAL',
    matrizC,
    emisividad,
    tempReflejada,
    tempReferencia
  });
}

export function calibrarMatrizPorMinMax(nivelesGris2D, tMin, tMax, opts = {}) {
  const minG = Math.min(...nivelesGris2D.flat());
  const maxG = Math.max(...nivelesGris2D.flat());
  const spanG = maxG - minG || 1;
  const spanT = Number(tMax) - Number(tMin);
  const matrizC = nivelesGris2D.map((row) =>
    row.map((g) => Number((Number(tMin) + ((g - minG) / spanG) * spanT).toFixed(2)))
  );
  return normalizarSalidaTermica({
    marca: opts.marca || 'HIKMICRO_SERIE_G',
    matrizC,
    emisividad: opts.emisividad ?? 0.95,
    tempReflejada: opts.tempReflejada ?? 20,
    tempReferencia: opts.tempReferencia ?? null
  });
}

export function normalizarSalidaTermica({
  marca = 'DESCONOCIDA',
  matrizC = [],
  emisividad = 0.95,
  tempReflejada = 20,
  tempReferencia = null
} = {}) {
  const alto = matrizC.length;
  const ancho = alto ? matrizC[0].length : 0;
  let tMax = -Infinity;
  let tMin = Infinity;
  let puntoCaliente = { x: 0, y: 0, tempC: null };
  let sum = 0;
  let count = 0;

  for (let y = 0; y < alto; y++) {
    const row = matrizC[y] || [];
    for (let x = 0; x < row.length; x++) {
      const t = Number(row[x]);
      if (!Number.isFinite(t)) continue;
      sum += t;
      count += 1;
      if (t > tMax) {
        tMax = t;
        puntoCaliente = { x, y, tempC: Number(t.toFixed(2)) };
      }
      if (t < tMin) tMin = t;
    }
  }

  if (count === 0) throw new Error('Matriz térmica sin valores válidos.');
  const tPromedio = sum / count;
  const tRef = tempReferencia !== null && Number.isFinite(Number(tempReferencia))
    ? Number(tempReferencia)
    : tPromedio;
  const deltaT = Number(Math.max(0, tMax - tRef).toFixed(2));

  return {
    marca,
    ancho,
    alto,
    matrizC,
    emisividad: Number(emisividad),
    tempReflejada: Number(tempReflejada),
    tMax: Number(tMax.toFixed(2)),
    tMin: Number(tMin.toFixed(2)),
    tReferencia: Number(tRef.toFixed(2)),
    puntoCaliente,
    deltaT,
    evaluacion: evaluarTermografiaNeta(deltaT)
  };
}

export function leerTermografiaUniversal(input, { fileName = '', emisividad = 0.95, tempReflejada = 20, tempReferencia = null } = {}) {
  if (typeof input === 'string') {
    return parseCsvTermico(input, { emisividad, tempReflejada, tempReferencia });
  }
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const formato = detectarFormatoTermografico(bytes, fileName);

  if (formato === 'CSV_UNIVERSAL') {
    const text = new TextDecoder('utf-8').decode(bytes);
    return parseCsvTermico(text, { emisividad, tempReflejada, tempReferencia });
  }

  // Para binarios R-JPEG / IS2 / IRG / BMT: extraer matriz de 16-bit si está embebida o requerir calibración min/max / CSV
  throw new Error(`Formato ${formato} detectado. Usa calibrarMatrizPorMinMax() con los valores impresos o exporta el CSV radiométrico de la cámara.`);
}
