// ============================================================================
// js/forma-onda-lectores.js — Lectores de forma de onda en el navegador
// ----------------------------------------------------------------------------
// Escritos desde cero siguiendo las especificaciones públicas (no se copia
// código de pyuff ni de vibro-formats, que no tienen licencia clara):
//   - UFF/UNV Dataset 58 "Function at Nodal DOF" (SDRC/I-DEAS Universal File),
//     ASCII (registros 1–12 de ancho fijo) y binario 58b (cabecera
//     "58b ordenBytes formato nLineas nBytes", 11 líneas ASCII y el bloque
//     binario de ordenadas). Un archivo puede traer varios datasets: se leen
//     todos los 58/58b y se saltan los demás (151, 164, 2411…).
//   - CSV/TXT de alta frecuencia: "tiempo,valor" (una o más columnas de valor)
//     o solo valores con la frecuencia de muestreo dada o escrita en la
//     cabecera ("fs=25600", "Sample rate: 25600 Hz").
//   - WAV PCM (RIFF): 8/16/24/32 bits enteros, 32/64 bits flotantes y
//     WAVE_FORMAT_EXTENSIBLE; cada canal por separado, normalizado a ±1.
// Funciones puras: reciben texto o bytes y devuelven canales
// { nombre, fs, datos: Float64Array, unidad, ... }. No leen ni escriben la base.
// ============================================================================

const decodificadorLatin1 = typeof TextDecoder !== 'undefined' ? new TextDecoder('latin1') : null;

function aBytes(entrada) {
  if (entrada instanceof Uint8Array) return entrada;
  if (entrada instanceof ArrayBuffer) return new Uint8Array(entrada);
  if (ArrayBuffer.isView(entrada)) return new Uint8Array(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  if (typeof entrada === 'string') {
    const b = new Uint8Array(entrada.length);
    for (let i = 0; i < entrada.length; i++) b[i] = entrada.charCodeAt(i) & 0xff;
    return b;
  }
  throw new Error('Formato de entrada no reconocido.');
}

function textoLatin1(bytes, ini = 0, fin = bytes.length) {
  if (decodificadorLatin1) return decodificadorLatin1.decode(bytes.subarray(ini, fin));
  let s = '';
  for (let i = ini; i < fin; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

/** Número Fortran: acepta D como exponente ("1.0D+03") y coma decimal. */
function numFortran(t) {
  const s = String(t || '').trim().replace(/[dD]/, 'E');
  if (!s) return NaN;
  return Number(s);
}

/** Campos de ancho fijo; si la línea no calza, cae a separar por espacios. */
function camposFijos(linea, anchos) {
  const out = [];
  let p = 0;
  for (const w of anchos) { out.push(linea.slice(p, p + w)); p += w; }
  return out;
}

const RE_NUMERO = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][-+]?\d+)?/g;

function numerosLinea(linea, ancho) {
  // Primero ancho fijo (E13.5 o E20.12 pegados sin espacio entre sí).
  const limpia = linea.replace(/\s+$/, '');
  if (ancho && limpia.length >= ancho && limpia.length % ancho === 0) {
    const out = [];
    let ok = true;
    for (let p = 0; p < limpia.length; p += ancho) {
      const v = numFortran(limpia.slice(p, p + ancho));
      if (!Number.isFinite(v)) { ok = false; break; }
      out.push(v);
    }
    if (ok) return out;
  }
  return (limpia.match(RE_NUMERO) || []).map(numFortran).filter(Number.isFinite);
}

const TIPO_ORDENADA = {
  0: 'desconocido', 1: 'general', 2: 'tensión', 3: 'deformación', 5: 'temperatura', 6: 'flujo de calor',
  8: 'desplazamiento', 9: 'fuerza de reacción', 11: 'velocidad', 12: 'aceleración', 13: 'excitación',
  15: 'presión', 16: 'masa', 17: 'tiempo', 18: 'frecuencia', 19: 'rpm'
};
const DIRECCION_UFF = { 0: '', 1: 'X+', 2: 'Y+', 3: 'Z+', 4: 'RX+', 5: 'RY+', 6: 'RZ+', '-1': 'X−', '-2': 'Y−', '-3': 'Z−', '-4': 'RX−', '-5': 'RY−', '-6': 'RZ−' };

/** Registros 1–11 del dataset 58 (comunes a ASCII y binario). */
function cabecera58(lineas) {
  if (lineas.length < 11) throw new Error('Dataset 58 incompleto (faltan registros de cabecera).');
  const id = lineas.slice(0, 5).map((l) => l.trim());
  // Registro 6: Format(2(I5,I10),2(1X,A10,1X,I10,1X,I4))
  const r6 = camposFijos(lineas[5], [5, 10, 5, 10, 11, 11, 5, 11, 11, 5]);
  let tipoFuncion = parseInt(r6[0], 10);
  let entidadResp = (r6[4] || '').trim();
  let nodoResp = parseInt(r6[5], 10);
  let dirResp = parseInt(r6[6], 10);
  const dirValida = (d) => Number.isFinite(d) && Math.abs(d) <= 6;
  if (!Number.isFinite(tipoFuncion) || !Number.isFinite(nodoResp) || !dirValida(dirResp) || /\d/.test(entidadResp.slice(0, 1))) {
    // Archivos que no respetan el ancho fijo: campos separados por espacios.
    const t = lineas[5].trim().split(/\s+/);
    tipoFuncion = parseInt(t[0], 10);
    entidadResp = t[4] || '';
    nodoResp = parseInt(t[5], 10);
    dirResp = parseInt(t[6], 10);
  }
  // Registro 7: (3I10,3E13.5)
  let r7 = camposFijos(lineas[6], [10, 10, 10, 13, 13, 13]);
  let tipoOrd = parseInt(r7[0], 10);
  let nDatos = parseInt(r7[1], 10);
  let espaciado = parseInt(r7[2], 10);
  let xMin = numFortran(r7[3]);
  let dx = numFortran(r7[4]);
  if (![tipoOrd, nDatos, espaciado].every(Number.isFinite) || !Number.isFinite(dx)) {
    r7 = lineas[6].trim().split(/\s+/);
    [tipoOrd, nDatos, espaciado] = r7.slice(0, 3).map((v) => parseInt(v, 10));
    xMin = numFortran(r7[3]);
    dx = numFortran(r7[4]);
  }
  const ejeInfo = (l) => {
    // (I10,3I5,2(1X,A20))
    const c = camposFijos(l, [10, 5, 5, 5, 21, 21]);
    const tipo = parseInt(c[0], 10);
    return { tipo: Number.isFinite(tipo) ? tipo : 0, etiqueta: (c[4] || '').trim(), unidad: (c[5] || '').trim() };
  };
  return {
    id, tipoFuncion, entidadResp, nodoResp, dirResp, tipoOrd, nDatos, espaciado, xMin, dx,
    abscisa: ejeInfo(lineas[7]), ordenada: ejeInfo(lineas[8]), denominador: ejeInfo(lineas[9])
  };
}

function canalDesde58(cab, ordenadas, abscisas) {
  const complejo = cab.tipoOrd === 5 || cab.tipoOrd === 6;
  if (complejo) throw new Error('Dataset 58 complejo (espectro/FRF): se necesita una forma de onda real en el tiempo.');
  const esTiempo = cab.abscisa.tipo === 17 || cab.tipoFuncion === 1 || /s(ec)?\b|tiempo|time/i.test(cab.abscisa.unidad + cab.abscisa.etiqueta);
  if (!esTiempo) throw new Error(`Dataset 58 con abscisa ${TIPO_ORDENADA[cab.abscisa.tipo] || cab.abscisa.tipo}: no es una forma de onda en el tiempo.`);
  let datos = ordenadas;
  let dt = cab.dx;
  if (cab.espaciado === 0) {
    // Abscisa no uniforme: se interpola a paso uniforme con el paso medio.
    const n = abscisas.length;
    if (n < 2) throw new Error('Dataset 58 sin suficientes puntos.');
    dt = (abscisas[n - 1] - abscisas[0]) / (n - 1);
    datos = remuestrear(abscisas, ordenadas, dt);
  }
  if (!(dt > 0)) throw new Error('Dataset 58 sin incremento de abscisa (dt).');
  const dir = DIRECCION_UFF[String(cab.dirResp)] || '';
  const nombre = [cab.id[0], cab.entidadResp && cab.entidadResp !== 'NONE' ? cab.entidadResp : '', Number.isFinite(cab.nodoResp) ? `nodo ${cab.nodoResp}` : '', dir].filter(Boolean).join(' · ') || 'Dataset 58';
  return {
    nombre,
    fs: fsRedondeada(1 / dt),
    datos: datos instanceof Float64Array ? datos : Float64Array.from(datos),
    unidad: cab.ordenada.unidad || '',
    magnitud: TIPO_ORDENADA[cab.ordenada.tipo] || '',
    direccion: dir,
    nodo: Number.isFinite(cab.nodoResp) ? cab.nodoResp : null,
    formato: 'UFF 58'
  };
}

/** E13.5 guarda dt con 6 cifras: 1/5120 vuelve como 5119,99 Hz. Se redondea al entero si está a < 10 ppm. */
function fsRedondeada(fs) {
  const r = Math.round(fs);
  return r > 0 && Math.abs(fs - r) / r < 1e-5 ? r : fs;
}

function remuestrear(x, y, dt) {
  const n = Math.floor((x[x.length - 1] - x[0]) / dt) + 1;
  const out = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = x[0] + i * dt;
    while (j < x.length - 2 && x[j + 1] < t) j++;
    const w = (t - x[j]) / ((x[j + 1] - x[j]) || 1);
    out[i] = y[j] + Math.max(0, Math.min(1, w)) * (y[j + 1] - y[j]);
  }
  return out;
}

function datos58Ascii(cab, lineasDatos) {
  const doble = cab.tipoOrd === 4 || cab.tipoOrd === 6;
  const uniforme = cab.espaciado === 1;
  const valores = [];
  for (const l of lineasDatos) {
    if (!l.trim()) continue;
    if (uniforme) valores.push(...numerosLinea(l, doble ? 20 : 13));
    else if (doble) {
      // 2(E13.5,E20.12) por línea
      const c = camposFijos(l.replace(/\s+$/, ''), [13, 20, 13, 20]).map(numFortran).filter(Number.isFinite);
      valores.push(...(c.length ? c : numerosLinea(l, 0)));
    } else valores.push(...numerosLinea(l, 13));
  }
  if (uniforme) return { ordenadas: Float64Array.from(valores.slice(0, cab.nDatos || valores.length)), abscisas: null };
  const n = Math.min(cab.nDatos || Infinity, Math.floor(valores.length / 2));
  const ab = new Float64Array(n);
  const or = new Float64Array(n);
  for (let i = 0; i < n; i++) { ab[i] = valores[2 * i]; or[i] = valores[2 * i + 1]; }
  return { ordenadas: or, abscisas: ab };
}

function datos58Binario(cab, bytes, ini, nBytes, littleEndian) {
  const doble = cab.tipoOrd === 4 || cab.tipoOrd === 6;
  const uniforme = cab.espaciado === 1;
  const tam = doble ? 8 : 4;
  const vista = new DataView(bytes.buffer, bytes.byteOffset + ini, Math.min(nBytes, bytes.length - ini));
  const leer = (p) => (doble ? vista.getFloat64(p, littleEndian) : vista.getFloat32(p, littleEndian));
  if (uniforme) {
    const n = Math.min(cab.nDatos || Infinity, Math.floor(vista.byteLength / tam));
    const or = new Float64Array(n);
    for (let i = 0; i < n; i++) or[i] = leer(i * tam);
    return { ordenadas: or, abscisas: null };
  }
  // No uniforme: abscisa simple (4 bytes) + ordenada; en doble, ambas de 8 bytes.
  const tamX = doble ? 8 : 4;
  const par = tamX + tam;
  const n = Math.min(cab.nDatos || Infinity, Math.floor(vista.byteLength / par));
  const ab = new Float64Array(n);
  const or = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ab[i] = doble ? vista.getFloat64(i * par, littleEndian) : vista.getFloat32(i * par, littleEndian);
    or[i] = leer(i * par + tamX);
  }
  return { ordenadas: or, abscisas: ab };
}

/**
 * Lee un archivo UFF/UNV con uno o más datasets 58 (ASCII o binario 58b).
 * @param {ArrayBuffer|Uint8Array|string} entrada
 * @returns {{canales:Array, omitidos:Array<{dataset:string, motivo:string}>}}
 */
export function leerUff(entrada) {
  const bytes = aBytes(entrada);
  const n = bytes.length;
  let p = 0;
  const leerLinea = () => {
    if (p >= n) return null;
    let fin = p;
    while (fin < n && bytes[fin] !== 10) fin++;
    let l = textoLatin1(bytes, p, fin);
    if (l.endsWith('\r')) l = l.slice(0, -1);
    p = fin + 1;
    return l;
  };
  const canales = [];
  const omitidos = [];
  let linea;
  while ((linea = leerLinea()) !== null) {
    if (linea.trim() !== '-1') continue;
    let cabTxt = leerLinea();
    while (cabTxt !== null && cabTxt.trim() === '-1') cabTxt = leerLinea();
    if (cabTxt === null) break;
    const t = cabTxt.trim();
    const m = t.match(/^(\d+)(b?)\b/);
    const ds = m ? m[1] : t.split(/\s+/)[0];
    const binario = Boolean(m && m[2] === 'b');
    if (ds !== '58') {
      // Saltar hasta el -1 que cierra este dataset (binario: saltar sus bytes).
      if (binario) {
        const c = t.split(/\s+/);
        const nl = parseInt(c[3], 10) || 0;
        const nb = parseInt(c[4], 10) || 0;
        for (let i = 0; i < nl; i++) leerLinea();
        p = Math.min(n, p + nb);
      }
      while ((linea = leerLinea()) !== null && linea.trim() !== '-1');
      omitidos.push({ dataset: ds, motivo: 'no es dataset 58' });
      continue;
    }
    try {
      if (binario) {
        // "    58b     1     2          11        3200     0     0           0           0"
        const c = t.split(/\s+/);
        const orden = parseInt(c[1], 10);
        const formato = parseInt(c[2], 10);
        const nl = parseInt(c[3], 10) || 11;
        const nb = parseInt(c[4], 10) || 0;
        if (formato && formato !== 2) throw new Error('58b con formato de punto flotante no IEEE (VAX/IBM) no soportado.');
        const lineas = [];
        for (let i = 0; i < nl; i++) lineas.push(leerLinea() || '');
        const cab = cabecera58(lineas);
        const { ordenadas, abscisas } = datos58Binario(cab, bytes, p, nb, orden !== 2);
        p = Math.min(n, p + nb);
        while ((linea = leerLinea()) !== null && linea.trim() !== '-1');
        canales.push(canalDesde58(cab, ordenadas, abscisas));
      } else {
        const lineas = [];
        while ((linea = leerLinea()) !== null && linea.trim() !== '-1') lineas.push(linea);
        const cab = cabecera58(lineas);
        const { ordenadas, abscisas } = datos58Ascii(cab, lineas.slice(11));
        canales.push(canalDesde58(cab, ordenadas, abscisas));
      }
    } catch (e) {
      omitidos.push({ dataset: binario ? '58b' : '58', motivo: e.message || String(e) });
    }
  }
  if (!canales.length) {
    const motivo = omitidos.find((o) => o.dataset.startsWith('58'))?.motivo;
    throw new Error(motivo || 'El archivo no trae datasets 58 (forma de onda) legibles.');
  }
  return { canales, omitidos };
}

// ---------------------------------------------------------------------------
// CSV / TXT
// ---------------------------------------------------------------------------
const RE_FS = /(?:\bfs\b|sample\s*rate|sampling\s*(?:rate|frequency)|frecuencia\s+de\s+muestreo|muestreo)\s*[:=]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(k?hz)?/i;

/**
 * Separador de un CSV de forma de onda. Una coma sola por línea con 3 o más
 * decimales en todas las filas ("-0,01234") se toma como coma decimal de una
 * sola columna; si no, la coma separa columnas.
 */
function separadorCsv(lineas) {
  const datos = lineas.map((l) => l.trim()).filter((l) => /^[-+]?[\d.,]/.test(l)).slice(0, 50);
  const muestra = datos[0] || '';
  if (muestra.includes('\t')) return '\t';
  if (muestra.includes(';')) return ';';
  if (muestra.includes(',')) {
    const decimal = datos.length > 0 && datos.every((l) => /^[-+]?\d+,\d{3,}(?:[eE][-+]?\d+)?$/.test(l));
    return decimal ? /\s+/ : ',';
  }
  return /\s+/;
}

/**
 * CSV/TXT de forma de onda. Dos formas:
 *  - tiempo + una o más columnas de valor (fs = 1/paso medio del tiempo);
 *  - solo valores (una o más columnas) con fs dado o escrito en la cabecera.
 * Separador: tabulación, punto y coma, coma o espacios; decimal con coma
 * cuando el separador no es coma.
 * @param {string} texto
 * @param {{fs?:number|null, columnaTiempo?:boolean|null, unidadTiempo?:'s'|'ms'|null}} [o]
 */
export function leerCsvFormaOnda(texto, { fs = null, columnaTiempo = null, unidadTiempo = null } = {}) {
  const lineas = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  let fsCabecera = null;
  const comentarios = [];
  let encabezado = null;
  const filas = [];
  let sep = null;
  for (const bruta of lineas) {
    const l = bruta.trim();
    if (!l) continue;
    const mFs = l.match(RE_FS);
    if (/^[#%;!]|^\/\//.test(l) || (mFs && !/^[-+.\d]/.test(l))) {
      comentarios.push(l);
      if (mFs && !fsCabecera) fsCabecera = Number(mFs[1].replace(',', '.')) * (/k/i.test(mFs[2] || '') ? 1000 : 1);
      continue;
    }
    if (sep === null) sep = separadorCsv(lineas);
    const celdas = l.split(sep).map((c) => c.replace(/^"|"$/g, '').trim()).filter((c, i, a) => c !== '' || i < a.length - 1);
    const nums = celdas.map((c) => Number(sep === ',' ? c : c.replace(',', '.')));
    if (nums.some((v) => !Number.isFinite(v))) {
      if (!filas.length && !encabezado) { encabezado = celdas; continue; }
      continue; // fila basura en medio: se salta
    }
    filas.push(nums);
  }
  if (filas.length < 16) throw new Error('El archivo no trae al menos 16 muestras numéricas.');
  const nCol = Math.min(...filas.slice(0, 50).map((f) => f.length));
  const nombreCol = (i) => (encabezado && encabezado[i]) || null;
  let conTiempo = columnaTiempo;
  if (conTiempo === null) {
    const t = filas.map((f) => f[0]);
    let creciente = nCol >= 2;
    for (let i = 1; i < Math.min(t.length, 2000) && creciente; i++) if (!(t[i] > t[i - 1])) creciente = false;
    const tituloTiempo = /tiempo|time|^t\b|seg|^s$|\(s\)|\(ms\)/i.test(nombreCol(0) || '');
    conTiempo = creciente && (tituloTiempo || !fs);
  }
  let fsUso = Number(fs) > 0 ? Number(fs) : (fsCabecera || null);
  let colIni = 0;
  if (conTiempo) {
    const t0 = filas[0][0];
    const t1 = filas[filas.length - 1][0];
    let paso = (t1 - t0) / (filas.length - 1);
    const enMs = unidadTiempo === 'ms' || (unidadTiempo === null && /ms|mili/i.test(nombreCol(0) || ''));
    if (enMs) paso /= 1000;
    if (!(paso > 0)) throw new Error('La columna de tiempo no avanza.');
    fsUso = 1 / paso;
    colIni = 1;
  }
  if (!(fsUso > 0)) throw new Error('Indica la frecuencia de muestreo (Hz): el archivo trae solo valores.');
  const canales = [];
  for (let c = colIni; c < nCol; c++) {
    const d = new Float64Array(filas.length);
    for (let i = 0; i < filas.length; i++) d[i] = filas[i][c];
    const nombre = nombreCol(c) || (nCol - colIni > 1 ? `Canal ${c - colIni + 1}` : 'Señal');
    const mU = String(nombre).match(/\(([^)]+)\)|\[([^\]]+)\]/);
    canales.push({ nombre, fs: fsUso, datos: d, unidad: mU ? (mU[1] || mU[2]) : '', formato: conTiempo ? 'CSV tiempo,valor' : 'CSV valores' });
  }
  return { canales, fsCabecera, comentarios };
}

// ---------------------------------------------------------------------------
// WAV
// ---------------------------------------------------------------------------
const GUID_PCM = '0100000000001000800000aa00389b71';
const GUID_FLOAT = '0300000000001000800000aa00389b71';

/**
 * WAV (RIFF/WAVE) PCM entero o flotante; cada canal normalizado a ±1.
 * @param {ArrayBuffer|Uint8Array} entrada
 */
export function leerWav(entrada) {
  const b = aBytes(entrada);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const tag = (p) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
  if (b.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('No es un archivo WAV (RIFF/WAVE).');
  let p = 12;
  let fmt = null;
  let datosIni = -1;
  let datosLargo = 0;
  while (p + 8 <= b.length) {
    const id = tag(p);
    const largo = v.getUint32(p + 4, true);
    const cuerpo = p + 8;
    if (id === 'fmt ') {
      let formato = v.getUint16(cuerpo, true);
      const canales = v.getUint16(cuerpo + 2, true);
      const fs = v.getUint32(cuerpo + 4, true);
      const bloque = v.getUint16(cuerpo + 12, true);
      const bits = v.getUint16(cuerpo + 14, true);
      if (formato === 0xfffe && largo >= 40) {
        let g = '';
        for (let i = 0; i < 16; i++) g += b[cuerpo + 24 + i].toString(16).padStart(2, '0');
        formato = g === GUID_PCM ? 1 : (g === GUID_FLOAT ? 3 : -1);
      }
      fmt = { formato, canales, fs, bloque, bits };
    } else if (id === 'data') {
      datosIni = cuerpo;
      datosLargo = Math.min(largo, b.length - cuerpo);
      if (fmt) break;
    }
    p = cuerpo + largo + (largo % 2);
  }
  if (!fmt) throw new Error('El WAV no trae el bloque de formato (fmt).');
  if (datosIni < 0) throw new Error('El WAV no trae datos.');
  if (fmt.formato !== 1 && fmt.formato !== 3) throw new Error('WAV comprimido no soportado: se necesita PCM o flotante.');
  const bytesMuestra = fmt.bits / 8;
  if (![1, 2, 3, 4, 8].includes(bytesMuestra)) throw new Error(`WAV de ${fmt.bits} bits no soportado.`);
  const bloque = fmt.bloque || bytesMuestra * fmt.canales;
  const n = Math.floor(datosLargo / bloque);
  const salida = Array.from({ length: fmt.canales }, () => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < fmt.canales; c++) {
      const q = datosIni + i * bloque + c * bytesMuestra;
      let x;
      if (fmt.formato === 3) x = bytesMuestra === 8 ? v.getFloat64(q, true) : v.getFloat32(q, true);
      else if (bytesMuestra === 1) x = (b[q] - 128) / 128;
      else if (bytesMuestra === 2) x = v.getInt16(q, true) / 32768;
      else if (bytesMuestra === 3) { let s = b[q] | (b[q + 1] << 8) | (b[q + 2] << 16); if (s & 0x800000) s -= 0x1000000; x = s / 8388608; }
      else x = v.getInt32(q, true) / 2147483648;
      salida[c][i] = x;
    }
  }
  return {
    canales: salida.map((d, c) => ({ nombre: fmt.canales > 1 ? `Canal ${c + 1}` : 'Señal', fs: fmt.fs, datos: d, unidad: 'u. normalizada', formato: `WAV ${fmt.formato === 3 ? 'flotante' : 'PCM'} ${fmt.bits} bits` })),
    bits: fmt.bits
  };
}

/**
 * Elige el lector por extensión y contenido.
 * @param {string} nombre
 * @param {ArrayBuffer|Uint8Array} bytes
 * @param {{fs?:number|null}} [o]
 */
export function leerArchivoFormaOnda(nombre, bytes, { fs = null } = {}) {
  const b = aBytes(bytes);
  const ext = String(nombre || '').toLowerCase().split('.').pop();
  const inicio = textoLatin1(b, 0, Math.min(b.length, 400));
  if (ext === 'wav' || inicio.startsWith('RIFF')) return { tipo: 'wav', ...leerWav(b) };
  if (ext === 'uff' || ext === 'unv' || /^\s*-1\s*\r?\n\s*\d+b?\b/.test(inicio)) return { tipo: 'uff', ...leerUff(b) };
  return { tipo: 'csv', ...leerCsvFormaOnda(textoLatin1(b), { fs }) };
}

// ---------------------------------------------------------------------------
// Escritores mínimos (solo para pruebas y para exportar una señal sintética)
// ---------------------------------------------------------------------------
function e13(v) {
  const s = Number(v).toExponential(5).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2');
  return s.padStart(13, ' ');
}

/** Registro 6 del dataset 58: Format(2(I5,I10),2(1X,A10,1X,I10,1X,I4)). */
export function registro6({ tipoFuncion = 1, nodo = 1, direccion = 3, entidad = 'PUNTO' } = {}) {
  return `${String(tipoFuncion).padStart(5)}${'1'.padStart(10)}${'0'.padStart(5)}${'0'.padStart(10)} ${String(entidad).padEnd(10).slice(0, 10)} ${String(nodo).padStart(10)} ${String(direccion).padStart(4)} ${'NONE'.padEnd(10)} ${'0'.padStart(10)} ${'0'.padStart(4)}`;
}

/**
 * Escribe un dataset 58 ASCII (real simple, abscisa uniforme en segundos).
 * @param {{datos:ArrayLike<number>, fs:number, nombre?:string, unidad?:string, nodo?:number, direccion?:number}} c
 */
export function escribirUff58Ascii({ datos, fs, nombre = 'MONCON', unidad = 'g', nodo = 1, direccion = 3 }) {
  const n = datos.length;
  const L = [];
  L.push('    -1', '    58');
  L.push(String(nombre).slice(0, 80), 'NONE', 'NONE', 'NONE', 'NONE');
  L.push(registro6({ nodo, direccion }));
  L.push(`${'2'.padStart(10)}${String(n).padStart(10)}${'1'.padStart(10)}${e13(0)}${e13(1 / fs)}${e13(0)}`);
  L.push(`${'17'.padStart(10)}${'0'.padStart(5)}${'0'.padStart(5)}${'0'.padStart(5)} ${'Time'.padEnd(20)} ${'s'.padEnd(20)}`);
  L.push(`${'12'.padStart(10)}${'0'.padStart(5)}${'0'.padStart(5)}${'0'.padStart(5)} ${'Acceleration'.padEnd(20)} ${String(unidad).padEnd(20)}`);
  L.push(`${'0'.padStart(10)}${'0'.padStart(5)}${'0'.padStart(5)}${'0'.padStart(5)} ${'NONE'.padEnd(20)} ${'NONE'.padEnd(20)}`);
  L.push(`${'0'.padStart(10)}${'0'.padStart(5)}${'0'.padStart(5)}${'0'.padStart(5)} ${'NONE'.padEnd(20)} ${'NONE'.padEnd(20)}`);
  for (let i = 0; i < n; i += 6) {
    let s = '';
    for (let j = i; j < Math.min(n, i + 6); j++) s += e13(datos[j]);
    L.push(s);
  }
  L.push('    -1');
  return L.join('\n') + '\n';
}

/** WAV PCM 16 bits mono, escalado al pico de la señal. */
export function escribirWav16({ datos, fs }) {
  const n = datos.length;
  let pico = 0;
  for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(datos[i]));
  const esc = pico > 0 ? 32767 / pico : 1;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (p, s) => { for (let i = 0; i < 4; i++) v.setUint8(p + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, fs, true); v.setUint32(28, fs * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(datos[i] * esc), true);
  return new Uint8Array(buf);
}
